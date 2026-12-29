'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {fixture,gymKey}=require('./class-d-payout-fixture');
const {project}=require('../effect-delivery');
const now='2026-12-21T19:00:00.000Z';
const reload=g=>JSON.parse(JSON.stringify(g));
const result=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const undo=(g,id,user='host')=>require('../undo-commands').execute(g,user,{command:'undo',expectedVersion:g.version,
  decisionId:id,requestId:'undo-'+g.version},now);

const rebrand=require('../rebrand-acquisition');
const rockKey='class:ruin-maniac.rock-collection',soundKey='class:guitarist.sound-tm';
const psychicKey='class:mystic.psychic-tm',toxicKey='class:ninja.toxic';
function acquireTm(className,{deferred=false}={}){
  const g=fixture(),s=g.state;
  g.members=[{userId:'host',role:'owner'},{userId:'owner',role:'player'}];
  s.players[0].siteUserId='owner';
  s.players[1].siteUserId='host';
  if(className==='Ninja')s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Plasma Grunt';
  if(deferred)s.modifierInstances=[{id:'defer',modifierId:'classless-gym',gymKey,status:'active'}];
  s.players[0].inventory=[{id:'prior',type:'TM',name:'Stealth Rock',catalogId:'tm-stealth-rock'}];
  s.players[1].inventory=[{id:'shield',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'}];
  s.phase=s.currentPhase='shop';
  s.phaseState[gymKey]={currentPhase:'shop',flowState:'shopping'};
  const event={id:'tm',status:'resolved',actorPlayerId:'aroma',payload:{tokenId:'rebrand',consumptionRecordId:'paid',targetPlayerId:'ninja'}};
  s.interactionEvents=[event];
  g.refereeDeclarationReceipts={tm:{identity:JSON.stringify([event.id,'paid','aroma'])}};
  const ace=require('./double-major-test-fixture')(s,'ninja','Ace Trainer');
  Object.assign(ace,{presenceGymKey:gymKey,presence:1,presencePreviousWins:2});
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'n-1'},
    {series:s.series,gym:s.gym,now,makeId:()=>'tm-substitute'});
  const opened=rebrand.open(g,event,now);
  const step=(game,command)=>result(rebrand.execute(game,'host',{command,sessionId:opened.session.id,
    playerId:'aroma',expectedVersion:game.version,requestId:command},now));
  const rolled=step(opened.game,'roll');
  rolled.state.classAcquisitions.at(-1).rolls.at(-1).result=className;
  return step(rolled,'lock');
}
const tmRow=(g,key,user='owner')=>project(g,user).byPlayer.find(p=>p.playerId==='ninja')?.rows.find(r=>r.key===key);
const tmUse=(g,key)=>project(g,'host').usage.find(r=>r.playerId==='ninja'&&r.key===key);

