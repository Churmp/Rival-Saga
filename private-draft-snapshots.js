"use strict";
const { isDeepStrictEqual } = require("node:util");
const authority = require("./room-authority.js");
const teams = require("./private-team-snapshots.js");
const teamMaps = new Set(["battleTeams", "previousBattleTeams"]);
const maps = new Set(["buildsByPlayerId", "activeBuildByPlayerId", "selectedSlotByPlayerId", "inspectorByPlayerId", "teamRepairByPlayerId"]);
const recordMaps = new Set(["badgeOfferings","sharedTechniqueSelections","sketchTraining","oldFriendsSelections", "secretRentals","setRepairByStatusId","loanerAssignments","personalRouteInjections","battlePerkChoices"]);
const object = value => value && typeof value === "object" && !Array.isArray(value);
function publicShowboat(row){
  const {id,perkId,playerId,pokemonIds,species,revealed}=row;
  return {id,perkId,playerId,pokemonIds:[...pokemonIds],species,revealed:structuredClone(revealed),
    ...(row.revealedItems?{revealedItems:[...row.revealedItems]}:{}),
    ...(row.alternateRevealed?{alternateRevealed:structuredClone(row.alternateRevealed)}:{})};
}
function arenaMutationView(value) {
  return {sourceStatusId:value.sourceStatusId,targetPlayerId:value.targetPlayerId,rosterInstanceId:value.rosterInstanceId,
    forcedTeamMember:value.forcedTeamMember,teamSlotLock:value.teamSlotLock,curseProtection:value.curseProtection,delivery:'public-arena-mutation'};
}
const causalMaps = new Set(["battleTeamFields", "teambuilderFields"]);
const revisionPublicKeys = new Set(["id", "revisionType", "phase", "series", "gym", "status", "affectedPlayerId", "operationId", "sourceEffectId", "sourceEffectName", "sourceActivityId", "sourceLogEntryId", "sourceTokenName", "createdAt", "confirmedAt", "canceledAt"]);
// A species declaration cannot reveal which opponents actually brought it.
function privateHex(record,owned){
  return record?.sourceEffectName==='Ability Hex'&&record.scopeBaseline?.abilityHex&&!owned.has(record.affectedPlayerId);
}
function revisionView(record, owned, task = false) {
  if (!object(record) || owned.has(task ? record.playerId : record.affectedPlayerId)) return record;
  const keys = task ? new Set(["revisionWindowId", "playerId", "status"]) : revisionPublicKeys;
  return {...Object.fromEntries(Object.entries(record).filter(([key]) => keys.has(key))), delivery: "public-revision"};
}
function wrapField(kind, field, value) {
  return kind === "battleTeamFields" ? {battleTeams:{[field.key]:value}} : {[field.key]:value};
}
function unwrapField(kind, field, value) {
  return kind === "battleTeamFields" ? value.battleTeams?.[field.key] : value[field.key];
}

