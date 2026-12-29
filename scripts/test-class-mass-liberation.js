'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const liberation = require('../class-mass-liberation');
const inverse = require('../victory-road-all-in-consequences');
test('Rival honors the Mass Liberation owner cap and gains Infamy once for both actual releases',()=>{
  const g=require('./mystic-shrine-fixture').action('liberation-rival'),s=g.state;
  s.players.forEach(p=>p.siteUserId=p.id);
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Plasma Grunt';
  require('./double-major-test-fixture')(s,'ninja','Rival').infamy={current:3,max:5};
  const cmd={playerId:'ninja',requestId:'release',expectedVersion:g.version,pokemonIds:['a-1','a-2']};
  assert.equal(liberation.declare(g,'ninja',{...cmd,dirtyTricks:true,pokemonIds:[...cmd.pokemonIds,'a-3']}).ok,false);
  const declared=liberation.declare(g,'ninja',cmd);
  assert.ok(declared.ok,declared.error);
  const ready=require('./referee-response-fixture').passAll(declared.game),activityId=ready.state.liveTable.currentPendingEventId;
  const start=require('../referee-resolution-command').apply(ready,{activityId,promptId:'event:'+activityId,playerId:'ninja',requestId:'resolve',expectedVersion:ready.version},'later');
  assert.ok(start.ok,start.error);
  const done=liberation.answer(start.game,'aroma',{playerId:'aroma',activityId,requestId:'pass',expectedVersion:start.game.version,pokemonIds:[]},'later');
  assert.ok(done.ok,done.error);
  assert.deepEqual(done.resolution.resultData.releasedPokemonIds,cmd.pokemonIds);
  assert.equal(done.game.state.doubleMajor.byPlayerId.ninja.infamy.current,4);
  const undo=require('../referee-resolution-undo'),decision=done.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(done.game,decision),'');undo.reverse(done.game,decision);
  assert.deepEqual(done.game.state.doubleMajor,s.doubleMajor);
});
for(const pay of [true,false])test('Rookie redirects a Mass Liberation slot before private payment and Substitute, pay '+pay,()=>{
 const g=require('./mystic-shrine-fixture').action('rookie');
 g.state.players.forEach(p=>p.siteUserId=p.id);
 require('./double-major-test-fixture')(g.state,'ninja','Plasma Grunt');
 require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'t-1'},{series:'Kanto',gym:3,makeId:()=> 'sub'});
 const declared=liberation.declare(g,'ninja',{playerId:'ninja',requestId:'declare',expectedVersion:g.version,pokemonIds:['a-1','a-2']},'now');
 assert.ok(declared.ok,declared.error);
 const saved=require('./rookie-reward-fixture')(declared.game,'a-2','t-1',['a-1','n-1'],'aroma');
 const event=saved.state.interactionEvents[0],activityId=event.id;
 assert.deepEqual(event.payload.targetPokemonIds,['a-1','a-2']);
 assert.deepEqual(liberation.verify(saved,event).targets.map(t=>t.pokemonId),['a-1','t-1']);
 const start=require('../referee-resolution-command').apply(saved,{activityId,promptId:'event:'+activityId,playerId:'ninja',requestId:'resolve',expectedVersion:saved.version},'later');
 assert.ok(start.ok,start.error);
 assert.deepEqual(liberation.view(start.game,['aroma']).payment.pokemonIds,['a-1']);
 const first=liberation.answer(start.game,'aroma',{playerId:'aroma',activityId,requestId:'pass',expectedVersion:start.game.version,pokemonIds:[]},'later');
 assert.ok(first.ok,first.error);
 const pending=JSON.parse(JSON.stringify(first.game));
 assert.equal(liberation.view(pending,['aroma']).payment,undefined);
 assert.deepEqual(liberation.view(pending,['third']).payment.pokemonIds,['t-1']);
 const answer={playerId:'third',activityId,requestId:'pay',expectedVersion:pending.version,pokemonIds:pay?['t-1']:[]};
 assert.equal(liberation.answer(pending,'aroma',answer,'later').status,403);
 const result=liberation.answer(pending,'third',answer,'later');
 assert.ok(result.ok,result.error);
 const done=result.game;
 assert.ok(liberation.answer(done,'third',answer,'later').duplicate);
 assert.deepEqual(result.resolution.resultData.releasedPokemonIds,['a-1']);
 assert.deepEqual(result.resolution.resultData.paidPokemonIds,pay?['t-1']:[]);
 assert.equal(done.state.players[2].balance,pay?7000:10000);
 assert.equal(done.state.players[0].balance,pay?13000:10000);
 assert.equal(done.state.lingeringStatuses.some(r=>r.id==='sub'&&r.status==='active'),pay);
 const undo=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,d),'');undo.reverse(done,d);
 assert.deepEqual(done.state.lingeringStatuses,saved.state.lingeringStatuses);
 assert.deepEqual(done.state.pokemonRecords,saved.state.pokemonRecords);
 assert.equal(done.state.players[2].balance,10000);
});

