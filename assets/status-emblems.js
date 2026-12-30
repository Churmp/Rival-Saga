// Approved status emblem identities. No gameplay rules, visibility, or availability decisions.
(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaStatusEmblems = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  const rows = [
    ["protected", "Protected", 1],
    ["curse-immune", "Curse Immune", 1],
    ["unban-protected", "Unban Protected", 1],
    ["restricted", "Restricted", 1],
    ["banned", "Banned", 1],
    ["substitute-attached", "Substitute Attached", 1],
    ["safeguard", "Safeguard", 2],
    ["safe-haven-protective-custody", "Safe Haven / Protective Custody", 2],
    ["witness-protection", "Witness Protection", 2],
    ["insurance-policy", "Insurance Policy", 2],
    ["guardian-angel", "Guardian Angel", 2],
    ["locked", "Locked", 2],
    ["cursed", "Cursed", 3],
    ["cursed-mark", "Cursed Mark", 3],
    ["silenced", "Silenced", 3],
    ["imprisoned", "Imprisoned", 3],
    ["haze", "Haze", 3],
    ["foresight-marked", "Foresight Marked", 3],
    ["cold-wave", "Cold Wave", 3],
    ["devolve", "Devolve", 3],
    ["move-deleted", "Move Deleted", 4],
    ["forced-item", "Forced Item", 4],
    ["knock-off", "Knock Off", 4],
    ["buff-suppressed", "Buff Suppressed", 4],
    ["restrict-immune", "Restrict Immune", 4],
    ["instance-restricted", "Instance Restricted", 4],
    ["embargo", "Embargo", 4],
    ["ban-protected-this-phase", "Ban Protected This Phase", 4],
    ["curse-ritual", "Curse Ritual", 5],
    ["badge-hex", "Badge Hex", 5],
    ["move-seal", "Move Seal", 5],
    ["item-burial", "Item Burial", 5],
    ["restrict-rite", "Restrict Rite", 5],
    ["grave-robbery", "Grave Robbery", 5],
    ["lingering-hex", "Lingering Hex", 5],
    ["ability-seal", "Ability Seal", 5],
    ["level-bonus", "Level Bonus", 6],
    ["ev-cap-bonus", "EV Cap Bonus", 6],
    ["move-grant", "Move Grant", 6],
    ["ability-grant", "Ability Grant", 6],
    ["badge-reduction", "Badge Reduction", 6],
    ["fusion", "Fusion", 6],
    ["inheritance", "Inheritance", 6],
    ["type-change", "Type Change", 6],
    ["active-roster", "Active Roster", 7],
    ["reserve", "Reserve", 7],
    ["rental", "Rental", 7],
    ["loaned", "Loaned", 7],
    ["legacy", "Legacy", 7],
    ["battle-box", "Battle Box", 7],
    ["released", "Released", 7],
    ["shiny", "Shiny", 7],
    ["permanent", "Permanent", 8],
    ["conditional", "Conditional", 8],
    ["temporary", "Temporary", 8],
    ["source-derived", "Source-Derived", 8],
    ["charges", "Charges", 8],
    ["cooldown", "Cooldown", 8],
    ["expired", "Expired", 8],
    ["choice-required", "Choice Required", 8],
    ["field-permit", "Field Permit", 9],
    ["tier-access", "Tier Access", 9, true],
    ["tera-crown", "Tera Crown", 9],
    ["battle-ready", "Battle Ready", 9],
    ["team-locked", "Team Locked", 9],
    ["battle-report", "Battle Report", 9],
    ["set-frozen", "Set Frozen", 9],
    ["pending-response", "Pending Response", 9],
    ["frost-counter", "Frost Counter", 10],
    ["infamy", "Infamy", 10],
    ["fame", "Fame", 10],
    ["spotlight", "Spotlight", 10],
    ["pokerus", "Pokérus", 10],
    ["ruin-shard", "Ruin Shard", 10],
    ["presence", "Presence", 10],
    ["momentum", "Momentum", 10],
    ["ability-hex", "Ability Hex", 11],
    ["maroon", "Maroon", 11],
    ["move-limit", "Move Limit", 11],
    ["no-held-item", "No Held Item", 11],
    ["purge-mark", "Purge Mark", 11],
    ["lingering-aroma", "Lingering Aroma", 11],
    ["forced-ability", "Forced Ability", 11],
    ["buff-removed", "Buff Removed", 11],
    ["curse-cleanse", "Curse Cleanse", 12],
    ["training-credit", "Training Credit", 12],
    ["adaptive-loadout", "Adaptive Loadout", 12],
    ["reserve-registration", "Reserve Registration", 12],
    ["sacrifice-value", "Sacrifice Value", 12],
    ["destroy-value", "Destroy Value", 12],
    ["house-credit", "House Credit", 12],
    ["shop-credit", "Shop Credit", 12],
    ["buff", "Buff", 13],
    ["debuff", "Debuff", 13],
    ["passive", "Passive", 13],
    ["triggered", "Triggered", 13],
    ["response-available", "Response Available", 13],
    ["resolving", "Resolving", 13],
    ["spent", "Spent", 13],
    ["disabled", "Disabled", 13],
    ["partner", "Partner", 14],
    ["best-friend", "Best Friend", 14],
    ["daycare", "Daycare", 14],
    ["class-bound", "Class Bound", 14],
    ["painted-copy", "Painted Copy", 14],
    ["battle-eligible", "Battle Eligible", 14]
  ];
  const entries = Object.freeze(rows.map(([id, label, set, spare = false]) => Object.freeze({
    id, label, set, spare, path: `assets/status-emblems/${id}.png`
  })));
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  // All 106 source-cell exports have been inspected at full and compact sizes.
  const available = Object.freeze(entries.map(entry => entry.id));
  const aliases = Object.freeze({
    "ban": "banned",
    "restrict": "restricted",
    "unban-protection": "unban-protected",
    "buff-restrict-immune": "restrict-immune",
    "substitute-attached": "substitute-attached",
    "instance-restrict": "instance-restricted",
    "ban-phase-protection": "ban-protected-this-phase",
    "global-move-restriction": "move-deleted",
    "cold-wave-suppression": "cold-wave",
    "ongoing-effect-text-replacement": "lingering-aroma",
    "curse-move-delete": "move-deleted",
    "curse-iron-ball": "forced-item",
    "curse-toxic-orb": "forced-item",
    "curse-flame-orb": "forced-item",
    "curse-silencing": "silenced",
    "curse-haze": "haze",
    "curse-purge": "purge-mark",
    "curse-knock-off": "knock-off",
    "curse-imprison": "imprisoned",
    "curse-devolve": "devolve",
    "curse-foresight": "foresight-marked",
    "victory-road-safe-haven": "safe-haven-protective-custody",
    "victory-road-protective-custody": "safe-haven-protective-custody",
    "victory-road-witness-protection": "witness-protection",
    "victory-road-insurance-policy": "insurance-policy",
    "victory-road-guardian-angel": "guardian-angel",
    "graveyard-badge-hex": "badge-hex",
    "graveyard-move-seal": "move-seal",
    "graveyard-ability-seal": "ability-seal",
    "graveyard-item-burial": "item-burial",
    "graveyard-lingering-hex": "lingering-hex",
    "graveyard-restrict-rite": "restrict-rite",
    "levelBonus": "level-bonus",
    "evCapBonus": "ev-cap-bonus",
    "moveGrant": "move-grant",
    "abilityGrant": "ability-grant",
    "badgeReduction": "badge-reduction"
  });
  const get = id => byId.get(String(id || "")) || null;
  function forStatus(type) {
    return get(type) || (Object.prototype.hasOwnProperty.call(aliases, type) ? get(aliases[type]) : null);
  }
  const escape = value => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  // A caller must supply the verified available IDs. Never send a request for a missing asset.
  // Call only with already-authorized public/private presentation data; this module must not inspect game state.
  function markup(id, { available: verified = available, label, detail = "", showLabel = false } = {}) {
    const entry = get(id);
    if (!entry) return "";
    const text = String(label || entry.label);
    const has = verified instanceof Set ? verified.has(id) : Array.isArray(verified) && verified.includes(id);
    const visual = has ? `<img class="status-emblem-image" src="${entry.path}" alt="" decoding="async" draggable="false">` : `<span class="status-emblem-fallback">${escape(text)}</span>`;
    const tooltip = detail ? ` tabindex="0" data-tooltip-title="${escape(text)}" data-tooltip-text="${escape(detail)}"` : "";
    return `<span class="status-emblem" role="img" aria-label="${escape(text)}" title="${escape(detail ? text + ": " + detail : text)}"${tooltip}>${visual}${has && showLabel ? `<span class="status-emblem-label">${escape(text)}</span>` : ""}</span>`;
  }
  // Decorate a label already displayed by the caller; never query state or
  // infer eligibility from the presence of an illustration.
  const displayAliases = Object.freeze({
    active: "active-roster", reserved: "reserve", substitute: "substitute-attached",
    "devolved": "devolve", "curse: max 2 moves": "silenced", "curse: iron ball": "forced-item",
    "curse: toxic orb": "forced-item", "curse: flame orb": "forced-item", "curse: imprisoned": "imprisoned",
    "curse: purge": "purge-mark", "curse: move deleted": "move-deleted", "curse: knock off": "knock-off",
    "move deleter": "move-deleted", "safe haven": "safe-haven-protective-custody",
    "protective custody": "safe-haven-protective-custody", "team locked": "team-locked"
  });
  function forLabel(label) {
    const key = String(label || "").trim().toLowerCase().replace(/^[^\p{L}\p{N}]+/u, "");
    const core = key.split(" - ")[0];
    const exact = entries.find(entry => !entry.spare && entry.label.toLowerCase() === core);
    if (exact) return exact;
    if (Object.prototype.hasOwnProperty.call(displayAliases, core)) return get(displayAliases[core]);
    if (/^devolved to\s/.test(core)) return get("devolve");
    if (/^move deleter:/.test(core) || /^curse: .+ banned$/.test(core)) return get("move-deleted");
    if (/^curse: knock off\b/.test(core)) return get("knock-off");
    if (/^haze\b/.test(core)) return get("haze");
    return null;
  }
  function glyph(id, fallback = "") {
    const entry = get(id);
    return entry && available.includes(id) ? `<img class="status-emblem-image" src="${entry.path}" alt="" decoding="async" draggable="false">` : escape(fallback);
  }
  function decorate(label, id = "") {
    const entry = (id && forStatus(id)) || forLabel(label);
    return entry && available.includes(entry.id) ? `<span class="status-emblem-inline">${glyph(entry.id)}<span>${escape(label)}</span></span>` : escape(label);
  }
  return Object.freeze({ entries, available, get, forStatus, forLabel, markup, glyph, decorate });
});

