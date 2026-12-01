
const assert=require('node:assert/strict'),test=require('node:test');
const guard=require('../rebrand-save-guard'),authority=require('../referee-legacy-authority');
test('legacy Class wheel snapshots cannot create, replace or delete saved rolls',()=>{
 const game={state:{players:[{id:'a',inventory:[]}],wheelSessions:[{id:'old',wheelId:'trainerClassWheel',playerId:'a',targetPlayerId:'b',rolls:[{id:'one',result:'Sage'}]}]}};
 assert.equal(guard.snapshotConflict(game,structuredClone(game.state)),'');
 for(const change of [s=>s.wheelSessions[0].rolls.push({id:'two',result:'Ranger'}),s=>s.wheelSessions=[],s=>s.wheelSessions.push({...s.wheelSessions[0],id:'forged'})]){
  const incoming=structuredClone(game.state);change(incoming);assert.match(guard.snapshotConflict(game,incoming),/Legacy Class/);
 }
 const incoming=structuredClone(game.state);incoming.wheelSessions[0].visualRotation=123;assert.equal(guard.snapshotConflict(game,incoming),'');
});
test('legacy Reroll cannot consume inventory through a shared snapshot',()=>{
 const game={state:{players:[{id:'a',inventory:[{id:'token',name:'Reroll',canonicalId:'reroll-token'}]}]}};
 const incoming=structuredClone(game.state);incoming.players[0].inventory=[];
 assert.match(authority.snapshotConflict(game,incoming),/server commands/);
});
