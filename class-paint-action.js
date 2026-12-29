'use strict';
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const timing = require('./provisional-declaration-runtime');
const roster = require('./team-rule-context');
const location = 'painter-paint';
function draftFields(s,id) {
  const key=s.series+':G'+s.gym;
  return [['teambuilder','buildsByPlayerId',id],['teambuilder','activeBuildByPlayerId',id],
    ['teambuilder','teamRepairByPlayerId',id],['battleTeams',key,id]];
}
const readField=(s,path)=>path.reduce((record,key)=>record?.[key],s)??null;
function forcedFieldMatches(s,row){
  const actual=readField(s,row.path);
  if(equal(actual,row.after))return true;
  if(row.path[1]!=='buildsByPlayerId' || !Array.isArray(actual) || actual.length!==row.after.length)return false;
  const teams=require('./server-team-rules'),ctx=teams.createValidationContext(s),normalizer=teams.draftNormalizer(ctx);
  return row.after.every((draft,index)=>{
    const current=actual[index];
    if(equal(draft,current))return true;
    const size=draft.slotCount||draft.slots.length;
    const slots=Array.from({length:size},(_,i)=>{
      const slot=normalizer.normalizeTeamBuildSlot({...draft.slots[i],slotIndex:i},draft.playerId);
      for(const key of ['selectedBattleSpecies','selectedBattleForm']){
        if(!draft.slots[i]?.[key] && current.slots?.[i]?.[key]==='')slot[key]='';
      }
      slot.assignedBadgePoints=ctx.teambuilderRequiredBadgePointsForSlot(slot);
      return slot;
    });
    const hydrated={...draft,name:draft.name||'Battle Team Draft',format:draft.format||'singles',
      createdAt:draft.createdAt||current.createdAt,updatedAt:draft.updatedAt||current.updatedAt,slotCount:size,slots};
    return equal(current,hydrated);
  });
}
function attachForcedSlot(s,player,pair,now){
  const forced=pair.statuses.filter(status=>status.payload?.mustBeBrought);
  if(!forced.length)return [];
  if(s.battleTeams?.[s.series+':G'+s.gym]?.[player.id]?.locked)throw Error('The Painter’s Battle Party is already locked.');
  const arena=require('./arena-trap-authority');
  const legal=arena.forcedSlotEligibility(s,pair.pokemon,player,now);
  if(!legal.ok)throw Error(legal.reason);
  const trap=forced.find(status=>status.type==='arena-trap');
  if(!trap)return []; // No Escape uses the ordinary requirements at Team Lock.
  const paths=draftFields(s,player.id);
  const before=paths.map(path=>structuredClone(readField(s,path)));
  arena.prepareCurrentDraft(s,player.id);
  trap.payload.forcedTeamMutation=require('./token-control-effects').applyForcedTeamMutation(s,trap,pair.pokemon,{
    ...require('./server-team-rules').ruleOptions(s),now,
    requiredBadgePointsForPokemon:()=>legal.requiredBadgePoints,teamSizeForPlayer:id=>roster.teamSize(s,id)});
  return paths.map((path,i)=>({path,before:before[i],after:structuredClone(readField(s,path))})).filter(row=>!equal(row.before,row.after));
}
const visitIds = s => [
  ...Object.values(timing.actionGymState(s)?.playerVisits || {}).flat().map(v => v.id),
  ...timing.currentRouteActions(s).map(v => v.actionId)
];

