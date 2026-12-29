'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const adapter = require('../victory-road-hostile-response');
const resolution = require('../referee-response-resolution');
const {fixture, passAll} = require('./referee-response-fixture');

function rewardFixture({counterspell = false, brick = false} = {}) {
  const game = fixture({counterspell});
  game.state.tokenConsumptions = game.state.tokenConsumptions.filter(r => r.id !== 'spent-root');
  const event = game.state.interactionEvents[0];
  if (!brick) {
    event.responses = event.responses.filter(r => r.id === 'immunity');
    game.state.tokenConsumptions = game.state.tokenConsumptions.filter(r => r.id === 'spent-immunity');
  }
  game.state.pokemonRecords.push({id:'third',name:'Abra',trainerId:'c',status:'Active',rosterType:'Active'});
  game.victoryRoad = {rolls:[{id:'reward',playerId:'a',gateId:'control',sliceId:'restriction-order',
    placement:1,sliceAcceptedAt:'accepted',rewardStatus:'pending'}],
    entitlements:[{id:'reward',playerId:'a',status:'started'}],
    events:[{type:'victory-road-slice-selected',rollId:'reward',sliceId:'restriction-order'}]};
  const saved = adapter.commitment(game,'reward',[{speciesName:'Abra'}],'root','now');
  game.victoryRoad.rolls[0].hostileResponse = saved;
  event.sourceType = adapter.sourceType;
  event.title = 'Restriction Order';
  event.payload = {rewardRollId:'reward',rewardCommitment:structuredClone(saved),declarationStage:'confirmed',responsesAllowed:true};
  game.activity = [structuredClone(event)];
  return game;
}
function resolve(game,id='immunity',playerId='b') {
  game = passAll(game);
  const input = {requestId:'resolve-'+id,activityId:'root',promptId:'response:'+id,playerId,expectedVersion:game.version};
  return {before:game,input,result:resolution.apply(game,input,'2026-11-26T12:00:00Z')};
}

test('Reward Immunity protects only own copies, retains root, persists and retries exactly once',()=>{
  const {result:r,input} = resolve(rewardFixture());
  assert.equal(r.ok,true,r.error);
  const saved = JSON.parse(JSON.stringify(r.game)), event = saved.state.interactionEvents[0];
  assert.deepEqual(event.payload.rewardExcludedPokemonIds,['abra']);
  assert.equal(event.status,'open');
  assert.notEqual(event.promptResolutions['event:root']?.status,'negated');
  assert.deepEqual(adapter.ownTargets(saved,event,'c'),['third']);
  assert.equal(resolution.apply(saved,input).duplicate,true);
  assert.equal(saved.state.tokenConsumptions.some(r=>r.id==='spent-root'),false);
  assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'pending');
});

test('Forged or missing reward provenance rejects without mutating state',()=>{
  for (const corrupt of [g=>g.victoryRoad.events=[],g=>g.victoryRoad.rolls[0].hostileResponse=null,
    g=>g.state.interactionEvents[0].payload.rewardCommitment.choices[0].speciesName='Pikachu',
    g=>g.state.interactionEvents[0].actorPlayerId='b']) {
    const game=passAll(rewardFixture());corrupt(game);const before=structuredClone(game);
    const r=resolution.apply(game,{requestId:'bad',activityId:'root',promptId:'response:immunity',playerId:'b',expectedVersion:game.version});
    assert.equal(r.ok,false);assert.deepEqual(game,before);
  }
});

test('Brick Break counters reward Immunity using the real Token and leaves the reward intact',()=>{
  const first=resolve(rewardFixture({brick:true}),'brick','a').result;
  assert.equal(first.ok,true,first.error);
  assert.equal(first.game.state.interactionEvents[0].responses.find(r=>r.id==='immunity').resolutionStatus,'negated');
  assert.equal(first.game.state.interactionEvents[0].payload.rewardExcludedPokemonIds,undefined);
  assert.equal(first.game.state.players[0].inventory[0].tokenDefinitionId,'immunity');
  assert.equal(first.game.state.interactionEvents[0].status,'open');
});

