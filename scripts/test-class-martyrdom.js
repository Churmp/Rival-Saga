'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const tx=require('../class-martyrdom-transaction');
const effects=require('../token-control-effects');
const now='2026-12-21T05:00:00.000Z',reload=x=>JSON.parse(JSON.stringify(x));
const fixture=require('./martyrdom-fixture');
const open=g=>tx.open(g,{gymId:'Kanto:G3',requestId:'start'},'host',now).game;
const input=g=>({command:'martyrdom',requestId:'take',playerId:'ninja',activate:true,choices:['n-1','n-2',''],expectedVersion:g.version,windowId:g.martyrdomWindow.id});
const choose=(g,extra={})=>tx.execute(g,'ninja-user',{...input(g),...extra},now);
test('Exact payments, mandatory absorption, shields preserved, Class loss, revisions and inverse',()=>{
  const g=open(fixture()),cmd=input(g),s=g.state;
  assert.deepEqual(tx.view(g,['third']),{waiting:true});
  assert.equal(tx.view(g,['ninja']).rows.length,3);
  const result=choose(g);assert.ok(result.ok,result.error);
  const saved=reload(result.game),n=saved.state,d=saved.undoFoundation.decisions.at(-1);
  assert.ok(tx.execute(saved,'ninja-user',cmd,now).duplicate);
  assert.deepEqual(n.players.map(p=>p.balance),[5500,-6000,10000]);
  assert.equal(n.moneyLedger[0].paymentType,'Forced Payment');
  assert.equal(n.players[0].trainerClass,'');
  assert.ok(require('../class-lock').reason(n,n.players[0]));
  assert.equal(n.lingeringStatuses.find(r=>r.id==='shield').status,'active');
  assert.equal(n.lingeringStatuses.find(r=>r.id==='embargo').status,'removed');
  assert.equal(n.lingeringStatuses.filter(r=>r.martyrdomOriginId&&!r.martyrdomRemovedBy&&r.status==='active').length,3);
  assert.equal(n.lingeringStatuses.find(r=>r.martyrdomOriginId==='embargo').targetPlayerId,'ninja');
  const slots=n.battleTeams['Kanto:G3'];
  assert.deepEqual(slots.ninja.lockedSlots.map(t=>t.setSnapshot.item),['Toxic Orb','Toxic Orb','Berry Juice']);
  assert.notEqual(slots.aroma.lockedSlots[0].setSnapshot.item,'Toxic Orb');
  assert.equal(n.phaseState['Kanto:G3'].battlePhase.revisionWindows.length,4);
  for(const change of [x=>x.players[0].balance++,x=>x.lingeringStatuses.pop(),x=>x.battleTeams['Kanto:G3'].ninja.revisionNumber=4,x=>x.players[0].trainerClass='Ninja']){
    const stale=reload(saved);change(stale.state);assert.ok(tx.reason(stale,d));
  }
  assert.equal(tx.reason(saved,d),'');tx.reverse(saved,d);
  for(const field of ['players','lingeringStatuses','classStateByPlayerId','battleTeams','pokemonRecords'])assert.deepEqual(saved.state[field],s[field]);
  assert.ok(tx.view(saved,['ninja']));
});
test('Authorization, stale state, invalid targets and a private pass',()=>{
  const g=open(fixture()),cmd=input(g),before=reload(g);
  assert.equal(tx.execute(g,'host',cmd,now).status,403);
  for(const extra of [{expectedVersion:-1},{windowId:'forged'},{choices:['','','']},{choices:['a-1','n-2','']},{choices:['n-1','n-1','']},{choices:['n-1','n-2','n-3']}])
    assert.equal(choose(g,extra).ok,false);
  assert.deepEqual(reload(g),before);
  const pass=choose(g,{activate:false,choices:[]});assert.ok(pass.ok,pass.error);
  assert.equal(tx.open(pass.game,{},'host',now),undefined);
  assert.deepEqual(pass.game.state.players,g.state.players);
  const stale=reload(g);stale.state.lingeringStatuses[0].status='expired';
  assert.equal(choose(stale).ok,false);
});
test('A full roster of item Curses leaves the targets cleansed without extra absorption',()=>{
  const g=fixture(),s=g.state;
  s.lingeringStatuses.push({...s.lingeringStatuses[0],id:'prior',sourceEffectId:'prior',affectedRosterInstanceIds:['n-1','n-2','n-3'],payload:{forcedItem:'Flame Orb'}});
  const window=open(g);
  assert.deepEqual(tx.view(window,['ninja']).rows[0].targets,[]);
  const r=choose(window,{choices:['','','']});
  assert.ok(r.ok,r.error);
  assert.equal(r.game.state.players[1].balance,-6000);
  assert.equal(r.game.state.lingeringStatuses.filter(t=>t.martyrdomOriginId==='toxic').length,0);
});

