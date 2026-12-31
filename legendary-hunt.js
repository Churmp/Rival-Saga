"use strict";

// Current Notion 4.8.4: rolls and revealed rewards belong to the persisted visit.
const legendaryHuntRounds = Object.freeze([
  { name: "The Trail", chance: 4 / 5, odds: "80%" },
  { name: "The Pursuit", chance: 3 / 4, odds: "75%" },
  { name: "The Lair", chance: 2 / 3, odds: "66.7%" },
  { name: "Legendary Encounter", chance: 1 / 2, odds: "50%" }
]);
const legendaryHuntRewards = Object.freeze({
  cash2500: { label: "$2,500 Cash", cash: 2500 },
  candy2: { label: "2 Rare Candies", candies: 2 },
  encounter1: { label: "1 Extra Encounter Token", tokens: ["extra-encounter-token"] },
  reroll1: { label: "1 Reroll Token", tokens: ["reroll-token"] },
  shop3000: { label: "$3,000 Credit · next Shop Phase", shopCredit: 3000 },
  token3000: { label: "Token Prize · up to $3,000", tokenCap: 3000 },
  cash5000: { label: "$5,000 Cash", cash: 5000 },
  action1: { label: "+1 Action this Gym", actions: 1 },
  encounter2: { label: "2 Extra Encounter Tokens", tokens: ["extra-encounter-token", "extra-encounter-token"] },
  candyReroll: { label: "3 Rare Candies + 1 Reroll Token", candies: 3, tokens: ["reroll-token"] },
  token5000: { label: "Token Prize · up to $5,000", tokenCap: 5000 },
  training: { label: "Training Prize · +2 Levels, +50 EV cap permanently", target: true, training: true },
  cash8000: { label: "$8,000 Cash", cash: 8000 },
  badge: { label: "+1 Badge", badges: 1 },
  master: { label: "1 Master Ball", tokens: ["master-ball-token"] },
  certification: { label: "Battle Certification · −1 Badge requirement", target: true, certification: true },
  draft: { label: "Premium Token Draft · choose 1 of 3", tokenCap: 8500, draft: true },
  action2: { label: "+2 Actions this Gym", actions: 2 },
  beastDream: { label: "1 Beast Ball + 1 Dream Ball", tokens: ["beast-ball-token", "dream-ball-token"] },
  candy3: { label: "3 Rare Candies", candies: 3 }
});
const legendaryHuntPools = Object.freeze([
  ["cash2500", "candy2", "encounter1", "reroll1", "shop3000", "token3000"],
  ["cash5000", "action1", "encounter2", "candyReroll", "token5000", "training"],
  ["cash8000", "badge", "master", "certification", "draft", "action2"]
]);
const legendaryHuntBonuses = Object.freeze(["certification", "badge", "master", "beastDream", "candy3", "cash5000"]);

function legendaryHuntPlayed(playerId) {
  return (state.actionServiceSessions || []).some(session => session.locationId === "gamecorner" && session.playerId === playerId
    && session.series === state.series && Number(session.gym) === Number(state.gym) && Boolean(session.hunt));
}

function legendaryHuntCandidates() {
  const data = teambuilderDataSource();
  const minimum = getTierIndex(window.SagaTeamFormRules.personalNaturalTier(state,activePlayer().id));
  return Object.entries(buildPokemonBalanceTierMap()).flatMap(([key, entry]) => {
    const pokemon = data.pokemon?.[key] || teambuilderPokemonData(entry.displayName);
    const species = data.species?.[pokemon?.speciesKey || pokemon?.dex];
    const name = entry.displayName || pokemon?.displayName;
    const tier = getTierIndex(entry.balanceTier);
    if (!species?.isLegendary || !name || globalThis.SagaPokemonAcquisitionRules.isBattleOnly(name) || tier < minimum
      || currentPokemonRuleStatusByName(name) === "Banned" || pokemonNameHasActiveStatus(name, "ban")) return [];
    return [{ key, name, tier: entry.balanceTier, tierIndex: tier, speciesKey: pokemon.speciesKey }];
  });
}

function legendaryHuntBonusCount(tierIndex, gymTierIndex) {
  return Math.max(0, 3 - Math.max(0, tierIndex - gymTierIndex));
}

