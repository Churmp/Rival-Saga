'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./flame-open-roster-fixture'),teams=require('../player-team-commands');
for(const secondary of [false,true])for(const count of [0,2,3])test(`Open Roster Flame Act ${secondary}/${count}: delayed award, private receipt, reload, retry and no repeat on Free Agent`,()=>{
 const g=F.fixture(count,secondary),before=structuredClone(g),c=F.command(g,'b','format-party');
 const guidance=game=>{
   const owner=require('../effect-delivery').project(game,'b');
   const row=owner.byPlayer.find(p=>p.playerId==='b').rows.find(r=>r.key==='class:firebreather.flame-act');
   assert.equal(row.status,'passive');
   assert.doesNotMatch(JSON.stringify(require('../effect-delivery').project(game,'host')),/Open Roster delays|Team Lock awarded|No Fire or Fighting/);
   return row.reason;
 };
 assert.match(guidance(g),/Open Roster delays/);
 assert.equal(g.state.players[1].inventory.length,0);assert.equal(g.state.battleTeams['Kanto:G2'].b?.locked||false,false);
 assert.equal(teams.execute(g,'host',c,F.now).status,403);
 const r=teams.execute(g,'b',c,F.now);assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(r.game)),expected=count===3?3:count?1:0;
 assert.match(guidance(saved),expected?new RegExp('awarded '+expected+' Flame Orb Curse'):/No Fire or Fighting/);
 assert.equal(saved.state.players[1].inventory.length,expected);assert.equal(saved.state.phaseState['Kanto:G2'].battlePhase.substep,'teamPreview');
 assert.equal(saved.playerTeamReceipts.filter(r=>r.type==='flame-act'&&r.playerId==='b').length,1);
 assert.equal(teams.execute(saved,'b',c,F.now).duplicate,true);
 const keep=teams.execute(saved,'b',F.command(saved,'b','format-keep-party'),F.now);assert.equal(keep.ok,true,keep.error);assert.equal(keep.game.state.players[1].inventory.length,expected);
 assert.equal(keep.game.state.phaseState['Kanto:G2'].battlePhase.substep,'teamPreview');
 assert.equal(keep.game.formatTeamLedger['Kanto:G2'].stage,'completed');
 assert.equal(guidance(keep.game),guidance(saved));
 assert.doesNotMatch(JSON.stringify(require('../player-delivery').project(saved,'host')),/classSourceKind/);
});
test('Delayed award obeys suppression and invalid Party validation',()=>{
 for(const mode of ['suppressed','invalid']){
  const g=F.fixture();if(mode==='suppressed')g.state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:2,targetPlayerId:'b',payload:{suppressedSystem:'class'}});
  else g.state.teambuilder.buildsByPlayerId.b[0].slots[0].moves=['not a move'];
  const before=structuredClone(g),r=teams.execute(g,'b',F.command(g,'b','format-party'),F.now);assert.deepEqual(g,before);
  if(mode==='suppressed'){assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].inventory.length,0);}else assert.equal(r.ok,false);
 }
});
test('A downstream preview failure does not leak awarded Tokens or receipts into input',t=>{
 const g=F.fixture(),before=structuredClone(g);
 t.mock.method(require('../team-preview-modifiers'),'captureScouting',()=>{throw Error('Preview fault after delayed award');});
 const r=teams.execute(g,'b',F.command(g,'b','format-party'),F.now);assert.equal(r.ok,false);assert.match(r.error,/Preview fault/);assert.deepEqual(g,before);
});
