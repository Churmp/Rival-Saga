(function (root, factory) {
  const server = typeof module === 'object' && module.exports;
  const api = factory(server ? require('./shop-data.js') : root.rivalSagaShopData,
    server ? require('./token-shop-data.js') : defaultTokenShopData,
    server ? require('./shop-choice-data.js') : root.rivalSagaShopChoiceData,
    server ? require('./token-control-effects.js') : root.rivalSagaControlTokenEffects,
    server ? require('./token-effect-contract.js') : root.rivalSagaTokenEffectContract);
  if (server) module.exports = api;
  else root.SagaTemporaryActionOptions = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (shop, tokens, choiceData, effects, contract) {
  'use strict';
  const key = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const items = [...shop.itemShopData, ...shop.trainerResourceItemShopData];
  function assetValue(item) {
    const type = String(item?.type || '').toUpperCase();
    if (!['TOKEN', 'TM', 'ITEM'].includes(type)) return null;
    const catalogue = type === 'TOKEN' ? tokens : type === 'TM' ? shop.tmShopData : items;
    const tokenId = type === 'TOKEN' ? contract.inventoryDefinitionFor(item)?.id : '';
    const identity = item.catalogId || tokenId;
    const product = identity ? catalogue.find(p => p.id === identity) : catalogue.find(p => key(p.name) === key(item.name))
      || catalogue.find(p => choiceData.staticShopChoiceDefinitions?.[p.name]?.options?.some(name => key(name) === key(item.name)));
    const value = Number(product?.price);
    // Unknown asset values never fall back to a client-supplied paid price.
    if (!product || !Number.isFinite(value) || value < 0 || product.dynamicPrice || product.shopAction) return null;
    if (type === 'TOKEN' && (value > 10000 || ['game-corner', 'legacy'].includes(product.tokenType))) return null;
    return value;
  }
  function repoOptions(state, playerId) {
    const result = [], options = {series:state.series,gym:Number(state.gym)};
    for (const owner of state.players || []) {
      if (owner.id === playerId || effects.witnessProtectionReason(state,playerId,owner.id) || effects.playerHasStickyHold(state,owner.id)) continue;
      for (const item of owner.inventory || []) {
        if (!item.id || item.reserved || item.consumed || ['destroyed','consumed','removed'].includes(item.status)) continue;
        const stealCategory = { TOKEN: 'tokenSteal', TM: 'tmSteal', ITEM: 'itemSteal' }[String(item.type || '').toUpperCase()];
        if (stealCategory && effects.playerHasActiveSafeguard(state,owner.id,stealCategory,options)) continue;
        const listedValue = assetValue(item);
        if (listedValue === null) continue;
        const duplicate = owner.inventory.filter(other=>other.name === item.name).length > 1;
        result.push({ownerId:owner.id,ownerName:owner.name,inventoryId:item.id,name:item.name+(duplicate ? ` · Copy ${owner.inventory.filter(other=>other.name === item.name).indexOf(item)+1}` : ''),type:item.type,listedValue,cost:listedValue * 0.25});
      }
    }
    return result;
  }
  function swapOptions(state, playerId, own) {
    return (state.pokemonRecords || []).filter(p => (own ? p.trainerId === playerId : p.trainerId !== playerId) && !effects.safeHavenProtects(state,p.id,playerId)
      && state.players?.some(owner => owner.id === p.trainerId)
      && (p.rosterType || 'Active') === 'Active' && !['Released','Removed'].includes(p.status) && !p.rental
      && !p.reserved && !p.teamLocked && !p.breederStatus?.status && !p.dragonDenStatus?.status && !p.silphCoStatus?.status)
      .map(p => ({id:p.id,name:pokemonLabel(p,state.pokemonRecords.filter(other=>other.trainerId===p.trainerId)),level:p.level,ownerId:p.trainerId,ownerName:state.players.find(owner=>owner.id===p.trainerId)?.name}));
  }
  function reassignmentPokemon(state, playerId) {
    return (state.pokemonRecords || []).filter(p=>p.trainerId === playerId && !['Released','Removed'].includes(p.status)
      && !p.rental && !p.reserved && !p.teamLocked && !p.breederStatus?.status && !p.dragonDenStatus?.status && !p.silphCoStatus?.status);
  }
  function reassignmentOptions(state, playerId) {
    const legality = typeof module === 'object' && module.exports ? require('./reassignment-legality.js') : globalThis.SagaReassignmentLegality;
    return reassignmentPokemon(state,playerId).flatMap(p=>(p.effectBuffs || []).filter(b=>b.id
      && ((['levelBonus','badgeReduction'].includes(b.type) && Number.isFinite(b.amount) && b.amount > 0) || legality.frontierOffer(b))
      && b.duration === 'permanent' && (!b.status || b.status === 'active')
      && !b.identityBound && !b.nontransferable && !b.nonTransferable && b.transferable !== false && b.reassignable !== false
      && !b.sourceStatusId && !b.targetPokemonId && (!b.pokemonRecordId || b.type === 'moveGrant' && b.pokemonRecordId === p.id) && !b.rosterInstanceId
      && !b.expiresAt && !b.durationGyms && !b.eligibility && !b.constraints)
      .map(b=>({pokemonId:p.id,pokemonName:p.name,buffId:b.id,label:b.label || `${b.type}: ${b.amount}`,type:b.type,amount:b.amount,
        targetIds:reassignmentPokemon(state,playerId).filter(target=>target.id !== p.id && legality.targetAllowed(state,b,target)).map(target=>target.id)})));
  }
  function estatePokemon(state,playerId) { return reassignmentPokemon(state,playerId); }
  function pokemonLabel(p,roster=[]) {
    const name=p.nickname ? `${p.nickname} (${p.name})` : p.name;
    const copies=roster.filter(other=>other.name===p.name && other.nickname===p.nickname && !['Released','Removed'].includes(other.status));
    return name+(copies.length>1 ? ` · Copy ${copies.findIndex(other=>other.id===p.id)+1}` : '');
  }
  function fusionPokemon(state,playerId) { return reassignmentPokemon(state,playerId).filter(p=>!p.fusionHistory && !(p.effectBuffs || []).some(b=>b.type==='fusion')); }
  return {assetValue,repoOptions,swapOptions,reassignmentPokemon,reassignmentOptions,estatePokemon,fusionPokemon,pokemonLabel};
});
