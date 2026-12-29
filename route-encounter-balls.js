"use strict";

function routeEncounterBallOptions(kind) {
  const data = teambuilderDataSource();
  const names = Object.values(kind === "move" ? data.moves || {} : data.abilities || {}).map(row => row.name).filter(Boolean);
  // Safari is Apex-eligible: declaration allows Apex before the recipient is known.
  return [...new Set(names)].filter(name => (kind !== "move" || !rivalSagaMoveIsExcluded(name))
    && frontierCustomizationAllowed({ naturalTier: "Safari" }, kind, name)).sort();
}

function v2HasEncounterBall(player) {
  return Boolean(SagaPerkRuntime.beastInADream(state,player?.id)) || ["beast-ball-token", "dream-ball-token"].some(id => (player?.inventory || []).some(token => v2TokenIdentityMatches(token, id)));
}

function routeEncounterBallChoicesForResult(result) {
  const opportunity = v2FindOpportunity(v2EnsureRouteSeriesState(state.series), result.opportunityId).opportunity;
  return (opportunity?.encounterBalls || []).map(({ kind, name, perkId }) => ({ kind, name, perkId }));
}

function v2ApplyEncounterBallGrants(pokemon, result, recovery) {
  const grants = [];
  pokemon.routeEncounterMetadata.baseSnapshot ||= Object.fromEntries([
    "name", "currentSpecies", "acquiredSpeciesId", "currentEvolutionStage", "evolutionLineId", "spriteUrl", "chosenSpriteKey", "gameCornerMetadata"
  ].map(key => [key, structuredClone(pokemon[key])]));
  const { opportunity } = v2FindOpportunity(v2EnsureRouteSeriesState(state.series), result.opportunityId);
  const outcomes = (opportunity?.encounterBalls || []).map(declaration => {
    const eligible = frontierCustomizationAllowed(pokemon, declaration.kind, declaration.name);
    if (eligible) {
      const label = declaration.perkId ? "Beast In A Dream" : declaration.kind === "move" ? "Beast Ball" : "Dream Ball";
      grants.push({playerId:pokemon.trainerId,pokemonId:pokemon.id,effectName:label,applicationId:declaration.id});
      (pokemon.effectBuffs ||= []).push({ id: `${declaration.id}:${pokemon.id}`, type: declaration.kind === "move" ? "moveGrant" : "abilityGrant",
        status: "active", sourceType: declaration.perkId ? "perk" : "token", sourceEffectId: declaration.id, sourceName: label, sourceLabel: label,
        label: `${label}: ${declaration.name}`, clearable: true, duration: "permanent", series: state.series, gym: state.gym,
        ...(declaration.kind === "move" ? { mode: "specific-moves", moveNames: [declaration.name], pokemonRecordId: pokemon.id } : { abilityName: declaration.name }) });
    }
    if(declaration.perkId){
      const refunded=!eligible&&recovery?.id===declaration.id;
      return {kind:declaration.kind,name:declaration.name,perkId:declaration.perkId,declarationId:declaration.id,
        status:eligible?'granted':refunded?'refunded':'consumed',recoveryCost:refunded?recovery.cost:0};
    }
    return { kind: declaration.kind, name: declaration.name, status: eligible ? "granted" : "consumed", tokenInventoryId: declaration.tokenInventoryId };
  });
  pokemon.routeEncounterMetadata.ballOutcomes = outcomes;
  return grants;
}

function v2DreamRecovery(pokemon,result,selection){
  const {opportunity}=v2FindOpportunity(v2EnsureRouteSeriesState(state.series),result.opportunityId);
  const perk=opportunity?.encounterBalls?.find(d=>d.perkId==='beast-in-a-dream');
  if(!perk||frontierCustomizationAllowed(pokemon,perk.kind,perk.name))return;
  const player=state.players.find(p=>p.id===perk.playerId);
  const cost=SagaModifierActionRules.actionPrice(state,1000).finalPrice;
  const option={id:perk.id,name:'Beast In A Dream',customization:perk.name,cost};
  if(selection===undefined){
    throw Object.assign(Error('Choose whether to keep your Perk use.'),{ballRecovery:{resultId:result.resultId,
      revision:result.currentRevision,balance:Number(player.balance||0),options:[option]}});
  }
  if(!selection.length)return;
  if(selection.length!==1||selection[0]!==perk.id||Number(player.balance||0)<cost)throw Error('Review the recovery cost before accepting.');
  return option;
}

