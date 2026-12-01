'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),E=require('../victory-road-experimentation');
function fixture(){return {series:'Kanto',gym:2,players:[{id:'a'}],pokemonRecords:['Pikachu','Lucario','Garchomp'].map((name,i)=>({id:String(i),name,trainerId:'a',status:'Active',rosterType:'Active',naturalTier:i===0?'Safari':'Ultra'}))};}
test('Experimentation generates three distinct per-Pokemon six-option legal selections without mutating state',()=>{
 const state=fixture(),before=structuredClone(state),batch=E.draw(state,'a',['0','1','2'],()=>.4);
 assert.deepEqual(state,before);assert.equal(batch.length,3);
 for(const row of batch){assert.equal(row.options.filter(o=>o.kind==='ability').length,2);assert.equal(row.options.filter(o=>o.kind==='move').length,4);assert.equal(new Set(row.options.map(o=>o.kind+':'+o.name)).size,6);const pool=E.candidates(state,'a').find(p=>p.pokemonId===row.pokemonId).pool;assert.ok(row.options.every(o=>pool[o.kind==='ability'?'abilities':'moves'].some(p=>p.name===o.name)));}
 assert.deepEqual(JSON.parse(JSON.stringify(batch)),batch);
});
test('Experimentation validates all targets before RNG and reuses Natural Tier restrictions',()=>{
 const state=fixture();let calls=0;const rng=()=>{calls++;return 0;};
 for(const ids of [['0','0','1'],['0','1'],['0','1','foreign']])assert.throws(()=>E.draw(state,'a',ids,rng));
 assert.equal(calls,0);state.pokemonRecords[2].rental=true;assert.throws(()=>E.draw(state,'a',['0','1','2'],rng));assert.equal(calls,0);
 const rows=E.candidates(state,'a');assert.ok(rows[0].pool.abilities.some(a=>a.name==='Huge Power'));assert.ok(!rows[1].pool.abilities.some(a=>a.name==='Huge Power'));assert.ok(rows.every(r=>!r.pool.abilities.some(a=>a.name==='Wonder Guard')));
 assert.throws(()=>E.draw(fixture(),'a',['0','1','2'],()=>1),/Invalid/);
});

test('Experimentation production commands persist selections, reroll only one, consume once, grant three and undo',()=>{
 const L=require('../victory-road-ledger'),R=require('../victory-road-rewards'),C=require('../victory-road-roll-commands'),F=require('../referee-route-reroll');
 let g={version:1,members:[{userId:'host',role:'owner'}],state:fixture()};Object.assign(g.state.players[0],{name:'A',siteUserId:'alice',balance:0,inventory:[{id:'rr',type:'TOKEN',name:'Reroll',tokenDefinitionId:'reroll-token'}]});
 Object.assign(g.state,{lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]});
 const randoms=[.36,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>randoms.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const select=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.2});assert.equal(select.ok,true,select.reason);g.victoryRoad=select.ledger;assert.equal(select.roll.sliceId,'experimentation');
 const base={playerId:'a',rollId:start.roll.id,expectedVersion:1},draw={...base,command:'draw-pokemon',requestId:'draw',choices:['0','1','2'].map(pokemonId=>({pokemonId}))};
 assert.equal(R.execute(g,'host',draw,'now').ok,false);let result=R.execute(g,'alice',draw,'now');assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));assert.equal(R.execute(g,'alice',draw,'now').duplicate,true);
 const old=structuredClone(g.victoryRoad.rolls[0].pokemonBatch),reroll={...base,command:'reroll-spin',spinStage:'pokemon',optionIndex:1,tokenId:'rr',requestId:'reroll'};
 result=C.execute(g,'alice',reroll,'now');assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));assert.equal(C.execute(g,'alice',reroll,'now').duplicate,true);assert.equal(C.execute(g,'alice',{...reroll,optionIndex:0},'now').ok,false);
 
 const legacy=structuredClone(g);delete legacy.state.interactionEvents[0].payload.optionIndex;
 const recover={...base,command:'select-reroll-option',spinStage:'pokemon',optionIndex:1,requestId:'recover'};
 assert.equal(C.execute(legacy,'host',recover,'now').ok,false);
 const recovered=C.execute(legacy,'alice',recover,'now');assert.equal(recovered.ok,true,recovered.reason);
 assert.equal(recovered.game.state.players[0].inventory.length,0);assert.equal(C.execute(recovered.game,'alice',recover,'now').duplicate,true);
 assert.equal(recovered.game.state.interactionEvents[0].payload.optionIndex,1);
 const negated=structuredClone(g);F.finish(negated,negated.state.interactionEvents[0],'negated');assert.deepEqual(negated.victoryRoad.rolls[0].pokemonBatch,old);
 g=require('./referee-response-fixture').passAll(g);g=require('../referee-auto-resolution').advance(g,g.state.interactionEvents[0].id).game;
 const U=require('../undo-commands'),decision=g.undoFoundation.decisions.at(-1),undoUse={command:'undo-referee-use',decisionId:decision.id,requestId:'undo-use',expectedVersion:g.version};
 const undoneUse=U.execute(g,'host',undoUse,'now');assert.equal(undoneUse.ok,true,undoneUse.error);assert.deepEqual(undoneUse.game.victoryRoad.rolls[0].pokemonBatch,old);assert.equal(undoneUse.game.state.players[0].inventory.length,1);assert.equal(U.execute(undoneUse.game,'host',undoUse,'now').duplicate,true);
 const next=g.victoryRoad.rolls[0].pokemonBatch;
 assert.deepEqual(next.options[0],old.options[0]);assert.deepEqual(next.options[2],old.options[2]);assert.equal(g.state.players[0].inventory.length,0);
 base.expectedVersion=g.version;const accepted=C.execute(g,'host',{...base,command:'accept-spin',spinStage:'pokemon',requestId:'accept'},'now');assert.equal(accepted.ok,true,accepted.reason);g=accepted.game;
 const choices=next.options.map(p=>({pokemonId:p.pokemonId,...p.choices[0]})),claim={...base,command:'claim',requestId:'claim',choices};
 result=R.execute(g,'alice',claim,'now');assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));assert.equal(g.state.pokemonRecords.filter(p=>p.effectBuffs?.length===1).length,3);assert.equal(R.execute(g,'alice',claim,'now').duplicate,true);
 const undo=R.execute(g,'host',{...base,command:'undo-reward',requestId:'undo'},'now');assert.equal(undo.ok,true,undo.reason);assert.ok(undo.game.state.pokemonRecords.every(p=>!p.effectBuffs?.length));assert.deepEqual(undo.game.victoryRoad.rolls[0].pokemonBatch,next);
});

