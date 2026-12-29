'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const rules=require('./server-team-rules');
const ability='protagonist.plot-twist',undoType='undoPlotTwist';
const teamKeys=['revisionNumber','revisedAt','weatherLicensePokemonId','terrainLicensePokemonId','aaaExhibitionPokemonId'];
const editable=['moves','ability','item'];
const pick=(row,keys)=>structuredClone(Object.fromEntries(keys.filter(k=>row[k]!==undefined).map(k=>[k,row[k]])));
function restore(row,keys,values){
  for(const k of keys)delete row[k];
  Object.assign(row,structuredClone(values));
}
function previewTeam(game,playerId,gymId){
  const s=game.state,phase=s.phaseState?.[gymId],meta=phase?.battlePhase,format=game.formatTeamLedger?.[gymId];
  if(gymId!==require('./private-gameplay-delivery').gymKey(s)||phase?.currentPhase!=='battle'||meta?.substep!=='teamPreview'||
    format&&format.stage!=='completed'||meta.revisionWindows?.some(w=>w.status==='open')||
    s.interactionEvents?.some(require('./interaction-situation-lifecycle').isBlocking))return;
  const team=s.battleTeams?.[gymId]?.[playerId];
  if(team?.locked&&game.serverLockedTeams?.[gymId]?.includes(playerId))return team;
}
function usedThisGym(game,playerId,gymId=require('./private-gameplay-delivery').gymKey(game.state)){
  return (game.undoFoundation?.decisions||[]).some(d=>
    d.type===undoType&&d.status!=='undone'&&d.playerId===playerId&&d.gymId===gymId);
}
function view(game,playerId,copySource){
  const gymId=require('./private-gameplay-delivery').gymKey(game.state);
  const team=previewTeam(game,playerId,gymId);
  if(!team||!(copySource||require('./class-ability-source').forAbility(game.state,playerId,ability))?.record||
    usedThisGym(game,playerId,gymId))return;
  const slots=team.lockedSlots.filter(t=>t.pokemonRecordId).map(t=>({
    pokemonRecordId:t.pokemonRecordId,slotIndex:t.slotIndex,selectedBattleSpecies:t.selectedBattleSpecies||t.pokemonName,
    ...pick(t.setSnapshot,[...editable,'inheritanceDonorId'])
  }));
  if(slots.length)return {playerId,revisionNumber:team.revisionNumber,slots};
}
function capture(game,d){
  const team=game.state.battleTeams?.[d.gymId]?.[d.playerId],slot=team?.lockedSlots?.[d.index];
  if(!slot||slot.pokemonRecordId!==d.pokemonId)return;
  const draft=sourceSlot(game,team,d);
  return {team:pick(team,teamKeys),lockedAt:team.lockedAt,slot:structuredClone(slot),
    draft:draft?pick(draft,d.fields):null};
}
function sourceSlot(game,team,d){
  return game.state.teambuilder?.buildsByPlayerId?.[d.playerId]?.find(b=>b.id===team.sourceBuildId)
    ?.slots?.find(slot=>slot.pokemonRecordId===d.pokemonId);
}
const validName=value=>typeof value==='string'&&value.length<=160&&value===value.trim();
function execute(game,userId,c,now=new Date().toISOString(),copySource){
  const {playerId,gymId,requestId,pokemonId,revisionNumber,changes}=c;
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))
    return fail('Only the controlling Trainer can revise this set.',403);
  if(![requestId,pokemonId,gymId].every(v=>validName(v)&&v)||!Number.isSafeInteger(revisionNumber)||
    Object.keys(c).some(k=>!['command','playerId','gymId','requestId','expectedVersion','clientId','buildId','windowId','pokemonId','revisionNumber','changes'].includes(k))||
    !changes||Array.isArray(changes)||typeof changes!=='object'||Object.keys(changes).some(k=>!editable.includes(k)||
      (k==='moves'? !Array.isArray(changes.moves)||changes.moves.length>4||changes.moves.some(m=>!validName(m)||!m):!validName(changes[k]))))
    return fail('Only moves, Ability and held Item can change.',400);
  const fingerprint=JSON.stringify([ability,playerId,gymId,pokemonId,revisionNumber,pick(changes,editable)]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
  const offer=view(game,playerId,copySource),team=previewTeam(game,playerId,gymId);
  if(c.expectedVersion!==game.version||!team||offer?.revisionNumber!==revisionNumber)return fail('Refresh before using Plot Twist during Team Preview.');
  const index=team.lockedSlots.findIndex(t=>t.pokemonRecordId===pokemonId);
  if(index<0)return fail('Choose a Pokémon on your locked team.');
  // Start from the actual post-Sabotage lineup. A saved draft can contain different sets.
  const slots=team.lockedSlots.map((slot,slotIndex)=>({...structuredClone(slot.setSnapshot),slotIndex,
    pokemonRecordId:slot.pokemonRecordId,selectedBattleSpecies:slot.selectedBattleSpecies,assignedBadgePoints:slot.assignedBadgePoints}));
  const selected=slots[index],fields=editable.filter(k=>Object.hasOwn(changes,k)&&!equal(changes[k],selected[k]));
  if(!fields.length)return fail('Make a change before confirming Plot Twist.');
  Object.assign(selected,changes);
  const s=game.state;
  const build={id:team.sourceBuildId,slots};
  const changingItem=fields.includes('item');
  const ctx=rules.createValidationContext(s,Date.parse(now));
  if(changingItem||selected.item&&!require('./class-prop-juggle').borrowedSlots(game,playerId,build).has(index)){
    const player=s.players.find(p=>p.id===playerId);
    const item=selected.item&&ctx.legalHeldItemOptionsForPlayer(player,selected).find(i=>i.name===selected.item);
    const forced=ctx.teambuilderRuleContextForPokemon(ctx.findPokemonRecord(pokemonId),index).forcedItem;
    // Normal draft validation only warns about an unowned Item. A Class revision needs current access.
    if(changingItem&&forced||selected.item&&!item&&selected.item!==forced)return fail('Choose an available held Item.');
    if(changingItem)selected.itemInventoryItemId=item?.id||'';
  }
  const prepared=rules.buildLockedTeam(s,playerId,build,now,{loanGame:game});
  if(!prepared.ok)return fail(prepared.error);
  const updated=prepared.team.lockedSlots.find(t=>t.pokemonRecordId===pokemonId)?.setSnapshot;
  if(!updated||fields.some(k=>!equal(selected[k],updated[k])))return fail('An active effect prevents that change.');
  if(team.adaptiveConfiguration || team.flexConfiguration || team.equipmentConfiguration){
    if(team.equipmentConfiguration)build.equipmentManager=team.equipmentConfiguration;
    if(team.adaptiveConfiguration)build.adaptiveLoadout=team.adaptiveConfiguration;
    if(team.flexConfiguration)build.flexSlot=team.flexConfiguration;
    const result=require('./ranger-adaptive-commands').attachSets(s,playerId,build,prepared.team,now);
    if(!result.ok)return fail(result.error);
  }
  if(fields.includes('moves'))fields.push('moveProvenance');
  if(fields.includes('item'))fields.push('itemInventoryItemId');
  const next=structuredClone(game),target=next.state.battleTeams[gymId][playerId],slot=target.lockedSlots[index];
  const d={id:'plot-twist:'+randomUUID(),type:undoType,status:'available',playerId,gymId,series:s.series,gym:s.gym,pokemonId,index,fields};
  d.before=capture(game,d);
  Object.assign(slot.setSnapshot,pick(updated,fields));
  if(slot.adaptiveSets?.length)slot.adaptiveSets[0]=structuredClone(slot.setSnapshot);
  const draft=sourceSlot(next,target,d);
  if(draft){
    // Locked sets store compact lists. Saved drafts always have four positions.
    const normalized=rules.draftNormalizer(ctx).normalizeTeamBuildSlot({...draft,...pick(updated,fields)},playerId);
    Object.assign(draft,pick(normalized,fields));
  }
  Object.assign(target,pick(prepared.team,teamKeys),{revisedAt:now});
  d.after=capture(next,d);
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
  (next.state.log||=[]).unshift({id:d.id,playerId,series:s.series,gym:s.gym,phase:'battle',category:'classes',action:'class',
    type:ability,item:'Plot Twist · Revised one locked set.',undoable:true,timestamp:now});
  if(!copySource)require('./class-actor-roles').commit(game,next,playerId,ability,d);
  (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function reason(game,d){
  if(!previewTeam(game,d.playerId,d.gymId)||!equal(capture(game,d),d.after))
    return 'Restore the same Team Preview and revised set first.';
  if(game.privateGameplayRecords?.some(r=>r.kind==='ranger-battle-report'&&!r.revokedAt&&r.gymId===d.gymId&&
    r.targets.some(t=>t.ownerPlayerId===d.playerId&&t.pokemonRecordId===d.pokemonId&&t.revisionNumber>=d.after.team.revisionNumber)))
    return 'A private Battle Report has already disclosed this revision.';
  return '';
}
function reverse(game,d){
  const team=game.state.battleTeams[d.gymId][d.playerId];
  restore(team,teamKeys,d.before.team);
  team.lockedSlots[d.index]=structuredClone(d.before.slot);
  if(d.before.draft)restore(sourceSlot(game,team,d),d.fields,d.before.draft);
}
module.exports={view,usedThisGym,execute,reason,reverse};