function legendaryHuntReveal(round) {
  if (round === 4) {
    const minimum = getTierIndex(window.SagaTeamFormRules.personalNaturalTier(state,activePlayer().id));
    const groups = new Map();
    legendaryHuntCandidates().forEach(pokemon => {
      if (!groups.has(pokemon.speciesKey)) groups.set(pokemon.speciesKey, []);
      groups.get(pokemon.speciesKey).push(pokemon);
    });
    return randomUniqueSample([...groups.values()], 3).map(forms => {
      const pokemon = randomUniqueSample(forms, 1)[0];
      return { label: pokemon.name, pokemon,
        bonuses: randomUniqueSample(legendaryHuntBonuses, legendaryHuntBonusCount(pokemon.tierIndex, minimum)) };
    });
  }
  return randomUniqueSample(legendaryHuntPools[round - 1], 3).map(id => {
    const reward = legendaryHuntRewards[id];
    const tokens = reward.tokenCap ? randomUniqueSample(gameCornerEligibleTokens().filter(token => Number(token.price) <= reward.tokenCap), reward.draft ? 3 : 1) : [];
    return { id, label: reward.label, tokens: structuredClone(tokens) };
  });
}

async function startLegendaryHunt() {
  if(connectedUndoRoom())return sendGameCornerCommand('hunt-start');
  await ensurePokemonBuildDataLoaded({ renderOnLoad: false });
  const session = modernActionSessionAccess("gamecorner");
  if (!session || RivalSagaGameCornerRules.busy(session) || legendaryHuntPlayed(activePlayer().id)) return;
  const price = RivalSagaGameCornerRules.quote(session, "legendary-hunt", Number(activePlayer().balance));
  if (price.error) return alert(price.error);
  if (new Set(legendaryHuntCandidates().map(pokemon => pokemon.speciesKey)).size < 3) return alert("Legendary Hunt requires three eligible, unbanned Legendary species.");
  const { credit, paid } = price;
  const money = applyPlayerMoneyChange(activePlayer(), -paid, { direction: "spend", sourceType: "game-corner", sourceLabel: "Legendary Hunt", actionVisitId: session.actionVisitId });
  session.houseCredit -= credit;
  session.playedGames.push("legendary-hunt");
  session.purchases.push({ name: "Legendary Hunt", paid, credit, ledgerEntryId: money.ledgerEntry?.id || "" });
  session.hunt = { status: "playing", round: 1, stage: "ready", rolls: [], offers: [], rewards: [], bonusActions: 0 };
  session.results.push("Legendary Hunt started · once per Gym");
  saveModernActionSession(session);
}

async function rollLegendaryHunt() {
  if(connectedUndoRoom())return sendGameCornerCommand('hunt-roll');
  await ensurePokemonBuildDataLoaded({ renderOnLoad: false });
  const session = modernActionSessionAccess("gamecorner");
  const hunt = session?.hunt;
  if (!hunt || hunt.status !== "playing" || hunt.stage !== "ready") return;
  const round = legendaryHuntRounds[hunt.round - 1];
  // Generate before rolling so missing data cannot turn a successful roll into a loss.
  const offers = legendaryHuntReveal(hunt.round);
  if (offers.length !== 3) return alert("The Hunt needs three legal rewards before this round can roll.");
  const roll = Math.random();
  hunt.rolls.push({ round: hunt.round, roll, success: roll < round.chance });
  if (roll >= round.chance) {
    hunt.status = "failed";
    hunt.offers = [];
    const credit = awardGameCornerLossCredit(session, "legendary-hunt");
    session.results.push(`Legendary Hunt: failed Round ${hunt.round}` + (credit ? " · +$1,000 House Credit for another unplayed game" : " · no eligible unplayed game remains"));
  } else {
    hunt.offers = offers;
    hunt.stage = "choice";
    session.results.push(`Legendary Hunt: cleared Round ${hunt.round}`);
  }
  saveModernActionSession(session);
}

