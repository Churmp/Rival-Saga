'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../bulletin-commands.js'),undo=require('../undo-commands.js'),data=require('../bulletin-quest-data.js');
function fixture(){const [title,description]=data.bulletinQuestBank.easy[0];return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',balance:1000}],bulletinBoardSessions:[{id:'visit',playerId:'a',series:'Kanto',gym:3,status:'active',confirmed:true,quests:[{id:'quest',difficulty:'easy',title,description,reward:999999,status:'active',completed:false,paid:false}]}],log:[]}};}
const c={command:'complete',playerId:'a',questId:'quest',requestId:'claim',expectedVersion:1};

test('Bulletin Insider keeps three of six, preserves rerolls and replay, and enforces next-Gym lockout',()=>{
 const timing=require('../provisional-declaration-runtime.js');let g=fixture();g.state.bulletinBoardSessions=[];
 g.state.players[0].perks=['Quest Log'];g.state.players[0].inventory=[];
 g.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'bulletin-board',series:'Kanto',gym:3,status:'active'}];
 const reserve=()=>{timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];timing.reserveDestination(g.state,{playerId:'a',locationId:'bulletin-board',serviceId:'bulletin-board-take-quests',actionNumber:1,requestId:'reserve'+g.version},'now');};
 const run=(command,questId)=>commands.execute(g,'actor',{command,playerId:'a',...(questId?{questId}:{}),requestId:command+g.version,expectedVersion:g.version},'now');
 const apply=(command,questId)=>{const r=run(command,questId);assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));};
 const undoLast=()=>{const d=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1),r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo'+g.version,expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));};
 reserve();apply('start');
 const original=structuredClone(g.state.bulletinBoardSessions[0].quests);
 assert.equal(original.length,6);assert.equal(g.state.bulletinBoardSessions[0].actionCost,1);
 assert.equal(run('confirm').ok,false);assert.equal(run('reroll',original[0].id).ok,false);
 for(let i=0;i<3;i++){
   apply('discard',original[i].id);
   assert.equal(g.state.bulletinBoardSessions[0].questLogSelectionPending,i<2);
 }
 assert.equal(run('discard',original[3].id).ok,false);
 const forged=structuredClone(g.state);forged.bulletinBoardSessions[0].bulletinInsider=false;
 assert.ok(commands.snapshotConflict(g,forged));
 apply('reroll',original[3].id);assert.equal(g.state.bulletinBoardSessions[0].freeRerollUsed,true);
 const replacement=structuredClone(g.state.bulletinBoardSessions[0].quests[0]);
 assert.equal(run('reroll',replacement.id).ok,false);
 apply('confirm');assert.equal(timing.actionDecisionContext(g.state).operation,null);
 assert.equal(run('start').ok,false);
 undoLast();undoLast();
 apply('reroll',original[3].id);assert.deepEqual(g.state.bulletinBoardSessions[0].quests[0],replacement);undoLast();
 for(let i=0;i<3;i++)undoLast();
 assert.deepEqual(g.state.bulletinBoardSessions[0].quests,original);
 undoLast();reserve();apply('start');assert.deepEqual(g.state.bulletinBoardSessions[0].quests,original);
 const blocked=structuredClone(g);blocked.state.gym=4;
 assert.match(commands.execute(blocked,'actor',{command:'start',playerId:'a',requestId:'blocked',expectedVersion:blocked.version},'later').error,/unavailable this Gym/);
});
test('Quest payout uses catalog reward, persists, retries once, grants free visit and host undo refunds',()=>{
 let g=fixture(),r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));assert.equal(g.state.players[0].balance,3000);assert.equal(g.state.bulletinBoardSessions[0].freeNextGymVisit,true);assert.equal(commands.execute(g,'actor',c,'now').duplicate,true);assert.equal(commands.execute(g,'actor',{...c,requestId:'again',expectedVersion:g.version},'now').status,409);
 const d=g.undoFoundation.decisions.at(-1),u={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version};assert.equal(undo.execute(g,'actor',u,'later').status,403);r=undo.execute(g,'host',u,'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,1000);assert.equal(r.game.state.bulletinBoardSessions[0].quests[0].status,'active');assert.equal(r.game.state.moneyLedger.length,0);
});
test('Quest failure pays nothing and invalid actor, draft, catalog and version are rejected',()=>{
 const g=fixture();assert.equal(commands.execute(g,'host',c,'now').status,403);assert.equal(commands.execute(g,'actor',{...c,expectedVersion:0},'now').status,409);
 let r=commands.execute(g,'actor',{...c,command:'fail'},'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,1000);assert.equal(r.game.state.bulletinBoardSessions[0].quests[0].status,'failed');
 g.state.bulletinBoardSessions[0].confirmed=false;assert.equal(commands.execute(g,'actor',c,'now').status,409);g.state.bulletinBoardSessions[0].confirmed=true;g.state.bulletinBoardSessions[0].quests[0].title='fake';assert.equal(commands.execute(g,'actor',c,'now').status,409);
});

test('Bulletin start preserves revealed draft through host undo and restores earned free visit',()=>{
 const timing=require('../provisional-declaration-runtime.js');
 for(const free of [false,true]){
 let g=fixture();g.state.bulletinBoardSessions=free?[{id:'prior',playerId:'a',series:'Kanto',gym:2,status:'completed',completedAll:true,freeNextGymVisit:true}]:[];
 const reserve=()=>{const gym=timing.actionGymState(g.state,{create:true});gym.turnOrderPlayerIds=['a'];timing.reserveDestination(g.state,{playerId:'a',locationId:'bulletin-board',serviceId:'bulletin-board-take-quests',actionNumber:1,requestId:'reserve'},'now');};reserve();
 const run=()=>commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'start'+g.version,expectedVersion:g.version},'now');let r=run();assert.equal(r.ok,true,r.error);g=r.game;const visit=g.state.bulletinBoardSessions[0];assert.equal(visit.quests.length,3);assert.equal(visit.actionCost,free?0:1);assert.equal(run().status,409);
 const quests=structuredClone(visit.quests),d=g.undoFoundation.decisions.at(-1);r=undo.execute(JSON.parse(JSON.stringify(g)),'host',{command:'undo',decisionId:d.id,requestId:'undo-visit',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=r.game;if(free)assert.equal(g.state.bulletinBoardSessions[0].freeVisitUsedBy,undefined);reserve();r=run();assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.bulletinBoardSessions[0].quests,quests);
 }
});