for(const [name,key,move,tag] of [['Mystic',psychicKey,'Psyshock'],['Ruin Maniac',rockKey,'Rock Slide'],['Guitarist',soundKey,'Thunderbolt',true],
    ['Guitarist',soundKey,'Assist',true],['Guitarist',soundKey,'Bug Buzz']]){
  test('TM guidance · '+move+' is private to the recipient, survives reload and reverses in order',()=>{
    const g=acquireTm(name),before=reload(g),session=g.state.classAcquisitions.at(-1);
    const publicRow={playerId:'ninja',kind:'primary',key,used:false};
    assert.deepEqual(tmUse(g,key),publicRow);
    assert.equal(tmRow(g,key,'host'),undefined);
    const row=tmRow(g,key);
    assert.equal(row.status,'decision');
    assert.deepEqual(Object.keys(row),['key','status','reason']);
    assert.deepEqual(g,before);
    const task=session.requiredEffects.find(t=>t.status==='pending');
    if(key===psychicKey)assert.ok(task.options.every(o=>o.type==='Psychic'));
    const productId=task.options.find(o=>o.name===move)?.id;
    assert.ok(productId,move);
    const input={command:'choose-tm',playerId:'ninja',sessionId:session.id,productId,expectedVersion:g.version,requestId:'pick'};
    assert.equal(rebrand.execute(g,'host',input,now).status,403);
    assert.equal(rebrand.execute(g,'owner',{...input,expectedVersion:0},now).ok,false);
    assert.equal(rebrand.execute(g,'owner',{...input,productId:'invalid'},now).ok,false);
    if(key===psychicKey)assert.equal(rebrand.execute(g,'owner',{...input,productId:'tm-toxic'},now).ok,false);
    const after=result(rebrand.execute(reload(g),'owner',input,now));
    assert.equal(rebrand.execute(after,'owner',input,now).duplicate,true);
    assert.equal(rebrand.execute(after,'owner',{...input,productId:'invalid'},now).ok,false);
    assert.equal(tmRow(after,key).status,'spent');
    assert.deepEqual(tmUse(after,key),{...publicRow,used:true});
    assert.deepEqual(after.state.players[0].inventory.map(i=>i.name),['Stealth Rock',move]);
    assert.equal(after.state.classStateByPlayerId.ninja.guitaristSoundMove?.name,tag?move:undefined);
    const changed=reload(after),{soundMoves}=require('../class-encore-training');
    const source=()=>require('../class-ability-source').forNative(changed.state,'ninja',key.slice(6));
    if(key===soundKey)assert.ok(soundMoves(source()).includes(move));
    const replace=next=>require('../class-change').replace(changed.state,'ninja',next,{phase:'shop',sourceEventId:next,now});
    replace('Ninja');
    assert.equal(tmRow(changed,key),undefined);
    assert.deepEqual(changed.state.players[0].inventory,after.state.players[0].inventory);
    replace(name);
    assert.equal(tmUse(changed,key).used,false);
    assert.equal(tmRow(changed,key).status,'waiting');
    if(key===soundKey)assert.equal(soundMoves(source()).includes(move),!tag);
    assert.deepEqual(after.state.players[1].inventory,g.state.players[1].inventory);
    assert.equal(after.state.interactionEvents.some(e=>e.status==='open'),false);
    const sold=reload(after);
    sold.state.players[0].inventory.pop();
    assert.equal(tmUse(sold,key).used,true);
    sold.state.gym++;
    assert.equal(tmUse(sold,key).used,false);
    const parent=g.rebrandUndo.at(-1).id,child=after.rebrandUndo.at(-1).id;
    assert.equal(undo(after,parent).ok,false);
    assert.equal(undo(after,child,'owner').ok,false);
    const reopened=result(undo(after,child));
    for(const {state} of [g,after,reopened]){
      if(key===psychicKey)assert.equal(state.classStateByPlayerId.ninja.shrineUses,2);
      assert.equal(state.doubleMajor.byPlayerId.ninja.presence,1);
      assert.equal(state.lingeringStatuses.find(r=>r.id==='tm-substitute')?.status,'active');
    }
    assert.deepEqual(tmRow(reopened,key),row);
    assert.deepEqual(tmUse(reopened,key),publicRow);
    assert.deepEqual(reopened.state.players[0].inventory,g.state.players[0].inventory);
    assert.equal(reopened.state.classStateByPlayerId.ninja.guitaristSoundMove,undefined);
    assert.equal(tmRow(result(undo(reopened,parent)),key),undefined);
  });
}

test('TM guidance · stale origins, changed Class instances, another wheel, suppression and secondary access',()=>{
  const pending=acquireTm('Ruin Maniac');
  for(const change of [
    (g,s)=>delete g.rebrandOrigins[s.id],(g,s)=>g.rebrandOrigins[s.id].controllerPlayerId='third',
    (g,s)=>s.classInstanceId='replaced',(g,s)=>s.phase='action',(g,s)=>s.requiredEffects[0].options=[],
    g=>g.state.classAcquisitions.unshift({status:'review'}),
    g=>{const r=g.state.classStateByPlayerId.ninja;r.frozenAbilities=[{abilityId:rockKey.slice(6),instanceId:r.instanceId}];}
  ]){
    const g=reload(pending);
    change(g,g.state.classAcquisitions.at(-1));
    assert.notEqual(tmRow(g,rockKey).status,'decision');
    assert.equal(tmUse(g,rockKey).used,false);
  }
  require('./double-major-test-fixture')(pending.state,'ninja','Guitarist');
  assert.equal(tmRow(pending,rockKey).status,'decision');
  assert.equal(tmRow(pending,soundKey).status,'waiting');
  assert.equal(tmUse(pending,soundKey).used,false);
});

test('TM guidance · automatic Toxic follows the acquisition receipt and reverses with the Class lock',()=>{
  const g=acquireTm('Ninja'),s=g.state,session=s.classAcquisitions.at(-1);
  const input={command:'lock',playerId:'aroma',sessionId:session.id,requestId:'lock',expectedVersion:g.version-1};
  assert.equal(session.status,'completed');
  assert.equal(rebrand.execute(g,'host',input,now).duplicate,true);
  assert.equal(rebrand.execute(g,'owner',input,now).status,403);
  assert.equal(tmRow(g,toxicKey).status,'spent');
  assert.equal(tmRow(g,toxicKey,'host'),undefined);
  assert.deepEqual(tmUse(g,toxicKey),{playerId:'ninja',kind:'primary',key:toxicKey,used:true});
  assert.deepEqual(s.players[0].inventory.map(i=>i.name),['Stealth Rock','Toxic']);
  assert.equal(s.players[0].inventory[1].id,s.classStateByPlayerId.ninja.fixedGrantReceipt.inventoryIds[0]);
  assert.equal(s.interactionEvents.some(e=>e.status==='open'),false);
  const sold=reload(g);
  sold.state.players[0].inventory.pop();
  assert.equal(tmUse(sold,toxicKey).used,true);
  for(const change of [
    r=>r.sourceEventId='wrong',r=>r.classInstanceId='old',r=>r.inventoryIds=[]
  ]){
    const stale=reload(g);
    change(stale.state.classStateByPlayerId.ninja.fixedGrantReceipt);
    assert.equal(tmUse(stale,toxicKey).used,false);
  }
  const lost=reload(g);
  require('../class-change').replace(lost.state,'ninja','Plasma Grunt',{phase:'shop',sourceEventId:'change',now});
  assert.deepEqual(lost.state.players[0].inventory,s.players[0].inventory);
  assert.equal(tmRow(lost,toxicKey),undefined);
  const id=g.rebrandUndo.at(-1).id;
  assert.equal(undo(g,id,'owner').ok,false);
  const back=result(undo(g,id));
  assert.equal(back.state.players[0].trainerClass,'Plasma Grunt');
  assert.deepEqual(back.state.players[0].inventory.map(i=>i.id),['prior']);
  assert.equal(tmUse(back,toxicKey),undefined);
  for(const state of [s,back.state]){
    assert.equal(state.players[1].inventory[0].id,'shield');
    assert.equal(state.doubleMajor.byPlayerId.ninja.presence,1);
    assert.equal(state.lingeringStatuses.find(i=>i.id==='tm-substitute').status,'active');
  }
});

