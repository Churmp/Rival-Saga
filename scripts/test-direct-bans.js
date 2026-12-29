'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../pandaemonium-source'),{fixture,start}=require('./pandaemonium-test-fixture');
for (const [gate,placement] of [['roster',3],['chaos',4]]) test(gate+' direct Unbans, reverse turns, protected picks and acquisition undo',()=>{
  let game=fixture(gate,placement);
  game.state.globalPokemonRules={abra:{name:'Abra',status:'Banned'},pikachu:{name:'Pikachu',status:'Banned'}};
  const initial=structuredClone(game.state.globalPokemonRules);
  const sessionId='pandaemonium:'+game.victoryRoad.rolls[0].id;
  const view=()=>api.view(game,'a',sessionId);
  function run(user,body,fail=false) {
    const command={sessionId,requestId:'command-'+game.version,expectedVersion:game.version,...body};
    const result=api.execute(game,user,command,'now');
    if(fail){assert.equal(result.ok,false);return;}
    assert.ok(result.ok,result.reason);
    game=JSON.parse(JSON.stringify(result.game));
    assert.ok(api.execute(game,user,command,'later').duplicate);
  }
  const begin=api.execute(game,'a',start(game),'now');
  assert.ok(begin.ok,begin.reason);game=begin.game;
  assert.equal(view().consequences.phase,'unbans');
  const unban=(playerId,key)=>({command:'choose-unbans',playerId,speciesKeys:[key]});
  const ban=(playerId,key)=>({command:'choose-bans',playerId,speciesKeys:[key]});
  run('a',unban('b','abra'),true);
  run('b',ban('b','landorus'),true);
  run('b',unban('b','abra'));
  assert.deepEqual(view().consequences.ownChoices,{});
  run('c',unban('c','abra'));
  run('a',unban('a','pikachu'));
  assert.equal(view().consequences.phase,'bans');
  run('a',ban('a','landorus'),true);
  run('b',ban('b','pikachu'),true);
  run('b',ban('b','landorus'));
  assert.equal(game.state.globalPokemonRules.landorus.status,'Banned');
  run('c',ban('c','landorus'),true);
  run('c',ban('c','squirtle'));
  run('a',ban('a','charmander'));
  assert.equal(view().consequences.phase,'acquisition');
  run('a',{command:'acquire',speciesKey:'landorus'},true);
  run('b',{command:'acquire',speciesKey:'abra'},true);
  run('a',{command:'acquire',speciesKey:'abra'});
  assert.equal(game.state.pokemonRecords[0].name,'Abra');
  assert.equal(game.state.pokemonRecords[0].trainerId,'a');
  assert.equal(game.victoryRoad.rolls[0].rewardStatus,'completed');
  run('host',{command:'undo-consequences'});
  assert.deepEqual(game.state.globalPokemonRules,initial);
  assert.equal(game.state.pokemonRecords.length,0);
  assert.equal(view().consequences.phase,'unbans');
  assert.deepEqual(view().consequences.lockedPlayerIds,[]);
});
test('five direct Ban turns produce eleven unique Bans, without fillers',()=>{
  const direct=require('../direct-bans');
  const ranks=[1,2,3,4,5].map(placement=>({placement,playerId:'p'+placement}));
  let state={players:ranks.map(r=>({id:r.playerId})),series:'Kanto',gym:3},session=direct.create(state,'normal',ranks,false);
  for(const [rank,count] of [[5,3],[4,3],[3,2],[2,2],[1,1]]){
    assert.equal(direct.turn(session).placement,rank);
    const keys=session.eligibleSpecies.slice(0,count).map(p=>p.speciesKey);
    ({state,session}=direct.act({state},session,'p'+rank,keys,false,'now'));
  }
  assert.equal(Object.keys(state.globalPokemonRules).length,11);
  assert.equal(session.consequences.phase,'completed');
});
