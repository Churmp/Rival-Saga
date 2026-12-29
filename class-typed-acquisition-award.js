'use strict';
const typed=require('./class-typed-acquisition-pool');
const forms=require('./team-form-rules'),identity=require('./pokemon-identity');
function award(game,pokemon,{source,sourceKey,sourceId,now,random,type,ability,label,replayKey,pool}){
  const state=game.state;
  const choices=pool ?? typed.pool(state,pokemon.trainerId,type),signature=JSON.stringify(choices),key=JSON.stringify([state.series,state.gym,pokemon.trainerId,sourceKey]);
  const replay=game[replayKey]?.[key];
  if(replay&&replay.signature!==signature)throw Error(`Restore the original ${label} pool before replaying its saved result.`);
  if(!choices.length)throw Error(`No eligible ${label} species remain.`);
  const n=replay?0:random();if(!Number.isFinite(n)||n<0||n>=1)throw Error(`Invalid ${label} random result.`);
  const chosen=replay?choices.find(p=>p.id===replay.speciesId):choices[Math.floor(n*choices.length)];
  if(!chosen)throw Error(`The saved ${label} result is unavailable.`);
  const patch=grant(game,pokemon,{source,sourceId,now,ability,label,chosen,key});
  game[replayKey]={...(game[replayKey]||{}),[key]:{...replay,signature,speciesId:chosen.id}};
  return patch;
}
function grant(game,pokemon,{source,sourceId,now,ability,label,chosen,key}){
  const state=game.state;
  const bonus=require('./class-acquisition-pokemon').award(state,state.players.find(p=>p.id===pokemon.trainerId),{
    name:chosen.name,acquisitionId:ability+':'+sourceId,sourceEventId:sourceId,classInstanceId:source.instanceId,
    ability,label,now});
  const catalog=forms.createCatalog(require('./pokemon-build-data'),{key:identity.teambuilderDataKey,apiName:identity.normalizePokemonApiName,displayName:String});
  const battleTier=chosen.tier.toLowerCase().replaceAll(' ','-'),family=battleTier.replace(/-elite$/,'');
  Object.assign(bonus,{currentEvolutionStage:catalog.teambuilderEvolutionStageIndex(bonus.name),evolutionLineId:catalog.teambuilderEvolutionLineId(bonus.name),
    seriesEvolutionLockSpeciesId:'',seriesEvolutionLockSpeciesName:'',seriesEvolutionLockSeriesId:'',seriesEvolutionLockCreatedAt:'',
    temporarySpeciesOverlay:null,facilityStatus:'',unavailableUntil:null,spriteUrl:'',chosenSpriteKey:identity.normalizePokemonApiName(bonus.name),sourceTier:family,acquisitionTier:family,
    routeEncounterMetadata:null,gameCornerMetadata:{tier:family,acquisitionFamily:family,battleTier,battleTierLabel:chosen.tier,displayName:bonus.name}});
  bonus.acquisitionMetadata.classSourceKind=source.kind;
  if(pokemon.id)bonus.acquisitionMetadata.triggerPokemonId=pokemon.id;
  bonus.acquisitionMetadata.rewardReplayId=require('node:crypto').createHash('sha256').update(key).digest('hex');
  state.pokemonRecords.push(bonus);
  state.moneyLedger=[...(state.moneyLedger||[])];
  const payments=require('./modifier-acquisition-rewards').awardRosterEntry(state,state.players.find(p=>p.id===pokemon.trainerId),bonus,bonus.acquisitionMetadata.acquisitionId,now);
  require('./team-rule-context').syncOwnershipLists(state,pokemon.trainerId);
  return {pokemon:structuredClone(bonus),payments,sourceKey:key};
}
module.exports={award,grant};
