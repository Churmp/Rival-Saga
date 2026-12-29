'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const collector=require('../class-collector-promotion'),commands=require('../player-team-commands'),undo=require('../undo-commands');
const now='2026-12-20T12:00:00Z';
function fixture(){
  const g=require('./blackbelt-training-fixture').fixture(),s=g.state;
  s.currentPhase='action';s.phaseState['Kanto:G3']={currentPhase:'action'};
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Collector';
  s.rosterAcquisitions=collector.view(g,'a').missing.map((type,i)=>({types:[type],series:'Johto',gym:4,phase:'action',playerId:'a',pokemonId:'old'+i,decisionId:'grant'+i,rewardKeys:[]}));
  return g;
}
const claim=(g,c={},user='owner')=>commands.execute(g,user,{command:'complete-the-collection',playerId:'a',sourceId:'blackbelt',className:'Hiker',requestId:'promote',expectedVersion:g.version,...c},now);
function revert(g){
  const decisionId=g.undoFoundation.decisions.find(d=>d.type==='undoCollectorPromotion').id;
  const r=undo.execute(g,'host',{command:'undo',decisionId,expectedVersion:g.version,requestId:'undo'},now);
  assert.ok(r.ok,r.error);return r.game;
}
test('Collection uses all 18 natural types across history, rejects rival credit, frozen access and forged options',()=>{
  const g=fixture(),s=g.state;
  assert.equal(s.rosterAcquisitions.length,18);
  s.rosterAcquisitions.at(-1).playerId='b';
  assert.deepEqual(collector.view(g,'a').missing,['Water']);
  assert.equal(claim(g).ok,false);
  s.rosterAcquisitions.at(-1).playerId='a';
  assert.ok(collector.view(g,'a').classes.includes('Hiker'));
  for(const invalid of [{className:'Collector'},{className:'invented'},{expectedVersion:0},{sourceId:'wrong'}])assert.equal(claim(g,invalid).ok,false);
  assert.equal(claim(g,{},'host').status,403);
  s.classStateByPlayerId.a.frozenAbilities=[{abilityId:'collector.complete-the-collection',instanceId:'blackbelt'}];
  assert.equal(claim(g).ok,false);
});
test('Collector promotion survives retry and reload, blocks dependent removal, restores exact assignment on undo',()=>{
  const g=fixture(),r=claim(g);
  assert.ok(r.ok,r.error);
  const saved=JSON.parse(JSON.stringify(r.game));
  assert.equal(saved.state.players[0].trainerClass,'Hiker');
  assert.ok(claim(saved,{expectedVersion:0}).duplicate);
  assert.equal(claim(saved,{className:'Ranger'}).ok,false);
  assert.equal(claim(saved,{requestId:'again'}).ok,false);
  const history=require('../acquisition-history'),rows=g.state.rosterAcquisitions;
  assert.match(history.choiceRemovalReason(saved,rows.slice(1),rows),/Collection/);
  assert.throws(()=>history.peel(saved,{id:'grant0',acquisitionBatch:{rows:[rows[0]],payments:[]}}),/Collection/);
  const restored=revert(saved);
  assert.deepEqual(restored.state.classStateByPlayerId,g.state.classStateByPlayerId);
  assert.deepEqual(restored.state.rosterAcquisitions,rows);
  assert.ok(collector.view(restored,'a').classes.includes('Hiker'));
});
test('Collector promotion resumes acquisition for owner only and orders host corrections',()=>{
  const r=claim(fixture(),{className:'Ruin Maniac'});
  assert.ok(r.ok,r.error);
  const saved=JSON.parse(JSON.stringify(r.game)),session=saved.state.classAcquisitions.at(-1);
  const productId=session.requiredEffects.find(t=>t.status==='pending').options[0].id;
  const input={command:'choose-tm',playerId:'a',sessionId:session.id,productId,requestId:'tm',expectedVersion:saved.version};
  const rebrand=require('../rebrand-acquisition');
  assert.equal(rebrand.execute(saved,'host',input,now).ok,false);
  assert.equal(revert(saved).state.players[0].trainerClass,'Collector');
  const choice=rebrand.execute(saved,'owner',input,now);
  assert.ok(choice.ok,choice.error);
  const undone=rebrand.reverse(choice.game,choice.game.rebrandUndo.at(-1).id);
  assert.equal(revert(undone).state.players[0].trainerClass,'Collector');
});
test('Trade supplies the eighteenth type, keeps the offer private and requires promotion undo first',()=>{
  const tx=require('../transaction-commands'),delivery=require('../private-gameplay-delivery');
  const g=require('./fighting-draw-producer-fixture')('trade'),s=g.state;
  Object.assign(s.players[0],{trainerClass:'Collector',trainerClassInstanceId:'blackbelt'});
  s.classStateByPlayerId.a={className:'Collector',instanceId:'blackbelt'};
  s.rosterAcquisitions=fixture().state.rosterAcquisitions.slice(0,-1);
  const mon=s.pokemonRecords[1];
  mon.name=mon.currentSpecies='Psyduck';
  assert.equal(collector.view(g,'a').classes.length,0);
  const offer=tx.execute(g,'alice',{command:'offer',playerId:'a',requestId:'trade',expectedVersion:g.version,
    draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'}],requested:{pokemon:[{pokemonRecordId:mon.id}]}}},now);
  assert.ok(offer.ok,offer.error);
  const accepted=tx.execute(offer.game,'bob',{command:'accept',playerId:'b',transactionId:offer.game.state.transactions[0].id,requestId:'accept',expectedVersion:offer.game.version},now);
  assert.ok(accepted.ok,accepted.error);
  const game=JSON.parse(JSON.stringify(accepted.game));
  assert.ok(delivery.project(game,'alice').collectorPromotions[0].classes.includes('Hiker'));
  for(const user of ['host','bob',''])assert.deepEqual(delivery.project(game,user).collectorPromotions,[]);
  const p=claim(game,{},'alice');
  assert.ok(p.ok,p.error);
  const decisionId=game.undoFoundation.decisions.at(-1).id;
  const correct=target=>undo.execute(target,'host',{command:'undo',decisionId,requestId:'undoTrade',expectedVersion:target.version},now);
  assert.match(correct(p.game).error,/Collection/);
  const reversed=correct(revert(p.game));
  assert.ok(reversed.ok,reversed.error);
  assert.deepEqual(collector.view(reversed.game,'a').missing,['Water']);
});
