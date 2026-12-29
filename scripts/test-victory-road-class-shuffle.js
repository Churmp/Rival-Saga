'use strict';
testGuardianAuthority();
function testGuardianAuthority(){require('node:test')('Class Shuffle Guardian prevention and finalized Class save authority',()=>{
 let g=production();g.state.seriesOrder=['Johto','Kanto'];const guardian=require('../guardian-angel');g.state.lingeringStatuses.push(guardian.apply({...g.state,series:'Johto',gym:9},{id:'guardian-only',playerId:'b'},'award').effect);
 g=finish(require('./choose-defensive-resource')(resolve(g))).game;assert.equal(g.state.players[1].trainerClass,'Ranger');assert.equal(guardian.available(g.state,'b').length,0);
 const incoming=JSON.parse(JSON.stringify(g.state));incoming.players[0].trainerClass='Ranger';assert.match(require('../rebrand-save-guard').snapshotConflict(g,incoming),/server|Class/i);
});}
const test=require('node:test'),assert=require('node:assert/strict'),passAll=require('./referee-response-fixture').passAll;
function production(gate='chaos'){let g=require('./pandaemonium-test-fixture').fixture(gate,4,'class-shuffle');g.state.players.forEach((p,i)=>Object.assign(p,{trainerClass:['Fisherman','Ranger','Breeder'][i],trainerClassInstanceId:'old-'+p.id,balance:10000,badgePoints:0,pokemon:[],pokemonIds:[]}));const c={command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,choices:[],requestId:'claim',expectedVersion:g.version};const r=require('../victory-road-rewards').execute(g,'a',c,'now');assert.equal(r.ok,true,r.reason);return r.game;}
function resolve(g,suffix=""){g=passAll(g);const e=g.state.interactionEvents.find(e=>e.status==='open');const r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version,requestId:'resolve-'+e.id+suffix},'now');assert.equal(r.ok,true,r.error);return r.game;}
function respond(g,name){
 g.state.players.find(p=>p.id==='b').inventory.push({id:'reply',name,type:'TOKEN',tokenDefinitionId:name.toLowerCase()});
 const priority=require('../referee-priority');
 for(let i=0;i<8;i++){
  const e=g.state.interactionEvents[0],step=priority.currentInteractionPromptStep(e),p=priority.ensureInteractionPromptPriority(e,step,g.state);
  if(p.currentPriorityPlayerId==='b'){
   const r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId:'b',inventoryRecordId:'reply',requestId:'reply',expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=passAll(r.game);
   const responseStep=priority.currentInteractionPromptStep(g.state.interactionEvents[0]);
   const result=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:responseStep.id,playerId:'b',requestId:'response-result',expectedVersion:g.version},'now');assert.equal(result.ok,true,result.error);return result.game;
  }
  const r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:p.currentPriorityPlayerId,requestId:'pass-'+g.version,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;
 }
 throw Error('No response turn');
}


