'use strict';
const equal=require('node:util').isDeepStrictEqual;
const effects=require('./token-control-effects');
const history=require('./completed-battle-targets');
const kind='feed-flame-equipment';

// Private historical evidence captured beside Revenge equipment. Never rebuild
// it from end-of-Gym statuses: the Curse may already have expired by then.
function capture(game,now){
  const s=game.state,gymId=s.series+':G'+Number(s.gym);
  const context={state:s,series:s.series,gym:Number(s.gym),phase:'battle',seriesOrder:s.seriesOrder};
  const active=effects.activeStatuses(s,context);
  const iron=active.filter(r=>r.type==='curse-iron-ball');
  const statuses=active.filter(r=>r.type==='curse-flame-orb');
  const records=[];
  for(const [playerId,team] of Object.entries(s.battleTeams?.[gymId]||{})){
    if(!team.locked||!game.serverLockedTeams?.[gymId]?.includes(playerId))continue;
    for(const slot of team.lockedSlots||[]){
      if(!slot.pokemonRecordId)continue;
      const pokemon=require('./team-rule-context').findPokemon(s,slot.pokemonRecordId);
      if(!pokemon||pokemon.trainerId!==playerId)continue;
      const species=slot.selectedBattleSpecies||slot.committedSpeciesAtLock||slot.pokemonName||pokemon.currentSpecies||pokemon.name;
      const dex=require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(species));
      if(!dex.exists)continue;
      const applied=String(slot.setSnapshot?.item||'').toLowerCase()==='flame orb'
        ?statuses.filter(status=>effects.statusAffectsPokemon(status,pokemon,context))
          .map(status=>({statusId:status.id,sourceEffectId:status.sourceEffectId||status.payload?.sourceEffectId||'',
            playerId:status.actorPlayerId||status.payload?.sourcePlayerId||status.sourcePlayerId||''}))
        :[];
      const sources=applied.filter(source=>source.statusId&&source.sourceEffectId&&s.players.some(p=>p.id===source.playerId));
      records.push({kind,id:JSON.stringify([kind,gymId,playerId,pokemon.id]),gymId,playerId,pokemonId:pokemon.id,
        ironBallCurse:iron.some(status=>effects.statusAffectsPokemon(status,pokemon,context)),
        species:dex.name,types:[...dex.types],sources,sourceUnknown:sources.length!==applied.length,capturedAt:now});
    }
  }
  // Replace the current capture atomically. A removed Party member must not
  // remain eligible after Parting Shot; its existing private inverse restores it.
  game.privateGameplayRecords=[...(game.privateGameplayRecords||[]).filter(r=>r.kind!==kind||r.gymId!==gymId),...records];
}

function completed(game,playerId){
  const s=game.state,candidate=history.completionCandidate(game,s.series,s.gym);
  if(!candidate.ok||!equal(candidate.source,game.latestCompletedBattleTargets))return null;
  const gymId=s.series+':G'+Number(s.gym),seen=new Set(),brought=[];
  const records=(game.privateGameplayRecords||[]).filter(r=>r.kind===kind&&r.gymId===gymId);
  for(const battle of (s.battleRecords||[]).filter(b=>candidate.source.battleRecordIds.includes(b.id))){
    for(const side of [1,2])for(const p of battle[`player${side}Pokemon`]||[]){
      const owner=battle[`player${side}Id`],key=JSON.stringify([owner,p.pokemonId]);
      if(seen.has(key))continue;
      seen.add(key);
      const matches=records.filter(r=>r.playerId===owner&&r.pokemonId===p.pokemonId);
      if(matches.length!==1||matches[0].sourceUnknown)return null;
      brought.push(matches[0]);
    }
  }
  const affected=[...new Set(brought.filter(r=>r.sources.some(source=>source.playerId===playerId)).map(r=>r.pokemonId))];
  const recipients=brought.filter(r=>r.playerId===playerId&&r.types.some(t=>['Fire','Fighting'].includes(t)));
  return {sourceId:history.sourceId(candidate.source),count:affected.length,affectedPokemonIds:affected,
    recipientPokemonIds:recipients.map(r=>r.pokemonId),
    thresholds:{level:affected.length>=1,eggMove:affected.length>=2,incinerate:affected.length>=5?2:affected.length>=3?1:0}};
}
module.exports={capture,completed};
