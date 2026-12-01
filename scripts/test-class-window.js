"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-window-commands'),wheel=require('../rebrand-acquisition');
function fixture(){return {version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:1,currentPhase:'start',players:[{id:'a',name:'Alice',siteUserId:'alice',trainerClass:'',inventory:[]},{id:'b',name:'Bob',siteUserId:'bob',trainerClass:'',inventory:[]}],pokemonRecords:[],interactionEvents:[],lingeringStatuses:[],log:[]}};}
const input=(g,command,playerId='')=>({command,playerId,gymKey:`${g.state.series}:G${g.state.gym}`,requestId:`${command}:${g.version}`,expectedVersion:g.version});
test('New-game snapshots remain valid but cannot fabricate a Class window',()=>{
 assert.equal(api.snapshotConflict({state:null},{}),'');assert.ok(api.snapshotConflict({state:null},{classWindow:{status:'complete'}}));
});
function apply(g,user,command,playerId=''){const r=api.execute(g,user,input(g,command,playerId),'now');assert.equal(r.ok,true,r.reason);r.game.version++;return r.game;}
function acquire(g,user,name){const s=g.state.classAcquisitions.find(s=>s.status==='awaiting-roll');let r=wheel.execute(g,user,{command:'roll',playerId:s.controllerPlayerId,sessionId:s.id,requestId:'roll-'+s.id,expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;g.state.classAcquisitions.find(x=>x.id===s.id).rolls.at(-1).result=name;r=wheel.execute(g,user,{command:'lock',playerId:s.controllerPlayerId,sessionId:s.id,requestId:'lock-'+s.id,expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);return r.game;}
test('Initial assignments, owner-only free reroll, serial seats, durable retry and exact Gym-entry aging',()=>{
 let g=fixture();assert.equal(api.execute(g,'alice',input(g,'start'),'now').status,403);
 const request=input(g,'start');g=apply(g,'host','start');assert.equal(api.execute(g,'host',request,'later').duplicate,true);
 assert.equal(g.state.classWindow.currentPlayerId,'a');g=acquire(g,'alice','Sage');
 assert.equal(api.execute(g,'host',input(g,'keep','a'),'now').status,403);
 g=apply(g,'alice','free','a');g=acquire(g,'alice','Firebreather');
 assert.equal(api.execute(g,'alice',input(g,'free','a'),'now').ok,false);
 g=apply(g,'alice','keep','a');assert.equal(g.state.classWindow.currentPlayerId,'b');g=acquire(g,'bob','Hiker');g=apply(g,'bob','keep','b');
 assert.equal(g.state.classWindow.status,'complete');assert.equal(g.state.classStateByPlayerId.a.classAge,0);
 const next={...g.state,currentPhase:'action'};const begun=api.gymEntry(JSON.parse(JSON.stringify(g)),next,'begin');
 assert.equal(begun.classStateByPlayerId.a.classAge,1);assert.equal(begun.classStateByPlayerId.b.classAge,1);assert.equal(g.state.classStateByPlayerId.a.classAge,0);
 const later=structuredClone(g);later.state.gym=2;assert.throws(()=>api.gymEntry(later,{...later.state,currentPhase:'action'},'later'),/Prepare Classes/);
});
test('Known expired Classes use required owner wheels; old timing is not guessed or silently reset',()=>{
 let g=fixture();for(const p of g.state.players)require('../class-change').finalize(g,p.id,p.id==='a'?'Sage':'Hiker',{id:p.id,sourceEventId:p.id,targetPlayerId:p.id},{sourceEventId:p.id,phase:'start',now:'old'});
 g.state.series='Johto';g=apply(g,'host','start');assert.equal(g.state.classAcquisitions.at(-1).sourceKind,'class-expiration');
 assert.throws(()=>api.gymEntry(g,{...g.state,currentPhase:'action'},'now'),/Finish/);
 assert.ok(api.snapshotConflict(g,{...g.state,currentPhase:'action'}));
 const unknown=fixture();unknown.state.players[0].trainerClass='Sage';const before=structuredClone(unknown);
 assert.match(api.execute(unknown,'host',input(unknown,'start'),'now').reason,/verified Class history/);assert.deepEqual(unknown,before);
});
test('Painter lock prevents free reroll without trapping Keep; snapshots cannot erase the window',()=>{
 let g=fixture();g.state.players=g.state.players.slice(0,1);require('../class-change').finalize(g,'a','Painter',{id:'p',sourceEventId:'p',targetPlayerId:'a'},{sourceEventId:'p',phase:'start',now:'now'});
 g=apply(g,'host','start');assert.match(api.execute(g,'alice',input(g,'free','a'),'now').reason,/locked/);
 assert.ok(api.snapshotConflict(g,{...g.state,classWindow:undefined}));g=apply(g,'alice','keep','a');assert.equal(g.state.classWindow.status,'complete');
});
