'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,command,settle,now,gymId,add,role}=require('./ability-hex-fixture');
const team=require('../player-team-commands'),hex=require('../ability-hex-command'),act=require('../class-actor-response');
const effects=require('../token-control-effects'),privateDrafts=require('../private-draft-snapshots');
const reload=g=>JSON.parse(JSON.stringify(g));
const ok=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const use=(g,c=command(g),user='third-user')=>team.execute(g,user,c,now);
const cast=(g,patch={})=>ok(use(g,command(g,patch)));
const latest=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=latest(g))=>ok(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,
  expectedVersion:g.version,requestId:'undo-'+g.version},now));
const released=g=>g.state.pokemonRecords.filter(t=>t.status==='Released').map(t=>t.id);
const mon=(g,id)=>g.state.pokemonRecords.find(p=>p.id===id);
const status=g=>g.state.lingeringStatuses.find(t=>t.type==='curse-ability-hex');
const slots=(g,id)=>g.state.battleTeams[gymId][id].lockedSlots;
const windows=g=>g.state.phaseState[gymId].battlePhase.revisionWindows||[];
const shield=g=>effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'a-1'},{series:'Kanto',gym:3,makeId:()=>'shield'});
const root=g=>g.state.interactionEvents.findLast(e=>hex.isRoot(e));
function extra(g,owner){
  const ids=['one','two','three'];
  for(const [i,name] of ['Duskull','Shuppet','Scyther'].entries())add(g.state,ids[i],owner,name);
  return ids;
}
test('Only three distinct releasable owned Ghost or Bug materials in Sabotage, no hidden team lookup for the target',()=>{
  const g=fixture(),c=command(g);
  assert.deepEqual(hex.offer(g,'third').materials.map(p=>p.id),c.materialIds);
  assert.equal(use(g,c,'aroma-user').status,403);
  for(const patch of [{expectedVersion:0},{forcedAbility:'Levitate'},{speciesName:'FakeMon'},{materialIds:['donor0','donor1']},
    {materialIds:['donor0','donor1','donor2','donor3']},...['donor0','donor3','a-1','t-1'].map(id=>({materialIds:['donor0','donor1',id]}))])
    assert.equal(use(g,{...c,...patch}).ok,false);
  for(const tweak of [g=>mon(g,'donor0').temporary=true,g=>mon(g,'donor0').rosterType='Legacy',g=>mon(g,'donor0').rental=true,
    g=>mon(g,'donor0').reserved=true,g=>mon(g,'donor0').paintedCopy=true,g=>mon(g,'donor0').teamLocked=true,
    g=>slots(g,'third')[0].pokemonRecordId='donor0',g=>g.state.phaseState[gymId].battlePhase.substep='teamPreview',
    g=>role(g.state,'third','Blackbelt')]){
    const modified=reload(g);tweak(modified);assert.equal(use(modified).ok,false);assert.deepEqual(released(modified),[]);
  }
  const hidden=reload(g);slots(hidden,'aroma').splice(0);
  assert.deepEqual(hex.offer(g,'third'),hex.offer(hidden,'third'));
  assert.deepEqual(root(cast(g)).payload,root(cast(hidden)).payload);
});
test('Species-wide exact protections, private revisions, access expiry and ordered Activity Log undo',()=>{
  const g=fixture();shield(g);extra(g,'third');g.state.players[2].balance=-300;
  const original=reload(g),start=cast(g),d=latest(start);
  assert.deepEqual(released(start),command(g).materialIds);
  assert.ok(use(start,command(g)).duplicate);
  assert.equal(use(start,command(g,{forcedAbility:'Truant'})).ok,false);
  assert.equal(use(start,command(start,{requestId:'again'})).ok,false);
  assert.equal(hex.offer(start,'third'),undefined);
  const forged=reload(start.state);forged.pokemonRecords.find(t=>t.id==='donor0').status='Active';
  assert.ok(require('../roster-commands').snapshotConflict(start,forged));
  const done=ok(settle(start)),s=done.state;
  assert.equal(s.players[2].balance,-300);assert.deepEqual(s.tokenConsumptions,g.state.tokenConsumptions);
  assert.deepEqual(s.moneyLedger||[],g.state.moneyLedger||[]);
  assert.deepEqual(status(done).affectedRosterInstanceIds,['a-2','bench']);
  assert.deepEqual(status(done).excludedRosterInstanceIds,['a-1']);
  assert.equal(s.lingeringStatuses.find(t=>t.id==='shield').status,'consumed');
  assert.equal(s.lingeringStatuses.find(t=>t.type==='class-cursed-mark').targetPokemonId,'a-1');
  assert.deepEqual(slots(done,'aroma').map(t=>t.setSnapshot.ability),['Overgrow','Stall']);
  assert.deepEqual(windows(done).map(t=>t.affectedPokemonRecordId),['a-2']);
  const publicState=privateDrafts.project(s,done,'third-user');
  assert.equal(windows({state:publicState}).length,0);
  assert.deepEqual(privateDrafts.restore(done,publicState,'third-user').state.phaseState,s.phaseState);
  const options=state=>require('../server-team-rules').createValidationContext(state).teambuilderAbilityOptionsForPokemon(mon(done,'a-2'));
  assert.deepEqual(options(s),['Stall']);
  const end=reload(s);end.phase=end.currentPhase=end.phaseState[gymId].currentPhase='battle-results';
  assert.ok(options(end).includes('Overgrow'));assert.ok(!options(end).includes('Stall'));
  let back=undo(done);assert.equal(windows(back).length,0);
  assert.equal(back.state.lingeringStatuses.find(t=>t.id==='shield').status,'active');
  assert.equal(released(back).length,3);
  while(latest(back).id!==d.id)back=undo(back);
  back=undo(back);
  assert.deepEqual(back.state.pokemonRecords,original.state.pokemonRecords);
  assert.deepEqual(back.state.players,original.state.players);
  assert.ok(hex.offer(back,'third'));
});
test('An ineligible copy neither receives Ability Hex nor uses its Substitute',()=>{
  const g=fixture();shield(g);mon(g,'a-1').temporary=true;
  mon(g,'bench').rosterType='Legacy';
  const done=ok(settle(cast(g)));
  assert.deepEqual(status(done).affectedRosterInstanceIds,['a-2']);
  assert.deepEqual(status(done).excludedRosterInstanceIds,[]);
  assert.equal(done.state.lingeringStatuses.find(t=>t.id==='shield').status,'active');
  assert.deepEqual(windows(done).map(t=>t.affectedPokemonRecordId),['a-2']);
  assert.deepEqual(slots(done,'aroma').map(t=>t.setSnapshot.ability),['Overgrow','Stall']);
});
test('A bench-only match and a legal absent species both spend all Releases and the Gym use',()=>{
  for(const speciesName of ['Abra','Meganium']){
    const g=fixture();extra(g,'third');slots(g,'aroma').splice(0);
    const done=ok(settle(cast(g,{speciesName})));
    assert.equal(root(done).resolution,speciesName==='Abra'?'noEffect':'resolved');
    assert.equal(windows(done).length,0);
    assert.equal(hex.offer(done,'third'),undefined);
    assert.equal(released(done).length,3);
  }
});
for(const claim of [false,'replace','abandon'])test('Rescue Shelter '+(claim?'claims the second sacrifice then owner chooses '+claim:'passes all three fixed Releases'),()=>{
  const g=fixture();role(g.state,'aroma','Breeder');extra(g,'third');
  let next=cast(g);
  for(let i=0;i<3;i++){
    const e=next.state.interactionEvents.find(e=>e.status==='open');
    assert.equal(e.payload.pokemonId,'donor'+i);
    const cmd={command:'shelter-response',activityId:e.id,playerId:'aroma',requestId:'pass'+i,expectedVersion:next.version,
      choice:i===1&&claim?'claim':'pass'};
    const send=(g,u)=>require('../roster-commands').execute(g,u,cmd,now);
    assert.equal(send(next,'third-user').status,403);
    next=ok(send(next,'aroma-user'));assert.ok(send(next,'aroma-user').duplicate);
    if(i===1&&claim){
      const pending=next.state.interactionEvents.find(r=>r.id===e.id);
      assert.equal(pending.payload.replacement,true);
      next=ok(require('../roster-commands').execute(next,'third-user',{...cmd,choice:claim,playerId:'third',requestId:'decision',
        expectedVersion:next.version,replacement:{donorId:'one'}},now));
      break;
    }
  }
  assert.equal(hex.offer(next,'third'),undefined);
  if(claim==='abandon'){
    assert.equal(root(next),undefined);assert.equal(mon(next,'donor1').trainerId,'aroma');
    assert.deepEqual(released(next),['donor0','donor2']);
    assert.equal(mon(next,'one').status,'Active');
  }else if(claim==='replace'){
    assert.equal(mon(next,'donor1').rosterType,'Daycare');
    assert.deepEqual(released(next),['donor0','donor2','one']);
    assert.ok(root(next));
  }else{
    assert.equal(released(next).length,3);assert.equal(root(ok(settle(next))).resolution,'resolved');
  }
  while(latest(next))next=undo(next);
  assert.deepEqual(next.state.pokemonRecords,g.state.pokemonRecords);
  assert.ok(hex.offer(next,'third'));
});
test('Guardian Angel may save the Substitute holder before automatic protection or pass',()=>{
  for(const select of [true,false]){
    const g=fixture(),guardian=require('../guardian-angel');shield(g);
    g.state.lingeringStatuses.push(guardian.apply({...g.state,gym:2},{id:'angel',playerId:'aroma'},now).effect);
    const pending=ok(settle(cast(g)));
    assert.deepEqual(root(pending).payload.guardianPending.pokemonIds,['a-1','a-2']);
    const c={playerId:'aroma',activityId:root(pending).id,pokemonIds:select?['a-1']:[],expectedVersion:pending.version,requestId:'protect'};
    const done=ok(require('../guardian-choice').execute(pending,'aroma-user',c,now));
    assert.equal(done.state.lingeringStatuses.find(t=>t.id==='shield').status,select?'active':'consumed');
    assert.equal(guardian.available(done.state,'aroma').length,select?0:1);
  }
});
test('Presence protects one exact copy and Cursed Mark propagates to a different species',()=>{
  const g=fixture(),s=g.state;role(s,'aroma','Ace Trainer');
  Object.assign(s.classStateByPlayerId.aroma,{presenceGymKey:gymId,presence:2});
  s.lingeringStatuses.push({id:'mark',type:'class-cursed-mark',status:'active',series:s.series,gym:2,durationGyms:3,
    sourceEffectId:'earlier',sourcePlayerId:'third',sourceClassInstanceId:s.classStateByPlayerId.third.instanceId,targetPlayerId:'ninja',targetPokemonId:'n-1'});
  const pending=ok(settle(cast(g)));
  const cmd={playerId:'aroma',activityId:root(pending).id,protect:true,pokemonIds:['a-1'],expectedVersion:pending.version,requestId:'protect'};
  const done=ok(require('../class-presence-choice').execute(pending,'aroma-user',cmd,now));
  assert.equal(done.state.classStateByPlayerId.aroma.presence,1);
  assert.deepEqual(windows(done).map(w=>w.affectedPokemonRecordId).sort(),['a-2','n-1']);
  assert.equal(slots(done,'ninja')[0].setSnapshot.ability,'Stall');
});

