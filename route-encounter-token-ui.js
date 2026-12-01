"use strict";
let pendingRouteActionCommand = null;
async function sendRouteActionCommand(command, selection, tokenId = "", residentId = "", ballName = "", recoverBallIds) {
  const gameId = currentBackendGameId(), userId = siteShellState.authenticatedUserId, epoch = backendSync.saveIdentityEpoch;
  const context = () => gameId === currentBackendGameId() && userId === siteShellState.authenticatedUserId && epoch === backendSync.saveIdentityEpoch;
  const player = activePlayer();
  if (!(command === 'acquire' && canHostConfirmRebrand()) && !requirePrivatePrepAccess(player, "Routes")) return null;
  const choice = command === "purchase-extra" ? {}
    : command === "duplicate-preference" ? { routeNumber: Number(selection.routeNumber), residentId: selection.residentId, enabled: selection.enabled }
    : command === "acquire" ? { actionId: selection, ...(tokenId ? {legacyPokemonId:tokenId} : {}), ...(recoverBallIds!==undefined?{recoverBallIds}:{}) }
    : command === "encounter-ball" ? { opportunityId: selection, tokenId, kind: residentId, name: ballName }
    : command === "repel" ? { routeNumber: Number(selection), tokenId, battleTierId: residentId }
    : command === "master-ball" ? { opportunityId: selection, tokenId, residentId }
    : command === "extra-encounter" ? { routeNumber: Number(selection), tokenId }
    : command === "explore" ? { routeNumber: Number(selection) } : { opportunityId: selection };
  const fingerprint = JSON.stringify([gameId, userId, epoch, player.id, command, choice]);
  if (pendingRouteActionCommand?.fingerprint !== fingerprint) {
    await ensureBackendStateSavedBeforeAuthoritativeMutation();
    if (!context()) return null;
    pendingRouteActionCommand = { fingerprint, body: { command, ...choice, playerId: player.id,
      requestId: crypto.randomUUID(), expectedVersion: backendSync.version, clientId: backendSync.clientId } };
  }
  const response = await backendFetch(`/api/games/${encodeURIComponent(gameId)}/route-action`, { method: "POST", body: JSON.stringify(pendingRouteActionCommand.body) });
  const result = await response.json();
  if (!context()) return null;
  if (!response.ok || result.ballRecovery) {
    pendingRouteActionCommand = null;
    if(command==='acquire'&&result.ballRecovery&&recoverBallIds===undefined){
      const choiceVersion=backendSync.version;
      const selected=await chooseEncounterBallRecovery(result.ballRecovery);
      if(selected===null||!context())return null;
      if(backendSync.version!==choiceVersion||activePlayer().id!==player.id)throw new Error('The encounter changed while choosing recovery. Review it again before accepting.');
      return sendRouteActionCommand(command,selection,tokenId,residentId,ballName,selected);
    }
    throw new Error(result.error || "Unable to explore Route.");
  }
  pendingRouteActionCommand = null;
  await loadBackendState();
  if (!context()) return null;
  const workspace = v2RouteWorkspaceState(state.series), outcome = result.outcome;
  if (["repel", "encounter-ball", "duplicate-preference", "purchase-extra"].includes(command)) { render(); return outcome; }
  Object.assign(workspace, { selectedActionId: command === "extra-encounter" ? "extra-encounter" : "encounter", selectedRouteNumber: outcome.routeNumber, activeActionId: outcome.actionId,
    activeOpportunityId: outcome.resultId ? "" : outcome.opportunityId, screen: outcome.resultId ? "result" : "route-detail" });
  state.routeUiState.activeRouteActionIdBySeriesId[state.series] = outcome.actionId;
  if (outcome.nextActionId) {
    Object.assign(workspace,{activeActionId:outcome.nextActionId,activeOpportunityId:outcome.nextOpportunityId,screen:'route-detail'});
    state.routeUiState.activeRouteActionIdBySeriesId[state.series] = outcome.nextActionId;
  }
  state.routeUiState.lastRouteAcquisitionMessage = "";
  if (command === "acquire") {
    const pokemon = state.pokemonRecords.find(row => row.id === outcome.pokemonRecordId);
    if (pokemon) state.routeUiState.lastRouteAcquisitionMessage = `${pokemon.name} joined ${player.name}'s roster.`;
  }
  render();
  if (command === "explore") pushV2RoutePublicActivity({ stage: "exploring", actorPlayerId: player.id, seriesId: state.series, routeNumber: outcome.routeNumber });
  if (command === "acquire") pushV2RoutePublicActivity({ stage: "obtained", actorPlayerId: player.id, seriesId: state.series, routeNumber: outcome.routeNumber, pokemonRecordId: outcome.pokemonRecordId });
  else if (outcome.resultId) pushV2RoutePublicActivity({ stage: "encountered", actorPlayerId: player.id, seriesId: state.series, routeNumber: outcome.routeNumber });
  return outcome;
}
let pendingRouteRollCommand = null;
async function sendRouteRollCommand(command, actionId, tokenId = "") {
  const gameId = currentBackendGameId(), userId = siteShellState.authenticatedUserId, epoch = backendSync.saveIdentityEpoch;
  const context = () => gameId === currentBackendGameId() && userId === siteShellState.authenticatedUserId && epoch === backendSync.saveIdentityEpoch;
  const player = activePlayer();
  if (!requirePrivatePrepAccess(player, "Route reroll")) return;
  const fingerprint = JSON.stringify([gameId, userId, epoch, player.id, command, actionId, tokenId]);
  if (pendingRouteRollCommand?.fingerprint !== fingerprint) {
    await ensureBackendStateSavedBeforeAuthoritativeMutation();
    if (!context()) return;
    pendingRouteRollCommand = { fingerprint, body: { command, actionId, tokenId, playerId: player.id,
      requestId: crypto.randomUUID(), expectedVersion: backendSync.version, clientId: backendSync.clientId } };
  }
  const response = await backendFetch(`/api/games/${encodeURIComponent(gameId)}/route-roll`, { method: "POST", body: JSON.stringify(pendingRouteRollCommand.body) });
  const result = await response.json();
  if (!context()) return;
  if (!response.ok) { pendingRouteRollCommand = null; throw new Error(result.error || "Unable to reroll encounter."); }
  pendingRouteRollCommand = null;
  await loadBackendState();
  if (command === "token-reroll") state.liveRefereeCollapsed = false;
  render();
}
let pendingEncounterTokenCommand = null;
async function useRouteEncounterToken(command, tokenId, targetId, releaseId) {
  const gameId = currentBackendGameId(), userId = siteShellState.authenticatedUserId, epoch = backendSync.saveIdentityEpoch;
  const context = () => gameId === currentBackendGameId() && userId === siteShellState.authenticatedUserId && epoch === backendSync.saveIdentityEpoch;
  try {
    const player = activePlayer();
    if (!requirePrivatePrepAccess(player, "Encounter Tokens")) return;
    const fingerprint = JSON.stringify([gameId, userId, epoch, player.id, command, tokenId, targetId, releaseId]);
    if (pendingEncounterTokenCommand?.fingerprint !== fingerprint) {
      await ensureBackendStateSavedBeforeAuthoritativeMutation();
      if (!context()) return;
      pendingEncounterTokenCommand = { fingerprint, body: { command, playerId: player.id, tokenId, targetId, releaseId,
        requestId: crypto.randomUUID(), expectedVersion: backendSync.version, clientId: backendSync.clientId } };
    }
    const response = await backendFetch(`/api/games/${encodeURIComponent(gameId)}/encounter-token`, { method: "POST", body: JSON.stringify(pendingEncounterTokenCommand.body) });
    const result = await response.json();
    if (!context()) return;
    if (!response.ok) { pendingEncounterTokenCommand = null; throw new Error(result.error || "Encounter Token could not resolve."); }
    pendingEncounterTokenCommand = null;
    await loadBackendState(); render();
  } catch (error) { if (context()) alert(error.message || "Unable to use Encounter Token. Retry the same choice if the connection failed."); }
}
function routeEncounterTokenCapabilities(player) {
  if (currentPhase() !== "action") return [];
  const eligible = SagaRouteEncounterEligibility.eligible(state), own = eligible.filter(p => p.trainerId === player.id), rivals = eligible.filter(p => p.trainerId !== player.id);
  return [["quick-ball", "quick-ball-token", "Quick Ball"], ["honey", "honey-token", "Honey"]].flatMap(([command, id, label]) => {
    const token = (player.inventory || []).find(t => v2TokenIdentityMatches(t, id)
      || teambuilderDataKey(t.name) === teambuilderDataKey(label));
    if (!token) return [];
    const options = list => list.map(p => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} · ${escapeHtml(state.players.find(owner => owner.id === p.trainerId)?.name || p.trainerId)}</option>`).join("");
    const usable = rivals.length && (command === "honey" || own.length);
    return [{ id, label, marker: command === "honey" ? "H" : "Q", countLabel: "Ready", sourceLabel: "Inventory",
      description: command === "honey" ? "Copy a rival's Route encounter this Action Phase." : "Release your encounter, then permanently steal a rival's encounter.",
      detailHtml: !usable ? `<p>No eligible ${command === "quick-ball" ? "pair of encounters" : "rival encounters"} this Action Phase.</p>` : `
        ${command === "quick-ball" ? `<label class="v2-route-effect-field">Your encounter to release<select data-v2-route-effect-field="encounterRelease">${options(own)}</select></label>` : ""}
        <label class="v2-route-effect-field">Rival encounter<select data-v2-route-effect-field="encounterTarget">${options(rivals)}</select></label>
        <p>${command === "honey" ? "Copy its current evolution and form, without added development or held Items. The original stays with its Trainer." : "The stolen Pokémon keeps its identity and permanent development."}</p>
        <button class="v2-route-effect-apply" type="button" data-v2-route-effect-apply="${command}" data-v2-token-id="${escapeHtml(token.id)}">Use ${label}</button>` }];
  });
}

function chooseEncounterBallRecovery(recovery) {
  if(document.querySelector('.encounter-ball-recovery'))return Promise.resolve(null);
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');dialog.className='encounter-ball-recovery';
    dialog.innerHTML=`<form method="dialog"><h2>Keep your encounter</h2><p>These customizations could not be applied. Recover either Ball for $1,000, or leave it consumed.</p><div class="encounter-ball-recovery-options">${recovery.options.map(option=>`<label><input type="checkbox" value="${escapeHtml(option.id)}"><span><strong>${escapeHtml(option.name)}</strong><small>${escapeHtml(option.customization)}</small></span><strong>$1,000</strong></label>`).join('')}</div><footer><strong data-recovery-total>Total: $0</strong><div><button type="button" class="ghost-button" data-recovery-cancel>Cancel</button><button type="submit" class="buy-button">Accept encounter</button></div></footer></form>`;
    const selected=()=>[...dialog.querySelectorAll('input:checked')].map(input=>input.value);
    const update=()=>{const total=selected().length*1000;dialog.querySelector('[data-recovery-total]').textContent=`Total: ${formatMoney(total)}`;dialog.querySelector('[type=submit]').disabled=total>recovery.balance;};
    const finish=value=>{dialog.close();dialog.remove();resolve(value);};
    dialog.addEventListener('change',update);dialog.querySelector('form').addEventListener('submit',event=>{event.preventDefault();finish(selected());});
    dialog.querySelector('[data-recovery-cancel]').addEventListener('click',()=>finish(null));dialog.addEventListener('cancel',event=>{event.preventDefault();finish(null);});
    document.body.append(dialog);update();dialog.showModal();
  });
}
