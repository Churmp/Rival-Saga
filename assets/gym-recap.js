// Read only the current Gym's delivered results. Never inspect team drafts or private sets.
globalThis.SagaGymRecap = (() => {
  'use strict';
  const esc = value => escapeHtml(String(value ?? ''));
  const cash = value => (value < 0 ? '−' : '') + '$' + formatMoney(Math.abs(value));
  const signed = value => (value > 0 ? '+' : '') + Number(value || 0);
  const inGym = row => row.series === state.series && Number(row.gym) === Number(state.gym) && !row.undone;
  const fees = row => (row.fullPaletteFee || 0) + (row.costumeFee || 0);
  const net = row => (row.totalGymPayout ?? row.moneyGained ?? 0) - fees(row);
  const trainer = row => livePlayerName(row.playerId,row.playerName || 'Trainer');
  const modifiers = {'type-tax':'Type Tax','sponsored-types':'Sponsored Types','clean-sweep':'Clean Sweep','prospect-showcase':'Prospect Showcase'};

  function sources(row) {
    const lines = [];
    let sum = 0;
    function line(label,amount,always=false) {
      if (!amount && !always) return;
      sum += amount || 0;
      lines.push(`<div><dt>${esc(label)}</dt><dd>${cash(amount || 0)}</dd></div>`);
    }
    const high = (row.highStakes || row.payout?.highStakes)?.bonus || 0;
    const income = row.incomePerkBonus || row.payout?.incomePerkBonus || 0;
    line('Battle earnings',(row.winBonus || 0) - income - high,true);
    line('Income Perk',income);
    line('High Stakes',high);
    line('Placement salary',row.placementSalary,true);
    line('Momentum',row.momentumMoney,true);
    const extras = [];
    for (const award of [...row.perkPayout || [], ...row.classPayout || [], ...row.modifierPayout || []]) {
      const name = modifiers[award.type] || award.name || 'Gym modifier';
      line(name,award.amount);
      if (award.badges) extras.push(name+' '+signed(award.badges)+' Badge'+(award.badges===1?'':'s'));
      if (award.momentum) extras.push(name+' '+signed(award.momentum)+' momentum');
    }
    line('Advance Payment',-row.cashIncome?.incomeReduction);
    line('Income rounding',-row.cashIncome?.roundingAdjustment);
    line('Full Palette',-row.fullPaletteFee);
    line('Costume Change',-row.costumeFee);
    line('Other payout adjustments',net(row)-sum);
    if (row.completionBadges) extras.unshift('Gym completion +'+row.completionBadges+' Badge');
    if (row.topTwoBonus) extras.push('Back-to-back top two +'+row.topTwoBonus+' SP');
    if (row.momentumAfter != null) extras.push('Momentum '+row.momentumAfter+' after payout');
    const other=(state.moneyLedger || []).filter(r=>inGym(r) && r.playerId===row.playerId &&
      ['battle','battle-results'].includes(r.phase) && !r.paymentId && r.sourceType!=='gym-payout');
    const more=other.length ? `<details><summary>Other Battle Phase transactions</summary><dl>${other.map(r=>
      `<div><dt>${esc(r.sourceLabel || 'Money change')}</dt><dd>${cash(r.direction==='spend'?-Math.abs(r.amount):r.amount)}</dd></div>`).join('')}</dl></details>` : '';
    return `<dl>${lines.join('')}</dl>${extras.length?`<p>${esc(extras.join(' · '))}</p>`:''}${more}`;
  }

  function standings(rows,paid,teams) {
    const compact=!teams;
    const tag = compact ? 'div' : 'button';
    const headings = `<span>Rank</span><span>Trainer</span>${compact?'':'<span class="gr-leader">Top KOs</span>'}<span>W–L</span><span>Diff</span><span title="Saga Points">SP</span><span>${paid?'Net pay':'Estimate'}</span>`;
    return `<div class="gr-standings"><div class="gr-row gr-columns">${headings}</div>
      ${rows.map((row,i)=>{
        const player = state.players.find(p=>p.id===row.playerId);
        const portrait = !compact && player && TrainerCoinUI.portrait(player);
        const best = teams?.get(row.playerId)?.[0];
        const attrs = compact ? '' : `type="button" data-recap-pick="${i}" aria-controls="gymRecapDetail"`;
        return `<${tag} class="gr-row" ${attrs}>
          <b>${esc(row.rank)}</b><strong>${portrait?`<img alt="" src="${esc(portrait)}">`:''}${esc(trainer(row))}</strong>
          ${compact?'':`<span class="gr-leader">${best?ClassScenes.sprite(best.name)+esc(best.name)+' · '+best.kos:'—'}</span>`}
          <span>${esc(row.record || row.wins+'–'+row.losses)}</span><span>${signed(row.differential)}</span>
          <span>${signed(row.sagaPointsAwarded)}</span><b>${!paid && row.perkPayoutPending?'Pending':cash(net(row))}</b>
        </${tag}>`;
      }).join('')}</div>`;
  }

  function matchStats(records) {
    const teams = new Map();
    for (const record of records) for (const side of ['player1','player2']) {
      const id = record[side+'Id'];
      if (!teams.has(id)) teams.set(id,new Map());
      const stats = teams.get(id);
      for (const mon of record[side+'Pokemon'] || []) {
        if (!mon.pokemonId || mon.brought===false) continue;
        const entry = stats.get(mon.pokemonId) || {name:mon.pokemonName || 'Pokémon',kos:0,faints:0,games:0};
        entry.games++;
        entry.kos += Number(mon.kos || 0);
        entry.faints += Number(mon.deaths ?? (mon.alive===false ? 1 : 0));
        stats.set(mon.pokemonId,entry);
      }
    }
    return new Map([...teams].map(([id,stats])=>[id,[...stats.values()].sort((a,b)=>b.kos-a.kos || a.faints-b.faints)]));
  }

  function party(entries=[]) {
    if (!entries.length) return '<p>No individual Pokémon stats were recorded for this Trainer.</p>';
    return `<div class="gr-party">${entries.map(mon=>`<div>${ClassScenes.sprite(mon.name)}
      <div><strong>${esc(mon.name)}</strong><small>${mon.games} battle${mon.games===1?'':'s'}</small></div>
      <div><b>${mon.kos} KO${mon.kos===1?'':'s'}</b><small>${mon.faints} faint${mon.faints===1?'':'s'}</small></div>
    </div>`).join('')}</div>`;
  }

  function changes(result,paid) {
    const rows = new Set();
    const mons = new Map(state.pokemonRecords.map(p=>[p.id,p]));
    const add = (id,text) => {
      const p = mons.get(id);
      if (p) rows.add(livePlayerName(p.trainerId,'Trainer')+' · '+(p.nickname || p.name)+' — '+text);
    };
    const start = state.phaseState?.[currentPhaseKey()]?.phaseHistory?.find(r=>r.phase==='battle')?.enteredAt ||
      (state.log || []).filter(r=>inGym(r) && r.phase==='battle' && r.type==='phase-advance').map(r=>r.timestamp).filter(Boolean).sort()[0];
    const duringBattle = r => inGym(r) && (r.phase ? ['battle','battle-results'].includes(r.phase) :
      start && (r.timestamp || r.createdAt) >= start);
    for (const row of state.pokemonLog || []) {
      if (!duringBattle(row) || !row.action || row.action==='Stat Edited') continue;
      rows.add(livePlayerName(row.trainerId,'Trainer')+' · '+(row.pokemonName || 'Pokémon')+' — '+row.action);
    }
    for (const mon of mons.values()) for (const buff of mon.effectBuffs || []) {
      if (buff.status!=='active' || !(duringBattle(buff) || (paid && inGym(buff) && buff.createdAt===result.finalizedAt))) continue;
      if (buff.label || buff.sourceName) add(mon.id,buff.label || buff.sourceName);
    }
    for (const change of result.partyLevels || []) {
      const names={pokerus:'Pokerus',homegrown:'Homegrown','specialist-bonus':'Specialist Bonus','iron-wall':'Iron Wall','bench-warmer':'Bench Warmer'};
      for (const id of change.gained || []) {
        if (!mons.get(change.pokemonId)?.effectBuffs?.some(b=>inGym(b) && b.perkId===id && b.status==='active'))
          add(change.pokemonId,'Gained '+(names[id] || 'a party level bonus'));
      }
      for (const id of change.lost || []) add(change.pokemonId,'Lost '+(names[id] || 'a party level bonus'));
    }
    for (const row of result.fieldResearch || []) add(row.pokemonId,'Field Research · Shard earned');
    if (paid) {
      for (const player of state.players) {
        const source=SagaClassAbilitySource.forNative(state,player.id,'ace-trainer.elite-conditioning');
        const history=source?.record?.eliteConditioning;
        if (!history || !inGym(history)) continue;
        const team=state.battleTeams?.[currentPhaseKey()]?.[player.id];
        for (const slot of team?.lockedSlots || []) {
          const mon=mons.get(slot.pokemonRecordId);
          const cap=mon && SagaEliteConditioning.capacity(state,mon);
          if (cap) add(mon.id,'Elite Conditioning · +'+cap+' EV capacity');
        }
      }
    }
    for (const row of result.sageBlessings || []) add(row.pokemonId,'Sage’s Blessing · '+row.count+' total');
    for (const row of result.toxicCultivation || []) {
      if (row.levels) rows.add(livePlayerName(row.playerId)+' · Toxic Cultivation boosted '+row.levels+' Pokémon');
    }
    return [...rows];
  }

  function recapEvents(result,paid,records) {
    const effects = changes(result,paid);
    const events = (state.log || []).filter(row=>inGym(row) && ['battle','battle-results'].includes(row.phase) &&
      !['interaction-pass','battle-team','battle-simulation','phase-advance','gameflow-advance','team-preview-reveal','final-party-class-rewards'].includes(row.type) &&
      row.action!=='undo-review' && (row.title || row.item)).reverse();
    const rewards = (state.log || []).find(row=>result.paymentId && row.paymentId===result.paymentId && row.type==='gym-results' && inGym(row));
    if (rewards?.item) events.push(rewards);
    const schedule = state.battleSchedules?.[currentPhaseKey()]?.generatedBattles || [];
    const order = id => schedule.find(row=>row.id===id)?.order || 0;
    const matches = records.slice().sort((a,b)=>order(a.scheduledBattleId)-order(b.scheduledBattleId));
    return `<div class="gr-events">
      <section><h3>Pokémon changes</h3>${effects.length?`<ul>${effects.map(text=>`<li>${esc(text)}</li>`).join('')}</ul>`:
        `<p>${paid?'No additional Pokémon changes were recorded.':'Payout effects will appear here once the Gym is finalized.'}</p>`}
        <details data-gr-section="events"><summary>Battle activity · ${events.length}</summary>
          ${events.length?`<ul>${events.map(row=>`<li>${row.playerId?`<strong>${esc(livePlayerName(row.playerId))}</strong> · `:''}${esc(row.title || row.item)}
            ${row.type==='interaction-resolved'?renderActivitySummary(row,row.title || row.item):''}</li>`).join('')}</ul>`:'<p>No other battle events recorded.</p>'}
        </details>
      </section>
      <section><h3>Match results</h3><div class="gr-matches">${matches.map(r=>{
        const first = r.winnerId===r.player1Id;
        return `<div><b>${esc(livePlayerName(r.winnerId))}</b> beat ${esc(livePlayerName(first?r.player2Id:r.player1Id))}
          <span>${r.simulation?'Sim · ':''}${signed(first?r.player1Differential:r.player2Differential)}</span></div>`;
      }).join('')}</div></section>
    </div>`;
  }

  function select(root,index) {
    root.dataset.selected=index;
    for (const button of root.querySelectorAll('[data-recap-pick]')) button.setAttribute('aria-pressed',String(button.dataset.recapPick===String(index)));
    for (const pane of root.querySelectorAll('[data-recap-pane]')) pane.hidden=pane.dataset.recapPane!==String(index);
  }

  function render(result,paid) {
    const root=document.getElementById('gymRecap');
    if (!root) return;
    const rows=result.placements;
    root.hidden=currentLiveRefereeFlowState()!=='gymPayout' || !rows.length;
    if (root.hidden) {
      if (root.firstChild) root.replaceChildren();
      delete root.dataset.scope;
      return;
    }
    const scope=JSON.stringify([currentBackendGameId(),currentPhaseKey(),state.activePlayerId,backendSync.saveIdentityEpoch,rows.map(r=>r.playerId)]);
    const same=scope===root.dataset.scope;
    const index=same ? Number(root.dataset.selected) : Math.max(0,rows.findIndex(row=>row.playerId===state.activePlayerId));
    const open=same && root.querySelector('[data-gr-section="events"]')?.open;
    root.dataset.scope=scope;
    const records=currentGymBattleRecords().filter(r=>!r.undone);
    const teams=matchStats(records);
    root.innerHTML=`<div class="gr-main">
      <div class="gr-league">
        <header><h2>Gym standings</h2><span>${esc(state.series)} · Gym ${Number(state.gym)}</span></header>
        ${standings(rows,paid,teams)}
        <p>${paid?'Select a Trainer to see their earnings and Pokémon.':'Estimated payouts may change when bonuses, fees and effects settle.'}</p>
      </div>
      <div id="gymRecapDetail" aria-live="polite">${rows.map((row,i)=>`<div data-recap-pane="${i}" hidden>
        <header><h3>${esc(trainer(row))}</h3><span>${paid?'Net pay':'Estimated'} <b>${!paid && row.perkPayoutPending?'Pending':cash(net(row))}</b></span></header>
        ${sources(row)}
      </div>`).join('')}</div>
    </div>
    ${rows.map((row,i)=>`<section class="gr-team" data-recap-pane="${i}" hidden>
      <h3>${esc(trainer(row))} · Battle performance</h3>${party(teams.get(row.playerId))}
    </section>`).join('')}
    ${recapEvents(result,paid,records)}`;
    select(root,index);
    if (open) root.querySelector('[data-gr-section="events"]').open=true;
    root.onclick=event=>{
      const pick=event.target.closest('[data-recap-pick]');
      if (pick) select(root,pick.dataset.recapPick);
    };
  }

  function referee() {
    const paid=finalizedGymResult();
    const schedule=state.battleSchedules?.[currentPhaseKey()];
    if (!paid && !schedule?.generatedBattles?.length) return '';
    const result=paid || calculateGymResults(state.series,state.gym,schedule);
    return `<div class="gr-referee" aria-label="Gym standings">${standings(result.placements,Boolean(paid))}</div>`;
  }
  return {render,referee};
})();