function respond(g,token){
  g.state.players[0].inventory.push({id:'block',type:'TOKEN',name:token,tokenDefinitionId:token.toLowerCase()});
  const o=cast(g),e=root(o);
  const prompt=(game,id)=>({activityId:e.id,playerId:'ninja',requestId:id,
    promptId:require('../referee-priority').currentInteractionPromptStep(root(game)).id,expectedVersion:game.version});
  const r=ok(require('../referee-response-command').apply(o,{...prompt(o,'block'),inventoryRecordId:'block'},now));
  const p=require('./referee-response-fixture').passAll(r,e.id);
  return ok(require('../referee-response-resolution').apply(p,prompt(p,'answer'),now));
}
test('Immunity keeps the Release cost and use, marks the escaped copy, never refunds an invented Token or permits Quick Change',()=>{
  const g=fixture();extra(g,'third');role(g.state,'aroma','Actor');extra(g,'aroma');
  const done=respond(g,'Immunity');
  assert.equal(root(done).resolution,'negated');
  assert.deepEqual(released(done),command(g).materialIds);
  assert.equal(hex.offer(done,'third'),undefined);
  assert.deepEqual(done.state.players[2].inventory,g.state.players[2].inventory);
  assert.equal(done.state.lingeringStatuses.find(t=>t.type==='class-cursed-mark').targetPokemonId,'bench');
  assert.equal(status(done),undefined);
  assert.deepEqual(act.offers(done,'aroma'),[]);
});
test('Teleport keeps the paid species declaration and returns it in Sabotage',()=>{
  const g=fixture(),done=respond(g,'Teleport');
  assert.equal(done.state.delayedEffects.at(-1).dueAt.substep,'sabotage');
  assert.equal(released(done).length,3);
  const s=done.state;s.gym=4;
  s.phaseState['Kanto:G4']=reload(s.phaseState[gymId]);s.battleTeams['Kanto:G4']=reload(s.battleTeams[gymId]);
  require('../referee-teleport').settle(done,{log:[]},now);
  const returned=s.interactionEvents.find(t=>t.payload.teleportReturn);
  assert.ok(returned);
  const resolved=ok(settle(done,returned.id));
  assert.equal(status(resolved).payload.phaseScope.gym,4);
  assert.equal(released(resolved).length,3);
});
test('Vulture recovery preserves the completed Release and the Curse',()=>{
  const g=fixture();Object.assign(g.state.players[0],{perks:['Vulture'],balance:3000});
  const start=cast(g),vulture=require('../perk-vulture');
  const recovered=ok(vulture.execute(start,'ninja-user',{command:'claim',pokemonId:'donor0',playerId:'ninja',
    activityId:start.state.liveTable.currentPendingEventId,expectedVersion:start.version,requestId:'claim'},now));
  assert.equal(mon(recovered,'donor0').trainerId,'ninja');
  const done=ok(settle(recovered,root(recovered).id));
  assert.equal(root(done).resolution,'resolved');
  assert.equal(released(done).length,2);
});
test('The active Role pays all three Releases, becomes Spent even on negation and shares the native allowance',()=>{
  const g=fixture(),roles=require('../class-actor-roles');role(g.state,'third','Actor');extra(g,'third');
  roles.replace(g.state,'third',hex.abilityId,false,'casting:test');
  assert.equal(undo(cast(g)).state.classStateByPlayerId.third.actorRoles.current.spent,false);
  const done=respond(g,'Immunity');
  assert.equal(done.state.classStateByPlayerId.third.actorRoles.current.spent,true);
  assert.equal(released(done).length,3);
  roles.replace(done.state,'third',hex.abilityId,false,'reacquired');
  assert.equal(hex.offer(done,'third'),undefined);
  assert.equal(done.state.lingeringStatuses.some(t=>t.type==='class-cursed-mark'),false);
});
for(const mode of ['quick','steal'])test('Actor '+mode+' uses the native species resolver with the proper cost and undo',()=>{
  const g=fixture();role(g.state,'ninja','Actor');
  const quick=mode==='quick',materials=quick?extra(g,'ninja'):[];
  let start=cast(g);if(quick)start=ok(settle(start));
  const [offer]=act.offers(start,'ninja');
  assert.equal(offer.mode,mode);
  const cmd={command:'actor-copy',requestId:'perform',expectedVersion:start.version,playerId:'ninja',mode,
    speciesName:'Venonat',forcedAbility:'Slow Start',materialIds:materials,eventId:offer.eventId,followUp:offer.followUps[0]};
  if(quick)assert.equal(use(start,{...cmd,materialIds:[]},'ninja-user').ok,false);
  assert.equal(use(start,cmd,'aroma-user').status,403);
  const copied=ok(use(start,cmd,'ninja-user'));
  assert.ok(use(copied,cmd,'ninja-user').duplicate);
  assert.equal(use(copied,{...cmd,speciesName:'Abra'},'ninja-user').ok,false);
  assert.equal(released(copied).length,quick?6:3);
  assert.equal(root(copied).actorPlayerId,'ninja');
  assert.equal(root(copied).payload.actorCopy.eventId,offer.eventId);
  assert.equal(copied.state.classStateByPlayerId.ninja.spotlight??2,quick?2:1);
  assert.equal(hex.offer(copied,'ninja',true,true),undefined);
  assert.equal(hex.offer(copied,'third',true,true),undefined);
  const done=ok(settle(copied));
  assert.equal(slots(done,'ninja')[0].setSnapshot.ability,'Slow Start');
  assert.equal(slots(done,'aroma')[0].setSnapshot.ability,quick?'Stall':'Overgrow');
  const back=undo(copied);
  assert.equal(released(back).length,3);
  assert.equal(root(back).actorPlayerId,'third');
  assert.equal(back.state.classStateByPlayerId.ninja.spotlight??2,2);
});
test('Sage Intercession precedes responses and Martyrdom absorbs both matching rival copies without consuming Substitute',()=>{
  const g=fixture();role(g.state,'ninja','Sage');
  effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'n-1'},{series:'Kanto',gym:3,makeId:()=>'shield'});
  const start=cast(g,{sanctuaryIds:['ninja']}),e=root(start);
  assert.equal(start.state.players[2].balance,9000);
  assert.ok(require('../class-sage-sabotage').pending(start));
  const blessed=ok(use(start,{command:'sage-intercession',playerId:'ninja',requestId:'grant',expectedVersion:start.version,
    sourceId:e.id,pokemonId:'n-1',reward:''},'ninja-user'));
  let current=ok(settle(blessed));
  assert.equal(current.state.players[0].balance,500);
  for(const w of windows(current)){
    current=ok(use(current,{command:'confirm-revision',playerId:'aroma',buildId:'aroma',gymId,windowId:w.id,
      requestId:w.id,expectedVersion:current.version},'aroma-user'));
  }
  const offered=ok(require('../battle-preparation-commands').reveal(current,{userId:'host'},{command:'reveal-preview',gymId,
    requestId:'go',expectedVersion:current.version},now));
  assert.deepEqual(offered.martyrdomWindow.proposal.rows.map(t=>t.pokemonId),['a-1','a-2']);
  const done=ok(use(offered,{command:'martyrdom',requestId:'take',activate:true,playerId:'ninja',choices:['n-1','n-2'],
    windowId:offered.martyrdomWindow.id,expectedVersion:offered.version},'ninja-user'));
  assert.deepEqual(slots(done,'aroma').map(t=>t.setSnapshot.ability),['Overgrow','Overgrow']);
  assert.deepEqual(slots(done,'ninja').slice(0,2).map(t=>t.setSnapshot.ability),['Stall','Stall']);
  assert.equal(done.state.lingeringStatuses.find(t=>t.id==='shield').status,'active');
  assert.equal(done.state.players[1].balance,-4000);
});
