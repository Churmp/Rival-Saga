'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-new-tricks'),history=require('../completed-battle-targets');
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
const roll={gateId:'control',sliceId:'new-tricks',playerId:'a',series:'Kanto',gym:2};
function production(){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(2),'control'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),'new-tricks')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim'},'now');assert.equal(r.ok,true,r.reason);return r.game;
}
test('production restricts only exact brought rivals next Gym, persists, retries and undoes',()=>{
 const g=production(),result=resolve(g),effects=require('../token-control-effects');
 const statuses=result.state.lingeringStatuses.filter(s=>s.payload?.newTricks);assert.equal(statuses.length,6);
 for(const gym of [2,3,4])assert.equal(effects.statusIsActive(statuses[0],{series:'Kanto',gym,seriesOrder:['Kanto','Johto']}),gym===3);
 assert.ok(statuses.every(s=>s.type==='instance-restrict'&&s.persistsAcrossSeries));
 const event=g.state.interactionEvents[0];
 assert.equal(require('../referee-resolution-command').apply(result,{requestId:'resolve-'+event.id,activityId:event.id,promptId:'event:'+event.id,playerId:'a',expectedVersion:g.version}).duplicate,true);
 const saved=JSON.parse(JSON.stringify(result)),undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);assert.deepEqual(saved.state.lingeringStatuses,g.state.lingeringStatuses);
});
test('personal Immunity excludes only the responding owner’s exact targets after transfers',()=>{
 const g=production();g.state.pokemonRecords.find(p=>p.id==='b0').trainerId='a';
 const done=resolve(respond(g,'Immunity'));
 assert.deepEqual(done.state.lingeringStatuses.filter(s=>s.payload?.newTricks).map(s=>s.targetPokemonId),['b0']);
});
test('Substitute protects one exact target without protecting same-species peers',()=>{
 const g=production();require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
 const result=resolve(g);assert.equal(result.state.lingeringStatuses.filter(s=>s.payload?.newTricks).length,5);
});
test('scheduled exact restriction survives Series boundary with one Gym of coverage',()=>{
 const g=fixture();g.state.gym=9;
 const result=reward.apply(g,{...roll,sliceAcceptedAt:'now'},[{pokemonId:'b0'}],'now',{confirmed:true});
 const status=result.state.lingeringStatuses.find(s=>s.payload?.newTricks),effects=require('../token-control-effects');
 assert.equal(effects.statusIsActive(status,{series:'Johto',gym:1,seriesOrder:['Kanto','Johto']}),true);
 assert.equal(effects.statusIsActive(status,{series:'Johto',gym:2,seriesOrder:['Kanto','Johto']}),false);
});
test('actual Series transition carries New Tricks and exact battle legality follows transfers and species changes',()=>{
 const g=require('./series-transition-fixture')(),effects=require('../token-control-effects');
 const target=g.state.pokemonRecords.find(p=>p.status==='Active'&&p.rosterType==='Active');assert.ok(target);
 const applied=reward.apply(g,{...roll,id:'carry',playerId:'a',sliceAcceptedAt:'yes'},[{pokemonId:target.id}],'now',{confirmed:true});g.state=applied.state;
 const result=require('../series-transition-commands').execute(g,'host',{command:'finalize-series',nextSeries:'Hoenn',requestId:'tricks-carry',expectedVersion:g.version},'2026-11-27T12:00:00Z');
 assert.equal(result.ok,true,result.error);
 const s=result.game.state,status=s.lingeringStatuses.find(t=>t.payload?.newTricks);assert.equal(status.status,'active');
 const moved={...target,trainerId:'b',name:'Pikachu',currentSpecies:'Pikachu'};
 const options={series:s.series,gym:1,seriesOrder:s.seriesOrder,state:s};
 assert.equal(effects.battleLegality(s,moved,moved.name,options).restricted,true);
 assert.equal(effects.battleLegality(s,{...moved,id:'another-copy'},moved.name,options).restricted,false);
 assert.equal(effects.statusIsActive(status,{...options,gym:2}),false);
});
test('Ceasefire prevents opposing restrictions and snapshot authority rejects forged status removal',()=>{
 const pending=production();pending.state.modifierInstances=[{modifierId:'ceasefire',gymKey:'Kanto:G2',status:'active'}];
 assert.equal(resolve(pending).state.lingeringStatuses.filter(s=>s.payload?.newTricks).length,0);
 const done=resolve(production()),forged=structuredClone(done.state);forged.lingeringStatuses=[];
 assert.ok(require('../victory-road-training').snapshotConflict(done,forged));
});
test('Teleport returns without response timing and starts a fresh one-Gym duration',()=>{
 let g=resolve(respond(production(),'Teleport'));assert.equal(g.state.lingeringStatuses.filter(s=>s.payload?.newTricks).length,0);
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);
 const result=resolve(g,'return');const status=result.state.lingeringStatuses.find(s=>s.payload?.newTricks);
 assert.equal(status.durationGyms,1);assert.equal(status.expiresAtPhase,'battle-results');assert.equal(status.payload.startsAfterGyms,0);
});
test('New Tricks binds six exact rival participants, not other copies of their species',()=>{
 const game=fixture();game.state.pokemonRecords.push({id:'extra',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'});
 const before=structuredClone(game),bound=reward.source(game,roll);
 assert.deepEqual(bound.targets,Array.from({length:6},(_,i)=>({pokemonId:'b'+i,broughtPlayerId:'b'})));
 assert.equal(bound.historicalBattleSourceId,'Kanto:G2:preview');assert.deepEqual(game,before);
});
test('New Tricks uses the rewarded Gym despite a newer latest-completed pool',()=>{
 const game=fixture();game.latestCompletedBattleTargets={series:'Kanto',gym:3,pokemonIds:['unrelated'],previewRequestId:'later'};
 assert.deepEqual(reward.source(JSON.parse(JSON.stringify(game)),roll),reward.source(fixture(),roll));
});
test('missing, incomplete and ambiguous Battle provenance fails without guessing targets',()=>{
 for(const mutate of [g=>g.battlePreparationReceipts=[],g=>g.state.battleRecords=[],
  g=>g.state.phaseState['Kanto:G2'].currentPhase='battle',g=>g.state.battleRecords[0].player2Pokemon[0].pokemonId='forged',
  g=>g.battlePreparationReceipts[0].broughtPokemonByPlayer[1].pokemonIds[0]='a0']){
  const game=fixture();mutate(game);const before=structuredClone(game);assert.throws(()=>reward.source(game,roll));assert.deepEqual(game,before);
 }
});
test('captured owner remains distinct from current owner after transfer',()=>{
 const game=fixture();game.state.pokemonRecords.find(p=>p.id==='b0').trainerId='a';
 assert.deepEqual(reward.source(game,roll).targets.find(p=>p.pokemonId==='b0'),{pokemonId:'b0',broughtPlayerId:'b'});
});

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

function compensationRich(g){for(const p of g.state.players){p.balance=2000;p.trainerClass='Rich Kid';p.trainerClassInstanceId='rich-'+p.id;(g.state.classStateByPlayerId||={})[p.id]={className:'Rich Kid',instanceId:p.trainerClassInstanceId,premiumSelectionCharges:2};}return g;}
test('Compensation New Tricks pays once for committed future restrictions and follows source undo',()=>{for(const protectedTarget of [false,true]){let g=compensationRich(production());if(protectedTarget)g=respond(g,'Immunity');const result=resolve(g),saved=JSON.parse(JSON.stringify(result));assert.equal(saved.state.players.find(p=>p.id==='b').balance,protectedTarget?2000:3000);assert.equal(saved.state.players.find(p=>p.id==='a').balance,2000);const undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.equal(saved.state.players.find(p=>p.id==='b').balance,2000);assert.equal(saved.state.classCompensationPayouts?.length||0,0);}});

test('Compensation New Tricks waits for Teleport return and reverses its award',()=>{let g=resolve(respond(compensationRich(production()),'Teleport'));assert.equal(g.state.players[1].balance,2000);g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');g=resolve(g,'return');assert.equal(g.state.players[1].balance,3000);assert.equal(g.state.classCompensationPayouts.length,1);const u=require('../referee-resolution-undo'),d=g.undoFoundation.decisions.at(-1);assert.equal(u.reason(g,d),'');u.reverse(g,d);assert.equal(g.state.players[1].balance,2000);});

for(const delayed of [false,true])test('Best Friend avoids New Tricks '+(delayed?'return':'initial effect')+' while its teammates are restricted; reload and undo',()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'b0'}};
 if(delayed)require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 const before=structuredClone(g.state.lingeringStatuses),saved=JSON.parse(JSON.stringify(resolve(g)));assert.equal(saved.state.lingeringStatuses.some(s=>s.payload?.newTricks&&s.targetPokemonId==='b0'),false);assert.ok(saved.state.lingeringStatuses.some(s=>s.payload?.newTricks&&s.targetPokemonId==='b1'));
 const d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.deepEqual(saved.state.lingeringStatuses,before);
});

for(const delayed of [false,true])for(const protect of [false,true])test('Presence New Tricks exact choices, authorization, delayed timing, reload, retry and undo '+delayed+' '+protect,()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const before=structuredClone(g),staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.status==='open');assert.deepEqual(g,before);assert.equal(event.payload.presencePending.pokemonIds.length,6);assert.deepEqual(staged.state.lingeringStatuses,g.state.lingeringStatuses);assert.equal(staged.state.classStateByPlayerId.b.presence,2);if(delayed)assert.equal(event.payload.responsesAllowed,false);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,protect,pokemonIds:protect?['b0','b2']:[],requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body,'chosen');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?0:2);assert.equal(api.execute(r.game,'bob',body).duplicate,true);
 const statuses=r.game.state.lingeringStatuses.filter(s=>s.payload?.newTricks);assert.deepEqual(statuses.map(s=>s.targetPokemonId),protect?['b1','b3','b4','b5']:['b0','b1','b2','b3','b4','b5']);assert.ok(statuses.every(s=>s.payload.startsAfterGyms===(delayed?0:1)));
 const saved=JSON.parse(JSON.stringify(r.game)),undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.equal(saved.state.classStateByPlayerId.b.presence,2);assert.deepEqual(saved.state.lingeringStatuses,staged.state.lingeringStatuses);
});

