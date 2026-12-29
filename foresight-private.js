'use strict';
const authority=require('./room-authority');
const visibility=require('./gameplay-visibility');
const {submittedSet,inspectedSets}=require('./private-gameplay-delivery');
const kind='foresight-submitted-sets';
// Internal boundary only: the caller must supply a server-resolved marker and
// commit the returned record privately in the same authoritative transaction.
function capture(game,marker,now){
 const fail=error=>({ok:false,error});
 const state=game.state||{},gymId=String(state.series)+':G'+Number(state.gym);
 const ids=marker?.selectedRosterInstanceIds;
 if(!marker?.sourceEffectId||marker.type!=='private-foresight-marker'||marker.status!=='active'
  ||marker.authorizedPlayerId!==marker.sourcePlayerId||!state.players?.some(p=>p.id===marker.sourcePlayerId)
  ||!Array.isArray(ids)||ids.length!==(marker.dirtyTricks?6:5)||ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length
  ||marker.series!==state.series||Number(marker.gym)!==Number(state.gym))return fail('Invalid current Foresight marker.');
 if(!visibility.previewWindowReached(state,gymId))return fail('Foresight sets are unavailable before Team Preview.');
 const excluded=marker.excludedRosterInstanceIds||[];
 if(!Array.isArray(excluded)||excluded.some(id=>!ids.includes(id)))return fail("Invalid Foresight protection exclusions.");
 const additions=marker.markedRosterInstanceIds || [];
 if(!Array.isArray(additions)||additions.some(id=>typeof id!=='string'||!id||ids.includes(id))||
  new Set(additions).size!==additions.length)return fail('Invalid Cursed Mark Foresight identities.');
 const identity=JSON.stringify([marker.sourceEffectId,marker.sourcePlayerId,gymId,ids,...(excluded.length?[excluded]:[]),...(additions.length?[{additions}]:[])]);
 const existing=(game.privateGameplayRecords||[]).find(r=>r.kind===kind&&r.sourceEffectId===marker.sourceEffectId);
 if(existing)return existing.identity===identity&&!existing.revokedAt?{ok:true,duplicate:true,record:structuredClone(existing)}:fail('Foresight source conflicts with its saved reveal.');
 const teams=state.battleTeams?.[gymId]||{},targets=[];
 for(const id of [...ids,...additions]){
  if(excluded.includes(id))continue;
  const matches=Object.entries(teams).flatMap(([ownerPlayerId,team])=>(team.lockedSlots||[]).filter(s=>s.pokemonRecordId===id).map(slot=>({ownerPlayerId,team,slot})));
  if(matches.length>1)return fail('A Foresight target appears in multiple submitted slots.');
  if(!matches.length)continue;
  const {ownerPlayerId,team,slot}=matches[0];
  if(!team.locked||!game.serverLockedTeams?.[gymId]?.includes(ownerPlayerId)||!slot.setSnapshot||typeof slot.setSnapshot!=='object'||Array.isArray(slot.setSnapshot))return fail('A targeted submitted set lacks an authoritative lock.');
  targets.push({ownerPlayerId,pokemonRecordId:id,species:slot.selectedBattleSpecies||slot.committedSpeciesAtLock||slot.pokemonName||'',revisionNumber:Number(team.revisionNumber)||0,
   ...inspectedSets(slot)});
 }
 return {ok:true,duplicate:false,record:{id:'foresight:'+marker.sourceEffectId,kind,identity,sourceEffectId:marker.sourceEffectId,recipientPlayerId:marker.sourcePlayerId,gymId,receivedAt:now,targets}};
}
function verifiedMarker(game,marker){
 const activity=game.state?.interactionEvents?.find(row=>row.id===marker.sourceEffectId);
 if(!activity||!require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,activity.id)
  ||activity.payload?.tokenId!=='foresight-curse'||activity.actorPlayerId!==marker.sourcePlayerId||activity.resolution!=='resolved'
  ||activity.series!==marker.series||Number(activity.gym)!==Number(marker.gym)
  ||JSON.stringify(activity.payload.targetPokemonIds)!==JSON.stringify(marker.selectedRosterInstanceIds))return false;
 return Object.values(game.refereeResolutionReceipts||{}).some(receipt=>{
  try{const [id,,actor]=JSON.parse(receipt.identity);return id===marker.sourceEffectId&&actor===marker.sourcePlayerId&&receipt.resolution?.result==='resolved';}catch{return false;}
 });
}
function project(game,userId){
 const state=game.state||{},gymId=String(state.series)+':G'+Number(state.gym);
 if(!userId||state.phaseState?.[gymId]?.currentPhase!=='battle'||!visibility.previewWindowReached(state,gymId))return [];
 const controlled=authority.controlledTrainerIds(game,userId);
 const ordinary = (game.privateGameplayRecords||[]).filter(r=>r.kind===kind&&r.gymId===gymId&&!r.revokedAt&&controlled.includes(r.recipientPlayerId)
  &&(game.privateGameplayRecords||[]).some(m=>m.kind==='foresight-marker'&&m.sourceEffectId===r.sourceEffectId&&m.sourcePlayerId===r.recipientPlayerId&&m.status==='active'&&!m.revokedAt&&verifiedMarker(game,m)))
  .map(r=>({id:r.id,playerId:r.recipientPlayerId,gymId,sourceEffectId:r.sourceEffectId,receivedAt:r.receivedAt,targets:r.targets.map(t=>({ownerPlayerId:t.ownerPlayerId,pokemonRecordId:t.pokemonRecordId,species:t.species,revisionNumber:t.revisionNumber,
   set:submittedSet(t.set),...(t.sets?.length===2?{sets:t.sets.map(submittedSet)}:{})}))}));
 return [...ordinary,...require('./class-mystic-foresight').reports(game,controlled,gymId)];
}
// Runs inside the existing cloned Preview transaction. Markers are private
// server records, never accepted from a client declaration body or shared save.
function settlePreview(game,now){
 const state=game.state||{},pending=[];
 for(const marker of game.privateGameplayRecords||[]){
  if(marker.kind!=='foresight-marker'||marker.status!=='active'||marker.revokedAt
   ||marker.series!==state.series||Number(marker.gym)!==Number(state.gym))continue;
  if(!verifiedMarker(game,marker))return {ok:false,error:'A Foresight reveal has no verified resolved declaration.'};
  const result=capture(game,marker,now);if(!result.ok)return result;
  if(!result.duplicate)pending.push(result.record);
 }
 if(pending.length)(game.privateGameplayRecords ||= []).push(...pending);
 return {ok:true,count:pending.length};
}
function extendPreview(game,now){
 const records=game.privateGameplayRecords||[],updates=[];
 for(const marker of records){
  if(marker.kind!=='foresight-marker'||marker.status!=='active'||marker.revokedAt||marker.series!==game.state.series||Number(marker.gym)!==Number(game.state.gym))continue;
  if(!verifiedMarker(game,marker))return {ok:false,error:'The Foresight source could not be verified.'};
  const previous=records.find(r=>r.kind===kind&&r.sourceEffectId===marker.sourceEffectId);
  const fresh=capture({...game,privateGameplayRecords:records.filter(r=>r!==previous)},marker,now);
  if(!fresh.ok)return fresh;
  if(previous){
   if(previous.revokedAt||previous.identity!==fresh.record.identity)return {ok:false,error:'Foresight history no longer matches its source.'};
   const targets=fresh.record.targets.filter(t=>!previous.targets.some(old=>old.pokemonRecordId===t.pokemonRecordId));
   if(targets.length)updates.push({previous,targets});
  }else updates.push({record:fresh.record});
 }
 for(const update of updates){if(update.record)(game.privateGameplayRecords||=[]).push(update.record);else update.previous.targets.push(...update.targets);}
 return {ok:true,count:updates.length};
}
module.exports={capture,project,settlePreview,extendPreview};
