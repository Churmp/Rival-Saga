'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const effect=require('../victory-road-great-reset'),passAll=require('./referee-response-fixture').passAll;
function pokemon(id,trainerId){return {id,trainerId,name:'Pikachu',status:'Active',rosterType:'Active',effectBuffs:[
 {id:id+'level',type:'levelBonus',value:3,status:'active',duration:'permanent',label:'+3 Levels'},
 {id:id+'loss',type:'levelBonus',value:-1,status:'active',duration:'permanent',clearable:false},
 {id:id+'cert',type:'badgeReduction',value:1,status:'active',duration:'permanent'},
 {id:id+'move',type:'moveGrant',moveNames:['Surf'],status:'active',duration:'permanent'},
 {id:id+'ability',type:'abilityGrant',abilityName:'Levitate',status:'active',duration:'permanent'},
 {id:id+'temp',type:'levelBonus',value:2,status:'active',temporary:true},
 {id:id+'tera',type:'teraType',status:'active',duration:'permanent'}],buffs:['+3 Levels']};}
function production(category='level'){
 const g=require('./pandaemonium-test-fixture').fixture('chaos',4,'the-great-reset');g.state.pokemonRecords=g.state.players.map(p=>pokemon(p.id+'mon',p.id));
 const r=require('../victory-road-rewards').execute(g,'a',{command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,choices:[{category}],expectedVersion:g.version,requestId:'claim'},'now');assert.equal(r.ok,true,r.reason);return r.game;
}
function resolve(g,suffix=''){
 g=passAll(g);const e=g.state.interactionEvents.find(e=>e.status==='open');
 const r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version,requestId:'resolve-'+e.id+suffix},'now');assert.equal(r.ok,true,r.error);return r.game;
}
function respond(g,name){
 g.state.players.find(p=>p.id==='b').inventory.push({id:'reply',name,type:'TOKEN',tokenDefinitionId:name.toLowerCase()});const priority=require('../referee-priority');
 for(let i=0;i<8;i++){
  const e=g.state.interactionEvents[0],step=priority.currentInteractionPromptStep(e),p=priority.ensureInteractionPromptPriority(e,step,g.state);
  if(p.currentPriorityPlayerId==='b'){
   const r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId:'b',inventoryRecordId:'reply',requestId:'reply',expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=passAll(r.game);
   const responseStep=priority.currentInteractionPromptStep(g.state.interactionEvents[0]);const result=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:responseStep.id,playerId:'b',requestId:'response-result',expectedVersion:g.version},'now');assert.equal(result.ok,true,result.error);return result.game;
  }
  const r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:p.currentPriorityPlayerId,requestId:'pass-'+g.version,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;
 }throw Error('No response turn');
}
for(const category of effect.categories)test('Great Reset '+category+' production isolates its category, reload and undo',()=>{
 const g=production(category),before=structuredClone(g.state.pokemonRecords),r=resolve(JSON.parse(JSON.stringify(g)));
 assert.deepEqual(r.state.pokemonRecords[0],before[0]);
 const removed=r.state.pokemonRecords[1].effectBuffs.filter(b=>b.status==='removed').map(b=>b.type);
 assert.deepEqual(removed,category==='level'?['levelBonus','levelBonus']:category==='certification'?['badgeReduction']:['moveGrant','abilityGrant']);
 assert.equal(r.victoryRoad.rolls[0].rewardStatus,'completed');const d=r.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(r,d),'');undo.reverse(r,d);assert.deepEqual(r.state.pokemonRecords,before);
});
for(const mode of ['primary','secondary','suppressed'])test('Unshaken preserves buffs while a mixed Reset still removes penalties, with reload and undo '+mode,()=>{
 const g=production();require('./blackbelt-unshaken-fixture')(g.state,'b',mode);
 const before=structuredClone(g.state.pokemonRecords),r=resolve(JSON.parse(JSON.stringify(g))),mon=r.state.pokemonRecords.find(p=>p.id==='bmon');
 assert.equal(mon.effectBuffs[0].status,mode==='suppressed'?'removed':'active');assert.equal(mon.effectBuffs[1].status,'removed');assert.equal(r.state.pokemonRecords.find(p=>p.id==='cmon').effectBuffs[0].status,'removed');
 const undo=require('../referee-resolution-undo'),d=r.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r,d),'');undo.reverse(r,d);assert.deepEqual(r.state.pokemonRecords,before);
});

