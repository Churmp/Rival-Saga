'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const roles=require('../class-actor-roles'),commands=require('../game-corner-commands');
const timing=require('../provisional-declaration-runtime'),reload=g=>JSON.parse(JSON.stringify(g));
const casino='gambler.casino-regular',field='ranger.field-experience';
const visit=g=>g.state.actionServiceSessions[0],current=g=>g.state.classStateByPlayerId.a.actorRoles.current;
const quote=g=>require('../modifier-action-rules').visitCost(g.state,'a','gamecorner');
function fixture(){
  const g=require('./actor-gym-fixture').fixture(true);
  roles.replace(g.state,'a',casino,false,'casting');
  return g;
}
function suppress(s){
  require('../token-control-effects').resolveColdWave(s,{targetPlayerId:'a',choiceKind:'class',sourceEffectId:'wave'},{series:s.series,gym:s.gym});
}
function execute(g,command,user='owner'){
  return commands.execute(g,user,{command,playerId:'a',requestId:command+g.version,expectedVersion:g.version},'now');
}
function play(g,command){
  const r=execute(g,command);assert.ok(r.ok,r.error);
  const next=reload(r.game);
  assert.ok(commands.execute(next,'owner',{command,playerId:'a',requestId:command+g.version,expectedVersion:g.version},'later').duplicate);
  return next;
}
function start(g){
  timing.reserveDestination(g.state,{playerId:'a',locationId:'gamecorner',serviceId:'gamecorner-visit',actionNumber:1,requestId:'reserve'},'now');
  return play(g,'start');
}
function correct(g){
  const d=g.undoFoundation.decisions.findLast(r=>r.status==='available');
  const r=require('../undo-commands').execute(reload(g),'host',{command:'undo',decisionId:d.id,requestId:'undo'+g.version,expectedVersion:g.version},'later');
  assert.ok(r.ok,r.error);return reload(r.game);
}
test('Casino Regular commits once, retains game fees and restores the Role with the visit',()=>{
  const g=fixture();assert.equal(execute(g,'start').status,409);assert.equal(current(g).spent,false);
  const opened=start(g);assert.ok(current(opened).spent);
  assert.equal(current(opened).declarationId,visit(opened).casinoRoleDecisionId);
  assert.equal(timing.actionUsed(timing.actionGymState(opened.state),'a',opened.state),0);
  const copy=reload(opened);roles.replace(copy.state,'a',field,false,'change');roles.replace(copy.state,'a',casino,false,'return');
  assert.equal(quote(copy).actionCost,1);
  const paid=play(opened,'roulette-start');
  assert.equal(paid.state.players[0].balance,19000);
  const refunded=correct(paid);assert.ok(current(refunded).spent);
  const restored=correct(refunded);assert.ok(quote(restored).casinoRegular);
  assert.equal(current(restored).spent,false);assert.equal(restored.state.players[0].balance,20000);
});
test('Only the committed visit may reroll one pending result, including suppression, keep and undo replay',()=>{
  const review=play(play(start(fixture()),'roulette-start'),'roulette-spin');
  assert.ok(visit(review).casinoReview);
  assert.equal(execute(review,'casino-reroll','host').status,403);
  const forged=reload(review);visit(forged).casinoRoleDecisionId='other';
  assert.match(commands.snapshotConflict(review,forged.state),/Game Corner/);
  assert.equal(execute(forged,'casino-reroll').status,409);
  const blocked=reload(review);suppress(blocked.state);
  assert.equal(execute(blocked,'casino-reroll').status,409);
  assert.ok(!visit(play(blocked,'casino-keep')).casinoRerollUsed);
  const result=play(review,'casino-reroll');assert.ok(visit(result).casinoRerollUsed);
  assert.equal(execute(result,'casino-reroll').status,409);
  const restored=correct(result);assert.deepEqual(visit(restored),visit(review));
  assert.deepEqual(visit(play(restored,'casino-reroll')).roulette.spins,visit(result).roulette.spins);
});
for(const hunt of [true,false])test('Spent Casino Regular continues through '+(hunt?'Legendary Hunt':'Modifier Roulette'),t=>{
  const g=fixture(),s=g.state;
  if(!hunt){
    s.gym=1;s.currentPhase='start';s.phaseState={'Kanto:G1':{currentPhase:'start'}};
    current(g).gym=1;
    require('../route-action-commands').ensureRoutes(s);
    require('../modifier-facilities').captureGymStart(g);
    s.currentPhase=s.phaseState['Kanto:G1'].currentPhase='action';
    timing.actionGymState(s,{create:true}).turnOrderPlayerIds=['a'];
    require('../modifier-roulette-effects').apply(g,{addModifierId:'prize-money',instanceId:'prize-money'},'now');
    let calls=0;
    t.mock.method(require('../event-engine-commands'),'random',()=>calls++===0?0.96:0.8);
  }
  const opened=start(g);
  const review=hunt?play(play(opened,'hunt-start'),'hunt-roll'):play(opened,'modifier-roulette-start');
  assert.ok(visit(review).casinoReview);
  const result=play(review,'casino-reroll');
  assert.ok(visit(result).casinoRerollUsed);
  assert.equal(visit(result).purchases.length,1);
  assert.deepEqual(visit(correct(result)),visit(review));
});
test('Field Experience locks once per slot, respects suppression, stored expiry and battle cleanup',()=>{
  const s={series:'Kanto',gym:3,currentPhase:'battle',players:[{id:'a',trainerClass:'Actor',trainerClassInstanceId:'actor',inventory:[]}],
    classStateByPlayerId:{a:{className:'Actor',instanceId:'actor'}},lingeringStatuses:[],
    pokemonRecords:['one','two'].map(id=>({id,name:'Gible',trainerId:'a',effectBuffs:[]}))};
  function levels(state){
    const slots=state.pokemonRecords.map(p=>({pokemonRecordId:p.id,moves:['Tackle'],ability:'Sand Veil',level:999}));
    const result=require('../server-team-rules').buildLockedTeam(state,'a',{id:'build',slots},new Date().toISOString());
    assert.ok(result.ok,result.error);return result.team.lockedSlots.filter(p=>p.pokemonRecordId).map(p=>p.setSnapshot.level);
  }
  roles.replace(s,'a',field,false,'casting');assert.deepEqual(levels(s),[103,103]);
  roles.replace(s,'a',casino,true,'change');
  const blocked=reload(s);suppress(blocked);assert.deepEqual(levels(blocked),[100,100]);
  const refreshed=reload(s);roles.replace(refreshed,'a',field,false,'again');assert.deepEqual(levels(refreshed),[103,103]);
  s.currentPhase='battle-results';assert.deepEqual(levels(s),[100,100]);
  s.currentPhase='battle';s.gym=4;assert.deepEqual(levels(reload(s)),[104,104]);
  s.gym=5;assert.deepEqual(levels(s),[100,100]);assert.ok(s.pokemonRecords.every(p=>!p.effectBuffs.length));
});
