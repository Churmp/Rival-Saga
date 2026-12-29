'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-loadout'),history=require('../completed-battle-targets');
function fixture(){
 const players=['a','b'].map(id=>({id,name:id,siteUserId:id==='a'?'alice':'bob',inventory:[],perks:id==='b'?['Clearance Hunter']:[]}));
 const pokemonRecords=players.flatMap(p=>Array.from({length:6},(_,i)=>({id:p.id+i,name:'Abra',trainerId:p.id,status:'Active',rosterType:'Active'})));
 const state={series:'Kanto',gym:2,currentPhase:'battle-results',seriesOrder:['Kanto','Johto'],players,pokemonRecords,lingeringStatuses:[],log:[],gymResults:[{id:'payout',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2},{playerId:'b',rank:1}]}],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},
  battleTeams:{'Kanto:G2':Object.fromEntries(players.map(p=>[p.id,{lockedSlots:pokemonRecords.filter(r=>r.trainerId===p.id).map(r=>({pokemonRecordId:r.id}))}]))},
  battleRecords:[{id:'result',series:'Kanto',gym:2,player1Id:'a',player2Id:'b',winnerId:'a',
   player1Pokemon:pokemonRecords.filter(p=>p.trainerId==='a').map(p=>({pokemonId:p.id})),
   player2Pokemon:pokemonRecords.filter(p=>p.trainerId==='b').map(p=>({pokemonId:p.id}))}]};
 return {version:1,members:[{userId:'host',role:'owner'}],state,battlePreparationReceipts:[{gymId:'Kanto:G2',requestId:'preview',broughtPokemonByPlayer:history.capturePreview(state,'Kanto:G2')}]};
}
const roll={gateId:'identity',sliceId:'perk-rebrand',playerId:'a',series:'Kanto',gym:2};
function production(){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(2),'identity'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('identity',2),'perk-rebrand')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:[{playerId:'b',perkKey:reward.candidates(r.game.state,true).find(p=>p.playerId==='b').perks[0].key}]},'now');assert.equal(r.ok,true,r.reason);return r.game;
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



test('production changes Perks, retains replay through source undo, and persists private results',()=>{
 const pending=production(),g=resolve(pending),saved=JSON.parse(JSON.stringify(g)),d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
 assert.equal(g.state.perkSystem.assignments.filter(a=>a.status==='active').length,1);assert.ok(g.victoryRoadLoadoutResults);
 assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.deepEqual(saved.state.players,pending.state.players);
 const replay=resolve(saved,'replay');assert.deepEqual(replay.state.players.map(p=>p.perks),g.state.players.map(p=>p.perks));
});
test('Immunity preserves targeted Perks',()=>{const g=resolve(respond(production(),'Immunity'));assert.deepEqual(g.state.players.find(p=>p.id==='b').perks,['Clearance Hunter']);});
test('Teleport applies only on return without opening responses',()=>{
 let g=resolve(respond(production(),'Teleport'));assert.equal(g.state.perkSystem,undefined);g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);assert.ok(resolve(g,'return').state.perkSystem);
});

test('Rookie Perk Rebrand redirects the Trainer and only the attacker chooses a replacement Perk',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 const game=production();
 game.state.players[0].perks=['Quest Log'];
 game.state.players.push({id:'c',name:'Charlie',inventory:[],perks:['Quest Log']},{id:'d',name:'Dana',inventory:[],perks:[]});
 const redirected=require('./rookie-reward-fixture')(game,'','c',['a','b','d']);
 const pending=resolve(redirected),event=pending.state.interactionEvents[0];
 assert.equal(event.payload.perkRedirectPending.targetPlayerId,'c');
 const api=require('../victory-road-perk-choice'),command={command:'choose-redirect-perk',playerId:'a',
   rollId:event.payload.rewardRollId,activityId:event.id,perkKey:event.payload.perkRedirectPending.perks[0].key,
   requestId:'select',expectedVersion:pending.version};
 assert.equal(api.execute(pending,'bob',command,'now').status,403);
 assert.equal(api.execute(pending,'alice',{...command,perkKey:event.payload.rewardCommitment.choices[0].perkKey},'now').ok,false);
 const result=api.execute(JSON.parse(JSON.stringify(pending)),'alice',command,'now');
 assert.ok(result.ok,result.reason);
 assert.ok(api.execute(result.game,'alice',command,'now').duplicate);
 assert.deepEqual(result.game.state.players[1].perks,['Clearance Hunter']);
 assert.equal(result.game.state.perkSystem.assignments.filter(a=>a.playerId==='c'&&a.status==='active').length,1);
 const undo=require('../referee-resolution-undo'),decision=result.game.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(result.game,decision),'');undo.reverse(result.game,decision);
 assert.deepEqual(result.game.state.players,pending.state.players);
});

