'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-roster-roulette'),history=require('../completed-battle-targets');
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
const roll={gateId:'roster',sliceId:'roster-roulette',playerId:'a',series:'Kanto',gym:2};

function complete(){const g=fixture();g.state.players=g.state.players.slice(0,2);g.battlePreparationReceipts[0].broughtPokemonByPlayer=g.battlePreparationReceipts[0].broughtPokemonByPlayer.slice(0,2);return g;}
test('binds completed exact brought identities, excluding unbrought roster additions',()=>{const g=complete(),before=structuredClone(g),result=reward.source(g,roll);assert.equal(result.choices.length,12);assert.ok(result.historicalBattleSourceId);assert.deepEqual(g,before);g.state.pokemonRecords.push({id:'extra',name:'Abra',trainerId:'a',status:'Active',rosterType:'Active'});assert.ok(!reward.source(g,roll).choices.some(p=>p.pokemonId==='extra'));});
test('requires completed server-captured Battle provenance',()=>{const g=complete();g.battlePreparationReceipts=[];assert.throws(()=>reward.source(g,roll),/server-captured/);const h=complete();h.state.phaseState['Kanto:G2'].currentPhase='battle';assert.throws(()=>reward.source(h,roll),/not completed/);});
test('binds current owners and omits unavailable, rental and ambiguous identities',()=>{const g=complete();g.state.pokemonRecords.find(p=>p.id==='b0').trainerId='a';g.state.pokemonRecords.find(p=>p.id==='b1').status='Released';g.state.pokemonRecords.find(p=>p.id==='b2').rental=true;g.state.pokemonRecords.push({...g.state.pokemonRecords.find(p=>p.id==='b3')});const result=reward.source(g,roll);assert.equal(result.choices.find(p=>p.pokemonId==='b0').ownerId,'a');for(const id of ['b1','b2','b3'])assert.ok(!result.choices.some(p=>p.pokemonId===id));});
test('Ceasefire contributes no eligible forced-trade targets',()=>{const g=complete();g.state.modifierInstances=[{instanceId:'cease',modifierId:'ceasefire',gymKey:'Kanto:G2',status:'active',parameters:{}}];assert.deepEqual(reward.source(g,roll).choices,[]);});

function production(gate='roster',rank=3){
 const g=fixture();g.state.gymResults[0].placements[0].rank=rank;g.state.battleRecords=[];for(let i=0;i<3;i++)for(let j=i+1;j<3;j++){const a=g.state.players[i].id,b=g.state.players[j].id;g.state.battleRecords.push({id:a+b,series:'Kanto',gym:2,player1Id:a,player2Id:b,winnerId:a,player1Pokemon:g.state.pokemonRecords.filter(p=>p.trainerId===a).map(p=>({pokemonId:p.id})),player2Pokemon:g.state.pokemonRecords.filter(p=>p.trainerId===b).map(p=>({pokemonId:p.id}))});}const L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(rank),gate),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool(gate,rank),'roster-roulette')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:[]},'now');assert.equal(r.ok,true,r.reason);return r.game;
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





