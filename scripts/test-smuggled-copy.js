'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {draft,slot,submit,lock,ready,offer,command,copy,activate,committed,undo,now,gymId,project,done,reload}=require('./smuggled-copy-fixture');
const team=(g,id='b')=>g.state.battleTeams[gymId][id];
const active=(g,user='bob')=>project(g,user).smuggledCopyOwners;
const used=(g,support)=>require('../class-actor-response').used(g,'b',support);
for(const quick of [false,true]){
  const mode=quick?'quick':'support';
  test('Smuggled copy · '+mode+' · a private ready draft is not a committed performance',()=>{
    let game=draft(quick);
    for(const id of ['a','b'])slot(game,id).ability='Blaze';
    for(const id of ['a','b']){
      const player=game.state.players.find(p=>p.id===id);
      game=done(require('../player-team-commands').execute(game,player.siteUserId,{
        command:'ready-team',playerId:id,buildId:id,gymId,expectedVersion:game.version,requestId:'ready-'+id
      },now));
      assert.equal(offer(game),undefined);
      assert.equal(game.playerTeamReceipts.some(row=>row.smuggledOrigin),id==='b');
    }
    assert.equal(game.state.phaseState[gymId].battlePhase.substep,'sabotage');
    assert.ok(team(game,'a').smuggledTechnique);
    assert.ok(team(game,'b').locked);
  });
  test('Smuggled copy · '+mode+' · readiness checks the accepted copy again after correction',()=>{
    const confirm=g=>require('../player-team-commands').execute(g,'bob',{
      command:'ready-team',playerId:'b',buildId:'b',gymId,expectedVersion:g.version,requestId:'ready-b'
    },now);
    const g=ready(quick);
    Object.assign(slot(g),{ability:'Blaze',moves:['Boomburst']});
    assert.match(confirm(g).error,/Boomburst/);
    const accepted=reload(activate(g));
    const restored=done(undo(accepted));
    assert.match(confirm(restored).error,/Boomburst/);
    const locked=done(confirm(accepted));
    assert.equal(team(locked).smuggledTechnique.move,'Boomburst');
    assert.equal(locked.state.phaseState[gymId].battlePhase.substep,'sabotage');
    assert.ok(confirm(locked).duplicate);
    assert.deepEqual(active(locked),[]);
  });
  test('Smuggled copy · '+mode+' · owner offer, no set disclosure, scoped retry and host correction',()=>{
    const g=ready(quick),c=command(g),before=reload(g);
    assert.deepEqual(offer(g),{abilityId:'sailor.smuggled-technique',eventId:g.state.log[0].id,playerId:'b',
      originalPlayerId:'a',mode,followUps:[],performance:{smuggled:true}});
    for(const user of ['host','alice']){
      assert.deepEqual(project(g,user).actorCopies,[]);
      assert.equal(copy(g,c,user).status,403);
    }
    assert.equal(copy(g,{...c,mode:quick?'support':'quick'}).ok,false);
    assert.equal(copy(g,{...c,performance:{choice:'enable',move:'Surf'}}).ok,false);
    assert.equal(copy(g,{...c,expectedVersion:g.version-1}).ok,false);
    const accepted=done(copy(g,c));
    assert.deepEqual(g,before);
    assert.ok(copy(accepted,c).duplicate);
    assert.equal(copy(accepted,{...c,performance:{}}).ok,false);
    assert.ok(used(accepted,!quick));
    assert.ok(!used(accepted,quick));
    assert.deepEqual(active(accepted),['b']);
    assert.equal(offer(accepted),undefined);
    for(const user of ['host','alice'])assert.deepEqual(active(accepted,user),[]);
    assert.doesNotMatch(JSON.stringify(accepted.state.log),/smuggled|Surf|aplate|amon|bplate|Boomburst/i);
    assert.equal(undo(accepted,'bob').ok,false);
    slot(accepted).moves=['Boomburst'];
    const restored=done(undo(accepted));
    assert.ok(!used(restored,!quick));
    assert.deepEqual(active(restored),[]);
    assert.deepEqual(offer(restored),offer(g));
    assert.ok(copy(restored,c).duplicate);
    assert.ok(!submit(restored,'b').ok);
    const confirmed=activate(restored),locked=lock(confirmed,'b');
    assert.deepEqual(team(locked).smuggledTechnique,{type:'Normal',itemId:'bplate',pokemonId:'bmon',move:'Boomburst'});
    assert.equal(team(locked,'a').smuggledTechnique.move,'Surf');
    assert.equal(locked.state.phaseState[gymId].battlePhase.substep,'sabotage');
    assert.ok(!undo(locked).ok);
    assert.ok(used(locked,!quick));
    assert.deepEqual(active(locked),[]);
    assert.deepEqual(locked.state.classStateByPlayerId.b.fame,g.state.classStateByPlayerId.b.fame);
    assert.equal(locked.state.classStateByPlayerId.b.spotlight,g.state.classStateByPlayerId.b.spotlight);
    for(const user of ['host','alice']){
      const projected=require('../private-team-snapshots').project(locked.state.battleTeams,locked,user);
      assert.doesNotMatch(JSON.stringify(projected[gymId].b),/smuggled|Boomburst|bplate|bmon/i);
    }
  });
  test('Smuggled copy · '+mode+' · no stale source, counterfeit draft, suppression or wrong Plate',()=>{
    const g=ready(quick),c=command(g);
    for(const change of [
      h=>h.playerTeamReceipts.pop(),h=>h.state.log.unshift({id:'next',type:'other'}),
      h=>h.state.players[1].inventory.pop(),h=>h.state.players[1].inventory.at(-1).rental=true,
      h=>h.state.classStateByPlayerId.b.instanceId='lost',
      h=>h.state.phaseState[gymId].battlePhase.substep='sabotage'
    ]){
      const h=reload(g);change(h);
      assert.equal(offer(h),undefined);
      assert.ok(!copy(h,c).ok);
    }
    Object.assign(slot(g),{moves:['Boomburst'],smuggledTechnique:{itemId:'bplate'}});
    g.state.smuggledCopyOwners=['b'];
    assert.ok(!submit(g,'b').ok);
    const granted=activate(g);
    for(const change of [
      h=>slot(h).moves=['Surf'],h=>slot(h).itemInventoryItemId='aplate',
      h=>h.state.classStateByPlayerId.b.instanceId='lost',
      h=>h.state.players[1].inventory.pop()
    ]){
      const h=reload(granted);change(h);
      assert.ok(!submit(h,'b').ok);
    }
    slot(granted).moves=['Scratch'];
    const clean=lock(granted,'b');
    assert.ok(!team(clean).smuggledTechnique);
  });
}
test('Smuggled copy · accepted access survives submission but no new copy opens after building',()=>{
  const pending=ready(true),selected=activate(pending);
  for(const game of [pending,selected]){
    const phase=game.state.phaseState[gymId];
    phase.flowState='teamLock';
    phase.battlePhase.substep='teamSubmissionLock';
    slot(game).moves=['Boomburst'];
    assert.equal(offer(game),undefined);
  }
  assert.ok(!submit(pending,'b').ok);
  assert.equal(team(lock(selected,'b')).smuggledTechnique.move,'Boomburst');
});
test('Smuggled copy · no natural trigger, no draft trigger and no chain to another Actor',()=>{
  const g=draft();
  assert.equal(offer(g),undefined);
  const ordinary=reload(g);
  slot(ordinary,'a').moves=['Scratch'];
  assert.equal(offer(lock(ordinary,'a')),undefined);
  const selected=reload(g);
  selected.undoFoundation.decisions.find(d=>d.type==='undoSupportingCast').targetPlayerId='c';
  assert.equal(offer(lock(selected,'a')),undefined);
  const third={...g.state.players[1],id:'c',name:'Actor',siteUserId:'carol',trainerClass:'Actor',trainerClassInstanceId:'actor',
    inventory:[{id:'cplate',name:'Silk Scarf',type:'ITEM'}]};
  g.state.players.push(third);
  g.state.pokemonRecords.push({...g.state.pokemonRecords[1],id:'cmon',trainerId:'c'});
  g.state.classStateByPlayerId.c={instanceId:'actor',className:'Actor'};
  const grant=activate(lock(g,'a'));
  slot(grant).moves=['Boomburst'];
  const locked=lock(grant,'b');
  assert.equal(locked.playerTeamReceipts.at(-1).smuggledOrigin,undefined);
  assert.deepEqual(require('../class-actor-response').offers(locked,'c'),[]);
});
test('Smuggled copy · Knock Off requires move repair and cancels destruction',()=>{
  const g=committed(true),s=g.state;
  const result=require('../referee-knock-off').resolve(s,{id:'knock',actorPlayerId:'a',payload:{
    targetPlayerId:'b',targetPokemonId:'bmon',moveName:'Silk Scarf',choiceKind:'item',tokenId:'knock-off-curse'}},
    {now,series:s.series,gym:3});
  assert.equal(result.result,'resolved',result.reason);
  const window=s.phaseState[gymId].battlePhase.revisionWindows[0];
  assert.equal(window.requiredChange.removeMoveName,'Boomburst');
  assert.ok(window.requiredChange.movesOnly);
  const repair=()=>require('./protagonist-performance-fixture').send(g,'confirm-revision',{gymId,buildId:'b',windowId:window.id},'b');
  assert.ok(!repair().ok);
  slot(g).moves=['Scratch'];
  const fixed=done(repair());
  assert.deepEqual(team(fixed).lockedSlots[0].setSnapshot.moves,['Scratch']);
  assert.deepEqual(require('../class-sailor').settlePlates(fixed.state,s).map(r=>r.item.id),['aplate']);
  assert.ok(used(fixed,false));
});
test('Smuggled copy · payout destroys the exact transferred Scarf once and restores it on correction',()=>{
  const locked=committed(false);
  const game=require('./class-d-payout-fixture').fixture(),s=game.state,pay=require('../gym-payment-commands');
  game.members=[{userId:'host',role:'owner'}];
  for(const p of s.players)p.trainerClass=s.classStateByPlayerId[p.id].className=p.id==='ninja'?'Protagonist':'Blackbelt';
  const battle=s.battleTeams[gymId].ninja;
  battle.smuggledTechnique={...team(locked).smuggledTechnique,pokemonId:'n-1'};
  Object.assign(battle.lockedSlots[0].setSnapshot,{item:'Silk Scarf',itemInventoryItemId:'bplate',moves:['Boomburst']});
  const scarf=locked.state.players[1].inventory.find(i=>i.id==='bplate');
  s.players[1].inventory=[{...scarf,id:'other'},scarf];
  const c={command:'pay',requestId:'payment',expectedVersion:game.version,gymKey:gymId};
  const paid=done(pay.execute(game,'host',c,now));
  assert.ok(pay.execute(paid,'host',c,now).duplicate);
  assert.deepEqual(paid.state.players[1].inventory.filter(i=>i.name==='Silk Scarf').map(i=>i.id),['other']);
  const restored=done(pay.execute(paid,'host',{command:'undo',requestId:'undo-pay',gymKey:gymId,expectedVersion:paid.version,
    paymentId:paid.gymPayments.payments[0].id},now));
  assert.deepEqual(restored.state.players[1].inventory,s.players[1].inventory);
});
