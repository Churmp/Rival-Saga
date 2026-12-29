'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),effect=require('../victory-road-downgrade');
const passAll=require('./referee-response-fixture').passAll;
function fixture(){return {version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,currentPhase:'battle-results',seriesOrder:['Kanto'],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},players:[{id:'a',name:'A',siteUserId:'alice',inventory:[]},{id:'b',name:'B',siteUserId:'bob',inventory:[]},{id:'c',name:'C',siteUserId:'carol',inventory:[]}],pokemonRecords:[{id:'b',name:'Charizard',currentSpecies:'Charizard',trainerId:'b',status:'Active',rosterType:'Active',effectBuffs:[{id:'dev',type:'levelBonus',amount:2,duration:'permanent'}]},{id:'c',name:'Eevee',currentSpecies:'Eevee',trainerId:'c',status:'Active',rosterType:'Active'}],lingeringStatuses:[],log:[],gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2},{playerId:'b',rank:1},{playerId:'c',rank:3}]}]}};}
function production(single=false,sliceId='wicked-blow',expand=false){
 const g=fixture();if(single){g.state.players.pop();g.state.pokemonRecords.pop();}if(expand){for(const owner of ['b','c'])for(let i=1;i<3;i++)g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id===owner)),id:owner+i});}const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'control'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const id=r.roll.id;
 r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),sliceId)});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,choices:g.state.pokemonRecords.map(p=>({pokemonId:p.id})),expectedVersion:r.game.version,requestId:'claim'},'now');assert.equal(r.ok,true,r.reason);return r.game;
}
function resolve(g,suffix=""){g=passAll(g);const e=g.state.interactionEvents.find(e=>e.status==='open');const r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version,requestId:'resolve-'+e.id+suffix},'now');assert.equal(r.ok,true,r.error);return r.game;}
test('Victory Road scope selects one per rival without historical membership and respects source choices',()=>{
 const g=fixture();assert.equal(effect.candidates(g.state,'a').length,2);assert.throws(()=>effect.choices(g.state,'a',[{pokemonId:'b'}]));
 assert.throws(()=>effect.choices(g.state,'a',[{pokemonId:'b'},{pokemonId:'b'}]));assert.equal(effect.choices(g.state,'a',[{pokemonId:'b'},{pokemonId:'c'}]).length,2);
});
test('production claim waits for responses, resolves both targets with stage exception, retries and undoes without new RNG',()=>{
 const pending=production();assert.equal(pending.victoryRoadDowngradeRolls,undefined);
 const result=resolve(pending),saved=JSON.parse(JSON.stringify(result));assert.equal(Object.keys(saved.victoryRoadDowngradeRolls).length,2);
 const ceilings=saved.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling');assert.deepEqual(ceilings.map(s=>s.targetPokemonId),['b']);
 assert.deepEqual(saved.state.pokemonRecords[0].effectBuffs,pending.state.pokemonRecords[0].effectBuffs);
 const undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
 assert.equal(Object.keys(saved.victoryRoadDowngradeRolls).length,2);assert.deepEqual(saved.state.pokemonRecords,pending.state.pokemonRecords);
 const replay=resolve(saved,"replay");assert.deepEqual(replay.state.pokemonRecords,result.state.pokemonRecords);
});
test('Substitute and personal exclusions prevent drawing or creating ceilings',()=>{
 const g=fixture();require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b'},{series:'Kanto',gym:2,makeId:()=> 'shield'});
 const r=effect.apply(g,{id:'reward',gateId:'control',sliceId:'wicked-blow',playerId:'a',sliceAcceptedAt:'now'},[{pokemonId:'b'},{pokemonId:'c'}],'now',{excludedPokemonIds:['c']});
 assert.deepEqual(r.privateRolls,{});assert.equal(r.state.lingeringStatuses.some(s=>s.type==='evolutionary-ceiling'),false);
});
module.exports={fixture,production,resolve};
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
test('personal Immunity protects only one owner; Teleport returns only its portion without new responses',()=>{
 const immune=resolve(respond(production(),'Immunity'));assert.equal(immune.state.pokemonRecords[0].name,'Charizard');assert.notEqual(immune.state.pokemonRecords[1].name,'Eevee');
 const delayed=resolve(respond(production(),'Teleport'));assert.equal(delayed.state.pokemonRecords[0].name,'Charizard');assert.equal(Object.keys(delayed.victoryRoadDowngradeRolls).length,1);
 delayed.state.gym=3;delayed.state.phaseState['Kanto:G3']={currentPhase:'battle-results'};
 const patch={fields:[],statuses:[],log:[]};require('../referee-teleport').settle(delayed,patch,'return');
 const event=delayed.state.interactionEvents.find(e=>e.status==='open');assert.equal(event.payload.responsesAllowed,false);
 const returned=resolve(delayed,'return');assert.equal(returned.state.delayedEffects[0].status,'resolved');assert.equal(Object.keys(returned.victoryRoadDowngradeRolls).length,2);
 assert.notEqual(returned.state.pokemonRecords[0].name,'Charizard');
});
test('Guardian Angel prevents its target without rolling; Ceasefire and active-roster exclusions remain authoritative',()=>{
 const g=fixture();g.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',status:'active',series:'Kanto',gym:1,targetPlayerId:'b',payload:{uses:{}}});
 const roll={id:'reward',gateId:'control',sliceId:'wicked-blow',playerId:'a',sliceAcceptedAt:'now'};
 const r=effect.apply(g,roll,[{pokemonId:'b'},{pokemonId:'c'}],'now',{guardianChoices:{b:['b']}});assert.equal(Object.keys(r.privateRolls).length,1);assert.equal(r.state.pokemonRecords[0].name,'Charizard');
 g.state.modifierInstances=[{modifierId:'ceasefire',gymKey:'Kanto:G2',status:'active'}];assert.deepEqual(effect.candidates(g.state,'a'),[]);
 const game=fixture();game.state.pokemonRecords.push({id:'owned',trainerId:'c',name:'Bulbasaur',currentSpecies:'Bulbasaur',status:'Active',rosterType:'Active'});
 const p=game.state.pokemonRecords[1];assert.equal(effect.planner(game,p,{retainedSpecies:'Bulbasaur'}).ok,false);
 game.state.pokemonRecords.at(-1).rosterType='Legacy';assert.equal(effect.planner(game,p,{retainedSpecies:'Bulbasaur'}).ok,true);
});
test('single-target reward supports Smokescreen without new timing; multi-target reward rejects it',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 assert.throws(()=>respond(production(),'Smokescreen'),/exactly one target/);
 const g=resolve(respond(production(true),'Smokescreen'));assert.equal(g.state.interactionEvents[0].status,'resolved');
 assert.equal(Object.keys(g.victoryRoadDowngradeRolls).length,1);
});
test('Surging Strikes enforces six exact targets and three per Trainer, including self-targets',()=>{
 const g=fixture();for(let i=0;i<7;i++)g.state.pokemonRecords.push({...g.state.pokemonRecords[0],id:'extra'+i,trainerId:i<4?'a':'c'});
 const pick=ids=>ids.map(pokemonId=>({pokemonId}));
 assert.equal(effect.choices(g.state,'a',pick(['extra0','extra1','extra2','c','extra4','extra5']),'surging-strikes').length,6);
 for(const ids of [['extra0','extra1','extra2','extra3'],['b','b'],['extra0','extra1','extra2','b','c','extra4','extra5']])assert.throws(()=>effect.choices(g.state,'a',pick(ids),'surging-strikes'));
 assert.deepEqual(effect.choices(g.state,'a',[],'surging-strikes'),[]);
});
test('Surging Strikes production resolves six independent one-tier results, persists ceilings and replays identical results after undo',()=>{
 const pending=production(false,'surging-strikes',true),result=resolve(pending),saved=JSON.parse(JSON.stringify(result));
 assert.equal(Object.keys(saved.victoryRoadDowngradeRolls).length,6);
 for(const row of Object.values(saved.victoryRoadDowngradeRolls)){assert.equal(row.plan.tierCalculation.orderedStepsBelow,1);assert.equal(row.plan.tierCalculation.replacementTierIndex,Math.max(0,row.plan.tierCalculation.currentTierIndex-1));}
 assert.equal(saved.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,3);
 const undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
 const replay=resolve(saved,'replay');assert.deepEqual(replay.state.pokemonRecords,result.state.pokemonRecords);
});
test('Surging Strikes personal responses affect only their owner, delayed targets return without a new response window',()=>{
 const immune=resolve(respond(production(false,'surging-strikes',true),'Immunity'));assert.equal(Object.keys(immune.victoryRoadDowngradeRolls).length,3);
 const delayed=resolve(respond(production(false,'surging-strikes',true),'Teleport'));assert.equal(Object.keys(delayed.victoryRoadDowngradeRolls).length,3);
 delayed.state.gym=3;delayed.state.phaseState['Kanto:G3']={currentPhase:'battle-results'};
 require('../referee-teleport').settle(delayed,{fields:[],statuses:[],log:[]},'return');
 assert.equal(delayed.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);
 assert.equal(Object.keys(resolve(delayed,'return').victoryRoadDowngradeRolls).length,6);
});
test('Surging Strikes allows Smokescreen only for a single confirmed target',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 assert.throws(()=>respond(production(false,'surging-strikes'),'Smokescreen'),/exactly one target/);
 assert.equal(resolve(respond(production(true,'surging-strikes'),'Smokescreen')).state.interactionEvents[0].status,'resolved');
});
test('Surging Strikes stages Guardian choices before automatic Substitute and skips released exact targets',()=>{
 const g=fixture();for(const id of ['b1','b2'])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords[0]),id});
 require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b'},{series:'Kanto',gym:2,makeId:()=> 'shield'});
 g.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',status:'active',series:'Kanto',gym:1,targetPlayerId:'b',payload:{uses:{}}});
 const roll={id:'reward',gateId:'control',sliceId:'surging-strikes',playerId:'a',sliceAcceptedAt:'now'},selected=['b','b1','b2','c'].map(pokemonId=>({pokemonId})),before=structuredClone(g);
 const pending=effect.apply(g,roll,selected,'now');assert.deepEqual(pending.pending,{playerId:'b',pokemonIds:['b','b1','b2'],count:1,optional:true});assert.deepEqual(g,before);assert.equal(pending.privateRolls,undefined);
 g.state.pokemonRecords.find(p=>p.id==='c').status='Released';
 const result=effect.apply(g,roll,selected,'now',{confirmed:true,guardianChoices:{b:['b2']}});
 assert.equal(Object.keys(result.privateRolls).length,1);assert.deepEqual(result.patch.downgrade.outcomes.map(p=>p.pokemonId),['b1']);
 assert.equal(result.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,1);
 assert.equal(result.state.pokemonRecords.find(p=>p.id==='b2').name,'Charizard');
});

