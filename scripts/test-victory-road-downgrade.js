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
 const r=effect.apply(g,roll,[{pokemonId:'b'},{pokemonId:'c'}],'now');assert.equal(Object.keys(r.privateRolls).length,1);assert.equal(r.state.pokemonRecords[0].name,'Charizard');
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
test('Surging Strikes stages Guardian choices atomically after Substitute and skips released exact targets',()=>{
 const g=fixture();for(const id of ['b1','b2'])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords[0]),id});
 require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b'},{series:'Kanto',gym:2,makeId:()=> 'shield'});
 g.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',status:'active',series:'Kanto',gym:1,targetPlayerId:'b',payload:{uses:{}}});
 const roll={id:'reward',gateId:'control',sliceId:'surging-strikes',playerId:'a',sliceAcceptedAt:'now'},selected=['b','b1','b2','c'].map(pokemonId=>({pokemonId})),before=structuredClone(g);
 const pending=effect.apply(g,roll,selected,'now');assert.deepEqual(pending.pending,{playerId:'b',pokemonIds:['b1','b2'],count:1});assert.deepEqual(g,before);assert.equal(pending.privateRolls,undefined);
 g.state.pokemonRecords.find(p=>p.id==='c').status='Released';
 const result=effect.apply(g,roll,selected,'now',{confirmed:true,guardianChoices:{b:['b2']}});
 assert.equal(Object.keys(result.privateRolls).length,1);assert.deepEqual(result.patch.downgrade.outcomes.map(p=>p.pokemonId),['b1']);
 assert.equal(result.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,1);
 assert.equal(result.state.pokemonRecords.find(p=>p.id==='b2').name,'Charizard');
});
