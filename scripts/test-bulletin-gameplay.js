'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const board=require('../bulletin-automation'), gameplay=require('../bulletin-gameplay');
const settlement=require('../bulletin-settlement'), undo=require('../undo-commands');
const rewards=require('../bulletin-quest-data').bulletinQuestRewards;
const ctx={series:'Kanto',gym:3,playerId:'a'}, gym='Kanto:G3';
const reload=o=>JSON.parse(JSON.stringify(o));
function quest(title) {
  const [difficulty,rows]=Object.entries(board.pool).find(([,rows])=>rows.some(([t])=>t===title));
  return {title,id:title,difficulty,description:rows.find(([t])=>t===title)[1],reward:rewards[difficulty],status:'active',paid:false,completed:false};
}
function fixture(titles){
  return {series:'Kanto',gym:3,phaseState:{[gym]:{currentPhase:'action'}},log:[],moneyLedger:[],players:
    ['a','b','c','d','e'].map(id=>({id,siteUserId:id,name:id,balance:10000,inventory:[]})),
    bulletinBoardSessions:[{...ctx,id:'v',status:'active',confirmed:true,quests:titles.map(quest)}]};
}
function win(id,ids){
  return {...ctx,id,scheduledBattleId:id,player1Id:id,player2Id:'a',winnerId:'a',
    player1Pokemon:[{pokemonId:'rival',kos:0,alive:false}],player2Pokemon:ids.map(pokemonId=>({pokemonId,kos:0,alive:true}))};
}
function slot(id,name,ability,move){
  return {pokemonRecordId:id,selectedBattleSpecies:name,setSnapshot:{ability,moves:[move],item:''}};
}
const mixed=[slot('p','Pikachu','Static','Thunder Shock'),slot('s','Squirtle','Torrent','Tackle'),slot('b','Bulbasaur','Overgrow','Growl')];
function battle(s,slots=mixed) {
  const ids=slots.map(r=>r.pokemonRecordId);
  s.phaseState[gym]={currentPhase:'battle',battlePhase:{teamPreviewRevealedAt:'now'}};
  s.battleTeams={[gym]:{a:{locked:true,lockedSlots:structuredClone(slots)},b:{locked:true,lockedSlots:[{pokemonRecordId:'opp'}]}}};
  s.battleRecords=[win('b',ids),win('c',ids)];
}
const covered=new Set();
function verify(titles,setup,correct) {
  titles.forEach(title=>covered.add(title));
  test(titles.join(' / ')+' pay once and follow corrections',()=>{
    let s=fixture(titles);
    assert.deepEqual(board.reconcile(s,'start','action'),[]);
    setup(s);
    const client=reload(s),changes=board.reconcile(s,'earned','battle');
    board.apply(client,changes);board.apply(client,changes);
    assert.deepEqual(client,s);
    assert.deepEqual(s.moneyLedger.map(r=>r.sourceLabel).sort(),[...titles].sort());
    assert.equal(s.players[0].balance,10000+titles.reduce((sum,title)=>sum+quest(title).reward,0));
    if(titles.length===3)assert.equal(s.bulletinBoardSessions[0].freeNextGymVisit,true);
    s=reload(s);
    assert.deepEqual(board.reconcile(s,'retry','battle'),[]);
    correct(s);
    board.reconcile(s,'undo','battle');
    assert.deepEqual(s.moneyLedger,[]);
    assert.equal(s.players[0].balance,10000);
    assert.ok(s.bulletinBoardSessions[0].quests.every(q=>!q.paid));
    assert.equal(s.bulletinBoardSessions[0].freeNextGymVisit,false);
  });
}
verify(['Perfect Prep','No Repeats','Regional Pride'],s=>battle(s),s=>{
  s.battleTeams[gym].a.lockedSlots[2].selectedBattleSpecies='Pichu';
});
verify(['Specialist','Gym Leader Apprentice','Monotype Master'],s=>{
  battle(s,['Pikachu','Pichu','Raichu','Electabuzz'].map((n,i)=>slot('p'+i,n,'Static','Thunder Shock')));
},s=>s.battleRecords=[]);
verify(['Bare Knuckle','Bare Knuckle Champion','Purist'],s=>battle(s),s=>{
  Object.assign(s.battleTeams[gym].a.lockedSlots[0],{adaptiveLoadout:true,adaptiveSets:[{item:'Leftovers',ability:'Wonder Guard',moves:['Surf']}]});
  s.battleTeams[gym].a.adaptiveSelections={b:{setIndex:0},c:{setIndex:0}};
});
verify(['Training Pays Off','Grudge Match','Buff Up'],s=>{
  battle(s);
  s.actionServiceSessions=[{...ctx,locationId:'battle-tent',purchases:[{offerId:'day-care',pokemonIds:['p']}]},
    {...ctx,locationId:'graveyard',rites:[{status:'resolved',appliedOwnerIds:['b']}]}];
  s.pokemonRecords=[{id:'p',trainerId:'a',effectBuffs:[{...ctx,type:'levelBonus'}]}];
},s=>{s.actionServiceSessions=[];s.pokemonRecords[0].effectBuffs[0].gym=2;});
verify(['Beat The House','High Roller','Hot Streak'],s=>{
  s.actionServiceSessions=[{...ctx,locationId:'gamecorner',roulette:{status:'completed',rewards:[{name:'Fly'}]},
    hunt:{status:'completed',claimed:{id:'reward'}},modifierRoulette:{status:'completed',step:'complete'}}];
},s=>{const v=s.actionServiceSessions[0];v.roulette.completeLoss=true;v.hunt.status='failed';v.modifierRoulette.status='playing';});
verify(['Regional Scout','First Come, First Served'],s=>{
  s.v2={actionPhaseBySeriesId:{Kanto:{actions:['one','two'].map(resultId=>({...ctx,resultId,settlementStatus:'settled'}))}},
    routeEncounterBySeriesId:{Kanto:{routes:['one','two'].map(routeId=>({routeId,encounterResults:[
      {resultId:routeId,playerId:'a',currentRevision:1,status:'acquired',finalizedAcquisitionId:'got-'+routeId}]}))}}};
},s=>{s.v2.actionPhaseBySeriesId.Kanto.actions[1].gym=2;});
verify(['Sabotage','Hit List','Bully'],s=>{
  s.interactionEvents=['b','c','d','e'].map(targetPlayerId=>({...ctx,id:'use-'+targetPlayerId,sourceType:'token-use',
    actorPlayerId:'a',payload:{declarationStage:'confirmed',tokenId:'embargo',targetPlayerId}}));
},s=>s.interactionEvents.forEach(r=>r.resolution='canceledRefunded'));
verify(['Taboo'],s=>{
  battle(s);
  s.lingeringStatuses=[{...ctx,actorPlayerId:'a',isCurse:true,phase:'battle',appliedDuringSabotage:true,selectedRosterInstanceId:'opp'}];
},s=>delete s.phaseState[gym].battlePhase.teamPreviewRevealedAt);
verify(['Overtime'],s=>{
  s.tokenActivations=['one','two','three','four','four'].map((tokenDefinitionId,i)=>({...ctx,id:'t'+i,actorPlayerId:'a',tokenDefinitionId}));
  s.battlePerkChoices={[JSON.stringify([gym,'a','wildcard'])]:{playerId:'a',perkId:'wildcard',slotIndex:0,id:'perk'}};
},s=>s.battlePerkChoices={});
verify(['Raw Talent'],s=>{
  s.log=[{...ctx,type:'blackbelt-training',id:'earlier',action:'class',undoable:true}];
  s.bulletinBoardSessions[0].priorEffectIds=gameplay.baseline(s,'a');
  s.phaseState[gym]={currentPhase:'shop',flowState:'endGym'};
},s=>s.log.push({...ctx,type:'encounter-token',encounterTokenCommand:'quick-ball',id:'after'}));
verify(['Close A Deal'],s=>s.transactions=[{...ctx,status:'completed',fromPlayerId:'b',toPlayerId:'a'}],s=>s.transactions[0].status='pending');