test('Unshaken does not prevent the automated Great Reset Event',()=>{
 const g=production();require('./blackbelt-unshaken-fixture')(g.state,'b');
 const row={id:'automated-reset',eventId:'great-reset',series:g.state.series,gym:g.state.gym,status:'scheduled',resetCategory:'level'};
 g.gymEventEngine={procedures:[row]};
 require('../event-great-reset').settle(g,row,'now',()=>0);
 assert.equal(g.gymEventEngine.procedures[0].status,'completed');
 const mon=g.state.pokemonRecords.find(p=>p.id==='bmon');
 assert.equal(mon.effectBuffs[0].status,'removed');assert.equal(mon.effectBuffs[1].status,'removed');
});

test('Great Reset personal Immunity protects only the responding Trainer',()=>{
 const g=production(),before=structuredClone(g.state.pokemonRecords),r=resolve(respond(g,'Immunity'));assert.deepEqual(r.state.pokemonRecords[1],before[1]);assert.equal(r.state.pokemonRecords[2].effectBuffs[0].status,'removed');
});
test('Great Reset Teleport uses the returning Trainer current ownership, with no new response window',()=>{
 let g=resolve(respond(production(),'Teleport'));g.state.gym=2;g.state.phaseState={'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}};
 g.state.pokemonRecords.find(p=>p.id==='bmon').trainerId='a';g.state.pokemonRecords.push(pokemon('new','b'));
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'later');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);
 g=resolve(g,'return');assert.equal(g.state.pokemonRecords.find(p=>p.id==='bmon').effectBuffs[0].status,'active');assert.equal(g.state.pokemonRecords.find(p=>p.id==='new').effectBuffs[0].status,'removed');assert.equal(g.state.delayedEffects[0].status,'resolved');
});
test('Great Reset rejects forged choices and authorization',()=>{
 const g=require('./pandaemonium-test-fixture').fixture('chaos',4,'the-great-reset'),api=require('../victory-road-rewards'),c={command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,choices:[{category:'level'}],requestId:'claim',expectedVersion:g.version};
 assert.equal(api.execute(g,'b',c,'now').ok,false);assert.equal(api.execute(g,'a',{...c,choices:[{category:'all'}]},'now').ok,false);
});
test('Great Reset preserves Curses and temporary development, honors exact protections and reverses them',()=>{
 const g=production(),roll=g.victoryRoad.rolls[0],effects=require('../token-control-effects');
 g.state.gym=2;g.state.pokemonRecords.push(pokemon('extra','b'));
 effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'bmon',actorPlayerId:'b'},{series:g.state.series,gym:g.state.gym,makeId:()=> 'sub'});
 g.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:g.state.series,gym:1,payload:{uses:{}}},
 {id:'curse',type:'toxic-orb',status:'active',targetPokemonId:'cmon'});
 const before=structuredClone(g.state),r=effect.apply(g,roll,effect.choices(g.state,'a',[{category:'level'}]),'now',{confirmed:true,guardianChoices:{b:['extra']}});
 assert.equal(r.state.pokemonRecords.find(p=>p.id==='bmon').effectBuffs[0].status,'active');
 assert.equal(r.state.pokemonRecords.find(p=>p.id==='extra').effectBuffs[0].status,'active');
 assert.equal(r.state.pokemonRecords.find(p=>p.id==='cmon').effectBuffs[0].status,'removed');
 assert.equal(r.state.lingeringStatuses.find(s=>s.id==='curse').status,'active');
 assert.equal(r.state.pokemonRecords.find(p=>p.id==='cmon').effectBuffs[5].status,'active');
 assert.deepEqual(require('../victory-road-smog').reverse(r.state,r.patch),before);
});
test('Great Reset customization narrows shared grants; Ceasefire leaves development intact',()=>{
 const g=production('customization'),roll=g.victoryRoad.rolls[0];
 g.state.players[1].moveAccessGrants=[{id:'shared',pokemonRecordIds:['bmon','amon'],moveNames:['Surf'],active:true,duration:'permanent'}];
 const selected=effect.choices(g.state,'a',[{category:'customization'}]);
 const r=effect.apply(g,roll,selected,'now',{confirmed:true});
 assert.deepEqual(r.state.players[1].moveAccessGrants[0].pokemonRecordIds,['amon']);
 g.state.modifierInstances=[{modifierId:'ceasefire',gymKey:g.state.series+':G'+g.state.gym,status:'active'}];
 assert.deepEqual(effect.apply(g,roll,selected,'now',{confirmed:true}).patch.smog.changes,[]);
});
module.exports={production,resolve,respond,pokemon};

