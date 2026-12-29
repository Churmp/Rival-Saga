(function(root,factory) {
  const server = typeof module === 'object' && module.exports;
  const api = factory(() => server ? {
    data:require('./pokemon-build-data.js'),policy:require('./encounter-customization-rules.js'),effects:require('./token-control-effects.js'),
    tiers:require('./pokemon-balance-tiers.js'),forms:require('./team-form-rules.js'),identity:require('./pokemon-identity.js'),
    offers:require('./frontier-training-data.js'),pools:require('./silph-data.js')
  } : {
    data:root.rivalSagaBuildData,policy:root.SagaEncounterCustomization,effects:root.rivalSagaControlTokenEffects,
    tiers:{definitions:root.RIVAL_SAGA_BALANCE_TIERS,rows:root.RIVAL_SAGA_BALANCE_TIER_ROWS},forms:root.SagaTeamFormRules,identity:root.SagaPokemonIdentity,
    offers:frontierTrainingOffers,pools:{moves:root.rivalSagaSilphCoMovePool,abilities:root.rivalSagaSilphCoAbilityPool}
  });
  if(server) module.exports=api; else root.SagaReassignmentLegality=api;
})(typeof globalThis !== 'undefined' ? globalThis : this,function(dependencies) {
  function frontierOffer(buff, allowTemporary = false) {
    const {offers}=dependencies();
    if(buff.sourceName !== 'Battle Frontier' || !['moveGrant','abilityGrant'].includes(buff.type)) return null;
    return offers.find(offer=>(allowTemporary || !offer.temporary) && offer.reward && (buff.sourceLabel === offer.name || String(buff.label || '').startsWith(offer.name+': '))) || null;
  }
  function encounterBallGrant(buff) {
    if(buff.sourceType !== 'token' || !buff.sourceEffectId || buff.sourceName !== buff.sourceLabel) return false;
    return (buff.sourceName === 'Beast Ball' && buff.type === 'moveGrant' && buff.mode === 'specific-moves' && buff.moveNames?.length === 1)
      || (buff.sourceName === 'Dream Ball' && buff.type === 'abilityGrant' && Boolean(buff.abilityName));
  }
  function typePackageGrant(buff) {
    return buff.sourceType==='type-package-training' && buff.sourceEffectId===buff.id && !!buff.classInstanceId &&
      (buff.type==='abilityGrant' && !!buff.abilityName || buff.type==='moveGrant' && buff.mode==='specific-moves' && buff.moveNames?.length===1);
  }
  function targetAllowed(state,buff,pokemon, {allowTemporary = false,allowEncounterBall = false,allowTypePackage = false} = {}) {
    if(allowTypePackage && typePackageGrant(buff))return true;
    if(['levelBonus','badgeReduction'].includes(buff.type))return true;
    const {data,policy,effects,tiers,forms,identity,pools}=dependencies();
    const offer=frontierOffer(buff,allowTemporary);
    const ball=allowEncounterBall && encounterBallGrant(buff);
    if((!offer && !ball) || !data || !identity) return false;
    const key=policy.key, name=pokemon.currentSpecies || pokemon.name;
    const species=data.pokemon[identity.normalizePokemonApiName(name)] || data.pokemon[key(name)];
    if(!species) return false;
    const map=forms.buildTierMap({...tiers,overrides:state.pokemonTierOverrides || {},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:v=>String(v)});
    const tier=key(pokemon.naturalTier || map[identity.getPokemonIndexKey(name)]?.balanceTier);
    const apex=['safari','safarielite','poke','pokeelite'].includes(tier);
    if(ball) {
      const kind=buff.type==='moveGrant'?'move':'ability', name=kind==='move'?buff.moveNames[0]:buff.abilityName;
      const catalog=kind==='move'?data.moves:data.abilities;
      return catalog[identity.teambuilderDataKey(name)]?.name === name && policy.allowed(kind,name,apex,effects.customizationLegality,state);
    }
    if(buff.type === 'abilityGrant') return ['ability','silph'].includes(offer.reward)
      && pools.abilities.some(n=>key(n)===key(buff.abilityName)) && policy.allowed('ability',buff.abilityName,apex,effects.customizationLegality,state);
    if(buff.mode !== 'specific-moves' || !Array.isArray(buff.moveNames) || !buff.moveNames.length) return false;
    return buff.moveNames.every(move=>{
      if(offer.reward==='tm') return (species.tmMoves || []).some(n=>key(n)===key(move));
      if(!['move','stab','silph'].includes(offer.reward) || !pools.moves.some(n=>key(n)===key(move)) || !policy.allowed('move',move,apex,effects.customizationLegality,state))return false;
      return offer.reward !== 'stab' || (species.types || []).includes(data.moves[key(move)]?.type);
    });
  }
  return {frontierOffer,encounterBallGrant,typePackageGrant,targetAllowed};
});