test('All 24 Batch 2 quests covered, 80 in rotation',()=>{
  assert.deepEqual(Object.values(board.pool).map(rows=>rows.length),[20,20,20,20]);
  assert.deepEqual(covered,new Set(Object.keys(gameplay.rules)));
});
test('Raw Talent merges into End Shopping and reverses with the boundary',()=>{
  const lifecycle=require('../referee-lifecycle'),boundary=require('../referee-boundary-undo');
  const before={state:fixture(['Raw Talent'])};
  before.state.phaseState[gym]={currentPhase:'shop',flowState:'shop'};
  const after=reload(before);
  after.state.phaseState[gym].flowState='endGym';
  const client=reload(after.state),patch=lifecycle.settle(after.state,'now');
  settlement.endShopping(after,before.state,patch,'now');
  assert.equal(after.state.players[0].balance,15000);
  assert.equal(lifecycle.merge(client,patch),true);
  assert.deepEqual(client,after.state);
  const d=boundary.capture(before,after,{id:'end',type:'gameflow-advance'},patch);
  assert.ok(d);assert.equal(boundary.reason(after,d),'');
  boundary.reverse(after,d,'undo');
  assert.equal(after.state.players[0].balance,10000);
  assert.deepEqual(after.state.bulletinBoardSessions,before.state.bulletinBoardSessions);
});
test('Actual trade, both quest recipients, reload, dependent spend guard and host undo',()=>{
  const commands=require('../transaction-commands');
  let g={version:1,members:[{userId:'host',role:'owner'},...['a','b'].map(userId=>({role:'player',userId}))],state:fixture(['Close A Deal'])};
  Object.assign(g.state,{pokemonRecords:[],transactions:[],interactionEvents:[]});
  g.state.bulletinBoardSessions.push({...reload(g.state.bulletinBoardSessions[0]),id:'v2',playerId:'b'});
  function run(command,playerId,extra){
    const r=commands.execute(g,playerId,{command,playerId,...extra,requestId:command,expectedVersion:g.version},'now');
    assert.ok(r.ok,r.error);
    settlement.settle(r.game,'now',g);g=reload(r.game);
    return r.outcome.transactionId;
  }
  const transactionId=run('offer','a',{draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:200}});
  assert.equal(g.state.moneyLedger.length,0);
  run('accept','b',{transactionId});
  assert.deepEqual(g.state.players.slice(0,2).map(p=>p.balance),[11800,12200]);
  const d=g.undoFoundation.decisions.at(-1);
  const reverse=()=>undo.execute(g,'host',{command:'undo',requestId:'undo',expectedVersion:g.version,decisionId:d.id},'later');
  g.state.players[0].balance--;assert.equal(reverse().ok,false);g.state.players[0].balance++;
  const r=reverse();assert.ok(r.ok,r.error);settlement.settle(r.game,'later');
  assert.deepEqual(r.game.state.players.slice(0,2).map(p=>p.balance),[10000,10000]);
  assert.deepEqual(r.game.state.moneyLedger,[]);
});

