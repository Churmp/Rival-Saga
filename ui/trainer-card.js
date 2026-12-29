/* Presentation only: uses the app's delivered player state and existing controls. */
(function () {
  "use strict";
  const registry = window.SagaTrainerBackgrounds;
  const vectorFrames = {
    "volcanic-obsidian": "Volcanic Obsidian",
    "volcanic-violet": "Volcanic Obsidian — Toxic Caldera",
    "neo-circuit": "Neo Circuit",
    "neo-magenta": "Neo Circuit — Emergency",
    "ancient-relic": "Ancient Relic",
    "ancient-turquoise": "Ancient Relic — Dark Silver",
    "electric-thunderstorm": "Electric Thunderstorm",
    "thunderstorm-violet": "Electric Thunderstorm — Violet Sunset",
    "tidal-elegance": "Tidal Elegance — Soft Enamel",
    "tidal-elegance-gloss": "Tidal Elegance — Original Gloss",
    "solar-dawn": "Solar Dawn",
    "solar-eclipse": "Solar Dawn — Eclipse",
    "celestial-moonlit": "Celestial Moonlit",
    "celestial-midnight": "Celestial Moonlit — Midnight",
    "art-nouveau": "Art Nouveau",
    "art-nouveau-autumn": "Art Nouveau — Autumn"
  };
  const artwork = {
    "volcanic-violet": "volcanic-toxic-standard-v2.png",
    "neo-magenta": "neo-emergency-preview.png",
    "ancient-turquoise": "ancient-dark-silver-preview.png",
    "thunderstorm-violet": "storm-purple-warm-preview.png",
    "volcanic-obsidian": "volcanic-standard-v2.png",
    "neo-circuit": "neo-circuit-bronze-preview.png",
    "ancient-relic": "ancient-temple-preview.png",
    "electric-thunderstorm": "storm-luminous-preview.png",
    "tidal-elegance": "tidal-elegance-sculpted.png",
    "tidal-elegance-gloss": "tidal-elegance-sculpted.png",
    "solar-dawn": "solar-dawn-raised-preview.png",
    "celestial-moonlit": "celestial-moonlit-enamel-open.png",
    "art-nouveau": "art-nouveau-enamel-open.png",
    "solar-eclipse": "solar-eclipse-raised.png",
    "celestial-midnight": "celestial-midnight.png",
    "art-nouveau-autumn": "art-nouveau-autumn.png"
  };
  const options = {
    trim: { gold: "Gilded Gold", silver: "Silver Arcane", crimson: "Crimson Royal", emerald: "Emerald Ranger", violet: "Violet Mystic", site: "Website accent" },
    frame: { ...vectorFrames },
    scene: Object.fromEntries(Object.values(registry.backgrounds).map(entry => [entry.id, entry.label])),
    font: { regal: "Regal · Georgia", classic: "Classic · Palatino", modern: "Modern · Trebuchet" }
  };
  const defaults = { trim: "gold", frame: "tidal-elegance", scene: registry.defaultId, font: "regal", cardOpacity: 100, panelOpacity: 100 };
  const normalize = value => Object.fromEntries(Object.keys(defaults).map(key => [key,
    key.endsWith("Opacity") ? (value?.[key] == null || !Number.isFinite(Number(value[key])) ? defaults[key] : Math.max(0, Math.min(100, Number(value[key])))) :
    key === "frame" && value?.[key] === "tidal-elegance-soft" ? "tidal-elegance" :
    Object.hasOwn(options[key], value?.[key]) ? value[key] : defaults[key]]));
  const byId = id => document.getElementById(id);
  function applyFrame(card, id) {
    if (card.dataset.renderedFrame === id) return;
    card.dataset.renderedFrame = id;
    card.querySelectorAll(".saga-frame-art, .saga-frame-glass, .saga-vector-art, .saga-vector-glass").forEach(node => node.remove());
    card.classList.remove("has-frame-art");
    card.classList.toggle("has-vector-frame", Boolean(vectorFrames[id]));
    card.classList.toggle("has-approved-art", Boolean(artwork[id]));
    const title = byId("trainerMetaLine");
    card.querySelector(".saga-profile__class").before(title);
    const left = card.querySelector('.saga-profile__stats--left');
    const right = card.querySelector('.saga-profile__stats--right');
    const order = vectorFrames[id] ? [['balance', 'momentum', 'badges'], ['series-record', 'overall-record', 'saga-points']] : [['series-record', 'momentum', 'badges'], ['overall-record', 'saga-points', 'balance']];
    for (const [index, keys] of order.entries()) for (const key of keys) (index ? right : left).append(byId(`saga-${key}`).closest('.saga-stat'));
    if (vectorFrames[id]) {
      const asset = artwork[id];
      card.insertAdjacentHTML('afterbegin', `<img class="saga-vector-art" src="/assets/trainer-frames/circular/${asset}" alt="" aria-hidden="true"><div class="saga-vector-glass" aria-hidden="true"><i></i><i></i><i></i><i></i></div>`);
      return;
    }
  }
  let mounted = false;
  function mount() {
    if (mounted) return;
    const host = byId("trainerCard");
    if (!host) return;
    host.classList.remove("identity-card");
    host.classList.add("trainer-card-integration");
    host.insertAdjacentHTML("afterbegin", window.SagaTrainerCardTemplate);
    const card = byId("saga-trainer-card");
    const hero = document.createElement("section");
    hero.className = "saga-trainer-hero";
    hero.setAttribute("aria-label", "Trainer location showcase");
    card.before(hero);
    card.querySelector(".saga-profile__scene").remove();
    hero.append(card);
    const titleFooter = document.createElement("div");
    titleFooter.id = "saga-title-footer";
    titleFooter.className = "saga-title-footer";
    titleFooter.hidden = true;
    hero.append(titleFooter);
    const scenery = document.createElement("img");
    scenery.className = "player-page__scenery";
    scenery.alt = "";
    scenery.setAttribute("aria-hidden", "true");
    byId("playerHubView").prepend(scenery);
    const move = (id, target, className) => {
      const node = byId(id);
      if (className) node.className = className;
      byId(target).replaceWith(node);
    };
    move("activePlayerName", "saga-name", "saga-profile__name");
    move("trainerMetaLine", "saga-title", "saga-profile__title");
    move("activeTrainerClassDetail", "saga-class", "saga-class-button");
    const primaryClass=byId("activeTrainerClassDetail");
    const classLabels=document.createElement("span");
    classLabels.className="saga-class-labels";
    primaryClass.before(classLabels);
    classLabels.append(primaryClass,byId("activeSecondaryTrainerClass"),byId("collectionProgress"));
    const avatar = byId("trainerAvatarButton");
    avatar.className = "saga-avatar-button";
    byId("activeTrainerAvatar").className = "saga-profile__avatar";
    byId("saga-avatar").replaceWith(avatar);
    const statIds = { activeSeriesRecord: "saga-series-record", activeRecord: "saga-overall-record", activeMomentum: "saga-momentum", activeBadgePoints: "saga-badges", activeSagaPoints: "saga-saga-points", activeBalance: "saga-balance" };
    for (const [id, target] of Object.entries(statIds)) byId(target).replaceChildren(byId(id));
    const toolbar = host.querySelector(".identity-actions");
    host.append(byId("trainerProfilePanel"), byId("playerNotificationsPanel"));
    const preferences = document.querySelector(".game-menu-preferences");
    const controls = document.createElement("div");
    controls.className = "trainer-preference-controls";
    const profile = byId("trainerProfileToggle");
    profile.className = "";
    profile.textContent = "Customize trainer card";
    const theme = byId("themeToggle");
    theme.className = "";
    theme.textContent = "Header theme";
    const notifications = byId("playerNotificationsToggle");
    notifications.className = "trainer-pending-notifications";
    notifications.querySelector(".notification-glyph").textContent = "Pending trainer choices";
    controls.append(profile, theme, byId("themeMenu"), notifications);
    preferences.append(controls);
    toolbar.remove();
    host.append(byId("activeBulletinQuestSection"));
    host.querySelector(".trainer-banner-body").remove();
    byId("saga-effect-items").tabIndex = 0;
    byId("saga-effect-items").setAttribute("aria-label", "Ongoing trainer effects");
    const tooltip = document.createElement("div");
    tooltip.id = "trainer-detail-tooltip";
    tooltip.className = "trainer-detail-tooltip";
    tooltip.setAttribute("role", "tooltip");
    tooltip.hidden = true;
    document.body.append(tooltip);
    let described;
    const hideDetail = () => {
      tooltip.hidden = true;
      described?.removeAttribute("aria-describedby");
      described = null;
    };
    const showDetail = event => {
      const item = event.target.closest(".saga-perk, .saga-effect");
      if (!item) return;
      hideDetail();
      described = item;
      tooltip.textContent = item.getAttribute("aria-label") || item.title;
      tooltip.hidden = false;
      item.setAttribute("aria-describedby", tooltip.id);
      const rect = item.getBoundingClientRect();
      tooltip.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - tooltip.offsetWidth - 8))}px`;
      tooltip.style.top = `${Math.max(8, rect.top - tooltip.offsetHeight - 8)}px`;
    };
    document.addEventListener("focus", showDetail, true);
    card.addEventListener("pointerover", showDetail);
    document.addEventListener("blur", hideDetail, true);
    card.addEventListener("pointerout", hideDetail);
    card.addEventListener("keydown", event => { if (event.key === "Escape") hideDetail(); });
    window.addEventListener("scroll", () => {
      if (described && document.activeElement === described) showDetail({ target: described });
      else hideDetail();
    }, true);
    window.addEventListener("resize", hideDetail);
    byId("trainerProfilePanel").addEventListener("change", event => {
      if (event.target.matches('[data-trainer-appearance="scene"]')) updatePreview(event.currentTarget, event.target.value);
    });
    byId("trainerProfilePanel").addEventListener("error", event => {
      const img = event.target;
      if (!img.matches?.(".trainer-background-preview img") || img.dataset.fallback) return;
      img.dataset.fallback = "true";
      img.src = registry.resolve(registry.fallbackId).image;
      img.closest("figure").querySelector("figcaption").textContent = "Preview unavailable — showing fallback scenery";
    }, true);
    mounted = true;
  }
  function fields(value) {
    const appearance = normalize(value);
    const sliders = [["cardOpacity", "Trainer Card opacity"], ["panelOpacity", "Collection & inventory opacity"]].map(([key, label]) =>
      `<label class="trainer-opacity-control">${label}<span><input type="range" min="0" max="100" step="1" data-trainer-appearance="${key}" value="${appearance[key]}" aria-label="${label}"><output data-opacity-value="${key}">${appearance[key]}%</output></span></label>`).join("");
    return sliders + Object.entries(options).filter(([key]) => key !== "trim").map(([key, values]) => `<label>${key === "scene" ? "Trainer background" : key === "frame" ? "Frame style" : key === "trim" ? "Color theme" : "Card font"}<select data-trainer-appearance="${key}">${Object.entries(values).map(([id, label]) => `<option value="${id}"${appearance[key] === id ? " selected" : ""}>${label}</option>`).join("")}</select></label>`).join("") + previewMarkup(appearance.scene);
  }
  const escape = value => String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  function previewMarkup(id) {
    const scene = registry.resolve(id);
    return `<figure class="trainer-background-preview"><img src="${escape(scene.image)}" alt="${escape(scene.label)}"><figcaption>${escape(scene.label)}</figcaption></figure>`;
  }
  function updatePreview(panel, id) {
    const scene = registry.resolve(id);
    const preview = panel.querySelector(".trainer-background-preview");
    if (!preview) return;
    const img = preview.querySelector("img");
    delete img.dataset.fallback;
    img.src = scene.image;
    img.alt = scene.label;
    img.style.objectPosition = scene.position;
    preview.querySelector("figcaption").textContent = scene.label;
  }
  const imageLoads = new Map();
  function loadBackground(scene) {
    if (!imageLoads.has(scene.id)) imageLoads.set(scene.id, new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = scene.image;
    }));
    return imageLoads.get(scene.id);
  }
  function applyBackground(page, id) {
    const scene = registry.resolve(id);
    if (page.dataset.background === scene.id) return;
    page.dataset.background = scene.id;
    const apply = entry => {
      page.dataset.renderedBackground = entry.id;
      page.querySelector(".player-page__scenery").src = entry.image;
    };
    apply(registry.resolve(registry.fallbackId));
    loadBackground(scene).then(loaded => {
      if (page.dataset.background === scene.id) apply(loaded ? scene : registry.resolve(registry.fallbackId));
    });
  }
  function readFields(panel) {
    return normalize({ trim: byId("saga-trainer-card").dataset.trim, ...Object.fromEntries([...panel.querySelectorAll("[data-trainer-appearance]")].map(select => [select.dataset.trainerAppearance, select.value])) });
  }
  function render({ player, assignments = [], statuses = [] }) {
    mount();
    const card = byId("saga-trainer-card");
    if (!card) return;
    refreshCollection();
    const appearance = normalize(player.trainerCardAppearance);
    for (const key of ["trim", "frame", "font"]) card.dataset[key] = appearance[key];
    card.style.setProperty("--trainer-decoration-opacity", appearance.cardOpacity / 100);
    byId("sheetView")?.style.setProperty("--collection-decoration-opacity", appearance.panelOpacity / 100);
    document.querySelectorAll("[data-opacity-value]").forEach(output => { output.value = appearance[output.dataset.opacityValue] + "%"; });
    applyFrame(card, appearance.frame);
    applyBackground(byId("playerHubView"), appearance.scene);
    card.classList.toggle("has-trainer-title", Boolean(player.title));
    byId("saga-title-footer").hidden = true;
    card.setAttribute("aria-label", `Trainer profile for ${player.name || "Trainer"}`);
    byId("activePlayerName").title = player.name || "";
    byId("saga-balance").style.setProperty("--balance-digits", String(Math.max(6, byId("activeBalance").textContent.length)));
    byId("trainerMetaLine").title = player.title || "No title unlocked";
    byId("activeTrainerAvatar").src = TrainerCoinUI.portrait(player) || "assets/trainer-card/avatar-traveler.svg";
    byId("activeTrainerAvatar").alt = `${player.name || "Trainer"} avatar`;
    byId("activeTrainerAvatar").onerror = function () {
      this.onerror = null;
      this.src = "assets/trainer-card/avatar-traveler.svg";
    };
    // Replay rarity assignment history to preserve holes and replacement positions.
    // Name-only legacy perks are not assigned an invented rarity.
    const slots = { A: [null], B: [null, null], C: [null, null, null] };
    for (const assignment of assignments.filter(entry => entry.playerId === player.id)) {
      const row = slots[assignment.tier];
      if (!row) continue;
      const replacement = row.findIndex(entry => entry?.status === "replaced" && entry.replacedByPerkId === assignment.perkId);
      const explicit = Number.isInteger(assignment.slotIndex) ? assignment.slotIndex : -1;
      const empty = row.findIndex(entry => !entry);
      const retired = row.findIndex(entry => entry && ["removed", "consumed"].includes(entry.status));
      const index = explicit >= 0 && explicit < row.length ? explicit
        : replacement >= 0 ? replacement : empty >= 0 ? empty : retired;
      if (index >= 0) row[index] = assignment;
    }
    const entries = [...slots.A, ...slots.B, ...slots.C];
    let count = 0;
    [...byId("saga-perk-slots").children].forEach((button, index) => {
      const entry = entries[index];
      const name = entry?.status === "active" ? entry.perkName || "" : "";
      if (name) count++;
      const label = `${button.dataset.slot} perk: ${name || "empty"}`;
      button.classList.toggle("is-filled", Boolean(name));
      button.querySelector(".saga-perk__name").textContent = name;
      button.title = label;
      button.setAttribute("aria-label", label);

    });
    byId("saga-perks-count").textContent = `${count}/6`;
    const effects = [];
    for (const [type, values] of [["buff", player.buffs], ["nerf", player.nerfs], ["status", statuses]]) {
      for (const value of Array.isArray(values) ? values : []) {
        const name = typeof value === "string" ? value : value?.name;
        if (!name || effects.some(chip => chip.dataset.effectName === name) || name === "Reserved space" || (value?.status && value.status !== "active") || value?.pokemonId || value?.pokemonRecordId) continue;
        const chip = document.createElement("span");
        chip.className = `saga-effect saga-effect--${type}`;
        chip.tabIndex = 0;
        chip.dataset.effectName = name;
        chip.title = `${type === "buff" ? "Buff" : type === "nerf" ? "Nerf" : "Ongoing effect"}: ${name}`;
        const arrow = document.createElement("span");
        arrow.className = "saga-effect__arrow";
        arrow.textContent = type === "buff" ? "↑" : type === "nerf" ? "↓" : "◇";
        arrow.setAttribute("aria-hidden", "true");
        const label = document.createElement("span");
        label.className = "saga-effect__label";
        label.textContent = name;
        chip.setAttribute("aria-label", chip.title);
        chip.append(arrow, label);
        effects.push(chip);
      }
    }
    byId("saga-effects-count").textContent = String(effects.length);
    if (!effects.length) {
      const empty = document.createElement("span");
      empty.className = "saga-effects__empty";
      empty.textContent = "No active buffs or nerfs";
      effects.push(empty);
    }
    byId("saga-effect-items").replaceChildren(...effects);
  }
  window.SagaTrainerCard = { mount, render, fields, readFields, normalize };
  mount();
  const refreshCollection=mountCollection();
  function mountCollection(){
    'use strict';
    const trigger=document.getElementById('collectionProgress'),dialog=document.getElementById('collectorPromotion');
    const body=dialog.querySelector('[data-collection-body]'),submit=dialog.querySelector('[data-collection-submit]');
    const offer=()=>currentPrivateGameplayView()?.collectorPromotions?.find(o=>o.playerId===activePlayer()?.id);
    let key='',choice='';
    function refresh(){
      const o=offer();
      trigger.hidden=!o;
      trigger.classList.toggle('hidden',!o);
      if(!o){dialog.close();return;}
      trigger.textContent=o.classes.length?'Promote Collector':'Collection · '+(o.total-o.missing.length)+' / '+o.total;
      if(!dialog.open)return;
      const next=JSON.stringify([currentBackendGameId(),o]);
      if(key===next)return;
      key=next;choice='';
      body.innerHTML=o.missing.length?'<h3>Types still needed</h3><p>'+o.missing.map(escapeHtml).join(' · ')+'</p><p>Previously obtained Pokémon count even after leaving your roster.</p>':
        o.classes.length?'<h3>All '+o.total+' types collected</h3><p>Choose a new Trainer Class. You can close this window to decide later.</p><div class="action-choice-grid">'+
        o.classes.map(name=>'<button type="button" class="action-choice-card" aria-pressed="false" data-promote-class="'+escapeHtml(name)+'">'+escapeHtml(name)+'</button>').join('')+'</div>':
        '<p>'+(o.used?'Promotion complete.':'All types collected. No promotion is available right now.')+'</p>';
      submit.closest('footer').hidden=!o.classes.length;
      submit.closest('footer').classList.toggle('hidden',!o.classes.length);
      submit.disabled=true;
      dialog.querySelector('[role=status]').textContent='Choose a Class to preview your promotion.';
    }

    trigger.addEventListener('click',()=>{key='';dialog.showModal();refresh();});
    dialog.querySelector('[data-collection-close]').onclick=()=>dialog.close();
    body.addEventListener('click',event=>{
      const b=event.target.closest('[data-promote-class]');
      if(!b)return;
      choice=b.dataset.promoteClass;
      for(const item of body.querySelectorAll('[data-promote-class]')){
        item.setAttribute('aria-pressed',String(item===b));
        item.classList.toggle('selected',item===b);
      }
      dialog.querySelector('[role=status]').textContent='Your primary Class will change to '+choice+'.';
      submit.disabled=false;
    });
    submit.onclick=async()=>{
      const o=offer();
      if(!o?.classes.includes(choice)||key!==JSON.stringify([currentBackendGameId(),o]))return refresh();
      submit.disabled=true;
      if(await requestServerTeamChange('complete-the-collection',o.playerId,'','',{sourceId:o.sourceId,className:choice}))dialog.close();
      else submit.disabled=false;
    };
    return refresh;
  }
}());



