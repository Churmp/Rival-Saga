'use strict';

const assert=require('node:assert/strict');
const base=require('./campaign-interference');
const {actions,battle}=require('./campaign-chaos').helpers;
const {player,record,token,settle}=require('./campaign-hostile-interactions').helpers;
const priority=require('../referee-priority');
const pending=s=>s.interactionEvents.filter(e=>e.status==='open');
const delays=s=>s.delayedEffects.filter(r=>r.type==='teleport');
const stolenFrom=id=>({targetPlayerId:id,targetPokemonId:id+'-spare'});
const cold={targetPlayerId:'green',choiceKind:'class'};
const exact=s=>player(s,'green').inventory.filter(r=>['take-red','take-again'].includes(r.id));
const live="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";

function prepare(game){
  base.prepare(game);
  const s=game.state;
  for(const [playerId,perkId] of [['blue','quick-guard'],['gold','derek-magician']]){
    s.perkSystem.assignments.push({id:playerId+'-'+perkId,playerId,perkId,status:'active',series:s.series,gym:1});
  }
  player(s,'green').inventory.push({id:'another-counter',type:'TOKEN',name:'Counterspell',tokenDefinitionId:'counterspell'});
}
async function interrupt(room){
  const {read,post,seat,t,switchBrowserSeat,pauseBrowser,evaluate,declareBrowserToken,captureReturn}=room;
  const wave=await token(room,'blue','blue-wave',{...cold,choiceKind:'perks'},
    {responses:[{playerId:'green',classAbility:'rookie-interference',replacementId:'red'}]});
  assert.equal(wave.resolution,'resolved');
  assert.equal(wave.payload.targetPlayerId,'red');
  assert.ok(require('../token-control-effects').playerSystemSuppressed(read().state,'red','perks'));
  await switchBrowserSeat(seat('silver'),{page:'actionPhase',panel:null});
  const responses=await evaluate("createPersistableStateSnapshot(state).interactionEvents.find(e=>e.id==="+JSON.stringify(wave.id)+").responses");
  assert.deepEqual(responses,wave.responses);
  const event=await declareBrowserToken('silver','silver-wave','cold-wave',cold);
  await pauseBrowser();
  const g=read(),e=pending(g.state)[0],step=priority.currentInteractionPromptStep(e);
  assert.equal(priority.ensureInteractionPromptPriority(e,step,g.state).currentPriorityPlayerId,'green');
  assert.ok(require('../class-rookie-response').targets(g,e).length);
  assert.ok(!require('../class-rookie-response').offer(g,e,'green'));
  await post('referee/respond',seat('green'),{playerId:'green',promptId:step.id,activityId:e.id,
    classAbility:'rookie-interference',replacementId:'red',requestId:'no-second-redirect'},{status:409});
  assert.equal(read().version,g.version);
  await switchBrowserSeat(seat('green'),{page:'actionPhase',panel:null});
  await evaluate(live);
  assert.ok(!await evaluate("!!document.querySelector('[data-rookie-target]')"));
  await pauseBrowser();
  const delayed=await settle(room,event.id,{responses:[{playerId:'gold',paymentSource:'derek-magician'}]});
  assert.equal(delayed.resolution,'delayed');
  const theft=await token(room,'gold','take-silver',stolenFrom('red'),
    {responses:[{playerId:'blue',paymentSource:'emergency-escape-teleport'}]});
  assert.equal(theft.resolution,'delayed');
  assert.equal(delays(read().state).length,2);
  assert.ok(delays(read().state).every(d=>d.status==='pending'&&d.dueAt.gym===4&&d.dueAt.phase==='action'));
  await switchBrowserSeat(seat('green'),{page:'actionPhase',panel:null});
  await evaluate(live);
  await captureReturn('waiting');
  await pauseBrowser();
  t.diagnostic('Rookie Interference redirected Cold Wave once. Derek Magician delayed the second Cold Wave and Mystic delayed Steal.');
}