test('Move Draft production commands persist selections, reroll only one, consume once, grant three and undo',()=>{
 const L=require('../victory-road-ledger'),R=require('../victory-road-rewards'),C=require('../victory-road-roll-commands'),F=require('../referee-route-reroll');
 let g={version:1,members:[{userId:'host',role:'owner'}],state:fixture()};Object.assign(g.state.players[0],{name:'A',siteUserId:'alice',balance:0,inventory:[{id:'rr',type:'TOKEN',name:'Reroll',tokenDefinitionId:'reroll-token'}]});
 Object.assign(g.state,{lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]});
 const randoms=[.36,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>randoms.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const select=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.4});assert.equal(select.ok,true,select.reason);g.victoryRoad=select.ledger;assert.equal(select.roll.sliceId,'move-draft');
 const base={playerId:'a',rollId:start.roll.id,expectedVersion:1},draw={...base,command:'draw-pokemon',requestId:'draw',choices:['0','1','2'].map(pokemonId=>({pokemonId}))};
 assert.equal(R.execute(g,'host',draw,'now').ok,false);let result=R.execute(g,'alice',draw,'now');assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));assert.equal(R.execute(g,'alice',draw,'now').duplicate,true);
 const old=structuredClone(g.victoryRoad.rolls[0].pokemonBatch),reroll={...base,command:'reroll-spin',spinStage:'pokemon',optionIndex:1,tokenId:'rr',requestId:'reroll'};
 result=C.execute(g,'alice',reroll,'now');assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));assert.equal(C.execute(g,'alice',reroll,'now').duplicate,true);assert.equal(C.execute(g,'alice',{...reroll,optionIndex:0},'now').ok,false);
 
 const legacy=structuredClone(g);delete legacy.state.interactionEvents[0].payload.optionIndex;
 const recover={...base,command:'select-reroll-option',spinStage:'pokemon',optionIndex:1,requestId:'recover'};
 assert.equal(C.execute(legacy,'host',recover,'now').ok,false);
 const recovered=C.execute(legacy,'alice',recover,'now');assert.equal(recovered.ok,true,recovered.reason);
 assert.equal(recovered.game.state.players[0].inventory.length,0);assert.equal(C.execute(recovered.game,'alice',recover,'now').duplicate,true);
 assert.equal(recovered.game.state.interactionEvents[0].payload.optionIndex,1);
 const negated=structuredClone(g);F.finish(negated,negated.state.interactionEvents[0],'negated');assert.deepEqual(negated.victoryRoad.rolls[0].pokemonBatch,old);
 g=require('./referee-response-fixture').passAll(g);g=require('../referee-auto-resolution').advance(g,g.state.interactionEvents[0].id).game;
 const U=require('../undo-commands'),decision=g.undoFoundation.decisions.at(-1),undoUse={command:'undo-referee-use',decisionId:decision.id,requestId:'undo-use',expectedVersion:g.version};
 const undoneUse=U.execute(g,'host',undoUse,'now');assert.equal(undoneUse.ok,true,undoneUse.error);assert.deepEqual(undoneUse.game.victoryRoad.rolls[0].pokemonBatch,old);assert.equal(undoneUse.game.state.players[0].inventory.length,1);assert.equal(U.execute(undoneUse.game,'host',undoUse,'now').duplicate,true);
 const next=g.victoryRoad.rolls[0].pokemonBatch;
 assert.deepEqual(next.options[0],old.options[0]);assert.deepEqual(next.options[2],old.options[2]);assert.equal(g.state.players[0].inventory.length,0);
 base.expectedVersion=g.version;const accepted=C.execute(g,'host',{...base,command:'accept-spin',spinStage:'pokemon',requestId:'accept'},'now');assert.equal(accepted.ok,true,accepted.reason);g=accepted.game;
 const choices=next.options.map(p=>({pokemonId:p.pokemonId,...p.choices[0]})),claim={...base,command:'claim',requestId:'claim',choices};
 result=R.execute(g,'alice',claim,'now');assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));assert.equal(g.state.pokemonRecords.filter(p=>p.effectBuffs?.length===1).length,3);assert.equal(R.execute(g,'alice',claim,'now').duplicate,true);
 const undo=R.execute(g,'host',{...base,command:'undo-reward',requestId:'undo'},'now');assert.equal(undo.ok,true,undo.reason);assert.ok(undo.game.state.pokemonRecords.every(p=>!p.effectBuffs?.length));assert.deepEqual(undo.game.victoryRoad.rolls[0].pokemonBatch,next);
});
test('Move Draft allows one to three targets with eight distinct legal moves each and rejects invalid targets before drawing',()=>{
 const state=fixture(),before=structuredClone(state);
 for(const count of [1,2,3]){
  const rows=E.draw(state,'a',['0','1','2'].slice(0,count),()=>.3,'move-draft');assert.equal(rows.length,count);
  for(const row of rows){assert.equal(row.options.length,8);assert.ok(row.options.every(o=>o.kind==='move'));assert.equal(new Set(row.options.map(o=>o.name)).size,8);}
 }
 assert.deepEqual(state,before);
 for(const ids of [[],['0','0'],['0','1','2','3']])assert.throws(()=>E.draw(state,'a',ids,()=>{throw Error('Unexpected RNG');},'move-draft'),/Choose/);
 const roll={sliceId:'move-draft',playerId:'a'},batch=E.prepare(state,roll,[{pokemonId:'0'}]);roll.pokemonBatch=batch;assert.equal(E.valid(state,roll,batch),true);
 state.pokemonRecords[0].trainerId='other';assert.throws(()=>E.replaceOne(state,roll,0,()=>0),/available/);
});

