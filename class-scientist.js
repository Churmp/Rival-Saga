'use strict';

const classes = require('./class-ability-source');
const parties = require('./perk-runtime');

const {isFusion} = require('./token-control-effects');
const labCost=3000;

function labUsed(game,playerId) {
  const {series,gym}=game.state;
  return (game.undoFoundation?.decisions||[]).some(d=>d.type==='undoScientistLab'&&d.status!=='undone'&&
    [d.playerId,d.takeover?.playerId].includes(playerId)&&d.series===series&&Number(d.gym)===Number(gym));
}

function labOptions(game,playerId,copy) {
  const state=game.state,source=copy||classes.forAbility(state,playerId,'scientist.fusion-lab');
  if(!source?.instanceId)return;
  const timing=require('./provisional-declaration-runtime');
  const context={playerId,serverLockedTeams:game.serverLockedTeams};
  if(!timing.ordinaryRootContext(state,context)||!timing.ordinaryControlTimingStatus(state,context).open)return;
  const player=state.players.find(p=>p.id===playerId);
  const used=labUsed(game,playerId);
  const candidates=require('./temporary-action-options').fusionPokemon(state,playerId);
  const shopping=timing.phaseFor(state)==='shop';
  const donors=candidates.length<2?[]:candidates.filter(p=>shopping||!require('./temporary-action-fusion').donorInTeam(game,p));
  const paydayCost=require('./payday-costs').quote(state,{payerId:playerId}).reduce((sum,row)=>sum+row.amount,0);
  return {playerId,instanceId:source.instanceId,cost:labCost,paydayCost,used,affordable:Number.isFinite(player.balance)&&player.balance>=labCost+paydayCost,
    hosts:candidates.map(p=>p.id),donors:donors.map(p=>p.id)};
}

function fieldResearch(state, playerId, archivedParty) {
  const source = classes.forAbility(state, playerId, 'scientist.field-research');
  if (!source) return [];
  if (!source.record) throw Error('Recover Scientist Class history before settling Field Research.');
  const brought = archivedParty?.(state.series, state.gym, playerId)
    ?? parties.registeredPartyIds(state, state.series, state.gym, playerId);
  if (!brought) throw Error('Restore the brought Battle Party before settling Field Research.');
  const pokemonIds = [...new Set(brought)].filter(id => {
    const pokemon = require('./team-rule-context').findPokemon(state,id);
    if (!pokemon) throw Error('Restore the exact brought Pokémon before settling Field Research.');
    return pokemon.trainerId === playerId && !pokemon.rental && isFusion(pokemon);
  });
  return pokemonIds.length ? [{name:'Field Research', amount:500 * pokemonIds.length,
    count:pokemonIds.length, pokemonIds, classInstanceId:source.instanceId}] : [];
}

function specimenPool(state,playerId){
  const identity=require('./pokemon-identity');
  const tiers=require('./team-form-rules').buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},
    key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
  return require('./random-acquisition-pool').filter(require('./class-partner-acquisition').options(),state,playerId)
    .map(p=>({...p,tier:tiers[p.id]?.balanceTierLabel||p.tier})).filter(p=>['Safari','Safari Elite'].includes(p.tier));
}
function procure(game,host,sourceKey,sourceId,now) {
  const state=game.state,source=classes.forAbility(state,host.trainerId,'scientist.specimen-procurement');
  if(!source || host.paintedCopy || host.fusionHistory?.visitId!==sourceId)return null;
  const pool=specimenPool(state,host.trainerId);
  if(pool.length>1&&require('./perk-lucky-break').availableForPlayer(state,host.trainerId)){
    const trigger={specimen:true,playerId:host.trainerId,pokemonId:host.id,sourceKey,sourceId,
      source:{kind:source.kind,instanceId:source.instanceId}};
    return {offer:require('./class-bonus-roll').advance(game,[trigger],now,[])};
  }
  return require('./class-typed-acquisition-award').award(game,host,{source,sourceKey,sourceId,now,pool,
    random:()=>require('node:crypto').randomInt(0x100000000)/0x100000000,
    ability:'specimen-procurement',label:'Specimen Procurement',replayKey:'scientistSpecimenReplay'});
}

function contingencyUses(state,playerId) {
  return (state.effectOperations||[]).filter(row=>row.series===state.series && Number(row.gym)===Number(state.gym)
    && (row.operationType==='contingencyProtocol' && row.targetPlayerId===playerId
      || row.operationType==='rescueShelter' && row.releaseSource?.kind==='contingency-protocol'
        && row.releaseSource.playerId===playerId));
}

function validateContingency(state,source,material) {
  const fusion=require('./team-rule-context').findPokemon(state,source.fusionId);
  const ability='scientist.contingency-protocol';
  const pending=source.copyMode&&state.interactionEvents?.find(e=>e.id===source.effectId&&e.status==='open')?.payload?.protocolPending;
  const copy=pending?.fusionId===source.fusionId&&pending?.copies?.find(c=>c.mode===source.copyMode);
  const held=source.copyMode?require('./class-actor-performances').pendingSource({state},copy,source.playerId,ability):
    classes.forAbility(state,source.playerId,ability);
  if(!held || !isFusion(fusion) || fusion.trainerId!==source.playerId
    || !material || material.trainerId!==source.playerId || isFusion(material))
    throw Error('Contingency Protocol requires an owned Fusion and a different owned non-Fusion sacrifice.');
  if(!source.effectId)throw Error('Contingency Protocol requires the original pending effect.');
  const uses=contingencyUses(state,source.playerId);
  if(uses.length>=2)throw Error('Both Contingency Protocol uses have been spent this Gym.');
  if(uses.some(row=>(row.releaseSource||row).effectId===source.effectId && (row.releaseSource||row).fusionId===fusion.id))
    throw Error('Contingency Protocol has already been decided for this Fusion and effect.');
}

module.exports = {isFusion, fieldResearch, specimenPool, procure, contingencyUses, validateContingency,labOptions,labUsed};
