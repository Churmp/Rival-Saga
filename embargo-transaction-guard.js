"use strict";

const { isDeepStrictEqual: equal } = require("node:util");
const effects = require("./token-control-effects.js");

// Inspect persisted voluntary transaction records, not arbitrary balance changes:
// forced transfers and system payments have their own authoritative commands.
function records(state, activities = []) {
  return [...(state.transactions || []), ...(state.interactionEvents || []).flatMap(a => a.transactions || []),
    ...activities.flatMap(a => a.transactions || [])];
}
function terms(row) {
  return {
    from: String(row.fromPlayerId || row.from || ""), to: String(row.toPlayerId || row.to || ""),
    status: row.status || "", amount: Number(row.money?.amount ?? row.moneyAmount ?? row.amount ?? 0),
    pokemon: row.pokemon || [], items: row.items || [], tms: row.tms || [], tokens: row.tokens || [],
    services: row.services || [], notes: row.notes || row.promiseText || row.note || "",
    // Legacy text/ID aliases are consumed by client normalization too.
    aliases: ["pokemonText", "pokemonRefs", "pokemonIds", "itemText", "itemRefs", "itemIds",
      "tmText", "tmRefs", "tmIds", "tokenText", "tokenRefs", "tokenIds", "serviceText"]
      .map(key => row[key] ?? null)
  };
}
function check(game, incoming, activities = []) {
  const state = game.state || {};
  const before = records(state, game.activity || []), after = records(incoming, activities);
  for (const row of after) {
    const previous = before.filter(old => old.id && old.id === row.id);
    const participants = [row, ...previous].flatMap(entry => [terms(entry).from, terms(entry).to]);
    if (!participants.some(id => effects.playerHasEmbargo(state, id))) continue;
    if (previous.some(old => equal(terms(old), terms(row)))) continue;
    // Declining an existing offer is not agreement to a transaction. Preserve its
    // exact terms; normal seat authorization still applies at the write boundary.
    if (row.status === "declined" && previous.some(old => old.status === "pendingAcceptance"
      && equal({ ...terms(old), status: "declined" }, terms(row)))) continue;
    return "Embargo prevents offering, accepting or completing voluntary player transactions until Gym End.";
  }
  return "";
}
function conflict(game, incoming, activities = []) {
  try { return check(game, incoming, activities); }
  catch { return "Invalid voluntary transaction records. Refresh before saving."; }
}
module.exports = { conflict };