let pendingHuntAdvance=null;
function legendaryHuntAnimation(session) {
  return session&&pendingHuntAdvance?.key===cornerScreenKey(session)?pendingHuntAdvance:null;
}
async function animateLegendaryHunt(button,advance=false) {
  const session=modernActionSession('gamecorner',activePlayer()?.id),hunt=session?.hunt;
  if(!hunt||hunt.status!=='playing'||button.disabled||legendaryHuntAnimation(session)
    ||(advance?(hunt.stage!=='choice'||hunt.round>=4):hunt.stage!=='ready'))return;
  const key=cornerScreenKey(session),round=hunt.round+(advance?1:0);
  const pending={key,round,started:performance.now()};pendingHuntAdvance=pending;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const minimum=new Promise(resolve=>setTimeout(resolve,reduced?0:1650));
  render();
  try {
    if(advance)await continueLegendaryHunt();
    const next=modernActionSession('gamecorner',activePlayer()?.id);
    if(next&&cornerScreenKey(next)===key&&next.hunt?.status==='playing'&&next.hunt.stage==='ready'&&next.hunt.round===round)await rollLegendaryHunt();
  }finally{
    await minimum;
    if(pendingHuntAdvance===pending){pendingHuntAdvance=null;const next=modernActionSession('gamecorner',activePlayer()?.id);if(next&&cornerScreenKey(next)===key)render();}
  }
}

function continueLegendaryHunt() {
  if(connectedUndoRoom())return sendGameCornerCommand('hunt-continue');
  const session = modernActionSessionAccess("gamecorner");
  const hunt = session?.hunt;
  if (!hunt || hunt.status !== "playing" || hunt.stage !== "choice" || hunt.round >= 4) return;
  hunt.offers = [];
  hunt.round += 1;
  hunt.stage = "ready";
  saveModernActionSession(session);
}

function legendaryHuntInventory(session, item, type = "TOKEN") {
  const record = { ...structuredClone(item), id: `${createInventoryEntryId(item.id)}-${session.hunt.rewards.length}`, catalogId: item.id,
    type, source: "Legendary Hunt", sourceVisitId: session.actionVisitId, acquiredAt: new Date().toISOString() };
  activePlayer().inventory.unshift(record);
  session.hunt.rewards.push({ inventoryId: record.id, name: record.name });
  return record;
}

function applyLegendaryHuntReward(session, id, pokemon, tokens = []) {
  const reward = legendaryHuntRewards[id];
  const player = activePlayer();
  if (reward.cash) {
    const money = applyPlayerMoneyChange(player, reward.cash, { direction: "gain", sourceType: "legendary-hunt", sourceLabel: reward.label, actionVisitId: session.actionVisitId });
    session.purchases.push({ name: reward.label, paid: -reward.cash, ledgerEntryId: money.ledgerEntry?.id || "" });
  }
  if (reward.badges) player.badgePoints = Number(player.badgePoints || 0) + reward.badges;
  if (reward.actions) session.hunt.bonusActions += reward.actions;
  for (let i = 0; i < (reward.candies || 0); i += 1) legendaryHuntInventory(session, { id: "rare-candy", name: "Rare Candy" }, "TOKEN");
  if (reward.shopCredit) legendaryHuntInventory(session, { id: "legendary-hunt-shop-credit", name: "Legendary Hunt Shop Credit", amount: reward.shopCredit, series: state.series, gym: Number(state.gym) }, "SHOP_CREDIT");
  [...(reward.tokens || []).map(id => activeTokenCatalog().find(token => token.id === id)), ...tokens].filter(Boolean)
    .forEach(token => legendaryHuntInventory(session, token));
  if (reward.certification) actionDevelopmentEffect(pokemon, session, "badgeReduction", { amount: 1, label: "Battle Certification" });
  if (reward.training) {
    actionDevelopmentEffect(pokemon, session, "levelBonus", { amount: 2, label: "Legendary Hunt: +2 Levels" });
    actionDevelopmentEffect(pokemon, session, "evCapBonus", { amount: 50, label: "Legendary Hunt: +50 EV cap" });
  }
  session.results.push("Legendary Hunt: " + reward.label + (reward.target ? " — " + pokemon.name : ""));
}

