(function () {
  'use strict';
  let draft = { key: '', selected: '', search: '' };
  function option() {
    const rows = currentPrivateGameplayView()?.coldStorageOptions || [];
    return rows.find(row => row.playerId === state.activePlayerId) || rows[0];
  }
  function render() {
    const choice = option(); if (!choice) return '';
    const key = JSON.stringify([currentBackendGameId(), choice.awardId]);
    if (draft.key !== key) draft = { key, selected: '', search: '' };
    const cards = choice.tokens.map(item => {
      const copies = choice.tokens.filter(other => other.name === item.name);
      const label = item.name + (copies.length > 1 ? ` · Copy ${copies.findIndex(other => other.id === item.id) + 1}` : '');
      return `<button type="button" class="cold-storage-token ${item.id === draft.selected ? 'is-selected' : ''}" data-cold-storage-token="${escapeHtml(item.id)}" data-cold-search="${escapeHtml(item.name.toLowerCase())}" aria-pressed="${item.id === draft.selected}" ${item.name.toLowerCase().includes(draft.search.toLowerCase()) ? '' : 'hidden'}><strong>${escapeHtml(label)}</strong><span>$${formatMoney(item.value)}</span>${item.description ? `<small>${escapeHtml(item.description)}</small>` : ''}</button>`;
    }).join('');
    return liveRefereeGameScreenMarkup({ className: 'live-referee-effects-screen cold-storage-screen', situation: 'Cold Storage',
      detail: `${choice.pokemonName}'s release earned protection for one Token until the end of next Gym. ${choice.remaining > 1 ? `${choice.remaining} choices remaining.` : ''}`,
      body: liveRefereePickerScrollMarkup(choice.tokens.length ? `<label class="cold-storage-search">Find a Token<input data-cold-storage-search value="${escapeHtml(draft.search)}" placeholder="Search your Tokens"></label><div class="cold-storage-grid">${cards}</div>` : '<p>None of the Tokens available at release remain in your inventory.</p>', 'Cold Storage Tokens'),
      choices: liveRefereeNavActionsMarkup([liveRefereeChoiceButtonMarkup({ label: choice.tokens.length ? 'Protect Token' : 'Continue', variant: 'primary',
        attrs: `data-cold-storage-confirm ${choice.tokens.length && !choice.tokens.some(item => item.id === draft.selected) ? 'disabled' : ''}` })]) });
  }
  document.addEventListener('input', event => {
    if (!event.target.matches?.('[data-cold-storage-search]')) return;
    draft.search = event.target.value;
    document.querySelectorAll('[data-cold-search]').forEach(button => { button.hidden = !button.dataset.coldSearch.includes(draft.search.toLowerCase()); });
  });
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-cold-storage-token],[data-cold-storage-confirm]'), choice = option();
    if (!button || button.disabled || !choice) return;
    if (button.hasAttribute('data-cold-storage-token')) {
      draft.selected = button.dataset.coldStorageToken;
      document.querySelectorAll('[data-cold-storage-token]').forEach(b => {
        b.classList.toggle('is-selected', b.dataset.coldStorageToken === draft.selected);
        b.setAttribute('aria-pressed', String(b.dataset.coldStorageToken === draft.selected));
      });
      document.querySelector('[data-cold-storage-confirm]').disabled = false;
      return;
    }
    button.disabled = true;
    try { if (await requestServerTeamChange('cold-storage', choice.playerId, '', '', { awardId: choice.awardId, inventoryId: choice.tokens.length ? draft.selected : '' })) draft.key = ''; }
    finally { button.disabled = false; }
  });
  globalThis.SagaColdStorageUI = { option, render };
})();
