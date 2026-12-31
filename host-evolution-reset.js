"use strict";

const { isDeepStrictEqual } = require("node:util");
const { startingFields } = require("./pokemon-acquisition-record");
const identity = require("./pokemon-identity");
const catalog = require("./team-form-rules").createCatalog(require("./pokemon-build-data"), {
  key: identity.teambuilderDataKey, apiName: identity.normalizePokemonApiName, displayName: String
});

function blocked(game, p) {
  const s = game.state, key = require("./private-gameplay-delivery").gymKey(s);
  if (p.reserved || p.teamLocked || p.breederStatus?.status || p.dragonDenStatus?.status ||
      p.silphCoStatus?.status || p.temporarySpeciesOverlay?.status === "active") return "Finish its current assignment first.";
  for (const [id, team] of Object.entries(s.battleTeams?.[key] || {})) {
    if (!team?.locked && !game.serverLockedTeams?.[key]?.includes(id) && !team?.lockedSlots?.length) continue;
    if (team.selected?.includes(p.id) || require("./roster-commands").referenced(team, p.id, s)) {
      return "Unlock the battle team before resetting this Pokémon.";
    }
  }
  return "";
}

// Drafts are private. Keep only the two form fields in the server-side
// inverse and leave moves, EVs, Badges and other set edits in place.
function draftSlots(state, p) {
  const slots = [];
  for (const build of state.teambuilder?.buildsByPlayerId?.[p.trainerId] || []) {
    if ((build.series && build.series !== state.series) || (build.gym && Number(build.gym) !== Number(state.gym))) continue;
    for (const [index, slot] of (build.slots || []).entries()) {
      if (slot?.pokemonRecordId === p.id) slots.push({ buildId: build.id, index, slot });
    }
  }
  return slots;
}

const formFields = ["selectedBattleSpecies", "selectedBattleForm"];

function owned(p) {
  return !p.rental && !p.temporary && !p.paintedCopy && !["Released", "Removed"].includes(p.status);
}