test('Counterspell can restore the real responding Immunity, never the reward',()=>{
  const r=resolve(rewardFixture({brick:true,counterspell:true}),'counter','b').result;
  assert.equal(r.ok,true,r.error);
  assert.equal(r.resolution.restoredTokenId,'item-immunity');
  const g=rewardFixture();const e=g.state.interactionEvents[0];
  e.responses.push({id:'counter',playerId:'a',tokenName:'Counterspell',type:'token',createsPrompt:true,
    promptStepId:'response:counter',respondingToPromptId:'response:immunity',consumptionRecordId:'spent-counter',eventOrder:2});
  g.state.tokenConsumptions.push({id:'spent-counter',playerId:'a',tokenId:'item-counter',tokenDefinitionId:'counterspell',linkedEventId:'root',linkedResponseId:'counter',status:'consumed',inventoryItem:{id:'item-counter',name:'Counterspell',type:'TOKEN',tokenDefinitionId:'counterspell'}});
  assert.equal(resolve(g,'counter','a').result.ok,false);
});

test('Uninvolved Trainer cannot spend Immunity against the reward',()=>{
  const g=rewardFixture();g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>p.trainerId!=='b');
  assert.equal(resolve(g).result.ok,false);
});

test('Managed reward roots reject snapshot target and exemption tampering before any response',()=>{
  const g=rewardFixture(),guard=require('../referee-save-guard');
  const next=structuredClone(g.state);
  next.interactionEvents[0].payload.rewardExcludedPokemonIds=['third'];
  assert.ok(guard.snapshotConflict(g,next));
  assert.equal(guard.snapshotConflict(g,g.state),'');
});

test('Response undo restores pending reward and does not refund the same activation twice',()=>{
  const r=resolve(rewardFixture()).result,undo=require('../referee-resolution-undo');
  const saved=JSON.parse(JSON.stringify(r.game)),decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);
  assert.equal(saved.state.interactionEvents[0].payload.rewardExcludedPokemonIds,undefined);
  assert.equal(saved.state.interactionEvents[0].responses[0].resolutionStatus,undefined);
  assert.equal(saved.state.tokenConsumptions.find(r=>r.id==='spent-immunity').status,'consumed');
  assert.equal(saved.state.players.find(p=>p.id==='b').inventory.length,0);
});

test('Real response declaration consumes one Immunity, validates priority and survives retry',()=>{
  let g=rewardFixture();const e=g.state.interactionEvents[0];e.responses=[];e.promptResolutions={};
  const item=g.state.tokenConsumptions.find(r=>r.id==='spent-immunity').inventoryItem;
  g.state.players.find(p=>p.id==='b').inventory.push(item);g.state.tokenConsumptions=[];
  const priority=require('../referee-priority'),pass=require('../referee-pass-command'),command=require('../referee-response-command');
  for(let n=0;n<3;n++){
    const event=g.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event);
    const current=priority.ensureInteractionPromptPriority(event,step,g.state);
    if(current.currentPriorityPlayerId==='b')break;
    const r=pass.apply(g,{requestId:'pre'+n,activityId:'root',promptId:step.id,playerId:current.currentPriorityPlayerId,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;
  }
  const input={requestId:'declare-immunity',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:item.id,expectedVersion:g.version};
  const r=command.apply(g,input);assert.equal(r.ok,true,r.error);
  assert.equal(r.game.state.players.find(p=>p.id==='b').inventory.length,0);
  assert.equal(r.game.state.tokenConsumptions.length,1);
  assert.equal(r.game.state.interactionEvents[0].payload.rewardExcludedPokemonIds,undefined);
  assert.equal(command.apply(JSON.parse(JSON.stringify(r.game)),input).duplicate,true);
});

test('Reward root resolves only after responses; personal exemptions and ledger undo persist',()=>{
  let g=resolve(rewardFixture()).result.game;
  const root=require('../referee-resolution-command'),undo=require('../referee-resolution-undo');
  g=passAll(g);
  const input={requestId:'finish-reward',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version};
  const r=root.apply(g,input);assert.equal(r.ok,true,r.error);
  const saved=JSON.parse(JSON.stringify(r.game));
  assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'completed');
  assert.deepEqual(saved.state.lingeringStatuses[0].excludedRosterInstanceIds,['abra']);
  assert.equal(saved.state.interactionEvents[0].status,'resolved');
  assert.equal(root.apply(saved,input).duplicate,true);
  const decision=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision);
  assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'pending');assert.equal(saved.victoryRoad.grants.length,0);
  assert.equal(saved.state.lingeringStatuses.length,0);assert.equal(saved.state.interactionEvents[0].status,'open');
  assert.deepEqual(saved.state.interactionEvents[0].payload.rewardExcludedPokemonIds,['abra']);
});

