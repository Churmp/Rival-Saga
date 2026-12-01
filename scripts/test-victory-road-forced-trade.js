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
function production(){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(2),'roster'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',2),'forced-trade')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:[{pokemonId:'a0'},{pokemonId:'b0'}]},'now');assert.equal(r.ok,true,r.reason);return r.game;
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