test('Foresight transfers private marker membership, preserves exclusions, does not reveal sets and restores the marker',()=>{
  const g=fixture(),s=g.state,e=s.interactionEvents[0];
  e.payload={tokenId:'foresight-curse',persistentStateIds:[]};
  g.privateGameplayRecords=[{id:'m',sourceEffectId:e.id,kind:'foresight-marker',type:'private-foresight-marker',status:'active',
    selectedRosterInstanceIds:['a-1','a-2','t-1','n-1','n-2'],excludedRosterInstanceIds:['a-2','t-1'],privatePayload:{submittedSets:[]}}];
  const w=open(g),view=tx.view(w,['ninja']);
  assert.equal(view.rows.length,1);assert.equal(view.rows[0].name,'Foresight');
  assert.deepEqual(view.rows[0].targets.map(t=>t.id),['n-3']);
  const r=choose(w,{choices:['n-3']});assert.ok(r.ok,r.error);
  const saved=reload(r.game),m=saved.privateGameplayRecords[0],d=saved.undoFoundation.decisions.at(-1);
  assert.deepEqual(m.markedRosterInstanceIds,['n-3']);assert.ok(m.excludedRosterInstanceIds.includes('a-1'));
  assert.equal(saved.state.players[1].balance,-2000);
  assert.equal(JSON.stringify(saved.state).includes('markedRosterInstanceIds'),false);
  assert.equal(tx.reason(saved,d),'');tx.reverse(saved,d);
  assert.deepEqual(saved.privateGameplayRecords,g.privateGameplayRecords);
});
test('Purge is never offered and existing safeguards do not negate the sacrifice',()=>{
  const g=fixture(),s=g.state;
  const [curse,embargo]=s.lingeringStatuses;
  curse.type='curse-purge';curse.payload={globalPurge:true};
  s.lingeringStatuses.push({id:'safe',type:'safeguard',targetPlayerId:'ninja',status:'active',series:'Kanto',gym:3});
  const w=open(g);
  assert.equal(tx.view(w,['ninja']).rows.length,1);
  const result=choose(w,{choices:['']});assert.ok(result.ok,result.error);
  const n=result.game.state;
  assert.deepEqual(n.lingeringStatuses[0],curse);
  assert.equal(n.lingeringStatuses.find(r=>r.id==='safe').status,'active');
  assert.equal(n.lingeringStatuses.find(r=>r.martyrdomOriginId===embargo.id).targetPlayerId,'ninja');
  assert.equal(n.players[1].balance,-2000);
  for(const mutate of [x=>delete x.classStateByPlayerId.ninja.classLock,x=>x.moneyLedger.shift(),x=>x.lingeringStatuses.pop()]){
    const forged=reload(n);mutate(forged);assert.match(tx.snapshotConflict(result.game,forged),/Martyrdom/);
  }
});
test('Conflicting forced items must go to separate targets and total independently',()=>{
  const g=fixture(),s=g.state;
  s.lingeringStatuses[0].affectedRosterInstanceIds=['a-1'];
  const item={...s.lingeringStatuses[0],id:'fire',type:'curse-flame-orb',payload:{forcedItem:'Flame Orb'}};
  s.lingeringStatuses.push(item);s.interactionEvents[0].payload.persistentStateIds.push(item.id);
  const w=open(g);
  assert.equal(choose(w,{choices:['n-1','','n-1']}).ok,false);
  const result=choose(w,{choices:['n-2','','n-1']});assert.ok(result.ok,result.error);
  assert.equal(result.game.state.players[1].balance,-6000);
  assert.equal(result.game.state.lingeringStatuses.find(r=>r.id==='shield').status,'active');
});

