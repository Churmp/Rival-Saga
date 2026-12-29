'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const haze=require('../class-dragons-presence'),rules=require('../server-team-rules');
const now='2026-12-20T16:00:00Z';
const reload=g=>JSON.parse(JSON.stringify(g));
const passAll=require('./referee-response-fixture').passAll;
const effects=require('../token-control-effects');
function pairedRoom(owner='',split=false){
  const g=room(owner),s=g.state;
  require('./double-major-test-fixture')(s,'a','Rival').infamy={current:3,max:5};
  if(split){
    s.players.push({id:'c',name:'Cara',balance:1000,inventory:[]});
    s.pokemonRecords[1].trainerId='c';
  }
  return g;
}
const paired=(g,extra={})=>use(g,{dirtyTricks:true,secondTarget:{targetPlayerId:g.state.pokemonRecords[1].trainerId,pokemonId:'two',buffId:'second-ev'},...extra});
test('Dirty Tricks requires two distinct public buff targets and a single funded declaration',()=>{
  const g=pairedRoom();
  assert.ok(haze.view(g,'a',now).dirtyTricks);
  require('./dirty-tricks-guidance-check')(g,'dragon-tamer.dragons-presence');
  for(const [pokemonId,buffId] of [['one','ev'],['two','second-cert'],['two','growth']]){
    assert.equal(paired(g,{secondTarget:{targetPlayerId:'b',pokemonId,buffId}}).ok,false);
  }
  assert.equal(paired(room()).ok,false);
  const opened=paired(g);assert.ok(opened.ok,opened.error);
  assert.ok(paired(reload(opened.game)).duplicate);
  assert.equal(paired(opened.game,{secondTarget:{targetPlayerId:'b',pokemonId:'two',buffId:'second-growth'}}).ok,false);
  const changed=reload(opened.game);
  changed.state.interactionEvents[0].payload.secondBuffId='second-growth';
  assert.equal(settle(changed).ok,false);
  g.state.doubleMajor.byPlayerId.a.infamy.current=1;
  assert.equal(paired(g).ok,false);
});
for(const mode of ['same','split','presence','substitute','unshaken']){
  test('Paired Dragon suppression, Payday, defenses and host undo · '+mode,()=>{
    const g=pairedRoom(mode==='presence'?'Ace Trainer':mode==='unshaken'?'Blackbelt':'',mode!=='same'),s=g.state;
    for(const p of s.players.slice(1))effects.resolvePayday(s,{actorPlayerId:p.id,targetPlayerId:p.id,sourceEffectId:'fee-'+p.id},{series:s.series,gym:s.gym});
    if(mode==='substitute')effects.resolveSubstitutePlacement(s,{targetPokemonId:'one',sourceEffectId:'shield'},{series:s.series,gym:s.gym,now});
    const opened=paired(g);assert.ok(opened.ok,opened.error);
    const start=reload(opened.game);
    assert.equal(start.state.doubleMajor.byPlayerId.a.infamy.current,1);
    assert.equal(start.state.players[0].balance,10000-haze.view(g,'a',now).rivals.reduce((n,r)=>n+r.fee,0));
    let result=settle(start);assert.ok(result.ok,result.error);
    if(mode==='presence'){
      assert.equal(result.resolution.result,'presenceChoice');
      const pending=reload(result.game);
      result=require('../class-presence-choice').execute(pending,'bob',{playerId:'b',activityId:start.state.interactionEvents[0].id,
        protect:true,pokemonIds:['one'],requestId:'protect',expectedVersion:pending.version},now);
      assert.ok(result.ok,result.error);
    }
    let done=reload(result.game);
    const statuses=done.state.lingeringStatuses.filter(r=>r.type==='dragons-presence');
    const both=['same','split'].includes(mode);
    assert.deepEqual(statuses.map(r=>r.payload.buffId),both?['growth','second-ev']:['second-ev']);
    assert.equal(new Set(statuses.map(r=>r.id)).size,statuses.length);
    assert.deepEqual(context(done.state,1).evCapBonuses,[]);
    assert.equal(haze.view(done,'a',now),undefined);
    for(let n=0;n<8&&done.undoFoundation.decisions.some(d=>d.status==='available');n++)done=undo(done);
    assert.deepEqual(done.state.doubleMajor,s.doubleMajor);
    assert.deepEqual(done.state.players.map(p=>p.balance),s.players.map(p=>p.balance));
    assert.deepEqual(done.state.lingeringStatuses,s.lingeringStatuses);
    assert.ok(haze.view(done,'a',now).dirtyTricks);
  });
}
for(const pair of [false,true])test('Rookie Interference changes one pick and the Dragon Tamer chooses its public buff · pair '+pair,()=>{
  const g=pairedRoom('Youngster'),s=g.state;
  s.players.push({id:'c',name:'Cara',balance:1000,inventory:[]});
  for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='a'?5:0}];
  s.pokemonRecords.push({id:'third',name:'Pichu',trainerId:'c',status:'Active',rosterType:'Active',
    effectBuffs:[{id:'public',type:'abilityGrant',abilityName:'Levitate'},{id:'badge',type:'badgeReduction',amount:1}]});
  const opened=(pair?paired(g):use(g)).game,event=opened.state.interactionEvents[0],activityId=event.id;
  const offer=require('../class-rookie-response').offer(opened,event,'b');
  assert.deepEqual(offer.originals.map(m=>m.id),pair?['one','two']:[]);
  assert.deepEqual(offer.options.map(m=>m.id),pair?['third']:['two','third']);
  const sent=require('../referee-response-command').apply(opened,{requestId:'rookie',activityId,promptId:offer.promptId,
    playerId:'b',classAbility:'rookie-interference',originalId:pair?'two':'',replacementId:'third',expectedVersion:opened.version},now);
  assert.ok(sent.ok,sent.error);
  const ready=passAll(reload(sent.game));
  const r=require('../referee-response-resolution').apply(ready,{activityId,promptId:sent.response.promptStepId,
    playerId:'b',requestId:'redirect',expectedVersion:ready.version},now);
  assert.ok(r.ok,r.error);
  const redirected=passAll(reload(r.game));
  const choice=haze.redirectView(redirected,['a'],now);
  assert.equal(choice.pokemonId,'third');
  assert.equal(haze.redirectView(redirected,['b'],now),undefined);
  assert.equal(settle(redirected).ok,false);
  const choose=buffId=>haze.chooseRedirect(redirected,'alice',{command:'dragon-redirect',playerId:'a',activityId,
    pokemonId:'third',buffId,requestId:'choose',expectedVersion:redirected.version},now);
  assert.equal(choose('badge').ok,false);
  const chosen=choose('public');assert.ok(chosen.ok,chosen.error);
  const done=settle(reload(chosen.game));assert.ok(done.ok,done.error);
  assert.deepEqual(done.game.state.lingeringStatuses.map(r=>[r.targetPokemonId,r.payload.buffId]),pair?[['one','growth'],['third','public']]:[['third','public']]);
  const reopened=undo(undo(reload(done.game)));
  assert.equal(haze.redirectView(reopened,['a'],now).pokemonId,'third');
  const original=undo(reopened).state.interactionEvents[0].payload;
  assert.equal(original.targetPokemonId,'one');
  if(pair)assert.deepEqual(original.targetPokemonIds,['one','two']);
});
for(const missing of [false,true])test('Teleport preserves exact Dragon picks, missing first target · '+missing,()=>{
  const g=pairedRoom();
  g.state.players[1].inventory=[{type:'TOKEN',id:'block',name:'Teleport',tokenDefinitionId:'teleport'}];
  const root=paired(g).game,activityId=root.state.interactionEvents[0].id;
  const response=require('../referee-response-command').apply(root,{activityId,promptId:'event:'+activityId,playerId:'b',
    inventoryRecordId:'block',requestId:'response',expectedVersion:root.version},now);
  assert.ok(response.ok,response.error);
  const ready=passAll(reload(response.game)),step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
  const r=require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,playerId:'b',requestId:'block',expectedVersion:ready.version},now);
  assert.ok(r.ok,r.error);
  const saved=reload(r.game);
  saved.state.gym=3;
  saved.state.phaseState['Kanto:G3']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  if(missing)saved.state.pokemonRecords.shift();
  require('../referee-teleport').settle(saved,{log:[],statuses:[]},now);
  const returned=settle(saved);assert.ok(returned.ok,returned.error);
  assert.deepEqual(returned.game.state.lingeringStatuses.map(r=>r.payload.buffId),missing?['second-ev']:['growth','second-ev']);
  assert.equal(undo(reload(returned.game)).state.lingeringStatuses.length,0);
});
function room(owner=''){
  const s=fixture(owner);
  Object.assign(s.players[0],{trainerClass:'Dragon Tamer',trainerClassInstanceId:'dt',siteUserId:'alice',name:'Alice',balance:10000,inventory:[]});
  Object.assign(s.players[1],{siteUserId:'bob',name:'Bob',balance:1000});
  s.classStateByPlayerId.a={className:'Dragon Tamer',instanceId:'dt'};
  Object.assign(s,{log:[],interactionEvents:[],transactions:[],moneyLedger:[]});
  return {version:1,state:s,members:[{userId:'host',role:'owner'}]};
}
const use=(g,extra={},user='alice')=>require('../player-team-commands').execute(g,user,{command:'dragons-presence',playerId:'a',
  targetPlayerId:'b',pokemonId:'one',buffId:'growth',requestId:'declare',expectedVersion:g.version,...extra},now);
