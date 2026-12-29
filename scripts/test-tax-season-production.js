'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
function passAll(g){for(let i=0;i<20;i++){const e=g.state.interactionEvents.find(e=>e.status==='open');const P=require('../referee-priority'),step=P.currentInteractionPromptStep(e),p=P.ensureInteractionPromptPriority(e,step,g.state);if(p.complete)return g;const r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:p.currentPriorityPlayerId,requestId:'pass-'+g.version,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;}throw Error('Pass loop');}
const history=require('../completed-battle-targets');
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
function production(picks=['b0','c0','b1','c1']){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(3),'risk'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('risk',3),'tax-season')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'choose-risk',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'risk',choices:[{mode:'reward'}]},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:picks.map(pokemonId=>({pokemonId}))},'now');assert.equal(r.ok,true,r.reason);return r.game;
}
function resolve(g,suffix=""){g=passAll(g);const e=g.state.interactionEvents.find(e=>e.status==='open');const r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:e.actorPlayerId,expectedVersion:g.version,requestId:'resolve-'+e.id+suffix},'now');assert.equal(r.ok,true,r.error);return r.game;}
function respond(g,name,playerId='b'){
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'reply',name,type:'TOKEN',tokenDefinitionId:name.toLowerCase()});
 const priority=require('../referee-priority');
 for(let i=0;i<8;i++){
  const e=g.state.interactionEvents.find(e=>e.status==='open'),step=priority.currentInteractionPromptStep(e),p=priority.ensureInteractionPromptPriority(e,step,g.state);
  if(p.currentPriorityPlayerId===playerId){
   const r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId,inventoryRecordId:'reply',requestId:'reply',expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=passAll(r.game);
   const responseStep=priority.currentInteractionPromptStep(g.state.interactionEvents.find(e=>e.status==='open'));
   const result=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:responseStep.id,playerId,requestId:'response-result',expectedVersion:g.version},'now');assert.equal(result.ok,true,result.error);return result.game;
  }
  const r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:p.currentPriorityPlayerId,requestId:'pass-'+g.version,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;
 }
 throw Error('No response turn');
}





function finish(g,pokemonId){const e=g.state.interactionEvents.find(e=>e.status==='open'),c={command:'choose-waiver',playerId:'a',rollId:e.payload.waiverPending.rollId,activityId:e.id,pokemonId:pokemonId||e.payload.waiverPlan.released[0].pokemonId,expectedVersion:g.version,requestId:'claim-choice'};const r=require('../victory-road-rewards').execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);return {game:r.game,c};}

test('Tax Season production theft and sequential independent retaliation roots survive reload',()=>{
 let g=production();const rollId=g.victoryRoad.rolls[0].id;g.state.players.forEach(p=>p.perks=['Insurance Fraud']);
 assert.deepEqual(g.victoryRoad.rolls[0].taxSeason.rivalIds,['b','c']);
 g=resolve(g);assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'a');
 for(const [i,playerId] of ['b','c'].entries()){
  g=JSON.parse(JSON.stringify(g));const parent=g.state.interactionEvents.find(e=>e.status==='open');
  assert.equal(parent.payload.taxPending.playerId,playerId);
  const input={command:'choose-tax-retaliation',playerId,rollId,activityId:parent.id,pokemonId:'a'+i,expectedVersion:g.version,requestId:'retaliate-'+i};
  const command=require('../victory-road-rewards');
  assert.equal(command.execute(g,'alice',input,'now').ok,false);
  assert.equal(command.execute(g,playerId==='b'?'bob':'charlie',{...input,pokemonId:'b0'},'now').ok,false);
  const r=command.execute(g,playerId==='b'?'bob':'charlie',input,'now');assert.equal(r.ok,true,r.reason);g=r.game;
  assert.equal(command.execute(g,playerId==='b'?'bob':'charlie',input,'now').duplicate,true);
  const event=g.state.interactionEvents.find(e=>e.status==='open');assert.notEqual(event.id,parent.id);assert.equal(event.actorPlayerId,playerId);assert.equal(event.payload.responsesAllowed,true);
  assert.equal(g.state.pokemonRecords.find(p=>p.id==='a'+i).trainerId,'a');
  g=resolve(g);assert.equal(g.state.pokemonRecords.find(p=>p.id==='a'+i).trainerId,playerId);
 }
 const awards=g.state.moneyLedger.filter(r=>r.sourceType==='insurance-fraud');
 assert.deepEqual(awards.map(r=>r.playerId).sort(),['a','b','c']);
 assert.ok(awards.every(r=>r.amount===3000));
 assert.equal(g.victoryRoad.rolls[0].rewardStatus,'completed');
 assert.equal(g.state.interactionEvents.filter(e=>e.status==='open').length,0);
 assert.equal(new Set(g.state.pokemonRecords.map(p=>p.id)).size,g.state.pokemonRecords.length);
});