for(const [name,key] of [['Mystic',psychicKey],['Ninja',toxicKey]]){
  test('TM guidance · '+name+' waits through Classless Gym and excludes secondary acquisition',()=>{
    const g=acquireTm(name,{deferred:true}),s=g.state;
    assert.equal(s.classAcquisitions.at(-1).deferredAcquisition.status,'pending');
    assert.equal(tmUse(g,key).used,false);
    assert.equal(tmRow(g,key).status,'blocked');
    assert.deepEqual(s.players[0].inventory.map(i=>i.id),['prior']);
    const m=s.modifierInstances.find(r=>r.modifierId==='classless-gym');
    m.status='expired';
    const resume=()=>require('../modifier-classless').resume(g,{},now,{modifierId:m.id,phase:'shop'});
    resume();
    const before=reload(g);
    resume();
    assert.deepEqual(reload(g),before);
    assert.equal(tmUse(g,key).used,key===toxicKey);
    assert.equal(tmRow(g,key).status,key===toxicKey?'spent':'decision');
    assert.equal(s.players[0].inventory.length,key===toxicKey?2:1);
    const copy=acquireTm('Ruin Maniac');
    require('./double-major-test-fixture')(copy.state,'ninja',name);
    assert.equal(tmRow(copy,key).status,'waiting');
    assert.deepEqual(tmUse(copy,key),{playerId:'ninja',kind:'secondary',key,used:false});
  });
}

const {researchGame}=require('./ruin-research-fixture');
const research=require('../class-ruin-research');
const researchKeys=['class:ruin-maniac.field-research','class:ruin-maniac.ancient-power'];
const researchRows=(g,user='owner',offers)=>project(g,user,undefined,offers).byPlayer
  .find(r=>r.playerId==='ninja')?.rows.filter(r=>researchKeys.includes(r.key));
const researchUsage=g=>project(g,'host').usage.filter(r=>r.playerId==='ninja'&&researchKeys.includes(r.key));
const collect=(g,command='pay')=>require('../gym-payment-commands').execute(g,'host',{command,gymKey,
  ...(command==='undo'?{paymentId:g.state.gymResults[0].paymentId}:{}),expectedVersion:g.version,requestId:command+g.version},now);