test('Server reveal awards Perfect Prep and a Sabotage hit only on actual Preview',()=>{
  const s=fixture(['Perfect Prep','Taboo']),g={id:'game',version:3,members:[{role:'owner',userId:'host'}],state:s};
  s.players=s.players.slice(0,2);
  s.phaseState[gym]={currentPhase:'battle',battlePhase:{substep:'sabotage',revisionWindows:[],revisionOperations:[]}};
  s.pokemonRecords=s.players.map(p=>({id:p.id,trainerId:p.id,name:'Pikachu',status:'Active',rosterType:'Active'}));
  s.battleTeams={[gym]:{}};
  for (const p of s.players){
    p.badgePoints=2;
    s.battleTeams[gym][p.id]={locked:true,lockedSlots:[{...slot(p.id,'Pikachu','Static','Thunder Shock'),assignedBadgePoints:2}]};
  }
  s.effectAuditRecords=[{...ctx,userPlayerId:'a',id:'referee-resolution-audit:curse',resolutionResult:'resolved'}];
  g.refereeResolutionReceipts={curse:{bulletinSabotageCurse:true,negativePokemonIds:['b']}};
  assert.deepEqual(settlement.settle(g,'before'),[]);
  const result=require('../battle-preparation-commands').reveal(g,{userId:'host'},{command:'reveal-preview',gymId:gym,requestId:'one',expectedVersion:3},'2026-12-26T20:00:00Z');
  assert.ok(result.ok,result.error);
  settlement.settle(result.game,'now',g);
  assert.deepEqual(result.game.state.moneyLedger.filter(r=>r.questId).map(r=>r.questId),['Taboo','Perfect Prep']);
  assert.deepEqual(settlement.settle(reload(result.game),'retry'),[]);
});
test('Real Frontier purchase, newly granted Buff, undo and replay',()=>{
  const commands=require('../frontier-commands'),timing=require('../provisional-declaration-runtime');
  let g={version:1,members:[{userId:'host',role:'owner'},{userId:'a',role:'player'}],state:fixture(['Buff Up'])};
  g.state.players=g.state.players.slice(0,1);
  g.state.pokemonRecords=[{id:'p',trainerId:'a',name:'Rotom-Wash',status:'Active',rosterType:'Active',effectBuffs:[]}];
  g.state.actionServiceSessions=[];
  timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];
  timing.reserveDestination(g.state,{playerId:'a',locationId:'battle-tent',serviceId:'battle-tent-visit',actionNumber:1,requestId:'reserve'},'now');
  const send=(command,extra={})=>{
    const r=commands.execute(g,'a',{command,playerId:'a',requestId:command+g.version,expectedVersion:g.version,...extra},'now');
    assert.ok(r.ok,r.error);settlement.settle(r.game,'now',g);g=reload(r.game);
  };
  send('start');
  send('ready',{pokemonId:'p'});
  const ready=g.undoFoundation.decisions.at(-1);
  assert.equal(g.state.bulletinBoardSessions[0].quests[0].paid,true);
  const r=undo.execute(g,'host',{command:'undo',requestId:'undo',expectedVersion:g.version,decisionId:ready.id},'later');
  assert.ok(r.ok,r.error);settlement.settle(r.game,'later');g=reload(r.game);
  assert.equal(g.state.players[0].balance,10000);
  assert.equal(g.state.bulletinBoardSessions[0].quests[0].paid,false);
  send('ready',{pokemonId:'p'});
  g.state.actionServiceSessions[0].offers=['day-care'];
  send('purchase',{offerId:'day-care',useCredit:true,category:'Special',pokemonId:''});
  assert.equal(g.state.moneyLedger.filter(r=>r.questId==='Buff Up').length,1);
});

