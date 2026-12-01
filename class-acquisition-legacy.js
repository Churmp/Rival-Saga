"use strict";
const roster = require("./legacy-roster.js");
const series = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];
function capacity(state) {
  const index = (state.seriesOrder || series).indexOf(state.series);
  if (index < 0) throw Error("Unknown Series Battle Box capacity.");
  return 8 + 3 * index;
}
function committed(game, pokemon) {
  if (pokemon.reserved || pokemon.teamLocked || pokemon.breederStatus?.status || pokemon.dragonDenStatus?.status || pokemon.silphCoStatus?.status) return true;
  function references(value) {
    if (typeof value === "string") return value === pokemon.id;
    if (!value || typeof value !== "object") return false;
    if (value.series && value.gym && (value.series !== game.state.series || Number(value.gym) !== Number(game.state.gym))) return false;
    return value.pokemonRecordId === pokemon.id || value.rosterInstanceId === pokemon.id || Object.values(value).some(references);
  }
  return [game.state.teambuilder, game.state.battleTeams, game.serverLockedTeams].some(references);
}
function rebuild(game, playerId, ids) {
  if (!Array.isArray(ids) || ids.some(id => typeof id !== "string") || new Set(ids).size !== ids.length) throw Error("Choose unique exact Legacy Pokémon.");
  const records = game.state.pokemonRecords || [];
  const owned = records.filter(p => p.trainerId === playerId && ["inactive", "battle-box"].includes(roster.pool(p)));
  if (owned.some(p => !p.id || records.filter(row => row.id === p.id).length !== 1)) throw Error("Legacy Pokémon identities are ambiguous.");
  const eligible = owned.filter(p => !committed(game, p));
  const fixed = owned.filter(p => committed(game, p) && roster.pool(p) === "battle-box");
  const size = capacity(game.state);
  if (fixed.length || ids.length !== Math.min(size, eligible.length) || ids.some(id => !eligible.some(p => p.id === id))) {
    throw Error("Fill the Battle Box from eligible owned Legacy Pokémon; committed Battle Box members require recovery first.");
  }
  const selected = new Set(ids);
  for (const pokemon of eligible) pokemon.legacyPool = selected.has(pokemon.id) ? "battle-box" : "inactive";
  require("./team-rule-context.js").syncOwnershipLists(game.state, playerId);
  return { capacity: size, pokemonIds: [...ids] };
}
function archivePool(game, playerId, location) {
  const records = game.state.pokemonRecords || [];
  const owned = records.filter(p => p.trainerId === playerId && roster.pool(p) === location);
  if (owned.some(p => !p.id || records.filter(other => other.id === p.id).length !== 1)) {
    throw Error("Legacy Pokémon identities are ambiguous; recover these records before transferring them.");
  }
  return owned.filter(p => !committed(game, p));
}
function exactSelection(pool, ids) {
  if (!Array.isArray(ids) || ids.some(id => typeof id !== "string") || new Set(ids).size !== ids.length
    || ids.some(id => !pool.some(p => p.id === id))) throw Error("Choose unique eligible owned Pokémon from the required pool.");
  return ids.map(id => pool.find(p => p.id === id));
}
function archiveIntoBox(game, playerId, incomingIds, outgoingIds) {
  const incomingPool = archivePool(game, playerId, "inactive"), outgoingPool = archivePool(game, playerId, "battle-box");
  const box = roster.records(game.state, playerId, "battle-box"), max = capacity(game.state);
  if (box.length > max) throw Error("Repair the over-capacity Battle Box before resolving Family Archive.");
  const empty = max - box.length;
  const count = Math.min(3, incomingPool.length, empty + outgoingPool.length);
  const incoming = exactSelection(incomingPool, incomingIds), outgoing = exactSelection(outgoingPool, outgoingIds);
  if (incoming.length !== count || outgoing.length !== Math.max(0, count - empty)) throw Error("Fill empty Battle Box slots first, then swap only the Pokémon needed for the legal transfers.");
  for (const p of incoming) p.legacyPool = "battle-box";
  for (const p of outgoing) p.legacyPool = "inactive";
  require("./team-rule-context.js").syncOwnershipLists(game.state, playerId);
  return { incomingIds: [...incomingIds], outgoingIds: [...outgoingIds], unusedTransfers: 3 - count };
}
function archiveIntoRoster(game, playerId, ids) {
  const eligible = archivePool(game, playerId, "battle-box");
  const selected = exactSelection(eligible, ids);
  if (selected.length !== Math.min(3, eligible.length)) throw Error("Choose three eligible Battle Box Pokémon, or all remaining eligible Pokémon when fewer than three remain.");
  for (const pokemon of selected) {
    pokemon.rosterType = "Active"; pokemon.status = "Active"; pokemon.rosterStatus = "active";
    delete pokemon.legacyPool;
  }
  require("./team-rule-context.js").syncOwnershipLists(game.state, playerId);
  return { pokemonIds: [...ids], unusedTransfers: 3 - selected.length };
}
// Shared display metadata keeps all Legacy pickers in Player Sheet order without delivering sets.
const display = p => Object.fromEntries(['id','name','nickname','rosterType','kills','deaths','wins','losses','mvps','mvpCount','level'].filter(k=>p[k]!==undefined).map(k=>[k,p[k]]));
function archiveChoices(game, playerId, stage) {
  const incoming=archivePool(game,playerId,'inactive'),box=archivePool(game,playerId,'battle-box');
  const empty=capacity(game.state)-roster.records(game.state,playerId,'battle-box').length;
  if(empty<0)throw Error('Repair the over-capacity Battle Box before resolving Family Archive.');
  const count=stage==='box-to-roster'?Math.min(3,box.length):Math.min(3,incoming.length,empty+box.length);
  // Only display metadata; never deliver sets, custom access, or locked-team contents.
  return {stage:stage||'legacy-to-box',count,outgoingCount:stage==='box-to-roster'?0:Math.max(0,count-empty),
    incoming:(stage==='box-to-roster'?box:incoming).map(display),outgoing:stage==='box-to-roster'?[]:box.map(display)};
}
function rebuildChoices(game,playerId){
 const all=(game.state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&['inactive','battle-box'].includes(roster.pool(p)));
 if(all.some(p=>!p.id||(game.state.pokemonRecords||[]).filter(q=>q.id===p.id).length!==1))throw Error('Legacy Pokémon identities are ambiguous.');
 if(all.some(p=>committed(game,p)&&roster.pool(p)==='battle-box'))return {stage:'rebuild',blocked:true,count:0,outgoingCount:0,incoming:[],outgoing:[]};
 const eligible=all.filter(p=>!committed(game,p));
 return {stage:'rebuild',count:Math.min(capacity(game.state),eligible.length),outgoingCount:0,outgoing:[],incoming:eligible.map(display)};
}
module.exports = { capacity, rebuild, archiveIntoBox, archiveIntoRoster, archiveChoices, rebuildChoices };