async function play(room){
  const {read,seats,evaluate,t,switchBrowserSeat,pauseBrowser,post,captureReturn}=room;
  room.seat=id=>seats.find(s=>s.id===id);
  await evaluate('saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()');
  for(const [id,victim,paymentSource,counter] of [['take-red','red','emergency-escape-immunity','green-counter'],
    ['take-again','blue','quick-guard','another-counter']]){
    const blocked=await token(room,'green',id,stolenFrom(victim),{restore:true,responses:[
      {playerId:'blue',paymentSource},{playerId:'green',inventoryRecordId:counter}]});
    assert.equal(blocked.resolution,'negated');
    assert.equal(record(read().state,victim+'-spare').trainerId,victim);
  }
  assert.equal(exact(read().state).length,2);
  assert.ok(exact(read().state).every(i=>i.tokenRuntimeState.kind==='cooldown'));
  t.diagnostic('Mystic and Quick Guard negated two separate thefts. Counterspell restored both exact copies on cooldown.');
  room.afterFirstCircuit=interrupt;
  await actions(room,{stickUp:false});
  const next=room.prepareWeightedGym;
  room.prepareWeightedGym=async(...args)=>{
    assert.equal(exact(read().state).length,2);
    assert.ok(exact(read().state).every(i=>i.tokenRuntimeState.kind==='cooldown'));
    assert.ok(delays(read().state).every(d=>d.status==='pending'));
    await next(...args);
    const s=read().state;
    assert.deepEqual(delays(s).map(d=>d.status),['awaitingReturnResolution','pending']);
    assert.equal(exact(s).length,2);
    assert.ok(exact(s).every(item=>item.tokenRuntimeState?.status==='expired'
      && require('../token-inventory-runtime').itemAvailability(item,{series:s.series,gym:4,phase:'action'}).ok));
  };
  await battle(room,{...base.helpers,splash:true});
  await pauseBrowser();
  for(const [index,tokenId] of ['cold-wave','steal-token'].entries()){
    const game=read(),s=game.state,rows=pending(s);
    assert.equal(rows.length,1);
    const e=rows[0];
    assert.equal(e.payload.tokenId,tokenId);
    assert.equal(e.payload.teleportOriginalEventId,delays(s)[index].parentEffect.id);
    assert.equal(e.payload.targetPlayerId,index?'red':'green');
    const step=priority.currentInteractionPromptStep(e);
    const id=priority.ensureInteractionPromptPriority(e,step,s).currentPriorityPlayerId;
    await switchBrowserSeat(room.seat(id),{page:'actionPhase',panel:null});
    await evaluate(live);
    assert.equal(await evaluate('getCurrentLivePrompt().currentPendingEventId'),e.id);
    await captureReturn('returned-'+index);
    const text=await evaluate("document.querySelector('.priority-turn')?.innerText||''");
    assert.match(text,/returns from Gym 3 after Teleport/i);
    assert.match(text,index?/Steal on Red['’]s Abra/:/current Class abilities stop working/);
    assert.equal(id,index?'red':'green');
    await room.click('.priority-turn [data-live-referee-effect-pick="Immunity"]');
    await room.click('[data-live-referee-effect-submit]');
    await room.waitUntil("state.interactionEvents.some(e=>e.status==='open'&&e.payload?.teleportReturn&&e.responses.some(r=>r.tokenName==='Immunity'))");
    await pauseBrowser();
    const stopped=await settle(room,e.id);
    assert.equal(stopped.resolution,'negated');
    assert.ok(!player(read().state,id).inventory.some(i=>i.id===id+'-shield'));
  }
  const done=read().state;
  assert.equal(pending(done).length,0);
  assert.ok(delays(done).every(d=>d.status==='resolved'));
  assert.equal(done.interactionEvents.filter(e=>e.payload?.teleportReturn).length,2);
  assert.equal(done.log.filter(r=>r.type==='teleport-return').length,2);
  assert.equal(done.log.filter(r=>r.title==='Counterspell cooldown completed').length,2);
  assert.ok(!require('../token-control-effects').playerSystemSuppressed(done,'green','class'));
  assert.equal(record(done,'red-spare').trainerId,'red');
  const {currentPlayerId:playerId,actionNumber}=room.timing.actionDecisionContext(done);
  await post('action-destination-commits',room.seat(playerId),{playerId,locationId:'pokemon-center',serviceId:'pokemon-center-visit',actionNumber,requestId:'resume'},{status:201});
  await post('pokemon-center',room.seat(playerId),{command:'start',playerId,requestId:'resume-start'});
  const commit=room.timing.actionGymState(read().state).destinationCommit;
  await post('action-destination-commits/'+commit.id+'/complete',room.seat(playerId),{operationId:commit.operationId});
  await switchBrowserSeat(room.seat(playerId),{page:'actionPhase',panel:null});
  assert.equal(await evaluate("state.interactionEvents.filter(e=>e.payload?.teleportReturn).length"),2);
  t.diagnostic('Both cooldowns ended on Action entry. Two separate returns resolved in order, then the first Gym 4 visit completed.');
}
module.exports={...base,marker:'five-trainer-returns',prepare,play};