function plan(game, player, repair, now) {
  const s = game.state, all = repair.value === "all";
  if (all ? repair.recordId != null : repair.value !== "one" || !repair.recordId) throw Error("Choose one Pokémon or all Trainers.");
  if (require("./provisional-declaration-runtime").blockingActivity(s)) throw Error("Finish the pending gameplay operation first.");
  const trainers = new Map(s.players.map(t => [t.id, t.name]));
  const changes = [], rows = [], records = s.pokemonRecords || [];
  const counts = new Map();
  for (const p of records) counts.set(p.id, (counts.get(p.id) || 0) + 1);
  for (const p of records) {
    if (!owned(p) || !trainers.has(p.trainerId) || (!all && (p.id !== repair.recordId || p.trainerId !== player.id))) continue;
    const from = p.currentSpecies || p.name, trainer = trainers.get(p.trainerId);
    const label = trainer + " · " + from;
    // Some pre-lock records still carry the original roll. Recover a
    // downstream split only within its original Series, never across Legacy.
    const acquired = p.acquiredSpeciesName || p.acquiredSpecies || p.originallyObtainedSpecies;
    const originalPath = acquired && p.firstCaughtSeries === s.series && acquired !== from &&
      catalog.teambuilderEvolutionPathEntries(from, acquired).length;
    const fields = startingFields(originalPath ? acquired : from, s.series, now);
    if (!fields.evolutionLineId || !p.id || counts.get(p.id) !== 1) throw Error(label + " needs a valid, unique roster record and supported species.");
    if (catalog.teambuilderSpeciesByName(from)?.name === fields.name) continue;
    const reason = blocked(game, p);
    if (reason) throw Error(label + " — " + reason);
    // An existing lock can point beyond the current stage. Keep it even
    // when resetting a middle stage that has yet to cross the split.
    if (p.seriesEvolutionLockSpeciesId && p.seriesEvolutionLockSeriesId === s.series) {
      const target = p.seriesEvolutionLockSpeciesName || catalog.teambuilderSpeciesById(p.seriesEvolutionLockSpeciesId)?.name;
      if (!target || !catalog.teambuilderEvolutionPathEntries(fields.name, target).length) throw Error(label + " has an incompatible Series path.");
      fields.seriesEvolutionLockSpeciesId = p.seriesEvolutionLockSpeciesId;
      fields.seriesEvolutionLockSpeciesName = target;
      fields.seriesEvolutionLockCreatedAt = p.seriesEvolutionLockCreatedAt || now;
      fields.seriesEvolutionLockSeriesId = s.series;
    }
    Object.assign(fields, { spriteUrl: "", chosenSpriteKey: "" });
    // Older saves may only have the displayed species as acquisition evidence.
    if (!p.acquiredSpeciesName) fields.acquiredSpeciesName = acquired || from;
    if (!p.acquiredSpeciesId) fields.acquiredSpeciesId = identity.normalizePokemonApiName(p.acquiredSpeciesName || fields.acquiredSpeciesName);
    const before = Object.fromEntries(Object.keys(fields).filter(k => Object.hasOwn(p, k)).map(k => [k, p[k]]));
    const drafts = draftSlots(s, p).map(({ buildId, index, slot }) => ({
      buildId, index, before: Object.fromEntries(formFields.filter(k => Object.hasOwn(slot, k)).map(k => [k, slot[k]]))
    }));
    changes.push({ id: p.id, trainerId: p.trainerId, status: p.status, before, fields, drafts, history: p.evolutionHistory?.length || 0 });
    rows.push({ trainer, nickname: p.nickname || "", from, to: fields.name, branch: fields.seriesEvolutionLockSpeciesName });
  }
  if (!changes.length) throw Error(all ? "No evolved Pokémon on the rosters." : "Choose an evolved Pokémon owned by this Trainer.");
  return { player, changes, before: rows, after: changes.length };
}

function write(state, changes, undo = false) {
  const records = new Map(state.pokemonRecords.map(p => [p.id, p]));
  for (const change of changes) {
    const p = records.get(change.id);
    if (undo) for (const key of Object.keys(change.fields)) delete p[key];
    Object.assign(p, undo ? change.before : change.fields);
    draftSlots(state, p).forEach(({ slot }, i) => {
      for (const key of formFields) {
        if (!undo) slot[key] = change.fields.name;
        else if (Object.hasOwn(change.drafts[i].before, key)) slot[key] = change.drafts[i].before[key];
        else delete slot[key];
      }
    });
  }
  for (const id of new Set(changes.map(c => c.trainerId))) require("./team-rule-context").syncOwnershipLists(state, id);
}

function undoReason(game, decision) {
  const s = game.state;
  if (require("./provisional-declaration-runtime").blockingActivity(s)) return "Finish the pending gameplay operation first.";
  for (const c of decision.changes) {
    const matches = s.pokemonRecords.filter(p => p.id === c.id), p = matches[0];
    if (matches.length !== 1 || !owned(p) || p.trainerId !== c.trainerId || p.status !== c.status ||
        (p.evolutionHistory?.length || 0) !== c.history || Object.keys(c.fields).some(k => !isDeepStrictEqual(p[k], c.fields[k]))) {
      return "Reverse later roster or evolution changes first.";
    }
    const reason = blocked(game, p);
    if (reason) return reason;
    const slots = draftSlots(s, p);
    if (slots.length !== (c.drafts?.length || 0) || slots.some(({ buildId, index, slot }, i) =>
      buildId !== c.drafts[i].buildId || index !== c.drafts[i].index || formFields.some(key => slot[key] !== c.fields.name))) {
      return "Reverse later Team Builder selections before undoing this reset.";
    }
  }
  return "";
}

module.exports = { plan, write, undoReason };
