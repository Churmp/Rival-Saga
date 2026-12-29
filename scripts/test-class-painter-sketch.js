'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./class-elemental-fixture');
const teams = require('../player-team-commands');
const rules = require('../server-team-rules');

function sketch(state) {
  return rules.createAccess(state).legalMoveOptionsForPokemon(state.pokemonRecords[0], state.players[0])
    .find(move => move.name === 'Sketch');
}

for (const secondary of [false, true]) {
  test('Painter Sketch Access follows Class authority at Team Lock, secondary=' + secondary, () => {
    const game = fixture('Painter', 1, secondary);
    const state = game.state;
    state.teambuilder.buildsByPlayerId.a[0].slots[0].moves = ['Sketch'];
    const command = {command:'submit-team', playerId:'a', gymId:'Kanto:G3', buildId:'draft', requestId:'sketch', expectedVersion:1};
    const lock = game => teams.execute(game, 'alice', command, '2026-12-12T18:00:00Z');
    const before = structuredClone(game);
    assert.equal(sketch(state)?.sourceLabel, 'Sketch Access');
    const result = lock(game);
    assert.equal(result.ok, true, result.error);
    assert.deepEqual(game, before);
    const saved = JSON.parse(JSON.stringify(result.game));
    assert.deepEqual(saved.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.moves, ['Sketch']);
    assert.doesNotMatch(JSON.stringify(require('../player-delivery').project(saved, 'host')), /Sketch/);
    assert.equal(lock(saved).duplicate, true);
    const source = require('../class-ability-source').forClass(state, 'a', 'Painter');
    state.lingeringStatuses.push({id:'cold', type:'cold-wave-suppression', status:'active', series:'Kanto', gym:3,
      targetPlayerId:'a', payload:{suppressedSystem:'class', suppressedClassInstanceId:source.instanceId}});
    assert.equal(sketch(state), undefined);
    assert.equal(lock(game).ok, false);
    state.lingeringStatuses.pop();
    assert.equal(sketch(state)?.sourceLabel, 'Sketch Access');
    if (secondary) state.modifierInstances[0].status = 'expired';
    else state.players[0].trainerClass = 'Sage';
    assert.equal(sketch(state), undefined);
    assert.equal(lock(game).ok, false);
    state.pokemonRecords[0].name = 'Smeargle';
    assert.ok(sketch(state), 'natural Sketch survives loss of Painter');
  });
}

test('Sketch Training is keyed to the exact carrier, Painter tenure and next Gym, including Series rollover',()=>{
  const training=require('../class-sketch-training'),boundary=require('../referee-boundary-undo');
  const game=fixture('Painter'),s=game.state,p=s.pokemonRecords[0],id='a';
  const source=s.classStateByPlayerId.a;
  source.classLock={status:'expired'};
  s.seriesOrder=['Kanto','Kalos'];s.gym=9;
  source.sketchTraining={'Kanto:G9':{playerId:id,pokemonId:p.id,series:'Kanto',gym:9,earned:true}};
  const opts=()=>rules.createAccess(s).legalMoveOptionsForPokemon(p,s.players[0],{pokemonRecord:p,partySlotIndex:0});
  const bonus=()=>opts().filter(move=>move.sourceLabel==='Sketch Training');
  assert.equal(bonus().length,0);
  s.series='Kalos';s.gym=1;const key='Kalos:G1';
  s.phaseState[key]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  const moves=bonus().slice(0,2).map(m=>m.name);assert.equal(moves.length,2);
  const slot={pokemonRecordId:p.id,moves:[moves[0]]};
  assert.deepEqual(rules.accessIssues(s,id,{slots:[slot]}),[]);
  slot.moves=moves;assert.ok(rules.accessIssues(s,id,{slots:[slot]}).some(issue=>issue.message.includes('one otherwise-unavailable')));
  const sibling={...p,id:'other-copy'};
  assert.ok(!rules.createAccess(s).legalMoveOptionsForPokemon(sibling,s.players[0],{pokemonRecord:sibling}).some(m=>m.sourceLabel==='Sketch Training'));
  const lost=structuredClone(s);const replace=name=>require('../class-change').replace(lost,id,name,{sourceEventId:'test',phase:'battle',now:'2026-12-13'});
  replace('Sage');replace('Painter');
  assert.equal(lost.classStateByPlayerId.a.sketchTraining,undefined);
  assert.ok(!rules.createAccess(lost).legalMoveOptionsForPokemon(p,lost.players[0]).some(m=>m.sourceLabel==='Sketch Training'));
  s.currentPhase='shop';s.phaseState[key]={currentPhase:'shop',flowState:'shopping'};
  const before=structuredClone(game),patch={};
  s.phaseState[key].flowState='endGym';training.expire(game,before.state,patch,'now');
  assert.equal(s.classStateByPlayerId.a.sketchTraining,undefined);assert.equal(bonus().length,0);
  const d=boundary.capture(before,game,{id:'end',type:'gameflow-advance'},patch);assert.ok(d);
  assert.equal(boundary.reason(game,d),'');boundary.reverse(game,d,'later');assert.equal(bonus().length>0,true);
});

