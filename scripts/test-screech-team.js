'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../class-screech-route'),source=require('../class-screech'),priority=require('../referee-priority');
const drafts=require('../modifier-battle-drafts');
const now='2026-12-21T21:00:00Z',gymKey='Kanto:G2';
const reload=g=>JSON.parse(JSON.stringify(g));
const ok=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const root=g=>g.state.interactionEvents.findLast(source.isRoot);
const latest=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=latest(g),user='host')=>require('../undo-commands').execute(g,user,{command:'undo',decisionId:d.id,
  expectedVersion:g.version,requestId:'undo-'+g.version},now);
const use=(g,c,id='b')=>require('../player-team-commands').execute(g,id,c,now);
const {fixture,spin,draft}=require('./screech-team-fixture');
function settle(g,response=false){
  const id=root(g).id;
  const ready=require('./referee-response-fixture').passAll(g,id);
  const e=root(ready),step=priority.currentInteractionPromptStep(e);
  const c={activityId:id,promptId:step.id,playerId:response?step.actorPlayerId:e.actorPlayerId,requestId:'finish'+g.version,expectedVersion:ready.version};
  return ok(require(response?'../referee-response-resolution':'../referee-resolution-command').apply(ready,c,now));
}
const declare=(g,improved=true)=>({playerId:'b',teamRoll:api.view(g,'b')[0].teamRoll,revision:1,
  command:improved?'route-improved-screech':'route-screech',requestId:'declare',expectedVersion:g.version});
const select=(g,indices)=>({playerId:'b',teamRoll:root(g).payload.teamRoll,revision:1,eventId:root(g).id,indices,
  command:'route-screech-select',requestId:'pick',expectedVersion:g.version});
