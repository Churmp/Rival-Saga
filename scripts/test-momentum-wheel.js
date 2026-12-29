'use strict';

const test=require('node:test'), assert=require('node:assert/strict');
const wheel=require('../momentum-wheel'), boundary=require('../post-payout-boundary');
const now='2026-12-11T00:00:00Z';
const owner='gold-account';

for (const [playerId,negate] of [['gold',false],['red',false],['red',true]])
test('Drag Under on an unclaimed Momentum spin for '+playerId+(negate?' with Immunity':' with host undo and replay'),t=>{
  const team=require('../player-team-commands'),drag=require('../class-drag-under-command');
  const undo=require('../undo-commands'),reload=g=>JSON.parse(JSON.stringify(g));
  const acquire=playerId==='gold';
  let g=apply(fixture(),'spin',{draw:acquire?0.71:0.01});
  const userId=playerId==='gold'?owner:'rival';
  g.ownerId='host';
  for (const p of g.state.players) p.trainerClass='';
  if(negate)g.state.players.find(p=>p.id==='gold').inventory=[{id:'answer',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}];
  g.members.push({userId:'rival',role:'player'});
  Object.assign(g.state.players.find(p=>p.id===playerId),{siteUserId:userId,trainerClass:'Fisherman',trainerClassInstanceId:'fish'});
  g.state.classStateByPlayerId={[playerId]:{className:'Fisherman',instanceId:'fish'}};
  g.state.pokemonRecords.push({id:'donor',name:'Seel',trainerId:playerId,status:'Active'});
  const original=structuredClone(g.momentumWheel.spins[0]);
  const pick=game=>drag.options(game,playerId)?.rolls.find(r=>r.momentumSpinId===original.id);
  assert.deepEqual(pick(g),{momentumSpinId:original.id,revision:1,trainer:g.state.players.find(p=>p.id==='gold').name||'Trainer'});
  const cmd={command:'drag-under',playerId,pokemonId:'donor',...pick(g),requestId:'drag',expectedVersion:g.version};
  assert.equal(team.execute(g,'host',cmd,now).status,403);
  for(const changes of [{revision:2},{actionId:'wrong'},{momentumSpinId:'other'}])
    assert.equal(team.execute(g,userId,{...cmd,...changes},now).ok,false);
  for(const changes of [{paymentId:'old'},{choices:[]},{completedAt:now},{playerId:'silver'}]){
    const stale=reload(g);
    Object.assign(stale.momentumWheel.spins[0],changes);
    assert.equal(pick(stale),undefined);
    assert.equal(team.execute(stale,userId,cmd,now).ok,false);
  }
  const replacement=acquire?{draw:0,outcome:'next-tier'}:{draw:0.71,outcome:'cash'};
  t.mock.method(require('../event-engine-commands'),'random',()=>replacement.draw);
  for (let i=0;i<2;i++){
    const input={...cmd,requestId:'drag'+i,expectedVersion:g.version};
    const declared=team.execute(g,userId,input,now);
    assert.ok(declared.ok,declared.error);
    g=reload(declared.game);
    assert.ok(team.execute(g,userId,input,now).duplicate);
    assert.equal(g.state.pokemonRecords.find(p=>p.id==='donor').status,'Released');
    assert.match(wheel.view(g,owner,'gold').blocked,/reroll/);
    assert.equal(wheel.execute(g,owner,request(g,'claim',[]),now).status,409);
    const event=g.state.interactionEvents.find(e=>e.payload?.momentumSpinId===original.id&&e.status==='open');
    if(negate){
      const priority=require('../referee-priority');
      for(let turn=0;turn<g.state.players.length;turn++){
        const current=g.state.interactionEvents.find(e=>e.id===event.id);
        const step=priority.currentInteractionPromptStep(current);
        const order=priority.ensureInteractionPromptPriority(current,step,g.state);
        if(order.currentPriorityPlayerId==='gold')break;
        const pass=require('../referee-pass-command').apply(g,{requestId:'before'+turn,activityId:event.id,
          promptId:step.id,playerId:order.currentPriorityPlayerId,expectedVersion:g.version});
        assert.ok(pass.ok,pass.error);
        g=pass.game;
      }
      const react=require('../referee-response-command').apply(g,{playerId:'gold',requestId:'react',
        activityId:event.id,promptId:'event:'+event.id,inventoryRecordId:'answer',expectedVersion:g.version},now);
      assert.ok(react.ok,react.error);
      const ready=require('./referee-response-fixture').passAll(react.game,event.id);
      const step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents.find(e=>e.id===event.id));
      const cancel=require('../referee-response-resolution').apply(ready,{playerId:'gold',requestId:'settle',
        activityId:event.id,promptId:step.id,expectedVersion:ready.version},now);
      assert.ok(cancel.ok,cancel.error);
      assert.equal(cancel.game.state.interactionEvents.find(e=>e.id===event.id).resolution,'negated');
      assert.equal(cancel.game.state.pokemonRecords.find(p=>p.id==='donor').status,'Released');
      assert.deepEqual(cancel.game.momentumWheel.spins,[original]);
      assert.equal(cancel.game.postRollWindows[0].status,'decision');
      return;
    }
    const passed=require('./referee-response-fixture').passAll(g,event.id);
    const result=require('../referee-resolution-command').apply(passed,{activityId:event.id,promptId:'event:'+event.id,playerId,expectedVersion:passed.version,requestId:'resolve'+i},now);
    assert.ok(result.ok,result.error);
    assert.equal(result.resolution.result,'resolved',result.resolution.reason);
    g=reload(result.game);
    assert.deepEqual(g.momentumWheel.spins,[{...original,...replacement,rerollRevision:2}]);
    const correction={command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:g.version};
    const storage=require('../class-cold-storage').view(g,playerId);
    if(storage){
      const chosen=team.execute(g,userId,{command:'cold-storage',playerId,awardId:storage.awardId,
        inventoryId:storage.tokens[0]?.id||'',expectedVersion:g.version,requestId:'storage'+i},now);
      assert.ok(chosen.ok,chosen.error);
      g=reload(chosen.game);
    }
    const claimed=apply(g,'claim',{choices:acquire?[wheel.view(g,owner,'gold').options[0].id]:[]});
    assert.match(require('../referee-route-reroll').reason(claimed,g.undoFoundation.decisions.find(d=>d.id===correction.decisionId)),/Momentum Wheel/);
    assert.equal(pick(claimed),undefined);
    assert.equal(undo.execute(claimed,'host',{...correction,expectedVersion:claimed.version},now).ok,false);
    if(acquire){
      const reward=claimed.undoFoundation.decisions.at(-1);
      assert.equal(reward.type,'undoMomentumAcquisition');
      const reopened=undo.execute(claimed,'host',{...correction,requestId:'claim-undo'+i,decisionId:reward.id,expectedVersion:claimed.version},now);
      assert.ok(reopened.ok,reopened.error);
      assert.deepEqual(reopened.game.momentumWheel.spins,g.momentumWheel.spins);
      assert.ok(!reopened.game.state.pokemonRecords.some(p=>p.id===reward.pokemonId));
      g=reload(reopened.game);
    }
    if(i)break;
    for (const d of g.undoFoundation.decisions.filter(d=>d.status==='available').reverse()){
      const restored=undo.execute(g,'host',{...correction,decisionId:d.id,requestId:'undo-'+d.id,expectedVersion:g.version},now);
      assert.ok(restored.ok,restored.error);
      g=reload(restored.game);
    }
    assert.deepEqual(g.momentumWheel.spins,[original]);
    assert.equal(g.state.pokemonRecords.find(p=>p.id==='donor').status,'Active');
    require('../event-engine-commands').random.mock.mockImplementation(()=>0.21);
  }
});

