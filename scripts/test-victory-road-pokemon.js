'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),P=require('../victory-road-pokemon'),R=require('../victory-road-rewards'),S=require('../victory-road-roll-commands'),W=require('../post-roll-window');
function fixture(kind='draft-pick'){
 const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',name:'A',siteUserId:'alice',inventory:[]}],pokemonRecords:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'r',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
 const L=require('../victory-road-ledger'),draws=[.2,.99],a=L.start(g,{playerId:'a',requestId:'start',expectedVersion:1},{now:'now',random:()=>draws.shift()});g.victoryRoad=a.ledger;
 g.victoryRoad=L.select(g,{playerId:'a',rollId:a.roll.id,requestId:'slice',expectedVersion:1},{now:'now',eligibility:()=>true,random:()=>({'draft-pick':.45,'rare-sighting':.6,'lottery-pick':.65,'missing-piece':.69}[kind])}).ledger;assert.equal(g.victoryRoad.rolls[0].sliceId,kind);return g;
}
test('Generation uses personal Natural Tier, ignores Badges, caps, excludes exact active species only',()=>{
 const g=fixture(),r=g.victoryRoad.rolls[0];assert.equal(P.pool(g.state,r).tier,'Safari');g.state.players[0].badgePoints=99;assert.equal(P.pool(g.state,r).tier,'Safari');
 g.state.lingeringStatuses=[{type:'victory-road-fast-track',status:'active',targetPlayerId:'a',series:'Kanto',gym:2}];assert.equal(P.pool(g.state,r).tier,'Safari');g.state.lingeringStatuses[0].gym=1;assert.equal(P.pool(g.state,r).tier,'Safari Elite');
 const names=P.pool(g.state,r).options.slice(0,4).map(p=>p.name);g.state.pokemonRecords=names.map((name,i)=>({id:String(i),name,trainerId:i===3?'b':'a',status:'Active',rosterType:['Active','Battle Box','Legacy','Active'][i]}));
 const pool=P.pool(g.state,r).options.map(p=>p.name);assert.ok(!pool.includes(names[0]));names.slice(1).forEach(n=>assert.ok(pool.includes(n)));
 r.gym=9;r.sliceId='lottery-pick';g.state.lingeringStatuses[0].gym=8;assert.equal(P.pool(g.state,r).tier,'Master Elite');
});
for(const kind of ['draft-pick','rare-sighting','lottery-pick'])test(`${kind} authoritative batch, responses, persistence, retry and undo`,()=>{
 let g=fixture(kind);const id=g.victoryRoad.rolls[0].id,c={playerId:'a',rollId:id,expectedVersion:1,requestId:'draw',command:'draw-pokemon'};
 assert.equal(R.execute(g,'stranger',c,'now').ok,false);const drawn=R.execute(g,'alice',c,'now');assert.equal(drawn.ok,true,drawn.reason);g=JSON.parse(JSON.stringify(drawn.game));assert.equal(R.execute(g,'alice',c,'now').duplicate,true);
 const ref={kind:'victory-road',rollId:id,stage:'pokemon'},opened=W.open(g,ref),wid=opened.window.id;g=W.begin(opened.game,wid,'a','negated').game;const old=g.victoryRoad.rolls[0].pokemonBatch;g=W.finish(g,wid,'negated','negated').game;assert.deepEqual(g.victoryRoad.rolls[0].pokemonBatch,old);
 g=W.begin(g,wid,'a','resolved').game;g=W.finish(g,wid,'resolved','resolved',{optionIndex:0,random:()=>.99}).game;const batch=g.victoryRoad.rolls[0].pokemonBatch;assert.equal(batch.options.length,kind==='draft-pick'?5:kind==='rare-sighting'?3:1);assert.equal(new Set(batch.options.map(p=>p.speciesId)).size,batch.options.length);
 const accepted=S.execute(g,'host',{...c,command:'accept-spin',spinStage:'pokemon',requestId:'accept'},'now');assert.equal(accepted.ok,true,accepted.reason);g=accepted.game;
 const claim={...c,command:'claim',requestId:'claim',...(kind==='lottery-pick'?{}:{choices:[{speciesId:batch.options[0].speciesId}]})};if(kind==='lottery-pick')assert.equal(R.execute(g,'alice',{...claim,choices:[{speciesId:'pikachu'}]},'now').ok,false);
 const awarded=R.execute(g,'alice',claim,'now');assert.equal(awarded.ok,true,awarded.reason);g=JSON.parse(JSON.stringify(awarded.game));assert.equal(g.state.pokemonRecords[0].name,batch.options[0].name);assert.equal(R.execute(g,'alice',claim,'now').duplicate,true);
 const reversed=R.execute(g,'host',{...c,command:'undo-reward',requestId:'undo'},'now');assert.equal(reversed.ok,true,reversed.reason);assert.equal(reversed.game.state.pokemonRecords.length,0);const reclaim=R.execute(reversed.game,'alice',{...claim,requestId:'reclaim'},'now');assert.equal(reclaim.ok,true,reclaim.reason);assert.equal(reclaim.game.state.pokemonRecords[0].id,g.state.pokemonRecords[0].id);
});
test('Insufficient pools fail without adding excluded species or changing the saved game',()=>{const g=fixture(),r=g.victoryRoad.rolls[0],pool=P.pool(g.state,r);g.state.pokemonRecords=pool.options.slice(2).map(p=>({name:p.name,status:'Active',rosterType:'Active',trainerId:'a'}));assert.throws(()=>P.draw(g.state,r),/distinct choices/);});
test('Reroll declaration retries consume one exact Token; insufficient pools reject before spending',()=>{
 let g=fixture();const id=g.victoryRoad.rolls[0].id,c={playerId:'a',rollId:id,expectedVersion:1,requestId:'draw',command:'draw-pokemon'};
 assert.equal(R.execute(g,'host',c,'now').status,403);g=R.execute(g,'alice',c,'now').game;
 g.state.players[0].inventory=[{id:'reroll',type:'TOKEN',name:'Reroll',tokenDefinitionId:'reroll-token'}];
 const reroll={...c,command:'reroll-spin',spinStage:'pokemon',optionIndex:0,tokenId:'reroll',requestId:'reroll'},r=S.execute(g,'alice',reroll,'now');assert.equal(r.ok,true,r.reason);assert.equal(r.game.state.players[0].inventory.length,0);assert.equal(S.execute(r.game,'alice',reroll,'now').duplicate,true);
 const pool=P.pool(g.state,g.victoryRoad.rolls[0]);g.state.pokemonRecords=pool.options.map(p=>({trainerId:'a',name:p.name,status:'Active',rosterType:'Active'}));const before=structuredClone(g);assert.equal(S.execute(g,'alice',reroll,'now').ok,false);assert.deepEqual(g,before);
});

