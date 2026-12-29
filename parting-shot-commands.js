'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const authority=require('./room-authority');
const swap=require('./parting-shot-authority');
function prepare(game,userId,command,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to prepare Parting Shot.');
 if(!authority.controlledTrainerIds(game,userId).includes(command.playerId))return fail(403,'This Trainer is not assigned to your account.');
 if(command.command!=='prepare-parting-shot'||typeof command.requestId!=='string'||!command.requestId.trim()||command.requestId.length>160||typeof command.activityId!=='string')return fail(400,'A Parting Shot declaration and request are required.');
 const identity=JSON.stringify([userId,command.playerId,command.activityId,...(command.curseId?[command.curseId]:[])]);
 const receipt=(game.privateGameplayReceipts||[]).find(r=>r.kind==='parting-shot-prepare'&&r.requestId===command.requestId&&r.userId===userId);
 if(receipt)return receipt.identity===identity&&equal(receipt.inputSet,command.incomingSet)?{ok:true,duplicate:true,game}:fail(409,'This preparation request was already used.');
 if(!Number.isInteger(command.expectedVersion)||command.expectedVersion!==game.version)return fail(409,'The game changed. Refresh before preparing the replacement.');
 const state=game.state,activity=state.interactionEvents?.find(e=>e.id===command.activityId);
 if(!activity||activity.actorPlayerId!==command.playerId||activity.status!=='open'||activity.payload?.effectContractId!=='parting-shot'||activity.payload.declarationStage!=='provisional')return fail(409,'Choose your pending Parting Shot declaration.');
 const ids=activity.payload.draftSelections?.targetPokemonIds;
 if(!Array.isArray(ids)||ids.length!==2)return fail(409,'Choose the outgoing and incoming Pokemon first.');
 const input={playerId:command.playerId,outgoingPokemonId:ids[0],incomingPokemonId:ids[1]};
 const prepared=swap.prepare(game,input,command.incomingSet,now);if(!prepared.ok)return fail(409,prepared.reason);
 const choice=require('./class-curtain-call').selection(state,input,command.curseId);
 if(choice.error)return fail(409,choice.error);
 const next=structuredClone(game),gymId=prepared.gymId;
 next.privateGameplayRecords=(next.privateGameplayRecords||[]).filter(r=>r.kind!=='parting-shot-preparation'||r.sourceEffectId!==activity.id);
 next.privateGameplayRecords.push({...choice,kind:'parting-shot-preparation',sourceEffectId:activity.id,recipientPlayerId:command.playerId,gymId,input,baseTeam:structuredClone(state.battleTeams[gymId][command.playerId]),incomingSet:structuredClone(command.incomingSet),preparedAt:now});
 (next.privateGameplayReceipts||=[]).push({kind:'parting-shot-prepare',userId,requestId:command.requestId,identity,inputSet:structuredClone(command.incomingSet)});
 next.version=Number(game.version||0)+1;next.updatedAt=now;
 return {ok:true,duplicate:false,game:next};
}
function preparedForResolution(game,activity,now){
 const matches=(game.privateGameplayRecords||[]).filter(r=>r.kind==='parting-shot-preparation'&&r.sourceEffectId===activity.id);
 if(matches.length!==1)return {ok:false,reason:'Prepare the incoming set before confirming Parting Shot.'};
 const record=matches[0],ids=activity.payload?.targetPokemonIds;
 if(record.recipientPlayerId!==activity.actorPlayerId||record.gymId!==game.state.series+':G'+Number(game.state.gym)||!Array.isArray(ids)||ids.length!==2||ids[0]!==record.input.outgoingPokemonId||ids[1]!==record.input.incomingPokemonId)return {ok:false,reason:'The prepared replacement no longer matches this declaration.'};
 if(!equal(record.baseTeam,game.state.battleTeams?.[record.gymId]?.[activity.actorPlayerId]))return {ok:false,reason:'The locked Party changed after preparation. Prepare the replacement again.'};
 return swap.prepare(game,record.input,record.incomingSet,now);
}
function reconfirm(game,userId,command,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to reconfirm your Party.');
 if(!authority.controlledTrainerIds(game,userId).includes(command.playerId))return fail(403,'This Trainer is not assigned to your account.');
 if(typeof command.requestId!=='string'||!command.requestId.trim()||command.requestId.length>160||typeof command.activityId!=='string')return fail(400,'A declaration and request are required.');
 const fingerprint=JSON.stringify([command.playerId,command.activityId]);
 const old=(game.playerTeamReceipts||[]).find(r=>r.kind==='parting-shot-reconfirm'&&r.userId===userId&&r.requestId===command.requestId);
 if(old)return old.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'This request was already used.');
 if(command.expectedVersion!==game.version)return fail(409,'Refresh before reconfirming the Party.');
 const gymId=game.state.series+':G'+Number(game.state.gym),phase=game.state.phaseState?.[gymId];
 const event=game.state.interactionEvents?.find(e=>e.id===command.activityId);
 if(phase?.currentPhase!=='battle'||phase.battlePhase?.substep!=='teamPreview'||event?.actorPlayerId!==command.playerId||event.payload?.tokenId!=='parting-shot'||event.resolution!=='resolved'||!require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,event.id))return fail(409,'A resolved current Parting Shot is required.');
 const resolved=Object.values(game.refereeResolutionReceipts||{}).some(r=>{try{const [id,,playerId]=JSON.parse(r.identity);return id===event.id&&playerId===command.playerId&&r.resolution?.result==='resolved';}catch{return false;}});
 if(!resolved)return fail(409,'The swap has no authoritative resolution.');
 if(game.state.interactionEvents.some(e=>e.payload?.curtainParentId===event.id&&e.status==='open'))
   return fail(409,'Finish the Curtain Call response window first.');
 const window=phase.battlePhase.revisionWindows?.find(w=>w.id==='parting-shot:'+event.id&&w.status==='open'&&w.affectedPlayerId===command.playerId&&w.revisionType==='partingShotReconfirmation');
 const team=game.state.battleTeams?.[gymId]?.[command.playerId];
 const followUp=game.state.interactionEvents.find(e=>e.payload?.curtainParentId===event.id);
 if(followUp&&team?.lockedSlots?.some(slot=>(slot.setSnapshot?.moves||[]).filter(Boolean).length>2&&
   game.state.lingeringStatuses?.some(r=>r.type==='curse-silencing'&&r.sourceEffectId===followUp.id&&
    require('./token-control-effects').statusAffectsPokemon(r,require('./team-rule-context').findPokemon(game.state,slot.pokemonRecordId),
      require('./server-team-rules').ruleOptions(game.state)))))
   return fail(409,'Choose the two moves for Curtain Call before reconfirming.');
 if(!window||team?.revisionNumber!==window.expectedRevisionNumber||!equal(team.lockedSlots.map(s=>s.pokemonRecordId),window.expectedPokemonIds))return fail(409,'The revised Party changed. Reload its current confirmation.');
 const next=structuredClone(game),target=next.state.phaseState[gymId].battlePhase.revisionWindows.find(w=>w.id===window.id);
 target.status='confirmed';target.confirmedAt=now;
 (next.playerTeamReceipts||=[]).push({kind:'parting-shot-reconfirm',userId,requestId:command.requestId,fingerprint});
 (next.state.log||=[]).unshift({id:'parting-shot-confirm:'+command.requestId,playerIds:[command.playerId],linkedEventId:event.id,type:'parting-shot-reconfirmed',action:'battle',summary:'Reconfirmed the revised Battle Party.',timestamp:now});
 next.version=Number(game.version||0)+1;next.updatedAt=now;
 return {ok:true,duplicate:false,game:next};
}
module.exports={prepare,preparedForResolution,reconfirm};
