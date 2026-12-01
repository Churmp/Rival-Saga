"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const authority = require("./room-authority.js");
const eligibility = require("./route-encounter-eligibility.js");
const control = require("./token-control-effects.js");
const clone = structuredClone;
const fail = (status, error) => ({ ok: false, status, error });
const fields = ["inventory", "pokemon", "pokemonIds", "moveAccessGrants"];
function references(value, id) {
  return value === id || Boolean(value && typeof value === "object" && Object.values(value).some(v => references(v, id)));
}
function execute(game, userId, command, now) {
  if (authority.linked(game) && !authority.controlledTrainerIds(game, userId).includes(command.playerId)) return fail(403, "Only the Trainer's account can use this Token.");
  if (!["quick-ball", "honey"].includes(command.command) || typeof command.requestId !== "string" || !command.requestId || command.requestId.length > 160) return fail(400, "Invalid encounter Token command.");
  const fingerprint = JSON.stringify([command.command, command.playerId, command.tokenId, command.targetId, command.releaseId || ""]);
  const receipt = game.encounterTokenReceipts?.find(r => r.id === command.requestId && r.userId === userId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail(409, "Request ID already used.");
  if (command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh and choose again.");
  if((game.state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))return fail(409,'Finish the pending gameplay interaction before using an Encounter Token.');
  const state = game.state, phase = state.phaseState?.[`${state.series}:G${Number(state.gym)}`]?.currentPhase || state.currentPhase;
  if (phase !== "action") return fail(409, "Encounter Tokens must resolve before the Action Phase ends.");
  const actor = state.players.find(p => p.id === command.playerId);
  if (control.playerHasEmbargo(state, command.playerId)) return fail(409, "Embargo prevents all Token use until Gym End.");
  const token = actor?.inventory?.find(t => t.id === command.tokenId);
  const canonicalId = command.command === "quick-ball" ? "quick-ball-token" : "honey-token";
  const tokenKey = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!token || ![token.canonicalId, token.canonicalDefinitionId, token.tokenDefinitionId, token.name, token.id].some(value => [tokenKey(canonicalId), tokenKey(canonicalId.replace(/-token$/, ""))].includes(tokenKey(value)))) return fail(409, "The exact Token is unavailable.");
  const copies=state.players.flatMap(p=>(p.inventory||[]).filter(t=>t.id===command.tokenId));
  if(copies.length!==1||token.reserved||token.consumed||token.status==='unavailable'||(token.quantity!==undefined&&Number(token.quantity)<1))return fail(409,'The exact Token is unavailable.');
  const availability=require('./token-inventory-runtime').itemAvailability(token,{series:state.series,gym:Number(state.gym),phase,seriesOrder:state.seriesOrder||[]});
  if(!availability.ok)return fail(409,availability.reason);
  const eligible = eligibility.eligible(state);
  const target = eligible.find(p => p.id === command.targetId && p.trainerId !== actor.id);
  const released = command.command === "quick-ball" ? eligible.find(p => p.id === command.releaseId && p.trainerId === actor.id) : null;
  if (!target || command.command === "quick-ball" && !released) return fail(409, "Choose current Action Phase Route encounters with valid owners.");
  if([target,released].filter(Boolean).some(p=>state.pokemonRecords.filter(row=>row.id===p.id).length!==1))return fail(409,'The exact encounter identity is ambiguous.');
  if (!state.players.some(p => p.id === target.trainerId)) return fail(409, "The target's owner is unavailable.");
  if (command.command === "quick-ball") {
    if (control.playerHasStickyHold(state, target.trainerId)) return fail(409, "That Trainer is protected from Steal by Sticky Hold.");
    if ([released, target].some(p => references(state.teambuilder, p.id) || references(state.battleTeams, p.id))) return fail(409, "Remove the chosen Pokémon from team builds before resolving Quick Ball.");
  }
  const next = clone(game), s = next.state, player = s.players.find(p => p.id === actor.id);
  player.inventory = player.inventory.filter(t => t.id !== token.id);
  const affectedIds = new Set([actor.id]);
  const beforePokemon = [], afterPokemon = [];
  let item;
  if (command.command === "quick-ball") {
    const own = s.pokemonRecords.find(p => p.id === released.id), stolen = s.pokemonRecords.find(p => p.id === target.id);
    beforePokemon.push(clone(released), clone(target)); affectedIds.add(target.trainerId);
    Object.assign(own, { status: "Released", rosterType: "Released", rosterStatus: "released", releasedSeries: s.series, releasedGym: s.gym, releasedAt: now, releaseReason: "Quick Ball" });
    Object.assign(stolen, { trainerId: actor.id, ownerId: actor.id });
    const oldOwner = s.players.find(p => p.id === target.trainerId);
    const grants = (oldOwner.moveAccessGrants || []).filter(g => g.pokemonRecordId === target.id);
    if (grants.length) {
      oldOwner.moveAccessGrants = oldOwner.moveAccessGrants.filter(g => g.pokemonRecordId !== target.id);
      (player.moveAccessGrants ||= []).push(...grants);
    }
    afterPokemon.push(clone(own), clone(stolen));
    item = `Quick Ball: released ${own.name} and stole ${stolen.name}`;
  } else {
    const { revision } = eligibility.source(state, target);
    const copiedName=target.currentSpecies||target.name||revision.displayName;
    const copiedSpeciesId=require('./pokemon-identity').normalizePokemonApiName(copiedName);
    if (require('./pokemon-acquisition-rules.js').isBattleOnly(copiedName)
      || require('./pokemon-acquisition-rules.js').isBattleOnly(revision.displayName)
      || require('./pokemon-acquisition-rules.js').isBattleOnly(revision.speciesId)) return fail(409, "Battle-only forms cannot be acquired as roster Pokémon.");
    const base = target;
    const id = `honey-${randomUUID()}`;
    const pokemon = { id, name: copiedName, baseSpecies: copiedName, currentSpecies: copiedName,
      seriesStartSpecies: copiedName, resetsToSpecies: copiedName,
      acquiredSpeciesId: copiedSpeciesId, acquiredSpeciesName: copiedName,
      rosterSpeciesId: copiedSpeciesId, rosterSpeciesName: copiedName,
      ...(base.form?{form:base.form}:{}),
      currentEvolutionStage: base.currentEvolutionStage || 0,
      evolutionLineId: base.evolutionLineId || "", evolutionHistory: [],
      seriesEvolutionLockSpeciesId: "", seriesEvolutionLockSpeciesName: "", seriesEvolutionLockSeriesId: "", seriesEvolutionLockCreatedAt: "",
      facilityStatus: "", unavailableUntil: null, spriteUrl: base.spriteUrl || "", chosenSpriteKey: base.chosenSpriteKey || "",
      gameCornerMetadata: base.gameCornerMetadata || null, breederStatus: null, dragonDenStatus: null, routeEncounterMetadata: null,
      kills: 0, deaths: 0, gymsBrought: 0, gymsBenched: 0, gymsOnRoster: 0, battlesWon: 0, battlesLost: 0,
      trainerId: actor.id, ownerId: actor.id, status: "Active", rosterType: "Active", rosterStatus: "active", ruleStatus: "Normal",
      source: "Honey", sourceTier: revision.battleTier?.id || "", acquisitionTier: revision.battleTier?.id || "",
      buffs: [], effectBuffs: [], nerfs: [], firstCaughtSeries: s.series, firstCaughtGym: s.gym, addedAt: now,
      honeySource: { pokemonId: target.id, resultId: revision.resultId || target.routeEncounterMetadata.resultId },
      acquisitionMetadata: { acquisitionId: id, source: "Honey", sourceType: "honey", resultId: id },
      log: [{ action: "Honey", notes: "Copied the current species and form without added development.", timestamp: now, series: s.series, gym: s.gym }] };
    s.pokemonRecords.unshift(pokemon); afterPokemon.push(clone(pokemon)); item = `Honey: acquired a copy of ${pokemon.name} without added development`;
  }
  for (const id of affectedIds) {
    const p = s.players.find(row => row.id === id), owned = s.pokemonRecords.filter(row => row.trainerId === id && !["Released", "Removed"].includes(row.status));
    p.pokemonIds = owned.map(row => row.id); p.pokemon = owned.map(row => row.name);
  }
  const id = randomUUID();
  const changes = [...affectedIds].flatMap(playerId => fields.flatMap(key => {
    const before = state.players.find(p => p.id === playerId), after = s.players.find(p => p.id === playerId);
    return equal(before[key], after[key]) ? [] : [{ playerId, key, before: clone(before[key]), after: clone(after[key]), beforeExists: Object.hasOwn(before, key) }];
  }));
  (s.log ||= []).unshift({ id, action: "pokemon", category: "pokemon", type: "encounter-token", playerId: actor.id, player: actor.name, item,
    series: s.series, gym: s.gym, timestamp: now, phase: "action", undoable: authority.linked(game), undone: false, undoData: { actionType: "undoEncounterToken", playerId: actor.id } });
  (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({ id, type: "undoEncounterToken", playerId: actor.id,
    series: s.series, gym: s.gym, phaseState: clone(s.phaseState), status: "available", beforePokemon, afterPokemon, changes });
  (next.encounterTokenReceipts ||= []).push({ id: command.requestId, userId, fingerprint });
  next.version++; next.updatedAt = now;
  return { ok: true, game: next };
}
function reason(game, d) {
  if (d.changes.some(c => !equal(game.state.players.find(p => p.id === c.playerId)?.[c.key], c.after))) return "A Trainer's inventory or roster changed after this decision.";
  if (d.afterPokemon.some(p => !equal(p, game.state.pokemonRecords.find(row => row.id === p.id)) || references(game.state.teambuilder, p.id) || references(game.state.battleTeams, p.id))) return "A Pokémon changed or entered a team after this decision.";
  return "";
}
function reverse(game, d) {
  const ids = new Set(d.afterPokemon.map(p => p.id));
  game.state.pokemonRecords = game.state.pokemonRecords.filter(p => !ids.has(p.id)).concat(clone(d.beforePokemon));
  for (const c of d.changes) {
    const p = game.state.players.find(row => row.id === c.playerId);
    if (c.beforeExists) p[c.key] = clone(c.before); else delete p[c.key];
  }
}
module.exports = { execute: (...args) => require('./payday-costs.js').direct('encounter', execute, ...args), reason, reverse };
