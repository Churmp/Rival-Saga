(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./perk-runtime'), require('./team-rule-context'));
  else root.SagaPartyLevels = factory(root.SagaPerkRuntime, root.SagaTeamRuleContext);
})(globalThis, function (perks, teams) {
  'use strict';

  function isPartyLevel(buff) {
    return buff.sourceType === 'party-level-perk';
  }

  function lostWhenBenched(buff) {
    return isPartyLevel(buff) && ['pokerus', 'homegrown'].includes(buff.perkId);
  }

  function party(state, series, gym, playerId, archive) {
    const ids = perks.registeredPartyIds(state, series, gym, playerId, archive);
    if (!ids) {
      throw Error('Restore the locked party for ' + series + ' Gym ' + gym + ' before settling party Levels.');
    }
    return new Set(ids);
  }

  function specialistRecipients(state, playerId, brought, typesForSpecies) {
    const recipients = new Set();
    if (brought.size < 4) return recipients;
    const slots = state.battleTeams?.[state.series + ':G' + state.gym]?.[playerId]?.lockedSlots || [];
    const membersByType = new Map();
    for (const id of brought) {
      const slot = slots.find(entry => entry.pokemonRecordId === id);
      const types = slot && typesForSpecies(perks.lockedBattleSpecies(slot));
      if (!types?.length) throw Error('Restore the locked Battle Party forms before settling Specialist Bonus.');
      for (const type of types) {
        const members = membersByType.get(type) || new Set();
        members.add(id);
        membersByType.set(type, members);
      }
    }
    for (const members of membersByType.values()) {
      if (members.size >= 4) for (const id of members) recipients.add(id);
    }
    return recipients;
  }

  function ironWallRecipients(state, playerId, brought) {
    const recipients = new Set(brought);
    const lineupSize = teams.lineupSize(state,playerId);
    const fixedSize = teams.lineupSize(state) !== 6 || brought.size > lineupSize;
    for (const battle of state.battleRecords || []) {
      if (battle.undone || battle.series !== state.series || Number(battle.gym) !== Number(state.gym)) continue;
      const side = battle.player1Id === playerId ? 1 : battle.player2Id === playerId ? 2 : 0;
      if (!side) continue;
      const entries = battle['player' + side + 'Pokemon'];
      if (!Array.isArray(entries) || !entries.length || entries.length > brought.size ||
          (fixedSize && entries.length !== lineupSize) ||
          new Set(entries.map(entry => entry?.pokemonId)).size !== entries.length ||
          entries.some(entry => !brought.has(entry?.pokemonId) || !perks.recordedKoCount(entry.kos))) {
        throw Error('Restore the participating Pokémon and their KO counts before settling Iron Wall.');
      }
      for (const entry of entries) if (entry.kos > 0) recipients.delete(entry.pokemonId);
    }
    return recipients;
  }

  function plan(state, archive, now, typesForSpecies, battleState = state) {
    const changes = new Map();
    const rentals = teams.rentals(state);
    const rentalIds = new Set(rentals.map(p => p.id));
    const records = [...(state.pokemonRecords || []), ...rentals];
    const grantOwners = new Set(records.flatMap(p => (p.effectBuffs || []).filter(lostWhenBenched).map(buff => buff.sourcePlayerId)));
    const gym = Number(state.gym);
    const order = state.seriesOrder || [];
    const previousSeries = gym > 1 ? state.series : order[order.indexOf(state.series) - 1];
    const choices = typeof module === 'object' && module.exports ? require('./perk-battle-choices') : globalThis.SagaBattlePerkChoices;
    for (const player of state.players) {
      const benchChoice = choices.choice(battleState, player.id, 'bench-warmer');
      if (!benchChoice) {
        const available = choices.options(battleState, player.id, 'bench-warmer', archive);
        if (available?.missing) throw Error(player.name + ' can pass on Bench Warmer in the Perks panel, or restore the registered party to choose recipients.');
        if (available) throw Error(player.name + ' must choose Bench Warmer recipients or pass in the Perks panel before Gym payment.');
      }
      const benchIds = benchChoice?.pokemonIds || [];
      const pokerus = perks.has(state, player.id, 'pokerus');
      const homegrown = perks.has(state, player.id, 'homegrown');
      const specialist = perks.has(state, player.id, 'specialist-bonus');
      const ironWall = perks.has(state, player.id, 'iron-wall');
      const ownsLevel = buff => lostWhenBenched(buff) && buff.sourcePlayerId === player.id;
      if (!pokerus && !homegrown && !specialist && !ironWall && !benchIds.length && !grantOwners.has(player.id)) continue;

      const brought = party(state, state.series, gym, player.id, archive);
      if (benchIds.length) {
        const eligible = teams.activeRoster(battleState, player.id);
        if (benchIds.some(id => brought.has(id) || !eligible.some(p => p.id === id) || !records.some(p => p.id === id)))
          throw Error('Undo the Bench Warmer choice and select eligible benched Pokémon.');
      }
      const previous = homegrown && brought.size >= 3 && previousSeries
        ? party(state, previousSeries, gym > 1 ? gym - 1 : 9, player.id, archive) : new Set();
      const returning = new Set([...brought].filter(id => previous.has(id)));
      const specialistIds = specialist && specialistRecipients(battleState, player.id, brought, typesForSpecies);
      const ironWallIds = ironWall && ironWallRecipients(battleState, player.id, brought);
      for (const pokemon of records) {
        const buffs = pokemon.effectBuffs || [];
        const remove = brought.has(pokemon.id) ? [] : buffs.flatMap((buff, index) => ownsLevel(buff) ? [{buff, index}] : []);
        const add = [];
        const grants = [];
        if (pokerus && brought.has(pokemon.id)) grants.push(['pokerus', 'Pokerus', 1]);
        if (homegrown && returning.size >= 3 && returning.has(pokemon.id)) grants.push(['homegrown', 'Homegrown', 1]);
        if (specialistIds && specialistIds.has(pokemon.id)) grants.push(['specialist-bonus', 'Specialist Bonus', 1]);
        if (ironWallIds && ironWallIds.has(pokemon.id)) grants.push(['iron-wall', 'Iron Wall', 2]);
        if (benchIds.includes(pokemon.id)) grants.push(['bench-warmer', 'Bench Warmer', benchIds.length === 1 ? 2 : 1]);
        for (const [perkId, name, amount] of grants) {
          const id = JSON.stringify([perkId, state.series, gym, player.id, pokemon.id]);
          if (buffs.some(buff => buff.id === id)) continue;
          add.push({id, type: 'levelBonus', amount, label: name + ' +' + amount + (amount === 1 ? ' Level' : ' Levels'), sourceName: name,
            sourceType: 'party-level-perk', sourcePlayerId: player.id, perkId, status: 'active',
            duration: 'permanent', clearable: true, series: state.series, gym, createdAt: now});
        }
        if (!add.length && !remove.length) continue;
        const change = changes.get(pokemon.id) || {pokemonId: pokemon.id, add: [], remove: [], hadBuffs: Array.isArray(pokemon.effectBuffs)};
        if (rentalIds.has(pokemon.id)) change.rental = true;
        change.add.push(...add);
        change.remove.push(...remove);
        changes.set(pokemon.id, change);
      }
    }
    for (const change of changes.values()) change.remove.sort((a, b) => a.index - b.index);
    return [...changes.values()];
  }

  function apply(state, changes, reverse = false) {
    if (!changes?.length) return state;
    const includesRentals = changes.some(change => change.rental);
    const records = new Map((state.pokemonRecords || []).map(p => [p.id, p]));
    if (includesRentals) for (const rental of teams.rentals(state)) records.set(rental.id, rental);
    for (const change of reverse ? [...changes].reverse() : changes) {
      const pokemon = records.get(change.pokemonId);
      if (!pokemon) throw Error('Restore the affected Pokémon before correcting its party Levels.');
      let buffs = [...(pokemon.effectBuffs || [])];
      if (reverse) {
        const intact = change.add.every(added => {
          const current = buffs.find(buff => buff.id === added.id);
          return current && Object.keys(current).length === Object.keys(added).length &&
            Object.entries(added).every(([key, value]) => current[key] === value ||
              (Array.isArray(value) && Array.isArray(current[key]) && current[key].length === value.length &&
                value.every((entry, index) => entry === current[key][index])));
        });
        if (!intact || change.remove.some(row => buffs.some(buff => buff.id === row.buff.id))) {
          throw Error('Reverse later changes to the party Levels first.');
        }
        buffs = buffs.filter(buff => !change.add.some(added => added.id === buff.id));
        for (const row of change.remove) buffs.splice(row.index, 0, row.buff);
      } else {
        buffs = buffs.filter(buff => !change.remove.some(row => row.buff.id === buff.id)).concat(change.add);
      }
      const updated = {...pokemon, effectBuffs: buffs};
      if (reverse && !change.hadBuffs && !buffs.length) delete updated.effectBuffs;
      records.set(pokemon.id, updated);
    }
    const next = {...state, pokemonRecords: (state.pokemonRecords || []).map(p => records.get(p.id))};
    if (includesRentals) {
      const changed = new Set(changes.filter(change => change.rental).map(change => change.pokemonId));
      if (state.actionServiceSessions) next.actionServiceSessions = state.actionServiceSessions.map(session => {
        const rental = session.rental;
        return changed.has(rental?.pokemon?.id) ? {...session, rental: {...rental, pokemon: records.get(rental.pokemon.id)}} : session;
      });
      for (const key of ['secretRentals', 'loanerAssignments']) {
        if (!state[key]) continue;
        next[key] = Object.fromEntries(Object.entries(state[key]).map(([id, row]) => [id,
          changed.has(row.pokemon?.id) ? {...row, pokemon: records.get(row.pokemon.id)} : row]));
      }
    }
    return next;
  }

  return {plan, apply, isPartyLevel, lostWhenBenched};
});
