'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const offering=require('../class-badge-offering');
const teams=require('../player-team-commands');
const forms=require('../team-form-rules');
const drafts=require('../private-draft-snapshots');
const gymId='Kanto:G1';
const request={command:'badge-offering',playerId:'a',buildId:'draft',gymId,slotIndex:1,pokemonId:'one',expectedVersion:1,requestId:'offer'};
function fixture(){
  const player={id:'a',siteUserId:'alice',trainerClass:'Dragon Tamer',trainerClassInstanceId:'dt',badgePoints:1};
  const build={id:'draft',playerId:'a',series:'Kanto',gym:1,slots:[{}, {pokemonRecordId:'one',moves:['Tackle'],ability:'Sand Veil'}]};
  return {version:1,members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'}],state:{
    series:'Kanto',gym:1,players:[player],log:[],interactionEvents:[],lingeringStatuses:[],transactions:[],
    classStateByPlayerId:{a:{instanceId:'dt',className:'Dragon Tamer'}},
    phaseState:{[gymId]:{currentPhase:'battle',battlePhase:{substep:'teamPreparation'}}},
    pokemonRecords:[{id:'one',trainerId:'a',name:'Gible',status:'Active',rosterType:'Active'}],
    teambuilder:{activeBuildByPlayerId:{a:'draft'},buildsByPlayerId:{a:[build]}}
  }};
}
const send=(g,c={},user='alice')=>teams.execute(g,user,{...request,...c},'2026-12-20T10:00:00Z');
const undo=(g,user='host')=>require('../undo-commands').execute(g,user,{command:'undo',expectedVersion:g.version,
  decisionId:g.undoFoundation.decisions[0].id,requestId:'reverse'},'2026-12-20T10:01:00Z');
