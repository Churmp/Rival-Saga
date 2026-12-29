'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),effect=require('../victory-road-asset-seizure');
const passAll=require('./referee-response-fixture').passAll;
function fixture(){return {version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,currentPhase:'battle-results',seriesOrder:['Kanto'],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},players:[{id:'a',name:'A',siteUserId:'alice',inventory:[]},{id:'b',name:'B',siteUserId:'bob',inventory:[]},{id:'c',name:'C',siteUserId:'carol',inventory:[]}],pokemonRecords:[{id:'b',name:'Charizard',currentSpecies:'Charizard',trainerId:'b',status:'Active',rosterType:'Active',effectBuffs:[{id:'dev',type:'levelBonus',amount:2,duration:'permanent'}]},{id:'c',name:'Eevee',currentSpecies:'Eevee',trainerId:'c',status:'Active',rosterType:'Active'}],lingeringStatuses:[],log:[],gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2},{playerId:'b',rank:1},{playerId:'c',rank:3}]}]}};}
function production(single=false,sliceId='asset-seizure',expand=false,customize=()=>{}){
 const g=fixture();for(const id of ['b','c'])g.state.players.find(p=>p.id===id).inventory=[{id:id+'-1',name:'Restrict',type:'TOKEN',tokenDefinitionId:'restrict-token'},{id:id+'-2',name:'Extra Ban',type:'TOKEN',tokenDefinitionId:'extra-ban-token'}];if(single){g.state.players.pop();g.state.pokemonRecords.pop();}if(expand){for(const owner of ['b','c'])for(let i=1;i<3;i++)g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id===owner)),id:owner+i});}customize(g);const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'control'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const id=r.roll.id;
 r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),sliceId)});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,choices:effect.candidates(g.state,'a').map(({playerId,resourceId})=>({playerId,resourceId})),expectedVersion:r.game.version,requestId:'claim'},'now');assert.equal(r.ok,true,r.reason);return r.game;
}

test('Youngster asset-seizure skips the leader and inventory records cannot be redirected',()=>{
 const g=production(false,'asset-seizure',false,game=>{
  const s=game.state;
  for(const p of s.players){
   p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='b'?5:1}];
   if(p.id!=='c')Object.assign(p,{trainerClass:'Youngster',trainerClassInstanceId:'young-'+p.id});
  }
  s.classStateByPlayerId={a:{className:'Youngster',instanceId:'young-a'},b:{className:'Youngster',instanceId:'young-b'}};
 });
 const event=g.state.interactionEvents[0];
 assert.deepEqual(event.payload.resourceSelections.map(row=>row.resourceId),['c-1','c-2']);
 assert.equal(require('../class-rookie-response').offer(g,event,'b'),undefined);
 const done=resolve(JSON.parse(JSON.stringify(g)));
 assert.deepEqual(done.state.players[1].inventory,g.state.players[1].inventory);
 assert.equal(done.state.players[2].inventory.length,0);
 const undo=require('../referee-resolution-undo'),decision=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,decision),'');undo.reverse(done,decision);
 assert.deepEqual(done.state.players,g.state.players);
});

