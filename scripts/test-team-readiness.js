'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execute}=require('../player-team-commands');
const readiness=require('../team-readiness');
const gymId='Hoenn:G1';
const now='2026-12-26T20:00:00Z';
function fixture(){
  const players=['host','guest'].map(id=>({id,siteUserId:id,name:id,badgePoints:0}));
  return {id:'ready',version:1,members:[{role:'owner',userId:'host'},{role:'player',userId:'guest'}],
    state:{series:'Hoenn',gym:1,players,interactionEvents:[],log:[],lingeringStatuses:[],transactions:[],
      pokemonRecords:players.map(p=>({name:'Gible',trainerId:p.id,id:p.id+'-mon',status:'Active',rosterType:'Active'})),
      phaseState:{[gymId]:{currentPhase:'battle',battlePhase:{substep:'teamPreparation'}}}}};
}
function run(game,command,user='host',playerId=user){
  return execute(game,user,{command,playerId,gymId,expectedVersion:game.version,
    buildId:game.state.teambuilder?.activeBuildByPlayerId?.[playerId],
    requestId:[command,user,game.version].join('-')},now);
}
function accepted(...args){
  const result=run(...args);
  assert.equal(result.ok,true,result.error);
  return result.game;
}
test('only the host builds rivals, valid drafts survive and empty sets cannot confirm',()=>{
  const game=fixture();
  for(const cmd of ['build-rivals','ready-all','prepare-sabotage','build-missing'])
    assert.equal(run(game,cmd,'guest').status,403);
  const rivals=accepted(game,'build-rivals');
  assert.deepEqual(Object.keys(rivals.state.teambuilder.buildsByPlayerId),['guest']);
  const all=accepted(rivals,'build-missing');
  assert.deepEqual(all.state.teambuilder.buildsByPlayerId.guest,rivals.state.teambuilder.buildsByPlayerId.guest);
  assert.equal(run(all,'ready-team','guest','host').status,403);
  all.state.teambuilder.buildsByPlayerId.host[0].slots[0].moves=[];
  assert.equal(run(all,'ready-team').ok,false);
  assert.deepEqual(accepted(all,'ready-all').state.teamReadiness.playerIds,['guest']);
});
test('Late Registration rejects a short or unplayable pool before another Trainer confirms',()=>{
  const game=fixture(),s=game.state;
  s.modifierInstances=['late-registration','all-out-offense'].map(modifierId=>({modifierId,gymKey:gymId,status:'active'}));
  s.players[0].badgePoints=40;
  const slots=[];
  s.teambuilder={activeBuildByPlayerId:{host:'pool'},buildsByPlayerId:{
    host:[{id:'pool',playerId:'host',series:s.series,gym:s.gym,slots}]
  }};
  for(let i=0;i<8;i++){
    const id='eevee-'+i;
    s.pokemonRecords.push({id,name:'Eevee',trainerId:'host',status:'Active',rosterType:'Active'});
    slots.push({pokemonRecordId:id,ability:'Run Away',moves:i<5?['Tackle','Quick Attack']:['Tackle'],assignedBadgePoints:2});
  }
  const eighth=slots.pop();
  assert.match(run(game,'ready-team').error,/exactly eight/);
  slots.push(eighth);
  assert.match(run(game,'ready-team').error,/legal final six/);
  assert.equal(game.teamConfirmations,undefined);
  slots[5].moves.push('Quick Attack');
  const waiting=accepted(game,'ready-team');
  assert.deepEqual(waiting.state.teamReadiness.playerIds,['host']);
  assert.equal(waiting.serverLockedTeams,undefined);
});
test('Ready uses the same slot Perk costs as Team Lock and leaves the editable Badge draft intact',()=>{
  const game=accepted(fixture(),'build-missing'),s=game.state;
  s.players[0].perks=['Wildcard'];
  const build=s.teambuilder.buildsByPlayerId.host[0];
  Object.assign(s.pokemonRecords[0],{name:'Pikachu',currentSpecies:'Pikachu'});
  build.slots[0]={pokemonRecordId:'host-mon',ability:'Static',moves:['Thunder Shock'],assignedBadgePoints:2};
  assert.match(run(game,'ready-team').error,/Badge Points/);
  require('../perk-battle-choices').record(s,'host',{perkId:'wildcard',pokemonIds:[],slotIndex:0},'slot');
  const waiting=accepted(game,'ready-team');
  assert.equal(waiting.state.teambuilder.buildsByPlayerId.host[0].slots[0].assignedBadgePoints,2);
  const locked=accepted(waiting,'ready-team','guest');
  assert.equal(locked.state.battleTeams[gymId].host.lockedSlots[0].assignedBadgePoints,0);
});
test('Flex Slot approval depends on the linked set and leaves unrelated alternate teammates editable',()=>{
  const game=accepted(fixture(),'build-missing'),s=game.state;
  s.players[0].perks=['Flex Slot'];
  const [build]=s.teambuilder.buildsByPlayerId.host;
  const mon=build.slots[0];
  build.slots=[{},{},{},{},mon];
  build.flexSlot={pokemonRecordId:mon.pokemonRecordId,alternateBuildId:'linked'};
  s.teambuilder.buildsByPlayerId.host.push({...build,id:'linked',flexSlot:undefined,slots:[{...mon,moves:['Sand Attack']},{}]});
  const waiting=accepted(game,'ready-team');
  const alternate=waiting.state.teambuilder.buildsByPlayerId.host[1];
  alternate.slots[1].nature='Bold';
  readiness.reconcile(waiting);assert.deepEqual(waiting.state.teamReadiness.playerIds,['host']);
  alternate.slots[0].nature='Adamant';
  readiness.reconcile(waiting);assert.deepEqual(waiting.state.teamReadiness.playerIds,[]);
});
test('Adaptable activation or undo clears only the affected Ready approval',()=>{
  const game=accepted(fixture(),'build-missing');
  game.state.players[0].perks=['Adaptable'];
  game.state.openingFlow={gymKey:gymId,stage:'complete',modifierLoad:3};
  const waiting=accepted(game,'ready-team');
  const choices=require('../perk-battle-choices');
  choices.record(waiting.state,'guest',{perkId:'showboat',pokemonIds:['guest-mon']},'rival');
  readiness.reconcile(waiting);
  assert.deepEqual(waiting.state.teamReadiness.playerIds,['host']);
  const pick={perkId:'adaptable',pokemonIds:['host-mon']};
  choices.record(waiting.state,'host',pick,'bonus');
  readiness.reconcile(waiting);
  assert.deepEqual(waiting.state.teamReadiness.playerIds,[]);
  const again=accepted(waiting,'ready-team');
  choices.remove(again.state,{key:gymId,perkId:'adaptable',playerId:'host'});
  readiness.reconcile(again);
  assert.deepEqual(again.state.teamReadiness.playerIds,[]);
});
test('ready is revocable, edits clear readiness and final confirmation locks together',()=>{
  const built=accepted(fixture(),'build-missing');
  const first=accepted(built,'ready-team');
  assert.deepEqual(first.state.teamReadiness.playerIds,['host']);
  assert.equal(first.serverLockedTeams,undefined);
  assert.deepEqual(accepted(first,'unready-team').state.teamReadiness.playerIds,[]);
  const edited=structuredClone(first);
  edited.state.teambuilder.buildsByPlayerId.host[0].slots[0].nature='Jolly';
  readiness.reconcile(edited);
  assert.deepEqual(edited.state.teamReadiness.playerIds,[]);
  const final=accepted(first,'ready-team','guest');
  assert.deepEqual(final.serverLockedTeams[gymId],['host','guest']);
  assert.equal(final.state.phaseState[gymId].battlePhase.substep,'sabotage');
  assert.equal(final.teamConfirmations,undefined);
  assert.equal(final.version,first.version+1);
  assert.ok(readiness.snapshotConflict(first,final.state));
});
test('legacy lock can be completed once, impossible shortcut leaves the lobby unchanged',()=>{
  const g=fixture();
  g.state.phaseState[gymId].battlePhase.substep='teamSubmissionLock';
  const done=accepted(g,'prepare-sabotage');
  assert.equal(done.state.phaseState[gymId].flowState,'sabotage');
  assert.equal(execute(done,'host',{command:'prepare-sabotage',gymId,playerId:'host',
    expectedVersion:1,requestId:'prepare-sabotage-host-1'},now).duplicate,true);
  g.state.pokemonRecords.pop();
  const before=structuredClone(g);
  assert.match(run(g,'prepare-sabotage').error,/guest/);
  assert.deepEqual(g,before);
});

