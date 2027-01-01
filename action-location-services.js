function frontierOfferDescription(offer, levels = offer.levels) { return offer.unavailable || (offer.researchChoices ? `Choose one of ${offer.researchChoices} random legal ${offer.reward === "move" ? "Moves in your selected category" : "Abilities; reroll the full selection once for free"}. ` : "") + (levels ? `+${levels} Levels. ` : "") + (offer.badge ? "+1 Badge. " : "") + (offer.effect === "badgeReduction" ? "−1 Badge requirement for this Pokémon. " : offer.effect === "teraCrown" ? "Access to all Tera Types. " : "") + (offer.reward && !offer.researchChoices ? "Choose " + (offer.reward === "tm" ? "a learnable TM" : offer.reward === "silph" ? "one of 2 Abilities and 4 Moves" : offer.reward === "stab" ? "a legal same-Type move" : "a legal " + offer.reward) + " per Pokémon. " : "") + (offer.temporary ? "Current Gym only." : "Permanent development."); }

"use strict";

// Current Notion Action rules. Sessions persist rolls and exact roster-instance rewards.
function playerHasActionPerk(playerId, name) {
  if (['dragonpass','grottopass'].includes(SagaPerkRuntime.identityKey(name))) return SagaPerkRuntime.has(state,playerId,name);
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

function facilityStartControls(location,player) {
  const cost=actionVisitCostLabel(location,player.id);
  const passes=SagaModifierActionRules.visitCost(state,player.id,location).actionCost ? SagaPerkRuntime.facilityPasses(state,player.id,location) : [];
  const selector=actionPassPicker(`data-facility-pass="${location}"`,passes,cost,'Facility Pass');
  return selector+'<button class="buy-button" '+(location==='pokemon-center'?'data-pokemon-center-start':'data-modern-start="'+location+'"')+'>Start Visit · '+actionPaymentLabel(cost)+'</button>';
}

async function createFacilityVisit(location,passId,fields,start=(details,cost)=>createModernActionSession(location,details,cost)){
  if(!passId)return start(fields,1);
  const player=activePlayer(),cost=SagaModifierActionRules.visitCost(state,player.id,location);
  const pass=SagaPerkRuntime.selectFacilityPass(state,player.id,location,passId,cost.actionCost);
  const charges=localPaydayCharges(player.id);
  if(Number(player.balance || 0)<charges.reduce((sum,r)=>sum+r.amount,0))throw Error('Insufficient funds for the Payday fee.');
  if(charges.length && !await confirmPaydayCharges(charges))throw Error('Visit canceled.');
  const session=start({...fields,passAssignmentId:passId},0);
  if(!session)return null;
  const original=state.perkSystem?.assignments?.find(a=>a.id===passId);
  const before=original ? structuredClone(original) : null;
  const spent=SagaPerkRuntime.spendVisitPass(state,player,pass);
  state.log.find(e=>e.actionVisitId===session.actionVisitId && e.undoData).undoData.facilityPass={
    id:passId,before,after:spent.after,otherOwners:state.players.filter(p=>p.id!==player.id && SagaPerkRuntime.sources(state,p.id,pass.perkId).length).map(p=>p.id)
  };
  for(const charge of charges){
    const details={sourceType:'payday',sourceLabel:'Payday additional cost',linkedEventId:session.actionVisitId};
    applyPlayerMoneyChange(player,-charge.amount,details);
    applyPlayerMoneyChange(charge.player,charge.amount,details);
  }
  return session;
}

function createModernActionSession(locationId, fields = {}, actionCost = 1) {
  const player = activePlayer();
  const location = actionLocationById(locationId);
  const snapshot = actionSystemSnapshot(player.id);
  const visit = createLocationActionVisit(player, location, locationId + "-visit", "Visit " + location.name, actionCost);
  if (!visit) return null;
  const session = { id: "location-" + visit.id, locationId, playerId: player.id, actionVisitId: visit.id,
    series: state.series, gym: Number(state.gym), status: "active", createdAt: new Date().toISOString(),
    purchases: [], results: [], ...fields };
  (state.actionServiceSessions ||= []).unshift(session);
  linkActionOperation(visit.id, { featureType: "action-service", featureSessionId: session.id });
  addLogEntry({ action: "phase", category: "action", player: player.name,
    item: player.name + " visited " + location.name, title: player.name + " visited " + location.name,
    summary: actionCost===0 ? "Free visit to " + location.name : "Spent 1 Action at " + location.name, type: "action-service", categories: ["action"],
    playerIds: [player.id], actionVisitId: visit.id, visitId: visit.id, actionServiceSessionId: session.id,
    undoable: true, undone: false,
    undoData: { actionType: "undoActionSystemSnapshot", playerId: player.id, visitId: visit.id,
      series: state.series, gym: Number(state.gym), ...snapshot } });
  return session;
}

function saveModernActionSession(session) {
  const log = (state.log || []).find((entry) => entry.actionServiceSessionId === session.id);
  if (log) {
    log.summary = [(session.passAssignmentId ? "Used a pass at " : session.frontierPassAssignmentId ? "Used Frontier Pass at " : "Spent 1 Action at ") + actionLocationById(session.locationId).name, ...session.results].join("\n");
    log.details = session.purchases.map((purchase) => purchase.name + ": " + formatMoney(purchase.paid));
    const purchaseIds=session.purchases.map(purchase=>purchase.ledgerEntryId).filter(Boolean);
    if(session.locationId==='gamecorner'&&log.undoData?.frontierTaxSteps){
      const recorded=new Set(log.ledgerEntryIds||[]);
      for(const ledgerId of purchaseIds)if(!recorded.has(ledgerId))log.undoData.frontierTaxSteps.push({ledgerId});
    }
    log.ledgerEntryIds = purchaseIds;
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

async function startFrontierVisit(pokemonId, passId = '') {
  if (connectedUndoRoom()) return sendFrontierCommand("enter", pokemonId, passId ? {passId} : {});
  const eligible = frontierEligiblePokemon(activePlayer().id);
  if (!eligible.some(p=>p.id===pokemonId)) { alert("An available Pokémon is required for Battle Ready."); return null; }
  const playerId = activePlayer().id;
  let pass, charges=[];
  if (passId) {
    pass=SagaPerkRuntime.frontierPasses(state,playerId).find(a=>a.id===passId);
    if (!pass || (state.perkSystem?.assignments || []).filter(a=>a.id===passId).length>1
        || !SagaModifierActionRules.visitCost(state,playerId,'battle-tent').actionCost)
      throw Error('Choose an available Frontier Pass for a paid visit.');
    charges=localPaydayCharges(playerId);
    if (Number(activePlayer().balance || 0)<charges.reduce((sum,row)=>sum+row.amount,0)) throw Error('Insufficient funds for the Payday fee.');
    if (charges.length && !await confirmPaydayCharges(charges)) throw Error('Frontier visit canceled.');
  }
  const vip = SagaVendingRules.upgradeActive(state,playerId,'battle-tent',pass ? 0 : undefined);
  const offers = randomUniqueSample(frontierTrainingOffers.filter((offer) => !offer.rare), vip ? 5 : 3);
  if (vip || Math.random() < 1 / 3) offers[Math.floor(Math.random() * offers.length)] = randomUniqueSample(frontierTrainingOffers.filter((offer) => offer.rare), 1)[0];
  const appliedPerks = vip ? [] : SagaPerkRuntime.effectiveSources(state,playerId,'training-account');
  const trainingAccount = appliedPerks.length > 0;
  const session = createModernActionSession("battle-tent", { trainingCredit: vip ? 5000 : trainingAccount ? 3500 : 2500, trainingAccount, appliedPerks, offers: offers.map((offer) => offer.id), battleReadyPokemonId: "" }, pass ? 0 : 1);
  if (!session) return null;
  if (pass) {
    session.frontierPassAssignmentId=pass.id;
    const undo=SagaPerkRuntime.spendVisitPass(state,activePlayer(),pass);
    state.log.find(e=>e.actionServiceSessionId===session.id).undoData.frontierPassBefore=undo.before;
    for (const charge of charges) {
      const details={sourceType:"payday",sourceLabel:"Payday additional cost",linkedEventId:session.actionVisitId};
      applyPlayerMoneyChange(activePlayer(),-charge.amount,details);
      applyPlayerMoneyChange(charge.player,charge.amount,details);
    }
  }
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
    ["Safari", "Safari Elite", "Poké", "Poké Elite"].some(tier => getTierIndex(tier) === naturalIndex), controlTokenEffects.customizationLegality,state);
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

function localTrainingTax(session,offer,awards,price=0){
  const visit=state.log.find(entry=>entry.actionServiceSessionId===session.id&&entry.undoData?.actionType==='undoActionSystemSnapshot');
  const grants=awards.map(({pokemon,type})=>({buff:{type,duration:offer.temporary?'gym':'permanent'},
    playerId:session.playerId,pokemonId:pokemon.id,effectName:offer.name,
    applicationId:JSON.stringify([session.locationId==='gamecorner'?'legendary-hunt':'frontier',session.id,offer.id])}));
  const applies=SagaTaxCollector.current(state)?.marks.some(m=>m.status==='active'&&m.targetId===session.playerId)&&
    grants.some(g=>rivalSagaControlTokenEffects.classifyBeneficialEffect(g.buff)==='Permanent Buff');
  if(!applies&&!visit?.undoData.frontierTaxSteps)return null;
  if(!visit)throw Error('Restore the training visit history before continuing.');
  const game={state:{...state,players:state.players.map(p=>p.id===session.playerId?{...p,balance:p.balance-price}:p)}};
  const patch=SagaTaxCollector.collect(game,grants,new Date().toISOString());
  // Validate on the post-price balance first. Publish only the tax-owned changes after the training succeeds.
  return money=>{
    if(patch){
      for(const r of patch.balances)state.players.find(p=>p.id===r.id).balance=r.after;
      state.moneyLedger.unshift(...patch.ledger);
      for(const field of ['taxCollectorGyms','interactionEvents','lingeringStatuses','liveTable'])
        if(game.state[field]!==undefined)state[field]=game.state[field];
    }
    if(patch||visit.undoData.frontierTaxSteps){
      const steps=(visit.undoData.frontierTaxSteps||=[]);
      if(money)steps.push({ledgerId:money.id});
      if(patch)steps.push({patch});
    }
  };
}

function reverseLocalTrainingTax(entry){
  const steps=entry.undoData.frontierTaxSteps;
  const answerIds=new Set(steps.map(step=>step.answerId).filter(Boolean));
  if(state.log.slice(0,state.log.indexOf(entry)).some(e=>e.undoable&&!e.undone&&!answerIds.has(e.id)))
    throw Error('Undo later decisions before correcting this training visit.');
  const game={state:{...state,players:state.players.map(p=>({...p}))}};
  const answers=[];
  for(const step of [...steps].reverse()){
    if(step.patch)SagaTaxCollector.reverse(game,step.patch);
    else if(step.answerId){
      const answer=state.log.find(e=>e.id===step.answerId);
      if(!answer)throw Error('Restore the training payment decision history first.');
      if(!answer.undone){SagaTaxCollector.reverse(game,answer.undoData.patch);answers.push(answer);}
    }else{
      const row=game.state.moneyLedger.find(r=>r.id===step.ledgerId);
      const player=game.state.players.find(p=>p.id===row?.playerId);
      if(!row||!player||player.balance!==row.balanceAfter)throw Error('Undo later spending before correcting training.');
      player.balance=row.balanceBefore;
    }
  }
  Object.assign(state,game.state);
  for(const answer of answers)answer.undone=true;
}

async function purchaseFrontierOffer(offerId, pokemonIds = [], useCredit = false, category = "", breeding = {}) {
  if (connectedUndoRoom()) return sendFrontierCommand("purchase", "", { offerId, useCredit, category, ...breeding });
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
  if(SagaTaxCollector.pending(state))return alert('Resolve the pending Tax Collector payment first.');
  let commitTax;
  const awards=offer.levels||offer.effect?targets.map(pokemon=>({pokemon,type:offer.effect||'levelBonus'})):[];
  try{commitTax=localTrainingTax(session,offer,awards,paid);}catch(error){return alert(error.message);}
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
  commitTax?.(money.ledgerEntry);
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
  if (connectedUndoRoom()) return sendFrontierCommand("resolve", "", selections.length>1?{choiceIndices:selections.map(Number)}:{ choiceIndex: Number(selections[0]) });
  const session = modernActionSessionAccess("battle-tent");
  if (!session?.pending) return;
  const offer = frontierTrainingOffers.find((entry) => entry.id === session.pending.offerId);
  const resolved = session.pending.choices.map((choice, index) => ({
    pokemon: frontierEligiblePokemon(activePlayer().id).find((entry) => entry.id === choice.pokemonId),
    option: choice.options[Number(selections[index])]
  }));
  if (resolved.some((choice) => !choice.pokemon || !choice.option)) return;
  if(SagaTaxCollector.pending(state))return alert('Resolve the pending Tax Collector payment first.');
  let commitTax;
  const awards=resolved.map(({pokemon,option})=>({pokemon,type:option.kind==='ability'?'abilityGrant':'moveGrant'}));
  try{commitTax=localTrainingTax(session,offer,awards);}catch(error){return alert(error.message);}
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
  commitTax?.();
  saveModernActionSession(session);
}

function renderBreederDaycareChoices(session,player,roster) {
  if(!connectedUndoRoom())return '';
  const pairing=SagaClassAbilitySource.forAbility(state,player.id,'breeder.daycare-pairing');
  const selective=SagaClassAbilitySource.forAbility(state,player.id,'breeder.selective-breeding');
  if(!pairing&&!selective)return '';
  const used=(state.actionServiceSessions||[]).some(s=>s.playerId===player.id&&s.series===state.series&&Number(s.gym)===Number(state.gym)&&(s.purchases||[]).some(p=>p.breederEnhancement));
  const partners=roster.filter(p=>p.id!==session.battleReadyPokemonId);
  return (pairing?'<fieldset><legend>Daycare Pairing · optional second Pokémon</legend><div class="frontier-choice-grid">'+
    '<label class="frontier-choice"><input type="radio" name="breederPartner" value="" checked> Only this visit’s Pokémon</label>'+
    partners.map(p=>'<label class="frontier-choice"><input type="radio" name="breederPartner" value="'+escapeHtml(p.id)+'"> '+escapeHtml(p.name)+'</label>').join('')+'</div></fieldset>':'')+
    (!selective?'':used?'<p>Selective Breeding used this Gym.</p>':
      '<fieldset><legend>Selective Breeding · once per Gym</legend><div class="frontier-choice-grid">'+
      '<label class="frontier-choice"><input type="radio" name="breederKind" value="" checked> Normal TM rewards</label>'+
      '<label class="frontier-choice"><input type="radio" name="breederKind" value="move"> Replace one TM with a legal Move</label>'+
      '<label class="frontier-choice"><input type="radio" name="breederKind" value="ability"> Replace one TM with an AAA-approved Ability</label></div></fieldset>'+
      '<fieldset><legend>Enhanced reward recipient</legend><div class="frontier-choice-grid">'+
      '<label class="frontier-choice"><input type="radio" name="breederRecipient" value="primary" checked> '+escapeHtml(findPokemonRecord(session.battleReadyPokemonId)?.name||'Visit Pokémon')+'</label>'+
      (pairing?'<label class="frontier-choice"><input type="radio" name="breederRecipient" value="partner"> Selected second Pokémon</label>':'')+'</div></fieldset><p>Training keeps the normal Level gains. Choose the Move or Ability after purchasing.</p>');
}

function renderFrontierVisit(location, player, passId = '') {
  const session = modernActionSession("battle-tent", player.id);
  const roster = frontierEligiblePokemon(player.id);
  const passes = !session && SagaModifierActionRules.visitCost(state,player.id,'battle-tent').actionCost ? SagaPerkRuntime.frontierPasses(state,player.id) : [];
  const cost = actionVisitCostLabel('battle-tent',player.id);
  const passSelector = actionPassPicker('data-frontier-pass',passes,cost,'Frontier Pass');
  if (!session || (!session.battleReadyPokemonId && !session.pending)) {
    const vip = session ? session.vip : SagaVendingRules.upgradeActive(state,player.id,'battle-tent',passId ? 0 : undefined);
    const count = session?.offers?.length || (vip ? 5 : currentGymFacilityModifier('frontier-vip') ? 4 : 3);
    const copies = state.pokemonRecords.filter(p=>p.trainerId===player.id);
    return `<section class="action-visit-feature frontier-enrollment">
      <h3>Choose one Pokémon</h3>
      <p>Enroll a Pokémon to reveal <strong>${count} training offers</strong> and grant ${statusEmblemLabel("Battle Ready","battle-ready")} (−1 Badge this Gym).</p>
      <input type="hidden" id="frontierReadyPokemon" value="">
      <div class="frontier-choice-grid frontier-roster" tabindex="0" aria-label="Eligible Pokémon">${roster.map(p=>`<button type="button" class="ghost-button frontier-choice" data-frontier-pokemon="${escapeHtml(p.id)}" aria-pressed="false"><span class="visit-portrait" aria-hidden="true">${renderPokemonSpriteContent(p)}</span><strong>${escapeHtml(SagaTemporaryActionOptions.pokemonLabel(p,copies))}</strong></button>`).join('')}</div>
      <div class="frontier-enroll-actions">
      ${roster.length ? passSelector : '<p role="status">You need an eligible Pokémon on your Active Roster to train here.</p>'}
      <button class="buy-button" ${session?'data-frontier-ready':'data-modern-start="battle-tent"'} data-frontier-confirm disabled>Confirm <span data-frontier-target>Pokémon</span> · ${session?'Apply Battle Ready & Reveal Offers':actionPaymentLabel(cost)}</button>
      </div>
    </section>`;
  }
  const trainee = findPokemonRecord(session.battleReadyPokemonId);
  const purchasedCount = session.offers.filter(id => session.purchases.some(entry => entry.offerId === id)).length;
  return `<section class="action-visit-feature frontier-briefing" aria-label="Training visit">
    <div class="frontier-trainee">
      ${trainee ? `<span class="visit-portrait" aria-hidden="true">${renderPokemonSpriteContent(trainee)}</span>` : ''}
      <div><h3>${escapeHtml(trainee ? SagaTemporaryActionOptions.pokemonLabel(trainee,state.pokemonRecords.filter(p=>p.trainerId===player.id)) : "Chosen Pokémon")}</h3>
      <span class="frontier-ready">${statusEmblemLabel("Battle Ready","battle-ready")} · −1 Badge this Gym</span>
      <p>Training applies to this Pokémon${SagaClassAbilitySource.forAbility(state,player.id,'breeder.daycare-pairing')?'; Daycare Pairing can include a second Pokémon.':' for the entire visit.'}</p></div>
    </div>
    <div class="frontier-credit"><span>${statusEmblemLabel("Training Credit","training-credit")}</span><strong>${String.fromCharCode(36) + formatMoney(session.trainingCredit)}</strong><small>${session.trainingAccount ? "Training Account: split across offers" : "Applies to one offer"} · Expires on exit</small></div>
    </section>
    ${session.pending ? renderFrontierRewardGrid(session) : ""}
    <div class="frontier-offers-heading"><h2>Training offers</h2><span>${purchasedCount} / ${session.offers.length} purchased</span></div>
    <div class="action-training-offers frontier-offers">${session.offers.map((offerId) => {
      const offer = frontierTrainingOffers.find((entry) => entry.id === offerId);
      if (!offer) return "";
      const purchased = session.purchases.some((entry) => entry.offerId === offerId);
      return `<article class="action-training-offer${offer.rare ? " rare" : ""}${purchased ? " frontier-purchased" : ""}" data-frontier-offer="${offer.id}">
        <div class="frontier-offer-main"><div class="frontier-offer-title"><h3>${escapeHtml(offer.name)}</h3>${offer.rare ? '<span class="frontier-rare-label">Rare Training</span>' : ''}</div>
        <p>${escapeHtml(frontierOfferDescription(offer, offer.id === "day-care" && session.intensiveTrainingId ? offer.levels + 1 : offer.levels))}</p></div>
        <div class="frontier-offer-price"><strong>${String.fromCharCode(36) + formatMoney(rangerFieldServicePrice(offer.price, player.id))}</strong></div>
        ${offer.id==='day-care'&&!purchased&&!session.pending?renderBreederDaycareChoices(session,player,roster):''}
        ${!purchased && offer.id === "move-research" ? '<fieldset class="frontier-category"><legend>Move Category</legend><label><input type="radio" name="frontierCategory" value="Physical" checked> Physical</label><label><input type="radio" name="frontierCategory" value="Special"> Special</label><label><input type="radio" name="frontierCategory" value="Status"> Status</label></fieldset>' : ""}
        <div class="frontier-offer-actions">
        ${!purchased && !offer.unavailable && session.trainingCredit ? '<label><input type="checkbox" data-frontier-credit checked> Use Training Credit</label>' : ""}
        <button class="buy-button" data-frontier-buy="${offer.id}" ${purchased || session.pending || offer.unavailable ? "disabled" : ""}>${purchased ? "Purchased" : offer.unavailable ? "Unavailable" : "Purchase Offer"}</button></div></article>`;
    }).join("")}</div>`;
}

const SagaVisitFeedback = (() => {
  "use strict";

  const cash = value => "$" + Number(value).toLocaleString("en-US");
  const count = (n, noun) => n + " " + noun + (n === 1 ? "" : "s");

  // Only use receipts still attached to this visit. A log entry can outlive undo.
  function storeResult(session, ledger) {
    const sales = session.soldProducts || (session.soldProduct ? [session.soldProduct] : []);
    const transactions = [...sales, ...(session.normalPurchases || []), ...(session.tokenPurchases || []), session.clearancePurchase].filter(Boolean);
    if (!transactions.length) return session.status==="completed" ? "No purchases or sales." : "Clearance and the Token Counter are open.";
    const byId = new Map(transactions.filter(t=>t.ledgerEntryId).map(t=>[t.ledgerEntryId,t]));
    const latest = ledger.find(row=>!row.undone && row.playerId===session.playerId && byId.has(row.id));
    const item = byId.get(latest?.id) || (transactions.length===1 ? transactions[0] : null);
    if (!item?.name) return count(transactions.length,"transaction") + " this visit";
    if (sales.includes(item)) return "Sold " + item.name + (item.salePrice!=null ? " · +" + cash(item.salePrice) : "");
    return "Bought " + item.name + (item.finalPrice!=null ? " · " + cash(item.finalPrice) : "");
  }

  function outcome(location, session, ledger = []) {
    if (location === "department-store") return storeResult(session,ledger);
    if (location === "pokemon-center") return session.services?.at(-1)?.detail || (session.status==="completed" ? "No treatments or purchases." : "Care services are open.");
    if (location === "bulletin-board") {
      if (session.confirmed) return count(session.quests.length,"quest") + " confirmed";
      return count(session.quests.length,"quest") + (session.freeRerollUsed ? " · Free reroll used" : " · Free reroll available");
    }
    const last = session.results?.at(-1);
    if (location === "gamecorner" && last?.startsWith("Token Roulette: ")) {
      const tokens = session.roulette?.rewards?.filter(r=>!r.retired && r.name);
      if (tokens?.length && last === "Token Roulette: " + tokens.at(-1).name) {
        return "Received " + tokens.map(r=>r.name).join(", ");
      }
    }
    if (last) return last;
    if (session.status==="completed" && location==="gamecorner") return "No games played.";
    if (session.status==="completed" && location==="ranger-base") return "No services purchased.";
    if (location === "gamecorner") return session.fullHouseJackpot ? "Base entries are free." : "Game Corner is open.";
    if (location === "graveyard") return "No sacrifices confirmed.";
    if (location === "ranger-base") return "Field services are open.";
    return "Visit started";
  }

  function requiredStep(location, session, blocker) {
    if (!blocker) return "";
    if (location === "bulletin-board") {
      const extra=session.quests.length-3;
      return extra>0 ? "Leave " + count(extra,"quest") + " behind to keep three." : "Confirm your quests to finish.";
    }
    if (session.pending?.type === "roulette-choice") return "Choose " + count(session.pending.count,"Token") + " to continue.";
    if (location === "battle-tent" && session.pending) return "Choose your training reward and confirm it.";
    if (location === "graveyard" && !session.pendingEffectId) {
      const rites=session.rites || [];
      const i=rites.findIndex(rite=>["choice","targets"].includes(rite.status));
      if (i>=0) {
        const rite=rites[i];
        return "Rite " + (i+1) + " of " + rites.length + " · " + (rite.status==="choice" ? "Choose a Rite." :
          rite.curseOptions ? "Choose a Curse." : "Choose targets for " + (rite.choice?.name || "this Rite") + ".");
      }
    }
    if (session.roulette?.status === "playing" && session.roulette.remainingSpins) return count(session.roulette.remainingSpins,"spin") + " left · Spin again to continue.";
    if (session.hunt?.status === "playing") {
      if (session.hunt.stage!=="choice") return "Attempt round " + session.hunt.round + " of Legendary Hunt.";
      return session.hunt.round===4 ? "Choose your Legendary Hunt package." : "Cash out or continue the hunt.";
    }
    return blocker;
  }

  function optionalStep(location, session) {
    if (location === "battle-tent") return session.trainingCredit>0
      ? cash(session.trainingCredit) + " Training Credit expires on exit." : "Training Credit used up. You can finish.";
    if (location === "gamecorner") return session.houseCredit>0
      ? cash(session.houseCredit) + " House Credit expires on exit." : "Play another available game or finish.";
    if (location === "graveyard") {
      if (!session.sacrificeLocked) return "Choose sacrifices or leave without releasing anyone.";
      const left = Number(session.destroyValue || 0) - Number(session.spentValue || 0);
      return left>0 ? cash(left) + " Destroy Value left for rival Tokens." : "All Rites resolved. You can finish.";
    }
    if (location === "department-store") {
      const left = Math.max(0,(session.normalSavingsCap ?? 5000) - (session.normalSavingsUsed || 0));
      return left ? cash(left) + " in regular savings left." : "Regular savings used up. You can still shop.";
    }
    if (location === "ranger-base") return "Buy more services or finish. Set up permits in Team Builder.";
    if (location === "pokemon-center") return session.centerCredit>0 ? cash(session.centerCredit) + " Center Credit left." : "Choose another service or finish.";
    return "";
  }

  return {outcome,requiredStep,optionalStep};
})();

function modernActionFinishBlockReason(session) {
  if (!session || session.status !== "active") return "";
  if (session.pending) return "Choose the pending rewards before finishing this visit.";
  if (session.locationId === "graveyard" && (session.pendingEffectId || currentGraveyardRite(session))) return "Resolve the Graveyard Rites and pending effect before leaving.";
  if (session.roulette?.status === "playing") return "Finish all Token Roulette spins before leaving.";
  if (session.modifierRoulette?.status === "playing") return "Finish Gym Modifier Roulette before leaving.";
  if (session.hunt?.status === "playing" || legendaryHuntAnimation(session)) return "Finish Legendary Hunt before leaving.";
  if (session.locationId === "battle-tent" && !session.battleReadyPokemonId) return "Choose a Pokémon for Battle Ready before finishing this visit.";
  return "";
}

async function handleModernActionClick(button) {
  if (button.dataset.cornerView) {
    const session=modernActionSession('gamecorner',activePlayer()?.id);
    if(session&&!RivalSagaGameCornerRules.busy(session)&&!session.casinoReview){
      const id=button.dataset.cornerView;
      if(id==='lobby'||id==='modifier-roulette'||cornerGames(session).some(([game,record])=>game===id&&record)){
        setCornerFocus(session,id==='lobby'?'':id);render();
      }
    }
    return true;
  }
  if (Object.hasOwn(button.dataset,'huntStart')) focusCornerGame('legendary-hunt');
  if (handleLegendaryHuntClick(button)) return true;
  if (await handleDraftActionClick(button)) return true;
  const data = button.dataset;
  if(data.bulletinLucky){void chooseLuckyQuest(data.bulletinLucky,data.questId);return true;}
  if (data.bulletinDiscardQuest) {
    if(connectedUndoRoom()){void sendBulletinCommand('discard',activePlayer().id,{questId:data.bulletinDiscardQuest});return true;}
    const player = activePlayer();
    const session = currentBulletinSession(player.id);
    if (currentProfileCanControlPlayer(player) && session?.questLogSelectionPending && !session.confirmed
      && session.quests.length > 3 && session.quests.length <= (session.bulletinInsider ? 6 : 4) && session.quests.some((quest) => quest.id === data.bulletinDiscardQuest)) {
      if(session.luckyBreak?.stage==='comparing')return true;
      delete session.luckyQuestIds;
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
  if (Object.hasOwn(data, "cornerRoulettePlay")) { focusCornerGame('token-roulette'); startTokenRoulette(); return true; }
  if (Object.hasOwn(data, "cornerRouletteSpin")) { animateCornerSpin(button,'token-roulette'); return true; }
  if (data.cornerCasino) { sendGameCornerCommand(data.cornerCasino); return true; }
  if (Object.hasOwn(data, "cornerModifierSpin")) { animateCornerSpin(button,'modifier-roulette'); return true; }
  if (Object.hasOwn(data,"cornerAlterStart")) { focusCornerGame('alter-ego'); sendGameCornerCommand('alter-ego-start'); return true; }
  if (Object.hasOwn(data,"cornerAlterCard")) { revealAlterEgoCard(button); return true; }
  if (data.cornerAlterClaim) { chooseAlterEgoReward(data.cornerAlterClaim); return true; }
  if (data.cornerModifierChoice) { sendGameCornerCommand('modifier-roulette-choose',{choiceId:data.cornerModifierChoice}); return true; }
  if (Object.hasOwn(data, "cornerRouletteChoose")) {
    resolveTokenRouletteChoice([...button.closest(".action-visit-workspace").querySelectorAll("[data-corner-token-choice]:checked")].map((input) => Number(input.value)));
    return true;
  }
  if (Object.hasOwn(data, "frontierReady")) { chooseFrontierBattleReady(currentActionServiceInput("#frontierReadyPokemon")?.value); return true; }
  if (data.frontierBuy) {
    const card = button.closest("[data-frontier-offer]");
    const breeding={},partner=card.querySelector('[name=breederPartner]:checked')?.value||'',kind=card.querySelector('[name=breederKind]:checked')?.value||'';
    if(partner)breeding.partnerPokemonId=partner;
    if(kind){
      breeding.enhancementKind=kind;
      breeding.enhancedPokemonId=card.querySelector('[name=breederRecipient]:checked')?.value==='partner'?partner:modernActionSession('battle-tent',activePlayer().id)?.battleReadyPokemonId;
      if(!breeding.enhancedPokemonId){alert('Choose a second Pokémon before giving it the enhanced reward.');return true;}
    }
    purchaseFrontierOffer(data.frontierBuy, [], Boolean(card.querySelector("[data-frontier-credit]")?.checked), card.querySelector("[name=frontierCategory]:checked")?.value || "",breeding);
    return true;
  }
  if (Object.hasOwn(data, "frontierResolve")) { resolveFrontierChoices([...button.closest(".action-visit-workspace").querySelectorAll("[data-frontier-choice]")].map((select) => select.value)); return true; }
  if (Object.hasOwn(data, "frontierResearchReroll")) { rerollFrontierAbilityResearch(); return true; }
  return false;
}

function expireActionLocationRewards() {
  // Connected rooms expire training as part of the server's undoable Gym change.
  const serverExpiry = backendSync.enabled && backendSync.hydrated && !tokenScenarioSandboxActive();
  if (!serverExpiry) (state.pokemonRecords || []).forEach((pokemon) => {
    (pokemon.effectBuffs || []).forEach((effect) => {
      if (effect.sourceType === "location" && effect.duration === "gym" && effect.status === "active"
        && (effect.series !== state.series || Number(effect.gym) !== Number(state.gym))) effect.status = "expired";
    });
  });
  // In a connected room, the server expires these exact copies in the undoable Gym boundary.
  (state.players || []).forEach((player) => {
    player.inventory = (player.inventory || []).filter((entry) => (serverExpiry && tokenInventoryRuntime.hasGymExpiry(entry))
      || !entry.temporary || !entry.expiresAtSeries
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
      const result=await postVisitCommand('/api/games/'+encodeURIComponent(gameId)+'/game-corner',pendingGameCornerCommand.body,'gamecorner');
      if(!current())return;
      pendingGameCornerCommand=null;
      if(!result.ok)throw Error(result.error||'Unable to start Game Corner.');
      if(!result.recovered)await loadBackendState();
      return modernActionSession('gamecorner',player.id);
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



async function startCurrentRangerVisit(passId='') {
  if(connectedUndoRoom())return sendRangerCommand('start',passId?{passId}:{});
  if (SagaVendingRules.locationBlocked(state, activePlayer().id, 'ranger-base')) return;
  return await createFacilityVisit("ranger-base", passId, { permits: [], rangerContract: SagaVendingRules.upgradeActive(state, activePlayer().id, 'ranger-base',passId ? 0 : undefined), battleReport: { status: "available-at-preview" } });
}

function rangerFieldServicePrice(listedPrice, playerId = activePlayer().id) {
  const visit = modernActionSession('ranger-base', playerId);
  if (visit?.rangerMobilization && !visit.freeFieldServiceUsed) return 0;
  const base = SagaVendingRules.rangerFieldPrice(state, playerId, listedPrice, visit);
  return visit && connectedUndoRoom() ? SagaModifierActionRules.visitPrice(state,visit,base).finalPrice : base;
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

function rangerPermitGuidance(mechanic) {
  return ({
    tera: ["Unlock an eligible off-type Tera Type for one Pokémon without owning the usual access resource.", "In Team Builder, select the Pokémon and its desired Tera Type."],
    "z-move": ["Borrow access to one eligible Z-Crystal instead of buying the item permanently.", "In Team Builder, equip a compatible Z-Crystal in the held item slot."],
    mega: ["Borrow access to one eligible Mega Stone instead of buying it permanently.", "In Team Builder, equip the compatible Mega Stone on the Pokémon."]
  })[mechanic];
}

function renderRangerReportInfo(contract, active) {
  return `<section class="ranger-zone ranger-report" aria-label="Battle Report"><div><h2>${statusEmblemLabel("Battle Report","battle-report")}</h2><span class="ranger-included">${active ? "Included with your visit" : "Free with visit"}</span></div><p>${contract ? "Ranger Contract: inspect two Pokémon per opponent." : "Privately inspect the complete submitted set of one revealed Pokémon per opponent."} See moves, ability, item and other submitted configuration.</p><p class="ranger-next"><strong>During Team Preview:</strong> Open your team card in the Battle tab and select your targets.</p></section>`;
}

function renderRangerPermitCards(player, priceFor, preview = false) {
  return `<div class="action-training-offers ranger-permit-grid">${rangerFieldPermits.map(offer => {
    const [purpose, next] = rangerPermitGuidance(offer.id);
    const count = currentRangerPermits(player.id, offer.id).length;
    const price = priceFor(offer.price);
    return `<article class="action-training-offer ranger-permit-card"><div class="ranger-card-title"><h3>${offer.name}</h3><strong>${price === 0 ? "Free" : "$" + formatMoney(price)}</strong></div>
      <p>${purpose}</p><p class="ranger-next"><strong>After purchase:</strong> ${next}</p>
      <div class="ranger-card-footer"><span>${count ? count + " active permission" + (count === 1 ? "" : "s") + " · " : ""}One Pokémon · Battle Phase only</span>${preview ? "" : `<button class="buy-button" data-ranger-permit="${offer.id}" ${Math.max(0,player.balance || 0) < price ? "disabled" : ""}>${count ? "Buy another" : "Purchase Permit"}</button>`}</div></article>`;
  }).join("")}</div>`;
}

function renderRangerServicePreview(player, priceFor, contract) {
  const quote=priceFor,prices=new Map();
  priceFor=amount=>{if(!prices.has(amount))prices.set(amount,quote(amount));return prices.get(amount);};
  const reserve = currentRangerReserveRegistration(player.id), adaptive = currentAdaptiveRegistration(player.id);
  const rental = rangerRentalForPlayer(player.id);
  return `
    ${currentGymFacilityModifier('ranger-mobilization') ? '<p class="ranger-mobilization">Your first Field Service is free, including a rental. Prices below apply after that.</p>' : ""}
    <div class="ranger-zones"><div class="ranger-zone-column">
    ${renderRangerReportInfo(contract, false)}
    <section class="ranger-zone ranger-preparation" aria-label="Battle preparation"><div class="ranger-section-heading"><h2>Battle preparation</h2><p>Expand your team options for this Gym.</p></div>
    <div class="ranger-preview-upgrades">
      <article class="ranger-preview-service"><h3 class="ranger-service-name">${statusEmblemLabel("Reserve Registration","reserve-registration")} · ${priceFor(3000)===0?"Free":"$"+formatMoney(priceFor(3000))}</h3><p class="ranger-service-tagline">Bring seven. Battle with six.</p><p>Bring seven Pokémon instead of six. Reveal all seven; select six for your first Rival Battle. Once during the Rival Battle Phase, swap your Reserve with one of those six.</p><p class="ranger-next"><strong>After purchase:</strong> Fill the seventh team slot in Team Builder, then prepare your starting six in Battle.${reserve ? " Registered this Gym." : ""}</p></article>
      <article class="ranger-preview-service"><h3 class="ranger-service-name">${statusEmblemLabel("Adaptive Loadout","adaptive-loadout")} · ${priceFor(1500)===0?"Free":"$"+formatMoney(priceFor(1500))}</h3><p class="ranger-service-tagline">Lock two sets. Use both.</p><p>Submit two complete legal sets for one Pokémon. Both are frozen at Team Lock; choose one before each Rival Battle.</p><p class="ranger-next"><strong>After purchase:</strong> Configure the second set on the Battle team card.${adaptive ? " Registered this Gym." : ""}</p></article>
    </div></section></div>
    <div class="ranger-zone-column"><section class="ranger-zone ranger-permits" aria-label="Field Permits"><div class="ranger-section-heading"><h2>${statusEmblemLabel("Field Permits","field-permit")}</h2><p>Grant a Pokémon a temporary battle advantage for this Gym.</p></div>
    ${renderRangerPermitCards(player, priceFor, true)}</section>
    <section class="ranger-zone ranger-rentals-preview" aria-label="Pokémon Rentals"><article class="ranger-preview-service"><h3>${statusEmblemLabel("Pokémon Rental","rental")} · $${formatMoney(priceFor(rangerRentalListedPrice(state.gym)))}</h3><p>Rent one Pokémon from this Gym's shared pool to fill a team need. Options are revealed when you start the visit; they do not reroll.</p><p class="ranger-next"><strong>After purchase:</strong> Add the rental to your Team Builder party and build its set normally. It returns at Gym end.${rental ? " Rental already used this Gym." : ""}</p></article>
    </section></div></div>`;
}

function renderCurrentRangerVisit(location, player, passId = '') {
  const session = modernActionSession("ranger-base", player.id);
  if (!session) return `<div class="ranger-preview-services">${renderActionServicePreparation('ranger-base', player, passId)}</div><div class="ranger-start-controls">${facilityStartControls("ranger-base",player)}</div>`;
  const prices=new Map();
  const priceFor=amount=>{if(!prices.has(amount))prices.set(amount,rangerFieldServicePrice(amount,player.id));return prices.get(amount);};
  const free = session.rangerMobilization && !session.freeFieldServiceUsed;
  const reserve = currentRangerReserveRegistration(player.id), adaptive = currentAdaptiveRegistration(player.id);
  return `
    ${free ? '<p class="ranger-mobilization">Ranger Mobilization covers your next permit, rental, Reserve Registration or Adaptive Loadout.</p>' : ""}
    <div class="ranger-zones"><div class="ranger-zone-column">
    ${renderRangerReportInfo(session.rangerContract, true)}
    <section class="ranger-zone ranger-preparation" aria-label="Battle preparation"><div class="ranger-section-heading"><h2>Battle preparation</h2><p>Expand your party or prepare alternate sets before Team Lock.</p></div>
    <div class="ranger-preparation-content"><section class="action-visit-feature ranger-battle-service"><h3 class="ranger-service-name">${statusEmblemLabel("Reserve Registration","reserve-registration")} · ${priceFor(3000)===0?"Free":"$"+formatMoney(priceFor(3000))}</h3><p class="ranger-service-tagline">Bring seven. Battle with six.</p><p>Reveal all seven at Team Preview; choose your starting six. Once during the Rival Battle Phase, swap the Reserve with one team member.</p><p class="ranger-next"><strong>${reserve ? "Registered — next:" : "After purchase:"}</strong> Fill the seventh slot in Team Builder and prepare your starting six in Battle.</p><button class="buy-button" data-ranger-reserve-buy ${window.SagaTeamRuleContext.gymPartyModifier(state,'long-match') || window.SagaTeamRuleContext.gymPartyModifier(state,'late-registration') || reserve || Math.max(0,player.balance || 0) < priceFor(3000) ? "disabled" : ""}>${window.SagaTeamRuleContext.gymPartyModifier(state,'late-registration') ? "Unavailable during Late Registration" : window.SagaTeamRuleContext.gymPartyModifier(state,'long-match') ? "All eight battle in Long Match" : reserve ? "Registered this Gym" : "Register Reserve"}</button></section>
    <section class="action-visit-feature ranger-battle-service"><h3 class="ranger-service-name">${statusEmblemLabel("Adaptive Loadout","adaptive-loadout")} · ${priceFor(1500)===0?"Free":"$"+formatMoney(priceFor(1500))}</h3><p class="ranger-service-tagline">Lock two sets. Use both.</p><p>Submit two legal sets for one Pokémon before Team Lock. Pick either set before every Rival Battle; both remain private unless selected for a Battle Report.</p><p class="ranger-next"><strong>${adaptive ? "Registered — next:" : "After purchase:"}</strong> Open Teambuilder → Loadouts, choose a Pokémon, edit Set 2, then link it back to Set 1.</p><button class="buy-button" data-adaptive-buy ${adaptive || !privatePrepControlIsEnforced() || Math.max(0,player.balance || 0) < priceFor(1500) ? "disabled" : ""}>${adaptive ? "Registered this Gym" : "Purchase Adaptive Loadout"}</button>${!privatePrepControlIsEnforced() ? '<p>Link your Trainer to an account to submit private frozen sets.</p>' : ""}</section>
    </div></section></div>
    <div class="ranger-zone-column"><section class="ranger-zone ranger-permits" aria-label="Field Permits"><div class="ranger-section-heading"><h2>${statusEmblemLabel("Field Permits","field-permit")}</h2><p>Grant a Pokémon a temporary battle advantage for this Gym.</p></div>
    ${renderRangerPermitCards(player, priceFor)}</section>
    <div class="ranger-zone ranger-rentals" role="region" aria-label="Pokémon Rentals">${renderRangerRentals(player,priceFor(rangerRentalListedPrice(state.gym)))}</div></div></div>
    <p class="gc-rule-note">Buy any services you need, then Finish Visit and prepare your team.</p>`;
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

// The casino room is presentation state only. An unfinished server game always
// wins over a locally selected result, including after reload or Undo.
let cornerScreenSelection=null,cornerRevealPending=null,cornerSpinPending=null;
const cornerGames=session=>[['token-roulette',session.roulette],['legendary-hunt',session.hunt],['modifier-roulette',session.modifierRoulette],['alter-ego',session.alterEgo]];
const cornerScreenKey=session=>JSON.stringify([currentBackendGameId(),backendSync.saveIdentityEpoch,session.playerId,session.id]);
function setCornerFocus(session,id){cornerScreenSelection={key:cornerScreenKey(session),id};}
function focusCornerGame(id){const session=modernActionSession('gamecorner',activePlayer()?.id);if(session)setCornerFocus(session,id);}
function cornerFocusedGame(session){
  if(legendaryHuntAnimation(session))return 'legendary-hunt';
  const active=cornerGames(session).find(([,game])=>game?.status==='playing');
  if(active){setCornerFocus(session,active[0]);return active[0];}
  const selected=cornerScreenSelection?.key===cornerScreenKey(session)?cornerScreenSelection.id:'';
  return selected==='modifier-roulette'||cornerGames(session).some(([id,game])=>id===selected&&game)?selected:'';
}
function cornerSpinActive(session,id) {
  return cornerSpinPending?.key===cornerScreenKey(session)&&cornerSpinPending.id===id
    && (id==='token-roulette'?session.roulette?.spins.length===cornerSpinPending.spins:!session.modifierRoulette);
}
async function animateCornerSpin(button,id) {
  const session=modernActionSession('gamecorner',activePlayer()?.id);
  if(!session||cornerSpinActive(session,id)||button.disabled)return;
  const pending={key:cornerScreenKey(session),id,spins:session.roulette?.spins.length};
  cornerSpinPending=pending;
  button.disabled=true;
  button.textContent='Spinning…';
  button.closest('.corner-station')?.querySelector('.corner-spin-board')?.classList.add('corner-spinning');
  render();
  const current=()=>{const next=modernActionSession('gamecorner',activePlayer()?.id);return next&&cornerScreenKey(next)===pending.key&&cornerSpinActive(next,id)&&cornerFocusedGame(next)===id;};
  try{
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)await new Promise(resolve=>setTimeout(resolve,id==='token-roulette'?1760:1280));
    if(current()&&cornerSpinPending===pending){
      if(id==='token-roulette')await spinTokenRoulette();
      else await sendGameCornerCommand('modifier-roulette-start');
    }
  }finally{if(cornerSpinPending===pending){cornerSpinPending=null;const next=modernActionSession('gamecorner',activePlayer()?.id);if(next&&cornerScreenKey(next)===pending.key)render();}}
}

async function revealAlterEgoCard(button){
  const player=activePlayer(),session=modernActionSession('gamecorner',player?.id),index=Number(button.dataset.cornerAlterCard);
  if(session?.alterEgo?.stage!=='cards'||!Number.isInteger(index)||index<0||index>=12)return;
  const key=cornerScreenKey(session);
  if(cornerRevealPending?.key===key)return;
  const pending={key,index};cornerRevealPending=pending;
  const deck=button.closest('.corner-card-deck');deck?.classList.add('corner-deck-revealing');
  deck?.querySelectorAll('button').forEach(card=>{card.disabled=true;card.classList.toggle('corner-card-selected',card===button);});
  const instruction=button.closest('.corner-station')?.querySelector('.corner-choose-instruction');
  if(instruction)instruction.textContent='Revealing card '+(index+1)+'…';
  const current=()=>{const next=modernActionSession('gamecorner',activePlayer()?.id);return next&&cornerScreenKey(next)===key&&next.alterEgo?.stage==='cards';};
  try{
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)await new Promise(resolve=>setTimeout(resolve,580));
    if(current()&&cornerRevealPending===pending)await sendGameCornerCommand('alter-ego-reveal',{cardIndex:index});
  }finally{if(cornerRevealPending===pending){cornerRevealPending=null;if(current())render();}}
}

function cornerEntry(session, player, id, label, unavailable = "") {
  const price = RivalSagaGameCornerRules.prices[id];
  const credit = session.fullHouseJackpot ? 0 : Math.min(price, session.houseCredit);
  const cash = session.fullHouseJackpot ? 0 : price - credit;
  const quote = RivalSagaGameCornerRules.quote(session, id, Number(player.balance || 0));
  const reason = unavailable || quote.error || "";
  const attr = { "token-roulette": "data-corner-roulette-play", "legendary-hunt": "data-hunt-start", "modifier-roulette": "data-corner-modifier-spin", "alter-ego":"data-corner-alter-start" }[id];
  return `<div class="corner-entry"><span>${session.fullHouseJackpot ? "Free entry" : "$" + formatMoney(credit) + " credit + $" + formatMoney(cash) + " cash"}</span>
    <button class="buy-button" ${attr} ${reason ? "disabled" : ""}>${escapeHtml(label)}</button>${reason ? `<small>${escapeHtml(reason)}</small>` : ""}</div>`;
}

function cornerStation(id, title, price, description, content, status = "") {
  const marks = { "token-roulette": "◈", "legendary-hunt": "✦", "modifier-roulette": "⟳", "alter-ego":"♠" };
  return `<section class="corner-station corner-${id} ${status === "playing" ? "corner-active" : ""}" data-corner-station="${id}">
    <div class="corner-station-head"><span class="corner-mark" aria-hidden="true">${marks[id]}</span><div><h2>${title}</h2><small>${id === "legendary-hunt" ? "Once per Gym" : "Once per visit"}</small></div><strong>${price}</strong></div>
    <p class="corner-purpose">${description}</p>${content}</section>`;
}

function cornerHuntRoute(hunt) {
  return `<div class="corner-hunt-route">${legendaryHuntRounds.map((round, index) => `<div class="${hunt?.round === index + 1 ? "current" : hunt?.round > index + 1 ? "cleared" : ""}"><small>${index + 1}. ${escapeHtml(round.name)}</small><strong>${round.odds}</strong></div>`).join("")}</div>`;
}

function handleCornerTokenImageError(image) {
  const fallback=image.dataset.cornerFallbackSrc;
  if(fallback){
    delete image.dataset.cornerFallbackSrc;
    image.src=fallback;
    return;
  }
  const glyph=document.createElement('span');
  glyph.className='corner-token-glyph';
  glyph.setAttribute('aria-hidden','true');
  glyph.textContent=image.dataset.cornerFallbackGlyph||'◆';
  image.replaceWith(glyph);
}

function cornerTokenIcon(token, fallback='◆') {
  const name=token?.name||'';
  const definition={...token,id:token?.catalogId||token?.id||tokenImageKeyFromName(name),name};
  const src=tokenImageForItem(definition).src;
  const builtIn=[definition.id,name,displayInventoryTokenName(name),token?.tokenType].map(tokenImageKeyFromName).filter(Boolean).map(builtInTokenImageSettingForKey).find(setting=>setting?.src&&setting.src!==src)?.src||'';
  return src? `<img class="corner-token-art" src="${escapeHtml(src)}" data-corner-fallback-src="${escapeHtml(builtIn)}" data-corner-fallback-glyph="${escapeHtml(fallback)}" onerror="handleCornerTokenImageError(this)" alt="" draggable="false">`:`<span class="corner-token-glyph" aria-hidden="true">${escapeHtml(fallback)}</span>`;
}

const cornerRouletteSpecials={
  draft:['◆','Choose 1 of 3'],
  vault:['▣','Choose 2 of 5'],
  double:['×2','+2 spins'],
  triple:['×3','+3 spins'],
  bust:['×','No reward']
};

function cornerRouletteEmblem(space) {
  if(space?.type==='token')return cornerTokenIcon(space.token);
  const glyph=cornerRouletteSpecials[space?.type]?.[0]||'◈';
  return `<span class="corner-roulette-emblem" aria-hidden="true"><i></i><b>${glyph}</b></span>`;
}

function renderTokenRouletteTable(session) {
  const roulette=session.roulette;
  const spinning=cornerSpinActive(session,'token-roulette');
  const last=roulette.spins.at(-1);
  const landed=last&&roulette.spaces[last.index];
  const pending=session.pending?.type==='roulette-choice'?session.pending:null;
  const complete=roulette.status==='completed';
  const won=roulette.rewards.filter(r=>!r.retired).length;
  const caption=spinning?'Spinning…':last?'Last spin':'Ready to spin';
  const title=spinning?'Place your luck':last?last.label:'Token Roulette';
  const detail=spinning?'Watch the lights travel around the table.':pending?`Choose ${pending.count} Token${pending.count===1?'':'s'} below.`:complete?(roulette.completeLoss?'No prizes this visit.':'Your prizes are secured.'):(landed?cornerRouletteSpecials[landed.type]?.[1]||'Token added to your prizes.':'Land on a Token, bonus draw or bust.');
  return `<div class="corner-wheel corner-spin-board corner-premium-wheel ${spinning?'corner-spinning':''}">
    ${roulette.spaces.map((space,index)=>`<span data-corner-wheel-index="${index}" data-wheel-type="${escapeHtml(space.type)}" style="--spin-index:${index}" class="corner-roulette-space ${last?.index===index?'selected':''} ${space.type==='bust'?'corner-bust':''}">
      <span class="corner-roulette-space-art">${cornerRouletteEmblem(space)}</span>
      <span class="corner-roulette-space-copy"><strong>${escapeHtml(space.label)}</strong>${cornerRouletteSpecials[space.type]?`<small>${cornerRouletteSpecials[space.type][1]}</small>`:''}</span>
    </span>`).join('')}
    <div class="corner-roulette-console" data-wheel-type="${spinning?'idle':landed?.type||'idle'}">
      <div class="corner-roulette-dial"><div class="corner-roulette-dial-face">${cornerRouletteEmblem(spinning?null:landed)}</div></div>
      <div class="corner-roulette-console-copy">
        <div class="corner-roulette-announcement" role="status" aria-live="polite"><small>${caption}</small><strong>${escapeHtml(title)}</strong><span>${escapeHtml(detail)}</span></div>
        <div class="corner-roulette-counters"><div><b>${roulette.remainingSpins}</b><span>Spins left</span></div><div><b>${won}</b><span>Tokens won</span></div></div>
        ${!pending&&!complete?`<button class="buy-button corner-roulette-lever" data-corner-roulette-spin ${spinning?'disabled':''}>${spinning?'Spinning…':'Spin Roulette'}</button>`:''}
      </div>
    </div>
  </div>
  ${cornerRewardChips(roulette.rewards)}
  ${pending?`<div class="corner-roulette-claim"><h3>Choose ${pending.count} Token${pending.count===1?'':'s'}</h3><div class="corner-token-choices corner-premium-choices">${pending.options.map((token,index)=>`<label class="action-token-choice"><input type="checkbox" data-corner-token-choice value="${index}">${cornerTokenIcon(token)}<strong>${escapeHtml(pendingTokenRewardLabel(token))}</strong></label>`).join('')}</div><button class="buy-button" data-corner-roulette-choose>Claim Selected Tokens</button></div>`:''}`;
}

function cornerRewardChips(rewards=[]) {
  const grouped=new Map();
  rewards.filter(r=>!r.retired&&r.name).forEach(r=>{const current=grouped.get(r.name);if(current)current.count++;else grouped.set(r.name,{...r,count:1});});
  return grouped.size?`<div class="corner-reward-chips">${[...grouped.values()].map(r=>`<span class="corner-reward-chip" title="${escapeHtml(r.name)}">${r.pokemonId?'':cornerTokenIcon(r)}<span>${escapeHtml(r.name)}${r.count>1?' ×'+r.count:''}</span></span>`).join('')}</div>`:'';
}
function cornerLobbyResult(id,game){
  const summary=id==='token-roulette'?(game.completeLoss?'Bust':`${(game.rewards||[]).filter(r=>!r.retired).length} Tokens won`)
    :id==='legendary-hunt'?(game.status==='failed'?'Expedition failed':game.claimed?.label||'Reward claimed')
    :id==='modifier-roulette'?(game.message||game.label||'Modifier resolved')
    :game.claimed?.name||[game.className,game.perk?.name].filter(Boolean).join(' + ')||game.resultLabel||'Complete';
  return `<div class="corner-lobby-result"><div><small>Played this visit</small><strong>${escapeHtml(summary)}</strong>${cornerRewardChips(game.rewards)}</div><button class="ghost-button" data-corner-view="${id}">View result</button></div>`;
}

function alterEgoOdds() {
  return '<div class="corner-odds corner-alter-odds"><span>Class Overlay <strong>4/12</strong></span><span>Perk Overlay <strong>3/12</strong></span><span>Identity Draft <strong>1/12</strong></span><span>Double Life <strong>1/12</strong></span><span>Bust <strong>3/12</strong></span></div>';
}

const alterEgoPurpose = "Pick one of twelve face-down cards. Win temporary identity access or a permanent Identity Draft.";

const cornerIdentityArt={'class-overlay':['Class Overlay','class-bound.png'],'perk-overlay':['Perk Overlay','temporary.png'],'identity-draft':['Identity Draft','permanent.png'],'double-life':['Double Life','best-friend.png'],bust:['Bust','expired.png']};
function cornerIdentityFace(type) {
  const [label,art]=cornerIdentityArt[type]||['Unknown','choice-required.png'];
  return `<img src="assets/status-emblems/${art}" alt=""><span>${label}</span>`;
}
function cornerMissedCardFace(card,index,replaced=false) {
  const [label]=cornerIdentityArt[card.result]||['Unknown'];
  const names=[card.className,card.perk?.name].filter(Boolean);
  const choices=(card.choices||[]).map(choice=>choice.name);
  return `<article class="corner-missed-card" data-missed-type="${escapeHtml(card.result)}" style="--missed-index:${index}">
    <div class="corner-missed-card-inner"><div class="corner-missed-front"><span aria-hidden="true">♠</span></div><div class="corner-missed-back">${cornerIdentityFace(card.result)}
      ${names.length?`<strong>${names.map(escapeHtml).join(' + ')}</strong>`:choices.length?`<strong>${choices.map(escapeHtml).join(' · ')}</strong>`:''}
      ${replaced?'<small>Original card · rerolled</small>':''}
    </div></div></article>`;
}
function cornerMissedCards(session) {
  const a=session.alterEgo;
  if(a?.status!=='completed'||!a.result)return '';
  if(Array.isArray(a.missedCards)&&a.missedCards.length){
    return `<div class="corner-missed"><h4>Cards you passed · ${a.missedCards.length}</h4><div class="corner-missed-real-deck">${a.missedCards.map((card,i)=>cornerMissedCardFace(card,i)).join('')}${a.replacedCard?cornerMissedCardFace(a.replacedCard,a.missedCards.length,true):''}</div></div>`;
  }
  // Older completed saves did not pre-deal the actual names; never invent them.
  if(session.casinoRerollUsed)return '';
  const cards=[...RivalSagaGameCornerRules.alterEgoCards];
  cards.splice(cards.indexOf(a.result),1);
  return `<div class="corner-missed"><h4>Cards you passed (types only for older visits)</h4><div class="corner-missed-deck">${Object.keys(cornerIdentityArt).map(type=>{const count=cards.filter(card=>card===type).length;return count?`<div class="corner-missed-face" data-missed-type="${type}">${cornerIdentityFace(type)}<b>×${count}</b></div>`:'';}).join('')}</div></div>`;
}
function renderAlterEgo(session,player) {
  const a=session.alterEgo;
  let content;
  if(a?.stage==="overlay-setup")content=`<p class="corner-result" role="status"><strong>${escapeHtml(a.resultLabel)}</strong></p>${a.className?`<p>Class Overlay: <strong>${escapeHtml(a.className)}</strong></p>`:""}<h3>Call Of The Goated</h3><p>Choose one Pokémon for your Active Roster. It is permanently removed when this overlay ends at Gym End, or if a rival's Negative Effect triggers its loss.</p><button class="buy-button" data-corner-alter-claim="call-of-the-goated">Choose Pokémon</button>`;
  else if(!a)content=alterEgoOdds()+cornerEntry(session,player,"alter-ego","Play Alter Ego",connectedUndoRoom()?"":"Open a connected game to play.");
  else if(a.stage==="cards")content=`<h3 class="corner-chapter">Choose your fate</h3><p class="corner-choose-instruction" role="status">Choose one card. The other eleven remain hidden.</p><div class="corner-card-deck">${Array.from({length:12},(_,i)=>`<button type="button" class="corner-card-back" data-corner-alter-card="${i}" aria-label="Reveal card ${i+1}"><span aria-hidden="true">♠</span><small>${i+1}</small></button>`).join("")}</div>`;
  else if(a.stage==="draft")content=`<p class="corner-result" role="status"><strong>Identity Draft</strong> · Choose one permanent reward.</p><div class="corner-draft">${a.choices.map(c=>`<article><small>${c.kind==="class"?"Trainer Class":perkTierShortLabel(c.tier)+" Perk"}</small><h3>${escapeHtml(c.name)}</h3><p>${escapeHtml(c.description||"Replace your primary Class. Normal acquisition applies.")}</p><button class="buy-button" data-corner-alter-claim="${escapeHtml(c.id)}">Choose ${escapeHtml(c.name)}</button></article>`).join("")}</div>`;
  else content=`<p class="corner-result" role="status"><strong>${escapeHtml(a.resultLabel||"Complete")}</strong></p>${a.className?`<p>Class Overlay: <strong>${escapeHtml(a.className)}</strong></p>`:""}${a.perk?`<p>Perk Overlay: <strong>${escapeHtml(a.perk.name)}</strong></p><p class="corner-note">${escapeHtml(a.perk.description||"")}</p>`:""}${a.claimed?`<p>Permanent reward: <strong>${escapeHtml(a.claimed.name)}</strong></p>`:""}${a.result==="bust"?`<p>${a.lossCredit?"+$"+formatMoney(a.lossCredit)+" House Credit":"No reward. No eligible loss credit."}</p>`:""}${a.className||a.perk?'<p class="corner-note">Active until Gym End.</p>':""}`;
  if(a?.goatedSpecies)content+=`<p>Linked Pokémon: <strong>${escapeHtml(a.goatedSpecies)}</strong> · until Gym End</p>`;
  if(a?.result){
    const reward=a.claimed?.name||[a.className,a.perk?.name].filter(Boolean).join(' + ');
    const note=a.stage==='draft'?'Choose one permanent reward':a.stage==='overlay-setup'?'Complete your overlay':a.result==='bust'?(a.lossCredit?'House Credit awarded':'No reward'):a.claimed?'Permanent identity acquired':'Your reward is active this Gym';
    content=`<div class="corner-reveal" data-corner-result="${escapeHtml(a.result)}" role="status"><div class="corner-reveal-sigil" aria-hidden="true">${cornerIdentityFace(a.result)}</div><div><small>Card ${Number(a.cardIndex)+1} · ${escapeHtml(note)}</small><h3>${escapeHtml(a.resultLabel)}</h3>${reward?`<strong class="corner-reveal-reward">${escapeHtml(reward)}</strong>`:''}</div></div><div class="corner-reveal-details">${content}</div>${cornerMissedCards(session)}`;
  }
  return cornerStation("alter-ego","Alter Ego",session.fullHouseJackpot?"Free":"$"+formatMoney(RivalSagaGameCornerRules.prices["alter-ego"]),alterEgoPurpose,content,a?.status);
}

async function chooseAlterEgoReward(choiceId) {
  const player=activePlayer(),session=modernActionSession('gamecorner',player.id);
  const epoch=backendSync.saveIdentityEpoch,game=currentBackendGameId();
  const current=()=>epoch===backendSync.saveIdentityEpoch&&game===currentBackendGameId()&&activePlayer().id===player.id&&modernActionSession('gamecorner',player.id)?.id===session.id;
  if(session?.alterEgo?.stage==='overlay-setup'&&choiceId===SagaPerkRuntime.goatedId){
    choosePerkDestination(player,choiceId,destinationId=>{if(current())sendGameCornerCommand('alter-ego-claim',{choiceId,destinationId});});return;
  }
  const choice=session?.alterEgo?.choices?.find(c=>c.id===choiceId);if(!choice||session.alterEgo.stage!=='draft')return;
  if(choice.kind==='class'){if(await SagaDialog.confirm('Permanently change your Trainer Class to '+choice.name+'?')&&current())sendGameCornerCommand('alter-ego-claim',{choiceId});return;}
  const tier=normalizePerkTier(choice.tier),occupied=occupiedPerkSlots(player.id,tier);
  let replacementId='';
  if(occupied.length>=PERK_TIER_META[tier].slots){
    const reply=await SagaDialog.prompt(perkTierShortLabel(tier)+' slots are full. Choose the number of the Perk to replace:\n'+occupied.map((a,i)=>(i+1)+'. '+a.perkName).join('\n'));
    replacementId=occupied[Number(reply)-1]?.id;if(!replacementId||!current())return;
  }
  const confirm=destinationId=>{if(current())sendGameCornerCommand('alter-ego-claim',{choiceId,replacementId,...(destinationId?{destinationId}:{})});};
  if(perkDestination(choice.id))choosePerkDestination(player,choice.id,confirm);else confirm('');
}

function renderCurrentGameCorner(location, player) {
  const session = modernActionSession("gamecorner", player.id);
  const base = SagaVendingRules.upgradeActive(state,player.id,'gamecorner') ? 5000 : playerHasActionPerk(player.id, "House Player") ? 3000 : 2000;
  const startingCredit = base + (currentGymFacilityModifier('casino-night') ? 2000 : 0);
  const credit = session ? session.houseCredit : startingCredit;
  const price = id => session?.fullHouseJackpot ? "Free" : "$" + formatMoney(RivalSagaGameCornerRules.prices[id]);
  const tokenDescription = "Spin for Tokens, bonus draws or a bust. Choose your prizes when prompted.";
  const huntDescription = "Clear up to four rounds. Claim a revealed reward or risk it for a greater prize.";
  const modifierDescription = "Change the Gym for everyone: add, replace or remove a Modifier.";
  const wheel = RivalSagaGameCornerRules.modifierWheel.map(({id,weight}) =>
    `<span>${({add:"Add",change:"Change",remove:"Remove",rigged:"Rigged"})[id]} <strong>${weight}%</strong></span>`).join("");
  const command = `<div class="corner-command"><div class="corner-credit"><strong>${formatMoney(credit)}</strong><small>${statusEmblemLabel("House Credit","house-credit")}${session ? "" : " included"}</small></div>
    <div class="corner-balance"><small>Cash balance</small><strong>${formatMoney(player.balance || 0)}</strong></div>
    <p>${session?.fullHouseJackpot ? "Full House Jackpot: base entries are free." : "Credit pays first. Unused credit expires when you leave."}</p>
    ${session ? "" : `<button class="buy-button" data-modern-start="gamecorner">Start Visit · ${actionVisitCostLabel("gamecorner",player.id)}</button>`}</div>`;
  if (!session) {
    const estimate = id => `<div class="corner-entry"><span>Est. cash after credit: <strong>${formatMoney(Math.max(0,RivalSagaGameCornerRules.prices[id]-credit))}</strong></span></div>`;
    return `<div class="corner-floor corner-lobby" data-corner-screen="preview">${command}<div class="corner-stations">
      ${cornerStation("token-roulette","Token Roulette",price("token-roulette"),tokenDescription,`<div class="corner-mini-wheel"><span>9 non-bust spaces</span><span>3 bust spaces</span></div>${estimate("token-roulette")}`)}
      ${cornerStation("legendary-hunt","Legendary Hunt",price("legendary-hunt"),huntDescription,cornerHuntRoute(null)+(legendaryHuntPlayed(player.id) ? '<p class="corner-note">Already played this Gym.</p>' : estimate("legendary-hunt")))}
      ${cornerStation("modifier-roulette","Gym Modifier Roulette",price("modifier-roulette"),modifierDescription,`<div class="corner-odds">${wheel}</div>${estimate("modifier-roulette")}`)}
      ${cornerStation("alter-ego","Alter Ego",price("alter-ego"),alterEgoPurpose,alterEgoOdds()+estimate("alter-ego"))}
      </div></div>`;
  }
  if (!pokemonBuildDataReady()) {
    ensurePokemonBuildDataLoaded();
    return '<p class="gc-rule-note" role="status">Loading Game Corner reward pools.</p>';
  }
  if(session.casinoReview&&!legendaryHuntAnimation(session)){
    const eligible=SagaClassAbilitySource.forAbility(state,player.id,'gambler.casino-regular',undefined,session.casinoRoleDecisionId);
    return `<div class="corner-floor">${command}<section class="corner-station corner-token-roulette corner-active"><h2>Casino Regular</h2>
      <h3 role="status">${escapeHtml(session.casinoReview.label)}</h3>
      <p>Keep this result or spend your visit's reroll to replace it.</p><div class="corner-actions">
      <button class="buy-button" data-corner-casino="casino-keep">Keep Result</button>
      ${eligible?'<button class="ghost-button" data-corner-casino="casino-reroll">Reroll</button>':''}</div></section></div>`;
  }
  const roulette = session.roulette;
  const tokenContent=roulette?renderTokenRouletteTable(session):cornerEntry(session,player,"token-roulette","Play Token Roulette");
  const focused=cornerFocusedGame(session);
  const screens={
    'token-roulette':()=>cornerStation('token-roulette','Token Roulette',price('token-roulette'),tokenDescription,tokenContent,roulette?.status),
    'legendary-hunt':()=>renderLegendaryHunt(session,player),
    'modifier-roulette':()=>renderModifierRoulette(session,player),
    'alter-ego':()=>renderAlterEgo(session,player)
  };
  if(focused){
    const running=RivalSagaGameCornerRules.busy(session)||cornerSpinActive(session,focused)||Boolean(legendaryHuntAnimation(session));
    return `<div class="corner-floor corner-focused" data-corner-screen="${focused}">${command}<div class="corner-game-screen corner-scene-${focused}">
      <div class="corner-screen-bar">${running?'<span>Game in progress · finish before returning to the floor</span>':'<button class="ghost-button" data-corner-view="lobby">← Back to Game Corner</button>'}</div>${screens[focused]()}
      ${running?'':'<div class="corner-scene-footer"><button class="buy-button" data-corner-view="lobby">Return to Game Corner</button></div>'}</div></div>`;
  }
  const lobbyStations=[
    ['token-roulette','Token Roulette',tokenDescription,`<div class="corner-mini-wheel"><span>9 non-bust spaces</span><span>3 bust spaces</span></div>`,()=>cornerEntry(session,player,'token-roulette','Play Token Roulette')],
    ['legendary-hunt','Legendary Hunt',huntDescription,cornerHuntRoute(null),()=>cornerEntry(session,player,'legendary-hunt','Start Hunt',legendaryHuntPlayed(player.id)?'Already played this Gym.':'')],
    ['modifier-roulette','Gym Modifier Roulette',modifierDescription,`<div class="corner-odds">${wheel}</div>`,()=>'<div class="corner-entry"><button class="buy-button" data-corner-view="modifier-roulette">Enter Roulette</button></div>'],
    ['alter-ego','Alter Ego',alterEgoPurpose,alterEgoOdds(),()=>cornerEntry(session,player,'alter-ego','Play Alter Ego',connectedUndoRoom()?'':'Open a connected game to play.')]
  ];
  return `<div class="corner-floor corner-lobby" data-corner-screen="lobby">${command}<div class="corner-stations">${lobbyStations.map(([id,title,description,odds,entry])=>{
    const game=cornerGames(session).find(([key])=>key===id)?.[1];
    return cornerStation(id,title,price(id),description,game?cornerLobbyResult(id,game):odds+entry());
  }).join('')}</div></div>`;
}

function renderModifierRoulette(session, player){
  const play=session.modifierRoulette;
  const labels={add:'Add',change:'Change',remove:'Remove',rigged:'Rigged Wheel'};
  const spinning=cornerSpinActive(session,'modifier-roulette');
  const glyphs={change:'↻',add:'+',remove:'−',rigged:'★'};
  const wheel=RivalSagaGameCornerRules.modifierWheel.map(({id,weight},index)=>
    `<span style="--spin-index:${index}" class="${(play?.rolled||play?.wheel)===id?'selected':''}"><span class="corner-token-glyph">${glyphs[id]}</span>${labels[id]} <strong>${weight}%</strong></span>`).join("");
  const choices=play?.options?.map(option=>
    `<button class="ghost-button" data-corner-modifier-choice="${escapeHtml(option.id)}">${window.SagaModifierEmblems?.decorate(window.SagaGymRules?.modifiers?.find(def=>def.id===option.id||def.name===option.label)?.id,option.label)||escapeHtml(option.label)}</button>`).join("")||"";
  const content = `<div class="action-roulette-spaces corner-odds corner-spin-board corner-modifier-board ${spinning?'corner-spinning':''}">${wheel}</div>
    ${play?`<p class="corner-result" role="status"><strong>${escapeHtml(labels[play.rolled]||play.label)}</strong>${play.converted?' · Converted to Add because the Gym had no active Modifiers.':''}</p>
      ${play.message?`<p>${escapeHtml(play.message)}</p>`:play.step==='presence'?'<p>Waiting for the affected Trainer’s Presence choice in Live Referee.</p>':
      `<p>${play.step==='modifier'?'Choose the new Gym Modifier.':play.wheel==='remove'?'Choose which Modifier to remove.':play.wheel==='rigged'?'Add a Modifier or choose one to replace.':'Choose which Modifier to replace.'}</p><div class="button-row">${choices}</div>`}`:
      spinning?'<button class="buy-button" disabled>Spinning…</button>':cornerEntry(session,player,"modifier-roulette","Start Spin",connectedUndoRoom()?"":"Open a connected game to play.")}`;
  return cornerStation("modifier-roulette","Gym Modifier Roulette",session.fullHouseJackpot?"Free":"$"+formatMoney(RivalSagaGameCornerRules.prices["modifier-roulette"]),"Change the Gym for everyone: add, replace or remove a Modifier.",content,play?.status);
}

let pendingShopCommand=null;
async function sendShopCommand(command,playerId,selection={}) {
  if(connectedUndoRoom()){
    const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch;
    const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
    try{
      const player=state.players.find(p=>p.id===playerId);if(command!=='settle-orders'&&!requirePrivatePrepAccess(player,'Shop'))return;
      const fingerprint=JSON.stringify([gameId,userId,epoch,player.id,command,selection]);
      if(pendingShopCommand?.fingerprint!==fingerprint){await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;
        pendingShopCommand={fingerprint,body:{command,...selection,playerId:player.id,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};}
      const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/shop',{method:'POST',body:JSON.stringify(pendingShopCommand.body)});
      const result=await response.json();if(!current())return;
      if(!response.ok){pendingShopCommand=null;if(response.status===409)await loadBackendState();throw Error(result.error||'Unable to update Shopping.');}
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
      const player=state.players.find(p=>p.id===playerId);
      if(command==='review'?!bulletinReviews.isHost():!requirePrivatePrepAccess(player,'Bulletin Board'))return;
      const fingerprint=JSON.stringify([gameId,userId,epoch,player.id,command,selection]);
      if(pendingBulletinCommand?.fingerprint!==fingerprint){await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;
        pendingBulletinCommand={fingerprint,body:{command,...selection,playerId:player.id,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};}
      const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/bulletin',{method:'POST',body:JSON.stringify(pendingBulletinCommand.body)});
      const result=await response.json();if(!current())return;
      if(!response.ok){pendingBulletinCommand=null;throw Error(result.error||'Unable to update the Bulletin Board.');}
      pendingBulletinCommand=null;await loadBackendState();render();return true;
    }catch(error){if(current())alert(error.message||'Unable to update the Bulletin Board. Retry to recover the same request.');return null;}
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




function renderFrontierRewardCards(choice) {
  return SagaBattleChoices.ranked(choice.options,null,choice.pokemonName).map(entry=>{
    const data=entry.ability?null:teambuilderMoveData(entry.name);
    const guidance=entry.ability?SagaBattleChoices.labels[entry.tier]:SagaBattleChoices.moveLabels[entry.tier];
    const search=[entry.name,data?.type,data?.category,guidance].filter(Boolean).join(" ").toLowerCase();
    return '<button type="button" class="ghost-button frontier-choice bc-card" data-frontier-option="'+entry.index+
      '" data-tier="'+entry.tier+'" data-frontier-search="'+escapeHtml(search)+'" aria-pressed="false">'+BattleChoiceCards.content(entry)+'</button>';
  }).join('');
}

function hydrateFrontierRewardGrid(details) {
  const grid=details.querySelector("[data-frontier-lazy]");
  if (!grid || !details.open) return;
  const session=modernActionSession("battle-tent",activePlayer().id);
  const index=Number(details.closest("[data-frontier-reward-group]").querySelector("[data-frontier-choice]").dataset.frontierChoice);
  const choice=session?.pending?.choices?.[index];
  if (!choice || String(session.id)!==grid.dataset.frontierSession || session.pending.offerId!==grid.dataset.frontierOffer) return;
  grid.innerHTML=renderFrontierRewardCards(choice);
  grid.removeAttribute("data-frontier-lazy");
}

document.addEventListener("toggle",event=>{
  if(event.target.matches?.(".frontier-picker[open]")) hydrateFrontierRewardGrid(event.target);
},true);

function renderFrontierRewardGrid(session) {
 if(!pokemonBuildDataReady()){
  ensurePokemonBuildDataLoaded();
  return '<p role="status">Loading training choices…</p>';
 }
 const pending=session.pending;
 const offer=frontierTrainingOffers.find(entry=>entry.id===pending.offerId);
 return '<section class="action-visit-feature frontier-rewards"><div class="frontier-reward-heading"><h3>Choose your training reward</h3>'+(offer?'<span>'+escapeHtml(offer.name)+'</span>':'')+'</div>'+pending.choices.map((choice,index)=>{
  const large=choice.options.length>6;
  const moves=choice.options.some(row=>row.kind==="move");
  const grid=(moves?BattleChoiceCards.moveTools():"")+(large ? '<div class="frontier-choice-grid frontier-reward-grid'+(moves?' bc-training':'')+'" tabindex="0" aria-label="Training rewards" data-frontier-lazy data-frontier-session="'+escapeHtml(String(session.id))+'" data-frontier-offer="'+escapeHtml(pending.offerId)+'"></div>' : '<div class="frontier-choice-grid frontier-reward-grid'+(moves?' bc-training':'')+'" tabindex="0" aria-label="Training rewards">'+renderFrontierRewardCards(choice)+'</div>');
  return '<div data-frontier-reward-group><input type="hidden" data-frontier-choice="'+index+'" value=""><p class="frontier-reward-target"><strong>'+escapeHtml(choice.pokemonName)+'</strong><span data-frontier-selected aria-live="polite">Choose a reward</span></p>'+(large?'<details class="frontier-picker"><summary>Open reward grid · '+choice.options.length+' choices</summary><label>Search name, move type or category<input type="search" data-frontier-filter placeholder="Name, type or tier…"></label>'+grid+'</details>':grid)+'</div>';
 }).join('')+'<div class="cta-row">'+(pending.offerId==='ability-research'?'<button class="ghost-button" data-frontier-research-reroll '+(pending.rerollUsed?'disabled':'')+'>Reroll all 4 Abilities · '+(pending.rerollUsed?'Used':'Free, once')+'</button>':'')+'<button class="buy-button" data-frontier-resolve disabled>Confirm Reward</button></div></section>';
}
function selectFrontierPokemon(pokemon) {
  const panel=pokemon.closest('.action-visit-feature');panel.querySelector('#frontierReadyPokemon').value=pokemon.dataset.frontierPokemon;
  panel.querySelector('[data-frontier-pokemon][aria-pressed=true]')?.setAttribute('aria-pressed','false');
  pokemon.setAttribute('aria-pressed','true');
  panel.querySelector('[data-frontier-target]').textContent=pokemon.querySelector('strong').textContent;
  panel.querySelector('[data-frontier-confirm]').disabled=false;
}
document.addEventListener('click',event=>{
 const pokemon=event.target.closest('[data-frontier-pokemon]');
 if(pokemon&&!pokemon.matches(':disabled')) selectFrontierPokemon(pokemon);
 const option=event.target.closest('[data-frontier-option]');
 if(option&&!option.matches(':disabled')){
  const group=option.closest('[data-frontier-reward-group]');group.querySelector('[data-frontier-choice]').value=option.dataset.frontierOption;
  group.querySelector('[data-frontier-selected]').textContent=option.querySelector('.bc-name').textContent;
  group.querySelector('[data-frontier-option][aria-pressed=true]')?.setAttribute('aria-pressed','false');
  option.setAttribute('aria-pressed','true');
  const panel=group.closest('.action-visit-feature');panel.querySelector('[data-frontier-resolve]').disabled=[...panel.querySelectorAll('[data-frontier-choice]')].some(i=>i.value==='');
 }
});
document.addEventListener('input',event=>{
 if(!event.target.matches('[data-frontier-filter]'))return;
 hydrateFrontierRewardGrid(event.target.closest('details'));
 const query=event.target.value.toLowerCase().trim();
 const grid=event.target.closest('[data-frontier-reward-group]').querySelector('.frontier-reward-grid');
 const matches=card=>card.dataset.frontierSearch.includes(query)||card.textContent.toLowerCase().includes(query);
 if(grid.classList.contains("bc-training"))BattleChoiceCards.filterTraining(grid,matches);
 else for(const card of grid.children)card.hidden=!matches(card);
});