for(const secondary of [false,true])test('Sketch nomination rechecks final sets and host undo reopens the private choice, secondary='+secondary,()=>{
  const training=require('../class-sketch-training'),undo=require('../undo-commands');
  const g=fixture('Painter',1,secondary),s=g.state,key='Kanto:G3',id='a',now='2026-12-12T18:00:00Z';
  const pokemonId=s.pokemonRecords[0].id,slot=s.teambuilder.buildsByPlayerId.a[0].slots[0];
  slot.moves=['Sketch'];
  const choice={command:'sketch-training',playerId:id,gymId:key,pokemonId,requestId:'choose',expectedVersion:g.version};
  const row=game=>require('../effect-delivery').project(game,'alice').byPlayer.find(p=>p.playerId===id).rows.find(r=>r.key==='class:painter.sketch-training');
  g.members.push({userId:'watch',role:'spectator'});
  assert.equal(row(g).status,'ready');
  assert.deepEqual(Object.keys(row(g)).sort(),['key','reason','status']);
  for(const user of ['watch','host']){
    assert.equal(teams.execute(g,user,choice,now).status,403);
    assert.deepEqual(require('../effect-delivery').project(g,user).byPlayer,[]);
  }
  const chosen=teams.execute(g,'alice',choice,now);assert.ok(chosen.ok,chosen.error);
  assert.equal(row(chosen.game).status,'passive');
  assert.ok(teams.execute(JSON.parse(JSON.stringify(chosen.game)),'alice',choice,now).duplicate);
  const lockedCommand={command:'submit-team',playerId:id,gymId:key,buildId:'draft',requestId:'lock',expectedVersion:chosen.game.version};
  const edited=structuredClone(chosen.game);edited.state.teambuilder.buildsByPlayerId.a[0].slots[0].moves=[];
  assert.match(teams.execute(edited,'alice',lockedCommand,now).error,/Sketch carrier/);
  const locked=teams.execute(chosen.game,'alice',lockedCommand,now);assert.ok(locked.ok,locked.error);
  const finalized=structuredClone(locked.game.state);finalized.battleTeams[key].a.lockedSlots[0].setSnapshot.moves=[];
  const omitted=training.settle(finalized,finalized);assert.equal(omitted[0].after,null);
  const d=locked.game.undoFoundation.decisions.find(row=>row.type==='undoSketchTraining');
  const reversed=undo.execute(locked.game,'host',{command:'undo',requestId:'undo',decisionId:d.id,expectedVersion:locked.game.version},now);
  assert.ok(reversed.ok,reversed.error);assert.ok(training.correctable(reversed.game,id));
  const draft=reversed.game.state.teambuilder.buildsByPlayerId.a[0].slots[0];
  draft.pokemonRecordId='unlocked';
  assert.equal(row(reversed.game).status,'ready');
  assert.equal(teams.execute(reversed.game,'alice',{...choice,pokemonId:'unlocked',requestId:'wrong',expectedVersion:reversed.game.version},now).status,409);
  for(const user of ['watch','host']){
    const view=require('../private-gameplay-delivery').project(reversed.game,user);
    assert.deepEqual(view.sketchTrainingCorrections,[]);
    assert.deepEqual(view.effectStatus.byPlayer,[]);
  }
  const corrected=teams.execute(reversed.game,'alice',{...choice,requestId:'reselect',expectedVersion:reversed.game.version},now);
  assert.ok(corrected.ok,corrected.error);
  const forged=structuredClone(corrected.game.state);
  require('../class-ability-source').forClass(forged,id,'Painter').record.sketchTraining[key].earned=true;
  assert.ok(training.snapshotConflict(corrected.game,forged));
});

test('Open Roster can choose its Sketch carrier at its delayed first Team Lock',()=>{
  const f=require('./format-team-test-fixture'),game=f.preview(),s=game.state,id='b',now='2026-12-12T18:00:00Z';
  Object.assign(s.players.find(p=>p.id===id),{trainerClass:'Painter',trainerClassInstanceId:'paint-b'});
  s.classStateByPlayerId={b:{instanceId:'paint-b',className:'Painter',classLock:{status:'expired'}}};
  s.teambuilder.buildsByPlayerId.b[0].slots[0].moves=['Sketch'];
  const rows=require('../effect-delivery').project(game,id).byPlayer.find(p=>p.playerId===id).rows;
  assert.equal(rows.find(r=>r.key==='class:painter.sketch-training').status,'ready');
  assert.equal(rows.find(r=>r.key==='class:painter.sketch-training').formatChoiceId,s.liveTable.currentPendingEventId);
  const blocked=structuredClone(game);
  blocked.state.interactionEvents[0].sourceType='other';
  assert.equal(require('../effect-delivery').project(blocked,id).byPlayer.find(p=>p.playerId===id).rows
    .find(r=>r.key==='class:painter.sketch-training').status,'waiting');
  const choice=teams.execute(game,id,f.command(game,id,'sketch-training',{pokemonId:'b0'}),now);
  assert.ok(choice.ok,choice.error);
  const lost=structuredClone(choice.game);require('../class-change').replace(lost.state,id,'Sage',{sourceEventId:'change',phase:'battle',now});
  assert.equal(lost.state.classStateByPlayerId.b.sketchTraining,undefined);
  const altered=structuredClone(choice.game);altered.state.teambuilder.buildsByPlayerId.b[0].slots[0].moves=[];
  assert.match(teams.execute(altered,id,f.command(altered,id,'format-party'),now).error,/Sketch carrier/);
  const locked=teams.execute(choice.game,id,f.command(choice.game,id,'format-party'),now);
  assert.ok(locked.ok,locked.error);
});
