'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const reward=require('../victory-road-total-embargo'),effects=require('../token-control-effects');
const roll={id:'reward',gateId:'control',sliceId:'total-embargo',playerId:'a',sliceAcceptedAt:'yes'};
function fixture(){return {state:{series:'Kanto',gym:2,seriesOrder:['Kanto','Johto'],players:[{id:'a',inventory:[]},{id:'b',inventory:[]}],pokemonRecords:[],lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results'}},log:[]}};}
function apply(g=fixture()){g.state=reward.apply(g,roll,[{playerId:'b'}],'now').state;return g;}
test('one exact rival is required, with no client-provided timing or self target',()=>{
 for(const choices of [[],[{playerId:'a'}],[{playerId:'b',durationGyms:9}],[{playerId:'missing'}]])assert.throws(()=>reward.apply(fixture(),roll,choices,'now'));
 const g=fixture(),before=structuredClone(g);apply(g);assert.equal(before.state.lingeringStatuses.length,0);
});
test('scheduled Total Embargo blocks next Gym only and preserves existing inventory',()=>{
 const g=apply(),before=structuredClone(g.state.players);assert.equal(effects.playerHasEmbargo(g.state,'b'),false);
 require('../referee-lifecycle').settle(g.state,'current-end');assert.equal(g.state.lingeringStatuses[0].status,'active');
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'action'};
 assert.equal(effects.playerHasEmbargo(g.state,'b'),true);assert.equal(effects.playerHasEmbargo(g.state,'a'),false);
 const guard=require('../embargo-transaction-guard');assert.match(guard.conflict(g,{transactions:[{id:'trade',fromPlayerId:'a',toPlayerId:'b',status:'pendingAcceptance'}]}),/Embargo/);
 assert.equal(guard.conflict(g,{moneyLedger:[{id:'system-payment'}]}),'');assert.deepEqual(g.state.players,before);
 g.state.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};require('../referee-lifecycle').settle(g.state,'end');
 assert.equal(effects.playerHasEmbargo(g.state,'b'),false);assert.equal(g.state.lingeringStatuses[0].status,'expired');
});
test('Gym 9 scheduling remains inactive until the next Series',()=>{
 const g=fixture();g.state.gym=9;apply(g);assert.equal(effects.playerHasEmbargo(g.state,'b'),false);
 g.state.series='Johto';g.state.gym=1;assert.equal(effects.playerHasEmbargo(g.state,'b'),true);
 g.state.gym=2;assert.equal(effects.playerHasEmbargo(g.state,'b'),false);
});
test('personal exclusion leaves no lock and Guardian prevents one Trainer effect',()=>{
 const g=fixture();assert.equal(reward.apply(g,roll,[{playerId:'b'}],'now',{excludedPlayerIds:['b']}).state.lingeringStatuses.length,0);
 g.state.lingeringStatuses.push({id:'guardian',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
 assert.equal(reward.apply(g,roll,[{playerId:'b'}],'now',{guardianChoices:{b:['b']}}).state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo).length,0);
});
test('status patch supports persistent undo and rejects forged removal',()=>{
 const g=fixture(),r=reward.apply(g,roll,[{playerId:'b'}],'now');g.state=JSON.parse(JSON.stringify(r.state));
 const training=require('../victory-road-training');assert.ok(training.snapshotConflict(g,{...g.state,lingeringStatuses:[]}));
 assert.deepEqual(training.reverse(g.state,r.patch).lingeringStatuses,[]);
});

test('actual Series transition retains scheduled Embargo for the next Gym',()=>{
 const g=require('./series-transition-fixture')();g.state.players.push({id:'b',name:'B',inventory:[]});g.state.seriesCarryoverChoices.Kanto.b={pokemonIds:[]};g.victoryRoad.rolls.push({series:'Kanto',gym:9,playerId:'b',resultId:'r9',stage:'completed'});
 g.state=reward.apply(g,roll,[{playerId:'b'}],'now').state;
 Object.assign(g.state.players.find(p=>p.id==='b'),{perks:['Insurance Fraud'],balance:2000});
 const result=require('../series-transition-commands').execute(g,'host',{command:'finalize-series',nextSeries:'Johto',requestId:'embargo-carry',expectedVersion:g.version},'2026-11-28T12:00:00Z');assert.equal(result.ok,true,result.error);
 assert.equal(effects.playerHasEmbargo(result.game.state,'b'),true);
 assert.equal(result.game.state.players.find(p=>p.id==='b').balance,5000);
 assert.ok(result.game.state.moneyLedger.some(row=>row.sourceType==='insurance-fraud'&&row.series==='Johto'&&row.gym===1));
});
test('Safeguard and Witness Protection prevent application before Guardian is spent',()=>{
 for(const kind of ['safeguard','victory-road-witness-protection']){
  const g=fixture();g.state.lingeringStatuses.push({id:'protection',type:kind,status:'active',targetPlayerId:'b',series:'Kanto',gym:kind==='safeguard'?2:1,payload:{}});
  assert.equal(apply(g).state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo).length,0);
 }
});

for(const protect of [false,true])test('Total Embargo uses shared player protection with authority, reload, retry and source undo '+protect,()=>{
 let g=require('./pandaemonium-test-fixture').fixture('control',2,'total-embargo');let r=require('../victory-road-rewards').execute(g,'a',{command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,choices:[{playerId:'b'}],expectedVersion:g.version,requestId:'claim'},'now');assert.equal(r.ok,true,r.reason);g=r.game;
 Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
 const before=structuredClone(g);g=require('./referee-response-fixture').passAll(g);const e=g.state.interactionEvents.find(e=>e.status==='open');r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',requestId:'resolve',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);const staged=r.game;assert.deepEqual(staged.state.lingeringStatuses,before.state.lingeringStatuses);assert.equal(staged.state.classStateByPlayerId.b.presence,2);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:e.id,protect,requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);assert.equal(api.execute(staged,'b',{...body,pokemonIds:[]}).status,400);r=api.execute(JSON.parse(JSON.stringify(staged)),'b',body,'chosen');assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'b',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(r.game.state.lingeringStatuses.some(s=>s.payload?.totalEmbargo),!protect);
 const saved=JSON.parse(JSON.stringify(r.game)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.deepEqual(saved.state.lingeringStatuses,staged.state.lingeringStatuses);assert.equal(saved.state.classStateByPlayerId.b.presence,2);
});
