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
function production(sliceId='loan-shark',rivals=2,extra=''){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 if(rivals===1)g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>p.trainerId!=='c');
 if(rivals===3){
  g.state.players.push({id:'d',name:'Dana',siteUserId:'dana',inventory:[]});
  g.state.gymResults[0].placements.push({playerId:'d',rank:4});
  g.state.pokemonRecords.push({id:'d0',trainerId:'d',status:'Active',rosterType:'Active',name:'Pichu'});
 }
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(3),'roster'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),sliceId)});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 const api=require('../victory-road-rewards'),choices=[{pokemonId:'b0'},{pokemonId:'c0'}].slice(0,rivals);
 const claim={command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices};
 if(extra){
  require('./double-major-test-fixture')(r.game.state,'a','Rival').infamy={current:3,max:5};
  choices.push({pokemonId:extra});
  assert.equal(api.execute(r.game,'alice',claim,'now').ok,false);
  claim.dirtyTricks=true;
  const invalid=[choices[0],{pokemonId:'b2'},choices[2]];
  assert.equal(api.execute(r.game,'alice',{...claim,choices:invalid},'now').ok,false);
 }
 r=api.execute(r.game,'alice',claim,'now');assert.equal(r.ok,true,r.reason);
 if(extra)assert.equal(api.execute(JSON.parse(JSON.stringify(r.game)),'alice',claim,'later').duplicate,true);
 return r.game;
}
for(const slice of ['loan-shark','hostile-takeover','end-of-the-road','waiver-claim']){
 test('Dirty Tricks '+slice+' retains its owner restrictions, protects one Pokémon and reverses the result',()=>{
  const transfer=['loan-shark','hostile-takeover'].includes(slice),extra=transfer?'d0':'b1';
  const g=production(slice,transfer?3:2,extra);
  const current=game=>game.state.doubleMajor.byPlayerId.a.infamy.current;
  assert.equal(current(g),1);
  require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
  const original=structuredClone(g.state.pokemonRecords);
  let result=resolve(g);
  if(slice==='waiver-claim'){
   const e=result.state.interactionEvents[0];
   assert.deepEqual(e.payload.waiverPlan.released.map(p=>p.pokemonId),['c0','b1']);
   const finish=require('../victory-road-rewards').execute(result,'alice',{command:'choose-waiver',playerId:'a',
    rollId:e.payload.waiverPending.rollId,activityId:e.id,pokemonId:'b1',expectedVersion:result.version,requestId:'keep'},'now');
   assert.ok(finish.ok,finish.reason);
   result=finish.game;
  }
  const saved=JSON.parse(JSON.stringify(result)),mon=id=>saved.state.pokemonRecords.find(p=>p.id===id);
  assert.equal(mon('b0').trainerId,'b');
  assert.equal(mon('b0').status,'Active');
  if(transfer)assert.equal(mon('c0').trainerId,'a');
  else assert.equal(mon('c0').status,'Released');
  if(slice==='end-of-the-road')assert.equal(mon(extra).status,'Released');
  else assert.equal(mon(extra).trainerId,'a');
  assert.equal(current(saved),3);
  const undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
  assert.equal(current(saved),1);
  assert.deepEqual(saved.state.pokemonRecords,original);
  assert.equal(saved.state.lingeringStatuses.find(s=>s.id==='sub').status,'active');
 });
}
test('Dirty Tricks extra release can be redirected within its roster without reusing either selected copy',()=>{
 const g=production('end-of-the-road',2,'b1');
 const redirected=require('./rookie-reward-fixture')(g,'b1','b2',['b0','b1','c1']);
 const saved=resolve(redirected);
 assert.deepEqual(saved.state.pokemonRecords.filter(p=>p.status==='Released').map(p=>p.id).sort(),['b0','b2','c0']);
 const undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
 assert.deepEqual(saved.state.pokemonRecords,redirected.state.pokemonRecords);
});
for(const slice of ['loan-shark','hostile-takeover'])test('Youngster cannot steal from the sole leader through '+slice+' and keeps their Substitute intact',()=>{
 const g=production(slice),s=g.state;
 Object.assign(s.players[0],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId={a:{className:'Youngster',instanceId:'young'}};
 for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='b'?5:1}];
 require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
 const before=structuredClone(s.lingeringStatuses);
 const done=resolve(g);
 assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');
 assert.equal(done.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');
 assert.deepEqual(done.state.lingeringStatuses,before);
 const decision=done.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
 assert.equal(undo.reason(done,decision),'');
 undo.reverse(done,decision);
 assert.deepEqual(done.state.pokemonRecords,s.pokemonRecords);
});

