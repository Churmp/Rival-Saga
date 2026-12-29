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
const automation=require('../bulletin-automation');
function sacrifice(s){
  s.actionServiceSessions=[{playerId:'a',series:s.series,gym:s.gym,locationId:'graveyard',sacrificeLocked:true,sacrifices:[{id:'mon'}]}];
}
test('Reject manual outcome commands and pay only confirmed official quests once',()=>{
  const g=fixture(),s=g.state,v=s.bulletinBoardSessions[0];
  for(const command of ['complete','fail'])assert.equal(commands.execute(g,'actor',{...c,command},'now').status,400);
  assert.equal(commands.execute(g,'host',c,'now').status,403);
  sacrifice(s);
  v.confirmed=false;
  assert.deepEqual(automation.reconcile(s,'now','action'),[]);
  v.confirmed=true;
  const client=structuredClone(s);
  const changes=automation.reconcile(s,'now','action');
  automation.apply(client,changes);automation.apply(client,changes);
  assert.deepEqual(client,s);
  assert.equal(s.players[0].balance,3000);
  assert.equal(s.log[0].ledgerEntryId,s.moneyLedger[0].id);
  assert.deepEqual(automation.reconcile(JSON.parse(JSON.stringify(s)),'later','action'),[]);
  s.actionServiceSessions=[];
  automation.reconcile(s,'later','action');
  assert.equal(s.players[0].balance,1000);
  assert.equal(s.moneyLedger.length,0);
  assert.equal(s.log.length,0);
  assert.equal(v.quests[0].status,'active');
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
 r=run('reroll',replacement.id);assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.players[0].inventory.length,0);
 const settle=()=>{
   assert.deepEqual(g.state.bulletinBoardSessions[0].quests[0],replacement);
   g=require('./referee-response-fixture').passAll(JSON.parse(JSON.stringify(g)));
   const event=g.state.interactionEvents[0];
   const resolved=require('../referee-resolution-command').apply(g,{requestId:'resolve-'+g.version,expectedVersion:g.version,activityId:event.id,promptId:'event:'+event.id,playerId:'a'},'later');
   assert.ok(resolved.ok,resolved.error);g=resolved.game;
   const next=g.state.bulletinBoardSessions[0].quests[0];
   assert.notEqual(next.id,replacement.id);
   const reversed=undo.execute(g,'host',{command:'undo-referee-use',decisionId:g.undoFoundation.decisions.at(-1).id,requestId:'undo-ref-'+g.version,expectedVersion:g.version},'later');
   assert.ok(reversed.ok,reversed.error);g=reversed.game;
   assert.equal(g.postRollWindows.some(w=>w.source.kind==='bulletin'&&w.status==='decision'),false);
   assert.deepEqual(g.state.bulletinBoardSessions[0].quests[0],replacement);
   assert.equal(g.state.players[0].inventory[0].id,'reroll-owned');
   return next;
 };
 const paid=settle();
 g.state.players[0].perks.push('Reroll');
 r=run('reroll',replacement.id);assert.ok(r.ok,r.error);g=r.game;
 assert.equal(require('../perk-runtime').rerollRemaining(g.state,'a'),2);
 assert.deepEqual(settle(),paid);
 assert.equal(require('../perk-runtime').rerollRemaining(g.state,'a'),3);
});

test('Confirmation finishes the Action but keeps quests active, undoes and blocks forged saves',()=>{
 const timing=require('../provisional-declaration-runtime.js');let g=fixture();g.state.bulletinBoardSessions=[];timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];timing.reserveDestination(g.state,{playerId:'a',locationId:'bulletin-board',serviceId:'bulletin-board-take-quests',actionNumber:1,requestId:'reserve'},'now');g=commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'start',expectedVersion:g.version},'now').game;
 const before=structuredClone(g.state),r=commands.execute(g,'actor',{command:'confirm',playerId:'a',requestId:'confirm',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.bulletinBoardSessions[0].confirmed,true);assert.equal(g.state.bulletinBoardSessions[0].status,'active');assert.equal(timing.actionDecisionContext(g.state).operation,null);
 const ordinary=structuredClone(g.state);ordinary.bulletinBoardSessions[0].rerollTokensUsed=[];assert.equal(commands.snapshotConflict(g,ordinary),'');
 for(const change of [s=>s.bulletinBoardSessions[0].quests[0].reward=99999,s=>s.bulletinBoardSessions=[],s=>s.bulletinBoardSessions.push(structuredClone(s.bulletinBoardSessions[0])),s=>timing.actionGymState(s).actionOperations[0].status='resolving']){const forged=structuredClone(g.state);change(forged);assert.ok(commands.snapshotConflict(g,forged));}
 const check=g.undoFoundation.decisions.at(-1),cleaned=structuredClone(g);timing.actionGymState(cleaned.state).destinationCommit=null;assert.equal(require('../bulletin-draft.js').reason(cleaned,check),'');timing.actionGymState(cleaned.state).destinationCommit={id:'new',status:'accepted'};assert.ok(require('../bulletin-draft.js').reason(cleaned,check));
 const d=g.undoFoundation.decisions.at(-1),u=undo.execute(JSON.parse(JSON.stringify(g)),'host',{command:'undo',decisionId:d.id,requestId:'undo-confirm',expectedVersion:g.version},'later');assert.equal(u.ok,true,u.error);assert.deepEqual(u.game.state.bulletinBoardSessions,before.bulletinBoardSessions);assert.deepEqual(timing.actionGymState(u.game.state),timing.actionGymState(before));
});

