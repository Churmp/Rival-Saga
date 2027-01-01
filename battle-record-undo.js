"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
const { createHash } = require("node:crypto");
const timing = require("./provisional-declaration-runtime");

const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const inBattles = state => timing.phaseFor(state) === "battle" && timing.phaseStateRecord(state)?.flowState === "rivalBattles";
const pair = (a, b) => a.player1Id === b.player1Id && a.player2Id === b.player2Id;
const activeResult = state => state.gymResults?.some(r => !r.undone && r.series === state.series && r.gym === state.gym);

// Derive the changed result from the accepted states, including edits whose
// client log has no inverse. A submission can own exactly one scheduled match.
function capture(before, after, entry) {
  if (!inBattles(before) || !inBattles(after) || before.series !== after.series || before.gym !== after.gym || activeResult(after)) return;
  const key = after.series + ":G" + after.gym;
  const oldRecords = before.battleRecords || [], records = after.battleRecords || [];
  if (!Array.isArray(oldRecords) || !Array.isArray(records) || !equal(before.moneyLedger, after.moneyLedger)) return;
  const previous = new Map(oldRecords.map(r => [r.id, r]));
  if (previous.size !== oldRecords.length || new Set(records.map(r => r.id)).size !== records.length) return;
  const changes = records.filter(r => !equal(r, previous.get(r.id)));
  if (changes.length !== 1) return;
  const record = changes[0], prior = previous.get(record.id);
  if (!record.id || record.simulation || prior?.simulation || record.series !== after.series || record.gym !== after.gym
    || !record.scheduledBattleId || ![record.player1Id, record.player2Id].includes(record.winnerId)) return;
  if (prior && (!pair(prior, record) || prior.scheduledBattleId !== record.scheduledBattleId || prior.series !== record.series || prior.gym !== record.gym)) return;
  if (!equal(records, prior ? oldRecords.map(r => r === prior ? record : r) : [record, ...oldRecords])) return;
  if (entry.undoData?.battleRecordId && entry.undoData.battleRecordId !== record.id) return;
  const schedule = before.battleSchedules?.[key]?.generatedBattles || [];
  if (!Array.isArray(schedule)) return;
  const matches = schedule.filter(m => m.id === record.scheduledBattleId);
  if (matches.length !== 1 || !pair(matches[0], record) || (matches[0].battleRecordId || "") !== (prior?.id || "")) return;
  const match = matches[0];
  const completed = { ...match, status: "Completed", battleRecordId: record.id };
  if (!equal(after.battleSchedules?.[key]?.generatedBattles, schedule.map(m => m === match ? completed : m))) return;

  // The shared stat feed is capped. Retain only entries displaced by this save.
  if (![record.player1Pokemon, record.player2Pokemon].every(rows => rows == null || Array.isArray(rows))) return;
  const stats = [...(record.player1Pokemon || []), ...(record.player2Pokemon || [])];
  const rows = [], emptyLogs = [];
  const oldMons = new Map((before.pokemonRecords || []).map(p => [p.id, p]));
  for (const p of after.pokemonRecords || []) {
    const old = oldMons.get(p.id);
    if (!old) return;
    if (equal(p.log, old.log)) continue;
    const added = (p.log?.length || 0) - (old.log?.length || 0);
    if (added !== 1 || !equal(p.log.slice(1), old.log || [])) return;
    const row = p.log[0], stat = stats.find(v => v?.pokemonId === p.id);
    if (!stat || !row?.id || row.pokemonId !== p.id || row.action !== "Stat Edited" || row.series !== record.series || row.gym !== record.gym
      || row.notes !== (stat.kos || 0) + " KOs, " + (stat.deaths || 0) + " deaths from " + record.battleLabel) return;
    rows.push(row);
    if (!old.log) emptyLogs.push(p.id);
  }
  const feed = after.pokemonLog || [], original = before.pokemonLog || [];
  if (!Array.isArray(feed) || !Array.isArray(original) || rows.length > 300) return;
  const added = feed.slice(0, rows.length);
  if (new Set(rows.map(r => r.id)).size !== rows.length || !rows.every(row => added.some(r => equal(r, row)))
    || !equal(feed, [...added, ...original].slice(0, 300))) return;
  return { id: entry.id, type: "undoBattleRecord", status: "available", playerId: "", key,
    series: after.series, gym: after.gym, recordId: record.id, matchId: match.id, expected: digest([record, completed, added]),
    prior: structuredClone(prior), match: structuredClone(match), statCount: rows.length, emptyLogs,
    displaced: structuredClone(original.slice(300 - rows.length)), hadFeed: !!before.pokemonLog,
    pending: structuredClone(before.pendingBattle), nextPending: structuredClone(after.pendingBattle) };
}

