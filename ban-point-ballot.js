'use strict';

const pointsByPlacement = Object.freeze([5, 7, 9, 11, 13]);
function pointAllowance(placement) {
  if (!Number.isInteger(placement) || placement < 1 || placement > 5) {
    throw Error('A verified Series placement from 1 to 5 is required.');
  }
  return pointsByPlacement[placement - 1];
}

// Calculation only: the authoritative caller must supply the eligible ranked
// pool, lock submissions, and persist this result before applying any Bans.
// Eligibility and whether zero-vote entries enter this pool are source rules.
function resolveCutoff(totals, { count = 11, draw = require('node:crypto').randomInt } = {}) {
  if (!Number.isInteger(count) || count < 0 || !Array.isArray(totals)
    || totals.some(row => !row || typeof row.speciesKey !== 'string' || !row.speciesKey
      || !Number.isSafeInteger(row.points) || row.points < 0)
    || new Set(totals.map(row => row.speciesKey)).size !== totals.length) {
    throw Error('Invalid canonical ballot totals.');
  }
  const ranked = totals.map(row => ({ speciesKey: row.speciesKey, points: row.points }))
    .sort((a, b) => b.points - a.points || a.speciesKey.localeCompare(b.speciesKey));
  const slots = Math.min(count, ranked.length);
  if (!slots) return { selected: [], cutoffTie: null };
  const cutoff = ranked[slots - 1].points;
  const above = ranked.filter(row => row.points > cutoff);
  const tied = ranked.filter(row => row.points === cutoff);
  const needed = slots - above.length;
  if (tied.length === needed) return { selected: [...above, ...tied], cutoffTie: null };
  const pool = [...tied], selected = [];
  for (let i = 0; i < needed; i++) {
    const index = draw(pool.length);
    if (!Number.isInteger(index) || index < 0 || index >= pool.length) throw Error('Invalid cutoff draw.');
    selected.push(pool.splice(index, 1)[0]);
  }
  return { selected: [...above, ...selected], cutoffTie: {
    points: cutoff, candidates: tied.map(row => row.speciesKey),
    slots: needed, selected: selected.map(row => row.speciesKey)
  } };
}

function allocationsFor(allocations,participant,eligibleSpecies){
  if (!Array.isArray(allocations) || allocations.length > participant.allowance
    || allocations.some(row => !row || Object.keys(row).some(k => !['speciesKey', 'points'].includes(k))
      || !Number.isSafeInteger(row.points) || row.points <= 0
      || !eligibleSpecies.some(p => p.speciesKey === row.speciesKey))
    || new Set(allocations.map(row => row.speciesKey)).size !== allocations.length
    || allocations.reduce((sum,row)=>sum+row.points,0)>participant.allowance)throw Error('Assign whole positive points within your allowance to eligible species, or submit an empty ballot.');
  return allocations.map(({speciesKey,points})=>({speciesKey,points})).sort((a,b)=>a.speciesKey.localeCompare(b.speciesKey));
}
module.exports = { pointAllowance, resolveCutoff, allocationsFor };
