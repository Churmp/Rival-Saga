'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../pandaemonium-source');
const {legacyFixture:fixture,start}=require('./pandaemonium-test-fixture');
function run(g,user,command){const r=api.execute(g,user,{...command,requestId:command.requestId||'command-'+g.version,expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);return r.game;}
function voted(){let g=fixture();g=run(g,'a',start(g));const id=Object.keys(g.pandaemoniumBallots)[0];for(const playerId of ['b','c','a'])g=run(g,playerId,{command:'lock',sessionId:id,playerId,allocations:[{speciesKey:'pikachu',points:1},{speciesKey:'eevee',points:1}]});return {g,id};}
test('full production command path: direct Bans, overlapping Unbans, exact acquisition, retry and compound undo',()=>{
 let {g,id}=voted();const original=JSON.parse(JSON.stringify(g));
 g=run(g,'a',{command:'apply-ballot',sessionId:id});assert.equal(g.state.globalPokemonRules.pikachu.status,'Banned');assert.equal(g.state.interactionEvents[0].payload.responsesAllowed,false);
 assert.equal(api.execute(g,'b',{command:'undo-consequences',sessionId:id,requestId:'bad',expectedVersion:g.version}).status,403);
 assert.equal(api.execute(g,'a',{command:'undo-last',sessionId:id,requestId:'bad',expectedVersion:g.version}).ok,false);
 for(const playerId of ['b','c','a'])g=run(JSON.parse(JSON.stringify(g)),playerId,{command:'choose-unbans',sessionId:id,playerId,speciesKeys:['pikachu','eevee']});
 assert.equal(g.state.globalPokemonRules.pikachu.status,'Unbanned');assert.equal(g.state.banlistHistory.filter(h=>h.action==='Unbanned').length,2);
 const cmd={command:'acquire',sessionId:id,speciesKey:'pikachu',requestId:'collect',expectedVersion:g.version};g=run(g,'a',cmd);
 assert.equal(g.state.pokemonRecords.length,1);assert.equal(g.state.pokemonRecords[0].name,'Pikachu');assert.equal(g.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(g.state.interactionEvents[0].status,'resolved');
 assert.equal(api.execute(g,'a',cmd).duplicate,true);assert.equal(g.state.pokemonRecords.length,1);
 const forged=structuredClone(g.state);forged.globalPokemonRules.pikachu.status='Banned';assert.ok(require('../referee-save-guard').snapshotConflict(g,forged));
 const changed=structuredClone(g);changed.state.pokemonRecords[0].name='Raichu';assert.equal(api.execute(changed,'host',{command:'undo-consequences',sessionId:id,requestId:'undo',expectedVersion:changed.version}).ok,false);
 g=run(g,'host',{command:'undo-consequences',sessionId:id});assert.equal(g.state.pokemonRecords.length,0);assert.deepEqual(g.state.globalPokemonRules,original.state.globalPokemonRules||{});assert.equal(g.victoryRoad.rolls[0].rewardStatus,'pending');assert.equal(g.state.interactionEvents[0].status,'open');
 g=run(g,'host',{command:'undo-last',sessionId:id});assert.equal(g.pandaemoniumBallots[id].stage,'roller');
});
test('application rejects stale eligibility; Unban submissions enforce ownership and pool',()=>{
 let {g,id}=voted();g.state.globalPokemonRules={pikachu:{name:'Pikachu',status:'Banned'}};assert.equal(api.execute(g,'a',{command:'apply-ballot',sessionId:id,requestId:'apply',expectedVersion:g.version}).ok,false);
 ({g,id}=voted());g=run(g,'a',{command:'apply-ballot',sessionId:id});assert.equal(api.execute(g,'a',{command:'choose-unbans',sessionId:id,playerId:'b',speciesKeys:['pikachu','eevee'],requestId:'bad',expectedVersion:g.version}).status,403);
 assert.equal(api.execute(g,'a',{command:'choose-unbans',sessionId:id,playerId:'a',speciesKeys:['pikachu','ralts'],requestId:'bad',expectedVersion:g.version}).ok,false);
});
test('all abstain and no existing Bans completes without fabricating an acquisition',()=>{
 let g=fixture();g=run(g,'a',start(g));const id=Object.keys(g.pandaemoniumBallots)[0];
 for(const playerId of ['b','c','a'])g=run(g,playerId,{command:'lock',sessionId:id,playerId,allocations:[]});
 g=run(g,'a',{command:'apply-ballot',sessionId:id});
 for(const playerId of ['a','b','c'])g=run(g,playerId,{command:'choose-unbans',sessionId:id,playerId,speciesKeys:[]});
 g=run(g,'a',{command:'acquire',sessionId:id});assert.equal(g.state.pokemonRecords.length,0);assert.equal(g.victoryRoad.rolls[0].rewardStatus,'completed');
});
test('direct acquisition allows already-owned species and preserves other copies and Restricts',()=>{
 let {g,id}=voted();g.state.pokemonRecords=[{id:'existing',name:'Pikachu',trainerId:'b',rosterType:'Active',status:'Active'}];
 g.state.lingeringStatuses=[{id:'restrict',type:'restrict',targetPokemonName:'Pikachu',status:'active',series:'Kanto',gym:1,durationGyms:2}];const restrict=structuredClone(g.state.lingeringStatuses[0]);
 g=run(g,'a',{command:'apply-ballot',sessionId:id});for(const playerId of ['a','b','c'])g=run(g,playerId,{command:'choose-unbans',sessionId:id,playerId,speciesKeys:['pikachu','eevee']});
 g=run(g,'a',{command:'acquire',sessionId:id,speciesKey:'pikachu'});assert.equal(g.state.pokemonRecords.length,2);assert.equal(g.state.pokemonRecords[0].trainerId,'b');assert.deepEqual(g.state.lingeringStatuses,[restrict]);
});
