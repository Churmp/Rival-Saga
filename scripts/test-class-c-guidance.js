'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {project}=require('../effect-delivery');
const registry=require('../class-copy-registry');
const names=['Professor','Breeder','Winstrate Family','Painter','Scientist','Gambler','Juggler','Rival','Protagonist'];
const entries=require('../ui/track-c-abilities');
const reload=g=>JSON.parse(JSON.stringify(g));
function fixture(name){
  const g=require('./bet-slip-fixture')(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className=name;
  g.members.push({userId:'watch',role:'spectator'});
  return g;
}
function read(g){
  const before=structuredClone(g);
  const compact=project(g,'actor');
  assert.deepEqual(g,before);
  assert.deepEqual(compact,require('../private-gameplay-delivery').project(reload(g),'actor').effectStatus);
  for(const viewer of ['watch','host']){
    const other=project(g,viewer);
    assert.deepEqual(other.byPlayer,[]);
    assert.deepEqual(other.usage,compact.usage);
  }
  const rows=compact.byPlayer.find(p=>p.playerId==='a').rows.filter(r=>r.key.startsWith('class:'));
  assert.equal(new Set(rows.map(r=>r.key)).size,rows.length);
  assert.ok(!rows.some(row=>row.reason?.includes('Unable to verify')),JSON.stringify(rows));
  return Object.fromEntries(rows.map(r=>[r.key.slice(6),r]));
}

test('All nine Track C Classes and both shared Actor copy commands have one binding per registry ID',()=>{
  const track=Object.values(registry).filter(row=>names.includes(row.className));
  assert.equal(track.length,57);
  assert.equal(track.filter(row=>row.copyEligible).length,33);
  assert.deepEqual(track.filter(row=>row.integrationPending).map(row=>row.id),[]);
  const expected=Object.keys(registry).filter(id=>names.includes(registry[id].className)).map(id=>'class:'+id).sort();
  expected.push('class:actor.quick-change','class:actor.steal-the-spotlight');
  expected.sort();
  const all=require('../effect-matrix-bindings');
  const additions=require('../class-track-c-matrix');
  const manual=['scientist.fusion-lab','juggler.catch-juggle','juggler.roster-juggle','juggler.prop-juggle'].map(id=>'class:'+id);
  assert.deepEqual([...entries.map(r=>r.key),...manual].sort(),expected);
  assert.deepEqual([...Object.keys(additions),...manual].sort(),expected);
  for(const key of expected){
    require('../effect-matrix').validateBinding(key,all[key]);
    if(!manual.includes(key))assert.equal(all[key].trigger,entries.find(r=>r.key===key).rule);
  }
});
for(const name of names)test(name+' status is private, read-only and consistent on full and compact delivery',()=>{
  const game=fixture(name);
  const expected=Object.keys(registry).filter(id=>registry[id].className===name);
  const rows=read(game);
  assert.deepEqual(Object.keys(rows).sort(),expected.sort());
  for(const [ability,row] of Object.entries(rows)){
    if(row.status==='ready'&&entries.some(entry=>entry.key==='class:'+ability)){
      const entry=entries.find(e=>e.key===row.key);
      assert.ok(entry.selector||entry.focus||entry.form||entry.copyMode);
    }
  }
  const record=game.state.classStateByPlayerId.a;
  record.frozenAbilities=expected.map(abilityId=>({abilityId,instanceId:record.instanceId}));
  const frozen=read(game);
  for(const id of expected.filter(id=>entries.some(r=>r.key==='class:'+id)))assert.equal(frozen[id].status,'blocked',id);
});

test('Double Major separates private counter guidance and public charge totals across expiry',()=>{
  const game=fixture('Protagonist'),s=game.state;
  const shop=require('./mechanic-shop-fixture')(true).state;
  s.doubleMajor=shop.doubleMajor;
  s.modifierInstances=shop.modifierInstances;
  s.doubleMajor.byPlayerId.a.className='Scientist';
  s.classStateByPlayerId.a.fame={gymKey:'Kanto:G3',current:3,max:6,credited:['b']};
  s.effectOperations=[{operationType:'contingencyProtocol',targetPlayerId:'a',series:s.series,gym:s.gym}];
  const rows=read(game);
  assert.equal(rows['protagonist.fame'].reason,'3 / 6 available.');
  assert.equal(rows['scientist.contingency-protocol'].status,'waiting');
  const publicView=project(game,'watch');
  assert.ok(!JSON.stringify(publicView).includes('3 / 6'));
  const badge=publicView.usage.find(r=>r.key==='class:scientist.contingency-protocol');
  assert.deepEqual(badge,{playerId:'a',kind:'secondary',key:badge.key,maximumCharges:2,remainingCharges:1,used:true});
  delete s.doubleMajor;
  assert.equal(read(game)['scientist.contingency-protocol'],undefined);
});

test('Real Bet Slip, retry and Hedge expose no predictions and ordered host undo restores the owner review',()=>{
  let g=fixture('Gambler');
  const post=input=>require('../player-team-commands').execute(g,'actor',{command:'bet-slip',gymId:'Kanto:G3',
    expectedVersion:g.version,playerId:'a',...input},'now');
  const undo=()=>require('../undo-commands').execute(g,'host',{requestId:'undo'+g.version,command:'undo',
    expectedVersion:g.version,decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id},'later');
  const save=result=>{assert.ok(result.ok,result.error);g=reload(result.game);};
  assert.equal(read(g)['gambler.bet-slip'].status,'ready');
  const lock={requestId:'lock',step:'lock',picks:require('../class-bet-slip').view(g,'a').rows.map((r,i)=>({
    battleId:r.battleId,winnerId:r.pair[0],parlay:i<3}))};
  const publicBefore=project(g,'watch').usage;
  save(post(lock));
  assert.ok(post(lock).duplicate);
  assert.equal(read(g)['gambler.bet-slip'].status,'ready');
  assert.equal(read(g)['gambler.hedge'].status,'ready');
  assert.equal(read(g)['gambler.hot-streak'].status,'waiting');
  save(post({step:'hedge',battleId:'bc',requestId:'switch'}));
  assert.equal(read(g)['gambler.hedge'].status,'spent');
  assert.equal(read(g)['gambler.bet-slip'].status,'waiting');
  assert.deepEqual(project(g,'watch').usage,publicBefore);
  assert.ok(!JSON.stringify(project(g,'actor')).includes('winnerId'));
  save(undo());
  assert.equal(read(g)['gambler.bet-slip'].status,'ready');
  assert.equal(read(g)['gambler.hedge'].status,'ready');
  save(undo());
  assert.equal(g.state.players[0].balance,6000);
  assert.equal(read(g)['gambler.hedge'].status,'waiting');
  g.state.players[0].balance=0;
  assert.equal(read(g)['gambler.bet-slip'].status,'blocked');
});

test('Winnings keep a private cash-out link after Class loss without a new Hedge or Hot Streak',()=>{
  const g=fixture('Gambler'),bet=require('../class-bet-slip');
  const post=(game,input)=>require('../player-team-commands').execute(game,'actor',{command:'bet-slip',gymId:'Kanto:G3',
    expectedVersion:game.version,playerId:'a',...input},'now');
  const saved=post(g,{requestId:'picks',step:'lock',picks:bet.view(g,'a').rows.map((r,i)=>({
    battleId:r.battleId,winnerId:r.pair[0],parlay:i<3}))}).game;
  const s=saved.state;
  Object.assign(s.battleSchedules['Kanto:G3'].generatedBattles.find(b=>b.id==='bc'),{status:'Completed',battleRecordId:'win'});
  s.battleRecords.push({id:'win',series:s.series,gym:s.gym,scheduledBattleId:'bc',player1Id:'b',player2Id:'c',winnerId:'b'});
  const streak='gambler.hot-streak';
  assert.equal(read(saved)[streak].status,'ready');
  const move={step:'move',battleId:'bc',targetId:'bd',reward:'normal',requestId:'stake'};
  const staked=post(saved,move).game;
  assert.equal(read(staked)[streak].status,'waiting');
  assert.equal(read(undoReward(staked))[streak].status,'ready');
  s.interactionEvents=[{id:'busy',status:'open'}];
  assert.equal(read(saved)[streak].status,'waiting');
  assert.ok(bet.view(saved,'a').rows.every(row=>!row.canMove&&!row.canHedge));
  assert.equal(post(saved,move).ok,false);
  s.interactionEvents=[];
  replaceClass(s);
  assert.deepEqual(Object.keys(read(saved)).filter(k=>k.startsWith('gambler.')),['gambler.bet-slip']);
  assert.equal(post(saved,move).ok,false);
  assert.equal(post(saved,{step:'hedge',battleId:'bd',requestId:'switch'}).ok,false);
  const paid=post(saved,{step:'cash',reward:'normal',battleId:'bc',requestId:'cash'}).game;
  assert.equal(read(paid)['gambler.bet-slip'],undefined);
  assert.equal(read(undoReward(paid))['gambler.bet-slip'].status,'ready');
});

function undoReward(g){
  const result=require('../undo-commands').execute(g,'host',{requestId:'undo-earned-'+g.version,command:'undo',
    decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,expectedVersion:g.version},'later');
  assert.ok(result.ok,result.error);
  return reload(result.game);
}
function replaceClass(s){
  Object.assign(s.players[0],{trainerClass:'Rival',trainerClassInstanceId:'new-class'});
  s.classStateByPlayerId.a={className:'Rival',instanceId:'new-class'};
}
test('Parlay is the single required review and survives a Class change, claim, retry and correction',()=>{
  const f=fixture('Gambler'),bet=require('../class-bet-slip');
  const post=(g,user,c)=>require('../player-team-commands').execute(g,user,{command:'bet-slip',gymId:'Kanto:G3',
    expectedVersion:g.version,playerId:'a',...c},'now');
  const g=post(f,'actor',{requestId:'lock',step:'lock',picks:bet.view(f,'a').rows.map((r,i)=>({
    battleId:r.battleId,winnerId:r.pair[0],parlay:i<3}))}).game;
  const s=g.state;
  s.currentPhase='battle-results';
  s.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'gymPayout'};
  const choices=require('../class-typed-acquisition-pool').tierPool(s,'a',2).slice(0,3);
  assert.equal(choices.length,3);
  g.gymPayments={payments:[{id:'payment',gymKey:'Kanto:G3',gamblerRewards:[
    {playerId:'a',choices,source:{kind:'primary',instanceId:'family'}}]}]};
  const key='gambler.parlay';
  const rows=read(g);
  assert.deepEqual(Object.keys(rows).filter(k=>k.startsWith('gambler.')&&rows[k].status==='ready'),[key]);
  assert.match(require('../post-payout-boundary').pendingReason(g),/Parlay/);
  s.interactionEvents=[{id:'busy',status:'open'}];
  assert.equal(read(g)[key].status,'waiting');
  s.interactionEvents=[];
  replaceClass(s);
  assert.deepEqual(Object.keys(read(g)).filter(k=>k.startsWith('gambler.')),[key]);
  assert.equal(read(g)[key].status,'ready');
  assert.ok(!JSON.stringify(project(g,'actor')).includes(choices[0].name));
  const cmd={step:'parlay',requestId:'take',paymentId:'payment',speciesId:choices[0].id};
  assert.equal(post(g,'host',cmd).status,403);
  const saved=post(g,'actor',cmd);
  assert.ok(saved.ok,saved.error);
  assert.ok(post(reload(saved.game),'actor',cmd).duplicate);
  assert.equal(read(saved.game)[key],undefined);
  const restored=undoReward(saved.game);
  assert.equal(read(restored)[key].status,'ready');
  assert.deepEqual(bet.view(restored,'a').parlay.choices,choices);
});