test('Momentum owner spends one exact Reroll Token, responds, corrects and replays the same draw',t=>{
  let g=apply(fixture(),'spin',{draw:0.01});
  g.ownerId='host';
  const player=g=>g.state.players.find(p=>p.id==='gold');
  const token={id:'mine',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};
  player(g).inventory=[token,{...token,id:'next'}];
  const original=structuredClone(g.momentumWheel.spins[0]);
  const rng=t.mock.method(require('../event-engine-commands'),'random',()=>0.21);
  for(let i=0;i<2;i++){
    const c={...request(g,'reroll'),...wheel.view(g,owner,'gold').reroll};
    if(!i)assert.equal(c.tokenId,'mine');
    else c.tokenId='mine';
    assert.equal(wheel.execute(g,'host',c,now).status,403);
    for(const bad of [{revision:8},{tokenId:'wrong'},{momentumSpinId:'fake'},{choices:[]},{draw:1}])
      assert.equal(wheel.execute(g,owner,{...c,...bad},now).ok,false);
    const pending=applyReroll(g,c);
    assert.ok(wheel.execute(pending,owner,c,now).duplicate);
    assert.equal(wheel.execute(pending,owner,request(pending,'claim',[]),now).ok,false);
    assert.deepEqual(player(pending).inventory.map(t=>t.id),['next']);
    const activityId=pending.state.liveTable.currentPendingEventId;
    const ready=require('./referee-response-fixture').passAll(pending,activityId);
    const res=require('../referee-resolution-command').apply(ready,{activityId,promptId:'event:'+activityId,playerId:'gold',
      expectedVersion:ready.version,requestId:'resolve'+i},now);
    assert.ok(res.ok,res.error);
    assert.equal(res.resolution.result,'resolved',res.resolution.reason);
    g=JSON.parse(JSON.stringify(res.game));
    assert.equal(g.momentumWheel.spins[0].draw,0.21);
    assert.equal(wheel.view(g,owner,'gold').reroll.revision,2);
    if(i)break;
    rng.mock.mockImplementation(()=>0.73);
    const undo=require('../undo-commands').execute(g,'host',{command:'undo-referee-use',decisionId:g.undoFoundation.decisions.at(-1).id,
      requestId:'correct',expectedVersion:g.version},now);
    assert.ok(undo.ok,undo.error);
    g=JSON.parse(JSON.stringify(undo.game));
    assert.deepEqual(g.momentumWheel.spins,[original]);
    assert.deepEqual(player(g).inventory.find(t=>t.id==='mine'),token);
  }
  function applyReroll(game,c){
    const result=wheel.execute(game,owner,c,now);
    assert.ok(result.ok,result.error);
    result.game.version++;
    return JSON.parse(JSON.stringify(result.game));
  }
});