test('Rookie Mass Liberation enforces two per rival, exact ownership and stale response checks',()=>{
 const game=require('./mystic-shrine-fixture').action('rookie-limit'),s=game.state;
 s.players[0].siteUserId='owner';
 require('./double-major-test-fixture')(s,'ninja','Plasma Grunt');
 require('./double-major-test-fixture')(s,'aroma','Youngster');
 s.pokemonRecords.push({...structuredClone(s.pokemonRecords.find(p=>p.id==='a-2')),id:'a-3'});
 const start=liberation.declare(game,'owner',{playerId:'ninja',requestId:'declare',expectedVersion:game.version,pokemonIds:['a-1','a-2','t-1']},'now');
 assert.ok(start.ok,start.error);
 const g=start.game,e=g.state.interactionEvents[0],rookie=require('../class-rookie-response');
 const offer=rookie.offer(g,e,'aroma');
 assert.deepEqual(offer.options.map(t=>[t.originalId,t.id]),[['a-1','a-3'],['a-2','a-3']]);
 const request={activityId:e.id,promptId:offer.promptId,playerId:'aroma',classAbility:'rookie-interference',
   originalId:'t-1',replacementId:'a-3',requestId:'too-many',expectedVersion:g.version};
 assert.equal(rookie.declare(g,request).ok,false);
 assert.equal(rookie.declare(g,{...request,originalId:'a-2',expectedVersion:g.version-1}).ok,false);
 const redirected=require('./rookie-reward-fixture')(g,'a-2','a-3',[],'aroma');
 const source=liberation.verify(redirected,redirected.state.interactionEvents[0]);
 redirected.state.pokemonRecords.find(p=>p.id==='a-3').trainerId='third';
 assert.deepEqual(liberation.currentTargets(redirected.state,'ninja',source.targets).map(t=>t.pokemonId),['a-1','t-1']);
});

