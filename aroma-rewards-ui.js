(function () {
  'use strict';
  let draft = { key: '', berryPokemonId: '', gardenPokemonIds: [] };

  function option() {
    const choices = currentPrivateGameplayView()?.aromaRewardOptions || [];
    return choices.find(row => row.playerId === state.activePlayerId) || choices[0];
  }

  function render() {
    const choice = option();
    if (!choice) return '';
    if (choice.unavailable) return liveRefereeGameScreenMarkup({ situation: 'Aroma Lady rewards', detail: choice.unavailable });
    const key = JSON.stringify([currentBackendGameId(), state.series, state.gym, choice]);
    if (key !== draft.key) draft = { key, berryPokemonId: '', gardenPokemonIds: choice.rivals.map(() => '') };
    const names = new Map();
    const pokemonOptions = choice.pokemon.map(p => {
      const name = p.nickname || p.name;
      const matching = choice.pokemon.filter(other => (other.nickname || other.name) === name).length;
      const copy = (names.get(name) || 0) + 1;
      names.set(name, copy);
      return { id: p.id, name: matching > 1 ? `${name} (Copy ${copy})` : name };
    });
    const berries = [...new Map(choice.berries.map(row => [row.name, row])).values()];
    const berryButtons = berries.map(berry => liveRefereeChoiceButtonMarkup({
      label: berry.name, attrs: `data-aroma-berry="${escapeHtml(berry.pokemonId)}" aria-pressed="${draft.berryPokemonId === berry.pokemonId}"`,
      variant: draft.berryPokemonId === berry.pokemonId ? 'primary' : ''
    })).join('');
    const garden = choice.rivals.map((rival, index) => `<label>${escapeHtml(livePlayerName(rival))} brought no Berries
      <select data-aroma-garden="${index}" aria-label="Shared Garden for ${escapeHtml(livePlayerName(rival))}">
        <option value="">Choose a Pokémon</option>
        ${pokemonOptions.map(p => `<option value="${escapeHtml(p.id)}"${draft.gardenPokemonIds[index] === p.id ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
      </select></label>`).join('');
    const ready = (!berries.length || !!draft.berryPokemonId) && draft.gardenPokemonIds.every(Boolean);
    const body = `${berries.length ? `<h3>Berry Harvest</h3><p>Add one Berry you brought to your inventory.</p><div class="live-referee-choice-grid">${berryButtons}</div>` : ''}
      ${garden ? `<h3>Shared Garden</h3><p>Give a brought Pokémon +2 Levels for each choice. You can choose it more than once.</p><div class="live-referee-choice-grid">${garden}</div>` : ''}`;
    return liveRefereeGameScreenMarkup({ situation: 'Aroma Lady rewards',
      body: liveRefereePickerScrollMarkup(body, 'Aroma Lady rewards'),
      choices: liveRefereeNavActionsMarkup([liveRefereeChoiceButtonMarkup({
        label: 'Receive rewards', attrs: `data-aroma-confirm ${ready ? '' : 'disabled'}`, variant: 'primary'
      })])
    });
  }

  document.addEventListener('change', event => {
    const input = event.target.closest?.('[data-aroma-garden]');
    if (!input) return;
    const index = Number(input.dataset.aromaGarden);
    draft.gardenPokemonIds[index] = input.value;
    renderLiveRefereePanel();
    document.querySelector(`[data-aroma-garden="${index}"]`)?.focus({ preventScroll: true });
  });
  document.addEventListener('click', async event => {
    const b = event.target.closest?.('[data-aroma-berry],[data-aroma-confirm]');
    const choice = option();
    if (!b || b.disabled || !choice) return;
    if (b.dataset.aromaBerry) {
      draft.berryPokemonId = b.dataset.aromaBerry;
      renderLiveRefereePanel();
      return;
    }
    b.disabled = true;
    try {
      if (await requestServerTeamChange('aroma-rewards', choice.playerId, '', '', {
        berryPokemonId: draft.berryPokemonId, gardenPokemonIds: [...draft.gardenPokemonIds]
      })) draft.key = '';
    } finally {
      b.disabled = false;
    }
  });

  globalThis.SagaAromaRewardsUI = { option, render };
})();