function v2DeclareEncounterBall(playerId, opportunityId, tokenId, kind, name, perk=false) {
  const routeState = v2EnsureRouteSeriesState(state.series);
  const { route, opportunity } = v2FindOpportunity(routeState, opportunityId);
  if (!route || !opportunity || opportunity.playerId !== playerId || currentPhase() !== "action") throw new Error("Choose your own pending Route encounter during Actions.");
  v2AssertRouteActor(opportunity, activePlayer().id, "Encounter Ball");
  const existing = !perk && opportunity.encounterBalls?.find(row => row.tokenInventoryId === tokenId);
  if (existing) {
    if (existing.kind !== kind || teambuilderDataKey(existing.name) !== teambuilderDataKey(name)) throw new Error("This Ball already has a different committed choice.");
    return opportunity;
  }
  if (opportunity.status !== "pending" || opportunity.explorerCandidates?.length || opportunity.familyReunionChoices || opportunity.consumedByResultId) throw new Error("Declare the Ball before the Pokémon is rolled.");
  if (!["move", "ability"].includes(kind)) throw new Error("Choose a move or Ability.");
  if (opportunity.encounterBalls?.some(row => row.kind === kind)) throw new Error("This encounter already has that Ball's choice committed.");
  const canonical = routeEncounterBallOptions(kind).find(option => teambuilderDataKey(option) === teambuilderDataKey(name));
  if (!canonical) throw new Error("Choose a legal move or Ability from the available list.");
  const player = state.players.find(row => row.id === playerId);
  if(controlTokenEffects.tokenActivationBlocked(state,playerId))throw Error('Embargo prevents Ball declarations.');
  const use=perk&&SagaPerkRuntime.beastInADream(state,playerId);
  if(perk&&(!use||tokenId))throw Error('Beast In A Dream is unavailable.');
  const token = !perk && v2ConsumeExactRouteToken(player, kind === "move" ? "beast-ball-token" : "dream-ball-token", tokenId);
  const declaration = perk ? {id:crypto.randomUUID(),perkId:'beast-in-a-dream',kind,name:canonical,playerId,
    series:state.series,gym:state.gym,...use,createdAt:new Date().toISOString()} : { id: `encounter-ball:${opportunityId}:${token.id}`, kind, name: canonical,
    tokenInventoryId: token.id, consumedToken: structuredClone(token), playerId, createdAt: new Date().toISOString() };
  (opportunity.encounterBalls ||= []).push(declaration);
  v2BumpRouteRevision(routeState);
  addLogEntry({ action: "pokemon", category: "pokemon", type: "route-encounter-ball", playerId, player: player.name,
    item: (perk?"Beast In A Dream · ":"")+`Committed ${kind === "move" ? "Beast Ball" : "Dream Ball"}: ${canonical} before Route ${route.routeNumber} encounter`,
    undoable: Boolean(connectedUndoRoom()), undone: false,
    undoData: { actionType: "undoEncounterBall", playerId, routeId: route.routeId, opportunityId, declarationId: declaration.id } });
  return opportunity;
}

async function useV2EncounterBall(opportunityId, tokenId, kind, name, perk=false) {
  try {
    if (connectedUndoRoom()) return await sendRouteActionCommand(perk?"beast-in-a-dream":"encounter-ball", opportunityId, tokenId, kind, name);
    await ensurePokemonBuildDataLoaded({ renderOnLoad: false });
    if (connectedUndoRoom()) await ensureBackendStateSavedBeforeAuthoritativeMutation();
    v2DeclareEncounterBall(activePlayer().id, opportunityId, tokenId, kind, name, perk);
    v2PersistAndRender();
  } catch (error) { alert(error.message || "Unable to declare Encounter Ball."); }
}

function routeEncounterBallCapabilities(opportunity, player) {
  if (!opportunity || opportunity.status !== "pending" || opportunity.playerId !== player.id) return [];
  const canUse=Boolean(SagaPerkRuntime.beastInADream(state,player.id))&&!opportunity.familyReunionChoices&&
    !opportunity.explorerCandidates?.length&&!controlTokenEffects.tokenActivationBlocked(state,player.id);
  return [["move", "beast-ball-token", "Beast Ball"], ["ability", "dream-ball-token", "Dream Ball"]].flatMap(([kind, id, label]) => {
    const committed = opportunity.encounterBalls?.find(row => row.kind === kind);
    const token = (player.inventory || []).find(row => v2TokenIdentityMatches(row, id));
    if (!committed && !token && !canUse) return [];
    const options=committed?[]:routeEncounterBallOptions(kind);
    const listId = `route-ball-${kind}-choices`;
    const attrs=`data-v2-route-effect-apply="encounter-ball" data-v2-opportunity-id="${escapeHtml(opportunity.opportunityId)}" data-v2-ball-kind="${kind}"`;
    const sourceLabel=committed?(committed.perkId?'Beast In A Dream':'Inventory'):
      canUse?(token?'Inventory or Perk':'Beast In A Dream'):'Inventory';
    return [{ id, label, marker: kind === "move" ? "B" : "D", countLabel: committed ? "Committed" : "Ready", sourceLabel,
      description: committed ? `${committed.name} · Pokémon still random` : `Choose ${kind === "move" ? "a move" : "an Ability"} before drawing.`,
      detailHtml: committed ? `<p>${escapeHtml(committed.name)} is committed to this encounter.</p>` : !options.length ? '<p role="status">Loading customization choices…</p>' : `
        <label class="v2-route-effect-field">${kind === "move" ? "Move" : "Ability"}
          <input type="text" list="${listId}" data-v2-route-effect-field="ballChoice" placeholder="Search legal ${kind === "move" ? "moves" : "Abilities"}" autocomplete="off">
          <datalist id="${listId}">${options.map(name => `<option value="${escapeHtml(name)}"></option>`).join("")}</datalist>
        </label>
        <p>Apex choices require an eligible random recipient.</p>
        ${token?`<button class="v2-route-effect-apply" type="button" ${attrs} data-v2-token-id="${escapeHtml(token.id)}">Commit ${label}</button>`:''}
        ${canUse?`<p>One shared use per Gym for either Ball. Your inventory stays unchanged.</p>
          <button class="v2-route-effect-apply" type="button" ${attrs} data-dream-perk>Use Beast In A Dream</button>`:''}` }];
  });
}
