'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const derek=require('../perk-protection-response');
const magic=require('../perk-magician'),priority=require('../referee-priority');
const declare=require('../referee-response-command').apply;
const {passAll}=require('./referee-response-fixture');
const reload=g=>JSON.parse(JSON.stringify(g));
const root=g=>g.state.interactionEvents[0];
const step=g=>priority.currentInteractionPromptStep(root(g));
const order=g=>priority.ensureInteractionPromptPriority(root(g),step(g),g.state);
const ok=r=>{assert.ok(r.ok,r.error);return reload(r.game);};
const command=(g,playerId='b',changes={})=>({activityId:root(g).id,playerId,promptId:step(g).id,
  requestId:'test-'+g.version,expectedVersion:g.version,...changes});
const option=(g,id,actor='b')=>magic.offer(g,root(g),actor,id);
function room(token='common-candy'){
  const g=require('./hot-potato-fixture')(token);
  g.ownerId='host';g.members=[{role:'owner',userId:'host'}];
  g.state.players[1].perks=['Magician','Dark Magician'];
  g.state.players[1].inventory=[];
  for(const m of g.state.pokemonRecords)m.effectBuffs=[{id:'buff-'+m.id,type:'levelBonus',amount:2,clearable:true,status:'active'}];
  return g;
}
function resolve(g){
  const ready=passAll(g);
  const input=command(ready,step(ready).actorPlayerId);
  const api=step(ready).kind==='event'?require('../referee-resolution-command'):require('../referee-response-resolution');
  const result=api.apply(ready,input),done=ok(result);
  assert.equal(result.resolution.result,'resolved',result.resolution.reason);
  assert.ok(api.apply(done,input).duplicate);
  return done;
}
function correct(game){
  const d=game.undoFoundation.decisions.findLast(row=>row.status==='available');
  return ok(require('../undo-commands').execute(game,'host',{command:'undo',decisionId:d.id,
    expectedVersion:game.version,requestId:'undo-'+game.version},'2026-12-28T01:00:00Z'));
}
for(const perkId of ['magician','dark-magician']){
  test(perkId+' · recipient, private offers, fresh priority, receipt, root effect and ordered correction',()=>{
    const g=room(),replacementId=perkId==='magician'?'other-c':'other-b';
    const owner=perkId==='magician'?'c':'b';
    assert.deepEqual(magic.view(g,['a','c']),[]);
    assert.ok(option(g,perkId).options.some(r=>r.id===replacementId));
    const input=command(g,'b',{perkId,replacementId});
    for(const patch of [{playerId:'c'},{originalId:'abra'},{replacementId:'abra'},{expectedVersion:-1},
      {classAbility:'hot-potato'},{inventoryRecordId:'fake'},{paymentSource:'fusion-negate'}])
      assert.equal(declare(g,{...input,...patch}).ok,false);
    if(perkId==='dark-magician')assert.equal(declare(g,{...input,replacementId:'other-c'}).ok,false);
    const chosen=ok(declare(g,input));
    assert.ok(declare(chosen,input).duplicate);
    assert.equal(declare(chosen,{...input,replacementId:'bad'}).ok,false);
    assert.equal(chosen.state.log[0].category,'perks');
    assert.deepEqual(chosen.state.tokenConsumptions,g.state.tokenConsumptions);
    assert.equal(magic.available(chosen.state,'b',perkId),false);
    const done=resolve(chosen);
    assert.equal(root(done).actorPlayerId,'a');
    assert.equal(root(done).payload.targetPokemonId,replacementId);
    assert.equal(order(done).currentPriorityPlayerId,owner);
    assert.deepEqual(order(done).passedPlayerIds,[]);
    assert.equal(option(done,perkId),undefined);
    assert.equal(require('../referee-resolution-command').apply(done,command(done,'a')).ok,false);
    const paid=resolve(done);
    assert.equal(root(paid).status,'resolved');
    assert.deepEqual(paid.state.pokemonRecords.find(p=>p.id==='abra'),g.state.pokemonRecords.find(p=>p.id==='abra'));
    assert.notDeepEqual(paid.state.pokemonRecords.find(p=>p.id===replacementId),g.state.pokemonRecords.find(p=>p.id===replacementId));
    const reopened=correct(paid);
    assert.equal(root(reopened).payload.targetPokemonId,replacementId);
    let original=reopened;
    while(root(original).responses.length>root(done).responses.length)original=correct(original);
    original=correct(original);
    assert.equal(root(original).payload.targetPokemonId,'abra');
    assert.equal(magic.available(original.state,'b',perkId),false);
    let refunded=original;
    while(root(refunded).responses.length)refunded=correct(refunded);
    assert.equal(magic.available(refunded.state,'b',perkId),true);
    original.state.gym++;
    assert.equal(magic.available(original.state,'b',perkId),true);
  });
  test(perkId+' · Immunity keeps the original and still spends the confirmed use',()=>{
    const g=room(),chosen=ok(declare(g,command(g,'b',{perkId,replacementId:'other-b'})));
    const actor=order(chosen).currentPriorityPlayerId;
    chosen.state.players.find(p=>p.id===actor).inventory.push({id:'shield',type:'TOKEN',tokenDefinitionId:'immunity',name:'Immunity'});
    const done=resolve(ok(declare(chosen,command(chosen,actor,{inventoryRecordId:'shield'}))));
    assert.equal(root(done).payload.targetPokemonId,'abra');
    assert.equal(magic.available(done.state,'b',perkId),false);
    assert.equal(order(done).complete,true);
    assert.equal(root(resolve(done)).status,'resolved');
  });
}
test('Magician · one chosen Haze species changes without changing the second species or duplicating it',()=>{
  const g=room('haze-curse'),p=root(g).payload;
  const names={abra:'Abra','other-a':'Gible','other-b':'Pikachu','other-c':'Pikachu'};
  for(const mon of g.state.pokemonRecords)mon.name=names[mon.id];
  Object.assign(p,{targetPokemonIds:['abra','other-b'],selectedRosterInstanceIds:['abra','other-b'],
    selectedSpeciesNames:['Abra','Pikachu'],speciesName:'Abra'});
  const input=command(g,'b',{perkId:'magician',originalId:'abra',replacementId:'other-c'});
  assert.equal(declare(g,input).ok,false);
  const done=resolve(ok(declare(g,{...input,replacementId:'other-a'})));
  assert.deepEqual(root(done).payload.targetPokemonIds,['other-a','other-b']);
  assert.deepEqual(root(done).payload.selectedSpeciesNames,['Gible','Pikachu']);
  assert.equal(root(resolve(done)).status,'resolved');
});
test('Magician · Dirty Tricks retains the untouched recipient and reopens for the new recipient',()=>{
  const g=room(),p=root(g).payload;
  Object.assign(p,{dirtyTricks:true,targetPokemonIds:['abra','other-b'],targetPlayerIds:['b','b']});
  const input=command(g,'b',{perkId:'magician',originalId:'other-b',replacementId:'other-c'});
  const done=resolve(ok(declare(g,input)));
  assert.deepEqual(root(done).payload.targetPokemonIds,['abra','other-c']);
  assert.deepEqual(root(done).payload.targetPlayerIds,['b','c']);
  assert.equal(order(done).currentPriorityPlayerId,'c');
  assert.equal(root(resolve(done)).status,'resolved');
});
test('Magician respects self-only Coaching, no alternate recipient and unsupported untargeted effects',()=>{
  const g=require('./rookie-reward-fixture').perkDeclaration('coaching');
  g.state.players[1].perks=['Magician','Dark Magician'];
  assert.deepEqual(option(g,'magician').options.map(o=>o.id),['replacement']);
  assert.equal(option(g,'dark-magician'),undefined);
  g.state.pokemonRecords.find(p=>p.id==='replacement').status='Released';
  assert.equal(option(g,'magician'),undefined);
  const global=room('purge-curse');
  assert.deepEqual(magic.view(global,['b']),[]);
});

