'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-forced-trade'),history=require('../completed-battle-targets');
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
const roll={gateId:'roster',sliceId:'forced-trade',playerId:'a',series:'Kanto',gym:2};
function production(thirdOwner=false){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 if(thirdOwner){
  g.state.players.push({id:'c',name:'Charlie',siteUserId:'charlie',inventory:[]});
  g.state.gymResults[0].placements.push({playerId:'c',rank:3});
  g.state.pokemonRecords.find(p=>p.id==='b1').trainerId='c';
 }
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(2),'roster'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',2),'forced-trade')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:[{pokemonId:'a0'},{pokemonId:'b0'}]},'now');assert.equal(r.ok,true,r.reason);return r.game;
}
function resolve(g,suffix=""){g=passAll(g);const e=g.state.interactionEvents.find(e=>e.status==='open');const r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version,requestId:'resolve-'+e.id+suffix},'now');assert.equal(r.ok,true,r.error);return r.game;}
test('Youngster Forced Trade leaves both Pokémon and the sole leader’s Substitute intact',()=>{
 const g=production(),s=g.state;
 Object.assign(s.players[0],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId={a:{className:'Youngster',instanceId:'young'}};
 for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='b'?5:1}];
 require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
 const done=resolve(g);
 assert.deepEqual(done.state.pokemonRecords,s.pokemonRecords);
 assert.deepEqual(done.state.lingeringStatuses,s.lingeringStatuses);
});

for(const mode of ['exchange','substitute','owner-change','new-owner'])test('Rookie Forced Trade keeps the brought pair atomic through '+mode,()=>{
 const game=production(mode==='new-owner');
 game.state.pokemonRecords.push({id:'bench',trainerId:'b',name:'Pichu',status:'Active',rosterType:'Active'});
 if(mode==='substitute')require('../token-control-effects').resolveSubstitutePlacement(game.state,{targetPokemonId:'b1'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
 const saved=require('./rookie-reward-fixture')(game,'b0','b1',['bench','a1','b0']);
 const hostile=require('../victory-road-hostile-response');
 const pair=[{pokemonId:'a0',ownerId:'a'},{pokemonId:'b1',ownerId:mode==='new-owner'?'c':'b'}];
 assert.deepEqual(hostile.targetChoices(saved,saved.state.interactionEvents[0]),pair);
 if(mode==='owner-change'){
  saved.state.players.push({id:'c',name:'Charlie',inventory:[]});
  saved.state.pokemonRecords.find(p=>p.id==='b1').trainerId='c';
 }
 if(mode==='new-owner'){
  const event=saved.state.interactionEvents[0],priority=require('../referee-priority');
  assert.equal(priority.ensureInteractionPromptPriority(event,priority.currentInteractionPromptStep(event),saved.state).complete,true);
 }
 const done=resolve(saved);
 const owner=id=>done.state.pokemonRecords.find(p=>p.id===id).trainerId;
 assert.equal(owner('b0'),'b');
 assert.equal(owner('a0'),mode==='new-owner'?'c':mode==='exchange'?'b':'a');
 assert.equal(owner('b1'),mode==='owner-change'?'c':mode==='substitute'?'b':'a');
 const undo=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,d),'');undo.reverse(done,d);
 assert.deepEqual(done.state.pokemonRecords,saved.state.pokemonRecords);
 assert.deepEqual(done.state.lingeringStatuses,saved.state.lingeringStatuses);
});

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

