'use strict';

function eligibleEntries(state, playerId) {
  const active = require('./team-rule-context').activeRoster(state, playerId);
  const legacy = (state.pokemonRecords || []).filter(p => p.trainerId === playerId
    && !['Released','Removed'].includes(p.status) && (p.rosterType || p.status) === 'Legacy');
  return [...new Set([...active, ...legacy])];
}

// Round entries and votes belong on the private Event procedure.
function publicRound(participants, round) {
  const submitted = participants.filter(id => Object.hasOwn(round.entries, id));
  const revealed = submitted.length === participants.length;
  return { category: round.category, submitted, voted: participants.filter(id => Object.hasOwn(round.votes, id)),
    entries: revealed ? participants.map(playerId => ({ playerId, pokemonId: round.entries[playerId] })) : [] };
}

function standings(participants, rounds) {
  if (participants.length !== 5 || new Set(participants).size !== 5 || rounds.length !== 5) throw Error('Rival Contest requires five Trainers and five rounds.');
  const totals = new Map(participants.map(id => [id, 0]));
  for (const round of rounds) {
    const owners = new Map(participants.map(id => [round.entries[id], id]));
    if (owners.size !== participants.length || [...owners.keys()].some(id => typeof id !== 'string' || !id)) throw Error('Incomplete Contest entries.');
    for (const voter of participants) {
      const owner = owners.get(round.votes[voter]);
      if (!owner || owner === voter) throw Error('Each Trainer must vote for another Trainer’s entry.');
      totals.set(owner, totals.get(owner) + 1);
    }
  }
  const scores = [...new Set(totals.values())].sort((a,b) => b-a);
  return participants.map(playerId => {
    const votes = totals.get(playerId), rank = scores.indexOf(votes) + 1;
    return { playerId, votes, rank, cash: [10000,7500,5000,3000,3000][rank-1],
      injection: rank <= 2 ? 'move-or-ability' : rank === 3 ? 'stab' : null, pokemonTierBonus: rank === 1 ? 2 : null };
  }).sort((a,b) => a.rank-b.rank);
}

const categories = ['The Real MVP', 'Most Wins', 'Most Deaths', 'Lowest-Tier Standout', 'Most Unexpected Hero'];

function correctable(game){
  const rows=(game.gymEventEngine?.procedures||[]).filter(r=>r.series===game.state.series&&r.gym===game.state.gym&&r.timing==='gym-opening');
  return rows.findLast((r,i)=>r.contest&&rows.slice(i+1).every(later=>['scheduled','cancelled-by-undo'].includes(later.status)));
}
function act(game, row, body, random, now) {
  let contest = structuredClone(row.contest);
  const rewards=require('./event-contest-rewards');
  if(['contest-pay','contest-inject','contest-reopen'].includes(body.command)||body.command==='contest-restart'&&contest?.prizes){
    game.state={...game.state,players:structuredClone(game.state.players),pokemonRecords:structuredClone(game.state.pokemonRecords),moneyLedger:[...(game.state.moneyLedger||[])]};
  }
  if (body.command === 'advance') {
    if (contest) throw Error(contest.results ? 'Settle the Contest rewards before advancing.' : 'Finish the current Contest round first.');
    const participants = game.state.players.map(p => p.id);
    if (participants.length !== 5 || participants.some(id => !eligibleEntries(game.state,id).length)) throw Error('Rival Contest needs five Trainers with eligible Pokémon.');
    const pool = [...categories], order = [];
    while (pool.length) order.push(pool.splice(Math.floor(random()*pool.length),1)[0]);
    contest = {participants, order, rounds:[]};
  } else if (!contest) throw Error('Open Rival Contest first.');
  if (body.command === 'contest-restart') {
    if(contest.prizes)rewards.reverse(game.state,contest,game);
    contest.rounds = [];
    delete contest.results;
  }
  let round = contest.rounds.at(-1);
  if(body.command==='contest-pay')rewards.pay(game.state,contest,row.id,now,random,game);
  else if(body.command==='contest-reopen')rewards.reopen(game.state,contest,body.playerId,game);
  else if(body.command==='contest-inject')rewards.inject(game,contest,row.id,body,now);
  else if (['advance','contest-restart'].includes(body.command)) {
    contest.rounds.push({category:contest.order[0], entries:{}, votes:{}});
  } else {
    const id = body.playerId;
    if (contest.results || !contest.participants.includes(id) || body.round !== contest.rounds.length) throw Error('This Contest decision is no longer current.');
    if (body.command === 'contest-enter') {
      if (Object.hasOwn(round.entries,id) || !eligibleEntries(game.state,id).some(p=>p.id===body.targetId)) throw Error('Select an eligible Pokémon for an open entry.');
      round.entries[id] = body.targetId;
    } else {
      if (Object.keys(round.entries).length !== 5 || Object.hasOwn(round.votes,id) || round.entries[id]===body.targetId || !Object.values(round.entries).includes(body.targetId)) throw Error('Vote for another Trainer’s revealed entry.');
      round.votes[id] = body.targetId;
      if (Object.keys(round.votes).length===5) {
        if (contest.rounds.length===5) contest.results=standings(contest.participants,contest.rounds);
        else contest.rounds.push({category:contest.order[contest.rounds.length],entries:{},votes:{}});
      }
    }
  }
  const complete=contest.prizes && contest.results.every(r=>!r.injection||contest.prizes[r.playerId].grant);
  const status=complete?'completed':contest.results?'awaiting-rewards':'contest-round';
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(p=>p.id===row.id?{...p,contest,status}:p)};
  if(body.command==='contest-reopen')return 'Contest injection choice reopened.';
  if(body.command==='contest-pay'){
    const bonuses=Object.values(contest.prizes).filter(p=>p.fightingDraw).map(p=>p.fightingDraw.pokemon.name);
    return (contest.bonusRoot?'Rival Contest cash awarded. Resolve the prize Pokémon.':'Rival Contest cash and prize Pokémon awarded.')+(bonuses.length?' Fighting Draw: '+bonuses.join(', ')+'.':'');
  }
  if(complete)return 'Rival Contest rewards complete.';
  if(body.command==='contest-inject')return 'Contest injection granted.';
  if (contest.results) return 'Rival Contest voting finished.';
  if (body.command==='contest-enter') return 'A Contest entry was locked.';
  if (body.command==='contest-vote') return 'A Contest vote was locked.';
  return 'Rival Contest opened.';
}
function view(row) {
  const c=row?.contest;
  return c ? {participants:c.participants,round:c.rounds.length,...publicRound(c.participants,c.rounds.at(-1)),results:c.results,paid:Boolean(c.prizes),claimed:Object.keys(c.prizes||{}).filter(id=>c.prizes[id].grant)} : null;
}
module.exports = { eligibleEntries, publicRound, standings, act, view, correctable };