function usedThisGym(s,playerId){
  return (timing.actionGymState(s)?.playerVisits?.[playerId]||[]).some(v=>v.locationId===location&&!v.undone);
}
function unavailable(s,player){
  const gym = timing.actionGymState(s), decision = timing.actionDecisionContext(s);
  if (!gym || timing.phaseFor(s) !== 'action' || decision.operation || timing.blockingActivity(s) ||
      timing.activeDestinationCommit(gym) || (!(s.testingTools?.freeMode || s.testingTools?.ignoreTurnOrder) && decision.currentPlayerId !== player.id) ||
      timing.actionUsed(gym,player.id,s) >= timing.actionAllowanceForLocation(s,player.id,location))
    return 'Paint requires an available Action on your turn.';
  if (usedThisGym(s,player.id)) return 'Paint was already used this Gym.';
}
function copyOptions(game,id){
  const s=game.state,player=s.players.find(p=>p.id===id);
  if(!player||unavailable(s,player))return [];
  const tokens=require('./class-paint-token'),pokemon=require('./class-paint-pokemon');
  // Exclude ambiguous records without generating a copy for every candidate.
  function unique(rows){
    const counts=new Map();
    for(const row of rows)counts.set(row.id,(counts.get(row.id)||0)+1);
    return row=>counts.get(row.id)===1;
  }
  const oneToken=unique(s.players.flatMap(p=>p.inventory||[])),oneMon=unique(s.pokemonRecords||[]);
  return s.players.flatMap(owner=>{
    if(owner.id===id)return [];
    const inventoryIds=tokens.candidates(s,owner).filter(oneToken).map(r=>r.id);
    if(!inventoryIds.length)return [];
    const pokemonIds=pokemon.candidates(s,owner.id).filter(oneMon).map(r=>r.id);
    return pokemonIds.length?[{id:owner.id,inventoryIds,pokemonIds}]:[];
  });
}
function execute(game,userId,c,now,copySource) {
  const fail = (status,error) => ({ok:false,status,error});
  if (!userId || !require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))
    return fail(userId ? 403 : 401,'Only the controlling Trainer can use Paint.');
  const ids = [c.playerId,c.targetPlayerId,c.pokemonId,c.inventoryId,c.requestId];
  if (!ids.every(id => typeof id === 'string' && id.trim() && id.length <= 200) ||
      Object.keys(c).some(k => !['command','playerId','targetPlayerId','pokemonId','inventoryId','requestId','clientId','expectedVersion'].includes(k)))
    return fail(400,'Choose one rival, one Pokémon and one Token.');
  const fingerprint = JSON.stringify(['paint',...ids.slice(0,-1)]);
  const prior = game.temporaryActionReceipts?.find(r => r.id === c.requestId && r.userId === userId);
  if (prior) return prior.fingerprint === fingerprint ? {ok:true,duplicate:true,game,outcome:prior.outcome} : fail(409,'Request identity changed.');
  if (game.version !== c.expectedVersion) return fail(409,'Refresh before using Paint.');
  const next = structuredClone(game), s = next.state, player = s.players.find(p => p.id === c.playerId);
  const source = copySource||require('./class-ability-source').forAbility(s,c.playerId,'painter.paint');
  if (!source?.record) return fail(409,'An active Painter is required.');
  const reason=unavailable(s,player);
  if(reason)return fail(409,reason);
  const visits=(timing.actionGymState(s).playerVisits[player.id] ||= []);
  const id = randomUUID();
  try {
    const pair = require('./class-paint-pokemon').preparePair(s,{...c,sourceId:id,copyId:randomUUID(),classInstanceId:source.instanceId},now);
    s.pokemonRecords.push(pair.pokemon);
    (player.inventory ||= []).push(pair.token);
    (s.lingeringStatuses ||= []).push(...pair.statuses);
    roster.syncOwnershipLists(s,player.id);
    const forcedChanges=attachForcedSlot(s,player,pair,now);
    const visit = {id,playerId:player.id,locationId:location,locationName:'Paint',serviceId:'paint',serviceLabel:'Paint',
      actionCost:1,series:s.series,gym:Number(s.gym),phase:'action',createdAt:now,actionOperationStatus:'completed'};
    visits.push(visit);
    timing.recordActionGrant(s,player.id,visit,location);
    const outcome = {summary:'Painted '+require('./team-form-rules').committedSpecies(pair.pokemon)+' and '+pair.token.name+'.'};
    (s.log ||= []).unshift({id,playerId:player.id,player:player.name,category:'action',type:'painter-paint',action:'class',
      actionVisitId:id,series:s.series,gym:s.gym,phase:'action',timestamp:now,item:outcome.summary,undoable:true,
      undoData:{actionType:'undoPaint',playerId:player.id}});
    (next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push({id,visitId:id,type:'undoPaint',status:'available',
      playerId:player.id,series:s.series,gym:s.gym,visitIds:visitIds(s),pair:structuredClone(pair),
      ...(forcedChanges.length?{forcedChanges}:{})});
    require('./acquisition-history').record(game,next,'paint',next.undoFoundation.decisions.at(-1));
    if(!copySource)require('./class-actor-roles').commit(game,next,c.playerId,'painter.paint',next.undoFoundation.decisions.find(d=>d.id===id));
    (next.temporaryActionReceipts ||= []).push({id:c.requestId,userId,fingerprint,outcome});
    next.version++;
    next.updatedAt = now;
    return {ok:true,game:next,outcome};
  } catch (error) { return fail(409,error.message); }
}

function reason(game,d) {
  const s = game.state, pair = d.pair, gym = timing.actionGymState(s);
  if (!gym || s.series !== d.series || s.gym !== d.gym || timing.phaseFor(s) !== 'action' ||
      timing.activeDestinationCommit(gym) || timing.actionDecisionContext(s).operation || timing.blockingActivity(s) || !equal(visitIds(s),d.visitIds))
    return 'Undo later Actions before refunding Paint.';
  if(d.forcedChanges?.some(row=>!forcedFieldMatches(s,row)))return 'Undo later changes to the forced team before refunding Paint.';
  if (!d.forcedChanges && (s.teambuilder?.buildsByPlayerId?.[d.playerId] || []).some(build =>
    build.slots?.some(slot => slot?.pokemonRecordId === pair.pokemon.id)))
    return 'Remove the Painted Pokémon from your team draft before undoing Paint.';
  const mon = s.pokemonRecords.find(p => p.id === pair.pokemon.id);
  const token = s.players.find(p => p.id === d.playerId)?.inventory?.find(i => i.id === pair.token.id);
  const statuses = s.lingeringStatuses.filter(row => row.targetPokemonId === pair.pokemon.id);
  // Older Paint receipts omitted the creation phase. Saving in the browser
  // hydrates that field to the Action Phase on the live status.
  const withPhase = rows => rows.map(row => ({phase:'action',...row}));
  if (!equal(mon,pair.pokemon) || !equal(token,pair.token) || !equal(withPhase(statuses),withPhase(pair.statuses)))
    return 'Undo later changes to the Painted copies first.';
  return '';
}

function reverse(game,d) {
  const s = game.state, player = s.players.find(p => p.id === d.playerId), gym = timing.actionGymState(s);
  for(const row of d.forcedChanges||[]){
    const owner=row.path.slice(0,-1).reduce((record,key)=>record[key],s);
    if(row.before===null)delete owner[row.path.at(-1)];
    else owner[row.path.at(-1)]=structuredClone(row.before);
  }
  s.pokemonRecords = s.pokemonRecords.filter(p => p.id !== d.pair.pokemon.id);
  player.inventory = player.inventory.filter(i => i.id !== d.pair.token.id);
  s.lingeringStatuses = s.lingeringStatuses.filter(row => !d.pair.statuses.some(status => status.id === row.id));
  gym.playerVisits[player.id] = gym.playerVisits[player.id].filter(v => v.id !== d.id);
  roster.syncOwnershipLists(s,player.id);
}
module.exports = {execute,reason,reverse,copyOptions,usedThisGym};