test('Tax Season preserves development and guards source undo until later choices are reversed',()=>{
 let g=production();g.state.pokemonRecords.find(p=>p.id==='b0').effectBuffs=[{id:'buff',type:'levelBonus',amount:2}];
 const before=structuredClone(g),u=require('../referee-resolution-undo');g=resolve(g);const first=g.undoFoundation.decisions.at(-1);
 assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').effectBuffs[0].id,'buff');
 const parent=g.state.interactionEvents.find(e=>e.status==='open');
 assert.equal(require('../referee-auto-resolution').advance(g,parent.id).steps.length,0);
 const duplicate=require('../referee-resolution-command').apply(g,{activityId:parent.id,promptId:'event:'+parent.id,playerId:'a',expectedVersion:g.version,requestId:'second-initial'},'now');assert.equal(duplicate.ok,false);
 const c={command:'choose-tax-retaliation',playerId:'b',rollId:g.victoryRoad.rolls[0].id,activityId:parent.id,pokemonId:'a0',requestId:'choice',expectedVersion:g.version};
 const r=require('../victory-road-rewards').execute(g,'bob',c,'now');assert.equal(r.ok,true,r.reason);g=r.game;
 assert.ok(u.reason(g,first));const choice=g.undoFoundation.decisions.at(-1);assert.equal(u.reason(g,choice),'');u.reverse(g,choice);
 assert.equal(u.reason(g,first),'');u.reverse(g,first);assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(g.victoryRoad.rolls,before.victoryRoad.rolls);
});
test('Tax Season personal Immunity leaves other rivals affected and does not cancel retaliation',()=>{
 const g=resolve(respond(production(),'Immunity'));
 assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(g.state.pokemonRecords.find(p=>p.id==='b1').trainerId,'b');assert.equal(g.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');
 assert.equal(g.state.interactionEvents[0].payload.taxPending.playerId,'b');
});
test('Tax Season Insurance chooses among threatened Pokémon before any partial mutations',()=>{
 let g=production();g.state.lingeringStatuses.push({id:'policy',type:'victory-road-insurance-policy',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
 const before=structuredClone(g.state.pokemonRecords);g=resolve(g);const e=g.state.interactionEvents[0];assert.equal(e.payload.insurancePending.playerId,'b');assert.deepEqual(g.state.pokemonRecords,before);
 const r=require('../insurance-choice').execute(g,'bob',{activityId:e.id,playerId:'b',pokemonIds:['b1'],requestId:'protect',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b1').trainerId,'b');assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'a');assert.equal(r.game.state.interactionEvents[0].payload.taxPending.playerId,'b');
});
test('Tax Season Teleport rejects without spending or scheduling',()=>{
 let g=production();g.state.players.find(p=>p.id==='b').inventory.push({id:'teleport',name:'Teleport',type:'TOKEN',tokenDefinitionId:'teleport'});
 const P=require('../referee-priority');for(let i=0;i<5;i++){const e=g.state.interactionEvents[0],step=P.currentInteractionPromptStep(e),p=P.ensureInteractionPromptPriority(e,step,g.state);if(p.currentPriorityPlayerId==='b'){const before=structuredClone(g),r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId:'b',inventoryRecordId:'teleport',requestId:'no-delay',expectedVersion:g.version});assert.equal(r.ok,false);assert.match(r.error,/cannot postpone/);assert.deepEqual(g,before);return;}g=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:p.currentPriorityPlayerId,requestId:'pass-'+g.version,expectedVersion:g.version}).game;}throw Error('Missing priority');
});

test('Each retaliation permits personal Immunity and still advances the queue',()=>{
 let g=resolve(production()),e=g.state.interactionEvents.find(e=>e.status==='open');
 const r=require('../victory-road-rewards').execute(g,'bob',{command:'choose-tax-retaliation',activityId:e.id,rollId:e.payload.taxPending.rollId,playerId:'b',pokemonId:'a0',requestId:'retaliation',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);
 g=resolve(respond(r.game,'Immunity','a'));assert.equal(g.state.pokemonRecords.find(p=>p.id==='a0').trainerId,'a');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.taxPending.playerId,'c');
 assert.equal(g.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='immunity').length,1);
});
test('Substitute and Guardian Angel protect exact targets, with owner choice and no partial application',()=>{
 let g=production();require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
 g.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'c',series:'Kanto',gym:1,payload:{uses:{}}});
 const before=structuredClone(g.state.pokemonRecords);g=resolve(g);const e=g.state.interactionEvents[0];assert.equal(e.payload.guardianPending.playerId,'c');assert.deepEqual(g.state.pokemonRecords,before);
 const r=require('../guardian-choice').execute(g,'charlie',{activityId:e.id,playerId:'c',pokemonIds:['c1'],requestId:'angel-choice',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='c1').trainerId,'c');assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');
});
test('Empty original roster skips retaliation without stealing newly acquired Pokémon',()=>{
 let g=production();g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>p.trainerId!=='a');g=resolve(g);assert.equal(g.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(g.state.pokemonRecords.filter(p=>p.trainerId==='a').length,4);
});
test('Retaliation queue follows existing standings order rotated after roller',()=>{
 const g=fixture();g.state.gymResults.push({series:'Kanto',gym:1,placements:[{playerId:'c',rank:1},{playerId:'a',rank:2},{playerId:'b',rank:3}]});
 assert.deepEqual(require('../victory-road-tax-season').begin(g.state,'a').rivalIds,['b','c']);assert.deepEqual(require('../victory-road-tax-season').begin(g.state,'b').rivalIds,['c','a']);
});
test('Tax Season pending state cannot be forged through a legacy save',()=>{
 const g=resolve(production()),next=structuredClone(g.state);next.interactionEvents[0].payload.taxPending.playerId='a';assert.ok(require('../referee-save-guard').snapshotConflict(g,next));
});