function derekRoom(actor='a'){
  let g=room('clear-smog'),s=g.state,e=root(g);
  s.currentPhase=s.phase=e.phase=s.phaseState['Kanto:G1'].currentPhase='action';
  s.players[1].perks=['Derek Magician'];
  e.actorPlayerId=s.tokenConsumptions[0].playerId=actor;
  e.targetPlayerId=e.payload.targetPlayerId='c';
  e.payload.targetPokemonId='other-c';
  g.activity=[structuredClone(e)];
  while(order(g).currentPriorityPlayerId!=='b')g=ok(require('../referee-pass-command').apply(g,command(g,order(g).currentPriorityPlayerId)));
  return g;
}
const delayInput=g=>command(g,'b',{paymentSource:'derek-magician'});
function advance(g,phase){
  const s=g.state;
  s.gym=2;s.currentPhase=s.phase=phase;
  s.phaseState['Kanto:G2']={currentPhase:phase};
  const patch=require('../referee-lifecycle').settle(s,'boundary');
  require('../referee-teleport').settle(g,patch,'return');
  return reload(g);
}
for(const actor of ['a','b'])test('Derek Magician · same targets with actor '+actor+', ordinary delayed return and exact correction',()=>{
  const g=derekRoom(actor),input=delayInput(g);
  assert.equal(derek.view(g,['b']).length,1);
  assert.deepEqual(derek.view(g,['a','c']),[]);
  for(const patch of [{inventoryRecordId:'bad'},{expectedVersion:0},{playerId:'a'},{targetPokemonId:'abra'}])
    assert.equal(declare(g,{...input,...patch}).ok,false);
  const chosen=ok(declare(g,input));
  assert.ok(declare(chosen,input).duplicate);
  assert.deepEqual(chosen.state.players[1].inventory,[]);
  assert.deepEqual(chosen.state.tokenConsumptions,g.state.tokenConsumptions);
  const done=resolve(chosen);
  assert.equal(root(done).resolution,'delayed');
  const delay=done.state.delayedEffects[0];
  assert.equal(delay.perkId,'derek-magician');
  assert.equal(delay.teleportConsumptionRecordId,undefined);
  assert.equal(delay.parentEffect.actorPlayerId,actor);
  assert.equal(delay.parentEffect.payload.targetPokemonId,'other-c');
  assert.deepEqual(delay.dueAt,{series:'Kanto',gym:2,phase:'action'});
  const forged=reload(done.state);forged.delayedEffects[0].dueAt.gym=3;
  assert.ok(require('../referee-save-guard').snapshotConflict(done,forged));
  const early=advance(reload(done),'start');
  assert.equal(early.state.delayedEffects[0].status,'pending');
  const returned=advance(early,'action');
  assert.equal(returned.state.delayedEffects[0].status,'awaitingReturnResolution');
  const settled=resolve(returned);
  assert.equal(settled.state.delayedEffects[0].status,'resolved');
  assert.deepEqual(settled.state.tokenConsumptions,g.state.tokenConsumptions);
  assert.notEqual(settled.state.pokemonRecords.find(p=>p.id==='other-c').effectBuffs[0]?.status,'active');
  assert.equal(settled.state.pokemonRecords.find(p=>p.id==='abra').effectBuffs[0].status,'active');
  let restored=correct(done);
  while(root(restored).responses.length>root(g).responses.length)restored=correct(restored);
  assert.equal(derek.view(restored,['b']).length,1);
  assert.equal(restored.state.delayedEffects?.length||0,0);
});
test('Derek Magician · own and mixed recipients, no target, invalid return and tampering',()=>{
  const g=derekRoom(),input=delayInput(g);
  for(const patch of [{targetPokemonId:'abra'},{dirtyTricks:true,targetPokemonIds:['other-c','abra']},
    {targetPokemonId:'',targetPlayerId:''},{targetPokemonId:'missing'}]){
    const invalid=reload(g);
    Object.assign(root(invalid).payload,patch);
    assert.deepEqual(derek.view(invalid,['b']),[]);
    assert.equal(declare(invalid,input).ok,false);
  }
  const chosen=ok(declare(g,input)),changed=passAll(reload(chosen));
  root(changed).responses.find(r=>r.perkId).perkId='magician';
  assert.equal(require('../referee-response-resolution').apply(changed,command(changed)).ok,false);
  const delayed=resolve(chosen);
  delayed.state.pokemonRecords.find(m=>m.id==='other-c').status='Released';
  const done=advance(delayed,'action');
  assert.equal(done.state.delayedEffects[0].status,'resolvedNoEffect');
  assert.equal(done.state.pokemonRecords.find(m=>m.id==='other-c').effectBuffs[0].status,'active');
});

