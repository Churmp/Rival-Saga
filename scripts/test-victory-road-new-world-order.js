'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),effect=require('../victory-road-new-world-order'),passAll=require('./referee-response-fixture').passAll;
function production(){let g=require('./pandaemonium-test-fixture').fixture('chaos',4,'new-world-order');g.state.players.forEach((p,i)=>p.balance=[1000,10115,5000][i]);const r=require('../victory-road-rewards').execute(g,'a',{command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,choices:[],expectedVersion:g.version,requestId:'claim'},'now');assert.equal(r.ok,true,r.reason);return r.game;}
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

test('New World Order production response, exact cash, reload and undo',()=>{
 const g=production(),before=structuredClone(g.state.players),r=resolve(g);assert.deepEqual(r.state.players.map(p=>p.balance),[4000,8115,4000]);assert.equal(r.victoryRoad.rolls[0].rewardStatus,'completed');
 const saved=JSON.parse(JSON.stringify(r)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.deepEqual(saved.state.players,before);
});
test('New World Order personal Immunity leaves other rival transfers intact',()=>{const r=resolve(respond(production(),'Immunity'));assert.deepEqual(r.state.players.map(p=>p.balance),[2000,10115,4000]);});
test('New World Order Teleport preserves original amount and caps at available return cash',()=>{
 let g=resolve(respond(production(),'Teleport'));assert.deepEqual(g.state.players.map(p=>p.balance),[2000,10115,4000]);g.state.gym=2;g.state.phaseState={'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}};g.state.players[1].balance=115;
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'later');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);g=resolve(g,'return');assert.deepEqual(g.state.players.map(p=>p.balance),[2100,15,4000]);assert.equal(g.state.delayedEffects[0].status,'resolved');
});
test('New World Order zero/debt and Advance Payment',()=>{let g=production();g.state.players[1].balance=-10;require('./advance-payment-fixture')(g.state,'a');g=resolve(g);assert.deepEqual(g.state.players.map(p=>p.balance),[1500,-10,4000]);});

for(const available of [0,115])test('Insurance Fraud settles the Teleport return with available cash '+available,()=>{
 let g=production();
 for(const p of g.state.players)p.perks=['Insurance Fraud'];
 g=resolve(respond(g,'Teleport'));
 const payments=state=>state.moneyLedger.filter(row=>row.sourceType==='insurance-fraud'&&!row.undone).map(row=>[row.playerId,row.gym]);
 assert.deepEqual(payments(g.state),[['c',1]]);
 g.state.gym=2;
 g.state.phaseState={'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}};
 g.state.players[1].balance=available;
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'later');
 g=JSON.parse(JSON.stringify(resolve(g,'return')));
 assert.deepEqual(payments(g.state),available?[['b',2],['c',1]]:[['c',1]]);
 assert.equal(g.state.players[1].balance,available?3015:0);
 const undo=require('../referee-resolution-undo'),decision=g.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(g,decision),'');
 undo.reverse(g,decision);
 assert.equal(g.state.players[1].balance,available);
 assert.deepEqual(payments(g.state),[['c',1]]);
});

test('New World Order protects cash with Witness/Safeguard before consuming Guardian',()=>{
 for(const protection of ['guardian','safeguard','witness']){let g=production();const angel=require('../guardian-angel');g.state.seriesOrder=['Johto','Kanto'];g.state.lingeringStatuses.push(angel.apply({...g.state,series:'Johto',gym:9},{id:'angel',playerId:'b'},'award').effect);
 if(protection==='safeguard')require('../token-control-effects').resolveSafeguard(g.state,{targetPlayerId:'b'},{series:'Kanto',gym:1});
 if(protection==='witness')g.state=require('../witness-protection').apply({...g.state,series:'Johto',gym:9},{id:'witness',playerId:'b'},'award').state;g.state.gym=1;g.state.series='Kanto';
 g=resolve(g);if(protection==='guardian')g=require('./choose-defensive-resource')(g);assert.deepEqual(g.state.players.map(p=>p.balance),[2000,10115,4000]);assert.equal(angel.available(g.state,'b').length,protection==='guardian'?0:1);}
});
test('New World Order exact retries and authoritative commitment resist forged amounts and snapshots',()=>{
 const g=production(),e=g.state.interactionEvents[0],done=resolve(structuredClone(g));const r=require('../referee-resolution-command').apply(done,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',requestId:'resolve-'+e.id,expectedVersion:g.version});assert.equal(r.duplicate,true);assert.equal(r.game.state.moneyLedger.length,4);
 const forged=structuredClone(done.state);forged.players[1].balance+=2000;assert.ok(require('../referee-save-guard').snapshotConflict(done,forged));
 e.payload.rewardCommitment.choices[0].amount=999999;assert.throws(()=>require('../victory-road-hostile-response').verify(g,e));
 const fresh=require('./pandaemonium-test-fixture').fixture('chaos',4,'new-world-order');fresh.state.players.forEach(p=>p.balance=1000);const c={command:'claim',playerId:'a',rollId:fresh.victoryRoad.rolls[0].id,choices:[],requestId:'bad',expectedVersion:fresh.version},api=require('../victory-road-rewards');assert.equal(api.execute(fresh,'b',c,'now').ok,false);assert.equal(api.execute(fresh,'a',{...c,choices:[{playerId:'b',amount:1000}]},'now').ok,false);
});

test('New World Order delayed portion never scales up and can be corrected exactly',()=>{
 let g=resolve(respond(production(),'Teleport'));g.state.gym=2;g.state.phaseState={'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}};g.state.players[1].balance=50000;
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'later');const before=structuredClone(g.state.players);g=resolve(g,'rich-return');assert.deepEqual(g.state.players.map(p=>p.balance),[4000,48000,4000]);
 const u=require('../referee-resolution-undo'),d=g.undoFoundation.decisions.at(-1);assert.equal(u.reason(g,d),'');u.reverse(g,d);assert.deepEqual(g.state.players,before);assert.equal(g.state.delayedEffects[0].status,'awaitingReturnResolution');
});

for(const delayed of [false,true])for(const protect of [false,true])test('Presence resource protection auth reload retry undo '+delayed+' '+protect,()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym++;g.state.phaseState['Kanto:G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const before=structuredClone(g),staged=resolve(g,'presence-stage'),e=staged.state.interactionEvents.find(e=>e.status==='open');assert.deepEqual(g,before);assert.deepEqual(staged.state.players,g.state.players);assert.deepEqual(staged.state.moneyLedger,g.state.moneyLedger);assert.equal(staged.state.classStateByPlayerId.b.presence,2);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:e.id,protect,requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'b',body);assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'b',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);
 const original=staged.state.players.find(p=>p.id==='b'),current=r.game.state.players.find(p=>p.id==='b');if(protect)assert.deepEqual(current,original);else assert.notDeepEqual(current,original);
 const saved=JSON.parse(JSON.stringify(r.game)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.deepEqual(saved.state.players,staged.state.players);assert.equal(saved.state.classStateByPlayerId.b.presence,2);
});

test('Presence is not offered for zero cash or existing Safeguard',()=>{
 for(const protectedAlready of [false,true]){const g=production();Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};if(protectedAlready)require('../token-control-effects').resolveSafeguard(g.state,{targetPlayerId:'b'},{series:'Kanto',gym:1});else g.state.players.find(p=>p.id==='b').balance=0;const done=resolve(g);assert.equal(done.state.interactionEvents.some(e=>e.status==='open'),false);assert.equal(done.state.classStateByPlayerId.b.presence,2);assert.equal(done.state.players.find(p=>p.id==='c').balance,4000);}
});
