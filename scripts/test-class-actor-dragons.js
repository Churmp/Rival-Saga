'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {actor,immediate,badge,calling,gymId}=require('./actor-dragon-fixture');
const {done,reload,routeCopy}=require('./protagonist-performance-fixture');
const {now}=require('./save-the-day-fixture');
const roles=require('../class-actor-roles'),teams=require('../player-team-commands'),routes=require('../route-action-commands');
const forms=require('../team-form-rules'),dragon=require('../class-dragon-calling'),offerings=require('../class-badge-offering');
const {project}=require('../private-gameplay-delivery');
const latest=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const role=(g,id='a')=>g.state.classStateByPlayerId[id].actorRoles.current;
const run=(g,c,user='alice')=>(['explore','dragon-claim'].includes(c.command)?routes:teams).execute(g,user,c,now);
const act=(g,cmd)=>({playerId:'a',expectedVersion:g.version,requestId:'declare-'+g.version,...cmd});
const spend=g=>act(g,{command:'badge-offering',gymId,slotIndex:0,buildId:'draft',pokemonId:'mon0'});
const explore=g=>act(g,{command:'explore',routeNumber:1,dragonType:'Dragon'});
const undo=(g,d=latest(g),group=false,user='host')=>require('../undo-commands').execute(g,user,{command:group?'undo-action':'undo',
  decisionId:d.id,requestId:'reverse-'+g.version,expectedVersion:g.version},now);
const cold=(g,id)=>require('../token-control-effects').resolveColdWave(g.state,{targetPlayerId:id,choiceKind:'class',sourceEffectId:'wave'},{series:'Kanto',gym:3});

for(const ability of [calling,badge])test(ability+' · valid Casting Call, invalid, unauthorized and suppressed use never spend a Role',()=>{
  const g=actor(ability),c=ability===calling?explore(g):spend(g);
  assert.equal(run(g,c,'bob').status,403);
  assert.equal(run(g,{...c,expectedVersion:0}).ok,false);
  assert.equal(run(g,{...c,...(ability===calling?{dragonType:'Dark'}:{slotIndex:1})}).ok,false);
  const poor=reload(g),player=poor.state.players[0];
  player.balance=1999;
  player.badgePoints=1;
  player.perks=['Secret Badge'];
  poor.modifierEffectLedger={instances:[{modifierId:'badge-grant',gymKey:gymId,status:'active',grants:[{playerId:'a',amount:1}]}]};
  const before=reload(poor);
  assert.equal(run(poor,c).ok,false);
  assert.deepEqual(poor,before);
  cold(g,'a');
  assert.equal(run(g,c).ok,false);
  assert.equal(role(g).spent,false);
});

test('Dragon Calling · Role spent on payment, private fixed options, exact claim and ordered undo',()=>{
  const g=actor(calling);
  const hazard=require('../infestation-runtime').establish(g.state,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'infest'},now);
  g.state.lingeringStatuses.push({id:'payday',type:'payday',status:'active',targetPlayerId:'b',series:'Kanto',gym:3});
  const c=explore(g),pending=done(run(g,c)),start=latest(pending);
  assert.equal(run(pending,c).duplicate,true);
  assert.equal(pending.state.players[0].balance,8000);
  assert.equal(role(pending).declarationId,start.id);
  assert.equal(role(pending).spent,true);
  assert.deepEqual(project(pending,'bob').dragonCallingOptions,[]);
  assert.deepEqual(project(pending,'host').dragonCallingOptions,[]);
  const v=project(pending,'alice').dragonCallingOptions[0].pending;
  assert.equal(new Set(v.options.map(o=>o.id)).size,4);
  for(const opt of v.options){
    assert.ok(require('../class-typed-acquisition-pool').matchesType(opt.name,'Dragon'));
    assert.ok(forms.tierIndex(opt.tier)<=forms.tierIndex(forms.gymNaturalTier(g.state))+2);
  }
  const pick=act(pending,{command:'dragon-claim',opportunityId:v.opportunityId,speciesId:v.options[0].id});
  assert.equal(run(pending,pick,'bob').status,403);
  assert.equal(run(pending,{...pick,speciesId:'forged'}).ok,false);
  const claimed=done(run(pending,pick));
  assert.equal(run(claimed,pick).duplicate,true);
  assert.equal(claimed.state.rosterAcquisitions.at(-1).kind,'dragon-calling');
  assert.equal(undo(claimed,start).ok,false);
  const again=done(undo(claimed));
  assert.deepEqual(dragon.view(again,'a').pending,v);
  assert.equal(role(again).spent,true);
  const back=done(undo(again,start,true));
  assert.deepEqual(role(back),role(g));
  assert.equal(back.state.players[0].balance,10000);
  const route=game=>game.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
  for(const game of [pending,claimed,again,back]){
    assert.deepEqual(game.state.lingeringStatuses.find(r=>r.id===hazard.id),hazard);
    assert.equal(game.state.players[1].balance,10000);
    assert.deepEqual(route(game).residents,route(g).residents);
    assert.deepEqual(route(game).publicDiscoveryResidentIds,route(g).publicDiscoveryResidentIds);
  }
  assert.deepEqual(dragon.view(done(run(back,explore(back))),'a').pending.options,v.options);
  roles.replace(claimed.state,'a',calling,false,'steal:again');
  assert.equal(dragon.view(claimed,'a'),undefined);
  assert.equal(run(claimed,explore(claimed)).ok,false);
});

