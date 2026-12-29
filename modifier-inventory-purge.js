'use strict';
const { inventoryDefinitionFor, definitionFor } = require('./token-effect-contract');
const { isDeepStrictEqual: equal } = require('node:util');
const active = state => (state?.modifierInstances || []).find(row => row.modifierId === 'inventory-purge' &&
  row.status === 'active' && row.gymKey === `${state.series}:G${state.gym}`);

function eligibleTokenIds(state) {
  const inventory = state.players.flatMap(player => player.inventory || []);
  const seen = new Set(), duplicates = new Set();
  for (const item of inventory) {
    if (seen.has(item.id)) duplicates.add(item.id);
    seen.add(item.id);
  }
  const eligible = item => {
    if (!item.id || duplicates.has(item.id) || !['TOKEN',''].includes(String(item.type || '').toUpperCase()) ||
      item.reserved || item.consumed || item.retired || Number(item.quantity ?? 1) <= 0) return false;
    return (inventoryDefinitionFor(item) || definitionFor(item.catalogId))?.consumptionMode === 'consumeOnUse';
  };
  return Object.fromEntries(state.players.map(player=>[player.id,(player.inventory||[]).filter(eligible).map(item=>item.id)]));
}
function stage(state, prior, draw, openingIds) {
  const current=eligibleTokenIds(state);
  const marks = prior?.parameters?.markedTokenIds;
  if (marks) {
    const available=new Set(Object.values(current).flat());
    if (!marks.every(id=>available.has(id))) throw Error('Restore the originally marked Tokens before replaying Inventory Purge.');
    return { markedTokenIds:[...marks] };
  }
  return { markedTokenIds:Object.values(openingIds??current).flatMap(ids=>{
    const pool = [...ids];
    return Array.from({length:Math.min(2,pool.length)},()=>pool.splice(draw(pool.length),1)[0]);
  }) };
}

function threatened(state,modifier) {
  const marks = new Set(modifier.parameters.markedTokenIds);
  const consumed = new Set((state.tokenConsumptions || []).filter(row => Date.parse(row.consumedAt)>=Date.parse(modifier.markedSince||modifier.createdAt) &&
    ['consumed','restored','restored-cooldown','holiday-retained'].includes(row.status)).map(row=>row.tokenId));
  for (const use of state.tokenHolidayUses || []) if (use.gymKey === modifier.gymKey) consumed.add(use.tokenId);
  const targets = [];
  for (const id of marks) {
    if (consumed.has(id)) continue;
    const copies = state.players.flatMap(player=>(player.inventory || []).filter(item=>item.id===id).map(item=>({player,item})));
    if (copies.length > 1) throw Error('Resolve duplicate inventory identities before settling Inventory Purge.');
    if (!copies.length) continue;
    const { player, item } = copies[0];
    if (item.consumed || Number(item.quantity ?? 1)<=0) continue;
    if (require('./class-cold-storage-protection').blocks(state,item,'tokenDestroy')) continue;
    targets.push({playerId:player.id,id,item});
  }
  return targets;
}
function settle(game, modifier, patch, now, previous) {
  const state=game.state,context=previous?{...state,phaseState:previous.phaseState,currentPhase:previous.currentPhase}:state;
  const shared=require('./gym-end-presence');
  const {draft,protectedIds}=shared.protectedOwners(game,context,modifier,now);
  shared.commitCounters(state,draft,patch);
  const removed=[];
  for(const target of threatened(context,modifier)){
    if(protectedIds.includes(target.playerId))continue;
    const player=state.players.find(p=>p.id===target.playerId);player.inventory=player.inventory.filter(row=>row.id!==target.id);
    removed.push({playerId:player.id,id:target.id,before:structuredClone(target.item),after:null});
  }
  patch.items.push(...removed);
  const summary = `Inventory Purge destroyed ${removed.length} unused marked Token${removed.length===1?'':'s'}.`;
  const entry = { id:`inventory-purge:${modifier.id}:${now}`,type:'token-lifecycle',action:'token',category:'tokens',
    title:'Inventory Purge',item:summary,summary,series:state.series,gym:state.gym,timestamp:now,undoable:false };
  (state.log ||= []).unshift(entry);
  patch.log.push(entry);
}

function snapshotConflict(game, incoming) {
  const modifier = active(game.state);
  if (!modifier) return '';
  const marks = modifier.parameters.markedTokenIds;
  if (!marks?.length) return '';
  const view = state => state.players.flatMap(player=>(player.inventory||[]).filter(item=>marks.includes(item.id))
    .map(item=>[player.id,item.id,item.quantity ?? 1,Boolean(item.consumed)])).sort((a,b)=>a[1].localeCompare(b[1]));
  return equal(view(game.state),view(incoming)) ? '' : 'Marked Tokens must be used or moved through server commands.';
}

module.exports = { stage, settle, snapshotConflict, eligibleTokenIds,preflight:(...args)=>require('./gym-end-presence').preflight(...args),resume:(...args)=>require('./gym-end-presence').resume(...args),threatened };
