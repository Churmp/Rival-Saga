'use strict';
const data=require('./pokemon-build-data.js');
const identity=require('./pokemon-identity.js');
const roster=require('./team-rule-context.js');
const accessRules=require('./server-team-rules.js');
const key=identity.teambuilderDataKey;
const unique=names=>[...new Set(names.filter(name=>typeof name==='string' && name))];

function legacyCustomAbility(donor) {
  if(typeof donor.customAbility!=='string')return '';
  const abilityKey=key(donor.customAbility);
  const ability=data.abilities[identity.abilityDataKey(donor.customAbility)]?.name;
  if(!ability)return '';
  // Structured grants own their lifetime even when an old save also has a display value.
  const grants=[...(donor.effectBuffs || []),...(donor.moveAccessGrants || [])];
  return grants.some(g=>g.abilityName && key(g.abilityName)===abilityKey)?'':ability;
}

function capture(state,donor,species,now) {
  const instant=Number.isFinite(Date.parse(now))?Date.parse(now):Date.now();
  const active=(donor.effectBuffs || []).filter(b=>roster.grantIsActive(state,b,instant));
  const inherited=active.find(b=>b.type==='inheritance');
  const runtime=accessRules.createAccess(state,instant);
  // Read-only projection. Winner choice previews can inspect several donors.
  const rawDonor={...donor,effectBuffs:[]};
  const identityState={...state,pokemonRecords:state.pokemonRecords.map(p=>p.id===donor.id?rawDonor:p)};
  // Read legacy labels independently of structured grants so temporary access
  // never gets flattened into the permanent species catalogue.
  identityState.lingeringStatuses=[];
  const rawRuntime=accessRules.createAccess(identityState,instant);
  // Display-label mirrors must not turn a structured temporary/removed grant
  // into a second, permanent grant. Its structured record owns the lifetime.
  const structured=[...(donor.effectBuffs || []),...(donor.moveAccessGrants || [])];
  const structuredMoves=new Set(structured.flatMap(g=>[...(g.moveNames || []),...(g.moves || []),g.moveName,g.move]).filter(n=>typeof n==='string').map(key));
  const structuredAbilities=new Set(structured.map(g=>g.abilityName).filter(Boolean).map(key));
  const moveNames=unique(inherited ? inherited.moveNames || [] : [
    ...(species.levelUpMoves || []),...(species.tmMoves || []),
    ...rawRuntime.buffMoveOptionsForPokemon(rawDonor).map(m=>m.name).filter(name=>!structuredMoves.has(key(name))),
    ...(donor.customMoves || []).filter(name=>data.moves[key(name)] && !structuredMoves.has(key(name)))
  ]);
  const abilityNames=unique(inherited ? inherited.abilityNames || [] : [
    ...(species.abilities || []),...(species.hiddenAbilities || []),
    ...rawRuntime.teambuilderGrantedAbilityOptionsForPokemon(rawDonor).filter(name=>!structuredAbilities.has(key(name))),
    legacyCustomAbility(donor)
  ]);
  const addedAccess=structuredClone(inherited?.addedAccess || []);
  for(const fusion of active.filter(b=>b.type==='fusion')) {
    addedAccess.push({duration:'permanent',status:'active',sourceDonorId:donor.id,moveNames:structuredClone(fusion.moveNames || []),abilityNames:structuredClone(fusion.abilityNames || [])});
    addedAccess.push(...structuredClone(fusion.addedAccess || []));
  }
  const player=state.players.find(p=>p.id===donor.trainerId);
  const exactGrant=g=>[g.pokemonRecordId,g.pokemonId,...(g.pokemonRecordIds || []),...(g.pokemonIds || [])].includes(donor.id)
    && runtime.teambuilderMoveGrantTargetsPokemon(g,donor);
  const external=[...(player.moveAccessGrants || []),...(state.teambuilder?.moveAccessGrantsByPlayerId?.[player.id] || []),
    ...(state.perkSystem?.moveAccessGrantsByPlayerId?.[player.id] || []),...(state.classStateByPlayerId?.[player.id]?.moveAccessGrants || [])].filter(exactGrant);
  for(const grant of [...active.filter(b=>['moveGrant','abilityGrant'].includes(b.type)),...(donor.moveAccessGrants || []),...external]) {
    if(!roster.grantIsActive(state,grant,instant))continue;
    let moves=unique([...(grant.moveNames || []),...(grant.moves || []),grant.moveName,grant.move]);
    const mode=String(grant.mode || grant.grantMode || 'specific-moves').toLowerCase();
    if(['compatible-movepool','full-compatible-movepool','entire-moveset'].includes(mode))moves=species.tmMoves || [];
    if(['all-moves','any-move'].includes(mode))moves=Object.values(data.moves).map(m=>m.name);
    const abilities=grant.abilityName?[grant.abilityName]:[];
    moves=moves.filter(name=>data.moves[key(name)]);
    const knownAbilities=abilities.filter(name=>data.abilities[identity.abilityDataKey(name)]);
    if(!moves.length && !knownAbilities.length)continue;
    const lifetime=Object.fromEntries(['id','duration','series','gym','expiresAt','usesRemaining','active','status','durationGyms','sourceStatusId','sourceEffectId','sourceName'].filter(k=>grant[k]!==undefined).map(k=>[k,structuredClone(grant[k])]));
    const sourceStatus=grant.sourceStatusId && (state.lingeringStatuses || []).find(s=>s.id===grant.sourceStatusId);
    addedAccess.push({...lifetime,sourceDonorId:donor.id,moveNames:unique(moves),abilityNames:unique(knownAbilities),...(sourceStatus?{sourceStatus:structuredClone(sourceStatus)}:{})});
  }
  return {moveNames,abilityNames,addedAccess};
}
function currentGrants(pokemon) {
  return (pokemon.effectBuffs || []).filter(b=>b.type==='inheritance' && !['removed','expired','replaced'].includes(b.status));
}
function replaceCurrent(pokemon, effectId, now) {
  const previous=currentGrants(pokemon);
  for(const buff of previous) Object.assign(buff,{status:'replaced',replacedAt:now,replacedByEffectId:effectId});
}
module.exports={capture,currentGrants,replaceCurrent,legacyCustomAbility};
