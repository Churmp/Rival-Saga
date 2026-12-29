'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../pandaemonium-source'),{legacyFixture:fixture,start}=require('./pandaemonium-test-fixture');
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
test('Pandaemonium appears in the eligible Roster and Chaos reward pools',()=>{
 for(const [gate,placement] of [['roster',3],['chaos',4]]){
  const g=require('./pandaemonium-test-fixture').fixture(gate,placement);
  assert.ok(!require('../victory-road-eligibility').pool(g,g.victoryRoad.rolls[0]).some(p=>p.id==='pandaemonium'));
  g.state.globalPokemonRules={abra:{name:'Abra',status:'Banned'}};
  assert.ok(require('../victory-road-eligibility').pool(g,g.victoryRoad.rolls[0]).some(p=>p.id==='pandaemonium'),gate);
 }
});

test('Painter votes and consequence choices expire independently and follow both host correction boundaries',()=>{
 const copy=require('../class-copy-customization');
 let g=fixture();let n=0;
 function send(user,command,extras={}){
   const body={command,...extras,requestId:'paint-'+(++n),expectedVersion:g.version};
   const r=api.execute(g,user,body,'now');assert.ok(r.ok,r.reason);g=JSON.parse(JSON.stringify(r.game));
   assert.equal(api.execute(g,user,body,'retry').duplicate,true);
 }
 for(const p of g.state.players.slice(0,2))Object.assign(p,{trainerClass:'Painter',trainerClassInstanceId:'paint-'+p.id});
 const give=name=>{
   const buff={id:name,type:'moveGrant',moveNames:[name],duration:'permanent',status:'active'};
   (g.state.pokemonRecords||=[]).push({id:name,trainerId:'c',name:'Abra',effectBuffs:[buff]});
   copy.capture(g,[{pokemonId:name,buff}],'now');
 };
 const names=id=>copy.offers(g,id).map(o=>o.name);
 give('Ember');send('a','start',{rollId:g.victoryRoad.rolls[0].id});
 const sessionId=Object.keys(g.pandaemoniumBallots)[0],vote=playerId=>send(playerId,'lock',{sessionId,playerId,allocations:[{speciesKey:'pikachu',points:1}]});
 vote('b');assert.deepEqual(names('b'),[]);assert.deepEqual(names('a'),['Ember']);
 send('host','undo-last',{sessionId});assert.deepEqual(names('b'),['Ember']);
 for(const p of ['b','c','a'])vote(p);
 give('Surf');send('a','apply-ballot',{sessionId});assert.deepEqual(names('a'),['Surf']);
 for(const playerId of ['b','c','a'])send(playerId,'choose-unbans',{sessionId,playerId,speciesKeys:['pikachu']});
 give('Protect');send('a','acquire',{sessionId,speciesKey:'pikachu'});assert.deepEqual(names('a'),[]);assert.deepEqual(names('b'),['Protect']);
 send('host','undo-consequences',{sessionId});assert.deepEqual(names('a'),['Surf','Protect']);assert.deepEqual(names('b'),['Surf','Protect']);
 send('host','undo-last',{sessionId});assert.deepEqual(names('a'),['Ember','Surf','Protect']);
});