test('Magician swaps one of five Foresight records, then Substitute checks the new record only',()=>{
  const g=room('foresight-curse'),p=root(g).payload,s=g.state;
  for(const id of ['spare','protected'])s.pokemonRecords.push({...s.pokemonRecords[0],id,trainerId:'c'});
  const selected=['abra','other-a','other-b','other-c','spare'];
  Object.assign(p,{targetPokemonIds:selected,selectedRosterInstanceIds:[...selected]});
  const effects=require('../token-control-effects');
  effects.resolveSubstitutePlacement(s,{targetPokemonId:'protected'},{series:'Kanto',gym:1,makeId:()=> 'sub'});
  const request=command(g,'b',{perkId:'magician',originalId:'other-b',replacementId:'protected'});
  assert.equal(declare(g,{...request,replacementId:'spare'}).ok,false);
  const redirected=resolve(ok(declare(g,request)));
  assert.deepEqual(root(redirected).payload.targetPokemonIds,['abra','other-a','protected','other-c','spare']);
  assert.equal(order(redirected).currentPriorityPlayerId,'c');
  assert.equal(redirected.state.lingeringStatuses.find(r=>r.id==='sub').status,'active');
  const finished=resolve(redirected);
  assert.equal(finished.state.lingeringStatuses.find(r=>r.id==='sub').status,'consumed');
  assert.deepEqual(finished.privateGameplayRecords[0].excludedRosterInstanceIds,['protected']);
  assert.equal(correct(finished).state.lingeringStatuses.find(r=>r.id==='sub').status,'active');
});
