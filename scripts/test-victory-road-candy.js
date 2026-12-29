'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),C=require('../victory-road-candy'),R=require('../victory-road-rewards'),W=require('../post-roll-window');
function fixture(){
 const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',name:'A',siteUserId:'alice',inventory:[]}],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'r',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
 const L=require('../victory-road-ledger'),draws=[0,.99],a=L.start(g,{playerId:'a',requestId:'start',expectedVersion:1},{now:'now',random:()=>draws.shift()});g.victoryRoad=a.ledger;
 g.victoryRoad=L.select(g,{playerId:'a',rollId:a.roll.id,requestId:'slice',expectedVersion:1},{now:'now',eligibility:()=>true,random:()=>.7}).ledger;return g;
}
test('Candy Jar draws ten with exact probability boundaries',()=>{
 const values=[0,.449999,.45,.899999,.9,.999999,0,.45,.9,0];
 assert.deepEqual(C.draw(()=>values.shift()),['rare-candy','rare-candy','common-candy','common-candy','inverse-candy','inverse-candy','rare-candy','common-candy','inverse-candy','rare-candy']);
});
for(const [candy,roll] of [['inverse-candy',.95],['rare-candy',.2]])test('Candy Jar '+candy+' batch survives reload, correction and reclaim without a Tax Collector charge',()=>{
 let g=fixture();const id=g.victoryRoad.rolls[0].id,c={playerId:'a',rollId:id,expectedVersion:1,requestId:'draw',command:'draw-candies'};
 const tax=require('../perk-tax-collector');
 g.state.players[0].balance=200;g.state.players.push({id:'b',balance:1000,inventory:[],perks:['Tax Collector']});
 tax.open(g.state);tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 assert.equal(R.execute(g,'stranger',c,'now').ok,false);
 assert.equal(R.execute(g,'alice',{...c,command:'claim'},'now').ok,false);
 const drawn=R.execute(g,'alice',c,'now');assert.equal(drawn.ok,true,drawn.reason);g=JSON.parse(JSON.stringify(drawn.game));
 assert.equal(g.state.players[0].inventory.length,0);assert.equal(R.execute(g,'alice',c,'later').duplicate,true);
 const ref={kind:'victory-road',rollId:id,stage:'candy'},opened=W.open(g,ref),wid=opened.window.id;g=W.begin(opened.game,wid,'a','effect-1').game;
 const before=[...g.victoryRoad.rolls[0].candyBatch];g=W.finish(g,wid,'effect-1','negated').game;assert.deepEqual(g.victoryRoad.rolls[0].candyBatch,before);
 g=W.begin(g,wid,'a','effect-2').game;assert.equal(R.execute(g,'alice',{...c,command:'claim',requestId:'early'},'now').ok,false);
 g=W.finish(g,wid,'effect-2','resolved',{random:()=>roll}).game;assert.deepEqual(g.victoryRoad.rolls[0].candyBatch,Array(10).fill(candy));
 const accepted=require('../victory-road-roll-commands').execute(g,'host',{...c,command:'accept-spin',spinStage:'candy',requestId:'accept'},'later');assert.equal(accepted.ok,true,accepted.reason);g=accepted.game;
 const claim={...c,command:'claim',requestId:'claim'},awarded=R.execute(g,'alice',claim,'later');assert.equal(awarded.ok,true,awarded.reason);g=awarded.game;
 assert.equal(g.state.players[0].inventory.length,10);assert.equal(new Set(g.state.players[0].inventory.map(i=>i.id)).size,10);assert.equal(R.execute(g,'alice',claim,'later').duplicate,true);
 const undo={...c,command:'undo-reward',requestId:'undo'},changed=structuredClone(g);changed.state.players[0].inventory.pop();assert.equal(R.execute(changed,'host',undo,'later').ok,false);
 const reversed=R.execute(g,'host',undo,'later');assert.equal(reversed.ok,true,reversed.reason);assert.deepEqual(reversed.game.victoryRoad.rolls[0].candyBatch,Array(10).fill(candy));
 const reclaim=R.execute(reversed.game,'alice',{...claim,requestId:'reclaim'},'later');assert.equal(reclaim.ok,true,reclaim.reason);assert.deepEqual(reclaim.game.state.players[0].inventory.map(i=>i.id),g.state.players[0].inventory.map(i=>i.id));
 for(const stage of [drawn,accepted,awarded,reversed,reclaim]){
   assert.deepEqual(tax.current(stage.game.state).charges,[]);assert.deepEqual(stage.game.state.players.map(p=>p.balance),[200,1000]);
 }
});

test('Drag Under Candy Jar rerolls the batch and retains its replacement after host undo',async()=>{
 const g=fixture(),r=R.execute(g,'alice',{playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:1,requestId:'draw',command:'draw-candies'},'now');
 assert.ok(r.ok,r.reason);await require('./drag-under-reward-fixture')(r.game,'candy');
});

test('House Odds Candy Jar rerolls the batch and retains its replacement after host undo',()=>{
 const g=fixture(),r=R.execute(g,'alice',{playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:1,requestId:'draw',command:'draw-candies'},'now');
 assert.ok(r.ok,r.reason);require('./house-odds-fixture')(r.game);
});