test('Restriction Order retry preserves a single payout for partial Immunity and no payout for a stored copy',()=>{
  const game=rewardFixture();
  for(const p of game.state.players){
    Object.assign(p,{trainerClass:'Rich Kid',trainerClassInstanceId:'rich-'+p.id,balance:2000});
    (game.state.classStateByPlayerId||={})[p.id]={className:'Rich Kid',instanceId:p.trainerClassInstanceId};
  }
  game.state.pokemonRecords.push(
    {id:'stored',name:'Abra',trainerId:'b',status:'Active',rosterType:'Legacy',legacyPool:'battle-box'},
    {id:'another',name:'Abra',trainerId:'c',status:'Active',rosterType:'Active'}
  );
  const response=resolve(game).result;
  assert.ok(response.ok,response.error);
  const ready=passAll(response.game),root=require('../referee-resolution-command'),undo=require('../referee-resolution-undo');
  const input={requestId:'finish-with-legacy',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version};
  const r=root.apply(ready,input);assert.ok(r.ok,r.error);
  const saved=JSON.parse(JSON.stringify(r.game));
  assert.equal(root.apply(saved,input).duplicate,true);
  assert.deepEqual(saved.state.classCompensationPayouts.map(row=>row.playerId),['c']);
  assert.equal(saved.state.players.find(p=>p.id==='b').balance,2000);
  assert.equal(saved.state.players.find(p=>p.id==='c').balance,3000);
  const decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision);
  assert.deepEqual(saved.state.classCompensationPayouts||[],[]);
  assert.deepEqual(saved.state.moneyLedger||[],ready.state.moneyLedger||[]);
  assert.deepEqual(saved.state.interactionEvents[0].payload.rewardExcludedPokemonIds,['abra']);
  assert.equal(saved.state.players.find(p=>p.id==='c').balance,2000);
});

test('Negated response has valid counter lineage when the reward root resumes',()=>{
  const first=resolve(rewardFixture({brick:true}),'brick','a').result;
  assert.equal(first.ok,true,first.error);
  const g=passAll(first.game),r=require('../referee-resolution-command').apply(g,{requestId:'finish',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version});
  assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.lingeringStatuses[0].excludedRosterInstanceIds,[]);
});

