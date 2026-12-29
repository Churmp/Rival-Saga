'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../open-leads'),teams=require('../player-team-commands'),format=require('../format-team-commands');
const {fixture,command}=require('./format-team-test-fixture'),now='2026-12-04T18:00:00Z',gymId='Kanto:G2';
function setup(formats=false){
 let g=fixture();g.state.modifierInstances=[{id:'leads',modifierId:'open-leads',gymKey:gymId,status:'active'}];
 if(!formats){g.state.lingeringStatuses=[];g.state.teambuilder.buildsByPlayerId.a[0].slots.splice(6);}
 for(const id of formats?['a']:['a','b','c']){const r=teams.execute(g,id,command(g,id),now);assert.equal(r.ok,true,r.error);g=r.game;}
 const r=require('../battle-preparation-commands').reveal(g,{userId:'host'},{command:'reveal-preview',gymId,requestId:'preview',expectedVersion:g.version},now);
 assert.equal(r.ok,true,r.error);return formats?r.game:open(r.game);
}
function open(g){const r=api.open(g,{userId:'host'},{gymId,requestId:'open',expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);return r.game;}
const choose=(g,id,pokemonId=id+'0',extra={})=>({command:'choose-open-lead',playerId:id,gymId,pokemonId,requestId:'lead-'+id,expectedVersion:g.version,...extra});
test('Open Leads privately collects final Party choices and reveals simultaneously with safe retries',()=>{
 let g=setup(),before=structuredClone(g);assert.ok(api.pending(g));
 assert.equal(api.execute(g,'b',choose(g,'a'),now).status,403);
 assert.equal(api.execute(g,'a',choose(g,'a','b0'),now).ok,false);
 assert.deepEqual(g,before);
 for(const id of ['a','b']){const r=api.execute(g,id,choose(g,id),now);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords,g.state.pokemonRecords);g=r.game;}
 const privateView=api.project(g,'c');assert.deepEqual(privateView.leads,[]);assert.equal(privateView.trainers[0].selected,undefined);
 assert.equal(api.project(g,'a').trainers[0].selected,'a0');
 assert.match(api.lineupError(g,'a',['a0']),/Finish/);
 const c=choose(g,'c'),r=api.execute(g,'c',c,now);assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));
 assert.equal(api.project(g,'').leads.length,3);assert.equal(api.pending(g),false);
 assert.equal(api.project(g,'a').trainers[0].selected,'a0');
 assert.equal(api.project(g,'c').trainers[0].selected,undefined);
 assert.equal(api.project(g,'').trainers[0].selected,undefined);
 assert.equal(api.execute(g,'c',c,now).duplicate,true);
 assert.equal(api.execute(g,'c',{...c,pokemonId:'c1'},now).ok,false);
 assert.equal(api.lineupError(g,'a',['a0','a1','a2','a3']),'');assert.match(api.lineupError(g,'a',['a1','a2']),/must be included/);
});
test('Lead selection waits until Late Registration, Open Roster and Free Agent finish',()=>{
 let g=setup(true);assert.equal(api.record(g),null);
 for(const id of ['a','b','c']){const r=format.execute(g,id,command(g,id,'format-party',id==='a'?{pokemonIds:['a0','a1','a2','a3','a4','a5']}:{}),now);assert.equal(r.ok,true,r.error);g=r.game;}
 assert.equal(api.record(g),null);
 const r=format.execute(g,'b',command(g,'b','format-keep-party'),now);assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.formatTeamLedger[gymId].stage,'completed');g=open(g);assert.ok(api.record(g));
 assert.deepEqual(api.project(g,'a').trainers[0].pool.map(p=>p.id),['a0','a1','a2','a3','a4','a5']);
});
test('Unfinished choices cannot be skipped or forged; expired sources stop enforcing leads',()=>{
 const g=setup(),next=structuredClone(g.state);next.phaseState[gymId].battlePhase.substep='rivalBattles';
 assert.match(api.snapshotConflict(g,next),/before battling/);
 assert.match(api.snapshotConflict(g,{...g.state,openLeadLedger:{}}),/server command/);
 g.state.modifierInstances[0].status='expired';assert.equal(api.project(g,'a'),null);assert.equal(api.lineupError(g,'a',[]),'');
});