for(const slice of ['wicked-blow','surging-strikes'])test('Compensation '+slice+' Victory Road rerolls pay each victim once and undo with source',()=>{const g=production(false,slice,slice==='surging-strikes');for(const p of g.state.players){p.balance=2000;p.trainerClass='Rich Kid';p.trainerClassInstanceId='rich-'+p.id;(g.state.classStateByPlayerId||={})[p.id]={className:'Rich Kid',instanceId:p.trainerClassInstanceId};}const r=JSON.parse(JSON.stringify(resolve(g)));assert.deepEqual(r.state.players.map(p=>p.balance),[2000,3000,3000]);assert.equal(r.state.classCompensationPayouts.length,2);const u=require('../referee-resolution-undo'),d=r.undoFoundation.decisions.at(-1);assert.equal(u.reason(r,d),'');u.reverse(r,d);assert.deepEqual(r.state.players.map(p=>p.balance),[2000,2000,2000]);assert.equal(r.state.classCompensationPayouts?.length||0,0);});

for(const token of ['wicked-blow','surging-strikes'])for(const delayed of [false,true])test('Best Friend blocks reward '+token+' '+(delayed?'return':'initial effect')+' without drawing a replacement; reload and undo',()=>{
 let g=production(false,token);if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'b'}};
 if(delayed)require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 const before=structuredClone(g.state.pokemonRecords),saved=JSON.parse(JSON.stringify(resolve(g)));assert.deepEqual(saved.state.pokemonRecords.find(p=>p.id==='b'),before.find(p=>p.id==='b'));assert.equal(Object.keys(saved.victoryRoadDowngradeRolls||{}).some(k=>JSON.parse(k)[1]==='b'),false);assert.ok(Object.keys(saved.victoryRoadDowngradeRolls||{}).some(k=>JSON.parse(k)[1]==='c'));
 const d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,before);
});
for(const slice of ['wicked-blow','surging-strikes'])test('Insurance Fraud pays only owners actually rerolled by '+slice,()=>{
  const g=production(false,slice,slice==='surging-strikes');
  for(const p of g.state.players){p.balance=2000;p.perks=['Insurance Fraud'];}
  const saved=JSON.parse(JSON.stringify(resolve(g)));
  assert.deepEqual(saved.state.players.map(p=>p.balance),[2000,5000,5000]);
  const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision);
  assert.deepEqual(saved.state.players.map(p=>p.balance),[2000,2000,2000]);
});

