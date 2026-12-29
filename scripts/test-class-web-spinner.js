'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),rules=require('../server-team-rules');
function fixture(name='Gible'){return {series:'Kanto',gym:3,currentPhase:'battle',phaseState:{'Kanto:G3':{currentPhase:'battle',battlePhase:{substep:'teamBuilding'}}},players:[{id:'a',trainerClass:'Bug Catcher',trainerClassInstanceId:'bug',inventory:[],badgePoints:20},{id:'b',trainerClass:'Sage',inventory:[]}],pokemonRecords:[{id:'mon',name,trainerId:'a',status:'Active',rosterType:'Active'}],lingeringStatuses:[]};}
const options=s=>rules.createAccess(s).legalMoveOptionsForPokemon(s.pokemonRecords[0],s.players[0]);
test('Web Spinner supplies Sticky Web through canonical shared move access without permanent mutations',()=>{
 for(const name of ['Gible','Scyther']){const s=fixture(name),before=structuredClone(s);const move=options(s).find(m=>m.name==='Sticky Web');assert.equal(move?.sourceLabel,'Web Spinner');assert.deepEqual(s,before);assert.ok(options(JSON.parse(JSON.stringify(s))).some(m=>m.name==='Sticky Web'));}
 assert.equal(options(fixture('Pikachu')).some(m=>m.name==='Sticky Web'),false);
});
test('Web Spinner follows ownership and current Class suppression; natural Sticky Web survives Class loss',()=>{
 for(const change of [s=>s.players[0].trainerClass='Sage',s=>s.pokemonRecords[0].trainerId='b',s=>s.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}}]]){const s=fixture();change(s);assert.equal(options(s).some(m=>m.name==='Sticky Web'),false);}
 const s=fixture('Shuckle');s.players[0].trainerClass='Sage';assert.ok(options(s).some(m=>m.name==='Sticky Web'));
});
test('Server set validation accepts Web Spinner only while its Class access is valid',()=>{
 const s=fixture(),build={slots:[{pokemonRecordId:'mon',selectedBattleSpecies:'Gible',moves:['Sticky Web'],ability:'Sand Veil',assignedBadgePoints:0}]};
 assert.deepEqual(rules.accessIssues(s,'a',build),[]);s.players[0].trainerClass='Sage';assert.ok(rules.accessIssues(s,'a',build).some(i=>/unavailable move/.test(i.message)));
 s.players[0].trainerClass='Bug Catcher';assert.deepEqual(rules.accessIssues(s,'a',build),[]);
});

for(const secondary of [false,true])test(`Web Spinner survives owner Team Lock and reload, remains private, and rejects invalidated access (${secondary?'secondary':'primary'})`,()=>{
 const s=fixture();s.phaseState['Kanto:G3'].battlePhase.substep='teamPreparation';s.players[0].siteUserId='alice';s.teambuilder={activeBuildByPlayerId:{a:'build'},buildsByPlayerId:{a:[{id:'build',playerId:'a',series:'Kanto',gym:3,slots:[{pokemonRecordId:'mon',selectedBattleSpecies:'Gible',moves:['Sticky Web'],ability:'Sand Veil'}]}]}};
 if(secondary){
  s.players[0].trainerClass='Firebreather';s.players[0].trainerClassInstanceId='fire';
  const source=require('./double-major-test-fixture')(s,'a','Bug Catcher');
  s.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class',suppressedClassInstanceId:'fire'}}];
  assert.ok(options(s).some(move=>move.name==='Sticky Web'));
  const targeted=structuredClone(s);targeted.lingeringStatuses[0].payload.suppressedClassInstanceId=source.instanceId;
  assert.ok(!options(targeted).some(move=>move.name==='Sticky Web'));
 }
 const g={version:1,members:[{userId:'host',role:'owner'},{userId:'alice'}],state:s},c={command:'submit-team',playerId:'a',gymId:'Kanto:G3',buildId:'build',requestId:'web-lock',expectedVersion:1},api=require('../player-team-commands');
 const before=structuredClone(g);assert.equal(api.execute(g,'host',c,new Date().toISOString()).status,403);
 const r=api.execute(g,'alice',c,new Date().toISOString());assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);const saved=JSON.parse(JSON.stringify(r.game));assert.deepEqual(saved.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.moves,['Sticky Web']);assert.equal(api.execute(saved,'alice',c,new Date().toISOString()).duplicate,true);
 assert.doesNotMatch(JSON.stringify(require('../player-delivery').project(saved,'host')),/Sticky Web/);
 const lost=structuredClone(g);lost.state.players[0].trainerClass='Sage';if(secondary)lost.state.modifierInstances[0].status='expired';
 assert.equal(api.execute(lost,'alice',c,new Date().toISOString()).ok,false);
});
