'use strict';
const assert=require('node:assert/strict');
const fixture=require('./fighting-draw-roulette-fixture').fixture;
function open(game){
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'roster'),.99];
 let r=L.start(game,{playerId:'a',expectedVersion:game.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);game={...game,victoryRoad:r.ledger};const id=r.roll.id;
 r=L.select(game,{playerId:'a',rollId:id,expectedVersion:game.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'musical-chairs')});assert.equal(r.ok,true,r.reason);game={...game,victoryRoad:r.ledger};
 const user=game.state.players.find(p=>p.id==='a').siteUserId;
 r=require('../victory-road-roll-commands').execute(game,user,{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:game.version,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,user,{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:['a0','b0','c0'].map(pokemonId=>({pokemonId}))},'now');assert.equal(r.ok,true,r.reason);return r.game;
}
module.exports={fixture,open};
