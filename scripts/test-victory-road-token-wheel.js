'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),W=require('../victory-road-token-wheel'),L=require('../victory-road-ledger'),C=require('../victory-road-roll-commands'),R=require('../victory-road-rewards');
function fixture(){const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:1,players:[{id:'a',siteUserId:'alice',name:'A',balance:10000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]}],pokemonRecords:[],phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'r',key:'Kanto:G1',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};const values=[.45,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;assert.equal(start.roll.gateId,'token');return g;}
const cmd=(g,command,spinStage='gate',extra={})=>({command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,spinStage,requestId:command,expectedVersion:g.version,...extra});
function run(g,command,stage='gate',extra={}){const r=C.execute(g,'alice',cmd(g,command,stage,extra),'now');assert.equal(r.ok,true,r.reason);return r.game;}
test('An earlier wheel load survives a later server correction without unlocking client edits',()=>{
 const g=run(run(run(fixture(),'accept-spin'),'prepare-token-wheel'),'load-token-wheel');
 const decision={type:'undoRouteStart',status:'available'};
 g.undoFoundation={decisions:[decision]};
 const next=structuredClone(g.state);
 g.state.players[0].balance+=1500;
 g.state.moneyLedger=[{id:'later',sourceType:'infestation',playerId:'a',amount:1500}];
 assert.match(L.snapshotConflict(g,next),/Token wheel payments/);
 assert.match(L.snapshotConflict(g,next,{undoDecision:{...decision}}),/Token wheel payments/);
 assert.equal(L.snapshotConflict(g,next,{undoDecision:decision}),'');
 next.players[0].balance+=2500;
 assert.match(L.snapshotConflict(g,next,{undoDecision:decision}),/Token wheel payments/);
});
test('Token wheel composition, approved value weights, floors, uniqueness and unchanged Reroll slots',()=>{
 for(let rank=1;rank<=5;rank++){const pool=W.pool(rank);assert.ok(pool.length);assert.ok(pool.every(t=>t.price>=4000+rank*1000&&t.weight===(t.price/1000)**(rank-1)));const wheel=W.create(rank,()=>.1);assert.equal(wheel.slots.length,12);assert.equal(wheel.slots.filter(s=>s.kind==='normal').length,6);assert.equal(new Set(wheel.slots.slice(0,6).map(s=>s.tokenId)).size,Math.min(6,pool.length));assert.equal(new Set(wheel.slots.slice(6).map(s=>s.rewardId)).size,1);let roll={placement:rank,tokenWheel:wheel};const before=structuredClone(wheel.slots);roll=W.landing(roll,'slot-0');roll=W.landing(roll,'slot-1');assert.deepEqual(roll.tokenWheel.slots,before);const accepted=W.accept(roll,'now',()=>.5);assert.equal(accepted.tokenWheel.slots.length,12);assert.deepEqual(accepted.tokenWheel.slots.filter(s=>s.id!=='slot-1'),before.filter(s=>s.id!=='slot-1'));assert.throws(()=>W.accept(accepted,'now'));}
});
test('Token wheel authoritative preparation, paid Loads, retry, host refund and first-spin boundary',()=>{
 let g=run(fixture(),'accept-spin');g=run(g,'prepare-token-wheel');const before=structuredClone(g);assert.equal(C.execute(g,'stranger',cmd(g,'load-token-wheel'),'now').ok,false);g=run(g,'load-token-wheel');assert.equal(g.state.players[0].balance,7500);assert.equal(g.victoryRoad.rolls[0].tokenWheel.slots.filter(s=>s.kind==='normal').length,5);assert.equal(C.execute(g,'alice',cmd(before,'load-token-wheel'),'now').duplicate,true);const undo=cmd(g,'undo-token-load');assert.equal(C.execute(g,'alice',undo,'now').ok,false);const reversed=C.execute(g,'host',undo,'now');assert.equal(reversed.ok,true,reversed.reason);assert.equal(reversed.game.state.players[0].balance,10000);assert.deepEqual(reversed.game.victoryRoad.rolls[0].tokenWheel.slots,before.victoryRoad.rolls[0].tokenWheel.slots);assert.equal(C.execute(reversed.game,'host',undo,'now').duplicate,true);
 g=run(g,'load-token-wheel','gate',{requestId:'load2'});assert.equal(g.state.players[0].balance,5000);assert.equal(C.execute(g,'alice',cmd(g,'load-token-wheel','gate',{requestId:'load3'}),'now').ok,false);g=run(g,'draw-reward');assert.equal(C.execute(g,'alice',cmd(g,'load-token-wheel','gate',{requestId:'late'}),'now').ok,false);
 const coin=require('../trainer-coin-progress');
 assert.equal(coin.readSpendingProgress(g,'a').career.spending,5000);
 assert.equal(coin.readSpendingProgress(reversed.game,'a').career.spending,0);
});
test('Normal Token final acceptance, Referee Reroll, persistent grant and dependent exact-once undo',()=>{
 let g=run(run(fixture(),'accept-spin'),'prepare-token-wheel');g=run(g,'draw-reward');const roll=g.victoryRoad.rolls[0],slots=structuredClone(roll.tokenWheel.slots);g=run(g,'reroll-spin','slice',{tokenId:'rr'});g=require('./referee-response-fixture').passAll(g);g=require('../referee-auto-resolution').advance(g,g.state.interactionEvents[0].id).game;assert.deepEqual(g.victoryRoad.rolls[0].tokenWheel.slots,slots);assert.equal(g.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 // Select a deterministic normal landing through the same source adapter; no grant occurs before acceptance.
 const source=require('../post-roll-victory-road'),ref={kind:'victory-road',rollId:roll.id,stage:'slice'};source.replace(g,ref,source.read(g,ref),{result:'slot-0'});g.postRollWindows=[];
 const claim={command:'claim',playerId:'a',rollId:roll.id,requestId:'claim',expectedVersion:g.version};assert.equal(R.execute(g,'alice',claim,'now').ok,false);g=run(g,'accept-spin','slice',{requestId:'accept-reward'});const accepted=structuredClone(g.victoryRoad.rolls[0].tokenWheel);const result=R.execute(g,'alice',claim,'now');assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));assert.equal(g.state.players[0].inventory.filter(i=>i.catalogId===accepted.landing.tokenId).length,1);assert.equal(R.execute(g,'alice',claim,'now').duplicate,true);assert.deepEqual(g.victoryRoad.rolls[0].tokenWheel,accepted);
 const undo={command:'undo-reward',playerId:'a',rollId:roll.id,requestId:'undo',expectedVersion:g.version},changed=structuredClone(g);changed.state.players[0].inventory=[];assert.equal(R.execute(changed,'host',undo,'now').ok,false);const reversed=R.execute(g,'host',undo,'now');assert.equal(reversed.ok,true,reversed.reason);assert.equal(reversed.game.state.players[0].inventory.length,0);assert.equal(R.execute(reversed.game,'host',undo,'now').duplicate,true);
});