const ledger=g=>g.formatReplacementLedger||g.battleDraftLedger;
for(const kind of ['format','ability-draft','move-draft']){
  for(const improved of [false,true])test(kind+' '+(improved?'Improved Screech':'Screech')+' authorizes, resolves and reverses the exact pending roll',()=>{
    const g=fixture(kind),input=declare(g,improved);
    assert.equal(use(g,input,'a').status,403);
    for(const patch of [{actionId:'bad'},{revision:2},{expectedVersion:0},{teamRoll:{...input.teamRoll,unexpected:true}}])assert.equal(use(g,{...input,...patch}).ok,false);
    const active=ok(use(g,input));
    const forged=reload(g.state);forged.interactionEvents.push(root(active));
    assert.match(require('../referee-save-guard').snapshotConflict(g,forged),/Screech/);
    assert.equal(drafts.restore(g,{gymBattleDraftAssignments:[]}).ok,false);
    assert.ok(use(active,input).duplicate);
    assert.equal(source.allowance(active.state,'b').ordinary,1);
    assert.equal(kind==='format'?spin(active).ok:draft(active,{command:'choose',optionId:g.battleDraftLedger.source.offers.a[0]}).ok,false);
    const ready=settle(active),options=api.view(ready,'b')[0].options;
    assert.equal(options.length,improved?4:3);
    assert.deepEqual(api.view(ready,'a'),[]);
    if(kind!=='format'&&improved)assert.equal(options[0].name,'Private batch');
    const pick=select(ready,improved?[0,2]:[2]);
    assert.equal(use(ready,pick,'a').status,403);
    assert.equal(use(ready,{...pick,indices:[1,1]}).ok,false);
    const done=ok(use(ready,pick));
    assert.ok(use(done,pick).duplicate);
    assert.equal(undo(done,latest(done),'b').status,403);
    const restored=ok(undo(done));
    assert.deepEqual(ledger(restored),ledger(g));
    assert.deepEqual(api.view(restored,'b')[0].options,options);
    let before=restored;
    for(let i=0;i<8&&root(before);i++)before=ok(undo(before));
    assert.equal(root(before),undefined);
    const replay=settle(ok(use(before,{...declare(before,improved),requestId:'again'})));
    assert.deepEqual(api.view(replay,'b')[0].options,options);
    assert.equal(source.allowance(before.state,'b').ordinary,2);
    if(kind==='format'){
      const accepted=ok(spin(done));
      assert.equal(undo(accepted,latest(done)).ok,false);
      const records=accepted.formatReplacementLedger.records;
      assert.equal(records.length,improved?2:1);
      assert.ok(records.every(r=>r.status==='accepted'&&r.coveredGym===2));
      assert.equal(spin(accepted,'collect-format',records[0].id,'b').status,403);
      return;
    }
    const offers=drafts.project(done,'a').offers;
    assert.equal(offers.length,improved?2:1);
    assert.ok(offers.every(o=>o.choices.length===5&&new Set(o.choices).size===5));
    assert.deepEqual(drafts.project(done,'b').offers[0].choices,[]);
    assert.equal(draft(done,{command:'choose',batchIndex:offers.length,optionId:offers[0].choices[0]}).ok,false);
    let game=done;
    for(const offer of offers.slice().reverse()){
      const c={command:'choose',batchIndex:offer.batchIndex,pokemonId:'ordinary',optionId:offer.choices[0]};
      assert.equal(draft(game,c,'b').status,403);
      assert.ok(drafts.lockError(game.state,'a'));
      game=ok(draft(game,c));
      assert.equal(undo(game,latest(done)).ok,false);
    }
    assert.equal(drafts.lockError(game.state,'a'),'');
    const picks=drafts.project(game,'a').assignments;
    assert.equal(picks.length,offers.length);
    function names(state){
      const access=require('../server-team-rules').createAccess(state),p=state.pokemonRecords[0];
      return kind==='ability-draft'?access.teambuilderAbilityOptionsForPokemon(p):
        access.legalMoveOptionsForPokemon(p,state.players[0]).map(r=>r.name);
    }
    for(const pick of picks)assert.ok(names(game.state).includes(pick.option),pick.option);
    const expired=reload(game.state);expired.gym=3;
    const native=names({...expired,gymBattleDraftAssignments:[]});
    assert.deepEqual(names(expired),native);
    assert.deepEqual(drafts.project(game,'b').assignments,[]);
    const reopened=ok(draft(game,{command:'undo-choice',batchIndex:0}));
    assert.ok(drafts.lockError(reopened.state,'a'));
    assert.equal(drafts.project(reopened,'a').assignments.length,offers.length-1);
    assert.deepEqual(api.view(reopened,'b'),[]);
  });
  for(const defense of ['immunity','teleport','dirty-trick'])test(kind+' preserves the original on '+defense,t=>{
    const g=fixture(kind);
    t.mock.method(require('node:crypto'),'randomInt',()=>0);
    require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'a',targetPlayerId:'a',sourceEffectId:'payday'});
    const active=ok(use(g,declare(g))),e=root(active),step=priority.currentInteractionPromptStep(e);
    assert.equal(active.state.players[1].balance,9000);
    const id=priority.ensureInteractionPromptPriority(e,step,active.state).currentPriorityPlayerId;
    const action=defense==='dirty-trick'?{classAbility:defense,call:'heads'}:{inventoryRecordId:'shield'};
    if(defense==='dirty-trick')require('./double-major-test-fixture')(active.state,id,'Plasma Grunt');
    else active.state.players.find(p=>p.id===id).inventory.push({id:'shield',type:'TOKEN',tokenDefinitionId:defense,name:defense==='teleport'?'Teleport':'Immunity'});
    const blocked=ok(require('../referee-response-command').apply(active,{...action,activityId:e.id,promptId:step.id,playerId:id,requestId:'block',expectedVersion:active.version},now));
    const done=settle(blocked,true);
    assert.deepEqual(ledger(done),ledger(g));
    assert.equal(done.state.players[1].balance,9000);
    assert.equal(source.allowance(done.state,'b').ordinary,1);
    assert.ok(!done.state.interactionEvents.some(e=>e.sourceType==='route-screech-choice'));
    if(kind==='format'){
      assert.equal(done.state.liveTable.currentPendingEventId,g.formatReplacementLedger.records[0].id);
      ok(spin(done));
    }
  });
}