for(const slice of ['wicked-blow','surging-strikes'])for(const delayed of [false,true])for(const protect of [false,true])test('Presence downgrade protects before random draw, owner auth, reload, retry and undo '+slice+' '+delayed+' '+protect,()=>{
 let g=production(false,slice);if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results'};require('../referee-teleport').settle(g,{fields:[],statuses:[],log:[]},'return');}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const before=structuredClone(g),staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.status==='open');assert.deepEqual(g,before);assert.ok(event.payload.presencePending);assert.deepEqual(staged.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(staged.victoryRoadDowngradeRolls,g.victoryRoadDowngradeRolls);assert.equal(staged.state.classStateByPlayerId.b.presence,2);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,protect,pokemonIds:protect?['b']:[],requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body,'chosen');assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'bob',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(Object.keys(r.game.victoryRoadDowngradeRolls).length,protect?1:2);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b').name==='Charizard',protect);assert.notEqual(r.game.state.pokemonRecords.find(p=>p.id==='c').name,'Eevee');
 const saved=JSON.parse(JSON.stringify(r.game)),undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.equal(saved.state.classStateByPlayerId.b.presence,2);assert.deepEqual(saved.state.pokemonRecords,staged.state.pokemonRecords);assert.equal(Object.keys(saved.victoryRoadDowngradeRolls).length,protect?1:2);
 const replay=resolve(saved,'presence-replay');assert.deepEqual(replay.state.pokemonRecords,r.game.state.pokemonRecords);assert.equal(replay.state.classStateByPlayerId.b.presence,protect?1:2);
});

