'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const teams=require('../player-team-commands'),delivery=require('../private-gameplay-delivery');
const ready=require('./plot-twist-fixture'),gymId='Kanto:G3',now='2026-12-21T21:00:00Z';
const reload=g=>JSON.parse(JSON.stringify(g));
const team=g=>g.state.battleTeams[gymId].a,slot=g=>team(g).lockedSlots[0];
const draft=g=>g.state.teambuilder.buildsByPlayerId.a[0].slots[0];
const input=(g,changes={moves:['Ember'],ability:'Blaze',item:'Leftovers'})=>({playerId:'a',gymId,command:'plot-twist',
  requestId:'revise',expectedVersion:g.version,revisionNumber:team(g).revisionNumber,pokemonId:'mon0',changes});
const submit=(g,changes,extra={})=>teams.execute(g,'alice',{...input(g,changes),...extra},now);
const done=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const undo=(g,user='host')=>require('../undo-commands').execute(g,user,{command:'undo',expectedVersion:g.version,
  requestId:'correct',decisionId:g.undoFoundation.decisions.at(-1).id},now);

test('Plot Twist uses the locked party, preserves all fixed fields and corrects both private set and source draft',()=>{
  const g=ready();
  draft(g).moves=['Growl']; // another saved draft is never an authority for the locked set
  slot(g).setSnapshot.level=102;
  const before=reload(g),next=done(submit(g)),set=slot(next).setSnapshot;
  assert.deepEqual(g,before);
  assert.deepEqual([set.moves,set.ability,set.item,set.itemInventoryItemId,set.level],[['Ember'],'Blaze','Leftovers','l',102]);
  assert.equal(set.moveProvenance[0].source,'level-up');
  assert.deepEqual(draft(next).moves,['Ember','','','']);
  assert.equal(team(next).revisionNumber,2);
  assert.deepEqual(team(next).lockedSlots.slice(1),team(g).lockedSlots.slice(1));
  const fixed=t=>{const r=reload(t);for(const k of ['moves','ability','moveProvenance','item','itemInventoryItemId'])delete r.setSnapshot[k];return r;};
  assert.deepEqual(fixed(slot(next)),fixed(slot(g)));
  assert.deepEqual(next.state.players,g.state.players);
  assert.ok(teams.execute(next,'alice',input(g),now).duplicate);
  assert.equal(submit(next,{moves:['Growl']}).ok,false);
  assert.equal(submit(next,{moves:['Growl']},{requestId:'second'}).ok,false);
  assert.equal(undo(next,'alice').ok,false);
  const corrected=done(undo(next));
  assert.deepEqual(team(corrected),team(g));
  assert.deepEqual(draft(corrected),draft(g));
  assert.ok(teams.execute(corrected,'alice',input(g),now).duplicate);
  assert.ok(submit(corrected,{moves:['Growl']},{requestId:'redo'}).ok);
});

test('Team Builder normalization of four move positions after a save does not invalidate correction',()=>{
  const g=ready(),rules=require('../server-team-rules');
  const normalize=game=>rules.draftNormalizer(rules.createValidationContext(game.state,Date.parse(now)))
    .normalizeTeamBuildSlot(draft(game),'a');
  Object.assign(draft(g),normalize(g));
  const next=done(submit(g));
  Object.assign(draft(next),normalize(next));
  const restored=done(undo(reload(next)));
  assert.deepEqual(draft(restored),draft(g));
});

test('Only the controlling trainer receives the picker and set, including for Double Major',()=>{
  const g=ready(true);
  assert.equal(delivery.project(g,'alice').plotTwists[0].slots.length,2);
  for(const user of ['','host','bob']){
    assert.deepEqual(delivery.project(g,user).plotTwists,[]);
    assert.equal(teams.execute(g,user,input(g),now).status,403);
  }
  const next=done(submit(g));
  assert.deepEqual(delivery.project(next,'alice').plotTwists,[]);
  assert.doesNotMatch(JSON.stringify(next.state.log[0]),/mon0|Charmander|Blaze|Ember|Leftovers/);
  assert.ok(teams.snapshotConflict(next,g.state));
  assert.deepEqual(team(done(undo(next))),team(g));
});

