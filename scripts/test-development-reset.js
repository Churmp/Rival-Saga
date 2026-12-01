'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const reset=require('../development-reset.js');
const authority=require('../room-authority.js');
const fixture=()=>({id:'qa',name:'QA',version:4,members:[{userId:'host',role:'owner',playerId:'custom-seat'},{userId:'other',role:'player'}],roomAdmission:'password',roomAccessSecret:{hash:'keep'},state:{series:'Johto',gym:8,players:[{id:'custom-seat',name:'Player One',balance:5000},{id:'second',name:'Second',siteUserId:'other'}],testingTools:{freeMode:true},ruleset:{custom:true}},undoFoundation:{old:true},serverLockedTeams:{old:true},temporaryActionReceipts:[{}],activity:[{}]});
test('Development reset preserves seats/admission and removes all old gameplay caches; reload/retry safe',()=>{
  const game=fixture(),before=structuredClone(game),c={command:'reset',expectedVersion:4,requestId:'reset-1'};
  const r=reset.execute(game,'host',c,'now');assert.equal(r.ok,true);assert.deepEqual(game,before);
  assert.equal(r.game.state.series,'Kanto');assert.equal(r.game.state.players[0].balance,0);
  assert.equal(authority.trainerOwnerId(r.game,'custom-seat'),'host');assert.equal(authority.trainerOwnerId(r.game,'second'),'other');
  assert.deepEqual(r.game.roomAccessSecret,game.roomAccessSecret);assert.equal(r.game.state.testingTools.freeMode,true);
  for(const k of ['undoFoundation','serverLockedTeams','temporaryActionReceipts'])assert.equal(r.game[k],undefined);
  assert.deepEqual(r.game.activity,[]);assert.equal(reset.execute(JSON.parse(JSON.stringify(r.game)),'host',c,'later').duplicate,true);
});
test('Development reset rejects non-owner, missing auth and stale requests without mutation',()=>{
  const game=fixture(),before=structuredClone(game);
  for(const [user,version,status] of [['',4,401],['other',4,403],['host',3,409]])assert.equal(reset.execute(game,user,{command:'reset',expectedVersion:version,requestId:'x'},'now').status,status);
  assert.deepEqual(game,before);
});
