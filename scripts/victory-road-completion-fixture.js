'use strict';
const assert = require('node:assert/strict');
const ledger = require('../victory-road-ledger');
const runtime = require('../victory-road-runtime');
const commands = require('../victory-road-roll-commands');
const rewards = require('../victory-road-rewards');
let sequence = 0;
const now = () => new Date(Date.UTC(2026, 11, 11, 0, 0, sequence++)).toISOString();
const draw = (pool, id) => {
  const i = pool.findIndex(p => p.id === id);
  assert.ok(i >= 0, `Eligible result ${id}`);
  return (pool.slice(0, i).reduce((n, p) => n + p.weight, 0) + pool[i].weight / 2) / pool.reduce((n, p) => n + p.weight, 0);
};
function command(game, roll, command, extras = {}) {
  return {command, playerId: roll.playerId, rollId: roll.id, expectedVersion: game.version, requestId: `completion-${sequence++}`, ...extras};
}
function commit(game, result) {
  assert.equal(result.ok, true, result.reason || result.error);
  return JSON.parse(JSON.stringify(result.game || {...game, victoryRoad: result.ledger, version: game.version + 1}));
}
function stage(game, playerId, {shiny = false, entitlementId, gate = 'training', slice = 'starter-pack'} = {}) {
  const player = game.state.players.find(p => p.id === playerId), user = player.siteUserId;
  const rank = runtime.qualification(game.state, playerId).placement;
  const values = [draw(runtime.gatePool(rank, game.state), gate), shiny ? .01 : .99];
  const started = ledger.start(game, {playerId, expectedVersion: game.version, requestId: `completion-start-${sequence++}`, ...(entitlementId ? {entitlementId} : {})}, {requireLivePool: true, now: now(), random: () => values.shift()});
  game = commit(game, started);
  let roll = game.victoryRoad.rolls.at(-1);
  game = commit(game, commands.execute(game, user, command(game, roll, 'accept-spin', {spinStage: 'gate'}), now()));
  const pool = require('../victory-road-eligibility').pool(game, roll);
  game = commit(game, ledger.select(game, command(game, roll, 'select'), {eligibility: require('../victory-road-eligibility').forRoll(game, roll), random: () => draw(pool, slice), now: now()}));
  roll = game.victoryRoad.rolls.at(-1);
  game = commit(game, commands.execute(game, user, command(game, roll, 'accept-spin', {spinStage: 'slice'}), now()));
  return game;
}
function claim(game, rollId, {shiny = true, userId} = {}) {
  let roll = game.victoryRoad.rolls.find(r => r.id === rollId);
  const user = userId || game.state.players.find(p => p.id === roll.playerId).siteUserId;
  game = commit(game, rewards.execute(game, user, command(game, roll, 'claim'), now()));
  roll = game.victoryRoad.rolls.find(r => r.id === rollId);
  if (shiny && roll.shinyStatus === 'pending') {
    const pokemon = rewards.shinyCandidates(game.state, roll.playerId)[0];
    game = commit(game, rewards.execute(game, user, command(game, roll, 'choose-shiny', pokemon ? {pokemonId: pokemon.id} : {}), now()));
  }
  return game;
}
module.exports = {stage, claim, command, commit, now};