test('Mortgage Tax Season handoff uses the same authoritative response and retaliation source',()=>{
 let g=require('./pandaemonium-test-fixture').fixture('risk',3,'mortgage-the-future');g.victoryRoad.rolls[0].riskMode='reward';
 const M=require('../victory-road-mortgage'),parent=g.victoryRoad.rolls[0],actor=g.state.players.find(p=>p.id===parent.playerId),rival=g.state.players.find(p=>p.id!==actor.id);
 g.state.pokemonRecords=[{id:'mortgage-target',name:'Abra',trainerId:rival.id,status:'Active',rosterType:'Active'}];
 let r=M.execute(g,actor.siteUserId||actor.id,{command:'choose-mortgage',playerId:actor.id,rollId:parent.id,requestId:'tax-handoff',expectedVersion:g.version,choices:[{gateId:'risk',sliceId:'tax-season'}]},'now');assert.equal(r.ok,true,r.reason);g=r.game;
 const child=g.victoryRoad.rolls.find(r=>r.mortgageParentId),R=require('../victory-road-rewards');
 for(const [command,choices] of [['choose-risk',[{mode:'reward'}]],['claim',[{pokemonId:'mortgage-target'}]]]){r=R.execute(g,actor.siteUserId||actor.id,{command,choices,playerId:actor.id,rollId:child.id,requestId:'tax-'+command,expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);g=r.game;}
 g=resolve(g);assert.equal(g.victoryRoad.rolls.find(r=>r.id===child.id).rewardStatus,'completed');assert.equal(g.state.pokemonRecords[0].trainerId,actor.id);assert.ok(M.reason(g,g.victoryRoad.mortgagePatches[parent.id]));
});
test('Tax Season Smokescreen permits only a single-target root and preserves retaliation exclusions',()=>{
 let g=production(),e=g.state.interactionEvents[0],S=require('../referee-smokescreen');
 assert.throws(()=>S.validate(g.state,e,{playerId:'b',respondingToPromptId:'event:'+e.id}),/exactly one/);
 g=resolve(g);e=g.state.interactionEvents.find(e=>e.status==='open');let r=require('../victory-road-rewards').execute(g,'bob',{command:'choose-tax-retaliation',activityId:e.id,rollId:e.payload.taxPending.rollId,playerId:'b',pokemonId:'a0',requestId:'smoke-root',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);g=r.game;e=g.state.interactionEvents.find(e=>e.status==='open');
 assert.equal(S.plan(g,e,{playerId:'a',respondingToPromptId:'event:'+e.id,smokescreenWheelResultPlayerId:'a'},'',true).keptOriginalTarget,true);
 const plan=S.plan(g,e,{playerId:'a',respondingToPromptId:'event:'+e.id,smokescreenWheelResultPlayerId:'c'},'',true);assert.ok(!plan.targetPatch?.targetPokemonId);
});

test('Tax Season advances Insurance choice to Guardian choice without retaining a stale prompt',()=>{
 let g=production(['b0','b1','b2','c0']);g.state.lingeringStatuses.push(...['insurance-policy','guardian-angel'].map(type=>({id:type,type:'victory-road-'+type,status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}})));
 g=resolve(g);const id=g.state.interactionEvents[0].id;let r=require('../insurance-choice').execute(g,'bob',{activityId:id,playerId:'b',pokemonIds:['b0'],requestId:'insurance-first',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.state.interactionEvents[0].payload.insurancePending,undefined);assert.equal(g.state.interactionEvents[0].payload.guardianPending.playerId,'b');
 r=require('../guardian-choice').execute(g,'bob',{activityId:id,playerId:'b',pokemonIds:['b1'],requestId:'guardian-last',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b1').trainerId,'b');assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b2').trainerId,'a');
});

function compensationRich(g){for(const p of g.state.players){p.balance=2000;p.trainerClass='Rich Kid';p.trainerClassInstanceId='rich-'+p.id;(g.state.classStateByPlayerId||={})[p.id]={className:'Rich Kid',instanceId:p.trainerClassInstanceId,premiumSelectionCharges:2};}return g;}
test('Compensation Tax Season deduplicates initial theft and treats each retaliation as its own opposing effect',()=>{let g=resolve(compensationRich(production()));assert.deepEqual(g.state.players.map(p=>p.balance),[2000,3000,3000]);const rollId=g.victoryRoad.rolls[0].id;for(const [i,id] of ['b','c'].entries()){g=JSON.parse(JSON.stringify(g));const parent=g.state.interactionEvents.find(e=>e.status==='open'),r=require('../victory-road-rewards').execute(g,id==='b'?'bob':'charlie',{command:'choose-tax-retaliation',playerId:id,rollId,activityId:parent.id,pokemonId:'a'+i,expectedVersion:g.version,requestId:'comp-retaliation-'+i},'now');assert.equal(r.ok,true,r.reason);g=resolve(r.game);assert.equal(g.state.players[0].balance,3000+i*1000);}assert.equal(g.state.classCompensationPayouts.length,4);const undo=require('../referee-resolution-undo'),d=g.undoFoundation.decisions.at(-1);assert.equal(undo.reason(g,d),'');undo.reverse(g,d);assert.equal(g.state.players[0].balance,3000);assert.equal(g.state.classCompensationPayouts.length,3);});
test('Compensation Tax Season pays only owners actually stolen from',()=>{const g=resolve(respond(compensationRich(production()),'Immunity'));assert.deepEqual(g.state.players.map(p=>p.balance),[2000,2000,3000]);});

for(const protect of [false,true])test('Tax Season Presence initial theft preserves retaliation and source undo '+protect,()=>{
 const g=production();Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
 const before=structuredClone(g),staged=resolve(g),e=staged.state.interactionEvents.find(e=>e.status==='open');assert.deepEqual(g,before);assert.deepEqual(staged.state.pokemonRecords,g.state.pokemonRecords);assert.equal(staged.victoryRoad.rolls[0].taxSeason.index,-1);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:e.id,protect,pokemonIds:protect?['b0','b1']:[],requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body);assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'bob',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?0:2);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,protect?'b':'a');assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');assert.equal(r.game.state.interactionEvents.find(e=>e.status==='open').payload.taxPending.playerId,'b');
 const saved=JSON.parse(JSON.stringify(r.game)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,staged.state.pokemonRecords);assert.equal(saved.state.classStateByPlayerId.b.presence,2);assert.deepEqual(saved.victoryRoad.rolls,staged.victoryRoad.rolls);
});

