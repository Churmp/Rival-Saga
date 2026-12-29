'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const stockpile = require('../perk-smog-stockpile');
const effects = require('../token-control-effects');
const perks = require('../perk-runtime');
function fixture() {
  return {state:{series:'Kanto',gym:2,currentPhase:'action',players:[
    {id:'a',balance:1000,perks:[{name:'The Great Reset',usesRemaining:1}]},{id:'b',balance:0}],
    pokemonRecords:[{id:'p',trainerId:'b',name:'Abra',status:'Active',rosterType:'Active',
      effectBuffs:[{id:'permanent',type:'badgeReduction',amount:1,clearable:true,status:'active'},
        {id:'temporary',type:'levelBonus',duration:'gym',clearable:true,status:'active'}]}]}};
}
const declaration={playerId:'a',assignmentId:'legacy-perk:a:the-great-reset',targetPokemonId:'p',activityId:'stockpile-1'};
for(const protectedTarget of [false,true]) test('Stockpile resolution, Payday and undo with Substitute '+protectedTarget,()=>{
  const game=fixture();
  effects.resolvePayday(game.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
  if(protectedTarget)effects.resolveSubstitutePlacement(game.state,{targetPokemonId:'p'},{series:'Kanto',gym:2,makeId:()=>'sub'});
  const before=structuredClone(game.state);
  const confirmed=stockpile.confirm(game,declaration,'now');
  assert.deepEqual(game.state.players.map(p=>p.balance),[0,1000]);
  assert.equal(perks.smogStockpiles(game.state,'a').length,0);
  const patch=stockpile.resolve(game,confirmed,'later');
  assert.deepEqual(game.state.pokemonRecords[0].effectBuffs.map(e=>e.status),[protectedTarget?'active':'removed','active']);
  const saved=JSON.parse(JSON.stringify({game,confirmed,patch}));
  const restored=stockpile.reverse(saved.game,saved.confirmed,saved.patch);
  assert.deepEqual(restored.state.players,before.players);
  assert.deepEqual(restored.state.pokemonRecords,before.pokemonRecords);
  assert.equal(perks.smogStockpiles(restored.state,'a')[0].usesRemaining,1);
});
test('Smog Stockpile follows Clear Smog from Team Lock through payout into Shopping',()=>{
  const game=fixture(),key='Kanto:G2';
  game.serverLockedTeams={[key]:['a','b']};
  game.state.gymResults=[{series:'Kanto',gym:2,id:'paid',finalizedAt:'paid'}];
  for(const [phase,flow] of [['battle','teamBuild'],['battle-results','gymPayout'],['battle-results','victoryRoad'],['shop','marketWatcher']]){
    game.state.phaseState={[key]:{currentPhase:phase,flowState:flow}};
    const before=structuredClone(game);
    assert.throws(()=>stockpile.open(game,declaration,'now'));
    assert.deepEqual(game,before);
  }
  game.state.phaseState={[key]:{currentPhase:'shop',flowState:'shopping'}};
  stockpile.open(game,declaration,'now');
  const event=game.state.interactionEvents[0];
  assert.equal(event.phase,'shop');
  assert.equal(event.payload.tokenId,'clear-smog');
  assert.equal(event.payload.responsesAllowed,true);
  assert.equal(perks.smogStockpiles(game.state,'a').length,0);
});

test('Stockpile rejects suppressed ownership, wrong assignment and ambiguous targets before spending',()=>{
  for(const mode of ['suppressed','wrong','ambiguous','unaffordable']){
    const game=fixture(),input={...declaration};
    if(mode==='wrong')input.playerId='b';
    if(mode==='ambiguous')game.state.pokemonRecords.push(structuredClone(game.state.pokemonRecords[0]));
    if(mode==='suppressed')effects.resolveColdWave(game.state,{targetPlayerId:'a',choiceKind:'perks',sourceEffectId:'cold'},{series:'Kanto',gym:2});
    if(mode==='unaffordable'){game.state.players[0].balance=999;effects.resolvePayday(game.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'});}
    const before=structuredClone(game);
    assert.throws(()=>stockpile.confirm(game,input,'now'));
    assert.deepEqual(game,before);
  }
});
test('name-only Stockpile has three uses and keeps its remaining count across reload',()=>{
  const game=fixture();game.state.players[0].perks=['Smog Stockpile'];
  const confirmed=stockpile.confirm(game,declaration,'now');
  assert.equal(confirmed.use.before.usesRemaining,3);
  const saved=JSON.parse(JSON.stringify(game));
  assert.equal(perks.smogStockpiles(saved.state,'a')[0].usesRemaining,2);
  const patch=stockpile.resolve(saved,confirmed,'later');
  saved.state.pokemonRecords[0].effectBuffs.push({id:'new'});
  assert.throws(()=>stockpile.reverse(saved,confirmed,patch),/later changes/);
});
for(const responseName of ['pass','no-development','immunity','teleport','smokescreen'])test('Stockpile production declaration and Clear Smog priority: '+responseName,()=>{
  const g=fixture();g.version=1;g.members=[{userId:'actor',role:'owner'},{userId:'rival'}];
  g.state.players[1].perks=['Insurance Fraud'];
  g.state.players[0].siteUserId='actor';g.state.players[1].siteUserId='rival';
  const commands=require('../perk-commands'),{passAll}=require('./referee-response-fixture');
  const c={...declaration,command:'declare-stockpile',requestId:'declare',expectedVersion:1};
  assert.equal(commands.execute(g,'rival',c,'now').status,403);
  const started=commands.execute(g,'actor',c,'now');assert.equal(started.ok,true,started.error);
  let game=JSON.parse(JSON.stringify(started.game));
  assert.equal(commands.execute(game,'actor',c,'later').duplicate,true);
  const event=game.state.interactionEvents[0],input={activityId:event.id,promptId:'event:'+event.id,playerId:'a',requestId:'resolve'};
  assert.equal(game.state.players[1].balance,0);
  assert.equal(game.state.pokemonRecords[0].effectBuffs[0].status,'active');
  const root=require('../referee-resolution-command');
  assert.equal(root.apply(game,{...input,expectedVersion:game.version}).status,409);
  if(responseName==='no-development'){
    game.state.pokemonRecords[0].effectBuffs[0].status='removed';
    game=passAll(game);
    const done=root.apply(game,{...input,expectedVersion:game.version},'later');
    assert.equal(done.ok,true,done.error);
    assert.equal(done.game.state.players[1].balance,0);
    assert.ok(!done.game.state.moneyLedger?.some(row=>row.sourceType==='insurance-fraud'));
    return;
  }
  if(responseName!=='pass'){
    game.state.players[1].inventory=[{id:'response',type:'TOKEN',tokenDefinitionId:responseName,name:responseName}];
    const r=require('../referee-response-command').apply(game,{...input,playerId:'b',requestId:'respond',inventoryRecordId:'response',expectedVersion:game.version},'now');
    assert.equal(r.ok,true,r.error);
    game=passAll(r.game);
    const step=require('../referee-priority').currentInteractionPromptStep(game.state.interactionEvents[0]);
    const done=require('../referee-response-resolution').apply(game,{...input,promptId:step.id,playerId:'b',expectedVersion:game.version},'now');
    assert.equal(done.ok,true,done.error);
    if(responseName==='teleport'){
      const delayed=JSON.parse(JSON.stringify(done.game));
      delayed.state.gym++;
      require('../referee-teleport').settle(delayed,{log:[],statuses:[]},'next');
      const resumed=passAll(delayed),returned=resumed.state.interactionEvents[0];
      assert.equal(returned.payload.teleportReturn,true);
      const finish=root.apply(resumed,{...input,activityId:returned.id,promptId:'event:'+returned.id,requestId:'finish',expectedVersion:resumed.version},'next');
      assert.equal(finish.ok,true,finish.error);
      assert.equal(finish.game.state.pokemonRecords[0].effectBuffs[0].status,'removed');
      assert.equal(finish.game.state.perkSystem.assignments[0].usesRemaining,0);
      assert.equal(finish.game.state.players[1].balance,3000);
      assert.equal(finish.game.state.moneyLedger.find(r=>r.sourceType==='insurance-fraud').gym,3);
    }
    if(responseName!=='smokescreen'){
      assert.equal(done.game.state.interactionEvents[0].resolution,responseName==='immunity'?'negated':'delayed');
      assert.equal(done.game.state.pokemonRecords[0].effectBuffs[0].status,'active');
      assert.equal(done.game.state.players[1].balance,0);
    }
    return;
  }
  game=passAll(game);
  const done=root.apply(game,{...input,expectedVersion:game.version},'later');assert.equal(done.ok,true,done.error);
  assert.equal(done.game.state.pokemonRecords[0].effectBuffs[0].status,'removed');
  assert.equal(done.game.state.pokemonRecords[0].effectBuffs[1].status,'active');
  assert.equal((done.game.state.tokenConsumptions||[]).length,0);
  const saved=JSON.parse(JSON.stringify(done.game)),undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(saved.state.players[1].balance,3000);
  assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);
  assert.equal(saved.state.players[1].balance,0);
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].status,'active');
});
test('host undoes the confirmed Stockpile declaration, restoring the last charge and Payday ledger',()=>{
  const g=fixture();
  g.version=1;g.members=[{userId:'host',role:'owner'},{userId:'actor'}];
  g.state.players[0].siteUserId='actor';
  effects.resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'});
  const opened=require('../perk-commands').execute(g,'actor',{...declaration,command:'declare-stockpile',requestId:'open',expectedVersion:1},'now');
  assert.equal(opened.ok,true,opened.error);
  const game=JSON.parse(JSON.stringify(opened.game));
  const undone=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions[0].id,expectedVersion:game.version,requestId:'undo'},'later');
  assert.equal(undone.ok,true,undone.error);
  assert.deepEqual(undone.game.state.players,g.state.players);
  assert.equal(undone.game.state.interactionEvents.length,0);
  assert.equal(undone.game.state.moneyLedger.length,0);
});
test('Referee HTTP authority requires the matching private Stockpile declaration',()=>{
  const game=fixture();
  stockpile.open(game,{...declaration},'now');
  const event=game.state.interactionEvents[0];
  const verified=require('../referee-legacy-authority').hasAuthoritativeDeclaration;
  assert.equal(verified(game,event.id),true);
  for(const change of [
    g=>delete g.stockpileDeclarations,
    g=>{g.state.interactionEvents[0].actorPlayerId='b';},
    g=>{g.state.interactionEvents[0].payload.assignmentId='other';},
    g=>{g.state.interactionEvents[0].payload.tokenId='rare-candy';}
  ]){
    const altered=structuredClone(game);change(altered);
    assert.equal(verified(altered,event.id),false);
  }
});
for(const protect of [false,true])test('Stockpile production Presence uses existing Referee hook with reload retry and undo '+protect,()=>{
 const g=fixture();g.version=1;g.members=[{userId:'host',role:'owner'},{userId:'actor',role:'player'},{userId:'rival',role:'player'}];
 Object.assign(g.state.players[0],{siteUserId:'actor'});Object.assign(g.state.players[1],{siteUserId:'rival',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',perks:['Insurance Fraud']});
 g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
 const command={...declaration,command:'declare-stockpile',requestId:'declare',expectedVersion:1};let r=require('../perk-commands').execute(g,'actor',command,'now');assert.ok(r.ok,r.error);
 let game=require('./referee-response-fixture').passAll(r.game),event=game.state.interactionEvents[0];
 r=require('../referee-resolution-command').apply(game,{activityId:event.id,promptId:'event:'+event.id,playerId:'a',requestId:'resolve',expectedVersion:game.version},'now');assert.ok(r.ok,r.error);game=r.game;
 assert.ok(game.state.interactionEvents[0].payload.presencePending);assert.equal(game.state.pokemonRecords[0].effectBuffs[0].status,'active');assert.equal(game.state.classStateByPlayerId.b.presence,2);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,protect,requestId:'presence',expectedVersion:game.version};assert.equal(api.execute(game,'host',body).status,403);
 r=api.execute(JSON.parse(JSON.stringify(game)),'rival',body,'later');assert.ok(r.ok,r.error);assert.equal(api.execute(r.game,'rival',body).duplicate,true);game=r.game;
 assert.equal(game.state.pokemonRecords[0].effectBuffs[0].status,protect?'active':'removed');assert.equal(game.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(perks.smogStockpiles(game.state,'a').length,0);if(protect)assert.equal(game.state.players[1].balance,0);
 const undo=require('../referee-resolution-undo'),d=game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(game,d),'');undo.reverse(game,d);assert.equal(game.state.classStateByPlayerId.b.presence,2);assert.equal(game.state.pokemonRecords[0].effectBuffs[0].status,'active');assert.equal(perks.smogStockpiles(game.state,'a').length,0);
});

test('Youngster redirects a paid Smog Stockpile and root undo restores only the redirected development',()=>{
  const game=fixture(),state=game.state;
  game.version=1;
  Object.assign(state.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  state.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'}};
  for(const player of state.players)player.seriesPerformance=[{label:'Kanto',sagaPoints:player.id==='a'?5:1}];
  state.pokemonRecords.push({...structuredClone(state.pokemonRecords[0]),id:'other'},
    {...structuredClone(state.pokemonRecords[0]),id:'leader',trainerId:'a'});
  stockpile.open(game,declaration,'now');
  const event=state.interactionEvents[0],rookie=require('../class-rookie-response');
  assert.deepEqual(rookie.offer(game,event,'b').options.map(row=>row.id),['other']);
  const command={activityId:event.id,playerId:'b',promptId:'event:'+event.id,requestId:'interfere',classAbility:'rookie-interference',replacementId:'other',expectedVersion:1};
  const declared=require('../referee-response-command').apply(game,command);
  assert.ok(declared.ok,declared.error);
  const {passAll}=require('./referee-response-fixture'),resolving=passAll(declared.game);
  const redirected=require('../referee-response-resolution').apply(resolving,{...command,requestId:'redirect',promptId:declared.response.promptStepId,expectedVersion:resolving.version});
  assert.ok(redirected.ok,redirected.error);
  const ready=passAll(JSON.parse(JSON.stringify(redirected.game)));
  const settled=require('../referee-resolution-command').apply(ready,{...command,playerId:'a',requestId:'settle',expectedVersion:ready.version});
  assert.ok(settled.ok,settled.error);
  assert.deepEqual(settled.game.state.pokemonRecords.map(mon=>mon.effectBuffs[0].status),['active','removed','active']);
  assert.equal(settled.game.stockpileDeclarations[event.id].targetPokemonId,'p');
  const correction=settled.game.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
  assert.equal(undo.reason(settled.game,correction),'');undo.reverse(settled.game,correction);
  assert.deepEqual(settled.game.state.pokemonRecords,ready.state.pokemonRecords);
  assert.equal(settled.game.state.perkSystem.assignments[0].usesRemaining,0);
});
