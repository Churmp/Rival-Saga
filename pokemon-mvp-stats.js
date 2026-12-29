(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory();
  else root.SagaPokemonMvpStats=factory();
})(globalThis,function(){
'use strict';
function calculateMvpScore(pokemon) {
  return (pokemon.kills * 3)
    + (pokemon.battlesWon * 2)
    + (pokemon.gymsBrought * 1)
    + (pokemon.gymsOnRoster * 0.5)
    - (pokemon.deaths * 2)
    - (pokemon.battlesLost * 1)
    - (pokemon.gymsBenched * 0.5);
}

function compareByMvp(a,b) {
  return calculateMvpScore(b)-calculateMvpScore(a) || b.kills-a.kills || a.name.localeCompare(b.name);
}

function gymMvps(state) {
  const stats=derivePokemonStats(state,{series:state.series,gym:state.gym});
  const mvps=new Map();
  for(const row of stats.values()){
    const best=mvps.get(row.trainerId);
    if(!best || compareByMvp(row,best)<0)mvps.set(row.trainerId,row);
  }
  return mvps;
}

function parsePhaseKey(key) {
  const [series, gymToken] = String(key || "").split(":G");
  return { series, gym: Number(gymToken || 0) };
}

function emptyPokemonStats(pokemon) {
  return {
    ...pokemon,
    kills: 0,
    deaths: 0,
    gymsBrought: 0,
    gymsBenched: 0,
    gymsOnRoster: 0,
    battlesWon: 0,
    battlesLost: 0
  };
}

function derivePokemonStats(state, scope = {}) {
  const stats = new Map((state.pokemonRecords || []).map((pokemon) => [pokemon.id, emptyPokemonStats(pokemon)]));
  const phaseMap = new Map();
  const includePhase = (series, gym) => (!scope.series || scope.series === "all" || series === scope.series)
    && (!scope.gym || scope.gym === "all" || Number(gym) === Number(scope.gym));
  const ensurePhasePokemon = (phase, pokemonId) => {
    if (!pokemonId) return null;
    if (!phase.has(pokemonId)) phase.set(pokemonId, { rostered: false, brought: false });
    return phase.get(pokemonId);
  };

  Object.entries(state.battleTeams || {}).forEach(([key, teams]) => {
    const { series, gym } = parsePhaseKey(key);
    if (!series || !includePhase(series, gym)) return;
    const everyTeamLocked = state.players.every((player) => teams?.[player.id]?.locked);
    if (!everyTeamLocked) return;
    const phase = phaseMap.get(key) || new Map();
    Object.values(teams || {}).forEach((team) => {
      if (!team?.locked) return;
      (team.roster || []).forEach((entry) => {
        const item = ensurePhasePokemon(phase, typeof entry === "string" ? entry : entry.pokemonId);
        if (item) item.rostered = true;
      });
      (team.selected || []).forEach((pokemonId) => {
        const item = ensurePhasePokemon(phase, pokemonId);
        if (item) {
          item.rostered = true;
          item.brought = true;
        }
      });
    });
    phaseMap.set(key, phase);
  });

  (state.battleRecords || [])
    .filter((record) => !record.undone && includePhase(record.series, record.gym))
    .forEach((record) => {
    const phaseKey = `${record.series}:G${record.gym}`;
    const phase = phaseMap.get(phaseKey) || new Map();
    const markRoster = (entry) => {
      const item = ensurePhasePokemon(phase, typeof entry === "string" ? entry : entry.pokemonId);
      if (item) item.rostered = true;
    };
    const markBattle = (entry, playerId) => {
      const stat = stats.get(entry.pokemonId);
      const phaseStat = ensurePhasePokemon(phase, entry.pokemonId);
      if (phaseStat) {
        phaseStat.rostered = true;
        phaseStat.brought = true;
      }
      if (!stat) return;
      stat.kills += Number(entry.kos || 0);
      stat.deaths += Number(entry.deaths || 0);
      if ((record.familyBusinessOriginal?.winnerId || record.winnerId) === playerId) stat.battlesWon += 1;
      else stat.battlesLost += 1;
    };

    const player1Roster = record.player1Roster?.length ? record.player1Roster : record.player1Pokemon || [];
    const player2Roster = record.player2Roster?.length ? record.player2Roster : record.player2Pokemon || [];
    player1Roster.forEach(markRoster);
    player2Roster.forEach(markRoster);
    (record.player1Pokemon || []).forEach((entry) => markBattle(entry, record.player1Id));
    (record.player2Pokemon || []).forEach((entry) => markBattle(entry, record.player2Id));
    phaseMap.set(phaseKey, phase);
    });

  phaseMap.forEach((phase) => {
    phase.forEach((phaseStat, pokemonId) => {
      const stat = stats.get(pokemonId);
      if (!stat || !phaseStat.rostered) return;
      stat.gymsOnRoster += 1;
      if (phaseStat.brought) stat.gymsBrought += 1;
      else stat.gymsBenched += 1;
    });
  });

  return stats;
}

function compareByKos(a,b) {
  return b.kills-a.kills || calculateMvpScore(b)-calculateMvpScore(a);
}

function topFiveKoOwners(state) {
  const leaders=Array.from(derivePokemonStats(state).values()).sort(compareByKos).slice(0,5);
  return new Set(leaders.filter(p=>p.status!=='Released' && p.rosterType!=='Released').map(p=>p.trainerId));
}
function koOwnerLookup(state) {
  let owners;
  return playerId=>(owners ||= topFiveKoOwners(state)).has(playerId);
}
return {koOwnerLookup,compareByMvp,gymMvps,calculateMvpScore,parsePhaseKey,emptyPokemonStats,derivePokemonStats,compareByKos,topFiveKoOwners};
});
