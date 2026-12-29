'use strict';
// Current Transfer changes only Curse-owned fields, never unlocks a Party.
const clone=structuredClone;
function capture(state,playerId){const key=`${state.series}:G${state.gym}`;return clone({hadWindows:Object.hasOwn(state.phaseState?.[key]?.battlePhase||{},'revisionWindows'),windows:(state.phaseState?.[key]?.battlePhase?.revisionWindows||[]).filter(w=>w.affectedPlayerId===playerId),team:state.battleTeams?.[key]?.[playerId]||null,builds:state.teambuilder?.buildsByPlayerId?.[playerId]||[],activeBuild:state.teambuilder?.activeBuildByPlayerId?.[playerId]||'',repairs:Object.fromEntries(Object.entries(state.teambuilder?.setRepairByStatusId||{}).filter(([,r])=>r.playerId===playerId))});}
function restore(state,playerId,before){const key=`${state.series}:G${state.gym}`;
 if(Object.hasOwn(before,'windows')){const meta=state.phaseState[key].battlePhase;meta.revisionWindows=[...(meta.revisionWindows||[]).filter(w=>w.affectedPlayerId!==playerId),...clone(before.windows||[])];
 if(!before.hadWindows&&!meta.revisionWindows.length)delete meta.revisionWindows;}
 if(before.team)state.battleTeams[key][playerId]=clone(before.team);
 state.teambuilder||={};state.teambuilder.buildsByPlayerId||={};state.teambuilder.buildsByPlayerId[playerId]=clone(before.builds);
 state.teambuilder.activeBuildByPlayerId||={};if(before.activeBuild)state.teambuilder.activeBuildByPlayerId[playerId]=before.activeBuild;else delete state.teambuilder.activeBuildByPlayerId[playerId];
 state.teambuilder.setRepairByStatusId={...Object.fromEntries(Object.entries(state.teambuilder.setRepairByStatusId||{}).filter(([,r])=>r.playerId!==playerId)),...clone(before.repairs)};
}
function apply(state,playerId,donorId,recipientId,original,moved,now,{redirect=false}={}){
 const key=`${state.series}:G${state.gym}`,team=state.battleTeams?.[key]?.[playerId];if(!team?.locked)return;
 // Clone only the affected owner's private team and drafts before calling shared consumers.
 state.battleTeams={...state.battleTeams,[key]:{...state.battleTeams[key],[playerId]:clone(team)}};
 state.teambuilder={...state.teambuilder,buildsByPlayerId:{...state.teambuilder?.buildsByPlayerId,[playerId]:clone(state.teambuilder?.buildsByPlayerId?.[playerId]||[])},activeBuildByPlayerId:{...state.teambuilder?.activeBuildByPlayerId},setRepairByStatusId:clone(state.teambuilder?.setRepairByStatusId||{})};
 const locked=state.battleTeams[key][playerId],build=state.teambuilder.buildsByPlayerId[playerId].find(b=>b.id===state.teambuilder.activeBuildByPlayerId[playerId]);
 const donor=locked.lockedSlots?.find(s=>s.pokemonRecordId===donorId),recipient=locked.lockedSlots?.find(s=>s.pokemonRecordId===recipientId);
 for(const slot of [donor,recipient].filter(Boolean))if(!slot.setSnapshot||!build||build.slots.filter(s=>s.pokemonRecordId===slot.pokemonRecordId).length!==1)throw Error('Restore the exact locked team draft before transferring this Curse.');
 if(donor){
  const p=state.pokemonRecords.find(p=>p.id===donorId),draft=build.slots.find(s=>s.pokemonRecordId===donorId),context=require('./server-team-rules').createValidationContext(state),rules=context.teambuilderRuleContextForPokemon(p);
  const effective=context.teambuilderEffectiveSlot({...draft,slotIndex:donor.slotIndex},p);
  if(original.payload?.forcedItem){donor.setSnapshot.item=effective.item;donor.setSnapshot.itemInventoryItemId=effective.itemInventoryItemId||'';}
  if(original.payload?.noEvs)donor.setSnapshot.evs=clone(effective.evs);
  if(original.payload?.noIvs)donor.setSnapshot.ivs=clone(effective.ivs);
  if(original.payload?.neutralNature)donor.setSnapshot.nature=effective.nature;
  if(original.payload?.invertLevels||original.payload?.negateBuffs)donor.setSnapshot.level=require('./team-set-rules').create(context).teambuilderEffectiveLevelForPokemon(p,donor.slotIndex);
  if(original.type==='curse-silencing'&&rules.maxMoves>=4){
   const row=Object.values(state.teambuilder.setRepairByStatusId).filter(r=>r.sourceStatusId===original.id&&r.playerId===playerId).flatMap(r=>r.affectedBuilds||[]).find(r=>r.rosterInstanceId===donorId&&r.buildId===build.id);
   if(row){donor.setSnapshot.moves=clone(row.moveNames);draft.moves=clone(row.moveNames);}
  }
 }
 // Remove only the old donor's Silencing obligations; other species copies retain theirs.
 for(const repair of Object.values(state.teambuilder.setRepairByStatusId).filter(r=>r.sourceStatusId===original.id&&r.playerId===playerId)){
  repair.affectedBuilds=(repair.affectedBuilds||[]).filter(r=>r.rosterInstanceId!==donorId);repair.status=repair.affectedBuilds.some(r=>r.status==='required')?'required':'completed';
 }
 if(original.type==='curse-silencing')original.payload.repairStatus=Object.values(state.teambuilder.setRepairByStatusId).some(r=>r.sourceStatusId===original.id&&r.status==='required')?'required':'completed';
 // Emergency Exit removes the original revision. Restore its exact slot
 // even when the recipient absorbs the effect and needs no revision.
 if(redirect&&donor&&original.type==='curse-devolve'){
  const species=require('./team-form-rules').committedSpecies(state.pokemonRecords.find(p=>p.id===donorId));
  const draft=build.slots.find(r=>r.pokemonRecordId===donorId);
  for(const record of [draft,donor,donor.setSnapshot]){
   record.selectedBattleSpecies=species;
   if(record.selectedBattleForm)record.selectedBattleForm=species;
  }
  const index=locked.selected?.indexOf(donorId);
  if(index>=0&&locked.selectedBattleSpecies)locked.selectedBattleSpecies[index]=species;
 }
 if(!moved)return;
 require('./referee-curse-sets').apply(state,[moved.id]);
 if(original.payload?.invertLevels||original.payload?.negateBuffs){
  const context=require('./server-team-rules').createValidationContext(state),levelRules=require('./team-set-rules').create(context);
  for(const slot of [donor,recipient].filter(Boolean))build.slots.find(r=>r.pokemonRecordId===slot.pokemonRecordId).level=levelRules.teambuilderEffectiveLevelForPokemon(state.pokemonRecords.find(p=>p.id===slot.pokemonRecordId),slot.slotIndex);
 }
 if(['curse-haze','curse-devolve'].includes(moved.type)){
  const ids=[donor,recipient].filter(Boolean).map(slot=>slot.pokemonRecordId),transfer={id:moved.currentTransferId,playerId,pokemonIds:ids};
  if(moved.type==='curse-haze'){
   const context=require('./server-team-rules').createValidationContext(state),setRules=require('./team-set-rules').create(context);
   for(const slot of [donor,recipient].filter(Boolean)){
    const draft=build.slots.find(r=>r.pokemonRecordId===slot.pokemonRecordId),p=state.pokemonRecords.find(p=>p.id===slot.pokemonRecordId);
    draft.evs=setRules.normalizeTeamBuildEvs(draft.evs,setRules.teambuilderEvCapsForSlot(draft,p,{ignoreCurseOverrides:true}));
   }
  }
  if(moved.type==='curse-devolve'){
   for(const slot of [donor,recipient].filter(Boolean)){
    const p=state.pokemonRecords.find(p=>p.id===slot.pokemonRecordId),species=require('./team-form-rules').committedSpecies(p),draft=build.slots.find(r=>r.pokemonRecordId===p.id);
    draft.selectedBattleSpecies=species;if(draft.selectedBattleForm)draft.selectedBattleForm=species;
   }
  }
  if(moved.type==='curse-devolve'){
   const check=require('./server-team-rules').validateTeam(state,playerId,build,Date.parse(now));
   if(check.issues?.some(i=>i.severity==='error'&&ids.includes(build.slots[i.slot]?.pokemonRecordId)&&/Badge requirement|slot only allows/.test(i.message)))throw Error('The restored form must remain legal with its locked Badge assignment.');
  }
  require(moved.type==='curse-haze'?'./referee-haze-repair':'./referee-devolve-repair').open(state,{id:redirect?moved.emergencyExitId:transfer.id},[moved.id],now,redirect?null:transfer);
 }
 if(moved.type==='curse-silencing')require('./silencing-repair-commands').open(state,[moved.id],now,playerId);
}
function matches(state,playerId,expected){const actual=capture(state,playerId);for(const key of ['windows','hadWindows'])if(!Object.hasOwn(expected,key))delete actual[key];return require('node:util').isDeepStrictEqual(actual,expected);}
module.exports={capture,restore,apply,matches};
