'use strict';

const assert = require('node:assert/strict');
const priority = require('../referee-priority');
const {passAll} = require('./referee-response-fixture');

// Exercise the real response, delay receipt, and due-Gym opener.
module.exports = function returnFromTeleport(game, defender) {
  const event = game.state.interactionEvents[0];
  const player = game.state.players.find(row => row.id === defender);
  const tokenId = 'teleport-' + game.version;
  player.inventory.push({id:tokenId,name:'Teleport',type:'TOKEN',tokenDefinitionId:'teleport'});
  const declared = require('../referee-response-command').apply(game,{
    activityId:event.id,promptId:'event:'+event.id,playerId:defender,inventoryRecordId:tokenId,
    expectedVersion:game.version,requestId:'play-'+tokenId
  });
  assert.ok(declared.ok,declared.error);
  const ready = passAll(declared.game);
  const step = priority.currentInteractionPromptStep(ready.state.interactionEvents[0]);
  const delayed = require('../referee-response-resolution').apply(ready,{
    activityId:event.id,promptId:step.id,playerId:defender,expectedVersion:ready.version,requestId:'resolve-'+tokenId
  });
  assert.ok(delayed.ok,delayed.error);
  const next = delayed.game, state = next.state;
  const due = state.delayedEffects.find(row=>row.status==='pending').dueAt;
  const phase=state.phaseState[state.series+':G'+state.gym]||state.phaseState[state.series+'-G'+state.gym];
  state.gym=due.gym;
  state.currentPhase=state.phase=due.phase;
  state.phaseState[state.series+':G'+due.gym]={...structuredClone(phase),currentPhase:due.phase};
  require('../referee-teleport').settle(next,{log:[]},'return-'+tokenId);
  assert.ok(state.interactionEvents[0].payload.teleportReturn);
  return next;
};
