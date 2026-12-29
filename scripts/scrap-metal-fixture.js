'use strict';
module.exports = function prepare(game,curse=true) {
  const s=game.state, teams=s.battleTeams['Kanto:G3'];
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Mechanic';
  game.serverLockedTeams={'Kanto:G3':s.players.map(p=>p.id)};
  for(const [id,name] of [['n-1','Steelix'],['a-1','Magneton'],['a-2','Magneton']]){
    const mon=s.pokemonRecords.find(p=>p.id===id);
    mon.name=mon.currentSpecies=mon.acquiredSpecies=name;
    const slot=teams[mon.trainerId].lockedSlots.find(r=>r.pokemonRecordId===id);
    slot.selectedBattleSpecies=slot.committedSpeciesAtLock=slot.pokemonName=name;
    for(const b of s.battleRecords)for(const p of [...b.player1Pokemon,...b.player2Pokemon])if(p.pokemonId===id)p.pokemonName=name;
  }
  teams.aroma.lockedSlots[0].setSnapshot.item='Iron Ball';
  if(curse){
    const result=require('../token-control-effects').resolveStandardCurse(s,
      {tokenId:'iron-ball-curse',actorPlayerId:'third',targetPokemonId:'a-1',sourceEffectId:'iron'},
      {state:s,series:s.series,gym:s.gym,phase:'battle',seriesOrder:s.seriesOrder,now:'2026-12-16T12:00:00Z'});
    if(result.result!=='resolved')throw Error(result.reason);
  }
  require('../class-feed-flame-evidence').capture(game,'battle');
  s.lingeringStatuses=s.lingeringStatuses.filter(r=>r.type!=='curse-iron-ball');
  return game;
};
