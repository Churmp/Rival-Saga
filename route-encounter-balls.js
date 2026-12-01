"use strict";

function routeEncounterBallOptions(kind) {
  const data = teambuilderDataSource();
  const names = Object.values(kind === "move" ? data.moves || {} : data.abilities || {}).map(row => row.name).filter(Boolean);
  // Safari is Apex-eligible: declaration allows Apex before the recipient is known.
  return [...new Set(names)].filter(name => (kind !== "move" || !rivalSagaMoveIsExcluded(name))
    && frontierCustomizationAllowed({ naturalTier: "Safari" }, kind, name)).sort();
}

function v2HasEncounterBall(player) {
  return ["beast-ball-token", "dream-ball-token"].some(id => (player?.inventory || []).some(token => v2TokenIdentityMatches(token, id)));
}

function routeEncounterBallChoicesForResult(result) {
  const opportunity = v2FindOpportunity(v2EnsureRouteSeriesState(state.series), result.opportunityId).opportunity;
  return (opportunity?.encounterBalls || []).map(({ kind, name }) => ({ kind, name }));
}

function v2ApplyEncounterBallGrants(pokemon, result) {
  pokemon.routeEncounterMetadata.baseSnapshot ||= Object.fromEntries([
    "name", "currentSpecies", "acquiredSpeciesId", "currentEvolutionStage", "evolutionLineId", "spriteUrl", "chosenSpriteKey", "gameCornerMetadata"
  ].map(key => [key, structuredClone(pokemon[key])]));
  const { opportunity } = v2FindOpportunity(v2EnsureRouteSeriesState(state.series), result.opportunityId);
  const outcomes = (opportunity?.encounterBalls || []).map(declaration => {
    const eligible = frontierCustomizationAllowed(pokemon, declaration.kind, declaration.name);
    if (eligible) {
      const label = declaration.kind === "move" ? "Beast Ball" : "Dream Ball";
      (pokemon.effectBuffs ||= []).push({ id: `${declaration.id}:${pokemon.id}`, type: declaration.kind === "move" ? "moveGrant" : "abilityGrant",
        status: "active", sourceType: "token", sourceEffectId: declaration.id, sourceName: label, sourceLabel: label,
        label: `${label}: ${declaration.name}`, clearable: true, duration: "permanent", series: state.series, gym: state.gym,
        ...(declaration.kind === "move" ? { mode: "specific-moves", moveNames: [declaration.name], pokemonRecordId: pokemon.id } : { abilityName: declaration.name }) });
    }
    return { kind: declaration.kind, name: declaration.name, status: eligible ? "granted" : "consumed", tokenInventoryId: declaration.tokenInventoryId };
  });
  pokemon.routeEncounterMetadata.ballOutcomes = outcomes;
}

function v2DeclareEncounterBall(playerId, opportunityId, tokenId, kind, name) {
  const routeState = v2EnsureRouteSeriesState(state.series);
  const { route, opportunity } = v2FindOpportunity(routeState, opportunityId);
  if (!route || !opportunity || opportunity.playerId !== playerId || currentPhase() !== "action") throw new Error("Choose your own pending Route encounter during Actions.");
  v2AssertRouteActor(opportunity, activePlayer().id, "Encounter Ball");
  const existing = opportunity.encounterBalls?.find(row => row.tokenInventoryId === tokenId);
  if (existing) {
    if (existing.kind !== kind || teambuilderDataKey(existing.name) !== teambuilderDataKey(name)) throw new Error("This Ball already has a different committed choice.");
    return opportunity;
  }
  if (opportunity.status !== "pending" || opportunity.consumedByResultId) throw new Error("Declare the Ball before the Pokémon is rolled.");
  if (!["move", "ability"].includes(kind)) throw new Error("Choose a move or Ability.");
  if (opportunity.encounterBalls?.some(row => row.kind === kind)) throw new Error("This encounter already has that Ball's choice committed.");
  const canonical = routeEncounterBallOptions(kind).find(option => teambuilderDataKey(option) === teambuilderDataKey(name));
  if (!canonical) throw new Error("Choose a legal move or Ability from the available list.");
  const player = state.players.find(row => row.id === playerId);
  const token = v2ConsumeExactRouteToken(player, kind === "move" ? "beast-ball-token" : "dream-ball-token", tokenId);
  const declaration = { id: `encounter-ball:${opportunityId}:${token.id}`, kind, name: canonical,
    tokenInventoryId: token.id, consumedToken: structuredClone(token), playerId, createdAt: new Date().toISOString() };
  (opportunity.encounterBalls ||= []).push(declaration);
  v2BumpRouteRevision(routeState);
  addLogEntry({ action: "pokemon", category: "pokemon", type: "route-encounter-ball", playerId, player: player.name,
    item: `Committed ${kind === "move" ? "Beast Ball" : "Dream Ball"}: ${canonical} before Route ${route.routeNumber} encounter`,
    undoable: Boolean(connectedUndoRoom()), undone: false,
    undoData: { actionType: "undoEncounterBall", playerId, routeId: route.routeId, opportunityId, declarationId: declaration.id } });
  return opportunity;
}

async function useV2EncounterBall(opportunityId, tokenId, kind, name) {
  try {
    if (connectedUndoRoom()) return await sendRouteActionCommand("encounter-ball", opportunityId, tokenId, kind, name);
    await ensurePokemonBuildDataLoaded({ renderOnLoad: false });
    if (connectedUndoRoom()) await ensureBackendStateSavedBeforeAuthoritativeMutation();
    v2DeclareEncounterBall(activePlayer().id, opportunityId, tokenId, kind, name);
    v2PersistAndRender();
  } catch (error) { alert(error.message || "Unable to declare Encounter Ball."); }
}

function routeEncounterBallCapabilities(opportunity, player) {
  if (!opportunity || opportunity.status !== "pending" || opportunity.playerId !== player.id) return [];
  return [["move", "beast-ball-token", "Beast Ball"], ["ability", "dream-ball-token", "Dream Ball"]].flatMap(([kind, id, label]) => {
    const committed = opportunity.encounterBalls?.find(row => row.kind === kind);
    const token = (player.inventory || []).find(row => v2TokenIdentityMatches(row, id));
    if (!committed && !token) return [];
    const listId = `route-ball-${kind}-choices`;
    return [{ id, label, marker: kind === "move" ? "B" : "D", countLabel: committed ? "Committed" : "Ready", sourceLabel: "Inventory",
      description: committed ? `${committed.name} · Pokémon still random` : `Choose ${kind === "move" ? "a move" : "an Ability"} before drawing.`,
      detailHtml: committed ? `<p>${escapeHtml(committed.name)} is committed to this encounter.</p>` : `
        <label class="v2-route-effect-field">${kind === "move" ? "Move" : "Ability"}
          <input type="text" list="${listId}" data-v2-route-effect-field="ballChoice" placeholder="Search legal ${kind === "move" ? "moves" : "Abilities"}" autocomplete="off">
          <datalist id="${listId}">${routeEncounterBallOptions(kind).map(name => `<option value="${escapeHtml(name)}"></option>`).join("")}</datalist>
        </label>
        <p>Apex choices require an eligible random recipient.</p>
        <button class="v2-route-effect-apply" type="button" data-v2-route-effect-apply="encounter-ball" data-v2-opportunity-id="${escapeHtml(opportunity.opportunityId)}" data-v2-token-id="${escapeHtml(token.id)}" data-v2-ball-kind="${kind}">Commit ${label}</button>` }];
  });
}