test('New Tricks waits for current owners and offers Presence before applying Substitute',()=>{
 const g=production();g.state.players.push({id:'c',name:'c',siteUserId:'charlie',inventory:[]});g.state.pokemonRecords.find(p=>p.id==='b3').trainerId='c';g.state.classStateByPlayerId={};
 for(const id of ['b','c']){Object.assign(g.state.players.find(p=>p.id===id),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-'+id});g.state.classStateByPlayerId[id]={className:'Ace Trainer',instanceId:'ace-'+id,presence:2,presenceGymKey:'Kanto:G2'};}
 require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
 const staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.status==='open'),api=require('../class-presence-choice');assert.deepEqual(event.payload.presencePending.pokemonIds,['b0','b1','b2','b4','b5']);
 let r=api.execute(staged,'bob',{playerId:'b',activityId:event.id,protect:true,pokemonIds:['b1'],requestId:'b-presence',expectedVersion:staged.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.interactionEvents.find(e=>e.id===event.id).payload.presencePending.playerId,'c');assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.deepEqual(r.game.state.lingeringStatuses,staged.state.lingeringStatuses);
 r=api.execute(JSON.parse(JSON.stringify(r.game)),'charlie',{playerId:'c',activityId:event.id,protect:false,pokemonIds:[],requestId:'c-presence',expectedVersion:r.game.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,1);assert.equal(r.game.state.classStateByPlayerId.c.presence,2);assert.deepEqual(r.game.state.lingeringStatuses.filter(s=>s.payload?.newTricks).map(s=>s.targetPokemonId),['b2','b3','b4','b5']);
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d);assert.deepEqual(r.game.state.lingeringStatuses,staged.state.lingeringStatuses);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
});
test('Insurance Fraud follows exact New Tricks ownership at Gym entry',()=>{
  const initial=production();
  const scheduled=resolve(initial);
  assert.ok(!scheduled.state.moneyLedger?.some(row=>row.sourceType==='insurance-fraud'));
  const next=structuredClone(scheduled.state);
  next.gym=3;
  next.players.push({id:'c',perks:['Insurance Fraud'],balance:2000});
  next.players.find(p=>p.id==='b').perks=['Insurance Fraud'];
  const target=next.lingeringStatuses.find(s=>s.payload?.newTricks).targetPokemonId;
  for(const p of next.pokemonRecords)if(p.id===target)p.trainerId='c';else if(p.trainerId==='b')p.status='Released';
  const patch={},insurance=require('../insurance-fraud');
  insurance.activateScheduledEffects(scheduled.state,next,patch,'start');
  insurance.activateScheduledEffects(scheduled.state,next,patch,'retry');
  assert.deepEqual(patch.cash.map(row=>[row.playerId,row.amount,row.gym]),[['c',3000,3]]);
});
test('Insurance Fraud pays and reverses New Tricks at its Teleport return',()=>{
  let g=production();
  require('./rival-infamy-fixture')(g);
  Object.assign(g.state.players[1],{balance:2000,perks:['Insurance Fraud']});
  g=resolve(respond(g,'Teleport'));
  assert.equal(g.state.players[1].balance,2000);
  g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};
  require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
  g=JSON.parse(JSON.stringify(resolve(g,'return')));
  assert.deepEqual(g.state.classStateByPlayerId.a.infamy.credited,['b']);
  assert.equal(g.state.classStateByPlayerId.a.infamy.gymKey,'Kanto:G3');
  assert.equal(g.state.players[1].balance,5000);
  const undo=require('../referee-resolution-undo'),decision=g.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(g,decision),'');undo.reverse(g,decision);
  assert.equal(g.state.classStateByPlayerId.a.infamy?.credited.includes('b')||false,false);
  assert.equal(g.state.players[1].balance,2000);
});

test('New Tricks has no alternate target and respects a sole leader when claimed by a Youngster',()=>{
  const game=production(),state=game.state,event=state.interactionEvents[0];
  for(const player of state.players){
    Object.assign(player,{trainerClass:'Youngster',trainerClassInstanceId:player.id});
    (state.classStateByPlayerId||={})[player.id]={className:'Youngster',instanceId:player.id};
    player.seriesPerformance=[{label:state.series,sagaPoints:player.id==='b'?7:1}];
  }
  state.pokemonRecords.push({id:'bench',trainerId:'b',name:'Abra',status:'Active',rosterType:'Active'});
  assert.equal(require('../class-rookie-response').offer(game,event,'b'),undefined);
  assert.deepEqual(resolve(game).state.lingeringStatuses.filter(s=>s.payload?.newTricks),[]);
  state.players[0].seriesPerformance[0].sagaPoints=12;
  assert.deepEqual(resolve(game).state.lingeringStatuses.filter(s=>s.payload?.newTricks).map(s=>s.targetPokemonId).sort(),['b0','b1','b2','b3','b4','b5']);
});
