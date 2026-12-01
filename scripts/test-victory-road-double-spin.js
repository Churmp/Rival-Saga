'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),W=require('../victory-road-token-wheel'),L=require('../victory-road-ledger'),C=require('../victory-road-roll-commands'),R=require('../victory-road-rewards');
function fixture(){const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:1,players:[{id:'a',siteUserId:'alice',name:'A',balance:10000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]}],pokemonRecords:[],phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'r',key:'Kanto:G1',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};const values=[.45,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;assert.equal(start.roll.gateId,'token');return g;}
const cmd=(g,command,spinStage='gate',extra={})=>({command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,spinStage,requestId:command,expectedVersion:g.version,...extra});
function run(g,command,stage='gate',extra={}){const r=C.execute(g,'alice',cmd(g,command,stage,extra),'now');assert.equal(r.ok,true,r.reason);return r.game;}

const cascade=require('../victory-road-token-cascade'),E=require('../victory-road-entitlements');let tick=0;const now=()=>new Date(1795555000000+(++tick)*1000).toISOString();
for(const [label,slice,bonus,random] of [['Double','double-draw',2,.1],['Triple','triple-draw',3,.35]]){
function prepared(){let g=run(run(fixture(),'accept-spin'),'prepare-token-wheel'),roll=g.victoryRoad.rolls[0];roll.tokenWheel=W.create(1,()=>random);g.victoryRoad.rolls=[W.landing(roll,'slot-6')];g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId:'a',sliceId:slice});return run(g,'accept-spin','slice',{requestId:'accept-double'});}
function reward(g,id,command='claim',requestId=command+tick){const c={command,playerId:'a',rollId:id,requestId,expectedVersion:g.version},r=R.execute(g,command==='claim'?'alice':'host',c,now());assert.equal(r.ok,true,r.reason);return r.game;}
function spin(g,command='next-token-spin',requestId=command+tick){const c=cmd(g,command,'slice',{requestId}),r=C.execute(g,command==='undo-token-spin'?'host':'alice',c,now());assert.equal(r.ok,true,r.reason);return r.game;}
function acceptChild(g){const id=g.victoryRoad.rolls[0].tokenQueue.activeRollId,c={...cmd(g,'accept-spin','slice',{requestId:'accept'+tick}),rollId:id},r=C.execute(g,'alice',c,now());assert.equal(r.ok,true,r.reason);return r.game;}
test(label+' Spin preserves refilled wheel and blocks completion until all '+bonus+' rewards collected',()=>{
 let g=prepared(),rootId=g.victoryRoad.rolls[0].id;assert.equal(g.victoryRoad.rolls[0].tokenWheel.slots[6].kind,'normal');g=reward(g,rootId);assert.equal(g.victoryRoad.rolls[0].tokenQueue.remaining,bonus);assert.equal(E.complete(g.victoryRoad.rolls[0]),false);
 // Isolated depleted-Wildcard fixture makes both bonus outcomes normal.
 const root=g.victoryRoad.rolls[0];root.tokenWheel.slots=root.tokenWheel.slots.map((s,i)=>s.kind==='normal'?s:{...root.tokenWheel.slots[i%6],id:s.id});
 for(let n=bonus;n>0;n--){const slots=structuredClone(g.victoryRoad.rolls[0].tokenWheel.slots);g=spin(g);const child=g.victoryRoad.rolls.at(-1);assert.equal(child.shiny,false);assert.equal(child.gateId,'token');assert.deepEqual(child.tokenWheel.slots,slots);assert.equal(g.victoryRoad.rolls[0].tokenQueue.remaining,n);assert.equal(C.execute(g,'alice',cmd(g,'next-token-spin','slice',{requestId:'too-soon'+n}),now()).ok,false);g=JSON.parse(JSON.stringify(g));g=acceptChild(g);g=reward(g,child.id);assert.equal(g.victoryRoad.rolls[0].tokenQueue.remaining,n-1);}
 assert.equal(E.complete(g.victoryRoad.rolls[0]),true);assert.equal(g.state.players[0].inventory.length,bonus+1);assert.equal(g.victoryRoad.rolls[0].tokenWheel.slots.length,12);
});
test(label+' Spin grant and bonus-spin undo preserve queue, exact saved replay and dependent boundaries',()=>{
 let g=prepared(),id=g.victoryRoad.rolls[0].id;const c={command:'claim',playerId:'a',rollId:id,requestId:'double',expectedVersion:g.version};g=R.execute(g,'alice',c,now()).game;assert.equal(R.execute(g,'alice',c,now()).duplicate,true);
 const before=structuredClone(g.victoryRoad.rolls[0]);g=spin(g);const child=structuredClone(g.victoryRoad.rolls.at(-1));assert.equal(R.execute(g,'host',{command:'undo-reward',playerId:'a',rollId:id,requestId:'early',expectedVersion:g.version},now()).ok,false);
 const undo=cmd(g,'undo-token-spin','slice',{requestId:'undo-spin'});assert.equal(C.execute(g,'alice',undo,now()).ok,false);g=C.execute(g,'host',undo,now()).game;assert.equal(C.execute(g,'host',undo,now()).duplicate,true);assert.deepEqual(g.victoryRoad.rolls[0].tokenQueue,before.tokenQueue);assert.deepEqual(g.victoryRoad.rolls[0].tokenWheel,before.tokenWheel);assert.ok(g.victoryRoad.tokenSpinReplay[child.id]);
 g=spin(g);assert.deepEqual(g.victoryRoad.rolls.at(-1),child);g=spin(g,'undo-token-spin');g=reward(g,id,'undo-reward');assert.equal(g.victoryRoad.rolls[0].tokenQueue,undefined);
});
test('Nested '+label+' Spin adds '+bonus+' after consuming one queued spin',()=>{
 let g=prepared();g=reward(g,g.victoryRoad.rolls[0].id);g=spin(g);const child=g.victoryRoad.rolls.at(-1),ref={kind:'victory-road',rollId:child.id,stage:'slice'},source=require('../post-roll-victory-road');source.replace(g,ref,source.read(g,ref),{result:'slot-7'});g.postRollWindows=g.postRollWindows.filter(w=>w.source.rollId!==child.id);g=acceptChild(g);g=reward(g,child.id);assert.equal(g.victoryRoad.rolls[0].tokenQueue.remaining,bonus*2-1);assert.equal(g.victoryRoad.rolls[0].tokenWheel.slots[7].kind,'normal');
});

