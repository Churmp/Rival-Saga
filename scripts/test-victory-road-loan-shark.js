'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-loan-shark'),history=require('../completed-battle-targets');
function fixture(){
 const players=['a','b','c'].map(id=>({id,name:id,siteUserId:id==='a'?'alice':id==='b'?'bob':'charlie',inventory:[]}));
 const pokemonRecords=players.flatMap(p=>Array.from({length:6},(_,i)=>({id:p.id+i,name:'Abra',trainerId:p.id,status:'Active',rosterType:'Active'})));
 const state={series:'Kanto',gym:2,currentPhase:'battle-results',seriesOrder:['Kanto','Johto'],players,pokemonRecords,lingeringStatuses:[],log:[],gymResults:[{id:'payout',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:3},{playerId:'b',rank:1},{playerId:'c',rank:2}]}],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},
  battleTeams:{'Kanto:G2':Object.fromEntries(players.map(p=>[p.id,{lockedSlots:pokemonRecords.filter(r=>r.trainerId===p.id).map(r=>({pokemonRecordId:r.id}))}]))},
  battleRecords:[{id:'result',series:'Kanto',gym:2,player1Id:'a',player2Id:'b',winnerId:'a',
   player1Pokemon:pokemonRecords.filter(p=>p.trainerId==='a').map(p=>({pokemonId:p.id})),
   player2Pokemon:pokemonRecords.filter(p=>p.trainerId==='b').map(p=>({pokemonId:p.id}))}]};
 return {version:1,members:[{userId:'host',role:'owner'}],state,battlePreparationReceipts:[{gymId:'Kanto:G2',requestId:'preview',broughtPokemonByPlayer:history.capturePreview(state,'Kanto:G2')}]};
}
const roll={gateId:'roster',sliceId:'loan-shark',playerId:'a',series:'Kanto',gym:2};
function production(){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(3),'roster'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'loan-shark')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:[{pokemonId:'b0'},{pokemonId:'c0'}]},'now');assert.equal(r.ok,true,r.reason);return r.game;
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