function finish(g,swapPlayerIds=[]){const e=g.state.interactionEvents.find(e=>e.payload.chairsPending),c={command:'choose-chairs',playerId:'a',rollId:e.payload.chairsPending.rollId,activityId:e.id,swapPlayerIds,requestId:'finish',expectedVersion:g.version};const r=require('../victory-road-rewards').execute(g,'a',c,'now');assert.equal(r.ok,true,r.reason);return {game:r.game,c};}
for(const gate of ['chaos','identity'])test('Class Shuffle '+gate+' production saved allocation, finalization, retry and undo',()=>{const before=production(gate),g=resolve(before),e=g.state.interactionEvents[0];assert.ok(e.payload.chairsPlan);assert.deepEqual(g.state.players,before.state.players);const {game,c}=finish(JSON.parse(JSON.stringify(g)));assert.equal(game.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(new Set(game.state.players.map(p=>p.trainerClass)).size,3);game.state.players.forEach((p,i)=>{assert.notEqual(p.trainerClass,before.state.players[i].trainerClass);assert.notEqual(p.trainerClassInstanceId,before.state.players[i].trainerClassInstanceId);});assert.equal(require('../victory-road-rewards').execute(game,'a',c).duplicate,true);const u=require('../referee-resolution-undo'),d=game.undoFoundation.decisions.at(-1);assert.equal(u.reason(game,d),'');u.reverse(game,d);assert.deepEqual(game.state.players,before.state.players);});
test('Class Shuffle Immunity retains one Class and its occupied pool exclusion',()=>{const g=resolve(respond(production(),'Immunity')),p=g.state.interactionEvents[0].payload.chairsPlan;assert.ok(!p.allocation.some(x=>x.playerId==='b'||x.className==='Ranger'));const done=finish(g).game;assert.equal(done.state.players[1].trainerClass,'Ranger');});
test('Class Shuffle Teleport delays entire allocation and returns without responses',()=>{let g=resolve(respond(production(),'Teleport'));assert.ok(!g.state.interactionEvents.some(e=>e.payload.chairsPending));assert.deepEqual(g.state.players.map(p=>p.trainerClass),['Fisherman','Ranger','Breeder']);g.state.gym=2;g.state.phaseState={'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);g=finish(resolve(g)).game;assert.equal(g.state.delayedEffects[0].status,'resolved');assert.equal(g.state.classChangeRecords.length,3);});

test('Class Shuffle hands supported acquisition choices to the owning Trainer and blocks parent undo afterward',()=>{
 let g=resolve(production()),e=g.state.interactionEvents[0];
 // Deterministic server-plan fixture: exercise three existing acquisition families, not client assignment input.
 e.payload.chairsPlan.allocation=[{playerId:'a',className:'Mystic'},{playerId:'b',className:'Firebreather'},{playerId:'c',className:'Professor'}];e.payload.chairsPlan.swapOptions=require('../class-shuffle-assignment').swapOptions(g.state,e.payload.chairsPlan);
 const {game}=finish(g);const session=game.state.classAcquisitions.find(s=>s.targetPlayerId==='a');assert.equal(session.status,'awaiting-on-obtain');assert.equal(game.state.players[0].trainerClass,'Mystic');assert.equal(game.state.classAcquisitions.length,3);assert.ok(game.state.liveTable.currentPendingEventId);assert.ok(game.rebrandOrigins[session.id]);
 assert.equal(require('../rebrand-acquisition').execute(game,'b',{command:'choose-tm',playerId:'a',sessionId:session.id,productId:'bad',requestId:'wrong',expectedVersion:game.version},'now').ok,false);
 const obligation=session.requiredEffects.find(x=>x.status!=='completed');assert.ok(obligation);const parent=game.undoFoundation.decisions.at(-1);const early=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:parent.id,requestId:'early',expectedVersion:game.version},'early');assert.equal(early.ok,true,early.error);const r=require('../rebrand-acquisition').execute(game,'a',{command:'choose-tm',playerId:'a',sessionId:session.id,productId:obligation.options[0].id,requestId:'tm',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classAcquisitions.find(s=>s.id===session.id).status,'completed');assert.ok(require('../referee-resolution-undo').reason(r.game,parent));
});
test('Class Shuffle locked seats retain occupied Classes; illegal swaps and new Rerolls reject',()=>{
 let g=production();g.state.players[1].trainerClass='Painter';g=resolve(g);const e=g.state.interactionEvents[0],plan=e.payload.chairsPlan;assert.ok(!plan.allocation.some(p=>p.playerId==='b'||p.className==='Painter'));
 const c={command:'choose-chairs',playerId:'a',rollId:e.payload.chairsPending.rollId,activityId:e.id,swapPlayerIds:['b','c'],requestId:'bad',expectedVersion:g.version};assert.equal(require('../victory-road-rewards').execute(g,'a',c,'now').ok,false);
 g.state.players[0].inventory.push({id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});assert.equal(require('../victory-road-roll-commands').execute(g,'a',{command:'reroll-spin',playerId:'a',rollId:e.payload.chairsPending.rollId,spinStage:'slice',tokenId:'rr',requestId:'reroll',expectedVersion:g.version},'now').ok,false);
});

test('Class Shuffle Witness precedes Guardian and reserved Classes cannot enter replacements',()=>{
 let g=production();g.state.seriesOrder=['Johto','Kanto'];const guardian=require('../guardian-angel');g.state.lingeringStatuses.push(guardian.apply({...g.state,series:'Johto',gym:9},{id:'guardian',playerId:'b'},'award').effect);
 g.state=require('../witness-protection').apply({...g.state,series:'Johto',gym:9},{id:'witness',playerId:'b'},'award').state;Object.assign(g.state,{series:'Kanto',gym:1});g=resolve(g);const p=g.state.interactionEvents[0].payload.chairsPlan;assert.ok(!p.allocation.some(r=>r.playerId==='b'||r.className==='Ranger'));g=finish(g).game;assert.equal(guardian.available(g.state,'b').length,1);assert.equal(g.state.players[1].trainerClass,'Ranger');
});
test('Chaos legal optional swap commits both assignments; Identity rejects it',()=>{
 for(const gate of ['chaos','identity']){let g=resolve(production(gate)),e=g.state.interactionEvents[0];e.payload.chairsPlan.allocation=[{playerId:'a',className:'Hiker'},{playerId:'b',className:'Sailor'},{playerId:'c',className:'Mechanic'}];e.payload.chairsPlan.swapOptions=require('../class-shuffle-assignment').swapOptions(g.state,e.payload.chairsPlan);
 if(gate==='chaos'){g=finish(g,['a','b']).game;assert.deepEqual(g.state.players.map(p=>p.trainerClass),['Sailor','Hiker','Mechanic']);}else{const c={command:'choose-chairs',playerId:'a',rollId:e.payload.chairsPending.rollId,activityId:e.id,swapPlayerIds:['a','b'],requestId:'illegal',expectedVersion:g.version};assert.equal(require('../victory-road-rewards').execute(g,'a',c,'now').ok,false);}}
});
for(const gate of ['chaos','identity'])test('Insurance Fraud at final Class Shuffle assignment in '+gate,()=>{
 const game=production(gate);
 for(const p of game.state.players)p.perks=['Insurance Fraud'];
 const pending=resolve(respond(game,'Immunity'));
 const payments=g=>(g.state.moneyLedger||[]).filter(row=>row.sourceType==='insurance-fraud'&&!row.undone);
 assert.deepEqual(payments(pending),[]);
 const {game:completed,c}=finish(pending);
 assert.equal(require('../victory-road-rewards').execute(completed,'a',c).duplicate,true);
 const saved=JSON.parse(JSON.stringify(completed));
 assert.deepEqual(payments(saved).map(row=>[row.playerId,row.amount]),[['c',3000]]);
 const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(saved,decision),'');
 undo.reverse(saved,decision);
 assert.deepEqual(payments(saved),[]);
 assert.deepEqual(saved.state.players,pending.state.players);
});

for(const delayed of [false,true])test('Prepared Presence excludes owner before assignment draw and survives source undo '+delayed,()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=2;g.state.phaseState['Kanto:G2']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.payload.presencePending);assert.ok(event);assert.equal(event.payload.chairsPlan,undefined);assert.equal(staged.victoryRoadLoadoutResults,undefined);assert.deepEqual(staged.state.players,g.state.players);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,protect:true,requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'b',body);assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'b',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
 const done=finish(JSON.parse(JSON.stringify(r.game))).game;assert.deepEqual(done.state.players.find(p=>p.id==='b'),g.state.players.find(p=>p.id==='b'));assert.equal(done.state.classStateByPlayerId.b.presence,1);const u=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);assert.equal(u.reason(done,d),'');u.reverse(done,d);assert.equal(done.state.classStateByPlayerId.b.presence,2);assert.deepEqual(done.state.players,g.state.players);
});