for(const slice of ['loan-shark','hostile-takeover'])for(const rivals of [1,2,3])test('Rookie redirects '+slice+' with rival count '+rivals+' and restores ownership on undo',()=>{
 const g=production(slice,rivals),s=g.state,e=s.interactionEvents[0];
 Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'}};
 for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='a'?5:1}];
 const rookie=require('../class-rookie-response');
 if(rivals===3){
  s.players[3].seriesPerformance[0].sagaPoints=10;
  assert.ok(!rookie.offer(g,e,'b').options.some(t=>t.owner==='d'));
  s.players[3].seriesPerformance[0].sagaPoints=1;
 }
 const offer=rookie.offer(g,e,'b');
 assert.ok(offer);
 const replacementId=rivals===3?'d0':'b1';
 const input={activityId:e.id,promptId:offer.promptId,playerId:'b',classAbility:'rookie-interference',originalId:'b0',replacementId,requestId:'replace',expectedVersion:g.version};
 const declare=require('../referee-response-command');
 assert.equal(declare.apply(g,{...input,replacementId:'c1'}).ok,false);
 const declared=declare.apply(g,input);assert.ok(declared.ok,declared.error);
 assert.ok(declare.apply(declared.game,input).duplicate);
 const pending=passAll(declared.game);
 const changed=require('../referee-response-resolution').apply(pending,{...input,promptId:declared.response.promptStepId,expectedVersion:pending.version,requestId:'confirm'});
 assert.ok(changed.ok,changed.error);
 const saved=JSON.parse(JSON.stringify(changed.game)),done=resolve(saved);
 assert.deepEqual(saved.state.interactionEvents[0].payload.rewardCommitment,e.payload.rewardCommitment);
 const owner=id=>done.state.pokemonRecords.find(p=>p.id===id).trainerId;
 assert.equal(owner('b0'),'b');
 assert.equal(owner(replacementId),'a');
 if(rivals>1)assert.equal(owner('c0'),'a');
 const undo=require('../referee-resolution-undo'),decision=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,decision),'');undo.reverse(done,decision);
 assert.deepEqual(done.state.pokemonRecords,saved.state.pokemonRecords);
 assert.deepEqual(done.state.rosterLoans||[],saved.state.rosterLoans||[]);
 if(rivals===3){
  require('../token-control-effects').resolveSubstitutePlacement(saved.state,{targetPokemonId:'d0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
  const before=structuredClone(saved.state.lingeringStatuses);
  const protectedGame=resolve(saved,'protected');
  const records=protectedGame.state.pokemonRecords;
  assert.equal(records.find(p=>p.id==='d0').trainerId,'d');
  assert.equal(records.find(p=>p.id==='b0').trainerId,'b');
  assert.equal(records.find(p=>p.id==='c0').trainerId,'a');
  assert.notDeepEqual(protectedGame.state.lingeringStatuses,before);
  const last=protectedGame.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(protectedGame,last),'');
  undo.reverse(protectedGame,last);
  assert.deepEqual(protectedGame.state.lingeringStatuses,before);
  assert.deepEqual(protectedGame.state.pokemonRecords,saved.state.pokemonRecords);
 }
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



test('Loan Shark offers a separate Flock Bonus choice for each Flying loan; passing one keeps the other available',()=>{
 let g=production();g.state.players[0].trainerClass='Birdkeeper';
 for(const id of ['b0','c0'])g.state.pokemonRecords.find(p=>p.id===id).name='Pidgey';
 g=resolve(g);
 const offers=g=>require('../acquisition-reward-choices').offers(g,'a',true);
 assert.deepEqual(offers(g).map(o=>o.pokemonId).sort(),['b0','c0']);
 const parent=g.undoFoundation.decisions.at(-1).id,choices=[];
 for(const choice of ['pass','take']){
   const [offer]=offers(g);assert.ok(offer);
   const r=require('../roster-commands').execute(g,'alice',{command:offer.command,sourceId:offer.sourceId,pokemonId:offer.pokemonId,playerId:'a',choice,requestId:choice,expectedVersion:g.version},'now');
   assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));choices.push(g.undoFoundation.decisions.at(-1).id);
 }
 assert.equal(offers(g).length,0);
 for(const id of [...choices.reverse(),parent]){
   const result=require('../undo-commands').execute(g,'host',{command:'undo',requestId:'undo-'+id,decisionId:id,expectedVersion:g.version},'later');
   assert.ok(result.ok,result.error);g=result.game;
 }
 assert.equal(offers(g).length,0);
});
test('production transfers exact identities, preserves development/private sets, reload and undo',()=>{
 const g=production();g.state.pokemonRecords.find(p=>p.id==='b0').effectBuffs=[{id:'buff',type:'levelBonus',amount:2}];g.state.players.find(p=>p.id==='b').moveAccessGrants=[{id:'grant',pokemonRecordId:'b0',moves:['Surf'],duration:'permanent'}];g.state.teambuilder={buildsByPlayerId:{b:[{id:'build',series:'Kanto',gym:2,slots:[{pokemonRecordId:'b0',moves:['Secret Move']}]}]}};
 const before=structuredClone(g),done=resolve(g);
 assert.deepEqual(done.state.rosterAcquisitions.filter(row=>row.kind==='loan-receipt').map(row=>[row.playerId,row.pokemonId]),[['a','b0'],['a','c0']]);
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
 const original=structuredClone(g.state.lingeringStatuses),staged=resolve(g),done=type==='substitute'?staged:require('./choose-defensive-resource')(staged);assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(done.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');require('../referee-resolution-undo').reverse(done,done.undoFoundation.decisions.at(-1));assert.deepEqual(done.state.lingeringStatuses,original);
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
 if(g.state.players.some(p=>p.trainerClass==='Ace Trainer'))(g.state.battleTeams||={})[series+':G'+gym]={b:{locked:true,lockedSlots:[{pokemonRecordId:'b0'}]}};
 g.state.players.forEach(p=>{p.balance??=10000;p.sagaPoints??=0;p.badgePoints??=0;p.momentum??=0;});
 for(let i=0;i<g.state.players.length;i++)for(let j=i+1;j<g.state.players.length;j++)g.state.battleRecords.push({id:series+gym+i+j,series,gym,player1Id:g.state.players[i].id,player2Id:g.state.players[j].id,winnerId:g.state.players[j].id,player1Differential:-2,player2Differential:2});
 const c={command:'pay',gymKey:series+':G'+gym,expectedVersion:g.version,requestId:'pay-'+series+gym},r=require('../gym-payment-commands').execute(g,'host',c,'paid');assert.equal(r.ok,true,r.reason);return {game:r.game,command:c};
}
test('Presence-blocked loan creates no obligation; remaining loan returns through payout and correction',()=>{
 let g=production();Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
 g=resolve(g);const event=g.state.interactionEvents.find(e=>e.status==='open'),r=require('../class-presence-choice').execute(g,'bob',{playerId:'b',activityId:event.id,protect:true,pokemonIds:['b0'],requestId:'protect-loan',expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;
 g=pay(g,3).game;assert.deepEqual(g.state.rosterLoans.map(l=>l.pokemonId),['c0']);assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(g.state.rosterLoans[0].completedGymCount,1);
 const second=pay(g,4);g=JSON.parse(JSON.stringify(second.game));assert.equal(g.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'c');assert.equal(g.state.pokemonLog.filter(l=>l.action==='Loan Shark return').length,1);assert.equal(g.state.classStateByPlayerId.b.presence,1);
 const cmd=require('../gym-payment-commands');assert.equal(cmd.execute(g,'host',second.command,'retry').duplicate,true);const u=cmd.execute(g,'host',{command:'undo',paymentId:g.gymPayments.payments.at(-1).id,gymKey:'Kanto:G4',expectedVersion:g.version,requestId:'undo-presence-return'},'undo');assert.equal(u.ok,true,u.reason);assert.equal(u.game.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');assert.equal(u.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(u.game.state.rosterLoans.length,1);
});
test('authoritative results count benched loans once and return after the second covered Gym; payment correction reverses return',()=>{
 let g=resolve(production());assert.equal(g.state.rosterLoans.length,2);assert.equal(g.state.rosterLoans[0].completedGymCount,0);
 g.state.gym=3;g.state.currentPhase='team-building';assert.equal(require('../roster-loans').settle(g.state,'opening').state.rosterLoans[0].completedGymCount,0);
 g=pay(g,3).game;assert.equal(g.state.rosterLoans[0].completedGymCount,1);assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'a');
 g.state.pokemonRecords.find(p=>p.id==='b0').name='Kadabra';const second=pay(g,4);g=JSON.parse(JSON.stringify(second.game));assert.equal(g.state.rosterLoans[0].status,'completed');assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').name,'Kadabra');
 const retry=require('../gym-payment-commands').execute(g,'host',second.command,'retry');assert.equal(retry.ok,true);assert.equal(retry.duplicate,true);assert.equal(retry.game.state.pokemonLog.filter(r=>r.action==='Loan Shark return').length,2);
 const payment=g.gymPayments.payments.at(-1),undo=require('../gym-payment-commands').execute(g,'host',{command:'undo',paymentId:payment.id,gymKey:'Kanto:G4',expectedVersion:g.version,requestId:'undo-payment'},'undo');assert.equal(undo.ok,true,undo.reason);assert.equal(undo.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'a');assert.equal(undo.game.state.rosterLoans[0].completedGymCount,1);
});
test('loan correction removes new history rows from compact saves including older null sentinels',()=>{
 const codec=require('../game-storage-codec'),loans=require('../roster-loans');
 const {state}=resolve(production());
 state.gymResults.push({key:'Kanto:G3',finalizedAt:'now'},{key:'Kanto:G4',finalizedAt:'now'});
 const result=loans.settle(state,'return');
 for(const legacy of [false,true]){
   const saved=codec.parse(codec.stringify(result));
   if(legacy)for(const c of saved.patch.changes)if(['effectOperations','pokemonLog'].includes(c.path[0]))c.before=null;
   const restored=loans.reverse(saved.state,saved.patch);
   for(const key of ['effectOperations','pokemonLog'])assert.deepEqual(restored[key],state[key]||[]);
   const again=loans.settle(restored,'again');
   assert.equal(again.state.pokemonLog.filter(e=>e.action==='Loan Shark return').length,2);
 }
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
 for(const p of g.state.pokemonRecords)p.ownerId=p.trainerId;
 const holder=()=>g.state.pokemonRecords.find(p=>p.id==='b0').ownerId;
 const cmd=require('../transaction-commands'),offer=cmd.execute(g,'alice',{command:'offer',playerId:'a',requestId:'loan-offer',expectedVersion:g.version,draft:{fromPlayerId:'a',toPlayerId:'c',moneyAmount:0,pokemon:[{pokemonRecordId:'b0'}],items:[],tokens:[],tms:[]}},'offer');assert.equal(offer.ok,true,offer.error);
 const accept=cmd.execute(offer.game,'charlie',{command:'accept',playerId:'c',transactionId:offer.outcome.transactionId,requestId:'loan-accept',expectedVersion:offer.game.version},'accept');assert.equal(accept.ok,true,accept.error);g=accept.game;assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'c');assert.equal(g.state.rosterLoans[0].originalLenderId,'b');
 assert.equal(holder(),'c');
 const swapped=require('../victory-road-forced-trade').apply(g,{gateId:'roster',sliceId:'forced-trade',sliceAcceptedAt:'now',playerId:'a',id:'forced'},[{pokemonId:'b0',ownerId:'c'},{pokemonId:'b1',ownerId:'b'}],'swap');g.state=swapped.state;assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(g.state.rosterLoans[0].status,'active');
 assert.equal(holder(),'b');
});
test('Buyback pays the current Loan Shark holder once and preserves the obligation through release and undo',()=>{
 const game=resolve(production()),s=game.state;
 s.gym=3;s.currentPhase='action';s.phaseState['Kanto:G3']={currentPhase:'action'};
 s.modifierInstances=[{id:'market',modifierId:'buyback-program',gymKey:'Kanto:G3',status:'active'}];
 s.pokemonTierOverrides={kadabra:{balanceTier:'Safari'}};
 s.players.forEach(p=>p.balance=500);
 const target=s.pokemonRecords.find(p=>p.id==='b0');
 Object.assign(target,{name:'Kadabra',currentSpecies:'Kadabra'});
 const before=structuredClone(target),loans=structuredClone(s.rosterLoans);
 const cmd={command:'buyback',playerId:'a',pokemonId:'b0',requestId:'sell',expectedVersion:game.version};
 const roster=require('../roster-commands'),settle=require('../roster-loans').settle;
 assert.equal(roster.execute(game,'bob',cmd,'now').status,403);
 const sale=roster.execute(game,'alice',cmd,'now');
 assert.ok(sale.ok,sale.error);
 const saved=JSON.parse(JSON.stringify(sale.game));
 assert.equal(roster.execute(saved,'alice',cmd,'later').duplicate,true);
 assert.deepEqual(saved.state.players.map(p=>p.balance),[1500,500,500]);
 assert.deepEqual(saved.state.rosterLoans,loans);
 const finish=state=>settle({...state,gymResults:[...state.gymResults,
  {key:'Kanto:G3',finalizedAt:'now'},{key:'Kanto:G4',finalizedAt:'now'}]},'return').state;
 const expired=finish(saved.state);
 assert.equal(expired.rosterLoans.find(l=>l.pokemonId==='b0').returnResult,'unavailable');
 assert.deepEqual(expired.pokemonRecords.filter(p=>p.id==='b0').map(p=>p.status),['Released']);
 const reversed=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,
  requestId:'undo-sale',expectedVersion:saved.version},'later');
 assert.ok(reversed.ok,reversed.error);
 const restored=reversed.game.state;
 assert.deepEqual(restored.rosterLoans,loans);
 assert.deepEqual(restored.pokemonRecords.find(p=>p.id==='b0'),before);
 assert.equal(restored.players[0].balance,500);
 assert.deepEqual(finish(restored).pokemonRecords.filter(p=>p.id==='b0').map(p=>p.trainerId),['b']);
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

function richVictim(g){g.state.players.forEach(p=>p.balance=2000);Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Rich Kid',trainerClassInstanceId:'rich-b'});g.state.classStateByPlayerId={b:{className:'Rich Kid',instanceId:'rich-b'}};return g;}
test('Compensation follows successful theft, durable source undo and protection',()=>{const g=richVictim(production()),done=resolve(g);assert.equal(done.state.players.find(p=>p.id==='b').balance,3000);assert.equal(done.state.classCompensationPayouts.length,1);const saved=JSON.parse(JSON.stringify(done)),d=saved.undoFoundation.decisions.at(-1),u=require('../referee-resolution-undo');assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.equal(saved.state.players.find(p=>p.id==='b').balance,2000);assert.equal(saved.state.classCompensationPayouts?.length||0,0);const blocked=resolve(respond(richVictim(production()),'Immunity'));assert.equal(blocked.state.players.find(p=>p.id==='b').balance,2000);});
test('Compensation waits for the delayed theft and pays only at its successful return',()=>{let g=resolve(respond(richVictim(production()),'Teleport'));assert.equal(g.state.players.find(p=>p.id==='b').balance,2000);g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');g=resolve(g);assert.equal(g.state.players.find(p=>p.id==='b').balance,3000);assert.equal(g.state.classCompensationPayouts.length,1);});

for(const delayed of [false,true])test('Best Friend blocks loan-shark '+(delayed?'delayed return':'initial resolution')+' with reload and undo',()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'b0'}};
 if(delayed)require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 const before=structuredClone(g.state.pokemonRecords),r=JSON.parse(JSON.stringify(resolve(g)));assert.deepEqual(r.state.pokemonRecords.find(p=>p.id==='b0'),before.find(p=>p.id==='b0'));
 assert.equal(r.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');
 const d=r.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(r,d),'');undo.reverse(r,d);assert.deepEqual(r.state.pokemonRecords,before);
});

test('Insurance Fraud follows the original owner through an applied or protected loan-shark transfer',()=>{
 for(const protectedOwner of [false,true]){
   const g=production();
   for(const p of g.state.players){p.balance=100;p.perks=['Insurance Fraud'];}
   const ready=protectedOwner?respond(g,'Immunity'):g,done=resolve(ready);
   const expected=protectedOwner?['c']:['b','c'];
   const awards=(done.state.moneyLedger||[]).filter(r=>r.sourceType==='insurance-fraud');
   assert.deepEqual(awards.map(r=>r.playerId).sort(),expected);
   for(const p of done.state.players)assert.equal(p.balance,expected.includes(p.id)?3100:100);
   const saved=JSON.parse(JSON.stringify(done)),d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
   assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
   assert.ok(saved.state.players.every(p=>p.balance===100));assert.ok(!(saved.state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));
 }
});

for(const delayed of [false,true])for(const protect of [false,true])test('Presence loan-shark owner choice protects exact target, preserves other transfer, retries and undoes '+delayed+' '+protect,()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const before=structuredClone(g),staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.status==='open');assert.deepEqual(g,before);assert.ok(event.payload.presencePending);assert.equal(staged.state.pokemonRecords.find(p=>p.id==='c0').trainerId,delayed?'a':'c');assert.equal(staged.state.classStateByPlayerId.b.presence,2);if(delayed)assert.equal(event.payload.responsesAllowed,false);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,protect,pokemonIds:protect?['b0']:[],requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body,'chosen');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(api.execute(r.game,'bob',body).duplicate,true);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,protect?'b':'a');assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');
 assert.deepEqual(r.game.state.rosterLoans.map(l=>l.pokemonId).sort(),protect?['c0']:['b0','c0']);assert.equal(r.game.state.rosterLoans.find(l=>l.pokemonId==='c0').originalLenderId,'c');
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.deepEqual(r.game.state.pokemonRecords,staged.state.pokemonRecords);assert.deepEqual(r.game.state.rosterLoans||[],staged.state.rosterLoans||[]);
});
test('Presence loan-shark waits for both owners before spending or transferring',()=>{
 const g=production();g.state.classStateByPlayerId={};for(const id of ['b','c']){Object.assign(g.state.players.find(p=>p.id===id),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-'+id});g.state.classStateByPlayerId[id]={className:'Ace Trainer',instanceId:'ace-'+id,presence:2,presenceGymKey:'Kanto:G2'};}
 const staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.status==='open'),api=require('../class-presence-choice');let r=api.execute(staged,'bob',{playerId:'b',activityId:event.id,protect:true,pokemonIds:['b0'],requestId:'b-choice',expectedVersion:staged.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.interactionEvents.find(e=>e.id===event.id).payload.presencePending.playerId,'c');assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'c');
 r=api.execute(JSON.parse(JSON.stringify(r.game)),'charlie',{playerId:'c',activityId:event.id,protect:false,pokemonIds:[],requestId:'c-choice',expectedVersion:r.game.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,1);assert.equal(r.game.state.classStateByPlayerId.c.presence,2);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');
});

test('Lucky transfer bonus · Loan Shark',()=>{
 const g=production(),s=g.state;
 Object.assign(s.players[0],{trainerClass:'Blackbelt',trainerClassInstanceId:'belt',perks:['Lucky Break']});
 s.classStateByPlayerId={a:{className:'Blackbelt',instanceId:'belt'}};
 s.pokemonRecords.find(p=>p.id==='b0').name='Machop';
 s.pokemonRecords.find(p=>p.id==='c0').name='Mankey';
 require('../team-rule-context').syncOwnershipLists(s);
 const back=require('./lucky-transfer-fixture')(resolve(g),2);
 assert.deepEqual(back.state.pokemonRecords,s.pokemonRecords);
});
