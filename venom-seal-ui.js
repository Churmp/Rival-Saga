(function () {
  'use strict';
  let draft = { key: '', type: '' };
  let opened = false;

  function option() {
    const choices = currentPrivateGameplayView()?.venomSealOptions || [];
    return choices.find(row => row.playerId === state.activePlayerId) || choices[0];
  }

  function launchButton() {
    return option() ? liveRefereeChoiceButtonMarkup({ label: 'Venom Seal', attrs: 'data-venom-seal-open' }) : '';
  }

  function render() {
    const choice = option();
    if (!choice) return '';
    const key = JSON.stringify([currentBackendGameId(), state.series, state.gym, choice.playerId]);
    if (draft.key !== key) draft = { key, type: '' };
    const buttons = choice.types.map(type => liveRefereeChoiceButtonMarkup({
      label: type, attrs: `data-venom-seal-type="${escapeHtml(type)}" aria-pressed="${type === draft.type}"`,
      variant: type === draft.type ? 'primary' : ''
    })).join('');
    return liveRefereeGameScreenMarkup({
      situation: 'Venom Seal',
      detail: 'Choose a type to seal for this Gym. Every Trainer must follow the seal if it resolves.',
      body: liveRefereePickerScrollMarkup(`<div class="live-referee-choice-grid">${buttons}</div>`, 'Pokémon types'),
      choices: liveRefereeNavActionsMarkup([
        liveRefereeChoiceButtonMarkup({ label: 'Back', attrs: 'data-venom-seal-close' }),
        liveRefereeChoiceButtonMarkup({ label: 'Declare Venom Seal', attrs: `data-venom-seal-confirm ${draft.type?'':'disabled'}`, variant: 'primary' })
      ])
    });
  }

  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-venom-seal-open],[data-venom-seal-close],[data-venom-seal-type],[data-venom-seal-confirm]');
    const choice = option();
    if (!button || button.disabled || !choice) return;
    if (button.hasAttribute('data-venom-seal-open') || button.hasAttribute('data-venom-seal-close')) {
      opened = button.hasAttribute('data-venom-seal-open');
      liveRefereeSetScreen('play');
      renderLiveRefereePanel();
      return;
    }
    if (button.dataset.venomSealType) {
      draft.type = button.dataset.venomSealType;
      renderLiveRefereePanel();
      return;
    }
    button.disabled = true;
    try {
      if (await requestServerTeamChange('venom-seal', choice.playerId, '', '', {type:draft.type})) {
        opened = false;
        draft.key = '';
      }
    } finally {
      button.disabled = false;
    }
  });
  globalThis.SagaVenomSealUI = { launchButton, render, isOpen: () => opened && Boolean(option()) };
})();
