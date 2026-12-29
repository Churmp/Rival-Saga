(function () {
  'use strict';

  const statuses = [
    ['poisoned', 'Poisoned', 300], ['badly-poisoned', 'Badly poisoned', 300],
    ['paralyzed', 'Paralyzed', 150], ['asleep', 'Asleep', 150]
  ];
  let draft = { key: '', trainerId: '', statuses: new Map() };

  function option() {
    const view = currentPrivateGameplayView()?.ninjaHazardPay;
    const review = view?.reports.find(row => row.canConfirm);
    if (review) return { report: review };
    const choice = view?.choices.find(row => row.playerId === state.activePlayerId) || view?.choices[0];
    if (choice) return { choice };
    if (view?.reports.length) return { report: view.reports[0] };
    return null;
  }

  function labels(targets) {
    const counts = new Map();
    return targets.map(target => {
      const key = JSON.stringify([target.playerId, target.name]);
      const copy = (counts.get(key) || 0) + 1;
      counts.set(key, copy);
      return targets.filter(row => row.playerId === target.playerId && row.name === target.name).length > 1
        ? `${target.name} (Copy ${copy})` : target.name;
    });
  }

  function render() {
    const active = option();
    if (!active) return '';
    if (active.report) {
      const report = active.report;
      const names = labels(report.targets);
      const text = report.targets.map((target, i) =>
        `<p>${escapeHtml(livePlayerName(target.playerId))} · ${escapeHtml(names[i])} · ${escapeHtml(statuses.find(([id]) => id === target.status)[1])}</p>`).join('');
      return liveRefereeGameScreenMarkup({
        situation: report.canConfirm ? 'Confirm Hazard Pay' : 'Hazard Pay submitted',
        detail: report.canConfirm ? `${livePlayerName(report.playerId)} reported these statuses.` : 'Waiting for host confirmation.',
        body: liveRefereePickerScrollMarkup(`${text || '<p>No qualifying statuses reported.</p>'}<p>$${formatMoney(report.amount)} before income adjustments, credited with Gym payment.</p>`, 'Reported statuses'),
        choices: report.canConfirm ? liveRefereeNavActionsMarkup([
          liveRefereeChoiceButtonMarkup({ label: 'Return for correction', attrs: 'data-hazard-pay-submit="return"' }),
          liveRefereeChoiceButtonMarkup({ label: 'Confirm report', attrs: 'data-hazard-pay-submit="confirm"', variant: 'primary' })
        ]) : ''
      });
    }

    const choice = active.choice;
    const key = JSON.stringify([currentBackendGameId(), state.series, state.gym, choice.playerId]);
    if (draft.key !== key) draft = { key, trainerId: '', statuses: new Map() };
    const trainerIds = [...new Set(choice.targets.map(row => row.playerId))];
    if (!trainerIds.includes(draft.trainerId)) draft.trainerId = trainerIds[0] || '';
    const tabs = trainerIds.map(id => liveRefereeChoiceButtonMarkup({
      label: livePlayerName(id), attrs: `data-hazard-pay-trainer="${escapeHtml(id)}" aria-pressed="${draft.trainerId === id}"`,
      variant: draft.trainerId === id ? 'primary' : ''
    })).join('');
    const targets = choice.targets.filter(row => row.playerId === draft.trainerId);
    const names = labels(targets);
    const grid = targets.map((target, i) => `<label class="live-referee-choice-button">
      ${renderPokemonSpriteContent({ name: target.name })}<strong>${escapeHtml(names[i])}</strong>
      <select data-hazard-pay-status="${escapeHtml(target.pokemonId)}" aria-label="${escapeHtml(names[i])} status">
        <option value="">Not reported</option>${statuses.map(([id, label]) =>
          `<option value="${id}"${draft.statuses.get(target.pokemonId) === id ? ' selected' : ''}>${label}</option>`).join('')}
      </select></label>`).join('');
    const selected = choice.targets.filter(row => draft.statuses.has(row.pokemonId));
    const amount = selected.reduce((sum, row) => sum + statuses.find(([id]) => id === draft.statuses.get(row.pokemonId))[2], 0);
    return liveRefereeGameScreenMarkup({
      situation: 'Hazard Pay',
      detail: 'Report the highest-paying status your effects caused for each opposing Pokémon.',
      body: liveRefereePickerScrollMarkup(`<div class="live-referee-choice-grid">${tabs}</div><div class="surging-target-grid">${grid}</div>`, 'Opposing Pokémon'),
      choices: liveRefereeNavActionsMarkup([
        `<span>${selected.length} reported · $${formatMoney(amount)} base reward</span>`,
        liveRefereeChoiceButtonMarkup({ label: selected.length ? 'Submit report' : 'Report no statuses', attrs: 'data-hazard-pay-submit="report"', variant: 'primary' })
      ])
    });
  }

  document.addEventListener('change', event => {
    const input = event.target.closest?.('[data-hazard-pay-status]');
    if (!input) return;
    if (input.value) draft.statuses.set(input.dataset.hazardPayStatus, input.value);
    else draft.statuses.delete(input.dataset.hazardPayStatus);
    renderLiveRefereePanel();
    const next = [...document.querySelectorAll('[data-hazard-pay-status]')].find(row => row.dataset.hazardPayStatus === input.dataset.hazardPayStatus);
    next?.focus({ preventScroll: true });
  });

  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-hazard-pay-trainer], [data-hazard-pay-submit]');
    if (!button || button.disabled) return;
    const active = option();
    if (!active) return;
    if (button.dataset.hazardPayTrainer) {
      draft.trainerId = button.dataset.hazardPayTrainer;
      renderLiveRefereePanel();
      return;
    }
    const { report, choice } = active;
    const operation = button.dataset.hazardPaySubmit;
    const details = report ? { reportId: report.id } : {
      statuses: choice.targets.filter(row => draft.statuses.has(row.pokemonId))
        .map(row => ({ pokemonId: row.pokemonId, status: draft.statuses.get(row.pokemonId) }))
    };
    button.disabled = true;
    try {
      const saved = await requestServerTeamChange('ninja-hazard-pay', (report || choice).playerId, '', '', { choice: operation, ...details });
      if (saved && operation === 'report') draft = { key: '', trainerId: '', statuses: new Map() };
    } finally {
      button.disabled = false;
    }
  });

  globalThis.SagaNinjaHazardPayUI = { option, render };
})();
