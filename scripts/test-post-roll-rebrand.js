'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../post-roll-window');
function fixture(){
  return {rebrandOrigins:{wheel:{sourceEventId:'root',controllerPlayerId:'a',targetPlayerId:'b'}},state:{series:'Kanto',gym:1,currentPhase:'action',
    players:[{id:'a',trainerClass:'Fisherman'},{id:'b',trainerClass:'Youngster'}],
    classAcquisitions:[{id:'wheel',sourceEventId:'root',controllerPlayerId:'a',targetPlayerId:'b',previousClass:'Youngster',series:'Kanto',gym:1,phase:'action',status:'review',rolls:[{id:'first',result:'Bug Catcher'}]}]}};
}
test('Rebrand post-roll decision keeps the Class unchanged through responses and supports successive replacements',()=>{
  const original=fixture(),before=structuredClone(original),opened=api.open(original,{kind:'rebrand',sessionId:'wheel'});
  let game=api.begin(opened.game,opened.window.id,'a','negated').game;
  assert.throws(()=>api.accept(game,opened.window.id,'a'),/response/);
  game=api.finish(JSON.parse(JSON.stringify(game)),opened.window.id,'negated','negated').game;
  assert.equal(game.state.classAcquisitions[0].rolls.length,1);
  for(const [i,result] of ['Mechanic','Sailor'].entries()){
    game=api.begin(game,opened.window.id,'a','roll-'+i).game;
    const prior=structuredClone(game);
    const done=api.finish(game,opened.window.id,'roll-'+i,'resolved',{result});
    assert.deepEqual(game,prior);game=JSON.parse(JSON.stringify(done.game));
    assert.equal(game.state.classAcquisitions[0].rolls.at(-1).result,result);
    assert.equal(game.state.players[1].trainerClass,'Youngster');
  }
  assert.equal(game.state.classAcquisitions[0].rolls.length,3);
  assert.deepEqual(original,before);
});
test('Rebrand adapter rejects wrong owner, changed source, stale timing, locked Class and invalid replay atomically',()=>{
  const opened=api.open(fixture(),{kind:'rebrand',sessionId:'wheel'});
  assert.throws(()=>api.begin(opened.game,opened.window.id,'b','wrong'),/Trainer/);
  for(const mutate of [g=>g.state.gym++,g=>g.state.currentPhase='battle',g=>g.state.players[1].trainerClass='Sailor',g=>delete g.rebrandOrigins.wheel,
    g=>g.state.classAcquisitions.push(structuredClone(g.state.classAcquisitions[0])),g=>g.state.classStateByPlayerId={b:{classLock:{status:'active'}}}]){
    const game=structuredClone(opened.game);mutate(game);assert.throws(()=>api.begin(game,opened.window.id,'a','bad'));
  }
  const pending=api.begin(opened.game,opened.window.id,'a','roll').game,before=structuredClone(pending);
  assert.throws(()=>api.finish(pending,opened.window.id,'roll','resolved',{result:'Fisherman'}),/eligible/);
  assert.deepEqual(pending,before);
});

test('House Odds rebrand fixture() undo and replay',()=>require('./house-odds-fixture')(fixture()));
