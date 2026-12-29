'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),passAll=require('./referee-response-fixture').passAll;
test('simultaneous replacement preserves consumables and temporary slots; any same-tier result is eligible',()=>{
 const defs=[{id:'used',name:'Used',tier:'C',isConsumable:true,uses:3},{id:'new',name:'New',tier:'C',isConsumable:true,uses:4},{id:'one',name:'One',tier:'C'},{id:'two',name:'Two',tier:'C'}];
 const e=require('../perk-acquisition').createEngine(defs,()=>0),s={series:'Kanto',gym:2,players:[{id:'a',perks:['One','Used']},{id:'b',perks:['Two']}],perkSystem:{assignments:[{id:'temp',playerId:'a',perkId:'one',perkName:'One',tier:'C',status:'active',vendingTemporary:true,series:'Kanto',gym:1,beyondSlots:true,mirroredPerkAdded:true},{id:'used-id',playerId:'a',perkId:'used',perkName:'Used',tier:'C',isConsumable:true,status:'active',usesRemaining:1}]}};
 const before=structuredClone(s),r=e.shuffleLoadouts(s,['a','b'],'a','source','now');assert.deepEqual(s,before);assert.equal(r.replay.alternatives.length,2);assert.equal(r.replay.replays.b.results[0].perkId,'new');assert.equal(r.state.perkSystem.assignments.find(a=>a.playerId==='b'&&a.status==='active').usesRemaining,4);assert.deepEqual(r.state.perkSystem.assignments.find(a=>a.id==='used-id'),s.perkSystem.assignments[1]);
 const temp=r.state.perkSystem.assignments.find(a=>a.playerId==='a'&&a.status==='active'&&a.id!=='used-id');assert.equal(temp.gym,1);assert.equal(temp.beyondSlots,true);assert.equal(temp.vendingTemporary,true);
 const replay=e.shuffleLoadouts(s,['a','b'],'a','source','now',JSON.parse(JSON.stringify(r.replay)),1);assert.deepEqual(e.loadout(replay.state,'b'),e.loadout(r.state,'b'));r.state.gym=3;assert.equal(e.loadout(r.state,'a').length,1);
});
function production(gate='chaos'){let g=require('./pandaemonium-test-fixture').fixture(gate,4,'perk-shuffle');g.state.players.forEach((p,i)=>Object.assign(p,{trainerClass:['Fisherman','Ranger','Breeder'][i],trainerClassInstanceId:'old-'+p.id,balance:10000,badgePoints:0,pokemon:[],pokemonIds:[]}));const defs=require('../team-access-context').perkDefinitions.filter(d=>!d.isConsumable&&!d.consumable&&!d.offerBanned&&!d.bannedFromOffers);g.state.players.forEach((p,i)=>p.perks=[defs[i].name]);g.state.perkSystem={assignments:[]};const c={command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,choices:[],requestId:'claim',expectedVersion:g.version};const r=require('../victory-road-rewards').execute(g,'a',c,'now');assert.equal(r.ok,true,r.reason);return r.game;}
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