const source = { playerId:'a', activityId:'liberation-1' };
for(const response of ['immunity','teleport','smokescreen'])test('Mass Liberation root handles '+response, t => {
  const game=require('./mystic-shrine-fixture').action('mass-response');
  game.state.players[0].siteUserId='owner';
  require('./double-major-test-fixture')(game.state,'ninja','Plasma Grunt');
  game.state.players[1].inventory=[{id:'response',type:'TOKEN',name:response,tokenDefinitionId:response}];
  t.mock.method(require('node:crypto'),'randomInt',()=>2);
  const open=ids=>liberation.declare(game,'owner',{playerId:'ninja',requestId:'declare',expectedVersion:game.version,pokemonIds:ids},'now').game;
  const send=g=>{
    const e=g.state.interactionEvents.find(liberation.isRoot);
    return require('../referee-response-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,
      playerId:'aroma',requestId:'response',expectedVersion:g.version,inventoryRecordId:'response'},'now');
  };
  if(response==='smokescreen')assert.match(send(open(['a-1','a-2'])).error,/exactly one/);
  const sent=send(open(['a-1']));
  assert.ok(sent.ok,sent.error);
  const g=require('./referee-response-fixture').passAll(sent.game),e=g.state.interactionEvents.find(liberation.isRoot);
  const step=require('../referee-priority').currentInteractionPromptStep(e);
  const r=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:step.id,playerId:'aroma',
    requestId:'answer',expectedVersion:g.version,...(response==='smokescreen'?{targetPokemonId:'t-1'}:{})},'now');
  assert.ok(r.ok,r.error);
  const next=r.game, event=next.state.interactionEvents.find(liberation.isRoot);
  if(response==='immunity')assert.equal(event.resolution,'negated');
  if(response==='teleport'){
    assert.equal(event.resolution,'delayed');
    next.state.gym++;
    next.state.phaseState['Kanto:G4']={currentPhase:'action'};
    require('../referee-teleport').settle(next,{log:[],statuses:[]},'later');
    assert.deepEqual(liberation.verify(next,next.state.interactionEvents.find(e=>e.payload?.teleportReturn)).targets,[{pokemonId:'a-1',trainerId:'aroma'}]);
  }
  if(response==='smokescreen'){
    const ready=require('./referee-response-fixture').passAll(next);
    const root=require('../referee-resolution-command').apply(ready,{activityId:e.id,promptId:'event:'+e.id,
      playerId:'ninja',requestId:'resolve',expectedVersion:ready.version},'later');
    assert.ok(root.ok,root.error);
    assert.deepEqual(liberation.view(root.game,['third']).payment.pokemonIds,['t-1']);
  }
  assert.equal(next.state.moneyLedger?.length||0,0);
});
test('Production declaration, private payment, optional insurance, release, retry and host correction',async () => {
  const servers = require('./token-controller-test-fixture');
  const server = await servers.startTemporaryServer('mass-http');
  try {
    const {request,base,host,owner,other,read,write} = await require('./class-d-payout-fixture').seed(server,'mass-http');
    const game = {...read(),...require('./mystic-shrine-fixture').action('mass-http')};
    const accounts = {ninja:owner,aroma:other,third:host};
    for (const p of game.state.players) p.siteUserId = accounts[p.id].body.user.id;
    require('./double-major-test-fixture')(game.state,'ninja','Plasma Grunt');
    game.state.lingeringStatuses.push(require('../insurance-policy').apply({...game.state,gym:2},{id:'one',playerId:'aroma'},'award').effect);
    write(game);
    let seq=0;
    const post = async (path,data,account,status=200) => {
      const r=await request(base+path,{requestId:'mass-'+ ++seq,expectedVersion:read().version,...data},account.cookie);
      assert.equal(r.status,status,JSON.stringify(r.body).slice(0,700));return r.body;
    };
    const choose={command:'mass-liberation',playerId:'ninja',pokemonIds:['a-1','a-2','t-1']};
    await post('/player-teams',choose,other,403);
    await post('/player-teams',choose,owner);
    const event=read().state.interactionEvents.find(liberation.isRoot);
    const common={activityId:event.id,promptId:'event:'+event.id};
    const priority=require('../referee-priority');
    for(let turn=0;turn<5;turn++){
      const g=read(),e=g.state.interactionEvents.find(row=>row.id===event.id);
      const order=priority.ensureInteractionPromptPriority(e,priority.currentInteractionPromptStep(e),g.state);
      if(order.complete)break;
      await post('/referee/pass',{...common,playerId:order.currentPriorityPlayerId},accounts[order.currentPriorityPlayerId]);
    }
    await post('/referee/resolve',{...common,playerId:'ninja'},owner);
    const pay={command:'mass-liberation-payment',playerId:'aroma',activityId:event.id,pokemonIds:['a-1'],requestId:'pay',expectedVersion:read().version};
    await post('/player-teams',pay,owner,403);
    await post('/player-teams',{...pay,expectedVersion:0},other,409);
    await post('/player-teams',pay,other);
    const version=read().version;
    await post('/player-teams',pay,other);
    assert.equal(read().version,version);
    const load=async account=>(await request(base+'/state',null,account.cookie,'GET')).body;
    const rival=await load(owner), waiting=await load(host);
    assert.deepEqual(rival.state.interactionEvents.find(e=>e.id===event.id).payload.massPaymentChoices,{});
    assert.equal(rival.privateGameplay.massLiberation.payment,undefined);
    assert.equal(waiting.privateGameplay.massLiberation.payment.playerId,'third');
    const forged=structuredClone(waiting.state);
    forged.interactionEvents.find(e=>e.id===event.id).payload.massPaymentChoices={aroma:[]};
    const rejected=await request(base+'/state',{state:forged,expectedVersion:read().version},host.cookie,'PUT');
    assert.equal(rejected.status,403,JSON.stringify(rejected.body));
    assert.deepEqual(read().state.interactionEvents.find(e=>e.id===event.id).payload.massPaymentChoices,{aroma:['a-1']});
    assert.equal(read().state.players[0].balance,10000);
    await post('/player-teams',{...pay,requestId:'pass-third',expectedVersion:read().version,playerId:'third',pokemonIds:[]},host);
    assert.deepEqual(read().state.interactionEvents.find(e=>e.id===event.id).payload.insurancePending.pokemonIds,['a-2']);
    await post('/insurance-choice',{activityId:event.id,playerId:'aroma',pokemonIds:['a-2']},other);
    const saved=read(),result=saved.state.interactionEvents.find(e=>e.id===event.id);
    assert.equal(result.status,'resolved');
    assert.deepEqual(saved.state.players.map(p=>p.balance),[13000,7000,10000]);
    assert.deepEqual(saved.state.pokemonRecords.filter(p=>p.status==='Released').map(p=>p.id),['t-1']);
    const d=saved.undoFoundation.decisions.at(-1);
    await post('/undo',{command:'undo',decisionId:d.id},host);
    const restored=read().state;
    assert.deepEqual(restored.players.map(p=>p.balance),[10000,10000,10000]);
    assert.deepEqual(restored.pokemonRecords,game.state.pokemonRecords);
    assert.equal(require('../insurance-policy').available(restored,'aroma').length,1);
  } finally {await servers.stopTemporaryServer(server);}
});

