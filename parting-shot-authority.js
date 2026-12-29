'use strict';
const roster=require('./team-rule-context');
const rules=require('./server-team-rules');
const effects=require('./token-control-effects');
function selection(game,input){
 const fail=reason=>({ok:false,reason}),state=game.state||{},gymId=state.series+':G'+Number(state.gym),phase=state.phaseState?.[gymId];
 if(phase?.currentPhase!=='battle'||phase.battlePhase?.substep!=='teamPreview')return fail('Parting Shot is available only during Team Preview.');
 if(require('./open-leads').record(game))return fail('Parting Shot must resolve before lead selection opens.');
 if(require('./short-match').record(game))return fail('Parting Shot must resolve before Short Match lineup selection opens.');
 if(require('./gameplay-visibility').hiddenInformation(state,gymId))return fail('Parting Shot requires a revealed Team Preview target.');
 if(effects.activeStatuses(state,{series:state.series,gym:state.gym,phase:'battle',seriesOrder:state.seriesOrder||[]},s=>s.type==='curse-purge'||s.payload?.globalPurge).length)return fail('Purge cannot be evaded by replacing a Party member.');
 const players=(state.players||[]).filter(p=>p.id===input.playerId);if(players.length!==1)return fail('Choose the acting Trainer.');
 const team=state.battleTeams?.[gymId]?.[input.playerId];
 if(!team?.locked||!game.serverLockedTeams?.[gymId]?.includes(input.playerId))return fail('The Party must have an authoritative lock.');
 const slots=team.lockedSlots||[],matches=slots.filter(s=>s.pokemonRecordId===input.outgoingPokemonId);
 if(require('./team-preview-modifiers').partialChoices(game,gymId)[input.playerId]?.includes(input.outgoingPokemonId)&&!matches[0]?.revealed)
   return fail('Parting Shot requires a revealed Team Preview target.');
 if(matches.length!==1||!input.incomingPokemonId||input.incomingPokemonId===input.outgoingPokemonId||slots.some(s=>s.pokemonRecordId===input.incomingPokemonId))return fail('Choose one locked Party Pokemon and a different incoming Pokemon.');
 const incoming=roster.activeRoster(state,input.playerId).filter(p=>p.id===input.incomingPokemonId);
 if(incoming.length!==1)return fail('The incoming Pokemon must be on your Active Roster.');
 if(effects.forcedTeamRequirements(state,input.playerId,{series:state.series,gym:state.gym,phase:"battle",seriesOrder:state.seriesOrder||[]}).rosterInstanceIds.includes(input.outgoingPokemonId))return fail('A forced Party member cannot be removed.');
 return {ok:true,gymId,slotIndex:slots.indexOf(matches[0]),assignedBadgePoints:Number(matches[0].assignedBadgePoints)||0,incoming:incoming[0],team};
}
function planReplacement(game,input,selected,incomingSet,now){
 if(!selected.ok)return selected;
 if(!incomingSet||typeof incomingSet!=='object'||Array.isArray(incomingSet))return {ok:false,reason:'Prepare the incoming Pokemon’s set.'};
 const slots=selected.team.lockedSlots.map((slot,index)=>({...structuredClone(slot.setSnapshot||{}),pokemonRecordId:slot.pokemonRecordId,selectedBattleSpecies:slot.selectedBattleSpecies,assignedBadgePoints:slot.assignedBadgePoints,slotIndex:index}));
 slots[selected.slotIndex]={...structuredClone(incomingSet),pokemonRecordId:input.incomingPokemonId,assignedBadgePoints:selected.assignedBadgePoints,slotIndex:selected.slotIndex};
 const build={slots};const validation=rules.validateTeam(game.state,input.playerId,build,now);
 if(!validation.valid)return {ok:false,reason:'The replacement must leave your Party legal.',issues:validation.issues};
 return {...selected,build};
}
function plan(game,input,incomingSet,now=Date.now()){
 return planReplacement(game,input,selection(game,input),incomingSet,now);
}
// Prepare a replacement snapshot without modifying the live team. Only the
// selected slot is rebuilt; all other locked snapshots remain byte-for-byte.
function prepare(game,input,incomingSet,now){
 return prepareSelected(game,input,selection(game,input),incomingSet,now);
}
function prepareSelected(game,input,selected,incomingSet,now){
 const planned=planReplacement(game,input,selected,incomingSet,Date.parse(now));if(!planned.ok)return planned;
 const built=rules.buildLockedTeam(game.state,input.playerId,planned.build,now);
 if(!built.ok)return {ok:false,reason:built.error};
 const team=structuredClone(planned.team),slot=built.team.lockedSlots[planned.slotIndex];
 if(!slot||slot.pokemonRecordId!==input.incomingPokemonId)return {ok:false,reason:'The replacement slot could not be prepared.'};
 team.lockedSlots[planned.slotIndex]=slot;
 if(built.team.aaaExhibitionPokemonId)team.aaaExhibitionPokemonId=built.team.aaaExhibitionPokemonId;
 team.selected=team.lockedSlots.map(s=>s.pokemonRecordId);
 team.selectedBattleSpecies=team.lockedSlots.map(s=>s.selectedBattleSpecies);
 team.badgeBoosts=team.lockedSlots.map(s=>s.assignedBadgePoints);
 team.revisionNumber=built.team.revisionNumber;
 team.revisedAt=now;
 return {ok:true,gymId:planned.gymId,slotIndex:planned.slotIndex,team};
}
function revisionErrors(baseline,draft,slotIndex,incomingPokemonId){
 if(!baseline||!Array.isArray(baseline.slots)||!Array.isArray(draft?.slots)||draft.slots.length!==baseline.slots.length||!Number.isInteger(slotIndex)||!baseline.slots[slotIndex])return ['The captured Parting Shot revision is unavailable.'];
 const equal=require('node:util').isDeepStrictEqual,errors=[];
 if(!equal(baseline.adaptiveLoadout,draft.adaptiveLoadout))errors.push('Adaptive Loadout is frozen.');
 for(let i=0;i<baseline.slots.length;i++){
  const original=baseline.slots[i],changed=draft.slots[i];
  if(i!==slotIndex){if(!equal(original,changed))errors.push('Other Party slots cannot change.');continue;}
  if(changed?.pokemonRecordId!==incomingPokemonId)errors.push('Only the declared incoming Pokemon may occupy this slot.');
  if(Number(changed?.assignedBadgePoints||0)!==Number(original.assignedBadgePoints||0))errors.push('Reuse the outgoing slot’s Badge allocation.');
 }
 return [...new Set(errors)];
}
module.exports={selection,plan,prepare,prepareSelected,revisionErrors};
