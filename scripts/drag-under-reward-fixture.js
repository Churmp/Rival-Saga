'use strict';
const assert=require('node:assert/strict');
const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');

module.exports=async function verifyDragUnderReward(g,stage){
 const server=await startTemporaryServer('drag-'+stage);
 try {
  const {request,base,host,owner,other,read,write}=await require('./class-d-payout-fixture').seed(server,'drag-'+stage);
  const game=read();game.state=g.state;game.victoryRoad=g.victoryRoad;game.postRollWindows=g.postRollWindows;
  game.state.players[0].siteUserId=owner.body.user.id;
  game.state.players.push({id:'b',siteUserId:other.body.user.id,trainerClass:'Fisherman',trainerClassInstanceId:'fish',inventory:[],balance:5000});
  game.state.classStateByPlayerId={b:{className:'Fisherman',instanceId:'fish'}};
  (game.state.pokemonRecords||=[]).push({id:'donor',name:'Seel',trainerId:'b',status:'Active'});
  write(game);
  const post=async(path,data,user,expected=200)=>{
    const res=await request(base+path,{expectedVersion:read().version,...data},user.cookie);
    assert.equal(res.status,expected,path+' '+JSON.stringify(res.body).slice(0,200));return res.body;
  };
  const picker=async user=>(await request(base+'/state',undefined,user.cookie)).body.privateGameplay.dragUnderOptions;
  assert.deepEqual(await picker(host),[]);
  const [{rolls}]=await picker(other), target=rolls.at(-1);
  const roll=g.victoryRoad.rolls.find(r=>r.id===target.rollId), field={pokemon:'pokemonBatch','token-draft':'tokenDraft',gate:roll.personalGateIds?'personalGateIds':'gateId',slice:roll.tokenWheel?'tokenWheel':'sliceId',candy:'candyBatch'}[stage];
  const original=structuredClone(roll[field]);
  assert.deepEqual(target,{rollId:roll.id,spinStage:stage,...(stage==='pokemon'?{optionIndex:original.options.length-1}:{}),...(roll.personalGateIds && stage==='gate'?{optionIndex:roll.personalGateIds.length-1}:{}),revision:1,trainer:game.state.players[0].name||'Trainer'});
  const cmd={command:'drag-under',playerId:'b',pokemonId:'donor',...target};
  await post('/player-teams',{...cmd,optionIndex:999,requestId:'bad'},other,['pokemon','gate'].includes(stage)?409:400);
  if(stage==='gate'&&roll.roadToll?.paid){
    assert.ok(rolls.every(r=>r.optionIndex!==roll.roadToll.optionIndex));
    await post('/player-teams',{...cmd,requestId:'locked',optionIndex:roll.roadToll.optionIndex},other,409);
    assert.equal(read().state.pokemonRecords.find(p=>p.id==='donor').status,'Active');
  }
  let first;
  for (const attempt of [1,2]) {
    const body={...cmd,requestId:'declare'+attempt};
    await post('/player-teams',body,other);
    assert.ok((await post('/player-teams',body,other)).duplicate);
    const root=read().state.interactionEvents.find(e=>e.sourceType==='class-activation');
    const priority=require('../referee-priority');
    for(let turn=0;turn<4;turn++){
      const current=read(),event=current.state.interactionEvents.find(e=>e.id===root.id),step=priority.currentInteractionPromptStep(event);
      const order=priority.ensureInteractionPromptPriority(event,step,current.state);
      if(order.complete)break;
      await post('/referee/pass',{activityId:event.id,promptId:step.id,playerId:order.currentPriorityPlayerId,requestId:'pass'+attempt+turn},order.currentPriorityPlayerId==='a'?owner:other);
    }
    const resolved=await post('/referee/resolve',{activityId:root.id,promptId:'event:'+root.id,playerId:'b',requestId:'resolve'+attempt},other);
    assert.equal(resolved.resolution.result,'resolved');
    const updated=read().victoryRoad.rolls.find(r=>r.id===roll.id);assert.equal(updated[stage==='token-draft'?'tokenDraftRevision':stage+'Revision'],2);
    if(stage==='gate'&&roll.roadToll?.paid)assert.equal(updated.personalGateIds[roll.roadToll.optionIndex],original[roll.roadToll.optionIndex]);
    if(stage==='pokemon')assert.deepEqual(updated.pokemonBatch.options.slice(0,-1),original.options.slice(0,-1));
    if(attempt===2){assert.deepEqual(updated[field],first);break;}
    first=updated[field];
    for(const d of read().undoFoundation.decisions.filter(d=>d.status==='available').reverse())
      await post('/undo',{command:'undo',decisionId:d.id,requestId:'undo-'+d.id},host);
    assert.deepEqual(read().victoryRoad.rolls.find(r=>r.id===roll.id)[field],original);
    assert.equal(read().state.pokemonRecords.find(p=>p.id==='donor').status,'Active');
  }
 } finally {await stopTemporaryServer(server);}
};