test('A successful rival Forced Trade removes the linked arrival and retains the other half until ordered undo',()=>{
 const g=production(),s=g.state;
 s.players[1].perks=['Call Of The Goated'];
 s.perkSystem={assignments:[{id:'linked',playerId:'b',status:'active',perkId:'call-of-the-goated',linkedPokemonId:'b0'}]};
 const done=JSON.parse(JSON.stringify(resolve(g)));
 assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').status,'Removed');
 assert.equal(done.state.pokemonRecords.find(p=>p.id==='a0').trainerId,'b');
 assert.equal(done.state.perkSystem.assignments[0].status,'removed');
 const undo=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,d),'');undo.reverse(done,d);
 assert.deepEqual(done.state.perkSystem,s.perkSystem);
 assert.deepEqual(done.state.pokemonRecords,s.pokemonRecords);
});
test('atomic exact transfer, development, ownership lists, retry and persisted undo',()=>{
 const g=production();g.state.pokemonRecords[0].effectBuffs=[{id:'level',type:'levelBonus',amount:2,status:'active'}];const before=structuredClone(g),done=resolve(g);assert.equal(g.state.pokemonRecords[0].trainerId,'a');assert.equal(done.state.pokemonRecords.find(p=>p.id==='a0').trainerId,'b');assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'a');assert.deepEqual(done.state.pokemonRecords[0].effectBuffs,before.state.pokemonRecords[0].effectBuffs);const saved=JSON.parse(JSON.stringify(done)),undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);
});
test('personal Immunity prevents the entire exchange without moving the other side',()=>{const done=resolve(respond(production(),'Immunity'));assert.equal(done.state.pokemonRecords.find(p=>p.id==='a0').trainerId,'a');assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');});
test('Teleport delays both exact selections and returns without a response window',()=>{
 let g=resolve(respond(production(),'Teleport'));assert.equal(g.state.pokemonRecords.find(p=>p.id==='a0').trainerId,'a');assert.equal(g.state.delayedEffects[0].tradeSelections.length,2);g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);g=resolve(g);assert.equal(g.state.pokemonRecords.find(p=>p.id==='a0').trainerId,'b');assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'a');
});

for(const type of ['substitute','victory-road-insurance-policy','victory-road-guardian-angel'])test(type+' prevents both transfers and undo restores protection',()=>{
 const g=production();if(type==='substitute')require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});else g.state.lingeringStatuses.push({id:'protect',type,status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
 const original=structuredClone(g.state.lingeringStatuses),done=resolve(g);assert.equal(done.state.pokemonRecords.find(p=>p.id==='a0').trainerId,'a');assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');const d=done.undoFoundation.decisions.at(-1);require('../referee-resolution-undo').reverse(done,d);assert.deepEqual(done.state.lingeringStatuses,original);
});
test('delayed transfer fails atomically when an original selection leaves its owner',()=>{
 let g=resolve(respond(production(),'Teleport'));g.state.pokemonRecords.find(p=>p.id==='b0').status='Released';g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');g=resolve(g);assert.equal(g.state.pokemonRecords.find(p=>p.id==='a0').trainerId,'a');assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');
});
test('same-owner, non-brought and ambiguous targets are rejected; shortfalls cannot create a half trade',()=>{
 const g=fixture();assert.throws(()=>reward.choices(g,roll,[{pokemonId:'a0'},{pokemonId:'a1'}]));assert.throws(()=>reward.choices(g,roll,[{pokemonId:'a0'}]));g.state.pokemonRecords.push({id:'extra',name:'Abra',status:'Active',rosterType:'Active',trainerId:'b'});assert.throws(()=>reward.choices(g,roll,[{pokemonId:'a0'},{pokemonId:'extra'}]));g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>p.trainerId==='a');assert.deepEqual(reward.choices(g,roll,[]),[]);
});

test('attached development follows its exact Pokémon without exposing private draft sets',()=>{
 const g=production();g.state.players[0].moveAccessGrants=[{id:'grant',pokemonRecordId:'a0',moves:['Surf'],duration:'permanent'}];g.state.teambuilder={buildsByPlayerId:{a:[{id:'build',series:'Kanto',gym:2,slots:[{pokemonRecordId:'a0',moves:['Secret Move']}]}]}};const done=resolve(g);assert.equal(g.state.players[0].moveAccessGrants.length,1);assert.equal(done.state.players[0].moveAccessGrants.length,0);assert.ok(done.state.pokemonRecords.find(p=>p.id==='a0').effectBuffs.some(b=>b.transferredFromGrantId==='grant'));assert.equal(done.state.teambuilder.buildsByPlayerId.a[0].slots[0].pokemonRecordId,'');assert.equal(done.state.teambuilder.buildsByPlayerId.b,undefined);
});
test('forged source commitments and ambiguous exact targets are rejected',()=>{
 const g=production(),event=g.state.interactionEvents[0],forged=structuredClone(g.state);forged.pokemonRecords.find(p=>p.id==='a0').trainerId='b';assert.ok(require('../referee-save-guard').snapshotConflict(g,{...forged,interactionEvents:forged.interactionEvents.map(e=>({...e,payload:{...e.payload,rewardCommitment:{...e.payload.rewardCommitment,choices:[]}}}))}));
 const bad=fixture();bad.state.pokemonRecords.push(structuredClone(bad.state.pokemonRecords[0]));assert.throws(()=>reward.choices(bad,roll,[{pokemonId:'a0'},{pokemonId:'b0'}]));
});