function fixture({ready=true}={}) {
  const game=require('./victory-road-certification-fixture').fixture();
  game.members=[{userId:owner,role:'player'},{userId:'host',role:'owner'}];
  game.state.players.find(row=>row.id==='gold').siteUserId=owner;
  game.state.testingTools={freeMode:false};
  const result=game.state.gymResults[0];
  result.paymentId='payment';
  result.momentumRewards=[{id:'wheel',kind:'momentum-wheel',playerId:'gold',sourcePaymentId:'payment',status:'pending'}];
  const entitlement=require('../victory-road-entitlements');
  game.victoryRoad=entitlement.prepare(game,now);
  game.victoryRoad.rolls=ready?game.victoryRoad.entitlements.map(row=>({...row,stage:'completed',rewardStatus:'completed'})):[];
  return game;
}

function request(game,command,choices) {
  return {command,requestId:`${command}-${game.version}`,playerId:'gold',entitlementId:'wheel',expectedVersion:game.version,
    ...(choices===undefined?{}:{choices})};
}

function apply(game,command,{draw,choices}={}) {
  const result=wheel.execute(game,owner,request(game,command,choices),now,
    {random:()=>{assert.ok(draw!==undefined,'Only a valid spin may draw');return draw;}});
  assert.equal(result.ok,true,result.error);
  result.game.version++;
  return JSON.parse(JSON.stringify(result.game));
}

