'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-waiver'),history=require('../completed-battle-targets');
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
const roll={gateId:'roster',sliceId:'waiver-claim',playerId:'a',series:'Kanto',gym:2};
function production(g=fixture()){
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(3),'roster'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'waiver-claim')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 const choices=g.state.players.filter(p=>p.id!=='a').map(p=>({pokemonId:p.id+'0'}));
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices},'now');assert.equal(r.ok,true,r.reason);return r.game;
}
function resolve(g,suffix=""){g=passAll(g);const e=g.state.interactionEvents.find(e=>e.status==='open');const r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version,requestId:'resolve-'+e.id+suffix},'now');assert.equal(r.ok,true,r.error);return r.game;}
test('Youngster Waiver Claim skips the sole leader and preserves their Substitute',()=>{
 const g=production(),s=g.state;
 Object.assign(s.players[0],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId={a:{className:'Youngster',instanceId:'young'}};
 for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='b'?5:1}];
 require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
 const pending=resolve(g);
 assert.deepEqual(pending.state.interactionEvents[0].payload.waiverPlan.released.map(p=>p.pokemonId),['c0']);
 const done=finish(pending,'c0').game;
 assert.equal(done.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');
 assert.deepEqual(done.state.lingeringStatuses,s.lingeringStatuses);
});

for(const protectedTarget of [false,true])test('Rookie Waiver Claim only offers actual releases after redirect, protection '+protectedTarget,()=>{
 const game=production();
 if(protectedTarget)require('../token-control-effects').resolveSubstitutePlacement(game.state,{targetPokemonId:'b1'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
 const saved=require('./rookie-reward-fixture')(game,'b0','b1',['b0','c1','a1']);
 const pending=JSON.parse(JSON.stringify(resolve(saved)));
 assert.deepEqual(pending.state.interactionEvents[0].payload.waiverPlan.released.map(p=>p.pokemonId),protectedTarget?['c0']:['b1','c0']);
 const {game:done,c}=finish(pending,protectedTarget?'c0':'b1');
 const api=require('../victory-road-rewards');
 assert.equal(api.execute(pending,'bob',c,'now').status,403);
 assert.equal(api.execute(pending,'alice',{...c,pokemonId:'b0'},'now').ok,false);
 assert.ok(api.execute(done,'alice',c,'now').duplicate);
 assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');
 assert.equal(done.state.pokemonRecords.find(p=>p.id==='b1').trainerId,protectedTarget?'b':'a');
 const undo=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,d),'');undo.reverse(done,d);
 assert.deepEqual(done.state.pokemonRecords,saved.state.pokemonRecords);
 assert.deepEqual(done.state.lingeringStatuses,saved.state.lingeringStatuses);
});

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





function finish(g,pokemonId){const e=g.state.interactionEvents.find(e=>e.status==='open'),c={command:'choose-waiver',playerId:'a',rollId:e.payload.waiverPending.rollId,activityId:e.id,pokemonId:pokemonId||e.payload.waiverPlan.released[0].pokemonId,expectedVersion:g.version,requestId:'claim-choice'};const r=require('../victory-road-rewards').execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);return {game:r.game,c};}
test('Backup Save keeps its owner and excludes the archived Pokémon from the Waiver Claim choice',()=>{
 const game=production();game.state.players.find(p=>p.id==='b').perks=['Backup Save'];
 const pending=resolve(game);assert.deepEqual(pending.state.interactionEvents[0].payload.waiverPlan.released.map(p=>p.pokemonId),['c0']);
 assert.equal(pending.state.pokemonRecords.find(p=>p.id==='b0').rosterType,'Active');
 const done=finish(JSON.parse(JSON.stringify(pending)),'c0').game;
 const saved=done.state.pokemonRecords.find(p=>p.id==='b0');assert.equal(saved.trainerId,'b');assert.equal(saved.legacyPool,'inactive');
 assert.equal(done.state.effectOperations.filter(op=>op.operationType==='backupSave').length,1);
 require('../referee-resolution-undo').reverse(done,done.undoFoundation.decisions.at(-1));
 assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').rosterType,'Active');
 assert.equal((done.state.effectOperations||[]).some(op=>op.operationType==='backupSave'),false);
});
test('with two remaining releases Alex can claim the rival’s Pokémon and leaves Alex’s own Pokémon released',()=>{
 const g=fixture();
 g.state.players.push({id:'d',name:'D',siteUserId:'d',inventory:[]});
 g.state.gymResults[0].placements.push({playerId:'d',rank:4});
 g.state.pokemonRecords.push({id:'d0',name:'Pikachu',trainerId:'d',status:'Active',rosterType:'Active'});
 Object.assign(g.state.players.find(p=>p.id==='b'),{perks:['Vulture'],balance:2000});
 const done=finish(resolve(production(g)),'c0').game;
 const offer=done.state.interactionEvents.find(e=>e.sourceType==='vulture-choice');
 assert.deepEqual(offer.payload.releasedIds,['b0','d0']);
 const command={command:'claim',requestId:'remaining',activityId:offer.id,playerId:'b',expectedVersion:done.version};
 const vulture=require('../perk-vulture');
 assert.equal(vulture.execute(done,'bob',{...command,pokemonId:'b0'},'now').status,409);
 const pick=vulture.execute(done,'bob',{...command,pokemonId:'d0'},'now');
 assert.ok(pick.ok,pick.error);
 const record=id=>pick.game.state.pokemonRecords.find(p=>p.id===id);
 assert.equal(record('b0').status,'Released');
 assert.equal(record('c0').trainerId,'a');
 assert.equal(record('d0').trainerId,'b');
 assert.equal(pick.game.state.players.find(p=>p.id==='b').balance,0);
});