for(const protect of [false,true])test('Tax Season retaliation Presence protects roller without skipping the next rival '+protect,()=>{
 let g=resolve(production());Object.assign(g.state.players[0],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={a:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
 const parent=g.state.interactionEvents.find(e=>e.status==='open');let r=require('../victory-road-rewards').execute(g,'bob',{command:'choose-tax-retaliation',playerId:'b',rollId:g.victoryRoad.rolls[0].id,activityId:parent.id,pokemonId:'a0',expectedVersion:g.version,requestId:'retaliate'},'now');assert.equal(r.ok,true,r.reason);const staged=resolve(r.game),e=staged.state.interactionEvents.find(e=>e.status==='open');assert.equal(e.payload.presencePending.playerId,'a');assert.equal(staged.state.pokemonRecords.find(p=>p.id==='a0').trainerId,'a');
 r=require('../class-presence-choice').execute(JSON.parse(JSON.stringify(staged)),'alice',{playerId:'a',activityId:e.id,protect,pokemonIds:protect?['a0']:[],requestId:'retaliation-presence',expectedVersion:staged.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='a0').trainerId,protect?'a':'b');assert.equal(r.game.state.classStateByPlayerId.a.presence,protect?1:2);assert.equal(r.game.state.interactionEvents.find(e=>e.status==='open').payload.taxPending.playerId,'c');
 const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d);assert.deepEqual(r.game.state.pokemonRecords,staged.state.pokemonRecords);assert.equal(r.game.state.classStateByPlayerId.a.presence,2);assert.deepEqual(r.game.victoryRoad.rolls,staged.victoryRoad.rolls);
});
test('Insurance Fraud distinguishes Tax Season theft from each independently sourced retaliation',()=>{
  let game=production();
  for(const player of game.state.players)Object.assign(player,{balance:2000,perks:['Insurance Fraud']});
  game=resolve(respond(game,'Immunity'));
  assert.deepEqual(game.state.players.map(p=>p.balance),[2000,2000,5000]);
  const rollId=game.victoryRoad.rolls[0].id;
  for(const [index,playerId] of ['b','c'].entries()){
    game=JSON.parse(JSON.stringify(game));
    const parent=game.state.interactionEvents.find(e=>e.status==='open');
    const choice=require('../victory-road-rewards').execute(game,playerId==='b'?'bob':'charlie',{
      command:'choose-tax-retaliation',playerId,rollId,activityId:parent.id,pokemonId:'a'+index,
      expectedVersion:game.version,requestId:'insured-retaliation-'+index
    },'now');
    assert.ok(choice.ok,choice.reason);
    game=resolve(choice.game);
    assert.deepEqual(game.state.players.map(p=>p.balance),[5000,2000,5000]);
    assert.equal(game.state.moneyLedger.filter(r=>r.sourceType==='insurance-fraud').length,2);
    const undo=require('../referee-resolution-undo'),saved=structuredClone(game),decision=saved.undoFoundation.decisions.at(-1);
    assert.equal(undo.reason(saved,decision),'');
    undo.reverse(saved,decision);
    assert.equal(saved.state.players[0].balance,index===0?2000:5000);
  }
});
