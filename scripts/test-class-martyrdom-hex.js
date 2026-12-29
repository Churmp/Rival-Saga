'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./martyrdom-fixture');
const commands=require('../player-team-commands');
const privateDrafts=require('../private-draft-snapshots');
const preview=require('../battle-preparation-commands');
const now='2026-12-21T05:02:00.000Z',gymId='Kanto:G3';
const reload=g=>JSON.parse(JSON.stringify(g));
const windows=g=>g.state.phaseState[gymId].battlePhase.revisionWindows;
const slots=(g,id)=>g.state.battleTeams[gymId][id].lockedSlots;
const draft=(g,id)=>g.state.teambuilder.buildsByPlayerId[id][0].slots[0];
const reveal=g=>preview.reveal(g,{userId:'host'},{command:'reveal-preview',gymId,requestId:'go-'+g.version,expectedVersion:g.version},now);
const command=g=>({command:'martyrdom',playerId:'ninja',requestId:'absorb',choices:['n-1'],activate:true,
  windowId:g.martyrdomWindow.id,expectedVersion:g.version});

for(const ability of require('../class-ability-hex').abilities)test('Cleansing '+ability+' restores the confirmed set and revises only the two affected slots',()=>{
  const original=reload(fixture.hex(ability));
  assert.equal(draft(original,'aroma').ability,ability);
  const start=reveal(original);assert.ok(start.ok,start.error);
  const g=reload(start.game),cmd=command(g);
  assert.equal(commands.execute(g,'aroma-user',cmd,now).status,403);
  assert.equal(commands.execute(g,'ninja-user',{...cmd,choices:['']},now).ok,false);
  const result=commands.execute(g,'ninja-user',cmd,now);assert.ok(result.ok,result.error);
  const saved=reload(result.game),s=saved.state;
  assert.ok(commands.execute(saved,'ninja-user',cmd,now).duplicate);
  assert.equal(s.lingeringStatuses.find(t=>t.id==='shield').status,'active');
  assert.deepEqual(s.players.map(p=>p.balance),[1500,-2000,10000]);
  for(const [id,expected] of [['aroma','Overgrow'],['ninja',ability]]){
    assert.equal(slots(saved,id)[0].setSnapshot.ability,expected);
    assert.equal(draft(saved,id).ability,expected);
    assert.deepEqual(slots(saved,id).slice(1),slots(g,id).slice(1));
  }
  assert.deepEqual(s.pokemonRecords,g.state.pokemonRecords);
  const open=windows(saved).filter(w=>w.status==='open');
  assert.deepEqual(open.map(w=>w.affectedPokemonRecordId).sort(),['a-1','n-1']);
  assert.equal(reveal(saved).ok,false);
  const d=saved.undoFoundation.decisions.at(-1);
  const corrected=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:saved.version},now);
  assert.ok(corrected.ok,corrected.error||corrected.reason);
  for(const field of ['battleTeams','teambuilder','lingeringStatuses','players'])assert.deepEqual(corrected.game.state[field],g.state[field]);
  assert.deepEqual(windows(corrected.game),windows(g));
  let current=saved;
  for(const w of open){
    const playerId=w.affectedPlayerId;
    const accepted=commands.execute(current,playerId+'-user',{command:'confirm-revision',playerId,buildId:playerId,windowId:w.id,
      requestId:'confirm-'+playerId,gymId,expectedVersion:current.version},now);
    assert.ok(accepted.ok,accepted.error);
    current=reload(accepted.game);
  }
  const done=reveal(current);assert.ok(done.ok,done.error);
  assert.equal(done.game.state.phaseState[gymId].battlePhase.substep,'teamPreview');
  assert.equal(slots(done.game,'aroma')[0].setSnapshot.ability,'Overgrow');
  assert.equal(slots(done.game,'ninja')[0].setSnapshot.ability,ability);
});
test('Only a unique locked Sage slot can absorb Ability Hex. No legal slot still allows paid removal',()=>{
  const g=fixture.hex(),s=g.state,team=s.battleTeams[gymId].ninja;
  const targets=()=>require('../class-martyrdom').plan(g,'ninja')[0].targets.map(t=>t.id);
  team.locked=false;
  assert.deepEqual(targets(),[]);
  team.locked=true;
  team.lockedSlots.push({...team.lockedSlots[0]});
  assert.deepEqual(targets(),['n-2','n-3']);
  team.lockedSlots.pop();
  for(const p of s.pokemonRecords.filter(p=>p.trainerId==='ninja'))p.rental=true;
  const tx=require('../class-martyrdom-transaction');
  const w=tx.open(g,{gymId,requestId:'start'},'host',now).game;
  assert.deepEqual(targets(),[]);
  const r=commands.execute(w,'ninja-user',{...command(w),choices:['']},now);
  assert.ok(r.ok,r.error);
  assert.equal(slots(r.game,'aroma')[0].setSnapshot.ability,'Overgrow');
  assert.equal(slots(r.game,'ninja')[0].setSnapshot.ability,'Compound Eyes');
  assert.equal(r.game.state.players[1].balance,-2000);
});
test('The original Ability is private, immutable, and required before settlement',()=>{
  const g=fixture.hex();
  const projected=user=>({state:privateDrafts.project(g.state,g,user)});
  assert.deepEqual(windows(projected('ninja-user')),[]);
  const edited=projected('aroma-user');
  windows(edited)[0].scopeBaseline.abilityHex.locked='Wonder Guard';
  assert.equal(privateDrafts.restore(g,edited.state,'aroma-user').ok,false);
  const broken=reload(g);
  delete windows(broken)[0].scopeBaseline.abilityHex;
  const opened=reveal(broken).game,before=reload(opened);
  const denied=commands.execute(opened,'ninja-user',command(opened),now);
  assert.match(denied.error,/original Ability Hex/);
  assert.deepEqual(reload(opened),before);
});