test('Forged stats, inventory records, team edits, stale versions, no-op and illegal resources fail before spending',()=>{
  const g=ready(),before=reload(g);
  for(const field of ['evs','ivs','level','nature','teraType','selectedBattleSpecies','slotIndex','pokemonRecordId',
    'itemInventoryItemId','inheritanceDonorId','moveProvenance','assignedBadgePoints','adaptiveSets'])
    assert.equal(submit(g,{moves:['Ember'],[field]:1}).ok,false,field);
  for(const changes of [{},{moves:['Scratch']},{moves:['Ember','Scratch','Growl','Ember','Growl']},{moves:['No Such Move']},
    {ability:'Shadow Tag'},{item:'Choice Scarf'},{moves:[{}]},null])assert.equal(submit(g,changes).ok,false,JSON.stringify(changes));
  for(const extra of [{gymId:'Kanto:G4'},{expectedVersion:0},{revisionNumber:0},{pokemonId:'outside'},{slotIndex:1}])
    assert.equal(submit(g,undefined,extra).ok,false);
  assert.deepEqual(g,before);
});

test('Preview must still be open, authoritative and clear of pending revisions and effects',()=>{
  const g=ready();
  for(const mutate of [
    (s,m)=>m.substep='sabotage',(s,m)=>m.substep='rivalBattles',(s,m)=>m.revisionWindows=[{status:'open'}],
    s=>s.interactionEvents.push({id:'event',status:'open'}),s=>s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sage',
    (s,m,t)=>delete t.serverLockedTeams,(s,m,t)=>t.formatTeamLedger={[gymId]:{stage:'selection'}}
  ]){
    const t=reload(g);mutate(t.state,t.state.phaseState[gymId].battlePhase,t);
    assert.equal(submit(t).ok,false,String(mutate));
  }
});

