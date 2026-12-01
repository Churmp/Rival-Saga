function frontierOfferDescription(offer) { return offer.unavailable || (offer.researchChoices ? `Choose one of ${offer.researchChoices} random legal ${offer.reward === "move" ? "Moves in your selected category" : "Abilities; reroll the full selection once for free"}. ` : "") + (offer.levels ? "+3 Levels. " : "") + (offer.badge ? "+1 Badge. " : "") + (offer.effect === "badgeReduction" ? "−1 Badge requirement for this Pokémon. " : offer.effect === "teraCrown" ? "Access to all Tera Types. " : "") + (offer.reward && !offer.researchChoices ? "Choose " + (offer.reward === "tm" ? "a learnable TM" : offer.reward === "silph" ? "one of 2 Abilities and 4 Moves" : offer.reward === "stab" ? "a legal same-Type move" : "a legal " + offer.reward) + " per Pokémon. " : "") + (offer.temporary ? "Current Gym only." : "Permanent development."); }

"use strict";

// Current Notion Action rules. Sessions persist rolls and exact roster-instance rewards.
function playerHasActionPerk(playerId, name) {
  if (controlTokenEffects.playerSystemSuppressed(state, playerId, "perks")) return false;
  const key = teambuilderDataKey(name);
  const firstPass=SagaPerkRuntime.firstPass.find(id=>teambuilderDataKey(id)===key);
  if(firstPass)return SagaPerkRuntime.has(state,playerId,firstPass);
  const player = state.players.find((entry) => entry.id === playerId);
  return (player?.perks || []).some((perk) => teambuilderDataKey(typeof perk === "string" ? perk : perk?.name) === key
    && (typeof perk === "string" || !perk.status || perk.status === "active"))
    || activePerkAssignments(playerId).some((assignment) => teambuilderDataKey(assignment.perkName || assignment.name || assignment.perkId) === key);
}

function pokemonCenterFreeTreatmentAvailable(session, type) {
  if (!session) return false;
  if (session.centerPlatinum) return true;
  if (session.fullService) return !(session.freeTreatmentTypes || []).includes(type);
  const used=Number(session.freeTreatmentCount??((session.freeTreatmentUsed||session.freeCurseCleanseUsed)?1:0));
  return used<Number(session.freeTreatmentLimit||1);
}



function modernActionSession(locationId, playerId = activePlayer().id) {
  return (state.actionServiceSessions || []).find((session) => session.locationId === locationId
    && session.playerId === playerId && session.series === state.series && Number(session.gym) === Number(state.gym)
    && session.status === "active") || null;
}

function modernActionSessionAccess(locationId) {
  const player = activePlayer();
  if (!requirePrivatePrepAccess(player, "Action services") || currentPhase() !== "action") return null;
  const session = modernActionSession(locationId, player.id);
  const operation = currentActionOperation();
  return session && operation?.visitId === session.actionVisitId && operation.playerId === player.id ? session : null;
}

function createModernActionSession(locationId, fields = {}) {
  const player = activePlayer();
  const location = actionLocationById(locationId);
  const snapshot = actionSystemSnapshot(player.id);
  const visit = createLocationActionVisit(player, location, locationId + "-visit", "Visit " + location.name);
  if (!visit) return null;
  const session = { id: "location-" + visit.id, locationId, playerId: player.id, actionVisitId: visit.id,
    series: state.series, gym: Number(state.gym), status: "active", createdAt: new Date().toISOString(),
    purchases: [], results: [], ...fields };
  (state.actionServiceSessions ||= []).unshift(session);
  linkActionOperation(visit.id, { featureType: "action-service", featureSessionId: session.id });
  addLogEntry({ action: "phase", category: "action", player: player.name,
    item: player.name + " visited " + location.name, title: player.name + " visited " + location.name,
    summary: "Spent 1 Action at " + location.name, type: "action-service", categories: ["action"],
    playerIds: [player.id], actionVisitId: visit.id, visitId: visit.id, actionServiceSessionId: session.id,
    undoable: true, undone: false,
    undoData: { actionType: "undoActionSystemSnapshot", playerId: player.id, visitId: visit.id,
      series: state.series, gym: Number(state.gym), ...snapshot } });
  return session;
}

function saveModernActionSession(session) {
  const log = (state.log || []).find((entry) => entry.actionServiceSessionId === session.id);
  if (log) {
    log.summary = ["Spent 1 Action at " + actionLocationById(session.locationId).name, ...session.results].join("\n");
    log.details = session.purchases.map((purchase) => purchase.name + ": " + formatMoney(purchase.paid));
    log.ledgerEntryIds = session.purchases.map((purchase) => purchase.ledgerEntryId).filter(Boolean);
  }
  saveState();
  render();
}

function actionDevelopmentEffect(pokemon, session, type, fields = {}) {
  const effect = { id: session.id + "-effect-" + Math.random().toString(36).slice(2), type, status: "active",
    sourceType: "location", sourceEffectId: session.id, sourceName: actionLocationById(session.locationId).name,
    clearable: true, duration: "permanent", series: session.series, gym: session.gym,
    createdAt: new Date().toISOString(), ...fields };
  (pokemon.effectBuffs ||= []).push(effect);
  return effect;
}

function actionDevelopmentIsActive(effect) {
  return teambuilderMoveAccessGrantIsActive(effect);
}

function actionPokemonBadgeReduction(pokemon) {
  if (!pokemon) return 0;
  const rules = teambuilderRuleContextForPokemon(pokemon);
  if (rules.effectBuffs.some(effect => effect.type === 'badgeWaiver')) return window.SagaTeamFormRules.tiers.length + rules.badgeRequirementIncrease;
  return rules.effectBuffs
    .filter((effect) => effect.type === "badgeReduction")
    .reduce((total, effect) => total + Number(effect.amount || 0), Number(rules.naturalTierBonus || 0));
}

function actionPokemonHasTeraCrown(pokemon) {
  return Boolean(pokemon && teambuilderRuleContextForPokemon(pokemon).effectBuffs.some((effect) => effect.type === "teraCrown"));
}

