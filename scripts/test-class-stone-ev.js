'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const history=require('../acquisition-history'),counter=require('../class-trail-counters');
const team=require('../player-team-commands'),shop=require('../shop-commands'),undo=require('../undo-commands');
const now='2026-12-21T17:00:00Z';
const slots=g=>g.state.teambuilder.buildsByPlayerId.a[0].slots;
const evs=def=>({hp:252,atk:252,def});
const trail=g=>history.classProgress(g.state,'a')?.trail;
function fixture(count=2){
  const g=require('./class-elemental-fixture')('Hiker',2);
  g.state.rosterAcquisitions=Array.from({length:count},(_,i)=>({playerId:'a',hikerInstance:'primary',trailCounters:1,
    decisionId:'grant'+i,pokemonId:'rock'+i,rewardKeys:[]}));
  return g;
}
const submit={command:'submit-team',requestId:'submit',playerId:'a',expectedVersion:1,gymId:'Kanto:G3',buildId:'draft'};
const lock=g=>team.execute(g,'alice',submit,now);
const reload=g=>JSON.parse(JSON.stringify(g));
function guidance(g){
  const compact=require('../effect-delivery').project(reload(g),'alice');
  assert.deepEqual(compact,require('../private-gameplay-delivery').project(reload(g),'alice').effectStatus);
  const rows=compact.byPlayer.find(p=>p.playerId==='a').rows;
  return Object.fromEntries(rows.filter(r=>r.key.startsWith('class:hiker.')).map(r=>[r.key.split('.')[1],r]));
}
for(const secondary of [false,true])test('Private Hiker progress follows actual adjusted income, spend and acquisition correction · secondary '+secondary,()=>{
  const initial=fixture(0),s=initial.state;
  if(secondary){
    s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sage';
    require('./double-major-test-fixture')(s,'a','Hiker');
  }
  initial.members.push({userId:'watch',role:'spectator'},{userId:'bob',role:'player'});
  s.players.push({id:'b',name:'Bob',siteUserId:'bob',inventory:[]});
  s.lingeringStatuses.push({id:'advance',type:'advance-payment',sourceType:'victory-road',status:'active',
    series:'Kanto',gym:2,targetPlayerId:'a'});
  s.moneyLedger=[{playerId:'b'},{series:'Johto'},{gym:1},{sourceType:'shop'}].map(other=>({
    playerId:'a',series:'Kanto',gym:3,sourceType:'field-work',amount:999,...other}));
  const g=reload(initial),decision={id:'earn'};
  g.updatedAt=now;
  g.state.pokemonRecords.push({id:'rock',name:'Geodude',trainerId:'a',status:'Active',rosterType:'Active'});
  history.record(initial,g,'trade',decision);
  const earned=guidance(g);
  assert.match(earned['trail-experience'].reason,/1 Trail Counter · Stone EV Pool 50 EVs · Novel acquisitions 1\/2/);
  assert.match(earned['field-work'].reason,/\$125$/);
  for(const user of ['bob','watch','host']){
    const view=require('../effect-delivery').project(g,user);
    assert.ok(!view.byPlayer.some(p=>p.playerId==='a'));
    assert.doesNotMatch(JSON.stringify(view),/Credited this Gym|Novel acquisitions/);
  }
  const payment=counter.spend(g.state,'a',1,'sale');
  const spent=guidance(g);
  assert.match(spent['trail-experience'].reason,/0 EVs · Novel acquisitions 1\/2/);
  assert.deepEqual(spent['field-work'],earned['field-work']);
  counter.refund(g.state,payment);
  assert.deepEqual(guidance(g),earned);
  assert.deepEqual(guidance({...g,state:history.peel(g,decision)}),guidance(initial));
});
for(const ability of ['field-work','trail-experience'])test('Permafrost suppresses only the selected Hiker trigger · '+ability,()=>{
  const initial=fixture(0);
  require('../class-permafrost').freeze(initial.state,{playerId:'b',instanceId:'ice',targetId:'a',
    targetInstanceId:'primary',abilityId:'hiker.'+ability},'freeze');
  const g=reload(initial);
  g.state.pokemonRecords.push({id:'rock',name:'Geodude',trainerId:'a'});
  history.record(initial,g,'trade',{id:'earn'});
  assert.equal(trail(g).counters,ability==='field-work'?1:0);
  assert.equal(g.state.players[0].balance,10000);
  const rows=guidance(g);
  assert.equal(rows[ability].status,'blocked');
  assert.equal(rows[ability==='field-work'?'trail-experience':'field-work'].status,'passive');
});
test('Trail Experience credits the same acquisition independently, Field Work remains paid until acquisition undo',()=>{
  const initial=fixture(0),g=reload(initial),decision={id:'obtain'};
  g.state.pokemonRecords.push({id:'novel',name:'Eevee',trainerId:'a'},{id:'rock',name:'Geodude',trainerId:'a'});
  g.updatedAt=now;
  history.record(initial,g,'acquisition',decision);
  assert.equal(trail(g).counters,2);
  assert.equal(g.state.players[0].balance,10500);
  const paid=counter.spend(g.state,'a',1,'purchase');
  assert.equal(trail(g).stoneEvsEarned,50);
  assert.equal(g.state.players[0].balance,10500);
  assert.throws(()=>history.peel(g,decision),/acquisition history/);
  counter.refund(g.state,paid);
  const reversed=history.peel(g,decision);
  assert.equal(reversed.players[0].balance,10000);
  assert.equal(history.classProgress(reversed,'a').trail.counters,0);
});

