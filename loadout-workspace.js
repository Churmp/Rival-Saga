"use strict";

// Alternate drafts use the existing owner-only draft transport. The recoverable
// draft id retains the Set 1 link across reloads without a new shared state field.
const loadoutEditPrefix='loadout-alt|';
function loadoutAlternateContext(build) {
  if(!build?.id?.startsWith(loadoutEditPrefix))return null;
  try {
    const parts=build.id.slice(loadoutEditPrefix.length).split('|').map(decodeURIComponent);
    const [source,primaryId,pokemonId]=parts;
    return parts.length===3&&SagaTeamLoadouts.sources.includes(source)&&primaryId&&pokemonId?{source,primaryId,pokemonId}:null;
  } catch { return null; }
}
function loadoutAlternateId(source,primaryId,pokemonId) {
  return loadoutEditPrefix+[source,primaryId,pokemonId].map(encodeURIComponent).join('|');
}
function loadoutDisplayName(slot) {
  return slot?.selectedBattleSpecies||slot?.pokemonName||findPokemonRecord(slot?.pokemonRecordId)?.name||'Pokémon';
}
function loadoutEntitled(playerId,source) {
  return source==='flexSlot'?SagaPerkRuntime.has(state,playerId,'flex-slot'):Boolean(currentAdaptiveRegistration(playerId));
}
const loadoutOpenByOwner=new Map();
function loadoutDisclosureKey(playerId) {
  return JSON.stringify([currentBackendGameId(),siteShellState.authenticatedUserId,backendSync.saveIdentityEpoch,currentPhaseKey(),playerId]);
}
function renderAdaptiveLoadout(player,team,allowed) {
  if(!allowed)return team.locked&&battleTeamsRevealed()?(team.lockedSlots||[]).filter(slot=>slot.adaptiveLoadout||slot.equipmentManager).map(slot=>`<p class="battle-loadout-public">${escapeHtml(loadoutDisplayName(slot))} · ${slot.adaptiveLoadout?(slot.flexSlot?'Flex Slot':'Adaptive Loadout'):''}${slot.adaptiveLoadout&&slot.equipmentManager?' · ':''}${slot.equipmentManager?'Equipment Manager':''}</p>`).join(''):'';
  const build=existingTeamBuildDraftForPlayer(player.id),editing=loadoutAlternateContext(build);
  const slots=(team.lockedSlots||[]).filter(slot=>slot.adaptiveLoadout||slot.equipmentManager);
  const sources=team.locked?slots.length:editing||currentAdaptiveRegistration(player.id)||SagaPerkRuntime.has(state,player.id,'flex-slot')||SagaPerkRuntime.has(state,player.id,'equipment-manager');
  if(!sources)return '';
  const battle=team.locked?rangerReserveBattle(player.id):null;
  const ready=battle&&team.adaptiveSelections?.[battle.id];
  const label=editing?'Finish editing Set 2':team.locked?(ready?'View selected loadout':battle&&battleTeamsRevealed()?'Choose battle loadout':'View locked loadouts'):'Prepare loadouts';
  return `<div class="battle-loadout-link"><span>${editing?'Set 2 in progress':team.locked?(ready?'Private choice locked':'Loadout preparation'):'Adaptive / Flex / Equipment'}</span><button type="button" class="ghost-button" data-open-loadout="${escapeHtml(player.id)}">${label} ›</button></div>`;
}
function renderTeambuilderLoadoutControl(player,team,build) {
  if(loadoutAlternateContext(build))return '';
  const content=renderAdaptiveLoadoutControls(player,team||{},true);
  if(!content)return '';
  return `<details class="teambuilder-loadout" data-loadout-disclosure="${escapeHtml(player.id)}" ${loadoutOpenByOwner.get(loadoutDisclosureKey(player.id))?'open':''}>
    <summary>Loadouts</summary><div class="teambuilder-loadout-content"><h3>${team?.locked?'Battle loadouts':'Prepare alternate loadouts'}</h3>${content}</div></details>`;
}
function renderLoadoutAlternateToolbar(build,player,context) {
  const slot=build.slots.find(entry=>entry.pokemonRecordId===context.pokemonId);
  return `<section class="teambuilder-submission-bar loadout-edit-toolbar"><div class="teambuilder-draft-title-anchor"></div>
    <div class="teambuilder-draft-actions" data-teambuilder-legality-anchor><button class="ghost-button" type="button" data-loadout-return="${escapeHtml(player.id)}">Return to Set 1</button><button class="buy-button" type="button" data-loadout-return="${escapeHtml(player.id)}" data-loadout-link>Link Set 2 &amp; return</button></div>
    <div class="teambuilder-draft-context"><span>Editing Set 2 · ${escapeHtml(loadoutDisplayName(slot))}</span><small>Use the normal set editor. Only this Pokémon's alternate set is used. Its form and Badge allocation must match Set 1.</small></div></section>`;
}
async function saveLoadoutDraftSelection(player,build) {
  state.teambuilder.activeBuildByPlayerId[player.id]=build.id;
  touchTeamBuildDraft(build);
  const result=await saveState({immediate:true,immediateBackend:true});
  render();
  if(result===false)alert('The server did not confirm this draft. Review the save status before submitting a team.');
  return result!==false;
}
async function editLoadoutAlternate(player,primary,source,pokemonId) {
  if(currentPhaseTeams()[player.id]?.locked||loadoutAlternateContext(primary)||!SagaTeamLoadouts.sources.includes(source)||!loadoutEntitled(player.id,source))return false;
  if(primary.series!==state.series||Number(primary.gym)!==Number(state.gym))return alert('Use the current Gym draft to create a second set.');
  const index=primary.slots.findIndex(slot=>slot.pokemonRecordId===pokemonId),slot=primary.slots[index];
  const reveal=SagaShowboat.current(state,player.id);
  if(!slot||source==='flexSlot'&&index!==4||reveal?.source===source||reveal?.pokemonIds?.[0]===pokemonId)return false;
  const other=SagaTeamLoadouts.sources.find(key=>key!==source);
  if(primary[other]?.pokemonRecordId===pokemonId)return alert('This Pokémon already has two sets from another source.');
  const id=loadoutAlternateId(source,primary.id,pokemonId);
  if(id.length>160)return alert('This draft cannot be used as a new alternate. Choose an existing saved draft instead.');
  const builds=state.teambuilder.buildsByPlayerId[player.id];
  let alternate=builds.find(build=>build.id===id);
  if(!alternate){
    const copy=structuredClone(primary);
    const existing=primary[source]?.pokemonRecordId===pokemonId&&builds.find(build=>build.id===primary[source].alternateBuildId);
    const savedSlot=existing?.slots?.find(entry=>entry.pokemonRecordId===pokemonId);
    if(savedSlot)copy.slots[index]=structuredClone(savedSlot);
    delete copy[source];
    alternate=normalizeTeamBuildDraft({...copy,id,name:`${loadoutDisplayName(slot)} · Set 2`,createdAt:new Date().toISOString()},player.id);
    builds.push(alternate);
  }
  loadoutOpenByOwner.set(loadoutDisclosureKey(player.id),false);
  setSelectedTeamBuildSlotIndex(index,player.id);
  return saveLoadoutDraftSelection(player,alternate);
}
async function returnFromLoadoutAlternate(player,alternate,link) {
  const context=loadoutAlternateContext(alternate);
  if(!context||currentPhaseTeams()[player.id]?.locked)return false;
  const primary=state.teambuilder.buildsByPlayerId[player.id]?.find(build=>build.id===context.primaryId&&build.series===state.series&&Number(build.gym)===Number(state.gym));
  if(!primary)return alert('The original Set 1 draft is unavailable. Return to your saved team before locking.');
  if(link){
    if(!loadoutEntitled(player.id,context.source))return alert('This loadout is no longer available.');
    const candidate={...primary,[context.source]:{pokemonRecordId:context.pokemonId,alternateBuildId:alternate.id}};
    try{SagaTeamLoadouts.alternate(state,player.id,candidate,context.source);}catch(error){return alert(error.message);}
    primary[context.source]=candidate[context.source];
  }
  const index=primary.slots.findIndex(slot=>slot.pokemonRecordId===context.pokemonId);
  setSelectedTeamBuildSlotIndex(Math.max(0,index),player.id);
  loadoutOpenByOwner.set(loadoutDisclosureKey(player.id),true);
  return saveLoadoutDraftSelection(player,primary);
}
let loadoutNavigationBusy=false;
document.addEventListener('toggle',event=>{
  const detail=event.target;
  if(detail.matches?.('[data-loadout-disclosure]'))loadoutOpenByOwner.set(loadoutDisclosureKey(detail.dataset.loadoutDisclosure),detail.open);
},true);
document.addEventListener('click',async event=>{
  const button=event.target.closest?.('[data-open-loadout],[data-loadout-edit],[data-loadout-return]');
  if(!button||loadoutNavigationBusy)return;
  const player=state.players.find(entry=>entry.id===(button.dataset.openLoadout||button.dataset.loadoutEdit||button.dataset.loadoutReturn));
  if(!player||!requirePrivatePrepAccess(player,'Team loadouts'))return;
  loadoutNavigationBusy=true;button.disabled=true;
  try{
    if(button.hasAttribute('data-open-loadout')){loadoutOpenByOwner.set(loadoutDisclosureKey(player.id),true);await openPlayerBattleBuild(player.id);return;}
    const build=existingTeamBuildDraftForPlayer(player.id);
    if(!build)return;
    if(button.hasAttribute('data-loadout-return'))return await returnFromLoadoutAlternate(player,build,button.hasAttribute('data-loadout-link'));
    const panel=button.closest('[data-loadout-source]'),pokemonId=panel?.querySelector('[data-adaptive-pokemon]')?.value;
    if(!pokemonId)return alert('Choose the Pokémon that will receive Set 2.');
    await editLoadoutAlternate(player,build,panel.dataset.loadoutSource,pokemonId);
  }finally{loadoutNavigationBusy=false;button.disabled=false;}
});
