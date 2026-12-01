'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../legacy-commands.js'),timing=require('../provisional-declaration-runtime.js'),undo=require('../undo-commands.js');
function fixture(){const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',inventory:[]}],actionServiceSessions:[],log:[]}};timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];timing.reserveDestination(g.state,{playerId:'a',locationId:'legacy-access',serviceId:'legacy-access-visit',actionNumber:1,requestId:'reserve'},'now');return g;}
const c={command:'start',playerId:'a',requestId:'start',expectedVersion:1};
test('Legacy visit spends one shared Action, persists, retries once and host undo refunds',()=>{
 const original=fixture();let r=commands.execute(original,'actor',c,'now');assert.equal(r.ok,true,r.error);const g=JSON.parse(JSON.stringify(r.game)),gym=timing.actionGymState(g.state);assert.equal(timing.actionUsed(gym,'a',g.state),1);assert.equal(g.state.actionServiceSessions[0].locationId,'legacy-access');assert.equal(commands.execute(g,'actor',c,'later').duplicate,true);assert.equal(timing.actionUsed(timing.actionGymState(original.state),'a',original.state),0);
 const d=g.undoFoundation.decisions.at(-1),u={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version};assert.equal(undo.execute(g,'actor',u,'later').status,403);r=undo.execute(g,'host',u,'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.actionServiceSessions.length,0);assert.equal(timing.actionUsed(timing.actionGymState(r.game.state),'a',r.game.state),0);
});
test('Legacy visit rejects wrong actor, stale state, wrong reservation and repeated starts',()=>{
 const g=fixture();assert.equal(commands.execute(g,'host',c,'now').status,403);assert.equal(commands.execute(g,'actor',{...c,expectedVersion:0},'now').status,409);const x=structuredClone(g);timing.actionGymState(x.state).destinationCommit.locationId='ranger-base';assert.equal(commands.execute(x,'actor',c,'now').status,409);
 const next=commands.execute(g,'actor',c,'now').game;assert.equal(commands.execute(next,'actor',{...c,requestId:'second',expectedVersion:next.version},'now').status,409);
});
test('Legacy visit cannot be forged, erased, mutated or completed before its service resolves',()=>{
 const original=fixture(),g=commands.execute(original,'actor',c,'now').game;
 assert.equal(commands.snapshotConflict(g,structuredClone(g.state)),'');assert.ok(commands.snapshotConflict(original,g.state));
 for(const change of [s=>s.actionServiceSessions=[],s=>s.actionServiceSessions[0].selection={resolved:true},s=>timing.actionGymState(s).playerVisits.a[0].actionCost=0]){const x=structuredClone(g.state);change(x);assert.ok(commands.snapshotConflict(g,x));}
 const op=timing.actionDecisionContext(g.state).operation;assert.match(require('../action-operation-readiness.js').completionBlockReason(g.state,op),/Legacy service/);
 const changed=structuredClone(g);changed.state.actionServiceSessions[0].selection={resolved:true};assert.ok(require('../legacy-visit.js').reason(changed,g.undoFoundation.decisions[0]));
});

function funded(){const g=fixture();g.state.players[0].inventory=[1,2,3].map(n=>({id:'ticket'+n,catalogId:'legacy-ticket',name:'Legacy Ticket',type:'TICKET'}));g.state.pokemonRecords=[1,2,3].map(n=>({id:'box'+n,name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Legacy',legacyPool:'battle-box',effectBuffs:[{move:'Steam Eruption'}]}));g.state.pokemonRecords.push({id:'inactive',name:'Eevee',trainerId:'a',status:'Active',rosterType:'Legacy'});return commands.execute(g,'actor',c,'now').game;}
function run(g,command,extra={}){return commands.execute(g,'actor',{command,playerId:'a',requestId:command+g.version,expectedVersion:g.version,...extra},'later');}
function reverse(g){const d=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);const r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo'+g.version,expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);return r.game;}
test('Direct retrieval charges two exact Tickets, preserves development, completes Action and reverses',()=>{
 const g=funded(),r=run(g,'direct',{pokemonId:'box1'});assert.equal(r.ok,true,r.error);let next=JSON.parse(JSON.stringify(r.game));assert.equal(next.state.players[0].inventory.length,1);assert.equal(next.state.pokemonRecords[0].rosterType,'Active');assert.equal(next.state.pokemonRecords[0].effectBuffs[0].move,'Steam Eruption');assert.equal(timing.actionDecisionContext(next.state).operation,null);next=reverse(next);assert.deepEqual(next.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(next.state.players[0].inventory,g.state.players[0].inventory);
});
test('Random reveal charges once and retains offers across choice undo, reveal undo and visit replay',()=>{
 let g=funded(),r=run(g,'random');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));const ids=g.state.actionServiceSessions[0].selection.offerIds;assert.equal(g.state.players[0].inventory.length,2);assert.equal(run(g,'choose',{pokemonId:'inactive'}).status,409);r=run(g,'choose',{pokemonId:ids[0]});assert.equal(r.ok,true,r.error);g=reverse(r.game);assert.equal(g.state.players[0].inventory.length,2);g=reverse(g);assert.equal(g.state.players[0].inventory.length,3);g=reverse(g);
 timing.reserveDestination(g.state,{playerId:'a',locationId:'legacy-access',serviceId:'legacy-access-visit',actionNumber:1,requestId:'again'},'later');g=run(g,'start').game;r=run(g,'random');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.actionServiceSessions[0].selection.offerIds,ids);
});
test('Transfer costs one Ticket, swaps pools and host undo restores both instances',()=>{
 const g=funded(),r=run(g,'transfer',{pokemonId:'inactive',outgoingId:'box1'});assert.equal(r.ok,true,r.error);const next=r.game;assert.equal(next.state.players[0].inventory.length,2);assert.equal(next.state.pokemonRecords[0].legacyPool,'inactive');assert.equal(next.state.pokemonRecords[3].legacyPool,'battle-box');assert.ok(next.state.pokemonRecords.every(p=>p.rosterType==='Legacy'));assert.deepEqual(reverse(next).state.pokemonRecords,g.state.pokemonRecords);
});
test('Insufficient Tickets, forged selections and current team references reject atomically',()=>{
 for(const change of [g=>g.state.players[0].inventory=[],g=>g.state.teambuilder={slots:[{pokemonRecordId:'box1'}]},g=>g.serverLockedTeams={'Kanto:G3':{a:{slots:[{pokemonRecordId:'box1'}]}}}]){const g=funded();change(g);const old=structuredClone(g);assert.equal(run(g,'direct',{pokemonId:'box1'}).status,409);assert.deepEqual(g,old);}
 const g=funded();assert.equal(run(g,'direct',{pokemonId:'inactive'}).status,409);assert.equal(run(g,'choose',{pokemonId:'box1'}).status,409);
});

test('Shared saves cannot change explicit Legacy pools or reverse a paid retrieval',()=>{
 const g=funded(),next=run(g,'direct',{pokemonId:'box1'}).game;
 for(const base of [g,next]){const changed=structuredClone(base.state);changed.pokemonRecords[0].rosterType=changed.pokemonRecords[0].rosterType==='Active'?'Legacy':'Active';assert.ok(commands.snapshotConflict(base,changed));assert.equal(commands.snapshotConflict(base,structuredClone(base.state)),'');}
});

test('Previously granted Legacy Tickets and Tokens can pay without changing their stored identity',()=>{
 for(const item of [{id:'old-ticket',name:'Legacy Ticket',type:'TICKET'},{id:'old-token',name:'Legacy Token',tokenType:'legacy',type:'TOKEN'}]){
 const g=funded();g.state.players[0].inventory=[item];const r=run(g,'random');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].inventory.length,0);assert.deepEqual(reverse(r.game).state.players[0].inventory,[item]);
 }
 for(const item of [{id:'fake',catalogId:'potion',name:'Legacy Ticket'},{id:'fake',name:'Legacy Ticket',type:'TM'}]){const g=funded();g.state.players[0].inventory=[item];assert.equal(run(g,'random').status,409);}
});

test('Existing-save initialization fills capacity once without Action or Ticket cost',()=>{
 const g=fixture();timing.actionGymState(g.state).destinationCommit=null;
 g.state.pokemonRecords=Array.from({length:12},(_,i)=>({id:'old'+i,name:'Pikachu',trainerId:'a',rosterType:'Legacy',status:'Active',effectBuffs:[{move:'Steam Eruption'}]}));
 const r=run(g,'initialize');assert.equal(r.ok,true,r.error);const next=JSON.parse(JSON.stringify(r.game));assert.equal(next.state.pokemonRecords.filter(p=>p.legacyPool==='battle-box').length,8);assert.equal(next.state.pokemonRecords.filter(p=>p.legacyPool==='inactive').length,4);assert.equal(timing.actionUsed(timing.actionGymState(next.state),'a',next.state),0);assert.equal(next.state.players[0].inventory.length,0);assert.ok(next.state.pokemonRecords.every(p=>p.effectBuffs[0].move==='Steam Eruption'));assert.equal(next.state.log[0].undoable,false);
 assert.equal(run(next,'initialize').status,409);const forged=structuredClone(next.state);delete forged.legacyBoxInitializations;assert.ok(commands.snapshotConflict(next,forged));assert.deepEqual(g.state.pokemonRecords.map(p=>p.legacyPool),Array(12).fill(undefined));
});
test('Initialization includes small pools, respects later-Series capacity and refuses existing Legacy activity',()=>{
 for(const [series,count,expected]of [['Kanto',2,2],['Johto',15,11]]){const g=fixture();g.state.series=series;timing.actionGymState(g.state,{create:true}).destinationCommit=null;g.state.pokemonRecords=Array.from({length:count},(_,i)=>({id:'old'+i,name:'Eevee',trainerId:'a',status:'Active',rosterType:'Legacy'}));const r=run(g,'initialize');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords.filter(p=>p.legacyPool==='battle-box').length,expected);}
 const g=funded();assert.equal(run(g,'initialize').status,409);
});
