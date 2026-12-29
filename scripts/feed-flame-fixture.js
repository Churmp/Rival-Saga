'use strict';
module.exports=function(secondary=false){
 const g=require('./burn-payout-fixture')(secondary),s=g.state;
 s.pokemonRecords.find(p=>p.id==='bug').name='Charmander';s.pokemonRecords.find(p=>p.id==='ground').name='Machop';
 s.battleTeams={'Kanto:G3':{}};g.serverLockedTeams={'Kanto:G3':s.players.map(p=>p.id)};
 for(const player of s.players)s.battleTeams['Kanto:G3'][player.id]={locked:true,lockedSlots:s.pokemonRecords.filter(p=>p.trainerId===player.id)
   .map(p=>({pokemonRecordId:p.id,selectedBattleSpecies:p.name,setSnapshot:{item:'Flame Orb'}}))};
 for(const p of s.pokemonRecords){const r=require('../token-control-effects').resolveStandardCurse(s,{tokenId:'flame-curse',actorPlayerId:'a',targetPokemonId:p.id,sourceEffectId:'flame:'+p.id},{state:s,series:s.series,gym:s.gym,phase:'battle',seriesOrder:s.seriesOrder});if(r.result!=='resolved')throw Error(r.reason);}
 require('../class-feed-flame-evidence').capture(g,'2026-12-12T18:00:00Z');
 // Burn Payout has already been settled in this independent reward fixture.
 s.burnPayoutReports=[{id:'burn-complete',playerId:'a',series:s.series,gym:s.gym,status:'confirmed',targets:[]}];
 return g;
};