function researchPick(game){
  const offer=research.view(game,'ninja'),learner=offer.pokemon.find(p=>p.moves.length);
  return {playerId:'ninja',requestId:'pick',expectedVersion:game.version,
    levelId:'n-1',moveId:learner?.id||'',move:learner?.moves[0]||''};
}
for(const count of [0,1,2,3])test('Research guidance · '+count+' qualifying Pokémon, private thresholds and payment correction',()=>{
  const g=researchGame(count),original=structuredClone(g);
  const rows=researchRows(g);
  assert.deepEqual(rows.map(r=>r.key),researchKeys);
  assert.deepEqual(rows.map(r=>r.status),['waiting',count>=2?'ready':'waiting']);
  if(count)assert.match(rows[0].reason,new RegExp(count+' Shard'));
  if(count>=2)assert.equal(rows[1].reason.includes('TM Move'),count>=3);
  assert.deepEqual(researchRows(g,'owner',{ruinResearch:[research.view(g,'ninja')].filter(Boolean)}),rows);
  assert.deepEqual(researchRows(reload(g)),rows);
  assert.equal(researchRows(g,'host'),undefined);
  assert.deepEqual(researchUsage(g),researchKeys.map(key=>({playerId:'ninja',key,kind:'primary',used:false})));
  assert.deepEqual(g,original);
  let chosen=g;
  if(count>=2){
    assert.equal(collect(g).ok,false);
    const cmd=researchPick(g);
    assert.equal(research.execute(g,'host',cmd,now).status,403);
    assert.equal(research.execute(g,'owner',{...cmd,expectedVersion:0},now).ok,false);
    chosen=result(research.execute(g,'owner',cmd,now));
    assert.equal(research.execute(chosen,'owner',cmd,now).duplicate,true);
    assert.equal(research.execute(chosen,'owner',{...cmd,levelId:'n-2'},now).ok,false);
    assert.match(researchRows(chosen)[1].reason,/saved/i);
    assert.deepEqual(researchUsage(chosen),researchUsage(g));
    assert.deepEqual(chosen.state.players,g.state.players);
    assert.deepEqual(chosen.state.pokemonRecords,g.state.pokemonRecords);
  }
  const paid=result(collect(chosen));
  assert.deepEqual(researchUsage(paid).map(r=>r.used),[count>0,count>=2]);
  assert.deepEqual(researchRows(paid).map(r=>r.status),[count?'spent':'waiting',count>=2?'spent':'waiting']);
  const spent=reload(paid);
  spent.state.players[0].inventory=[];
  assert.deepEqual(researchUsage(spent),researchUsage(paid));
  const back=result(collect(paid,'undo'));
  assert.deepEqual(researchUsage(back),researchUsage(g));
  assert.deepEqual(researchRows(back),researchRows(chosen));
  if(count>=2){
    const id=chosen.ruinResearchChoices[0].id;
    assert.equal(undo(paid,id).ok,false);
    assert.equal(undo(back,id,'owner').ok,false);
    assert.deepEqual(researchRows(result(undo(back,id))),rows);
  }
});
test('Research guidance · independent suppression, missing records, blocking events and a replacement tenure',()=>{
  for(const [i,key] of researchKeys.entries()){
    const g=researchGame(),record=g.state.classStateByPlayerId.ninja;
    record.frozenAbilities=[{instanceId:record.instanceId,abilityId:key.slice(6)}];
    assert.deepEqual(researchRows(g).map(r=>r.status),i?['waiting','blocked']:['blocked','ready']);
    const staged=i?g:result(research.execute(g,'owner',researchPick(g),now));
    const paid=result(collect(staged));
    assert.deepEqual(researchUsage(paid).map(r=>r.used),[i===1,i===0]);
    assert.deepEqual(researchRows(paid).map(r=>r.status),i?['spent','blocked']:['blocked','spent']);
  }
  const g=researchGame(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Ranger';
  const secondary=require('./double-major-test-fixture')(s,'ninja','Ruin Maniac');
  const picked=result(research.execute(g,'owner',researchPick(g),now));
  assert.equal(researchUsage(picked)[0].kind,'secondary');
  assert.equal(researchRows(picked)[1].status,'waiting');
  picked.state.doubleMajor.byPlayerId.ninja.instanceId=secondary.instanceId+'-changed';
  assert.equal(researchRows(picked)[1].status,'ready');
  assert.equal(collect(picked).ok,false);
  s.interactionEvents=[{id:'pending',status:'open'}];
  assert.equal(researchRows(g)[1].status,'waiting');
  assert.equal(research.execute(g,'owner',researchPick(g),now).ok,false);
  s.interactionEvents=[];
  delete g.latestCompletedBattleTargets;
  assert.deepEqual(researchRows(g).map(r=>r.status),['blocked','blocked']);
});
test('Ruin Maniac grants preserve Presence, Substitute and locked teams through payout and undo',()=>{
  const g=researchGame(),s=g.state;
  const ace=require('./double-major-test-fixture')(s,'ninja','Ace Trainer');
  Object.assign(ace,{presenceGymKey:gymKey,presence:1,presencePreviousWins:2});
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'n-1'},
    {series:s.series,gym:s.gym,now,makeId:()=>'shield'});
  const chosen=result(research.execute(g,'owner',researchPick(g),now));
  const paid=result(collect(chosen)),back=result(collect(paid,'undo'));
  for(const state of [chosen.state,paid.state,back.state]){
    assert.equal(state.lingeringStatuses.find(r=>r.id==='shield')?.status,'active');
    assert.equal(state.doubleMajor.byPlayerId.ninja.presence,1);
    assert.deepEqual(state.battleTeams,s.battleTeams);
    assert.deepEqual(state.interactionEvents,s.interactionEvents);
  }
});