test('Two Backup Save owners select in order, then real releases open Cold Storage and Vulture and undo together', () => {
  const game=require('./mystic-shrine-fixture').action('mass-recovery');
  const s=game.state;
  require('./double-major-test-fixture')(s,'ninja','Plasma Grunt');
  for(const p of s.players){p.siteUserId=p.id;p.perks=p.id==='ninja'?['Vulture']:['Backup Save'];}
  game.members=s.players.map(p=>({userId:p.id,role:p.id==='ninja'?'owner':'player'}));
  const fisher=s.players.find(p=>p.id==='third');
  fisher.trainerClass=s.classStateByPlayerId.third.className='Fisherman';
  fisher.inventory.push({id:'mask',name:'Smokescreen',type:'TOKEN',tokenDefinitionId:'smokescreen'});
  s.pokemonRecords.push({...s.pokemonRecords.find(p=>p.id==='t-1'),id:'t-2',name:'Lapras',currentSpecies:'Lapras'});
  s.players[1].balance=s.players[2].balance=0;
  let g=liberation.declare(game,'ninja',{playerId:'ninja',requestId:'declare',expectedVersion:game.version,pokemonIds:['a-1','a-2','t-1','t-2']},'now').game;
  g=require('./referee-response-fixture').passAll(g);
  const event=g.state.interactionEvents.find(liberation.isRoot),apply=require('../referee-resolution-command').apply;
  const pending=apply(g,{activityId:event.id,promptId:'event:'+event.id,playerId:'ninja',requestId:'resolve',expectedVersion:g.version},'now');
  assert.equal(pending.resolution.result,'backupSaveChoice');
  const answer=(current,playerId,id)=>require('../perk-backup-save').execute(current,playerId,{activityId:event.id,playerId,
    pokemonIds:[id],requestId:'backup-'+playerId,expectedVersion:current.version},'now');
  const first=answer(pending.game,'aroma','a-1');
  assert.ok(first.ok,first.error);
  assert.equal(first.resolution.pending.playerId,'third');
  assert.equal(first.game.state.pokemonRecords.some(p=>p.status==='Released'),false);
  const done=answer(JSON.parse(JSON.stringify(first.game)),'third','t-1');
  assert.ok(done.ok,done.error);
  assert.deepEqual(done.resolution.resultData.backupSavedPokemonIds,['a-1','t-1']);
  assert.deepEqual(done.resolution.resultData.releasedPokemonIds,['a-2','t-2']);
  assert.deepEqual(done.game.coldStorageAwards.map(row=>row.pokemonId),['t-2']);
  assert.deepEqual(done.game.state.interactionEvents.find(e=>e.sourceType==='vulture-choice').payload.releasedIds,['a-2','t-2']);
  const d=done.game.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
  assert.equal(undo.reason(done.game,d),'');undo.reverse(done.game,d);
  assert.deepEqual(done.game.state.pokemonRecords,s.pokemonRecords);
  assert.equal(done.game.coldStorageAwards.length,0);
  assert.ok(!done.game.state.interactionEvents.some(e=>e.sourceType==='vulture-choice'));
});
test('Declaration authenticates a copied Class, charges Payday once and reverses its series use', () => {
  const game = require('./mystic-shrine-fixture').action('mass-declaration');
  const s = game.state;
  s.players[0].siteUserId = 'owner';
  require('./double-major-test-fixture')(s,'ninja','Plasma Grunt');
  s.lingeringStatuses.push({id:'payday',type:'payday',status:'active',series:s.series,gym:s.gym,targetPlayerId:'aroma'});
  const input = {playerId:'ninja',requestId:'root',expectedVersion:game.version,pokemonIds:['a-1','a-2','t-1']};
  assert.equal(liberation.declare(game,'rival',input).status,403);
  assert.equal(liberation.declare(game,'owner',{...input,expectedVersion:-1}).status,409);
  const result = liberation.declare(game,'owner',input,'now');
  assert.ok(result.ok,result.error);
  const saved = JSON.parse(JSON.stringify(result.game));
  const decision = saved.undoFoundation.decisions.at(-1);
  const event = saved.state.interactionEvents.find(row => row.id === decision.activityId);
  assert.equal(event.payload.responsesAllowed,true);
  assert.equal(liberation.verify(saved,event).sourceKind,'secondary');
  assert.equal(saved.state.players[0].balance,s.players[0].balance-1000);
  assert.equal(liberation.declare(saved,'owner',input).duplicate,true);
  const closed = structuredClone(saved);
  closed.state.interactionEvents = [];closed.activity = [];closed.state.liveTable.currentPendingEventId = '';
  assert.match(liberation.declare(closed,'owner',{...input,expectedVersion:closed.version,requestId:'twice'}).error,/already declared/);
  assert.throws(() => liberation.verify(saved,{...event,payload:{...event.payload,targetPokemonIds:['t-1']}}));
  assert.equal(liberation.undoDeclarationReason(saved,decision),'');
  liberation.reverseDeclaration(saved,decision);
  assert.deepEqual(saved.state.players.map(p => p.balance),s.players.map(p => p.balance));
  assert.ok(liberation.declare(saved,'owner',{...input,expectedVersion:saved.version,requestId:'again'}).ok);
});
function fixture() {
  const players = ['a','b','c'].map(id => ({ id, name:id, balance:4000 }));
  const pokemonRecords = ['a1','b1','b2','b3','c1','c2'].map(id => ({
    id, trainerId:id[0], name:'Eevee', status:'Active', rosterType:'Active'
  }));
  return { series:'Kanto', gym:2, players, pokemonRecords, lingeringStatuses:[],
    battleTeams:{ 'Kanto:G2':{ b:{ selected:['b2'], badgeBoosts:[1] } } } };
}