test('Teleport delays only its recipients, returns once without responses, and supports ordered undo',()=>{
  let g=rewardFixture();const e=g.state.interactionEvents[0],r=e.responses[0],c=g.state.tokenConsumptions[0];
  require('./rival-infamy-fixture')(g);
  r.tokenName='Teleport';c.tokenDefinitionId='teleport';c.tokenName='Teleport';c.inventoryItem.tokenDefinitionId='teleport';c.inventoryItem.name='Teleport';
  g=resolve(g).result.game;assert.ok(g);
  assert.equal(g.state.interactionEvents[0].status,'open');assert.equal(g.state.delayedEffects.length,1);
  assert.deepEqual(g.state.delayedEffects[0].pokemonIds,['abra']);
  assert.equal(require('../referee-teleport').verifiedRecord(g,g.state.delayedEffects[0]),true);
  g=passAll(g);const root=require('../referee-resolution-command');
  const done=root.apply(g,{requestId:'root',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version});assert.equal(done.ok,true,done.error);g=done.game;
  assert.deepEqual(g.state.lingeringStatuses[0].excludedRosterInstanceIds,['abra']);
  assert.deepEqual(g.state.classStateByPlayerId.a.infamy.credited,['c']);
  g.state.gym=2;g.state.phaseState={'Kanto-G2':{currentPhase:'action'}};
  const patch={log:[]};require('../referee-teleport').settle(g,patch,'later');
  assert.deepEqual(g.state.classStateByPlayerId.a.infamy.credited,['b']);
  assert.equal(g.state.classStateByPlayerId.a.infamy.current,2);
  assert.equal(g.state.delayedEffects[0].status,'resolved');assert.deepEqual(g.state.lingeringStatuses[0].excludedRosterInstanceIds,['abra']);
  const returned=g.state.lingeringStatuses.find(s=>s.payload?.teleportPortion),effects=require('../token-control-effects');
  assert.ok(returned);assert.equal(returned.gym,2);assert.equal(returned.durationGyms,2);
  const recipient=g.state.pokemonRecords.find(p=>p.id==='abra'),other=g.state.pokemonRecords.find(p=>p.id==='third');
  const context=(gym,phase)=>({series:'Kanto',gym,phase,seriesOrder:['Kanto'],state:g.state});
  assert.equal(effects.statusAffectsPokemon(returned,recipient,context(2,'action')),true);
  assert.equal(effects.statusAffectsPokemon(returned,other,context(2,'action')),false);
  assert.equal(effects.statusIsActive(returned,context(4,'start')),true);
  assert.equal(effects.statusIsActive(returned,context(4,'action')),false);
  assert.equal(effects.statusIsActive(g.state.lingeringStatuses[0],context(4,'start')),false);
  assert.equal(g.state.interactionEvents.length,1);assert.equal(g.state.interactionEvents[0].status,'resolved');
  g=JSON.parse(JSON.stringify(g));const after=structuredClone(g);require('../referee-teleport').settle(g,{log:[]},'again');assert.deepEqual(g,after);
  const undo=require('../referee-resolution-undo'),decision=g.undoFoundation.decisions.at(-1);assert.equal(undo.reason(g,decision),'');undo.reverse(g,decision);
  assert.equal(g.state.delayedEffects[0].status,'pending');assert.deepEqual(g.state.lingeringStatuses[0].excludedRosterInstanceIds,['abra']);
  assert.deepEqual(g.state.classStateByPlayerId.a.infamy.credited,['c']);
  assert.equal(g.state.lingeringStatuses.some(s=>s.payload?.teleportPortion),false);
});

function delayedReward(gym=4) {
  let g=rewardFixture(),event=g.state.interactionEvents[0];
  g.state.gym=gym;g.state.currentPhase='battle-results';g.state.seriesOrder=['Kanto'];
  g.state.phaseState={['Kanto:G'+gym]:{currentPhase:'battle-results'}};
  event.gym=gym;event.phase='battle-results';event.payload.rewardCommitment.gym=gym;
  g.victoryRoad.rolls[0].hostileResponse.gym=gym;
  event.responses[0].tokenName='Teleport';
  Object.assign(g.state.tokenConsumptions[0],{tokenDefinitionId:'teleport',tokenName:'Teleport'});
  Object.assign(g.state.tokenConsumptions[0].inventoryItem,{tokenDefinitionId:'teleport',name:'Teleport'});
  const response=resolve(g).result;assert.equal(response.ok,true,response.error);g=passAll(response.game);
  const result=require('../referee-resolution-command').apply(g,{requestId:'root',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version});
  assert.equal(result.ok,true,result.error);return result.game;
}

test('Gym 4 reward returns at Gym 5 results and lasts to Gym 7 results without extending other targets',()=>{
  const g=delayedReward(),effects=require('../token-control-effects'),teleport=require('../referee-teleport');
  g.state.gym=5;g.state.currentPhase='action';g.state.phaseState={'Kanto:G5':{currentPhase:'action'}};
  teleport.settle(g,{log:[]},'action');assert.equal(g.state.delayedEffects[0].status,'pending');
  g.state.currentPhase='battle-results';g.state.phaseState['Kanto:G5'].currentPhase='battle-results';
  teleport.settle(g,{log:[]},'results');
  const original=g.state.lingeringStatuses.find(s=>!s.payload?.teleportPortion),returned=g.state.lingeringStatuses.find(s=>s.payload?.teleportPortion);
  assert.ok(returned);assert.equal(original.gym,4);assert.equal(original.durationGyms,3);assert.equal(returned.gym,5);
  const options=phase=>({series:'Kanto',gym:7,phase,seriesOrder:['Kanto']});
  assert.equal(effects.statusIsActive(original,options('action')),false);
  assert.equal(effects.statusIsActive(returned,options('action')),true);
  assert.equal(effects.statusIsActive(returned,options('battle-results')),false);
});