test('the Victory Road boundary permits withdrawing only the unanswered Vulture offer of the reversed source',()=>{
 const g=production();
 Object.assign(g.state.players.find(p=>p.id==='b'),{perks:['Vulture'],balance:2500});
 const done=finish(resolve(g),'b0').game;
 const offer=done.state.interactionEvents.find(e=>e.sourceType==='vulture-choice');
 const source=done.undoFoundation.decisions.at(-1);
 const next={...done.state,interactionEvents:done.state.interactionEvents.filter(e=>e.id!==offer.id)};
 const boundary=require('../post-payout-boundary');
 assert.match(boundary.snapshotConflict(done,next),/pending interaction/);
 assert.match(boundary.snapshotConflict(done,done.state,{undoDecision:source}),/pending interaction/);
 assert.equal(boundary.snapshotConflict(done,next,{undoDecision:source}),'');
 done.state.interactionEvents.push({...offer,id:'another-offer'});
 assert.match(boundary.snapshotConflict(done,next,{undoDecision:source}),/pending interaction/);
 done.state.interactionEvents.pop();
 offer.payload.answered.push('b');
 assert.match(boundary.snapshotConflict(done,next,{undoDecision:source}),/pending interaction/);
});

for(const command of ['claim','pass'])test('Waiver Claim transfers first, then Vulture can '+command+' on the remaining rival release',()=>{
 const g=production(),vulture=require('../perk-vulture'),undo=require('../undo-commands');
 const holder=g.state.players.find(p=>p.id==='b');Object.assign(holder,{perks:['Vulture'],balance:2500});
 const mon=(game,id)=>game.state.pokemonRecords.find(p=>p.id===id);
 mon(g,'b0').ownerId='b';mon(g,'c0').effectBuffs=[{id:'original',type:'levelBonus',amount:2}];
 const pending=resolve(g);assert.ok(!pending.state.interactionEvents.some(e=>e.sourceType==='vulture-choice'));
 assert.equal(mon(pending,'b0').trainerId,'b');assert.equal(mon(pending,'c0').status,'Active');
 const {game:claimed,c}=finish(JSON.parse(JSON.stringify(pending)),'b0'),offer=claimed.state.interactionEvents.find(e=>e.sourceType==='vulture-choice');
 assert.deepEqual(offer.payload.releasedIds,['c0']);assert.equal(offer.payload.playerId,'b');
 assert.equal(mon(claimed,'b0').trainerId,'a');assert.equal(mon(claimed,'b0').ownerId,'a');assert.equal(mon(claimed,'c0').status,'Released');
 assert.equal(require('../victory-road-rewards').execute(claimed,'alice',c).duplicate,true);
 const choice={requestId:'vulture',expectedVersion:claimed.version,playerId:'b',activityId:offer.id,command,...(command==='claim'?{pokemonId:'c0'}:{})};
 assert.equal(vulture.execute(claimed,'bob',{...choice,command:'claim',pokemonId:'b0'},'now').status,409);
 const pick=vulture.execute(claimed,'bob',choice,'now');assert.equal(pick.ok,true,pick.error);
 const saved=JSON.parse(JSON.stringify(pick.game));assert.equal(vulture.execute(saved,'bob',choice,'retry').duplicate,true);
 assert.equal(mon(saved,'b0').trainerId,'a');assert.equal(mon(saved,'c0').trainerId,command==='claim'?'b':'c');
 assert.equal(mon(saved,'c0').status,command==='claim'?'Active':'Released');assert.deepEqual(mon(saved,'c0').effectBuffs,mon(g,'c0').effectBuffs);
 assert.equal(saved.state.players.find(p=>p.id==='b').balance,command==='claim'?500:2500);
 const [source,reaction]=saved.undoFoundation.decisions.slice(-2);
 const correct=(game,d)=>undo.execute(game,'host',{command:'undo',decisionId:d.id,expectedVersion:game.version,requestId:'undo-'+d.id},'later');
 assert.equal(correct(saved,source).ok,false);
 const reopened=correct(saved,reaction);assert.equal(reopened.ok,true,reopened.error);assert.equal(mon(reopened.game,'b0').trainerId,'a');assert.equal(mon(reopened.game,'c0').status,'Released');
 const restored=correct(reopened.game,source);assert.equal(restored.ok,true,restored.error);assert.deepEqual(restored.game.state.pokemonRecords,g.state.pokemonRecords);
 assert.ok(!restored.game.state.interactionEvents.some(e=>e.sourceType==='vulture-choice'));
 const root=restored.game.state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');
 assert.ok(root.payload.waiverPending);assert.equal(root.payload.waiverPokemonId,undefined);
 const revised=require('../victory-road-rewards').execute(restored.game,'alice',{
  ...c,pokemonId:'c0',requestId:'corrected-claim',expectedVersion:restored.game.version
 },'replay');
 assert.ok(revised.ok,revised.reason);
 assert.equal(mon(revised.game,'c0').trainerId,'a');
 assert.equal(mon(revised.game,'b0').status,'Released');
 assert.ok(!revised.game.state.interactionEvents.some(e=>e.sourceType==='vulture-choice'&&e.status==='open'));
});
test('Waiver Claim offers no Vulture when only the holder’s own release remains or protection leaves nothing to recover',()=>{
 for(const protectedTarget of [false,true]){
  const g=production();Object.assign(g.state.players.find(p=>p.id==='b'),{perks:['Vulture'],balance:2000});
  if(protectedTarget)require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=>'sub'});
  const done=finish(resolve(g),'c0').game;
  assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').status,protectedTarget?'Active':'Released');
  assert.ok(!done.state.interactionEvents.some(e=>e.sourceType==='vulture-choice'));
  assert.equal(done.state.players.find(p=>p.id==='b').balance,2000);
 }
});
test('production release plus one exact claim preserves development, loan and private draft boundaries; retry/reload/undo',()=>{const g=production();g.state.pokemonRecords.find(p=>p.id==='b0').effectBuffs=[{id:'buff',type:'levelBonus',amount:2}];g.state.players.find(p=>p.id==='b').moveAccessGrants=[{id:'grant',pokemonRecordId:'b0',moves:['Surf'],duration:'permanent'}];g.state.rosterLoans=[{pokemonId:'b0',originalLenderId:'c',status:'active'}];g.state.teambuilder={buildsByPlayerId:{b:[{id:'build',slots:[{pokemonRecordId:'b0',moves:['Secret Move']}]}]}};const before=structuredClone(g),pending=resolve(g);assert.deepEqual(pending.state.pokemonRecords,before.state.pokemonRecords);const {game,c}=finish(JSON.parse(JSON.stringify(pending)),'b0');const p=game.state.pokemonRecords.find(p=>p.id==='b0'),released=game.state.pokemonRecords.find(p=>p.id==='c0');assert.equal(p.trainerId,'a');assert.equal(p.status,'Active');assert.equal(p.releasedByEffectId,undefined);assert.ok(p.effectBuffs.some(b=>b.id==='buff'));assert.ok(p.effectBuffs.some(b=>b.transferredFromGrantId==='grant'));assert.equal(released.status,'Released');assert.equal(released.trainerId,'c');assert.equal(released.releaseReason,'Waiver Claim');assert.deepEqual(game.state.rosterLoans,before.state.rosterLoans);assert.equal(game.state.teambuilder.buildsByPlayerId.a,undefined);assert.equal(require('../victory-road-rewards').execute(game,'alice',c).duplicate,true);const d=game.undoFoundation.decisions.at(-1),u=require('../referee-resolution-undo');assert.equal(u.reason(game,d),'');u.reverse(game,d);assert.deepEqual(game.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(game.state.teambuilder,before.state.teambuilder);});
for(const type of ['substitute','victory-road-insurance-policy','victory-road-guardian-angel'])test(type+' excludes its protected Pokémon from release and acquisition',()=>{const g=production();if(type==='substitute')require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});else g.state.lingeringStatuses.push({id:'protect',type,status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});const original=structuredClone(g.state.lingeringStatuses),staged=resolve(g),pending=type==='substitute'?staged:require('./choose-defensive-resource')(staged);assert.deepEqual(pending.state.interactionEvents[0].payload.waiverPlan.released.map(p=>p.pokemonId),['c0']);const done=finish(pending).game;assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.equal(done.state.pokemonRecords.find(p=>p.id==='b0').status,'Active');require('../referee-resolution-undo').reverse(done,done.undoFoundation.decisions.at(-1));assert.deepEqual(done.state.lingeringStatuses,original);});
test('Immunity protects only its owner; one claim still occurs',()=>{const g=resolve(respond(production(),'Immunity'));assert.deepEqual(g.state.interactionEvents[0].payload.waiverPlan.released.map(p=>p.pokemonId),['c0']);const done=finish(g).game;assert.equal(done.state.pokemonRecords.find(p=>p.id==='c0').trainerId,'a');});
test('Teleport is illegal against Waiver Claim without spending or changing its sequence',()=>{
 let g=production();g.state.players.find(p=>p.id==='b').inventory.push({id:'tele',name:'Teleport',type:'TOKEN',tokenDefinitionId:'teleport'});
 const P=require('../referee-priority');
 for(let i=0;i<8;i++){const e=g.state.interactionEvents[0],step=P.currentInteractionPromptStep(e),seat=P.ensureInteractionPromptPriority(e,step,g.state).currentPriorityPlayerId;
  if(seat==='b'){const before=structuredClone(g),r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId:'b',inventoryRecordId:'tele',requestId:'illegal-teleport',expectedVersion:g.version},'now');assert.equal(r.ok,false);assert.match(r.error,/cannot postpone/);assert.deepEqual(g,before);assert.throws(()=>require('../victory-road-hostile-response').delay(g,e,{},null,'now'),/cannot postpone/);return;}
  const passed=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:seat,requestId:'pass-'+i,expectedVersion:g.version},'now');assert.equal(passed.ok,true,passed.error);g=passed.game;
 }throw Error('Missing responder');
});
test('Tax Season shares the same Teleport timing restriction; other roots are unchanged',()=>{const E=require('../token-control-effects');for(const sliceId of ['tax-season','waiver-claim'])assert.ok(E.teleportRewardTimingReason({sourceType:'victory-road-hostile',payload:{rewardCommitment:{sliceId}}}));assert.equal(E.teleportRewardTimingReason({sourceType:'victory-road-hostile',payload:{rewardCommitment:{sliceId:'loan-shark'}}}),'');});
test('all protected completes without acquisition, while legal shortfalls need no replacements',()=>{const g=production();for(const targetPokemonId of ['b0','c0'])require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId},{series:'Kanto',gym:2,makeId:()=>targetPokemonId+'sub'});const done=resolve(g);assert.equal(done.victoryRoad.rolls[0].rewardStatus,'completed');assert.deepEqual(done.state.pokemonRecords,g.state.pokemonRecords);const f=fixture();f.state.pokemonRecords=f.state.pokemonRecords.filter(p=>p.trainerId!=='c');assert.deepEqual(reward.choices(f.state,'a',[{pokemonId:'b0'}]),[{pokemonId:'b0'}]);});
test('unauthorized, forged and stale acquisition choices reject; auto resolution waits',()=>{const g=resolve(production()),e=g.state.interactionEvents[0],c={command:'choose-waiver',playerId:'a',rollId:e.payload.waiverPending.rollId,activityId:e.id,pokemonId:'b0',expectedVersion:g.version,requestId:'bad'},cmd=require('../victory-road-rewards');assert.equal(cmd.execute(g,'bob',c).status,403);assert.equal(cmd.execute(g,'alice',{...c,pokemonId:'b1'}).ok,false);const forged=structuredClone(g.state);forged.interactionEvents[0].payload.waiverPlan.released.push({pokemonId:'b1',ownerId:'b'});assert.ok(require('../referee-save-guard').snapshotConflict(g,forged));assert.equal(require('../referee-auto-resolution').advance(g,e.id).steps.length,0);g.state.pokemonRecords.find(p=>p.id==='b0').trainerId='c';assert.equal(cmd.execute(g,'alice',c).ok,false);});

