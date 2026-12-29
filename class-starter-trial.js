'use strict';
const {isDeepStrictEqual: equal} = require('node:util');
const history = require('./completed-battle-targets');
const timing = require('./provisional-declaration-runtime');
const {lockedBattleSpecies, recordedKoCount} = require('./perk-runtime');
const starterBases = new Set(Object.values(require('./class-acquisition-pokemon').starterPools).flat());

function starterSpecies(name) {
  const dex = require('pokemon-showdown').Dex.species;
  let species = dex.get(require('./pokemon-identity').normalizePokemonApiName(name));
  if (!species.exists) throw Error('Starter Trial needs the species recorded at Team Lock.');
  while (species.exists) {
    if (starterBases.has(species.baseSpecies)) return true;
    if (!species.prevo && species.baseSpecies !== species.name) species = dex.get(species.baseSpecies);
    else species = dex.get(species.prevo);
  }
  return false;
}

function qualifying(game, playerId, completed) {
  const s = game.state, gymKey = s.series + ':G' + s.gym;
  const team = s.battleTeams?.[gymKey]?.[playerId];
  const totals = new Map();
  let missingKOs = false;
  for (const battle of s.battleRecords.filter(b => completed.battleRecordIds.includes(b.id) && !b.undone)) {
    for (const side of [1, 2]) {
      if (battle['player' + side + 'Id'] !== playerId) continue;
      for (const entry of battle['player' + side + 'Pokemon']) {
        const slots = team?.lockedSlots?.filter(slot => slot.pokemonRecordId === entry.pokemonId);
        if (!team?.locked || slots?.length !== 1) throw Error('Starter Trial needs the locked Battle team.');
        if (!starterSpecies(lockedBattleSpecies(slots[0]))) continue;
        if (!recordedKoCount(entry.kos)) missingKOs = true;
        totals.set(entry.pokemonId, (totals.get(entry.pokemonId) || 0) + Number(entry.kos));
      }
    }
  }
  if (totals.size < 2) return [];
  if (missingKOs) throw Error('Record each brought starter’s KOs before ending the Gym.');
  return [...totals].filter(([, kos]) => kos >= 5);
}

function partnerTotals(game, playerId, completion, partnerId) {
  const party = completion.partyByPlayer.find(row => row.playerId === playerId);
  if (!party?.pokemonIds.includes(partnerId)) return [];
  let kos = 0;
  for (const battle of game.state.battleRecords.filter(b => completion.source.battleRecordIds.includes(b.id) && !b.undone)) {
    for (const side of [1,2]) {
      if (battle['player'+side+'Id'] !== playerId) continue;
      const partner = battle['player'+side+'Pokemon'].find(p => p.pokemonId === partnerId);
      if (!partner) continue;
      if (!recordedKoCount(partner.kos)) throw Error('Record the Partner’s KOs before ending the Gym.');
      kos += Number(partner.kos);
    }
  }
  return [[partnerId,kos]];
}

function settle(game, previous, patch, now, bond = false) {
  const label = bond ? 'Partner Bond' : 'Starter Trial', type = bond ? 'partner-bond' : 'starter-trial';
  const field = bond ? 'partnerBonds' : 'starterTrials';
  const s = game.state;
  if (!previous || previous.series !== s.series || previous.gym !== s.gym || timing.phaseFor(s) !== 'shop'
    || timing.phaseStateRecord(previous)?.flowState === 'endGym' || timing.phaseStateRecord(s)?.flowState !== 'endGym') return;
  const awards = [];
  for (const p of previous.players || []) {
    const source = bond ? require('./class-ability-source').forNative(previous,p.id,'youngster.partner-bond')
      : require('./class-ability-source').forAbility(previous,p.id,'professor.starter-trial');
    if (!source?.record || (bond && !source.record.partnerPokemonId)) continue;
    const gymKey = s.series + ':G' + Number(s.gym);
    if (!game.battlePreparationReceipts?.some(r => r.gymId === gymKey && r.broughtPokemonByPlayer)) {
      const log = {id:type+'-review:' + require('node:crypto').randomUUID(), type:type+'-review',
        action:'class',category:'classes',playerId:p.id,playerIds:[p.id],series:s.series,gym:s.gym,phase:'shop',
        timestamp:now,item:label+' needs host review. This Gym has no saved Team Preview.',undoable:false};
      (s.log ||= []).unshift(log);
      (patch.log ||= []).push(log);
      continue;
    }
    const candidate = history.completionCandidate(game, s.series, s.gym);
    if (!candidate.ok || !equal(candidate.source, game.latestCompletedBattleTargets)) throw Error(label+' requires verified Battle results: ' + (candidate.reason || 'completed team history has changed.'));
    for (const [pokemonId, kos] of (bond ? partnerTotals(game,p.id,candidate,source.record.partnerPokemonId) : qualifying(game,p.id,candidate.source))) {
      const roster = bond ? require('./series-carryover-rules').candidates(s,p.id) : s.pokemonRecords;
      const owned = roster.filter(mon => mon.id === pokemonId && mon.trainerId === p.id && !['Released','Removed'].includes(mon.status));
      if (owned.length > 1) throw Error(label+' found duplicate roster identities.');
      if (!owned.length) continue;
      const mon = owned[0], sourceId = history.sourceId(candidate.source);
      if (!mon[field]?.some(row => row.sourceId === sourceId)) awards.push({mon, row:{
        sourceId, playerId:p.id, kos, classInstanceId:source.instanceId, series:s.series, gym:s.gym, rewardStatus:'pending'
      }});
    }
  }
  recordAwards(s,awards,patch,now,{type,field,label});
}

function recordAwards(s,awards,patch,now,{type,field,label}) {
  for (const {mon, row} of awards) {
    const before = mon[field] ?? null;
    mon[field] = [...(before || []), row];
    (patch.arena ||= []).push({path:['pokemonRecords', s.pokemonRecords.indexOf(mon), field], entityId:mon.id, before, after:structuredClone(mon[field])});
    const log = {id:type+':' + require('node:crypto').randomUUID(), type, action:'class', category:'classes',
      playerId:row.playerId, playerIds:[row.playerId], series:s.series, gym:s.gym, phase:'shop', timestamp:now,
      item:mon.name + ' earned '+label+' with ' + row.kos + ' KOs.', undoable:false};
    (s.log ||= []).unshift(log);
    (patch.log ||= []).push(log);
  }
}

function snapshotConflict(previous, incoming, bond = false) {
  const dragon=bond==='dragon-trial';
  const field=dragon?'dragonTrials':bond?'partnerBonds':'starterTrials', label=dragon?'Dragon Trial':bond?'Partner Bond':'Starter Trial';
  if (previous && (incoming.series !== previous.series || incoming.gym !== previous.gym)
    && previous.players?.some(p => require('./class-starter-trial-reward').recipients(previous,p.id,bond).length)) return 'Finish the pending '+label+' rewards before advancing.';
  const trials = s => new Map((s?.pokemonRecords || []).filter(p => p[field]?.length).map(p => [p.id,p[field]]));
  if (!equal(trials(previous),trials(incoming))) return label+' records require server resolution.';
  const buffs = s => new Map((s?.pokemonRecords || []).flatMap(p => {
    const grants = (p.effectBuffs || []).filter(b => b.sourceType === (dragon?'class-dragon-trial':bond?'class-partner-bond':'class-starter-trial'));
    return grants.length ? [[p.id,grants]] : [];
  }));
  return equal(buffs(previous),buffs(incoming)) ? '' : label+' development requires server resolution.';
}
module.exports = {settle, snapshotConflict, starterSpecies, recordAwards};