const windows=require('../class-window-commands'),wheel=require('../rebrand-acquisition'),lifecycle=require('../class-lifecycle');
const host={userId:'host'},preview=require('../battle-preparation-commands').reveal;
const reveal=g=>({command:'reveal-preview',requestId:'reveal-'+g.version,gymId:'Kanto:G3',expectedVersion:g.version});
test('Team Preview enforces revisions, owner authority, retry and private sacrifice before disclosure',()=>{
  const g=fixture(),command=reveal(g);
  assert.equal(preview(g,{userId:'ninja-user'},command,now).status,403);
  const blocked=reload(g);
  blocked.state.phaseState['Kanto:G3'].battlePhase.revisionWindows=[{status:'pending'}];
  assert.match(preview(blocked,host,command,now).error,/revisions/);
  const opened=preview(g,host,command,now);assert.ok(opened.ok,opened.error);
  const saved=reload(opened.game);
  assert.ok(preview(saved,host,command,now).duplicate);
  assert.match(preview(saved,host,reveal(saved),now).error,/Martyrdom/);
  assert.equal(saved.state.phaseState['Kanto:G3'].battlePhase.teamPreviewRevealedAt,undefined);
  const used=choose(saved).game;
  assert.equal(preview(used,host,reveal(used),now).status,409);
  const pass=choose(saved,{activate:false,choices:[]}).game;
  const after=preview(pass,host,reveal(pass),now);assert.ok(after.ok,after.error);
  assert.equal(after.game.state.phaseState['Kanto:G3'].battlePhase.substep,'teamPreview');
  assert.ok(tx.reason(after.game,pass.undoFoundation.decisions.at(-1)));
});
function step(g,command,playerId=''){
  const cmd={command,playerId,gymKey:'Kanto:G'+g.state.gym,requestId:command+'-'+g.version,expectedVersion:g.version};
  const user=playerId?playerId+'-user':'host';
  const r=windows.execute(g,user,cmd,now);assert.ok(r.ok,r.reason);
  r.game.version++;
  assert.ok(windows.execute(reload(r.game),user,cmd,now).duplicate);
  return reload(r.game);
}
function enter(g){
  const next=reload(g.state);
  next.currentPhase=next.phase='action';
  next.phaseState['Kanto:G'+next.gym]={currentPhase:'action',flowState:'action'};
  return windows.gymEntry(g,next,now);
}
test('Class preparation skips only the verified loss, ages peers, then requires an ordinary owned roll with a fresh lifetime',()=>{
  let g=fixture.preGym(reload(choose(open(fixture())).game),4);
  assert.throws(()=>enter(g),/Prepare Classes/);
  assert.match(tx.snapshotConflict(g,{...g.state,gym:6}),/Martyrdom/);
  g=step(g,'start');
  assert.deepEqual(g.classWindowLedger.entries.map(e=>e.playerId),['aroma','third']);
  assert.match(wheel.targetReason(g.state,'third','ninja'),/Martyrdom/);
  assert.match(wheel.targetReason(g.state,'ninja','ninja','class-change'),/Martyrdom/);
  assert.throws(()=>wheel.openPreGymClass(g,'ninja','return',now),/not available/);
  assert.throws(()=>require('../class-change').replace(g.state,'ninja','Hiker',{phase:'start',now}),/Martyrdom/);
  g=step(step(g,'keep','aroma'),'keep','third');
  const before=reload(g.state.classStateByPlayerId.ninja);
  g.state=enter(g);
  assert.deepEqual(g.state.classStateByPlayerId.ninja,before);
  assert.equal(g.state.classStateByPlayerId.aroma.classAge,4);
  g=step(fixture.preGym(g,5),'start');
  const session=g.state.classAcquisitions.at(-1);
  assert.equal(session.sourceKind,'class-return');
  assert.equal(session.controllerPlayerId,'ninja');
  assert.throws(()=>enter(g),/Finish Class/);
  const cmd={command:'roll',requestId:'roll',sessionId:session.id,playerId:'ninja',expectedVersion:g.version};
  assert.equal(wheel.execute(g,'third-user',cmd,now).ok,false);
  const rolled=wheel.execute(g,'ninja-user',cmd,now);assert.ok(rolled.ok,rolled.error);
  g=reload(rolled.game);
  assert.ok(wheel.execute(g,'ninja-user',cmd,now).duplicate);
  g.state.classAcquisitions.at(-1).rolls.at(-1).result='Hiker';
  const locked=wheel.execute(g,'ninja-user',{...cmd,command:'lock',requestId:'lock',expectedVersion:g.version},now);
  assert.ok(locked.ok,locked.error);g=reload(locked.game);
  assert.equal(g.state.players[0].trainerClass,'Hiker');
  assert.equal(g.state.classStateByPlayerId.ninja.classLock,undefined);
  assert.equal(g.state.classWindow.freeUsed,false);
  for(const p of g.state.players)g=step(g,'keep',p.id);
  assert.equal(enter(g).classStateByPlayerId.ninja.classAge,1);
});
test('Martyrdom spans custom Series order and never accepts fabricated timing or an unrelated blank Class',()=>{
  for(const gym of [8,9]){
    const s=fixture().state;
    Object.assign(s,{gym,seriesOrder:['Kanto','Hoenn','Johto']});
    require('../class-martyrdom-loss').lose(s,'ninja',s.players[0].trainerClassInstanceId,'loss',now);
    for(let delta=0;delta<=2;delta++){
      s.series=gym+delta>9?'Hoenn':'Kanto';s.gym=(gym+delta-1)%9+1;
      assert.equal(lifecycle.inspect(s,'ninja').status,delta<2?'martyrdom-locked':'martyrdom-return');
      assert.equal(Boolean(require('../class-lock').reason(s,s.players[0])),delta<2);
    }
    s.classChangeRecords.at(-1).gym--;
    assert.equal(lifecycle.inspect(s,'ninja').status,'recovery-required');
    assert.ok(require('../class-lock').reason(s,s.players[0]));
    delete s.classStateByPlayerId.ninja;
    assert.equal(lifecycle.inspect(s,'ninja').status,'unassigned');
  }
});
test('Primary lock permits secondary access and rejects replacement or forged loss records',()=>{
  const g=fixture.preGym(choose(open(fixture())).game,4),s=g.state;
  s.doubleMajor={sourceId:'source',gymKey:'Kanto:G4',byPlayerId:{ninja:{className:'Hiker',instanceId:'secondary'}}};
  s.modifierInstances=[{id:'source',modifierId:'double-major',gymKey:'Kanto:G4',status:'active'}];
  assert.equal(require('../class-ability-source').forClass(s,'ninja','Hiker').kind,'secondary');
  assert.ok(require('../victory-road-class-access').candidates(s,'ninja').length);
  assert.deepEqual(require('../victory-road-promotion').candidates(s,'ninja'),[]);
  for(const mutate of [x=>x.players[0].trainerClassInstanceId='fake',x=>x.classChangeRecords.pop(),x=>x.classStateByPlayerId.ninja.classLock.obtainedGym--]){
    const forged=reload(s);mutate(forged);
    assert.match(tx.snapshotConflict(g,forged),/Martyrdom/);
    assert.equal(windows.execute({ ...g,state:forged },'host',{command:'start',requestId:'fake',expectedVersion:g.version,gymKey:'Kanto:G4'},now).ok,false);
  }
});