test('Earned Starter Trial survives freeze and loss without reviving other Professor abilities',()=>{
  const g=fixture('Professor'),s=g.state;
  s.currentPhase='shop';
  s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};
  const p=s.pokemonRecords[0],key='professor.starter-trial',trial={series:s.series,gym:s.gym,playerId:'a',
    sourceId:'Kanto:G3:preview',classInstanceId:'family',kos:5,rewardStatus:'pending'};
  p.name=p.currentSpecies='Bulbasaur';
  p.starterTrials=[trial];
  s.classStateByPlayerId.a.frozenAbilities=[{abilityId:key,instanceId:'family'}];
  assert.equal(read(g)[key].status,'ready');
  replaceClass(s);
  assert.deepEqual(Object.keys(read(g)).filter(k=>k.startsWith('professor.')),[key]);
  const api=require('../class-starter-trial-reward'),offer=api.view(g,'a')[0];
  const cmd={command:'starter-trial',requestId:'reward',expectedVersion:g.version,playerId:'a',pokemonId:p.id,move:offer.moves[0]?.name||''};
  const result=api.execute(g,'actor',cmd,'now');
  assert.ok(result.ok,result.error);
  assert.ok(api.execute(reload(result.game),'actor',cmd,'again').duplicate);
  assert.equal(read(result.game)[key],undefined);
  assert.equal(read(undoReward(result.game))[key].status,'ready');
  trial.playerId='b';
  assert.equal(read(g)[key],undefined);
});