function frontierEligiblePokemon(playerId) {
  return activeRosterForPlayer(playerId).filter((pokemon) => !pokemon.breederStatus?.status && !pokemon.dragonDenStatus?.status);
}

let pendingFrontierCommand = null;
async function sendFrontierCommand(command, pokemonId = "", selection = {}) {
  const gameId=currentBackendGameId(), userId=siteShellState.authenticatedUserId, epoch=backendSync.saveIdentityEpoch;
  const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
  try {
    const player=activePlayer();
    if(!requirePrivatePrepAccess(player,"Battle Frontier"))return;
    const fingerprint=JSON.stringify([gameId,userId,epoch,player.id,command,pokemonId,selection]);
    if(pendingFrontierCommand?.fingerprint!==fingerprint) {
      await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;
      pendingFrontierCommand={fingerprint,body:{command,pokemonId,...selection,playerId:player.id,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};
    }
    const response=await backendFetch(`/api/games/${encodeURIComponent(gameId)}/frontier`,{method:"POST",body:JSON.stringify(pendingFrontierCommand.body)});
    const result=await response.json();if(!current())return;
    if(!response.ok){pendingFrontierCommand=null;throw Error(result.error||"Unable to update Battle Frontier.");}
    pendingFrontierCommand=null;await loadBackendState();render();return modernActionSession("battle-tent",player.id);
  } catch(error){if(current())alert(error.message||"Unable to update Battle Frontier. Retry the same choice.");}
}

function startFrontierVisit(pokemonId) {
  if (connectedUndoRoom()) return sendFrontierCommand("enter", pokemonId);
  const eligible = frontierEligiblePokemon(activePlayer().id);
  if (!eligible.length) { alert("An available Pokémon is required for Battle Ready."); return null; }
  const offers = randomUniqueSample(frontierTrainingOffers.filter((offer) => !offer.rare), 3);
  if (Math.random() < 1 / 3) offers[Math.floor(Math.random() * offers.length)] = randomUniqueSample(frontierTrainingOffers.filter((offer) => offer.rare), 1)[0];
  const trainingAccount = playerHasActionPerk(activePlayer().id, "Training Account");
  const session = createModernActionSession("battle-tent", { trainingCredit: trainingAccount ? 3500 : 2500, trainingAccount, offers: offers.map((offer) => offer.id), battleReadyPokemonId: "" });
  chooseFrontierBattleReady(pokemonId); return session;
}

function chooseFrontierBattleReady(pokemonId) {
  if (connectedUndoRoom()) return sendFrontierCommand("ready", pokemonId);
  const session = modernActionSessionAccess("battle-tent");
  const pokemon = frontierEligiblePokemon(activePlayer().id).find((entry) => entry.id === pokemonId);
  if (!session || !pokemon || session.battleReadyPokemonId) return;
  actionDevelopmentEffect(pokemon, session, "badgeReduction", { amount: 1, duration: "gym", label: "Battle Ready: −1 Badge this Gym" });
  session.battleReadyPokemonId = pokemon.id;
  session.results.push(pokemon.name + ": Battle Ready (−1 Badge this Gym)");
  saveModernActionSession(session);
}

function frontierCustomizationAllowed(pokemon, kind, name) {
  const naturalIndex = getTierIndex(pokemon.naturalTier || pokemonSagaTier(pokemon));
  return SagaEncounterCustomization.allowed(kind, name,
    ["Safari", "Safari Elite", "Poké", "Poké Elite"].some(tier => getTierIndex(tier) === naturalIndex), controlTokenEffects.customizationLegality);
}

function frontierRewardOptions(pokemon, offer, category = "") {
  const moveOption = (name) => ({ kind: "move", name });
  if (offer.reward === "tm") return daycareTmMoveOptions(pokemon).map((move) => moveOption(typeof move === "string" ? move : move.name));
  const abilities = silphCoAbilityPool.filter((name) => frontierCustomizationAllowed(pokemon, "ability", name))
    .map((name) => ({ kind: "ability", name }));
  const moves = silphCoMovePool.filter((name) => frontierCustomizationAllowed(pokemon, "move", name)).map(moveOption);
  if (offer.id === "ability-research") return randomUniqueSample(abilities, offer.researchChoices);
  if (offer.id === "move-research") {
    if (!["Physical", "Special", "Status"].includes(category)) return [];
    const pool = moves.filter((option) => teambuilderDataSource().moves?.[teambuilderDataKey(option.name)]?.category === category);
    return randomUniqueSample(pool, offer.researchChoices);
  }
  if (offer.reward === "ability") return abilities;
  if (offer.reward === "silph") return [...randomUniqueSample(abilities, 2), ...randomUniqueSample(moves, 4)];
  if (offer.reward === "stab") {
    const types = (teambuilderPokemonData(pokemon)?.types || []).map((type) => String(type).toLowerCase());
    return moves.filter((option) => types.includes(String(teambuilderDataSource().moves?.[teambuilderDataKey(option.name)]?.type || "").toLowerCase()));
  }
  return offer.reward === "move" ? moves : [];
}

async function purchaseFrontierOffer(offerId, pokemonIds = [], useCredit = false, category = "") {
  if (connectedUndoRoom()) return sendFrontierCommand("purchase", "", { offerId, useCredit, category });
  await ensurePokemonBuildDataLoaded({ renderOnLoad: false });
  const session = modernActionSessionAccess("battle-tent");
  const offer = frontierTrainingOffers.find((entry) => entry.id === offerId);
  if (!session || !offer || offer.unavailable || !session.offers.includes(offerId) || session.pending
    || session.purchases.some((entry) => entry.offerId === offerId)) return;
  const player = activePlayer();
  const selected = frontierEligiblePokemon(player.id).find((pokemon) => pokemon.id === session.battleReadyPokemonId);
  if (!selected) return alert("Choose your Frontier Pokémon before purchasing training offers.");
  // The visit's chosen Pokémon is authoritative; callers cannot redirect training.
  if ((pokemonIds || []).some((id) => id !== selected.id) || (pokemonIds || []).length > 1) return;
  const ids = offer.targets ? [selected.id] : [];
  const targets = ids.map((id) => frontierEligiblePokemon(player.id).find((entry) => entry.id === id));
  if (targets.some((entry) => !entry) || targets.length > offer.targets || (offer.targets && !targets.length)) return alert("Choose the Pokémon for this offer before purchasing.");
  const choices = offer.reward ? targets.map((pokemon) => ({ pokemonId: pokemon.id, pokemonName: pokemon.name, options: frontierRewardOptions(pokemon, offer, category) })) : [];
  if (choices.some((choice) => !choice.options.length)) return alert("No legal reward is available for one of those Pokémon.");
  if (offer.researchChoices && choices.some((choice) => choice.options.length !== offer.researchChoices)) return alert("There are not enough legal choices for this Research offer.");
  const credit = useCredit ? Math.min(offer.price, session.trainingCredit) : 0;
  const paid = offer.price - credit;
  if (Number(player.balance || 0) < paid) return alert("You cannot afford this training offer.");
  const money = applyPlayerMoneyChange(player, -paid, { direction: "spend", sourceType: "battle-frontier", sourceLabel: offer.name, actionVisitId: session.actionVisitId });
  if (credit) session.trainingCredit = session.trainingAccount ? session.trainingCredit - credit : 0;
  session.purchases.push({ offerId, name: offer.name, pokemonIds: ids, paid, credit, ledgerEntryId: money.ledgerEntry?.id || "" });
  if (offer.badge) player.badgePoints = Number(player.badgePoints || 0) + 1;
  targets.forEach((pokemon) => {
    if (offer.levels) actionDevelopmentEffect(pokemon, session, "levelBonus", { amount: offer.levels, label: "+3 Levels" });
    if (offer.effect) actionDevelopmentEffect(pokemon, session, offer.effect, { amount: 1, label: offer.name });
    addPokemonLog(pokemon, "Battle Frontier", offer.name);
  });
  session.results.push(offer.name + (targets.length ? ": " + targets.map((entry) => entry.name).join(", ") : ": +1 Badge"));
  if (choices.length) session.pending = { offerId, choices, ...(offer.researchChoices ? { category, rerollUsed: false } : {}) };
  saveModernActionSession(session);
}

function rerollFrontierAbilityResearch() {
  if (connectedUndoRoom()) return sendFrontierCommand("reroll");
  const session = modernActionSessionAccess("battle-tent");
  const pending = session?.pending;
  if (pending?.offerId !== "ability-research" || pending.rerollUsed) return;
  const offer = frontierTrainingOffers.find((entry) => entry.id === pending.offerId);
  const choices = pending.choices.map((choice) => {
    const pokemon = frontierEligiblePokemon(activePlayer().id).find((entry) => entry.id === choice.pokemonId);
    return pokemon ? { ...choice, options: frontierRewardOptions(pokemon, offer) } : null;
  });
  if (choices.some((choice) => !choice || choice.options.length !== offer.researchChoices)) return;
  pending.choices = choices;
  pending.rerollUsed = true;
  session.results.push("Ability Research: used the free full-selection reroll");
  saveModernActionSession(session);
}

function resolveFrontierChoices(selections) {
  if (connectedUndoRoom()) return sendFrontierCommand("resolve", "", { choiceIndex: Number(selections[0]) });
  const session = modernActionSessionAccess("battle-tent");
  if (!session?.pending) return;
  const offer = frontierTrainingOffers.find((entry) => entry.id === session.pending.offerId);
  const resolved = session.pending.choices.map((choice, index) => ({
    pokemon: frontierEligiblePokemon(activePlayer().id).find((entry) => entry.id === choice.pokemonId),
    option: choice.options[Number(selections[index])]
  }));
  if (resolved.some((choice) => !choice.pokemon || !choice.option)) return;
  resolved.forEach(({ pokemon, option }) => {
    const effect = actionDevelopmentEffect(pokemon, session, option.kind === "ability" ? "abilityGrant" : "moveGrant", {
      duration: offer.temporary ? "gym" : "permanent", label: offer.name + ": " + option.name,
      ...(option.kind === "ability" ? { abilityName: option.name } : { mode: "specific-moves", moveNames: [option.name], pokemonRecordId: pokemon.id })
    });
    // The move grant lives on the Pokémon so permanent development follows ownership.
    if (option.kind === "move") effect.sourceLabel = offer.name;
    session.results.push(pokemon.name + ": " + option.name + (offer.temporary ? " (this Gym)" : " (permanent)"));
    addPokemonLog(pokemon, offer.name, option.name);
  });
  session.pending = null;
  saveModernActionSession(session);
}

function renderFrontierVisit(location, player) {
  const session = modernActionSession("battle-tent", player.id);
  const roster = frontierEligiblePokemon(player.id);
  if (!session || (!session.battleReadyPokemonId && !session.pending)) return `<section class="action-visit-feature"><p class="eyebrow">${session ? "Finish your existing visit" : "Free preview · Choose your Pokémon"}</p><h3>One Pokémon for this Frontier visit</h3><p>Confirming gives this Pokémon Battle Ready (−1 Badge this Gym) and reveals three offers. All training applies to this same Pokémon.</p><input type="hidden" id="frontierReadyPokemon" value=""><div class="frontier-choice-grid">${roster.map(p=>`<button type="button" class="ghost-button frontier-choice" data-frontier-pokemon="${escapeHtml(p.id)}" aria-pressed="false">${p.spriteUrl?`<img src="${escapeHtml(p.spriteUrl)}" alt="">`:""}<strong>${escapeHtml(p.name)}</strong></button>`).join('')}</div><button class="buy-button" ${session?'data-frontier-ready':'data-modern-start="battle-tent"'} data-frontier-confirm disabled>${session?'Apply Battle Ready & Reveal Offers':'Confirm Pokémon · Spend 1 Action'}</button></section>`;
  return `<section class="action-visit-feature"><p class="eyebrow">Step 2 · Training offers</p>
    <h3>${escapeHtml(findPokemonRecord(session.battleReadyPokemonId)?.name || "Chosen Pokémon")} · −1 Badge this Gym</h3><p>All Pokémon training applies to this selected Pokémon for the entire visit.</p>
    <p>Training Credit <strong>${formatMoney(session.trainingCredit)}</strong> · ${session.trainingAccount ? "Training Account: split across revealed offers" : "Applies to one offer"}; expires when you leave.</p></section>
    ${session.pending ? renderFrontierRewardGrid(session) : ""}
    <div class="action-training-offers">${session.offers.map((offerId) => {
      const offer = frontierTrainingOffers.find((entry) => entry.id === offerId);
      if (!offer) return "";
      const purchased = session.purchases.some((entry) => entry.offerId === offerId);
      return `<article class="action-training-offer${offer.rare ? " rare" : ""}" data-frontier-offer="${offer.id}"><p class="eyebrow">${offer.rare ? "Rare Training" : "Training Offer"}</p><h3>${offer.name}</h3><strong>${formatMoney(rangerFieldServicePrice(offer.price, player.id))}</strong>
        <p>${escapeHtml(frontierOfferDescription(offer))}</p>
        ${!purchased && offer.id === "move-research" ? '<fieldset class="frontier-category"><legend>Move Category</legend><label><input type="radio" name="frontierCategory" value="Physical" checked> Physical</label><label><input type="radio" name="frontierCategory" value="Special"> Special</label><label><input type="radio" name="frontierCategory" value="Status"> Status</label></fieldset>' : ""}
        ${!purchased && !offer.unavailable && session.trainingCredit ? '<label><input type="checkbox" data-frontier-credit checked> Use Training Credit</label>' : ""}
        <button class="buy-button" data-frontier-buy="${offer.id}" ${purchased || session.pending || offer.unavailable ? "disabled" : ""}>${purchased ? "Purchased" : offer.unavailable ? "Unavailable" : "Purchase Offer"}</button></article>`;
    }).join("")}</div>`;
}

function modernActionFinishBlockReason(session) {
  if (!session || session.status !== "active") return "";
  if (session.pending) return "Choose the pending rewards before finishing this visit.";
  if (session.locationId === "graveyard" && (session.pendingEffectId || currentGraveyardRite(session))) return "Resolve the Graveyard Rites and pending effect before leaving.";
  if (session.roulette?.status === "playing") return "Finish all Token Roulette spins before leaving.";
  if (session.hunt?.status === "playing") return "Finish Legendary Hunt before leaving.";
  if (session.locationId === "battle-tent" && !session.battleReadyPokemonId) return "Choose a Pokémon for Battle Ready before finishing this visit.";
  return "";
}

function handleModernActionClick(button) {
  if (handleLegendaryHuntClick(button)) return true;
  if (handleDraftActionClick(button)) return true;
  const data = button.dataset;
  if (data.bulletinDiscardQuest) {
    if(connectedUndoRoom()){void sendBulletinCommand('discard',activePlayer().id,{questId:data.bulletinDiscardQuest});return true;}
    const player = activePlayer();
    const session = currentBulletinSession(player.id);
    if (currentProfileCanControlPlayer(player) && session?.questLogSelectionPending && !session.confirmed
      && session.quests.length > 3 && session.quests.length <= (session.bulletinInsider ? 6 : 4) && session.quests.some((quest) => quest.id === data.bulletinDiscardQuest)) {
      session.discardedQuest = session.quests.find((quest) => quest.id === data.bulletinDiscardQuest);
      if (session.bulletinInsider) (session.discardedQuests ||= []).push(structuredClone(session.discardedQuest));
      session.quests = session.quests.filter((quest) => quest.id !== data.bulletinDiscardQuest);
      session.questLogSelectionPending = session.quests.length > 3;
      updateBulletinBoardLog(session, player);
      saveState();
      render();
    }
    return true;
  }
  if (data.rangerRental) { purchaseRangerRental(data.rangerRental); return true; }
  if (data.rangerPermit) { purchaseRangerPermit(data.rangerPermit); return true; }
  if (data.modernStart) { startCurrentRuleLocation(data.modernStart); return true; }
  if (Object.hasOwn(data, "cornerRoulettePlay")) { startTokenRoulette(); return true; }
  if (Object.hasOwn(data, "cornerRouletteSpin")) { spinTokenRoulette(); return true; }
  if (Object.hasOwn(data, "cornerRouletteChoose")) {
    resolveTokenRouletteChoice([...button.closest(".action-visit-workspace").querySelectorAll("[data-corner-token-choice]:checked")].map((input) => Number(input.value)));
    return true;
  }
  if (Object.hasOwn(data, "frontierReady")) { chooseFrontierBattleReady(currentActionServiceInput("#frontierReadyPokemon")?.value); return true; }
  if (data.frontierBuy) {
    const card = button.closest("[data-frontier-offer]");
    purchaseFrontierOffer(data.frontierBuy, [], Boolean(card.querySelector("[data-frontier-credit]")?.checked), card.querySelector("[name=frontierCategory]:checked")?.value || "");
    return true;
  }
  if (Object.hasOwn(data, "frontierResolve")) { resolveFrontierChoices([...button.closest(".action-visit-workspace").querySelectorAll("[data-frontier-choice]")].map((select) => select.value)); return true; }
  if (Object.hasOwn(data, "frontierResearchReroll")) { rerollFrontierAbilityResearch(); return true; }
  return false;
}

function expireActionLocationRewards() {
  (state.pokemonRecords || []).forEach((pokemon) => {
    (pokemon.effectBuffs || []).forEach((effect) => {
      if (effect.sourceType === "location" && effect.duration === "gym" && effect.status === "active"
        && (effect.series !== state.series || Number(effect.gym) !== Number(state.gym))) effect.status = "expired";
    });
  });
  (state.players || []).forEach((player) => {
    player.inventory = (player.inventory || []).filter((entry) => !entry.temporary || !entry.expiresAtSeries
      || (entry.expiresAtSeries === state.series && Number(entry.expiresAtGym) >= Number(state.gym)));
  });
  (state.bulletinBoardSessions || []).forEach((session) => {
    if (session.series === state.series && Number(session.gym) === Number(state.gym)) return;
    (session.quests || []).forEach((quest) => { if (!["completed", "failed", "expired"].includes(quest.status)) quest.status = "expired"; });
    if (session.status === "active") session.status = "expired";
  });
}

let pendingGameCornerCommand=null;
async function sendGameCornerCommand(command,selection={}) {
  if(connectedUndoRoom()){
    const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch;
    const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
    try{
      const player=activePlayer();if(!(['roulette-choice','hunt-claim'].includes(command)&&canHostConfirmRebrand())&&!requirePrivatePrepAccess(player,'Game Corner'))return;
      const fingerprint=JSON.stringify([gameId,userId,epoch,player.id,command,selection]);
      if(pendingGameCornerCommand?.fingerprint!==fingerprint){await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;
        pendingGameCornerCommand={fingerprint,body:{command,...selection,playerId:player.id,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};}
      const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/game-corner',{method:'POST',body:JSON.stringify(pendingGameCornerCommand.body)});
      const result=await response.json();if(!current())return;
      if(!response.ok){pendingGameCornerCommand=null;throw Error(result.error||'Unable to start Game Corner.');}
      pendingGameCornerCommand=null;await loadBackendState();render();return modernActionSession('gamecorner',player.id);
    }catch(error){if(current())alert(error.message||'Unable to start Game Corner. Retry to recover the same request.');return null;}
  }
  return null;
}


async function startCurrentGameCorner() {
  if(connectedUndoRoom())return sendGameCornerCommand('start');
  return createModernActionSession("gamecorner", { houseCredit: playerHasActionPerk(activePlayer().id, "House Player") ? 3000 : 2000, playedGames: [] });
}

const rangerFieldPermits = Object.freeze([
  { id: "tera", name: "Tera Permit", price: 2000 },
  { id: "z-move", name: "Z-Move Permit", price: 2000 },
  { id: "mega", name: "Mega Permit", price: 3000 }
]);

function currentRangerPermits(playerId, mechanic) {
  return teambuilderPermissionRuntime().currentRangerPermits(...arguments);
}

let pendingRangerCommand=null;
async function sendRangerCommand(command,selection={}) {
  if(connectedUndoRoom()){
    const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch;
    const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
    try{
      const player=activePlayer();if(!requirePrivatePrepAccess(player,'Ranger Base'))return;
      const fingerprint=JSON.stringify([gameId,userId,epoch,player.id,command,selection]);
      if(pendingRangerCommand?.fingerprint!==fingerprint){await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;
        pendingRangerCommand={fingerprint,body:{command,...selection,playerId:player.id,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};}
      const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/ranger',{method:'POST',body:JSON.stringify(pendingRangerCommand.body)});
      const result=await response.json();if(!current())return;
      if(!response.ok){pendingRangerCommand=null;throw Error(result.error||'Unable to start Ranger Base.');}
      pendingRangerCommand=null;await loadBackendState();render();return modernActionSession('ranger-base',player.id);
    }catch(error){if(current())alert(error.message||'Unable to start Ranger Base. Retry to recover the same request.');return null;}
  }
  return null;
}



async function startCurrentRangerVisit() {
  if(connectedUndoRoom())return sendRangerCommand('start');
  if (SagaVendingRules.locationBlocked(state, activePlayer().id, 'ranger-base')) return;
  return createModernActionSession("ranger-base", { permits: [], rangerContract: SagaVendingRules.upgradeActive(state, activePlayer().id, 'ranger-base'), battleReport: { status: "available-at-preview" } });
}

function rangerFieldServicePrice(listedPrice, playerId = activePlayer().id) {
  return SagaVendingRules.rangerFieldPrice(state, playerId, listedPrice, modernActionSession('ranger-base', playerId));
}

function purchaseRangerPermit(mechanic) {
  if(connectedUndoRoom())return sendRangerCommand('permit',{mechanic});
  const session = modernActionSessionAccess("ranger-base");
  const offer = rangerFieldPermits.find((entry) => entry.id === mechanic);
  const player = activePlayer();
  const price = offer && rangerFieldServicePrice(offer.price, player.id);
  if (!session || !offer || Number(player.balance || 0) < price) return;
  const money = applyPlayerMoneyChange(player, -price, { direction: "spend", sourceType: "ranger-base", sourceLabel: offer.name, actionVisitId: session.actionVisitId });
  const permit = { id: `${session.id}-permit-${session.permits.length + 1}`, mechanic, status: "active" };
  session.permits.push(permit);
  session.purchases.push({ name: offer.name, paid: price, permitId: permit.id, ledgerEntryId: money.ledgerEntry?.id || "" });
  session.results.push(`${offer.name}: one temporary permission for this Battle Phase`);
  saveModernActionSession(session);
}

function rangerPermitItemOptions(player) {
  return teambuilderPermissionRuntime().rangerPermitItemOptions(...arguments);
}

function rangerPermitItemValidation(player, build) {
  return teambuilderPermissionRuntime().rangerPermitItemValidation(...arguments);
}

function renderCurrentRangerVisit(location, player) {
  const session = modernActionSession("ranger-base", player.id);
  if (!session) return renderActionServicePreparation('ranger-base', player) + '<p class="gc-rule-note">Spend one Action to access Ranger Field Services. Purchase any number of Field Permits during your visit.</p><button class="buy-button" data-modern-start="ranger-base">Start Visit — Spend 1 Action</button>';
  return `<section class="action-visit-feature"><p class="eyebrow">Ranger Field Services</p><h2>Prepare for the next battle</h2><p>Each permit covers one Pokémon without requiring the normally owned resource. Choose the configuration in Teambuilder.</p></section>
    <div class="action-training-offers">${rangerFieldPermits.map((offer) => `<article class="action-training-offer"><p class="eyebrow">${currentRangerPermits(player.id, offer.id).length} active permissions</p><h3>${offer.name}</h3><strong>${formatMoney(rangerFieldServicePrice(offer.price, player.id))}</strong><p>One separate permission. Expires after this Battle Phase.</p><button class="buy-button" data-ranger-permit="${offer.id}" ${Number(player.balance || 0) < rangerFieldServicePrice(offer.price, player.id) ? "disabled" : ""}>Purchase Permit</button></article>`).join("")}</div>
    <section class="action-visit-feature"><p class="eyebrow">Reserve Registration · $${formatMoney(rangerFieldServicePrice(3000, player.id))}</p><h3>Bring seven. Battle with six.</h3><p>Reveal all seven Pokémon at Team Preview. Choose your starting six and manage your Reserve before each Rival Battle.</p><button class="buy-button" data-ranger-reserve-buy ${currentRangerReserveRegistration(player.id) || Number(player.balance || 0) < rangerFieldServicePrice(3000, player.id) ? "disabled" : ""}>${currentRangerReserveRegistration(player.id) ? "Registered this Gym" : "Register Reserve"}</button></section>
    ${renderRangerRentals(player)}
    <section class="action-visit-feature"><p class="eyebrow">Adaptive Loadout · $${formatMoney(rangerFieldServicePrice(1500, player.id))}</p><h3>Freeze two sets. Choose before battle.</h3><p>Configure one Pokémon on your Battle team card using a second saved draft. Both sets stay private unless selected for a Battle Report.</p><button class="buy-button" data-adaptive-buy ${currentAdaptiveRegistration(player.id) || !privatePrepControlIsEnforced() || Number(player.balance || 0) < rangerFieldServicePrice(1500, player.id) ? "disabled" : ""}>${currentAdaptiveRegistration(player.id) ? "Registered this Gym" : "Purchase Adaptive Loadout"}</button>${!privatePrepControlIsEnforced() ? '<p>Link your Trainer to an account to submit private frozen sets.</p>' : ""}</section>
    <p class="gc-rule-note">${session.rangerContract ? "Ranger Contract: inspect two Pokémon per opponent at Team Preview." : "Your free Battle Report is available on your team card in the Battle tab during Team Preview."}</p>`;
}

function gameCornerEligibleTokens() {
  return activeTokenCatalog().filter((token) => !token.retired && !token.disabled && Number(token.price) > 0
    && !/field|gamecorner|game corner|ticket/i.test(String(token.tokenType || token.category || "")));
}

function startTokenRoulette() {
  if(connectedUndoRoom())return sendGameCornerCommand('roulette-start');
  const session = modernActionSessionAccess("gamecorner");
  if (!session || RivalSagaGameCornerRules.busy(session) || session.playedGames.includes("token-roulette")) return;
  const price = RivalSagaGameCornerRules.quote(session, "token-roulette", Number(activePlayer().balance));
  if (price.error) return alert(price.error);
  const pool = gameCornerEligibleTokens();
  const ditto = activeTokenCatalog().find((token) => /^(ditto)( token)?$/i.test(token.name));
  if (pool.length < 5 || !ditto) return alert("Token Roulette needs an eligible Token pool and Ditto.");
  const { credit, paid } = price;
  const money = applyPlayerMoneyChange(activePlayer(), -paid, { direction: "spend", sourceType: "game-corner", sourceLabel: "Token Roulette", actionVisitId: session.actionVisitId });
  session.houseCredit -= credit;
  session.playedGames.push("token-roulette");
  session.purchases.push({ name: "Token Roulette", paid, credit, ledgerEntryId: money.ledgerEntry?.id || "" });
  const specific = randomUniqueSample(pool, 4).map((token) => ({ type: "token", token: structuredClone(token), label: token.name }));
  session.roulette = { status: "playing", remainingSpins: 1, rewards: [], spins: [],
    spaces: [...specific, { type: "draft", label: "Token Draft" }, { type: "double", label: "Double Draw" },
      { type: "triple", label: "Triple Draw" }, { type: "token", token: structuredClone(ditto), label: "Ditto Token" },
      { type: "vault", label: "Token Vault" }, ...Array.from({ length: 3 }, () => ({ type: "bust", label: "Bust" }))] };
  session.results.push("Token Roulette started · " + formatMoney(paid) + " cash, " + formatMoney(credit) + " House Credit");
  saveModernActionSession(session);
}

function awardCornerToken(session, token) {
  const inventory = { ...structuredClone(token), id: createInventoryEntryId(token.id), catalogId: token.id,
    type: "TOKEN", source: "Token Roulette", sourceVisitId: session.actionVisitId, acquiredAt: new Date().toISOString() };
  activePlayer().inventory.unshift(inventory);
  session.roulette.rewards.push({ inventoryId: inventory.id, name: inventory.name });
  session.results.push("Token Roulette: " + inventory.name);
}

function completeTokenRouletteIfReady(session) {
  const roulette = session.roulette;
  if (roulette.status !== "playing" || roulette.remainingSpins > 0 || session.pending) return;
  roulette.status = "completed";
  roulette.completeLoss = !roulette.rewards.length;
  if (roulette.completeLoss) {
    const credit = awardGameCornerLossCredit(session, "token-roulette");
    session.results.push("Token Roulette: complete loss" + (credit ? " · +$1,000 House Credit for another unplayed game" : " · no eligible unplayed game remains"));
  }
}

function awardGameCornerLossCredit(session, gameId) {
  const eligible = [];
  const tokens = gameCornerEligibleTokens();
  if (tokens.length >= 5 && activeTokenCatalog().some(token => /^(ditto)( token)?$/i.test(token.name))) eligible.push("token-roulette");
  if (!legendaryHuntPlayed(session.playerId)
    && new Set(legendaryHuntCandidates().map(pokemon => pokemon.speciesKey)).size >= 3) eligible.push("legendary-hunt");
  return RivalSagaGameCornerRules.lossCredit(session, gameId, eligible);
}

function spinTokenRoulette() {
  if(connectedUndoRoom())return sendGameCornerCommand('roulette-spin');
  const session = modernActionSessionAccess("gamecorner");
  const roulette = session?.roulette;
  if (!roulette || roulette.status !== "playing" || roulette.remainingSpins < 1 || session.pending) return;
  const index = Math.floor(Math.random() * roulette.spaces.length);
  const space = roulette.spaces[index];
  roulette.remainingSpins -= 1;
  roulette.spins.push({ index, label: space.label, at: new Date().toISOString() });
  if (space.type === "token") awardCornerToken(session, space.token);
  if (space.type === "double") roulette.remainingSpins += 2;
  if (space.type === "triple") roulette.remainingSpins += 3;
  if (space.type === "draft" || space.type === "vault") {
    session.pending = { type: "roulette-choice", count: space.type === "vault" ? 2 : 1,
      options: randomUniqueSample(gameCornerEligibleTokens(), space.type === "vault" ? 5 : 3).map((token) => structuredClone(token)) };
  }
  completeTokenRouletteIfReady(session);
  saveModernActionSession(session);
}

function resolveTokenRouletteChoice(indices) {
  if(connectedUndoRoom())return sendGameCornerCommand('roulette-choice',{indices});
  const session = modernActionSessionAccess("gamecorner");
  if (session?.pending?.type !== "roulette-choice") return;
  const unique = [...new Set(indices)];
  if (unique.length !== session.pending.count || unique.some((index) => !Number.isInteger(index) || !session.pending.options[index])) return alert("Choose exactly " + session.pending.count + " Tokens.");
  unique.forEach((index) => awardCornerToken(session, session.pending.options[index]));
  session.pending = null;
  completeTokenRouletteIfReady(session);
  saveModernActionSession(session);
}

function renderCurrentGameCorner(location, player) {
  const session = modernActionSession("gamecorner", player.id);
  if (!session) return renderActionServicePreparation("gamecorner", player) + `<p class="gc-rule-note">One Action opens the floor and grants ${SagaVendingRules.upgradeActive(state,player.id,'gamecorner') ? "$5,000" : playerHasActionPerk(player.id, "House Player") ? "$3,000" : "$2,000"} House Credit. Each game may be played once per visit.</p><button class="buy-button" data-modern-start="gamecorner">Start Visit — Spend 1 Action</button>`;
  if (!pokemonBuildDataReady()) {
    ensurePokemonBuildDataLoaded();
    return '<p class="gc-rule-note" role="status">Loading Game Corner reward pools…</p>';
  }
  const roulette = session.roulette;
  return `<section class="action-visit-feature"><p class="eyebrow">House Credit${session.appliedPerks?.some(p=>p.perkId==='house-player')?' · House Player':''}</p><h2>${formatMoney(session.houseCredit)}</h2><p>Use credit on an unplayed game. Unused credit expires when you leave.</p></section>
    <section class="action-visit-feature"><p class="eyebrow">Token Roulette · $3,000</p><h3>Twelve spaces. Cascading draws.</h3>
      ${roulette ? `<div class="action-roulette-spaces">${roulette.spaces.map((space, index) => `<span class="${roulette.spins.at(-1)?.index === index ? "selected" : ""}">${escapeHtml(space.label)}</span>`).join("")}</div>
        <p>${roulette.status === "completed" ? "Complete" : roulette.remainingSpins + " spins remaining"} · ${roulette.rewards.filter(r=>!r.retired).length} Tokens won</p>
        ${roulette.spins.length ? `<p role="status">Last spin: <strong>${escapeHtml(roulette.spins.at(-1).label)}</strong></p>` : ""}
        ${session.pending?.type === "roulette-choice" ? `<h3>Choose ${session.pending.count}</h3>${session.pending.options.map((token, index) => `<label class="action-token-choice"><input type="checkbox" data-corner-token-choice value="${index}"> ${escapeHtml(pendingTokenRewardLabel(token))}</label>`).join("")}<button class="buy-button" data-corner-roulette-choose>Claim Selected Tokens</button>` : roulette.status === "playing" ? '<button class="buy-button" data-corner-roulette-spin>Spin Roulette</button>' : ""}`
        : `<button class="buy-button" data-corner-roulette-play>Play · ${formatMoney(Math.max(0, 3000 - session.houseCredit))} cash</button>`}
    </section>
    ${renderLegendaryHunt(session, player)}
    <div class="action-training-offers">${[
      ["Alter Ego", "Replaces Trainer Cards and Perk Slots. Class overlays, Perk overlays and Identity Draft need their reward systems connected."],
      ["Gym Modifier Roulette", "Unavailable while the global Gym Modifier system is connected."]
    ].map(([name, reason]) => `<article class="action-training-offer"><h3>${name}</h3><p>${reason}</p><button class="ghost-button" disabled>Unavailable</button></article>`).join("")}</div>`;
}

let pendingShopCommand=null;
async function sendShopCommand(command,playerId,selection={}) {
  if(connectedUndoRoom()){
    const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch;
    const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
    try{
      const player=state.players.find(p=>p.id===playerId);if(!requirePrivatePrepAccess(player,'Shop'))return;
      const fingerprint=JSON.stringify([gameId,userId,epoch,player.id,command,selection]);
      if(pendingShopCommand?.fingerprint!==fingerprint){await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;
        pendingShopCommand={fingerprint,body:{command,...selection,playerId:player.id,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};}
      const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/shop',{method:'POST',body:JSON.stringify(pendingShopCommand.body)});
      const result=await response.json();if(!current())return;
      if(!response.ok){pendingShopCommand=null;throw Error(result.error||'Unable to start Shop.');}
      pendingShopCommand=null;await loadBackendState();render();return true;
    }catch(error){if(current())alert(error.message||'Unable to start Shop. Retry to recover the same request.');return null;}
  }
  return null;
}




let pendingInventoryCommand=null;
async function sendInventoryCommand(command,playerId,selection={}) {
  if(connectedUndoRoom()){
    const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch;
    const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
    try{
      const player=state.players.find(p=>p.id===playerId);if(!requirePrivatePrepAccess(player,'inventory'))return;
      const fingerprint=JSON.stringify([gameId,userId,epoch,player.id,command,selection]);
      if(pendingInventoryCommand?.fingerprint!==fingerprint){await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;
        pendingInventoryCommand={fingerprint,body:{command,...selection,playerId:player.id,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};}
      const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/inventory',{method:'POST',body:JSON.stringify(pendingInventoryCommand.body)});
      const result=await response.json();if(!current())return;
      if(!response.ok){pendingInventoryCommand=null;throw Error(result.error||'Unable to start inventory.');}
      pendingInventoryCommand=null;await loadBackendState();render();return true;
    }catch(error){if(current())alert(error.message||'Unable to start inventory. Retry to recover the same request.');return null;}
  }
  return null;
}




let pendingBulletinCommand=null;
async function sendBulletinCommand(command,playerId,selection={}) {
  if(connectedUndoRoom()){
    const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch;
    const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
    try{
      const player=state.players.find(p=>p.id===playerId);if(!requirePrivatePrepAccess(player,'Bulletin Board'))return;
      const fingerprint=JSON.stringify([gameId,userId,epoch,player.id,command,selection]);
      if(pendingBulletinCommand?.fingerprint!==fingerprint){await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;
        pendingBulletinCommand={fingerprint,body:{command,...selection,playerId:player.id,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};}
      const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/bulletin',{method:'POST',body:JSON.stringify(pendingBulletinCommand.body)});
      const result=await response.json();if(!current())return;
      if(!response.ok){pendingBulletinCommand=null;throw Error(result.error||'Unable to start inventory.');}
      pendingBulletinCommand=null;await loadBackendState();render();return true;
    }catch(error){if(current())alert(error.message||'Unable to start inventory. Retry to recover the same request.');return null;}
  }
  return null;
}




let pendingRosterCommand=null;
async function sendRosterCommand(command,playerId,selection={}) {
  if(connectedUndoRoom()){
    const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch;
    const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
    try{
      const player=state.players.find(p=>p.id===playerId);if(command!=='repair-add'&&!requirePrivatePrepAccess(player,'roster'))return;
      const fingerprint=JSON.stringify([gameId,userId,epoch,player.id,command,selection]);
      if(pendingRosterCommand?.fingerprint!==fingerprint){await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;
        pendingRosterCommand={fingerprint,body:{command,...selection,playerId:player.id,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};}
      const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/roster',{method:'POST',body:JSON.stringify(pendingRosterCommand.body)});
      const result=await response.json();if(!current())return;
      if(!response.ok){pendingRosterCommand=null;throw Error(result.error||'Unable to start inventory.');}
      pendingRosterCommand=null;await loadBackendState();render();return true;
    }catch(error){if(current())alert(error.message||'Unable to start inventory. Retry to recover the same request.');return null;}
  }
  return null;
}




function renderFrontierRewardGrid(session) {
 const pending=session.pending;
 return '<section class="action-visit-feature"><h3>Choose your training reward</h3>'+pending.choices.map((choice,index)=>{
  const large=choice.options.length>6;
  const cards=choice.options.map((option,i)=>({option,i})).sort((a,b)=>a.option.name.localeCompare(b.option.name)).map(({option,i})=>{
   const move=option.kind==='move'?teambuilderMoveData(option.name):null;
   const detail=move?[move.type,move.category,move.power?'Power '+move.power:''].filter(Boolean).join(' · '):'Ability';
   return '<button type="button" class="ghost-button frontier-choice" data-frontier-option="'+i+'" data-frontier-search="'+escapeHtml((option.name+' '+detail).toLowerCase())+'" aria-pressed="false"><strong>'+escapeHtml(option.name)+'</strong><small>'+escapeHtml(detail)+'</small></button>';
  }).join('');
  const grid='<div class="frontier-choice-grid">'+cards+'</div>';
  return '<div data-frontier-reward-group><input type="hidden" data-frontier-choice="'+index+'" value=""><p>'+escapeHtml(choice.pokemonName)+' · <span data-frontier-selected>Choose a reward</span></p>'+(large?'<details class="frontier-picker"><summary>Open reward grid · '+choice.options.length+' choices</summary><label>Search name, move type or category<input type="search" data-frontier-filter placeholder="Search rewards…"></label>'+grid+'</details>':grid)+'</div>';
 }).join('')+'<div class="cta-row">'+(pending.offerId==='ability-research'?'<button class="ghost-button" data-frontier-research-reroll '+(pending.rerollUsed?'disabled':'')+'>Reroll all 4 Abilities · '+(pending.rerollUsed?'Used':'Free, once')+'</button>':'')+'<button class="buy-button" data-frontier-resolve disabled>Confirm Reward</button></div></section>';
}
document.addEventListener('click',event=>{
 const pokemon=event.target.closest('[data-frontier-pokemon]');
 if(pokemon&&!pokemon.matches(':disabled')){
  const panel=pokemon.closest('.action-visit-feature');panel.querySelector('#frontierReadyPokemon').value=pokemon.dataset.frontierPokemon;
  panel.querySelectorAll('[data-frontier-pokemon]').forEach(b=>b.setAttribute('aria-pressed',String(b===pokemon)));
  panel.querySelector('[data-frontier-confirm]').disabled=false;
 }
 const option=event.target.closest('[data-frontier-option]');
 if(option&&!option.matches(':disabled')){
  const group=option.closest('[data-frontier-reward-group]');group.querySelector('[data-frontier-choice]').value=option.dataset.frontierOption;
  group.querySelector('[data-frontier-selected]').textContent=option.querySelector('strong').textContent;
  group.querySelectorAll('[data-frontier-option]').forEach(b=>b.setAttribute('aria-pressed',String(b===option)));
  const panel=group.closest('.action-visit-feature');panel.querySelector('[data-frontier-resolve]').disabled=[...panel.querySelectorAll('[data-frontier-choice]')].some(i=>i.value==='');
 }
});
document.addEventListener('input',event=>{
 if(!event.target.matches('[data-frontier-filter]'))return;
 const query=event.target.value.toLowerCase().trim();
 event.target.closest('[data-frontier-reward-group]').querySelectorAll('[data-frontier-search]').forEach(card=>{card.hidden=!card.dataset.frontierSearch.includes(query);});
});
