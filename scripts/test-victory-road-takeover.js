'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-takeover'),history=require('../completed-battle-targets');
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
const roll={gateId:'roster',sliceId:'hostile-takeover',playerId:'a',series:'Kanto',gym:2};
function production(){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(3),'roster'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'hostile-takeover')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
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



test('Contingency Protocol prevents only the Scientist Fusion transfer at Victory Road',()=>{
 const g=passAll(production()),s=g.state,owner=s.players.find(p=>p.id==='b');
 Object.assign(owner,{trainerClass:'Scientist',trainerClassInstanceId:'science'});
 s.classStateByPlayerId={b:{className:'Scientist',instanceId:'science'}};
 s.pokemonRecords.find(p=>p.id==='b0').fusionHistory={role:'host'};
 s.pokemonRecords.push({id:'reserve',name:'Ditto',trainerId:'b',status:'Active',rosterType:'Active'});
 const e=s.interactionEvents.find(e=>e.status==='open'),cmd=require('../referee-resolution-command');
 const resolve=game=>cmd.apply(game,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',requestId:'resolve',expectedVersion:game.version},'now');
 const pending=resolve(g);assert.equal(pending.resolution?.result,'protocolChoice',pending.error);
 const paid=require('../roster-commands').execute(pending.game,'bob',{command:'contingency-protocol',playerId:'b',activityId:e.id,fusionId:'b0',
   choice:'release',pokemonId:'reserve',requestId:'sac',expectedVersion:pending.game.version},'now');
 assert.ok(paid.ok,paid.error);
 const done=resolve(paid.game);assert.ok(done.ok,done.error);
 assert.equal(done.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');
 assert.equal(done.game.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');
});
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

function richVictim(g){g.state.players.forEach(p=>p.balance=2000);Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Rich Kid',trainerClassInstanceId:'rich-b'});g.state.classStateByPlayerId={b:{className:'Rich Kid',instanceId:'rich-b'}};return g;}
test('Compensation follows successful theft, durable source undo and protection',()=>{const g=richVictim(production()),done=resolve(g);assert.equal(done.state.players.find(p=>p.id==='b').balance,3000);assert.equal(done.state.classCompensationPayouts.length,1);const saved=JSON.parse(JSON.stringify(done)),d=saved.undoFoundation.decisions.at(-1),u=require('../referee-resolution-undo');assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.equal(saved.state.players.find(p=>p.id==='b').balance,2000);assert.equal(saved.state.classCompensationPayouts?.length||0,0);const blocked=resolve(respond(richVictim(production()),'Immunity'));assert.equal(blocked.state.players.find(p=>p.id==='b').balance,2000);});
test('Compensation waits for the delayed theft and pays only at its successful return',()=>{let g=resolve(respond(richVictim(production()),'Teleport'));assert.equal(g.state.players.find(p=>p.id==='b').balance,2000);g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');g=resolve(g);assert.equal(g.state.players.find(p=>p.id==='b').balance,3000);assert.equal(g.state.classCompensationPayouts.length,1);});

test('Insurance Fraud follows the original owner through an applied or protected takeover transfer',()=>{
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

for(const delayed of [false,true])for(const protect of [false,true])test('Presence takeover owner choice protects exact target, preserves other transfer, retries and undoes '+delayed+' '+protect,()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const before=structuredClone(g),staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.status==='open');assert.deepEqual(g,before);assert.ok(event.payload.presencePending);assert.equal(staged.state.pokemonRecords.find(p=>p.id==='c0').trainerId,delayed?'a':'c');assert.equal(staged.state.classStateByPlayerId.b.presence,2);if(delayed)assert.equal(event.payload.responsesAllowed,false);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,protect,pokemonIds:protect?['b0']:[],requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body,'chosen');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(api.execute(r.game,'bob',body).duplicate,true);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,protect?'b':'a');assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');
 
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.deepEqual(r.game.state.pokemonRecords,staged.state.pokemonRecords);
});
test('Presence takeover waits for both owners before spending or transferring',()=>{
 const g=production();g.state.classStateByPlayerId={};for(const id of ['b','c']){Object.assign(g.state.players.find(p=>p.id===id),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-'+id});g.state.classStateByPlayerId[id]={className:'Ace Trainer',instanceId:'ace-'+id,presence:2,presenceGymKey:'Kanto:G2'};}
 const staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.status==='open'),api=require('../class-presence-choice');let r=api.execute(staged,'bob',{playerId:'b',activityId:event.id,protect:true,pokemonIds:['b0'],requestId:'b-choice',expectedVersion:staged.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.interactionEvents.find(e=>e.id===event.id).payload.presencePending.playerId,'c');assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'c');
 r=api.execute(JSON.parse(JSON.stringify(r.game)),'charlie',{playerId:'c',activityId:event.id,protect:false,pokemonIds:[],requestId:'c-choice',expectedVersion:r.game.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,1);assert.equal(r.game.state.classStateByPlayerId.c.presence,2);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');
});