test('Delayed return rechecks Substitute and released targets without affecting another copy',()=>{
  for(const protection of ['substitute','released']){
    const g=delayedReward(),effects=require('../token-control-effects');g.state.gym=5;g.state.phaseState={'Kanto:G5':{currentPhase:'battle-results'}};
    if(protection==='released')g.state.pokemonRecords.find(p=>p.id==='abra').status='Released';
    else effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'abra',actorPlayerId:'b',sourceEffectId:'late-substitute'},{series:'Kanto',gym:5,makeId:()=> 'late-substitute'});
    require('../referee-teleport').settle(g,{log:[]},'later');
    assert.equal(g.state.delayedEffects[0].status,'resolved');assert.equal(g.state.delayedEffects[0].result,'noEffect');
    assert.equal(g.state.lingeringStatuses.some(s=>s.payload?.teleportPortion),false);
    assert.deepEqual(g.state.lingeringStatuses.find(s=>s.payload?.restrictionOrder).excludedRosterInstanceIds,['abra']);
    if(protection==='substitute')assert.equal(g.state.lingeringStatuses.find(s=>s.id==='late-substitute').status,'consumed');
  }
});

for(const pool of ['inactive','battle-box'])test('Teleport return skips a copy moved to Legacy, including compensation and undo '+pool,()=>{
  const g=delayedReward();
  g.state.gym=5;g.state.phaseState={'Kanto:G5':{currentPhase:'battle-results'}};
  Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Rich Kid',trainerClassInstanceId:'rich',balance:2000});
  g.state.classStateByPlayerId={b:{className:'Rich Kid',instanceId:'rich'}};
  Object.assign(g.state.pokemonRecords.find(p=>p.id==='abra'),{rosterType:'Legacy',legacyPool:pool});
  const before=structuredClone(g.state);
  require('../referee-teleport').settle(g,{log:[]},'return');
  const saved=JSON.parse(JSON.stringify(g)),undo=require('../referee-resolution-undo');
  assert.equal(saved.state.delayedEffects[0].result,'noEffect');
  assert.equal(saved.state.players.find(p=>p.id==='b').balance,2000);
  assert.deepEqual(saved.state.classCompensationPayouts||[],[]);
  assert.deepEqual(saved.state.lingeringStatuses,before.lingeringStatuses);
  const decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision);
  assert.deepEqual(saved.state.delayedEffects,before.delayedEffects);
  assert.deepEqual(saved.state.pokemonRecords,before.pokemonRecords);
});

test('Fresh returned duration survives Series cleanup and Gym 9 delays bind to the actual next Series',()=>{
  const g=delayedReward(8),teleport=require('../referee-teleport'),effects=require('../token-control-effects');
  g.state.gym=9;g.state.phaseState={'Kanto:G9':{currentPhase:'battle-results'}};
  teleport.settle(g,{log:[]},'return');const returned=g.state.lingeringStatuses.find(s=>s.payload?.teleportPortion);assert.ok(returned);
  require('../series-transition-cleanup').apply(g.state,'Hoenn','transition');assert.equal(returned.status,'active');
  assert.equal(effects.statusIsActive(returned,{series:'Hoenn',gym:2,phase:'action',seriesOrder:['Kanto','Hoenn']}),true);
  assert.equal(effects.statusIsActive(returned,{series:'Hoenn',gym:2,phase:'battle-results',seriesOrder:['Kanto','Hoenn']}),false);
  const carry=delayedReward(9);teleport.bindNextSeries(carry,'Kanto','Hoenn');assert.equal(carry.state.delayedEffects[0].dueAt.series,'Hoenn');
  carry.state.series='Hoenn';carry.state.gym=1;carry.state.seriesOrder=['Kanto','Hoenn'];carry.state.phaseState={'Hoenn:G1':{currentPhase:'battle-results'}};
  teleport.settle(carry,{log:[]},'carry-return');
  const fresh=carry.state.lingeringStatuses.find(s=>s.payload?.teleportPortion);assert.ok(fresh);assert.equal(fresh.series,'Hoenn');assert.equal(fresh.gym,1);
});

