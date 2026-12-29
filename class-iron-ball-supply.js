'use strict';

const {isDeepStrictEqual} = require('node:util');
const {phaseFor} = require('./provisional-declaration-runtime');
const {forAbility} = require('./class-ability-source');
const {grant} = require('./token-inventory-grant');
const sourceType = 'class-iron-ball-supply';

function receipts(state) {
  return Object.entries(state?.phaseState || {}).flatMap(([gym, phase]) =>
    phase?.ironBallSupply ? [[gym, phase.ironBallSupply]] : []);
}

function inventory(state) {
  return (state?.players || []).flatMap(player => (player.inventory || [])
    .filter(item => item.sourceType === sourceType)
    .map(item => [item.id, player.id, item])).sort(([a], [b]) => a.localeCompare(b));
}

function conflict(previous, submitted) {
  if (!isDeepStrictEqual(Object.fromEntries(receipts(previous)), Object.fromEntries(receipts(submitted))) ||
      !isDeepStrictEqual(inventory(previous), inventory(submitted)))
    return 'Iron Ball Supply requires server resolution at Battle entry.';
}

function enter(previous, incoming, now) {
  if (!previous || previous.series !== incoming.series || previous.gym !== incoming.gym ||
      phaseFor(previous) !== 'action' || phaseFor(incoming) !== 'battle') return incoming;
  const gym = incoming.series + ':G' + incoming.gym;
  if (previous.phaseState?.[gym]?.ironBallSupply) return incoming;
  const recipients = new Map();
  for (const player of previous.players || []) {
    const source = forAbility(previous, player.id, 'mechanic.iron-ball-supply');
    if (source) recipients.set(player.id, source);
  }
  if (!recipients.size) return incoming;
  const next = {...incoming, players:incoming.players.map(player => recipients.has(player.id)
    ? {...player, inventory:[...(player.inventory || [])]} : player),
    phaseState:{...incoming.phaseState}, log:[...(incoming.log || [])]};
  const awards = [];
  for (const [playerId, source] of recipients) {
    const sourceId = JSON.stringify([sourceType, gym, playerId]);
    const token = grant(next, {playerId, catalogId:'iron-ball-curse', sourceId, sourceType, inventoryId:sourceId}, now);
    token.sourceClassInstanceId = source.instanceId;
    awards.push(playerId);
    next.log.unshift({id:sourceId, type:sourceType, category:'class', action:'battle', playerId,
      series:next.series, gym:next.gym, phase:'battle', timestamp:now, item:'Iron Ball Supply: gained 1 Iron Ball Curse.'});
  }
  next.phaseState[gym] = {...next.phaseState[gym], ironBallSupply:awards};
  return next;
}

module.exports = {conflict, enter};
