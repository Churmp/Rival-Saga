'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const tx=require('../transaction-commands'),undo=require('../undo-commands');
const timing=require('../provisional-declaration-runtime'),sailor=require('../class-sailor');
const now='2026-12-21T14:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function fixture(){
  const g=require('./class-elemental-fixture')('Sailor',1),s=g.state;
  s.currentPhase=s.phase='action';
  s.phaseState['Kanto:G3']={currentPhase:'action',flowState:'action'};
  for(const id of ['b','c']){
    s.players.push({id,siteUserId:id,name:id,balance:1000,inventory:[]});
    g.members.push({userId:id,role:'player'});
  }
  timing.actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b','c'];
  return g;
}
const offer={command:'helping-hand',playerId:'a',instanceId:'primary',gymId:'Kanto:G3',toPlayerId:'b'};
const answer=(g,command='accept')=>({command,playerId:'b',transactionId:g.state.transactions[0].id});
function send(g,c,user=c.playerId==='a'?'alice':c.playerId){
  const before=reload(g),body={...c,expectedVersion:g.version,requestId:'decision'+g.version};
  const r=tx.execute(g,user,body,now);
  assert.equal(r.ok,true,r.error);assert.deepEqual(reload(g),before);
  const saved=reload(r.game);
  assert.equal(tx.execute(saved,user,body,now).duplicate,true);
  assert.equal(tx.execute(saved,user,{...body,requestId:'other'},now).ok,false);
  return saved;
}
function back(g){
  const decisionId=g.undoFoundation.decisions.findLast(d=>d.status==='available').id;
  const c={command:'undo',decisionId,expectedVersion:g.version,requestId:'undo'+g.version};
  assert.equal(undo.execute(g,'alice',c,now).status,403);
  const r=undo.execute(g,'host',c,now);assert.equal(r.ok,true,r.error);return reload(r.game);
}
function deny(g,c,user='alice'){
  const before=reload(g);
  const r=tx.execute(g,user,{...c,expectedVersion:g.version,requestId:'no'},now);
  assert.equal(r.ok,false);assert.deepEqual(reload(g),before);
}
test('Helping Hand needs recipient consent, respects each exact pair and expires after Action Phase',()=>{
  const g=fixture();
  for(const extra of [{toPlayerId:'a'},{toPlayerId:'unknown'},{instanceId:'old'},{gymId:'Kanto:G2'},{draft:{moneyAmount:1}}])deny(g,{...offer,...extra});
  deny(g,offer,'host');
  const pending=send(g,offer);
  deny(pending,offer);deny(pending,answer(pending));deny(pending,{...answer(pending),playerId:'c'},'c');
  deny(pending,{command:'offer',playerId:'b',draft:{fromPlayerId:'b',toPlayerId:'a',counterOf:pending.state.transactions[0].id}},'b');
  assert.equal(timing.actionAllowance(pending.state,'b'),3);
  const done=send(pending,answer(pending));deny(done,offer);
  assert.equal(timing.actionAllowance(done.state,'a'),3);
  assert.equal(timing.actionAllowance(done.state,'b'),4);
  const third=send(done,{...offer,toPlayerId:'c'});
  const both=send(third,{...answer(third),playerId:'c'});
  assert.equal(timing.actionAllowance(both.state,'c'),4);
  both.state.phaseState['Kanto:G3'].currentPhase='battle';
  assert.equal(timing.actionAllowance(both.state,'b'),3);
  deny(both,offer);
  both.state.gym=4;
  assert.equal(timing.actionAllowance(both.state,'b'),3);
  assert.equal(sailor.helpingHand(both,'a').targets[0].reason,'');
});
test('Helping Hand rechecks Embargo, Class loss, pending timing and cap and allows decline',()=>{
  for(const id of ['a','b']){
    const g=fixture();require('../token-control-effects').resolveEmbargo(g.state,{targetPlayerId:id,sourceEffectId:'lock'});deny(g,offer);
  }
  for(const change of [s=>require('../token-control-effects').resolveEmbargo(s,{targetPlayerId:'b',sourceEffectId:'lock'}),
    s=>s.classStateByPlayerId.a.className=s.players[0].trainerClass='Sage',
    s=>s.actionServiceSessions=[{locationId:'gamecorner',playerId:'b',gym:3,series:'Kanto',hunt:{status:'completed',bonusActions:2}}]]){
    const pending=send(fixture(),offer);change(pending.state);deny(pending,answer(pending),'b');
    const no=send(pending,answer(pending,'decline'));assert.equal(no.state.transactions[0].status,'declined');
    assert.deepEqual(back(no).state.transactions,pending.state.transactions);
  }
  const late=send(fixture(),offer);late.state.phaseState['Kanto:G3'].currentPhase='shop';deny(late,answer(late),'b');
});
test('Helping Hand restores ordered turns and host undo cannot erase a spent Action or forge a gift',()=>{
  const g=fixture(),visits=timing.actionGymState(g.state).playerVisits;
  for(const id of ['a','b','c'])visits[id]=[{},{},{}];
  const pending=send(g,offer),done=send(pending,answer(pending));
  assert.equal(timing.actionDecisionContext(done.state).currentPlayerId,'b');
  const forged=reload(done.state);delete forged.transactions[0].helpingHand;
  assert.ok(tx.snapshotConflict(done,forged));
  const row=timing.actionGymState(done.state).playerVisits.b;row.push({actionCost:1});
  assert.equal(timing.actionDecisionContext(done.state).allComplete,true);
  assert.match(undo.reason(done,done.undoFoundation.decisions.at(-1)),/used Helping Hand/);
  row.pop();
  const restored=back(done);assert.deepEqual(restored.state.transactions,pending.state.transactions);
  assert.deepEqual(back(restored).state.transactions,[]);
});
test('Helping Hand and Protagonist share Fame and Fan Favorite, including exact reversal',()=>{
  const g=fixture(),s=g.state;
  s.players[1].trainerClass='Protagonist';s.players[1].trainerClassInstanceId='hero';
  s.classStateByPlayerId.b={className:'Protagonist',instanceId:'hero'};
  const pending=send(g,offer),done=send(pending,answer(pending));
  assert.equal(done.state.players[1].balance,2000);assert.equal(done.state.classStateByPlayerId.b.fame.current,1);
  const restored=back(done);
  assert.equal(restored.state.players[1].balance,1000);assert.equal(restored.state.classStateByPlayerId.b.fame,undefined);
  assert.deepEqual(restored.state.moneyLedger,[]);
});