test('Advance Payment reduces quest cash at the authoritative completion boundary',()=>{
 const g=fixture();require('./advance-payment-fixture')(g.state,'a');sacrifice(g.state);automation.reconcile(g.state,'now','action');const money=g.state.moneyLedger[0];assert.equal(money.amount,Math.floor(data.bulletinQuestRewards.easy/10)*5);assert.equal(g.state.players[0].balance,1000+money.amount);assert.deepEqual(automation.reconcile(g.state,'later','action'),[]);
});

function quest(title) {
  const [difficulty,rows] = Object.entries(automation.pool).find(([,rows]) => rows.some(([t]) => t === title));
  return {id:title,title,description:rows.find(([t]) => t === title)[1],difficulty,status:'active',paid:false,completed:false,reward:data.bulletinQuestRewards[difficulty]};
}

test('Initial 21 objectives pay on recorded evidence and roll back with their sources',()=>{
  const s=fixture().state,v=s.bulletinBoardSessions[0];
  const context={series:s.series,gym:s.gym,playerId:'a'};
  v.quests=Object.values(automation.pool).flat().filter(([title])=>!Object.hasOwn(require("../bulletin-gameplay").rules,title) && !Object.hasOwn(require("../battle-replay").rules,title) && !Object.hasOwn(require("../bulletin-predictions").rules,title) && !Object.hasOwn(require("../bulletin-review").rules,title)).map(([title])=>quest(title));
  assert.equal(v.quests.length,21);
  v.priorVisitIds=['before'];
  s.actionPhaseState={selections:{'Kanto-G3':{playerVisits:{a:[{id:'before',locationId:'graveyard'},{id:'one',locationId:'shop'},{id:'two',locationId:'shop'}]}}}};
  assert.deepEqual(automation.reconcile(s,'start','action'),[]);
  s.v2={actionPhaseBySeriesId:{Kanto:{actions:[{...context,id:'route',type:'route-exploration'}]}}};
  sacrifice(s);
  s.actionServiceSessions.push({...context,locationId:'ranger-base',rental:{pokemon:{id:'p4'}}});
  s.rosterAcquisitions=[0,1,2].map(i=>({...context,pokemonId:'p'+i}));
  const team=(kos,alive)=>kos.map((n,i)=>({pokemonId:'p'+i,kos:n,alive:i<alive}));
  for(let i=0;i<4;i++)s.players.push({id:'rival'+i});
  s.battleRecords=[[6,0,0,0,0,0],[1,1,1,1,1,1],[1,1,1,1,1],[2,0,0,0,0]].map((kos,i)=>({
    ...context,id:'b'+i,player1Id:'a',player2Id:'rival'+i,winnerId:'a',
    player1Pokemon:team(kos,[6,6,5,1][i]),player2Pokemon:team([0,0,0,0,0,0],0)
  }));
  automation.reconcile(s,'results','battle');
  assert.deepEqual(v.quests.filter(q=>!q.paid).map(q=>q.title),['No Passengers']);
  s.battleRecords[3].player1Pokemon=team([2,0,0,0,0,1],1);
  automation.reconcile(s,'edit','battle');
  assert.deepEqual(v.quests.filter(q=>!q.paid).map(q=>q.title),['Short-Handed']);
  s.battleRecords.forEach(r=>r.undone=true);
  s.actionServiceSessions=[];s.v2={};
  automation.reconcile(s,'undo','action');
  assert.equal(s.moneyLedger.length,0);
  assert.equal(s.players[0].balance,1000);
});

test('Artist stays in the pool without retroactively changing earlier payouts',()=>{
  const s=fixture().state,v=s.bulletinBoardSessions[0];
  const [title,description]=data.bulletinQuestBank.easy.find(([t])=>t==='Artist');
  Object.assign(v.quests[0],{title,description});
  const settled={...v.quests[0],id:'done',status:'completed',paid:true,completed:true};
  v.quests.push(settled);
  automation.reconcile(s,'now','action');
  assert.equal(v.quests[0].title,'Artist');
  assert.equal(v.quests[0].paid,false);
  assert.deepEqual(v.quests[1],settled);
  assert.deepEqual(automation.reconcile(s,'later','action'),[]);
});

