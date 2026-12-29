'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const command=require('../class-fully-paralyzed-command');
const results=require('../class-paralysis-bounty');
const access=require('../fully-paralyzed-access');
const {passAll}=require('./referee-response-fixture');
const reload=g=>JSON.parse(JSON.stringify(g));
const infamy=g=>g.state.doubleMajor.byPlayerId.a.infamy;
const statuses=g=>g.state.lingeringStatuses.filter(r=>r.type.startsWith('fully-paralyzed'));
const check=result=>{assert.ok(result.ok,result.error||result.reason);return reload(result.game);};
function fixture(kind='pokemon',stack=false){
  const g=require('./paralysis-bounty-fixture')(),s=g.state;
  require('./double-major-test-fixture')(s,'a','Rival').infamy={current:3,max:5};
  const b=s.players[1];
  b.siteUserId='other';
  g.members.push({userId:'other',role:'player'});
  for(const id of ['second','third'])s.pokemonRecords.push({...structuredClone(s.pokemonRecords.find(p=>p.id==='rival')),id,name:'Abra'});
  const resources={pokemon:'rival'};
  b.inventory=[];
  for(const [type,name] of [['item','Leftovers'],['token','Immunity'],['tm','Ice Beam']]){
    resources[type]=type+'1';
    b.inventory.push({id:type+'1',type:type.toUpperCase(),name,quantity:stack?3:1});
    if(!stack)b.inventory.push({id:type+'2',type:type.toUpperCase(),name});
  }
  const input={playerId:'a',requestId:'activate',expectedVersion:g.version,selections:[{playerId:'b',resources}],
    dirtyTricks:true,extraTarget:{playerId:'b',kind,id:kind==='pokemon'?'second':kind+(stack?'1':'2')}};
  return {g,input};
}
const open=(g,input)=>check(command.execute(g,'owner',input));
function counter(g,choice){
  const activityId=g.state.liveTable.currentPendingEventId;
  const sent=check(require('../referee-response-command').apply(g,{activityId,promptId:'event:'+activityId,
    requestId:'counter',playerId:'b',expectedVersion:g.version,...choice}));
  const ready=passAll(sent);
  const step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
  return check(require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,playerId:'b',
    requestId:'answer',expectedVersion:ready.version}));
}
function resolve(g){
  const ready=passAll(reload(g)),activityId=ready.state.liveTable.currentPendingEventId;
  return check(require('../referee-resolution-command').apply(ready,{activityId,promptId:'event:'+activityId,
    playerId:'a',requestId:'settle',expectedVersion:ready.version}));
}
function undo(g){
  const d=g.undoFoundation.decisions.filter(r=>r.status==='available').at(-1);
  return check(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo:'+d.id,expectedVersion:g.version}));
}
test('Fully Paralyzed validates the resource plan separately and commits exactly the shared Dirty Tricks quote',()=>{
  const targets=require('../declaration-targets');
  const {g,input}=fixture('item',true);
  const quote=game=>targets.payment(game.state,'a',{dirtyTricks:true});
  const price=quote(g);
  assert.ok(price);
  const entry=g.state.doubleMajor.byPlayerId.a;
  assert.equal(price.instanceId,entry.instanceId);
  assert.equal(price.before.current-price.after.current,2);
  const invalid=reload(g);
  invalid.state.players[1].inventory.find(r=>r.id==='item1').quantity=1;
  assert.deepEqual(quote(invalid),price);
  assert.equal(command.execute(invalid,'owner',input).ok,false);
  assert.equal(infamy(invalid).current,3);
  const pending=open(g,input);
  const id=pending.state.liveTable.currentPendingEventId;
  assert.deepEqual(pending.fullyParalyzedDeclarations[id].infamy,price);
  assert.deepEqual(infamy(pending),price.after);
  for(const change of [{infamy:{current:1,max:5}},
    {frozenAbilities:[{instanceId:entry.instanceId,abilityId:'rival.dirty-tricks'}]}]){
    const blocked=reload(g);
    Object.assign(blocked.state.doubleMajor.byPlayerId.a,change);
    assert.equal(quote(blocked),null);
    assert.ok(!results.projectResults(blocked,'owner').fullyParalyzedOpponents[0].dirtyTricks);
    assert.equal(command.execute(blocked,'owner',input).ok,false);
  }
});
test('Fully Paralyzed keeps its extra choice private and charges Infamy and Payday once, with ordered host undo',()=>{
  const {g,input}=fixture();
  require('../token-control-effects').resolvePayday(g.state,{targetPlayerId:'b',actorPlayerId:'b',sourceEffectId:'fee'});
  const option=results.projectResults(g,'owner').fullyParalyzedOpponents[0];
  assert.ok(option.dirtyTricks);
  require('./dirty-tricks-guidance-check')(g,'engineer.fully-paralyzed');
  assert.equal(option.fee,1000);
  assert.deepEqual(results.projectResults(g,'host').fullyParalyzedOpponents,[]);
  assert.equal(command.execute(g,'other',input).status,403);
  for(const extraTarget of [undefined,[],{playerId:'a',kind:'pokemon',id:'bug'},
    ...['rival','missing','item1'].map(id=>({playerId:'b',kind:'pokemon',id})),{playerId:'b',kind:'token',id:'token1'}])
    assert.equal(command.execute(g,'owner',{...input,extraTarget}).ok,false);
  assert.equal(command.execute(g,'owner',{...input,dirtyTricks:false}).ok,false);
  const poor=reload(g);poor.state.players[0].balance=999;
  assert.equal(command.execute(poor,'owner',input).ok,false);
  assert.equal(infamy(poor).current,3);
  const low=reload(g);infamy(low).current=1;
  assert.equal(command.execute(low,'owner',input).ok,false);
  const pending=open(g,input),e=pending.state.interactionEvents[0];
  assert.equal(JSON.stringify(e).includes('second'),false);
  assert.equal(infamy(pending).current,1);
  assert.equal(pending.state.players[0].balance,4000);
  assert.ok(command.execute(pending,'owner',input).duplicate);
  assert.equal(command.execute(pending,'owner',{...input,extraTarget:{...input.extraTarget,id:'third'}}).ok,false);
  const altered=reload(pending);altered.state.interactionEvents[0].payload.dirtyTricks=false;
  assert.throws(()=>command.settle(altered,e.id),/verified/);
  const done=resolve(pending);
  assert.equal(statuses(done).length,5);
  assert.equal(infamy(done).current,2);
  assert.deepEqual(infamy(done).credited,['b']);
  let restored=undo(done);
  assert.equal(statuses(restored).length,0);
  assert.equal(infamy(restored).current,1);
  for(let n=0;n<8&&restored.fullyParalyzedDeclarations[e.id];n++)restored=undo(restored);
  assert.deepEqual(infamy(restored),infamy(g));
  assert.deepEqual(restored.state.players.map(p=>p.balance),g.state.players.map(p=>p.balance));
  assert.ok(results.projectResults(restored,'owner').fullyParalyzedOpponents[0].dirtyTricks);
});
for(const kind of ['item','tm','token'])for(const stack of [true,false])
test('Dirty Tricks disables a second exact '+kind+' only for the next Gym, stack '+stack,()=>{
  const {g,input}=fixture(kind,stack),done=resolve(open(g,input));
  const s=done.state,inventory=s.players[1].inventory;
  const quantities=()=>inventory.filter(row=>row.id.startsWith(kind)).map(item=>access.availableQuantity(s,'b',item));
  assert.deepEqual(quantities(),stack?[3]:[1,1]);
  s.gym=4;assert.deepEqual(quantities(),stack?[1]:[0,0]);
  s.gym=5;assert.deepEqual(quantities(),stack?[3]:[1,1]);
  assert.deepEqual(inventory,g.state.players[1].inventory);
});
test('Correct Plasma Grunt Dirty Trick preserves spent Rival Infamy and Payday',t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const {g,input}=fixture();
  require('./double-major-test-fixture')(g.state,'b','Plasma Grunt');
  require('../token-control-effects').resolvePayday(g.state,{targetPlayerId:'b',actorPlayerId:'b',sourceEffectId:'fee'});
  const done=counter(open(g,input),{classAbility:'dirty-trick',call:'heads'});
  assert.equal(infamy(done).current,1);
  assert.equal(done.state.players[0].balance,4000);
  assert.equal(statuses(done).length,0);
  const pending=undo(done);
  assert.equal(infamy(pending).current,1);
  assert.equal(pending.state.players[0].balance,4000);
});
test('Ordinary Immunity keeps the Dirty Tricks payment and prevents all suppression',()=>{
  const {g,input}=fixture();
  const done=counter(open(g,input),{inventoryRecordId:'token1'});
  assert.equal(infamy(done).current,1);
  assert.equal(statuses(done).length,0);
  assert.equal(done.state.interactionEvents[0].resolution,'negated');
});
test('Teleport trims a spent stack unit and cannot restore it on a later delay',()=>{
  const {g,input}=fixture('item',true);
  Object.assign(g.state.players[1].inventory.find(row=>row.id==='token1'),{name:'Teleport',tokenDefinitionId:'teleport'});
  const pending=open(g,input),original=pending.state.liveTable.currentPendingEventId;
  const delayed=counter(pending,{inventoryRecordId:'token1'}),s=delayed.state;
  s.gym=4;s.phaseState['Kanto:G4']={currentPhase:'battle-results'};
  const item=s.players[1].inventory.find(row=>row.id==='item1');
  item.quantity=1;
  require('../referee-teleport').settle(delayed,{log:[],statuses:[]},new Date().toISOString());
  const returned=s.interactionEvents.find(e=>e.payload.teleportReturn);
  const plan=delayed.fullyParalyzedDeclarations[returned.id].plans[0];
  assert.equal(plan.selected.item,item.id);
  assert.equal(plan.extra,undefined);
  const later=reload(delayed);
  later.state.gym=5;
  later.state.players[1].inventory.find(row=>row.id===item.id).quantity=3;
  const repeated=require('../class-fully-paralyzed').prepareReturn(later,
    {parentEffect:{id:returned.id},consumptionEventId:original},'second-delay');
  assert.equal(repeated.source.plans[0].extra,undefined);
  const done=resolve(delayed);
  assert.equal(statuses(done).filter(row=>row.payload?.resourceId===item.id).length,1);
  assert.equal(infamy(done).current,1);
  assert.equal(statuses(undo(done)).length,0);
});
test('Teleport retains the extra target alone after ownership changes without extra payment',()=>{
  const {g,input}=fixture('tm');
  Object.assign(g.state.players[1].inventory.find(row=>row.id==='token1'),{name:'Teleport',tokenDefinitionId:'teleport'});
  const delayed=counter(open(g,input),{inventoryRecordId:'token1'}),s=delayed.state;
  s.gym=4;s.phaseState['Kanto:G4']={currentPhase:'battle-results'};
  s.pokemonRecords=s.pokemonRecords.filter(p=>p.id!=='rival');
  s.players[1].inventory=s.players[1].inventory.filter(row=>row.id==='tm2');
  require('../referee-teleport').settle(delayed,{log:[],statuses:[]},new Date().toISOString());
  const returned=s.interactionEvents.find(e=>e.payload.teleportReturn);
  assert.ok(returned);
  const done=resolve(delayed);
  assert.deepEqual(statuses(done).map(row=>row.payload.resourceId),['tm2']);
  assert.equal(infamy(done).current,1);
  assert.equal(access.availableQuantity({...done.state,gym:5},'b',s.players[1].inventory[0]),0);
  assert.equal(statuses(undo(done)).length,0);
});
test('Rookie redirects the extra Pokémon without reusing the first, then Substitute absorbs only the replacement',()=>{
  const {g,input}=fixture();
  require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'third'},{series:'Kanto',gym:3,makeId:()=> 'sub'});
  const redirected=require('./rookie-reward-fixture')(open(g,input),'second','third',['rival','second','bug']);
  const done=resolve(redirected);
  assert.deepEqual(statuses(done).map(r=>r.targetPokemonId).filter(Boolean),['rival']);
  assert.equal(statuses(done).length,4);
  assert.equal(done.state.lingeringStatuses.find(r=>r.id==='sub').status,'consumed');
  assert.equal(undo(done).state.lingeringStatuses.find(r=>r.id==='sub').status,'active');
});
for(const kind of ['pokemon','item'])test('Fully Paralyzed resolves roster and inventory Presence atomically with extra '+kind,()=>{
  const {g,input}=fixture(kind);
  Object.assign(require('./double-major-test-fixture')(g.state,'b','Ace Trainer'),{presence:2,presenceGymKey:'Kanto:G3'});
  let pending=resolve(open(g,input));
  const ids=kind==='pokemon'?['rival','second']:['rival'];
  assert.deepEqual(pending.state.interactionEvents[0].payload.presencePending.pokemonIds,ids);
  for(const scope of ['roster','inventory']){
    const e=pending.state.interactionEvents[0];
    assert.equal(e.payload.presencePending.presenceScope,scope);
    assert.equal(statuses(pending).length,0);
    pending=check(require('../class-presence-choice').execute(pending,'other',{activityId:e.id,playerId:'b',protect:true,
      requestId:scope,expectedVersion:pending.version,...(scope==='roster'?{pokemonIds:[ids.at(-1)]}:{})}));
  }
  assert.deepEqual(statuses(pending).map(r=>r.targetPokemonId),kind==='pokemon'?['rival']:[]);
  assert.equal(infamy(pending).current,kind==='pokemon'?2:1);
  assert.equal(undo(pending).state.doubleMajor.byPlayerId.b.presence,2);
});
