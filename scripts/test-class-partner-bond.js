'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const rules=require('../class-starter-trial'),reward=require('../class-starter-trial-reward');
const command=require('../player-team-commands').execute, boundary=require('../referee-boundary-undo');
function fixture(kos, partner='bug') {
  const g=require('./blackbelt-training-fixture').fixture(), s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Youngster';
  s.classStateByPlayerId.a.partnerPokemonId=partner;
  s.currentPhase='shop'; s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
  s.battleRecords[0].player1Pokemon[0].kos=kos;
  return g;
}
function end(g){
  const before=structuredClone(g),patch={};
  g.state.phaseState['Kanto:G3'].flowState='endGym';
  rules.settle(g,before.state,patch,'now',true);
  return {before,patch};
}
for(const kos of [0,2,3,5,6,7])test('Partner Bond at '+kos+' KOs awards only the marked copy and supports exact undo',()=>{
  const g=fixture(kos),{before,patch}=end(g),options=reward.view(g,'a',true);
  assert.equal(options.length,1);
  assert.equal(options[0].pokemonId,'bug');assert.equal(options[0].levels,kos>=3?2:1);
  assert.equal(options[0].moves.length>0,kos>=6);
  assert.deepEqual(reward.view(g,'b',true),[]);
  const c={command:'partner-bond',playerId:'a',pokemonId:'bug',requestId:'choice',expectedVersion:g.version,move:options[0].moves[0]?.name||''};
  assert.equal(command(g,'host',c,'now').status,403);
  assert.equal(command(g,'owner',{...c,expectedVersion:0},'now').status,409);
  assert.equal(command(g,'owner',{...c,move:'invalid'},'now').status,409);
  const r=command(JSON.parse(JSON.stringify(g)),'owner',c,'now');assert.ok(r.ok,r.error);
  assert.equal(command(r.game,'owner',c,'now').duplicate,true);
  const mon=r.game.state.pokemonRecords[0];
  assert.equal(mon.effectBuffs[0].amount,options[0].levels);
  if(kos>=6)assert.deepEqual(mon.effectBuffs[1].moveNames,[c.move]);
  assert.ok(rules.snapshotConflict(g.state,r.game.state,true));
  const d=r.game.undoFoundation.decisions.at(-1);assert.equal(reward.reason(r.game,d),'');
  reward.reverse(r.game,d);assert.deepEqual(r.game.state.pokemonRecords,g.state.pokemonRecords);
  const endDecision=boundary.capture(before,g,{id:'end',type:'gameflow-advance'},patch);
  assert.ok(endDecision);boundary.reverse(g,endDecision,'later');assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);
});
test('benched same species, departed Partner and missing KO evidence',()=>{
  for(const id of ['bench','departed'])assert.deepEqual(end(fixture(6,id)).patch,{});
  const g=fixture(undefined);assert.throws(()=>end(g),/KOs/);
});
