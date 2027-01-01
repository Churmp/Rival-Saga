(function () {
  'use strict';
  let draft = { key: '', pokemonId: '', move: '' };

  function option() {
    const rows = currentPrivateGameplayView()?.toxicCultivationOptions || [];
    return rows.find(row => row.playerId === state.activePlayerId) || rows[0];
  }

  function render() {
    const choice = option();
    if (!choice) return '';
    if (choice.unavailable) return liveRefereeGameScreenMarkup({ situation: 'Toxic Cultivation', detail: choice.unavailable });
    const key = JSON.stringify([currentBackendGameId(), state.series, state.gym, choice]);
    if (key !== draft.key) draft = { key, pokemonId: '', move: '' };
    const selected = choice.pokemon.find(row => row.pokemonId === draft.pokemonId);
    const recipients = choice.pokemon.map((pokemon, index) => {
      const copies = choice.pokemon.slice(0, index + 1).filter(row => row.name === pokemon.name).length;
      const label = choice.pokemon.filter(row => row.name === pokemon.name).length > 1 ? `${pokemon.name} (Copy ${copies})` : pokemon.name;
      return `<button type="button" class="live-referee-choice-button${selected === pokemon ? ' selected' : ''}"
        data-cultivation-pokemon="${escapeHtml(pokemon.pokemonId)}" aria-pressed="${selected === pokemon}">
        ${renderPokemonSpriteContent({ name: pokemon.species })}<strong>${escapeHtml(label)}</strong></button>`;
    }).join('');
    const moves = selected ? `<label>Egg Move<select data-cultivation-move data-recipient-id="${escapeHtml(selected.pokemonId)}"><option value="">Choose an Egg Move</option>
      ${SagaBattleChoices.ordered(selected.moves,'move',selected).map(row=>`<option value="${escapeHtml(row.name)}"${draft.move === row.name ? ' selected' : ''}>${escapeHtml(row.name)}</option>`).join('')}</select></label>${BattleChoiceCards.browse('move')}` : '';
    return liveRefereeGameScreenMarkup({ situation: 'Toxic Cultivation',
      detail: 'Choose a brought Pokémon to learn an Egg Move. Gym payment also grants the Levels and a Toxic Orb Curse.',
      body: liveRefereePickerScrollMarkup(`<div class="surging-target-grid">${recipients}</div>${moves}`, 'Toxic Cultivation'),
      choices: liveRefereeNavActionsMarkup([liveRefereeChoiceButtonMarkup({ label: 'Save Egg Move choice',
        attrs: `data-cultivation-confirm ${selected && draft.move ? '' : 'disabled'}`, variant: 'primary' })])
    });
  }

  document.addEventListener('change', event => {
    if (!event.target.matches?.('[data-cultivation-move]')) return;
    draft.move = event.target.value;
    const confirm = document.querySelector('[data-cultivation-confirm]');
    if (confirm) confirm.disabled = !draft.move;
  });
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-cultivation-pokemon],[data-cultivation-confirm]');
    const choice = option();
    if (!button || button.disabled || !choice) return;
    if (button.dataset.cultivationPokemon) {
      draft.pokemonId = button.dataset.cultivationPokemon;
      draft.move = '';
      renderLiveRefereePanel();
      return;
    }
    button.disabled = true;
    try {
      if (await requestServerTeamChange('toxic-cultivation', choice.playerId, '', '', { pokemonId: draft.pokemonId, move: draft.move }))
        draft.key = '';
    } finally {
      button.disabled = false;
    }
  });
  globalThis.SagaToxicCultivationUI = { option, render };
})();