function settle(g){
  const activityId=g.state.interactionEvents.find(e=>e.status==='open').id,ready=passAll(reload(g),activityId);
  return require('../referee-resolution-command').apply(ready,{requestId:'resolve'+ready.version,activityId,
    promptId:'event:'+activityId,playerId:'a',expectedVersion:ready.version},now);
}
function undo(g){
  const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
  const r=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,expectedVersion:g.version,requestId:'undo'+g.version},now);
  assert.ok(r.ok,r.error);return reload(r.game);
}
test('Public selection is independent of drafts and spends the use on a benched Pokémon',()=>{
  const g=room(),offer=haze.view(g,'a',now);
  g.state.teambuilder={buildsByPlayerId:{b:[{slots:[{pokemonRecordId:'two',moves:['Hidden Power']}]}]}};
  g.state.pokemonRecords[0].effectBuffs.push({id:'secret',type:'levelBonus',amount:1,sourceType:'class-school-of-fish',sourcePlayerId:'b',series:'Kanto',gym:2,pokemonRecordId:'one'});
  assert.deepEqual(haze.view(g,'a',now),offer);
  assert.equal(use(g,{},'host').status,403);
  for(const buffId of ['secret','loss','cert','second-growth'])assert.equal(use(g,{buffId}).ok,false);
  const r=use(g);assert.ok(r.ok,r.error);
  assert.ok(use(r.game,{expectedVersion:1}).duplicate);
  const done=settle(r.game);assert.ok(done.ok,done.error);
  assert.equal(done.resolution.result,'resolved',done.resolution.reason);
  assert.equal(haze.view(done.game,'a',now),undefined);
  assert.deepEqual(context(done.game.state).levelBonuses.map(b=>b.amount),[-2,1]);
  let restored=reload(done.game);
  for(let i=0;i<4;i++)restored=undo(restored);
  assert.deepEqual(haze.view(restored,'a',now),offer);
});
for(const token of ['Immunity','Teleport'])test(token+' responds to the Class declaration',()=>{
  const g=room();
  g.state.players[1].inventory=[{type:'TOKEN',id:'block',name:token,tokenDefinitionId:token.toLowerCase()}];
  const root=use(g).game,activityId=root.state.interactionEvents[0].id;
  const response=require('../referee-response-command').apply(root,{activityId,promptId:'event:'+activityId,playerId:'b',
    inventoryRecordId:'block',requestId:'response',expectedVersion:root.version},now);
  assert.ok(response.ok,response.error);
  const ready=passAll(reload(response.game)),step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
  const r=require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,playerId:'b',requestId:'block',expectedVersion:ready.version},now);
  assert.ok(r.ok,r.error);
  const saved=reload(r.game);
  assert.equal(haze.view(saved,'a'),undefined);
  assert.equal(saved.state.lingeringStatuses.length,0);
  if(token==='Immunity')return assert.equal(saved.state.interactionEvents[0].resolution,'negated');
  saved.state.gym=3;
  saved.state.phaseState['Kanto:G3']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  require('../referee-teleport').settle(saved,{log:[],statuses:[]},now);
  const returned=settle(saved);
  assert.ok(returned.ok,returned.error);
  assert.equal(returned.game.state.lingeringStatuses.at(-1).gym,3);
  assert.deepEqual(context(returned.game.state).levelBonuses.map(b=>b.amount),[-2]);
  assert.ok(haze.view(returned.game,'a'));
});
for(const eligible of [true,false])test('Smokescreen '+(eligible?'redirects the Pokémon then the Dragon Tamer chooses an Ability':'keeps the original when only exempt buffs exist'),t=>{
  const g=room(),s=g.state;
  s.players.push({id:'c',name:'C',siteUserId:'carol',inventory:[]});
  const mon={id:'new',name:'Pichu',trainerId:'c',status:'Active',rosterType:'Active',
    effectBuffs:[{id:'cert',type:'badgeReduction',amount:1}]};
  s.pokemonRecords.push(mon,structuredClone({...mon,id:'exempt'}));
  if(eligible)mon.effectBuffs.push({id:'ability',type:'abilityGrant',abilityName:'Levitate'});
  s.players[1].inventory=[{id:'smoke',type:'TOKEN',name:'Smokescreen',tokenDefinitionId:'smokescreen'}];
  t.mock.method(require('node:crypto'),'randomInt',()=>2);
  const start=use(g).game,activityId=start.state.interactionEvents[0].id;
  const sent=require('../referee-response-command').apply(start,{activityId,promptId:'event:'+activityId,playerId:'b',
    inventoryRecordId:'smoke',requestId:'smoke',expectedVersion:start.version},now);
  assert.ok(sent.ok,sent.error);
  const ready=passAll(reload(sent.game)),step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
  const project=(game,user)=>require('../private-gameplay-delivery').project(game,user).dragonRedirect;
  assert.deepEqual(project(ready,'bob').ids,eligible?['new']:[]);
  const apply=targetPokemonId=>require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,
    playerId:'b',targetPokemonId,requestId:'redirect',expectedVersion:ready.version},now);
  if(eligible)assert.equal(apply('exempt').ok,false);
  const response=apply(eligible?'new':'');
  assert.ok(response.ok,response.error);
  const redirected=reload(response.game);
  if(!eligible){
    const result=settle(redirected);
    assert.ok(result.ok,result.error);
    assert.equal(result.game.state.lingeringStatuses.at(-1).payload.buffId,'growth');
    return;
  }
  assert.equal(require('../referee-auto-resolution').advance(redirected,activityId,now).waiting,'owner-choice');
  assert.equal(settle(redirected).ok,false);
  assert.equal(project(redirected,'bob'),undefined);
  assert.deepEqual(project(redirected,'alice').buffs.map(b=>b.id),['ability']);
  const choose=(user,extra={})=>require('../player-team-commands').execute(redirected,user,{command:'dragon-redirect',
    playerId:'a',activityId,pokemonId:'new',buffId:'ability',requestId:'choose',expectedVersion:redirected.version,...extra},now);
  assert.equal(choose('bob').status,403);
  for(const bad of [{buffId:'cert'},{pokemonId:'one'},{expectedVersion:0}])assert.equal(choose('alice',bad).ok,false);
  const chosen=choose('alice');assert.ok(chosen.ok,chosen.error);
  const retry=require('../player-team-commands').execute(reload(chosen.game),'alice',{command:'dragon-redirect',
    playerId:'a',activityId,pokemonId:'new',buffId:'ability',requestId:'choose',expectedVersion:redirected.version},now);
  assert.ok(retry.duplicate);
  const guarded=reload(chosen.game);
  guarded.state.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'new',payload:{blocksNextAffectingEffect:true}});
  const blocked=settle(guarded);
  assert.ok(blocked.ok,blocked.error);
  assert.equal(blocked.game.state.lingeringStatuses.length,1);
  assert.equal(blocked.game.state.lingeringStatuses[0].status,'consumed');
  assert.equal(undo(reload(blocked.game)).state.lingeringStatuses[0].status,'active');
  const result=settle(reload(chosen.game));
  assert.ok(result.ok,result.error);
  const status=result.game.state.lingeringStatuses.at(-1);
  assert.equal(status.targetPokemonId,'new');
  assert.equal(status.payload.buffId,'ability');
  assert.equal(result.game.state.interactionEvents[0].responses.length,redirected.state.interactionEvents[0].responses.length);
  const restored=undo(undo(reload(result.game)));
  assert.equal(project(restored,'alice').pokemonId,'new');
  assert.equal(undo(restored).state.interactionEvents[0].payload.targetPokemonId,'one');
});
test('Forged, ambiguous, unavailable and stale choices cannot spend the use or move the target',()=>{
  const g=room();
  for(const change of [{rosterType:'Legacy'},{status:'Released'},{breederStatus:{status:'training'}},{dragonDenStatus:{status:'active'}}]){
    const bad=reload(g);
    Object.assign(bad.state.pokemonRecords[0],change);
    assert.equal(use(bad).ok,false);
  }
  const duplicate=reload(g);
  duplicate.state.pokemonRecords.push(reload(duplicate.state.pokemonRecords[0]));
  assert.equal(use(duplicate).ok,false);
  assert.equal(use(g,{expectedVersion:0}).ok,false);
  const declared=use(g).game;
  assert.equal(use(declared,{buffId:'ev'}).ok,false);
  const forged=reload(declared);
  forged.state.interactionEvents[0].payload.buffId='ev';
  assert.ok(require('../referee-save-guard').snapshotConflict(declared,forged.state));
  assert.equal(settle(forged).ok,false);
  declared.state.pokemonRecords[0].effectBuffs[0].status='expired';
  const expired=settle(declared);
  assert.equal(expired.resolution?.result,'noEffect',expired.error);
  assert.equal(expired.game.state.lingeringStatuses.length,0);
  assert.equal(haze.view(expired.game,'a'),undefined);
});
test('Actor Role and Class use reverse together, Permafrost disables declaration',()=>{
  const g=room(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Actor';
  require('../class-actor-roles').replace(s,'a','dragon-tamer.dragons-presence',false,'casting:test');
  const used=use(g);assert.ok(used.ok,used.error);
  assert.ok(used.game.state.classStateByPlayerId.a.actorRoles.current.spent);
  assert.ok(haze.view(undo(reload(used.game)),'a'));
  const frozen=room();
  require('../class-permafrost').freeze(frozen.state,{playerId:'b',instanceId:'ice',targetId:'a',targetInstanceId:'dt',
    abilityId:'dragon-tamer.dragons-presence'},'freeze');
  assert.equal(use(frozen).ok,false);
});
test('Targeted Payday is charged once and refunded by host correction',()=>{
  const g=room();
  require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'});
  const declared=use(g);assert.ok(declared.ok,declared.error);
  assert.deepEqual(declared.game.state.players.map(p=>p.balance),[9000,2000]);
  assert.ok(use(declared.game).duplicate);
  assert.deepEqual(undo(reload(declared.game)).state.players.map(p=>p.balance),[10000,1000]);
});
test('Live Referee applies Unshaken before Substitute and retains the spent declaration',()=>{
  const g=room('Blackbelt');
  g.state.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'one',payload:{blocksNextAffectingEffect:true}});
  const r=settle(use(g).game);
  assert.ok(r.ok,r.error);
  assert.deepEqual(r.game.state.lingeringStatuses,g.state.lingeringStatuses);
  assert.equal(haze.view(reload(r.game),'a',now),undefined);
  assert.deepEqual(undo(reload(r.game)).state.lingeringStatuses,g.state.lingeringStatuses);
});
test('Live Referee Guardian choice protects the selected buff, saves Presence and reverses on undo',()=>{
  const g=room('Ace Trainer'),s=g.state;
  const guardian=require('../guardian-angel').apply({...s,gym:1},{id:'guardian',playerId:'b'},now).effect;
  s.lingeringStatuses.push(guardian);
  const pending=settle(use(g).game);
  assert.equal(pending.resolution?.result,'guardianChoice',pending.error);
  const saved=reload(pending.game),choice=require('../guardian-choice');
  const c={playerId:'b',activityId:saved.state.interactionEvents[0].id,pokemonIds:['one'],expectedVersion:saved.version,requestId:'guard'};
  assert.equal(choice.execute(saved,'alice',c,now).ok,false);
  const r=choice.execute(saved,'bob',c,now);
  assert.ok(r.ok,r.error);
  assert.equal(r.game.state.classStateByPlayerId.b.presence,1);
  assert.equal(r.game.state.lingeringStatuses.length,1);
  assert.notDeepEqual(r.game.state.lingeringStatuses,s.lingeringStatuses);
  assert.deepEqual(undo(reload(r.game)).state.lingeringStatuses,s.lingeringStatuses);
});
test('Live Referee resolves Substitute once and host undo restores it',()=>{
  const g=room();
  g.state.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'one',payload:{blocksNextAffectingEffect:true}});
  const result=settle(use(g).game);assert.ok(result.ok,result.error);
  assert.equal(result.game.state.lingeringStatuses.length,1);
  assert.equal(result.game.state.lingeringStatuses[0].status,'consumed');
  assert.equal(undo(result.game).state.lingeringStatuses[0].status,'active');
});
test('Live Referee offers Presence only to the defender and undo restores the counter',()=>{
  const pending=settle(use(room('Ace Trainer')).game);
  assert.equal(pending.resolution?.result,'presenceChoice',pending.error);
  const g=reload(pending.game),c={playerId:'b',requestId:'spend',expectedVersion:g.version,protect:true,activityId:g.state.interactionEvents[0].id};
  const choice=require('../class-presence-choice');
  assert.equal(choice.execute(g,'alice',c,now).ok,false);
  const result=choice.execute(g,'bob',c,now);assert.ok(result.ok,result.error);
  assert.equal(result.game.state.classStateByPlayerId.b.presence,0);
  assert.equal(result.game.state.lingeringStatuses.length,0);
  assert.equal(undo(reload(result.game)).state.classStateByPlayerId.b.presence,1);
});
const source={id:'root',playerId:'a',targetPlayerId:'b',pokemonId:'one',buffId:'growth',buffType:'levelBonus'};
function fixture(trainerClass=''){
  const pokemon={id:'one',name:'Gible',trainerId:'b',status:'Active',rosterType:'Active',buffs:['+3 Levels','EV Cap +50'],
    effectBuffs:[{id:'growth',type:'levelBonus',amount:3,label:'+3 Levels'},
      {id:'ev',type:'evCapBonus',amount:50,label:'EV Cap +50'},
      {id:'cert',type:'badgeReduction',amount:1},{id:'loss',type:'levelBonus',amount:-2},
      {id:'move',type:'moveGrant',mode:'specific-moves',pokemonRecordId:'one',moveNames:['Steam Eruption']}]};
  return {series:'Kanto',gym:2,currentPhase:'battle',phaseState:{'Kanto:G2':{currentPhase:'battle',battlePhase:{substep:'teamPreparation'}}},
    players:[{id:'a'},{id:'b',trainerClass,trainerClassInstanceId:'b-class',inventory:[]}],
    classStateByPlayerId:{b:{className:trainerClass,instanceId:'b-class',presence:1,presenceGymKey:'Kanto:G2'}},
    pokemonRecords:[pokemon,{...structuredClone(pokemon),id:'two',effectBuffs:pokemon.effectBuffs.map(b=>
      ({...b,id:'second-'+b.id,pokemonRecordId:'two'}))}],lingeringStatuses:[]};
}
const context=(s,i=0)=>rules.createValidationContext(s).teambuilderRuleContextForPokemon(s.pokemonRecords[i]);
test('Suppression respects the same default and case-insensitive labels as Team Builder',()=>{
  for(const [buffId,buffType,key,label] of [['growth','levelBonus','levelBonuses','+3 LEVELS'],['ev','evCapBonus','evCapBonuses','EV CAP +50']]){
    const g=room(),p=g.state.pokemonRecords[0];
    const buff=p.effectBuffs.find(b=>b.id===buffId);
    delete buff.label;
    p.buffs=[label];
    const amounts=s=>context(s)[key].filter(b=>b.amount>0).map(b=>b.amount);
    assert.deepEqual(amounts(g.state),[buff.amount]);
    const result=settle(use(g,{buffId}).game);
    assert.ok(result.ok,result.error);
    assert.deepEqual(amounts(reload(result.game).state),[]);
    assert.deepEqual(amounts(undo(reload(result.game)).state),[buff.amount]);
  }
});
test('Suppress one exact grant, preserve labels and penalties, and expire at Battle end',()=>{
  const s=fixture(),original=structuredClone(s.pokemonRecords);
  assert.equal(haze.resolve(s,source,now).result,'resolved');
  const saved=JSON.parse(JSON.stringify(s));
  assert.deepEqual(context(saved).levelBonuses.map(b=>b.amount),[-2]);
  assert.deepEqual(context(saved,1).levelBonuses.map(b=>b.amount),[3,-2]);
  assert.equal(context(saved).evCapBonuses[0].amount,50);
  assert.deepEqual(saved.pokemonRecords,original);
  saved.phaseState['Kanto:G2'].currentPhase='battle-results';
  assert.deepEqual(context(saved).levelBonuses.map(b=>b.amount),[3,-2]);
  assert.deepEqual(saved.pokemonRecords,original);
});
test('Preserve another instance of the same buff and reject expired grants, penalties and Badge reductions',()=>{
  const s=fixture(),buffs=s.pokemonRecords[0].effectBuffs;
  buffs.push({...buffs[0],id:'second'},{...buffs[0],id:'expired',status:'expired'});
  for(const b of buffs.filter(b=>['cert','loss','expired'].includes(b.id)))
    assert.equal(haze.resolve(s,{...source,buffId:b.id,buffType:b.type},now).result,'noEffect');
  assert.equal(haze.resolve(s,source,now).result,'resolved');
  assert.deepEqual(context(s).levelBonuses.map(b=>b.id),['loss','second']);
  assert.equal(haze.resolve(s,{...source,id:'repeat'},now).result,'noEffect');
});
test('Team Builder removes only selected injected access, then restores it after battle',()=>{
  for(const [buffId,buffType] of [['move','moveGrant'],['ability','abilityGrant'],['ev','evCapBonus']]){
    const s=fixture(),p=s.pokemonRecords[0];
    p.effectBuffs.push({id:'ability',type:'abilityGrant',abilityName:'Levitate',label:'Ability: Levitate'});
    p.buffs.push('Ability: Levitate');
    const read=()=>{
      const ctx=rules.createValidationContext(s);
      return [
        ctx.legalMoveOptionsForPokemon(p,s.players[1],{pokemonRecord:p}).some(m=>m.name==='Steam Eruption'),
        ctx.teambuilderAbilityOptionsForPokemon(p).some(a=>(a.name||a)==='Levitate'),
        context(s).evCapBonuses.some(b=>b.amount===50)
      ];
    };
    assert.deepEqual(read(),[true,true,true]);
    assert.equal(haze.resolve(s,{...source,buffId,buffType},now).result,'resolved');
    assert.deepEqual(read(),['move','ability','ev'].map(id=>id!==buffId));
    s.phaseState['Kanto:G2'].currentPhase='battle-results';
    assert.deepEqual(read(),[true,true,true]);
  }
});
test('Shared host resolution undo restores the suppression or the spent defense after reload',()=>{
  for(const mode of ['apply','substitute','presence']){
    const s=fixture(mode==='presence'?'Ace Trainer':'');
    s.interactionEvents=[{id:'root',actorPlayerId:'a',sourceType:'class-activation',status:'open',
      payload:{tokenId:'dragons-presence'},responses:[]}];
    s.log=[];
    if(mode==='substitute')s.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',
      targetPokemonId:'one',payload:{blocksNextAffectingEffect:true}});
    const before={version:1,members:[{userId:'host',role:'owner'}],state:s},next=structuredClone(before);
    let result=haze.resolve(next.state,source,now);
    if(mode==='presence')result=haze.resolve(next.state,source,now,{presence:{b:{target:result.pending,protect:true,pokemonIds:['one']}}});
    assert.equal(result.result,mode==='apply'?'resolved':'noEffect');
    next.state.interactionEvents[0].status='resolved';
    const entry={id:'resolve',linkedEventId:'root',playerIds:['a'],undoable:true,action:'class'};
    next.state.log.push(entry);
    next.undoFoundation={requests:[],receipts:[],decisions:[require('../referee-resolution-undo').capture(before,next,entry)]};
    const corrected=require('../undo-commands').execute(JSON.parse(JSON.stringify(next)),'host',
      {command:'undo',decisionId:'resolve',expectedVersion:1,requestId:'undo'},now);
    assert.ok(corrected.ok,corrected.error);
    for(const key of ['lingeringStatuses','classStateByPlayerId','interactionEvents','pokemonRecords'])
      assert.deepEqual(corrected.game.state[key],s[key]);
  }
});
test('Guardian Angel can prevent the exact effect before Presence or Substitute is spent',()=>{
  const s=fixture('Ace Trainer');
  const guardian=require('../guardian-angel').apply({...s,gym:1},{id:'guardian',playerId:'b'},now).effect;
  s.lingeringStatuses.push(guardian);
  assert.equal(haze.resolve(s,source,now).kind,'guardian');
  const result=haze.resolve(s,source,now,{guardian:{b:['one']}});
  assert.equal(result.result,'noEffect');
  assert.equal(s.classStateByPlayerId.b.presence,1);
  assert.deepEqual(result.protection.policyIds,[guardian.id]);
});
test('Snapshots cannot invent, retarget or remove the suppression',()=>{
  const s=fixture(),before=structuredClone(s);
  haze.resolve(s,source,now);
  assert.ok(haze.snapshotConflict({state:before},s));
  assert.ok(haze.snapshotConflict({state:s},before));
  const next=structuredClone(s);
  assert.equal(haze.snapshotConflict({state:s},next),'');
  next.lingeringStatuses[0].payload.buffId='other';
  assert.ok(haze.snapshotConflict({state:s},next));
});
test('Unshaken precedes Substitute, and Presence is a defender choice',()=>{
  for(const owner of ['Blackbelt','Ace Trainer','']){
    const s=fixture(owner);
    const sub={id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'one',payload:{blocksNextAffectingEffect:true}};
    s.lingeringStatuses.push(sub);
    let result=haze.resolve(s,source,now);
    if(owner==='Ace Trainer'){
      assert.equal(result.kind,'presence');
      result=haze.resolve(s,source,now,{presence:{b:{target:result.pending,protect:true,pokemonIds:['one']}}});
      assert.equal(s.classStateByPlayerId.b.presence,0);
    }
    assert.equal(result.result,'noEffect');
    assert.equal(sub.status,owner?'active':'consumed');
    assert.equal(s.lingeringStatuses.length,1);
  }
});
