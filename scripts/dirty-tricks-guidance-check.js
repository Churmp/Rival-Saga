'use strict';
const assert=require('node:assert/strict');
const {project}=require('../effect-delivery');

// Run against the source's real declaration fixture, including its eligibility
// rules. Only the review destination belongs in the owner row.
module.exports=function check(game,ability,id='a'){
  const owner=game.state.players.find(p=>p.id===id).siteUserId;
  const before=structuredClone(game);
  const compact=project(game,owner);
  const full=require('../private-gameplay-delivery').project(game,owner).effectStatus;
  assert.deepEqual(game,before);
  const rows=compact.byPlayer.find(p=>p.playerId===id).rows;
  const row=rows.find(r=>r.key==='class:rival.dirty-tricks');
  assert.deepEqual(row,full.byPlayer.find(p=>p.playerId===id).rows.find(r=>r.key===row.key));
  assert.deepEqual(row.modifierSources,['class:'+ability],JSON.stringify([row,rows.find(r=>r.key==='class:'+ability)]));
  assert.equal(row.status,'ready');
  assert.deepEqual(Object.keys(row).sort(),['key','modifierSources','reason','status']);
  assert.ok(!project(game,'host').byPlayer.some(p=>p.playerId===id));
  const rival=before.state.doubleMajor.byPlayerId[id];
  rival.infamy.current=1;
  const low=project(before,owner).byPlayer.find(p=>p.playerId===id).rows.find(r=>r.key===row.key);
  assert.equal(low.modifierSources,undefined);
  assert.equal(low.status,'waiting');
};
