'use strict';
(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./bulletin-quest-data'), require('./cash-income'), require('node:crypto'), require('./provisional-declaration-runtime'),require('./bulletin-gameplay'),require('./battle-replay'),require('./bulletin-predictions'),require('./bulletin-review'));
  else root.SagaBulletin = factory({bulletinQuestBank, bulletinQuestRewards}, root.SagaCashIncome, root.crypto, root.rivalSagaProvisionalDeclarationRuntime,root.SagaBulletinGameplay,root.SagaBattleReplay,root.SagaPredictions,root.SagaBulletinReview);
})(globalThis, function({bulletinQuestBank, bulletinQuestRewards}, cash, crypto, timing, gameplay, replay, predictions, review) {
  const rules = {
    ...gameplay.rules,
    ...replay.rules,
    ...predictions.rules,
    ...review.rules,
    'Help Me': e => e.services.some(v => v.locationId === 'graveyard' && v.sacrificeLocked && v.sacrifices?.length),
    'Research Assistant': e => e.locations >= 2,
    'Participant': e => e.wins.length >= 1,
    'Contender': e => e.wins.length >= 2,
    'Upcoming Rival': e => e.wins.length >= 3,
    'Be The Best': e => e.wins.length === 4 && e.games.length === 4,
    'New Power': e => e.games.some(g => g.fresh >= 1),
    'Fresh Blood': e => e.wins.some(g => g.fresh >= 2),
    'Road Warrior': e => e.wins.filter(g => g.fresh >= 3).length >= 2,
    'Rental Victory': e => e.wins.some(g => g.team.some(p => e.rentals.has(p.pokemonId))),
    'Clean Sweep': e => e.wins.some(g => g.alive === 6 && g.lost === 0 && g.opposingAlive === 0),
    'The Anchor': e => e.wins.some(g => g.alive === 1),
    'Challenge Mode': e => e.wins.some(g => g.team.length === 5),
    'Short-Handed': e => e.wins.filter(g => g.team.length === 5).length >= 2,
    'Flawless': e => e.losses.length >= 2 && e.losses[0] + e.losses[1] <= 2,
    'Ace In The Hole': e => e.wins.some(g => g.team.some(p => p.kos >= 3)),
    'One-Mon Army': e => e.wins.some(g => g.team.some(p => p.kos === 6) && g.team.filter(p => p.kos).length === 1),
    'MVP Award': e => [...e.totals.values()].some(n => n >= 10),
    'Franchise Player': e => e.games.length === 4 && e.games[0].team.some(p => e.games.every(g => g.team.some(r => r.pokemonId === p.pokemonId && r.kos > 0))),
    'Everybody Eats': e => e.totals.size === 6 && [...e.totals.values()].every(n => n >= 1),
    'No Passengers': e => e.totals.size > 0 && [...e.totals.values()].every(n => n >= 2)
  };
  const pool = Object.fromEntries(Object.entries(bulletinQuestBank).map(([tier, rows]) =>
    [tier, rows.filter(([title]) => Object.hasOwn(rules, title))]));
  function draw(exclude = [], random = n => Math.floor(Math.random() * n)) {
    const tiers = Object.keys(pool).filter(t => pool[t].some(([title]) => !exclude.includes(title)));
    const difficulty = tiers[random(tiers.length)];
    const options = pool[difficulty].filter(([title]) => !exclude.includes(title));
    const [title, description] = options[random(options.length)];
    return {id:crypto.randomUUID(), difficulty, title, description, reward:bulletinQuestRewards[difficulty], status:'active', completed:false, paid:false};
  }
  function evidence(s, v, game) {
    const id = v.playerId;
    const current = r => r && !r.undone && r.status !== 'undone' && r.series === s.series && Number(r.gym) === Number(s.gym);
    const mine = r => current(r) && r.playerId === id;
    const services = (s.actionServiceSessions || []).filter(mine);
    const rentals = new Set(services.filter(r => r.locationId === 'ranger-base').map(r => r.rental?.pokemon?.id).filter(Boolean));
    const acquired = new Set((s.rosterAcquisitions || []).filter(mine).map(r => r.pokemonId));
    const visits = timing.actionRecords(s,id);
    const start = visits.findIndex(r => r.id === v.actionVisitId);
    const later = v.priorVisitIds ? visits.filter(r => !v.priorVisitIds.includes(r.actionId||r.id)) :
      visits.filter((r,i) => r.type === 'route-exploration' ? r.createdAt > v.confirmedAt : start >= 0 && i > start);
    const locations = new Set(later.filter(r => !r.placeholder).map(r => r.locationId ||
      (r.type === 'route-exploration' ? 'routes' : '')).filter(key => key && key !== 'bulletin-board')).size;
    const games = [], opponents = new Set(), totals = new Map();
    for (const r of (s.battleRecords || []).filter(current)) {
      const side = r.player1Id === id ? 'player1' : 'player2', other = side === 'player1' ? 'player2' : 'player1';
      const opponent = r[other+'Id'];
      if (!r.id || !s.players.some(p => p.id === opponent) || r[side+'Id'] !== id || !opponent || opponent === id || opponents.has(opponent) || ![id,opponent].includes(r.winnerId)) continue;
      const team = r[side+'Pokemon'], opposing = r[other+'Pokemon'];
      if (!Array.isArray(opposing) || !opposing.length || !Array.isArray(team) || !team.length || team.some(p => !p?.pokemonId || !Number.isInteger(p.kos) || p.kos < 0) || new Set(team.map(p => p.pokemonId)).size !== team.length) continue;
      const matched=replay.matches(r,r.replay);
      const koLimit=matched?Math.max(opposing.length,opposing.reduce((n,p)=>n+Number(p.deaths||0),0)):opposing.length;
      if (team.reduce((sum,p) => sum+p.kos,0) > koLimit) continue;
      opponents.add(opponent);
      for (const p of team) totals.set(p.pokemonId,(totals.get(p.pokemonId)||0)+p.kos);
      const survivors = rows => Array.isArray(rows) && rows.length && rows.every(p => typeof p?.alive === 'boolean') ? rows.filter(p => p.alive).length : NaN;
      const alive = survivors(team);
      const report=matched?r.replay.reports[side==='player1'?0:1]:null;
      games.push({replay:report,opposingReport:matched?r.replay.reports[side==='player1'?1:0]:null,opponent,battleId:r.scheduledBattleId,team, alive, lost:team.length-alive, opposingAlive:survivors(opposing), won:r.winnerId === id, fresh:team.filter(p => acquired.has(p.pokemonId)).length});
    }
    const wins = games.filter(g => g.won);
    const e = {games,wins,services,rentals,locations,totals,losses:wins.map(g => g.lost).filter(Number.isFinite).sort((a,b)=>a-b)};
    if (v.quests.some(q=>Object.hasOwn(replay.rules,q.title))) Object.assign(e,replay.inspect(e));
    if (v.quests.some(q=>Object.hasOwn(gameplay.rules,q.title))) Object.assign(e,gameplay.inspect(s,v,e,current,game));
    if(v.quests.some(q=>Object.hasOwn(predictions.rules,q.title)))e.predictions=predictions.inspect(s,v,e,game);
    return e;
  }
  function apply(s, changes) {
    for (const {session,ledger,log,remove} of changes) {
      const player = s.players.find(p => p.id === session.playerId);
      const visit = s.bulletinBoardSessions.find(v => v.id === session.id);
      if (!player || !visit) continue;
      Object.assign(visit,structuredClone(session));
      if (ledger && !s.moneyLedger?.some(l => l.id === ledger.id)) {
        player.balance += ledger.amount;
        (s.moneyLedger ||= []).unshift(structuredClone(ledger));
        (s.log ||= []).unshift(structuredClone(log));
      }
      if (remove) {
        const row = s.moneyLedger?.find(l => l.id === remove);
        if (row) player.balance -= row.amount;
        s.moneyLedger = (s.moneyLedger || []).filter(l => l.id !== remove);
        s.log = (s.log || []).filter(l => l.ledgerEntryId !== remove);
      }
    }
  }
  function reconcile(s, now, phase, visits = s.bulletinBoardSessions || [], onlyTitle, game) {
    const changes = [];
    for (const visit of visits) {
      if (!visit?.quests?.length || visit.series !== s.series || Number(visit.gym) !== Number(s.gym) || !['active','completed'].includes(visit.status)) continue;
      const player = s.players.find(p => p.id === visit.playerId);
      if (!player || !Number.isSafeInteger(player.balance)) continue;
      if(visit.confirmed && predictions.capture(s,visit,game))changes.push({session:structuredClone(visit)});
      const e = visit.confirmed && evidence(s,visit,game);
      for (let i=0;i<visit.quests.length;i++) {
        const old = visit.quests[i];
        if (onlyTitle && old.title!==onlyTitle) continue;
        if (gameplay.needsSpecies(old.title) && !gameplay.ready()) continue;
        if (old.paid && !old.automatic || !old.automatic && (old.status || 'active') !== 'active') continue;
        if (!bulletinQuestBank[old.difficulty]?.some(([t,d]) => t === old.title && d === old.description)) continue;
        const supported = Object.hasOwn(rules,old.title);
        if (supported && Boolean(e && rules[old.title](e,old)) === Boolean(old.paid)) continue;
        const session = structuredClone(visit), q = session.quests[i];
        const change = {session};
        if (!supported) {
          const options = pool[q.difficulty];
          const [title,description] = options.find(([t]) => !session.quests.some(r => r.title === t)) || options[0];
          Object.assign(q,{title,description,reward:bulletinQuestRewards[q.difficulty]});
        }
        const earned = Boolean(e && rules[q.title](e,q));
        if (earned === Boolean(q.paid)) {
          if (q.title === old.title) continue;
        } else if (earned) {
          const income = cash.quote(s,player.id,bulletinQuestRewards[q.difficulty]);
          const common = {playerId:player.id,series:s.series,gym:s.gym,phase,timestamp:now,bulletinBoardSessionId:session.id,questId:q.id,actionVisitId:session.actionVisitId};
          const id = crypto.randomUUID();
          change.ledger = {...common,...income,id,direction:'gain',sourceType:'bulletin-board-quest',sourceLabel:q.title,balanceBefore:player.balance,balanceAfter:player.balance+income.amount};
          change.log = {...common,id:crypto.randomUUID(),player:player.name,action:'phase',category:'action',type:'bulletin-quest-complete',item:q.title+' completed · $'+income.amount,ledgerEntryId:id,undoable:false};
          Object.assign(q,{reward:income.amount,automatic:true,completed:true,status:'completed',paid:true,completedAt:now,ledgerEntryId:id});
        } else {
          change.remove = q.ledgerEntryId;
          delete q.completedAt;
          delete q.ledgerEntryId;
          delete q.automatic;
          Object.assign(q,{reward:bulletinQuestRewards[q.difficulty],completed:false,status:'active',paid:false});
        }
        session.completedAll = session.quests.length === 3 && session.quests.every(r => r.paid);
        session.status = session.completedAll ? 'completed' : 'active';
        session.freeNextGymVisit = session.completedAll;
        apply(s,[change]);
        changes.push(change);
      }
    }
    return changes;
  }
  function progress(q,e) {
    if (q.paid) return 'Paid';
    if (q.status !== 'active') return '';
    if(review.supported(q))return q.review?.status==='pending'?'With host':q.review?.status==='returned'?'Try again':'Submit to host';
    if(Object.hasOwn(predictions.rules,q.title)){
      if(q.watch)return 'Waiting for roll';
      if(q.lastRoll)return 'Predict again';
      if(q.calls)return q.calls.length+' locked';
      if(q.pick)return 'Locked';
      return 'Open quest';
    }
    const wins = {Participant:1, Contender:2, 'Upcoming Rival':3, 'Be The Best':4}[q.title];
    if (wins) return e.wins.length + '/' + wins + (wins === 1 ? ' win' : ' wins');
    if (q.title === 'Research Assistant') return e.locations + '/2 locations';
    if (q.title === 'MVP Award') return Math.max(0,...e.totals.values()) + '/10 KOs';
    if (q.title === 'Everybody Eats') return [...e.totals.values()].filter(n=>n>0).length + '/6 scored';
    if (q.title==='Overtime') return e.effects.size+'/5 effects';
    if (q.title==='Regional Scout') return e.routes+'/2 routes';
    if (q.title==='First Come, First Served') return e.firstRolls+'/2 encounters';
    if (q.title==='Hit List' || q.title==='Bully') return e.targets.size+'/'+(q.title==='Bully'?4:2)+' rivals';
    if (q.title==='High Roller' || q.title==='Hot Streak') return e.corner+'/'+(q.title==='Hot Streak'?3:2)+' games';
    if (q.title==='Raw Talent') return e.usedSince ? 'Effect used' : 'Until Gym end';
    if (Object.hasOwn(replay.rules,q.title)) {
      if (q.title==='Status Student') return e.conditions.size+'/2 statuses';
      if (q.title==='Status Master') return ['psn','slp','par','brn'].filter(c=>e.conditions.has(c)).length+'/4 statuses';
      if (q.title==='Four Leads') return new Set(e.plays.map(p=>p.lead)).size+'/4 leads';
      if (q.title==='Blitzkrieg') return e.fast.length+'/2 fast wins';
      if (q.title==='All Gas') return e.victories.filter(p=>!p.statusMove && !p.unknownMove).length+'/2 wins';
      return e.plays.length ? e.plays.length+' replay'+(e.plays.length===1?'':'s') : 'Needs replay';
    }
    return 'Tracking';
  }
  return {draw,pool,reconcile,apply,evidence,progress};
});
