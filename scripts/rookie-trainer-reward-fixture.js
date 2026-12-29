'use strict';
const assert=require('node:assert/strict');
const rookie=require('../class-rookie-response');
const hostile=require('../victory-road-hostile-response');
const {passAll}=require('./referee-response-fixture');

// Two different rewards use the same confirmed Trainer response and priority.
module.exports=function redirectReward(game){
  const state=game.state,event=state.interactionEvents[0];
  Object.assign(state.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  state.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'}};
  state.players.push({id:'c',name:'C',inventory:[],perks:['Quest Log']},{id:'leader',name:'Leader',inventory:[]});
  for(const player of state.players)player.seriesPerformance=[{label:state.series,sagaPoints:player.id==='leader'?12:1}];
  const offer=rookie.offer(game,event,'b');
  const expected=event.payload.rewardCommitment.sliceId==='total-embargo'?['c']:['a','c'];
  assert.deepEqual(offer.options.map(option=>option.id).sort(),expected);
  const input={playerId:'b',activityId:event.id,requestId:'rookie',promptId:offer.promptId,expectedVersion:game.version,classAbility:'rookie-interference',replacementId:'c'};
  const command=require('../referee-response-command');
  assert.equal(command.apply(game,{...input,replacementId:'leader'}).ok,false);
  const declared=command.apply(game,input);assert.ok(declared.ok,declared.error);
  assert.equal(command.apply(declared.game,input).duplicate,true);
  const ready=passAll(declared.game);
  const result=require('../referee-response-resolution').apply(ready,{...input,requestId:'redirect',promptId:declared.response.promptStepId,expectedVersion:ready.version});
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game)),root=saved.state.interactionEvents[0];
  assert.deepEqual(root.payload.rewardCommitment.choices,[{playerId:'b'}]);
  assert.deepEqual(hostile.ownTargets(saved,root,'b'),[]);
  assert.deepEqual(hostile.ownTargets(saved,root,'c'),['c']);
  const unverified=structuredClone(saved);
  delete unverified.refereeResponseResolutionReceipts.redirect;
  assert.throws(()=>hostile.targetChoices(unverified,unverified.state.interactionEvents[0]),/authoritative/);
  return saved;
};