test('Confirmation includes earlier Gym evidence and host undo returns the draft and cash together',()=>{
  const g=fixture(),s=g.state,timing=require('../provisional-declaration-runtime');
  s.bulletinBoardSessions=[];s.players[0].inventory=[];
  timing.actionGymState(s,{create:true}).turnOrderPlayerIds=['a'];
  timing.reserveDestination(s,{playerId:'a',locationId:'bulletin-board',serviceId:'bulletin-board-take-quests',actionNumber:1,requestId:'reserve'},'now');
  require('../bulletin-visit').start(g,'a','now');
  s.bulletinBoardSessions[0].quests=['Help Me','Participant','Contender'].map(quest);
  sacrifice(s);
  const result=commands.execute(g,'actor',{command:'confirm',playerId:'a',requestId:'confirm',expectedVersion:g.version},'now');
  assert.equal(result.game.state.players[0].balance,3000);
  const saved=JSON.parse(JSON.stringify(result.game)),d=saved.undoFoundation.decisions.at(-1);
  const forged=structuredClone(saved.state);forged.moneyLedger=[];
  assert.ok(commands.snapshotConflict(saved,forged));
  const reversed=undo.execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'reverse',expectedVersion:saved.version},'later');
  assert.equal(reversed.ok,true,reversed.error);
  assert.equal(reversed.game.state.players[0].balance,1000);
  assert.deepEqual(reversed.game.state.bulletinBoardSessions,s.bulletinBoardSessions);
  assert.deepEqual(reversed.game.state.moneyLedger,[]);
});

for(const count of [3,4,6])for(const winner of ['original','reroll'])test('Bulletin Lucky Break · '+count+' quests, keep '+winner+', private replay and correction',()=>{
 const timing=require('../provisional-declaration-runtime'),lucky=require('../perk-lucky-break'),draft=require('../bulletin-draft');
 let g=fixture(),serial=0;g.state.bulletinBoardSessions=[];
 Object.assign(g.state.players[0],{perks:count===3?['Lucky Break']:['Lucky Break','Quest Log'],inventory:[]});
 if(count===6)g.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'bulletin-board',series:'Kanto',gym:3,status:'active'}];
 const reserve=()=>{
   timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];
   timing.reserveDestination(g.state,{playerId:'a',locationId:'bulletin-board',serviceId:'bulletin-board-take-quests',actionNumber:1,requestId:'reserve'+g.version},'now');
 };
 const session=()=>g.state.bulletinBoardSessions[0];
 const cmd=(command,questId)=>({command,playerId:'a',...(questId?{questId}:{}),requestId:'quest-'+(++serial),expectedVersion:g.version});
 const run=(c,user='actor')=>commands.execute(g,user,c,'now');
 const apply=(command,questId)=>{
   const c=cmd(command,questId),r=run(c);assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));
   assert.ok(run(c).duplicate);assert.equal(run({...c,questId:'forged'}).ok,false);
 };
 const back=()=>{
   const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
   const r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo'+g.version,expectedVersion:g.version},'later');
   assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));
 };
 reserve();apply('start');
 const original=structuredClone(session().quests),id=original[1].id;
 assert.equal(original.length,count);
 assert.equal(run(cmd('lucky-quest',id),'host').status,403);
 assert.equal(run({...cmd('lucky-quest',id),expectedVersion:1}).ok,false);
 assert.equal(run({...cmd('lucky-quest',id),candidate:original[0]}).ok,false);
 apply('lucky-quest',id);
 const candidate=draft.luckyOffers(g,['a'])[0].candidate;
 assert.deepEqual(draft.luckyOffers(g,['b']),[]);
 assert.ok(!JSON.stringify(g.state).includes(candidate.id));
 assert.ok(!original.some(q=>q.title===candidate.title));
 assert.equal(lucky.availableForPlayer(g.state,'a'),false);
 for(const other of ['confirm','discard','reroll','lucky-quest','keep-quest-original','keep-quest-reroll'])
   assert.equal(run(cmd(other,original[0].id)).ok,false);
 const forged=structuredClone(g.state);delete forged.bulletinBoardSessions[0].luckyBreak;
 assert.ok(commands.snapshotConflict(g,forged));
 apply('keep-quest-'+winner,id);
 const expected=original.slice();if(winner==='reroll')expected[1]=candidate;
 assert.deepEqual(session().quests,expected);
 assert.equal(session().freeRerollUsed,false);
 assert.deepEqual(draft.luckyOffers(g,['a']),[]);
 assert.equal(lucky.availableForPlayer(g.state,'a'),false);
 back();assert.deepEqual(draft.luckyOffers(g,['a'])[0].candidate,candidate);
 back();assert.ok(lucky.availableForPlayer(g.state,'a'));
 back();reserve();apply('start');apply('lucky-quest',id);
 assert.deepEqual(draft.luckyOffers(g,['a'])[0].candidate,candidate);
 back();
 while(session().quests.length>3){
   apply('discard',session().quests.at(-1).id);
   assert.equal(run(cmd('lucky-quest',id)).ok,false);
 }
 apply('reroll',id);
 const fresh=session().quests[1].id;
 assert.ok(session().freeRerollUsed);
 assert.equal(run(cmd('lucky-quest',original[0].id)).ok,false);
 apply('lucky-quest',fresh);apply('keep-quest-'+winner,fresh);
 assert.equal(session().rerollTokensUsed.length,0);
 apply('confirm');assert.ok(session().confirmed);
 assert.equal(lucky.availableForPlayer(g.state,'a'),false);
 assert.ok(lucky.availableForPlayer({...g.state,gym:4},'a'));
});
