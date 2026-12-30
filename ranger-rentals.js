"use strict";

// Rental identities belong to a Gym visit, never to the permanent collection.
function rangerRentalListedPrice(gym = state.gym) {
  return Math.min(5000, 1000 + 500 * Math.max(0, getTierIndex(getNaturalGymTier(gym))));
}

function rangerRentalPrice(gym = state.gym, playerId = activePlayer().id) {
  return rangerFieldServicePrice(rangerRentalListedPrice(gym), playerId);
}

function rangerRentalPool() {
  const gymState = ensureActionPhaseGymState();
  if (gymState.rentalPool?.length === 3) return gymState.rentalPool;
  if (connectedUndoRoom()) return [];
  const tier = getTierIndex(getNaturalGymTier(state.gym));
  const candidates = Object.values(buildPokemonBalanceTierMap())
    .filter(entry => getTierIndex(entry.balanceTier) === tier)
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  // A deterministic Gym draw keeps concurrent clients and older saves on the
  // same pool. Visiting, undoing, or reloading cannot generate a different draw.
  const seed = `${activeSiteGame()?.id || "local"}:${state.series}:${state.gym}:ranger-rentals`;
  let randomState = 2166136261;
  for (const char of seed) randomState = Math.imul(randomState ^ char.charCodeAt(0), 16777619) >>> 0;
  for (let index = candidates.length - 1; index > 0; index -= 1) {
    randomState ^= randomState << 13;
    randomState ^= randomState >>> 17;
    randomState ^= randomState << 5;
    const selected = (randomState >>> 0) % (index + 1);
    [candidates[index], candidates[selected]] = [candidates[selected], candidates[index]];
  }
  if (candidates.length < 3) return [];
  gymState.rentalPool = candidates.slice(0, 3).map((entry, index) => ({
    id: `rental-option-${index + 1}`, name: entry.displayName, tier: entry.balanceTier
  }));
  return gymState.rentalPool;
}

function rangerRentalForPlayer(playerId) {
  return (state.actionServiceSessions || []).find(session => session.locationId === "ranger-base"
    && session.playerId === playerId && session.series === state.series
    && Number(session.gym) === Number(state.gym) && session.rental)?.rental || null;
}

function currentRangerRentalPokemon() {
  return window.SagaTeamRuleContext.rentals(state);
}

function battleRosterForPlayer(playerId) {
  return window.SagaTeamRuleContext.battleRoster(state, playerId);
}

function purchaseRangerRental(optionId) {
  if(connectedUndoRoom())return sendRangerCommand('rental',{optionId});
  const session = modernActionSessionAccess("ranger-base");
  if (!session || rangerRentalForPlayer(session.playerId)) return;
  const option = rangerRentalPool().find(entry => entry.id === optionId);
  const player = state.players.find(entry => entry.id === session.playerId);
  const price = rangerRentalPrice(state.gym, session.playerId);
  if (!option || !player || Number(player.balance || 0) < price) return;
  const pokemon = normalizePokemonRecord({
    id: `rental-${session.id}`, name: option.name, baseSpecies: option.name, currentSpecies: option.name,
    trainerId: player.id, ownerId: player.id, status: "Active", rosterType: "Active", rental: true,
    source: "Ranger Rental", sourceTier: option.tier, acquisitionTier: option.tier,
    rentalSeries: state.series, rentalGym: Number(state.gym), buffs: [], effectBuffs: [],
    chosenSpriteKey: getPokemonSpriteLookupKey(option.name), spriteUrl: pokemonDbSpriteUrlForLookup(getPokemonSpriteLookupKey(option.name))
  });
  Object.assign(pokemon, { rental: true, rentalSeries: state.series, rentalGym: Number(state.gym) });
  const money = applyPlayerMoneyChange(player, -price, { direction: "spend", sourceType: "ranger-base",
    sourceLabel: `Rental: ${option.name}`, actionVisitId: session.actionVisitId });
  session.rental = { optionId, pokemon, purchasedAt: new Date().toISOString() };
  session.purchases.push({ name: `Rental: ${option.name}`, paid: price, ledgerEntryId: money.ledgerEntry?.id || "" });
  session.results.push(`Rented ${option.name} for this Gym; normal team-building rules apply`);
  saveModernActionSession(session);
}

function renderRangerRentals(player) {
  const rental = rangerRentalForPlayer(player.id);
  const personal=currentPrivateGameplayView()?.rentalScoutOptions?.find(o=>o.playerId===player.id);
  const options=rangerRentalPool().concat(personal ? [personal] : []);
  return `<section class="action-visit-feature"><p class="eyebrow">Pokémon Rental · $${formatMoney(rangerRentalPrice(state.gym, player.id))}</p>
    <h3>${rental ? `${escapeHtml(rental.pokemon.name)} is ready for Teambuilder` : personal ? "This Gym’s Rental Pool" : "This Gym’s shared Rental Pool"}</h3>
    <p>Rent one Pokémon per Gym to fill a gap in your battle party. The shared pool stays fixed; rentals return at Gym end and never enter your collection.</p>
    <p class="ranger-next"><strong>${rental ? "Rental secured — next:" : "After renting:"}</strong> Select the rental in Team Builder and configure its normal Moves, Abilities, Items and Badges before Team Lock.</p>
    <div class="action-training-offers">${options.map(option => `<article class="action-training-offer">
      <div class="visit-portrait ranger-rental-portrait" aria-hidden="true">${renderPokemonSpriteContent(option)}</div><h3>${escapeHtml(option.name)}</h3>
      <p>${escapeHtml(getPokemonBattleTierLabel(option.name))} · ${option===personal ? "Rental Scout · " : ""}This Gym only</p>
      <button class="buy-button" data-ranger-rental="${escapeHtml(option.id)}" ${rental || Math.max(0,player.balance || 0) < rangerRentalPrice(state.gym, player.id) ? "disabled" : ""}>${rental?.optionId === option.id ? "Rented" : rental ? "Rental used this Gym" : rangerRentalPrice(state.gym, player.id) === 0 ? "Rent free" : "Rent · $" + formatMoney(rangerRentalPrice(state.gym, player.id))}</button>
    </article>`).join("")}</div></section>`;
}