// These fixtures have no defensive resources between payment and final consequences.
function settleUnprotected(state,targets,payments,backupChoices) {
  const payment = liberation.applyPayments(state,source,targets,payments,'now');
  if (payment.pending) return payment;
  const result = liberation.releaseRemaining(payment.state,source,payment.remaining,backupChoices,'now');
  if (result.pending) return result;
  return {...result,paidPokemonIds:payment.paidPokemonIds,patch:inverse.diff(state,result.state)};
}
test('Mass Liberation freezes exact rival ownership, caps each rival and excludes Legacy', () => {
  const state = fixture();
  state.pokemonRecords.at(-1).rosterType = 'Legacy';
  const pick = ids => liberation.select(state, 'a', ids);
  for (const ids of [['a1'],['b1','b1'],['b1','b2','b3'],['c2']]) assert.throws(() => pick(ids));
  const targets = pick(['b1','b2','c1']);
  state.pokemonRecords.find(p => p.id === 'b2').trainerId = 'c';
  assert.deepEqual(liberation.currentTargets(state,'a',targets).map(p => p.pokemonId),['b1','c1']);
});
test('Each owner chooses affordable targets before settlement; inverse restores money, releases and drafts after reload', () => {
  const state = fixture(), before = structuredClone(state);
  const targets = liberation.select(state,'a',['b1','b2','c1']);
  const settle = payments => settleUnprotected(state,targets,payments,{});
  assert.deepEqual(settle({}).pending,{ playerId:'b', pokemonIds:['b1','b2'], count:1, price:3000 });
  assert.throws(() => settle({b:['b1','b2']}));
  assert.throws(() => settle({b:['c1']}));
  assert.equal(settle({b:['b1']}).pending.playerId,'c');
  const result = settle({b:['b1'], c:[]});
  assert.deepEqual(state,before);
  assert.deepEqual(result.paidPokemonIds,['b1']);
  assert.deepEqual(result.releasedPokemonIds,['b2','c1']);
  assert.deepEqual(result.state.players.map(p => p.balance),[7000,1000,4000]);
  assert.deepEqual(result.state.battleTeams['Kanto:G2'].b.selected,[]);
  assert.equal(result.state.moneyLedger.length,2);
  const saved = JSON.parse(JSON.stringify(result));
  assert.deepEqual(inverse.reverse(saved.state,saved.patch),before);
  saved.state.players[0].balance--;
  assert.ok(inverse.reason(saved.state,saved.patch));
});
test('Gross payment is per instance; Advance Payment reduces only incoming money', () => {
  const state = fixture();
  state.players[1].balance = 6000;
  state.players[2].balance = 2999;
  state.lingeringStatuses.push({ id:'advance', type:'advance-payment', sourceType:'victory-road',
    targetPlayerId:'a', status:'active', series:'Kanto', gym:1 });
  const targets = liberation.select(state,'a',['b1','b2','c1']);
  const result = settleUnprotected(state,targets,{ b:['b1','b2'] },{});
  assert.deepEqual(result.state.players.map(p => p.balance),[7000,0,2999]);
  assert.deepEqual(result.releasedPokemonIds,['c1']);
  assert.equal(new Set(result.state.moneyLedger.map(row => row.id)).size,4);
  assert.deepEqual(inverse.reverse(result.state,result.patch),state);
});
test('Backup Save archives the chosen unpaid Pokémon and keeps the other release recoverable', () => {
  const state = fixture();
  state.players[1].perks = ['Backup Save'];
  const targets = liberation.select(state,'a',['b1','b2']);
  const settle = choices => settleUnprotected(state,targets,{b:[]},choices);
  assert.deepEqual(settle({}).pending,{playerId:'b',pokemonIds:['b1','b2'],count:1});
  const result = settle({b:'b2'});
  assert.deepEqual(result.releasedPokemonIds,['b1']);
  assert.deepEqual(result.backupSavedPokemonIds,['b2']);
  assert.equal(result.state.pokemonRecords.find(p => p.id === 'b2').legacyPool,'inactive');
  assert.deepEqual(inverse.reverse(result.state,result.patch),state);
});
test('Payment removes the threat before selectable or automatic defenses, including across reload and undo', () => {
  const state = fixture(), targets = liberation.select(state,'a',['b1','b2']);
  for (const provider of [require('../insurance-policy'),require('../guardian-angel')])
    state.lingeringStatuses.push(provider.apply({...state,gym:1},{id:'reward',playerId:'b'},'start').effect);
  require('../token-control-effects').resolveSubstitutePlacement(state,{targetPokemonId:'b1',targetPokemonIds:['b1']},
    {series:'Kanto',gym:2,makeId:() => 'sub'});
  const original = structuredClone(state);
  const decision = liberation.applyPayments(state,source,targets,{},'now');
  assert.deepEqual(decision.pending.pokemonIds,['b1','b2']);
  const payment = liberation.applyPayments(state,source,targets,{b:['b1']},'now');
  assert.deepEqual(payment.remaining,[targets[1]]);
  assert.deepEqual(payment.state.lingeringStatuses,original.lingeringStatuses);
  assert.deepEqual(payment.state.pokemonRecords,original.pokemonRecords);
  const saved = JSON.parse(JSON.stringify(payment.state));
  assert.deepEqual(inverse.reverse(saved,inverse.diff(original,saved)),original);
  assert.deepEqual(state,original);
});

