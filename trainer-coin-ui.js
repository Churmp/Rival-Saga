'use strict';

const TrainerCoinUI = (() => {
  const byId = id => document.getElementById(id);
  const dialog = byId('trainerCoinDialog');
  const status = byId('trainerCoinStatus');
  const collection = byId('trainerCoinCollection');
  const category = byId('trainerCoinCategory');
  const group = byId('trainerCoinGroup');
  const grid = byId('trainerCoinGrid');
  const preview = byId('trainerCoinPreview');
  const equip = byId('equipTrainerCoin');
  const reset = byId('resetTrainerCoin');
  const close = dialog.querySelector('form button');
  const classLabels = new Map([
    ['Aroma Lady', 'Herbalist'],
    ['Fairy Tale Girl', 'Fae'],
    ['Parasol Lady', 'Forecaster']
  ]);

  function coinGroupLabel(name) {
    return classLabels.get(name) || name;
  }

  const finishLabels = {
    portrait: 'Portrait', white: 'White', sapphire: 'Sapphire', jade: 'Jade',
    amethyst: 'Amethyst', ember: 'Ember', gold: 'Gold', rainbow: 'Rainbow'
  };
  const metricLabels = {
    sagaWins: 'Sagas won', sagasCompleted: 'Sagas completed',
    seriesWins: 'Series won', seriesCompleted: 'Series completed',
    gymWins: 'Gyms won', undefeatedGymWins: 'Undefeated Gym wins', gymsCompleted: 'Gyms completed',
    battleWins: 'Rival Battles won', cleanBattleWins: 'Rival Battle wins with zero allied faints',
    catches: 'Pokémon caught', customizedPokemon: 'Pokémon permanently customized',
    spending: 'Money spent', knockouts: 'Officially credited KOs', speciesBrought: 'Distinct species brought to Rival Battles'
  };
  const number = new Intl.NumberFormat();
  let portraits = {};
  let portraitGameId = '';
  let dialogUser = '';
  let requestEpoch = 0;
  let data = null;
  let groups = new Map();
  let selected = null;
  let saving = false;

  function loadPortraits(gameId, nextPortraits) {
    portraitGameId = gameId;
    portraits = nextPortraits || {};
  }

  function portrait(player) {
    if (!player || portraitGameId !== currentBackendGameId()) return '';
    const path = portraits[playerOwnerProfileId(player)];
    return typeof path === 'string' && /^\/assets\/trainer-identities\/[a-z0-9-]+\/[a-z0-9-]+\.png$/.test(path) ? path : '';
  }

  function configurePortraitButton(player) {
    const owner = playerOwnerProfileId(player);
    const user = siteShellState.authenticatedUserId;
    const button = byId('trainerAvatarButton');
    button.disabled = Boolean(owner && user && owner !== user);
    button.title = button.disabled ? 'View your own Trainer to open your coin collection' : 'Open trainer coin collection';
    if (dialog.open && dialogUser !== user) dialog.close();
  }

  function currentProgress(coin) {
    const counters = coin.className ? data.progress.byClass[coin.className] : data.progress.career;
    return counters?.[coin.metric] || 0;
  }

  function finishLabel(coin) {
    return [finishLabels[coin.finish], coin.variant].filter(Boolean).join(' · ');
  }

  function updateSelection() {
    if (!selected) return;
    const value = currentProgress(selected);
    const available = value >= selected.target;
    const equipped = selected.id === data.equippedId;
    const display = value => (selected.metric === 'spending' ? '$' : '') + number.format(value);
    preview.src = selected.imagePath;
    byId('trainerCoinName').textContent = coinGroupLabel(selected.trainerName || selected.className) + ' · ' + finishLabel(selected);
    byId('trainerCoinGoal').textContent = selected.target
      ? metricLabels[selected.metric] + ' · ' + display(value) + ' / ' + display(selected.target)
      : 'Available from the start';
    const bar = byId('trainerCoinProgress');
    bar.hidden = !selected.target;
    if (selected.target) {
      bar.max = selected.target;
      bar.value = Math.min(value, selected.target);
    }
    equip.disabled = saving || equipped || !available;
    equip.textContent = equipped ? 'Equipped' : available ? 'Equip' : 'Locked';
    reset.disabled = saving || !data.equippedId;
    close.disabled = saving;
    for (const button of grid.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.coinId === selected.id));
    }
  }

  function renderGroup(preferredId = '') {
    const coins = groups.get(group.value);
    selected = coins.find(coin => coin.id === preferredId) || coins[0];
    const cards = coins.map(coin => {
      const available = currentProgress(coin) >= coin.target;
      const equipped = coin.id === data.equippedId;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.coinId = coin.id;
      button.className = 'trainer-coin-tile';
      button.classList.toggle('is-locked', !available);
      const image = new Image();
      image.src = coin.imagePath;
      image.alt = '';
      image.loading = 'lazy';
      const label = document.createElement('strong');
      label.textContent = finishLabel(coin);
      const availability = document.createElement('small');
      availability.textContent = equipped ? 'Equipped' : available ? 'Available' : 'Locked';
      button.append(image, label, availability);
      return button;
    });
    grid.replaceChildren(...cards);
    grid.scrollTop = 0;
    updateSelection();
  }

  function renderCategory(preferredCoin) {
    groups = new Map();
    for (const coin of data.coins) {
      if (Boolean(coin.className) !== (category.value === 'class')) continue;
      const name = coin.className || coin.trainerName;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(coin);
    }
    const names = [...groups.keys()];
    if (category.value === 'class') {
      names.sort((a, b) => coinGroupLabel(a).localeCompare(coinGroupLabel(b)));
    }
    group.replaceChildren(...names.map(name => new Option(coinGroupLabel(name), name)));
    const preferredGroup = preferredCoin?.className || preferredCoin?.trainerName;
    if (groups.has(preferredGroup)) group.value = preferredGroup;
    renderGroup(preferredCoin?.id);
  }

  function updateOwnPortrait(imagePath) {
    if (portraitGameId !== currentBackendGameId()) loadPortraits(currentBackendGameId(), {});
    portraits[dialogUser] = imagePath || '';
    render();
  }

  const stillOpen = epoch => dialog.open && epoch === requestEpoch && dialogUser === siteShellState.authenticatedUserId;

  async function loadCollection(preferredId, message = '') {
    const epoch = ++requestEpoch;
    try {
      const response = await backendFetch('/api/trainer-coins');
      const result = await response.json();
      if (!stillOpen(epoch)) return;
      if (!response.ok) throw Error(result.error);
      data = result;
      const equipped = data.coins.find(coin => coin.id === data.equippedId);
      const preferred = data.coins.find(coin => coin.id === preferredId) || equipped;
      category.value = preferred?.className ? 'class' : 'famous';
      renderCategory(preferred);
      collection.hidden = false;
      status.textContent = message;
      updateOwnPortrait(equipped?.imagePath);
    } catch (error) {
      if (stillOpen(epoch)) status.textContent = error.message || 'Could not load trainer coins.';
    }
  }

  async function saveSelection(coinId) {
    if (saving) return;
    const epoch = requestEpoch;
    saving = true;
    status.textContent = 'Saving portrait…';
    updateSelection();
    try {
      const response = await backendFetch('/api/trainer-coins/equipped', { method: 'PUT', body: JSON.stringify({ coinId }) });
      const result = await response.json();
      if (!stillOpen(epoch)) return;
      if (response.status === 409) {
        await loadCollection(selected.id, result.error);
        return;
      }
      if (!response.ok) throw Error(result.error);
      data.equippedId = result.equippedId;
      renderGroup(selected.id);
      status.textContent = coinId ? 'Coin equipped.' : 'Default portrait equipped.';
      updateOwnPortrait(result.imagePath);
    } catch (error) {
      if (stillOpen(epoch)) status.textContent = error.message || 'Could not save your portrait.';
    } finally {
      if (dialog.open && dialogUser === siteShellState.authenticatedUserId) {
        saving = false;
        updateSelection();
      }
    }
  }

  byId('trainerAvatarButton').addEventListener('click', event => {
    event.stopPropagation();
    dialogUser = siteShellState.authenticatedUserId;
    collection.hidden = true;
    saving = false;
    close.disabled = false;
    status.textContent = dialogUser ? 'Loading trainer coins…' : 'Sign in to view and equip trainer coins.';
    dialog.showModal();
    if (dialogUser) void loadCollection();
  });
  dialog.addEventListener('close', () => { requestEpoch++; });
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  category.addEventListener('change', () => renderCategory());
  group.addEventListener('change', () => renderGroup());
  grid.addEventListener('click', event => {
    const button = event.target.closest('[data-coin-id]');
    if (!button) return;
    selected = groups.get(group.value).find(coin => coin.id === button.dataset.coinId);
    updateSelection();
  });
  equip.addEventListener('click', () => void saveSelection(selected.id));
  reset.addEventListener('click', () => void saveSelection(''));

  return { loadPortraits, portrait, configurePortraitButton };
})();