// Transitional boundary for these collections only, including copies in undo
// records and command responses. Other effect/history aliases remain unmigrated.
const defenseAnswers = new Set(['massBackupChoices','massPaymentChoices','guardianChoices','insuranceChoices','cursedMarkGuardianChoices','presenceChoices','saveTheDayChoices','cursedMarkPresenceChoices','scopedPresenceChoices']);
const defenseOffers = new Set(['guardianPending','insurancePending','guardianChoice','insuranceChoice','protocolPending']);
const openingDefenseOffers=new Set(['guardian','presence','pending','resetPresence','resetGuardian']);
function isDefenseOffer(key,entry){
  if(key==='presencePending' && entry?.playerId)return true;
  if(key==='presenceChoice' && entry?.target?.playerId)return true;
  return defenseOffers.has(key) || openingDefenseOffers.has(key) && entry?.playerId && Array.isArray(entry.pokemonIds) && Number.isInteger(entry.count);
}
function defenseView(key,entry,owned){
  if(key==='presenceChoice' && entry?.target?.playerId && !owned.has(entry.target.playerId))return null;
  if(key==='defenseAnswers'&&object(entry))return Object.fromEntries(Object.entries(entry).map(([kind,answers])=>[kind,defenseView('guardianChoices',answers,owned)]));
  if(isDefenseOffer(key,entry) && entry?.playerId && !owned.has(entry.playerId))
    return {playerId:entry.playerId,pokemonIds:[],count:0,waiting:true,...(entry.kind?{kind:entry.kind}:{})};
  if(defenseAnswers.has(key) && object(entry))return Object.fromEntries(Object.entries(entry).filter(([id])=>owned.has(id)));
  return entry;
}
// Clients enforce the Sabotage lock by trainer and Gym. The exact refund and
// protected targets are resolution evidence, even in nested undo snapshots.
function smokeUsage(rows) {
  return rows.map(({ playerId, series, gym }) => ({ playerId, series, gym }));
}
// Even the owner's shared snapshot carries only public facts. The full stable
// travels separately in the account-scoped private gameplay view. Class setup
// and historical copies must not disclose the selections a second way.
function rentalProjection(record, key) {
  if (key === "rentalStable" && Array.isArray(record?.rentalStable)) {
    return record.rentalStable.map(row => row.used === true
      ? {tier:row.tier, used:true, name:row.name}
      : {tier:row.tier, used:false});
  }
  if (key === "selections" && record?.kind === "rental-stable" && Array.isArray(record.selections)) {
    return record.selections.map(row => ({tier:row.tier}));
  }
}
function requiresPrivateDelivery(game) {
  // Losing the last linked account must not publish a former seat's rentals.
  const s = game.state;
  return authority.linked(game) || Object.values(s?.classStateByPlayerId || {}).some(row => row?.rentalStable)
    || s?.classAcquisitions?.some(session => session.requiredEffects?.some(effect => effect.kind === "rental-stable"))
    || s?.classChangeRecords?.some(row => row.previousClassState?.rentalStable);
}
function project(payload, game, userId) {
  if (!requiresPrivateDelivery(game)) return payload;
  const owned = new Set(authority.controlledTrainerIds(game, userId));
  const edits=require('./perk-party-edits'),hidden=edits.privateRows(game,owned);
  function visit(value) {
    if (Array.isArray(value)) return value.map(visit);
    if (!object(value)) return value;
    if(hidden.length) value=edits.mask(value,hidden);
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => {
      if (key === "rentalStable" || key === "selections") {
        const projected = rentalProjection(value, key);
        if (projected) return [key, projected];
      }
      if (key === "smokeSignalUses" && Array.isArray(entry)) return [key, smokeUsage(entry)];
      if (key === "smokeSignal" && object(entry)) return [key, { message: entry.message }];
      if(key==='defenseAnswers'&&object(entry))return Object.fromEntries(Object.entries(entry).map(([kind,answers])=>[kind,defenseView('guardianChoices',answers,owned)]));
  if(isDefenseOffer(key,entry)||defenseAnswers.has(key)||key==='defenseAnswers')return [key,defenseView(key,entry,owned)];
      if (key === 'effectBuffs' && Array.isArray(entry)) return [key, entry.filter(buff => !require('./class-school-of-fish-privacy').hidden(buff, game, owned)).map(visit)];
      if (key === 'forcedTeamMutation' && object(entry) && entry.sourceType === 'arenaTrap' && !owned.has(entry.targetPlayerId)) return [key,arenaMutationView(entry)];
      if (["revisionWindows", "revisionTasks"].includes(key) && Array.isArray(entry)) {
        return [key, entry.filter(record=>!privateHex(record,owned)).map(record => visit(revisionView(record, owned, key === "revisionTasks")))];
      }
      if (key === "scopeBaseline" && !owned.has(value.affectedPlayerId)) return [key, null];
      if(key==='battlePerkChoices')return [key,Object.fromEntries(Object.entries(entry||{}).flatMap(([id,row])=>
        (owned.has(row?.playerId)||['fresh-blood','grudge-match'].includes(row?.perkId))?[[id,visit(row)]]:row?.perkId==='showboat'?[[id,publicShowboat(row)]]:[]))];
      if (recordMaps.has(key)) return [key, Object.fromEntries(Object.entries(object(entry) ? entry : {})
        .filter(([, record]) => owned.has(record?.playerId)).map(([id, record]) => [id, visit(record)]))];
      if (causalMaps.has(key) && Array.isArray(entry)) return [key, entry.map(field => {
        if (!object(field) || typeof field.key !== "string") return null;
        const filtered = {...field};
        for (const side of ["previous", "applied"]) {
          if (Object.hasOwn(field, side)) filtered[side] = unwrapField(key, field, visit(wrapField(key, field, field[side])));
        }
        return filtered;
      })];
      if (teamMaps.has(key)) return [key, visit(teams.project(entry, game, userId))];
      if (maps.has(key)) return [key, Object.fromEntries(Object.entries(object(entry) ? entry : {})
        .filter(([playerId]) => owned.has(playerId)).map(([playerId, data]) => [playerId, visit(data)]))];
      return [key, visit(entry)];
    }));
  }
  return visit(payload);
}