const teams=require('../player-team-commands'),gymKey='Kanto:G3';
function draft(item='Splash Plate',move='Surf'){
  const g=require('./class-elemental-fixture')('Sailor',2);
  g.state.players[0].inventory=['copy','chosen'].map(id=>({id,type:'ITEM',name:item}));
  Object.assign(g.state.teambuilder.buildsByPlayerId.a[0].slots[0],{item,itemInventoryItemId:'chosen',moves:[move]});
  return g;
}
const submit=(g,extra={})=>teams.execute(g,'alice',{command:'submit-team',playerId:'a',requestId:'lock',
  expectedVersion:g.version,gymId:gymKey,buildId:'draft',...extra},now);
function lock(g){
  const r=submit(g);assert.equal(r.ok,true,r.error);
  const saved=reload(r.game);
  assert.equal(submit(saved,{expectedVersion:g.version}).duplicate,true);
  return saved;
}
test('Smuggled Technique binds an exact Plate and Move and supports a Normal Silk Scarf',()=>{
  for(const [item,move] of [['Splash Plate','Surf'],['Silk Scarf','Boomburst']]){
    const g=lock(draft(item,move)),team=g.state.battleTeams[gymKey].a;
    assert.equal(team.smuggledTechnique.itemId,'chosen');
    assert.equal(team.smuggledTechnique.move,move);
    assert.deepEqual(team.lockedSlots[0].setSnapshot.moves,[move]);
    assert.equal(team.lockedSlots[0].setSnapshot.itemInventoryItemId,'chosen');
    const projected=require('../private-team-snapshots').project(g.state.battleTeams,g,'host');
    assert.ok(!JSON.stringify(projected).includes(move));
    assert.ok(!JSON.stringify(projected).includes('chosen'));
  }
});
test('Smuggled Technique does not spend on natural access or allow multiple, stale, mismatched, Forbidden or Apex choices',()=>{
  const clean=draft('Flame Plate','Ember');
  clean.state.battleTeams={[gymKey]:{a:{locked:false,smuggledTechnique:{itemId:'forged'}}}};
  const ordinary=lock(clean);
  assert.ok(!ordinary.state.battleTeams[gymKey].a.smuggledTechnique);
  for(const g of [draft('Splash Plate','Boomburst'),draft('Icicle Plate','Hail'),draft('Silk Scarf','Shell Smash')]){
    g.state.pokemonRecords[0].naturalTier='Master';
    assert.equal(submit(g).ok,false);
  }
  const multiple=draft(),slots=multiple.state.teambuilder.buildsByPlayerId.a[0].slots;
  Object.assign(slots[1],{item:'Splash Plate',itemInventoryItemId:'copy',moves:['Hydro Pump']});
  assert.match(submit(multiple).error,/Smuggled Technique/);
  const stale=draft();stale.state.players[0].inventory.pop();assert.equal(submit(stale).ok,false);
  const paralyzed=draft();paralyzed.state.lingeringStatuses.push({type:'fully-paralyzed-resource',status:'active',
    targetPlayerId:'a',payload:{resourceId:'chosen',useSeries:'Kanto',useGym:3}});
  assert.equal(submit(paralyzed).ok,false);
  const lost=draft();lost.state.players[0].trainerClass=lost.state.classStateByPlayerId.a.className='Sage';assert.equal(submit(lost).ok,false);
});
test('Knock Off cancels the exact Plate, opens only move repair and keeps the other copy',()=>{
  const g=lock(draft()),s=g.state;
  const result=require('../referee-knock-off').resolve(s,{id:'knock',actorPlayerId:'b',payload:{
    targetPlayerId:'a',targetPokemonId:'mon0',moveName:'Splash Plate',choiceKind:'item',tokenId:'knock-off-curse'}},
    {now,series:'Kanto',gym:3});
  assert.equal(result.result,'resolved',result.reason);
  const window=s.phaseState[gymKey].battlePhase.revisionWindows[0];
  assert.equal(window.requiredChange.removeMoveName,'Surf');assert.ok(window.requiredChange.movesOnly);
  const repair={command:'confirm-revision',windowId:window.id,requestId:'repair'};
  assert.equal(submit(g,repair).ok,false);
  s.teambuilder.buildsByPlayerId.a[0].slots[0].moves=['Ember'];
  const fixed=submit(g,repair);assert.equal(fixed.ok,true,fixed.error);
  assert.deepEqual(fixed.game.state.battleTeams[gymKey].a.lockedSlots[0].setSnapshot.moves,['Ember']);
  assert.deepEqual(sailor.settlePlates(fixed.game.state,s),[]);
  assert.deepEqual(s.players[0].inventory.map(i=>i.id),['copy']);
});
for(const [item,move] of [['Splash Plate','Surf'],['Silk Scarf','Boomburst']])
for(const swapped of [false,true])test(item+' follows inventory ownership through payment, reload and correction, swapped '+swapped,()=>{
  const game=require('./class-d-payout-fixture').fixture(),s=game.state,pay=require('../gym-payment-commands');
  game.members=[{userId:'host',role:'owner'}];
  for(const p of s.players)p.trainerClass=s.classStateByPlayerId[p.id].className='Sailor';
  const team=s.battleTeams[gymKey].ninja,use=lock(draft(item,move)).state.battleTeams[gymKey].a.smuggledTechnique;
  team.smuggledTechnique={...use,pokemonId:swapped?'off-team':'n-1'};
  Object.assign(team.lockedSlots[0].setSnapshot,{item,itemInventoryItemId:'chosen',moves:[move]});
  s.players[1].inventory=reload(draft(item,move).state.players[0].inventory);
  const c={command:'pay',requestId:'payment',expectedVersion:game.version,gymKey};
  const paid=pay.execute(game,'host',c,now);assert.ok(paid.ok,paid.reason);
  const saved=reload(paid.game);
  assert.ok(pay.execute(saved,'host',c,now).duplicate);
  assert.deepEqual(saved.state.players[1].inventory.filter(i=>i.name===item).map(i=>i.id),swapped?['copy','chosen']:['copy']);
  const result=pay.execute(saved,'host',{command:'undo',requestId:'undo-pay',gymKey,expectedVersion:saved.version,paymentId:saved.gymPayments.payments[0].id},now);
  assert.ok(result.ok,result.reason);assert.deepEqual(result.game.state.players[1].inventory,s.players[1].inventory);
});