test('after Vulture passes the former owner can pay the Center to restore the remaining Waiver release',()=>{
 const initial=production();
 Object.assign(initial.state.pokemonRecords.find(p=>p.id==='b0'),{name:'Rotom-Wash',currentSpecies:'Rotom-Wash'});
 Object.assign(initial.state.players.find(p=>p.id==='c'),{perks:['Vulture'],balance:2500});
 const waiver=finish(resolve(initial),'c0').game;
 const offer=waiver.state.interactionEvents.find(e=>e.sourceType==='vulture-choice');
 const pass=require('../perk-vulture').execute(waiver,'charlie',{command:'pass',playerId:'c',activityId:offer.id,requestId:'pass-before-center',expectedVersion:waiver.version},'pass');
 assert.ok(pass.ok,pass.error);
 const g=pass.game;
 g.state.gym=3;g.state.currentPhase='action';g.state.phaseState['Kanto:G3']={currentPhase:'action'};g.state.players.find(p=>p.id==='b').balance=20000;
 g.state.pokemonCenterSessions=[{id:'center',playerId:'b',series:'Kanto',gym:3,status:'active',centerCredit:0,actionVisitId:'visit',services:[]}];
 const gym=require('../provisional-declaration-runtime').actionGymState(g.state,{create:true});gym.turnOrderPlayerIds=['b'];gym.actionOperations=[{id:'op',status:'resolving',playerId:'b',linkedFeatureSessionId:'center'}];gym.activeActionOperationId='op';
 const r=require('../pokemon-center-commands').execute(g,'bob',{command:'restore',playerId:'b',pokemonId:'b0',requestId:'restore-road',expectedVersion:g.version},'restore');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='b0').status,'Active');assert.ok(r.game.state.players.find(p=>p.id==='b').balance<20000);
});
test('Smokescreen rejects multi-target Waiver Claim and accepts a single-target shortfall',()=>{const g=production(),e=g.state.interactionEvents[0],response={playerId:'b',respondingToPromptId:'event:'+e.id,smokescreenWheelResultPlayerId:'b'},smoke=require('../referee-smokescreen');assert.throws(()=>smoke.validate(g.state,e,response),/exactly one target/);const single=structuredClone(e);single.payload.rewardCommitment.choices=[{pokemonId:'b0'}];single.payload.targetPokemonIds=['b0'];single.payload.targetPokemonId='b0';assert.equal(smoke.plan(g,single,response,'',true).keptOriginalTarget,true);});