test('Daycare return is distinct from a new interception, including after loss, reload and host undo',()=>{
  const g=fixture('Breeder'),s=g.state,api=require('../class-rescue-shelter'),key='breeder.rescue-shelter';
  const p=s.pokemonRecords[0];
  Object.assign(p,{name:'Kadabra',currentSpecies:'Kadabra',rosterType:'Daycare',
    breederStatus:{sourceType:'rescue-shelter',status:'Daycare',sourceEffectId:'rescue',placedAtGym:2,placedAtSeries:s.series}});
  s.effectOperations=[{id:'rescue',operationType:'rescueShelter',targetPlayerId:'a',gym:2,series:s.series}];
  const returned=api.returnDue(s,'now');
  g.state=returned.state;
  const offer=returned.returned[0];
  assert.equal(read(g)[key].status,'ready');
  replaceClass(g.state);
  // An older unclaimed return for a Pokémon no longer owned must not mask this one.
  g.state.effectOperations.unshift({...offer,id:'old-return',pokemonId:'no-longer-owned'});
  assert.deepEqual(Object.keys(read(g)).filter(k=>k.startsWith('breeder.')),[key]);
  const cmd={command:'shelter-tm',returnId:offer.id,playerId:'a',requestId:'return-tm',expectedVersion:g.version,moveName:offer.choices[0].name};
  assert.equal(api.chooseTmCommand(g,'host',cmd,'now').status,403);
  const result=api.chooseTmCommand(g,'actor',cmd,'now');
  assert.ok(result.ok,result.error);
  assert.ok(api.chooseTmCommand(reload(result.game),'actor',cmd,'again').duplicate);
  assert.equal(read(result.game)[key],undefined);
  assert.equal(read(undoReward(result.game))[key].status,'ready');
  g.state.pokemonRecords[0].status='Released';
  assert.equal(read(g)[key],undefined);
});