for(const substitute of [false,true])test('Live Referee Knock Off, exact Plate, move repair and undo with Substitute '+substitute,()=>{
  const {undeclaredFixture,passAll}=require('./referee-response-fixture');
  const g=undeclaredFixture(),s=g.state,event=s.interactionEvents[0],spent=s.tokenConsumptions[0];
  Object.assign(event.payload,{tokenId:'knock-off-curse',tokenName:'Knock Off',targetPokemonId:'one',targetPlayerId:'b',
    speciesName:'Charmander',choiceKind:'item',moveName:'Splash Plate'});
  Object.assign(spent,{tokenDefinitionId:'knock-off',tokenName:'Knock Off'});
  Object.assign(spent.inventoryItem,{tokenDefinitionId:'knock-off',name:'Knock Off'});
  s.pokemonRecords=[{id:'one',name:'Charmander',trainerId:'b',status:'Active',rosterType:'Active'}];
  s.players[1].inventory.push(...draft().state.players[0].inventory);
  const slot={pokemonRecordId:'one',item:'Splash Plate',itemInventoryItemId:'chosen',moves:['Surf']};
  s.teambuilder={activeBuildByPlayerId:{b:'draft'},buildsByPlayerId:{b:[{id:'draft',playerId:'b',series:'Kanto',gym:1,slots:[slot]}]}};
  s.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage',revisionWindows:[]}}};
  s.battleTeams={'Kanto:G1':{b:{locked:true,lockedSlots:[{pokemonRecordId:'one',setSnapshot:reload(slot)}],
    smuggledTechnique:{pokemonId:'one',move:'Surf',type:'Water',itemId:'chosen'}}}};
  if(substitute)require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'one'},{series:'Kanto',gym:1});
  const ready=passAll(reload(g)),root=require('../referee-resolution-command');
  const c={requestId:'settle',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version};
  const result=root.apply(ready,c);assert.ok(result.ok,result.error);
  const saved=reload(result.game),phase=saved.state.phaseState['Kanto:G1'].battlePhase;
  assert.ok(root.apply(saved,c).duplicate);
  assert.equal(phase.revisionWindows.length,substitute?0:1);
  assert.equal(saved.state.players[1].inventory.some(i=>i.id==='chosen'),substitute);
  const restore=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(restore.reason(saved,d),'');restore.reverse(saved,d);
  assert.deepEqual(saved.state.players[1].inventory,s.players[1].inventory);
  assert.deepEqual(saved.state.battleTeams,s.battleTeams);
  assert.deepEqual(saved.state.phaseState['Kanto:G1'].battlePhase.revisionWindows,[]);
});
