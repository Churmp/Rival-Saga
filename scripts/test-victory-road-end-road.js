'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-end-road'),history=require('../completed-battle-targets');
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
const roll={gateId:'roster',sliceId:'end-of-the-road',playerId:'a',series:'Kanto',gym:2};
function production(extraRival=false){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 if(extraRival){g.state.gymResults[0].placements.push({playerId:'c',rank:3});g.state.players.push({id:'c',name:'C',inventory:[]});g.state.pokemonRecords.push({id:'c0',name:'Abra',trainerId:'c',status:'Active',rosterType:'Active'});}
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(2),'roster'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',2),'end-of-the-road')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:[{pokemonId:'b0'},...(extraRival?[{pokemonId:'c0'}]:[])]},'now');assert.equal(r.ok,true,r.reason);return r.game;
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


test('production release preserves development and restoration metadata, reload and undo',()=>{
 const g=production();g.state.pokemonRecords.find(p=>p.id==='b0').effectBuffs=[{id:'buff',type:'levelBonus',amount:2}];const before=structuredClone(g),done=resolve(g),p=done.state.pokemonRecords.find(p=>p.id==='b0');
 assert.equal(p.status,'Released');assert.equal(p.trainerId,'b');assert.equal(p.releasedSeries,'Kanto');assert.equal(p.releasedGym,2);assert.equal(p.unrecoverable,undefined);assert.deepEqual(p.effectBuffs,before.state.pokemonRecords.find(p=>p.id==='b0').effectBuffs);
 const saved=JSON.parse(JSON.stringify(done)),d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);
});
test('Vulture can claim the exact End of the Road release and receives no offer after Immunity',()=>{
 const g=production();Object.assign(g.state.players.find(p=>p.id==='a'),{perks:['Vulture'],balance:2000});
 assert.ok(!resolve(respond(structuredClone(g),'Immunity')).state.interactionEvents.some(e=>e.sourceType==='vulture-choice'));
 const done=resolve(g),e=done.state.interactionEvents.find(e=>e.sourceType==='vulture-choice');assert.deepEqual(e.payload.releasedIds,['b0']);
 const result=require('../perk-vulture').execute(done,'alice',{playerId:'a',activityId:e.id,requestId:'claim-b0',command:'claim',pokemonId:'b0',expectedVersion:done.version},'now');
 assert.equal(result.ok,true,result.error);assert.equal(result.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'a');
});
test('Immunity protects the recipient',()=>{const done=resolve(respond(production(),'Immunity'));assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').status,'Active');});
test('Teleport delays selected release and returns without responses',()=>{
 let g=resolve(respond(production(),'Teleport'));assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').status,'Active');g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);g=resolve(g);assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').status,'Released');
});
for(const type of ['substitute','victory-road-insurance-policy','victory-road-guardian-angel'])test(type+' preserves protected recipient and undo restores use',()=>{
 const g=production();if(type==='substitute')require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});else g.state.lingeringStatuses.push({id:'protect',type,status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
 const original=structuredClone(g.state.lingeringStatuses),done=resolve(g);assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').status,'Active');require('../referee-resolution-undo').reverse(done,done.undoFoundation.decisions.at(-1));assert.deepEqual(done.state.lingeringStatuses,original);
});
test('one per legal rival, shortfalls and exact identity validation',()=>{
 const g=fixture();assert.deepEqual(reward.choices(g.state,'a',[{pokemonId:'b0'}]),[{pokemonId:'b0'}]);for(const choices of [[],[{pokemonId:'a0'}],[{pokemonId:'b0'},{pokemonId:'b1'}]])assert.throws(()=>reward.choices(g.state,'a',choices));g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>p.trainerId==='a');assert.deepEqual(reward.choices(g.state,'a',[]),[]);
});
test('protection does not prevent independent rivals releases',()=>{
 const g=fixture();g.state.players.push({id:'c',name:'C',pokemonIds:['c0']});g.state.pokemonRecords.push({id:'c0',name:'Abra',trainerId:'c',status:'Active',rosterType:'Active'});const selected=reward.choices(g.state,'a',[{pokemonId:'b0'},{pokemonId:'c0'}]);const out=reward.apply(g,{...roll,id:'reward',sliceAcceptedAt:'now'},selected,'now',{excludedPokemonIds:['b0']});assert.equal(out.state.pokemonRecords.find(p=>p.id==='b0').status,'Active');assert.equal(out.state.pokemonRecords.find(p=>p.id==='c0').status,'Released');assert.equal(g.state.pokemonRecords.find(p=>p.id==='c0').status,'Active');
});
test('Ceasefire excludes all releases',()=>{const g=fixture();g.state.modifierInstances=[{instanceId:'cease',modifierId:'ceasefire',gymKey:'Kanto:G2',status:'active',parameters:{}}];assert.equal(require('../token-control-effects').ceasefireActive(g.state),true);assert.deepEqual(reward.candidates(g.state,'a'),[]);});