for(const category of effect.categories)test('Best Friend survives Great Reset '+category+' through production resolution, reload and undo',()=>{
 const g=production(category);Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'bmon'}};
 const before=structuredClone(g.state.pokemonRecords),r=JSON.parse(JSON.stringify(resolve(g)));assert.deepEqual(r.state.pokemonRecords.find(p=>p.id==='bmon'),before.find(p=>p.id==='bmon'));assert.ok(r.state.pokemonRecords.find(p=>p.id==='cmon').effectBuffs.some(b=>b.status==='removed'));
 const d=r.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(r,d),'');undo.reverse(r,d);assert.deepEqual(r.state.pokemonRecords,before);
});

for(const category of effect.categories)for(const protect of [false,true])test('Great Reset Presence matrix contract preserves selected category, reload, retry and undo '+category+' '+protect,()=>{
 const g=production(category);Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
 const before=structuredClone(g),staged=resolve(g),event=staged.state.interactionEvents.find(e=>e.status==='open');assert.deepEqual(g,before);assert.deepEqual(staged.state.pokemonRecords,g.state.pokemonRecords);assert.equal(staged.state.classStateByPlayerId.b.presence,2);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,protect,pokemonIds:protect?['bmon']:[],requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'b',body,'chosen');assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'b',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);const buffs=r.game.state.pokemonRecords.find(p=>p.id==='bmon').effectBuffs;assert.equal(buffs[category==='level'?0:category==='certification'?2:3].status,protect?'active':'removed');if(category==='level')assert.equal(buffs[1].status,'removed');assert.ok(r.game.state.pokemonRecords.find(p=>p.id==='cmon').effectBuffs.some(b=>b.status==='removed'));
 const saved=JSON.parse(JSON.stringify(r.game)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,staged.state.pokemonRecords);assert.deepEqual(saved.state.classStateByPlayerId,staged.state.classStateByPlayerId);
});

for(const category of effect.categories)for(const secondary of [false,true])test('Great Reset delayed Presence protects current development and reverses its counter '+category+' '+(secondary?'secondary':'primary'),()=>{
 let g=resolve(respond(production(category),'Teleport'));g.state.gym=2;g.state.phaseState['Kanto:G2']={currentPhase:'battle-results'};require('../referee-teleport').settle(g,{fields:[],statuses:[],log:[]},'return');
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
 if(secondary){
  Object.assign(g.state.players.find(row=>row.id==='b'),{trainerClass:'Sage',trainerClassInstanceId:'sage'});
  g.state.classStateByPlayerId.b={className:'Sage',instanceId:'sage'};
  Object.assign(require('./double-major-test-fixture')(g.state,'b','Ace Trainer'),{presence:2,presenceGymKey:'Kanto:G2'});
 }
 const record=state=>secondary?state.doubleMajor.byPlayerId.b:state.classStateByPlayerId.b;
 const staged=resolve(g,'return'),event=staged.state.interactionEvents.find(e=>e.status==='open');assert.equal(event.payload.responsesAllowed,false);const r=require('../class-presence-choice').execute(JSON.parse(JSON.stringify(staged)),'b',{playerId:'b',activityId:event.id,protect:true,pokemonIds:['bmon'],requestId:'presence-return',expectedVersion:staged.version});assert.equal(r.ok,true,r.error);const expected=structuredClone(staged.state.pokemonRecords);if(category==='level'){const loss=r.game.state.pokemonRecords.find(p=>p.id==='bmon').effectBuffs[1];assert.equal(loss.status,'removed');expected.find(p=>p.id==='bmon').effectBuffs[1]=structuredClone(loss);}assert.deepEqual(r.game.state.pokemonRecords,expected);assert.equal(record(r.game.state).presence,1);
 const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d);assert.equal(record(r.game.state).presence,2);assert.deepEqual(r.game.state.pokemonRecords,staged.state.pokemonRecords);
});

test('Great Reset does not offer or spend Presence for penalty removal alone',()=>{
 const g=production();Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
 const mon=g.state.pokemonRecords.find(p=>p.id==='bmon');mon.effectBuffs=mon.effectBuffs.filter(b=>b.value<0);mon.buffs=[];
 const result=resolve(g);assert.equal(result.state.pokemonRecords.find(p=>p.id==='bmon').effectBuffs[0].status,'removed');assert.equal(result.state.classStateByPlayerId.b.presence,2);assert.equal(result.state.interactionEvents.some(e=>e.status==='open'),false);
});