function reporting(sound){
  const {game}=prepare(sound),s=game.state;
  s.battleRecords[0].player2Pokemon[0].deaths=1;
  const source=sound?require('../class-sound-ko-report'):require('../class-ninja-hazard-pay');
  const key=sound?'class:guitarist.sound-ko-silence':'class:ninja.hazard-pay';
  const row=(g,user='owner')=>project(g,user).byPlayer.find(p=>p.playerId==='ninja')?.rows.find(r=>r.key===key);
  const usage=g=>project(g,'rival').usage.find(r=>r.playerId==='ninja'&&r.key===key);
  const cmd={playerId:'ninja',requestId:'report',choice:'report',expectedVersion:game.version,...(sound?
    {hits:[{battleId:s.battleRecords[0].id,attackerId:'n-1',move:'Growl',targetId:'a-1'}]}:
    {statuses:[{pokemonId:'a-1',status:'asleep'},{pokemonId:'a-1',status:'poisoned'},{pokemonId:'a-2',status:'paralyzed'}]})};
  return {source,key,row,usage,cmd,game};
}
for(const sound of [true,false]){
  const title=sound?'Sound KO Silence':'Hazard Pay';
  test(title+' · private report, host confirmation, return, retry and ordered correction',()=>{
    const {game:g,source,key,cmd,row,usage}=reporting(sound);
    let start=g;
    if(sound){
      assert.match(row(g).reason,/Encore Training/);
      start=result(require('../class-encore-training').execute(g,'owner',{requestId:'pass',expectedVersion:g.version,
        playerId:'ninja',pokemonId:'',usedMove:'',reward:'',rewardKind:'pass'},now));
      cmd.expectedVersion=start.version;
    }
    const initial=structuredClone(start);
    assert.equal(row(start).status,'ready');
    assert.deepEqual(usage(start),{playerId:'ninja',kind:'primary',key,used:false});
    assert.deepEqual(start,initial);
    assert.equal(source.execute(start,'rival',cmd,now).status,403);
    assert.equal(source.execute(start,'owner',{...cmd,expectedVersion:0},now).ok,false);
    const pending=result(source.execute(start,'owner',cmd,now));
    assert.equal(source.execute(pending,'owner',cmd,now).duplicate,true);
    if(sound){
      const hit=cmd.hits[0];
      const retry={...cmd,hits:[{move:hit.move,battleId:hit.battleId,targetId:hit.targetId,attackerId:hit.attackerId}]};
      assert.equal(source.execute(pending,'owner',retry,now).duplicate,true);
      retry.hits[0].move='Snarl';
      assert.equal(source.execute(pending,'owner',retry,now).status,409);
    }
    assert.match(row(pending).reason,/host review/);
    assert.equal(row(pending,'host'),undefined);
    assert.equal(row(pending,'rival'),undefined);
    assert.deepEqual(usage(pending),usage(start));
    const submit=pending.undoFoundation.decisions.at(-1);
    const approve={choice:'confirm',reportId:submit.after.id,playerId:'ninja',requestId:'approve',expectedVersion:pending.version};
    assert.equal(source.execute(pending,'owner',approve,now).status,403);
    const returned=result(source.execute(pending,'host',{...approve,choice:'return'},now));
    assert.equal(row(returned).status,'ready');
    const saved=result(source.execute(pending,'host',approve,now));
    assert.equal(source.execute(saved,'host',approve,now).duplicate,true);
    assert.equal(row(saved).status,'spent');
    assert.deepEqual(usage(saved),{...usage(start),used:true});
    assert.equal(saved.state.players[0].balance,10000);
    assert.equal(undo(saved,submit.id).ok,false);
    if(sound)assert.ok(saved.state.interactionEvents.some(source.isTrigger));
    else{
      assert.equal(source.payouts(saved).get('ninja').amount,450);
      assert.equal(source.payouts(saved).get('ninja').count,2);
    }
    const id=saved.undoFoundation.decisions.at(-1).id;
    assert.equal(undo(saved,id,'owner').ok,false);
    const back=result(undo(saved,id));
    assert.deepEqual(row(back),row(pending));
    assert.deepEqual(usage(back),usage(start));
    assert.deepEqual(row(result(undo(back,submit.id))),row(start));
  });
  test(title+' · suppression, incomplete records and an open response never create private shortcuts',()=>{
    const {game:g,source,key,cmd,row,usage}=reporting(sound),record=g.state.classStateByPlayerId.ninja;
    for(const mutate of [
      game=>game.state.classStateByPlayerId.ninja.frozenAbilities=[{instanceId:record.instanceId,abilityId:key.slice(6)}],
      game=>game.state.interactionEvents=[{id:'pending',status:'open'}],
      game=>game.state.phaseState[gymKey].currentPhase='battle',
      game=>game.state.gymResults=[{key:gymKey,finalizedAt:now}],
      game=>delete game.latestCompletedBattleTargets
    ]){
      const copy=reload(g);
      mutate(copy);
      assert.ok(['waiting','blocked'].includes(row(copy).status));
      assert.deepEqual(usage(copy),usage(g));
      assert.equal(source.execute(copy,'owner',cmd,now).ok,false);
    }
  });
}
test('Sound KO Silence · no matching faint or a no-KO report gives no public indication of eligibility',()=>{
  const {game,cmd,row,usage,source}=reporting(true);
  const none=reload(game);
  none.state.battleRecords[0].player2Pokemon[0].deaths=0;
  assert.equal(source.view(none,'owner'),undefined);
  assert.equal(row(none).status,'waiting');
  const passed=result(source.execute(game,'owner',{...cmd,hits:[]},now));
  assert.match(row(passed).reason,/no Sound knockouts/);
  assert.deepEqual(usage(passed),usage(none));
  assert.equal(source.view(passed,'host'),undefined);
});