test('Family Visit takes priority over Later, Loser on the saved Route through Class loss, retrieval and undo',()=>{
  const g=require('./premium-route-fixture')(),s=g.state;
  const execute=require('../route-action-commands').execute;
  g.members.find(m=>m.userId==='alice').userId=s.players[0].siteUserId='actor';
  g.members.push({userId:'watch',role:'spectator'});
  replaceClass(s);
  s.classStateByPlayerId.a.infamy={current:2,max:5};
  require('./double-major-test-fixture')(s,'a','Winstrate Family');
  s.pokemonRecords=['Charizard','Garchomp'].map((name,i)=>({id:'p'+i,name,status:'Active',rosterType:'Active',trainerId:'a'}));
  s.players[0].pokemonIds=s.pokemonRecords.map(p=>p.id);
  s.pokemonRecords.push({id:'box',trainerId:'a',name:'Abra',rosterType:'Legacy',legacyPool:'battle-box',status:'Active'});
  s.v2.routeEncounterBySeriesId.Kanto.routes[0].privateKnowledgeByPlayerId.a=['caterpie'];
  const visit='winstrate-family.family-visit',later='rival.later-loser';
  const started=execute(g,'actor',{command:'explore',familyVisit:true,playerId:'a',routeNumber:1,requestId:'visit',expectedVersion:g.version},'now');
  assert.ok(started.ok,started.error);
  const {opportunityId}=started.outcome;
  const before=read(started.game);
  assert.equal(before[visit].status,'ready');
  assert.equal(before[visit].routeOpportunityId,opportunityId);
  assert.equal(before[later].status,'waiting');
  const pending=reload(started.game);
  delete pending.state.doubleMajor;
  pending.state.modifierInstances=[];
  assert.deepEqual(Object.keys(read(pending)).filter(k=>k.startsWith('winstrate-family.')),[visit]);
  const pick={command:'family-visit-choose',opportunityId,playerId:'a',pokemonId:'box',requestId:'pick',expectedVersion:pending.version};
  const saved=execute(pending,'actor',pick,'later');
  assert.ok(saved.ok,saved.error);
  const after=read(saved.game);
  assert.equal(after[visit],undefined);
  assert.equal(after[later].status,'ready');
  assert.equal(after[later].routeOpportunityId,opportunityId);
  const hidden=reload(saved.game),route=hidden.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
  route.privateKnowledgeByPlayerId.a=[];
  route.publicDiscoveryResidentIds=[];
  assert.equal(read(hidden)[later].status,'waiting');
  const restored=read(undoReward(saved.game));
  assert.deepEqual(restored[visit],read(pending)[visit]);
  assert.equal(restored[later].status,'waiting');
});
test('Sketch Training guidance withholds carrier details and follows the current private lock stage',()=>{
  const g=require('./class-elemental-fixture')('Painter'),s=g.state;
  g.members.find(m=>m.userId==='alice').userId=s.players[0].siteUserId='actor';
  g.members.push({userId:'watch',role:'spectator'});
  const key='painter.sketch-training',draft=s.teambuilder.buildsByPlayerId.a[0];
  assert.equal(read(g)[key].status,'waiting');
  draft.slots[0].moves=['Sketch'];
  const ready=read(g)[key];
  assert.equal(ready.status,'ready');
  assert.doesNotMatch(JSON.stringify(ready),/mon0|Charmander|draft/);
  draft.gym--;
  assert.equal(read(g)[key].status,'waiting');
  draft.gym++;
  const battle=s.phaseState['Kanto:G3'].battlePhase;
  battle.revisionWindows.push({status:'open',affectedPlayerId:'a'});
  assert.equal(read(g)[key].status,'waiting');
  battle.revisionWindows=[];
  battle.substep='sabotage';
  assert.equal(read(g)[key].status,'waiting');
  battle.substep='teamLock';
  assert.deepEqual(read(g)[key],ready);
});

