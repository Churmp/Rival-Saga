(function () {
  'use strict';
  let draft = { key: '', trainerId: '', ids: [] };
  let openedFor = '';

  function option() {
    const rows = currentPrivateGameplayView()?.bitterFragranceOptions || [];
    return rows.find(row => row.playerId === state.activePlayerId) || rows[0];
  }

  function open(playerId) {
    if(!playerId || option()?.playerId!==playerId || getCurrentLivePrompt().pendingEvent)return;
    openedFor=playerId;
    state.liveRefereeCollapsed=false;
    liveRefereeSetScreen('play');
    renderLiveRefereePanel();
  }

  function render() {
    const choice = option();
    if (!choice) return '';
    const playerIds = [...new Set(choice.candidates.map(row => row.playerId))];
    const key = JSON.stringify([currentBackendGameId(), state.series, state.gym, choice.playerId, choice.dirtyTricks, choice.candidates]);
    if (draft.key !== key) draft = { key, trainerId: playerIds[0], ids: [], paired:false };
    const picked=draft.ids.map(id=>choice.candidates.find(c=>c.pokemonId===id));
    const fees=new Map(picked.map(row=>[row.playerId,row.cost-choice.activationCost]));
    const total=choice.activationCost+[...fees.values()].reduce((n,cost)=>n+cost,0);
    const count=draft.paired?2:1;
    const modifier=choice.dirtyTricks?liveRefereeChoiceButtonMarkup({
      label:draft.paired?'Dirty Tricks · Remove second target':'Dirty Tricks · Add a target for 2 Infamy',
      attrs:'data-fragrance-pair aria-pressed="'+draft.paired+'"',variant:draft.paired?'primary':''
    }):'';
    const selection=draft.paired?`<div class="button-row" aria-live="polite"><strong>${picked.length}/2 selected</strong>
      ${picked.map(row=>`<button type="button" class="ghost-button" data-fragrance-pokemon="${escapeHtml(row.pokemonId)}">${escapeHtml(livePlayerName(row.playerId))} · ${escapeHtml(row.name)} ×</button>`).join('')}</div>`:'';
    const tabs = playerIds.map(id => liveRefereeChoiceButtonMarkup({ label: livePlayerName(id),
      attrs: `data-fragrance-trainer="${escapeHtml(id)}" aria-pressed="${id === draft.trainerId}"`,
      variant: id === draft.trainerId ? 'primary' : '' })).join('');
    const targets = choice.candidates.filter(row => row.playerId === draft.trainerId);
    const tiles = targets.map((row, index) => {
      const copies = targets.filter(target => target.name === row.name);
      const copy = targets.slice(0, index + 1).filter(target => target.name === row.name).length;
      const selected = draft.ids.includes(row.pokemonId);
      const label = copies.length > 1 ? `${row.name} (Copy ${copy})` : row.name;
      return `<button type="button" class="live-referee-choice-button${selected ? ' selected' : ''}"
        data-fragrance-pokemon="${escapeHtml(row.pokemonId)}" aria-pressed="${selected}" ${draft.paired&&!selected&&picked.length===2?'disabled':''}>
        ${renderPokemonSpriteContent({ name: row.species })}<strong>${escapeHtml(label)}</strong><small>${escapeHtml(row.berry)}</small></button>`;
    }).join('');
    return liveRefereeGameScreenMarkup({ situation: 'Bitter Fragrance',
      detail: `Restrict ${draft.paired?'two Pokémon':'one Pokémon'} that brought a Berry for the next Gym. Trainers can respond after you declare.`,
      body: liveRefereePickerScrollMarkup(`${modifier}${selection}<div class="live-referee-choice-grid">${tabs}</div><div class="surging-target-grid">${tiles}</div>`, 'Berry holders'),
      choices: liveRefereeNavActionsMarkup([liveRefereeChoiceButtonMarkup({
        label: picked.length===count?`Declare · $${formatMoney(total)}${draft.paired?' + 2 Infamy':''}`:`Choose ${count-picked.length} Pokémon`,
        attrs: `data-fragrance-confirm ${picked.length===count ? '' : 'disabled'}`,
        variant: 'primary'
      }), liveRefereeChoiceButtonMarkup({ label: 'Back', attrs: 'data-fragrance-close' })])
    });
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-fragrance-pair],[data-fragrance-open],[data-fragrance-close],[data-fragrance-trainer],[data-fragrance-pokemon],[data-fragrance-confirm]');
    const choice = option();
    if (!button || button.disabled || !choice) return;
    if (button.hasAttribute('data-fragrance-open')) return open(choice.playerId);
    if (button.hasAttribute('data-fragrance-close')) {
      openedFor = '';
      renderLiveRefereePanel();
      return;
    }
    if (button.hasAttribute('data-fragrance-pair')) {
      draft.paired=!draft.paired;
      draft.ids=draft.ids.slice(0,1);
      renderLiveRefereePanel();
      return;
    }
    if (button.dataset.fragranceTrainer) {
      draft.trainerId = button.dataset.fragranceTrainer;
      if(!draft.paired)draft.ids=[];
      renderLiveRefereePanel();
      return;
    }
    if (button.dataset.fragrancePokemon) {
      const id=button.dataset.fragrancePokemon;
      draft.ids=draft.ids.includes(id)?draft.ids.filter(key=>key!==id):draft.paired?[...draft.ids,id]:[id];
      renderLiveRefereePanel();
      return;
    }
    button.disabled = true;
    try {
      if (await requestServerTeamChange('bitter-fragrance', choice.playerId, '', '', { targetPokemonId: draft.ids[0], ...(draft.paired?{dirtyTricks:true,targetPokemonIds:[...draft.ids]}:{}) })) {
        draft.key = '';
        openedFor = '';
      }
    } finally {
      button.disabled = false;
    }
  });
  globalThis.SagaBitterFragranceUI = { render, option, open, isOpen: () => !!openedFor && option()?.playerId===openedFor };
})();
