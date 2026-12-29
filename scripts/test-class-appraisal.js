'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../player-team-commands'),appraisal=require('../class-appraisal');
const timing=require('../provisional-declaration-runtime'),effects=require('../token-control-effects');
const {passAll}=require('./referee-response-fixture');
const now='2026-12-20T12:00:00Z';
const reload=g=>JSON.parse(JSON.stringify(g));
test('accepted trade switches branch and blocks acquisition undo until corrected',()=>{
  const g=fixture(),tx=require('../transaction-commands'),delivery=require('../private-gameplay-delivery');
  g.state.pokemonRecords[1].name=g.state.pokemonRecords[1].currentSpecies='Psyduck';
  const offer=tx.execute(g,'alice',{command:'offer',playerId:'a',requestId:'trade',expectedVersion:g.version,
    draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'}],requested:{pokemon:[{pokemonRecordId:'mon-1'}]}}},now);
  assert.ok(offer.ok,offer.error);
  const accepted=tx.execute(offer.game,'bob',{command:'accept',playerId:'b',transactionId:offer.game.state.transactions[0].id,requestId:'accept',expectedVersion:offer.game.version},now);
  assert.ok(accepted.ok,accepted.error);
  const game=reload(accepted.game),trade=game.undoFoundation.decisions.at(-1);
  for(const user of ['host','bob',''])assert.deepEqual(delivery.project(game,user).appraisals,[]);
  assert.equal(delivery.project(game,'alice').appraisals[0].records.find(r=>r.id==='mon-1').owner,'a');
  assert.equal(use(game,'arena-trap').ok,false);
  const r=use(game,'cash',{owner:'a'});
  assert.ok(r.ok,r.error);
  const forged=reload(r.game.state);forged.moneyLedger=[];
  assert.match(require('../referee-save-guard').snapshotConflict(r.game,forged),/Appraise/);
  const early=require('../undo-commands').execute(r.game,'host',{command:'undo',decisionId:trade.id,expectedVersion:r.game.version,requestId:'early'},now);
  assert.equal(early.ok,false);
  const restored=undo(undo(r.game),trade);
  assert.equal(restored.state.pokemonRecords.find(p=>p.id==='mon-1').trainerId,'b');
});
test('Legacy retrieval, temporary loan receipt and automatic return use the acquisition recorder',()=>{
  const history=require('../acquisition-history');
  let game=fixture();
  game.state.rosterAcquisitions=[];
  function change(kind,modify){
    const next=reload(game);
    modify(next.state,next.state.pokemonRecords[1]);
    history.record(game,next,kind,{id:kind});
    game=reload(next);
    return appraisal.view(game,'a').records.map(r=>r.owner);
  }
  assert.deepEqual(change('loan',(s,p)=>{
    p.trainerId='a';s.rosterLoans=[{id:'loan',pokemonId:p.id,originalLenderId:'b',status:'active'}];
  }),['a']);
  assert.deepEqual(change('return',(s,p)=>{
    p.trainerId='b';Object.assign(s.rosterLoans[0],{status:'completed',returnResult:'returned'});
  }),[]);
  game.state.pokemonRecords[1].rosterType='Legacy';
  assert.deepEqual(change('legacy',(s,p)=>{p.rosterType='Active';}),['b']);
});
test('stale Arena Trap cannot refund a nonexistent Token or affect a twin',()=>{
  const g=use(fixture(),'arena-trap').game;
  g.state.pokemonRecords[1].status='Released';
  const r=resolve(reload(g));
  assert.ok(r.ok,r.error);
  assert.equal(r.resolution.result,'noEffect');
  assert.equal(r.game.state.players[0].balance,11800);
  assert.equal(r.game.state.players[0].inventory?.length||0,0);
});
function fixture(){
  const g=require('./fighting-draw-producer-fixture')('trade'),s=g.state;
  Object.assign(s.players[0],{trainerClass:'Collector',trainerClassInstanceId:'c'});
  s.classStateByPlayerId={a:{className:'Collector',instanceId:'c'}};
  s.phaseState={'Kanto:G3':{currentPhase:'action'}};
  timing.actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  for(const p of s.players)p.badgePoints=20;
  for(const p of s.pokemonRecords)p.name=p.currentSpecies='Pikachu';
  s.rosterAcquisitions=s.pokemonRecords.map(p=>({playerId:p.trainerId,pokemonId:p.id,decisionId:'get'+p.id,types:['Electric'],species:'pikachu',series:'Kanto',gym:3,phase:'action',rewardKeys:[]}));
  return g;
}
function use(g,choice,extra={},user='alice'){
  return commands.execute(g,user,{command:'appraise-collection',playerId:'a',sourceId:'c',pokemonId:'mon-1',owner:'b',choice,requestId:'use',expectedVersion:g.version,...extra},now);
}
function resolve(g){
  g=passAll(g);
  const activityId=g.state.interactionEvents.at(-1).id;
  return require('../referee-resolution-command').apply(g,{requestId:'resolve'+g.version,activityId,promptId:'event:'+activityId,playerId:'a',expectedVersion:g.version});
}
function undo(g,d=g.undoFoundation.decisions.findLast(d=>d.status==='available')){
  const r=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,expectedVersion:g.version,requestId:'undo'+g.version},now);
  assert.ok(r.ok,r.error);return reload(r.game);
}
for(const choice of ['arena-trap','imprison-curse','silencing-curse','iron-ball-curse'])test(choice+' exact target, reload and host undo',()=>{
  const g=fixture(),r=use(g,choice);
  assert.ok(r.ok,r.error+JSON.stringify(appraisal.view(g,'a')));
  assert.equal(r.game.state.players[0].balance,11800);
  const saved=reload(r.game);
  const retry=use(saved,choice,{expectedVersion:g.version});
  assert.ok(retry.duplicate);
  assert.equal(retry.game.state.interactionEvents.length,1);
  assert.equal(retry.game.state.moneyLedger.length,1);
  const result=resolve(saved);
  assert.ok(result.ok,result.error);
  assert.equal(result.resolution.result,'resolved',result.resolution.reason);
  const s=result.game.state,status=s.lingeringStatuses.find(t=>t.targetPokemonId==='mon-1');
  assert.ok(status,JSON.stringify(s.lingeringStatuses).slice(0,300));
  if(choice!=='arena-trap'){
    assert.equal(effects.statusAffectsPokemon(status,s.pokemonRecords[0]),false);
    assert.equal(effects.statusAffectsPokemon(status,s.pokemonRecords[1]),true);
  }
  let cleared=reload(result.game);
  for(let i=0;i<4;i++)cleared=undo(cleared);
  assert.equal(cleared.state.players[0].balance,10000);
  assert.equal(cleared.state.interactionEvents.length,0);
  assert.ok(appraisal.view(cleared,'a'));
});
test('Safe Haven excludes protected curse targets while permitting cash',()=>{
  const g=fixture();
  g.state.lingeringStatuses=[{id:'haven',type:'victory-road-safe-haven',status:'active',targetPokemonId:'mon-1',series:'Kanto',gym:2}];
  for(const curse of ['silencing-curse','iron-ball-curse','imprison-curse'])assert.equal(use(g,curse).ok,false);
  assert.ok(use(g,'cash').ok);
});
test('highest tier payout follows the authoritative tier',()=>{
  const g=fixture();
  g.state.pokemonTierOverrides={pikachu:{balanceTier:'Master Elite'}};
  const r=use(g,'cash');
  assert.ok(r.ok,r.error);
  assert.equal(r.game.state.players[0].balance,17200);
});
test('free visit when all three Actions are spent',()=>{
  const g=fixture(),gym=timing.actionGymState(g.state);
  gym.playerVisits.a=[1,2,3].map(i=>({id:'v'+i,actionCost:1}));
  const r=use(g,'gamecorner',{owner:'a',pokemonId:'mon-0'});
  assert.ok(r.ok,r.error);
  assert.equal(timing.actionUsed(timing.actionGymState(r.game.state),'a',r.game.state),3);
  const played=require('../game-corner-commands').execute(reload(r.game),'alice',{
    command:'roulette-start',requestId:'roulette',playerId:'a',expectedVersion:r.game.version
  },now);
  assert.ok(played.ok,played.error);
  assert.equal(played.game.state.actionServiceSessions[0].roulette.spaces.length,12);
  assert.equal(timing.actionUsed(timing.actionGymState(played.game.state),'a',played.game.state),3);
});
test('free visit and ordered undo',()=>{
  const g=fixture(),r=use(g,'gamecorner',{owner:'a',pokemonId:'mon-0'});
  assert.ok(r.ok,r.error);
  const s=r.game.state;
  assert.equal(s.actionServiceSessions[0].actionCost,0);
  assert.equal(timing.actionUsed(timing.actionGymState(s),'a',s),0);
  const retry=use(reload(r.game),'gamecorner',{owner:'a',pokemonId:'mon-0',expectedVersion:g.version});
  assert.ok(retry.duplicate);
  assert.equal(retry.game.state.actionServiceSessions.length,1);
  const restored=undo(undo(retry.game));
  assert.equal(restored.state.players[0].balance,10000);
});

