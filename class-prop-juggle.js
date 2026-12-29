'use strict';
const equal=require('node:util').isDeepStrictEqual;
const timing=require('./provisional-declaration-runtime');
const effects=require('./token-control-effects');
const ability='prop-juggle';
const key=s=>s.series+':G'+Number(s.gym);
const windowOpen=s=>timing.phaseFor(s)==='battle'&&timing.phaseStateRecord(s)?.battlePhase?.substep==='sabotage';
const team=(s,id)=>s.battleTeams?.[key(s)]?.[id];
const isProp=e=>e?.sourceType==='class-activation'&&e.payload?.classAbility===ability;

// Never project the record ID or derive the picker from held equipment.
function slots(s,actor){
  if(!windowOpen(s))return [];
  return s.players.flatMap(owner=>{
    const locked=team(s,owner.id);
    if(owner.id===actor||!locked?.locked||require('./class-rookie-interference').reason(s,actor,owner.id))return [];
    return (locked.lockedSlots||[]).flatMap((slot,index)=>slot?.pokemonRecordId?
      [{id:'slot:'+owner.id+':'+index,ownerId:owner.id,ownerName:owner.name,index,name:'Slot '+(index+1)}]:[]);
  });
}
function used(game,id){
  return !!game.undoFoundation?.decisions?.some(d=>d.type==='undoJuggle'&&d.ability===ability&&d.status==='available'&&
    [d.playerId,d.takeover?.playerId].includes(id)&&key(d)===key(game.state));
}
function options(game,id,copy=false,committed=false){
  const s=game.state;
  if(!windowOpen(s)||(!copy&&!require('./class-ability-source').forAbility(s,id,'juggler.prop-juggle'))||
    timing.blockingActivity(s,require('./interaction-situation-lifecycle').isBlocking))return [];
  if(used(game,id))return [];
  const cost=committed?0:3000;
  const fee=committed?0:require('./payday-costs').quote(s,{payerId:id}).reduce((sum,row)=>sum+row.amount,0);
  const money=s.players.find(p=>p.id===id)?.balance;
  if(!Number.isSafeInteger(money)||money<cost+fee)return [];
  const roster=slots(s,id);
  return new Set(roster.map(t=>t.ownerId)).size<2?[]:[{playerId:id,ability,title:'Prop Juggle',roster,cost,fee,blind:true}];
}
function bind(s,t){
  return {trainerId:t.ownerId,index:t.index,slotId:t.id,pokemonId:team(s,t.ownerId).lockedSlots[t.index].pokemonRecordId};
}
function pair(s,choice,ids){
  if(!Array.isArray(ids)||ids.length!==2)return;
  const picks=ids.map(id=>choice.roster.find(p=>p.id===id));
  if(!picks.every(Boolean)||picks[0].ownerId===picks[1].ownerId)return;
  const targetText=picks.map(t=>t.ownerName+' · '+t.name).join(' ↔ ');
  return {targets:picks.map(t=>bind(s,t)),payload:{classAbility:ability,targetSlotIds:[...ids],targetPlayerIds:picks.map(t=>t.ownerId),targetText},
    message:'Respond to Prop Juggle · '+targetText};
}
function current(game,e){
  const d=require('./class-juggle').verify(game,e);
  let targets=d.targets;
  for(const r of e.responses||[]){
    if(r.serverResolution?.kind!=='hot-potato'||r.resolutionStatus!=='resolved')continue;
    const receipt=game.refereeResponseResolutionReceipts?.[r.serverResolution.requestId];
    if(receipt?.identity!==JSON.stringify([e.id,r.promptStepId,r.playerId])||receipt.resolution?.propSlotId!==r.replacementId)continue;
    const change=game.undoFoundation.decisions.find(row=>row.status==='available'&&row.id==='declare:'+r.id)?.propRedirect;
    if(!change||change.slotId!==r.replacementId)throw Error('Restore the original blind slot redirect.');
    targets=targets.map(t=>t.slotId===r.originalId?change:t);
  }
  return targets;
}
function redirects(game,e,id){
  const targets=current(game,e),original=targets.find(t=>t.trainerId===id);
  if(!original)return [];
  const other=targets.find(t=>t!==original);
  return slots(game.state,e.actorPlayerId).filter(t=>t.ownerId!==other.trainerId&&t.id!==original.slotId)
    .map(t=>({...t,owner:t.ownerId,originalId:original.slotId,originalName:'Slot '+(original.index+1),blind:true}));
}
const item=set=>Object.fromEntries(['item','itemInventoryItemId'].filter(k=>Object.hasOwn(set,k)).map(k=>[k,set[k]]));
function equip(set,config){
  delete set.item;delete set.itemInventoryItemId;
  Object.assign(set,config);
}
function lockedSet(s,t){
  const locked=team(s,t.trainerId),slot=locked?.lockedSlots?.[t.index];
  if(locked?.locked&&slot?.pokemonRecordId===t.pokemonId)return slot.setSnapshot;
}
function prohibited(s,target,incoming){
  const validation=require('./team-build-validation'),clauses=validation.activePartyClauses(s,target.trainerId,target.pokemonId);
  const pokemon=s.pokemonRecords.find(p=>p.id===target.pokemonId);
  const statuses=effects.activeStatuses(s,{series:s.series,gym:s.gym,phase:'battle'}).filter(status=>
    effects.statusAffectsPokemon(status,pokemon));
  const rules=validation.ruleContext({statuses});
  if(rules.forcedItem||rules.forcedItemConflict)return true;
  if(!incoming)return false;
  if(rules.cannotHoldItem||validation.heldItemRestriction(clauses,incoming))return true;
  const key=name=>String(name||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  if(rules.blockedItemOrMoveNames.some(name=>key(name)===key(incoming)))return true;
  return clauses.has('item-clause')&&team(s,target.trainerId).lockedSlots.some((slot,i)=>
    i!==target.index&&slot?.pokemonRecordId&&key(slot.setSnapshot?.item)===key(incoming)&&
    validation.activePartyClauses(s,target.trainerId,slot.pokemonRecordId).has('item-clause'));
}
function eligible(s,actor,targets){
  const available=slots(s,actor);
  return targets.length===2&&targets[0].trainerId!==targets[1].trainerId&&targets.every(t=>
    available.some(a=>a.id===t.slotId)&&lockedSet(s,t)&&s.pokemonRecords.some(p=>p.id===t.pokemonId&&p.trainerId===t.trainerId));
}
function returnPreview(game,record){
  const juggle=require('./class-juggle'),d=juggle.effective(juggle.declaration(game,record.consumptionEventId));
  return {ok:Boolean(d&&eligible(game.state,d.playerId,d.targets)),reason:'The original locked pair is unavailable.'};
}
function resolve(game,s,e,now){
  const targets=current(game,e);
  const miss={result:'noEffect',statusIds:[],reason:'Prop Juggle made no exchange.'};
  if(!eligible(s,e.actorPlayerId,targets))return miss;
  const sets=targets.map(t=>lockedSet(s,t)),before=sets.map(item);
  if(!before.some(t=>t.item)||targets.some((t,i)=>prohibited(s,t,before[1-i].item)))return miss;
  // Public protection prompts use the same blind slot handles as the declaration.
  const toId=id=>targets.find(t=>t.slotId===id)?.pokemonId||id;
  const unmask=choices=>Object.fromEntries(Object.entries(choices||{}).map(([id,ids])=>[id,ids.map(toId)]));
  const presence=structuredClone(e.payload.presenceChoices||{});
  for(const v of Object.values(presence)){
    if(v.target.pokemonIds)v.target.pokemonIds=v.target.pokemonIds.map(toId);
    if(v.pokemonIds)v.pokemonIds=v.pokemonIds.map(toId);
  }
  const defense=require('./universal-defense').resolve(s,{
    threats:targets.map(({trainerId,pokemonId})=>({trainerId,pokemonId})),
    effect:{effectType:ability,sourcePlayerId:e.actorPlayerId,sourceEffectId:e.id},
    offerRosterPresence:true,options:{series:s.series,gym:s.gym,phase:'battle',now},
    choices:{guardian:unmask(e.payload.guardianChoices),presence}});
  if(defense.pending){
    const pending=defense.pending;
    pending.pokemonIds=pending.pokemonIds.map(id=>targets.find(t=>t.pokemonId===id).slotId);
    const result=defense.kind+'Choice';
    return {result,[result]:pending};
  }
  const statusIds=[...defense.policyIds,...defense.consumedStatusIds];
  if(defense.remaining.length!==2)return {...miss,result:'negated',statusIds};
  sets.forEach((set,i)=>equip(set,before[1-i]));
  e.payload.juggleRecipientIds=targets.map(t=>t.trainerId);
  return {result:'resolved',reason:'Prop Juggle exchanged held Items for this Battle Phase.',statusIds,
    resultData:{affectedPlayerIds:targets.map(t=>t.trainerId)}};
}
// Only the server's resolution decision holds the exact ownership and configurations.
function record(game,next,event){
  // Teleport closes the return receipt during settlement. Verify against the pre-settlement game.
  const targets=current(game,event);
  const decision=next.undoFoundation.decisions.at(-1);
  decision.propExchange=targets.map(t=>({...t,before:item(lockedSet(game.state,t)),after:item(lockedSet(next.state,t))}));
}
function exchanges(game){
  const decisions=game.undoFoundation?.decisions||[];
  // A cleanse ends the loan, not the declaration. Its own undo reactivates
  // the same resolution, including borrowed-slot validation and payout return.
  const ended=new Set(decisions.filter(d=>d.type==='undoMartyrdom'&&d.status==='available'&&d.cleansedProps)
    .flatMap(d=>d.cleansedProps));
  return decisions.filter(d=>d.propExchange&&d.status==='available'&&!ended.has(d.id)&&key(d)===key(game.state)).reverse();
}

// A later forced Item can mask a loan. Only accept the exact override
// of a Curse already verified for removal in this same transaction.
function matchesLoan(s,t,config,removals){
  if(equal(config,t.after))return true;
  return removals.some(r=>{
    if(r.pokemonId!==t.pokemonId||r.trainerId!==t.trainerId||r.marker)return false;
    const curse=s.lingeringStatuses.find(c=>c.id===r.statusId);
    const forced=curse?.isCurse&&curse.payload?.forcedItem;
    return forced&&equal(config,{...t.after,item:forced});
  });
}
// Read the private resolution receipts newest first, as at payout. Track
// overlapping loans without exposing the held Items or slot IDs to Sage.
function martyrdomRows(game,sageId,removals){
  const s=game.state,restored=new Map(),rows=[];
  for(const d of exchanges(game)){
    const pair=d.propExchange;
    if(pair.length!==2||pair[0].trainerId===pair[1].trainerId||!pair.some(t=>t.before.item))continue;
    if(!pair.every(t=>{
      const set=lockedSet(s,t);
      return set&&matchesLoan(s,t,restored.get(t.pokemonId)||item(set),removals);
    }))continue;
    for(const t of pair){
      restored.set(t.pokemonId,t.before);
      if(t.trainerId===sageId||equal(t.before,t.after))continue;
      const owner=s.players.find(p=>p.id===t.trainerId);
      rows.push({propId:d.id,trainerId:t.trainerId,name:'Prop Juggle',owner:owner.name,recipient:'',targets:[]});
    }
  }
  return rows;
}
function cleanse(game,ids,removals){
  const selected=new Set(ids);
  for(const d of exchanges(game)){
    if(!selected.delete(d.id))continue;
    for(const t of d.propExchange){
      const set=lockedSet(game.state,t);
      if(!set||!matchesLoan(game.state,t,item(set),removals))throw Error('Refresh the exchanged Items before confirming Martyrdom.');
      equip(set,t.before);
    }
  }
  if(selected.size)throw Error('Refresh the Prop Juggle exchange before confirming Martyrdom.');
}
function borrowedSlots(game,id,build){
  // Only the exact server-confirmed loan bypasses the inventory lookup. Validate
  // clauses and all other restrictions against the equipment actually held.
  const borrowed=new Set();
  for(const d of exchanges(game))for(const t of d.propExchange){
    const slot=build.slots[t.index];
    if(t.trainerId===id&&slot?.pokemonRecordId===t.pokemonId&&equal(item(slot),t.after))borrowed.add(t.index);
  }
  return borrowed;
}
function restore(next,payment){
  const rows=exchanges(next);
  if(!rows.length)return;
  const s=next.state;
  s.battleTeams={...s.battleTeams,[key(s)]:structuredClone(s.battleTeams[key(s)])};
  payment.propReturns=[];
  for(const d of rows)for(const t of d.propExchange){
    const set=lockedSet(s,t);
    if(!set)continue; // A removed or replaced Pokémon cannot pass the Item to its replacement.
    payment.propReturns.push({...t,atPayout:item(set)});
    equip(set,t.before);
  }
}
function reopen(game,rows){
  const s={...game.state};
  s.battleTeams={...s.battleTeams,[key(s)]:structuredClone(s.battleTeams[key(s)])};
  for(const t of [...rows].reverse()){
    const set=lockedSet(s,t);
    if(!set||!equal(item(set),t.before))throw Error('Restore the returned Prop Juggle equipment before correcting payout.');
    equip(set,t.atPayout);
  }
  return {...game,state:s};
}
module.exports={used,isProp,options,windowOpen,pair,bind,current,redirects,returnPreview,resolve,record,borrowedSlots,restore,reopen,martyrdomRows,cleanse};