test('released exact Pokémon can use normal paid Center restoration',()=>{
 const initial=production();Object.assign(initial.state.pokemonRecords.find(p=>p.id==='b0'),{name:'Rotom-Wash',currentSpecies:'Rotom-Wash'});let g=resolve(initial);g.state.gym=3;g.state.currentPhase='action';g.state.phaseState['Kanto:G3']={currentPhase:'action'};g.state.players.find(p=>p.id==='b').balance=20000;
 g.state.pokemonCenterSessions=[{id:'center',playerId:'b',series:'Kanto',gym:3,status:'active',centerCredit:0,actionVisitId:'visit',services:[]}];
 const gym=require('../provisional-declaration-runtime').actionGymState(g.state,{create:true});gym.turnOrderPlayerIds=['b'];gym.actionOperations=[{id:'op',status:'resolving',playerId:'b',linkedFeatureSessionId:'center'}];gym.activeActionOperationId='op';
 const r=require('../pokemon-center-commands').execute(g,'bob',{command:'restore',playerId:'b',pokemonId:'b0',requestId:'restore-road',expectedVersion:g.version},'restore');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').status,'Active');assert.ok(r.game.state.players.find(p=>p.id==='b').balance<20000);
});
test('settled command retries do not release twice and unauthorized claim fails',()=>{
 const g=passAll(production()),e=g.state.interactionEvents.find(e=>e.status==='open'),c={activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version,requestId:'once'};
 const cmd=require('../referee-resolution-command'),first=cmd.apply(g,c,'now');assert.equal(first.ok,true,first.error);const again=cmd.apply(first.game,c,'now');assert.equal(again.ok,true,again.error);assert.deepEqual(again.game.state.pokemonRecords,first.game.state.pokemonRecords);assert.equal(again.game.state.pokemonLog.length,first.game.state.pokemonLog.length);
 const denied=require('../victory-road-rewards').execute(g,'stranger',{command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,requestId:'unauthorized',expectedVersion:g.version,choices:[{pokemonId:'b1'}]},'now');assert.equal(denied.ok,false);
});
test('Smokescreen supports one-target shortfall but rejects a group reward',()=>{
 const g=production(),e=g.state.interactionEvents[0],response={playerId:'b',respondingToPromptId:'event:'+e.id,smokescreenWheelResultPlayerId:'b'},smoke=require('../referee-smokescreen');
 assert.equal(smoke.plan(g,e,response,'',true).keptOriginalTarget,true);
 e.payload.rewardCommitment.choices.push({pokemonId:'b1'});assert.throws(()=>smoke.validate(g.state,e,response),/exactly one target/);
});

for(const delayed of [false,true])test('Best Friend blocks end-road '+(delayed?'delayed return':'initial resolution')+' with reload and undo',()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'b0'}};
 if(delayed)require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 const before=structuredClone(g.state.pokemonRecords),r=JSON.parse(JSON.stringify(resolve(g)));assert.deepEqual(r.state.pokemonRecords.find(p=>p.id==='b0'),before.find(p=>p.id==='b0'));
 assert.equal(r.state.pokemonRecords.find(p=>p.id==='b0').status,'Active');
 const d=r.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(r,d),'');undo.reverse(r,d);assert.deepEqual(r.state.pokemonRecords,before);
});

