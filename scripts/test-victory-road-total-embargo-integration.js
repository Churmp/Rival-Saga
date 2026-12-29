'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-total-embargo'),history=require('../completed-battle-targets');
function fixture(){
 const players=['a','b'].map(id=>({id,name:id,siteUserId:id==='a'?'alice':'bob',inventory:[]}));
 const pokemonRecords=players.flatMap(p=>Array.from({length:6},(_,i)=>({id:p.id+i,name:'Abra',trainerId:p.id,status:'Active',rosterType:'Active'})));
 const state={series:'Kanto',gym:2,currentPhase:'battle-results',seriesOrder:['Kanto','Johto'],players,pokemonRecords,lingeringStatuses:[],log:[],gymResults:[{id:'payout',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2},{playerId:'b',rank:1}]}],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},
  battleTeams:{'Kanto:G2':Object.fromEntries(players.map(p=>[p.id,{lockedSlots:pokemonRecords.filter(r=>r.trainerId===p.id).map(r=>({pokemonRecordId:r.id}))}]))},
  battleRecords:[{id:'result',series:'Kanto',gym:2,player1Id:'a',player2Id:'b',winnerId:'a',
   player1Pokemon:pokemonRecords.filter(p=>p.trainerId==='a').map(p=>({pokemonId:p.id})),
   player2Pokemon:pokemonRecords.filter(p=>p.trainerId==='b').map(p=>({pokemonId:p.id}))}]};
 return {version:1,members:[{userId:'host',role:'owner'}],state,battlePreparationReceipts:[{gymId:'Kanto:G2',requestId:'preview',broughtPokemonByPlayer:history.capturePreview(state,'Kanto:G2')}]};
}
const roll={gateId:'control',sliceId:'total-embargo',playerId:'a',series:'Kanto',gym:2};
function production(){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(2),'control'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),'total-embargo')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:[{playerId:'b'}]},'now');assert.equal(r.ok,true,r.reason);return r.game;
}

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


test('production schedules exactly once, reloads and undoes',()=>{
 const pending=production(),g=resolve(pending);assert.equal(g.state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo).length,1);
 assert.equal(require('../token-control-effects').playerHasEmbargo(g.state,'b'),false);
 const saved=JSON.parse(JSON.stringify(g)),undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);assert.deepEqual(saved.state.lingeringStatuses,pending.state.lingeringStatuses);
});
test('Immunity negates only the affected Trainer portion',()=>{assert.equal(resolve(respond(production(),'Immunity')).state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo).length,0);});
test('Teleport returns without new response timing and schedules next Gym from return',()=>{
 let g=resolve(respond(production(),'Teleport'));assert.equal(g.state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo).length,0);g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);g=resolve(g,'return');g.state.gym=4;assert.equal(require('../token-control-effects').playerHasEmbargo(g.state,'b'),true);
});
test('Smokescreen follows normal Trainer redirect without reopening responses',t=>{
 t.mock.method(require('node:crypto'),'randomInt',n=>n-1);const pending=production();pending.state.players.push({id:'c',name:'C',inventory:[]});const g=resolve(respond(pending,'Smokescreen'));assert.equal(g.state.lingeringStatuses.find(s=>s.payload?.totalEmbargo)?.targetPlayerId,'c');assert.equal(g.state.interactionEvents[0].status,'resolved');assert.equal(g.state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo).length,1);
});

test('resolution retry and unauthorized claim do not duplicate or mutate a reward',()=>{
 const pending=production(),done=resolve(pending),e=pending.state.interactionEvents[0];
 assert.equal(require('../referee-resolution-command').apply(done,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:pending.version,requestId:'resolve-'+e.id}).duplicate,true);
 const before=structuredClone(pending);assert.equal(require('../victory-road-rewards').execute(pending,'bob',{command:'claim',playerId:'a',rollId:pending.victoryRoad.rolls[0].id,choices:[{playerId:'b'}],expectedVersion:pending.version,requestId:'forged'},'now').ok,false);assert.deepEqual(pending,before);
});
for(const immune of [false,true])test('Total Embargo Insurance Fraud at Gym entry with Immunity '+immune,()=>{
 const pending=production();
 Object.assign(pending.state.players.find(p=>p.id==='b'),{perks:['Insurance Fraud'],balance:2000});
 const before=resolve(immune?respond(pending,'Immunity'):pending);
 assert.equal(before.state.players.find(p=>p.id==='b').balance,2000);
 before.state.phaseState['Kanto:G2'].currentPhase='shop';
 const after=structuredClone(before);
 after.state.gym=3;
 after.state.phaseState['Kanto:G3']={currentPhase:'start',flowState:'preGym'};
 const insurance=require('../insurance-fraud'),patch={};
 insurance.activateScheduledEffects(before.state,after.state,patch,'entry');
 insurance.activateScheduledEffects(before.state,after.state,patch,'retry');
 assert.equal(after.state.players.find(p=>p.id==='b').balance,immune?2000:5000);
 assert.equal(patch.cash?.length||0,immune?0:1);
 if(immune)return;
 const boundary=require('../referee-boundary-undo'),saved=JSON.parse(JSON.stringify(after));
 const decision=boundary.capture(before,saved,{id:'advance',type:'phase-advance'},patch);
 assert.ok(decision);
 assert.equal(boundary.reason(saved,decision),'');
 boundary.reverse(saved,decision,'undo');
 assert.equal(saved.state.players.find(p=>p.id==='b').balance,2000);
 assert.ok(!saved.state.moneyLedger?.some(row=>row.sourceType==='insurance-fraud'));
});

for(const protect of [false,true])test('Delayed Total Embargo Presence uses return Gym and source undo '+protect,()=>{
 let g=resolve(respond(production(),'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G3'}};
 const staged=resolve(g,'return'),e=staged.state.interactionEvents.find(e=>e.status==='open');assert.equal(e.payload.responsesAllowed,false);const r=require('../class-presence-choice').execute(JSON.parse(JSON.stringify(staged)),'bob',{playerId:'b',activityId:e.id,protect,requestId:'presence-return',expectedVersion:staged.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(r.game.state.lingeringStatuses.some(s=>s.payload?.totalEmbargo),!protect);const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d);assert.deepEqual(r.game.state.lingeringStatuses,staged.state.lingeringStatuses);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
});

test('Rookie redirects the next Gym embargo and host undo restores the replacement Trainer',()=>{
  const ready=require('./rookie-trainer-reward-fixture')(production()),result=resolve(ready);
  const statuses=result.state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo);
  assert.deepEqual(statuses.map(s=>s.targetPlayerId),['c']);
  assert.equal(require('../token-control-effects').statusIsActive(statuses[0],{series:'Kanto',gym:3,seriesOrder:['Kanto']}),true);
  const undo=require('../referee-resolution-undo'),decision=result.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(result,decision),'');undo.reverse(result,decision);
  assert.deepEqual(result.state.lingeringStatuses,ready.state.lingeringStatuses);
});

test('Youngster Total Embargo skips the sole leader before consuming Guardian Angel',()=>{
  const game=production(),state=game.state;
  Object.assign(state.players[0],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  state.classStateByPlayerId={a:{className:'Youngster',instanceId:'young'}};
  for(const player of state.players)player.seriesPerformance=[{label:state.series,sagaPoints:player.id==='b'?8:1}];
  state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
  const result=resolve(game);
  assert.deepEqual(result.state.lingeringStatuses,state.lingeringStatuses);
  assert.equal(result.victoryRoad.rolls[0].rewardStatus,'completed');
});