test('Ability Draft production commands persist selections, reroll only one, consume once, grant three and undo',()=>{
 const L=require('../victory-road-ledger'),R=require('../victory-road-rewards'),C=require('../victory-road-roll-commands'),F=require('../referee-route-reroll');
 let g={version:1,members:[{userId:'host',role:'owner'}],state:fixture()};Object.assign(g.state.players[0],{name:'A',siteUserId:'alice',balance:0,inventory:[{id:'rr',type:'TOKEN',name:'Reroll',tokenDefinitionId:'reroll-token'}]});
 Object.assign(g.state,{lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]});
 const randoms=[.36,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>randoms.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const select=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.55});assert.equal(select.ok,true,select.reason);g.victoryRoad=select.ledger;assert.equal(select.roll.sliceId,'ability-draft');
 const base={playerId:'a',rollId:start.roll.id,expectedVersion:1},draw={...base,command:'draw-pokemon',requestId:'draw',choices:['0','1','2'].map(pokemonId=>({pokemonId}))};
 assert.equal(R.execute(g,'host',draw,'now').ok,false);let result=R.execute(g,'alice',draw,'now');assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));assert.equal(R.execute(g,'alice',draw,'now').duplicate,true);
 const old=structuredClone(g.victoryRoad.rolls[0].pokemonBatch),reroll={...base,command:'reroll-spin',spinStage:'pokemon',optionIndex:1,tokenId:'rr',requestId:'reroll'};
 result=C.execute(g,'alice',reroll,'now');assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));assert.equal(C.execute(g,'alice',reroll,'now').duplicate,true);assert.equal(C.execute(g,'alice',{...reroll,optionIndex:0},'now').ok,false);
 
 const legacy=structuredClone(g);delete legacy.state.interactionEvents[0].payload.optionIndex;
 const recover={...base,command:'select-reroll-option',spinStage:'pokemon',optionIndex:1,requestId:'recover'};
 assert.equal(C.execute(legacy,'host',recover,'now').ok,false);
 const recovered=C.execute(legacy,'alice',recover,'now');assert.equal(recovered.ok,true,recovered.reason);
 assert.equal(recovered.game.state.players[0].inventory.length,0);assert.equal(C.execute(recovered.game,'alice',recover,'now').duplicate,true);
 assert.equal(recovered.game.state.interactionEvents[0].payload.optionIndex,1);
 const negated=structuredClone(g);F.finish(negated,negated.state.interactionEvents[0],'negated');assert.deepEqual(negated.victoryRoad.rolls[0].pokemonBatch,old);
 g=require('./referee-response-fixture').passAll(g);g=require('../referee-auto-resolution').advance(g,g.state.interactionEvents[0].id).game;
 const U=require('../undo-commands'),decision=g.undoFoundation.decisions.at(-1),undoUse={command:'undo-referee-use',decisionId:decision.id,requestId:'undo-use',expectedVersion:g.version};
 const undoneUse=U.execute(g,'host',undoUse,'now');assert.equal(undoneUse.ok,true,undoneUse.error);assert.deepEqual(undoneUse.game.victoryRoad.rolls[0].pokemonBatch,old);assert.equal(undoneUse.game.state.players[0].inventory.length,1);assert.equal(U.execute(undoneUse.game,'host',undoUse,'now').duplicate,true);
 const next=g.victoryRoad.rolls[0].pokemonBatch;
 assert.deepEqual(next.options[0],old.options[0]);assert.deepEqual(next.options[2],old.options[2]);assert.equal(g.state.players[0].inventory.length,0);
 base.expectedVersion=g.version;const accepted=C.execute(g,'host',{...base,command:'accept-spin',spinStage:'pokemon',requestId:'accept'},'now');assert.equal(accepted.ok,true,accepted.reason);g=accepted.game;
 const choices=next.options.map(p=>({pokemonId:p.pokemonId,...p.choices[0]})),claim={...base,command:'claim',requestId:'claim',choices};
 result=R.execute(g,'alice',claim,'now');assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));assert.equal(g.state.pokemonRecords.filter(p=>p.effectBuffs?.length===1).length,3);assert.equal(R.execute(g,'alice',claim,'now').duplicate,true);
 const undo=R.execute(g,'host',{...base,command:'undo-reward',requestId:'undo'},'now');assert.equal(undo.ok,true,undo.reason);assert.ok(undo.game.state.pokemonRecords.every(p=>!p.effectBuffs?.length));assert.deepEqual(undo.game.victoryRoad.rolls[0].pokemonBatch,next);
});
test('Ability Draft allows one to three targets with four distinct legal Abilities each and rejects invalid targets before drawing',()=>{
 const state=fixture(),before=structuredClone(state);
 for(const count of [1,2,3]){
  const rows=E.draw(state,'a',['0','1','2'].slice(0,count),()=>.3,'ability-draft');assert.equal(rows.length,count);
  for(const row of rows){assert.equal(row.options.length,4);assert.ok(row.options.every(o=>o.kind==='ability'));assert.equal(new Set(row.options.map(o=>o.name)).size,4);}
 }
 assert.deepEqual(state,before);
 for(const ids of [[],['0','0'],['0','1','2','3']])assert.throws(()=>E.draw(state,'a',ids,()=>{throw Error('Unexpected RNG');},'ability-draft'),/Choose/);
 const roll={sliceId:'ability-draft',playerId:'a'},batch=E.prepare(state,roll,[{pokemonId:'0'}]);roll.pokemonBatch=batch;assert.equal(E.valid(state,roll,batch),true);
 state.pokemonRecords[0].trainerId='other';assert.throws(()=>E.replaceOne(state,roll,0,()=>0),/available/);
});