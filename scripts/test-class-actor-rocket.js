'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {actions,pending,battle,visit,stick,muscle,send,done,settle,reload,gymId}=require('./actor-rocket-fixture');
const api=require('../class-stick-up'),copies=require('../class-actor-response'),roles=require('../class-actor-roles');
const project=require('../private-gameplay-delivery').project;
const actor=g=>g.state.classStateByPlayerId.b;
const last=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const inventory=g=>g.state.players.map(p=>p.inventory.map(i=>i.id));
const balances=g=>g.state.players.map(p=>p.balance);
const undo=(g,d=last(g))=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version});
function restore(g,before){
  for(let i=0;i<14&&last(g)?.id!==last(before)?.id;i++)g=done(undo(g));
  assert.equal(last(g)?.id,last(before)?.id);
  assert.deepEqual(actor(g),actor(before));
  assert.deepEqual(inventory(g),inventory(before));
  assert.deepEqual(balances(g),balances(before));
  assert.deepEqual(g.state.moneyLedger||[],before.state.moneyLedger||[]);
  return g;
}
const execute=(g,c,user='bob')=>require('../player-team-commands').execute(g,user,c,new Date().toISOString());
const declare=(g,inventoryId='tm')=>({command:'stick-up',sourceId:'actor',visitId:'graveyard-b',playerId:'b',
  ownerId:'c',inventoryId,expectedVersion:g.version,requestId:'role'});