function finish(g,groupId){const e=g.state.interactionEvents.find(e=>e.status==='open'),c={command:'choose-roulette',playerId:'a',rollId:e.payload.roulettePending.rollId,activityId:e.id,groupId:groupId||e.payload.roulettePlan.groups[0].id,expectedVersion:g.version,requestId:'group'};const r=require('../victory-road-rewards').execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);return {game:r.game,c};}
test('production groups preserve exact records, reload choice, retries and undo',()=>{const before=production(),g=resolve(before),plan=g.state.interactionEvents[0].payload.roulettePlan;assert.equal(plan.groups.length,3);assert.ok(plan.groups.every(p=>p.pokemonIds.length===6));assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);const {game,c}=finish(JSON.parse(JSON.stringify(g)),plan.groups[1].id);for(const id of plan.groups[1].pokemonIds)assert.equal(game.state.pokemonRecords.find(p=>p.id===id).trainerId,'a');for(const p of game.state.players)assert.equal(game.state.pokemonRecords.filter(r=>r.trainerId===p.id).length,6);assert.equal(require('../victory-road-rewards').execute(game,'alice',c).duplicate,true);const d=game.undoFoundation.decisions.at(-1),u=require('../referee-resolution-undo');assert.equal(u.reason(game,d),'');u.reverse(game,d);assert.deepEqual(game.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(game.state.interactionEvents[0].payload.roulettePlan,plan);});
test('partial protection produces equal base groups and extras matching contributions',()=>{const g=production();require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});const pending=resolve(g),plan=pending.state.interactionEvents[0].payload.roulettePlan;assert.equal(plan.baseSize,5);assert.deepEqual(plan.quotas.map(q=>q.count),[6,5,6]);assert.deepEqual(plan.extras.map(q=>q.pokemonIds.length),[1,0,1]);const done=finish(pending).game;assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(new Set(done.state.pokemonRecords.map(p=>p.id)).size,18);for(const id of ['a','b','c'])assert.equal(done.state.pokemonRecords.filter(p=>p.trainerId===id&&p.status==='Active').length,6);});
test('Immunity protects its Trainer while other participants redistribute',()=>{const g=resolve(respond(production(),'Immunity'));assert.deepEqual(g.state.interactionEvents[0].payload.roulettePlan.quotas.map(q=>q.playerId),['a','c']);const done=finish(g).game;assert.equal(done.state.pokemonRecords.filter(p=>p.id.startsWith('b')&&p.trainerId==='b').length,6);});
test('Teleport defers entire exchange and returns to a saved group choice without responses',()=>{let g=resolve(respond(production(),'Teleport'));assert.ok(!g.state.interactionEvents.some(e=>e.payload.roulettePending));for(const p of g.state.pokemonRecords)assert.equal(p.trainerId,p.id[0]);g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);g=resolve(g);assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.roulettePlan.participants.length,18);g=finish(g).game;assert.equal(g.state.delayedEffects[0].status,'resolved');});
test('Insurance and Guardian owner choices precede shuffle; independent Trainers can choose',()=>{let g=production();for(const id of ['b','c'])g.state.lingeringStatuses.push({id:'insurance-'+id,type:'victory-road-insurance-policy',status:'active',targetPlayerId:id,series:'Kanto',gym:1,payload:{uses:{}}});g.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});g=resolve(g);for(const [id,user] of [['b','bob'],['c','charlie']]){const e=g.state.interactionEvents[0];assert.equal(e.payload.insurancePending.playerId,id);assert.ok(!e.payload.roulettePlan);const r=require('../insurance-choice').execute(g,user,{activityId:e.id,playerId:id,pokemonIds:[id+'0'],requestId:'insurance-'+id,expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;}const e=g.state.interactionEvents[0];assert.equal(e.payload.guardianPending.playerId,'b');const r=require('../guardian-choice').execute(g,'bob',{activityId:e.id,playerId:'b',pokemonIds:['b1'],requestId:'angel',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;assert.deepEqual(g.state.interactionEvents[0].payload.roulettePlan.quotas.map(q=>q.count),[6,4,5]);const done=finish(g).game;for(const id of ['b0','b1','c0'])assert.equal(done.state.pokemonRecords.find(p=>p.id===id).trainerId,id[0]);require('../referee-resolution-undo').reverse(done,done.undoFoundation.decisions.at(-1));assert.ok(done.state.lingeringStatuses.every(s=>Object.keys(s.payload.uses).length===0));});
test('forged group, unauthorized choice, stale state and browser allocation edits reject',()=>{const g=resolve(production()),e=g.state.interactionEvents[0],c={command:'choose-roulette',playerId:'a',rollId:e.payload.roulettePending.rollId,activityId:e.id,groupId:'group-0',expectedVersion:g.version,requestId:'bad'},cmd=require('../victory-road-rewards');assert.equal(cmd.execute(g,'bob',c).status,403);assert.equal(cmd.execute(g,'alice',{...c,groupId:'unknown'}).ok,false);assert.equal(cmd.execute(g,'alice',{...c,allocation:[]}).ok,false);const forged=structuredClone(g.state);forged.interactionEvents[0].payload.roulettePlan.groups.reverse();assert.ok(require('../referee-save-guard').snapshotConflict(g,forged));assert.equal(require('../referee-auto-resolution').advance(g,e.id).steps.length,0);g.state.pokemonRecords[0].trainerId='c';assert.equal(cmd.execute(g,'alice',c).ok,false);});

test('five-player 29-Pokémon pool creates five groups of five plus four extras without losses',()=>{const g=fixture();g.state.players=['a','b','c','d','e'].map(id=>({id,name:id}));g.state.pokemonRecords=g.state.players.flatMap(p=>Array.from({length:6},(_,i)=>({id:p.id+i,name:'Abra',trainerId:p.id,status:'Active',rosterType:'Active'})));const selected=g.state.pokemonRecords.map(p=>({pokemonId:p.id,ownerId:p.trainerId}));const plan=reward.prepare(g,roll,selected,'now',{excludedPokemonIds:['e0'],draw:()=>0});assert.equal(plan.groups.length,5);assert.ok(plan.groups.every(g=>g.pokemonIds.length===5));assert.deepEqual(plan.extras.map(e=>e.pokemonIds.length),[1,1,1,1,0]);const r=reward.apply(g,roll,selected,'now',{roulettePlan:plan,rouletteGroup:plan.groups[4].id});for(const p of g.state.players)assert.equal(r.state.pokemonRecords.filter(r=>r.trainerId===p.id&&r.status==='Active').length,6);assert.equal(r.state.pokemonRecords.find(p=>p.id==='e0').trainerId,'e');});
test('revealed groups do not allow a paid wheel reshuffle',()=>{const g=resolve(production()),r=require('../victory-road-roll-commands').execute(g,'alice',{command:'reroll',spinStage:'slice',playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId:'reshuffle'},'now');assert.equal(r.ok,false);});

for(const rank of [4,5])test('Chaos Roster Roulette production, protected quotas, reload and correction placement '+rank,()=>{
 const original=production('chaos',rank);require('../token-control-effects').resolveSubstitutePlacement(original.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
 const pending=resolve(original),plan=pending.state.interactionEvents[0].payload.roulettePlan;assert.equal(pending.victoryRoad.rolls[0].gateId,'chaos');assert.deepEqual(plan.quotas.map(q=>q.count),[6,5,6]);
 const {game,c}=finish(JSON.parse(JSON.stringify(pending)));assert.equal(game.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(new Set(game.state.pokemonRecords.map(p=>p.id)).size,18);for(const p of game.state.players)assert.equal(game.state.pokemonRecords.filter(r=>r.trainerId===p.id).length,6);
 assert.equal(require('../victory-road-rewards').execute(game,'alice',c).duplicate,true);const u=require('../referee-resolution-undo'),d=game.undoFoundation.decisions.at(-1);assert.equal(u.reason(game,d),'');u.reverse(game,d);assert.deepEqual(game.state.pokemonRecords,original.state.pokemonRecords);
});
test('Chaos Roulette retains whole-exchange Teleport and no response window on return',()=>{
 let g=resolve(respond(production('chaos',5),'Teleport'));assert.ok(!g.state.interactionEvents.some(e=>e.payload.roulettePending));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);g=finish(resolve(g)).game;assert.equal(g.state.delayedEffects[0].status,'resolved');
});

for(const eventId of ['final-cut','roster-roulette'])test('Best Friend stays with its owner through '+eventId+' Event, reload and restart',()=>{
 const g=complete();g.latestCompletedBattleTargets=reward.source(g,roll).battleSource;Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'b0'}};
 g.state.gymResults.push({key:'Kanto:G1',finalizedAt:'prior'});g.state.players.forEach((p,i)=>p.seriesPerformance=[{label:'Kanto',sagaPoints:i}]);
 const row={id:'event-'+eventId,eventId,series:'Kanto',gym:2,timing:'gym-opening',status:'scheduled'};g.gymEventEngine={procedures:[row]};const before=structuredClone(g.state.pokemonRecords),api=require('../event-roster');api.act(g,row,{command:'advance'},'now',()=>.999);
 let current=g.gymEventEngine.procedures[0];assert.equal(current.rosterEvent.plan.participants.some(p=>p.pokemonId==='b0'),false);
 while(current.status!=='completed'){const s=current.rosterEvent;const target=s.plan.participants.find(p=>!s.choices.some(c=>c.pokemonId===p.pokemonId));api.act(g,current,{command:'cut-pick',playerId:s.order[s.choices.length],targetId:target.pokemonId},'now',()=>.999);current=g.gymEventEngine.procedures[0];}
 const saved=JSON.parse(JSON.stringify(g));assert.deepEqual(saved.state.pokemonRecords.find(p=>p.id==='b0'),before.find(p=>p.id==='b0'));api.act(saved,saved.gymEventEngine.procedures[0],{command:'roster-restart'},'later',()=>.999);assert.deepEqual(saved.state.pokemonRecords,before);
});

for(const delayed of [false,true])test('Best Friend excluded from roster-roulette '+(delayed?'delayed return':'initial allocation')+' through confirmation and undo',()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'b0'}};
 if(delayed)require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 const before=structuredClone(g.state.pokemonRecords),pending=resolve(g),event=pending.state.interactionEvents.find(e=>e.status==='open');assert.equal(event.payload.roulettePlan.participants.some(p=>p.pokemonId==='b0'),false);
 const {game,c}=finish(JSON.parse(JSON.stringify(pending))),saved=JSON.parse(JSON.stringify(game));assert.deepEqual(saved.state.pokemonRecords.find(p=>p.id==='b0'),before.find(p=>p.id==='b0'));assert.equal(require('../victory-road-rewards').execute(saved,'alice',c,'retry').duplicate,true);
 const d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,before);
});

