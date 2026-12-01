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
  session.results.push("Adaptive Loadout: submit two legal sets for one Pokémon from your Battle team card.");
  saveModernActionSession(session);
}
function adaptiveSetSummary(set) {
  return `${(set.moves || []).join(" · ")} — ${set.ability || "No Ability"} / ${set.item || "No Item"} / ${set.nature || "Hardy"}`;
}
function adaptiveBattleExport(player, team, battle) {
  const selection = team.adaptiveSelections?.[battle?.id];
  if (!selection) return "";
  const lineup = rangerReserveLineup(player.id, battle.id);
  const slots = team.lockedSlots.filter(slot => slot.pokemonRecordId && (!lineup || lineup.includes(slot.pokemonRecordId))).map(slot => ({
    ...(slot.adaptiveSets?.[selection.setIndex] || slot.setSnapshot), pokemonRecordId: slot.pokemonRecordId,
    selectedBattleSpecies: slot.selectedBattleSpecies, assignedBadgePoints: slot.assignedBadgePoints
  }));
  return teambuilderExportShowdownText({ playerId: player.id, series: state.series, gym: state.gym, slots }, player);
}
function renderAdaptiveLoadout(player, team, allowed) {
  const marked = (team.lockedSlots || []).find(slot => slot.adaptiveLoadout);
  if (team.locked) {
    if (!marked) return "";
    const name = marked.selectedBattleSpecies || marked.pokemonName || "Pokémon";
    if (!allowed) return battleTeamsRevealed() ? `<p class="gc-rule-note">${escapeHtml(name)} · Adaptive Loadout</p>` : "";
    const battle = rangerReserveBattle(player.id), selected = team.adaptiveSelections?.[battle?.id];
    const repair = battlePhaseStateMeta().revisionWindows?.find(window => window.status === "open" && window.affectedPlayerId === player.id
      && window.affectedPokemonRecordId === marked.pokemonRecordId && window.revisionType === "sabotageSetRevision");
    const alternate = marked.adaptiveSets?.[1];
    const repairText = alternate ? [name + (alternate.item ? ` @ ${alternate.item}` : ""), `Ability: ${alternate.ability || ""}`,
      `Level: ${alternate.level || 100}`, ...(alternate.teraType ? [`Tera Type: ${alternate.teraType}`] : []),
      `${alternate.nature || "Hardy"} Nature`, ...["evs", "ivs"].map(key => `${key.toUpperCase()}: ${Object.entries(alternate[key] || {}).map(([stat, value]) => `${value} ${stat.toUpperCase()}`).join(" / ")}`),
      ...(alternate.moves || []).map(move => `- ${move}`)].join("\n") : "";
    return `<section class="action-visit-feature" data-adaptive-panel="${escapeHtml(player.id)}"><p class="eyebrow">Adaptive Loadout · Private</p><h3>${escapeHtml(name)}</h3>
      ${(marked.adaptiveSets || []).map((set, index) => `<p><strong>Set ${index + 1}</strong> · ${escapeHtml(adaptiveSetSummary(set))}</p>`).join("")}
      ${repair ? `<label>Repair Set 2 · Showdown format<textarea rows="10" data-adaptive-repair-text>${escapeHtml(repairText)}</textarea></label><button class="ghost-button" data-adaptive-repair="${escapeHtml(player.id)}" data-window-id="${escapeHtml(repair.id)}">Save Set 2 Repair</button><p class="gc-rule-note">Repair Set 1 in Team Builder. Then confirm the existing team revision; both sets must be legal. Pokémon, form and Badge assignment remain locked.</p>` : ""}
      ${battle && battleTeamsRevealed() ? selected ? `<p>Set ${selected.setIndex + 1} locked for Rival Battle ${battle.order}.</p><label>Private battle export<textarea readonly rows="8" data-adaptive-export>${escapeHtml(adaptiveBattleExport(player, team, battle))}</textarea></label>` : `<p>Choose the frozen set for Rival Battle ${battle.order}.</p><div class="inline-actions">${[0, 1].map(index => `<button class="ghost-button" data-adaptive-select="${index}" data-player-id="${escapeHtml(player.id)}" data-battle-id="${escapeHtml(battle.id)}" ${battle.status !== "Not Started" ? "disabled" : ""}>Lock Set ${index + 1}</button>`).join("")}</div>` : '<p>Both sets are frozen. Choose before each Rival Battle after Team Preview.</p>'}</section>`;
  }
  if (!allowed || !currentAdaptiveRegistration(player.id)) return "";
  const build = existingTeamBuildDraftForPlayer(player.id);
  if (!build) return '<p class="gc-rule-note">Create your team draft to configure Adaptive Loadout.</p>';
  const drafts = (state.teambuilder.buildsByPlayerId[player.id] || []).filter(entry => entry.id !== build.id && entry.series === state.series && Number(entry.gym) === Number(state.gym));
  return `<section class="action-visit-feature" data-adaptive-panel="${escapeHtml(player.id)}"><p class="eyebrow">Adaptive Loadout</p><h3>Two sets, one Pokémon</h3><p>Build your alternate set in a second saved draft for this Gym. Both sets must use the same form and Badge assignment. Both are frozen when you submit your team.</p>
    <label>Pokémon<select data-adaptive-pokemon><option value="">Choose Pokémon</option>${build.slots.filter(slot => slot.pokemonRecordId).map(slot => `<option value="${escapeHtml(slot.pokemonRecordId)}" ${build.adaptiveLoadout?.pokemonRecordId === slot.pokemonRecordId ? "selected" : ""}>${escapeHtml(slot.selectedBattleSpecies || findPokemonRecord(slot.pokemonRecordId)?.name || "Pokémon")}</option>`).join("")}</select></label>
    <label>Alternate draft<select data-adaptive-build><option value="">Choose second draft</option>${drafts.map(draft => `<option value="${escapeHtml(draft.id)}" ${build.adaptiveLoadout?.alternateBuildId === draft.id ? "selected" : ""}>${escapeHtml(draft.name)}</option>`).join("")}</select></label>
    <button class="ghost-button" data-adaptive-configure="${escapeHtml(player.id)}">Save Loadout Selection</button><button class="ghost-button" data-adaptive-clear="${escapeHtml(player.id)}">Use One Set</button></section>`;
}
function adaptiveBattleReady(battle) {
  if (!battle) return true;
  return [battle.player1Id, battle.player2Id].every(id => {
    const team = currentPhaseTeams()[id];
    return !(team?.lockedSlots || []).some(slot => slot.adaptiveLoadout)
      || Boolean(team.adaptiveSelections?.[battle.id]) || team.adaptiveReadyBattleIds?.includes(battle.id);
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
    const slot = currentPhaseTeams()[playerId]?.lockedSlots?.find(entry => entry.adaptiveLoadout);
    if (sets.length !== 1 || teambuilderDataKey(sets[0].species) !== teambuilderDataKey(slot?.selectedBattleSpecies || slot?.pokemonName)) return alert("Enter one set for the same locked Pokémon form.");
    const set = Object.fromEntries(["level", "teraType", "ability", "item", "moves", "nature", "evs", "ivs"].map(key => [key, sets[0][key]]));
    if (set.item === slot.adaptiveSets[1].item) set.itemInventoryItemId = slot.adaptiveSets[1].itemInventoryItemId || "";
    return requestServerTeamChange("repair-adaptive-alternate", playerId, "", button.dataset.windowId, { set });
  }
  if (button.hasAttribute("data-adaptive-select")) return requestServerTeamChange("choose-adaptive-set", playerId, "", "", { battleId: button.dataset.battleId, setIndex: Number(button.dataset.adaptiveSelect) });
  if (currentPhaseTeams()[playerId]?.locked) return;
  const build = existingTeamBuildDraftForPlayer(playerId);
  if (!build) return;
  if (button.hasAttribute("data-adaptive-clear")) delete build.adaptiveLoadout;
  else {
    const panel = button.closest("[data-adaptive-panel]");
    const pokemonRecordId = panel.querySelector("[data-adaptive-pokemon]").value, alternateBuildId = panel.querySelector("[data-adaptive-build]").value;
    if (!pokemonRecordId || !alternateBuildId) return alert("Choose a Pokémon and a second saved draft.");
    build.adaptiveLoadout = { pokemonRecordId, alternateBuildId };
  }
  await saveState({ immediate: true, immediateBackend: true }); render();
});
