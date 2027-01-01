// Optional Perks use the same timing, private offers and commands as the Player Sheet.
window.SagaRefereeActivation = (() => {
  "use strict";
  let draft = null;
  const artwork = {
    "cool-move": "move-grant", "cool-ability": "ability-grant", coaching: "training-credit",
    "roid-rage": "level-bonus", "substitute-doll": "substitute-attached"
  };

  function offers(playerId) {
    const player = state.players.find(p => p.id === playerId);
    if (!player || !connectedUndoRoom() || !currentProfileCanControlPlayer(player)
      || !ordinaryControlTimingStatusForState(state, false, playerId).open) return [];
    const rows = [];
    for (const [id, title] of Object.entries(SagaDevelopmentPerks.names)) {
      for (const use of SagaDevelopmentPerks.available(state, playerId, id)) {
        const kind = SagaDevelopmentPerks.kind(id);
        rows.push({ id, title, kind, assignment: use.id,
          detail: kind === "move" ? "Teach a permanent move" : "Grant a permanent Ability",
          uses: use.usesRemaining + (id === "coaching" ? " left this Gym" : " left") });
      }
    }
    for (const row of currentPrivateGameplayView()?.ownedControlPerks || []) {
      if (row.playerId !== playerId || !row.open || row.wait) continue;
      rows.push({ id: row.perkId, title: row.title, targets: row.targets, assignment: "",
        detail: row.perkId === "roid-rage" ? "+3 Levels, +252 EV capacity and Restrict immunity for two Gyms" :
          "Block the first eligible negative effect this Gym", uses: "Ready" });
    }
    return rows;
  }

  function emblem(row) {
    return `<img width="40" height="40" src="assets/status-emblems/${artwork[row.id]}.png" alt="">`;
  }

  function menu(playerId) {
    const rows = offers(playerId);
    if (!rows.length) return "";
    return `<div class="ref-perk-list">${rows.map(row => `
      <button type="button" class="ref-inventory-link" data-ref-perk="${escapeHtml(row.id)}" data-ref-assignment="${escapeHtml(row.assignment)}">
        ${emblem(row)}<span><strong>${escapeHtml(row.title)}</strong><small>${escapeHtml(row.detail)}</small></span>
        <b>${escapeHtml(row.uses)}</b>
      </button>`).join("")}</div>`;
  }

  function context(playerId) {
    return JSON.stringify([activeSiteProfileId(), backendSync.saveIdentityEpoch, liveRefereeNavigationKey(), playerId]);
  }

  function current(playerId) {
    if (!draft || draft.key !== context(playerId)) return null;
    return offers(playerId).find(row => row.id === draft.id && row.assignment === draft.assignment);
  }

  function roster(row, playerId) {
    return (state.pokemonRecords || []).filter(p => p.trainerId === playerId &&
      (row.kind ? SagaDevelopmentPerks.eligible(p) : row.targets.includes(p.id)));
  }

  function traits(row, target) {
    return target && row.kind ? frontierRewardOptions(target, { id: row.kind + "-injection", reward: row.kind }) : [];
  }

  function render(playerId) {
    const row = current(playerId);
    const back = liveRefereeChoiceButtonMarkup({ label: "Back", screen: "effects" });
    if (!row) return liveRefereeGameScreenMarkup({ situation: "This Perk is no longer available.",
      choices: liveRefereeNavActionsMarkup([back]) });
    const targets = roster(row, playerId);
    const selected = targets.find(p => p.id === draft.target);
    const options = SagaBattleChoices.ranked(traits(row, selected), row.kind, selected);
    const groups = new Map();
    for (const {tier,name} of options) {
      const label = SagaBattleChoices.labels[tier] || (tier === "useful" ? "Useful" : "Niche");
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(name);
    }
    if (!selected) draft.target = "";
    if (!options.some(o => o.name === draft.trait)) draft.trait = "";
    const name = p => escapeHtml(tmShopPokemonDisplayLabel(p, targets));
    const kind = row.kind === "ability" ? "Ability" : "Move";
    const chooser = row.kind && selected ? `
      <label class="ref-trait">${kind} for ${name(selected)}
        <select data-ref-trait data-recipient-id="${escapeHtml(selected.id)}" ${options.length ? "" : "disabled"}>
          <option value="">${options.length ? "Choose " + (row.kind === "ability" ? "an Ability" : "a move") : "No legal choices"}</option>
          ${[...groups].map(([label,names]) => `<optgroup label="${label}">${names.map(n => `<option ${draft.trait === n ? "selected" : ""}>${escapeHtml(n)}</option>`).join("")}</optgroup>`).join("")}
        </select>
      </label>${options.length ? BattleChoiceCards.browse(row.kind) : ''}` : "";
    const cards = targets.map(p => `
      <button type="button" class="ref-recipient" data-ref-recipient="${escapeHtml(p.id)}" aria-pressed="${selected === p}">
        ${renderPokemonSpriteContent(p)}<strong>${name(p)}</strong>
      </button>`).join("");
    return liveRefereeGameScreenMarkup({
      className: "ref-activation",
      situation: row.title,
      detail: row.detail + (row.kind ? "." : ". Declaring starts a two-Gym cooldown."),
      body: `<div class="ref-activation-bar">${emblem(row)}<strong>${selected ? name(selected) : "Choose a recipient"}</strong>
        <span>${escapeHtml(row.uses)}</span></div>
        ${chooser}<div class="ref-recipients" role="group" aria-label="Active roster">${cards || "No eligible recipients."}</div>`,
      choices: liveRefereeNavActionsMarkup([back, liveRefereeChoiceButtonMarkup({
        label: "Declare " + row.title, variant: "primary", attrs: "data-ref-declare",
        disabled: !selected || (row.kind && !draft.trait) || perkCommandBusy
      })], { compact: true })
    });
  }

  function bind(panel, screen, playerId) {
    const gym = Number(state.gym);
    const arena = TEAM_ARENA_REGIONS.includes(state.series) && Number.isInteger(gym) && gym >= 1 && gym <= 9
      ? "url(/assets/team-arenas/" + state.series.toLowerCase() + "/gym-0" + gym + ".webp)" : "none";
    if (panel.style.getPropertyValue("--ref-arena") !== arena) panel.style.setProperty("--ref-arena", arena);
    if (screen !== "perkTarget") draft = null;
    if (screen === "effects") {
      for (const button of panel.querySelectorAll("[data-ref-perk]")) {
        button.onclick = () => {
          draft = { key: context(playerId), id: button.dataset.refPerk,
            assignment: button.dataset.refAssignment, target: "", trait: "" };
          liveRefereeSetScreen("perkTarget");
          panel.querySelector(".ref-recipient")?.focus({ preventScroll: true });
        };
      }
    }
    const confirm = panel.querySelector("[data-ref-declare]");
    if (!confirm || !draft) return;
    const trait = panel.querySelector("[data-ref-trait]");
    if (trait) trait.onchange = () => {
      draft.trait = trait.value;
      confirm.disabled = !trait.value || perkCommandBusy;
    };
    for (const button of panel.querySelectorAll("[data-ref-recipient]")) {
      button.onclick = () => {
        if (draft.target !== button.dataset.refRecipient) draft.trait = "";
        draft.target = button.dataset.refRecipient;
        renderLiveRefereePanel();
        const next = panel.querySelector("[data-ref-trait]") || panel.querySelector('[data-ref-recipient][aria-pressed="true"]');
        next?.focus();
      };
    }
    confirm.onclick = async () => {
      if (perkCommandBusy || playerId !== liveRefereeControlledPlayerId()) return;
      const row = current(playerId);
      const target = row && roster(row, playerId).find(p => p.id === draft.target);
      if (!target || (row.kind && !traits(row, target).some(o => o.name === draft.trait))) {
        renderLiveRefereePanel();
        return;
      }
      confirm.disabled = true;
      try {
        await sendPerkCommand(row.kind ? "declare-development-perk" : "declare-owned-control", playerId,
          { perkId: row.id, targetPokemonId: target.id, ...(row.kind ? { assignmentId: row.assignment, trait: draft.trait } : {}) });
      } finally {
        if (confirm.isConnected) confirm.disabled = !!trait && !trait.value;
      }
    };
  }
  return { offers, menu, render, bind };
})();
