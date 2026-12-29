'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,end}=require('./actor-gym-fixture'),roles=require('../class-actor-roles');
const timing=require('../provisional-declaration-runtime'),ranger=require('../ranger-commands');
const quote=g=>require('../modifier-action-rules').visitCost(g.state,'a','ranger-base');
const current=g=>g.state.classStateByPlayerId.a.actorRoles.current;
const reload=g=>JSON.parse(JSON.stringify(g));
function suppress(g){
  require('../token-control-effects').resolveColdWave(g.state,{targetPlayerId:'a',choiceKind:'class',sourceEffectId:'suppress'},{series:'Kanto',gym:3});
}
function correct(g){
  const d=g.undoFoundation.decisions.findLast(r=>r.status==='available');
  const result=require('../undo-commands').execute(reload(g),'host',{command:'undo',decisionId:d.id,requestId:'undo'+d.id,expectedVersion:g.version},'later');
  assert.ok(result.ok,result.error);return result.game;
}
const start={playerId:'a',command:'start',requestId:'visit',expectedVersion:1};
function reserve(g){
  timing.reserveDestination(g.state,{playerId:'a',locationId:'ranger-base',serviceId:'ranger-base-visit',actionNumber:1,requestId:'reserve'},'now');
}
test('Ranger Authority commits only the free visit, keeps service costs and reverses in order',()=>{
  const g=fixture(true);
  assert.equal(ranger.execute(g,'owner',start,'now').status,409);
  reserve(g);
  assert.equal(ranger.execute(g,'host',start,'now').status,403);
  const result=ranger.execute(g,'owner',start,'now');assert.ok(result.ok,result.error);
  const next=reload(result.game);
  assert.equal(current(g).spent,false);assert.ok(current(next).spent);
  assert.equal(current(next).declarationId,next.undoFoundation.decisions.at(-1).id);
  assert.ok(ranger.execute(next,'owner',start,'now').duplicate);
  assert.equal(timing.actionUsed(timing.actionGymState(next.state),'a',next.state),0);
  const forged=reload(next);current(forged).spent=false;
  assert.match(roles.snapshotConflict(next,forged.state),/Actor/);
  roles.replace(forged.state,'a','youngster.role-model',false,'replacement');
  roles.replace(forged.state,'a','ranger.ranger-authority',false,'return');
  assert.equal(quote(forged).actionCost,1);
  const paid=ranger.execute(next,'owner',{...start,expectedVersion:next.version,command:'reserve',requestId:'paid'},'now');
  assert.ok(paid.ok,paid.error);assert.equal(paid.game.state.players[0].balance,17000);
  const refunded=correct(paid.game);assert.ok(current(refunded).spent);
  assert.equal(refunded.state.players[0].balance,20000);
  const restored=correct(refunded);assert.equal(current(restored).spent,false);
  assert.ok(quote(restored).rangerAuthority);
});
test('Suppression leaves a paid visit available without spending the Role and prevents Role Model at Gym End',()=>{
  const g=fixture(true);suppress(g);reserve(g);
  const result=ranger.execute(g,'owner',start,'now');assert.ok(result.ok,result.error);
  assert.equal(current(result.game).spent,false);
  assert.equal(timing.actionUsed(timing.actionGymState(result.game.state),'a',result.game.state),1);
  const shop=fixture();suppress(shop);assert.equal(end(shop).state.youngsterGymRewards,undefined);
  const missed=fixture();missed.state.phaseState['Kanto:G3'].flowState='endGym';
  assert.equal(end(missed).state.youngsterGymRewards,undefined);
});
test('Role Model freezes rival MVPs once without Breakout, including phase correction',()=>{
  const g=fixture(),prior=structuredClone(g),patch={};
  end(g,prior.state,patch);end(g,prior.state,patch);
  const row=g.state.youngsterGymRewards.a;
  assert.equal(patch.log.length,1);assert.equal(row.roleId,current(g).id);
  assert.deepEqual(row.breakoutIds,[]);assert.equal(row.rivalMvps[0].name,'Scyther');
  const boundary=require('../referee-boundary-undo'),loaded=reload(g);
  const d=boundary.capture(prior,loaded,{id:'end',type:'gameflow-advance'},patch);
  assert.equal(boundary.reason(loaded,d),'');boundary.reverse(loaded,d,'later');
  assert.equal(loaded.state.youngsterGymRewards,undefined);
});
test('Role Model owner claims two compatible moves once, persists through replacement and supports host undo',()=>{
  const g=end(fixture()),view=game=>require('../class-youngster-reward').view(game,'a');
  const v=view(g),recipient=v.recipients[0];assert.deepEqual(v.qualifiers,[]);
  const c={command:'role-model',playerId:'a',sourceId:v.sourceId,pokemonId:recipient.id,rivalId:v.rivals[0].pokemonId,moves:recipient.moves.slice(0,2),expectedVersion:g.version,requestId:'moves'};
  const claim=(game,user='owner',fields={})=>require('../player-team-commands').execute(game,user,{...c,...fields},'now');
  assert.equal(claim(g,'host').status,403);
  assert.equal(claim(g,'owner',{pokemonId:'bench'}).status,409);
  const result=claim(g);assert.ok(result.ok,result.error);
  const next=reload(result.game);assert.ok(claim(next).duplicate);
  assert.equal(current(next).spent,false);assert.equal(view(next),null);
  const copy=reload(next);roles.replace(copy.state,'a','ranger.ranger-authority',false,'replacement');
  assert.deepEqual(copy.state.pokemonRecords.find(p=>p.id===recipient.id).effectBuffs.at(-1).moveNames,c.moves);
  assert.ok(view(correct(next)).rivals.length);
});
