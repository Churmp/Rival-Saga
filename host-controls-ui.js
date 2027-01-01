"use strict";

window.RivalSagaHostControls = (() => {
  const dialog = document.querySelector("#hostControlsDialog");
  const body = document.querySelector("#hostControlsBody");
  const areaNav = document.querySelector("#hostControlsAreas");
  const footerActions = document.querySelector("#hostControlsActions");
  const status = document.querySelector("#hostControlsStatus");
  const contextLabel = document.querySelector("#hostControlsContext");
  const launcher = document.querySelector("#gameMenuHostControls");
  const areas = { phase: "Phase Progression", battle: "Battle testing", trainers: "Trainers", roster: "Roster", inventory: "Inventory", balance: "Balance", setup: "Gym Setup", kits: "Starter Kits" };
  const phaseNames = { start: "Gym Start", action: "Action", battle: "Battle", "battle-results": "Results", shop: "Shop" };
  const repairs = { roster: { "add-pokemon": "Add Pokémon", "rename-pokemon": "Correct nickname", "reset-evolution": "Reset Evolution", "force-release": "Force release" },
    inventory: { "grant-token": "Grant Token", "remove-token": "Remove Token" }, balance: { "set-balance": "Set balance" } };
  const stages = { start: ["Class preparation", "Gym opening", "Pre-Gym decisions"],
    battle: ["Team Building", "Sabotage", "Team Preview", "Rival Battles"],
    "battle-results": ["Gym Payout", "Post-payout procedures", "Victory Road", "Momentum Wheel"],
    shop: ["Shopping", "End Shopping", "Next Gym or Series"] };
  let session;
  let control = null, changingControl = false;
  function currentControl() {
    return control && control.key === identity() && !tokenScenarioSandboxActive() ? control : null;
  }
  function acceptControl(value) {
    const previous = currentControl();
    control = value ? { ...value, key: identity() } : null;
    if (previous?.id !== control?.id) {
      resetLiveRefereeScreenState();
      liveRefereeQaSeat = "";
      classArchiveViewCache = null;
      classArchiveDraft = null;
    }
    if (control?.acting) state.activePlayerId = control.playerId;
  }
  function controlButton(playerId, compact = false) {
    if (!playerId || currentControl()?.playerId === playerId || !canOpen() || tokenScenarioSandboxActive()) return "";
    const player = state.players.find(row => row.id === playerId);
    if (!player || playerOwnerProfileId(player) === siteShellState.authenticatedUserId) return "";
    if (compact) return `<button type="button" class="ghost-button mini-button" data-take-trainer="${escapeHtml(player.id)}" aria-label="Take control of ${escapeHtml(player.name)}">${escapeHtml(player.name)}</button>`;
    return `<button type="button" class="buy-button" data-take-trainer="${escapeHtml(player.id)}">Take control of ${escapeHtml(player.name)}</button>`;
  }
  function openingControls() {
    if (currentPhase() !== "start" || currentControl() || !canOpen() || tokenScenarioSandboxActive()) return "";
    const choices = state.players.filter(player => !currentProfileCanControlPlayer(player))
      .map(player => controlButton(player.id, true)).join("");
    if (!choices) return "";
    return `<details class="opening-host-controls" data-referee-disclosure="opening-host">
      <summary>Host &middot; Take control</summary>
      <div class="opening-host-seats">${choices}</div>
    </details>`;
  }
  function banner() {
    const active = currentControl();
    if (!active) return "";
    const name = escapeHtml(livePlayerName(active.playerId));
    return `<div class="trainer-control-strip"><strong>${active.acting ? "Acting for " + name : "Host is playing for " + name}</strong>
      <button type="button" class="ghost-button mini-button" data-end-control="${escapeHtml(active.id)}">${active.acting ? "Release control" : "Reclaim control"}</button></div>`;
  }
  let followKey = "", pendingTimer, lastDecision = "";
  function homeSeat() {
    return state.players.find(p => playerOwnerProfileId(p) === siteShellState.authenticatedUserId)?.id;
  }
  function generated(player) {
    return player && activeSiteGame()?.members?.some(m => m.userId === playerOwnerProfileId(player) && m.testAccount === true);
  }
  function testSeatId() {
    const active = currentControl();
    return active?.acting && generated(state.players.find(p => p.id === active.playerId)) ? active.playerId : "";
  }
  let road;
  function acceptRoad(stage) {
    if (!canOpen() || !stage || stage.version < backendSync.version || tokenScenarioSandboxActive()) return;
    if (road?.key === identity() && stage.version <= road.version) return;
    road = {key:identity(), version:stage.version, turn:stage.queue?.[0], handoff:stage.handoff};
    renderControl();
  }
  function decisionQueue() {
    const prompt = getCurrentLivePrompt(), flow = currentLiveRefereeFlowState();
    const make = (ids, title, link = "live") => ({
      ids: [...new Set(ids)].filter(id => state.players.some(p => p.id === id)), title, link
    });
    const event = currentGymEventTask(prompt);
    if (event && !event.recap && gymEventInPlay()) return make(event.waiting, event.title, "events");
    const owner = liveRefereeCurrentDecisionPlayerId(prompt);
    if (prompt.pendingEvent || prompt.currentPriorityPlayerId) {
      const waiting = prompt.waitingOnPlayerIds || [];
      const ids = prompt.currentPriorityPlayerId ? [prompt.currentPriorityPlayerId]
        : waiting.length && (prompt.type === "ballot" || !owner) ? waiting
        : [owner || prompt.currentActorPlayerId];
      return make(ids, prompt.title || "Referee decision", prompt.pendingEvent?.sourceType === "pandaemonium-ballot" ? "victoryRoad" : "live");
    }
    const revision = currentPhase() === "battle" && currentBlockingBattleRevisionOperation();
    const review = revision?.revisionTasks?.find(row => row.status === "pending");
    if (review) return make([review.playerId], "Review team");
    const wheel = state.classAcquisitions?.find(row => !["completed","queued"].includes(row.status));
    if (wheel || currentProvisionalDeclaration(state)) return make([owner], "Referee decision");
    if (["start","action"].includes(currentPhase())) {
      const draft = SagaModifierActionRules.active(state).find(row => row.modifierId === "type-draft");
      if (draft && draft.parameters.picks.length < draft.parameters.order.length) {
        const {order,picks,placements} = draft.parameters;
        const waiting = order.filter(id => !picks.some(p => p.playerId === id));
        return make(waiting.filter(id => placements[id] === placements[waiting[0]]), "Type Draft");
      }
    }
    if (currentPhase() === "start") {
      const opening = currentEventOpening();
      if (opening?.stage === "gym-start" || (!opening && flow === "gymStart")) {
        const special = currentLuckyFind()?.playerId || currentDarkSage()?.playerId || currentImposterOwner() ||
          (opening ? opening.metaMakerPlayerId ?? SagaPerkSpeciesRestrict.pendingOwner(state,SagaPerkSpeciesRestrict.opening(state))
            : SagaPerkSpeciesRestrict.pendingOwner(state,currentGymPhaseState().metaMakerOpening));
        if (special) return make([special], "Gym opening");
      }
      const starter = state.classWindow?.status === "complete" && pendingSeriesStarter();
      return make([owner || (starter && starter.playerIds[starter.rolls.length]) ||
        (opening?.stage !== "complete" && opening?.currentPlayerId)], "Gym opening");
    }
    if (flow === "victoryRoad") {
      const latest=road?.key === identity() && road.version >= backendSync.version;
      const end=latest ? road.handoff : currentPrivateGameplayView()?.victoryRoadHandoff;
      if(end?.next==='momentum')return make(end.pending,"Momentum Wheel","victoryRoad");
      return make([latest ? road.turn : currentPrivateGameplayView()?.victoryRoadTurn], "Victory Road", "victoryRoad");
    }
    if (flow === "teamBuild" || flow === "teamLock") {
      const teams = currentPhaseTeams();
      const {required,ready} = flow === "teamBuild" && teamReadyWindow()
        ? teamPreparationProgress(teams) : {required:state.players,ready:[]};
      return make(required.filter(p => !ready.includes(p) && !teams[p.id]?.locked &&
        !window.SagaTeamRuleContext.delayedLock(state,p.id)).map(p => p.id), "Prepare team", flow === "teamBuild" ? "teambuilder" : "battlePhase");
    }
    if (currentPhase() === "action") {
      const turn = actionTurnInfo();
      return make(turn.allComplete ? [] : [turn.currentPlayerId], "Action turn", "actionPhase");
    }
    if (flow === "marketWatcher") return make(state.players.filter(p =>
      SagaPerkRuntime.marketWatcherOffers(state,p.id).length).map(p=>p.id), "Market Watcher", "shop");
    if (currentPhase() === "shop") {
      const due = state.players.filter(p => {
        const loan = state.classLoans?.[p.id];
        return loan?.remaining > 0 && loan.lastPaymentGym !== currentPhaseKey();
      });
      if (due.length) return make(due.map(p=>p.id), "Loan repayment", "shop");
    }
    if (currentPhase() === "shop" && Number(state.gym) === 9 && state.seriesOrder?.length !== 9 && !state.seriesRosterTransitions?.[state.series]) {
      const rules = window.SagaSeriesCarryover;
      return make(state.players.filter(p => !rules.valid(rules.candidates(state,p.id),
        state.seriesCarryoverChoices?.[state.series]?.[p.id]?.pokemonIds)).map(p=>p.id), "Carryover", "shop");
    }
    return make(owner ? [owner] : prompt.waitingOnPlayerIds || [], owner ? "Trainer decision" : prompt.statusLabel || "Decision",
      currentPhase() === "shop" ? "shop" : currentPhase() === "battle" ? "battlePhase" : "live");
  }
  function jumpToDecision(id) {
    const task = decisionQueue();
    if (!task.ids.includes(id)) return;
    if (task.link === "live") openCurrentRefereeDecision();
    else if (["shop","teambuilder"].includes(task.link)) openGlobalGameDestination("playerHub",task.link);
    else openGlobalGameDestination(task.link);
  }
  function renderControl() {
    if (dialog.open && session && (session.key !== identity() || !canOpen())) dialog.close();
    const dock = document.querySelector("#trainerControlDock");
    clearTimeout(pendingTimer);
    if (!canOpen() || tokenScenarioSandboxActive()) {
      dock.classList.remove("host-switcher");
      delete dock.dataset.rendered;
      dock.innerHTML = banner();
      dock.hidden = !dock.innerHTML || state.liveRefereeCollapsed === false;
      return;
    }
    const active = currentControl(), home = homeSeat(), seat = active?.playerId || home;
    const task = decisionQueue(), next = task.ids.includes(seat) ? seat : task.ids[0];
    const open = dock.querySelector("details")?.open;
    const follow = followKey === identity();
    const rows = state.players.map(p => {
      const due = task.ids.includes(p.id);
      const label = due ? "Pending" : p.id === home ? "You" : generated(p) ? "Test" : "Trainer";
      return `<button type="button" data-host-seat="${escapeHtml(p.id)}" aria-pressed="${seat===p.id}" class="${due?"due":""}">
        <strong>${escapeHtml(p.name)}</strong><span>${label}</span></button>`;
    }).join("");
    dock.classList.add("host-switcher");
    dock.hidden = false;
    const markup = `<details ${open?"open":""}><summary>Host &middot; ${seat ? escapeHtml(livePlayerName(seat)) : "Trainers"}${task.ids.length ? " &middot; "+task.ids.length+" pending" : ""} ${follow?"&middot; Auto":""}</summary>
      <section><strong>${next ? escapeHtml(task.title) : "Switch Trainer"}</strong>
      ${rows}
      ${next ? `<button type="button" class="buy-button" data-host-seat="${escapeHtml(next)}" data-jump>Jump to ${escapeHtml(livePlayerName(next))}'s decision</button>` : ""}
      <label><input type="checkbox" data-host-follow ${follow?"checked":""}> Auto-advance &middot; test seats and me</label>
      ${active?.acting ? `<button type="button" data-end-control="${escapeHtml(active.id)}">${home?"Return to self":"Release control"}</button>` : ""}
      </section></details>`;
    if (dock.dataset.rendered !== markup || !dock.querySelector("details")) {
      dock.innerHTML = markup;
      dock.dataset.rendered = markup;
    }
    const signature = JSON.stringify([identity(),task.link,task.ids]);
    if (follow && next && next !== seat && !changingControl && signature !== lastDecision &&
        (!active || testSeatId()) && (home === next || generated(state.players.find(p=>p.id===next)))) {
      pendingTimer = setTimeout(() => {
        if (!followKey || followKey !== identity() || changingControl || document.querySelector("dialog[open]") ||
            state.shopCart?.items?.length || !canOpen() || document.hidden) return;
        const fresh = decisionQueue();
        if (fresh.ids[0] !== next || fresh.ids.includes(seat) || fresh.link !== task.link) return;
        lastDecision = signature;
        dock.querySelector("[data-jump]")?.click();
      }, 650);
    } else if (!changingControl) lastDecision = signature;
  }
  document.addEventListener("change", event => {
    if (!event.target.matches("[data-host-follow]")) return;
    followKey = event.target.checked ? identity() : "";
    lastDecision = "";
    renderControl();
  });
  function trainerPanel() {
    const choices = state.players.map(player => controlButton(player.id)).join("");
    return `<section class="host-phase-detail"><h3>Temporary control</h3>${banner() ||
      '<p>Play for one Trainer until you release control or they reclaim it. The room can review your decisions in the Host Log.</p><div class="host-controls-tabs">' + (choices || "No other Trainers available.") + "</div>"}</section>`;
  }
  document.addEventListener("click", async event => {
    const button = event.target.closest?.("[data-take-trainer],[data-end-control],[data-host-seat]");
    if (!button || changingControl || tokenScenarioSandboxActive()) return;
    const active = currentControl();
    const requested = button.dataset.hostSeat || button.dataset.takeTrainer;
    const home = homeSeat();
    const returning = requested && requested === home;
    const taking = requested && !returning;
    const jump = button.hasAttribute("data-jump");
    if (requested && !canOpen()) return;
    if (!requested && (!active || active.id !== button.dataset.endControl)) return;
    if (!jump) followKey = "";
    clearTimeout(pendingTimer);
    const details = document.querySelector("#trainerControlDock details");
    if (details) { details.open = false; delete details.parentElement.dataset.rendered; }
    if (requested && requested === (active?.playerId || home)) {
      if (!await switchActivePlayer(requested)) return;
      saveClientUiState();
      render();
      if (jump) jumpToDecision(requested);
      return;
    }
    const key = identity();
    const command = taking ? (active ? "switch" : "take") : active.acting ? "release" : "reclaim";
    if ((taking || active?.acting) && state.shopCart?.items?.length && state.shopCart.playerId !== (taking ? requested : home)) {
      if (!await SagaDialog.confirm("Clear the current Trainer's pending cart and switch?")) return;
      state.shopCart = {playerId:"",items:[],open:false};
    }
    changingControl = true;
    button.disabled = true;
    try {
      if (taking || active?.acting) await ensureBackendStateSavedBeforeAuthoritativeMutation();
      if (identity() !== key) return;
      const response = await backendFetch(`/api/games/${encodeURIComponent(currentBackendGameId())}/trainer-control`, {
        method: "POST", body: JSON.stringify({ command, playerId: taking ? requested : active.playerId,
          controlId: active?.id, requestId: crypto.randomUUID(), expectedVersion: backendSync.version, clientId: backendSync.clientId })
      });
      const result = await response.json();
      if (identity() !== key) return;
      if (!response.ok) throw Error(result.error || "Control could not be changed.");
      if (dialog.open) dialog.close();
      invalidateLog();
      const target = taking ? requested : home;
      if (target) rememberViewedTrainer(target);
      if (!await loadBackendState({ renderAfter: true, background: true })) throw Error("Control changed. Refresh to sync the room.");
      if (jump && identity() === key && state.activePlayerId === requested) jumpToDecision(requested);
    } catch (error) {
      followKey = "";
      if (identity() === key) alert(error.message);
    } finally {
      changingControl = false;
      if (identity() === key) renderControl();
      button.disabled = false;
    }
  });
  let logKey = "", logRows = [], logLoaded = false, logLoading = false, logGeneration = 0;

  function identity() {
    return JSON.stringify([currentBackendGameId(), siteShellState.authenticatedUserId, backendSync.saveIdentityEpoch]);
  }

  function canOpen() {
    return Boolean(backendSync.enabled && backendSync.hydrated && siteShellState.authenticatedUserId
      && window.SagaRoomAuthority?.ownerId({ members: activeSiteGame()?.members || [] }) === siteShellState.authenticatedUserId);
  }

  async function request(payload, logOnly = false) {
    const response = await backendFetch(`/api/games/${encodeURIComponent(currentBackendGameId())}/host-controls${logOnly ? "?log=1" : ""}`, payload ? {
      method: "POST", deferVersionForRefereeUpdate: true, body: JSON.stringify(payload)
    } : { deferVersionForRefereeUpdate: true });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || "Host Controls could not reach the room."), { status: response.status });
    return result;
  }

  async function correctResource(playerId, action, value, reason) {
    if (!canOpen()) throw Error("Only the room host can correct resources.");
    const key = identity(), requestId = crypto.randomUUID();
    await ensureBackendStateSavedBeforeAuthoritativeMutation();
    if (identity() !== key) throw Error("The room or account changed.");
    await request({ command: "preview", requestId, playerId, action, value, reason, expectedVersion: backendSync.version });
    if (identity() !== key) throw Error("The room or account changed.");
    await request({ command: "apply", requestId });
    if (identity() !== key) return false;
    invalidateLog();
    if (!await loadBackendState({ renderAfter: true })) throw Error("Correction saved. Refresh to sync the room.");
    return identity() === key;
  }

  function invalidateLog() {
    logLoaded = false;
    logGeneration += 1;
    if (state.activityLogCollapsed === false) loadLog();
  }

  async function loadLog() {
    const key = identity();
    if (!backendSync.enabled || !backendSync.hydrated || !siteShellState.authenticatedUserId || state.activityLogCollapsed !== false) return;
    if (logKey !== key) {
      logKey = key;
      logLoaded = false;
      logLoading = false;
      logRows = [];
    }
    if (logLoaded || logLoading) return;
    logLoading = true;
    const generation = logGeneration;
    try {
      const result = await request(null, true);
      if (identity() !== key) return;
      logRows = result.entries;
    } catch {
      if (identity() !== key) return;
    } finally {
      if (identity() === key) {
        logLoading = false;
        logLoaded = generation === logGeneration;
        renderLog();
      }
    }
  }

  function mergeLog(entries) {
    if (logKey !== identity() || !logRows.length) return entries;
    const entriesById = new Map(entries.map(row => [row.id, row]));
    for (const row of logRows) {
      entriesById.set(row.id, { ...entriesById.get(row.id), ...row, normalizedCategory: "host-log" });
    }
    return [...entriesById.values()];
  }

  const option = (value, label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
  const btn = (value, label, attr, selected) => `<button type="button" class="ghost-button" ${attr}="${escapeHtml(value)}" aria-pressed="${selected}">${escapeHtml(label)}</button>`;

  function recordOptions(records) {
    const totals = new Map(), counts = new Map();
    const names = records.map(row => row.nickname ? `${row.nickname} (${row.name})` : row.name);
    for (const name of names) totals.set(name, (totals.get(name) || 0) + 1);
    return records.map((row, i) => {
      const name = names[i], copy = (counts.get(name) || 0) + 1;
      counts.set(name, copy);
      return option(row.id, totals.get(name) > 1 ? `${name} · Copy ${copy}` : name);
    }).join("");
  }

  function renderPhase() {
    const { phase, detail } = session;
    const activePhase = currentPhase();
    const currentIndex = gymPhases.indexOf(activePhase);
    const currentStage = LIVE_REFEREE_FLOW_LABELS[currentLiveRefereeFlowState()];
    const selectedCurrent = phase === activePhase && detail?.current;
    return `<ol class="host-phase-path" aria-label="Gym phase path">${gymPhases.map((id, index) => {
      const progress = index === currentIndex ? "Current" : index < currentIndex ? "Earlier" : "Upcoming";
      const blocked = id === phase && detail?.blockers.length;
      return `<li data-progress="${progress.toLowerCase()}"><button type="button" data-host-phase="${id}" aria-pressed="${phase === id}" ${id === activePhase ? 'aria-current="step"' : ""}>
        <span class="host-phase-node" aria-hidden="true"></span><strong>${escapeHtml(phaseNames[id] || phaseLabels[id])}</strong><small>${blocked ? `${progress} · Blocked` : progress}</small>
      </button></li>`;
    }).join("")}</ol>
    ${detail ? `<section class="host-phase-detail"><header><h3>${escapeHtml(phaseLabels[phase])}</h3>
      ${selectedCurrent ? `<p>${escapeHtml(currentStage || phaseLabels[phase])}</p>` : ""}</header>
      ${stages[phase] ? `<ol>${stages[phase].map(label => `<li${detail.current && currentStage === label ? ' aria-current="step"' : ''}>${escapeHtml(label)}</li>`).join("")}</ol>` : ""}
      ${detail.blockers.length ? `<div class="host-phase-blockers"><strong>Waiting on</strong>${detail.blockers.map(reason => `<p>${escapeHtml(reason)}</p>`).join("")}</div>` : ""}
      ${detail.history.length ? `<details><summary>Phase history</summary><ul>${detail.history.map(row => `<li>${escapeHtml(new Date(row.enteredAt).toLocaleString())}${row.completedAt ? ' · Completed' : ''}</li>`).join("")}</ul></details>` : ""}
    </section>` : `<section class="host-phase-detail" aria-label="Current phase"><header><h3>${escapeHtml(currentStage || phaseLabels[activePhase] || "Gym progress")}</h3></header><p>Select a phase to inspect its steps and history.</p></section>`}`;
  }

  function resetPreview(preview) {
    const groups = new Map();
    for (const row of preview.before) {
      if (!groups.has(row.trainer)) groups.set(row.trainer, []);
      groups.get(row.trainer).push(row);
    }
    return `<section class="host-repair-preview"><header><h3>Reset Evolution · ${preview.after} Pokémon</h3>
      <p>${session.draft.value === "all" ? "All Trainers" : escapeHtml(preview.trainer)} · Development and history stay intact.</p></header>
      ${Array.from(groups, ([trainer, rows]) => `<h4>${escapeHtml(trainer)}</h4>${rows.map(row => `<dl>
        <div><dt>Current</dt><dd>${escapeHtml(row.nickname ? row.nickname + " · " + row.from : row.from)}</dd></div>
        <div><dt>Reset to</dt><dd>${escapeHtml(row.to)}</dd>${row.branch ? `<small>This Series → ${escapeHtml(row.branch)}</small>` : ""}</div>
      </dl>`).join("")}`).join("")}</section>`;
  }

  function updateResetScope(form) {
    const all = form.elements.value.value === "all";
    for (const input of [form.elements.recordSearch, form.elements.recordId]) {
      input.disabled = all;
      input.closest("label").style.display = all ? "none" : "";
    }
  }

  function renderRepair() {
    const { area, detail, action, preview } = session;
    const actions = repairs[area];
    if (preview) {
      if (action === "reset-evolution") return resetPreview(preview);
      const display = value => value === null || value === "" ? "None" : action === "set-balance" ? `$${formatMoney(value)}` : value;
      const delta = action === "set-balance" ? preview.after - preview.before : null;
      return `<section class="host-repair-preview${action === "force-release" ? " host-repair-release" : ""}"><header><h3>${escapeHtml(actions?.[action] || "Cancel pending Class Reroll")}</h3><p>${escapeHtml(preview.trainer || "Trainer")}</p></header>
        ${action === "cancel-class-reroll" ? `<p>Refunds the Reroll Token and returns to the saved Class result${preview.savedClass ? ` (${escapeHtml(preview.savedClass)})` : ""}.</p>` : ""}
        ${preview.recordLabel ? `<p>${escapeHtml(preview.recordLabel)}</p>` : ""}
        <dl><div><dt>Before</dt><dd>${escapeHtml(display(preview.before))}</dd></div><div><dt>After</dt><dd>${escapeHtml(display(preview.after))}</dd></div></dl>
        ${delta === null ? "" : `<p class="host-ledger-delta">Ledger entry <strong>${delta < 0 ? "−" : "+"}$${formatMoney(Math.abs(delta))}</strong></p>`}</section>`;
    }
    if (!detail) return '<section class="host-repair-empty"><h3>Choose a Trainer</h3></section>';
    const selectsRecord = ["rename-pokemon", "force-release", "remove-token", "reset-evolution"].includes(action);
    const value = action === "set-balance" ? `<label>New balance<input name="value" type="number" min="0" max="999999999" step="1" value="${detail.balance}" required></label>`
      : action === "add-pokemon" ? '<label>Pokémon species or form<input name="value" maxlength="120" required placeholder="For example, Gible"></label>'
      : action === "grant-token" ? `<label>Token<select name="value" required><option value="">Choose a Token</option>${session.options.tokens.map(row => option(row.id, row.name)).join("")}</select></label>`
      : action === "rename-pokemon" ? '<label>New nickname<input name="value" maxlength="40" placeholder="Leave blank to remove nickname"></label>' : "";
    return `<section class="host-repair-workspace"><div class="host-controls-tabs" aria-label="Repair actions">${Object.entries(actions).map(([id, label]) => btn(id, label, "data-host-action", id === action)).join("")}</div>
      <form id="hostRepairForm" data-host-preview><fieldset>
      ${action === "reset-evolution" ? `<label class="host-repair-reason">Reset scope<select name="value" data-reset-scope><option value="one">One Pokémon</option><option value="all">All Trainers’ entire rosters</option></select></label>
        <p class="host-repair-reason">Return evolved Pokémon to their base forms. Development and this Series’ branches stay intact. Rentals and temporary copies are excluded.</p>` : ""}
      ${selectsRecord ? `<label>Search ${area === "roster" ? "Pokémon" : "Tokens"}<input type="search" name="recordSearch" data-host-record-search></label><label>${area === "roster" ? "Pokémon" : "Token"}<select name="recordId" required><option value="">Choose a record</option>${recordOptions(detail.records)}</select></label>` : ""}
      ${value}<label class="host-repair-reason">Reason<textarea name="reason" rows="2" maxlength="500" required></textarea></label>
      </fieldset></form></section>`;
  }

  function kitHistory(picks) {
    if (!picks) return "<p>Starter kit history is unavailable on this server.</p>";
    if (!picks.length) return "<p>Starter kits appear here after each Trainer makes a pick.</p>";
    return `<section class="host-kit-history"><h3>Starter kits · Host only</h3>${picks.map(row => {
      const player = state.players.find(p => p.id === row.playerId);
      const trainer = row.trainer || player?.name || "Trainer";
      const account = row.accountId ?? (player && playerOwnerProfileId(player));
      const display = (activeSiteGame()?.members || []).find(m => m.userId === account)?.displayName;
      const title = display && display !== trainer ? display + " · " + trainer : trainer;
      const offers = row.offers.length ? row.offers : [{ name: row.selected }];
      return `<article><header><strong>${escapeHtml(title)}</strong><span>${escapeHtml([row.series, row.starter].filter(Boolean).join(" · "))}</span></header>
        <div class="host-kit-offers">${offers.map(kit => {
          const chosen = kit.name === row.selected;
          return `<div class="host-kit-offer${chosen ? " chosen" : ""}">
            <small>${chosen ? "✓ Picked" : "Passed"}</small><b>${escapeHtml(kit.name)}</b>
            ${kit.pokemon ? `<div>${renderPokemonSpriteContent({ name: kit.pokemon })}<strong>${escapeHtml(kit.pokemon)}</strong></div>
            <span>$${formatMoney(kit.cash)} cash</span><span>${escapeHtml(kit.contents.join(" · "))}</span>` : ""}
          </div>`;
        }).join("")}</div>
        ${offers.length < 3 ? "<p>This save only recorded the pick.</p>" : ""}</article>`;
    }).join("")}</section>`;
  }

  function battlePanel() {
    const preparing = battleTestingMarkup();
    const inBattle = currentPhase() === "battle";
    const stage = inBattle && battlePhaseSubstep();
    const text = tokenScenarioSandboxActive() ? "Leave the Token sandbox to test the room’s battles."
      : !inBattle ? "Enter Battle Phase to auto-build teams. Simulation unlocks during Rival Battles."
      : stage === "sabotage" ? "Teams are locked. Resolve any pending decisions, then reveal Team Preview on the Battle page."
      : stage === "teamPreview" ? "Finish preview decisions, then choose Begin Rival Battles on the Battle page."
      : battleTestHost() ? "Open Battle to review the schedule and results."
      : "Team preparation is available during Team Building. Simulate results during Rival Battles before Gym payout.";
    return `<section class="host-phase-detail host-battle-testing">
      <header><h3>${escapeHtml(LIVE_REFEREE_FLOW_LABELS[currentLiveRefereeFlowState()] || phaseLabels[currentPhase()])}</h3>
        <button type="button" class="ghost-button" data-host-open-battle>Open Battle</button></header>
      ${preparing || `<div class="battle-testing" data-host-results hidden></div><p data-host-battle-help>${text}</p>`}
    </section>`;
  }

  function renderPanel(focus = "") {
    const { area, playerId, options, detail, preview, action, draft } = session;
    areaNav.innerHTML = Object.entries(areas).map(([id, label]) => btn(id, label, "data-host-area", id === area)).join("");
    body.innerHTML = area === "battle" ? battlePanel() : area === "kits" ? kitHistory(options.kitPicks) : area === "trainers" ? trainerPanel() : area === "setup" ? hostGymSetupMarkup() : area === "phase" ? preview ? renderRepair() : battleTestingMarkup() + renderPhase() + (options.pendingClassReroll
      ? '<section class="host-phase-detail"><h3>Pending Class Reroll</h3><button type="button" class="ghost-button" data-host-cancel-class>Preview cancellation</button></section>' : "")
      : `<div class="host-controls-tabs host-trainer-picker" role="group" aria-label="Trainers">${options.trainers.map(row => btn(row.id, row.name, "data-host-trainer", row.id === playerId)).join("")}</div>${renderRepair()}`;
    footerActions.innerHTML = "";
    if (area === "battle") {
      body.scrollTop = 0;
      const results = body.querySelector("[data-host-results]");
      // Inspect the existing draw only. Opening Host Controls must not roll a schedule.
      const schedule = state.battleSchedules?.[gymResultKey()];
      if (results && battleTestHost() && schedule?.generatedBattles?.length) {
        renderBattleTesting(syncScheduleBattleStatuses(structuredClone(schedule)), results);
        body.querySelector("[data-host-battle-help]").hidden = !results.hidden;
      }
    }
    if (preview) {
      footerActions.innerHTML = `<button type="button" class="ghost-button" data-host-back>Back</button>
        <button type="button" class="buy-button${action === "force-release" ? " host-release-button" : ""}" data-host-apply>${action === "reset-evolution" ? "Reset " + preview.after + " Pokémon" : action === "force-release" ? "Confirm forced release" : action === "cancel-class-reroll" ? "Cancel Reroll and refund" : "Apply correction"}</button>`;
    } else if (area !== "phase" && detail) {
      footerActions.innerHTML = '<button type="submit" class="buy-button" form="hostRepairForm">Preview repair</button>';
      const form = body.querySelector("form");
      for (const [key, value] of Object.entries(draft || {})) if (form.elements[key]) form.elements[key].value = value;
      if (action === "reset-evolution") updateResetScope(form);
      form.elements.recordSearch?.dispatchEvent(new Event("input", { bubbles: true }));
    } else if (area === "phase" && detail?.current && session.phase === currentPhase() && !detail.blockers.length) {
      footerActions.innerHTML = `<button type="button" class="buy-button" data-host-advance>${escapeHtml(nextPhaseTarget().label)}</button>`;
    }
    if (focus) dialog.querySelector(focus)?.focus({ preventScroll: true });
  }

  async function open() {
    if (!canOpen()) return;
    closeGameMenu({ restoreFocus: false });
    const current = { key: identity(), area: "phase", busy: true };
    session = current;
    body.innerHTML = "";
    areaNav.innerHTML = "";
    footerActions.innerHTML = "";
    status.textContent = "Loading room…";
    contextLabel.textContent = "";
    dialog.showModal();
    try {
      const result = await request();
      if (session !== current || current.key !== identity()) return;
      if (!result.canRepair) throw Error("Only the current room host can use Host Controls.");
      current.options = result.options;
      const { series, gym } = result.options.context;
      contextLabel.textContent = `${series} · Gym ${gym}`;
      status.textContent = "";
      renderPanel('[data-host-area="phase"]');
    } catch (error) {
      if (session === current) status.textContent = error.message;
    } finally { current.busy = false; }
  }

  async function perform(payload, accept, focus = "") {
    const current = session;
    if (!current || current.busy || current.key !== identity() || !canOpen()) return;
    current.busy = true;
    const controls = dialog.querySelectorAll("button:not([data-host-close]), fieldset");
    controls.forEach(control => { control.disabled = true; });
    status.dataset.state = "busy";
    status.textContent = payload.command === "apply" ? "Saving correction…" : "Loading…";
    try {
      const recovery = payload.action === "cancel-class-reroll"
        || (payload.command === "apply" && current.action === "cancel-class-reroll");
      // A pending Class wheel can itself block a whole-state save. Its repair
      // uses the server's versioned preview and carries no browser state.
      if (payload.command !== "inspect" && !recovery) await ensureBackendStateSavedBeforeAuthoritativeMutation();
      if (session !== current || identity() !== current.key) return;
      if (payload.command === "preview") payload.expectedVersion = backendSync.version;
      const result = await request(payload);
      if (session !== current || identity() !== current.key) return;
      status.textContent = "";
      status.dataset.state = "";
      await accept(result);
      if (session === current) renderPanel(focus);
    } catch (error) {
      if (session !== current) return;
      status.textContent = error.message;
      status.dataset.state = "error";
      if (payload.command === "apply" && error.status === 409) {
        current.preview = null;
        renderPanel('[name="reason"]');
      }
    } finally {
      current.busy = false;
      if (session === current) controls.forEach(control => { control.disabled = false; });
    }
  }

  launcher.addEventListener("click", open);
  dialog.querySelector("[data-host-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (!session?.advancing) els.gameMenuToggle?.focus();
    body.replaceChildren();
    session = null;
  });
  dialog.addEventListener("click", event => {
    const button = event.target.closest("button"), view = session;
    if (!button || !view || view.busy) return;
    const data = button.dataset;
    if (button.hasAttribute("data-host-open-battle") && canOpen()) {
      dialog.close();
      openGlobalGameDestination("battlePhase");
    } else if (data.battleTestAction && view.area === "battle" && canOpen()) {
      view.busy = true;
      button.disabled = true;
      runBattleTest(data.battleTestAction).finally(() => {
        view.busy = false;
        if (session === view && dialog.open && view.key === identity() && canOpen()) renderPanel('[data-host-area="battle"]');
      });
    } else if (data.hostArea || data.hostAction || button.hasAttribute("data-host-back")) {
      if (data.hostArea && data.hostArea !== view.area) Object.assign(view, { area: data.hostArea, detail: null, playerId: "", phase: "", draft: null });
      if (data.hostAction && data.hostAction !== view.action) Object.assign(view, { action: data.hostAction, draft: null });
      view.preview = null;
      status.textContent = "";
      renderPanel(data.hostArea ? '[data-host-area][aria-pressed="true"]' : data.hostAction ? '[data-host-action][aria-pressed="true"]' : view.area === "phase" ? '[data-host-cancel-class]' : '[name="reason"]');
    } else if (data.hostTrainer || data.hostPhase) {
      perform({ command: "inspect", requestId: crypto.randomUUID(), area: view.area, playerId: data.hostTrainer, phase: data.hostPhase }, result => {
        Object.assign(view, { detail: result.data, playerId: data.hostTrainer, phase: data.hostPhase, preview: null, draft: null,
          action: Object.keys(repairs[view.area] || {})[0] });
      }, data.hostTrainer ? '[data-host-trainer][aria-pressed="true"]' : '[data-host-phase][aria-pressed="true"]');
    } else if (button.hasAttribute("data-host-cancel-class")) {
      const requestId = crypto.randomUUID();
      perform({ command: "preview", action: "cancel-class-reroll", recordId: view.options.pendingClassReroll,
        reason: "Host canceled the pending Class Reroll", requestId }, result => {
        view.action = "cancel-class-reroll";
        view.preview = { ...result.data, requestId };
      }, '[data-host-back]');
    } else if (button.hasAttribute("data-host-apply")) {
      perform({ command: "apply", requestId: view.preview.requestId }, async () => {
        if (view.action === "cancel-class-reroll") view.options.pendingClassReroll = "";
        view.preview = null;
        view.detail = null;
        view.playerId = "";
        view.draft = null;
        const classRecovery = view.action === "cancel-class-reroll";
        const loaded = await loadBackendState({ renderAfter: true, background: classRecovery });
        if (session !== view) return;
        invalidateLog();
        status.dataset.state = "success";
        status.textContent = classRecovery
          ? `Reroll canceled and Token refunded. ${loaded ? "Confirm the saved Class in Live Referee." : "Refresh to see the saved correction."}`
          : "Correction saved. View or undo it in the Host Log.";
      }, '[data-host-area][aria-pressed="true"]');
    } else if (button.hasAttribute("data-host-advance") && canOpen()) {
      view.advancing = true;
      dialog.close();
      openPhaseAdvanceConfirm();
    }
  });
  function refreshGymSetup() {
    if (!dialog.open || session?.area !== "setup" || !canOpen()) return;
    const expanded = new Map([...body.querySelectorAll("[data-host-setup-section]")].map(section => [section.dataset.hostSetupSection, section.open]));
    const query = body.querySelector("[data-host-modifier-search]")?.value || "";
    const focused = document.activeElement;
    const modifierId = focused?.dataset.modifierId;
    const hadSearchFocus = focused?.matches("[data-host-modifier-search]");
    renderPanel();
    for (const section of body.querySelectorAll("[data-host-setup-section]")) {
      if (expanded.has(section.dataset.hostSetupSection)) section.open = expanded.get(section.dataset.hostSetupSection);
    }
    const search = body.querySelector("[data-host-modifier-search]");
    if (!search) return;
    search.value = query;
    search.dispatchEvent(new Event("input", { bubbles: true }));
    if (hadSearchFocus) search.focus();
    else if (modifierId) body.querySelector(`[data-gym-modifier][data-modifier-id="${CSS.escape(modifierId)}"]`)?.focus({ preventScroll: true });
  }
  body.addEventListener("input", event => {
    if (event.target.matches("[data-host-modifier-search]")) {
      const query = event.target.value.trim().toLowerCase();
      for (const button of body.querySelectorAll("[data-gym-modifier]")) {
        const option = button.closest(".gym-rule-option") || button;
        option.hidden = !option.textContent.toLowerCase().includes(query);
      }
      return;
    }
    if (!event.target.matches("[data-host-record-search]")) return;
    const filter = event.target.value.trim().toLowerCase(), select = event.target.form.elements.recordId;
    for (const option of select.options) option.hidden = Boolean(option.value && !option.textContent.toLowerCase().includes(filter));
    if (select.selectedOptions[0]?.hidden) select.value = "";
  });
  body.addEventListener("change", event => {
    if (event.target.matches("[data-reset-scope]")) updateResetScope(event.target.form);
  });
  body.addEventListener("submit", event => {
    if (!event.target.matches("[data-host-preview]")) return;
    event.preventDefault();
    const view = session, fields = new FormData(event.target), requestId = crypto.randomUUID();
    const value = fields.get("value");
    const recordLabel = event.target.elements.recordId?.selectedOptions[0]?.textContent;
    view.draft = Object.fromEntries(fields);
    perform({ command: "preview", requestId, playerId: view.playerId, action: view.action, recordId: fields.get("recordId"),
      value: view.action === "set-balance" ? Number(value) : value, reason: fields.get("reason") }, result => {
      view.preview = { ...result.data, requestId, recordLabel };
    }, "[data-host-back]");
  });

  return { canOpen, correctResource, invalidateLog, loadLog, mergeLog, refreshGymSetup, currentControl, testSeatId, acceptRoad, acceptControl, controlButton, openingControls, banner, renderControl };
})();