test('Take Control can spin the earned Momentum Wheel once and hand the saved outcome back',()=>{
  const game=fixture(), control=require('../trainer-control');
  control.change(game,{id:'host'},{command:'take',requestId:'take',expectedVersion:game.version,playerId:'gold'},now);
  const command=request(game,'spin');
  assert.equal(wheel.execute(game,owner,command,now).status,403);
  const result=wheel.execute(game,'host',command,now,{random:()=>0.5});
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game)), outcome=wheel.view(saved,'host','gold').outcome;
  control.change(saved,{id:owner},{command:'reclaim',requestId:'reclaim',controlId:saved.trainerControl.id,playerId:'gold'},now);
  assert.equal(wheel.view(saved,'host','gold'),null);
  assert.deepEqual(wheel.view(saved,owner,'gold').outcome,outcome);
});
test('Momentum is owner-only, follows all Victory Road rewards and preserves all nine equal intervals',()=>{
  for (const game of [fixture({ready:false}),fixture()]) {
    if (game.victoryRoad.rolls.length) game.state.phaseState[`${game.state.series}:G${game.state.gym}`].flowState='gymPayout';
    const before=structuredClone(game);
    const result=wheel.execute(game,owner,request(game,'spin'),now,{random:()=>assert.fail('Gate must prevent the draw')});
    assert.equal(result.status,409);
    assert.deepEqual(game,before);
  }
  const game=fixture();
  assert.equal(wheel.execute(game,'host',request(game,'spin'),now).status,403);
  assert.equal(wheel.view(game,'host','gold'),null);
  assert.equal(wheel.execute(game,owner,{...request(game,'spin'),expectedVersion:0},now).status,409);
  assert.equal(wheel.slices.length,9);
  for (const [index,slice] of wheel.slices.entries()) {
    const first=request(game,'spin');
    const saved=apply(game,'spin',{draw:(index+.5)/9});
    assert.equal(wheel.view(saved,owner,'gold').outcome.id,slice.id);
    assert.equal(wheel.execute(saved,owner,first,now,{random:()=>assert.fail('Retry cannot redraw')}).duplicate,true);
    assert.equal(wheel.execute(saved,owner,request(saved,'spin'),now,{random:()=>assert.fail('No second spin')}).status,409);
    assert.match(boundary.shopReason(saved),/Momentum Wheel/);
  }
});

function clearSmogFixture() {
  const game=fixture();
  const red=game.state.players.find(row=>row.id==='red');
  red.siteUserId='red-account';
  const targets=game.state.pokemonRecords.filter(row=>row.trainerId==='red').slice(0,3);
  for(const pokemon of targets)pokemon.effectBuffs=[
    {id:`${pokemon.id}-permanent`,type:'levelBonus',amount:2,status:'active',duration:'permanent'},
    {id:`${pokemon.id}-temporary`,type:'levelBonus',amount:1,status:'active',durationGyms:2}
  ];
  return {game,red,targets};
}

test('Momentum Clear Smog accepts zero to two distinct targets and preserves temporary development',()=>{
  const {game,targets}=clearSmogFixture();
  const spun=apply(game,'spin',{draw:1.5/9}), ids=targets.map(row=>row.id);
  for(const choices of [ids,[ids[0],ids[0]],['unavailable']]){
    const illegal=wheel.execute(spun,owner,request(spun,'claim',choices),now);
    assert.equal(illegal.status,409);
    assert.match(illegal.error,/up to two/);
  }
  const skipped=apply(spun,'claim',{choices:[]});
  assert.deepEqual(skipped.state.pokemonRecords,spun.state.pokemonRecords);
  assert.equal(boundary.shopReason(skipped),'');
  const settled=apply(spun,'claim',{choices:ids.slice(0,2)});
  for(const [index,id] of ids.entries()){
    const buffs=settled.state.pokemonRecords.find(row=>row.id===id).effectBuffs;
    assert.deepEqual(buffs.map(row=>row.status),[index<2?'removed':'active','active']);
  }
  assert.equal(wheel.execute(settled,owner,request(spun,'claim',ids.slice(0,2)),now).duplicate,true);
  assert.equal(boundary.shopReason(settled),'');
});