test('Return delivery inserts only new status rows, preserves unrelated edits and rejects conflicting identities',()=>{
  const g=delayedReward(),lifecycle=require('../referee-lifecycle');
  g.state.gym=5;g.state.phaseState={'Kanto:G5':{currentPhase:'battle-results'}};
  const initial=structuredClone(g.state),patch={log:[]};require('../referee-teleport').settle(g,patch,'return');
  assert.ok(patch.statuses.some(c=>c.before===null));
  assert.equal(patch.fields.some(c=>c.key==='lingeringStatuses'),false);
  const client=structuredClone(initial);client.lingeringStatuses.push({id:'unrelated-edit',status:'active'});
  assert.equal(lifecycle.merge(client,patch),true);assert.equal(lifecycle.merge(client,patch),true);
  assert.equal(client.lingeringStatuses.filter(s=>s.payload?.teleportPortion).length,1);
  assert.ok(client.lingeringStatuses.some(s=>s.id==='unrelated-edit'));
  const conflicting=structuredClone(initial);conflicting.lingeringStatuses.push({id:patch.statuses.find(c=>c.before===null).id,status:'active',name:'Conflicting status'});
  const before=structuredClone(conflicting);assert.equal(lifecycle.merge(conflicting,patch),false);assert.deepEqual(conflicting,before);
});

test('Delayed Restriction Order checks newly acquired Best Friend and preserves it through reload, patch and undo',()=>{
 const g=delayedReward();g.state.gym=5;g.state.phaseState={'Kanto:G5':{currentPhase:'battle-results'}};Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'abra'}};
 const before=structuredClone(g.state),patch={log:[]};require('../referee-teleport').settle(g,patch,'return');const saved=JSON.parse(JSON.stringify(g));assert.equal(saved.state.delayedEffects[0].result,'noEffect');assert.equal(saved.state.lingeringStatuses.some(s=>s.payload?.teleportPortion),false);
 const client=structuredClone(before);assert.equal(require('../referee-lifecycle').merge(client,patch),true);assert.deepEqual(client.delayedEffects,saved.state.delayedEffects);
 const undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.deepEqual(saved.state.delayedEffects,before.delayedEffects);assert.deepEqual(saved.state.lingeringStatuses,before.lingeringStatuses);
});
for(const protect of [true,false])test('Restriction Order delayed Presence is private, durable, retry-safe and undoable '+protect,()=>{
 let g=delayedReward();g.state.gym=5;g.state.phaseState={'Kanto:G5':{currentPhase:'battle-results'}};
 Object.assign(g.state.players.find(p=>p.id==='b'),{siteUserId:'bob',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
 g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G5'}};
 const original=structuredClone(g.state.lingeringStatuses);require('../referee-teleport').settle(g,{log:[]},'return');
 const e=g.state.interactionEvents.find(e=>e.payload.presencePending);assert.ok(e);assert.equal(e.payload.responsesAllowed,false);assert.deepEqual(g.state.lingeringStatuses,original);assert.equal(g.state.classStateByPlayerId.b.presence,2);
 const api=require('../class-presence-choice'),c={playerId:'b',activityId:e.id,requestId:'return-choice',expectedVersion:g.version,protect,pokemonIds:protect?['abra']:[]};
 assert.equal(api.execute(g,'unauthorized',c).status,403);
 const r=api.execute(JSON.parse(JSON.stringify(g)),'bob',c,'now');assert.ok(r.ok,r.error);assert.equal(api.execute(r.game,'bob',c).duplicate,true);
 g=r.game;assert.equal(g.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(g.state.delayedEffects[0].status,'resolved');assert.equal(g.state.lingeringStatuses.some(s=>s.payload?.teleportPortion),!protect);assert.equal(g.state.interactionEvents.find(x=>x.id===e.id).status,'resolved');
 const undo=require('../referee-resolution-undo'),d=g.undoFoundation.decisions.at(-1);assert.equal(undo.reason(g,d),'');undo.reverse(g,d);assert.equal(g.state.classStateByPlayerId.b.presence,2);assert.deepEqual(g.state.lingeringStatuses,original);assert.equal(g.state.delayedEffects[0].status,'awaitingReturnResolution');
});