test('Resolved species Curse requires original and transferred revisions before Team Preview',()=>{
  const g=fixture(),s=g.state;
  const root=require('./class-compensation-fixture').fixture('toxic-curse','Toxic Orb');
  const e=root.state.interactionEvents[0];
  s.lingeringStatuses=s.lingeringStatuses.filter(r=>r.id==='shield');
  s.players[0].balance=0;
  Object.assign(e,{actorPlayerId:'third',phase:'battle',gym:3,eligiblePlayerIds:s.players.map(p=>p.id)});
  Object.assign(e.payload,{targetPokemonId:'a-1',targetPlayerId:'aroma',speciesName:s.pokemonRecords.find(p=>p.id==='a-1').name});
  s.interactionEvents=[e];g.activity=[structuredClone(e)];s.liveTable={currentPendingEventId:'root'};
  s.tokenConsumptions=root.state.tokenConsumptions;s.tokenConsumptions[0].playerId='third';
  for(const slot of s.battleTeams['Kanto:G3'].aroma.lockedSlots)slot.setSnapshot.item=s.teambuilder.buildsByPlayerId.aroma[0].slots[slot.slotIndex].item;
  const ready=require('./referee-response-fixture').passAll(g);
  const result=require('../referee-resolution-command').apply(ready,{requestId:'finish',activityId:'root',promptId:'event:root',playerId:'third',expectedVersion:ready.version},now);
  assert.ok(result.ok,result.error);
  const teams=require('../player-team-commands');
  function confirm(game){
    for(const w of game.state.phaseState['Kanto:G3'].battlePhase.revisionWindows.filter(r=>r.status==='open')){
      const playerId=w.affectedPlayerId;
      const res=teams.execute(game,playerId+'-user',{command:'confirm-revision',playerId,buildId:playerId,
        windowId:w.id,requestId:w.id,gymId:'Kanto:G3',expectedVersion:game.version},now);
      assert.ok(res.ok,res.error);
      game=reload(res.game);
    }
    return game;
  }
  const initial=confirm(result.game);
  const opened=preview(initial,host,reveal(initial),now);
  assert.ok(opened.ok,opened.error);
  const used=choose(opened.game,{choices:['n-1','n-2']});
  assert.ok(used.ok,used.error);
  assert.equal(used.game.state.players[1].balance,-4000);
  const forged=reload(used.game.state);
  forged.phaseState['Kanto:G3'].battlePhase.revisionWindows=[];
  assert.match(teams.snapshotConflict(used.game,forged),/Confirm each affected set/);
  const accepted=confirm(used.game);
  assert.match(tx.reason(accepted,accepted.undoFoundation.decisions.find(d=>d.type==='undoMartyrdom')),/revisions/);
  const done=preview(accepted,host,reveal(accepted),now);
  assert.ok(done.ok,done.error);
  assert.equal(done.game.state.phaseState['Kanto:G3'].battlePhase.substep,'teamPreview');
  const {aroma,ninja}=done.game.state.battleTeams['Kanto:G3'];
  assert.ok(aroma.lockedSlots.every(t=>t.setSnapshot.item!=='Toxic Orb'));
  assert.deepEqual(ninja.lockedSlots.map(t=>t.setSnapshot.item),['Toxic Orb','Toxic Orb','Berry Juice']);
});

test('Series finalization preserves a Gym 9 primary lock and opens the return wheel after a Gym 8 loss',()=>{
  for(const gym of [8,9]){
    const game=require('./series-transition-fixture')(),s=game.state;
    s.gym=gym;
    Object.assign(s.players[0],{trainerClass:'Sage',trainerClassInstanceId:'prior'});
    s.classStateByPlayerId={a:{instanceId:'prior',className:'Sage'}};
    require('../class-martyrdom-loss').lose(s,'a','prior','loss','then');
    s.gym=9;
    require('../series-transition-finalize').apply(game,'Hoenn','now');
    const r=require('../class-window-commands').execute(game,'host',{command:'start',requestId:'new',expectedVersion:game.version,gymKey:'Hoenn:G1'},'now');
    assert.ok(r.ok,r.reason);
    if(gym===9){
      assert.equal(r.game.state.classWindow.status,'complete');
      assert.deepEqual(r.game.classWindowLedger.entries,[]);
      assert.throws(()=>wheel.openPreGymClass(r.game,'a','free',now),/not available/);
    }else{
      assert.equal(r.game.state.classWindow.currentPlayerId,'a');
      assert.equal(r.game.state.classAcquisitions.at(-1).sourceKind,'class-return');
    }
  }
});