function restore(game, incomingState, userId) {
  if (!game.state || !requiresPrivateDelivery(game)) return { ok: true, state: incomingState };
  const owned = new Set(authority.controlledTrainerIds(game, userId));
  let conflict = false;
  function merge(previous, incoming, collection = "") {
    // Restore only unchanged projections. Altered use lists still go through
    // the authoritative Smoke Signal snapshot guard.
    if (collection === "smokeSignalUses" && Array.isArray(previous) &&
        isDeepStrictEqual(incoming, smokeUsage(previous))) return structuredClone(previous);
    if (collection === "smokeSignal" && object(previous) &&
        isDeepStrictEqual(incoming, { message: previous.message })) return structuredClone(previous);
    if(isDefenseOffer(collection,previous)||defenseAnswers.has(collection)||collection==='defenseAnswers'){
      if(!isDeepStrictEqual(incoming,defenseView(collection,previous,owned)))conflict=true;
      return structuredClone(previous);
    }
    if (collection === 'forcedTeamMutation' && incoming?.delivery === 'public-arena-mutation') {
      if (!previous || !isDeepStrictEqual(incoming,arenaMutationView(previous))) conflict = true;
      return structuredClone(previous || incoming);
    }
    if (Array.isArray(incoming)) {
      const prior = Array.isArray(previous) ? previous : [];
      if(collection==='revisionWindows'&&prior.some(w=>privateHex(w,owned))){
        incoming=incoming.slice();
        prior.forEach((w,i)=>{
          if(!privateHex(w,owned))return;
          if(incoming.some(r=>r?.id===w.id))conflict=true;
          incoming.splice(i,0,revisionView(w,owned));
        });
      }
      const identity = entry => object(entry) && (entry.id || entry.revisionWindowId || entry.operationId);
      const byId = new Map(prior.filter(identity).map(entry => [identity(entry), entry]));
      return incoming.map((entry, index) => merge(
        identity(entry) ? byId.get(identity(entry)) : prior[index], entry, collection));
    }
    if (!object(incoming)) return incoming;
    // A new phase advance copies the current windows into both undo frames.
    // There is no prior log entry yet. Match their public projections to the
    // same Gym's authoritative windows, never another Trainer's submitted data.
    if (collection === "undoData" && !previous && incoming.actionType === "undoPhaseAdvance") {
      const phaseState = Object.fromEntries(Object.entries(game.state.phaseState || {})
        .filter(([, phase]) => phase?.battlePhase?.revisionWindows?.length)
        .map(([id, phase]) => [id, {battlePhase:{revisionWindows:phase.battlePhase.revisionWindows}}]));
      previous = {previousState:{phaseState}, newState:{phaseState}};
    }
    const revisionRecord = ["revisionWindows", "revisionTasks"].includes(collection);
    const revisionOwnerKey = collection === "revisionTasks" ? "playerId" : "affectedPlayerId";
    if (revisionRecord && previous && incoming[revisionOwnerKey] !== previous[revisionOwnerKey]) conflict = true;
    if (incoming.delivery === "public-revision" || (revisionRecord && previous && !owned.has(previous[revisionOwnerKey]))) {
      if (!object(previous)) { conflict = true; return incoming; }
      const task = Boolean(previous.revisionWindowId);
      const ownerKey = task ? "playerId" : "affectedPlayerId";
      const expected = revisionView(previous, new Set(), task);
      // Public progress remains compatible with the legacy cancellation flow.
      // Targets and instructions are restored exclusively from the server copy.
      for (const [key, value] of Object.entries(incoming)) {
        if (!["status", "confirmedAt", "canceledAt"].includes(key) && !isDeepStrictEqual(value, expected[key])) conflict = true;
      }
      if (incoming[ownerKey] !== previous[ownerKey]) conflict = true;
      const restored = structuredClone(previous);
      for (const key of ["status", "confirmedAt", "canceledAt"]) {
        if (Object.hasOwn(incoming, key)) restored[key] = incoming[key];
      }
      return restored;
    }
    const result = Object.fromEntries(Object.entries(incoming).map(([key, entry]) => {
      if (key === "rentalStable" || key === "selections") {
        const projected = rentalProjection(previous, key);
        if (projected) {
          if (!isDeepStrictEqual(entry, projected) || (key === "selections" && incoming.kind !== previous.kind)) conflict = true;
          return [key, structuredClone(previous[key])];
        }
      }
      return [key, merge(previous?.[key], entry, key)];
    }));
    if(previous?.protocolPending||previous?.massBackupChoices||previous?.massPaymentChoices||previous?.guardianPending||previous?.insurancePending||previous?.guardianChoices||previous?.insuranceChoices||previous?.defenseAnswers||previous?.scopedPresenceChoices||previous?.presencePending||previous?.presenceChoice||previous?.presenceChoices||previous?.saveTheDayChoices){
      for(const key of Object.keys(previous)){
        if(!Object.hasOwn(incoming,key)&&(defenseAnswers.has(key)||isDefenseOffer(key,previous[key])||key==='defenseAnswers'))result[key]=structuredClone(previous[key]);
      }
    }
    if (Array.isArray(previous?.effectBuffs)) {
      const restored = require('./class-school-of-fish-privacy').restore(previous.effectBuffs, result.effectBuffs, game, owned);
      if (!restored.ok) conflict = true;
      else if (restored.buffs !== undefined) result.effectBuffs = restored.buffs;
    }
    if (Object.hasOwn(previous || {}, "scopeBaseline") && previous.scopeBaseline != null) {
      if (incoming.affectedPlayerId !== previous.affectedPlayerId) conflict = true;
      if (incoming.scopeBaseline != null && !isDeepStrictEqual(incoming.scopeBaseline, previous.scopeBaseline)) conflict = true;
      result.scopeBaseline = structuredClone(previous.scopeBaseline);
    }
    for (const key of recordMaps) {
      if (!Object.hasOwn(incoming, key) && !Object.hasOwn(previous || {}, key)) continue;
      const before = object(previous?.[key]) ? previous[key] : {};
      const after = object(incoming[key]) ? incoming[key] : {};
      const entries = [];
      for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const owner = before[id]?.playerId || after[id]?.playerId;
        if (owned.has(owner)) {
          if (after[id] && after[id].playerId !== owner) conflict = true;
          else if (after[id]) entries.push([id, structuredClone(after[id])]);
          else if (!Object.hasOwn(incoming, key)) entries.push([id, structuredClone(before[id])]);
        } else {
          const visible=key==='battlePerkChoices' && before[id]?.perkId==='showboat'?publicShowboat(before[id]):before[id];
          if (after[id] != null && !isDeepStrictEqual(after[id], visible)) conflict = true;
          if (Object.hasOwn(before, id)) entries.push([id, structuredClone(before[id])]);
        }
      }
      result[key] = Object.fromEntries(entries);
    }
    for (const key of causalMaps) {
      if (!Array.isArray(incoming[key])) continue;
      result[key] = incoming[key].map(field => {
        if (!object(field) || typeof field.key !== "string") return field;
        const prior = (Array.isArray(previous?.[key]) ? previous[key] : []).find(entry => entry?.key === field.key);
        const restored = {...field};
        for (const side of ["previous", "applied"]) {
          if (Object.hasOwn(field, side) || Object.hasOwn(prior || {}, side)) {
            restored[side] = unwrapField(key, field, merge(wrapField(key, field, prior?.[side]), wrapField(key, field, field[side])));
          }
        }
        return restored;
      });
    }
    for (const key of teamMaps) {
      if (!Object.hasOwn(incoming, key) && !Object.hasOwn(previous || {}, key)) continue;
      const restored = teams.restore(previous?.[key], incoming[key], game, userId);
      if (!restored.ok) conflict = true;
      else result[key] = restored.collection;
    }
    for (const key of maps) {
      if (!Object.hasOwn(incoming, key) && !Object.hasOwn(previous || {}, key)) continue;
      const before = object(previous?.[key]) ? previous[key] : {};
      const after = object(incoming[key]) ? incoming[key] : {};
      const entries = [];
      for (const playerId of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (owned.has(playerId)) {
          // A missing collection in a partial save is not a deletion request.
          if (Object.hasOwn(after, playerId)) entries.push([playerId, structuredClone(after[playerId])]);
          else if (Object.hasOwn(before, playerId) && !(key === "teamRepairByPlayerId" && Object.hasOwn(incoming, key))) entries.push([playerId, structuredClone(before[playerId])]);
        } else {
          const value = after[playerId];
          const placeholder = value === undefined || value === null
            || (key === "buildsByPlayerId" && Array.isArray(value) && value.length === 0)
            || (key === "activeBuildByPlayerId" && value === "")
            || key === "selectedSlotByPlayerId" || key === "inspectorByPlayerId";
          if (!placeholder && !isDeepStrictEqual(value, before[playerId])) conflict = true;
          if (Object.hasOwn(before, playerId)) entries.push([playerId, structuredClone(before[playerId])]);
        }
      }
      result[key] = Object.fromEntries(entries);
    }
    return result;
  }
  const source = structuredClone(incomingState);
  // Shared delivery omits this collection. The client may recreate an empty
  // placeholder, which must never erase a receipt or change undo dependencies.
  if (Object.hasOwn(source, "privateEffectRecords") &&
      !(Array.isArray(source.privateEffectRecords) && !source.privateEffectRecords.length) &&
      !isDeepStrictEqual(source.privateEffectRecords, game.state.privateEffectRecords))
    return { ok: false, error: "Private effect records require an authorized server command." };
  if (Object.hasOwn(game.state, "privateEffectRecords")) source.privateEffectRecords = structuredClone(game.state.privateEffectRecords);
  else delete source.privateEffectRecords;
  // Normalized clients may omit the whole editor when it has not been opened.
  if (!object(source.teambuilder) && object(game.state.teambuilder)) source.teambuilder = {};
  require('./perk-party-edits').restore(game,source,owned);
  const state = merge(game.state, source);
  return conflict ? { ok: false, error: "A snapshot cannot change another Trainer's private drafts or submitted teams. Use an authorized server command." } : { ok: true, state };
}

module.exports = { project, restore };
