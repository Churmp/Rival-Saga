"use strict";
// Compact inverse for automatic Class grants. No unrelated inventory/history snapshots retained.
const equal = require("node:util").isDeepStrictEqual;
function additions(before = [], after = []) {
  if (equal(before, after)) return [];
  const oldIds = new Set(before.map(row => row.id));
  if (new Set(after.map(row => row.id)).size !== after.length || after.some(row => !row.id)
      || before.some(row => !equal(after.find(next => next.id === row.id), row))) {
    throw Error("Automatic Class acquisition must preserve existing resource records.");
  }
  return structuredClone(after.filter(row => !oldIds.has(row.id)));
}
function capture(before, after, playerId) {
  const old = before.players.find(p => p.id === playerId), next = after.players.find(p => p.id === playerId);
  const fields = {};
  const changedPokemon=[];
  for(const pokemon of before.pokemonRecords||[]){
    const replacement=(after.pokemonRecords||[]).find(p=>p.id===pokemon.id);
    if(equal(pokemon,replacement))continue;
    if(!require('./class-bound-pokemon').belongs(pokemon,playerId,old.trainerClassInstanceId)
      ||!replacement||!equal(replacement,{...pokemon,status:'Removed',rosterType:'Removed',classLease:{...pokemon.classLease,status:'expired',expiredAt:replacement.classLease?.expiredAt}}))throw Error('Class replacement changed an unrelated Pokémon.');
    changedPokemon.push({before:structuredClone(pokemon),after:structuredClone(replacement)});
  }
  const removedInventory=[];
  for(const owner of before.players)for(const [index,item] of (owner.inventory||[]).entries()){
    if((after.players.find(p=>p.id===owner.id)?.inventory||[]).some(i=>i.id===item.id))continue;
    if(item.classLease?.playerId!==playerId||item.classLease?.instanceId!==old.trainerClassInstanceId)throw Error('Class replacement removed an unrelated inventory record.');
    removedInventory.push({playerId:owner.id,index,item:structuredClone(item)});
  }
  for (const key of ["balance", "badgePoints"]) if (!equal(old[key], next[key])) fields[key] = { before: old[key], after: next[key] };
  const changedIds=new Set(changedPokemon.map(c=>c.before.id));
  return { playerId, fields, removedInventory, changedPokemon, inventory: additions((old.inventory||[]).filter(i=>!removedInventory.some(r=>r.item.id===i.id)), next.inventory),
    pokemon: additions((before.pokemonRecords||[]).filter(p=>!changedIds.has(p.id)),(after.pokemonRecords||[]).filter(p=>!changedIds.has(p.id))), ledger: additions(before.moneyLedger, after.moneyLedger) };
}
function reason(state, patch) {
  if (!patch) return "";
  const player = state.players.find(p => p.id === patch.playerId);
  if (!player) return "The Class recipient is missing.";
  for(const change of patch.changedPokemon||[]){
    const matches=(state.pokemonRecords||[]).filter(p=>p.id===change.after.id);
    if(matches.length!==1||!equal(matches[0],change.after)||!state.players.some(p=>p.id===change.before.trainerId))return 'Restore the exact retired Class Pokémon before undoing.';
  }
  for(const removed of patch.removedInventory||[])if(!state.players.some(p=>p.id===removed.playerId)||state.players.some(p=>(p.inventory||[]).some(i=>i.id===removed.item.id)))return 'Restore the Class inventory owners and resolve conflicting Token identities before undoing.';
  for (const [key, value] of Object.entries(patch.fields)) if (!equal(player[key], value.after)) return "Undo later Class reward resource changes first.";
  for (const item of patch.inventory) {
    const matches = state.players.flatMap(p => (p.inventory || []).filter(i => i.id === item.id).map(i => ({ playerId: p.id, item: i })));
    if (matches.length !== 1 || matches[0].playerId !== patch.playerId || !equal(matches[0].item, item)) return "Restore the exact Class reward inventory before undoing.";
  }
  for (const pokemon of patch.pokemon) {
    if ((state.pokemonRecords || []).filter(p => p.id === pokemon.id).length !== 1
        || require("./victory-road-pokemon.js").reason(state, { pokemon })) return "Undo later changes or team selections for the Class reward Pokémon first.";
  }
  for (const entry of patch.ledger) if (!equal((state.moneyLedger || []).find(row => row.id === entry.id), entry)) return "Restore the Class acquisition ledger before undoing.";
  return "";
}
function reverse(state, patch) {
  if (!patch) return state;
  const blocked = reason(state, patch); if (blocked) throw Error(blocked);
  const itemIds = new Set(patch.inventory.map(i => i.id)), pokemonIds = new Set(patch.pokemon.map(p => p.id));
  const ledgerIds = new Set(patch.ledger.map(l => l.id));
  const next = { ...state, players: state.players.map(p => p.id === patch.playerId ? { ...p } : p) };
  const player = next.players.find(p => p.id === patch.playerId);
  if (itemIds.size) player.inventory = player.inventory.filter(i => !itemIds.has(i.id));
  if (pokemonIds.size) {
    next.pokemonRecords = state.pokemonRecords.filter(p => !pokemonIds.has(p.id));
    player.pokemonIds = (player.pokemonIds || []).filter(id => !pokemonIds.has(id));
    player.pokemon = next.pokemonRecords.filter(p => p.trainerId === player.id && p.status === "Active").map(p => p.name);
  }
  if (ledgerIds.size) next.moneyLedger = state.moneyLedger.filter(l => !ledgerIds.has(l.id));
  if(patch.changedPokemon?.length){
    const originals=new Map(patch.changedPokemon.map(c=>[c.before.id,c.before]));
    next.pokemonRecords=(next.pokemonRecords||[]).map(p=>originals.has(p.id)?structuredClone(originals.get(p.id)):p);
    const owners=new Set(patch.changedPokemon.map(c=>c.before.trainerId));
    next.players=next.players.map(p=>owners.has(p.id)&&p.id!==patch.playerId?{...p}:p);
    for(const id of owners)require('./team-rule-context').syncOwnershipLists(next,id);
  }
  for(const removed of patch.removedInventory||[]){
    const index=next.players.findIndex(p=>p.id===removed.playerId);
    const owner=next.players[index].id===patch.playerId?player:{...next.players[index]};
    owner.inventory=[...(owner.inventory||[])];next.players[index]=owner;
    owner.inventory.splice(Math.min(removed.index,owner.inventory.length),0,structuredClone(removed.item));
  }
  for (const [key, value] of Object.entries(patch.fields)) {
    if (value.before === undefined) delete player[key]; else player[key] = value.before;
  }
  return next;
}
module.exports = { capture, reason, reverse };