for(const gate of ['identity','chaos'])test('Career Counselor before '+gate+' Class Shuffle review, retry and undo',()=>{
  const rewards=require('../victory-road-rewards'),view=require('../class-owner-choice-view').view;
  const initial=production(gate);
  initial.state.perkSystem={assignments:[{id:'cc',playerId:'b',perkId:'career-counselor',status:'active'}]};
  const game=JSON.parse(JSON.stringify(resolve(initial))),event=game.state.interactionEvents[0];
  assert.equal(event.payload.chairsPending.playerId,'b');
  assert.equal(event.payload.chairsPlan,undefined);
  assert.deepEqual(game.state.players,initial.state.players);
  assert.deepEqual(view(game,'a').choices,[]);
  const [pair]=view(game,'b').choices;
  assert.equal(pair.kind,'career-road');
  assert.equal(new Set(pair.options).size,2);
  assert.ok(!pair.options.includes('Ranger'));
  const cmd={command:'choose-chairs',activityId:event.id,rollId:event.payload.chairsPending.rollId,
    playerId:'b',swapPlayerIds:[],optionIndex:1,requestId:'cc',expectedVersion:game.version};
  assert.equal(rewards.execute(game,'a',cmd).status,403);
  for(const bad of [{optionIndex:undefined},{optionIndex:2},{swapPlayerIds:['a','b']},{expectedVersion:0}]){
    assert.equal(rewards.execute(game,'b',{...cmd,...bad}).ok,false);
  }
  const r=rewards.execute(game,'b',cmd,'now');
  assert.ok(r.ok,r.reason);
  const picked=JSON.parse(JSON.stringify(r.game));
  assert.ok(rewards.execute(picked,'b',cmd).duplicate);
  assert.equal(rewards.execute(picked,'b',{...cmd,optionIndex:0}).ok,false);
  assert.deepEqual(view(picked,'b').choices,[]);
  const {chairsPlan:plan,chairsPending}=picked.state.interactionEvents[0].payload;
  assert.equal(chairsPending.playerId,'a');
  assert.equal(plan.allocation.find(p=>p.playerId==='b').className,pair.options[1]);
  assert.deepEqual(plan.swapOptions,require('../class-shuffle-assignment').swapOptions(picked.state,plan));
  const swap=gate==='chaos'&&plan.swapOptions.includes('b');
  const done=finish(picked,swap?['a','b']:[]).game;
  assert.equal(done.state.players.find(p=>p.id===(swap?'a':'b')).trainerClass,pair.options[1]);
  const decision=done.undoFoundation.decisions.at(-1);
  require('../referee-resolution-undo').reverse(done,decision);
  assert.deepEqual(done.state.players,initial.state.players);
  assert.deepEqual(done.state.interactionEvents[0].payload.chairsPlan,plan);
});