function commit(g,c){
  assert.equal(execute(g,c,'alice').status,403);
  assert.equal(execute(g,{...c,expectedVersion:g.version-1}).ok,false);
  const saved=done(execute(g,c));
  assert.ok(execute(saved,c).duplicate);
  assert.equal(execute(saved,{...c,playerId:'a'},'alice').ok,false);
  return saved;
}
const suppressed=g=>{
  const next=reload(g);
  next.state.modifierInstances=[{id:'off',modifierId:'classless-gym',gymKey:gymId,status:'active'}];
  return next;
};
const rows=view=>view.byPlayer.flatMap(p=>p.rows.filter(r=>r.actorRole&&r.key.startsWith('class:rocket-grunt.')));
function guidance(g){
  const owner=rows(project(g,'bob').effectStatus);
  assert.deepEqual(rows(require('../effect-delivery').project(g,'bob')),owner);
  assert.deepEqual(rows(project(g,'alice').effectStatus),[]);
  return owner;
}
test('Grunt Muscle uses final forms, individual Elite steps and locked membership only while battle is live',()=>{
  const g=battle(),s=g.state,team=s.battleTeams[gymId].b,phase=s.phaseState[gymId];
  const original=reload(team),mon=reload(s.pokemonRecords);
  const amounts=()=>guidance(g)[0].bonuses?.map(r=>r.amount)||[];
  assert.equal(guidance(g)[0].key,'class:'+muscle);
  assert.deepEqual(amounts(),[6,3]);
  assert.deepEqual(team,original);
  assert.deepEqual(s.pokemonRecords,mon);
  assert.deepEqual(rows(project(suppressed(g),'bob').effectStatus),[]);
  assert.equal(api.view(g,'b'),undefined);
  assert.deepEqual(s.players[1].inventory,[]);
  phase.battlePhase.substep='teamPreview';
  assert.deepEqual(amounts(),[]);
  phase.battlePhase.substep='battleDataReporting';
  team.lockedSlots.pop();
  team.lockedSlots[0].selectedBattleSpecies='Squirtle';
  assert.deepEqual(amounts(),[3]);
  s.modifierInstances=[{gymKey:gymId,modifierId:'power-creep',status:'active'}];
  assert.deepEqual(amounts(),[6]);
  phase.currentPhase=s.currentPhase='battle-results';
  assert.deepEqual(amounts(),[]);
  phase.currentPhase=s.currentPhase='battle';
  roles.replace(s,'b',stick,false,'lost');
  assert.equal(guidance(g)[0].key,'class:'+stick);
  assert.deepEqual(amounts(),[]);
});
test('Stick-Up cannot backfill an earlier visit, survive suppression or reopen after the next Action',()=>{
  const g=actions();
  assert.equal(api.view(suppressed(g),'b'),undefined);
  assert.equal(api.view(actions({noVisit:true}),'b'),undefined);
  for(const start of [stick,muscle]){
    const old=actions({role:start});
    roles.replace(old.state,'b',muscle,false,'change');
    roles.replace(old.state,'b',stick,false,'again');
    assert.equal(api.view(old,'b'),undefined);
  }
  visit(g.state,'b','frontier');
  assert.equal(api.view(g,'b'),undefined);
});
for(const [id,price] of [['tm',2000],['copy',3000]])test('Role charges once for the exact '+id+' plus Payday, persists and reverses',()=>{
  const g=actions({fee:true}),c=declare(g,id);
  assert.equal(guidance(g)[0].status,'ready');
  assert.equal(project(g,'alice').stickUps.some(o=>o.playerId==='b'),false);
  for(const inventoryId of ['excluded','absent'])assert.equal(execute(g,{...c,inventoryId}).ok,false);
  const short=reload(g);short.state.players[1].balance=price+999;
  assert.equal(execute(short,c).ok,false);
  const opened=commit(g,c),d=last(opened);
  assert.equal(d.roleId,stick);
  assert.equal(d.roleOrigin,actor(g).actorRoles.current.origin);
  assert.equal(actor(opened).actorRoles.current.spent,false);
  const saved=settle(opened);
  assert.deepEqual(inventory(saved)[1],[id]);
  assert.deepEqual(balances(saved),[10000,9000-price,11000]);
  assert.equal(api.view(saved,'b'),undefined);
  assert.equal(undo(saved,d).ok,false);
  assert.deepEqual(api.view(restore(saved,g),'b'),api.view(g,'b'));
});
test('Quick Change requires a successful rival use and a live own visit, pays in full and shares that visit',()=>{
  const g=settle(pending({fee:true})),[offer]=copies.offers(g,'b');
  assert.equal(offer.mode,'quick');
  assert.deepEqual(copies.offers(settle(pending({noVisit:true})),'b'),[]);
  const c={command:'actor-copy',mode:'quick',playerId:'b',eventId:offer.eventId,performance:{ownerId:'c',inventoryId:'copy'},
    expectedVersion:g.version,requestId:'repeat'};
  const stale=reload(g);visit(stale.state,'b','frontier');
  assert.equal(execute(stale,c).ok,false);
  const opened=commit(g,c),saved=settle(opened);
  assert.deepEqual(inventory(saved),[['item'],['copy'],['tm','excluded']]);
  assert.deepEqual(balances(saved),[6000,6000,12000]);
  assert.equal(api.view(saved,'b'),undefined);
  assert.equal(copies.offers(restore(saved,g),'b')[0].mode,'quick');
});
function steal(g,extra={}){
  const [o]=copies.offers(g,'b');
  assert.equal(o.mode,'steal');
  assert.deepEqual(o.followUps,[muscle]);
  const {ownerId='c',inventoryId='copy',...terms}=extra;
  return {command:'actor-copy',mode:'steal',playerId:'b',eventId:o.eventId,followUp:muscle,
    stickTarget:{picks:[{ownerId,inventoryId}],visitId:'graveyard-b',fee:0,amount:0,...terms},requestId:'actor',expectedVersion:g.version};
}
test('Spotlight reuses the pending root, checks visit and exact inventory, keeps committed cash and both visit uses',()=>{
  const g=pending({fee:true}),c=steal(g);
  assert.deepEqual(copies.offers(pending({noVisit:true}),'b'),[]);
  assert.deepEqual(copies.offers(suppressed(g),'b'),[]);
  for(const extra of [{visitId:'graveyard-a'},{ownerId:'a'},{inventoryId:'excluded'},{fee:1000},{cost:0}])
    assert.equal(execute(g,steal(g,extra)).ok,false);
  const stale=reload(g);
  stale.state.players[2].inventory.find(i=>i.id==='copy').reserved=true;
  assert.equal(execute(stale,c).ok,false);
  const opened=commit(g,c),decision=last(opened);
  assert.equal(execute(opened,{...c,stickTarget:{...c.stickTarget,inventoryId:'item'}}).ok,false);
  assert.equal(opened.state.interactionEvents.length,1);
  const root=opened.state.interactionEvents[0];
  assert.equal(root.id,c.eventId);
  assert.equal(root.payload.actorCopy.originalPlayerId,'a');
  assert.equal(root.payload.inventoryRecordId,'copy');
  assert.equal(actor(opened).spotlight,1);
  assert.equal(actor(opened).actorRoles.current.id,muscle);
  const original=g.undoFoundation.decisions.find(d=>d.type==='undoStickUp');
  assert.equal(undo(opened,original).ok,false);
  const missing=reload(opened);
  require('../provisional-declaration-runtime').actionGymState(missing.state).playerVisits.b=[];
  assert.ok(api.dependencyLost(opened,missing));
  const saved=settle(opened);
  assert.equal(undo(saved,decision).ok,false);
  assert.deepEqual(inventory(saved),[[],['copy'],['item','tm','excluded']]);
  assert.deepEqual(balances(saved),[6000,10000,11000]);
  const recopy=reload(saved);
  roles.replace(recopy.state,'b',stick,false,'again');
  assert.equal(api.view(recopy,'b'),undefined);
  assert.equal(api.view(recopy,'a'),undefined);
  const restored=restore(saved,g);
  assert.deepEqual(restored.state.interactionEvents,g.state.interactionEvents);
  assert.deepEqual(steal(restored).stickTarget,c.stickTarget);
});
test('Spotlight carries paid Dirty Tricks to two distinct earlier visitors without granting Infamy',()=>{
  const g=pending({paired:true,fee:true});
  const a={ownerId:'d',inventoryId:'second'},b={ownerId:'c',inventoryId:'copy'};
  for(const picks of [[a],[a,a],[b,{...b,inventoryId:'item'}]])assert.equal(execute(g,steal(g,{picks})).ok,false);
  const opened=commit(g,steal(g,{picks:[a,b]})),root=opened.state.interactionEvents[0];
  assert.deepEqual(root.payload.targetPlayerIds,['d','c']);
  assert.deepEqual(root.payload.resourceSelections,[{playerId:'d',resourceId:'second'},{playerId:'c',resourceId:'copy'}]);
  const saved=settle(opened);
  assert.deepEqual(inventory(saved)[1],['second','copy']);
  assert.deepEqual(balances(saved),[4000,10000,11000,10000]);
  assert.equal(saved.state.doubleMajor.byPlayerId.a.infamy.current,1);
  assert.equal(actor(saved).infamy,undefined);
  assert.deepEqual(restore(saved,g).state.doubleMajor,g.state.doubleMajor);
  const resolved=settle(g),offer=copies.offers(resolved,'b')[0];
  assert.equal(offer.mode,'quick');
  const fresh=commit(resolved,{command:'actor-copy',playerId:'b',mode:'quick',eventId:offer.eventId,
    performance:b,requestId:'repeat',expectedVersion:resolved.version});
  assert.equal(fresh.state.interactionEvents.at(-1).payload.dirtyTricks,undefined);
  assert.deepEqual(inventory(settle(fresh))[1],['copy']);
});
for(const tm of [true,false])test('Spotlight locks the paid '+(tm?'TM':'Item')+' category with no new base charge',()=>{
  const g=pending({asset:tm?'tm':'item'}),inventoryId=tm?'tm':'copy',other=tm?'copy':'tm';
  g.state.players[1].balance=0;
  const before=reload(g),offer=copies.offers(g,'b')[0].stickUp;
  assert.deepEqual(offer.categories,[tm?'TM':'ITEM']);
  assert.ok(offer.options.every(r=>r.type===offer.categories[0]));
  for(const amount of [0,1000,-1000]){
    assert.equal(execute(g,steal(g,{inventoryId:other,amount})).ok,false);
  }
  assert.deepEqual(g,before);
  const opened=commit(g,steal(g,{inventoryId}));
  assert.deepEqual(balances(opened),[tm?8000:7000,0,10000]);
  assert.deepEqual(opened.state.moneyLedger,g.state.moneyLedger);
  const saved=settle(opened);
  assert.deepEqual(inventory(saved)[1],[inventoryId]);
  restore(saved,g);
  const blocked=reload(g);
  blocked.state.players[2].inventory=blocked.state.players[2].inventory.filter(r=>r.type!==offer.categories[0]);
  assert.deepEqual(copies.offers(blocked,'b'),[]);
});
test('Spotlight cannot exchange an Item and TM for two TMs with Dirty Tricks',()=>{
  const g=pending({paired:true});
  g.state.players[3].inventory.push({id:'other',type:'ITEM',name:'Leftovers'});
  const picks=[{ownerId:'c',inventoryId:'tm'},{ownerId:'d',inventoryId:'second'}];
  assert.equal(execute(g,steal(g,{picks})).ok,false);
  assert.equal(actor(g).spotlight,2);
});
test('An immune rival stops the transfer and the negated use cannot trigger Quick Change',()=>{
  const g=actions({fee:true});
  g.state.players[2].inventory.push({type:'TOKEN',id:'immune',name:'Immunity',tokenDefinitionId:'immunity'});
  const opened=done(send(g,'stick-up',{sourceId:'rocket',visitId:'graveyard-a',ownerId:'c',inventoryId:'item'}));
  const activityId=opened.state.liveTable.currentPendingEventId;
  const response=require('../referee-response-command').apply(opened,{playerId:'c',inventoryRecordId:'immune',activityId,
    promptId:'event:'+activityId,expectedVersion:opened.version,requestId:'defend'});
  const ready=require('./referee-response-fixture').passAll(done(response));
  const saved=done(require('../referee-response-resolution').apply(ready,{activityId,promptId:response.response.promptStepId,
    playerId:'c',expectedVersion:ready.version,requestId:'immune'}));
  assert.deepEqual(balances(saved),[6000,10000,11000]);
  assert.deepEqual(copies.offers(saved,'b'),[]);
  assert.equal(saved.state.interactionEvents[0].resolution,'negated');
  restore(saved,g);
});
for(const tm of [true,false])test('Only a new Payday fee requires cash for a paid '+(tm?'TM':'Item'),()=>{
  const g=actions({paired:true,fee:true});
  if(!tm)Object.assign(g.state.players[3].inventory.find(r=>r.id==='second'),{type:'ITEM',name:'Leftovers'});
  let opened=done(send(g,'stick-up',{sourceId:'rocket',visitId:'graveyard-a',inventoryId:'second',ownerId:'d'}));
  const event=opened.state.interactionEvents[0],promptId='event:'+event.id;
  for(let i=0;i<4;i++){
    const playerId=opened.state.interactionEvents[0].promptPriority[promptId].currentPriorityPlayerId;
    if(playerId==='b')break;
    opened=done(require('../referee-pass-command').apply(opened,{activityId:event.id,promptId,playerId,requestId:'pass-'+i,expectedVersion:opened.version}));
  }
  const inventoryId=tm?'tm':'copy';
  const c=steal(opened,{inventoryId,fee:1000});
  const short=reload(opened);short.state.players[1].balance=999;
  assert.equal(execute(short,c).ok,false);
  const taken=commit(opened,c),saved=settle(taken);
  assert.deepEqual(balances(saved),[tm?8000:7000,9000,11000,10000]);
  assert.deepEqual(inventory(saved)[1],[inventoryId]);
  restore(saved,opened);
});
for(const mode of ['role','steal','pair'])test('Guardian Angel protects an exact Stick-Up target and preserves costs · '+mode,()=>{
  const g=mode==='role'?actions({fee:true}):pending({fee:true,paired:mode==='pair'});
  g.state.lingeringStatuses.push(require('../guardian-angel').apply({...g.state,gym:2},{id:'angel',playerId:'c'},new Date().toISOString()).effect);
  const picks=[{ownerId:'c',inventoryId:'copy'},{ownerId:'d',inventoryId:'second'}];
  const opened=commit(g,mode==='role'?declare(g):steal(g,mode==='pair'?{picks}:{}));
  const waiting=settle(opened),activityId=opened.state.liveTable.currentPendingEventId;
  const cmd={activityId,playerId:'c',requestId:'protect',expectedVersion:waiting.version,pokemonIds:['c']};
  const defend=user=>require('../guardian-choice').execute(waiting,user,cmd,new Date().toISOString());
  assert.equal(defend('bob').ok,false);
  const saved=done(defend('carol'));
  if(mode==='pair')assert.deepEqual(inventory(saved),[[],['second'],inventory(g)[2],[]]);
  else assert.deepEqual(inventory(saved),inventory(g));
  assert.deepEqual(balances(saved),balances(opened));
  restore(saved,g);
});
