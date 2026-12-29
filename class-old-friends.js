'use strict';
const equal=require('node:util').isDeepStrictEqual;
const veteran=require('./class-veteran-runtime'),effects=require('./token-control-effects');
const key=s=>`${s.series}:G${s.gym}`;
const locked=(game,id)=>game.state.battleTeams?.[key(game.state)]?.[id]?.locked||game.serverLockedTeams?.[key(game.state)]?.includes(id);
function used(game,id){
  const s=game.state;
  return Object.values(s.oldFriendsSelections||{}).some(r=>r.playerId===id&&r.series===s.series&&r.gym===s.gym);
}
function view(game,id,copySource){
  const s=game.state,c=(copySource||require('./class-ability-source').forAbility(s,id,'veteran.old-friends',effects))?.record,phase=s.phaseState?.[key(s)];
  if(!c||phase?.currentPhase!=='battle'||phase.battlePhase?.substep!=='teamPreparation'||
      locked(game,id)||used(game,id))return null;
  const donorIds=(s.pokemonRecords||[]).filter(p=>p.trainerId===id&&p.rosterType==='Legacy'&&!['Released','Removed'].includes(p.status)).map(p=>p.id);
  const build=s.teambuilder?.buildsByPlayerId?.[id]?.find(b=>b.id===s.teambuilder.activeBuildByPlayerId?.[id]);
  const recipients=require('./team-rule-context').battleRoster(s,id).filter(p=>build?.slots?.some(slot=>slot.pokemonRecordId===p.id)).map(p=>p.id);
  return donorIds.length&&recipients.length?{playerId:id,donorIds,recipientIds:recipients,usedMoves:Object.values(s.oldFriendsSelections||{}).filter(r=>r.playerId===id&&r.sourceRefId===c.instanceId).flatMap(r=>r.moveNames),paydayCost:0}:null;
}
function canGrant(game,id,option){
  const s=game.state,owner=s.players.find(p=>p.id===id);
  const context=require('./server-team-rules').createValidationContext(s);
  return option.donorIds.some(donorId=>knownMoves(context,s.pokemonRecords.find(p=>p.id===donorId),owner,option).length>0);
}
function copyOptions(game,id,actor){
  const option=view(game,id,actor);
  if(!option)return;
  const s=game.state,context=require('./server-team-rules').createValidationContext(s);
  const owner=s.players.find(p=>p.id===id);
  const donors=option.donorIds.map(donorId=>{
    const donor=s.pokemonRecords.find(p=>p.id===donorId);
    return {id:donorId,moves:knownMoves(context,donor,owner,option).map(m=>m.name).sort()};
  }).filter(d=>d.moves.length);
  if(donors.length)return {donors,recipientIds:option.recipientIds};
}
function knownMoves(context,donor,owner,option){
  const used=new Set(option.usedMoves.map(m=>m.toLowerCase()));
  return context.legalMoveOptionsForPokemon(donor,owner,{pokemonRecord:donor}).filter(m=>!used.has(m.name.toLowerCase()));
}
function checkpoint(s,id){
 const p=s.players.find(p=>p.id===id),stats=['hp','atk','def','spa','spd','spe'];
 const secondary=s.doubleMajor?.byPlayerId?.[id];
 const builds=(s.teambuilder?.buildsByPlayerId?.[id]||[]).map(b=>({id:b.id,slots:(b.slots||[]).filter(slot=>slot.pokemonRecordId||slot.databaseSpeciesName).map(slot=>({pokemonRecordId:slot.pokemonRecordId||'',species:slot.selectedBattleSpecies||require('./team-form-rules').committedSpecies(s.pokemonRecords.find(p=>p.id===slot.pokemonRecordId))||slot.databaseSpeciesName||'',moves:(slot.moves||[]).filter(Boolean),ability:slot.ability||'',item:slot.item||'',itemInventoryItemId:slot.itemInventoryItemId||'',nature:slot.nature||'',teraType:slot.teraType||'',badges:slot.assignedBadgePoints||0,inheritanceDonorId:slot.inheritanceDonorId||'',evs:stats.map(k=>slot.evs?.[k]||0),ivs:stats.map(k=>slot.ivs?.[k]??31)}))}));
 return structuredClone({owned:s.classStateByPlayerId?.[id],...(secondary?.className==='Veteran'?{secondaryInstanceId:secondary.instanceId}:{}),selections:Object.fromEntries(Object.entries(s.oldFriendsSelections||{}).filter(([,r])=>r.playerId===id)),player:{balance:p.balance,trainerClass:p.trainerClass,trainerClassInstanceId:p.trainerClassInstanceId},builds,activeBuild:s.teambuilder?.activeBuildByPlayerId?.[id]||'',team:s.battleTeams?.[key(s)]?.[id]||null});
}
function execute(game,userId,c,now,copySource){
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only this Trainer may choose Old Friends.',403);
  if(c.command!=='old-friends'||![c.requestId,c.donorId,c.pokemonId,c.move].every(v=>typeof v==='string'&&v.trim()&&v.length<=160))return fail('Choose a Legacy donor, move and team Pokémon.',400);
  const fingerprint=JSON.stringify([c.playerId,c.donorId,c.pokemonId,c.move]),prior=game.oldFriendsReceipts?.find(r=>r.id===c.requestId);
  if(prior)return prior.userId===userId&&prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request belongs to a different choice.');
  if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail('Refresh before choosing Old Friends.');
  const option=view(game,c.playerId,copySource);
  if(!option?.donorIds.includes(c.donorId)||!option.recipientIds.includes(c.pokemonId))return fail('Choose an owned Legacy donor and a Pokémon on your current team.');
  if(require('./provisional-declaration-runtime').blockingActivity(game.state))return fail('Finish the pending interaction first.');
  const context=require('./server-team-rules').createValidationContext(game.state),donor=game.state.pokemonRecords.find(p=>p.id===c.donorId),owner=game.state.players.find(p=>p.id===c.playerId);
  const move=knownMoves(context,donor,owner,option).find(m=>m.name.toLowerCase()===c.move.toLowerCase());
  if(!move)return fail('Choose a known Legacy move not previously selected during this Veteran tenure.');
  // Old Friends grants the owner's team temporary access. It does not negatively
  // affect a Payday owner, so it owes no hostile-effect activation fee.
  const next=structuredClone(game),s=next.state,id='old-friends:'+require('node:crypto').randomUUID();
  const before=checkpoint(s,c.playerId),source=copySource||require('./class-ability-source').forAbility(s,c.playerId,'veteran.old-friends',effects);
  const actorSource=copySource?'quick':source.roleId?'role':null;
  (s.oldFriendsSelections||={})[id]={id,playerId:c.playerId,pokemonRecordId:c.pokemonId,sourceType:'class',sourceName:'Old Friends',sourceLabel:'Old Friends',sourceRefId:source.instanceId,...(actorSource?{actorSource,activationId:id}:{}),mode:'specific-moves',moveNames:[move.name],duration:'gym',series:s.series,gym:s.gym,status:'active'};
  (s.log||=[]).unshift({id,type:'old-friends',action:'class',category:'classes',playerId:c.playerId,playerIds:[c.playerId],series:s.series,gym:s.gym,phase:'battle',timestamp:now,item:'Selected Old Friends move access for this Gym.',undoable:true});
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoOldFriends',playerId:c.playerId,series:s.series,gym:s.gym,status:'available',paydayPaymentId:'',before,after:checkpoint(s,c.playerId)});
  if(actorSource==='role'){
    const decision=next.undoFoundation.decisions.at(-1);
    require('./class-actor-roles').commit(game,next,c.playerId,'veteran.old-friends',decision);
    decision.after=checkpoint(s,c.playerId);
  }
  (next.oldFriendsReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function restore(game,d){const s=game.state;s.oldFriendsSelections={...Object.fromEntries(Object.entries(s.oldFriendsSelections||{}).filter(([,r])=>r.playerId!==d.playerId)),...structuredClone(d.before.selections)};s.classStateByPlayerId[d.playerId]=structuredClone(d.before.owned);Object.assign(s.players.find(p=>p.id===d.playerId),structuredClone(d.before.player));}
function reason(game,d){
  if(locked(game,d.playerId))return 'Undo Team Lock before Old Friends.';
  if(key(game.state)!==`${d.series}:G${d.gym}`||!equal(checkpoint(game.state,d.playerId),d.after))return 'Undo dependent team or Trainer changes before Old Friends.';
  if(d.paydayPaymentId){const draft=structuredClone(game);restore(draft,d);return require('./payday-costs').undoReason(draft,d.paydayPaymentId);}return '';
}
function reverse(game,d){restore(game,d);if(d.paydayPaymentId){const refunded=require('./payday-costs').reverse(game,d.paydayPaymentId);game.state.players=refunded.state.players;game.state.moneyLedger=refunded.state.moneyLedger;game.paydayPaymentReceipts=refunded.paydayPaymentReceipts;}}
function snapshotConflict(game,incoming){return !equal(game.state?.oldFriendsSelections||{},incoming.oldFriendsSelections||{})?'Old Friends choices require server commands.':'';}
module.exports={view,used,canGrant,copyOptions,execute,reason,reverse,snapshotConflict};