test('Continuous immunity excludes a target at declaration and before payment if it appears later', () => {
  const state = fixture(), targets = liberation.select(state,'a',['b1','b2']);
  state.lingeringStatuses.push({id:'haven',type:'victory-road-safe-haven',status:'active',targetPokemonId:'b1',series:'Kanto',gym:1});
  assert.throws(() => liberation.select(state,'a',['b1']));
  assert.deepEqual(liberation.applyPayments(state,source,targets,{},'now').pending.pokemonIds,['b2']);
  Object.assign(state.players[1],{trainerClass:'Veteran',trainerClassInstanceId:'vet'});
  state.classStateByPlayerId={b:{className:'Veteran',instanceId:'vet',bestFriendPokemonId:'b2'}};
  assert.throws(() => liberation.select(state,'a',['b2']));
  const plan=liberation.applyPayments(state,source,targets,{},'now');
  assert.deepEqual(plan.remaining,[]);
  assert.equal(plan.state,state);
});

const saveDay=require('./save-the-day-fixture');
const massNow=saveDay.now;
const eventOf=g=>g.state.interactionEvents.find(liberation.isRoot);
const snapshot=result=>{
  assert.ok(result.ok,result.error||result.reason);
  return JSON.parse(JSON.stringify(result.game));
};
function withSaver(ids,{payment=[],shield=true,backup=false,policy=false,partner=false}={}){
  const g=require('./mystic-shrine-fixture').action('protect-release'),s=g.state;
  s.players.forEach(p=>p.siteUserId=p.id);
  g.members=[{userId:'host',role:'owner'},...s.players.map(p=>({userId:p.id,role:'player'}))];
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Plasma Grunt';
  saveDay.protagonist(s,'third');
  if(partner)require('./double-major-test-fixture')(s,'aroma','Youngster').partnerPokemonId='a-1';
  if(backup)s.players[1].perks=['Backup Save'];
  if(policy)s.lingeringStatuses.push(require('../insurance-policy').apply({...s,gym:2},{id:'policy',playerId:'aroma'},massNow).effect);
  if(shield)require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'a-1'},
    {series:s.series,gym:s.gym,makeId:()=>'shield'});
  const open=snapshot(liberation.declare(g,'ninja',{playerId:'ninja',pokemonIds:ids,expectedVersion:g.version,requestId:'declare'},massNow));
  const activityId=eventOf(open).id,ready=require('./referee-response-fixture').passAll(open,activityId);
  const offered=snapshot(require('../referee-resolution-command').apply(ready,{playerId:'ninja',activityId,promptId:'event:'+activityId,
    expectedVersion:ready.version,requestId:'resolve'},massNow));
  assert.equal(eventOf(offered).payload.massPaymentOwner,'aroma');
  assert.equal(eventOf(offered).payload.presencePending,undefined);
  return snapshot(liberation.answer(offered,'aroma',{playerId:'aroma',activityId,pokemonIds:payment,
    requestId:'payment',expectedVersion:offered.version},massNow));
}
const heroCommand=(g,recipientId)=>({...saveDay.input(g,recipientId,'third'),activityId:eventOf(g).id,requestId:'save-'+g.version});
const answerHero=(g,recipientId)=>snapshot(saveDay.choice.execute(g,'third',heroCommand(g,recipientId),massNow));
const fameOf=g=>g.state.classStateByPlayerId.third.fame.current;
const shieldOf=g=>g.state.lingeringStatuses.find(r=>r.id==='shield')?.status;
const undoMass=(g,userId='host')=>require('../undo-commands').execute(g,userId,{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,
  requestId:'undo-'+g.version,expectedVersion:g.version},massNow);

