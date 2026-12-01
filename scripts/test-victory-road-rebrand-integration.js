'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-rebrand'),history=require('../completed-battle-targets');
function fixture(){
 const players=['a','b','c'].map(id=>({id,name:id,siteUserId:id==='a'?'alice':'bob',inventory:[],trainerClass:id==='a'?'Ranger':id==='b'?'Hiker':'Fisherman'}));
 const pokemonRecords=players.flatMap(p=>Array.from({length:6},(_,i)=>({id:p.id+i,name:'Abra',trainerId:p.id,status:'Active',rosterType:'Active'})));
 const state={series:'Kanto',gym:2,currentPhase:'battle-results',seriesOrder:['Kanto','Johto'],players,pokemonRecords,lingeringStatuses:[],log:[],gymResults:[{id:'payout',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2},{playerId:'b',rank:1},{playerId:'c',rank:3}]}],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},
  battleTeams:{'Kanto:G2':Object.fromEntries(players.map(p=>[p.id,{lockedSlots:pokemonRecords.filter(r=>r.trainerId===p.id).map(r=>({pokemonRecordId:r.id}))}]))},
  battleRecords:[{id:'result',series:'Kanto',gym:2,player1Id:'a',player2Id:'b',winnerId:'a',
   player1Pokemon:pokemonRecords.filter(p=>p.trainerId==='a').map(p=>({pokemonId:p.id})),
   player2Pokemon:pokemonRecords.filter(p=>p.trainerId==='b').map(p=>({pokemonId:p.id}))}]};
 return {version:1,members:[{userId:'host',role:'owner'}],state,battlePreparationReceipts:[{gymId:'Kanto:G2',requestId:'preview',broughtPokemonByPlayer:history.capturePreview(state,'Kanto:G2')}]};
}
const roll={gateId:'control',sliceId:'rebrand',playerId:'a',series:'Kanto',gym:2};
function production(shortfall=false){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 if(shortfall)g.state.classStateByPlayerId={c:{classLock:{status:'active'}}};
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(2),'control'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),'rebrand')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:shortfall?[{playerId:'b'}]:[{playerId:'b'},{playerId:'c'}]},'now');assert.equal(r.ok,true,r.reason);return r.game;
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



function command(g,verb,id){return require('../rebrand-acquisition').execute(g,'alice',{command:verb,sessionId:id,playerId:'a',expectedVersion:g.version,requestId:verb+':'+id},'now');}
test('production queues two exact rivals and completes serial Class replacement',()=>{
 let g=resolve(production());assert.deepEqual(g.state.classAcquisitions.map(s=>s.status),['awaiting-roll','queued']);
 const [first,second]=g.state.classAcquisitions.map(s=>s.id);assert.equal(command(g,'roll',second).ok,false);
 for(const id of [first,second]){
  let r=command(g,'roll',id);assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));
  g.state.classAcquisitions.find(s=>s.id===id).rolls.at(-1).result=id===first?'Mystic':'Blackbelt';
  r=command(g,'lock',id);assert.equal(r.ok,true,r.error);g=r.game;
  const session=g.state.classAcquisitions.find(s=>s.id===id),task=session.requiredEffects.find(t=>t.status==='pending');
  if(id===first)assert.equal(command(g,'roll',second).ok,false);
  r=require('../rebrand-acquisition').execute(g,'bob',{command:'choose-tm',sessionId:id,playerId:session.targetPlayerId,productId:task.options[0].id,expectedVersion:g.version,requestId:'choose:'+id},'now');
  assert.equal(r.ok,true,r.error);g=r.game;
 }
 assert.ok(g.state.classAcquisitions.every(s=>s.status==='completed'));assert.equal(g.state.classChangeRecords.length,2);
 assert.notEqual(g.state.players[1].trainerClass,g.state.players[2].trainerClass);assert.ok(g.state.classChangeRecords.every(r=>r.acquisition==='completed'));
});
test('personal Immunity removes one wheel while the other proceeds',()=>{
 const g=resolve(respond(production(),'Immunity'));assert.deepEqual(g.state.classAcquisitions.map(s=>s.targetPlayerId),['c']);
});
test('root undo requires reversing dependent wheel decisions first',()=>{
 let g=resolve(production());const root=g.undoFoundation.decisions.at(-1),id=g.state.classAcquisitions[0].id;
 g=command(g,'roll',id).game;assert.ok(require('../referee-resolution-undo').reason(g,root));
 const runtime=require('../rebrand-acquisition');g=runtime.reverse(g,g.rebrandUndo.at(-1).id);assert.equal(require('../referee-resolution-undo').reason(g,root),'');require('../referee-resolution-undo').reverse(g,root);assert.equal(g.state.classAcquisitions?.length||0,0);
});