function canOfferFlockBonus(player,types){
  return connectedUndoRoom()&&types?.some(type=>String(type).toLowerCase()==='flying')&&
    currentPrivateGameplayView()?.flockBonusAvailableFor?.includes(player.id);
}
function claimLegendaryHunt(index, pokemonId = "", tokenIndex = 0,useFlockBonus=false) {
  if(connectedUndoRoom())return sendGameCornerCommand('hunt-claim',{offerIndex:index,pokemonId,tokenIndex,...(useFlockBonus?{useFlockBonus:true}:{})});
  const session = modernActionSessionAccess("gamecorner");
  const hunt = session?.hunt;
  if (!hunt || hunt.status !== "playing" || hunt.stage !== "choice" || !Number.isInteger(index)) return;
  const offer = hunt.offers[index];
  if (!offer) return;
  let pokemon = activeRosterForPlayer(activePlayer().id).find(entry => entry.id === pokemonId);
  const reward = legendaryHuntRewards[offer.id];
  if (reward?.target && !pokemon) return alert("Choose an owned Pokémon for this reward.");
  if (reward?.draft && (!Number.isInteger(tokenIndex) || !offer.tokens[tokenIndex])) return;
  if (offer.pokemon) {
    if (globalThis.SagaPokemonAcquisitionRules.isBattleOnly(offer.pokemon.name)
      || globalThis.SagaPokemonAcquisitionRules.isBattleOnly(offer.pokemon.key)) return alert("Battle-only forms cannot be acquired. Choose another package.");
    if (currentPokemonRuleStatusByName(offer.pokemon.name) === "Banned" || pokemonNameHasActiveStatus(offer.pokemon.name, "ban")) return alert("This Legendary is now banned. Choose another package.");
    const name = offer.pokemon.name;
    const key = choosePokemonSpriteLookupKey(name);
    pokemon = normalizePokemonRecord({ id: `${session.id}-legendary`, name, currentSpecies: name, baseSpecies: name,
      seriesStartSpecies: name, resetsToSpecies: name, trainerId: activePlayer().id, ownerId: activePlayer().id,
      status: "Active", rosterType: "Active", rosterStatus: "active", ruleStatus: "Normal", source: "Legendary Hunt",
      naturalTier: offer.pokemon.tier, sourceTier: offer.pokemon.tier, acquisitionTier: offer.pokemon.tier,
      firstCaughtSeries: state.series, firstCaughtGym: Number(state.gym), chosenSpriteKey: key, spriteUrl: pokemonDbSpriteUrlForLookup(key),
      acquisitionMetadata: { acquisitionId: `${session.id}-legendary`, source: "Legendary Hunt", sourceType: "legendary-hunt" },
      addedAt: new Date().toISOString(), log: [] });
    state.pokemonRecords.unshift(pokemon);
    activePlayer().pokemonIds = [...new Set([...(activePlayer().pokemonIds || []), pokemon.id])];
    addPokemonLog(pokemon, "Legendary Hunt", "Acquired Legendary Package; normal Battle Phase legality applies.");
    offer.bonuses.forEach(id => applyLegendaryHuntReward(session, id, pokemon));
    hunt.rewards.push({ pokemonId: pokemon.id, name });
    session.results.push("Legendary Hunt: acquired " + name);
  } else {
    let commitTax;
    if(reward.training||reward.certification){
      const name=reward.training?'Training Prize':'Battle Certification';
      try{commitTax=localTrainingTax(session,{id:offer.id,name},[{pokemon,type:reward.training?'levelBonus':'badgeReduction'}]);}catch(error){return alert(error.message);}
    }
    applyLegendaryHuntReward(session, offer.id, pokemon, reward.draft ? [offer.tokens[tokenIndex]] : offer.tokens);
    if(commitTax)commitTax();
  }
  hunt.claimed = structuredClone(offer);
  hunt.status = "completed";
  saveModernActionSession(session);
}

