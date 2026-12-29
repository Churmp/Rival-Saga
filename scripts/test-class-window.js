"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-window-commands'),wheel=require('../rebrand-acquisition');
function fixture(){return {version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:1,currentPhase:'start',players:[{id:'a',name:'Alice',siteUserId:'alice',trainerClass:'',inventory:[]},{id:'b',name:'Bob',siteUserId:'bob',trainerClass:'',inventory:[]}],pokemonRecords:[],interactionEvents:[],lingeringStatuses:[],log:[]}};}
const input=(g,command,playerId='')=>({command,playerId,gymKey:`${g.state.series}:G${g.state.gym}`,requestId:`${command}:${g.version}`,expectedVersion:g.version});
test('New-game snapshots remain valid but cannot fabricate a Class window',()=>{
 assert.equal(api.snapshotConflict({state:null},{}),'');assert.ok(api.snapshotConflict({state:null},{classWindow:{status:'complete'}}));
});
function apply(g,user,command,playerId=''){const r=api.execute(g,user,input(g,command,playerId),'now');assert.equal(r.ok,true,r.reason);r.game.version++;return r.game;}
function acquire(g,user,name){const s=g.state.classAcquisitions.find(s=>s.status==='awaiting-roll');let r=wheel.execute(g,user,{command:'roll',playerId:s.controllerPlayerId,sessionId:s.id,requestId:'roll-'+s.id,expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;g.state.classAcquisitions.find(x=>x.id===s.id).rolls.at(-1).result=name;r=wheel.execute(g,user,{command:'lock',playerId:s.controllerPlayerId,sessionId:s.id,requestId:'lock-'+s.id,expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);return r.game;}
test('Host Controls cancels a pending initial Class Reroll, refunds once and preserves the first result', () => {
 const original = apply(fixture(), 'host', 'start'), session = original.state.classAcquisitions[0];
 const g = wheel.execute(original, 'alice', { command:'roll', playerId:'a', sessionId:session.id,
   requestId:'initial', expectedVersion:original.version }, 'now').game;
 const token = { id:'reroll', name:'Reroll Token', type:'TOKEN' };
 g.state.players[0].inventory.push(token);
 const pending = require('../referee-route-reroll').declare(g, { playerId:'a', sessionId:session.id }, token, 'now');
 const host = {id:'host'}, controls = require('../host-controls');
 const id = controls.metadata(pending, host).options.pendingClassReroll;
 const preview = {command:'preview',action:'cancel-class-reroll',recordId:id,reason:'Recover stalled Reroll',requestId:'repair',expectedVersion:pending.version};
 assert.equal(controls.execute(pending,{id:'alice'},preview,'now').status,403);
 const response = structuredClone(pending);
 response.state.interactionEvents.find(row=>row.id===id).responses.push({type:'pass'});
 assert.match(controls.execute(response,host,preview,'now').error,/Undo recorded responses/);
 const planned = controls.execute(pending,host,preview,'now');
 assert.equal(planned.ok,true,planned.error);
 assert.equal(planned.data.savedClass,undefined);
 const command = {command:'apply',requestId:preview.requestId};
 const applied = controls.execute(planned.game,host,command,'now');
 assert.equal(applied.ok,true,applied.error);
 assert.deepEqual(applied.game.state.players[0].inventory,[token]);
 assert.deepEqual(applied.game.state.classAcquisitions,g.state.classAcquisitions);
 assert.equal(applied.game.postRollWindows[0].status,'decision');
 assert.equal(controls.execute(applied.game,host,command,'later').duplicate,true);
 const kept = wheel.execute(applied.game,'host',{command:'lock',playerId:'a',sessionId:session.id,
   requestId:'keep-saved-initial',expectedVersion:applied.game.version},'now');
 assert.equal(kept.ok,true,kept.error);
});
test('Initial assignments, owner-only free reroll, serial seats, durable retry and exact Gym-entry aging',()=>{
 let g=fixture();assert.equal(api.execute(g,'alice',input(g,'start'),'now').status,403);
 const request=input(g,'start');g=apply(g,'host','start');assert.equal(api.execute(g,'host',request,'later').duplicate,true);
 assert.equal(g.state.classWindow.currentPlayerId,'a');const sid=g.state.classAcquisitions[0].id;
 const requestFor=command=>({command,sessionId:sid,playerId:'a',requestId:command,expectedVersion:g.version});
 g=wheel.execute(g,'alice',requestFor('roll'),'now').game;
 g.state.classAcquisitions[0].rolls[0].result='Blackbelt';
 const free=requestFor('free-roll');
 assert.equal(wheel.execute(g,'bob',free,'now').status,403);
 assert.ok(wheel.execute(g,'host',{...free,hostDecision:true},'now').ok);
 g=JSON.parse(JSON.stringify(wheel.execute(g,'alice',free,'now').game));
 assert.equal(wheel.execute(g,'alice',free,'later').duplicate,true);
 assert.equal(wheel.execute(g,'alice',{...requestFor('free-roll'),requestId:'again'},'now').ok,false);
 assert.notEqual(g.state.classAcquisitions[0].rolls.at(-1).result,'Blackbelt');
 assert.equal(g.state.players[0].trainerClass,'');
 assert.deepEqual(g.state.players[0].inventory,[]);
 const restored=wheel.reverse(g,g.rebrandUndo.at(-1).id);
 assert.equal(restored.state.classWindow.freeAvailable,true);
 assert.equal(restored.state.classAcquisitions[0].rolls.length,1);
 g.state.classAcquisitions[0].rolls.at(-1).result='Firebreather';
 g=wheel.execute(g,'alice',requestFor('lock'),'now').game;
 assert.equal(g.state.players[0].inventory.length,1);
 assert.equal(api.execute(g,'host',input(g,'keep','a'),'now').ok,false);

 assert.equal(api.execute(g,'alice',input(g,'free','a'),'now').ok,false);
 assert.equal(g.state.classWindow.currentPlayerId,'b');g=acquire(g,'bob','Hiker');
 assert.equal(g.state.classWindow.status,'complete');assert.equal(g.state.classStateByPlayerId.a.classAge,0);
 const next={...g.state,currentPhase:'action'};const begun=api.gymEntry(JSON.parse(JSON.stringify(g)),next,'begin');
 assert.equal(begun.classStateByPlayerId.a.classAge,1);assert.equal(begun.classStateByPlayerId.b.classAge,1);assert.equal(g.state.classStateByPlayerId.a.classAge,0);
 const later=structuredClone(g);later.state.gym=2;assert.throws(()=>api.gymEntry(later,{...later.state,currentPhase:'action'},'later'),/Prepare Classes/);
});
test('Host confirmation advances directly and undo restores the current wheel', () => {
 let game = apply(fixture(), 'host', 'start');
 const session = game.state.classAcquisitions[0];
 const roll = { command: 'roll', playerId: 'a', sessionId: session.id, requestId: 'delegated-roll', expectedVersion: game.version };
 assert.equal(wheel.execute(game, 'host', roll, 'now').status, 403);
 assert.equal(wheel.execute(game, 'alice', { ...roll, hostDecision: true }, 'now').status, 403);
 const rolled = wheel.execute(game, 'host', { ...roll, hostDecision: true }, 'now');
 assert.equal(rolled.ok, true, rolled.error);
 game = JSON.parse(JSON.stringify(rolled.game));
 assert.match(game.state.log[0].item, /^Host rolled .* for Alice/);
 assert.equal(wheel.execute(game, 'host', { ...roll, hostDecision: true }, 'later').duplicate, true);
 game.state.classAcquisitions[0].rolls[0].result = 'Sage';
 const locked = wheel.execute(game, 'host', { ...roll, command:'lock', requestId:'host-lock', expectedVersion:game.version }, 'now');
 assert.equal(locked.ok, true, locked.error);
 game = locked.game;
 assert.equal(game.state.log[0].item, 'Host confirmed Sage for Alice.');
 assert.equal(game.state.classWindow.currentPlayerId,'b');
 const restored=wheel.reverse(JSON.parse(JSON.stringify(game)),game.rebrandUndo.at(-1).id);
 assert.equal(restored.classWindowLedger.cursor,0);
 assert.equal(restored.state.classWindow.currentPlayerId,'a');
 assert.equal(restored.state.classAcquisitions.length,1);
 assert.equal(restored.state.classAcquisitions[0].status,'review');
});
test('Known expired Classes use required owner wheels; old timing is not guessed or silently reset',()=>{
 let g=fixture();for(const p of g.state.players)require('../class-change').finalize(g,p.id,p.id==='a'?'Sage':'Hiker',{id:p.id,sourceEventId:p.id,targetPlayerId:p.id},{sourceEventId:p.id,phase:'start',now:'old'});
 g.state.series='Johto';g=apply(g,'host','start');assert.equal(g.state.classAcquisitions.at(-1).sourceKind,'class-expiration');
 assert.throws(()=>api.gymEntry(g,{...g.state,currentPhase:'action'},'now'),/Finish/);
 assert.ok(api.snapshotConflict(g,{...g.state,currentPhase:'action'}));
 const unknown=fixture();unknown.state.players[0].trainerClass='Sage';const before=structuredClone(unknown);
 assert.match(api.execute(unknown,'host',input(unknown,'start'),'now').reason,/verified Class history/);assert.deepEqual(unknown,before);
});
test('Gym 2 skips unchanged Classes on start and mid-window reload, Gym 5 still offers rerolls',()=>{
 const g=fixture();
 for(const p of g.state.players)require('../class-change').finalize(g,p.id,p.id==='a'?'Sage':'Hiker',{id:p.id,sourceEventId:p.id,targetPlayerId:p.id},{sourceEventId:p.id,phase:'start',now:'old'});
 const placements=[{rank:1,playerId:'b'},{rank:2,playerId:'a'}];
 g.state.gymResults=[1,4].map(gym=>({series:'Kanto',gym,finalizedAt:'old',placements}));
 g.state.gym=2;
 const started=apply(g,'host','start');
 assert.equal(started.state.classWindow.status,'complete');
 assert.deepEqual(started.state.classStateByPlayerId,g.state.classStateByPlayerId);
 g.state.openingFlow={stage:'pre-gym',gymKey:'Kanto:G2'};
 api.completeIdleWindow(g);
 assert.equal(g.state.classWindow.status,'complete');
 Object.assign(g.classWindowLedger,{status:'active',cursor:1,entries:[{playerId:'b',done:true},{playerId:'a'}]});
 g.state.classWindow.status='active';
 api.completeIdleWindow(g);
 assert.equal(g.state.classWindow.status,'complete');
 assert.equal(g.classWindowLedger.cursor,2);
 g.state.gym=5;g.state.openingFlow.gymKey='Kanto:G5';
 api.completeIdleWindow(g);
 const fifth=apply(g,'host','start');
 assert.equal(fifth.state.classWindow.freeAvailable,true);
 assert.equal(fifth.state.classWindow.currentPlayerId,'b');
 assert.equal(apply(fifth,'bob','keep','b').state.classWindow.currentPlayerId,'a');
});
test('Painter lock prevents free reroll without trapping Keep; snapshots cannot erase the window',()=>{
 let g=fixture();g.state.players=g.state.players.slice(0,1);require('../class-change').finalize(g,'a','Painter',{id:'p',sourceEventId:'p',targetPlayerId:'a'},{sourceEventId:'p',phase:'start',now:'now'});
 g=apply(g,'host','start');assert.equal(api.execute(g,'alice',input(g,'free','a'),'now').ok,false);
 assert.ok(api.snapshotConflict(g,{...g.state,classWindow:undefined}));assert.equal(g.state.classWindow.status,'complete');
});

test('Host undo reopens Keep via Activity Log; player may request but cannot execute it',()=>{
 let g=fixture();g.state.players=g.state.players.slice(0,1);require('../class-change').finalize(g,'a','Sage',{id:'s',sourceEventId:'s',targetPlayerId:'a'},{sourceEventId:'s',phase:'start',now:'now'});
 g=apply(g,'host','start');g=apply(g,'alice','keep','a');const decision=g.undoFoundation.decisions.at(-1),undo=require('../undo-commands');
 const body={command:'undo',decisionId:decision.id,requestId:'undo-keep',expectedVersion:g.version};
 assert.equal(undo.execute(g,'alice',body,'now').ok,false);
 const request=undo.execute(g,'alice',{...body,command:'request',requestId:'request-keep'},'now');assert.equal(request.ok,true,request.error);
 const r=undo.execute(g,'host',body,'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classWindow.status,'active');assert.equal(r.game.classWindowLedger.cursor,0);
 const advanced=structuredClone(g);advanced.state.currentPhase='action';assert.ok(undo.reason(advanced,decision));
});
test('Unrevealed free wheel can be undone; revealed results cannot be discarded by undoing its source',()=>{
 let g=fixture();g.state.players=g.state.players.slice(0,1);require('../class-change').finalize(g,'a','Sage',{id:'s',sourceEventId:'s',targetPlayerId:'a'},{sourceEventId:'s',phase:'start',now:'now'});
 g=apply(g,'host','start');g=apply(g,'alice','free','a');const d=g.undoFoundation.decisions.at(-1),undo=require('../undo-commands');
 const r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'cancel-free',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classWindow.freeAvailable,true);assert.equal(r.game.state.classAcquisitions.length,0);
 const session=g.state.classAcquisitions[0];const rolled=wheel.execute(g,'alice',{command:'roll',playerId:'a',sessionId:session.id,requestId:'reveal',expectedVersion:g.version},'now');assert.equal(rolled.ok,true,rolled.error);assert.match(undo.reason(rolled.game,d),/revealed/);
 const reverted=wheel.reverse(rolled.game,rolled.game.rebrandUndo.at(-1).id);assert.match(undo.reason(reverted,d),/revealed/);
});
test('Cancelling an unrevealed later seat wheel preserves the previous Keep undo',()=>{
 let g=fixture();for(const p of g.state.players)require('../class-change').finalize(g,p.id,p.id==='a'?'Sage':'Hiker',{id:p.id,sourceEventId:p.id,targetPlayerId:p.id},{sourceEventId:p.id,phase:'start',now:'now'});
 g=apply(g,'host','start');g=apply(g,'alice','keep','a');const keep=g.undoFoundation.decisions.at(-1);
 g=apply(g,'bob','free','b');const free=g.undoFoundation.decisions.at(-1),undo=require('../undo-commands');
 let r=undo.execute(g,'host',{command:'undo',decisionId:free.id,requestId:'cancel-b',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;
 r=undo.execute(g,'host',{command:'undo',decisionId:keep.id,requestId:'reopen-a',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classWindow.currentPlayerId,'a');
});

test('Blackbelt locks before TM selection and cannot reroll after claiming it',()=>{
 let g=apply(fixture(),'host','start');
 const sessionId=g.state.classAcquisitions[0].id;
 const act=(command,extra={})=>wheel.execute(g,'alice',{command,playerId:'a',sessionId,requestId:command,expectedVersion:g.version,...extra},'now');
 g=act('roll').game;
 g.state.classAcquisitions[0].rolls[0].result='Blackbelt';
 assert.equal(act('choose-tm').ok,false);
 g=act('lock').game;
 assert.equal(g.state.classWindow.freeAvailable,false);
 assert.equal(g.state.players[0].trainerClass,'Blackbelt');
 assert.equal(act('free-roll').ok,false);
 const productId=g.state.classAcquisitions[0].requiredEffects.find(t=>t.status==='pending').options[0].id;
 g=JSON.parse(JSON.stringify(act('choose-tm',{productId}).game));
 assert.equal(g.state.players[0].inventory.length,1);
 assert.equal(act('free-roll').ok,false);
 assert.equal(api.execute(g,'alice',input(g,'free','a'),'now').ok,false);
 assert.equal(g.state.classWindow.currentPlayerId,'b');
});

test('Opening Class API persists review, free reroll and final Blackbelt grant',async t=>{
 const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
 const server=await startTemporaryServer('class-lock');
 t.after(()=>stopTemporaryServer(server));
 const {host,owner,request,read,write,base}=await require('./class-d-payout-fixture').seed(server,'class-lock');
 const game=read(), state=game.state;
 Object.assign(state,{gym:1,phase:'start',currentPhase:'start',phaseState:{'Kanto:G1':{currentPhase:'start'}},
   classStateByPlayerId:{},interactionEvents:[],lingeringStatuses:[],activePage:'playerHub',activePlayerId:'ninja'});
 for(const p of state.players){p.trainerClass='';delete p.trainerClassInstanceId;}

 write(game);
 const post=async(route,command,extra={},account=owner,status=200)=>{
   const result=await request(base+'/'+route,{command,requestId:crypto.randomUUID(),expectedVersion:read().version,...extra},account.cookie);
   assert.equal(result.status,status,result.body.error);
 };
 await post('class-window','start',{gymKey:'Kanto:G1'},host);
 const session=read().state.classAcquisitions[0];
 const seat={sessionId:session.id,playerId:session.controllerPlayerId};
 await post('rebrand','roll',seat);
 const forceResult=name=>{
   const saved=read();
   saved.state.classAcquisitions[0].rolls.at(-1).result=name;
   write(saved);
 };
 forceResult('Sage');
 await post('rebrand','free-roll',seat);
 assert.equal(read().state.classWindow.freeUsed,true);
 assert.deepEqual(read().state.players[0].inventory,[]);
 forceResult('Blackbelt');
 await post('rebrand','lock',seat);
 const task=read().state.classAcquisitions[0].requiredEffects.find(t=>t.status==='pending');
 await post('rebrand','choose-tm',{...seat,productId:task.options[0].id});
 assert.notEqual(read().state.classWindow.currentPlayerId,seat.playerId);
 assert.equal(read().state.players[0].inventory.length,1);
 assert.equal(read().state.players[0].trainerClass,'Blackbelt');
});
