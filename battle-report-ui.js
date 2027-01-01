"use strict";
// Ephemeral read model: never part of state, undo snapshots or local storage.
let privateGameplayView = null;
const privateReportSelectionDrafts = new Map();
function privateReportSelectionKey(playerId, sessionId) {
  return JSON.stringify([currentBackendGameId(), siteShellState.authenticatedUserId,
    backendSync.saveIdentityEpoch, currentPhaseKey(), playerId, sessionId]);
}
function resetPrivateGameplayView() {
  privateGameplayView = null;
  document.getElementById("rentalGallery")?.close();
  privateReportSelectionDrafts.clear();
  globalThis.PlotTwistUI?.clear();
  document.querySelectorAll("[data-battle-report-panel],[data-teambuilder-battle-reference],[data-teambuilder-prep-decisions]").forEach(panel => panel.remove());
  const desk=document.getElementById("battleDecisionDesk");if(desk){desk.replaceChildren();desk.hidden=true;}
}
function acceptPrivateGameplayView(data) {
  // A later status-only update can reuse the previous picker data. Preserve
  // the version of the actual choices when spreading that view forward.
  if(data?.effectStatus && Object.hasOwn(data,'juggleOptions') && !Object.hasOwn(data,'classPickerVersion'))
    data={...data,classPickerVersion:data.effectStatus.version};
  privateGameplayView = {gameId:currentBackendGameId(), userId:siteShellState.authenticatedUserId,
    epoch:backendSync.saveIdentityEpoch, gymId:currentPhaseKey(), data:data || {battleReports:[], battleReportOptions:[]}};
}
function currentPrivateGameplayView() {
  const view = privateGameplayView;
  return view && view.gameId === currentBackendGameId() && view.userId === siteShellState.authenticatedUserId
    && view.epoch === backendSync.saveIdentityEpoch && view.gymId === currentPhaseKey() ? view.data : null;
}
function renderPrivateBattleReports(player,{mode="all"}={}) {
  const view = currentPrivateGameplayView();
  if (!view || !privatePrepAccessForPlayer(player, "Battle Report").allowed) return "";
  const options = (view.battleReportOptions || []).filter(option => option.playerId === player.id);
  const reports = [...(view.battleReports || []), ...(view.foresightReports || []).map(report => ({ ...report, source: 'Foresight' }))]
    .filter(report => report.playerId === player.id);
  const scouting=(view.scoutingReports||[]).filter(report=>report.playerId===player.id);
  const weakSpot=(view.weakSpotReports||[]).find(report=>report.playerId===player.id);
  if (!options.length && !reports.length && !scouting.length && !weakSpot) return "";
  const hidden = typeof hiddenInformationActive==='function'&&hiddenInformationActive();
  const ready = !hidden&&currentPhase() === "battle" && battlePhaseStateMeta().substep === "teamPreview";
  const opponents = state.players.filter(opponent => opponent.id !== player.id);
  const selections = mode === "intel" || !ready ? "" : options.filter(option => !option.used).map((option,index) => {
    const draft = privateReportSelectionDrafts.get(privateReportSelectionKey(player.id,option.sessionId)) || [];
    let complete = true;
    const rows = opponents.filter(opponent => !option.opponentIds || option.opponentIds.includes(opponent.id)).map(opponent => {
      const slots = (currentPhaseTeams()[opponent.id]?.lockedSlots || []).filter(slot => slot.pokemonRecordId);
      const limit = Math.min(option.choicesPerOpponent, slots.length);
      if (!limit) return "";
      const selected = slots.filter(slot => draft.some(pick => pick.ownerPlayerId === opponent.id && pick.pokemonRecordId === slot.pokemonRecordId)).slice(0,limit);
      if (selected.length < limit) complete = false;
      return `<fieldset data-report-limit="${limit}">
        <legend>${escapeHtml(opponent.name)} <output>${selected.length} / ${limit}</output></legend>
        <div class="battle-pick-grid">${slots.map((slot,i) => battlePickCard(slot.selectedBattleSpecies || slot.pokemonName || "Pokémon",
          `Slot ${i+1}`, `data-report-opponent="${escapeHtml(opponent.id)}" value="${escapeHtml(slot.pokemonRecordId)}"`,
          selected.includes(slot), selected.length === limit && !selected.includes(slot))).join("")}</div>
      </fieldset>`;
    }).join("");
    if (!rows) return "";
    const body = `<section data-report-session="${escapeHtml(option.sessionId)}">
      <p>${option.choicesPerOpponent === 1 ? "Choose one Pokémon from each Trainer." : `Choose ${option.choicesPerOpponent} Pokémon from each Trainer, or all of them if fewer are shown.`}</p>
      <div class="battle-report-rows">${rows}</div>
      <footer class="battle-pick-footer"><small>Selections are final. Only you can see the report in Team Builder → Scouting &amp; exports.</small>
        <button type="button" class="buy-button" data-receive-battle-report="${escapeHtml(player.id)}" ${complete ? "" : "disabled"}>Receive report</button>
      </footer></section>`;
    return ClassScenes.scene("report",option.source || "Battle Report",
      player.name + (options.length > 1 ? ` · Report ${index+1}` : ""),body,"data-battle-picks",true);
  }).join("");
  if(mode==="choices")return selections ? `<div data-battle-report-panel>${selections}</div>` : "";
  const results = reports.map((report, index) => `<details class="battle-report-result" ${reports.length === 1 ? "open" : ""}><summary>${escapeHtml(report.source || 'Received report')} ${index + 1} · ${report.targets.reduce((count, target) => count + (target.sets?.length || 1), 0)} submitted sets</summary>
    ${!report.targets.length && report.source === 'Foresight' ? '<p class="gc-rule-note">None of your marked Pokémon were brought to this Battle Phase.</p>' : ''}
    ${report.targets.flatMap(target => (target.sets || [target.set]).map((set, setIndex) => ({ ...target, set, setIndex }))).map(target => {
      const set = target.set;
      const stats = value => Object.entries(value || {}).map(([key, amount]) => `${key.toUpperCase()} ${amount ?? "—"}`).join(" · ");
      return `<article><p class="eyebrow">${escapeHtml(state.players.find(opponent => opponent.id === target.ownerPlayerId)?.name || 'Trainer')} · Submitted revision ${target.revisionNumber}${target.sets ? ` · Adaptive Set ${target.setIndex + 1}` : ""}</p><h4>${escapeHtml(target.species)}</h4>
        <p class="battle-report-moves">${set.moves.map(escapeHtml).join(" · ") || "No moves submitted"}</p>
        <dl><div><dt>Ability</dt><dd>${escapeHtml(set.ability || "None")}</dd></div><div><dt>${set.items?"Held Items":"Held Item"}</dt><dd>${escapeHtml(set.items?.join(" / ") || set.item || "None")}</dd></div><div><dt>Nature</dt><dd>${escapeHtml(set.nature || "None")}</dd></div><div><dt>Level / Tera</dt><dd>${set.level ?? "Not recorded"} / ${escapeHtml(set.teraType || "None")}</dd></div></dl>
        <p class="gc-rule-note">EVs: ${escapeHtml(stats(set.evs))}<br>IVs: ${escapeHtml(stats(set.ivs))}</p></article>`;
    }).join("")}</details>`).join("");
  const scouted=scouting.map(report=>`<details class="battle-report-result" open><summary>Scouting Report</summary>${report.targets.map(target=>
    `<article><p class="eyebrow">${escapeHtml(state.players.find(p=>p.id===target.playerId)?.name||'Trainer')}</p><h4>${escapeHtml(target.species)}</h4>
    <p class="battle-report-moves">${target.moves.map(escapeHtml).join(" · ")||'No moves submitted'}</p>
    <dl><div><dt>Ability</dt><dd>${escapeHtml(target.ability||'None')}</dd></div></dl></article>`).join('')}</details>`).join('');
  const spotted=weakSpot ? `<details class="battle-report-result" open><summary>Weak Spot</summary>${weakSpot.targets.map(target=>
    `<article><p class="eyebrow">${escapeHtml(state.players.find(p=>p.id===target.playerId)?.name||'Trainer')}</p><h4>${escapeHtml(target.species)}</h4>
    <dl><div><dt>Held Item</dt><dd>${escapeHtml(target.item||'None')}</dd></div><div><dt>Ability</dt><dd>${escapeHtml(target.ability||'None')}</dd></div></dl></article>`).join('')||'<p>No revealed opponent exceeded the Natural Tier cap.</p>'}</details>` : '';
  if(!selections&&!results&&!scouted&&!spotted)return "";
  return `<section class="battle-report-panel" data-battle-report-panel><header><p class="eyebrow">Private intelligence</p><h3>Battle Reports</h3><p>Submitted information for your Trainer.</p></header>${selections}${results}${scouted}${spotted}</section>`;
}
function selectedBattleReportPicks(panel) {
  return [...panel.querySelectorAll('[data-report-opponent][aria-pressed="true"]')].map(card => ({
    ownerPlayerId:card.dataset.reportOpponent, pokemonRecordId:card.value
  }));
}
function toggleBattleReportPick(card) {
  const panel = card.closest("[data-report-session]");
  const group = card.closest("[data-report-limit]");
  const submit = panel.querySelector("[data-receive-battle-report]");
  if (card.disabled || submit.dataset.submitting) return;
  const limit = Number(group.dataset.reportLimit);
  card.setAttribute("aria-pressed", String(card.getAttribute("aria-pressed") !== "true"));
  const count = group.querySelectorAll('[aria-pressed="true"]').length;
  group.querySelector("output").textContent = `${count} / ${limit}`;
  for (const other of group.querySelectorAll("[data-report-opponent]")) {
    other.disabled = count >= limit && other.getAttribute("aria-pressed") !== "true";
  }
  const picks = selectedBattleReportPicks(panel);
  privateReportSelectionDrafts.set(privateReportSelectionKey(submit.dataset.receiveBattleReport,panel.dataset.reportSession),picks);
  submit.disabled = [...panel.querySelectorAll("[data-report-limit]")].some(row =>
    row.querySelectorAll('[aria-pressed="true"]').length !== Number(row.dataset.reportLimit));
}
async function receivePrivateBattleReport(button) {
  const panel = button.closest("[data-report-session]");
  const selections = selectedBattleReportPicks(panel);
  if (!selections.length || selections.some(selection => !selection.pokemonRecordId)) return alert("Choose a revealed Pokémon for each selection.");
  if (new Set(selections.map(selection => JSON.stringify([selection.ownerPlayerId, selection.pokemonRecordId]))).size !== selections.length) return alert("Choose different Pokémon from each opponent.");
  const draftKey = privateReportSelectionKey(button.dataset.receiveBattleReport, panel.dataset.reportSession);
  privateReportSelectionDrafts.set(draftKey, selections);
  button.dataset.submitting = "true";
  button.disabled = true;
  try {
    const received = await requestServerTeamChange("receive-battle-report", button.dataset.receiveBattleReport, "", "", {sessionId:panel.dataset.reportSession, selections});
    if (received) privateReportSelectionDrafts.delete(draftKey);
    return received;
  } finally {
    delete button.dataset.submitting;
    if (button.isConnected) button.disabled = false;
  }
}
