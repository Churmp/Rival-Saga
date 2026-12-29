'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {actions,gift,accepted,draft,submit,prepared,hand,tech,gymId,answer,done,send,reload}=require('./actor-sailor-fixture');
const roles=require('../class-actor-roles'),actors=require('../class-actor-response');
const teams=require('../player-team-commands'),trade=require('../transaction-commands'),effects=require('../token-control-effects');
const timing=require('../provisional-declaration-runtime'),project=require('../private-gameplay-delivery').project;
const now='2026-12-22T22:00:00Z';
const role=g=>g.state.classStateByPlayerId.b.actorRoles?.current;
const last=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=last(g))=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},now);
const offer=(g,id='b')=>actors.offers(g,id).find(o=>o.mode==='quick');
const allowance=(g,id='c')=>timing.actionAllowance(g.state,id);
function off(game){
  const g=reload(game);
  g.state.modifierInstances=[{id:'off',modifierId:'classless-gym',gymKey:gymId,status:'active'}];
  return g;
}
function guidance(g,key){
  const rows=view=>view.byPlayer.flatMap(p=>p.rows.filter(r=>r.actorRole));
  const owner=rows(project(g,'bob').effectStatus);
  assert.deepEqual(rows(require('../effect-delivery').project(g,'bob')),owner);
  assert.deepEqual(owner.map(r=>[r.key,r.status]),[['class:'+key,'ready']]);
  for(const user of ['alice','host'])assert.deepEqual(rows(project(g,user).effectStatus),[]);
  assert.deepEqual(rows(project(off(g),'bob').effectStatus),[]);
}
function quick(g,performance){
  const c={command:'actor-copy',mode:'quick',eventId:offer(g).eventId,playerId:'b',requestId:'quick',expectedVersion:g.version,performance};
  assert.equal(teams.execute(g,'alice',c,now).ok,false);
  const saved=done(teams.execute(g,'bob',c,now));
  assert.ok(teams.execute(saved,'bob',c,now).duplicate);
  assert.ok(actors.used(saved,'b'));
  return saved;
}
test('Helping Hand spends the Role at offer, grants only on acceptance and restores both stages in order',()=>{
  const g=actions(),c={command:'helping-hand',playerId:'b',toPlayerId:'c',gymId,instanceId:'actor',requestId:'offer',expectedVersion:g.version};
  guidance(g,hand);
  assert.equal(trade.execute(g,'carol',c,now).ok,false);
  assert.equal(gift(off(g)).ok,false);
  assert.equal(gift(g,'b','b').ok,false);
  assert.equal(role(g).spent,false);
  const sent=done(trade.execute(g,'bob',c,now));
  assert.ok(trade.execute(sent,'bob',c,now).duplicate);
  assert.equal(role(sent).declarationId,last(sent).id);
  assert.equal(role(sent).spent,true);
  assert.equal(gift(sent,'b','a').ok,false);
  assert.equal(allowance(sent),allowance(g));
  assert.deepEqual(project(sent,'bob').helpingHandOptions,[]);
  const received=done(answer(sent));
  assert.equal(allowance(received),allowance(g)+1);
  assert.equal(allowance(received,'b'),allowance(g,'b'));
  assert.equal(undo(received,last(sent)).ok,false);
  const back=done(undo(received));
  assert.equal(allowance(back),allowance(g));
  assert.deepEqual(back.state.transactions,sent.state.transactions);
  assert.equal(role(back).spent,true);
  const restored=done(undo(back));
  assert.deepEqual(role(restored),role(g));
  assert.deepEqual(restored.state.transactions,[]);
});
test('Pending Role offer respects Embargo, suppression, decline, cap and source changes',()=>{
  const pending=done(gift(actions()));
  const blocked=reload(pending),cap=reload(pending),replaced=reload(pending);
  effects.resolveEmbargo(blocked.state,{targetPlayerId:'c',sourceEffectId:'lock'});
  cap.state.actionServiceSessions=[{locationId:'gamecorner',playerId:'c',gym:3,series:'Kanto',hunt:{status:'completed',bonusActions:2}}];
  roles.replace(replaced.state,'b',hand,false,'new');
  for(const game of [blocked,cap,off(pending),replaced]){
    assert.equal(answer(game).ok,false);
    const declined=done(answer(game,'decline'));
    assert.equal(allowance(declined),allowance(game));
    assert.equal(role(declined).spent,role(game).spent);
    assert.equal(offer(declined),undefined);
  }
});
test('Only the native accepted gift enables Quick Change, which needs another acceptance and shares recipient limits',()=>{
  const sent=done(gift(actions(true),'a'));
  assert.deepEqual(actors.offers(sent,'b'),[]);
  assert.deepEqual(actors.offers(done(answer(sent,'decline')),'b'),[]);
  assert.equal(send(sent,'actor-copy',{mode:'steal',eventId:last(sent).id,followUp:tech},'b').ok,false);
  const g=accepted();
  assert.equal(offer(g).abilityId,hand);
  const pending=quick(g,{toPlayerId:'a'});
  assert.equal(allowance(pending,'a'),allowance(g,'a'));
  const ok=done(answer(pending));
  assert.equal(allowance(ok,'a'),allowance(g,'a')+1);
  const recast=reload(ok);
  roles.replace(recast.state,'b',hand,false,'again');
  assert.equal(gift(recast,'b','a').ok,false);
  assert.ok(gift(recast).ok);
  const back=done(undo(done(undo(ok))));
  assert.ok(!actors.used(back,'b'));
  assert.deepEqual(back.state.transactions,g.state.transactions);
});
test('Completed Role gifts cannot chain or bypass the original per-recipient limit after recasting',()=>{
  const g=actions();
  g.state.players[0].trainerClass=g.state.classStateByPlayerId.a.className='Actor';
  const sent=done(gift(g)),ok=done(answer(sent));
  assert.equal(offer(ok,'a'),undefined);
  roles.replace(ok.state,'b',hand,false,'recast');
  assert.equal(gift(ok).ok,false);
  assert.ok(gift(ok,'b','a').ok);
});
const locked=g=>g.state.battleTeams[gymId].b;
for(const [item,move] of [['Splash Plate','Surf'],['Silk Scarf','Boomburst']])
test('Smuggled Technique private Role locks '+item+' once and follows its exact inventory identity through cleanup and undo',()=>{
  const g=draft(false,item,move),c={command:'submit-team',playerId:'b',buildId:'b',gymId,requestId:'lock',expectedVersion:g.version};
  guidance(g,tech);
  assert.equal(teams.execute(g,'host',c,now).ok,false);
  assert.equal(submit(off(g)).ok,false);
  const saved=done(teams.execute(g,'bob',c,now));
  assert.ok(teams.execute(saved,'bob',c,now).duplicate);
  assert.equal(role(saved).spent,true);
  assert.equal(role(saved).declarationId,saved.playerTeamReceipts.at(-1).smuggledRole.id);
  assert.ok(!saved.playerTeamReceipts.at(-1).smuggledOrigin);
  assert.equal(locked(saved).smuggledTechnique.itemId,'bplate');
  assert.equal(locked(saved).smuggledTechnique.move,move);
  assert.doesNotMatch(JSON.stringify(saved.state.log[0]),/smuggled|Surf|Boomburst|bplate|Role spent/i);
  for(const user of ['host','alice']){
    const view=require('../private-team-snapshots').project(saved.state.battleTeams,saved,user);
    assert.doesNotMatch(JSON.stringify(view[gymId].b),/smuggled|Surf|Boomburst|bplate|bmon/i);
  }
  assert.equal(undo(saved).ok,false);
  roles.replace(saved.state,'b',hand,false,'later');
  const pay=require('../gym-payment-commands'),room=require('./class-d-payout-fixture').fixture(),s=room.state;
  room.members=[{userId:'host',role:'owner'}];
  for(const p of s.players)p.trainerClass=s.classStateByPlayerId[p.id].className='Actor';
  const team=s.battleTeams[gymId].ninja;
  team.smuggledTechnique={...locked(saved).smuggledTechnique,pokemonId:'n-1'};
  Object.assign(team.lockedSlots[0].setSnapshot,{item,itemInventoryItemId:'bplate',moves:[move]});
  s.players[1].inventory=reload(saved.state.players[1].inventory);
  const input={command:'pay',requestId:'pay',expectedVersion:room.version,gymKey:gymId};
  const paid=done(pay.execute(room,'host',input,now));
  assert.ok(pay.execute(paid,'host',input,now).duplicate);
  assert.deepEqual(paid.state.players[1].inventory.filter(i=>i.name===item).map(i=>i.id),['bspare']);
  const back=done(pay.execute(paid,'host',{command:'undo',requestId:'reverse-pay',gymKey:gymId,expectedVersion:paid.version,paymentId:paid.gymPayments.payments[0].id},now));
  assert.deepEqual(back.state.players[1].inventory,s.players[1].inventory);
});
for(const substitute of [false,true])test('Knock Off against the committed Actor Plate and ordered correction, Substitute '+substitute,()=>{
  const ready=require('./actor-sailor-fixture').knockOff(substitute),s=ready.state;
  const root=require('../referee-resolution-command');
  const c={requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version};
  const saved=done(root.apply(ready,c,now));
  assert.ok(root.apply(saved,c,now).duplicate);
  const windows=saved.state.phaseState[gymId].battlePhase.revisionWindows;
  assert.equal(windows.length,substitute?0:1);
  if(!substitute)assert.equal(windows[0].requiredChange.removeMoveName,'Surf');
  const items=saved.state.players[1].inventory;
  assert.equal(items.some(i=>i.id==='bplate'),substitute);
  assert.ok(items.some(i=>i.id==='bspare'));
  assert.ok(role(saved).spent);
  const back=done(undo(saved));
  assert.deepEqual(back.state.players[1].inventory,s.players[1].inventory);
  assert.deepEqual(back.state.battleTeams,s.battleTeams);
  assert.ok(role(back).spent);
});
test('Quick Change authorization never double-spends a matching Smuggled Technique Role',()=>{
  const g=draft();
  const native=done(submit(g,'a'));
  const enabled=quick(native,{choice:'enable'});
  const saved=done(submit(enabled));
  assert.equal(role(saved).spent,false);
  assert.ok(actors.used(saved,'b'));
  assert.equal(locked(saved).smuggledTechnique.itemId,'bplate');
  assert.equal(submit(saved).ok,false);
});
test('Ordinary moves do not spend a Role. Illegal type, banned move and missing material cannot lock',()=>{
  for(const g of [draft(false,'Silk Scarf','Shell Smash'),draft(false,'Splash Plate','Boomburst'),draft(false,'Icicle Plate','Hail')]){
    assert.equal(submit(g).ok,false);
    assert.equal(role(g).spent,false);
  }
  const missing=draft();
  missing.state.players[1].inventory=[];
  assert.equal(submit(missing).ok,false);
  const ordinary=done(submit(draft(false,'Flame Plate','Ember')));
  assert.ok(!locked(ordinary).smuggledTechnique);
  assert.equal(role(ordinary).spent,false);
});
test('Quick Change makes an independent private selection, reversible only before lock, with no recursion',()=>{
  const g=prepared();
  assert.equal(offer(g).abilityId,tech);
  const enabled=quick(g,{choice:'enable'});
  assert.deepEqual(project(enabled,'bob').smuggledCopyOwners,['b']);
  assert.deepEqual(project(enabled,'alice').smuggledCopyOwners,[]);
  const back=done(undo(enabled));
  assert.ok(!actors.used(back,'b'));
  assert.equal(submit(back).ok,false);
  const saved=done(submit(enabled));
  assert.equal(locked(saved).smuggledTechnique.itemId,'bplate');
  assert.equal(undo(saved,last(enabled)).ok,false);
  assert.equal(offer(saved),undefined);
  g.state.teambuilder.buildsByPlayerId.b[0].slots[0].moves=['Scratch'];
  const late=done(submit(g,'b'));
  assert.equal(offer(late),undefined);
});