test('Voluntary sacrifice leaves real Insurance Policy, Guardian Angel, Presence and Substitute uses untouched',()=>{
  const g=fixture(),s=g.state,protections=[require('../guardian-angel'),require('../insurance-policy')];
  s.seriesOrder=['Kanto'];
  for(const [index,service] of protections.entries()){
    s.lingeringStatuses.push(service.apply({...s,gym:2},{id:'award-'+index,playerId:'ninja'},now).effect);
    assert.equal(service.available(s,'ninja').length,1);
  }
  const ace=require('./double-major-test-fixture')(s,'ninja','Ace Trainer');
  Object.assign(ace,{presence:1,presenceGymKey:'Kanto:G3'});
  const result=choose(open(g));assert.ok(result.ok,result.error);
  const n=reload(result.game.state);
  assert.equal(n.lingeringStatuses.filter(r=>r.martyrdomOriginId).length,3);
  for(const service of protections)assert.deepEqual(service.available(n,'ninja'),service.available(s,'ninja'));
  assert.deepEqual(n.doubleMajor.byPlayerId.ninja,ace);
  assert.equal(n.lingeringStatuses.find(r=>r.id==='shield').status,'active');
  assert.deepEqual(require('../class-ability-source').forClass(n,'ninja','Ace Trainer').record,ace);
});
test('Double Major includes the former Sage while the primary Class remains locked',()=>{
  const g=fixture.preGym(choose(open(fixture())).game,4),s=g.state;
  const source={id:'major',modifierId:'double-major',gymKey:'Kanto:G4',status:'active'};
  s.modifierInstances=[source];
  g.modifierEffectLedger={instances:[{...source,doubleMajorSeed:'saved'}]};
  const next=require('../modifier-double-major').enter(g,{previous:s,state:reload(s)},now);
  assert.deepEqual(Object.keys(next.state.doubleMajor.byPlayerId),['ninja','aroma','third']);
  const granted=next.state.doubleMajor.byPlayerId.ninja;
  assert.equal(require('../class-ability-source').forClass(reload(next.state),'ninja',granted.className).instanceId,granted.instanceId);
  assert.equal(lifecycle.inspect(next.state,'ninja').status,'martyrdom-locked');
  assert.match(wheel.targetReason(next.state,'ninja','ninja','class-change'),/primary Class/);
});

test('Secondary Sage never opens or answers Martyrdom through Double Major or Victory Road',()=>{
  for(const copy of [false,true]){
    const g=fixture(),s=g.state;
    s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Hiker';
    const secondary=require('./double-major-test-fixture')(s,'ninja','Sage');
    if(copy)secondary.copiedAccess={series:'Kanto',gym:2,durationGyms:4,sourceType:'victory-road',reward:'classy'};
    assert.equal(require('../class-ability-source').forNative(s,'ninja','sage.martyrdom').kind,'secondary');
    assert.deepEqual(require('../class-martyrdom').plan(g,'ninja'),[]);
    const result=preview(g,host,reveal(g),now);
    assert.ok(result.ok,result.error);
    assert.equal(result.game.martyrdomWindow,undefined);
    assert.equal(result.game.state.phaseState['Kanto:G3'].battlePhase.substep,'teamPreview');
    const forged={...g,martyrdomWindow:open(fixture()).martyrdomWindow};
    assert.equal(choose(forged).ok,false);
  }
});
test('Sabotage Curse follows Current Transfer once and both authoritative corrections reverse in order',()=>{
  const g=fixture.engineer(),teams=require('../player-team-commands'),transfer=require('../class-current-transfer');
  const r=teams.execute(g,'aroma-user',fixture.transfer(g),now);assert.ok(r.ok,r.error);
  const moved=reload(r.game),prior=moved.undoFoundation.decisions.at(-1);
  const opened=preview(moved,host,reveal(moved),now);assert.ok(opened.ok,opened.error);
  const w=reload(opened.game);
  assert.deepEqual(w.martyrdomWindow.proposal.rows.map(t=>t.pokemonId),['a-2']);
  const cmd={...input(w),choices:['n-1']};
  const taken=teams.execute(w,'ninja-user',cmd,now);assert.ok(taken.ok,taken.error);
  const saved=reload(taken.game),n=saved.state;
  assert.equal(n.players[1].balance,-2000);
  assert.equal(n.players[0].balance,1500);
  assert.equal(n.battleTeams['Kanto:G3'].ninja.lockedSlots[0].setSnapshot.item,'Toxic Orb');
  assert.notEqual(n.battleTeams['Kanto:G3'].aroma.lockedSlots[1].setSnapshot.item,'Toxic Orb');
  assert.equal(n.lingeringStatuses.find(r=>r.martyrdomOriginId).currentTransferId,undefined);
  assert.equal(n.lingeringStatuses.find(r=>r.id==='shield').status,'active');
  assert.ok(teams.execute(saved,'ninja-user',cmd,now).duplicate);
  assert.ok(transfer.reason(saved,prior));
  const d=saved.undoFoundation.decisions.at(-1);
  const undo=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'correct',expectedVersion:saved.version},now);
  assert.ok(undo.ok,undo.error||undo.reason);
  assert.deepEqual(undo.game.state.lingeringStatuses,moved.state.lingeringStatuses);
  assert.deepEqual(undo.game.state.battleTeams,moved.state.battleTeams);
  assert.equal(transfer.reason(undo.game,prior),'');
  for(const change of [x=>x.refereeDeclarationReceipts.root.sabotageGym='Kanto:G2',
    x=>x.state.currentTransferUses[0].blocked=true,x=>x.undoFoundation.decisions.at(-1).status='reversed',
    x=>x.undoFoundation.decisions.at(-1).statusPatches=[]]){
    const forged=reload(moved);change(forged);
    assert.deepEqual(require('../class-martyrdom').candidates(forged,'ninja'),[]);
  }
});