test('Draft discard, free and paid rerolls undo with retained replacement and exact Token refund',()=>{
 const timing=require('../provisional-declaration-runtime.js');let g=fixture();g.state.bulletinBoardSessions=[];g.state.players[0].perks=['Quest Log'];g.state.players[0].inventory=[{id:'reroll-owned',name:'Reroll',type:'TOKEN'}];timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];timing.reserveDestination(g.state,{playerId:'a',locationId:'bulletin-board',serviceId:'bulletin-board-take-quests',actionNumber:1,requestId:'reserve'},'now');
 const run=(command,questId)=>commands.execute(g,'actor',{command,playerId:'a',questId,requestId:command+g.version,expectedVersion:g.version},'now');let r=commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'start',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;
 const first=g.state.bulletinBoardSessions[0].quests[0].id;assert.equal(run('reroll',first).status,409);r=run('discard',first);assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.bulletinBoardSessions[0].quests.length,3);
 const original=g.state.bulletinBoardSessions[0].quests[0].id;r=run('reroll',original);assert.equal(r.ok,true,r.error);g=r.game;const replacement=structuredClone(g.state.bulletinBoardSessions[0].quests[0]);assert.equal(g.state.players[0].inventory.length,1);
 const undoLast=()=>{const d=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1),r=undo.execute(JSON.parse(JSON.stringify(g)),'host',{command:'undo',decisionId:d.id,requestId:'undo'+g.version,expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=r.game;};undoLast();r=run('reroll',original);assert.equal(r.ok,true,r.error);g=r.game;assert.deepEqual(g.state.bulletinBoardSessions[0].quests[0],replacement);
 r=run('reroll',replacement.id);assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.players[0].inventory.length,0);undoLast();assert.equal(g.state.players[0].inventory[0].id,'reroll-owned');
});

test('Confirmation finishes the Action but keeps quests active, undoes and blocks forged saves',()=>{
 const timing=require('../provisional-declaration-runtime.js');let g=fixture();g.state.bulletinBoardSessions=[];timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];timing.reserveDestination(g.state,{playerId:'a',locationId:'bulletin-board',serviceId:'bulletin-board-take-quests',actionNumber:1,requestId:'reserve'},'now');g=commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'start',expectedVersion:g.version},'now').game;
 const before=structuredClone(g.state),r=commands.execute(g,'actor',{command:'confirm',playerId:'a',requestId:'confirm',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.bulletinBoardSessions[0].confirmed,true);assert.equal(g.state.bulletinBoardSessions[0].status,'active');assert.equal(timing.actionDecisionContext(g.state).operation,null);
 const ordinary=structuredClone(g.state);ordinary.bulletinBoardSessions[0].rerollTokensUsed=[];assert.equal(commands.snapshotConflict(g,ordinary),'');
 for(const change of [s=>s.bulletinBoardSessions[0].quests[0].reward=99999,s=>s.bulletinBoardSessions=[],s=>s.bulletinBoardSessions.push(structuredClone(s.bulletinBoardSessions[0])),s=>timing.actionGymState(s).actionOperations[0].status='resolving']){const forged=structuredClone(g.state);change(forged);assert.ok(commands.snapshotConflict(g,forged));}
 const check=g.undoFoundation.decisions.at(-1),cleaned=structuredClone(g);timing.actionGymState(cleaned.state).destinationCommit=null;assert.equal(require('../bulletin-draft.js').reason(cleaned,check),'');timing.actionGymState(cleaned.state).destinationCommit={id:'new',status:'accepted'};assert.ok(require('../bulletin-draft.js').reason(cleaned,check));
 const d=g.undoFoundation.decisions.at(-1),u=undo.execute(JSON.parse(JSON.stringify(g)),'host',{command:'undo',decisionId:d.id,requestId:'undo-confirm',expectedVersion:g.version},'later');assert.equal(u.ok,true,u.error);assert.deepEqual(u.game.state.bulletinBoardSessions,before.bulletinBoardSessions);assert.deepEqual(timing.actionGymState(u.game.state),timing.actionGymState(before));
});