test('An active Role spends and refunds its own use with Plot Twist',()=>{
  const g=ready(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Actor';
  const cast=game=>require('../class-actor-roles').replace(game.state,'a','protagonist.plot-twist',false,'casting:test');
  cast(g);
  for(const user of ['host','bob','']){
    assert.deepEqual(delivery.project(g,user).plotTwists,[]);
    assert.equal(teams.execute(g,user,input(g),now).status,403);
  }
  const forced=reload(g);
  forced.state.lingeringStatuses=[{id:'forced',type:'curse-iron-ball',series:'Kanto',gym:3,
    targetPlayerId:'a',targetPokemonId:'mon0',status:'active',payload:{forcedItem:'Iron Ball'}}];
  slot(forced).setSnapshot.item='Iron Ball';
  assert.equal(submit(forced).ok,false);
  assert.equal(forced.state.classStateByPlayerId.a.actorRoles.current.spent,false);
  const next=done(submit(g));
  assert.ok(next.state.classStateByPlayerId.a.actorRoles.current.spent);
  assert.ok(teams.execute(next,'alice',input(g),now).duplicate);
  assert.doesNotMatch(JSON.stringify(next.state.log[0]),/mon0|Charmander|Blaze|Ember|Leftovers/);
  const recast=reload(next);cast(recast);
  assert.equal(submit(recast,{moves:['Growl']},{requestId:'repeat'}).ok,false);
  const restored=done(undo(next));
  assert.deepEqual(restored.state.classStateByPlayerId.a.actorRoles,s.classStateByPlayerId.a.actorRoles);
  assert.deepEqual(team(restored),team(g));
  assert.deepEqual(draft(restored),draft(g));
  assert.equal(delivery.project(restored,'alice').plotTwists.length,1);
});

for(const quick of [false,true])test('Plot Twist displays the same Gym limit as the private editor after '+(quick?'Quick Change':'Supporting Cast'),()=>{
  const f=require('./protagonist-performance-fixture'),g=f.previewCopy(quick),playerId='b';
  if(quick)require('../class-actor-roles').replace(g.state,playerId,'protagonist.plot-twist',false,'casting:plot');
  const card=game=>{
    const compact=require('../effect-delivery').project(game,'bob');
    assert.deepEqual(delivery.project(reload(game),'bob').effectStatus,compact);
    return compact.byPlayer.find(p=>p.playerId===playerId).rows.find(r=>r.key==='class:protagonist.plot-twist');
  };
  assert.equal(card(g).status,'ready');
  const offer=delivery.project(g,'bob').actorCopies[0];
  const next=done(f.send(g,'actor-copy',{mode:offer.mode,eventId:offer.eventId,
    performance:{pokemonId:'bmon',revisionNumber:1},changes:{moves:['Ember']}},playerId));
  assert.deepEqual(delivery.project(next,'bob').plotTwists,[]);
  assert.equal(card(next).status,'spent');
  assert.deepEqual(delivery.project(next,'host').effectStatus.byPlayer,[]);
  const restored=done(undo(next));
  assert.equal(card(restored).status,'ready');
  assert.deepEqual(delivery.project(restored,'bob').plotTwists,delivery.project(g,'bob').plotTwists);
});
test('An exact Prop Juggle loan survives an Ability change without authorizing another borrowed Item',()=>{
  const g=ready(),after={item:'Choice Scarf',itemInventoryItemId:'rival'};
  Object.assign(slot(g).setSnapshot,after);
  g.undoFoundation={decisions:[{id:'loan',status:'available',series:'Kanto',gym:3,
    propExchange:[{trainerId:'a',index:0,pokemonId:'mon0',after}]}],requests:[],receipts:[]};
  const next=done(submit(g,{ability:'Blaze'}));
  assert.equal(slot(next).setSnapshot.itemInventoryItemId,'rival');
  assert.deepEqual(team(done(undo(next))),team(g));
  slot(g).setSnapshot.itemInventoryItemId='other';
  assert.equal(submit(g,{ability:'Blaze'}).ok,false);
});

test('Sabotage still enforces forced held Items and banned moves on revision',()=>{
  const g=ready(),s=g.state;
  s.lingeringStatuses=[{id:'forced',type:'curse-iron-ball',series:'Kanto',gym:3,targetPlayerId:'a',
    targetPokemonId:'mon0',status:'active',payload:{forcedItem:'Iron Ball'}}];
  slot(g).setSnapshot.item='Iron Ball';
  assert.equal(submit(g,{item:'Leftovers'}).ok,false);
  assert.equal(submit(g,{item:''}).ok,false);
  assert.equal(slot(done(submit(g,{moves:['Ember']}))).setSnapshot.item,'Iron Ball');
  s.lingeringStatuses=[{id:'block',type:'curse-knock-off',status:'active',targetPokemonName:'Charmander',payload:{targetItemOrMoveName:'Ember'}}];
  slot(g).setSnapshot.item='';
  assert.equal(submit(g,{moves:['Ember']}).ok,false);
});

test('Adaptive Loadout keeps the alternate frozen and delivers the revised primary only to the reporting trainer',()=>{
  const g=ready(false,now,true);
  const next=done(submit(g)),s=next.state;
  assert.deepEqual(slot(next).adaptiveSets[0],slot(next).setSnapshot);
  assert.deepEqual(slot(next).adaptiveSets[1],slot(g).adaptiveSets[1]);
  assert.deepEqual(team(done(undo(next))),team(g));
  next.members.push({userId:'bob',role:'player'});
  s.players.push({id:'b',siteUserId:'bob',name:'Bob',inventory:[]});
  s.battleTeams[gymId].b={locked:true,lockedSlots:[{pokemonRecordId:'b1',pokemonName:'Axew',revealed:true,setSnapshot:{moves:[]}}]};
  s.actionPhaseState.selections['Kanto-G3'].playerVisits.b=[{id:'scout',locationId:'ranger-base'}];
  s.actionServiceSessions.push({id:'report',actionVisitId:'scout',playerId:'b',locationId:'ranger-base',series:'Kanto',gym:3,status:'completed'});
  const read=done(require('../battle-report-commands').execute(next,'bob',{command:'receive-battle-report',playerId:'b',gymId,
    sessionId:'report',requestId:'receive',expectedVersion:next.version,selections:[{ownerPlayerId:'a',pokemonRecordId:'mon0'}]},now));
  const target=delivery.project(read,'bob').battleReports[0].targets[0];
  assert.equal(target.revisionNumber,2);
  assert.deepEqual(target.sets.map(set=>set.moves),[['Ember'],['Growl']]);
  assert.doesNotMatch(JSON.stringify(require('../player-delivery').project(read,'host')),/Ember|Blaze|Growl/);
  assert.equal(undo(read).ok,false);
});

test('Host correction refuses a changed set, draft, closed preview or disclosure of this revision',()=>{
  const next=done(submit(ready()));
  for(const mutate of [g=>slot(g).setSnapshot.moves=['Scratch'],g=>draft(g).item='',
    g=>g.state.phaseState[gymId].battlePhase.substep='rivalBattles',g=>team(g).revisionNumber++]){
    const g=reload(next);mutate(g);assert.equal(undo(g).ok,false);
  }
  const report={kind:'ranger-battle-report',gymId,targets:[{ownerPlayerId:'a',pokemonRecordId:'mon0',revisionNumber:2}]};
  next.privateGameplayRecords=[report];
  assert.equal(undo(next).ok,false);
  report.targets[0].revisionNumber=1;
  assert.equal(undo(next).ok,true);
});