test('Moving a Curse or undoing its transfer invalidates the old private offer before another Preview',()=>{
  const g=fixture.engineer(),teams=require('../player-team-commands');
  const original=preview(g,host,reveal(g),now).game;
  const r=teams.execute(original,'aroma-user',fixture.transfer(original),now);
  assert.ok(r.ok,r.error);
  assert.equal(r.game.martyrdomWindow,undefined);
  const w=preview(r.game,host,reveal(r.game),now).game;
  assert.notEqual(w.martyrdomWindow.id,original.martyrdomWindow.id);
  assert.equal(tx.view(w,['ninja']).rows[0].recipient,'Magnemite');
  const u=require('../undo-commands').execute(w,'host',{command:'undo',decisionId:w.undoFoundation.decisions.at(-1).id,
    requestId:'revoke',expectedVersion:w.version},now);
  assert.ok(u.ok,u.error||u.reason);
  assert.equal(u.game.martyrdomWindow,undefined);
  const again=preview(u.game,host,reveal(u.game),now).game;
  assert.equal(tx.view(again,['ninja']).rows[0].recipient,'Pikachu');
  assert.equal(choose(again,{windowId:w.martyrdomWindow.id,choices:['n-1']}).ok,false);
  assert.ok(choose(again,{choices:['n-1']}).ok);
});

for(const type of ['curse-haze','curse-devolve'])test(type+' refreshes both drafts before private revisions and restores them on undo',()=>{
  const g=fixture.repair(type),s=g.state,key='Kanto:G3';
  const result=choose(open(g),{choices:['n-1']});assert.ok(result.ok,result.error);
  const saved=reload(result.game),before=reload(s),after=saved.state;
  const owners=['aroma','ninja'],form=type==='curse-devolve';
  const field=form?'selectedBattleSpecies':'level',expected=form?['Meganium','Pidgey']:[105,100];
  assert.deepEqual(owners.map(id=>after.teambuilder.buildsByPlayerId[id][0].slots[0][field]),expected);
  const undo=reload(saved),decision=undo.undoFoundation.decisions.at(-1);
  assert.equal(tx.reason(undo,decision),'');tx.reverse(undo,decision);
  for(const k of ['teambuilder','battleTeams','pokemonRecords','lingeringStatuses'])assert.deepEqual(undo.state[k],before[k]);
  let revised=saved;
  for(const w of after.phaseState[key].battlePhase.revisionWindows){
    const playerId=w.affectedPlayerId;
    const response=require('../player-team-commands').execute(revised,playerId+'-user',{command:'confirm-revision',
      playerId,buildId:playerId,windowId:w.id,requestId:w.id,gymId:key,expectedVersion:revised.version},now);
    assert.ok(response.ok,response.error);
    revised=reload(response.game);
  }
  const ready=preview(revised,host,reveal(revised),now);assert.ok(ready.ok,ready.error);
  const teams=ready.game.state.battleTeams[key];
  assert.deepEqual(owners.map(id=>{const t=teams[id].lockedSlots[0];return form?t.selectedBattleSpecies:t.setSnapshot.level;}),expected);
});

