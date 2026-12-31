(function (root, factory) {
  const rules = factory(() => typeof module === 'object' && module.exports ? require('./perk-runtime.js') : root.SagaPerkRuntime);
  if (typeof module === 'object' && module.exports) module.exports = rules;
  else root.SagaModifierActionRules = rules;
})(globalThis, function (perkRuntime) {
  'use strict';
  function assigned(instance, gymKey) {
    return instance.gymKey === gymKey && !['expired', 'canceled', 'cancelled', 'canceled-by-legality', 'undone'].includes(instance.status);
  }
  function modifierLoad(instances, gymKey) {
    return instances.filter(i => assigned(i, gymKey) && i.contributesToLoad && !i.parentInstanceId).length;
  }
  const closureNames = Object.freeze({
    'maintenance-day': 'Maintenance Day',
    'power-outage': 'Power Outage'
  });
  const locations = Object.freeze({
    'battle-tent': 'Battle Frontier',
    'department-store': 'Department Store',
    gamecorner: 'Game Corner',
    graveyard: 'Graveyard',
    'ranger-base': 'Ranger Base',
    'pokemon-center': 'Pokémon Center',
    'bulletin-board': 'Bulletin Board',
    'legacy-access': 'Legacy Access'
  });
  const pricingNames = Object.freeze({'transit-strike':'Transit Strike','express-service':'Express Service'});
  function visits(state, playerId, series = state.series, gym = state.gym) {
    return (state.actionPhaseState?.selections?.[`${series}-G${Number(gym)}`]?.playerVisits?.[playerId] || [])
      .filter(row => row.locationId && !row.placeholder && !row.undone && !row.cancelled && !['undone','cancelled','canceled'].includes(row.status));
  }
  function active(state, series = state.series, gym = state.gym) {
    const key = `${series}:G${gym}`;
    return (state.modifierInstances || []).filter(row => row.gymKey === key && row.status === 'active' && !row.suppressed);
  }
  function earnedTypeInjection(state,playerId){
    const gymKey=`${state.series}:G${state.gym}`;
    for(const row of state.modifierInstances||[]){
      if(row.gymKey!==gymKey||row.modifierId!=='type-injection')continue;
      if(row.status!=='active'&&!(row.status==='canceled'&&row.canceledBy==='modifier-roulette'))continue;
      const choice=state.personalRouteInjections?.[row.id+':'+playerId];
      if(choice)return choice;
    }
    return null;
  }
  function additionalActions(state, series, gym, playerId) {
    const effects = active(state, series, gym);
    const extended = effects.some(row => row.modifierId === 'extended-hours');
    const refunded = effects.some(row => row.modifierId === 'public-transit')
      && new Set(visits(state, playerId, series, gym).filter(row=>row.locationId!=='routes').map(row=>row.locationId)).size >= 3;
    return Number(extended) + Number(refunded);
  }
  function visitCost(state, playerId, locationId, base = 1) {
    if (base !== 1) return {actionCost:base};
    const source = active(state).find(row => Object.hasOwn(pricingNames, row.modifierId) && row.parameters?.locationId === locationId);
    if (locationId === 'gamecorner' || locationId === 'ranger-base') {
      const history = visits(state, playerId);
      const classes = typeof module === 'object' && module.exports ? require('./class-ability-source') : globalThis.SagaClassAbilitySource;
      const express = source?.modifierId === 'express-service' && !history.some(row=>row.locationId===locationId);
      if (locationId==='ranger-base' && !express && !history.some(row=>row.rangerAuthority) &&
          classes?.forAbility(state,playerId,'ranger.ranger-authority'))
        return {actionCost:0, rangerAuthority:true};
      if (locationId==='gamecorner' && !express && !history.some(row=>row.casinoRegular) && classes?.forAbility(state,playerId,'gambler.casino-regular'))
        return {actionCost:0, casinoRegular:true};
    }
    if (!source) return {actionCost:base};
    if (source.modifierId === 'express-service' && visits(state, playerId).some(row=>row.locationId===locationId)) return {actionCost:base};
    return {actionCost:source.modifierId==='transit-strike'?2:0, actionModifierId:source.id};
  }
  function routeCost(state, playerId) {
    const source = active(state).find(row => row.modifierId === 'route-rush');
    const already = (state.v2?.actionPhaseBySeriesId?.[state.series]?.actions || []).some(row =>
      row.type === 'route-exploration' && Number(row.gym || 1) === Number(state.gym) && row.playerId === playerId && !row.routePassParentId
      && !row.undone && !row.cancelled && !['undone','cancelled','canceled'].includes(row.status));
    return source && !already ? {actionCost:0,actionModifierId:source.id} : {actionCost:1};
  }
  function freeVisitReplaySuffix(gym, playerId, visitId) {
    const visit = gym?.playerVisits?.[playerId]?.find(row=>row.id===visitId);
    if (visit?.casinoRegular) return ['casino-regular'];
    if (visit?.rangerAuthority) return ['ranger-authority'];
    return visit?.actionCost===0 && visit.actionModifierId ? [visit.actionModifierId] : [];
  }
  function freeExploration(state, playerId) {
    const source = active(state).find(row=>row.modifierId==='free-exploration');
    if (!source) return null;
    return (state.moneyLedger || []).some(row=>row.sourceType==='v2-extra-encounter-purchase'
      && row.playerId===playerId && row.series===state.series && Number(row.gym)===Number(state.gym)
      && !row.undone) ? null : source;
  }
  function conservationOrder(state) {
    return active(state).some(row => row.modifierId === 'conservation-order');
  }
  function extraEncounterBase(state) {
    const source=active(state).find(row=>row.modifierId==='open-season');
    return source?{amount:1500,modifierId:source.id}:{amount:2500};
  }
  const cash = () => typeof module === 'object' && module.exports ? require('./cash-income') : globalThis.SagaCashIncome;
  function actionPrice(state, listedPrice) {
    const basePrice=Number(listedPrice);
    if(!Number.isSafeInteger(basePrice)||basePrice<0)throw Error('Invalid Action location price.');
    const modifierIds=[];
    let adjustment=0;
    if(basePrice){
      for(const [id,amount] of [['cost-of-living',500],['sale-week',-500]]){
        const row=(state.modifierInstances||[]).find(row=>row.gymKey===`${state.series}:G${state.gym}`&&row.modifierId===id&&row.status==='active');
        if(row){modifierIds.push(row.id);adjustment+=amount;}
      }
    }
    const adjusted=Math.max(0,basePrice+adjustment);
    const finalPrice=cash().roundCost(adjusted);
    return {listedPrice:basePrice,modifierAdjustment:adjusted-basePrice,finalPrice,modifierIds,...(finalPrice===adjusted?{}:{roundingAdjustment:finalPrice-adjusted})};
  }
  // Center previews and authoritative visits share the same order of discounts.
  const eligibleLocations = new Set(['battle-tent', 'graveyard', 'gamecorner', 'ranger-base', 'pokemon-center']);
  function visitPrice(state, session, basePrice) {
    const price = actionPrice(state, basePrice);
    const locationId = session.locationId;
    if (!price.finalPrice || !eligibleLocations.has(locationId)) return price;
    const modifier = id => (state.modifierInstances || []).find(row => row.gymKey === `${state.series}:G${state.gym}`
      && row.modifierId === id && row.status === 'active');
    const city = modifier('city-pass'), loyalty = modifier('loyalty-program');
    if (!city && !loyalty) return price;
    const rows = (state.moneyLedger || []).filter(row => row.facilityDiscount && !row.undone
      && row.playerId === session.playerId && row.series === state.series && Number(row.gym) === Number(state.gym));
    const cityLocations = new Set(rows.filter(row => row.facilityDiscount.city > 0).map(row => row.facilityDiscount.locationId));
    const cityDiscount = city && cityLocations.size < 3 && !cityLocations.has(locationId)
      ? Math.min(500, price.finalPrice) : 0;
    let loyaltyDiscount = 0;
    if (loyalty) {
      const visits = state.actionPhaseState?.selections?.[`${state.series}-G${Number(state.gym || 1)}`]?.playerVisits?.[session.playerId] || [];
      const eligible = visits.filter(visit => visit.locationId === locationId && !visit.undone && !visit.cancelled
        && !['undone', 'cancelled'].includes(visit.status));
      if (session.preview ? eligible.length === 1 : eligible[1]?.id === session.actionVisitId) {
        const spent = rows.filter(row => row.actionVisitId === session.actionVisitId)
          .reduce((sum, row) => sum + row.facilityDiscount.loyalty, 0);
        loyaltyDiscount = Math.min(Math.max(0, 1000 - spent), price.finalPrice - cityDiscount);
      }
    }
    if (!cityDiscount && !loyaltyDiscount) return price;
    const settled=cash().purchasePrice(price.finalPrice,cityDiscount+loyaltyDiscount);
    loyaltyDiscount=Math.max(0,settled.discount-cityDiscount);
    return { ...price, finalPrice: settled.finalPrice,
      modifierIds: [...price.modifierIds, ...(cityDiscount ? [city.id] : []), ...(loyaltyDiscount ? [loyalty.id] : [])],
      facilityDiscount: { locationId, city: cityDiscount, loyalty: loyaltyDiscount } };
  }
  function closureReason(state, locationId) {
    // Global availability (December 8 ruling): Presence cannot reopen a location.
    if (!Object.hasOwn(locations, locationId)) return '';
    if (locationId === 'pokemon-center') {
      const classes = typeof module === 'object' && module.exports ? require('./class-ability-source') : globalThis.SagaClassAbilitySource;
      if ((state.players || []).some(player=>classes.forAbility(state,player.id,'plasma-grunt.pokemon-center-shutdown')))
        return 'Pokémon Center is closed while Plasma Grunt is active.';
    }
    const source = active(state).find(row => Object.hasOwn(closureNames, row.modifierId)
      && Array.isArray(row.parameters?.closedLocationIds) && row.parameters.closedLocationIds.includes(locationId));
    return source ? `${locations[locationId]} is closed this Gym by ${closureNames[source.modifierId]}.` : '';
  }
  function extraEncounterQuote(state, playerId) {
    const free = freeExploration(state, playerId);
    const base = extraEncounterBase(state);
    const price = actionPrice(state, base.amount);
    const sources = free ? [] : perkRuntime().effectiveSources(state, playerId, 'grotto-regular');
    const discount = sources.length ? Math.min(750, price.finalPrice) : 0;
    return { free, base, price, discount, sources, paid: free ? 0 : price.finalPrice - discount };
  }
  // Trail Closure is global availability, not a recipient protection opportunity.
  function closedRoute(state){return active(state).find(row=>row.modifierId==="trail-closure")?.parameters?.routeNumber||0;}
  function routeFestival(state, routeNumber) {
    return active(state).find(row => row.modifierId === 'route-festival' && row.parameters?.routeNumber === routeNumber);
  }
  function paidAcquisitionReward(state, playerId, pokemonId, sourceType) {
    return (state.moneyLedger || []).some(row => !row.undone && row.sourceType === sourceType &&
      row.playerId === playerId && row.pokemonId === pokemonId && row.series === state.series && Number(row.gym) === Number(state.gym));
  }
  function catchReleaseOffer(state, pokemon) {
    const offer = pokemon?.catchReleaseOffer;
    if (!offer || pokemon.trainerId !== offer.playerId || pokemon.rental || pokemon.classLease ||
      ['Released','Removed'].includes(pokemon.status) || (pokemon.rosterType || 'Active') !== 'Active' ||
      (state.rosterLoans || []).some(row => row.pokemonId === pokemon.id && row.status === 'active') ||
      (pokemon.currentSpecies || pokemon.name) !== offer.species) return null;
    const phase = state.phaseState?.[`${state.series}:G${state.gym}`]?.currentPhase || state.currentPhase;
    if (offer.phase !== phase || !active(state).some(row => row.id === offer.modifierId && row.modifierId === 'catch-release')) return null;
    const time = Date.parse(offer.acquiredAt);
    if ((state.log || []).some(row => !row.undone && Date.parse(row.timestamp) > time &&
      (row.playerId ? row.playerId === offer.playerId : row.playerIds?.includes(offer.playerId)) &&
      !['undo-review','gym-modifier'].includes(row.type))) return null;
    if (paidAcquisitionReward(state, offer.playerId, pokemon.id, 'modifier-catch-release')) return null;
    return offer;
  }
  return { assigned, modifierLoad, visits, earnedTypeInjection, closedRoute, routeFestival, catchReleaseOffer, paidAcquisitionReward, locations, closureNames, pricingNames, active, additionalActions, closureReason, visitCost, routeCost, freeExploration, freeVisitReplaySuffix, conservationOrder, extraEncounterBase, actionPrice, visitPrice, extraEncounterQuote };
});
