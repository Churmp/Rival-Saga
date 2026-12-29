'use strict';
const equal = require('node:util').isDeepStrictEqual;
function hidden(buff, game, owned) {
  if (buff?.sourceType !== 'class-school-of-fish' || owned.has(buff.sourcePlayerId)
    || buff.series !== game.state.series || Number(buff.gym) !== Number(game.state.gym)) return false;
  return !require('./gameplay-visibility').publicSlots(game, `${buff.series}:G${Number(buff.gym)}`, buff.sourcePlayerId)
    .some(slot => slot.pokemonRecordId === buff.pokemonRecordId);
}
function restore(previous, incoming, game, owned) {
  const secret = (previous || []).filter(b => hidden(b, game, owned));
  if (!secret.length) return { ok: true, buffs: incoming };
  const supplied = incoming || [];
  if (secret.some(b => supplied.some(next => next.id === b.id && !equal(next, b)))) return { ok: false };
  const result = supplied.filter(b => !secret.some(row => row.id === b.id));
  for (const b of secret) result.splice(Math.min(previous.indexOf(b), result.length), 0, structuredClone(b));
  return { ok: true, buffs: result };
}
module.exports = { hidden, restore };
