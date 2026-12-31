(function (root) {
  'use strict';
  const base = '/assets/event-scenes/draft-night/';
  const models = Object.freeze({
    'ace-trainer': { label: 'Ace Trainer (purple hair)', a: 'ace-trainer-a.png', b: 'ace-trainer-b.png' },
    'ace-trainer-male': { label: 'Ace Trainer (white hair)', a: 'ace-trainer-male-a.png', b: 'ace-trainer-male-b.png' }
  });
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  function identity(path) {
    const match = /^\/assets\/trainer-identities\/([a-z0-9-]+)\/(?:portrait|foil-[a-z-]+)\.png$/.exec(path || '');
    return match && Object.hasOwn(models, match[1]) ? match[1] : '';
  }
  function markup(cast, activeId = '') {
    const seats = Array.from({ length: 2 }, (_, i) => cast[i] || null);
    const figures = seats.map((seat, i) => {
      const model = models[seat?.model];
      if (!seat || !model) return '';
      const role = i === 0 ? 'a' : 'b';
      return `<div class="draft-scene-figure draft-scene-role-${role}${role === 'b' && seat.model === 'ace-trainer' ? ' draft-scene-mirrored' : ''}"><img class="draft-scene-reflection" src="${base}${model[role]}" alt="" decoding="async" draggable="false"><span class="draft-scene-shadow"></span><img class="draft-scene-actor" src="${base}${model[role]}" alt="" decoding="async" draggable="false"></div>`;
    }).join('');
    const labels = seats.map((seat, i) => seat ? `<span class="draft-scene-name${seat.id === activeId ? ' is-picking' : ''}">${escape(seat.name)}<small>${i === 0 ? 'Picking' : 'Observing'}</small>${models[seat.model] ? '' : '<small>Pose pending</small>'}</span>` : '<span class="draft-scene-name is-empty">Empty</span>').join('');
    return `<div class="draft-scene"><div class="draft-scene-stage" role="img" aria-label="Two-character Draft Night interaction"><img class="draft-scene-room" src="${base}room-ab.png" alt="" decoding="async" draggable="false">${figures}</div><div class="draft-scene-roster">${labels}</div></div>`;
  }
  function live(players, portrait, name, activeId, awards = []) {
    const a = players.find(p => p.id === activeId);
    const previousId = [...awards].reverse().find(award => award.playerId !== activeId)?.playerId;
    const b = players.find(p => p.id === previousId) || players.find(p => p.id !== activeId);
    return markup([a,b].map(p => p ? { id: p.id, name: name(p.id), model: identity(portrait(p)) } : null), activeId) +
      `<p class="draft-scene-preview-link"><a href="${base}preview.html" target="_blank" rel="noopener">Preview other characters</a></p>`;
  }
  root.SagaDraftScene = Object.freeze({ models, identity, markup, live });
})(window);