const aroma=require('../class-aroma-rewards');
const aromaKeys=['class:aroma-lady.berry-harvest','class:aroma-lady.shared-garden'];
const aromaStatus=(game,user='owner')=>{
  const rows=project(game,user).byPlayer.find(p=>p.playerId==='aroma')?.rows;
  return aromaKeys.map(key=>rows?.find(row=>row.key===key)?.status);
};
const aromaUsage=(game,user='rival')=>{
  const {usage}=project(game,user);
  return aromaKeys.map(key=>usage.find(row=>row.key===key&&row.playerId==='aroma'));
};
function aromaFixture(harvest=true,garden=true){
  const game=fixture(),s=game.state,teams=s.battleTeams[gymKey];
  s.players[0].siteUserId='rival';
  s.players[1].siteUserId='owner';
  game.members=['owner','rival','host'].map(userId=>({userId,role:userId==='host'?'owner':'player'}));
  if(!harvest)teams.aroma.lockedSlots[0].setSnapshot.item='Berry Juice';
  if(garden)for(const id of ['ninja','third'])for(const slot of teams[id].lockedSlots)slot.setSnapshot.item='';
  const command={playerId:'aroma',requestId:'collect',expectedVersion:game.version,
    berryPokemonId:harvest?'a-1':'',gardenPokemonIds:garden?['a-2','a-2']:[]};
  return {game,command};
}
for(const [harvest,garden] of [[true,true],[true,false],[false,true],[false,false]]){
  test('Aroma guidance · Harvest '+harvest+' and Garden '+garden+' share one confirmation but count only earned rewards',()=>{
    const {game,command}=aromaFixture(harvest,garden);
    const original=structuredClone(game);
    const expected=[harvest,garden].map(active=>active?'ready':'waiting');
    assert.deepEqual(aromaStatus(game),expected);
    assert.deepEqual(aromaUsage(game),[
      {playerId:'aroma',kind:'primary',key:aromaKeys[0],used:false,maximumCharges:1,remainingCharges:1},
      {playerId:'aroma',kind:'primary',key:aromaKeys[1],used:false}
    ]);
    for(const user of ['host','rival']){
      assert.deepEqual(aromaStatus(game,user),[undefined,undefined]);
      assert.deepEqual(aromaUsage(game,user),aromaUsage(game,'owner'));
      assert.equal(aroma.execute(game,user,command,now).status,403);
    }
    assert.equal(Boolean(aroma.paymentReason(game)),harvest||garden);
    assert.deepEqual(game,original);
    const response=aroma.execute(game,'owner',command,now);
    if(!harvest&&!garden)return assert.equal(response.ok,false);
    const saved=result(response),decision=saved.undoFoundation.decisions.at(-1);
    assert.equal(aroma.execute(saved,'owner',command,now).duplicate,true);
    assert.equal(aroma.execute(saved,'owner',{...command,requestId:'second',expectedVersion:saved.version},now).ok,false);
    assert.deepEqual(aromaStatus(saved),[harvest,garden].map(active=>active?'spent':'waiting'));
    assert.deepEqual(aromaUsage(saved).map(r=>r.used),[harvest,garden]);
    assert.equal(aromaUsage(saved)[0].remainingCharges,harvest?0:1);
    assert.equal(aroma.paymentReason(saved),'');
    assert.equal(saved.state.players[1].inventory.length,Number(harvest));
    assert.equal(decision.changes[0]?.add[0].amount,garden?4:undefined);
    assert.equal(undo(saved,decision.id,'owner').ok,false);
    if(harvest){
      const spent=reload(saved);
      spent.state.players[1].inventory=[];
      assert.equal(aromaUsage(spent)[0].used,true);
      assert.equal(undo(spent,decision.id).ok,false);
    }
    const back=result(undo(saved,decision.id));
    assert.deepEqual(aromaStatus(back),expected);
    assert.deepEqual(aromaUsage(back),aromaUsage(game));
    assert.deepEqual(back.state.pokemonRecords,game.state.pokemonRecords);
    assert.deepEqual(back.state.players[1].inventory,[]);
  });
}
test('Aroma guidance · per-ability suppression and evidence override the private offer',()=>{
  const {game,command}=aromaFixture(),s=game.state,record=s.classStateByPlayerId.aroma;
  for(const [i,key] of aromaKeys.entries()){
    record.frozenAbilities=[{instanceId:record.instanceId,abilityId:key.slice(6)}];
    assert.deepEqual(aromaStatus(game),i?['ready','blocked']:['blocked','ready']);
    assert.equal(aroma.execute(game,'owner',command,now).ok,false);
    const picked=result(aroma.execute(game,'owner',{...command,...(i?{gardenPokemonIds:[]}:{berryPokemonId:''})},now));
    assert.deepEqual(aromaUsage(picked).map(r=>r.used),[i===1,i===0]);
  }
  delete record.frozenAbilities;
  for(const mutate of [
    g=>g.state.interactionEvents=[{id:'pending',status:'open'}],
    g=>g.state.phaseState[gymKey].currentPhase='battle',
    g=>g.state.gymResults=[{key:gymKey,finalizedAt:now}],
    g=>delete g.latestCompletedBattleTargets
  ]){
    const copy=reload(game);
    mutate(copy);
    assert.ok(aromaStatus(copy).every(status=>status==='waiting'||status==='blocked'));
    assert.deepEqual(aromaUsage(copy),aromaUsage(game));
    assert.equal(aroma.execute(copy,'owner',command,now).ok,false);
  }
});
test('Aroma guidance · personal grants preserve Presence, Substitute and response priority on correction',()=>{
  const {game,command}=aromaFixture(),s=game.state;
  const ace=require('./double-major-test-fixture')(s,'aroma','Ace Trainer');
  Object.assign(ace,{presenceGymKey:gymKey,presence:1,presencePreviousWins:2});
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'a-2'},
    {series:s.series,gym:s.gym,now,makeId:()=>'sub'});
  assert.deepEqual(aromaStatus(game),['ready','ready']);
  const saved=result(aroma.execute(game,'owner',command,now));
  const restored=result(undo(saved,saved.aromaRewardUses[0].id));
  for(const g of [saved,restored]){
    assert.deepEqual(g.state.lingeringStatuses,s.lingeringStatuses);
    assert.equal(g.state.doubleMajor.byPlayerId.aroma.presence,1);
    assert.deepEqual(g.state.interactionEvents,s.interactionEvents);
    assert.equal(g.state.players[1].balance,s.players[1].balance);
  }
});

