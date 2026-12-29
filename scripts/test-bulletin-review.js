'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const commands=require('../bulletin-commands'),review=require('../bulletin-review'),settle=require('../bulletin-settlement').settle;
const {bulletinQuestBank,bulletinQuestRewards}=require('../bulletin-quest-data');
const now='2026-12-26T16:00:00Z';
const session=g=>g.state.bulletinBoardSessions[0],quest=g=>session(g).quests[0];
function game(title){
  const [difficulty,rows]=Object.entries(bulletinQuestBank).find(([,list])=>list.some(([name])=>name===title));
  const description=rows.find(([name])=>name===title)[1];
  const q={title,description,difficulty,reward:bulletinQuestRewards[difficulty],id:'quest',status:'active',paid:false,completed:false};
  return {version:1,members:[{userId:'host',role:'owner'},{userId:'trainer',role:'player'},{userId:'guest',roomMode:'spectator'}],
    state:{series:'Kanto',gym:1,currentPhase:'action',log:[],moneyLedger:[],players:[{id:'a',name:'A',siteUserId:'trainer',balance:1000},
      {id:'b',name:'B',balance:0},{id:'c',name:'C',balance:0}],pokemonRecords:[{id:'mine',name:'Abra',trainerId:'a'},{id:'theirs',name:'Eevee',trainerId:'b'}],
      bulletinBoardSessions:[{id:'v',playerId:'a',series:'Kanto',gym:1,status:'active',confirmed:true,quests:[q]}]}};
}
const send=(g,values,who='trainer',command='submit-review',version=g.version)=>commands.execute(g,who,
  {command,values,playerId:'a',questId:'quest',requestId:'req'+version,expectedVersion:version},now);
function run(g,values,host=false){
  const call=base=>send(base,values,host?'host':'trainer',host?'review':'submit-review',g.version);
  const r=call(g);assert.ok(r.ok,r.error);
  settle(r.game,now,g);
  const saved=JSON.parse(JSON.stringify(r.game));
  assert.ok(call(saved).duplicate);
  assert.equal(settle(saved,now).length,0);
  return saved;
}
const decide=(g,decision)=>run(g,[decision,quest(g).review.id,'Please check'],true);
for(const [title,values] of [['Voice Acting',['mine','Whistling trill']],['Artist',['mine']],['Ragebait',['b']],['Master Baiter',['b','c']]]){
  test(title+' submission, host-only review, correction and once-only payment',()=>{
    const before=game(title),g=run(before,values),r=quest(g).review;
    assert.equal(review.queue(g.state).length,1);assert.equal(g.state.moneyLedger.length,0);
    assert.equal(send(g,values).status,409);
    for(const user of ['trainer','guest','unknown'])assert.equal(send(g,['approve',r.id],user,'review').status,403);
    assert.equal(send(g,['approve','wrong'],'host','review').status,409);
    const returned=decide(g,'return');assert.equal(returned.state.moneyLedger.length,0);
    assert.equal(quest(returned).review.note,'Please check');
    const retry=run(returned,values);
    assert.equal(send(retry,['approve',r.id],'host','review').status,409);
    const paid=decide(retry,'approve');
    assert.ok(commands.snapshotConflict(retry,paid.state));
    assert.equal(paid.state.players[0].balance,1000+quest(g).reward);
    assert.equal(paid.state.moneyLedger.length,1);
    assert.equal(quest(paid).review.reviewedBy,'host');
    assert.equal(send(paid,['approve',quest(paid).review.id],'host','review').status,409);
    const reversed=decide(paid,'revoke');
    assert.equal(reversed.state.players[0].balance,1000);assert.equal(reversed.state.moneyLedger.length,0);
    assert.equal(quest(reversed).status,'active');
    assert.equal(reversed.state.log.filter(l=>l.type==='bulletin-review').length,5);
  });
}
test('ownership, distinct rivals, expiry and cross-Gym imitation reuse',()=>{
  assert.equal(send(game('Artist'),['theirs']).status,409);
  const released=game('Artist');released.state.pokemonRecords[0].status='Released';
  assert.equal(send(released,['mine']).status,409);
  assert.equal(send(game('Ragebait'),['a']).status,409);
  assert.equal(send(game('Master Baiter'),['b','b']).status,409);
  const pending=run(game('Artist'),['mine']);pending.state.gym=2;
  assert.equal(send(pending,['approve',quest(pending).review.id],'host','review').status,409);
  const paid=decide(run(game('Voice Acting'),['mine','Whistling trill']),'approve');
  const fresh=game('Voice Acting');fresh.state.gym=2;session(fresh).gym=2;session(fresh).id='v2';
  fresh.state.bulletinBoardSessions.push(session(paid));
  assert.equal(send(fresh,['mine','WHISTLING TRILL!']).status,409);
  assert.ok(send(fresh,['mine','A low chirp']).ok);
});
test('third approval grants the free visit, reversal removes it and spent balances are protected',()=>{
  const g=game('Artist');
  session(g).quests.push(...['one','two'].map(id=>({id,status:'completed',paid:true,completed:true})));
  const paid=decide(run(g,['mine']),'approve');
  assert.equal(session(paid).freeNextGymVisit,true);
  const reversed=decide(paid,'revoke');
  assert.equal(session(reversed).freeNextGymVisit,false);
  paid.state.players[0].balance=0;
  assert.equal(send(paid,['revoke',quest(paid).review.id],'host','review').status,409);
});
