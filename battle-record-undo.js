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

function reason(game, decision) {
  const s = game.state;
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

function reverse(s, decision) {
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
module.exports = { capture, reason, reverse };
