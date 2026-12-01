'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../pandaemonium-source'),{fixture,start}=require('./pandaemonium-test-fixture');
for(const [gate,placement] of [['roster',3],['chaos',4]])test(`${gate}: shared source through completion, pending progression, responses closed and retry after undo`,()=>{
 let g=fixture(gate,placement),n=0;
 function run(user,c){const command={...c,requestId:'cert-'+(++n),expectedVersion:g.version};const r=api.execute(g,user,command,'now');assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));assert.equal(api.execute(g,user,command,'later').duplicate,true);return command;}
 run('a',start(g));const id=Object.keys(g.pandaemoniumBallots)[0];
 for(const playerId of ['b','c','a'])run(playerId,{command:'lock',sessionId:id,playerId,allocations:[{speciesKey:'pikachu',points:1}]});
 assert.match(require('../post-payout-boundary').entryReason(g),/pending interaction/);
 run('a',{command:'apply-ballot',sessionId:id});assert.equal(g.state.interactionEvents[0].responses.length,0);assert.equal(g.state.interactionEvents[0].payload.responsesAllowed,false);
 assert.equal(require('../referee-auto-resolution').advance(g,id).steps.length,0);
 for(const playerId of ['a','b','c'])run(playerId,{command:'choose-unbans',sessionId:id,playerId,speciesKeys:['pikachu']});
 const awardCommand=run('a',{command:'acquire',sessionId:id,speciesKey:'pikachu'}),pokemonId=g.state.pokemonRecords[0].id;
 assert.equal(require('../post-payout-boundary').entryReason(g),'');
 assert.throws(()=>require('../post-roll-victory-road').read(g,{kind:'victory-road',rollId:g.victoryRoad.rolls[0].id,stage:'slice'}),/claimed/);
 run('host',{command:'undo-consequences',sessionId:id});assert.equal(g.state.pokemonRecords.length,0);assert.equal(api.execute(g,'a',awardCommand).duplicate,true);assert.equal(g.state.pokemonRecords.length,0,'old retry cannot regrant after correction');
 run('a',{command:'apply-ballot',sessionId:id});for(const playerId of ['a','b','c'])run(playerId,{command:'choose-unbans',sessionId:id,playerId,speciesKeys:['pikachu']});run('a',{command:'acquire',sessionId:id,speciesKey:'pikachu'});assert.equal(g.state.pokemonRecords[0].id,pokemonId);assert.equal(g.state.pokemonRecords.length,1);
});
test('source rejects mismatched entitlement, result and illegal Gate placement',()=>{
 for(const mutate of [g=>g.victoryRoad.entitlements[0].resultId='forged',g=>g.victoryRoad.rolls[0].resultId='forged',g=>g.victoryRoad.rolls[0].catalogRevision='old',g=>g.victoryRoad.rolls[0].gateId='training']){
  const g=fixture();mutate(g);assert.equal(api.execute(g,'a',start(g)).ok,false);
 }
});
test('Roster rollout includes Pandaemonium while unfinished Chaos stays blocked',()=>{
 const roster=fixture();assert.ok(require('../victory-road-eligibility').pool(roster,roster.victoryRoad.rolls[0]).some(p=>p.id==='pandaemonium'));
 const chaos=fixture('chaos',4);assert.throws(()=>require('../victory-road-eligibility').pool(chaos,chaos.victoryRoad.rolls[0]),/unresolved/);
});
