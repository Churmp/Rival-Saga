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
  function theftOptions(state, playerId, price) {
    const result = [], options = {series:state.series,gym:Number(state.gym)};
    for (const owner of state.players || []) {
      if (owner.id === playerId || effects.opposingPlayerEffectReason(state,playerId,owner.id) || effects.playerHasStickyHold(state,owner.id)) continue;
      const copiesByName=new Map();
      for (const item of owner.inventory || []) {
        const group=copiesByName.get(item.name)||{count:0,ordinals:new Map()};
        group.count++;if(!group.ordinals.has(item))group.ordinals.set(item,group.count);copiesByName.set(item.name,group);
      }
      for (const item of owner.inventory || []) {
        if (!item.id || item.reserved || item.consumed || ['destroyed','consumed','removed'].includes(item.status)) continue;
        const storage = typeof module === 'object' && module.exports ? require('./class-cold-storage-protection') : globalThis.SagaColdStorageProtection;
        if (storage?.blocks(state,item,'tokenSteal')) continue;
        const stealCategory = { TOKEN: 'tokenSteal', TM: 'tmSteal', ITEM: 'itemSteal' }[String(item.type || '').toUpperCase()];
        if (stealCategory && effects.playerHasActiveSafeguard(state,owner.id,stealCategory,options)) continue;
        const quote = price(item,owner);
        if (!quote) continue;
        const copies = copiesByName.get(item.name);
        result.push({ownerId:owner.id,ownerName:owner.name,inventoryId:item.id,name:item.name+(copies.count>1 ? ` · Copy ${copies.ordinals.get(item)}` : ''),type:item.type,...quote});
      }
    }
    return result;
  }
  function repoOptions(state, playerId) {
    return theftOptions(state,playerId,item=>{
      const listedValue=assetValue(item);
      return listedValue===null ? null : {listedValue,cost:(typeof module==='object'&&module.exports?require('./cash-income'):globalThis.SagaCashIncome).roundCost(listedValue*0.25)};
    });
  }
  // The visit trigger supplies eligible rivals. Never infer co-visitation from inventory.
  function stickUpOptions(state,playerId,rivals) {
    const counts=new Map();
    for(const p of state.players||[])for(const item of p.inventory||[])counts.set(item.id,(counts.get(item.id)||0)+1);
    return theftOptions(state,playerId,(item,owner)=>{
      if(!rivals.has(owner.id)||counts.get(item.id)!==1||item.rental)return null;
      const type=String(item.type||'').toUpperCase();
      if(type==='TM')return {cost:2000};
      if(type!=='ITEM'||[item.catalogId,item.name].some(v=>key(v)==='masterball'))return null;
      return {cost:3000};
    });
  }
  function swapOptions(state, playerId, own) {
    const perks=typeof module==='object'&&module.exports?require('./perk-runtime'):globalThis.SagaPerkRuntime;
    const records=state.pokemonRecords||[], owners=new Map((state.players||[]).map(owner=>[owner.id,owner]));
    const label=pokemonLabelsByTrainer(records);
    return records.filter(p => (own ? p.trainerId === playerId&&!perks.linkedAssignment(state,p.id) : p.trainerId !== playerId) && !effects.safeHavenProtects(state,p.id,playerId)
      && owners.has(p.trainerId)
      && (p.rosterType || 'Active') === 'Active' && !['Released','Removed'].includes(p.status) && !p.rental && !p.paintedCopy
      && !p.reserved && !p.teamLocked && !p.breederStatus?.status && !p.dragonDenStatus?.status && !p.silphCoStatus?.status)
      .map(p => ({id:p.id,name:label(p),level:p.level,ownerId:p.trainerId,ownerName:owners.get(p.trainerId)?.name}));
  }
  function reassignmentPokemon(state, playerId) {
    return (state.pokemonRecords || []).filter(p=>p.trainerId === playerId && !['Released','Removed'].includes(p.status)
      && !p.rental && !p.reserved && !p.teamLocked && !p.breederStatus?.status && !p.dragonDenStatus?.status && !p.silphCoStatus?.status);
  }
  function reassignmentOptions(state, playerId, {allowEncounterBall = false,allowTypePackage = false} = {}) {
    const legality = typeof module === 'object' && module.exports ? require('./reassignment-legality.js') : globalThis.SagaReassignmentLegality;
    const roster=reassignmentPokemon(state,playerId);
    return roster.flatMap(p=>(p.effectBuffs || []).filter(b=>b.id
      && ((['levelBonus','badgeReduction'].includes(b.type) && Number.isFinite(b.amount) && b.amount > 0) || legality.frontierOffer(b) || (allowEncounterBall && legality.encounterBallGrant(b)) || (allowTypePackage && legality.typePackageGrant(b)))
      && b.duration === 'permanent' && (!b.status || b.status === 'active')
      && !b.identityBound && !b.nontransferable && !b.nonTransferable && b.transferable !== false && b.reassignable !== false
      && !b.sourceStatusId && !b.targetPokemonId && (!b.pokemonRecordId || (b.type === 'moveGrant' || allowTypePackage && legality.typePackageGrant(b)) && b.pokemonRecordId === p.id) && !b.rosterInstanceId
      && !b.expiresAt && !b.durationGyms && !b.eligibility && !b.constraints)
      .map(b=>({pokemonId:p.id,pokemonName:p.name,buffId:b.id,label:b.label || `${b.type}: ${b.amount}`,type:b.type,amount:b.amount,
        targetIds:roster.filter(target=>target.id !== p.id && legality.targetAllowed(state,b,target,{allowEncounterBall,allowTypePackage})).map(target=>target.id)})));
  }
  function estatePokemon(state,playerId) { return reassignmentPokemon(state,playerId).filter(p=>!p.paintedCopy); }
  function pokemonLabel(p,roster=[]) {
    const name=p.nickname ? `${p.nickname} (${p.name})` : p.name;
    const copies=roster.filter(other=>other.name===p.name && other.nickname===p.nickname && !['Released','Removed'].includes(other.status));
    return name+(copies.length>1 ? ` · Copy ${copies.findIndex(other=>other.id===p.id)+1}` : '');
  }
  // Scoped to one render/option calculation. Keep exact nickname and species
  // equality and original copy order, including released-record exclusions.
  function pokemonLabelIndex(roster=[]) {
    const species=new Map();
    for(const p of roster) {
      if(['Released','Removed'].includes(p.status))continue;
      let names=species.get(p.name);if(!names)species.set(p.name,names=new Map());
      let group=names.get(p.nickname);if(!group)names.set(p.nickname,group={count:0,ordinals:new Map()});
      group.count++;if(!group.ordinals.has(p.id))group.ordinals.set(p.id,group.count);
    }
    return p=>{
      const name=p.nickname ? `${p.nickname} (${p.name})` : p.name;
      const group=species.get(p.name)?.get(p.nickname);
      return name+(group?.count>1 ? ` · Copy ${group.ordinals.get(p.id)||0}` : '');
    };
  }
  function pokemonLabelsByTrainer(roster=[]) {
    const owners=new Map();
    for(const p of roster) {
      if(!owners.has(p.trainerId))owners.set(p.trainerId,[]);
      owners.get(p.trainerId).push(p);
    }
    for(const [id,records] of owners)owners.set(id,pokemonLabelIndex(records));
    return p=>owners.get(p.trainerId)?.(p) ?? pokemonLabel(p);
  }
  function fusionPokemon(state,playerId) {
    return reassignmentPokemon(state,playerId).filter(p=>(p.rosterType||'Active')==='Active' &&
      !p.paintedCopy && !p.classLease && !p.fusionHistory && !(p.effectBuffs || []).some(b=>b.type==='fusion'));
  }
  return {assetValue,repoOptions,stickUpOptions,swapOptions,reassignmentPokemon,reassignmentOptions,estatePokemon,fusionPokemon,pokemonLabel,pokemonLabelIndex,pokemonLabelsByTrainer};
});