test('Token Vault requires revealing offers before claiming; repeated Rerolls and replay keep the same twelve spaces',()=>{
 let g=run(run(fixture(),'accept-spin'),'prepare-token-wheel');g.victoryRoad.rolls[0].tokenWheel=W.create(1,()=>.7);g=run(g,'draw-reward');const ref={kind:'victory-road',rollId:g.victoryRoad.rolls[0].id,stage:'slice'},source=require('../post-roll-victory-road'),slots=structuredClone(g.victoryRoad.rolls[0].tokenWheel.slots);
 for(const id of ['slot-0','slot-6','slot-6','slot-2','slot-6']){source.replace(g,ref,source.read(g,ref),{result:id});assert.deepEqual(g.victoryRoad.rolls[0].tokenWheel.slots,slots);assert.equal(g.victoryRoad.rolls[0].tokenWheel.landing.id,id);}
 g.postRollWindows=[];g=run(g,'accept-spin','slice',{requestId:'accept-special'});assert.equal(g.victoryRoad.rolls[0].rewardStatus,'pending');assert.equal(g.victoryRoad.rolls[0].tokenWheel.slots[6].kind,'normal');assert.equal(R.execute(g,'alice',{command:'claim',playerId:'a',rollId:ref.rollId,requestId:'claim',expectedVersion:g.version},'now').ok,false);
});