for(const ids of [['a-1'],['a-1','a-2']])test('Mass Liberation offers Save the Day before Substitute on '+ids.length+' unpaid threats',()=>{
  const staged=withSaver(ids),c=heroCommand(staged,'aroma');
  assert.deepEqual(eventOf(staged).payload.presencePending?.trainerIds,['aroma']);
  assert.equal(shieldOf(staged),'active');
  assert.equal(saveDay.choice.execute(staged,'aroma',c,massNow).status,403);
  assert.equal(saveDay.choice.execute(staged,'third',{...c,recipientId:'ninja'},massNow).ok,false);
  assert.equal(saveDay.choice.execute(staged,'third',{...c,expectedVersion:0},massNow).ok,false);
  const saved=answerHero(staged,'aroma');
  assert.ok(saveDay.choice.execute(saved,'third',c,massNow).duplicate);
  assert.equal(shieldOf(saved),'active');
  assert.equal(fameOf(saved),2);
  assert.match(saved.state.log[0].item,/Save the Day/);
  assert.ok(!saved.state.pokemonRecords.some(p=>p.status==='Released'));
  assert.equal(undoMass(saved,'third').status,403);
  const reopened=snapshot(undoMass(saved));
  assert.equal(fameOf(reopened),3);
  assert.deepEqual(eventOf(reopened).payload.presencePending,eventOf(staged).payload.presencePending);
  const passed=answerHero(reopened,'');
  assert.equal(shieldOf(passed),'consumed');
  assert.equal(fameOf(passed),3);
  assert.deepEqual(passed.state.pokemonRecords.filter(p=>p.status==='Released').map(p=>p.id),ids.slice(1));
  assert.equal(shieldOf(snapshot(undoMass(passed))),'active');
});
test('Mass Liberation offers Save the Day before Backup Save and reopens the earlier prompt after undo',()=>{
  const g=withSaver(['a-1','a-2'],{shield:false,backup:true});
  assert.deepEqual(eventOf(g).payload.presencePending?.trainerIds,['aroma']);
  const saved=answerHero(g,'aroma');
  assert.ok(!saved.state.pokemonRecords.some(p=>p.status!=='Active'));
  const passed=answerHero(snapshot(undoMass(saved)),'');
  assert.deepEqual(eventOf(passed).payload.backupSavePending.pokemonIds,['a-1','a-2']);
  const done=snapshot(require('../perk-backup-save').execute(passed,'aroma',{activityId:eventOf(g).id,playerId:'aroma',
    pokemonIds:['a-1'],requestId:'archive',expectedVersion:passed.version},massNow));
  assert.equal(fameOf(done),3);
  assert.ok(done.state.effectOperations.some(op=>op.operationType==='backupSave'));
  const back=snapshot(undoMass(done));
  assert.deepEqual(eventOf(back).payload.presencePending,eventOf(g).payload.presencePending);
  assert.equal(eventOf(back).payload.backupSavePending,undefined);
  assert.ok(!answerHero(back,'aroma').state.effectOperations?.some(op=>op.operationType==='backupSave'));
});