function prepare(encore){
  const game=fixture(),s=game.state;
  s.players[0].siteUserId='owner';
  s.players[1].siteUserId='rival';
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Blackbelt';
  if(encore)s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Guitarist';
  game.members=['owner','rival','host'].map(userId=>({userId,role:userId==='host'?'owner':'player'}));
  const key=encore?'class:guitarist.encore-training':'class:ninja.toxic-cultivation';
  const read=(g,user='owner')=>project(g,user).byPlayer.find(p=>p.playerId==='ninja')?.rows.find(r=>r.key===key);
  const usage=(g,user='host')=>project(g,user).usage.find(r=>r.playerId==='ninja'&&r.key===key);
  const source=encore?require('../class-encore-training'):require('../class-toxic-cultivation');
  const declare=(g,user='owner',overrides={})=>source.execute(g,user,{playerId:'ninja',pokemonId:'n-1',
    requestId:'commit',expectedVersion:g.version,...(encore?{usedMove:'Growl',rewardKind:'ability',reward:'Punk Rock'}:
      {move:'Giga Drain'}),...overrides},now);
  return {game,key,read,usage,declare};
}
for(const encore of [true,false]){
  const name=encore?'Encore Training':'Toxic Cultivation';
  test(name+' · readiness stays private through preview, suppression, responses and payout',()=>{
    const {game:g,key,read,usage,declare}=prepare(encore),s=g.state;
    const snapshot=structuredClone(g),before=usage(g);
    assert.equal(read(g).status,'ready');
    assert.deepEqual(read(g),read(reload(g)));
    assert.deepEqual(g,snapshot);
    for(const user of ['host','rival','outsider']){
      assert.equal(read(g,user),undefined);
      assert.deepEqual(usage(g,user),before);
      assert.equal(declare(g,user).status,403);
    }
    assert.deepEqual(before,{key,kind:'primary',playerId:'ninja',used:false,maximumCharges:1,remainingCharges:1});
    const source=s.classStateByPlayerId.ninja;
    source.frozenAbilities=[{instanceId:source.instanceId,abilityId:key.slice(6)}];
    assert.equal(read(g).status,'blocked');
    assert.equal(declare(g).ok,false);
    assert.deepEqual(usage(g),before);
    delete source.frozenAbilities;
    s.interactionEvents=[{id:'pending',status:'open'}];
    assert.equal(read(g).status,'waiting');
    assert.equal(declare(g).ok,false);
    s.interactionEvents=[];
    s.phaseState[gymKey].currentPhase='battle';
    assert.equal(read(g).status,'waiting');
    s.phaseState[gymKey].currentPhase='battle-results';
    s.gymResults=[{key:gymKey,finalizedAt:now}];
    assert.equal(read(g).status,'waiting');
    assert.equal(declare(g).ok,false);
    assert.deepEqual(usage(g),before);
    s.gymResults=[];
    delete g.latestCompletedBattleTargets;
    assert.equal(read(g).status,'blocked');
    assert.equal(declare(g).ok,false);
  });
  test(name+' · only confirmation commits, retry and host correction preserve personal defenses',()=>{
    const {game:g,read,usage,declare}=prepare(encore),s=g.state;
    const ace=require('./double-major-test-fixture')(s,'ninja','Ace Trainer');
    Object.assign(ace,{presenceGymKey:gymKey,presence:1,presencePreviousWins:2});
    require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'n-1'},
      {series:s.series,gym:s.gym,now,makeId:()=>'sub'});
    assert.equal(declare(g,'owner',{expectedVersion:0}).ok,false);
    assert.equal(declare(g,'owner',{pokemonId:'a-1'}).ok,false);
    const saved=result(declare(g)),id=saved.undoFoundation.decisions.at(-1).id;
    assert.equal(declare(saved).duplicate,true);
    assert.equal(declare(saved,'owner',{pokemonId:'n-2'}).ok,false);
    assert.equal(read(saved).status,encore?'spent':'waiting');
    assert.equal(usage(saved).used,encore);
    assert.equal(read(saved,'rival'),undefined);
    assert.equal(saved.state.players[0].balance,s.players[0].balance);
    assert.deepEqual(saved.state.lingeringStatuses,s.lingeringStatuses);
    assert.equal(saved.state.doubleMajor.byPlayerId.ninja.presence,1);
    if(!encore){
      assert.match(read(saved).reason,/saved/i);
      assert.deepEqual(saved.state.pokemonRecords,s.pokemonRecords);
      assert.deepEqual(usage(saved),usage(g));
    }
    assert.equal(undo(saved,id,'owner').ok,false);
    const back=result(undo(saved,id));
    assert.deepEqual(read(back),read(g));
    assert.deepEqual(usage(back),usage(g));
    assert.deepEqual(back.state.pokemonRecords,s.pokemonRecords);
  });
}
test('Encore Training · explicit pass spends the opportunity and opens no response',()=>{
  const {game,read,usage,declare}=prepare(true);
  const passed=result(declare(game,'owner',{pokemonId:'',usedMove:'',reward:'',rewardKind:'pass'}));
  assert.equal(read(passed).status,'spent');
  assert.equal(usage(passed).remainingCharges,0);
  assert.deepEqual(passed.state.pokemonRecords,game.state.pokemonRecords);
  assert.deepEqual(passed.state.interactionEvents,game.state.interactionEvents);
  assert.equal(read(result(undo(passed,passed.undoFoundation.decisions.at(-1).id))).status,'ready');
});
test('Encore Training · viewing an optional offer never blocks payment, undo reopens an unused offer',()=>{
  const {game,read,usage,declare}=prepare(true);
  const pay=require('../gym-payment-commands').execute;
  assert.equal(read(game).status,'ready');
  const paid=result(pay(game,'host',{command:'pay',gymKey,requestId:'pay',expectedVersion:game.version},now));
  assert.equal(read(paid).status,'waiting');
  assert.equal(usage(paid).used,false);
  assert.equal(declare(paid).ok,false);
  const back=result(pay(paid,'host',{command:'undo',gymKey,paymentId:paid.state.gymResults[0].paymentId,
    requestId:'reopen',expectedVersion:paid.version},now));
  assert.deepEqual(read(back),read(game));
});
test('Encore Training · pending training spends the use before a rival answers, undo restores review',()=>{
  const {game,read,usage,declare}=prepare(true);
  game.state.players[1].trainerClass=game.state.classStateByPlayerId.aroma.className='Plasma Grunt';
  const pending=result(declare(game));
  assert.ok(require('../class-encore-training').isTrigger(pending.state.interactionEvents[0]));
  assert.equal(usage(pending,'rival').remainingCharges,0);
  assert.equal(read(pending,'rival'),undefined);
  assert.equal(read(pending).status,'spent');
  assert.deepEqual(pending.state.pokemonRecords,game.state.pokemonRecords);
  const back=result(undo(pending,pending.undoFoundation.decisions.at(-1).id));
  assert.equal(usage(back).used,false);
  assert.equal(read(back).status,'ready');
});
test('Toxic Cultivation · a corrected battle invalidates the old selection without spending the payout',()=>{
  const {game,read,usage,declare}=prepare(false);
  const saved=result(declare(game));
  saved.toxicCultivationChoices[0].sourceId='prior-battle';
  assert.equal(read(saved).status,'ready');
  assert.equal(usage(saved).used,false);
  const fixed=result(declare(saved,'owner',{requestId:'fix'}));
  assert.equal(read(fixed).status,'waiting');
  assert.equal(read(result(undo(fixed,fixed.undoFoundation.decisions.at(-1).id))).status,'ready');
});
test('Toxic Cultivation · automatic Levels below threshold issue no Egg Move reminder or public bonus use',()=>{
  const {game,read,usage,declare}=prepare(false);
  game.state.battleTeams[gymKey].ninja.lockedSlots[2].selectedBattleSpecies='Voltorb';
  assert.equal(read(game).status,'waiting');
  assert.equal(declare(game).ok,false);
  const outcome=require('../class-toxic-cultivation').settle(game,structuredClone(game.state),'pay',now);
  assert.equal(outcome.changes.length,2);
  game.state.gymResults=[{key:gymKey,finalizedAt:now,toxicCultivation:outcome.rewards}];
  assert.equal(usage(game).used,false);
});