test('simultaneous Ready clicks cross only other seats’ personal confirmations in the same Gym',()=>{
  const built=accepted(fixture(),'build-missing');
  const first=accepted(built,'ready-team');
  const guest={command:'ready-team',gymId,playerId:'guest',requestId:'guest-ready',
    buildId:built.state.teambuilder.activeBuildByPlayerId.guest,expectedVersion:built.version};
  const confirm=g=>execute(g,'guest',guest,now);
  const result=confirm(JSON.parse(JSON.stringify(first)));
  assert.equal(result.ok,true,result.error);
  assert.deepEqual(result.game.serverLockedTeams[gymId],['host','guest']);
  assert.equal(result.game.version,built.version+2);
  assert.equal(confirm(result.game).duplicate,true);
  assert.equal(execute(first,'host',guest,now).status,403);
  assert.equal(execute(first,'host',{...guest,command:'unready-team',playerId:'host'},now).status,409);
  assert.equal(execute(first,'guest',{...guest,buildId:'stale'},now).status,409);
  for(const change of [
    g=>g.version++,
    g=>g.playerTeamReceipts.pop(),
    g=>delete g.playerTeamReceipts.at(-1).readyChange,
    g=>g.playerTeamReceipts.at(-1).readyChange.gymId='Hoenn:G2',
    g=>g.playerTeamReceipts.at(-1).readyChange.playerId='guest',
    g=>g.playerTeamReceipts.at(-1).userId='guest'
  ]){
    const stale=structuredClone(first);
    change(stale);
    assert.equal(confirm(stale).status,409);
  }
  const withdrawn=accepted(first,'unready-team');
  assert.deepEqual(confirm(withdrawn).game.state.teamReadiness.playerIds,['guest']);
  assert.equal(execute(first,'host',{...guest,command:'ready-all'},now).status,409);
  assert.equal(execute(first,'guest',{...guest,expectedVersion:1},now).status,409);
});
