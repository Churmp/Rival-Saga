'use strict';

const {fixture,gymKey}=require('./class-d-payout-fixture');
function researchGame(count=3,id='ruin-research'){
  const game=fixture(id),s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Ruin Maniac';
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Blackbelt';
  s.players[0].siteUserId='owner';
  game.members=[{userId:'host',role:'owner'},{userId:'owner',role:'player'}];
  for(const [i,slot] of s.battleTeams[gymKey].ninja.lockedSlots.entries()){
    const name=i<count?['Omastar','Squirtle','Onix'][i]:'Oddish';
    const p=s.pokemonRecords.find(p=>p.id===slot.pokemonRecordId);
    Object.assign(p,{name,currentSpecies:name,acquiredSpecies:name});
    Object.assign(slot,{pokemonName:name,selectedBattleSpecies:name,committedSpeciesAtLock:name});
    for(const b of s.battleRecords)for(const row of [...b.player1Pokemon,...b.player2Pokemon])if(row.pokemonId===p.id)row.pokemonName=name;
  }
  return game;
}
module.exports={researchGame};