test('production transfers exact identities, preserves development/private sets, reload and undo',()=>{
 const g=production();g.state.pokemonRecords.find(p=>p.id==='b0').effectBuffs=[{id:'buff',type:'levelBonus',amount:2}];g.state.players.find(p=>p.id==='b').moveAccessGrants=[{id:'grant',pokemonRecordId:'b0',moves:['Surf'],duration:'permanent'}];g.state.teambuilder={buildsByPlayerId:{b:[{id:'build',series:'Kanto',gym:2,slots:[{pokemonRecordId:'b0',moves:['Secret Move']}]}]}};
 const before=structuredClone(g),done=resolve(g);
 for(const id of ['b0','c0']){const p=done.state.pokemonRecords.find(p=>p.id===id);assert.equal(p.trainerId,'a');assert.equal(p.status,'Active');assert.ok(done.state.players[0].pokemonIds.includes(id));}
 const p=done.state.pokemonRecords.find(p=>p.id==='b0');assert.ok(p.effectBuffs.some(b=>b.id==='buff'));assert.ok(p.effectBuffs.some(b=>b.transferredFromGrantId==='grant'));assert.equal(done.state.players.find(p=>p.id==='b').moveAccessGrants.length,0);assert.notEqual(done.state.teambuilder.buildsByPlayerId.b[0].slots[0].pokemonRecordId,'b0');assert.equal(done.state.teambuilder.buildsByPlayerId.a,undefined);
 assert.deepEqual(g,before);const saved=JSON.parse(JSON.stringify(done)),d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(saved.state.teambuilder,before.state.teambuilder);
});
test('Immunity protects only its owner; the other theft resolves',()=>{const done=resolve(respond(production(),'Immunity'));assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(done.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');});
test('Teleport delays only its exact theft and returns without responses',()=>{
 let g=resolve(respond(production(),'Teleport'));assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(g.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);g=resolve(g);assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'a');
});
for(const type of ['substitute','victory-road-insurance-policy','victory-road-guardian-angel'])test(type+' preserves one target without canceling the other, with undo',()=>{
 const g=production();if(type==='substitute')require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});else g.state.lingeringStatuses.push({id:'protect',type,status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
 const original=structuredClone(g.state.lingeringStatuses),done=resolve(g);assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(done.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');require('../referee-resolution-undo').reverse(done,done.undoFoundation.decisions.at(-1));assert.deepEqual(done.state.lingeringStatuses,original);
});
test('two different rivals, exact identity, self exclusion and shortfalls',()=>{
 const g=fixture();assert.equal(reward.choices(g.state,'a',[{pokemonId:'b0'},{pokemonId:'c0'}]).length,2);
 for(const choices of [[],[{pokemonId:'a0'},{pokemonId:'b0'}],[{pokemonId:'b0'},{pokemonId:'b1'}],[{pokemonId:'b0'}]])assert.throws(()=>reward.choices(g.state,'a',choices));
 g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>p.trainerId!=='c');assert.deepEqual(reward.choices(g.state,'a',[{pokemonId:'b0'}]),[{pokemonId:'b0'}]);g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>p.trainerId==='a');assert.deepEqual(reward.choices(g.state,'a',[]),[]);
});
test('Ceasefire prevents theft; duplicate identities and rentals cannot be selected',()=>{
 const g=fixture();g.state.pokemonRecords.push({...g.state.pokemonRecords.find(p=>p.id==='b0')});g.state.pokemonRecords.find(p=>p.id==='b1').rental=true;assert.ok(!reward.candidates(g.state,'a').some(p=>['b0','b1'].includes(p.pokemonId)));
 g.state.modifierInstances=[{instanceId:'cease',modifierId:'ceasefire',gymKey:'Kanto:G2',status:'active',parameters:{}}];assert.deepEqual(reward.candidates(g.state,'a'),[]);
});
test('retry does not transfer twice and unauthorized claims fail',()=>{
 const g=passAll(production()),e=g.state.interactionEvents.find(e=>e.status==='open'),c={activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version,requestId:'once'},cmd=require('../referee-resolution-command'),first=cmd.apply(g,c,'now');assert.equal(first.ok,true,first.error);const again=cmd.apply(first.game,c,'now');assert.equal(again.ok,true,again.error);assert.deepEqual(again.game.state.pokemonRecords,first.game.state.pokemonRecords);assert.equal(again.game.state.effectOperations.length,first.game.state.effectOperations.length);
 const denied=require('../victory-road-rewards').execute(g,'stranger',{command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,requestId:'unauthorized',expectedVersion:g.version,choices:[{pokemonId:'b1'},{pokemonId:'c1'}]},'now');assert.equal(denied.ok,false);
});
test('Smokescreen rejects multi-target reward and supports single-target shortfall',()=>{
 const g=production(),e=g.state.interactionEvents[0],response={playerId:'b',respondingToPromptId:'event:'+e.id,smokescreenWheelResultPlayerId:'b'},smoke=require('../referee-smokescreen');assert.throws(()=>smoke.validate(g.state,e,response),/exactly one target/);
 const single=structuredClone(e);single.payload.rewardCommitment.choices=[{pokemonId:'b0'}];single.payload.targetPokemonIds=['b0'];single.payload.targetPokemonId='b0';assert.equal(smoke.plan(g,single,response,'',true).keptOriginalTarget,true);
});
test('stale removed target is skipped without replacement or duplicate grants',()=>{
 const g=production();g.state.pokemonRecords.find(p=>p.id==='b0').status='Released';const done=resolve(g);assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(done.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');assert.equal(done.state.pokemonRecords.length,g.state.pokemonRecords.length);
});

test('Sticky Hold blocks theft without spending Insurance or Guardian',()=>{
 const g=production();g.state.players.find(p=>p.id==='b').perks=['Sticky Hold'];g.state.lingeringStatuses.push({id:'insurance',type:'victory-road-insurance-policy',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}},{id:'guardian',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
 const statuses=structuredClone(g.state.lingeringStatuses),done=resolve(g);assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(done.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');assert.deepEqual(done.state.lingeringStatuses,statuses);
});
test('later changes block undo and unauthorized snapshot ownership edits are rejected',()=>{
 const done=resolve(production()),decision=done.undoFoundation.decisions.at(-1);const forged=structuredClone(done.state);forged.pokemonRecords.find(p=>p.id==='b0').trainerId='b';assert.ok(require('../referee-save-guard').snapshotConflict(done,forged));done.state.pokemonRecords.find(p=>p.id==='b0').name='Kadabra';assert.ok(require('../referee-resolution-undo').reason(done,decision));
});

function pay(g,gym,series=g.state.series){
 g=structuredClone(g);g.state.series=series;g.state.gym=gym;g.state.currentPhase='battle-results';g.state.phaseState[series+':G'+gym]={currentPhase:'battle-results'};
 g.state.players.forEach(p=>{p.balance??=10000;p.sagaPoints??=0;p.badgePoints??=0;p.momentum??=0;});
 for(let i=0;i<g.state.players.length;i++)for(let j=i+1;j<g.state.players.length;j++)g.state.battleRecords.push({id:series+gym+i+j,series,gym,player1Id:g.state.players[i].id,player2Id:g.state.players[j].id,winnerId:g.state.players[j].id,player1Differential:-2,player2Differential:2});
 const c={command:'pay',gymKey:series+':G'+gym,expectedVersion:g.version,requestId:'pay-'+series+gym},r=require('../gym-payment-commands').execute(g,'host',c,'paid');assert.equal(r.ok,true,r.reason);return {game:r.game,command:c};
}
test('authoritative results count benched loans once and return after the second covered Gym; payment correction reverses return',()=>{
 let g=resolve(production());assert.equal(g.state.rosterLoans.length,2);assert.equal(g.state.rosterLoans[0].completedGymCount,0);
 g.state.gym=3;g.state.currentPhase='team-building';assert.equal(require('../roster-loans').settle(g.state,'opening').state.rosterLoans[0].completedGymCount,0);
 g=pay(g,3).game;assert.equal(g.state.rosterLoans[0].completedGymCount,1);assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'a');
 g.state.pokemonRecords.find(p=>p.id==='b0').name='Kadabra';const second=pay(g,4);g=JSON.parse(JSON.stringify(second.game));assert.equal(g.state.rosterLoans[0].status,'completed');assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').name,'Kadabra');
 const retry=require('../gym-payment-commands').execute(g,'host',second.command,'retry');assert.equal(retry.ok,true);assert.equal(retry.duplicate,true);assert.equal(retry.game.state.pokemonLog.filter(r=>r.action==='Loan Shark return').length,2);
 const payment=g.gymPayments.payments.at(-1),undo=require('../gym-payment-commands').execute(g,'host',{command:'undo',paymentId:payment.id,gymKey:'Kanto:G4',expectedVersion:g.version,requestId:'undo-payment'},'undo');assert.equal(undo.ok,true,undo.reason);assert.equal(undo.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'a');assert.equal(undo.game.state.rosterLoans[0].completedGymCount,1);
});
test('normal steal to a third party preserves lender and returns transformed developed Pokémon',()=>{
 const g=resolve(production()),e=require('../token-control-effects');const result=e.resolveStealPokemon(g.state,{actorPlayerId:'c',targetPokemonId:'b0',effectTags:['Steal'],sourceEffectId:'later-steal'},{series:'Kanto',gym:3});assert.equal(result.result,'resolved');
 const p=g.state.pokemonRecords.find(p=>p.id==='b0');p.currentSpecies='Ralts';p.effectBuffs=[{id:'new',duration:'permanent',type:'levelBonus',amount:3}];p.nerfs=['Curse'];g.state.gymResults.push({key:'Kanto:G3',finalizedAt:'now'},{key:'Kanto:G4',finalizedAt:'now'});const out=require('../roster-loans').settle(g.state,'return').state;
 assert.equal(out.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(out.pokemonRecords.find(p=>p.id==='b0').currentSpecies,'Ralts');assert.deepEqual(out.pokemonRecords.find(p=>p.id==='b0').effectBuffs,p.effectBuffs);assert.deepEqual(out.pokemonRecords.find(p=>p.id==='b0').nerfs,['Curse']);assert.equal(out.rosterLoans[0].originalLenderId,'b');
});
test('released and unrecoverable loans end without recreation or free restoration',()=>{
 for(const unrecoverable of [false,true]){let g=resolve(production());const p=g.state.pokemonRecords.find(p=>p.id==='b0');require('../token-control-effects').releaseExactRosterInstance(g.state,p.id,{reason:'legal release'});p.unrecoverable=unrecoverable;g.state.gymResults.push({key:'Kanto:G3',finalizedAt:'now'},{key:'Kanto:G4',finalizedAt:'now'});g.state=require('../roster-loans').settle(g.state,'return').state;assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').status,'Released');assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').unrecoverable,unrecoverable);assert.equal(g.state.rosterLoans[0].returnResult,'unavailable');assert.equal(g.state.pokemonRecords.length,18);}
});
test('loan provenance cannot be removed by browser saves',()=>{const g=resolve(production()),s=structuredClone(g.state);s.rosterLoans[0].originalLenderId='a';assert.ok(require('../referee-save-guard').snapshotConflict(g,s));});

for(const awardGym of [8,9])test('actual Series finalizer preserves loan from Gym '+awardGym+' outside Legacy choices and returns in new Series',()=>{
 const g=require('./series-transition-fixture')();g.state.players.push({id:'b',name:'Lender',inventory:[]});g.state.seriesCarryoverChoices.Kanto.b={pokemonIds:[]};g.victoryRoad.rolls.push({series:'Kanto',gym:9,playerId:'b',resultId:'r9',stage:'completed'});
 g.state.pokemonRecords.push({id:'borrowed',name:'Garchomp',currentSpecies:'Garchomp',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{id:'permanent-loan',duration:'permanent',amount:2}]});
 g.state.rosterLoans=[{id:'loan-series',pokemonId:'borrowed',originalLenderId:'b',initialBorrowerId:'a',sourceRewardId:'source',awardSeries:'Kanto',awardGym,status:'active',completedGymKeys:awardGym===8?['Kanto:G9']:[],completedGymCount:awardGym===8?1:0}];
 Object.assign(g.state.gymResults[0],{key:'Kanto:G9',finalizedAt:'now'});
 assert.ok(!require('../series-transition-roster').candidates(g.state,'a').some(p=>p.id==='borrowed'));
 const r=require('../series-transition-commands').execute(g,'host',{command:'finalize-series',nextSeries:'Johto',requestId:'finalize',expectedVersion:1},'next');assert.equal(r.ok,true,r.error);let s=JSON.parse(JSON.stringify(r.game.state));const p=s.pokemonRecords.find(p=>p.id==='borrowed');assert.equal(p.status,'Active');assert.equal(p.rosterType,'Active');assert.equal(p.trainerId,'a');assert.equal(s.pokemonRecords.filter(p=>p.id==='borrowed').length,1);assert.ok(!Object.values(s.seriesRosterTransitions.Kanto.boxes).flat().includes('borrowed'));assert.equal(s.rosterLoans[0].completedGymCount,awardGym===8?1:0);
 s.gymResults.push({series:'Johto',gym:1,finalizedAt:'now'});s=require('../roster-loans').settle(s,'first').state;assert.equal(s.pokemonRecords.find(p=>p.id==='borrowed').trainerId,awardGym===8?'b':'a');
 if(awardGym===9){s.gym=2;s.gymResults.push({series:'Johto',gym:2,finalizedAt:'now'});s=require('../roster-loans').settle(s,'second').state;assert.equal(s.pokemonRecords.find(p=>p.id==='borrowed').trainerId,'b');}
 assert.equal(s.pokemonRecords.find(p=>p.id==='borrowed').currentSpecies,'Garchomp');assert.equal(s.rosterLoans[0].status,'completed');
});
test('voluntary and forced trades keep the loan obligation on the exact identity',()=>{
 let g=resolve(production());g.state.currentPhase='action';g.state.phaseState['Kanto:G2']={currentPhase:'action'};g.state.players.forEach(p=>p.balance=10000);
 const cmd=require('../transaction-commands'),offer=cmd.execute(g,'alice',{command:'offer',playerId:'a',requestId:'loan-offer',expectedVersion:g.version,draft:{fromPlayerId:'a',toPlayerId:'c',moneyAmount:0,pokemon:[{pokemonRecordId:'b0'}],items:[],tokens:[],tms:[]}},'offer');assert.equal(offer.ok,true,offer.error);
 const accept=cmd.execute(offer.game,'charlie',{command:'accept',playerId:'c',transactionId:offer.outcome.transactionId,requestId:'loan-accept',expectedVersion:offer.game.version},'accept');assert.equal(accept.ok,true,accept.error);g=accept.game;assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'c');assert.equal(g.state.rosterLoans[0].originalLenderId,'b');
 const swapped=require('../victory-road-forced-trade').apply(g,{gateId:'roster',sliceId:'forced-trade',sliceAcceptedAt:'now',playerId:'a',id:'forced'},[{pokemonId:'b0',ownerId:'c'},{pokemonId:'b1',ownerId:'b'}],'swap');g.state=swapped.state;assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(g.state.rosterLoans[0].status,'active');
});
test('Graveyard rejects an active loan for its later holder atomically; eligibility returns after expiration',()=>{
 let g=resolve(production());require('../token-control-effects').resolveStealPokemon(g.state,{actorPlayerId:'c',targetPokemonId:'b0',effectTags:['Steal']},{series:'Kanto',gym:3});Object.assign(g.state.pokemonRecords.find(p=>p.id==='b0'),{name:'Rotom-Wash',currentSpecies:'Rotom-Wash'});g.state.gym=3;g.state.currentPhase='action';g.state.phaseState['Kanto:G3']={currentPhase:'action'};g.state.actionServiceSessions=[];
 const timing=require('../provisional-declaration-runtime'),cmd=require('../graveyard-commands');timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['c'];timing.reserveDestination(g.state,{playerId:'c',locationId:'graveyard',serviceId:'graveyard-visit',actionNumber:1,requestId:'reserve'},'now');
 let r=cmd.execute(g,'charlie',{command:'start',playerId:'c',requestId:'start-graveyard',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;const before=structuredClone(g);r=cmd.execute(g,'charlie',{command:'sacrifice',playerId:'c',pokemonIds:['b0'],requestId:'bad-sacrifice',expectedVersion:g.version},'now');assert.equal(r.ok,false);assert.match(r.error,/Loan Shark/);assert.deepEqual(g,before);
 g.state.rosterLoans[0].status='completed';r=cmd.execute(g,'charlie',{command:'sacrifice',playerId:'c',pokemonIds:['b0'],requestId:'legal-sacrifice',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').status,'Released');
});

test('a legally restored loan returns its current record without free restoration',()=>{
 let g=resolve(production());Object.assign(g.state.pokemonRecords.find(p=>p.id==='b0'),{name:'Rotom-Wash',currentSpecies:'Rotom-Wash'});require('../token-control-effects').releaseExactRosterInstance(g.state,'b0',{reason:'legal release'});
 g.state.gym=3;g.state.currentPhase='action';g.state.phaseState['Kanto:G3']={currentPhase:'action'};g.state.players[0].balance=20000;
 g.state.pokemonCenterSessions=[{id:'center',playerId:'a',series:'Kanto',gym:3,status:'active',centerCredit:0,actionVisitId:'visit',services:[]}];const gym=require('../provisional-declaration-runtime').actionGymState(g.state,{create:true});gym.turnOrderPlayerIds=['a'];gym.actionOperations=[{id:'op',status:'resolving',playerId:'a',linkedFeatureSessionId:'center'}];gym.activeActionOperationId='op';
 const r=require('../pokemon-center-commands').execute(g,'alice',{command:'restore',playerId:'a',pokemonId:'b0',requestId:'restore-loan',expectedVersion:g.version},'restore');assert.equal(r.ok,true,r.error);g=r.game;assert.ok(g.state.players[0].balance<20000);g.state.gymResults.push({key:'Kanto:G3',finalizedAt:'now'},{key:'Kanto:G4',finalizedAt:'now'});g.state=require('../roster-loans').settle(g.state,'return').state;assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').status,'Active');
});

test('return transfers holder-added move grants and payment undo/re-finalization counts once',()=>{
 let g=pay(resolve(production()),3).game;g.state.perkSystem={...(g.state.perkSystem||{}),moveAccessGrantsByPlayerId:{a:[{id:'holder-move',pokemonRecordId:'b0',moves:['Surf'],duration:'permanent'}]}};
 const second=pay(g,4);g=JSON.parse(JSON.stringify(second.game));const returned=g.state.pokemonRecords.find(p=>p.id==='b0');assert.ok(returned.effectBuffs.some(b=>b.transferredFromGrantId==='holder-move'));
 const cmd=require('../gym-payment-commands'),r=cmd.execute(g,'host',{command:'undo',paymentId:g.gymPayments.payments.at(-1).id,gymKey:'Kanto:G4',expectedVersion:g.version,requestId:'reverse-return'},'undo');assert.equal(r.ok,true,r.reason);assert.equal(r.game.state.rosterLoans[0].completedGymCount,1);assert.equal(r.game.state.perkSystem.moveAccessGrantsByPlayerId.a.length,1);
 const again=cmd.execute(r.game,'host',{command:'pay',gymKey:'Kanto:G4',expectedVersion:r.game.version,requestId:'corrected-payment'},'again');assert.equal(again.ok,true,again.reason);assert.equal(again.game.state.rosterLoans[0].completedGymCount,2);assert.equal(again.game.state.pokemonLog.filter(p=>p.id==='loan-return:'+again.game.state.rosterLoans[0].id).length,1);
});

test('browser cannot invent a loan in a game without existing Referee receipts',()=>{const g={state:{players:[],pokemonRecords:[]}};assert.ok(require('../referee-save-guard').snapshotConflict(g,{...g.state,rosterLoans:[{id:'forged',pokemonId:'p',status:'active'}]}));});
