'use strict';
const history=require('./completed-battle-targets');
const effects=require('./token-control-effects');
const identity=require('./pokemon-identity');
const forms=require('./team-form-rules');
const catalog=require('./pokemon-build-data');
const equal=require('node:util').isDeepStrictEqual;

function context(game,playerId,copySource) {
  const state=game.state,fail=reason=>({ok:false,reason});
  const players=(state.players||[]).filter(p=>p.id===playerId);
  const classSource=copySource||require('./class-ability-source').forAbility(state,playerId,'bug-catcher.metamorphosis',effects);
  if(players.length!==1||!classSource)return fail('Metamorphosis requires an active Bug Catcher Class.');
  if(require('./provisional-declaration-runtime').phaseFor(state)!=='battle-results')return fail('Metamorphosis is available at the end of the Battle Phase.');
  if((state.metamorphosisUses||[]).some(use=>use.playerId===playerId&&use.series===state.series&&Number(use.gym)===Number(state.gym)))return fail('Metamorphosis has already been decided this Gym.');
  const source=game.latestCompletedBattleTargets;
  if(!source||source.series!==state.series||Number(source.gym)!==Number(state.gym))return fail('The current Gym’s completed Battle source is unavailable.');
  const candidate=history.completionCandidate(game,state.series,state.gym);
  if(!candidate.ok||!equal(candidate.source,source))return fail('The completed Battle history changed or is incomplete.');
  const brought=new Set();
  for(const record of state.battleRecords.filter(row=>source.battleRecordIds.includes(row.id))) {
    for(const side of [1,2])if(record[`player${side}Id`]===playerId) {
      for(const entry of record[`player${side}Pokemon`]||[])brought.add(entry.pokemonId);
    }
  }
  const pokemonIds=history.eligibleRecords(state,source).filter(p=>p.trainerId===playerId&&brought.has(p.id)
    &&!p.rental&&!p.silphCoStatus?.status
    &&catalog.pokemon[identity.teambuilderDataKey(forms.committedSpecies(p))]?.types?.includes('Bug')).map(p=>p.id);
  return {ok:true,playerId,sourceId:history.sourceId(source),pokemonIds,classInstanceId:classSource.instanceId};
}
function replacements(state) {
  const ceiling=forms.tierName(forms.tierIndex(forms.gymNaturalTier(state))+1);
  const tierMap=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
  const choices=Object.values(tierMap).filter(row=>{
    const species=catalog.pokemon[identity.teambuilderDataKey(row.displayName)];
    return species?.types?.includes('Bug')&&!require('./pokemon-form-identity').isBattleOnly(row.displayName)
      &&forms.tierIndex(row.balanceTierLabel)>=0&&forms.tierIndex(row.balanceTierLabel)<=forms.tierIndex(ceiling)
      &&!['Banned','Re-banned'].includes(require('./team-rule-context').globalRule(state,row.displayName,identity,state.seriesOrder||['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'])?.status);
  }).sort((a,b)=>a.displayName.localeCompare(b.displayName));
  return {ceiling,choices};
}
function view(game,playerId,copySource) {
  const current=context(game,playerId,copySource);
  if(!current.ok||!current.pokemonIds.length)return null;
  const pool=replacements(game.state);
  return {...current,ceiling:pool.ceiling,choices:pool.choices.map(row=>({species:row.displayName,tier:row.balanceTierLabel})),
    paydayCost:require('./payday-costs').quote(game.state,{payerId:playerId}).reduce((sum,row)=>sum+row.amount,0)};
}
module.exports={context,replacements,view};