test('Absorbed Silence has an owner-only two-move choice that reverses before the sacrifice',()=>{
  const g=fixture.silence(),w=open(g);
  require('./double-major-test-fixture')(w.state,'ninja','Fairy Tale Girl');
  const r=require('../player-team-commands').execute(w,'ninja-user',{...input(w),choices:['n-1']},now);
  assert.ok(r.ok,r.error);
  const used=reload(r.game),parent=used.undoFoundation.decisions.at(-1);
  assert.deepEqual(parent.fairyApplications.map(a=>a.pokemonId),['n-1']);
  assert.ok(require('../class-fairy-tale').view(used,'ninja').key);
  const id=used.state.lingeringStatuses.find(r=>r.martyrdomOriginId).id;
  const command={command:'silencing-choice',requestId:'pick',sourceStatusId:id,playerId:'ninja',buildId:'ninja',
    slotIndex:0,rosterInstanceId:'n-1',moveNames:['Confusion','Disable'],expectedVersion:used.version};
  const moves=require('../silencing-repair-commands'),undo=require('../undo-commands');
  assert.equal(moves.execute(used,'aroma-user',command,now).status,403);
  const p=moves.execute(used,'ninja-user',command,now);assert.ok(p.ok,p.error);
  const n=reload(p.game),child=n.undoFoundation.decisions.at(-1);
  assert.ok(moves.execute(n,'ninja-user',command,now).duplicate);
  assert.equal(child.type,'undoMartyrdomRepair');
  const correct=(game,d)=>undo.execute(game,'host',{command:'undo',requestId:'reverse-'+d.id,decisionId:d.id,expectedVersion:game.version},now);
  assert.equal(correct(n,parent).ok,false);
  const reset=correct(n,child);assert.ok(reset.ok,reset.error||reset.reason);
  for(const field of ['lingeringStatuses','battleTeams','teambuilder'])assert.deepEqual(reset.game.state[field],used.state[field]);
  const restored=correct(reload(reset.game),parent);assert.ok(restored.ok,restored.error||restored.reason);
  assert.deepEqual(restored.game.state.battleTeams,g.state.battleTeams);
  assert.ok(require('../class-ability-source').forClass(restored.game.state,'ninja','Fairy Tale Girl'));
});
for(const choiceKind of ['item','tm'])test('Completed Knock Off '+choiceKind+' loss stays destroyed and adds no payment',()=>{
  const g=fixture(),s=g.state,owner=s.players[1],slot=s.battleTeams['Kanto:G3'].aroma.lockedSlots[0].setSnapshot;
  const moveName=choiceKind==='tm'?'Earthquake':'Sitrus Berry';
  Object.assign(slot,{item:'Sitrus Berry',itemInventoryItemId:'private-a-1',moves:['Earthquake'],
    moveProvenance:[{moveName:'Earthquake',source:'tm',inventoryRecordId:'tm'}]});
  owner.inventory.push({id:'tm',name:'TM: Earthquake',type:'TM',moveName:'Earthquake'});
  const event={id:'hit',status:'resolved',actorPlayerId:'third',payload:{tokenId:'knock-off-curse',targetPlayerId:'aroma',
    targetPokemonId:'a-1',choiceKind,moveName}};
  const outcome=require('../referee-knock-off').resolve(s,event,{series:s.series,gym:s.gym,phase:'battle',now});
  assert.equal(outcome.result,'resolved',outcome.reason);
  event.resolution=outcome.result;event.payload.persistentStateIds=outcome.statusIds;
  s.interactionEvents.push(event);
  g.refereeDeclarationReceipts.hit={sabotageGym:'Kanto:G3'};
  const lost=outcome.resultData.destroyedInventoryRecordId;
  s.lingeringStatuses=s.lingeringStatuses.filter(t=>t.id==='shield');
  assert.equal(tx.open(g,reveal(g),'host',now),undefined);
  s.lingeringStatuses.push(fixture().state.lingeringStatuses.find(t=>t.id==='embargo'));
  const result=choose(open(g),{choices:['']});assert.ok(result.ok,result.error);
  const saved=reload(result.game);
  assert.equal(saved.state.players[1].balance,-2000);
  assert.ok(!saved.state.players[1].inventory.some(t=>t.id===lost));
  tx.reverse(saved,saved.undoFoundation.decisions.at(-1));
  assert.equal(saved.state.players[1].balance,0);
  assert.ok(!saved.state.players[1].inventory.some(t=>t.id===lost));
});