test('shortfall supports one rival and single-Trainer Smokescreen',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 const g=resolve(respond(production(true),'Smokescreen'));assert.equal(g.state.classAcquisitions.length,1);
 assert.throws(()=>respond(production(),'Smokescreen'),/exactly one target/);
});
test('Teleport delays only one rival, then opens its Class wheel without another response window',()=>{
 let g=resolve(respond(production(),'Teleport'));assert.deepEqual(g.state.classAcquisitions.map(s=>s.targetPlayerId),['c']);
 const id=g.state.classAcquisitions[0].id;g=command(g,'roll',id).game;g.state.classAcquisitions[0].rolls.at(-1).result='Electrician';g=command(g,'lock',id).game;
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);
 g=resolve(g,'return');assert.deepEqual(g.state.classAcquisitions.filter(s=>s.status!=='completed').map(s=>s.targetPlayerId),['b']);
});

test('each wheel uses the shared Reroll response flow and consumes its Token exactly once',()=>{
 const runtime=require('../rebrand-acquisition');let g=resolve(production()),id=g.state.classAcquisitions[0].id;
 g=command(g,'roll',id).game;g.state.players[0].inventory.push({id:'reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const c={command:'reroll',sessionId:id,playerId:'a',tokenId:'reroll',expectedVersion:g.version,requestId:'vr-reroll'};
 let r=runtime.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.error);g=r.game;assert.equal(runtime.execute(g,'alice',c).duplicate,true);assert.equal(command(g,'lock',id).ok,false);
 g=passAll(g);const e=g.state.interactionEvents.find(e=>e.status==='open'&&e.payload?.tokenId==='reroll-token');
 r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version,requestId:'reroll-finish'},'now');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.state.classAcquisitions[0].rolls.length,2);assert.equal(g.state.classAcquisitions[1].rolls.length,0);assert.equal(g.state.players[0].inventory.filter(i=>i.id==='reroll').length,0);
 const confirm={command:'lock',sessionId:id,playerId:'a',expectedVersion:g.version,requestId:'host-lock'};
 r=runtime.execute(JSON.parse(JSON.stringify(g)),'host',confirm,'now');assert.equal(r.ok,true,r.error);assert.equal(runtime.execute(r.game,'host',confirm).duplicate,true);
});
test('authorized Class undo cannot bypass a phase advance or post-payout obligation',()=>{
 const boundary=require('../post-payout-boundary'),g=resolve(production());
 assert.ok(boundary.snapshotConflict(g,g.state));assert.equal(boundary.snapshotConflict(g,g.state,{allowClassDecisionUndo:true}),'');
 const next=structuredClone(g.state);next.phaseState['Kanto:G2']={currentPhase:'shop'};assert.ok(boundary.snapshotConflict(g,next,{allowClassDecisionUndo:true}));
 g.state.postPayoutProcedures=[{series:'Kanto',gym:2,status:'pending'}];assert.ok(boundary.snapshotConflict(g,g.state,{allowClassDecisionUndo:true}));
});