for(const hostile of [false,true])test('Improved Format collects separate '+(hostile?'protected hostile and positive':'identical positive')+' rewards this Gym',t=>{
  const g=fixture('format'),source=require('../post-roll-format-replacement');
  const draws=['stabmons',hostile?'bluntmons':'stabmons','inheritance'];
  t.mock.method(source,'drawResult',()=>draws.shift());
  const ready=settle(ok(use(g,declare(g))));
  const saved=ok(use(ready,select(ready,[1,2])));
  const accepted=ok(spin(saved));
  const [first,second]=accepted.formatReplacementLedger.records;
  const paid=ok(spin(accepted,'collect-format',first.id));
  const active=game=>game.state.lingeringStatuses.filter(s=>s.sourceType==='format-replacement');
  assert.equal(active(paid)[0].payload.coveredGym,2);
  assert.equal(spin(paid,'collect-format',first.id).ok,false);
  if(hostile)paid.state.lingeringStatuses.push({id:'guardian',type:'victory-road-guardian-angel',targetPlayerId:'c',status:'active',series:'Kanto',gym:1,durationGyms:3,payload:{}});
  const done=ok(spin(paid,'collect-format',second.id));
  if(!hostile){
    assert.deepEqual(active(done).map(s=>s.sourceEffectId),[first.id,second.id]);
    const back=ok(spin(done,'undo-format-collection',second.id,'host'));
    assert.deepEqual(active(back),active(paid));
    return;
  }
  const id='format-response:'+second.id;
  const passed=require('./referee-response-fixture').passAll(done,id);
  const waiting=ok(require('../referee-resolution-command').apply(passed,{activityId:id,promptId:'event:'+id,playerId:'a',requestId:'hostile',expectedVersion:passed.version},now));
  const final=require('./choose-defensive-resource')(waiting);
  assert.deepEqual(active(final).filter(s=>s.format==='bluntmons').map(s=>s.targetPlayerId),['b']);
  assert.equal(active(final).filter(s=>s.format==='stabmons').length,1);
  const reversed=ok(undo(final));
  assert.deepEqual(active(reversed),active(paid));
});
for(const kind of ['format','move-draft','ability-draft'])test(kind+' respects timing, suppression, Payday affordability and self-use',()=>{
  const g=fixture(kind),s=g.state;
  s.battleTeams={[gymKey]:{a:{locked:true}}};
  assert.deepEqual(api.view(g,'b'),[]);
  delete s.battleTeams;
  s.classStateByPlayerId.b.frozenAbilities=[{abilityId:'guitarist.screech',instanceId:'guitar'}];
  assert.deepEqual(api.view(g,'b'),[]);
  delete s.classStateByPlayerId.b.frozenAbilities;
  require('../token-control-effects').resolvePayday(s,{actorPlayerId:'a',targetPlayerId:'a',sourceEffectId:'payday'});
  s.players[1].balance=999;
  assert.deepEqual(api.view(g,'b'),[]);
  Object.assign(s.players[0],{trainerClass:'Guitarist',trainerClassInstanceId:'own',balance:0});
  s.classStateByPlayerId.a={className:'Guitarist',instanceId:'own'};
  const input={command:'route-improved-screech',teamRoll:api.view(g,'a')[0].teamRoll,revision:1,expectedVersion:g.version,requestId:'own',playerId:'a'};
  const ready=settle(ok(use(g,input,'a')));
  assert.equal(ready.state.players[0].balance,0);
  if(kind!=='format')assert.equal(api.view(ready,'a')[0].options[0].name,g.battleDraftLedger.source.offers.a.join(', '));
});

test('Authenticated owners see Screech on fresh Format and Gym draws without exposing offers, replay or receipts',async t=>{
  const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
  const server=await startTemporaryServer('screech-team');
  t.after(()=>stopTemporaryServer(server));
  const id='team-rolls';
  const {owner,other,host,request,read,write,base}=await require('./class-d-payout-fixture').seed(server,id);
  const room=read();
  for(const kind of ['format','ability-draft','move-draft']){
    const g=fixture(kind,false);
    Object.assign(g.state.players[0],{trainerClass:'Guitarist',trainerClassInstanceId:'own'});
    g.state.classStateByPlayerId.a={className:'Guitarist',instanceId:'own'};
    g.state.players.forEach((p,i)=>p.siteUserId=[owner,other,host][i].body.user.id);
    write({...room,...g,id,members:room.members});
    const draw=kind==='format'?{command:'draw-format-spin',replacementId:g.formatReplacementLedger.records[0].id}:
      {command:'draw',playerId:'a',modifierId:kind,gymKey};
    const response=await request(base+(kind==='format'?'/format-replacements':'/gym-modifiers'),
      {...draw,expectedVersion:g.version,requestId:'roll'},owner.cookie);
    assert.equal(response.status,200,response.body.error);
    const row=response.body.routeScreech[0];
    assert.equal(row.playerId,'a');
    const input={command:'route-improved-screech',playerId:'b',teamRoll:row.teamRoll,revision:row.revision,expectedVersion:read().version,requestId:'declare'};
    assert.equal((await request(base+'/player-teams',input,owner.cookie)).status,403);
    const declared=await request(base+'/player-teams',input,other.cookie);
    assert.equal(declared.status,200,declared.body.error);
    const g2=read();
    const ready=settle(g2);
    write(ready);
    for(const account of [owner,other,host]){
      const view=await request(base+'/state',null,account.cookie,'GET');
      assert.equal(view.status,200,view.body.error);
      assert.equal(view.body.privateGameplay.routeScreech[0]?.options?.length,account===other?4:undefined);
      assert.ok(!view.body.rosterReceipts&&!view.body.postRollReplay&&!view.body.battleDraftLedger);
      if(kind!=='format'&&account!==owner)assert.ok(view.body.privateGameplay.battleDrafts.offers.every(o=>!o.choices.length));
    }
  }
});