test('Badge Offering · position stays private, no second use on recopy and exact reversal before lock',()=>{
  const g=actor(badge),c=spend(g),paid=done(run(g,c)),d=latest(paid);
  assert.equal(run(paid,c).duplicate,true);
  assert.equal(role(paid).spent,true);
  assert.equal(role(paid).declarationId,d.id);
  assert.equal(paid.state.players[0].badgePoints,4);
  const privateDraft=require('../private-draft-snapshots').project;
  assert.equal(forms.badgeOffering(privateDraft(paid.state,paid,'alice'),'a').slotIndex,0);
  for(const user of ['host','bob'])assert.equal(forms.badgeOffering(privateDraft(paid.state,paid,user),'a'),undefined);
  const bonus=(id,i)=>forms.partySlotRules(paid.state,'a',{pokemonRecordId:id,slotIndex:i},{effectBuffs:[]}).effectBuffs.find(b=>b.sourceName==='Badge Offering')?.amount||0;
  paid.state.pokemonRecords.push({id:'second',name:'Dratini',trainerId:'a'},{id:'third',name:'Pikachu',trainerId:'a'});
  assert.deepEqual([bonus('second',0),bonus('mon0',1),bonus('third',0)],[3,0,0]);
  assert.equal(undo(paid,d,false,'alice').ok,false);
  const locked=reload(paid);
  locked.state.battleTeams={[gymId]:{a:{locked:true}}};
  assert.equal(undo(locked,d).ok,false);
  const restored=done(undo(paid));
  assert.deepEqual(role(restored),role(g));
  assert.equal(restored.state.players[0].badgePoints,5);
  roles.replace(paid.state,'a',badge,false,'steal:again');
  assert.equal(offerings.view(paid,'a'),undefined);
  assert.equal(run(paid,spend(paid)).ok,false);
});

test('Badge Offering · spending persists through Role loss, suppresses Gym Badges and reverses after payout correction',()=>{
  const fixture=require('./class-d-payout-fixture'),payment=require('../gym-payment-commands');
  const g=fixture.spotlight(fixture.fixture()),s=g.state;
  g.members=[{userId:'host',role:'owner'},{userId:'alice',role:'player'}];
  Object.assign(s.players[0],{siteUserId:'alice',badgePoints:5});
  roles.replace(s,'ninja',badge,false,'casting:test');
  const end=reload(s);
  s.phase=s.currentPhase='battle';
  s.phaseState=actor(badge).state.phaseState;
  s.battleTeams={};s.battleSchedules={};s.battleRecords=[];
  s.pokemonRecords.push({id:'dragon',name:'Gible',trainerId:'ninja',status:'Active',rosterType:'Active'});
  s.teambuilder={activeBuildByPlayerId:{ninja:'draft'},buildsByPlayerId:{ninja:[{id:'draft',playerId:'ninja',series:'Kanto',gym:3,
    slots:[{pokemonRecordId:'dragon',moves:['Tackle'],ability:'Sand Veil'}]}]}};
  const paid=done(run(g,{...spend(g),playerId:'ninja',pokemonId:'dragon'}));
  const before=reload(paid);
  // This Dragon was benched. The completed Battle fixture has no boosted slot.
  for(const field of ['phase','currentPhase','phaseState','battleTeams','battleSchedules','battleRecords'])paid.state[field]=end[field];
  roles.replace(paid.state,'ninja',calling,false,'steal:later');
  const cmd={command:'pay',gymKey:gymId,requestId:'pay',expectedVersion:paid.version};
  const control=reload(paid);
  delete control.state.badgeOfferings;
  assert.ok(done(payment.execute(control,'host',cmd,now)).state.players[0].badgePoints>4);
  const result=done(payment.execute(paid,'host',cmd,now));
  assert.equal(result.state.players[0].badgePoints,4);
  assert.equal(result.state.classStateByPlayerId.ninja.spotlight,2);
  assert.equal(role(result,'ninja').id,calling);
  assert.ok(payment.execute(result,'host',cmd,now).duplicate);
  assert.equal(undo(result,latest(before)).ok,false);
  const back=done(payment.execute(result,'host',{...cmd,command:'undo',paymentId:result.state.gymResults[0].paymentId,
    expectedVersion:result.version,requestId:'back'},now));
  assert.equal(back.state.players[0].badgePoints,4);
  assert.equal(back.state.classStateByPlayerId.ninja.spotlight,1);
  assert.deepEqual(back.state.badgeOfferings,before.state.badgeOfferings);
});

