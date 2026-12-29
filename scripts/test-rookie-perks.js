'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const redirect=require('./rookie-reward-fixture');
const {passAll}=require('./referee-response-fixture');
const rookie=require('../class-rookie-response');
for(const id of ['team-rocket','cool-move','cool-ability','coaching'])test('Rookie Interference on '+id+' preserves source and corrects resolution',()=>{
  const game=redirect.perkDeclaration(id),event=game.state.interactionEvents[0];
  assert.deepEqual(rookie.offer(game,event,'b')?.options.map(p=>p.id),['replacement']);
  const changed=redirect(game,undefined,'replacement',['original','leader','ineligible']);
  const ready=passAll(changed),theft=id==='team-rocket';
  const source=theft?ready.teamRocketDeclarations:ready.developmentPerkDeclarations;
  assert.equal(source[event.id].targetPokemonId,'original');
  assert.equal(ready.state.interactionEvents[0].payload.targetPokemonId,'replacement');
  if(!theft){
    const forged=structuredClone(ready);
    delete forged.refereeResponseResolutionReceipts;
    assert.throws(()=>require('../perk-development').verify(forged,forged.state.interactionEvents[0]),/changed/);
  }
  const done=require('../referee-resolution-command').apply(ready,{activityId:event.id,promptId:'event:'+event.id,playerId:'a',
    requestId:'resolve',expectedVersion:ready.version},'later');
  assert.ok(done.ok,done.error);
  const [original,replacement]=done.game.state.pokemonRecords;
  assert.deepEqual(original,ready.state.pokemonRecords[0]);
  if(theft)assert.equal(replacement.trainerId,'a');
  else assert.equal(replacement.effectBuffs[0].type,id==='cool-ability'?'abilityGrant':'moveGrant');
  const undo=require('../referee-resolution-undo'),decision=done.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(done.game,decision),'');
  undo.reverse(done.game,decision);
  assert.deepEqual(done.game.state.pokemonRecords,ready.state.pokemonRecords);
});