test('A rerolled result can count for Regional Scout but never for First Come, First Served',()=>{
  const s=fixture(['Regional Scout','First Come, First Served']);
  s.v2={actionPhaseBySeriesId:{Kanto:{actions:['r1','r2','r2'].map(resultId=>({...ctx,resultId,settlementStatus:'settled'}))}},
    routeEncounterBySeriesId:{Kanto:{routes:['r1','r2'].map((routeId,i)=>({routeId,encounterResults:[
      {resultId:routeId,playerId:'a',currentRevision:i+1,status:'acquired',finalizedAcquisitionId:routeId}]}))}}};
  board.reconcile(s,'now','action');
  assert.deepEqual(s.moneyLedger.map(r=>r.questId),['Regional Scout']);
});
test('Negative targets exclude self, global Purge, provisional drafts, a refunded use and duplicate rivals',()=>{
  const s=fixture(['Sabotage','Hit List','Bully']);
  s.interactionEvents=['a','b','b','c','d','e'].map((targetPlayerId,i)=>({...ctx,id:'negative'+i,actorPlayerId:'a',sourceType:'token-use',
    payload:{tokenId:i===3?'purge-curse':'embargo',targetPlayerId,declarationStage:i===4?'provisional':'confirmed'},resolution:i===5?'canceledRefunded':'resolved'}));
  board.reconcile(s,'now','action');
  assert.deepEqual(s.moneyLedger.map(r=>r.questId),['Sabotage']);
});
test('Raw Talent detects a repeated effect used after confirmation but allows its undo',()=>{
  const s=fixture(['Raw Talent']);
  s.tokenActivations=[{...ctx,id:'first',actorPlayerId:'a',tokenDefinitionId:'rare-candy'}];
  s.bulletinBoardSessions[0].priorEffectIds=gameplay.baseline(s,'a');
  s.tokenActivations.push({...s.tokenActivations[0],id:'second'});
  s.phaseState[gym]={currentPhase:'shop',flowState:'endGym'};
  assert.deepEqual(board.reconcile(s,'now','shop'),[]);
  s.tokenActivations[1].undone=true;
  assert.equal(board.reconcile(s,'corrected','shop').length,1);
});
test('Purist rejects an outside ability and a non-level-up move independently',()=>{
  const s=fixture(['Purist']);battle(s);
  const set=s.battleTeams[gym].a.lockedSlots[0].setSnapshot;
  set.ability='Wonder Guard';
  assert.deepEqual(board.reconcile(s,'now','battle'),[]);
  set.ability='Static';set.moves=['Surf'];
  assert.deepEqual(board.reconcile(s,'later','battle'),[]);
});