function finish(g,index=0){const e=g.state.interactionEvents.find(e=>e.payload.perkShufflePending),c={command:'choose-perk-shuffle',playerId:'a',rollId:e.payload.perkShufflePending.rollId,activityId:e.id,loadoutIndex:index,requestId:'finish',expectedVersion:g.version};const r=require('../victory-road-rewards').execute(g,'a',c,'now');assert.equal(r.ok,true,r.reason);return {game:r.game,c};}
test('Perk Shuffle production saved alternatives, owner choice, retry, reload and undo',()=>{
 const before=production(),g=resolve(before),e=g.state.interactionEvents[0];assert.equal(e.payload.perkShufflePending.alternatives.length,2);assert.deepEqual(g.state.players,before.state.players);
 const {game,c}=finish(JSON.parse(JSON.stringify(g)),1);assert.equal(game.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(require('../victory-road-rewards').execute(game,'a',c).duplicate,true);
 const engine=require('../perk-acquisition').createEngine();for(const p of game.state.players)assert.equal(engine.loadout(game.state,p.id).length,1);
 const d=game.undoFoundation.decisions.at(-1),u=require('../referee-resolution-undo');assert.equal(u.reason(game,d),'');u.reverse(game,d);assert.deepEqual(game.state.players,before.state.players);
});
test('personal Immunity keeps that Trainer’s loadout',()=>{const g=resolve(respond(production(),'Immunity')),old=g.state.players[1].perks;assert.deepEqual(finish(g).game.state.players[1].perks,old);});
test('loadout choice requires its owner, saved option and unchanged ownership; no result Reroll',()=>{
 const g=resolve(production()),e=g.state.interactionEvents[0],c={command:'choose-perk-shuffle',playerId:'a',rollId:e.payload.perkShufflePending.rollId,activityId:e.id,loadoutIndex:0,requestId:'bad',expectedVersion:g.version},api=require('../victory-road-rewards');
 assert.equal(api.execute(g,'b',c).ok,false);assert.equal(api.execute(g,'a',{...c,loadoutIndex:2}).ok,false);
 g.state.players[0].inventory.push({id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});assert.equal(require('../victory-road-roll-commands').execute(g,'a',{command:'reroll-spin',playerId:'a',rollId:c.rollId,spinStage:'slice',tokenId:'rr',requestId:'reroll',expectedVersion:g.version},'now').ok,false);
 g.state.players[0].perks=[];assert.equal(api.execute(g,'a',c).ok,false);
});
test('Witness and Guardian protect only their Trainer; zero non-consumable loadouts complete without choices',()=>{
 let g=production();g.state.seriesOrder=['Johto','Kanto'];const guardian=require('../guardian-angel');g.state.lingeringStatuses.push(guardian.apply({...g.state,series:'Johto',gym:9},{id:'angel',playerId:'b'},'award').effect);
 g.state=require('../witness-protection').apply({...g.state,series:'Johto',gym:9},{id:'witness',playerId:'c'},'award').state;Object.assign(g.state,{series:'Kanto',gym:1});const old=structuredClone(g.state.players);g=finish(require('./choose-defensive-resource')(resolve(g))).game;assert.deepEqual(g.state.players[1].perks,old[1].perks);assert.deepEqual(g.state.players[2].perks,old[2].perks);assert.equal(guardian.available(g.state,'b').length,0);
 g=production();g.state.players.forEach(p=>p.perks=[]);g=resolve(g);assert.equal(g.victoryRoad.rolls[0].rewardStatus,'completed');assert.ok(!g.state.interactionEvents[0].payload.perkShufflePending);
});
test('Teleport delays only its Trainer and resumes without responses',()=>{let g=finish(resolve(respond(production(),'Teleport'))).game;const delayed=g.state.delayedEffects[0];assert.equal(delayed.targetPlayerId,'b');g.state.gym=2;g.state.phaseState={'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}};require('../victory-road-hostile-response').settleDelayed(g,delayed,{log:[]},'return');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);g=resolve(g,'return');assert.equal(g.state.delayedEffects[0].status,'resolved');});
for(const protectedOwner of [false,true])test('Insurance Fraud settles a forced Perk replacement with Immunity '+protectedOwner,()=>{
  const game=production(),owner=game.state.players.find(p=>p.id==='b');
  owner.perks.push('Insurance Fraud');
  owner.balance=2000;
  const ready=protectedOwner?respond(game,'Immunity'):game;
  const resolved=resolve(ready);
  assert.equal(resolved.state.players.find(p=>p.id==='b').balance,2000);
  const saved=JSON.parse(JSON.stringify(finish(resolved).game));
  assert.equal(saved.state.players.find(p=>p.id==='b').balance,protectedOwner?2000:5000);
  const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision);
  const restored=saved.state.players.find(p=>p.id==='b');
  assert.equal(restored.balance,2000);
  assert.deepEqual(restored.perks,owner.perks);
});

for(const delayed of [false,true])test('Prepared Presence excludes owner before assignment draw and survives source undo '+delayed,()=>{
 let g=production();if(delayed){g=finish(resolve(respond(g,'Teleport'))).game;g.state.gym=2;g.state.phaseState['Kanto:G2']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.payload.presencePending);assert.ok(event);assert.equal(event.payload.chairsPlan,undefined);assert.deepEqual(staged.victoryRoadLoadoutResults,g.victoryRoadLoadoutResults);assert.deepEqual(staged.state.players,g.state.players);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,protect:true,requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'b',body);assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'b',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,delayed?1:2);
 const done=delayed?r.game:finish(JSON.parse(JSON.stringify(r.game))).game;assert.deepEqual(done.state.players.find(p=>p.id==='b'),g.state.players.find(p=>p.id==='b'));assert.equal(done.state.classStateByPlayerId.b.presence,1);const u=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);assert.equal(u.reason(done,d),'');u.reverse(done,d);assert.equal(done.state.classStateByPlayerId.b.presence,2);assert.deepEqual(done.state.players,g.state.players);
});