test('Private capacity follows a secondary Hiker and stacks after individual development',()=>{
  const g=fixture(1),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sage';
  const source=require('./double-major-test-fixture')(s,'a','Hiker');
  s.rosterAcquisitions[0].hikerInstance=source.instanceId;
  s.pokemonRecords[0].effectBuffs=[{type:'evCapBonus',amount:20,id:'training'}];
  slots(g)[0].evs=evs(76);
  assert.ok(lock(g).ok);
  slots(g)[1].evs=evs(8);
  assert.match(lock(g).error,/Stone EV Pool/);
  slots(g)[0].evs=evs(48);
  slots(g)[1].evs=evs(32);
  assert.ok(lock(g).ok);
  s.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,
    targetPlayerId:'a',payload:{suppressedSystem:'class',suppressedClassInstanceId:source.instanceId}});
  assert.match(lock(g).error,/unavailable/);
});

test('Stone EV Pool supports one non-Rock slot, exact split, exhaustion and retry',()=>{
  const g=fixture(1),[first,second]=slots(g);
  first.evs=evs(56);
  const solo=lock(g);
  assert.ok(solo.ok,solo.error);
  assert.equal(solo.game.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.evs.def,56);
  assert.ok(lock(reload(solo.game)).duplicate);
  assert.equal(team.execute(g,'host',submit,now).status,403);
  second.evs=evs(8);
  assert.match(lock(g).error,/Stone EV Pool/);
  first.evs=evs(28);second.evs=evs(36);
  assert.match(lock(g).error,/Stone EV Pool/);
  const two=fixture(2);
  slots(two)[0].evs=slots(two)[1].evs=evs(56);
  const split=lock(reload(two));
  assert.ok(split.ok,split.error);
  assert.equal(split.game.state.players[0].balance,10000);
  assert.deepEqual(split.game.state.battleTeams['Kanto:G3'].a.lockedSlots.slice(0,2).map(r=>r.setSnapshot.evs.def),[56,56]);
  first.evs={hp:256};
  assert.match(lock(g).error,/per-stat/);
});
test('Class-owned capacity is independent of development and disappears with the source',()=>{
  const g=fixture(3),s=g.state,p=s.pokemonRecords[0];
  const rules=()=>require('../server-team-rules').createValidationContext(s).teambuilderRuleContextForPokemon(p);
  const pool=rules().stonePool;
  assert.equal(pool.amount,150);
  assert.ok(pool.sourceDerived&&pool.totalOnly);
  assert.equal(require('../token-control-effects').clearSmogRemovableDevelopment(pool,s),false);
  assert.ok(require('../current-transfer-contracts').reason(pool));
  assert.deepEqual(require('../perk-tax-collector').developmentGrants([{pokemonId:p.id,add:[pool]}]),[]);
  assert.deepEqual(rules().evCapBonuses,[]);
  assert.equal(p.effectBuffs,undefined);
  slots(g)[0].evs=evs(156);
  assert.ok(lock(g).ok);
  const payment=counter.spend(s,'a',3,'slide');
  assert.equal(trail(g).counters,0);
  assert.match(lock(g).error,/Reallocate/);
  assert.throws(()=>counter.spend(s,'a',1,'another'));
  counter.refund(s,payment);
  assert.throws(()=>counter.refund(s,payment));
  assert.ok(lock(g).ok);
  s.players[0].trainerClass='Sage';
  assert.equal(rules().stonePool,undefined);
  assert.equal(trail(g),undefined);
  assert.match(lock(g).error,/Stone EV Pool is unavailable/);
  s.players[0].trainerClass='Hiker';s.players[0].trainerClassInstanceId='replacement';
  assert.equal(rules().stonePool.amount,0);
  assert.match(lock(g).error,/Reallocate/);
});
test('Trailside Trading settles half and full prices, spends once, revalidates and reverses with Shop orders',()=>{
  const g=fixture(1),s=g.state;
  s.currentPhase=s.phase='shop';s.phaseState['Kanto:G3']={currentPhase:'shop'};
  s.players[0].inventory=[{id:'lens',name:'Scope Lens',catalogId:'item-scope-lens',type:'ITEM',quantity:2},
    {id:'tm',type:'TM',catalogId:'tm-strength'}];
  const line={id:'lens',assignmentId:'primary',shopType:'trail',quantity:2,fullQuantity:1};
  const edit={command:'edit-order',requestId:'edit',playerId:'a',expectedVersion:1,expectedOrder:[],lines:[line]};
  for(const change of [{fullQuantity:2},{fullQuantity:-1},{assignmentId:'forged'},{id:'tm',quantity:1}]){
    assert.equal(shop.execute(g,'alice',{...edit,lines:[{...line,...change}]},now).ok,false);
  }
  const draft=shop.execute(g,'alice',edit,now);
  assert.ok(draft.ok,draft.error);
  assert.equal(trail(draft.game).counters,1);
  const close={command:'settle-orders',playerId:'a',requestId:'close',expectedVersion:draft.game.version};
  const stale=reload(draft.game);
  counter.spend(stale.state,'a',1,'other');
  assert.equal(shop.execute(stale,'host',close,now).ok,false);
  const settled=shop.execute(reload(draft.game),'host',close,now);
  assert.ok(settled.ok,settled.error);
  const saved=reload(settled.game),price=require('../shop-data').itemShopData.find(i=>i.id==='item-scope-lens').price;
  assert.equal(saved.state.players[0].balance,10000+price+Math.floor(price/2));
  assert.equal(trail(saved).stoneEvsEarned,0);
  assert.match(guidance(saved)['trail-experience'].reason,/Stone EV Pool 0 EVs/);
  assert.equal(shop.execute(saved,'host',close,now).duplicate,true);
  const cmd={command:'undo',requestId:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,expectedVersion:saved.version};
  assert.equal(undo.execute(saved,'alice',cmd,now).ok,false);
  const restored=undo.execute(saved,'host',cmd,now);
  assert.ok(restored.ok,restored.error);
  assert.deepEqual(restored.game.state.rosterAcquisitions,s.rosterAcquisitions);
  assert.deepEqual(restored.game.state.players[0].inventory,s.players[0].inventory);
  assert.equal(trail(restored.game).stoneEvsEarned,50);
  assert.deepEqual(guidance(restored.game)['trail-experience'],guidance(g)['trail-experience']);
});