function checkLatest(s, decision) {
  if (s.series !== decision.series || s.gym !== decision.gym || !inBattles(s) || activeResult(s)) return "Return to Rival Battles and reverse the Gym payout first.";
  const records = (s.battleRecords || []).filter(r => r.id === decision.recordId);
  const matches = s.battleSchedules?.[decision.key]?.generatedBattles?.filter(m => m.id === decision.matchId) || [];
  const rows = (s.pokemonLog || []).slice(0, decision.statCount);
  if (records.length !== 1 || matches.length !== 1 || digest([records[0], matches[0], rows]) !== decision.expected ||
      rows.some(r => !equal(s.pokemonRecords?.find(p => p.id === r.pokemonId)?.log?.[0], r))) {
    return "The battle result, its matchup or its stat history changed. Undo later changes first.";
  }
  return "";
}

function removeLatest(s, decision) {
  const index = s.battleRecords.findIndex(r => r.id === decision.recordId);
  if (decision.prior) s.battleRecords[index] = structuredClone(decision.prior);
  else s.battleRecords.splice(index, 1);
  const schedule = s.battleSchedules[decision.key].generatedBattles;
  schedule[schedule.findIndex(m => m.id === decision.matchId)] = structuredClone(decision.match);
  if (decision.statCount) {
    for (const row of s.pokemonLog.splice(0, decision.statCount)) {
      const p = s.pokemonRecords.find(p => p.id === row.pokemonId);
      p.log.shift();
      if (!p.log.length && decision.emptyLogs.includes(p.id)) delete p.log;
    }
    s.pokemonLog.push(...structuredClone(decision.displaced));
    if (!decision.hadFeed && !s.pokemonLog.length) delete s.pokemonLog;
  }
  if (equal(s.pendingBattle, decision.nextPending)) {
    if (decision.pending) s.pendingBattle = structuredClone(decision.pending);
    else delete s.pendingBattle;
  }
}