function huntTokenFace(token,quantity=1) {
  return `<span class="hunt-token-face">${cornerTokenIcon(token)}<strong>${escapeHtml(pendingTokenRewardLabel(token))}${quantity>1?' ×'+quantity:''}</strong></span>`;
}
function huntRewardArt(reward) {
  const catalog=activeTokenCatalog(),groups=new Map();
  for(const id of reward.tokens||[])groups.set(id,(groups.get(id)||0)+1);
  const tokens=[...groups].map(([id,count])=>huntTokenFace(catalog.find(t=>t.id===id)||{id,name:id},count));
  if(reward.candies)tokens.unshift(huntTokenFace({id:'rare-candy',name:'Rare Candy'},reward.candies));
  if(tokens.length)return `<div class="hunt-reward-art hunt-token-art">${tokens.join('')}</div>`;
  const icon=reward.shopCredit?'shop-credit':reward.training?'level-bonus':reward.certification?'badge-reduction':reward.badges?'badge-reduction':reward.actions?'momentum':'';
  return `<div class="hunt-reward-art">${icon?`<img src="assets/status-emblems/${icon}.png" alt="">`:'<span class="hunt-cash-mark" aria-hidden="true">$</span>'}</div>`;
}
function huntOfferCard(offer,index,player,hunt,roster) {
  const reward=legendaryHuntRewards[offer.id]||{},tokens=offer.tokens||[],single=tokens.length===1;
  const title=single?pendingTokenRewardLabel(tokens[0]):offer.label;
  return `<article class="hunt-reward-card" style="--hunt-card-index:${index}" data-hunt-offer="${index}">
    ${offer.pokemon?`<div class="hunt-reward-art hunt-legendary-art">${renderPokemonSpriteContent({name:offer.pokemon.name,chosenSpriteKey:offer.pokemon.key},{loading:'eager'})}</div>`:
      single?`<div class="hunt-reward-art">${cornerTokenIcon(tokens[0])}</div>`:tokens.length?'':huntRewardArt(reward)}
    <h3>${escapeHtml(title)}</h3>
    ${single?`<p class="hunt-reward-detail">${escapeHtml(offer.label)}</p>`:''}
    ${offer.pokemon?`<p class="hunt-reward-detail">${escapeHtml(pokemonBattleTierDefinition(offer.pokemon.tier)?.label||offer.pokemon.tier)} · ${offer.bonuses.length} bonuses</p><div class="hunt-bonus-list">${offer.bonuses.map(id=>`<span>${escapeHtml(legendaryHuntRewards[id].label)}</span>`).join('')||'<span>Legendary only</span>'}</div>`:''}
    ${reward.target?`<label class="hunt-target">Owned Pokémon<select data-hunt-target>${roster}</select></label>`:''}
    ${tokens.length>1?`<div class="hunt-token-options" role="group" aria-label="Choose one Token">${tokens.map((token,i)=>`<label class="hunt-token-option"><input type="radio" name="hunt-token-${index}" data-hunt-token value="${i}" ${i===0?'checked':''}>${huntTokenFace(token)}</label>`).join('')}</div>`:''}
    <div class="hunt-card-actions"><button class="buy-button" data-hunt-claim="${index}">${hunt.round===4?'Claim Package':'Cash Out'}</button>
    ${offer.pokemon&&canOfferFlockBonus(player,getPokemonTypes(offer.pokemon.name))?`<button class="ghost-button" data-hunt-claim="${index}" data-flock-bonus>Claim with Flock Bonus</button>`:''}</div>
  </article>`;
}
function huntExpeditionStage(roundNumber,animation) {
  const round=legendaryHuntRounds[roundNumber-1];
  const elapsed=Math.max(0,performance.now()-animation.started);
  return `<div class="hunt-expedition" data-hunt-animation="${roundNumber}" style="--hunt-elapsed:-${Math.floor(elapsed)}ms" role="status" aria-live="polite">
    <div class="hunt-expedition-scene" aria-hidden="true"><div class="hunt-expedition-ring"></div><div class="hunt-expedition-beam"></div><div class="hunt-expedition-orb">✦</div><div class="hunt-expedition-trail"><i></i><i></i><i></i><i></i><i></i></div></div>
    <div class="hunt-expedition-caption"><strong>${escapeHtml(round.name)}</strong><span>Searching for the next reward…</span><small>${round.odds} chance of success</small></div>
  </div>`;
}
function renderLegendaryHunt(session, player) {
  const hunt=session.hunt,animation=legendaryHuntAnimation(session);
  const displayRound=animation?.round||hunt?.round||1,round=legendaryHuntRounds[displayRound-1];
  const roster=activeRosterForPlayer(player.id).map(pokemon=>`<option value="${escapeHtml(pokemon.id)}">${escapeHtml(pokemon.name)}</option>`).join('');
  const content=`<div class="corner-hunt-stage" data-hunt-stage="${animation?'expedition':hunt?.stage||'entry'}">
    ${cornerHuntRoute(hunt?{...hunt,round:displayRound}:null)}
    ${hunt?`<h3>Round ${displayRound} · ${round.name}</h3>`:''}
    ${animation?huntExpeditionStage(displayRound,animation):
    !hunt?cornerEntry(session,player,'legendary-hunt','Start Hunt',legendaryHuntPlayed(player.id)?'Already played this Gym.':''):
    hunt.status!=='playing'?`<div class="hunt-result-panel ${hunt.status==='failed'?'hunt-failed':'hunt-success'}" role="status"><strong>${hunt.status==='failed'?'Expedition ended':'Reward claimed'}</strong><h3>${hunt.status==='failed'?'The trail went cold':escapeHtml(hunt.claimed?.label||'Reward')}</h3>${hunt.status==='failed'?'<p>Unclaimed rewards are lost. Any earned House Credit is in the balance above.</p>':cornerRewardChips(hunt.rewards)}</div>`:
    hunt.stage==='ready'?`<div class="hunt-ready-panel"><span aria-hidden="true">✦</span><p>Will you find the next reward?</p><button class="buy-button" data-hunt-roll>Attempt Round ${hunt.round} · ${round.odds}</button></div>`:
    `<p class="hunt-cleared" role="status"><strong>Round cleared!</strong> ${hunt.round===4?'Choose a Legendary package.':'Claim one reward, or risk them all for the next round.'}</p><div class="corner-hunt-rewards">${hunt.offers.map((offer,index)=>huntOfferCard(offer,index,player,hunt,roster)).join('')}</div>${hunt.round<4?`<button class="ghost-button hunt-next" data-hunt-continue>Skip rewards & attempt Round ${hunt.round+1} · ${legendaryHuntRounds[hunt.round].odds}</button>`:''}`}
    </div>`;
  return cornerStation('legendary-hunt','Legendary Hunt',session.fullHouseJackpot?'Free':'$'+formatMoney(RivalSagaGameCornerRules.prices['legendary-hunt']),'Clear up to four rounds. Claim a revealed reward or risk it for a greater prize.',content,hunt?.status);
}