for(const delayed of [false,true])test('Best Friend blocks forced-trade '+(delayed?'delayed return':'initial resolution')+' with reload and undo',()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'b0'}};
 if(delayed)require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 const before=structuredClone(g.state.pokemonRecords),r=JSON.parse(JSON.stringify(resolve(g)));assert.deepEqual(r.state.pokemonRecords.find(p=>p.id==='b0'),before.find(p=>p.id==='b0'));
 assert.equal(r.state.pokemonRecords.find(p=>p.id==='a0').trainerId,'a');
 const d=r.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(r,d),'');undo.reverse(r,d);assert.deepEqual(r.state.pokemonRecords,before);
});

test('Insurance Fraud follows the original owner through an applied or protected forced-trade transfer',()=>{
 for(const protectedOwner of [false,true]){
   const g=production();
   require('./rival-infamy-fixture')(g);
   for(const p of g.state.players){p.balance=100;p.perks=['Insurance Fraud'];}
   const ready=protectedOwner?respond(g,'Immunity'):g,done=resolve(ready);
   const expected=protectedOwner?[]:['b'];
   assert.deepEqual(done.state.classStateByPlayerId.a.infamy?.credited||[],expected);
   const awards=(done.state.moneyLedger||[]).filter(r=>r.sourceType==='insurance-fraud');
   assert.deepEqual(awards.map(r=>r.playerId).sort(),expected);
   for(const p of done.state.players)assert.equal(p.balance,expected.includes(p.id)?3100:100);
   const saved=JSON.parse(JSON.stringify(done)),d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
   assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
   assert.equal(saved.state.classStateByPlayerId.a.infamy,undefined);
   assert.ok(saved.state.players.every(p=>p.balance===100));assert.ok(!(saved.state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));
 }
});

for(const delayed of [false,true])for(const protect of [false,true])test('Presence prevents the entire Forced Trade with owner authorization, reload, retry and undo '+delayed+' '+protect,()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const before=structuredClone(g),staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.status==='open');assert.deepEqual(g,before);assert.ok(event.payload.presencePending);assert.deepEqual(staged.state.pokemonRecords,g.state.pokemonRecords);assert.equal(staged.state.classStateByPlayerId.b.presence,2);if(delayed)assert.equal(event.payload.responsesAllowed,false);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,protect,pokemonIds:protect?['b0']:[],requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body,'chosen');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(api.execute(r.game,'bob',body).duplicate,true);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,protect?'b':'a');assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='a0').trainerId,protect?'a':'b');
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.deepEqual(r.game.state.pokemonRecords,staged.state.pokemonRecords);
});

test('Forced Trade asks only until one opposing owner protects the exchange',()=>{
 for(const firstProtects of [false,true]){
  const g=fixture();g.state.players.push({id:'c',name:'c',inventory:[]});g.state.classStateByPlayerId={};
  for(const id of ['a','b']){Object.assign(g.state.players.find(p=>p.id===id),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-'+id});g.state.classStateByPlayerId[id]={className:'Ace Trainer',instanceId:'ace-'+id,presence:2,presenceGymKey:'Kanto:G2'};}
  const source={...roll,id:'exchange',playerId:'c',sliceAcceptedAt:'now'},selected=[{pokemonId:'a0',ownerId:'a'},{pokemonId:'b0',ownerId:'b'}],before=structuredClone(g);
  const first=reward.apply(g,source,selected,'now');assert.equal(first.pending.playerId,'a');
  const choices={a:{target:first.pending,protect:firstProtects,pokemonIds:firstProtects?['a0']:[]}};
  let result=reward.apply(g,source,selected,'now',{presenceChoices:choices});
  if(!firstProtects){assert.equal(result.pending.playerId,'b');choices.b={target:result.pending,protect:true,pokemonIds:['b0']};result=reward.apply(g,source,selected,'now',{presenceChoices:choices});}
  assert.equal(result.pending,undefined);assert.deepEqual(result.state.pokemonRecords,g.state.pokemonRecords);assert.equal(result.state.classStateByPlayerId.a.presence,firstProtects?1:2);assert.equal(result.state.classStateByPlayerId.b.presence,firstProtects?2:1);assert.deepEqual(g,before);
 }
});