test(label+' bonus Reroll uses normal responses without consuming a queued spin or refilling its wheel',()=>{
 let g=prepared();g=reward(g,g.victoryRoad.rolls[0].id);g=spin(g);const child=g.victoryRoad.rolls.at(-1),queue=structuredClone(g.victoryRoad.rolls[0].tokenQueue),slots=structuredClone(child.tokenWheel.slots);
 const c={...cmd(g,'reroll-spin','slice',{requestId:'bonus-reroll',tokenId:'rr'}),rollId:child.id};let r=C.execute(g,'alice',c,now());assert.equal(r.ok,true,r.reason);g=r.game;assert.equal(C.execute(g,'alice',c,now()).duplicate,true);
 assert.equal(C.execute(g,'alice',{...cmd(g,'accept-spin','slice',{requestId:'early-accept'}),rollId:child.id},now()).ok,false);
 g=require('./referee-response-fixture').passAll(g);g=require('../referee-auto-resolution').advance(g,g.state.interactionEvents[0].id).game;g=JSON.parse(JSON.stringify(g));
 assert.deepEqual(g.victoryRoad.rolls[0].tokenQueue,queue);assert.deepEqual(g.victoryRoad.rolls.at(-1).tokenWheel.slots,slots);assert.equal(g.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 assert.equal(C.execute(g,'host',cmd(g,'undo-token-spin','slice',{requestId:'dependent-undo'}),now()).ok,false);
});
test(label+' bonus queue rejects absent entitlement and stale Gym without changing state',()=>{
 let g=prepared();g=reward(g,g.victoryRoad.rolls[0].id);for(const mutate of [x=>x.victoryRoad.entitlements=[],x=>x.victoryRoad.rolls[0].gym=2]){const bad=structuredClone(g);mutate(bad);const before=structuredClone(bad);assert.equal(C.execute(bad,'alice',cmd(bad,'next-token-spin','slice'),now()).ok,false);assert.deepEqual(bad,before);}
});

test(label+' followed by the other bonus reward adds only its own count and reverses once',()=>{
 let g=prepared();const id=g.victoryRoad.rolls[0].id,other=bonus===2?3:2;g=reward(g,id);g.victoryRoad.rolls[0].tokenWheel.slots[7]=W.create(1,()=>other===3?.35:.1).slots[7];g=spin(g);
 const child=g.victoryRoad.rolls.at(-1),ref={kind:'victory-road',rollId:child.id,stage:'slice'},source=require('../post-roll-victory-road');source.replace(g,ref,source.read(g,ref),{result:'slot-7'});g.postRollWindows=g.postRollWindows.filter(w=>w.source.rollId!==child.id);g=acceptChild(g);const before=structuredClone(g.victoryRoad.rolls[0].tokenQueue);g=reward(g,child.id);assert.equal(g.victoryRoad.rolls[0].tokenQueue.remaining,bonus-1+other);assert.equal(g.state.players[0].inventory.length,1);
 const c={command:'undo-reward',playerId:'a',rollId:child.id,requestId:'mixed-undo',expectedVersion:g.version};const result=R.execute(g,'host',c,now());assert.equal(result.ok,true,result.reason);g=result.game;assert.deepEqual(g.victoryRoad.rolls[0].tokenQueue,before);assert.equal(R.execute(g,'host',c,now()).duplicate,true);
});

}
