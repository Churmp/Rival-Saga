'use strict';
const assert=require('node:assert/strict');
function fixture({secondary=false,gate='roster',protection=''}={}){
 const g=require('./fighting-draw-roster-fixture').fixture({secondary,protection}),s=g.state;
 s.pokemonRecords.find(p=>p.id==='a0').name='Tyrogue';
 for(const id of ['b','c'])if(!(id==='b'&&protection==='presence')){
  const p=s.players.find(p=>p.id===id);p.trainerClass='Blackbelt';p.trainerClassInstanceId='blackbelt-'+id;s.classStateByPlayerId[id]={className:'Blackbelt',instanceId:p.trainerClassInstanceId};
 }
 s.gymResults[0].placements[0].rank=gate==='chaos'?4:3;require('../team-rule-context').syncOwnershipLists(s);return g;
}
function open(game,gate='roster'){
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),rank=gate==='chaos'?4:3;
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(rank),gate),.99];
 let r=L.start(game,{playerId:'a',expectedVersion:game.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);game={...game,victoryRoad:r.ledger};const id=r.roll.id;
 r=L.select(game,{playerId:'a',rollId:id,expectedVersion:game.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool(gate,rank),'roster-roulette')});assert.equal(r.ok,true,r.reason);game={...game,victoryRoad:r.ledger};
 const user=game.state.players.find(p=>p.id==='a').siteUserId;
 r=require('../victory-road-roll-commands').execute(game,user,{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:game.version,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,user,{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:[]},'now');assert.equal(r.ok,true,r.reason);return r.game;
}
module.exports={fixture,open};