test('Spend one ordinary Badge once, reload, retry and reverse through the Activity Log',()=>{
  const g=fixture();g.state.players[0].badgePoints=4;
  assert.equal(send(g,{},'host').status,403);
  assert.equal(send(g,{bonusTiers:9}).status,400);
  const result=send(g);assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(g.state.players[0].badgePoints,4);
  assert.equal(saved.state.players[0].badgePoints,3);
  const forged=structuredClone(saved.state);
  forged.players[0].badgePoints=4;
  assert.match(teams.snapshotConflict(saved,forged),/Badge totals/);
  assert.equal(teams.snapshotConflict(saved,structuredClone(saved.state)),'');
  assert.equal(forms.badgeOffering(saved.state,'a').bonusTiers,3);
  assert.ok(send(saved).duplicate);
  assert.equal(send(saved,{slotIndex:2}).status,409);
  assert.equal(send(saved,{requestId:'again',expectedVersion:2}).status,409);
  assert.equal(undo(saved,'alice').ok,false);
  const corrected=undo(saved);assert.ok(corrected.ok,corrected.error);
  assert.equal(corrected.game.state.players[0].badgePoints,4);
  assert.equal(forms.badgeOffering(corrected.game.state,'a'),undefined);
  saved.state.players[0].badgePoints++;
  assert.equal(undo(saved).ok,false);
});
test('Four Badges support Flygon with two ordinary points left assigned and one spare',()=>{
  const g=fixture(),s=g.state;
  s.players[0].badgePoints=4;
  s.pokemonRecords[0].name='Flygon';
  Object.assign(s.teambuilder.buildsByPlayerId.a[0].slots[1],{assignedBadgePoints:5,ability:'Levitate',moves:['Earthquake']});
  const lock={command:'submit-team',playerId:'a',buildId:'draft',gymId,requestId:'lock',expectedVersion:1};
  assert.equal(teams.execute(g,'alice',lock,'2026-12-20T09:00:00Z').ok,false);
  const result=send(g);assert.ok(result.ok,result.error);
  const locked=teams.execute(result.game,'alice',{...lock,expectedVersion:2},'2026-12-20T10:02:00Z');
  assert.ok(locked.ok,locked.error);
  const state=locked.game.state;
  assert.equal(state.players[0].badgePoints,3);
  assert.equal(state.battleTeams[gymId].a.lockedSlots[1].assignedBadgePoints,2);
  assert.equal(undo(locked.game).ok,false);
});
test('Actor spends the copied Role once and host undo restores it with the Badge',()=>{
  const g=fixture(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Actor';
  require('../class-actor-roles').replace(s,'a','dragon-tamer.badge-offering',false,'casting:test');
  const result=send(g);assert.ok(result.ok,result.error);
  assert.equal(result.game.state.classStateByPlayerId.a.actorRoles.current.spent,true);
  const corrected=undo(result.game);assert.ok(corrected.ok,corrected.error);
  assert.equal(corrected.game.state.classStateByPlayerId.a.actorRoles.current.spent,false);
  assert.equal(corrected.game.state.players[0].badgePoints,1);
});
test('Secret Badge and temporary Badge Grant cannot be consumed',()=>{
  const g=fixture();g.state.players[0].perks=['Secret Badge'];
  g.modifierEffectLedger={instances:[{modifierId:'badge-grant',gymKey:gymId,status:'active',grants:[{playerId:'a',amount:1}]}]};
  assert.match(send(g).error,/ordinary/);
  g.state.players[0].badgePoints=2;
  assert.equal(send(g).game.state.players[0].badgePoints,1);
});
test('Only a current Dragon in the active party can be offered during Team Building',()=>{
  const {state:s}=fixture();
  assert.equal(offering.declaration(s,request).instanceId,'dt');
  for(const change of [{slotIndex:0},{slotIndex:6},{pokemonId:'other'},{buildId:'other'},{gymId:'Kanto:G2'}])
    assert.throws(()=>offering.declaration(s,{...request,...change}));
  const slot=s.teambuilder.buildsByPlayerId.a[0].slots[1];
  slot.selectedBattleSpecies='Dragonite';
  assert.throws(()=>offering.declaration(s,request));
  delete slot.selectedBattleSpecies;
  s.pokemonRecords[0].name='Pikachu';
  assert.throws(()=>offering.declaration(s,request));
  s.pokemonRecords[0].name='Gible';
  s.battleTeams={[gymId]:{a:{locked:true}}};
  assert.throws(()=>offering.declaration(s,request));
});
test('A chosen slot stays private, keeps its position and cannot be forged in a shared save',()=>{
  const g=fixture(),s=g.state;
  s.badgeOfferings={[JSON.stringify(['Kanto',1,'a'])]:{playerId:'a',slotIndex:1,bonusTiers:3}};
  assert.equal(forms.badgeOffering(drafts.project(s,g,'alice'),'a').slotIndex,1);
  assert.equal(forms.badgeOffering(drafts.project(s,g,'host'),'a'),undefined);
  assert.match(teams.snapshotConflict(g,{...s,badgeOfferings:{}}),/Badge Offering/);
  const choices=require('../perk-battle-choices');
  assert.ok(choices.slotChosen(s,'a'));
  const result=teams.execute(g,'alice',{command:'submit-team',playerId:'a',buildId:'draft',gymId,
    expectedVersion:1,requestId:'lock'},'2026-12-20T12:00:00Z');
  assert.ok(result.ok,result.error);
  const slots=result.game.state.battleTeams[gymId].a.lockedSlots;
  assert.equal(slots[1].pokemonRecordId,'one');
  s.gym++;
  assert.equal(choices.slotChosen(s,'a'),false);
});
test('The boost follows the position, only supports Dragons and expires with this Gym',()=>{
  const {state:s}=fixture();
  s.badgeOfferings={[JSON.stringify(['Kanto',1,'a'])]:{playerId:'a',slotIndex:1,bonusTiers:3}};
  s.pokemonRecords.push({id:'two',name:'Dratini',trainerId:'a'},{id:'three',name:'Pikachu',trainerId:'a'});
  const bonus=(pokemonRecordId,slotIndex=1)=>forms.partySlotRules(s,'a',{pokemonRecordId,slotIndex},
    {effectBuffs:[]}).effectBuffs.find(b=>b.sourceName==='Badge Offering')?.amount||0;
  assert.equal(bonus('one'),3);
  assert.equal(bonus('two'),3);
  assert.equal(bonus('one',0),0);
  assert.equal(bonus('three'),0);
  s.gym++;
  assert.equal(bonus('one'),0);
});
