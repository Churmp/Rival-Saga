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
  const selections = mode==="intel" || mode==="choices"&&!ready ? "" : options.filter(option => !option.used).map((option, index) => `
    <section class="battle-report-selection" data-report-session="${escapeHtml(option.sessionId)}">
      <p><strong>${escapeHtml(option.source || 'Report')} ${index + 1}</strong> · ${option.choicesPerOpponent} Pokémon per eligible opponent</p>
      ${ready ? `<div class="battle-report-opponents">${opponents.filter(opponent=>!option.opponentIds || option.opponentIds.includes(opponent.id)).map(opponent => {
        const slots = (currentPhaseTeams()[opponent.id]?.lockedSlots || []).filter(slot => slot.pokemonRecordId);
        const draft = privateReportSelectionDrafts.get(privateReportSelectionKey(player.id, option.sessionId)) || [];
        const picks = draft.filter(selection => selection.ownerPlayerId === opponent.id);
        return `<fieldset><legend>${escapeHtml(opponent.name)}</legend>${Array.from({length:Math.min(option.choicesPerOpponent, slots.length)}, (_, pick) =>
          `<label>Pokémon ${pick + 1}<select data-report-opponent="${escapeHtml(opponent.id)}"><option value="">Choose a revealed Pokémon</option>${slots.map((slot, slotIndex) => `<option value="${escapeHtml(slot.pokemonRecordId)}" ${picks[pick]?.pokemonRecordId === slot.pokemonRecordId ? "selected" : ""}>${slotIndex + 1}. ${escapeHtml(slot.selectedBattleSpecies || slot.pokemonName)}</option>`).join("")}</select></label>`).join("")}</fieldset>`;
      }).join("")}</div><button type="button" class="buy-button" data-receive-battle-report="${escapeHtml(player.id)}">Confirm selections & receive report</button><small>Selections are final. Only you receive the submitted sets.</small>`
        : hidden?'<p class="gc-rule-note">Hidden Information prevents this report from selecting revealed Pokémon.</p>':'<p class="gc-rule-note">Choose during Team Preview, after all teams are revealed.</p>'}
    </section>`).join("");
  if(mode==="choices")return selections?`<section class="battle-report-panel" data-battle-report-panel>${selections}<small>Received reports appear in Teambuilder → Scouting &amp; exports.</small></section>`:"";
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
async function receivePrivateBattleReport(button) {
  const panel = button.closest("[data-report-session]");
  const selections = [...panel.querySelectorAll("[data-report-opponent]")].map(select => ({ownerPlayerId:select.dataset.reportOpponent, pokemonRecordId:select.value}));
  if (!selections.length || selections.some(selection => !selection.pokemonRecordId)) return alert("Choose a revealed Pokémon for each selection.");
  if (new Set(selections.map(selection => JSON.stringify([selection.ownerPlayerId, selection.pokemonRecordId]))).size !== selections.length) return alert("Choose different Pokémon from each opponent.");
  const draftKey = privateReportSelectionKey(button.dataset.receiveBattleReport, panel.dataset.reportSession);
  privateReportSelectionDrafts.set(draftKey, selections);
  button.disabled = true;
  try {
    const received = await requestServerTeamChange("receive-battle-report", button.dataset.receiveBattleReport, "", "", {sessionId:panel.dataset.reportSession, selections});
    if (received) privateReportSelectionDrafts.delete(draftKey);
    return received;
  } finally { if (button.isConnected) button.disabled = false; }
}