for(const protection of ['guardian','presence'])test(`Momentum Clear Smog waits for ${protection} and protects only the chosen Pokémon`,()=>{
  const {game,red,targets}=clearSmogFixture();
  if(protection==='guardian'){
    game.state.gym=2;
    require('./victory-road-certification-fixture').prepare(game.state);
    const baseline=fixture();
    game.state.gymResults=[{...baseline.state.gymResults[0],key:'Kanto:G2'}];
    game.victoryRoad=require('../victory-road-entitlements').prepare({...game,victoryRoad:undefined},now);
    game.victoryRoad.rolls=game.victoryRoad.entitlements.map(row=>({...row,stage:'completed',rewardStatus:'completed'}));
    game.state.lingeringStatuses=[{id:'guardian',type:'victory-road-guardian-angel',status:'active',targetPlayerId:red.id,
      series:'Kanto',gym:1,payload:{uses:{}}}];
  }else{
    Object.assign(red,{trainerClass:'Ace Trainer',trainerClassInstanceId:'red-ace'});
    game.state.classStateByPlayerId={red:{className:'Ace Trainer',instanceId:'red-ace',presence:1,presenceGymKey:`Kanto:G${game.state.gym}`}};
  }
  const spun=apply(game,'spin',{draw:1.5/9});
  const ids=targets.slice(0,2).map(row=>row.id);
  const pending=apply(spun,'claim',{choices:ids});
  const event=pending.state.interactionEvents[0];
  assert.deepEqual(event.payload[`${protection}Pending`].pokemonIds,ids);
  assert.deepEqual(pending.state.pokemonRecords,spun.state.pokemonRecords);
  assert.match(boundary.shopReason(pending),/pending interaction/);
  const api=require(protection==='guardian'?'../guardian-choice':'../class-presence-choice');
  const body={playerId:red.id,activityId:event.id,pokemonIds:[ids[0]],expectedVersion:pending.version,
    requestId:`protect-${protection}`,...(protection==='presence'?{protect:true}:{})};
  assert.equal(api.execute(pending,owner,body,now).status,403);
  const result=api.execute(pending,red.siteUserId,body,now);
  assert.equal(result.ok,true,result.error);
  assert.equal(api.execute(result.game,red.siteUserId,body,now).duplicate,true);
  assert.equal(boundary.shopReason(result.game),'');
  assert.deepEqual(ids.map(id=>result.game.state.pokemonRecords.find(row=>row.id===id).effectBuffs[0].status),['active','removed']);
});

test('Momentum Wheel Move Injection uses the existing move legality rules',()=>{
  const game=apply(fixture(),'spin',{draw:8.5/9});
  const {options}=wheel.view(game,owner,'gold').injections.find(row=>row.id==='move-injection');
  const {pokemonId,moves:[move]}=options[0],choices=['move-injection',pokemonId,move];
  assert.equal(wheel.execute(game,owner,request(game,'claim',['move-injection',pokemonId,'illegal-move']),now).status,409);
  const awarded=apply(game,'claim',{choices});
  const buff=awarded.state.pokemonRecords.find(row=>row.id===pokemonId).effectBuffs.at(-1);
  assert.equal(buff.type,'moveGrant');
  assert.deepEqual(buff.moveNames,[move]);
});