function visitGame(locationId){
  const timing=require('../provisional-declaration-runtime');
  const trainerClass=locationId==='battle-tent'?'Breeder':'Gambler';
  const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'},{userId:'watch',role:'spectator'}],
    state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},log:[],actionServiceSessions:[],
      players:[{id:'a',siteUserId:'actor',name:'A',trainerClass,trainerClassInstanceId:'native',balance:10000,inventory:[],perks:[]}],
      classStateByPlayerId:{a:{className:trainerClass,instanceId:'native'}},
      pokemonRecords:['Rotom-Wash','Pikachu'].map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]}))}};
  timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];
  timing.reserveDestination(g.state,{playerId:'a',locationId,serviceId:locationId+'-visit',actionNumber:1,requestId:'reserve'},'now');
  return g;
}
function visitCommand(game,command,extra={}){
  const api=['enter','purchase','resolve'].includes(command)?require('../frontier-commands'):require('../game-corner-commands');
  const input={command,playerId:'a',expectedVersion:game.version,requestId:command+game.version,...extra};
  assert.equal(api.execute(game,'host',input,'now').status,403);
  const result=api.execute(game,'actor',input,'now');
  assert.ok(result.ok,result.error);
  const saved=reload(result.game);
  assert.ok(api.execute(saved,'actor',input,'again').duplicate);
  return saved;
}
test('Casino Regular reviews only the linked roll and follows keep, reroll and correction',()=>{
  const key='gambler.casino-regular';
  const game=visitGame('gamecorner');
  const play=visitCommand(visitCommand(game,'start'),'roulette-start');
  assert.equal(read(play)[key].status,'waiting');
  Object.values(play.rouletteReplay)[0].spins=[{index:9,replacement:{index:7}}];
  const review=visitCommand(play,'roulette-spin');
  const visit=review.state.actionServiceSessions[0],row=read(review)[key];
  assert.equal(row.status,'ready');
  assert.equal(row.visitSessionId,visit.id);
  assert.ok(!JSON.stringify(row).includes(visit.casinoReview.label));
  const blocked=reload(review);
  blocked.state.interactionEvents=[{id:'response',status:'open'}];
  assert.equal(read(blocked)[key].status,'waiting');
  const ended=reload(review);
  ended.state.actionServiceSessions[0].status='completed';
  assert.equal(read(ended)[key].status,'waiting');
  const changed=reload(review);
  replaceClass(changed.state);
  assert.match(read(changed)[key].reason,/Keep.*continue/);
  assert.equal(read(visitCommand(changed,'casino-keep'))[key],undefined);
  const kept=visitCommand(review,'casino-keep');
  assert.equal(read(kept)[key].status,'waiting');
  const restored=undoReward(kept);
  assert.deepEqual(read(restored)[key],row);
  const rerolled=visitCommand(restored,'casino-reroll');
  assert.equal(read(rerolled)[key].status,'spent');
  assert.deepEqual(read(undoReward(rerolled))[key],row);
});
test('Committed Actor Casino Regular survives suppression as keep only, with no other Gambler controls',()=>{
  const g=visitGame('gamecorner'),key='gambler.casino-regular';
  g.state.players[0].trainerClass=g.state.classStateByPlayerId.a.className='Actor';
  require('../class-actor-roles').replace(g.state,'a',key,false,'casting');
  const review=visitCommand(visitCommand(visitCommand(g,'start'),'roulette-start'),'roulette-spin');
  const initial=read(review);
  assert.deepEqual(Object.keys(initial).filter(k=>k.startsWith('gambler.')),[key]);
  assert.ok(initial[key].actorRole);
  assert.match(initial[key].reason,/reroll/);
  require('../token-control-effects').resolveColdWave(review.state,{targetPlayerId:'a',choiceKind:'class',sourceEffectId:'wave'},{series:'Kanto',gym:3});
  const row=read(review)[key];
  assert.match(row.reason,/Keep.*continue/);
  suppressedActor(read(visitCommand(review,'casino-keep')));
});
function copyRow(game,user,playerId,ability){
  const before=structuredClone(game),compact=project(game,user);
  const full=require('../private-gameplay-delivery').project(reload(game),user);
  assert.deepEqual(game,before);
  assert.deepEqual(full.effectStatus,compact);
  const key='class:'+ability;
  const own=compact.byPlayer.find(r=>r.playerId===playerId).rows.filter(r=>r.key===key);
  assert.equal(own.length,1);
  assert.ok(!project(game,'host').byPlayer.some(p=>p.playerId===playerId));
  assert.deepEqual(project(game,'host').usage,compact.usage);
  assert.deepEqual(Object.keys(own[0]).sort(),['key','reason','status',...(own[0].copyStep?['copyStep']:[])].sort());
  return own[0];
}
for(const quick of [false,true]){
  const mode=quick?'quick':'support',ability=quick?'actor.quick-change':'protagonist.supporting-cast';
  const readCopy=g=>copyRow(g,'bob','b',ability);
  const f=require('./protagonist-performance-fixture');
  test(mode+' · Paint guidance follows the actual visit across copies and host undo',()=>{
    const g=f.paintCopy({quick}),key='class:painter.paint';
    if(quick)require('../class-actor-roles').replace(g.state,'b','painter.paint',false,'casting:paint');
    else require('./double-major-test-fixture')(g.state,'b','Painter');
    const view=game=>require('../private-gameplay-delivery').project(game,'bob');
    const status=game=>{
      const compact=project(game,'bob');
      assert.deepEqual(view(reload(game)).effectStatus,compact);
      assert.deepEqual(project(game,'host').usage,compact.usage);
      return compact.byPlayer.find(p=>p.playerId==='b').rows.find(r=>r.key===key).status;
    };
    const publicUse=game=>project(game,'host').usage.find(r=>r.playerId==='b'&&r.key===key)?.used;
    assert.equal(status(g),'ready');
    const {eventId}=view(g).actorCopies[0];
    const after=f.done(f.send(g,'actor-copy',{eventId,mode,performance:{
      targetPlayerId:'c',pokemonId:'model',inventoryId:'ward'}},'b'));
    assert.equal(status(after),'spent');
    assert.equal(publicUse(after),quick?undefined:true);
    const restored=f.done(require('../undo-commands').execute(after,'host',{command:'undo',
      decisionId:after.undoFoundation.decisions.at(-1).id,expectedVersion:after.version,requestId:'restore-paint'},'now'));
    assert.equal(status(restored),'ready');
    assert.equal(publicUse(restored),quick?undefined:false);
  });
  test(mode+' · private Protocol offer, pass, payment, protection and undo use the same response',()=>{
    const {sharedThreat,resolveThreat,release}=require('./protagonist-response-fixture');
    const g=f.done(resolveThreat(sharedThreat(mode)));
    const status=g=>copyRow(g,'third','c',ability);
    assert.equal(status(g).copyStep,'protocol');
    assert.equal(status(f.done(release(g,'c','pass'))).copyStep,undefined);
    const paid=f.done(release(g,'c','release',mode));
    assert.equal(status(paid).status,'spent');
    const restored=f.done(require('../undo-commands').execute(paid,'host',{command:'undo',
      decisionId:paid.undoFoundation.decisions.at(-1).id,expectedVersion:paid.version,requestId:'restore'},'now'));
    assert.equal(status(restored).copyStep,'protocol');
  });
  test(mode+' · forecast roll, saved pair and host reopening',()=>{
    const wheel=require('./protagonist-wheel-fixture');
    const g=wheel.ready(quick);
    assert.equal(readCopy(g).copyStep,'roll');
    const pair=wheel.step(g,'forecast-'+mode+'-roll','b','slot0',()=>0.3);
    assert.equal(readCopy(pair).copyStep,'forecast');
    const closed=wheel.step(pair,'forecast-keep','b','slot0');
    assert.equal(readCopy(closed).status,'spent');
    assert.equal(readCopy(wheel.step(closed,'forecast-reopen')).copyStep,'forecast');
  });
  for(const [step,fixture,performance] of [
    ['fly',pending=>f.routeCopy(true,quick,pending),{routeNumber:1,pokemonId:'b0',secondId:'b1'}],
    ['calling',pending=>f.routeCopy(false,quick,pending),{routeNumber:1,dragonType:'Flying'}],
    ['island',pending=>f.islandCopy(quick,pending),{first:'b0',second:'b1',third:'b2'}]
  ])test(mode+' · '+step+' requires success and retains its private paid choice',()=>{
    assert.equal(readCopy(fixture(true)).status,'waiting');
    const g=fixture(false),offer=require('../class-actor-response').offers(g,'b')[0];
    assert.equal(readCopy(g).copyStep,'offer');
    const frozen=reload(g),record=frozen.state.classStateByPlayerId.b;
    record.frozenAbilities=[{abilityId:ability,instanceId:record.instanceId}];
    assert.equal(readCopy(frozen).status,'blocked');
    const saved=f.done(f.send(g,'actor-copy',{mode,eventId:offer.eventId,performance},'b'));
    assert.equal(readCopy(saved).copyStep,step);
    assert.equal(require('../class-actor-response').used(saved,'b',!quick),true);
    assert.deepEqual(require('../class-actor-response').offers(saved,'b'),[]);
  });
}
for(const mode of ['quick','support'])test('Double Major · '+mode+' keeps the paid draw with the correct copy source through undo',()=>{
  const f=require('./protagonist-performance-fixture'),g=f.routeCopy(false);
  require('./double-major-test-fixture')(g.state,'b','Actor');
  const rows=g=>['actor.quick-change','protagonist.supporting-cast'].map(key=>copyRow(g,'bob','b',key));
  assert.deepEqual(rows(g).map(r=>r.copyStep),['offer','offer']);
  const [o]=require('../class-actor-response').offers(g,'b');
  const saved=f.done(f.send(g,'actor-copy',{mode,eventId:o.eventId,performance:{routeNumber:1,dragonType:'Flying'}},'b'));
  const pick=mode==='quick'?0:1;
  assert.equal(rows(saved)[pick].copyStep,'calling');
  assert.equal(rows(saved)[1-pick].status,'waiting');
  const restored=f.done(require('../undo-commands').execute(saved,'host',{command:'undo-action',
    decisionId:saved.undoFoundation.decisions.at(-1).id,expectedVersion:saved.version,requestId:'back'},'now'));
  assert.deepEqual(rows(restored),rows(g));
});
test('Spotlight retains only the transferred discovery and undo restores the private offer',()=>{
  const f=require('./protagonist-performance-fixture'),g=f.islandCopy(true,true);
  const check=g=>copyRow(g,'bob','b','actor.steal-the-spotlight');
  assert.equal(check(g).copyStep,'offer');
  const offer=require('../class-actor-response').offers(g,'b')[0];
  const taken=f.done(f.send(g,'actor-copy',{mode:'steal',eventId:offer.eventId,followUp:'sailor.life-on-the-seas'},'b'));
  assert.equal(check(taken).copyStep,'island');
  assert.equal(taken.state.classStateByPlayerId.b.spotlight,1);
  assert.equal(copyRow(taken,'bob','b','actor.quick-change').status,'waiting');
  const restored=f.done(require('../undo-commands').execute(taken,'host',{command:'undo',requestId:'back',
    decisionId:taken.undoFoundation.decisions.at(-1).id,expectedVersion:taken.version},'now'));
  assert.equal(check(restored).copyStep,'offer');
  assert.equal(restored.state.classStateByPlayerId.b.spotlight,2);
});
function suppressedActor(rows){
  assert.deepEqual(Object.keys(rows).sort(),['actor.costume-change','actor.quick-change','actor.steal-the-spotlight']);
  for(const r of Object.values(rows))assert.equal(r.status,'blocked');
}
test('Actor sees only the assigned Track C Role on compact and full reads',()=>{
  const ids=Object.keys(registry).filter(k=>registry[k].copyEligible&&names.includes(registry[k].className));
  for(const key of ids){
    const g=fixture('Actor');
    require('../class-actor-roles').replace(g.state,'a',key,false,'casting:test');
    const rows=read(g);
    assert.deepEqual(Object.keys(rows).filter(k=>!k.startsWith('actor.')),[key],key);
    assert.equal(rows[key].actorRole,true,key);
    assert.ok(Object.keys(rows[key]).every(k=>['actorRole','key','reason','status','remainingCharges','maximumCharges'].includes(k)),key);
    if(rows[key].remainingCharges!==undefined)assert.equal(rows[key].maximumCharges,1,key);
    require('../token-control-effects').resolveColdWave(g.state,{targetPlayerId:'a',choiceKind:'class',sourceEffectId:'wave'},{series:g.state.series,gym:g.state.gym});
    suppressedActor(read(g));
  }
});
test('Retained Role follows the Actor clock, native ownership wins and no second copy appears',()=>{
  const g=fixture('Actor'),s=g.state,roles=require('../class-actor-roles');
  const passive='scientist.experimental-stability',current='juggler.prop-juggle';
  roles.replace(s,'a',passive,false,'casting:first');
  roles.replace(s,'a',current,true,'casting:second');
  assert.deepEqual(Object.keys(read(g)).filter(k=>!k.startsWith('actor.')).sort(),[current,passive]);
  const expired=reload(g);
  expired.state.gym+=2;
  assert.equal(read(expired)[passive],undefined);
  require('./double-major-test-fixture')(s,'a','Scientist');
  assert.equal(read(g)[passive].actorRole,undefined);
  assert.equal(read(g)[current].actorRole,true);
});
for(const ability of ['catch-juggle','roster-juggle'])test(ability+' Role review follows the protected exchange, payment and undo',()=>{
  const f=require('./actor-juggle-fixture'),g=f.fixture(),key='class:juggler.'+ability;
  require('../class-actor-roles').replace(g.state,'aroma','juggler.'+ability,false,'casting:test');
  const review=game=>{
    const rows=project(game,'bob').byPlayer.find(p=>p.playerId==='aroma').rows.filter(r=>r.key.startsWith('class:juggler.'));
    assert.ok(rows.every(row=>row.key===key&&row.actorRole===true));
    assert.ok(!project(game,'host').byPlayer.some(p=>p.playerId==='aroma'));
    return rows[0];
  };
  require('../token-control-effects').resolveSubstitutePlacement(g.state,
    {targetPokemonId:'n-1',targetPokemonIds:['n-1']},{series:'Kanto',gym:3,makeId:()=>'shield'});
  const before=review(g);
  assert.equal(before.status,'ready');
  const c={command:'juggle',ability,pokemonIds:['n-1','t-1'],playerId:'aroma',expectedVersion:g.version,requestId:'review'};
  const opened=require('../player-team-commands').execute(g,'bob',c,'now');
  assert.ok(opened.ok,opened.error);
  const stopped=f.resolve(reload(opened.game));
  assert.ok(stopped.ok,stopped.error);
  assert.equal(stopped.game.state.interactionEvents.at(-1).resolution,'negated');
  assert.equal(review(reload(stopped.game)),undefined);
  const reopened=undoReward(stopped.game);
  assert.equal(review(reopened),undefined);
  assert.equal(reopened.state.lingeringStatuses.find(r=>r.id==='shield').status,'active');
  const restored=undoReward(opened.game);
  assert.deepEqual(review(restored),before);
  assert.equal(restored.state.lingeringStatuses.find(r=>r.id==='shield').status,'active');
  assert.equal(restored.state.players.find(p=>p.id==='aroma').balance,g.state.players.find(p=>p.id==='aroma').balance);
});
test('A copied Daycare Pairing offers only its own control and respects suppression before purchase',()=>{
  const g=visitGame('battle-tent'),key='breeder.daycare-pairing';
  g.state.players[0].trainerClass=g.state.classStateByPlayerId.a.className='Actor';
  require('../class-actor-roles').replace(g.state,'a',key,false,'casting');
  g.frontierReplay={[JSON.stringify(['Kanto',3,'a',1])]:['day-care','group-training','certification']};
  const visit=visitCommand(g,'enter',{pokemonId:'p0'});
  const rows=read(visit);
  assert.deepEqual(Object.keys(rows).filter(k=>k.startsWith('breeder.')),[key]);
  assert.ok(rows[key].actorRole);
  require('../token-control-effects').resolveColdWave(visit.state,{targetPlayerId:'a',choiceKind:'class',sourceEffectId:'wave'},{series:'Kanto',gym:3});
  suppressedActor(read(visit));
});
for(const paired of [false,true])test('Day Care follows its exact saved reward and host undo, paired='+paired,()=>{
  const pair='breeder.daycare-pairing',enhance='breeder.selective-breeding',reward=paired?pair:enhance;
  const game=visitGame('battle-tent');
  assert.equal(read(game)[pair].status,'passive');
  const opened=visitCommand(game,'enter',{pokemonId:'p0'});
  const before=read(opened);
  for(const key of [pair,enhance])assert.equal(before[key].status,'ready');
  const other=reload(opened);
  other.state.pokemonRecords[1].trainerId='b';
  assert.equal(read(other)[pair].status,'waiting');
  assert.equal(read(other)[enhance].status,'ready');
  const stale=reload(opened);
  stale.state.actionServiceSessions[0].id='different-session';
  assert.equal(read(stale)[pair].status,'passive');
  const bought=visitCommand(opened,'purchase',{offerId:'day-care',useCredit:false,category:'',
    ...(paired?{partnerPokemonId:'p1'}:{}),enhancementKind:'ability',enhancedPokemonId:paired?'p1':'p0'});
  const rows=read(bought);
  assert.equal(rows[reward].status,'ready');
  assert.equal(rows[paired?enhance:pair].status,'passive');
  const lost=reload(bought);
  replaceClass(lost.state);
  assert.deepEqual(read(lost)[reward],rows[reward]);
  const resolved=visitCommand(lost,'resolve',{choiceIndices:paired?[0,0]:[0]});
  assert.equal(read(resolved)[reward],undefined);
  assert.deepEqual(read(undoReward(resolved))[reward],rows[reward]);
  const completed=visitCommand(bought,'resolve',{choiceIndices:paired?[0,0]:[0]});
  assert.equal(read(completed)[reward].status,'passive');
  const pending=undoReward(completed);
  assert.deepEqual(read(pending)[reward],rows[reward]);
  assert.deepEqual(pending.state.actionServiceSessions[0].pending,bought.state.actionServiceSessions[0].pending);
  assert.deepEqual(read(undoReward(pending)),before);
});