test('Missing Piece is an exact choice, permits owned species, and retains identity through retry/undo',()=>{
 const M=require('../victory-road-missing-piece');let g=fixture('missing-piece'),roll=g.victoryRoad.rolls[0];const selected=M.pool(g.state,roll).options[0];
 g.state.pokemonRecords=[{id:'owned',trainerId:'a',name:selected.name,currentSpecies:selected.name,status:'Active',rosterType:'Active'}];assert.ok(M.pool(g.state,roll).options.some(p=>p.speciesId===selected.speciesId));
 const c={playerId:'a',rollId:roll.id,expectedVersion:1,requestId:'claim',command:'claim',choices:[{speciesId:selected.speciesId}]};
 assert.equal(R.execute(g,'stranger',c,'now').ok,false);assert.equal(R.execute(g,'alice',{...c,choices:[{speciesId:'invalid'}]},'now').ok,false);
 const result=R.execute(g,'alice',c,'now');assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));assert.equal(g.state.pokemonRecords.length,2);assert.equal(R.execute(g,'alice',c,'now').duplicate,true);
 assert.equal(g.victoryRoad.rolls[0].pokemonBatch,undefined);
 const undo=R.execute(g,'host',{playerId:'a',rollId:roll.id,expectedVersion:1,command:'undo-reward',requestId:'undo'},'now');assert.equal(undo.ok,true,undo.reason);assert.equal(undo.game.state.pokemonRecords.length,1);
});

test('Single-option replacements retain other offers, enforce exclusions and reject forged multi-slot replay',()=>{
 const X=require('../victory-road-single-reroll');let g=fixture(),roll=g.victoryRoad.rolls[0];roll.pokemonBatch=P.draw(g.state,roll,()=>0);
 const old=structuredClone(roll.pokemonBatch),next=X.draw(g.state,roll,2,()=>.99);
 old.options.forEach((p,i)=>{if(i!==2)assert.deepEqual(next.options[i],p);});assert.equal(X.valid(g.state,roll,next,2),true);
 const forged=structuredClone(next);forged.options[0]=next.options[2];assert.equal(X.valid(g.state,roll,forged,2),false);
 assert.throws(()=>X.draw(g.state,roll,undefined));assert.throws(()=>X.draw(g.state,roll,-1));
 g.state.pokemonRecords=[{trainerId:'a',status:'Active',rosterType:'Active',name:next.options[2].name}];assert.equal(X.valid(g.state,roll,next,2),false);
 assert.ok(!X.pool(g.state,roll,2).some(p=>old.options.filter((_,i)=>i!==2).some(q=>q.speciesId===p.speciesId)));
});
