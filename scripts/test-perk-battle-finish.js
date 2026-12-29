'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,gymId,now}=require('./team-reveal-fixture');
const rules=require('../perk-battle-finish'),commands=require('../perk-commands');
const {passAll}=require('./referee-response-fixture');
function setup(){
  const g=fixture(),s=g.state;
  s.players[0].perks=['Spotlight Battle','Anti-Carry'];
  s.players.push({id:'c',name:'Casey',siteUserId:'c',perks:['Spotlight Battle'],inventory:[],balance:5000});
  s.battleSchedules={[gymId]:{generatedBattles:[['a','b'],['b','c'],['c','a']].map(([player1Id,player2Id])=>({id:player1Id+player2Id,player1Id,player2Id,status:'Not Started'}))}};
  for(const p of s.pokemonRecords)p.effectBuffs=[{id:'cert-'+p.id,type:'badgeReduction',amount:1,label:'Certification',clearable:true,status:'active'}];
  return g;
}
const command=(g,playerId,action,fields={})=>({command:'battle-finish',action,gymId,playerId,expectedVersion:g.version,requestId:'request'+g.version,...fields});
const send=(g,c,user=c.playerId)=>commands.execute(g,user,c,now);
function ok(r){assert.ok(r.ok,r.error||r.reason);return JSON.parse(JSON.stringify(r.game));}
const run=(g,id,action,fields)=>ok(send(g,command(g,id,action,fields)));
const undo=g=>ok(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.findLast(d=>d.status!=='undone').id,requestId:'undo'+g.version,expectedVersion:g.version},now));
function correct(g){
  while(g.undoFoundation.decisions.findLast(d=>d.status!=='undone').type!=='undoBattleFinish')g=undo(g);
  return undo(g);
}
const challenge=g=>run(g,'a','challenge',{targetPlayerId:'b'});
const answer=(g,action='accept')=>run(g,'b',action,{challengeId:g.state.spotlightChallenges.at(-1).id});
function results(g,paid=false,winner='b'){
  const s=g.state;
  s.currentPhase='battle-results';s.phaseState[gymId]={currentPhase:s.currentPhase,flowState:'gymPayout'};
  s.battleRecords=[{id:'first',series:s.series,gym:1,player1Id:'a',player2Id:'b',winnerId:winner,
    player1Pokemon:[{pokemonId:'a1',kos:8}],player2Pokemon:[{pokemonId:'b1',kos:2},{pokemonId:'b2',kos:3}]},
    {id:'second',series:s.series,gym:1,player1Id:'b',player2Id:'c',winnerId:'c',player1Pokemon:[{pokemonId:'b1',kos:2}],player2Pokemon:[]}];
  if(paid)s.gymResults=[{id:'paid',series:s.series,gym:1,finalizedAt:now,placements:[]}];
  return g;
}
function resolve(g){
  const e=g.state.interactionEvents.at(-1);
  g=passAll(g,e.id);
  return ok(require('../referee-resolution-command').apply(g,{requestId:'resolve',activityId:e.id,promptId:'event:'+e.id,playerId:e.actorPlayerId,expectedVersion:g.version},now));
}
test('Spotlight only accepts a scheduled challenge from the invited seat, with one reservation and correction',()=>{
  let g=setup();
  assert.equal(send(g,command(g,'a','challenge',{targetPlayerId:'a'})).ok,false);
  g=challenge(g);
  assert.equal(send(g,command(g,'b','accept',{challengeId:g.state.spotlightChallenges[0].id}),'c').status,403);
  g=answer(g,'decline');
  assert.deepEqual(rules.invites(g.state,'a'),['b','c']);
  g=challenge(g);
  const first=g.state.spotlightChallenges.at(-1).id;
  g=run(g,'c','challenge',{targetPlayerId:'b'});
  const other=g.state.spotlightChallenges.at(-1).id;
  const c=command(g,'b','accept',{challengeId:first});
  g=ok(send(g,c));assert.ok(send(g,c).duplicate);
  assert.equal(send(g,command(g,'b','accept',{challengeId:other})).ok,false);
  assert.equal(rules.replies(undo(g).state,'b').length,2);
  const forged=structuredClone(g.state);forged.spotlightChallenges=[];
  assert.ok(require('../perk-save-guard').snapshotConflict(g,forged));
});
for(const winner of ['a','b'])test('Spotlight winner '+winner+' steals a nonparticipant from the full Active Roster, once, without a Token',()=>{
  const g=results(answer(challenge(setup())),true,winner),s=g.state,loser=winner==='a'?'b':'a';
  s.pokemonRecords.push({id:'extra',trainerId:loser,name:'Abra',status:'Active',rosterType:'Active'},
    {id:'box',trainerId:loser,name:'Ditto',status:'Active',rosterType:'Battle Box'});
  assert.ok(rules.spotlight(g,winner).some(r=>r.pokemonId==='extra'));
  assert.deepEqual(rules.spotlight(g,loser),[]);
  assert.equal(send(g,command(g,winner,'steal',{targetPokemonId:'box'})).ok,false);
  const opened=run(g,winner,'steal',{targetPokemonId:'extra'});
  assert.equal(rules.spotlight(opened,winner).length,0);
  const done=resolve(opened);
  assert.equal(done.state.pokemonRecords.find(p=>p.id==='extra').trainerId,winner);
  assert.equal(done.state.tokenConsumptions?.length||0,0);
  const reversed=correct(done);
  assert.equal(reversed.state.pokemonRecords.find(p=>p.id==='extra').trainerId,loser);
  assert.ok(rules.spotlight(reversed,winner).length);
});
for(const action of ['smog','steal'])test(action+' honors Payday, refunds on undo and offers Presence before loss',()=>{
  const g=results(answer(challenge(setup())),action==='steal','a'),s=g.state;
  Object.assign(s.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  s.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:gymId}};
  require('../token-control-effects').resolvePayday(s,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'},{series:'Kanto',gym:1});
  const opened=run(g,'a',action,{targetPokemonId:'b1'});
  assert.equal(opened.state.players[0].balance,s.players[0].balance-1000);
  assert.deepEqual(undo(opened).state.players,s.players);
  const done=resolve(opened),event=done.state.interactionEvents.at(-1);
  assert.ok(event.payload.presencePending);
  const protectedGame=ok(require('../class-presence-choice').execute(done,'b',{activityId:event.id,playerId:'b',protect:true,expectedVersion:done.version,requestId:'protect'},now));
  const target=protectedGame.state.pokemonRecords.find(p=>p.id==='b1');
  assert.equal(target.trainerId,'b');
  assert.equal(target.effectBuffs[0].status,'active');
});
test('Zero KOs and unaffordable Spotlight Steal leave no blocking choice',()=>{
  const g=results(answer(challenge(setup())),true,'a'),s=g.state;
  for(const battle of s.battleRecords)for(const side of ['player1Pokemon','player2Pokemon'])for(const p of battle[side])p.kos=0;
  assert.deepEqual(rules.leaders(s,'a'),[]);
  require('../token-control-effects').resolvePayday(s,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'},{series:'Kanto',gym:1});
  s.players[0].balance=0;
  assert.deepEqual(rules.spotlight(g,'a'),[]);
  assert.doesNotMatch(require('../post-payout-boundary').pendingReason(g),/Spotlight/);
});
test('Spotlight draw, missing acceptance and unpaid results do not authorize Steal',()=>{
  for(const g of [results(challenge(setup()),true),results(answer(challenge(setup())),true,''),results(answer(challenge(setup())))])
    assert.deepEqual(rules.spotlight(g,'b'),[]);
});
test('Anti-Carry aggregates exact records, excludes the owner, ranks before buffs and handles ties, pass and undo',()=>{
  const g=results(setup()),s=g.state;
  const targets=()=>rules.anti(g,'a').map(p=>p.pokemonId);
  assert.deepEqual(targets(),['b1']);
  s.pokemonRecords[2].effectBuffs[0].temporary=true;
  assert.deepEqual(targets(),[]);
  s.battleRecords[0].player2Pokemon[1].kos=4;
  assert.deepEqual(targets(),['b2']);
  s.pokemonRecords[2].effectBuffs[0].temporary=false;
  assert.deepEqual(targets(),['b1','b2']);
  const passed=run(g,'a','pass');
  assert.deepEqual(rules.anti(passed,'a'),[]);
  assert.equal(rules.anti(undo(passed),'a').length,2);
  for(const b of s.battleRecords)for(const p of [...b.player1Pokemon,...b.player2Pokemon])p.kos=0;
  assert.deepEqual(targets(),[]);
});
for(const shield of [true,false])test('Anti-Carry canonical Clear Smog, reload, Substitute and correction, shield='+shield,()=>{
  const g=results(setup());
  if(shield)require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b1',sourceEffectId:'shield'},{series:'Kanto',gym:1});
  const c=command(g,'a','smog',{targetPokemonId:'b1'});
  assert.equal(send(g,{...c,targetPokemonId:'b2'}).ok,false);
  const opened=ok(send(g,c));assert.ok(send(opened,c).duplicate);
  const forged=structuredClone(opened.state);forged.battleRecords[0].player2Pokemon[0].kos=0;
  assert.ok(rules.conflict(opened,forged));
  const done=resolve(opened);
  assert.equal(done.state.pokemonRecords[2].effectBuffs[0].status,shield?'active':'removed');
  assert.equal(done.state.tokenConsumptions?.length||0,0);
  assert.equal(rules.anti(correct(done),'a').length,1);
});