for(const ability of [calling,badge])for(const mode of ['quick','support'])
test(mode+' · '+ability+' requires a completed original, consumes independent resources and shares the native limit',()=>{
  const quick=mode==='quick',route=ability===calling,g=immediate(ability,quick);
  const offers=game=>require('../class-actor-response').offers(game,'b');
  const [offer]=offers(g);
  assert.equal(offer.abilityId,ability);
  assert.equal(offer.mode,mode);
  assert.deepEqual(project(g,'host').actorCopies,[]);
  const performance=route?{routeNumber:1,dragonType:'Flying'}:{buildId:'b',slotIndex:0,pokemonId:'b'};
  const cmd=act(g,{command:'actor-copy',mode,eventId:offer.eventId,playerId:'b',performance});
  const send=(game,extra={})=>run(game,{...cmd,...extra},'bob');
  assert.equal(run(g,cmd,'alice').status,403);
  assert.equal(send(g,{performance:{...performance,targetPlayerId:'c'}}).ok,false);
  assert.equal(send(g,{dirtyTricks:true}).ok,false);
  const invalid=route?[
    s=>s.rosterAcquisitions=[],s=>s.moneyLedger=[],s=>s.pokemonRecords.pop(),s=>s.players[1].balance=1999
  ]:[s=>s.badgeOfferings={},s=>s.players[1].badgePoints=0,s=>s.teambuilder.buildsByPlayerId.b[0].slots=[]];
  for(const change of [...invalid,s=>s.log.unshift({id:'late'})]){
    const stale=reload(g);change(stale.state);
    assert.deepEqual(offers(stale),[]);
    assert.equal(send(stale).ok,false);
  }
  const blocked=reload(g);cold(blocked,'b');
  assert.equal(send(blocked).ok,false);
  if(route)assert.deepEqual(offers(routeCopy(false,quick,true)),[]);
  const paid=done(send(g)),d=latest(paid);
  assert.equal(send(paid).duplicate,true);
  assert.equal(d.quickChange.eventId,latest(g).id);
  assert.equal(paid.state.players[1][route?'balance':'badgePoints'],route?8000:4);
  assert.deepEqual(paid.state.players[0],g.state.players[0]);
  if(quick)assert.deepEqual(role(paid,'b'),role(g,'b'));
  assert.equal(undo(paid,latest(g)).ok,false);
  if(route){
    const v=dragon.view(paid,'b').pending;
    assert.equal(v.dragonType,'Flying');
    assert.equal(v.options.length,4);
    const claimed=done(run(paid,act(paid,{playerId:'b',command:'dragon-claim',opportunityId:v.opportunityId,speciesId:v.options[0].id}),'bob'));
    assert.equal(dragon.view(claimed,'b'),undefined);
    assert.equal(claimed.state.rosterAcquisitions.at(-1).playerId,'b');
  }else assert.equal(offerings.view(paid,'b'),undefined);
  const restored=done(undo(paid,d,route));
  assert.equal(restored.state.players[1][route?'balance':'badgePoints'],route?10000:5);
  assert.equal(offers(restored)[0].mode,mode);
});