test('Momentum Restriction Order takes one target per Trainer and restricts every copy for the next two Gyms',()=>{
  const game=apply(fixture(),'spin',{draw:2.5/9});
  const view=wheel.view(game,owner,'gold');
  const choices=view.groups.map((row,index)=>row.options.find(p=>p.name===(index===0?'Abra':'Bulbasaur')).id);
  assert.equal(wheel.execute(game,owner,request(game,'claim',choices.slice(1)),now).status,409);
  const settled=apply(game,'claim',{choices});
  assert.equal(settled.state.lingeringStatuses.length,2);
  assert.equal(boundary.shopReason(settled),'');
  assert.equal(wheel.execute(settled,owner,request(game,'claim',choices),now).duplicate,true);
  const state=settled.state,effects=require('../token-control-effects'),lifecycle=require('../referee-lifecycle');
  const originalGym=state.gym;
  state.pokemonRecords.push({id:'new-abra',name:'Abra',trainerId:'red',status:'Active',rosterType:'Active'});
  for(const [offset,active] of [[0,false],[1,true],[2,true],[3,false]]){
    const gym=originalGym+offset;
    state.gym=gym;
    state.phaseState={[`Kanto:G${gym}`]:{currentPhase:offset===0?'shop':'start'}};
    lifecycle.settle(state,now);
    const options={state,series:'Kanto',gym,seriesOrder:['Kanto']};
    for(const pokemon of state.pokemonRecords){
      assert.equal(effects.battleLegality(state,pokemon,pokemon.name,options).legal,!(active&&['Abra','Bulbasaur'].includes(pokemon.name)),pokemon.id);
    }
    assert.ok(state.lingeringStatuses.every(row=>row.status===(offset===3?'expired':'active')));
  }
});

