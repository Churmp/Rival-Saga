"use strict";
const {test} = require('node:test'), assert = require('node:assert/strict');
const command = require('../arena-trap-owner-commands.js');
const now = '2026-11-16T12:00:00Z';
function fixture() {
  const state = {series:'Kanto',gym:3,players:[{id:'a',siteUserId:'ua',badgePoints:20},{id:'b',siteUserId:'ub',badgePoints:20}],
    phaseState:{'Kanto:G3':{currentPhase:'action'}},pokemonRecords:[{id:'target',trainerId:'b',name:'Gible',status:'Active',rosterType:'Active'}],lingeringStatuses:[],interactionEvents:[]};
  const resolved = require('../arena-trap-authority.js').resolve(state,{actorPlayerId:'a',targetPlayerId:'b',targetPokemonId:'target',sourceEffectId:'root'},now);
  assert.equal(resolved.ok,true,resolved.reason);
  resolved.state.interactionEvents=[{id:'root',status:'resolved',actorPlayerId:'a',payload:{}}];
  return {version:1,state:resolved.state};
}
function input(game,patch={}) { return {command:'arena-trap-choice',requestId:'choice',expectedVersion:game.version,playerId:'b',sourceStatusId:game.state.lingeringStatuses[0].id,kind:'ability',name:'Adaptability',...patch}; }
test('Arena owner choice grants a canonical temporary Ability exactly once and survives reload',()=>{
  const game=fixture(),before=structuredClone(game),request=input(game);
  const result=command.execute(game,'ub',request,now);assert.equal(result.ok,true,result.error);assert.deepEqual(game,before);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].abilityName,'Adaptability');
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].permanent,false);
  assert.equal(saved.state.teambuilder.buildsByPlayerId.b[0].slots[0].ability,'Adaptability');
  assert.equal(command.execute(saved,'ub',request,now).duplicate,true);
  assert.equal(command.execute(saved,'ub',{...request,name:'Levitate'},now).status,409);
  assert.equal(saved.undoFoundation.decisions[0].wholeUse,null);
  assert.equal(require('../referee-resolution-undo.js').reason(saved,saved.undoFoundation.decisions[0]),'');
});
test('Arena owner move choice grants exact-instance access and changes only the selected move slot',()=>{
  const game=fixture();game.state.teambuilder.buildsByPlayerId.b[0].slots[0].moves=['Tackle','Growl','',''];
  const result=command.execute(game,'ub',input(game,{kind:'move',name:'Ice Beam',moveSlotIndex:2}),now);
  assert.equal(result.ok,true,result.error);
  assert.deepEqual(result.game.state.teambuilder.buildsByPlayerId.b[0].slots[0].moves,['Tackle','Growl','Ice Beam','']);
  assert.equal(result.game.state.players[1].moveAccessGrants[0].pokemonRecordId,'target');
});
for(const [label,user,change,mutate] of [
  ['anonymous','',{},()=>{}],['wrong seat','ua',{},()=>{}],['forged catalog','ub',{name:'Made Up'},()=>{}],
  ['banned ability','ub',{name:'Wonder Guard'},()=>{}],['invalid move slot','ub',{kind:'move',name:'Ice Beam',moveSlotIndex:4},()=>{}],
  ['stale version','ub',{expectedVersion:0},()=>{}],['duplicate status','ub',{},g=>g.state.lingeringStatuses.push(structuredClone(g.state.lingeringStatuses[0]))],
  ['duplicate Pokemon','ub',{},g=>g.state.pokemonRecords.push({...g.state.pokemonRecords[0]})],
  ['changed owner','ub',{},g=>g.state.pokemonRecords[0].trainerId='a'],
  ['historical draft','ub',{},g=>g.state.teambuilder.buildsByPlayerId.b[0].gym=2],
  ['missing forced member','ub',{},g=>g.state.teambuilder.buildsByPlayerId.b[0].slots=[]],
  ['locked team','ub',{},g=>g.state.battleTeams['Kanto:G3'].b.locked=true],
  ['expired source','ub',{},g=>g.state.lingeringStatuses[0].status='expired']
]) test(`Arena choice rejects ${label} without mutation`,()=>{
  const game=fixture();mutate(game);const before=structuredClone(game);
  assert.equal(command.execute(game,user,input(game,change),now).ok,false);assert.deepEqual(game,before);
});
test('Arena save guard protects exact membership and server-owned compensation without freezing ordinary set edits',()=>{
  const guard=require('../arena-trap-save-guard.js'),game=fixture();
  const draft=game.state.teambuilder.buildsByPlayerId.b[0];
  assert.equal(guard.draftError(game.state,'b',draft),'');
  const ordinary=structuredClone(game.state);ordinary.teambuilder.buildsByPlayerId.b[0].slots[0].moves=['Tackle'];
  assert.equal(guard.snapshotConflict(game,ordinary),'');
  for(const mutate of [
    s=>s.teambuilder.buildsByPlayerId.b[0].slots.pop(),
    s=>s.teambuilder.buildsByPlayerId.b[0].slots.push({...draft.slots[0]}),
    s=>s.lingeringStatuses[0].payload.compensationStatus='completed',
    s=>s.players[1].moveAccessGrants=[{sourceDefinitionId:'arena-trap',moveNames:['Ice Beam']}],
    s=>s.pokemonRecords[0].effectBuffs=[{sourceDefinitionId:'arena-trap',abilityName:'Adaptability'}]
  ]) {const changed=structuredClone(game.state);mutate(changed);assert.ok(guard.snapshotConflict(game,changed));}
});
test('Arena choice undo restores the pending choice, blocks parent undo until reversed, and cannot replay the grant',()=>{
  const game=fixture(),undo=require('../referee-resolution-undo.js');
  const parent=undo.capture({...structuredClone(game),state:{...structuredClone(game.state),teambuilder:{}}},game,
    {id:'parent-log',playerIds:['a'],linkedEventId:'root'});
  const request=input(game),result=command.execute(game,'ub',request,now);
  assert.equal(result.ok,true,result.error);
  assert.match(undo.reason(result.game,parent),/dependent/);
  const decision=result.game.undoFoundation.decisions[0];
  undo.reverse(result.game,decision,{now,userId:'ub'});
  assert.equal(result.game.state.lingeringStatuses[0].payload.customization.status,'pending');
  assert.equal(result.game.state.pokemonRecords[0].effectBuffs,undefined);
  assert.equal(undo.reason(result.game,parent),'');
  assert.equal(command.execute(result.game,'ub',request,now).duplicate,true);
  assert.equal(result.game.state.pokemonRecords[0].effectBuffs,undefined);
});
test('Arena production team command routes compensation and draft saves repair overflow with causal undo',()=>{
  const game=fixture(),teams=require('../player-team-commands.js'),drafts=require('../player-draft-commands.js');
  assert.equal(teams.execute(game,'ub',input(game),now).ok,true);
  const build=game.state.teambuilder.buildsByPlayerId.b[0];
  for(let i=0;i<6;i++) {
    game.state.pokemonRecords.push({id:`other${i}`,name:'Gible',trainerId:'b',status:'Active',rosterType:'Active'});
    build.slots.push({pokemonRecordId:`other${i}`,selectedBattleSpecies:'Gible',assignedBadgePoints:0});
  }
  require('../token-control-effects.js').refreshForcedTeamRepairState(game.state,'b',{series:'Kanto',gym:3,phase:'action',now});
  assert.equal(game.state.teambuilder.teamRepairByPlayerId.b.requiredRemovalCount,1);
  const repaired=structuredClone(build);repaired.slots.pop();
  const request={command:'save-draft',requestId:'repair',expectedVersion:game.version,playerId:'b',draft:repaired};
  assert.equal(drafts.save(game,'ua',request,now).status,403);
  const invalid=structuredClone(repaired);invalid.slots.shift();
  assert.equal(drafts.save(game,'ub',{...request,draft:invalid},now).status,409);
  const result=drafts.save(game,'ub',request,now);assert.equal(result.ok,true,result.error);
  assert.equal(result.game.state.teambuilder.teamRepairByPlayerId.b,undefined);
  assert.equal(drafts.save(result.game,'ub',request,now).duplicate,true);
  const undo=require('../referee-resolution-undo.js'),decision=result.game.undoFoundation.decisions[0];
  assert.equal(decision.wholeUse,null);assert.equal(undo.reason(result.game,decision),'');
  undo.reverse(result.game,decision,{now});
  assert.equal(result.game.state.teambuilder.teamRepairByPlayerId.b.requiredRemovalCount,1);
});
