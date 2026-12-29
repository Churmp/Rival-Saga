'use strict';
module.exports=function(secondary=false){
 const g=require('./paralysis-bounty-fixture')(secondary),s=g.state;
 s.players[0].trainerClass=secondary?'Sage':'Firebreather';s.classStateByPlayerId.a.className=s.players[0].trainerClass;
 if(secondary)s.doubleMajor.byPlayerId.a.className='Firebreather';
 s.pokemonRecords.find(p=>p.id==='bug').name='Meganium';s.pokemonRecords.find(p=>p.id==='ground').name='Bayleef';s.pokemonRecords.find(p=>p.id==='rival').name='Meganium';
 for(const b of s.battleRecords)for(const side of [1,2])for(const p of b[`player${side}Pokemon`])p.pokemonName=s.pokemonRecords.find(r=>r.id===p.pokemonId).name;
 return g;
};
