"use strict";
const {randomUUID}=require("node:crypto");
const {isDeepStrictEqual}=require("node:util");
const authority=require("./room-authority.js");
const roster=require("./team-rule-context.js");
const perks=require("./perk-runtime.js");
function execute(game,userId,command,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,"Sign in before preparing a Reserve lineup.");
 if(!authority.controlledTrainerIds(game,userId).includes(command.playerId))return fail(403,"This Trainer is not assigned to your account.");
 if(command.command!=="prepare-reserve" || ![command.requestId,command.gymId,command.battleId,command.reserveId].every(value=>typeof value==='string'&&value.length>0&&value.length<=160))return fail(400,"A Gym, battle, Reserve and request ID are required.");
 const fingerprint=JSON.stringify([command.command,command.playerId,command.gymId,command.battleId,command.reserveId]);
 const receipt=(game.playerTeamReceipts || []).find(entry=>entry.userId===userId&&entry.requestId===command.requestId);
 if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,"Request ID already used for another team command.");
 if(!Number.isInteger(command.expectedVersion)||command.expectedVersion!==game.version)return fail(409,"The game changed. Refresh before preparing the lineup.");
 const state=game.state||{},gymId=state.series+':G'+Number(state.gym),phase=state.phaseState?.[gymId];
 if(command.gymId!==gymId||phase?.currentPhase!=="battle"||!["teamPreview","rivalBattles"].includes(phase.battlePhase?.substep))return fail(409,"Prepare Reserve lineups after Team Preview and before a Rival Battle starts.");
 const format=game.formatTeamLedger?.[gymId];
 if(format&&format.stage!=='completed')return fail(409,"Finish the Party choices before preparing a Reserve lineup.");
 if(!roster.reserveRegistration(state,command.playerId))return fail(409,"Reserve Registration is unavailable for this Gym.");
 const battle=(state.battleSchedules?.[gymId]?.generatedBattles||[]).find(entry=>!entry.battleRecordId&&[entry.player1Id,entry.player2Id].includes(command.playerId));
 if(!battle||battle.id!==command.battleId||!require('./battle-preparation-commands').canPrepareBattle(game,gymId,battle))
   return fail(409,"Prepare the next unstarted Rival Battle.");
 if((phase.battlePhase.revisionWindows||[]).some(window=>window.status==='open'&&window.affectedPlayerId===command.playerId))return fail(409,"Finish the pending team revision before preparing your battle six.");
 const team=state.battleTeams?.[gymId]?.[command.playerId],ids=(team?.lockedSlots||[]).map(slot=>slot.pokemonRecordId).filter(Boolean);
 const testing=require('./limit-testing'),count=testing.capacity(state,command.playerId,7);
 if(ids.some(id=>roster.retired(state,id)))return fail(409,'Forced Retirement prevents this Pokémon from joining the lineup.');
 if(!team?.locked||ids.length!==count||new Set(ids).size!==count||testing.slotError(state,command.playerId,team.lockedSlots)||!ids.includes(command.reserveId))return fail(409,"Choose a Reserve from the registered Pokémon in available slots.");
 const previous=team.rangerReserve||{currentIds:[],reserveId:'',swaps:[],preparedBattles:{}};
 if(previous.preparedBattles?.[battle.id])return fail(409,"The lineup for this battle is already locked.");
 const player=state.players.find(entry=>entry.id===command.playerId);
 const swap=Boolean(previous.reserveId&&previous.reserveId!==command.reserveId);
 if(swap&&(previous.swaps||[]).length>=perks.reserveSwapLimit(state,player.id))return fail(409,"No Reserve swaps remain this Gym.");
 const next=structuredClone(game),reserve=structuredClone(previous);reserve.swaps||=[];reserve.preparedBattles||={};
 if(swap)reserve.swaps.push({battleId:battle.id,incomingId:reserve.reserveId,outgoingId:command.reserveId});
 reserve.reserveId=command.reserveId;reserve.currentIds=ids.filter(id=>id!==command.reserveId);
 const leadError=require('./open-leads').lineupError(game,player.id,reserve.currentIds);if(leadError)return fail(409,leadError);
 reserve.preparedBattles[battle.id]={pokemonIds:[...reserve.currentIds],reserveId:command.reserveId,preparedAt:now};
 if(count<7){
   reserve.slotPokemonIds=testing.reservePositions(team,command.reserveId);
   reserve.currentIds=reserve.slotPokemonIds.filter(Boolean);
   Object.assign(reserve.preparedBattles[battle.id],{pokemonIds:[...reserve.currentIds],slotPokemonIds:[...reserve.slotPokemonIds]});
 }
 next.state.battleTeams[gymId][player.id].rangerReserve=reserve;
 next.playerTeamReceipts||=[];next.playerTeamReceipts.push({userId,requestId:command.requestId,fingerprint});
 next.roomHistory||=[];next.roomHistory.push({id:randomUUID(),type:'ranger-reserve-lineup',actorUserId:userId,playerId:player.id,gymId,battleId:battle.id,createdAt:now});
 const hidden=require('./gameplay-visibility').hiddenInformation(state,gymId)||require('./team-preview-modifiers').partialSource(state,gymId);
 next.state.log||=[];next.state.log.unshift({id:randomUUID(),timestamp:now,series:state.series,gym:state.gym,phase:'battle',action:'battle',category:'battle',type:'ranger-reserve-lineup',playerId:player.id,player:player.name||player.id,item:'Locked the battle six'+(swap?' with a Reserve swap.':'.'),
   ...(hidden?{}:{pokemonIds:[...reserve.currentIds]}),scheduledBattleId:battle.id});
 next.version=Number(game.version||0)+1;next.updatedAt=now;return {ok:true,duplicate:false,game:next};
}
function snapshotConflict(game,incoming){
 if(!authority.linked(game)||!game.state)return '';
 const before=game.state.battleTeams||{},after=incoming.battleTeams||{};
 for(const gymId of new Set([...Object.keys(before),...Object.keys(after)]))for(const playerId of new Set([...Object.keys(before[gymId]||{}),...Object.keys(after[gymId]||{})])){
  if(!isDeepStrictEqual(before[gymId]?.[playerId]?.rangerReserve,after[gymId]?.[playerId]?.rangerReserve))return 'Use the player team command to prepare a Reserve lineup.';
 }
 return '';
}
module.exports={execute,snapshotConflict};
