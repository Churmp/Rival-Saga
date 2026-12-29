'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,gymId,now}=require('./team-reveal-fixture');
const commands=require('../perk-commands'),teams=require('../player-team-commands'),prep=require('../battle-preparation-commands');
const edits=require('../perk-party-edits'),privacy=require('../private-draft-snapshots');
const cmd=(g,command,playerId='a',extra={})=>({command,playerId,gymId,expectedVersion:g.version,requestId:command+g.version,...extra});
const send=(g,c,user='a')=>commands.execute(g,user,c,now);
function ok(r){assert.ok(r.ok,r.error);return JSON.parse(JSON.stringify(r.game));}
function setup(){
  const g=fixture();
  g.state.players[0].perks=['Instant Fusion','Pit Stop'];
  g.state.pokemonRecords.push({id:'donor',trainerId:'a',name:'Pikachu',status:'Active',rosterType:'Active'});
  g.state.battleSchedules={[gymId]:{generatedBattles:[{id:'one',player1Id:'a',player2Id:'b',status:'Not Started'}]}};
  return g;
}
const fuse=g=>cmd(g,'instant-fusion','a',{hostId:'a1',donorId:'donor',assignmentId:'legacy-perk:a:instant-fusion'});
const lock=(g,id)=>teams.execute(g,id,cmd(g,'submit-team',id,{buildId:'draft-'+id}),now);
function preview(g){
  for(const id of ['a','b'])g=ok(lock(g,id));
  return ok(prep.reveal(g,{userId:'host'},cmd(g,'reveal-preview'),now));
}
const pit=(g,extra={})=>cmd(g,'pit-stop','a',{pokemonId:'a1',slotIndex:0,setIndex:0,moves:['Sand Attack'],battleId:'one',...extra});
const party=g=>g.state.battleTeams[gymId].a;
test('Instant Fusion spends and consumes atomically, stays private until blind Preview and expires by Host identity',()=>{
  let g=setup();
  g.state.modifierInstances=[{modifierId:'hidden-information',id:'hidden',status:'active',gymKey:gymId}];
  const c=fuse(g),before=structuredClone(g);
  assert.equal(send(g,c,'b').status,403);
  for(const donorId of ['b1','a1','a2'])assert.equal(send(g,{...c,donorId}).ok,false);
  const result=send(g,c);
  assert.deepEqual(g,before);
  g=ok(result);
  assert.ok(send(g,c).duplicate);
  assert.equal(send(g,fuse(g)).ok,false);
  assert.equal(g.state.players[0].balance,5000);
  assert.equal(g.state.perkSystem.assignments[0].status,'consumed');
  assert.ok(g.state.pokemonRecords.at(-1).unrecoverable);
  assert.ok(g.state.pokemonRecords[0].effectBuffs[0].moveNames.includes('Thunder Shock'));
  assert.ok(!edits.project(g,['b']).partyEdits);
  const projected=JSON.parse(JSON.stringify(privacy.project({state:g.state},g,'b').state));
  assert.doesNotMatch(JSON.stringify(projected.pokemonRecords),/fusionHistory|Instant Fusion|Thunder Shock|unrecoverable/i);
  assert.deepEqual(projected.pokemonRecords,before.state.pokemonRecords);
  const restored=privacy.restore(g,projected,'b');
  assert.ok(restored.ok,restored.error);
  assert.equal(restored.state.pokemonRecords.at(-1).unrecoverable,true);
  const draft=g.state.teambuilder.buildsByPlayerId.a[0],first=draft.slots.shift();
  assert.match(lock(g,'a').error,/Host/);
  first.moves=['Thunder Shock'];
  draft.slots.unshift(first);
  g=preview(g);
  assert.deepEqual(edits.project(g,[]).partyEdits.fusions,[{playerId:'a',host:'Gible',donor:'Pikachu',private:false}]);
  assert.doesNotMatch(JSON.stringify(privacy.project({state:g.state},g,'b').state.battleTeams),/Thunder Shock/);
  party(g).lockedSlots.shift();
  g.state.phaseState[gymId]={currentPhase:'shop',flowState:'endGym'};
  const patch=require('../referee-lifecycle').settle(g.state,now);
  assert.ok(patch.arena.length);
  for(const p of [g.state.pokemonRecords[0],g.state.pokemonRecords.at(-1)]){
    assert.equal(p.status,'Removed');
    assert.ok(p.unrecoverable);
    assert.equal(require('../victory-road-full-recovery').restorable(g.state,p,'a'),false);
  }
  assert.ok(!g.state.players[0].pokemonIds.includes('a1'));
  const forged=structuredClone(g.state);
  forged.pokemonRecords[0].unrecoverable=false;
  assert.match(require('../perk-save-guard').snapshotConflict(g,forged),/cannot be recovered/);
  assert.equal(require('../referee-lifecycle').settle(g.state,now).arena.length,0);
});
test('Pit Stop edits only Moves and provenance on one submitted set, validates timing and freezes disclosure snapshots',()=>{
  let g=setup();
  assert.equal(send(g,pit(g)).ok,false);
  g=preview(g);
  const slot=party(g).lockedSlots[0];
  slot.previewSheet={moves:['Tackle']};
  const before=structuredClone(slot);
  assert.equal(send(g,pit(g),'b').status,403);
  for(const moves of [[],['Tackle'],['Tackle','Tackle'],['Impossible Move'],['Earthquake','Thunderbolt']])
    assert.equal(send(g,pit(g,{moves})).ok,false);
  const c=pit(g,{nature:'Timid',ability:'Levitate'});
  const result=send(g,c);
  assert.deepEqual(slot,before);
  g=ok(result);
  const after=party(g).lockedSlots[0];
  assert.deepEqual(after.setSnapshot.moves,['Sand Attack']);
  assert.equal(after.setSnapshot.moveProvenance[0].moveName,'Sand Attack');
  before.setSnapshot.moves=after.setSnapshot.moves;
  before.setSnapshot.moveProvenance=after.setSnapshot.moveProvenance;
  assert.deepEqual(after,before);
  assert.ok(send(g,c).duplicate);
  assert.equal(send(g,pit(g,{moves:['Tackle']})).ok,false);
  assert.doesNotMatch(JSON.stringify(privacy.project({state:g.state},g,'b').state.battleTeams[gymId].a),/Sand Attack/);
});
test('Pit Stop retains earlier Threat Assessment evidence, works before the draw and rejects changed retries',()=>{
  let g=setup();
  g.state.players[1].perks=['Threat Assessment'];
  delete g.state.battleSchedules;
  g=preview(g);
  const reports=require('../perk-team-reveals');
  const choice=reports.targets(g,'b')[0];
  g=ok(send(g,cmd(g,'threat-assessment','b',choice),'b'));
  const before=reports.project(g,[]).teamReveals.disclosures;
  assert.deepEqual(before[0].report.set.moves,['Tackle']);
  const c=pit(g,{battleId:'before-schedule',moves:['Sand Attack','Tackle']});
  assert.equal(send(g,{...c,expectedVersion:g.version-1}).ok,false);
  g=ok(send(g,c));
  assert.deepEqual(party(g).lockedSlots[0].setSnapshot.moves,['Sand Attack','Tackle']);
  assert.deepEqual(reports.project(g,[]).teamReveals.disclosures,before);
  assert.equal(send(g,{...c,moves:['Sand Attack']}).ok,false);
  assert.equal(g.state.log[0].undoable,false);
});
test('Instant Fusion rejects previously fused records, stale choices and changes after Team Lock',()=>{
  let g=setup();
  const c=fuse(g);
  assert.equal(send(g,{...c,expectedVersion:0}).ok,false);
  g.state.pokemonRecords[0].fusionHistory={role:'host',partnerId:'old'};
  assert.equal(send(g,c).ok,false);
  delete g.state.pokemonRecords[0].fusionHistory;
  g=ok(lock(g,'a'));
  assert.equal(send(g,fuse(g)).ok,false);
  assert.equal(g.state.pokemonRecords.at(-1).status,'Active');
});
test('Pit Stop respects started battles, prior results and alternate sets between matches',()=>{
  let g=preview(setup());
  const schedule=g.state.battleSchedules[gymId].generatedBattles;
  schedule[0].status='In Progress';
  assert.equal(send(g,pit(g)).ok,false);
  schedule[0].battleRecordId='result';
  schedule[0].status='Completed';
  g.state.battleRecords=[{id:'result',moves:['Tackle']}];
  g.state.phaseState[gymId].battlePhase.substep='rivalBattles';
  schedule.push({id:'two',player1Id:'a',player2Id:'b',status:'Not Started'});
  const slot=party(g).lockedSlots[0];
  slot.adaptiveLoadout=true;
  slot.adaptiveSets=[structuredClone(slot.setSnapshot),structuredClone(slot.setSnapshot)];
  g=ok(send(g,pit(g,{setIndex:1,battleId:'two'})));
  const saved=party(g).lockedSlots[0];
  assert.deepEqual(saved.setSnapshot.moves,['Tackle']);
  assert.deepEqual(saved.adaptiveSets.map(s=>s.moves),[['Tackle'],['Sand Attack']]);
  assert.deepEqual(g.state.battleRecords,[{id:'result',moves:['Tackle']}]);
});
