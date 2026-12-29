"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-window-commands');
const fixture=()=>({version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:5,currentPhase:'start',players:[{id:'a',name:'Alice',trainerClass:'Mystic',inventory:[{id:'kept'}]}],classStateByPlayerId:{a:{shrineUses:1}},pokemonRecords:[],log:[]}});
const request=()=>({command:'recover',requestId:'recover',expectedVersion:1,gymKey:'Kanto:G5',playerId:'a',className:'Mystic',obtainedSeries:'Kanto',obtainedGym:2,obtainedPhase:'action',note:'Confirmed from our session notes.'});
test('Host recovery persists attested history without grants, retries exactly once and supports source undo',()=>{
 const g=fixture(),before=structuredClone(g),body=request(),r=api.execute(g,'host',body,'now');assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);
 const next=JSON.parse(JSON.stringify(r.game)),owned=next.state.classStateByPlayerId.a;
 assert.equal(owned.shrineUses,1);assert.deepEqual(next.state.players[0].inventory,g.state.players[0].inventory);assert.deepEqual(next.state.pokemonRecords,[]);
 assert.equal(owned.timelineRecovery.source,'host-attested');assert.equal(owned.timelineRecovery.acquisitionTimestampUnknown,true);
 assert.equal(require('../class-lifecycle').inspect(next.state,'a').ageAtGymStart,3);
 next.version++;assert.equal(api.execute(next,'host',body,'later').duplicate,true);
 assert.equal(api.execute(next,'host',{...body,note:'different'},'later').ok,false);
 const d=next.undoFoundation.decisions[0];assert.equal(require('../class-history-manual').reason(next,d),'');
 require('../class-history-manual').reverse(next,d);assert.deepEqual(next.state.classStateByPlayerId.a,g.state.classStateByPlayerId.a);assert.equal(next.state.players[0].trainerClassInstanceId,undefined);
});
test('Recovery rejects unauthorized, stale, future, incomplete and conflicting history atomically',()=>{
 const g=fixture();assert.equal(api.execute(g,'guest',request(),'now').status,403);
 for(const edit of [b=>b.expectedVersion=0,b=>b.obtainedGym=6,b=>b.obtainedSeries='Unknown',b=>b.obtainedPhase='',b=>b.note='',b=>b.className='Sage']){
  const body=request();edit(body);const before=structuredClone(g);assert.equal(api.execute(g,'host',body,'now').ok,false);assert.deepEqual(g,before);
 }
 g.state.classStateByPlayerId.a.obtainedGym=3;assert.equal(api.execute(g,'host',request(),'now').ok,false);
 delete g.state.classStateByPlayerId.a.obtainedGym;g.state.classStateByPlayerId.a.instanceId='one';g.state.players[0].trainerClassInstanceId='two';assert.equal(api.execute(g,'host',request(),'now').ok,false);
 g.state.players[0].trainerClassInstanceId='one';g.state.classAcquisitions=[{classInstanceId:'one',targetPlayerId:'a',status:'completed'}];assert.equal(api.execute(g,'host',request(),'now').ok,false);
 const future={...request(),obtainedGym:5,obtainedPhase:'shop'};assert.equal(api.execute(fixture(),'host',future,'now').ok,false);
});
test('Painter timing restores its acquisition lock, not Toolkit rewards; preparation blocks undo',()=>{
 const g=fixture();g.state.players[0].trainerClass='Painter';const r=api.execute(g,'host',{...request(),className:'Painter',obtainedGym:4},'now');assert.equal(r.ok,true,r.reason);
 const next=r.game;assert.equal(next.state.classStateByPlayerId.a.classLock.obtainedGym,4);assert.match(require('../class-lock').reason(next.state,next.state.players[0]),/locked/);
 next.classWindowLedger={gymKey:'Kanto:G5',status:'active',cursor:0,entries:[]};
 assert.ok(require('../class-history-manual').reason(next,next.undoFoundation.decisions[0]));
});
