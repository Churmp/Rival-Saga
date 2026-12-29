'use strict';
const assert=require('node:assert/strict'),F=require('./format-team-test-fixture'),teams=require('../player-team-commands');
const now='2026-12-11T22:00:00Z';
function fixture(count=3,secondary=false){
 let g=F.fixture();const p=g.state.players.find(p=>p.id==='b');
 Object.assign(p,{trainerClass:secondary?'Sage':'Firebreather',trainerClassInstanceId:'fire'});
 g.state.classStateByPlayerId={b:{className:p.trainerClass,instanceId:'fire'}};
 if(secondary)require('./double-major-test-fixture')(g.state,'b','Firebreather');
 if(count===3)g.state.pokemonRecords.find(p=>p.id==='b2').name='Torchic';
 if(count===0)for(const id of ['b1','b5'])g.state.pokemonRecords.find(p=>p.id===id).name='Squirtle';
 let r=teams.execute(g,'a',F.command(g,'a'),now);assert.equal(r.ok,true,r.error);g=r.game;
 r=require('../battle-preparation-commands').reveal(g,{userId:'host'},{command:'reveal-preview',gymId:'Kanto:G2',requestId:'preview',expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);g=r.game;
 for(const id of ['a','c']){r=teams.execute(g,id,F.command(g,id,'format-party',id==='a'?{pokemonIds:['a0','a1','a2','a3','a4','a5']}:{}),now);assert.equal(r.ok,true,r.error);g=r.game;}
 return g;
}
module.exports={fixture,command:F.command,now};
