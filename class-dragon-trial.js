'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const history=require('./completed-battle-targets');
const timing=require('./provisional-declaration-runtime');
const classes=require('./class-ability-source');
const {lockedBattleSpecies,recordedKoCount}=require('./perk-runtime');

// Match each battle against the lineup that was locked for it, including
// outgoing members subsequently replaced through a confirmed substitution.
function qualifying(game,id,completion){
  const s=game.state,key=s.series+':G'+Number(s.gym);
  const team=s.battleTeams?.[key]?.[id];
  const swaps=require('./pre-battle-party-swap').confirmedSwaps(game,key).filter(row=>row.playerId===id);
  const totals=new Map();
  for(const battle of s.battleRecords){
    if(battle.undone||!completion.source.battleRecordIds.includes(battle.id))continue;
    const side=battle.player1Id===id?1:battle.player2Id===id?2:0;
    if(!side)continue;
    const locked=swaps.find(row=>row.priorBattleRecordIds.includes(battle.id))?.baseline||team;
    for(const entry of battle['player'+side+'Pokemon']){
      const slots=locked?.lockedSlots?.filter(row=>row.pokemonRecordId===entry.pokemonId);
      const name=locked?.locked&&slots?.length===1&&lockedBattleSpecies(slots[0]);
      const species=name&&require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(name));
      if(!species?.exists)throw Error('Restore the locked Battle forms before checking Dragon Trial.');
      if(!species.types.includes('Dragon'))continue;
      const previous=totals.get(entry.pokemonId)??0;
      totals.set(entry.pokemonId,recordedKoCount(entry.kos)?previous+Number(entry.kos):NaN);
    }
  }
  if(totals.size<2)return [];
  if([...totals.values()].some(Number.isNaN))throw Error('Record each Dragon’s KOs before ending the Gym.');
  const eligible=[...totals].filter(([,kos])=>kos>=4);
  return eligible.length>=2?eligible:[];
}

function awards(game,previous){
  const s=game.state;
  if(!previous||previous.series!==s.series||previous.gym!==s.gym||timing.phaseFor(s)!=='shop'||
    timing.phaseStateRecord(previous)?.flowState==='endGym'||timing.phaseStateRecord(s)?.flowState!=='endGym')return [];
  const sources=previous.players.map(({id})=>({id,source:classes.forAbility(previous,id,'dragon-tamer.dragon-trial')}))
    .filter(row=>row.source?.record);
  if(!sources.length)return [];
  const completion=history.completionCandidate(game,s.series,s.gym);
  if(!completion.ok||!equal(completion.source,game.latestCompletedBattleTargets))
    throw Error('Dragon Trial requires verified Battle results.');
  const sourceId=history.sourceId(completion.source);
  return sources.flatMap(({id,source})=>qualifying(game,id,completion).map(([pokemonId,kos])=>({
    playerId:id,pokemonId,kos,sourceId,classInstanceId:source.instanceId,series:s.series,gym:s.gym,
    ...(source.roleId?{roleId:source.roleId,roleOrigin:source.record.actorRoles.current.origin}:{})
  })));
}
function settle(game,previous,patch,now){
  const s=game.state;
  const rewards=[];
  for(const {pokemonId,...row} of awards(game,previous)){
    const owned=s.pokemonRecords.filter(p=>p.id===pokemonId&&p.trainerId===row.playerId&&!['Released','Removed'].includes(p.status));
    if(owned.length>1)throw Error('Dragon Trial found duplicate roster identities.');
    const mon=owned[0];
    if(mon&&!mon.dragonTrials?.some(r=>r.sourceId===row.sourceId))
      rewards.push({mon,row:{...row,rewardStatus:'pending'}});
  }
  require('./class-starter-trial').recordAwards(s,rewards,patch,now,{field:'dragonTrials',label:'Dragon Trial',type:'dragon-trial'});
}
module.exports={awards,settle};
