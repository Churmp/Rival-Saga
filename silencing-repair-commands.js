"use strict";
const effects=require('./token-control-effects.js'),authority=require('./room-authority.js');
const equal=require('node:util').isDeepStrictEqual;
const clone=structuredClone;
function lockedOutsideRevision(state,playerId){
 const key=state.series+':G'+Number(state.gym),phase=state.phaseState?.[key];
 return state.battleTeams?.[key]?.[playerId]?.locked &&
   !(phase?.currentPhase==='battle' && ['sabotage','teamPreview'].includes(phase.battlePhase?.substep));
}
function active(state,id){return effects.activeStatuses(state,{series:state.series,gym:state.gym,phase:require('./provisional-declaration-runtime.js').phaseFor(state)},s=>s.id===id && s.type==='curse-silencing')[0];}
function keepMoves(slot,names){
 const moves=[...names,'',''];
 if(Array.isArray(slot.moveProvenance)){
  slot.moveProvenance=moves.map(move=>move?slot.moveProvenance[slot.moves.indexOf(move)]||{}:{});
 }
 slot.moves=moves;
}
function open(state,statusIds,now,onlyPlayer=''){
 const builder=state.teambuilder ||= {};builder.setRepairByStatusId ||= {};builder.buildsByPlayerId ||= {};builder.activeBuildByPlayerId ||= {};
 for(const id of statusIds){const status=active(state,id);if(!status)continue;
  const legacy=builder.setRepairByStatusId[id];
  if(legacy && !legacy.serverOwned)delete builder.setRepairByStatusId[id];
  status.payload ||= {};
  delete status.payload.chosenMoveNamesByBuildId;
  for(const player of state.players || []){
   if(onlyPlayer && player.id!==onlyPlayer)continue;
   if(lockedOutsideRevision(state,player.id))continue;
   const team=state.battleTeams?.[`${state.series}:G${state.gym}`]?.[player.id];
   const affectedPokemon=(state.pokemonRecords || []).filter(p=>p.trainerId===player.id && effects.standardCurseTarget(state,p).ok && effects.statusAffectsPokemon(status,p));
   const ids=new Set(affectedPokemon.map(p=>p.id));
   const builds=builder.buildsByPlayerId[player.id] ||= [];
   let current=builds.find(b=>b.id===builder.activeBuildByPlayerId[player.id]);
   const locked=(team?.locked ? team.lockedSlots : []) || [];
   const needs=locked.filter(s=>ids.has(s.pokemonRecordId) && (s.setSnapshot?.moves || []).filter(Boolean).length>2);
   if(needs.length && (!current || needs.some(s=>!(current.slots || []).some(d=>d.pokemonRecordId===s.pokemonRecordId)))){
    current={id:`silencing-recovery:${id}:${player.id}`,playerId:player.id,series:state.series,gym:Number(state.gym),slots:locked.map(s=>({...clone(s.setSnapshot),pokemonRecordId:s.pokemonRecordId,selectedBattleSpecies:s.selectedBattleSpecies,assignedBadgePoints:s.assignedBadgePoints || 0}))};
    builds.push(current);builder.activeBuildByPlayerId[player.id]=current.id;
   }
   for(const slot of needs){const draft=current.slots.find(s=>s.pokemonRecordId===slot.pokemonRecordId);draft.moves=clone(slot.setSnapshot.moves);}
   const rows=builds.flatMap(build=>(build.slots || []).flatMap((slot,slotIndex)=>ids.has(slot.pokemonRecordId) && (slot.moves || []).filter(Boolean).length>2 ? [{playerId:player.id,buildId:build.id,slotIndex,rosterInstanceId:slot.pokemonRecordId,moveNames:slot.moves.filter(Boolean),status:'required'}]:[]));
   const key=`${id}:${player.id}`;
   builder.setRepairByStatusId[key]={id:key,sourceStatusId:id,playerId:player.id,serverOwned:true,repairType:'silencingMoveChoice',maxMoves:2,status:rows.length?'required':'completed',affectedBuilds:rows,updatedAt:now};
  }
  status.payload.repairStatus=Object.values(builder.setRepairByStatusId).some(r=>r.sourceStatusId===id && r.status==='required')?'required':'completed';
 }
}
function execute(game,userId,input,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to choose your moves.');
 if(!authority.controlledTrainerIds(game,userId).includes(input.playerId))return fail(403,'Only the assigned Trainer can choose these moves.');
 if(!['silencing-choice','silencing-recover'].includes(input.command) || typeof input.requestId!=='string' || !input.requestId || input.requestId.length>160 || typeof input.sourceStatusId!=='string')return fail(400,'Choose an exact Silencing repair.');
 const fingerprint=JSON.stringify([input.command,input.playerId,input.sourceStatusId,input.buildId,input.slotIndex,input.rosterInstanceId,input.moveNames]);
 const receipt=(game.silencingRepairReceipts || []).find(r=>r.userId===userId && r.requestId===input.requestId);
 if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'This request already belongs to a different move choice.');
 if(input.expectedVersion!==game.version)return fail(409,'The game changed. Reload before confirming.');
 const status=active(game.state,input.sourceStatusId);if(!status)return fail(409,'This Silencing effect is no longer active.');
 if(lockedOutsideRevision(game.state,input.playerId))return fail(409,'Locked sets can be revised only during Sabotage or Team Reveal.');
 const next=clone(game),state=next.state,key=`${status.id}:${input.playerId}`;
 if(input.command==='silencing-recover')open(state,[status.id],now,input.playerId);
 else {
  const repair=state.teambuilder?.setRepairByStatusId?.[key];
  const rows=(repair?.affectedBuilds || []).filter(r=>r.buildId===input.buildId && r.slotIndex===input.slotIndex && r.rosterInstanceId===input.rosterInstanceId && r.status==='required');
  if(!repair?.serverOwned || rows.length!==1)return fail(409,'Restore the current move choice before confirming.');
  const row=rows[0],pokemon=state.pokemonRecords.filter(p=>p.id===row.rosterInstanceId);
  if(pokemon.length!==1 || pokemon[0].trainerId!==input.playerId || !effects.standardCurseTarget(state,pokemon[0]).ok || !effects.statusAffectsPokemon(status,pokemon[0]))return fail(409,'This Pokemon is no longer an eligible owned target.');
  const build=(state.teambuilder.buildsByPlayerId[input.playerId] || []).find(b=>b.id===row.buildId),slot=build?.slots?.[row.slotIndex];
  if(slot?.pokemonRecordId!==row.rosterInstanceId || !equal((slot.moves || []).filter(Boolean),row.moveNames))return fail(409,'The saved moves changed. Restore the current choice.');
  if(!Array.isArray(input.moveNames) || input.moveNames.length!==2 || new Set(input.moveNames.map(n=>String(n).toLowerCase())).size!==2 || input.moveNames.some(n=>!row.moveNames.includes(n)))return fail(400,'Choose two different moves from this set.');
  keepMoves(slot,input.moveNames);build.updatedAt=now;
  const team=state.battleTeams?.[`${state.series}:G${state.gym}`]?.[input.playerId];
  if(team?.locked && state.teambuilder.activeBuildByPlayerId[input.playerId]===build.id){
   const locked=team.lockedSlots.filter(s=>s.pokemonRecordId===row.rosterInstanceId);
   if(locked.length!==1 || !equal((locked[0].setSnapshot?.moves || []).filter(Boolean),row.moveNames))return fail(409,'The locked set changed. Restore the current choice.');
   keepMoves(locked[0].setSnapshot,input.moveNames);
  }
  row.status='completed';row.chosenMoveNames=clone(input.moveNames);row.completedAt=now;
  repair.status=repair.affectedBuilds.some(r=>r.status==='required')?'required':'completed';
  state.lingeringStatuses.find(s=>s.id===status.id).payload.repairStatus=Object.values(state.teambuilder.setRepairByStatusId).some(r=>r.sourceStatusId===status.id && r.status==='required')?'required':'completed';
 }
 const entry={id:`silencing-choice:${input.requestId}`,type:'silencing-choice',action:'token',category:'tokens',item:input.command==='silencing-choice'?'A Trainer confirmed their Silencing move choice.':'A Trainer restored their Silencing move choice.',playerIds:[input.playerId],linkedEventId:status.sourceEffectId,responseId:'silencing-choice',timestamp:now,undoable:true};
 (state.log ||= []).unshift(entry);
 // Only original server-owned roots support causal choice undo. Legacy recovery
 // remains possible without fabricating a declaration or a Token refund.
 if(status.martyrdomOriginId)(next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push(require('./class-martyrdom-transaction').captureRepair(game,next,entry,status));
 else if(status.currentTransferId)(next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push(require('./class-current-transfer-curse').captureChoice(game,next,entry,status));
 else if(state.interactionEvents?.some(e=>e.id===status.sourceEffectId)) (next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push(require('./referee-resolution-undo.js').capture(game,next,entry));
 (next.silencingRepairReceipts ||= []).push({userId,requestId:input.requestId,fingerprint});next.version=game.version+1;next.updatedAt=now;
 return {ok:true,game:next};
}
function snapshotConflict(game,state){
 const before=game.state?.teambuilder?.setRepairByStatusId || {},after=state.teambuilder?.setRepairByStatusId || {};
 for(const key of new Set([...Object.keys(before),...Object.keys(after)])) if((before[key]?.serverOwned || after[key]?.serverOwned) && !equal(before[key],after[key]))return 'Silencing choices require their authenticated server command.';
 return '';
}
module.exports={open,execute,snapshotConflict};
