'use strict';
const authority=require('./room-authority');
const classes=require('./class-ability-source');

function nextBattle(game,playerId,gymId){
  const s=game.state,phase=s.phaseState?.[gymId];
  if(gymId!==require('./private-gameplay-delivery').gymKey(s)||phase?.currentPhase!=='battle'||
    !['teamPreview','rivalBattles'].includes(phase.battlePhase?.substep)||
    phase.battlePhase.revisionWindows?.some(w=>w.status==='open')||
    s.interactionEvents?.some(require('./interaction-situation-lifecycle').isBlocking))return;
  const battle=s.battleSchedules?.[gymId]?.generatedBattles?.find(b=>!b.battleRecordId&&[b.player1Id,b.player2Id].includes(playerId));
  if(battle?.status==='Not Started')return battle;
}
function options(game,playerId){
  const s=game.state,gymId=require('./private-gameplay-delivery').gymKey(s);
  const battle=nextBattle(game,playerId,gymId),team=s.battleTeams?.[gymId]?.[playerId];
  if(!battle||!team?.locked||team.costumeChanges?.[battle.id])return;
  const short=require('./short-match'),limited=short.source(s);
  const lineup=limited?short.record(game)?.choices[battle.id]?.[playerId]:team.rangerReserve?.preparedBattles?.[battle.id]?.pokemonIds;
  const pokemonIds=team.lockedSlots.map(slot=>slot.pokemonRecordId)
    .filter(id=>id&&(!(limited||team.rangerReserve)||lineup?.includes(id)));
  if(pokemonIds.length)return {battleId:battle.id,label:battle.label||'Next Rival Battle',pokemonIds};
}
function latest(game,playerId,gymId,battleId){
  return game.playerTeamReceipts?.findLast(r=>r.costume?.playerId===playerId&&r.costume.gymId===gymId&&r.costume.battleId===battleId)?.costume;
}
function original(game,log){
  const gymId=require('./private-gameplay-delivery').gymKey(game.state);
  const row=latest(game,log.playerId,gymId,log.scheduledBattleId);
  return !!row?.id&&row.id===log.id&&!row.undo&&!row.copied&&
    game.state.battleTeams?.[gymId]?.[log.playerId]?.costumeChanges?.[row.battleId]===row.pokemonId;
}
function execute(game,userId,command,now,copySource){
  const {playerId,battleId,gymId,pokemonId,requestId}=command;
  const fail=(error,status=409)=>({ok:false,error,status});
  if(!userId||!authority.controlledTrainerIds(game,userId).includes(playerId))return fail('Only the Trainer can choose Costume Change.',403);
  if(![requestId,battleId,pokemonId].every(id=>typeof id==='string'&&id.length&&id.length<=160))return fail('Choose a Pokémon and battle.',400);
  const fingerprint=JSON.stringify([command.command,playerId,gymId,battleId,pokemonId]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request already used.');
  const s=game.state,team=s.battleTeams?.[gymId]?.[playerId];
  if(command.expectedVersion!==game.version)return fail('Refresh before the next Rival Battle.');
  const battle=nextBattle(game,playerId,gymId);
  // The battle form preselects an unstarted match when it renders.
  if(!battle||battle.id!==battleId||battle.status!=='Not Started')return fail('Choose your next unstarted Rival Battle.');
  const previous=team?.costumeChanges?.[battleId],undo=command.command==='undo-costume-change';
  if(undo){
    if(previous!==pokemonId)return fail('Choose the saved Costume Change.');
  }else{
    if(previous||!(copySource||classes.forAbility(s,playerId,'actor.costume-change'))?.record||
      !options(game,playerId)?.pokemonIds.includes(pokemonId))return fail('Choose a Pokémon in your prepared lineup.');
  }
  const next=structuredClone(game),target=next.state.battleTeams[gymId][playerId];
  if(undo)delete target.costumeChanges[battleId];
  else (target.costumeChanges||={})[battleId]=pokemonId;
  const id=require('node:crypto').randomUUID(),copied=!!copySource;
  (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint,costume:{id,gymId,playerId,battleId,pokemonId,undo,copied}});
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({
    id,type:copied?'undoCopiedCostume':'undoCostumeChange',playerId,gymId,battleId,pokemonId,series:s.series,gym:s.gym,status:'available',
    ...(undo?{withdrawn:true}:{}),
    hadChoices:!!team.costumeChanges
  });
  (next.state.log||=[]).unshift({id,timestamp:now,series:s.series,gym:s.gym,playerId,
    type:'costume-change',action:'battle',category:'battle',scheduledBattleId:battleId,
    item:undo?'Withdrew Costume Change before battle.':'Costume Change selected for one Rival Battle. $1,000 due at settlement.',undoable:true});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function fee(game,gymId,playerId){
  const battles=new Set();
  for(const {costume} of game.playerTeamReceipts||[]){
    if(costume?.gymId!==gymId||costume.playerId!==playerId)continue;
    if(costume.undo)battles.delete(costume.battleId);
    else battles.add(costume.battleId);
  }
  return battles.size*1000;
}
function reason(game,d){
  const team=game.state.battleTeams?.[d.gymId]?.[d.playerId];
  const row=latest(game,d.playerId,d.gymId,d.battleId);
  if(!team?.locked||row?.id!==d.id||row.pokemonId!==d.pokemonId||row.copied!==(d.type==='undoCopiedCostume')||
    row.undo!==!!d.withdrawn||nextBattle(game,d.playerId,d.gymId)?.id!==d.battleId)
    return 'Restore the original pre-battle selection first.';
  if(d.withdrawn)return options(game,d.playerId)?.pokemonIds.includes(d.pokemonId)?'':'Restore the original lineup first.';
  return team.costumeChanges?.[d.battleId]===d.pokemonId?'':'Undo the later Costume Change first.';
}
function reverse(game,d){
  const team=game.state.battleTeams[d.gymId][d.playerId];
  if(d.withdrawn)(team.costumeChanges||={})[d.battleId]=d.pokemonId;
  else delete team.costumeChanges[d.battleId];
  if(!d.hadChoices&&!Object.keys(team.costumeChanges).length)delete team.costumeChanges;
  // Keep the retry receipt. The previous selection or withdrawal now determines the fee.
  delete game.playerTeamReceipts.find(r=>r.costume?.id===d.id).costume;
}
module.exports={nextBattle,execute,fee,options,original,reason,reverse};
