'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../bulletin-commands.js'),undo=require('../undo-commands.js'),data=require('../bulletin-quest-data.js');
function fixture(){const [title,description]=data.bulletinQuestBank.easy[0];return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',balance:1000}],bulletinBoardSessions:[{id:'visit',playerId:'a',series:'Kanto',gym:3,status:'active',confirmed:true,quests:[{id:'quest',difficulty:'easy',title,description,reward:999999,status:'active',completed:false,paid:false}]}],log:[]}};}
const c={command:'complete',playerId:'a',questId:'quest',requestId:'claim',expectedVersion:1};

test('City Bulletin Insider keeps three of six, preserves rerolls and replay, without a Vending lockout',()=>{
 const timing=require('../provisional-declaration-runtime.js');let g=fixture();g.state.bulletinBoardSessions=[];
 g.state.players[0].perks=['Quest Log'];g.state.players[0].inventory=[];
 const city=require('../victory-road-city');g.state.gym=2;const award=city.apply(g.state,{id:'insider',gateId:'city',sliceId:'bulletin-board-insider',playerId:'a',sliceAcceptedAt:'now'},undefined,'now');g.state=award.state;g.state.gym=3;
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
 undoLast();assert.equal(city.reason(g.state,award.grant),'');reserve();apply('start');assert.deepEqual(g.state.bulletinBoardSessions[0].quests,original);
 assert.equal(g.state.bulletinBoardSessions[0].cityGrantId,award.grant.id);assert.match(city.reason(g.state,award.grant),/visits/);const rules=require('../temporary-vending-rules');g.state.gym=4;assert.equal(rules.upgradeActive(g.state,'a','bulletin-board'),true);assert.equal(rules.locationBlocked(g.state,'a','bulletin-board'),false);g.state.gym=6;assert.equal(rules.upgradeActive(g.state,'a','bulletin-board'),false);
});
test('Insider Gym 9 award carries for three Gyms, with private grant source protected',()=>{
 const g=fixture(),city=require('../victory-road-city'),rules=require('../temporary-vending-rules');g.state.gym=9;const a=city.apply(g.state,{id:'carry',gateId:'city',sliceId:'bulletin-board-insider',sliceAcceptedAt:'now',playerId:'a'},undefined,'now');assert.equal(rules.upgradeActive(a.state,'a','bulletin-board'),false);city.bindNextSeries(a.state,'Kanto','Johto');a.state.series='Johto';a.state.gym=3;assert.equal(rules.upgradeActive(a.state,'a','bulletin-board'),true);a.state.gym=4;assert.equal(rules.upgradeActive(a.state,'a','bulletin-board'),false);g.state.bulletinBoardSessions[0].cityGrantId='real';const changed=structuredClone(g.state);changed.bulletinBoardSessions[0].cityGrantId='forged';assert.ok(commands.snapshotConflict(g,changed));
});