test('shortfalls and empty inventories complete without fabricating targets',()=>{
 const one=production(false,'asset-seizure',false,g=>{g.state.players[1].inventory.pop();g.state.players[2].inventory=[];});
 const done=resolve(one);assert.equal(done.state.effectOperations.length,1);
 const empty=production(false,'asset-seizure',false,g=>g.state.players.forEach(p=>p.inventory=[]));
 assert.equal(empty.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(empty.state.interactionEvents?.length||0,0);
});

test('reserved, consumed, special and indestructible Tokens are excluded; exact choice validation rejects forged targets',()=>{
 const state=fixture().state;
 const rows=[{id:'valid',name:'Immunity',type:'TOKEN'},
  {id:'reserved',name:'Immunity',type:'TOKEN',reserved:true},
  {id:'consumed',name:'Immunity',type:'TOKEN',consumed:true},
  {id:'protected',name:'Immunity',type:'TOKEN',cannotBeDestroyed:true},
  {id:'legacy',name:'Legacy Token',type:'TOKEN',tokenType:'legacy'},
  {id:'gc',name:'GC Token',type:'TOKEN',tokenType:'game-corner'},
  {id:'item',name:'Leftovers',type:'ITEM'}];
 state.players[1].inventory=rows;
 assert.deepEqual(effect.candidates(state,'a').map(r=>r.resourceId),['valid']);
 assert.deepEqual(effect.choices(state,'a',[{playerId:'b',resourceId:'valid'}]),[{playerId:'b',resourceId:'valid'}]);
 for(const picks of [[{playerId:'a',resourceId:'valid'}],[{playerId:'b',resourceId:'reserved'}],
  [{playerId:'b',resourceId:'valid'},{playerId:'b',resourceId:'valid'}]])assert.throws(()=>effect.choices(state,'a',picks));
});

test('Sticky Hold blocks destruction without consuming Guardian Angel',()=>{
 const game=production(),guardian=require('../guardian-angel');
 game.state.players.find(p=>p.id==='b').perks=[{id:'sticky-hold'}];
 game.state.lingeringStatuses.push(guardian.apply({...game.state,gym:1},{id:'angel',playerId:'b'},'award').effect);
 const done=resolve(game);assert.equal(done.state.players[1].inventory.length,2);assert.equal(done.state.players[2].inventory.length,0);
 assert.equal(guardian.available(done.state,'b').length,1);
});

test('production reward waits for responses, destroys two per rival, persists and reverses exact inventories',()=>{
 const pending=production(),before=structuredClone(pending.state.players),result=resolve(pending);
 assert.equal(result.victoryRoad.rolls[0].rewardStatus,'completed');
 assert.equal(result.state.effectOperations.length,4);
 const event=pending.state.interactionEvents[0];
 const duplicate=require('../referee-resolution-command').apply(result,{activityId:event.id,promptId:'event:'+event.id,playerId:'a',requestId:'resolve-'+event.id,expectedVersion:pending.version});
 assert.equal(duplicate.duplicate,true);assert.equal(duplicate.game.state.effectOperations.length,4);
 assert.ok(result.state.players.filter(p=>p.id!=='a').every(p=>p.inventory.length===0));
 const saved=JSON.parse(JSON.stringify(result)),undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);
 assert.deepEqual(saved.state.players,before);
 const replay=resolve(saved,'replay');assert.equal(replay.state.effectOperations.length,4);
});

test('personal Immunity protects both resources only for the responding rival',()=>{
 const pending=production();pending.state.players.forEach(p=>{p.perks=['Insurance Fraud'];p.balance=100;});
 const result=resolve(respond(pending,'Immunity'));
 assert.deepEqual(result.state.players.map(p=>p.balance),[100,100,3100]);
 assert.deepEqual(result.state.moneyLedger.filter(r=>r.sourceType==='insurance-fraud').map(r=>r.playerId),['c']);
 assert.deepEqual(result.state.players.find(p=>p.id==='b').inventory.map(r=>r.id),['b-1','b-2']);
 assert.deepEqual(result.state.players.find(p=>p.id==='c').inventory,[]);
});

test('inventory resurrection and tampered committed choices are rejected',()=>{
 const pending=production(),done=resolve(structuredClone(pending));
 const forged=structuredClone(done.state);forged.players[1].inventory.push(structuredClone(pending.state.players[1].inventory[0]));
 assert.ok(require('../referee-save-guard').snapshotConflict(done,forged));
 const event=pending.state.interactionEvents[0];event.payload.rewardCommitment.choices[0].resourceId='forged';
 assert.throws(()=>require('../victory-road-hostile-response').verify(pending,event));
});