test('Mass Liberation omits paid and insured targets before Save the Day and only commits defenses on settlement',()=>{
  const staged=withSaver(['a-1','a-2'],{payment:['a-2'],policy:true});
  assert.deepEqual(eventOf(staged).payload.insurancePending.pokemonIds,['a-1']);
  const decide=pokemonIds=>snapshot(require('../insurance-choice').execute(staged,'aroma',{playerId:'aroma',pokemonIds,
    activityId:eventOf(staged).id,requestId:'insure',expectedVersion:staged.version},massNow));
  const insured=decide(['a-1']);
  assert.equal(eventOf(insured).status,'resolved');
  assert.equal(eventOf(insured).payload.presencePending,undefined);
  assert.equal(shieldOf(insured),'active');
  assert.equal(fameOf(insured),3);
  assert.deepEqual(insured.state.players.map(p=>p.balance),[13000,7000,10000]);
  assert.equal(require('../insurance-policy').available(insured.state,'aroma').length,0);
  const skipped=decide([]);
  assert.deepEqual(eventOf(skipped).payload.presencePending.trainerIds,['aroma']);
  assert.equal(skipped.state.players[1].balance,10000);
  const protectedGame=answerHero(skipped,'aroma');
  assert.equal(shieldOf(protectedGame),'active');
  assert.equal(require('../insurance-policy').available(protectedGame.state,'aroma').length,1);
  assert.equal(protectedGame.state.players[1].balance,7000);
  const back=snapshot(undoMass(protectedGame));
  assert.equal(back.state.players[1].balance,10000);
  assert.deepEqual(eventOf(back).payload.massPaymentChoices.aroma,['a-2']);
  assert.deepEqual(eventOf(back).payload.insuranceChoices.aroma,[]);
});
test('Mass Liberation uses Partner Promise before Substitute only after Save the Day passes',()=>{
  const staged=withSaver(['a-1'],{partner:true});
  const uses=g=>require('../class-partner-promise').uses(g.state).length;
  assert.equal(uses(staged),0);
  const saved=answerHero(staged,'aroma');
  assert.equal(uses(saved),0);
  assert.equal(shieldOf(saved),'active');
  const passed=answerHero(snapshot(undoMass(saved)),'');
  assert.equal(uses(passed),1);
  assert.equal(shieldOf(passed),'active');
  assert.equal(uses(snapshot(undoMass(passed))),0);
});
test('Shared Scrap Metal settlement preserves Substitute on Save the Day and grants no release reward',()=>{
  const g=require('./scrap-metal-fixture')(require('./class-d-payout-fixture').fixture('scrap-save'));
  const s=g.state;
  saveDay.protagonist(s,'third');
  s.players.forEach(p=>p.siteUserId=p.id);
  g.members=[{userId:'host',role:'owner'},...s.players.map(p=>({userId:p.id,role:'player'}))];
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'a-1'},{series:s.series,gym:s.gym,makeId:()=>'shield'});
  const open=snapshot(require('../class-scrap-metal').declare(g,'ninja',{playerId:'ninja',pokemonIds:['a-1'],requestId:'metal',expectedVersion:g.version},massNow));
  const activityId=eventOf(open).id,ready=require('./referee-response-fixture').passAll(open,activityId);
  const staged=snapshot(require('../referee-resolution-command').apply(ready,{playerId:'ninja',activityId,promptId:'event:'+activityId,
    expectedVersion:ready.version,requestId:'resolve'},massNow));
  const saved=answerHero(staged,'aroma');
  assert.equal(shieldOf(saved),'active');
  assert.equal(fameOf(saved),2);
  assert.equal(saved.state.players[0].balance,s.players[0].balance);
  assert.deepEqual(saved.state.players[0].inventory,s.players[0].inventory);
  const passed=answerHero(snapshot(undoMass(saved)),'');
  assert.equal(shieldOf(passed),'consumed');
  assert.equal(fameOf(passed),3);
});