test('Insurance Fraud settles actual roster losses for roster-roulette and restores eligibility on undo',()=>{
 const before=production();for(const p of before.state.players){p.perks=['Insurance Fraud'];p.balance=200;}
 const pending=resolve(before);
 assert.ok(!(pending.state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));
 const done=finish(pending).game;
 const recipients=before.state.players.filter(p=>p.id!=='a'&&before.state.pokemonRecords.some(old=>old.trainerId===p.id&&
   done.state.pokemonRecords.some(now=>now.id===old.id&&(now.trainerId!==old.trainerId||now.status==='Released')))).map(p=>p.id);
 assert.deepEqual((done.state.moneyLedger||[]).filter(r=>r.sourceType==='insurance-fraud').map(r=>r.playerId).sort(),recipients.sort());
 for(const p of done.state.players)assert.equal(p.balance,recipients.includes(p.id)?3200:200);
 const saved=JSON.parse(JSON.stringify(done)),d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
 assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
 assert.ok(saved.state.players.every(p=>p.balance===200));assert.ok(!(saved.state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));
});

for(const gate of ['roster','chaos'])for(const delayed of [false,true])for(const protect of [false,true])test('Presence Roulette preserves contributions and saved allocations '+gate+' '+delayed+' '+protect,()=>{
 let g=production(gate,gate==='chaos'?5:3);if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const staged=resolve(g),e=staged.state.interactionEvents.find(e=>e.status==='open');assert.equal(e.payload.roulettePlan,undefined);assert.ok(e.payload.presencePending);assert.deepEqual(staged.state.pokemonRecords,g.state.pokemonRecords);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:e.id,protect,pokemonIds:protect?['b0','b1']:[],requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body);assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'bob',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
 const plan=structuredClone(r.game.state.interactionEvents.find(e=>e.status==='open').payload.roulettePlan);assert.equal(plan.quotas.find(q=>q.playerId==='b').count,protect?4:6);assert.equal(plan.participants.length,protect?16:18);
 const done=finish(JSON.parse(JSON.stringify(r.game))).game;assert.equal(done.state.classStateByPlayerId.b.presence,protect?0:2);for(const id of ['a','b','c'])assert.equal(done.state.pokemonRecords.filter(p=>p.trainerId===id).length,6);if(protect)for(const id of ['b0','b1'])assert.equal(done.state.pokemonRecords.find(p=>p.id===id).trainerId,'b');
 const u=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);assert.equal(u.reason(done,d),'');u.reverse(done,d);assert.deepEqual(done.state.pokemonRecords,staged.state.pokemonRecords);assert.equal(done.state.classStateByPlayerId.b.presence,2);assert.deepEqual(done.state.interactionEvents.find(row=>row.id===e.id).payload.roulettePlan,plan);
});