test('Agenda keeps private roll reviews separate from ordinary actions, mandatory rewards and responses',()=>{
  const g=fixture('Protagonist'),rows=[];
  const view={effectStatus:{version:3,byPlayer:[{playerId:'a',rows}]}};
  const env={window:{SagaRoomAuthority:require('../room-authority'),SagaClassCopyRegistry:registry,SagaTrackCAbilities:{entries}},state:g.state,
    document:{addEventListener(){},getElementById(){return {addEventListener(){}};}},backendSync:{version:3},activeSiteGame:()=>g,
    currentPrivateGameplayView:()=>view,liveRefereeControlledPlayerId:()=>'a',
    siteShellState:{authenticatedUserId:'actor'},currentProfileCanControlPlayer:()=>true,
    liveRefereeChoiceButtonMarkup:button=>button.label,escapeHtml:s=>s};
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../ui/player-sheet.js'),'utf8'),env);
  const api=env.window.SagaPlayerSheet;
  const prompt={phase:'action',type:'action-turn',turn:{resolving:true}};
  for(const id of ['gambler.casino-regular','breeder.daycare-pairing','breeder.selective-breeding']){
    rows.splice(0,rows.length,{key:'class:'+id,status:'ready'});
    assert.equal(api.reminderButtons(prompt).length,0);
    rows[0].visitSessionId='saved';
    assert.equal(api.reminderButtons(prompt).length,1);
    assert.equal(api.reminderButtons(prompt,true).length,1);
    assert.equal(api.reminderButtons({...prompt,pendingEvent:{}}).length,0);
  }
  for(const id of ['gambler.house-odds','protagonist.second-chance']){
    rows.splice(0,rows.length,{key:'class:'+id,status:'ready'},{key:'class:painter.paint',status:'ready'});
    assert.equal(api.reminderButtons(prompt).length,1);
    assert.ok(api.reminderButtons(prompt)[0].includes(id));
    assert.equal(api.reminderButtons(prompt,true).length,0);
    for(const guard of [{pendingEvent:{}},{responsesAllowed:true},{currentPriorityPlayerId:'b'}])
      assert.equal(api.reminderButtons({...prompt,...guard}).length,0);
  }
  rows.splice(0,rows.length,{key:'class:professor.starter-trial',status:'ready'});
  const shop={type:'phase-control',phase:'shop'};
  assert.equal(api.requiredRewards(shop).length,1);
  assert.match(api.reminderButtons(shop,true)[0],/Collect Starter Trial/);
  rows.splice(0,rows.length,{key:'class:gambler.parlay',status:'ready'},{key:'class:gambler.bet-slip',status:'passive'});
  const payout={type:'phase-control',phase:'battle-results'};
  assert.equal(api.requiredRewards(payout).length,1);
  assert.deepEqual([...api.reminderButtons(payout,true)],['Collect Parlay ›']);
  rows.splice(0,rows.length,...['bet-slip','hedge','hot-streak'].map(key=>({key:'class:gambler.'+key,status:'ready'})));
  const wagerLinks=api.reminderButtons({type:'phase-control',phase:'battle'});
  assert.equal(wagerLinks.length,1);
  assert.match(wagerLinks[0],/gambler.bet-slip/);
  rows.splice(0,rows.length,{key:'class:professor.starter-trial',status:'ready'});
  env.backendSync.version++;
  assert.equal(api.reminderButtons(shop).length,0);
});

test('Live protection guidance follows only the pending recipient without exposing the protected Fusion',()=>{
  const g=fixture('Scientist'),s=g.state;
  const pending={playerId:'a',fusionId:'private-fusion',pokemonIds:['hidden-donor']};
  s.liveTable={currentPendingEventId:'threat'};
  s.interactionEvents=[{status:'open',id:'threat',payload:{protocolPending:pending}}];
  assert.equal(read(g)['scientist.contingency-protocol'].status,'decision');
  assert.doesNotMatch(JSON.stringify(project(g,'actor')),/private-fusion|hidden-donor/);
  pending.playerId='b';
  assert.equal(read(g)['scientist.contingency-protocol'].status,'waiting');
  s.effectOperations=[1,2].map(i=>({id:String(i),operationType:'contingencyProtocol',series:s.series,gym:s.gym,targetPlayerId:'a'}));
  assert.equal(read(g)['scientist.contingency-protocol'].status,'spent');
});
