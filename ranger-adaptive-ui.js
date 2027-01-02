"use strict";
function currentAdaptiveRegistration(playerId) {
  return (state.actionServiceSessions || []).find(session => session.playerId === playerId && session.locationId === "ranger-base"
    && session.series === state.series && Number(session.gym) === Number(state.gym)
    && ["active", "completed"].includes(session.status) && session.adaptiveLoadout);
}
async function purchaseAdaptiveLoadout() {
  if (connectedUndoRoom()) return sendRangerCommand('adaptive');
  const session = modernActionSessionAccess("ranger-base"), player = activePlayer();
  const price = rangerFieldServicePrice(1500, player.id);
  if (!session || currentAdaptiveRegistration(player.id) || !privatePrepControlIsEnforced() || Number(player.balance || 0) < price) return;
  const money = applyPlayerMoneyChange(player, -price, { direction: "spend", sourceType: "ranger-base", sourceLabel: "Adaptive Loadout", actionVisitId: session.actionVisitId });
  session.adaptiveLoadout = { purchasedAt: new Date().toISOString() };
  session.purchases.push({ name: "Adaptive Loadout", paid: price, ledgerEntryId: money.ledgerEntry?.id || "" });
  session.results.push("Adaptive Loadout: submit two legal sets for one Pokémon in Teambuilder. Choose one privately before each Rival Battle.");
  saveModernActionSession(session);
}
function adaptiveSetSummary(set) {
  return `${(set.moves || []).join(" · ")} — ${set.ability || "No Ability"} / ${set.item || "No Item"} / ${set.nature || "Hardy"}`;
}
function renderDownhillExport(player,team){
  if(!team.locked||!currentPrivateGameplayView()?.downhillBattles?.length)return '';
  return currentBattleSchedule().generatedBattles.map(battle=>{
    const bonus=downhillMatch(battle)?.bonuses.find(r=>r.playerId===player.id);
    if(!bonus?.levels)return '';
    const text=adaptiveBattleExport(player,team,battle);
    return `<section class="action-visit-feature"><p class="eyebrow">Downhill Target · Rival Battle ${escapeHtml(String(battle.order))}</p>
      <h3>+${bonus.levels} Levels this battle</h3>
      <label>Private battle export<textarea readonly rows="8" data-downhill-export>${escapeHtml(text)}</textarea></label></section>`;
  }).join('');
}
function adaptiveBattleExport(player, team, battle) {
  const bonus=downhillMatch(battle)?.bonuses.find(r=>r.playerId===player.id);
  const selection = team.adaptiveSelections?.[battle?.id];
  const costume=team.costumeChanges?.[battle?.id];
  if (!bonus?.levels && !selection && (!costume || team.lockedSlots.some(slot=>slot.adaptiveLoadout || slot.equipmentManager))) return "";
  const lineup = bonus?.lineup || startedBattleLineup(player.id,battle.id)||rangerReserveLineup(player.id, battle.id)||
    currentPrivateGameplayView()?.shortMatch?.battles?.find(row=>row.battleId===battle.id)?.trainers.find(row=>row.playerId===player.id)?.selected;
  const slots = team.lockedSlots.filter(slot => slot.pokemonRecordId && (!lineup || lineup.includes(slot.pokemonRecordId))).map(slot => ({
    ...(SagaTeamLoadouts.selectedSet(slot,selection) || slot.setSnapshot), pokemonRecordId: slot.pokemonRecordId,
    ...(costume===slot.pokemonRecordId?{ability:'Illusion'}:{}),
    selectedBattleSpecies: slot.selectedBattleSpecies, assignedBadgePoints: slot.assignedBadgePoints
  }));
  return teambuilderExportShowdownText({ playerId: player.id, series: state.series, gym: state.gym, slots }, player,bonus?.levels||0);
}
function renderCostumeChangeExport(player,team){
  const battle=team.locked&&rangerReserveBattle(player.id);
  if(!battle||!team.costumeChanges?.[battle.id]||team.lockedSlots.some(slot=>slot.adaptiveLoadout||slot.equipmentManager))return '';
  const text=adaptiveBattleExport(player,team,battle);
  return text?`<section class="action-visit-feature"><h3>Costume Change · ${escapeHtml(battle.label||'Next Rival Battle')}</h3><label>Private battle export<textarea readonly rows="8" data-costume-export>${escapeHtml(text)}</textarea></label></section>`:'';
}
function renderCostumeChange(player,team){
  if(!team.locked||!['teamPreview','rivalBattles'].includes(battlePhaseStateMeta().substep))return '';
  const battle=rangerReserveBattle(player.id);
  if(!battle)return '';
  const selected=team.costumeChanges?.[battle.id];
  const open=battle.status==='Not Started';
  if(!selected&&(!open||!SagaClassAbilitySource.forAbility(state,player.id,'actor.costume-change',controlTokenEffects)))return '';
  const lineup=rangerReserveLineup(player.id,battle.id)||currentPrivateGameplayView()?.shortMatch?.battles?.find(row=>row.battleId===battle.id)?.trainers.find(row=>row.playerId===player.id)?.selected;
  const slots=team.lockedSlots.filter(slot=>slot.pokemonRecordId&&(!lineup||lineup.includes(slot.pokemonRecordId)));
  const button=(slot,label)=>`<button type="button" class="ghost-button" data-costume-change="${escapeHtml(slot.pokemonRecordId)}" data-player-id="${escapeHtml(player.id)}" data-battle-id="${escapeHtml(battle.id)}" ${selected?'data-withdraw':''}>${escapeHtml(label)}</button>`;
  const target=slots.find(slot=>slot.pokemonRecordId===selected);
  const name=slot=>slot.selectedBattleSpecies||slot.pokemonName;
  return `<section class="action-visit-feature" data-costume-panel><p class="eyebrow">Costume Change · Private</p>
    <h3>${escapeHtml(battle.label||'Next Rival Battle')}</h3>
    <p>${target?escapeHtml(name(target))+' has Illusion':'Choose one Pokémon to gain Illusion'} for this battle only. $1,000 at Gym payout.</p>
    <div class="inline-actions">${target?(open?button(target,'Undo Costume Change'):''):slots.map(slot=>button(slot,'Give Illusion to '+name(slot))).join('')}</div>
    ${target?`<small>Use Teambuilder → Scouting &amp; exports for your private battle export.</small>`:""}</section>`;
}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-costume-change]');
  if(!button)return;
  const {playerId,battleId,costumeChange}=button.dataset;
  requestServerTeamChange(button.hasAttribute('data-withdraw')?'undo-costume-change':'costume-change',playerId,'','',{battleId,pokemonId:costumeChange});
});
function equipmentManagerAlternatives(player,build){
  const slot=build.slots[3];
  if(!slot?.pokemonRecordId)return [];
  const options=legalHeldItemOptionsForPlayer(player,slot);
  const {inventory}=teambuilderItemStockForSlot(player,options,build,3);
  return options.filter(item=>{
    if(item.name===slot.item)return false;
    if(item.source!=='inventory')return true;
    const copy=inventory.next(item.name,build.equipmentManager?.itemInventoryItemId);
    return copy?copy.id===item.id:Boolean(item.copyPermission);
  });
}
function renderEquipmentManager(player,build,reveal){
  if(!SagaPerkRuntime.has(state,player.id,'equipment-manager'))return '';
  const slot=build.slots[3],id=escapeHtml(player.id);
  const name=slot?.selectedBattleSpecies || (slot?.pokemonRecordId && findPokemonRecord(slot.pokemonRecordId)?.name);
  const options=equipmentManagerAlternatives(player,build);
  const locked=reveal?.equipment || (reveal && reveal.pokemonIds[0]===slot?.pokemonRecordId);
  const form=locked ? `<p>Showboat locked ${escapeHtml(reveal.revealedItems?.join(' / ') || slot.item || 'the submitted set')}.</p>` :
    !slot?.item ? '<p>Equip the first held Item in Slot 4 in Team Builder.</p>' :
    `<p>First Item · ${escapeHtml(slot.item)}. Both Items are shared across all submitted sets. Choose one before each Rival Battle.</p>
    <label>Second held Item<select data-equipment-alternate><option value="">Choose an Item</option>
    ${options.map(item=>`<option value="${escapeHtml(item.id)}" ${item.id===build.equipmentManager?.itemInventoryItemId?'selected':''}>${escapeHtml(item.name)}</option>`).join('')}</select></label>
    <button class="ghost-button" data-adaptive-configure="${id}">Save both Items</button>`;
  return `<section class="action-visit-feature" data-adaptive-panel="${id}" data-loadout-source="equipmentManager">
    <p class="eyebrow">Equipment Manager · Slot 4</p><h3>${escapeHtml(name||'Two held Items')}</h3>${form}
    ${build.equipmentManager && !reveal?.equipment?`<button class="ghost-button" data-adaptive-clear="${id}">Use one Item</button>`:''}</section>`;
}
function renderLoadoutChoice(player,team,slot,slots,battle,selected){
  if(!battle || !battleTeamsRevealed())return '<p>Choose before each Rival Battle after Team Preview.</p>';
  const last=slot===slots.at(-1),hasItems=slots.some(s=>s.equipmentManager);
  const id=escapeHtml(player.id),attrs=`data-player-id="${id}" data-battle-id="${escapeHtml(battle.id)}" ${battle.status==='Not Started'?'':'disabled'}`;
  if(selected){
    const index=slot.flexSlot?selected.flexSetIndex??selected.setIndex:selected.setIndex;
    const picks=[slot.adaptiveLoadout && 'Set '+(index+1),slot.equipmentManager && SagaTeamLoadouts.selectedSet(slot,selected)?.item].filter(Boolean);
    return `<p>${escapeHtml(picks.join(' · '))} locked for Rival Battle ${battle.order}.</p>${last?`<label>Private battle export<textarea readonly rows="8" data-adaptive-export>${escapeHtml(adaptiveBattleExport(player,team,battle))}</textarea></label>`:''}`;
  }
  if(slots.length===1 && !hasItems)return `<p>Choose the frozen set for Rival Battle ${battle.order}.</p>
    <div class="inline-actions">${[0,1].map(i=>`<button class="ghost-button" data-adaptive-select="${i}" ${attrs}>Lock Set ${i+1}</button>`).join('')}</div>`;
  const select=(key,label,options)=>`<label>${label}<select data-paired-set="${key}"><option value="">Choose ${label}</option>
    ${options.map((option,i)=>`<option value="${i}">${escapeHtml(option)}</option>`).join('')}</select></label>`;
  return `<p>Rival Battle ${battle.order}</p>
    ${slot.adaptiveLoadout?select(slot.flexSlot?'flex':'adaptive','Set',['Set 1','Set 2']):''}
    ${slot.equipmentManager?select('item','Held Item',[slot.setSnapshot.item,slot.equipmentManager.item]):''}
    ${last?`<button class="ghost-button" data-adaptive-select="paired" ${attrs}>Lock battle choices</button>`:''}`;
}
function renderAdaptiveLoadoutControls(player, team, allowed) {
  if (team.locked) {
    const slots=(team.lockedSlots||[]).filter(slot=>slot.adaptiveLoadout || slot.equipmentManager);
    const battle = rangerReserveBattle(player.id), selected = team.adaptiveSelections?.[battle?.id];
    return slots.map(marked=>{
    const name = marked.selectedBattleSpecies || marked.pokemonName || "Pokémon";
    const label=[marked.adaptiveLoadout && (marked.flexSlot?'Flex Slot':'Adaptive Loadout'),marked.equipmentManager && 'Equipment Manager'].filter(Boolean).join(' · ');
    if (!allowed) return battleTeamsRevealed() ? `<p class="gc-rule-note">${escapeHtml(name)} · ${label}</p>` : "";
    const repair = battlePhaseStateMeta().revisionWindows?.find(window => window.status === "open" && window.affectedPlayerId === player.id
      && window.affectedPokemonRecordId === marked.pokemonRecordId && window.revisionType === "sabotageSetRevision");
    const alternate = marked.adaptiveSets?.[1];
    const repairText = alternate ? [name + (alternate.item ? ` @ ${alternate.item}` : ""), `Ability: ${alternate.ability || ""}`,
      `Level: ${alternate.level || 100}`, ...(alternate.teraType ? [`Tera Type: ${alternate.teraType}`] : []),
      `${alternate.nature || "Hardy"} Nature`, ...["evs", "ivs"].map(key => `${key.toUpperCase()}: ${Object.entries(alternate[key] || {}).map(([stat, value]) => `${value} ${stat.toUpperCase()}`).join(" / ")}`),
      ...(alternate.moves || []).map(move => `- ${move}`)].join("\n") : "";
    return `<section class="action-visit-feature" data-adaptive-panel="${escapeHtml(player.id)}"><p class="eyebrow">${label} · Private</p><h3>${escapeHtml(name)}</h3>
      ${(marked.adaptiveSets || []).map((set, index) => `<p><strong>Set ${index + 1}</strong> · ${escapeHtml(adaptiveSetSummary(set))}</p>`).join("")}
      ${marked.equipmentManager?`<p>Held Items · ${escapeHtml(marked.setSnapshot.item)} / ${escapeHtml(marked.equipmentManager.item)}</p>`:''}
      ${repair && alternate ? `<label>Repair Set 2 · Showdown format<textarea rows="10" data-adaptive-repair-text>${escapeHtml(repairText)}</textarea></label><button class="ghost-button" data-adaptive-repair="${escapeHtml(player.id)}" data-pokemon="${escapeHtml(marked.pokemonRecordId)}" data-window-id="${escapeHtml(repair.id)}">Save Set 2 Repair</button><p class="gc-rule-note">Repair Set 1 in Team Builder. Then confirm the existing team revision; both sets must be legal. Pokémon, form and Badge assignment remain locked.</p>` : ""}
      ${renderLoadoutChoice(player,team,marked,slots,battle,selected)}</section>`;
    }).join('');
  }
  if(!allowed)return '';
  const ranger=currentAdaptiveRegistration(player.id),flex=SagaPerkRuntime.has(state,player.id,'flex-slot');
  if(!ranger && !flex && !SagaPerkRuntime.has(state,player.id,'equipment-manager'))return '';
  const build = existingTeamBuildDraftForPlayer(player.id);
  if (!build) return '<p class="gc-rule-note">Create your team draft to configure two sets.</p>';
  const drafts = (state.teambuilder.buildsByPlayerId[player.id] || []).filter(entry => entry.id !== build.id && entry.series === state.series && Number(entry.gym) === Number(state.gym));
  const reveal=SagaShowboat.current(state,player.id);
  return renderEquipmentManager(player,build,reveal)+SagaTeamLoadouts.sources.map(key=>{
    const isFlex=key==='flexSlot', label=isFlex?'Flex Slot':'Adaptive Loadout';
    if(isFlex?!flex:!ranger)return '';
    const eligible=build.slots.filter((slot,i)=>slot.pokemonRecordId && (!isFlex || i===4) && slot.pokemonRecordId!==reveal?.pokemonIds[0]);
    const locked=reveal?.source===key;
    return `<section class="action-visit-feature" data-adaptive-panel="${escapeHtml(player.id)}" data-loadout-source="${key}"><p class="eyebrow">${label}</p>
      <h3>${isFlex?'Two sets for Slot 5':'Two sets, one Pokémon'}</h3>
      ${locked?`<p>Showboat locked both sets for ${escapeHtml(reveal.species)}. Choose one before each Rival Battle.</p>`:`<p>Choose a party member and edit Set 2 in the normal Teambuilder. Its form and Badge assignment must match Set 1. Both sets freeze at Team Lock or Showboat.</p>
      <label>Pokémon<select data-adaptive-pokemon><option value="">${isFlex?'Choose Slot 5':'Choose Pokémon'}</option>${eligible.map(slot => `<option value="${escapeHtml(slot.pokemonRecordId)}" ${build[key]?.pokemonRecordId === slot.pokemonRecordId ? "selected" : ""}>${escapeHtml(slot.selectedBattleSpecies || findPokemonRecord(slot.pokemonRecordId)?.name || "Pokémon")}</option>`).join("")}</select></label>
      <div class="inline-actions"><button type="button" class="buy-button" data-loadout-edit="${escapeHtml(player.id)}">${build[key]?'Edit Set 2':'Create Set 2'}</button>${build[key]?`<button type="button" class="ghost-button" data-adaptive-clear="${escapeHtml(player.id)}">Use One Set</button>`:''}</div>
      ${build[key]?'<p class="loadout-link-status">Set 2 linked. Both sets are checked at Team Lock.</p>':''}
      ${drafts.length?`<details class="loadout-existing"><summary>Use an existing alternate draft</summary><label>Alternate draft<select data-adaptive-build><option value="">Choose second draft</option>${drafts.map(draft => `<option value="${escapeHtml(draft.id)}" ${build[key]?.alternateBuildId === draft.id ? "selected" : ""}>${escapeHtml(draft.name)}</option>`).join("")}</select></label><button type="button" class="ghost-button" data-adaptive-configure="${escapeHtml(player.id)}">Link selected draft</button></details>`:''}`}</section>`;
  }).join('');
}
// Local games use the same source, position, form and Badge checks as connected Team Lock.
function prepareLocalLoadouts(playerId,build,submitted){
  const problem=SagaShowboat.draftError(state,playerId,build,true);
  if(problem)throw Error(problem);
  for(const {keys,slots} of SagaTeamLoadouts.variants(state,playerId,build)){
    const result=validateTeamBuildDraft({...build,slots},playerId);
    if(!result.valid)throw Error(result.issues.filter(teambuilderIssueIsError).map(issue=>issue.message).join(' '));
    if(keys.length!==1)continue;
    const key=keys[0],index=slots.findIndex(s=>s.pokemonRecordId===build[key].pokemonRecordId);
    const target=submitted[index];
    if(!target || target.pokemonRecordId!==slots[index].pokemonRecordId)throw Error('Choose a registered party slot.');
    const alternate=normalizeTeamBuildSlot(slots[index],playerId);
    const next=lockedBattleTeamSlotSnapshot(playerId,index,alternate).setSnapshot;
    if(key==='equipmentManager'){target.equipmentManager=SagaTeamLoadouts.held(next);continue;}
    const reveal=SagaShowboat.current(state,playerId);
    if(reveal?.pokemonIds[0]===target.pokemonRecordId){
      const other=SagaTeamLoadouts.alternate(state,playerId,build,key).slot;
      if(JSON.stringify(SagaShowboat.sheet(other))!==JSON.stringify(reveal.alternateConfigured))
        throw Error('Showboat locked both sets for this Pokémon.');
    }
    target.adaptiveLoadout=true;
    if(key==='flexSlot')target.flexSlot=true;
    target.adaptiveSets=[structuredClone(target.setSnapshot),next];
  }
}
function chooseSubmittedSet(playerId,battleId,input){
  const team=currentPhaseTeams()[playerId],battle=rangerReserveBattle(playerId);
  const choices=SagaTeamLoadouts.choiceFields(team,input);
  if(!choices)return alert('Choose each required set and held Item.');
  const details={battleId,...choices};
  if(connectedUndoRoom())return requestServerTeamChange('choose-adaptive-set',playerId,'','',details);
  if(!team?.locked || !battleTeamsRevealed() || battle?.id!==battleId || battle.status!=='Not Started' ||
    state.pendingBattle?.scheduledBattleId===battleId || team.adaptiveSelections?.[battleId] ||
    openBattleRevisionWindows().length || provisionalDeclarationRuntime.blockingActivity(state))return;
  (team.adaptiveSelections||={})[battleId]={...choices,chosenAt:new Date().toISOString()};
  addLogEntry({type:'adaptive-loadout-ready',action:'battle',category:'battle',playerId,scheduledBattleId:battleId,
    item:'Locked a private set choice for the next Rival Battle.',undoable:false});
  saveState({immediate:true});render();
}
function adaptiveBattleReady(battle, simulationSchedule = null) {
  if (!battle) return true;
  return [battle.player1Id, battle.player2Id].every(id => {
    const team = currentPhaseTeams()[id];
    return !(team?.lockedSlots || []).some(slot => slot.adaptiveLoadout || slot.equipmentManager)
      || Boolean(team.adaptiveSelections?.[battle.id]) || team.adaptiveReadyBattleIds?.includes(battle.id)
      || (simulationSchedule && SagaTeamLoadouts.simulationSource(team,simulationSchedule,id,battle.id));
  });
}
document.addEventListener("click", async event => {
  const button = event.target.closest("[data-adaptive-buy], [data-adaptive-configure], [data-adaptive-clear], [data-adaptive-select], [data-adaptive-repair]");
  if (!button || button.disabled) return;
  if (button.hasAttribute("data-adaptive-buy")) return purchaseAdaptiveLoadout();
  const playerId = button.dataset.adaptiveConfigure || button.dataset.adaptiveClear || button.dataset.adaptiveRepair || button.dataset.playerId;
  const player = state.players.find(entry => entry.id === playerId);
  if (!requirePrivatePrepAccess(player, "Adaptive Loadout")) return;
  if (button.hasAttribute("data-adaptive-repair")) {
    const sets = parseShowdownTeamText(button.closest("[data-adaptive-panel]").querySelector("[data-adaptive-repair-text]").value);
    const slot = currentPhaseTeams()[playerId]?.lockedSlots?.find(entry => entry.adaptiveLoadout && entry.pokemonRecordId===button.dataset.pokemon);
    if (sets.length !== 1 || teambuilderDataKey(sets[0].species) !== teambuilderDataKey(slot?.selectedBattleSpecies || slot?.pokemonName)) return alert("Enter one set for the same locked Pokémon form.");
    const set = Object.fromEntries(["level", "teraType", "ability", "item", "moves", "nature", "evs", "ivs"].map(key => [key, sets[0][key]]));
    if (set.item === slot.adaptiveSets[1].item) set.itemInventoryItemId = slot.adaptiveSets[1].itemInventoryItemId || "";
    return requestServerTeamChange("repair-adaptive-alternate", playerId, "", button.dataset.windowId, { set });
  }
  if(button.dataset.adaptiveSelect==='paired'){
    const input={},root=`[data-adaptive-panel="${CSS.escape(playerId)}"]`;
    for(const select of document.querySelectorAll(root+' [data-paired-set]')){
      if(!select.value)return alert('Choose each required set and held Item.');
      const key=select.dataset.pairedSet;
      const field=key==='item'?'itemIndex':key==='flex' && document.querySelector(root+' [data-paired-set="adaptive"]')?'flexSetIndex':'setIndex';
      input[field]=Number(select.value);
    }
    return chooseSubmittedSet(playerId,button.dataset.battleId,input);
  }
  if (button.hasAttribute("data-adaptive-select")) return chooseSubmittedSet(playerId,button.dataset.battleId,{setIndex:Number(button.dataset.adaptiveSelect)});
  if (currentPhaseTeams()[playerId]?.locked) return;
  const build = existingTeamBuildDraftForPlayer(playerId);
  if (!build) return;
  const key=button.closest('[data-loadout-source]').dataset.loadoutSource;
  const reveal=SagaShowboat.current(state,playerId);
  if(reveal?.source===key || (key==='equipmentManager' && reveal?.equipment))return;
  if (button.hasAttribute("data-adaptive-clear")) delete build[key];
  else if(key==='equipmentManager'){
    const selected=button.closest('[data-loadout-source]').querySelector('[data-equipment-alternate]').value;
    const slot=build.slots[3],item=equipmentManagerAlternatives(player,build).find(i=>i.id===selected);
    if(!item || !slot?.pokemonRecordId)return alert('Choose a second held Item in Slot 4.');
    build.equipmentManager={pokemonRecordId:slot.pokemonRecordId,item:item.name,itemInventoryItemId:item.id};
  }else {
    const panel = button.closest("[data-adaptive-panel]");
    const pokemonRecordId = panel.querySelector("[data-adaptive-pokemon]").value, alternateBuildId = panel.querySelector("[data-adaptive-build]").value;
    if (!pokemonRecordId || !alternateBuildId) return alert("Choose a Pokémon and a second saved draft.");
    const candidate={...build,[key]:{pokemonRecordId,alternateBuildId}};
    try{SagaTeamLoadouts.alternate(state,playerId,candidate,key);}
    catch(error){return alert(error.message);}
    build[key]=candidate[key];
  }
  await saveState({ immediate: true, immediateBackend: true }); render();
});
