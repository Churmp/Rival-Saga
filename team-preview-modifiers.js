'use strict';
const {randomInt}=require('node:crypto');
const authority=require('./room-authority');
const key=state=>`${state.series}:G${Number(state.gym)}`;

function modifier(state,id,gymId=key(state),historical=false){
  return (state.modifierInstances||[]).find(row=>row.modifierId===id&&row.gymKey===gymId&&!row.suppressed&&
    (row.status==='active'||historical&&row.status==='expired'));
}
function partialSource(state,gymId=key(state),historical=false){
  if(modifier(state,'hidden-information',gymId,historical)||modifier(state,'open-preparation',gymId,historical))return null;
  return modifier(state,'partial-preview',gymId,historical);
}
function partialChoices(game,gymId,historical=false){
  const saved=game?.partialPreviewLedger?.[gymId];
  if(!saved||saved.sourceId!==partialSource(game.state,gymId,historical)?.id)return {};
  const choices={...saved.choices};
  for(const swap of require('./pre-battle-party-swap').confirmedSwaps(game,gymId)){
    if(swap.gymId===gymId&&swap.status==='confirmed'&&choices[swap.playerId]?.includes(swap.outgoingId))
      choices[swap.playerId]=choices[swap.playerId].map(id=>id===swap.outgoingId?swap.incomingId:id);
  }
  return choices;
}
function pool(state,gymId,playerId){
  const team=state.battleTeams?.[gymId]?.[playerId];
  return team?.locked?(team.lockedSlots||[]).filter(slot=>slot.pokemonRecordId):[];
}
function validChoice(slots,ids){
  return Array.isArray(ids)&&ids.length<=2&&new Set(ids).size===ids.length&&
    ids.every(id=>typeof id==='string'&&slots.some(slot=>slot.pokemonRecordId===id));
}
function canHide(game,id,ids){
  return !require('./perk-team-reveals').committed(game,id).some(r=>ids.includes(r.pokemonId));
}
function partialPending(game){
  const state=game.state,gymId=key(state);
  if(!partialSource(state,gymId))return false;
  const choices=partialChoices(game,gymId);
  return state.players.some(player=>{
    const slots=pool(state,gymId,player.id);
    return slots.length&&(!validChoice(slots,choices[player.id])||!canHide(game,player.id,choices[player.id]));
  });
}
function choosePartial(game,userId,command,now){
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId)return fail(401,'Sign in to choose hidden Pokémon.');
  if(!authority.controlledTrainerIds(game,userId).includes(command.playerId))return fail(403,'This Trainer is not assigned to your account.');
  const state=game.state,gymId=key(state),source=partialSource(state,gymId);
  const saved=source&&game.partialPreviewLedger?.[gymId]?.sourceId===source.id?game.partialPreviewLedger[gymId]:null;
  const {pokemonIds,requestId,playerId}=command;
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160||!Array.isArray(pokemonIds))return fail(400,'Choose up to two Pokémon with a valid request ID.');
  const fingerprint=JSON.stringify([playerId,command.gymId,pokemonIds]);
  const receipt=saved?.receipts.find(row=>row.userId===userId&&row.requestId===requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request identity changed.');
  const phase=state.phaseState?.[gymId],slots=pool(state,gymId,playerId);
  if(command.expectedVersion!==game.version||command.gymId!==gymId||!source?.id||phase?.currentPhase!=='battle'||phase.battlePhase?.substep!=='sabotage')
    return fail(409,'Choose hidden Pokémon after Team Lock and before Team Preview.');
  if(!slots.length||!validChoice(slots,pokemonIds))return fail(409,'Choose up to two distinct Pokémon from your locked pool.');
  if(!canHide(game,playerId,pokemonIds))return fail(409,'Minor Inconvenience reveals cannot be hidden.');
  const record={sourceId:source.id,choices:{...saved?.choices,[playerId]:[...pokemonIds]},
    receipts:[...(saved?.receipts||[]),{userId,requestId,fingerprint}]};
  return {ok:true,game:{...game,version:game.version+1,updatedAt:now,partialPreviewLedger:{...game.partialPreviewLedger,[gymId]:record}}};
}
function captureScouting(game,draw=randomInt){
  const state=game.state,gymId=key(state),source=modifier(state,'scouting-report',gymId);
  if(!source?.id||(game.privateGameplayRecords||[]).some(r=>r.kind==='scouting-report'&&r.sourceEffectId===source.id))return;
  const players=state.players||[];
  const rows=players.map(player=>({playerId:player.id,slots:pool(state,gymId,player.id)}));
  if(rows.length<2||rows.some(row=>!row.slots.length||!game.serverLockedTeams?.[gymId]?.includes(row.playerId)))return;
  const records=rows.map(owner=>({kind:'scouting-report',sourceEffectId:source.id,gymId,recipientPlayerId:owner.playerId,
    targets:rows.filter(row=>row!==owner).map(({playerId,slots})=>{
      const slot=slots[draw(slots.length)],set=slot.setSnapshot||{};
      return {playerId,species:slot.selectedBattleSpecies||slot.pokemonName||'',ability:set.ability||'',moves:(set.moves||[]).filter(Boolean)};
    })}));
  (game.privateGameplayRecords||=[]).push(...records);
}
function captureWeakSpot(game,gymId,context){
  const state=game.state,perks=require('./perk-runtime'),forms=require('./team-form-rules');
  const previewAt=state.phaseState?.[gymId]?.battlePhase?.teamPreviewRevealedAt;
  if (!previewAt) return;
  const recipients=(state.players||[]).filter(p=>perks.has(state,p.id,'weak-spot') &&
    !game.privateGameplayRecords?.some(r=>r.kind==='weak-spot' && r.gymId===gymId && r.previewAt===previewAt && r.recipientPlayerId===p.id));
  if (!recipients.length) return;
  const cap=forms.tierIndex(forms.gymNaturalTier(state)),hidden=partialChoices(game,gymId);
  const targets=[];
  for (const player of state.players) {
    for (const slot of pool(state,gymId,player.id)) {
      const species=slot.selectedBattleSpecies || slot.pokemonName;
      if (!slot.revealed || hidden[player.id]?.includes(slot.pokemonRecordId) ||
        forms.tierIndex(context.battleTierForSpecies(species))<=cap) continue;
      targets.push({playerId:player.id,species,item:slot.setSnapshot?.item||'',ability:slot.setSnapshot?.ability||''});
    }
  }
  for (const owner of recipients) (game.privateGameplayRecords||=[]).push({kind:'weak-spot',gymId,previewAt,recipientPlayerId:owner.id,
    targets:targets.filter(target=>target.playerId!==owner.id)});
}
function project(game,userId){
  if(!game.state)return {};
  const state=game.state,gymId=key(state),phase=state.phaseState?.[gymId];
  if(phase?.currentPhase!=='battle')return {};
  const owned=authority.controlledTrainerIds(game,userId);
  const source=partialSource(state,gymId),choices=partialChoices(game,gymId);
  const partialPreview=source&&phase.battlePhase?.substep==='sabotage'?{
    sourceId:source.id,gymId,trainers:(state.players||[]).map(player=>{
      const slots=pool(state,gymId,player.id),ids=choices[player.id];
      return {playerId:player.id,eligible:slots.length>0,ready:slots.length>0&&validChoice(slots,ids),
        ...(owned.includes(player.id)?{selected:ids||[],pool:slots.filter(slot=>canHide(game,player.id,[slot.pokemonRecordId])).map(slot=>({id:slot.pokemonRecordId,name:slot.selectedBattleSpecies||slot.pokemonName}))}:{})};
    })
  }:null;
  const scoutingSource=modifier(state,'scouting-report',gymId);
  const scoutingReports=(game.privateGameplayRecords||[]).filter(row=>row.kind==='scouting-report'&&row.gymId===gymId&&
    row.sourceEffectId===scoutingSource?.id&&owned.includes(row.recipientPlayerId))
    .map(row=>({playerId:row.recipientPlayerId,targets:structuredClone(row.targets)}));
  const weakSpotReports=(game.privateGameplayRecords||[]).filter(row=>row.kind==='weak-spot'&&row.gymId===gymId&&
    row.previewAt===phase.battlePhase?.teamPreviewRevealedAt && owned.includes(row.recipientPlayerId))
    .map(row=>({playerId:row.recipientPlayerId,targets:structuredClone(row.targets)}));
  return {partialPreview,scoutingReports,weakSpotReports};
}
function publicSheet(set) {
  return {moves:(Array.isArray(set?.moves)?set.moves:[]).filter(move=>typeof move==='string').slice(0,4),
    ability:typeof set?.ability==='string'?set.ability:'',item:typeof set?.item==='string'?set.item:''};
}
module.exports={validChoice,canHide,modifier,partialSource,partialChoices,partialPending,choosePartial,captureScouting,captureWeakSpot,project,publicSheet};