test('Surging Strikes waits for both owners before drawing or spending and protects selected copies',()=>{
 const g=production(false,'surging-strikes',true);g.state.classStateByPlayerId={};for(const id of ['b','c']){Object.assign(g.state.players.find(p=>p.id===id),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-'+id});g.state.classStateByPlayerId[id]={className:'Ace Trainer',instanceId:'ace-'+id,presence:2,presenceGymKey:'Kanto:G2'};}
 const staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.status==='open'),api=require('../class-presence-choice');let r=api.execute(staged,'bob',{playerId:'b',activityId:event.id,protect:true,pokemonIds:['b','b1'],requestId:'b-choice',expectedVersion:staged.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.interactionEvents.find(e=>e.id===event.id).payload.presencePending.playerId,'c');assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.equal(r.game.victoryRoadDowngradeRolls,undefined);assert.deepEqual(r.game.state.pokemonRecords,staged.state.pokemonRecords);
 r=api.execute(JSON.parse(JSON.stringify(r.game)),'carol',{playerId:'c',activityId:event.id,protect:true,pokemonIds:['c'],requestId:'c-choice',expectedVersion:r.game.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,0);assert.equal(r.game.state.classStateByPlayerId.c.presence,1);assert.equal(Object.keys(r.game.victoryRoadDowngradeRolls).length,3);for(const id of ['b','b1','c'])assert.deepEqual(r.game.state.pokemonRecords.find(p=>p.id===id),g.state.pokemonRecords.find(p=>p.id===id));
 const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d);assert.deepEqual(r.game.state.pokemonRecords,g.state.pokemonRecords);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.equal(r.game.state.classStateByPlayerId.c.presence,2);
});

for(const sliceId of ['wicked-blow','surging-strikes'])test('Rookie preserves owner limits and retained rolls for the Victory Road '+sliceId+' reward',()=>{
  let game=production(false,sliceId,sliceId==='surging-strikes');
  const state=game.state,event=state.interactionEvents[0],owner=state.players[1];
  Object.assign(owner,{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  state.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'}};
  for(const player of state.players)player.seriesPerformance=[{label:state.series,sagaPoints:player.id==='a'?9:1}];
  state.pokemonRecords.push({...structuredClone(state.pokemonRecords[0]),id:'alternate'});
  const priority=require('../referee-priority'),rookie=require('../class-rookie-response');
  while(!rookie.offer(game,game.state.interactionEvents[0],'b')){
    const e=game.state.interactionEvents[0],step=priority.currentInteractionPromptStep(e);
    const id=priority.ensureInteractionPromptPriority(e,step,game.state).currentPriorityPlayerId;
    assert.ok(id&&id!=='b');
    game=require('../referee-pass-command').apply(game,{activityId:e.id,promptId:step.id,playerId:id,expectedVersion:game.version,requestId:'pass-'+game.version}).game;
  }
  const offer=rookie.offer(game,game.state.interactionEvents[0],'b');
  assert.ok(offer.options.every(row=>row.id==='alternate'&&row.originalId.startsWith('b')));
  assert.equal(game.victoryRoadDowngradeRolls,undefined);
  const input={activityId:event.id,playerId:'b',requestId:'rookie',classAbility:'rookie-interference',replacementId:'alternate',originalId:'b',promptId:offer.promptId,expectedVersion:game.version};
  const command=require('../referee-response-command');
  assert.equal(command.apply(game,{...input,originalId:'c'}).ok,false);
  const response=command.apply(game,input);assert.ok(response.ok,response.error);
  const ready=passAll(response.game);
  const change=require('../referee-response-resolution').apply(ready,{...input,requestId:'redirect',promptId:response.response.promptStepId,expectedVersion:ready.version});
  assert.ok(change.ok,change.error);
  const baseline=JSON.parse(JSON.stringify(change.game)),done=resolve(baseline);
  const actual=Object.keys(done.victoryRoadDowngradeRolls).map(key=>JSON.parse(key)[1]).sort();
  assert.deepEqual(actual,event.payload.targetPokemonIds.map(id=>id==='b'?'alternate':id).sort());
  const undo=require('../referee-resolution-undo'),decision=done.undoFoundation.decisions.at(-1);
  const records=structuredClone(done.state.pokemonRecords);
  assert.equal(undo.reason(done,decision),'');undo.reverse(done,decision);
  assert.deepEqual(done.state.pokemonRecords,baseline.state.pokemonRecords);
  assert.deepEqual(resolve(done,'replay').state.pokemonRecords,records);
});