test('Insurance Fraud settles actual roster losses for waiver and restores eligibility on undo',()=>{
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

for(const delayed of [false])for(const protect of [false,true])test('Waiver handles delegated Presence before release preview and preserves spending '+delayed+' '+protect,()=>{
 let g=production();if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const staged=resolve(g),e=staged.state.interactionEvents.find(e=>e.payload.presencePending);assert.ok(e);assert.equal(e.payload.waiverPlan,undefined);assert.deepEqual(staged.state.pokemonRecords,g.state.pokemonRecords);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:e.id,protect,pokemonIds:protect?['b0']:[],requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body);assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'bob',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
 const plan=r.game.state.interactionEvents.find(e=>e.payload.waiverPlan).payload.waiverPlan;assert.equal(plan.released.some(p=>p.pokemonId==='b0'),!protect);const done=finish(JSON.parse(JSON.stringify(r.game))).game;assert.equal(done.state.classStateByPlayerId.b.presence,protect?1:2);if(protect)assert.deepEqual(done.state.pokemonRecords.find(p=>p.id==='b0'),g.state.pokemonRecords.find(p=>p.id==='b0'));const u=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);assert.equal(u.reason(done,d),'');u.reverse(done,d);assert.deepEqual(done.state.pokemonRecords,g.state.pokemonRecords);assert.equal(done.state.classStateByPlayerId.b.presence,2);
});