test('Smokescreen waits for attacker Perk choice without reopening responses; authorization, reload, retry and undo',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);const pending=production();pending.state.players[0].perks=['Quest Log'];
 const redirected=respond(pending,'Smokescreen'),g=resolve(redirected),event=g.state.interactionEvents[0];assert.ok(event.payload.perkRedirectPending);assert.equal(g.state.perkSystem,undefined);const forged=structuredClone(g.state);forged.interactionEvents[0].payload.perkRedirectChoice={playerId:'a',perkKey:'forged'};assert.notEqual(require('../referee-save-guard').snapshotConflict(g,forged),'');
 const count=event.responses.length,api=require('../victory-road-perk-choice'),c={command:'choose-redirect-perk',playerId:'a',rollId:event.payload.rewardRollId,activityId:event.id,perkKey:event.payload.perkRedirectPending.perks[0].key,requestId:'choice',expectedVersion:g.version};
 assert.equal(api.execute(g,'bob',c,'now').status,403);assert.equal(api.execute(g,'alice',{...c,perkKey:'forged'},'now').ok,false);
 const result=api.execute(JSON.parse(JSON.stringify(g)),'alice',c,'now');assert.equal(result.ok,true,result.reason);assert.equal(result.game.state.interactionEvents[0].status,'resolved');assert.equal(result.game.state.interactionEvents[0].responses.length,count);assert.equal(result.game.state.interactionEvents[0].payload.perkRedirectPending,undefined);
 assert.deepEqual(result.game.state.players[1].perks,['Clearance Hunter']);assert.equal(result.game.state.perkSystem.assignments.filter(a=>a.playerId==='a'&&a.status==='active').length,1);assert.equal(api.execute(result.game,'alice',c,'now').duplicate,true);
 const undo=require('../referee-resolution-undo'),d=result.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(result.game,d),'');undo.reverse(result.game,d);assert.deepEqual(result.game.state.players,g.state.players);
});
test('Guardian protects an opposing Trainer and resolution retries cannot repeat the draw',()=>{
 const pending=production();pending.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
 const g=require('./choose-defensive-resource')(resolve(pending)),event=pending.state.interactionEvents[0];assert.deepEqual(g.state.players[1].perks,['Clearance Hunter']);assert.equal(g.victoryRoadLoadoutResults&&Object.keys(g.victoryRoadLoadoutResults).length,0);
 assert.equal(require('../guardian-choice').execute(g,require('../room-authority').trainerOwnerId(g,'b'),{activityId:event.id,playerId:'b',pokemonIds:['b'],expectedVersion:pending.version,requestId:'use-'+event.id}).duplicate,true);
});

test('Identity availability stays bounded to implemented rewards',()=>{const E=require('../victory-road-eligibility');const g=fixture(),eligible=E.forRoll(g,{...roll});assert.equal(eligible('perk-rebrand'),true);assert.equal(eligible('classy'),true);assert.equal(reward.supported({...roll,sliceId:'classy'}),false);assert.equal(reward.supported({...roll,gateId:'training'}),false);});

test('only the chosen Perk changes and a removed delayed Perk cannot consume Guardian',()=>{
 const pending=production();pending.state.players[1].perks.push('Quest Log');const result=resolve(pending);assert.ok(result.state.players[1].perks.includes('Quest Log'));assert.equal(result.state.perkSystem.assignments.filter(a=>a.status==='active').length,1);
 let delayed=resolve(respond(production(),'Teleport'));delayed.state.players[1].perks=[];delayed.state.gym=3;delayed.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};delayed.state.lingeringStatuses.push({id:'new-angel',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:2,payload:{uses:{}}});
 require('../victory-road-hostile-response').settleDelayed(delayed,delayed.state.delayedEffects[0],{log:[]},'return');const done=resolve(delayed,'missing');assert.deepEqual(done.state.lingeringStatuses.find(s=>s.id==='new-angel').payload.uses,{});assert.equal(done.state.perkSystem,undefined);
});
for(const protectedOwner of [false,true])test('Insurance Fraud settles a forced Perk replacement with Immunity '+protectedOwner,()=>{
  const game=production(),owner=game.state.players.find(p=>p.id==='b');
  owner.perks.push('Insurance Fraud');
  owner.balance=2000;
  const ready=protectedOwner?respond(game,'Immunity'):game;
  const resolved=resolve(ready);

  const saved=JSON.parse(JSON.stringify(resolved));
  assert.equal(saved.state.players.find(p=>p.id==='b').balance,protectedOwner?2000:5000);
  const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision);
  const restored=saved.state.players.find(p=>p.id==='b');
  assert.equal(restored.balance,2000);
  assert.deepEqual(restored.perks,owner.perks);
});

for(const delayed of [false,true])for(const protect of [false,true])test('Presence protects before Perk replacement draws with reload retry undo '+delayed+' '+protect,()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const before=structuredClone(g),staged=resolve(g,'presence-stage'),e=staged.state.interactionEvents.find(e=>e.status==='open');assert.deepEqual(g,before);assert.deepEqual(staged.state.players,g.state.players);assert.deepEqual(staged.victoryRoadLoadoutResults,g.victoryRoadLoadoutResults);assert.equal(staged.state.classStateByPlayerId.b.presence,2);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:e.id,protect,requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body);assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'bob',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(Object.keys(r.game.victoryRoadLoadoutResults||{}).length,protect?0:1);if(protect)assert.deepEqual(r.game.state.players,staged.state.players);
 const saved=JSON.parse(JSON.stringify(r.game)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.deepEqual(saved.state.players,staged.state.players);assert.equal(saved.state.classStateByPlayerId.b.presence,2);const replay=resolve(saved,'presence-replay');assert.deepEqual(replay.state.players,r.game.state.players);assert.deepEqual(replay.victoryRoadLoadoutResults,r.game.victoryRoadLoadoutResults);
});