// Only commute verified reports from different slots. Check the stack against
// the same evidence used for a normal newest-first undo, without mutating it.
function correction(game, decision, apply) {
  const state = game.state;
  if (state.series !== decision.series || state.gym !== decision.gym || !inBattles(state) || activeResult(state)) {
    return "Return to Rival Battles and reverse the Gym payout first.";
  }
  const history = game.undoFoundation.decisions;
  const later = history.slice(history.findIndex(d => d.id === decision.id) + 1).filter(d => d.status !== "undone");
  if (later.some(d => d.type !== "undoBattleRecord" || d.status !== "available" || d.key !== decision.key ||
    d.matchId === decision.matchId || d.recordId === decision.recordId)) {
    return "Undo the later edit or dependent decision first.";
  }
  const log = state.log || [], index = log.findIndex(row => row.id === decision.id);
  const newer = log.slice(0, index).filter(row => !row.undone && (row.undoable || row.type === "battle" || row.type === "battle-simulation" && !row.linkedDecisionId));
  if (index < 0 || log[index].undone || !equal(newer.map(row => row.id), later.map(d => d.id).reverse())) {
    return "The battle history is incomplete. Check newer decisions first.";
  }
  if (!later.length) {
    const blocked = checkLatest(state, decision);
    if (!blocked && apply) removeLatest(state, decision);
    return blocked;
  }
  const schedule = state.battleSchedules?.[decision.key];
  if (!schedule?.generatedBattles || !state.battleRecords) return "The battle schedule is missing.";
  const s = { ...state, battleRecords: [...state.battleRecords], pokemonLog: [...(state.pokemonLog || [])],
    battleSchedules: { [decision.key]: { generatedBattles: [...schedule.generatedBattles] } },
    pokemonRecords: (state.pokemonRecords || []).map(p => ({ id: p.id, log: p.log })) };
  const mons = new Map(s.pokemonRecords.map(p => [p.id, p]));
  const copied = new Set(), saved = [];
  for (const step of [...later].reverse().concat(decision)) {
    const blocked = checkLatest(s, step);
    if (blocked) return blocked;
    const rows = (s.pokemonLog || []).slice(0, step.statCount);
    for (const row of rows) {
      if (copied.has(row.pokemonId)) continue;
      const p = mons.get(row.pokemonId);
      p.log = p.log.slice();
      copied.add(p.id);
    }
    if (step !== decision) saved.push({ step, rows });
    removeLatest(s, step);
  }
  if (!apply) return "";

  // Keep later records and schedule slots exactly as played. Rebuild just their
  // feed tails and prior empty-log flags so the next rewind still restores 300 rows.
  for (const { step, rows } of saved.reverse()) {
    step.hadFeed = !!s.pokemonLog;
    step.emptyLogs = [];
    for (const row of rows) {
      const p = mons.get(row.pokemonId);
      if (!p.log) step.emptyLogs.push(p.id);
      (p.log ||= []).unshift(row);
    }
    const feed = [...rows, ...(s.pokemonLog || [])];
    step.displaced = feed.slice(300);
    s.pokemonLog = feed.slice(0, 300);
  }
  if (equal(later[0].pending, decision.nextPending)) later[0].pending = decision.pending;
  if (decision.prior) state.battleRecords[state.battleRecords.findIndex(r => r.id === decision.recordId)] = structuredClone(decision.prior);
  else state.battleRecords = state.battleRecords.filter(r => r.id !== decision.recordId);
  schedule.generatedBattles[schedule.generatedBattles.findIndex(m => m.id === decision.matchId)] = structuredClone(decision.match);
  for (const p of state.pokemonRecords || []) {
    if (!copied.has(p.id)) continue;
    const log = mons.get(p.id).log;
    if (log) p.log = log;
    else delete p.log;
  }
  if (s.pokemonLog) state.pokemonLog = s.pokemonLog;
  else delete state.pokemonLog;
  return "";
}