for(const reward of ['classy','dual-citizenship'])test(reward+' grants temporary access under the primary lock with owner authorization, retry and independent undo',()=>{
  const g=require('./pandaemonium-test-fixture').fixture('identity',2,reward),s=g.state;
  const api=require('../victory-road-rewards'),sources=require('../class-ability-source');
  s.seriesOrder=['Kanto'];
  s.players.forEach((p,i)=>Object.assign(p,{trainerClass:['Sage','Rich Kid','Bug Catcher'][i],
    trainerClassInstanceId:'primary-'+p.id,perks:i===1?['Secret Badge']:[],balance:5000,badgePoints:2}));
  s.classStateByPlayerId=Object.fromEntries(s.players.map(p=>[p.id,{className:p.trainerClass,instanceId:p.trainerClassInstanceId}]));
  require('../class-martyrdom-loss').lose(s,'a','primary-a','loss',now);
  const lock=reload(s.classStateByPlayerId.a);
  const choice=reward==='classy'?{className:'Hiker'}:{playerId:'b',className:'Rich Kid',perkId:'secret-badge'};
  const command={command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,choices:[choice],requestId:'claim',expectedVersion:g.version};
  assert.equal(api.execute(g,'b',command,now).ok,false);
  const result=api.execute(g,'a',command,now);assert.ok(result.ok,result.reason);
  const saved=reload(result.game);
  assert.ok(api.execute(saved,'a',command,now).duplicate);
  assert.deepEqual(saved.state.classStateByPlayerId.a,lock);
  assert.equal(sources.forClass(saved.state,'a',choice.className),undefined);
  const undo=api.execute(saved,'host',{command:'undo-reward',playerId:'a',rollId:command.rollId,
    requestId:'undo',expectedVersion:saved.version},now);
  assert.ok(undo.ok,undo.reason);
  assert.equal(undo.game.state.doubleMajor,null);
  assert.deepEqual(undo.game.state.classStateByPlayerId.a,lock);
  const n=reload(saved.state);
  n.gym=2;n.currentPhase='action';n.phaseState['Kanto:G2']={currentPhase:'action',flowState:'action'};
  assert.equal(sources.forClass(n,'a',choice.className).kind,'secondary');
  assert.equal(lifecycle.inspect(n,'a').status,'martyrdom-locked');
  assert.match(wheel.targetReason(n,'a','a','class-change'),/primary Class/);
  assert.deepEqual(require('../victory-road-promotion').candidates(n,'a'),[]);
  n.gym=3;
  assert.equal(lifecycle.inspect(n,'a').status,'martyrdom-return');
  assert.equal(sources.forClass(n,'a',choice.className).kind,'secondary');
});
test('Existing copied access keeps its original counters and expiry through Martyrdom and undo',()=>{
  const g=fixture(),s=g.state,classes=require('../class-ability-source');
  const record={className:'Hiker',instanceId:'earned',counters:{spent:1},copiedAccess:{
    sourceEffectId:'award',series:'Kanto',gym:2,sourceType:'victory-road',reward:'classy',durationGyms:4}};
  s.doubleMajor={sourceId:'victory-road-class-access',gymKey:'Kanto:G2',byPlayerId:{ninja:record}};
  const result=choose(open(g));assert.ok(result.ok,result.error);
  const saved=reload(result.game),n=saved.state;
  assert.deepEqual(classes.forClass(n,'ninja','Hiker').record,record);
  assert.equal(classes.forClass(n,'ninja','Sage'),undefined);
  const undo=reload(saved);
  tx.reverse(undo,undo.undoFoundation.decisions.at(-1));
  assert.equal(classes.forClass(undo.state,'ninja','Sage').kind,'primary');
  assert.deepEqual(classes.forClass(undo.state,'ninja','Hiker').record,record);
  n.gym=4;assert.deepEqual(classes.forClass(n,'ninja','Hiker').record,record);
  n.gym=6;assert.equal(classes.forClass(n,'ninja','Hiker').instanceId,'earned');
  n.gym=7;assert.equal(classes.forClass(n,'ninja','Hiker'),undefined);
});

for(const [gym,phase] of [[2,'battle'],[3,'action']])test('Current Transfer preserves a Curse from Gym '+gym+' '+phase+' without making it billable during Sabotage',()=>{
  const g=fixture.engineer(),s=g.state;
  const original=s.lingeringStatuses.find(r=>r.id==='toxic');
  Object.assign(original,{gym,phase,createdAt:'2026-12-20T02:00:00Z',durationGyms:2,expiresAtSeries:'Kanto',expiresAtGym:4,expiresAtPhase:'battle'});
  Object.assign(s.interactionEvents[0],{series:'Kanto',gym,phase});
  if(phase==='battle')g.refereeDeclarationReceipts.root.sabotageGym='Kanto:G2';
  else delete g.refereeDeclarationReceipts.root.sabotageGym;
  const result=require('../player-team-commands').execute(g,'aroma-user',fixture.transfer(g),now);
  assert.ok(result.ok,result.error);
  const saved=reload(result.game),moved=saved.state.lingeringStatuses.find(r=>r.currentTransferId);
  assert.ok(moved);assert.equal(moved.targetPokemonId,'a-2');
  for(const field of ['sourceEffectId','series','gym','phase','createdAt','durationGyms','expiresAtGym','expiresAtPhase'])
    assert.equal(moved[field],original[field]);
  assert.equal(saved.state.battleTeams['Kanto:G3'].aroma.lockedSlots[1].setSnapshot.item,'Toxic Orb');
  const after=preview(saved,host,reveal(saved),now);assert.ok(after.ok,after.error);
  assert.equal(after.game.martyrdomWindow,undefined);
  assert.equal(after.game.state.phaseState['Kanto:G3'].battlePhase.substep,'teamPreview');
  assert.equal(after.game.state.players[0].trainerClass,'Sage');
  assert.deepEqual(after.game.state.players.map(p=>p.balance),saved.state.players.map(p=>p.balance));
});
