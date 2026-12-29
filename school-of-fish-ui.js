(function () {
  'use strict';
  let draft = { key: '', ids: [] };
  function option() {
    const choices = currentPrivateGameplayView()?.schoolOfFishOptions || [];
    return choices.find(row => row.playerId === state.activePlayerId) || choices[0];
  }
  function render() {
    const choice = option();
    if (!choice) return '';
    const key = JSON.stringify([currentBackendGameId(), choice.awardId]);
    if (key !== draft.key) draft = { key, ids: [] };
    const roster = sortPokemonLikePlayerSheet(choice.pokemon.map(p => ({ ...findPokemonRecord(p.id), ...p })));
    const cards = roster.map((p, i) => {
      const amount = draft.ids.filter(id => id === p.id).length;
      const name = p.nickname || p.name;
      const duplicate = roster.filter(other => (other.nickname || other.name) === name).length > 1;
      const label = name + (duplicate ? ` (Copy ${roster.slice(0, i + 1).filter(other => (other.nickname || other.name) === name).length})` : '');
      return `<article class="school-of-fish-card"><div class="school-of-fish-pokemon">${renderPokemonSpriteContent(p)}<h3>${escapeHtml(label)}</h3></div><p>+${amount} ${amount === 1 ? 'Level' : 'Levels'}</p><div class="school-of-fish-adjust">
        ${liveRefereeChoiceButtonMarkup({ label: '−1', attrs: `data-school-remove="${escapeHtml(p.id)}" aria-label="Remove a Level from ${escapeHtml(label)}" ${amount ? '' : 'disabled'}` })}
        ${liveRefereeChoiceButtonMarkup({ label: '+1', attrs: `data-school-add="${escapeHtml(p.id)}" aria-label="Give a Level to ${escapeHtml(label)}" ${draft.ids.length < choice.count ? '' : 'disabled'}`, variant: 'primary' })}</div></article>`;
    }).join('');
    return liveRefereeGameScreenMarkup({ className: 'live-referee-effects-screen school-of-fish-screen', situation: 'School of Fish',
      detail: `${choice.count} Extra Encounter and ${choice.count} Reroll Tokens received. Assign ${choice.count} permanent ${choice.count === 1 ? 'Level' : 'Levels'} to your brought Water/Ice Pokémon. You may choose the same Pokémon again.`,
      body: liveRefereePickerScrollMarkup(`<p>${draft.ids.length} / ${choice.count} Levels assigned</p><div class="school-of-fish-grid">${cards}</div>`, 'School of Fish'),
      choices: liveRefereeNavActionsMarkup([liveRefereeChoiceButtonMarkup({ label: 'Confirm Levels', variant: 'primary',
        attrs: `data-school-confirm ${draft.ids.length === choice.count ? '' : 'disabled'}` })]) });
  }
  document.addEventListener('click', async event => {
    const b = event.target.closest?.('[data-school-add],[data-school-remove],[data-school-confirm]'), choice = option();
    if (!b || b.disabled || !choice) return;
    if (!b.hasAttribute('data-school-confirm')) {
      if (b.dataset.schoolAdd && draft.ids.length < choice.count) draft.ids.push(b.dataset.schoolAdd);
      if (b.dataset.schoolRemove) {
        const index = draft.ids.indexOf(b.dataset.schoolRemove);
        if (index >= 0) draft.ids.splice(index, 1);
      }
      const scrollers = [...document.querySelectorAll('.live-referee-picker-scroll')].map(el => el.scrollTop);
      renderLiveRefereePanel();
      document.querySelectorAll('.live-referee-picker-scroll').forEach((el, i) => { el.scrollTop = scrollers[i] || 0; });
      return;
    }
    b.disabled = true;
    try {
      if (await requestServerTeamChange('school-of-fish', choice.playerId, '', '', { pokemonIds: [...draft.ids] })) draft.key = '';
    } finally { b.disabled = false; }
  });
  globalThis.SagaSchoolOfFishUI = { option, render };
})();