test('eligibility follows exact current owner, Gym, phase and returned loan evidence',()=>{
  const g=fixture(),s=g.state,p=s.pokemonRecords[1],row=s.rosterAcquisitions[1];
  const ids=()=>appraisal.view(g,'a')?.records.map(r=>r.id);
  for(const changed of [{series:'Johto'},{gym:2},{phase:'shop'},{playerId:'a'}]){
    s.rosterAcquisitions[1]={...row,...changed};
    assert.deepEqual(ids(),['mon-0']);
  }
  s.rosterAcquisitions[1]=row;
  for(const changed of [{status:'Released'},{status:'Removed'},{trainerId:''},{trainerId:'missing'},{rosterType:'Legacy'}]){
    s.pokemonRecords[1]={...p,...changed};
    assert.deepEqual(ids(),['mon-0']);
  }
  s.pokemonRecords[1]=p;
  s.pokemonRecords.push({...p});assert.deepEqual(ids(),['mon-0']);s.pokemonRecords.pop();
  for(const kind of ['trade','legacy','temporary-loan']){
    row.kind=kind;assert.deepEqual(ids(),['mon-0','mon-1']);
  }
  p.trainerId='a';
  assert.deepEqual(ids(),['mon-0']);
  s.rosterAcquisitions.push({...row,playerId:'a',kind:'encounter'});
  assert.deepEqual(ids(),['mon-0','mon-1']);
  assert.equal(use(g,'cash').ok,false);
  assert.ok(use(g,'cash',{owner:'a'}).ok);
  s.currentPhase=s.phaseState['Kanto:G3'].currentPhase='shop';
  assert.equal(use(g,'cash',{owner:'a'}).ok,false);
});
test('cash only is authorized, idempotent and limited to one per trainer per Gym',()=>{
  const g=fixture();
  for(const user of ['host','bob',''])assert.equal(use(g,'cash',{},user).status,403);
  for(const extra of [{expectedVersion:0},{amount:5000},{sourceId:'bad'},{choice:'gamecorner'},{owner:'a',pokemonId:'mon-0',choice:'silencing-curse'}])assert.equal(use(g,'cash',extra).ok,false);
  const r=use(g,'cash');assert.ok(r.ok,r.error);
  const saved=reload(r.game);
  assert.equal(saved.state.moneyLedger[0].amount,1800);
  assert.equal(saved.state.interactionEvents.length,0);
  assert.ok(use(saved,'cash',{expectedVersion:0}).duplicate);
  assert.equal(use(saved,'imprison-curse').ok,false);
  saved.state.players[0].trainerClassInstanceId=saved.state.classStateByPlayerId.a.instanceId='new';
  assert.equal(use(saved,'cash',{requestId:'new',sourceId:'new'}).ok,false);
  assert.equal(undo(saved).state.moneyLedger.length,0);
  saved.state.gym=4;saved.state.rosterAcquisitions[1].gym=4;
  assert.ok(use(saved,'cash',{requestId:'new',sourceId:'new'}).ok);
});
test('Substitute prevents only the selected copy and correction restores the shield',()=>{
  const g=fixture();
  for(const p of g.state.pokemonRecords)effects.resolveSubstitutePlacement(g.state,{targetPokemonId:p.id},{series:'Kanto',gym:3,makeId:()=>p.id+'shield'});
  const r=use(g,'silencing-curse');assert.ok(r.ok,r.error);
  const result=resolve(reload(r.game));assert.ok(result.ok,result.error);
  const statuses=result.game.state.lingeringStatuses;
  assert.ok(!statuses.some(s=>s.type==='curse-silencing'));
  assert.equal(statuses.find(s=>s.targetPokemonId==='mon-0').status,'active');
  assert.notEqual(statuses.find(s=>s.targetPokemonId==='mon-1').status,'active');
  assert.equal(undo(result.game).state.lingeringStatuses.filter(s=>s.status==='active').length,2);
});
for(const effect of ['arena-trap','silencing-curse','iron-ball-curse','imprison-curse'])test('Presence protects against '+effect+' after reload and reverses',()=>{
  const g=fixture();
  Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  g.state.classStateByPlayerId.b={className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G3'};
  const pending=resolve(use(g,effect).game);
  assert.equal(pending.resolution?.result,'presenceChoice',pending.error);
  const game=reload(pending.game),choice=require('../class-presence-choice');
  const input={activityId:game.state.interactionEvents[0].id,playerId:'b',protect:true,requestId:'pick',expectedVersion:game.version};
  if(effect!=='arena-trap'){
    assert.deepEqual(game.state.interactionEvents[0].payload.presencePending.pokemonIds,['mon-1']);
    input.pokemonIds=['mon-1'];
  }
  assert.equal(choice.execute(game,'alice',input,now).ok,false);
  const r=choice.execute(game,'bob',input,now);
  assert.ok(r.ok,r.error);
  assert.equal(r.game.state.classStateByPlayerId.b.presence,1);
  assert.equal(r.game.state.players[0].balance,11800);
  assert.equal((r.game.state.lingeringStatuses||[]).some(row=>row.targetPokemonId==='mon-1'),false);
  assert.equal(undo(reload(r.game)).state.classStateByPlayerId.b.presence,2);
});
test('Immunity responds to appraisal and leaves the cash payout intact',()=>{
  const g=fixture();
  g.state.players[1].inventory=[{type:'TOKEN',id:'block',name:'Immunity',tokenDefinitionId:'immunity'}];
  const root=use(g,'iron-ball-curse').game,activityId=root.state.interactionEvents[0].id;
  const info={activityId,promptId:'event:'+activityId};
  const response=require('../referee-response-command').apply(root,{...info,playerId:'b',inventoryRecordId:'block',requestId:'response',expectedVersion:root.version},now);
  assert.ok(response.ok,response.error);
  const ready=passAll(reload(response.game)),step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
  const r=require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,playerId:'b',requestId:'block',expectedVersion:ready.version},now);
  assert.ok(r.ok,r.error);
  assert.equal(r.game.state.interactionEvents[0].resolution,'negated');
  assert.equal(r.game.state.players[0].balance,11800);
});
test('Payday charges a targeted effect once and reverses with its appraisal',()=>{
  const g=fixture();
  effects.resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'});
  assert.equal(use(g,'cash').game.state.players[0].balance,11800);
  const r=use(g,'imprison-curse');assert.ok(r.ok,r.error);
  assert.equal(r.game.state.players[0].balance,10800);
  assert.equal(r.game.state.players[1].balance,11000);
  const restored=undo(reload(r.game));
  assert.deepEqual(restored.state.players.map(p=>p.balance),[10000,10000]);
  assert.ok(appraisal.view(restored,'a'));
});
