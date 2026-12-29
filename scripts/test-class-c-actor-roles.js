'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const roles=require('../class-actor-roles'),recovery=require('../perk-vulture');
const bet=require('../class-bet-slip'),teams=require('../player-team-commands');
const delivery=require('../private-gameplay-delivery');
const professor='professor.sent-to-the-professor',wager='gambler.bet-slip';
const now='2026-12-22T12:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
const ok=r=>{assert.ok(r.ok,r.error);return reload(r.game);};
const current=(g,id='a')=>g.state.classStateByPlayerId[id].actorRoles.current;
function undo(g,user='host'){
  return require('../undo-commands').execute(g,user,{command:'undo',requestId:'undo'+g.version,
    expectedVersion:g.version,decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id},now);
}
function assign(s,id,key){
  const player=s.players.find(p=>p.id===id);
  Object.assign(player,{trainerClass:'Actor',trainerClassInstanceId:'actor-'+id});
  (s.classStateByPlayerId||={})[id]={className:'Actor',instanceId:player.trainerClassInstanceId};
  roles.replace(s,id,key,false,'casting:role');
}
function suppress(s,id){
  require('../token-control-effects').resolveColdWave(s,{targetPlayerId:id,choiceKind:'class',sourceEffectId:'wave'},
    {series:s.series,gym:s.gym});
}
function seller(){
  const s={series:'Kanto',gym:3,currentPhase:'action',phaseState:{},log:[],
    players:[{id:'a',siteUserId:'alice',name:'Actor',balance:0,inventory:[]},
      {id:'b',siteUserId:'bob',name:'Seller',balance:0,inventory:[]}],
    modifierInstances:[{id:'sale',modifierId:'buyback-program',gymKey:'Kanto:G3',status:'active'}],
    pokemonTierOverrides:{kadabra:{balanceTier:'Poke'}},
    pokemonRecords:['one','two'].map(id=>({id,name:'Kadabra',currentSpecies:'Kadabra',trainerId:'b',
      status:'Active',rosterType:'Active',effectBuffs:[{id:'grant-'+id,type:'move',move:'Steam Eruption'}]}))};
  assign(s,'a',professor);
  return {state:s,version:1,members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'},{userId:'bob',role:'player'}]};
}
const sell=g=>ok(require('../roster-commands').execute(g,'bob',{playerId:'b',command:'buyback',pokemonId:'one',
  expectedVersion:g.version,requestId:'sell'},now));
function respond(g,user,command,pokemonId,expectedVersion=g.version){
  return recovery.execute(g,user,{playerId:command==='professor'?'a':'b',command,pokemonId,activityId:g.state.interactionEvents[0].id,
    expectedVersion,requestId:command+expectedVersion},now);
}
for(const choice of ['allow-professor','pay-professor'])test('Professor Role on Buyback · '+choice+' preserves payout, identity, authority and ordered undo',()=>{
  const opened=sell(seller()),pay=choice==='pay-professor';
  assert.deepEqual(opened.state.interactionEvents[0].payload.owners,['a']);
  assert.equal(opened.state.players[1].balance,2000);
  assert.equal(respond(opened,'host','professor','one').status,403);
  assert.equal(respond(opened,'alice','professor','two').status,409);
  const pending=ok(respond(opened,'alice','professor','one'));
  assert.ok(respond(pending,'alice','professor','one',opened.version).duplicate);
  assert.equal(respond(pending,'alice',choice).status,403);
  const saved=ok(respond(pending,'bob',choice));
  assert.ok(respond(saved,'bob',choice,undefined,pending.version).duplicate);
  assert.equal(current(saved).spent,false);
  assert.deepEqual(saved.state.players.map(p=>p.balance),pay?[1000,1000]:[0,2000]);
  assert.deepEqual(saved.state.pokemonRecords.map(p=>[p.id,p.trainerId,p.status]),[
    ['one',pay?'b':'a',pay?'Released':'Active'],['two','b','Active']]);
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].id,'grant-one');
  assert.equal(undo(saved,'alice').ok,false);
  const answer=ok(undo(saved));
  assert.deepEqual(answer.state.interactionEvents[0],pending.state.interactionEvents[0]);
  assert.deepEqual(answer.state.players.map(p=>p.balance),[0,2000]);
  const offered=ok(undo(answer));
  assert.deepEqual(offered.state.interactionEvents[0],opened.state.interactionEvents[0]);
  const restored=ok(undo(offered));
  assert.equal(restored.state.players[1].balance,0);
  assert.equal(restored.state.pokemonRecords[0].status,'Active');
});
test('Professor Role respects suppression, excluded releases and loss before the answer',()=>{
  const muted=seller();
  suppress(muted.state,'a');
  assert.ok(!sell(muted).state.interactionEvents?.length);
  for(const releaseReason of ['Purge','Graveyard']){
    const g=seller();
    Object.assign(g.state.pokemonRecords[0],{status:'Released',releasedByEffectId:'rel',releasedSeries:'Kanto',releasedGym:3,releaseReason});
    assert.equal(recovery.openForOwner(g,'rel','b','one',now),undefined);
  }
  const pending=ok(respond(sell(seller()),'alice','professor','one'));
  roles.replace(pending.state,'a',wager,false,'casting:other');
  assert.equal(respond(pending,'bob','allow-professor').status,409);
  assert.equal(respond(pending,'bob','pay-professor').status,409);
});
test('A successful Save the Day pays the protected Actor, undo restores the benefit and saver Fame together',()=>{
  const f=require('./save-the-day-fixture'),g=f.fixture();
  assign(g.state,'b','protagonist.fan-favorite');
  const opened=ok(f.start(g));
  assert.equal(opened.state.players[1].balance,5000);
  const saved=ok(f.choice.execute(opened,'user-c',f.input(opened),f.now));
  assert.equal(saved.state.players[1].balance,6000);
  assert.equal(saved.state.classStateByPlayerId.b.fame,undefined);
  assert.equal(saved.state.classStateByPlayerId.c.fame.current,2);
  const restored=ok(undo(saved));
  assert.equal(restored.state.players[1].balance,5000);
  assert.equal(restored.state.classStateByPlayerId.c.fame.current,3);
  assert.equal(require('../class-protagonist-fame').fanFavoriteUsed(restored.state,'b'),false);
});
function betting(){
  const g=require('./bet-slip-fixture')();
  g.members.push({userId:'watch',role:'spectator'});
  assign(g.state,'a',wager);
  return g;
}
const send=(g,input,user='actor')=>teams.execute(g,user,{command:'bet-slip',gymId:'Kanto:G3',playerId:'a',expectedVersion:g.version,...input},now);
const lock=g=>({step:'lock',requestId:'lock',picks:bet.view(g,'a').rows.map(r=>({battleId:r.battleId,winnerId:r.pair[0],parlay:false}))});
test('Bet Slip Role privately locks once, never buys Parlay and refunds its payment and Role on host undo',()=>{
  const g=betting(),c=lock(g),view=delivery.project(g,'actor').betSlipOptions[0];
  assert.equal(view.parlayCount,0);
  assert.equal(send(g,c,'host').status,403);
  const invalid=structuredClone(c);
  invalid.picks[0].parlay=true;
  assert.equal(send(g,invalid).ok,false);
  for(const change of [s=>s.players[0].balance=0,s=>suppress(s,'a'),
      s=>s.battleSchedules['Kanto:G3'].generatedBattles.find(b=>b.id==='bc').status='Started']){
    const bad=reload(g);change(bad.state);
    assert.equal(send(bad,c).ok,false);
    assert.equal(current(bad).spent,false);
  }
  const saved=ok(send(g,c));
  assert.ok(send(saved,c).duplicate);
  assert.equal(saved.state.players[0].balance,3000);
  assert.equal(current(saved).spent,true);
  assert.equal(send(saved,{...c,requestId:'repeat'}).ok,false);
  assert.equal(send(saved,{step:'hedge',requestId:'hedge',battleId:'bc'}).ok,false);
  for(const user of ['host','watch'])assert.deepEqual(delivery.project(saved,user).betSlipOptions,[]);
  assert.equal(undo(saved,'actor').ok,false);
  const restored=ok(undo(saved));
  assert.equal(restored.state.players[0].balance,6000);
  assert.deepEqual(current(restored),current(g));
  assert.deepEqual(restored.betSlips,[]);
  assert.equal(restored.state.moneyLedger.some(r=>r.sourceType==='bet-slip'),false);
});
test('Native Bet Slip takes priority over a matching Role and Actor cannot inherit predictions from another activation',()=>{
  const g=betting();
  require('./double-major-test-fixture')(g.state,'a','Gambler');
  const c=lock(g);
  assert.equal(bet.view(g,'a').parlayCount,3);
  c.picks.slice(0,3).forEach(p=>p.parlay=true);
  const saved=ok(send(g,c));
  assert.equal(current(saved).spent,false);
  saved.state.modifierInstances[0].suppressed=true;
  assert.equal(send(saved,{...c,requestId:'repeat'}).ok,false);
  assert.equal(send(saved,{step:'hedge',requestId:'hedge',battleId:'bc'}).ok,false);
  assert.equal(current(saved).spent,false);
});
test('A spent or replaced Bet Slip Role keeps private cash claims, without Hot Streak or Jackpot',()=>{
  const g=betting(),saved=ok(send(g,lock(g))),s=saved.state;
  roles.replace(s,'a',professor,false,'casting:next');
  for(const b of s.battleSchedules['Kanto:G3'].generatedBattles){
    if(b.player1Id==='a')continue;
    Object.assign(b,{status:'Completed',battleRecordId:'win'+b.id});
    s.battleRecords.push({id:b.battleRecordId,series:s.series,gym:s.gym,scheduledBattleId:b.id,
      player1Id:b.player1Id,player2Id:b.player2Id,winnerId:b.player1Id});
    if(b.id==='bc')assert.equal(send(saved,{step:'move',requestId:'move',battleId:'bc',targetId:'bd',reward:'normal'}).ok,false);
  }
  assert.deepEqual(require('../class-gambler-rewards').settle(saved,{battleRecordIds:s.battleRecords.map(r=>r.id)}),[]);
  const view=delivery.project(saved,'actor');
  assert.equal(view.betSlipOptions[0].rows.filter(r=>r.normal).length,6);
  assert.equal(view.effectStatus.byPlayer[0].rows.find(r=>r.key==='class:'+wager).status,'ready');
  const c={step:'cash',reward:'normal',battleId:'bc',requestId:'cash'};
  const paid=ok(send(saved,c));
  assert.equal(paid.state.players[0].balance,4000);
  assert.ok(send(paid,c).duplicate);
  assert.equal(send(paid,{...c,requestId:'twice'}).ok,false);
  const restored=ok(undo(paid));
  assert.equal(restored.state.players[0].balance,3000);
  assert.deepEqual(restored.betSlips,saved.betSlips);
  assert.equal(current(restored).id,professor);
});
