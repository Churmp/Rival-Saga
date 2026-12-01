'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-chairs'),history=require('../completed-battle-targets');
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
const roll={gateId:'roster',sliceId:'musical-chairs',playerId:'a',series:'Kanto',gym:2};
function production(){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(3),'roster'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'musical-chairs')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:[{pokemonId:'a0'},{pokemonId:'b0'},{pokemonId:'c0'}]},'now');assert.equal(r.ok,true,r.reason);return r.game;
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




function finish(g,swapPlayerIds=[]){const e=g.state.interactionEvents.find(e=>e.status==='open'),c={command:'choose-chairs',playerId:'a',rollId:e.payload.chairsPending.rollId,activityId:e.id,swapPlayerIds,expectedVersion:g.version,requestId:'choice'};const r=require('../victory-road-rewards').execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);return {game:r.game,c};}
test('saved production shuffle is bijective, reload stable, optional swap and exact undo',()=>{
 const before=production(),g=resolve(before),e=g.state.interactionEvents[0];assert.ok(e.payload.chairsPending);assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);const plan=structuredClone(e.payload.chairsPlan);assert.deepEqual(plan.allocation.map(r=>r.pokemonId).sort(),['a0','b0','c0']);
 const done=finish(JSON.parse(JSON.stringify(g)),['b','c']).game;const expected=structuredClone(plan.allocation);[expected[1].pokemonId,expected[2].pokemonId]=[expected[2].pokemonId,expected[1].pokemonId];for(const r of expected)assert.equal(done.state.pokemonRecords.find(p=>p.id===r.pokemonId).trainerId,r.playerId);
 const d=done.undoFoundation.decisions.at(-1),u=require('../referee-resolution-undo');assert.equal(u.reason(done,d),'');u.reverse(done,d);assert.deepEqual(done.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(done.state.interactionEvents[0].payload.chairsPlan,plan);
});
test('keep results and duplicate confirmation never reshuffle or duplicate transfer',()=>{const g=resolve(production()),{game,c}=finish(g);const again=require('../victory-road-rewards').execute(game,'alice',c,'now');assert.equal(again.ok,true,again.reason);assert.equal(again.duplicate,true);assert.deepEqual(again.game.state,game.state);});
test('unauthorized choice, forged allocation, malformed swap and stale version rejected',()=>{const g=resolve(production()),{c}=finish(g),cmd=require('../victory-road-rewards');assert.equal(cmd.execute(g,'bob',c).status,403);for(const patch of [{swapPlayerIds:['a']},{swapPlayerIds:['a','a']},{swapPlayerIds:['a','missing']},{allocation:[]},{expectedVersion:0}])assert.equal(cmd.execute(g,'alice',{...c,...patch}).ok,false);});
test('one selection per available Trainer including roller; shortfalls accepted',()=>{const g=fixture();assert.equal(reward.choices(g.state,[{pokemonId:'a0'},{pokemonId:'b0'},{pokemonId:'c0'}]).length,3);assert.throws(()=>reward.choices(g.state,[{pokemonId:'b0'},{pokemonId:'b1'},{pokemonId:'c0'}]));g.state.pokemonRecords=[];assert.deepEqual(reward.choices(g.state,[]),[]);});
for(const type of ['substitute','victory-road-insurance-policy','victory-road-guardian-angel'])test(type+' sits out without consuming until confirmation and restores on undo',()=>{const g=production();if(type==='substitute')require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});else g.state.lingeringStatuses.push({id:'protect',type,status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});const original=structuredClone(g.state.lingeringStatuses),pending=resolve(g);assert.deepEqual(pending.state.lingeringStatuses,original);assert.ok(!pending.state.interactionEvents[0].payload.chairsPlan.allocation.some(r=>r.playerId==='b'));const done=finish(pending,['a','c']).game;assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');require('../referee-resolution-undo').reverse(done,done.undoFoundation.decisions.at(-1));assert.deepEqual(done.state.lingeringStatuses,original);});
test('Immunity excludes only its Trainer from both outgoing and incoming allocation',()=>{const pending=resolve(respond(production(),'Immunity'));assert.deepEqual(pending.state.interactionEvents[0].payload.chairsPlan.participants.map(p=>p.ownerId),['a','c']);const done=finish(pending).game;assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');});
test('Teleport delays whole redistribution and returns without another response window',()=>{let g=resolve(respond(production(),'Teleport'));for(const id of ['a','b','c'])assert.equal(g.state.pokemonRecords.find(p=>p.id===id+'0').trainerId,id);assert.ok(!g.state.interactionEvents.some(e=>e.payload.chairsPending));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);g=resolve(g);assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.chairsPlan.participants.length,3);g=finish(g).game;assert.equal(g.state.delayedEffects[0].status,'resolved');});
test('changed participant after shuffle fails safely without another draw',()=>{const g=resolve(production()),e=g.state.interactionEvents[0];g.state.pokemonRecords.find(p=>p.id==='b0').trainerId='c';const r=require('../victory-road-rewards').execute(g,'alice',{command:'choose-chairs',playerId:'a',rollId:e.payload.chairsPending.rollId,activityId:e.id,swapPlayerIds:[],expectedVersion:g.version,requestId:'stale'});assert.equal(r.ok,false);assert.match(r.reason,/participant changed/);});

test('exact records retain development and loans, transfer move grants, and clear private drafts',()=>{
 const game=fixture(),p=game.state.pokemonRecords.find(p=>p.id==='b0');p.effectBuffs=[{id:'permanent',type:'levelBonus',amount:2}];game.state.rosterLoans=[{pokemonId:'b0',originalLenderId:'c',status:'active'}];game.state.players.find(p=>p.id==='b').moveAccessGrants=[{id:'grant',pokemonRecordId:'b0',moves:['Surf'],duration:'permanent'}];game.state.teambuilder={buildsByPlayerId:{b:[{id:'build',slots:[{pokemonRecordId:'b0',moves:['Secret Move']}]}]}};
 const selected=reward.choices(game.state,['a0','b0','c0'].map(pokemonId=>({pokemonId}))),plan=reward.prepare(game,roll,selected,'now',{draw:()=>0}),result=reward.apply(game,roll,selected,'now',{chairsPlan:plan});const moved=result.state.pokemonRecords.find(p=>p.id==='b0');assert.equal(moved.trainerId,'a');assert.ok(moved.effectBuffs.some(b=>b.id==='permanent'));assert.ok(moved.effectBuffs.some(b=>b.transferredFromGrantId==='grant'));assert.deepEqual(result.state.rosterLoans,game.state.rosterLoans);assert.notEqual(result.state.teambuilder.buildsByPlayerId.b[0].slots[0].pokemonRecordId,'b0');assert.equal(result.state.teambuilder.buildsByPlayerId.a,undefined);
});
test('pending allocation stops automatic resolution and cannot be forged by a snapshot',()=>{const g=resolve(production()),e=g.state.interactionEvents[0];const advanced=require('../referee-auto-resolution').advance(g,e.id);assert.equal(advanced.steps.length,0);assert.equal(advanced.game.version,g.version);const forged=structuredClone(g.state);forged.interactionEvents[0].payload.chairsPlan.allocation.reverse();assert.ok(require('../referee-save-guard').snapshotConflict(g,forged));});
