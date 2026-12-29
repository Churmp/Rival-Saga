'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const windowCommands = require('../class-window-commands');
const replacement = require('../class-partner-replacement');
const commands = require('../player-team-commands');
const now = '2026-12-14T18:00:00Z';
function fixture() {
  const game = require('./class-elemental-fixture')('Youngster',2);
  game.state.phaseState = {};
  game.state.currentPhase = 'start';
  game.state.classStateByPlayerId.a.partnerPokemonId = 'old';
  return game;
}
const open = g => windowCommands.gymEntry(g,{...g.state,currentPhase:'action'},now);
test('Partner opens only at Action entry for an exact departed Partner with eligible owned candidates',()=>{
  const g=fixture();
  assert.equal(windowCommands.gymEntry(g,{...g.state,currentPhase:'start'},now).interactionEvents.length,0);
  g.state.classStateByPlayerId.a.partnerPokemonId='mon1';
  assert.equal(open(g).interactionEvents.length,0);
  g.state.classStateByPlayerId.a.partnerPokemonId='gone';
  g.state.pokemonRecords[0].rental=true;
  g.state.rosterLoans=[{pokemonId:'mon1',status:'active'}];
  assert.equal(open(g).interactionEvents.length,0);
  assert.equal(open(g).classStateByPlayerId.a.departedPartnerPokemonId,'gone');
  g.state.rosterLoans=[];
  const s=open(g);
  assert.equal(s.interactionEvents.length,1);
  assert.equal(replacement.stage(s,now),s);
  assert.deepEqual(replacement.view({...g,state:s},'a').options.map(p=>p.id),['mon1']);
  assert.equal(g.state.classStateByPlayerId.a.partnerPokemonId,'gone');
  assert.equal(replacement.view({...g,state:s},'rival'),null);
});
test('Only the owner can mark the pending exact record, once, across reloads',()=>{
  const g=fixture();g.state=open(g);
  const c={command:'replace-partner',playerId:'a',pokemonId:'mon1',eventId:g.state.liveTable.currentPendingEventId,requestId:'one',expectedVersion:g.version};
  const run=(game,user,cmd)=>commands.execute(game,user,cmd,now);
  assert.equal(run(g,'host',c).status,403);
  assert.equal(run(g,'alice',{...c,expectedVersion:0}).status,409);
  assert.equal(run(g,'alice',{...c,pokemonId:'other'}).status,409);
  const result=run(JSON.parse(JSON.stringify(g)),'alice',c);assert.ok(result.ok,result.error);
  assert.equal(result.game.state.classStateByPlayerId.a.partnerPokemonId,'mon1');
  assert.equal(result.game.state.pokemonRecords.length,2);
  assert.equal(run(result.game,'alice',c).duplicate,true);
  assert.equal(run(result.game,'alice',{...c,pokemonId:'mon0'}).status,409);
  assert.ok(windowCommands.snapshotConflict(g,result.game.state));
  assert.ok(windowCommands.snapshotConflict(g,{...g.state,currentPhase:'battle'}));
});