test('Guardian protects both resources with one use; Safeguard and Witness take priority',()=>{
 for(const protection of ['guardian','safeguard','witness']){
  let game=production();
  const guardian=require('../guardian-angel');
  game.state.lingeringStatuses.push(guardian.apply({...game.state,gym:1},{id:'angel',playerId:'b'},'award').effect);
  if(protection==='safeguard')require('../token-control-effects').resolveSafeguard(game.state,{targetPlayerId:'b'},{series:'Kanto',gym:2});
  if(protection==='witness')game.state=require('../witness-protection').apply({...game.state,gym:1},{id:'witness',playerId:'b'},'award').state;
  game.state.gym=2;
  const staged=resolve(game),result=protection==='guardian'?require('./choose-defensive-resource')(staged):staged;
  assert.equal(result.state.players.find(p=>p.id==='b').inventory.length,2);
  assert.equal(result.state.players.find(p=>p.id==='c').inventory.length,0);
  assert.equal(guardian.available(result.state,'b').length,protection==='guardian'?0:1);
 }
});

test('Teleport returns only original resources still owned, without another response window',()=>{
 const pending=production();pending.state.players.forEach(p=>p.perks=['Insurance Fraud']);
 let game=resolve(respond(pending,'Teleport'));
 assert.deepEqual(game.state.moneyLedger.filter(r=>r.sourceType==='insurance-fraud').map(r=>[r.playerId,r.gym]),[['c',2]]);
 assert.equal(game.state.players.find(p=>p.id==='b').inventory.length,2);
 assert.equal(game.state.players.find(p=>p.id==='c').inventory.length,0);
 game.state.gym=3;game.state.phaseState={'Kanto:G3':{currentPhase:'battle-results',flowState:'victoryRoad'}};
 game.state.players.find(p=>p.id==='b').inventory=game.state.players.find(p=>p.id==='b').inventory.filter(r=>r.id!=='b-1');
 game.state.players.find(p=>p.id==='b').inventory.push({id:'new',name:'Life Orb',type:'ITEM'});
 const record=game.state.delayedEffects[0];
 require('../victory-road-hostile-response').settleDelayed(game,record,{log:[]},'later');
 const event=game.state.interactionEvents.find(e=>e.status==='open');assert.equal(event.payload.responsesAllowed,false);
 const result=resolve(game,'return');
 assert.deepEqual(result.state.players.find(p=>p.id==='b').inventory.map(r=>r.id),['new']);
 assert.equal(result.state.delayedEffects[0].status,'resolved');
 assert.deepEqual(result.state.moneyLedger.filter(r=>r.sourceType==='insurance-fraud').map(r=>[r.playerId,r.gym]),[['b',3],['c',2]]);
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

for(const delayed of [false,true])for(const protect of [false,true])test('Presence resource protection auth reload retry undo '+delayed+' '+protect,()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym++;g.state.phaseState['Kanto:G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const before=structuredClone(g),staged=resolve(g,'presence-stage'),e=staged.state.interactionEvents.find(e=>e.status==='open');assert.deepEqual(g,before);assert.deepEqual(staged.state.players,g.state.players);assert.deepEqual(staged.state.moneyLedger,g.state.moneyLedger);assert.equal(staged.state.classStateByPlayerId.b.presence,2);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:e.id,protect,requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body);assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'bob',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);
 const original=staged.state.players.find(p=>p.id==='b'),current=r.game.state.players.find(p=>p.id==='b');if(protect)assert.deepEqual(current,original);else assert.notDeepEqual(current,original);
 const saved=JSON.parse(JSON.stringify(r.game)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.deepEqual(saved.state.players,staged.state.players);assert.equal(saved.state.classStateByPlayerId.b.presence,2);
});

test('Presence is not offered for missing selected Tokens or Sticky Hold',()=>{
 for(const protectedAlready of [false,true]){const g=production();Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};if(protectedAlready)g.state.players.find(p=>p.id==='b').perks=['Sticky Hold'];else g.state.players.find(p=>p.id==='b').inventory=[];const done=resolve(g);assert.equal(done.state.interactionEvents.some(e=>e.status==='open'),false);assert.equal(done.state.classStateByPlayerId.b.presence,2);assert.equal(done.state.players.find(p=>p.id==='c').inventory.length,0);}
});