// Simulation saves add a single batch, with one stat row per participant per
// match. Derive the inverse from the accepted diff, never from displacedIds.
function captureSimulation(before, after, entry) {
  const a = before.state, b = after.state, key = a.series + ":G" + a.gym;
  if (!inBattles(a) || !inBattles(b) || b.series !== a.series || b.gym !== a.gym || activeResult(b)
    || !equal(a.moneyLedger, b.moneyLedger)) return;
  const count = (b.battleRecords || []).length - (a.battleRecords || []).length;
  if (count < 0) {
    // The original Battle screen also removes a batch. Close its checkpoint
    // only when the exact records, slots and stat history have been restored.
    const step = after.undoFoundation?.decisions.findLast(d => d.type === "undoBattleSimulation" && d.status === "available" && d.key === key);
    if (!step || count !== -step.matches.length || simulationSignature(a, key) !== step.expected ||
      simulationSignature(b, key) !== step.before) return;
    entry.linkedDecisionId = step.id;
    step.status = "undone";
    const original = b.log.find(row => row.id === step.id);
    if (original) Object.assign(original, { undone: true, undoneAt: entry.timestamp });
    return;
  }
  if (!count || count !== entry.quantity || !equal(b.battleRecords.slice(count), a.battleRecords || [])) return;
  const records = b.battleRecords.slice(0, count), batch = records[0].simulation?.id;
  const schedule = a.battleSchedules?.[key]?.generatedBattles;
  if (!batch || (entry.simulationId && entry.simulationId !== batch) || !schedule || new Set(b.battleRecords.map(r => r.id)).size !== b.battleRecords.length ||
    new Set(schedule.map(m => m.id)).size !== schedule.length || (a.battleRecords || []).some(r => r.simulation?.id === batch)) return;
  const expected = schedule.slice(), matches = [], stats = [];
  for (const r of records) {
    const i = expected.findIndex(m => m.id === r.scheduledBattleId), match = expected[i];
    if (!r.id || !match || match.battleRecordId || match.status === "Completed" || !pair(match, r)
      || r.simulation?.id !== batch || r.simulation.count !== count || r.simulation.previousStatus !== match.status
      || r.series !== a.series || r.gym !== a.gym || r.createdAt !== r.updatedAt || ![r.player1Id, r.player2Id].includes(r.winnerId)
      || !Array.isArray(r.player1Pokemon) || !Array.isArray(r.player2Pokemon)) return;
    matches.push(structuredClone(match));
    expected[i] = { ...match, status: "Completed", battleRecordId: r.id };
    for (const stat of [...r.player1Pokemon, ...r.player2Pokemon]) {
      if (stat?.pokemonId) stats.push({ id: stat.pokemonId, notes: (stat.kos || 0) + " KOs, " + (stat.deaths || 0) + " deaths from " + r.battleLabel });
    }
  }
  if (!equal(expected, b.battleSchedules?.[key]?.generatedBattles) || stats.length > 300) return;
  const feed = a.pokemonLog || [], rows = (b.pokemonLog || []).slice(0, stats.length);
  if (rows.length !== stats.length || !equal([...rows, ...feed].slice(0, 300), b.pokemonLog || [])
    || new Set(rows.map(row => row.id)).size !== rows.length) return;
  const byMon = new Map(), emptyLogs = [];
  for (const [i, stat] of stats.reverse().entries()) {
    const row = rows[i];
    if (!row.id || row.simulationId !== batch || row.pokemonId !== stat.id || row.notes !== stat.notes ||
      row.action !== "Stat Edited" || row.series !== a.series || row.gym !== a.gym) return;
    if (!byMon.has(stat.id)) byMon.set(stat.id, []);
    byMon.get(stat.id).push(row);
  }
  const previous = new Map((a.pokemonRecords || []).map(p => [p.id, p]));
  for (const p of b.pokemonRecords || []) {
    const old = previous.get(p.id), added = byMon.get(p.id);
    if (!old || !equal(p.log || [], [...(added || []), ...(old.log || [])])) return;
    if (added && !old.log) emptyLogs.push(p.id);
    previous.delete(p.id);
    byMon.delete(p.id);
  }
  if (previous.size || byMon.size) return;
  (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({
    id: entry.id, type: "undoBattleSimulation", status: "available", playerId: "", series: a.series, gym: a.gym, key,
    matches, statCount: rows.length, emptyLogs, displaced: feed.slice(300 - rows.length), hadFeed: !!a.pokemonLog,
    pending: a.pendingBattle, nextPending: b.pendingBattle, before: simulationSignature(a, key), expected: simulationSignature(b, key)
  });
}

function simulationSignature(s, key) {
  return digest([s.battleRecords, s.battleSchedules?.[key]?.generatedBattles, s.pokemonLog || [],
    (s.pokemonRecords || []).map(p => [p.id, p.log || []])]);
}

function simulationReason(game, d) {
  const s = game.state;
  if (!inBattles(s) || activeResult(s) || s.series !== d.series || s.gym !== d.gym) return "Return to Rival Battles first.";
  return simulationSignature(s, d.key) === d.expected ? "" : "The simulated results, schedule or stat history changed. Undo later changes first.";
}

function reverseSimulation(s, d) {
  s.battleRecords.splice(0, d.matches.length);
  const schedule = s.battleSchedules[d.key].generatedBattles;
  for (const match of d.matches) schedule[schedule.findIndex(m => m.id === match.id)] = structuredClone(match);
  for (const row of (s.pokemonLog || []).splice(0, d.statCount)) {
    const p = s.pokemonRecords.find(p => p.id === row.pokemonId);
    p.log.shift();
    if (!p.log.length && d.emptyLogs.includes(p.id)) delete p.log;
  }
  if (d.displaced.length) s.pokemonLog.push(...structuredClone(d.displaced));
  if (!d.hadFeed && !s.pokemonLog?.length) delete s.pokemonLog;
  if (equal(s.pendingBattle, d.nextPending)) {
    if (d.pending) s.pendingBattle = structuredClone(d.pending);
    else delete s.pendingBattle;
  }
  return simulationSignature(s, d.key) === d.before;
}

module.exports = { capture, captureSimulation, simulationReason, reverseSimulation, reason: (game, decision) => correction(game, decision, false),
  reverse: (game, decision) => correction(game, decision, true) };