test('Momentum Restriction Order waits for an affected Trainer’s Presence and protects only their chosen copy',()=>{
  const seed=fixture(),red=seed.state.players.find(row=>row.id==='red');
  Object.assign(red,{siteUserId:'red-account',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-red'});
  seed.state.classStateByPlayerId={red:{className:'Ace Trainer',instanceId:'ace-red',presence:2,presenceGymKey:`Kanto:G${seed.state.gym}`}};
  const drawn=apply(seed,'spin',{draw:2.5/9});
  const pending=apply(drawn,'claim',{choices:wheel.view(drawn,owner,'gold').groups.map(row=>row.options.find(p=>p.name==='Abra').id)});
  assert.equal(pending.state.lingeringStatuses.length,0);
  const event=pending.state.interactionEvents[0];
  const body={playerId:red.id,activityId:event.id,protect:true,pokemonIds:[event.payload.presencePending.pokemonIds[0]],
    requestId:'red-protects',expectedVersion:pending.version};
  const api=require('../class-presence-choice');
  assert.equal(api.execute(pending,owner,body,now).status,403);
  const result=api.execute(pending,red.siteUserId,body,now);
  assert.equal(result.ok,true,result.error);
  assert.equal(api.execute(result.game,red.siteUserId,body,now).duplicate,true);
  assert.equal(boundary.shopReason(result.game),'');
  const [status]=result.game.state.lingeringStatuses;
  assert.deepEqual(status.excludedRosterInstanceIds,body.pokemonIds);
  assert.equal(result.game.state.classStateByPlayerId.red.presence,1);
});

for (const index of [0,3,4,5,6,7,8]) test(`Momentum Wheel settles ${wheel.slices[index].name} exactly once`,()=>{
  const game=apply(fixture(),'spin',{draw:(index+.5)/9}), view=wheel.view(game,owner,'gold');
  const choices=view.injections?(()=>{
    const injection=view.injections.find(row=>row.options.length), first=injection.options[0];
    return [injection.id,first.pokemonId,first.moves[0]];
  })():(view.options||[]).slice(0,view.count).map(row=>row.id);
  if (view.count||view.injections)assert.equal(wheel.execute(game,owner,request(game,'claim',['not-available']),now).status,409);
  if (index===4) {
    assert.equal(view.options.some(row=>row.id==='purge-curse'),false);
    assert.equal(wheel.execute(game,owner,request(game,'claim',Array(3).fill(choices[0])),now).status,409);
  }
  const settled=apply(game,'claim',{choices});
  assert.deepEqual(settled.state.gymResults,game.state.gymResults);
  assert.equal(boundary.shopReason(settled),'');
  assert.equal(wheel.execute(settled,owner,request(game,'claim',choices),now).duplicate,true);
  assert.equal(wheel.execute(settled,owner,request(settled,'claim',choices),now).status,409);
  assert.equal(wheel.view(settled,owner,'gold').completed,true);
  const player=settled.state.players.find(row=>row.id==='gold');
  if (index===6) assert.equal(settled.state.moneyLedger.find(row=>row.sourceType==='momentum-wheel').amount,10000);
  if ([3,4,7].includes(index)) assert.equal(player.inventory.filter(row=>row.sourceType==='momentum-wheel').length,view.count||1);
  if (index===5) {
    const spin=settled.momentumWheel.spins[0];
    assert.deepEqual(player.inventory.filter(row=>row.sourceType==='momentum-wheel'),[{
      id:`${spin.id}:master-ball`,catalogId:'master-ball',name:'Master Ball',type:'ITEM',sourceType:'momentum-wheel',sourceId:spin.id,acquiredAt:now
    }]);
    assert.equal(wheel.execute(game,owner,request(game,'claim',['item-berry-juice']),now).status,409);
  }
  if (index===0) assert.equal(settled.state.pokemonRecords.filter(row=>row.acquisitionMetadata?.sourceType==='momentum-wheel').length,1);
  if (index===8) assert.equal(settled.state.pokemonRecords.find(row=>row.id===choices[1]).effectBuffs.at(-1).sourceType,'momentum-wheel');
  assert.match(wheel.snapshotConflict(settled,{...settled.state,log:[]}),/history/);
});

for(const keep of ['keep-original','keep-reroll'])test('Lucky Break · Momentum '+keep+' is private, retryable and reversible before collection',()=>{
  let g=fixture();
  g.state.players.find(p=>p.id==='gold').perks=['Lucky Break'];
  g=apply(g,'spin',{draw:.71});
  const view=()=>wheel.view(g,owner,'gold'),spin=()=>g.momentumWheel.spins[0];
  const undo=()=>{
    const decision=g.undoFoundation.decisions.findLast(d=>d.status==='available');
    const result=require('../undo-commands').execute(g,'host',{command:'undo',requestId:'undo-'+decision.id,
      expectedVersion:g.version,decisionId:decision.id},now);
    assert.ok(result.ok,result.error);
    g=JSON.parse(JSON.stringify(result.game));g.version++;
  };
  assert.equal(view().canUseLuckyBreak,true);
  const use=request(g,'use-lucky-break');
  assert.equal(wheel.execute(g,'host',use,now).status,403);
  assert.equal(wheel.execute(g,owner,{...use,choices:['cash']},now).ok,false);
  const prior=structuredClone(g);
  g=apply(g,'use-lucky-break',{draw:.85});
  assert.equal(prior.momentumWheel.spins[0].luckyBreak,undefined);
  assert.ok(wheel.execute(g,owner,use,now).duplicate);
  assert.equal(wheel.view(g,'host','gold'),null);
  assert.deepEqual(view().luckyComparison,['Cash','Ditto Token']);
  assert.equal(spin().outcome,'cash');
  assert.equal(wheel.execute(g,owner,request(g,'claim',[]),now).ok,false);
  assert.equal(wheel.execute(g,owner,request(g,'use-lucky-break'),now).ok,false);
  assert.throws(()=>require('../post-roll-momentum').read(g,{momentumSpinId:spin().id}),/Lucky Break/);
  const choose=request(g,keep);
  g=apply(g,keep);
  assert.ok(wheel.execute(g,owner,choose,now).duplicate);
  assert.equal(spin().outcome,keep==='keep-original'?'cash':'ditto');
  assert.equal(view().canUseLuckyBreak,undefined);
  undo();assert.deepEqual(view().luckyComparison,['Cash','Ditto Token']);
  undo();assert.ok(view().canUseLuckyBreak);
  g=apply(g,'use-lucky-break');
  assert.deepEqual(view().luckyComparison,['Cash','Ditto Token']);
  g=apply(g,keep);
  const d=g.undoFoundation.decisions.at(-1);
  g=apply(g,'claim',{choices:[]});
  assert.ok(spin().completedAt);
  assert.ok(require('../momentum-lucky-break').reason(g,d));
  assert.equal(require('../perk-lucky-break').availableForPlayer(g.state,'gold'),false);
});