function handleLegendaryHuntClick(button) {
  if (Object.hasOwn(button.dataset, "huntStart")) { startLegendaryHunt(); return true; }
  if (Object.hasOwn(button.dataset, "huntRoll")) { animateLegendaryHunt(button); return true; }
  if (Object.hasOwn(button.dataset, "huntContinue")) { animateLegendaryHunt(button,true); return true; }
  if (Object.hasOwn(button.dataset, "huntClaim")) {
    const card = button.closest("[data-hunt-offer]");
    claimLegendaryHunt(Number(button.dataset.huntClaim), card.querySelector("[data-hunt-target]")?.value || "", Number(card.querySelector("[data-hunt-token]:checked")?.value || 0),button.hasAttribute("data-flock-bonus"));
    return true;
  }
  return false;
}

function legendaryShopCredit(player) {
  if (!SagaShopOrders.isOpen(state)) return 0;
  return (player.inventory || []).filter(item => item.type === "SHOP_CREDIT" && item.series === state.series && Number(item.gym) === Number(state.gym))
    .reduce((sum, item) => sum + Math.max(0, Number(item.amount || 0)), 0);
}

function spendLegendaryShopCredit(player, cost) {
  let remaining = Math.min(cost, legendaryShopCredit(player));
  const used = remaining;
  for (const item of player.inventory || []) {
    if (!remaining) break;
    if (item.type !== "SHOP_CREDIT" || item.series !== state.series || Number(item.gym) !== Number(state.gym)) continue;
    const amount = Math.min(remaining, Math.max(0, Number(item.amount || 0)));
    item.amount -= amount;
    remaining -= amount;
  }
  return used;
}

if(typeof module==='object'&&module.exports)module.exports={rounds:legendaryHuntRounds,rewards:legendaryHuntRewards,pools:legendaryHuntPools,bonuses:legendaryHuntBonuses};