test('Insurance Fraud settles actual roster losses for end-road and restores eligibility on undo',()=>{
 const before=production();for(const p of before.state.players){p.perks=['Insurance Fraud'];p.balance=200;}
 require('./rival-infamy-fixture')(before);
 const pending=resolve(before);
 const done=pending;
 const recipients=before.state.players.filter(p=>p.id!=='a'&&before.state.pokemonRecords.some(old=>old.trainerId===p.id&&
   done.state.pokemonRecords.some(now=>now.id===old.id&&(now.trainerId!==old.trainerId||now.status==='Released')))).map(p=>p.id);
 assert.deepEqual((done.state.moneyLedger||[]).filter(r=>r.sourceType==='insurance-fraud').map(r=>r.playerId).sort(),recipients.sort());
 assert.deepEqual([...done.state.classStateByPlayerId.a.infamy.credited].sort(),recipients);
 for(const p of done.state.players)assert.equal(p.balance,recipients.includes(p.id)?3200:200);
 const saved=JSON.parse(JSON.stringify(done)),d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
 assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
 assert.ok(saved.state.players.every(p=>p.balance===200));assert.ok(!(saved.state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));
});

for(const delayed of [false,true])for(const protect of [false,true])test('Presence end-road owner choice, delayed return, retry and source undo '+delayed+' '+protect,()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const before=structuredClone(g),staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.status==='open');assert.deepEqual(g,before);assert.ok(event.payload.presencePending);assert.equal(staged.state.classStateByPlayerId.b.presence,2);if(delayed)assert.equal(event.payload.responsesAllowed,false);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,protect,pokemonIds:protect?['b0']:[],requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body,'chosen');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(api.execute(r.game,'bob',body).duplicate,true);
 assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').status,protect?'Active':'Released');
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.deepEqual(r.game.state.pokemonRecords,staged.state.pokemonRecords);
});

test('Presence end-road excludes only the protected rival and preserves other reward targets',()=>{
 const g=production(true);Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
 const staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.status==='open'),r=require('../class-presence-choice').execute(staged,'bob',{playerId:'b',activityId:event.id,protect:true,pokemonIds:['b0'],requestId:'protect',expectedVersion:staged.version});assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').status,'Active');assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='c0').status,'Released');
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.deepEqual(r.game.state.pokemonRecords,staged.state.pokemonRecords);
});
test('Rookie Interference replaces only one rival contribution to End of the Road and preserves the committed roll',()=>{
 let game=production(true),s=game.state,e=s.interactionEvents[0];
 Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId={...s.classStateByPlayerId,b:{className:'Youngster',instanceId:'young'}};
 for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='a'?9:0}];
 const pr=require('../referee-priority'),rookie=require('../class-rookie-response');
 while(!rookie.offer(game,e,'b')){
   const step=pr.currentInteractionPromptStep(e),id=pr.ensureInteractionPromptPriority(e,step,s).currentPriorityPlayerId;
   assert.ok(id&&id!=='b');const passed=require('../referee-pass-command').apply(game,{activityId:e.id,promptId:step.id,playerId:id,expectedVersion:game.version,requestId:'pass-'+game.version});
   assert.ok(passed.ok,passed.error);game=passed.game;s=game.state;e=s.interactionEvents[0];
 }
 const sent=require('../referee-response-command').apply(game,{activityId:e.id,promptId:'event:'+e.id,playerId:'b',classAbility:'rookie-interference',originalId:'b0',replacementId:'b1',requestId:'rookie',expectedVersion:game.version});
 assert.ok(sent.ok,sent.error);let ready=passAll(sent.game);
 const redirected=require('../referee-response-resolution').apply(ready,{activityId:e.id,promptId:sent.response.promptStepId,playerId:'b',requestId:'redirect',expectedVersion:ready.version});
 assert.ok(redirected.ok,redirected.error);const result=resolve(JSON.parse(JSON.stringify(redirected.game)));
 for(const [id,status] of [['b0','Active'],['b1','Released'],['c0','Released']])assert.equal(result.state.pokemonRecords.find(p=>p.id===id).status,status);
});
