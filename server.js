const http = require("http");
const { isDeepStrictEqual } = require("node:util");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { createStaticAssetCache, selectStaticEncoding } = require("./static-asset-cache.js");
const { createHash, randomBytes, randomUUID, timingSafeEqual, scryptSync } = require("crypto");
const gameShellContract = require("./game-shell-contract.js");
const saveCompactionRuntime = require("./save-compaction.js");
const interactionSituationLifecycle = require("./interaction-situation-lifecycle.js");
const provisionalDeclarationRuntime = require("./provisional-declaration-runtime.js");
const modifierActionRules = require('./modifier-action-rules');
const facilityCommandLocations = Object.freeze({
  frontier:'battle-tent', 'department-store':'department-store', 'game-corner':'gamecorner',
  graveyard:'graveyard', ranger:'ranger-base', 'pokemon-center':'pokemon-center',
  bulletin:'bulletin-board', legacy:'legacy-access'
});
const tokenEffectContract = require("./token-effect-contract.js");
const tokenInventoryRuntime = require("./token-inventory-runtime.js");
const tokenControlEffects = require("./token-control-effects.js");
const victoryRoadRuntime = require("./victory-road-runtime.js");
const victoryRoadLedger = require("./victory-road-ledger.js");
const roomAuthority = require("./room-authority.js");
const trainerControl = require("./trainer-control.js");
const playerDelivery = require("./player-delivery.js");
const playerEventDelivery = require("./player-event-delivery.js");
const privateDraftSnapshots = require("./private-draft-snapshots.js");
const playerDraftCommands = require("./player-draft-commands.js");
const playerTeamCommands = require("./player-team-commands.js");
const roomChat = require("./room-chat.js");
const battlePreparationCommands = require("./battle-preparation-commands.js");
const gameplayVisibility = require("./gameplay-visibility.js");
const actionOperationReadiness = require("./action-operation-readiness.js");

const PORT = Number(process.env.PORT || 4173);
const ROOT = __dirname;
const DATA_DIR = process.env.RIVAL_SAGA_DATA_DIR
  ? path.resolve(process.env.RIVAL_SAGA_DATA_DIR)
  : path.join(ROOT, "data");
const hostedBeta = require('./hosted-beta.js').configure();
const GAMES_DIR = path.join(DATA_DIR, "games");
const TOKEN_ART_DIR = path.join(DATA_DIR, "token-art");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const LOGIN_SESSIONS_FILE = path.join(DATA_DIR, "login-sessions.json");
const RULESET_PATCHES_FILE = path.join(DATA_DIR, "ruleset-patches.json");
const ACTION_PHASE_VERSION_V2 = "action-phase-v2-real-series";
const DEFAULT_ACTION_PHASE_VERSION = ACTION_PHASE_VERSION_V2;
const STATIC_FILES = new Set([
  "/token-value.js",
  "/",
  "/index.html",
  "/app.js",
  "/bulletin-quest-data.js",
  "/battle-replay.js",
  "/battle-replay-ui.js",
  "/bulletin-gameplay.js",
  "/bulletin-predictions.js",
  "/bulletin-review.js",
  "/bulletin-review-ui.js",
  "/bulletin-prediction-ui.js",
  "/bulletin-automation.js",
  "/plot-twist-ui.js",
  "/battle-report-ui.js",
  "/castform-forecast-ui.js",
  "/burn-payout-ui.js",
  "/ninja-hazard-pay-ui.js",
  "/sound-ko-report-ui.js",
  "/encore-training-ui.js",
  "/martyrdom-ui.js",
  "/sage-blessing-ui.js",
  "/ruin-research-ui.js",
  "/aroma-rewards-ui.js",
  "/school-of-fish-ui.js",
  "/cold-storage-ui.js",
  "/toxic-cultivation-ui.js",
  "/bitter-fragrance-ui.js",
  "/drag-under-ui.js",
  "/bet-slip-ui.js",
  "/mass-liberation-ui.js",
  "/ability-hex-ui.js",
  "/juggle-ui.js",
  "/venom-seal-ui.js",
  "/feed-flame-ui.js",
  "/current-transfer-ui.js",
  "/ranger-adaptive-ui.js",
  "/loadout-workspace.js",
  "/team-build-validation.js",
  "/class-ability-source.js",
  "/class-copy-registry.js",
  "/class-actor-ui.js",
  "/trainer-class-migration.js",
  "/class-rookie-interference.js",
  "/class-bully.js",
  "/series-live-standings.js",
  "/screech-wheel-view.js",
  "/type-package-training-ui.js",
  "/class-type-package.js",
  "/class-research-mentor.js",
  "/insurance-fraud.js",
  "/class-ace-runtime.js",
  "/team-rule-context.js",
  "/team-set-rules.js",
  "/team-form-rules.js",
  "/team-access-rules.js",
  "/team-access-context.js",
  "/perk-runtime.js",
  "/perk-token-access.js",
  "/perk-franchise-owner.js",
  "/perk-route-cartographer.js",
  "/perk-deja-vu.js",
  "/perk-lucky-break.js",
  "/perk-family-reunion.js",
  "/team-loadouts.js",
  "/perk-showboat.js",
  "/perk-battle-choices.js",
  "/perk-development-rules.js",
  "/limit-testing.js",
  "/perk-party-levels.js",
  "/pokemon-mvp-stats.js",
  "/team-permission-rules.js",
  "/pokemon-identity.js",
  "/pokemon-acquisition-rules.js",
  "/class-veteran-runtime.js",
  "/class-elite-conditioning.js",
  "/player-revision-scope.js",
  "/room-chat-ui.js",
  "/ui/room-chat.css",
  "/community-ui.js",
  "/ui/launch-site.css",
  "/ui/trainer-card.css",
  "/ui/trainer-coins.css",
  "/ui/player-sheet.css",
  "/ui/track-a-abilities.js",
  "/ui/track-b-abilities.js",
  "/ui/track-c-abilities.js",
  "/ui/player-sheet.js",
  "/ui/trainer-card-template.js",
  "/ui/trainer-card.js",
  "/trainer-coin-ui.js",
  "/ui/trainer-backgrounds.js",
  "/save-compaction.js",
  "/game-storage-codec.js",
  "/referee-state-update.js", "/referee-recovery-cache.js",
  "/game-shell-contract.js",
  "/interaction-situation-lifecycle.js",
  "/provisional-declaration-runtime.js",
  "/momentum-entitlements.js",
  "/modifier-action-rules.js",
  "/cash-income.js",
  "/insurance-fraud.js",
  "/gym-placement.js",
  "/token-effect-contract.js",
  "/token-control-effects.js",
  "/market-species.js",
  "/token-control-controller.js",
  "/class-smoke-signal-runtime.js",
  "/perk-species-restrict.js",
  "/referee-priority.js",
  "/referee-lifecycle.js",
  "/token-result-summary.js",
  "/fully-paralyzed-access.js",
  "/token-inventory-runtime.js",
  "/token-sandbox-session.js",
  "/token-qa-harness.html",
  "/token-qa-browser.js",
  "/token-qa-browser.css",
  "/styles.css",
  "/ui/action-destination-bar.css",
  "/ui/action-phase-shell.css",
  "/perk-broke-boy-bonus.js",
  "/shop-checkout.js",
  "/class-breeder-discount.js",
  "/shop-orders.js",
  "/payday-costs.js",
  "/class-presence-counter.js",
  "/rival-infamy-gain.js",
  "/infestation-runtime.js",
  "/guardian-angel.js",
  "/perk-tax-collector.js",
  "/tax-collector-ui.js",
  "/dark-sage-ui.js",
  "/perk-sell-mechanic.js",
  "/shop-order-ui.js",
  "/shop-data.js",
  "/token-shop-data.js",
  "/frontier-training-data.js",
  "/shop-choice-data.js",
  "/shop-browse-data.js",
  "/tm-browse-data.js",
  "/item-reference-data.js",
  "/shop-sprite-data.js",
  "/move-classification-data.js",
  "/pokemon-balance-tiers.js",
  "/pokemon-build-data.js",
  "/silph-data.js",
  "/action-phase-balance.js",
  "/route-generation-rules.js",
  "/action-location-services.js",
  "/legacy-ticket.js",
  "/route-legacy-choice.js",
  "/legacy-access-ui.js",
  "/series-carryover-rules.js",
  "/series-transition-ui.js",
  "/encounter-customization-rules.js",
  "/route-encounter-balls.js",
  "/route-encounter-eligibility.js",
  "/route-encounter-token-ui.js",
  "/infestation-ui.js",
  "/game-corner-rules.js",
  "/legendary-hunt.js",
  "/action-draft-services.js",
  "/ranger-rentals.js",
  "/room-authority.js",
  "/max-testing-setup.js",
  "/player-draft-routing.js",
  "/room-authority-ui.js",
  "/ui/room-authority.css",
  "/victory-road-catalog.js",
  "/victory-road-runtime.js",
  "/temporary-action-runtime.js",
  "/temporary-offer-data.js",
  "/temporary-delayed-rewards.js",
  "/temporary-vending-rules.js",
  "/temporary-action-options.js",
  "/class-cold-storage-protection.js",
  "/reassignment-legality.js",
  "/reassignment-legality.js",
  "/victory-road-ui.js",
  "/victory-road-presentation.js",
  "/host-controls-ui.js",
  "/victory-road-migration-ui.js", "/victory-road-training-ui.js",
  "/ui/victory-road.css",
  "/ARCHITECTURE.md",
  "/SAGA_TOKEN_RULES.md",
  "/README.md"
]);
const COMPRESSIBLE_STATIC_EXTENSIONS = new Set([".html", ".js", ".css", ".json", ".svg", ".md"]);
const CACHED_STATIC_ROUTES = new Set(["/app.js", "/styles.css", "/pokemon-build-data.js"]);
const compressedStaticAssets = createStaticAssetCache();
const startupAssets = require("./startup-assets.js").createStartupAssets(ROOT, STATIC_FILES, hostedBeta);
if (require.main === module || hostedBeta) startupAssets.prepare();
const SITE_SHELL_ROUTES = new Set([
  "/",
  "/games",
  "/lobby",
  "/rulebook",
  "/patch-notes",
  "/profiles",
  "/forums",
  "/admin"
]);

const sseClients = new Map();
const gameSummaryCache = new Map();
const V2_ROUTE_PUBLIC_ACTIVITY_STAGES = new Set(["exploring", "encountered", "rerolled", "obtained"]);
const V2_ROUTE_PUBLIC_ACTIVITY_TTL_MS = 30 * 1000;

function ensureDataDirs() {
  fs.mkdirSync(GAMES_DIR, { recursive: true });
  fs.mkdirSync(TOKEN_ART_DIR, { recursive: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function safeGameId(value) {
  const id = String(value || "default").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-").replace(/-+/g, "-");
  return id || "default";
}

function gamePath(gameId) {
  return path.join(GAMES_DIR, `${safeGameId(gameId)}.json`);
}

function tokenArtKey(value) {
  const key = String(value || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-").replace(/-+/g, "-");
  return key || "token";
}

function safeUserId(value) {
  const id = String(value || "guest").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-").replace(/-+/g, "-");
  return id || "guest";
}

function normalizeLoginId(value) {
  return safeUserId(value);
}

function safePatchId(value) {
  const id = String(value || "").trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "-").replace(/-+/g, "-");
  return id || `patch-${Date.now()}`;
}

function tokenArtPath(gameId, key) {
  return path.join(TOKEN_ART_DIR, safeGameId(gameId), `${tokenArtKey(key)}.json`);
}

function tokenArtImageUrl(gameId, key) {
  return `/api/games/${encodeURIComponent(safeGameId(gameId))}/token-art/${encodeURIComponent(tokenArtKey(key))}/image`;
}

function nowIso() {
  return new Date().toISOString();
}

function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  const normalized = String(password || "");
  const passwordHash = scryptSync(normalized, salt, 32).toString("hex");
  return { passwordSalt: salt, passwordHash, passwordAlgorithm: "scrypt" };
}

function verifyPassword(user, password) {
  if (!user?.passwordHash || !user?.passwordSalt) return false;
  try {
    const attempted = user.passwordAlgorithm === "scrypt"
      ? hashPassword(password, user.passwordSalt).passwordHash
      : createHash("sha256").update(`${user.passwordSalt}:${String(password || "")}`).digest("hex");
    return timingSafeEqual(Buffer.from(user.passwordHash, "hex"), Buffer.from(attempted, "hex"));
  } catch {
    return false;
  }
}

function loginSessionHash(token) {
  return createHash("sha256").update(String(token || "")).digest("hex");
}

function requestLoginToken(req) {
  return String(req.headers.cookie || "").split(";").map((part) => part.trim())
    .find((part) => part.startsWith("rival_saga_session="))?.slice("rival_saga_session=".length) || "";
}

function requestAuthenticatedUser(req) {
  const token = requestLoginToken(req);
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const sessions = readJsonFile(LOGIN_SESSIONS_FILE, { sessions: [] }).sessions || [];
  const hash = loginSessionHash(token);
  const session = sessions.find((entry) => entry.tokenHash === hash && Number(entry.expiresAt) > Date.now());
  return session ? readUsers().users.find((user) => user.id === session.userId) || null : null;
}

function setLoginSession(req, res, user) {
  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  const payload = readJsonFile(LOGIN_SESSIONS_FILE, { sessions: [] });
  payload.sessions = (payload.sessions || []).filter((entry) => Number(entry.expiresAt) > now
    && entry.tokenHash !== loginSessionHash(requestLoginToken(req)));
  payload.sessions.push({ tokenHash: loginSessionHash(token), userId: user.id, expiresAt: now + 7 * 86400000 });
  writeJsonFile(LOGIN_SESSIONS_FILE, payload);
  res.setHeader("set-cookie", `rival_saga_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${hostedBeta || req.playtest || req.socket.encrypted ? "; Secure" : ""}`);
}

function revokeUserSessions(userId) {
  const payload = readJsonFile(LOGIN_SESSIONS_FILE, { sessions: [] });
  payload.sessions = (payload.sessions || []).filter((entry) => entry.userId !== userId && Number(entry.expiresAt) > Date.now());
  writeJsonFile(LOGIN_SESSIONS_FILE, payload);
}

function serverPlayerOwnerId(game, playerId) {
  return roomAuthority.trainerOwnerId(game, playerId);
}

function authorizeGameStateSave(req, game, nextState) {
  const players = game.state?.players || [];
  if (!game.members?.length && !players.some((player) => player.siteUserId)) return { ok: true };
  const user = requestAuthenticatedUser(req);
  if (!user) return { ok: false, status: 401, error: "Log in before saving this game." };
  if (players.length && (players.some(player => {
    const next = (nextState.players || []).find(entry => entry.id === player.id);
    return !next || String(next.siteUserId || "") !== String(player.siteUserId || "");
  }) || (nextState.players || []).some(player => player.siteUserId && !players.some(entry => entry.id === player.id)))) {
    return { ok: false, status: 403, error: "Trainer assignments must be changed through the room's seat controls." };
  }
  if (roomAuthority.activeControl(game)?.assignedId === user.id) {
    return { ok: false, status: 409, error: "Reclaim your Trainer before saving gameplay changes." };
  }
  if (userCanAdminGame(user.id, game.id)) return { ok: true };
  const ownedIds = new Set(players.filter((player) => serverPlayerOwnerId(game, player.id) === user.id).map((player) => player.id));
  if (!ownedIds.size) return { ok: false, status: 403, error: "This account does not control a trainer in this game." };
  const playerIds = new Set(players.map((player) => player.id));
  // Identity and host controls never come from a player's submitted snapshot.
  for (const key of ["testingTools", "series", "gym", "currentPhase", "phase", "phaseState", "battleRevealGrants"]) {
    const canonical=key==='phaseState'?require('./referee-resolution-undo').comparablePhaseState:value=>value;
    if (!isDeepStrictEqual(canonical(game.state?.[key]), canonical(nextState[key]))) return { ok: false, status: 403, error: "Host authorization is required to change game controls or reveal permissions." };
  }
  if (!isDeepStrictEqual(players.map((player) => [player.id, player.siteUserId]), (nextState.players || []).map((player) => [player.id, player.siteUserId]))) {
    return { ok: false, status: 403, error: "Host authorization is required to change trainer ownership." };
  }
  let deniedPath = "";
  function changesAnotherTrainer(previous, next, key = "", fieldPath = "state") {
    if (isDeepStrictEqual(previous, next)) return false;
    // History stores snapshots for display/undo. Applying undo still passes this
    // validator against the resulting live player and roster records.
    if (key === "undoData") return false;
    if (playerIds.has(key) && !ownedIds.has(key)) { deniedPath = fieldPath; return true; }
    for (const value of [previous, next]) {
      if (!value || typeof value !== "object") continue;
      const owner = value.trainerId || value.ownerPlayerId || value.playerId || (playerIds.has(value.id) ? value.id : "");
      if (playerIds.has(owner) && !ownedIds.has(owner)) { deniedPath = fieldPath; return true; }
    }
    if (Array.isArray(previous) || Array.isArray(next)) {
      const before = Array.isArray(previous) ? previous : [];
      const after = Array.isArray(next) ? next : [];
      if ([...before, ...after].every((entry) => entry && typeof entry === "object" && entry.id)) {
        const beforeById = new Map(before.map((entry) => [entry.id, entry]));
        const afterById = new Map(after.map((entry) => [entry.id, entry]));
        return [...new Set([...beforeById.keys(), ...afterById.keys()])].some((id) => changesAnotherTrainer(beforeById.get(id), afterById.get(id), "", `${fieldPath}.${id}`));
      }
    }
    const before = previous && typeof previous === "object" ? previous : {};
    const after = next && typeof next === "object" ? next : {};
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].some((field) => changesAnotherTrainer(before[field], after[field], field, `${fieldPath}.${field}`));
  }
  return changesAnotherTrainer(game.state, nextState)
    ? { ok: false, status: 403, error: `A player save cannot change another trainer's records (${deniedPath}). Use the authorized game action.` }
    : { ok: true };
}

function authorizeActionPlayer(req, game, playerId) {
  const ownerId = serverPlayerOwnerId(game, playerId);
  const linked = Boolean(game.members?.length || (game.state?.players || []).some((player) => player.siteUserId));
  if (!linked) return { ok: true }; // Unlinked local/demo games have no account ownership.
  const user = requestAuthenticatedUser(req);
  if (!user) return { ok: false, status: 401, reason: "Log in to the profile linked to this trainer." };
  const control = roomAuthority.activeControl(game);
  if (control && control.playerId === playerId) {
    if (user.id === control.hostId) return { ok: true, user };
    return { ok: false, status: 403, reason: "Reclaim this Trainer before acting." };
  }
  if (user.id === ownerId || userCanAdminGame(user.id, game.id)) return { ok: true, user };
  return { ok: false, status: 403, reason: "This Action belongs to another player's profile." };
}

function authorizeVictoryRoadPlayer(req, game, playerId) {
  const player = (game.state?.players || []).find(entry => entry.id === playerId);
  if (!player) return { ok: false, status: 404, reason: "Trainer not found." };
  const linked = Boolean(game.members?.length || game.state.players.some(entry => entry.siteUserId));
  if (!linked) return { ok: true };
  const user = requestAuthenticatedUser(req);
  if (!user) return { ok: false, status: 401, reason: "Log in to the account assigned to this Trainer." };
  if (!roomAuthority.gameplayTrainerIds(game,user.id).includes(playerId)) return { ok: false, status: 403, reason: "You do not control this Trainer." };
  return { ok: true };
}

function readJsonFile(file, fallback) {
  ensureDataDirs();
  if (!fs.existsSync(file)) {
    writeJsonFile(file, fallback);
    return structuredClone(fallback);
  }
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    const brokenPath = `${file}.broken-${Date.now()}`;
    fs.renameSync(file, brokenPath);
    writeJsonFile(file, fallback);
    return structuredClone(fallback);
  }
}

function writeJsonFile(file, payload) {
  ensureDataDirs();
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
  fs.renameSync(tmp, file);
}

function defaultGameRecord(gameId = "default", name = "Rival Saga Table") {
  return {
    id: safeGameId(gameId),
    name,
    description: "",
    status: "lobby",
    maxPlayers: 5,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    version: 0,
    rulesetVersion: "S3-dev",
    actionPhaseVersion: DEFAULT_ACTION_PHASE_VERSION,
    rulesetPatchHistory: [],
    sandboxCommits: [],
    state: null,
    members: [],
    activity: []
  };
}

function normalizeUser(user = {}) {
  const displayName = String(user.displayName || user.name || "Guest Player").trim() || "Guest Player";
  const loginId = normalizeLoginId(user.loginId || user.id || displayName);
  const role = String(user.role || "player");
  return {
    id: loginId,
    loginId,
    displayName,
    role,
    passwordSalt: String(user.passwordSalt || ""),
    passwordHash: String(user.passwordHash || ""),
    passwordAlgorithm: String(user.passwordAlgorithm || "sha256"),
    createdAt: user.createdAt || nowIso(),
    updatedAt: user.updatedAt || nowIso(),
    trainerCoinId: typeof user.trainerCoinId === 'string' ? user.trainerCoinId : '',
    gameIds: Array.isArray(user.gameIds) ? [...new Set(user.gameIds.map(safeGameId))] : []
  };
}

function publicUser(user = {}) {
  const normalized = normalizeUser(user);
  return {
    id: normalized.id,
    displayName: normalized.displayName,
    role: normalized.role,
    isSiteAdmin: siteRoleAllowsSiteAdmin(normalized.role),
    createdAt: normalized.createdAt,
    updatedAt: normalized.updatedAt,
    gameIds: normalized.gameIds,
    hasPassword: Boolean(normalized.passwordHash)
  };
}

function readUsers() {
  const payload = readJsonFile(USERS_FILE, { users: [] });
  payload.users = Array.isArray(payload.users) ? payload.users.map(normalizeUser) : [];
  return payload;
}

function writeUsers(payload) {
  payload.users = Array.isArray(payload.users) ? payload.users.map(normalizeUser) : [];
  writeJsonFile(USERS_FILE, payload);
}

function normalizeRulesetPatch(patch = {}) {
  const version = String(patch.version || patch.id || `S3-dev-${Date.now()}`).trim();
  return {
    id: safePatchId(patch.id || version),
    version,
    title: String(patch.title || patch.name || version || "Ruleset Patch"),
    summary: String(patch.summary || ""),
    status: ["draft", "published", "archived"].includes(patch.status) ? patch.status : "draft",
    createdAt: patch.createdAt || nowIso(),
    publishedAt: patch.publishedAt || "",
    changes: Array.isArray(patch.changes) ? patch.changes.map((change) => ({
      type: String(change?.type || "note"),
      target: String(change?.target || ""),
      summary: String(change?.summary || change || "")
    })) : []
  };
}

function readRulesetPatches() {
  const payload = readJsonFile(RULESET_PATCHES_FILE, { patches: [] });
  payload.patches = Array.isArray(payload.patches) ? payload.patches.map(normalizeRulesetPatch) : [];
  return payload;
}

function writeRulesetPatches(payload) {
  payload.patches = Array.isArray(payload.patches) ? payload.patches.map(normalizeRulesetPatch) : [];
  writeJsonFile(RULESET_PATCHES_FILE, payload);
}

const gameRecordStore = require("./game-record-store.js").createStore();

function readGame(gameId = "default", { beforeSettlement } = {}) {
  ensureDataDirs();
  const file = gamePath(gameId);
  if (!fs.existsSync(file)) {
    const record = defaultGameRecord(gameId);
    writeGame(record);
    return record;
  }
  try {
    const record=require("./test-account-identity.js").decorate(gameRecordStore.read(file, { lazy: true }), readUsers().users);
    require('./class-silencing-aura').seed(record);
    if (beforeSettlement) beforeSettlement(record);
    if(record.state)require('./temporary-vending-rules.js').applyDue(record.state);
    if (record.state?.openingFlow?.stage==='complete' && record.state.openingFlow.gymKey===record.state.series+':G'+record.state.gym)
      require('./class-window-commands').initializeActionOrder(record.state);
    require('./class-window-commands').completeIdleWindow(record);
    const opening=record.state?.openingFlow;
    // Pre-rotation saves counted each pass by advancing the seat index.
    if (opening?.stage==='pre-gym' && opening.consecutivePasses==null &&
        record.openingFlowLedger?.gymKey===opening.gymKey && record.openingFlowLedger.stage==='pre-gym') {
      opening.consecutivePasses=record.openingFlowLedger.consecutivePasses ?? record.openingFlowLedger.cursor;
    }
    if(opening?.stage==='complete' && opening.modifierLoad==null && record.openingFlowLedger?.gymKey===opening.gymKey &&
      record.openingFlowLedger?.generation?.instances && opening.gymKey===record.state.series+':G'+record.state.gym)
      opening.modifierLoad=require('./opening-flow-commands').openingLoad(record.openingFlowLedger,record.state);
    if(opening?.stage==='setup'&&!opening.canRestartReset&&opening.events?.some(row=>row.name==='Great Reset'&&row.status==='completed')
      &&require('./event-great-reset').correctable(record))opening.canRestartReset=true;
    return record;
  } catch (error) {
    // Never replace a save when a referenced chunk is missing or unreadable.
    // Preserve the manifest, backup and history for recovery, and fail closed.
    throw new Error(`Game ${gameId} could not be loaded safely: ${error.message}`, { cause: error });
  }
}

function writeGame(record,options) {

  for (const player of record.state?.players || []) {
    if (isPlainObject(player)) delete player.avatarUrl;
  }
  if (record.trainerControl && !roomAuthority.activeControl(record)) delete record.trainerControl;
  require('./trainer-coin-account').captureSeats(record,nowIso());
  require('./modifier-facilities').captureGymStart(record);
  if (record.state?.temporaryDelayedRewards?.length) {
    const priorRewards = options?.previousDelayedRewards || record.state.temporaryDelayedRewards;
    const pendingIds = new Set(priorRewards.filter(reward => reward.status === 'pending').map(reward => reward.id));
    require('./temporary-delayed-rewards.js').applyDue(record.state);
    if (pendingIds.size) require('./trainer-coin-progress').captureDelayedCustomizations(record,pendingIds,nowIso());
  }
  if(record.state)require('./temporary-vending-rules.js').applyDue(record.state);
  require('./ranger-visit').captureRentalScout(record);
  require('./class-silencing-aura').collect(record,options);
  require('./class-maroon').collect(record);
  require('./team-readiness').reconcile(record);
  const bulletinChanges = require('./bulletin-settlement').settle(record,nowIso(),options?.bulletinSource);
  ensureDataDirs();
  const file = gamePath(record.id);
  gameRecordStore.write(file, record);
  const listeners = sseClients.get(safeGameId(record.id));
  if (listeners) listeners.version = record.version;
  equippedCoinProgress.clear();
  gameSummaryCache.delete(safeGameId(record.id));
  if (trainerControl.consumeAuditNotice(record)) broadcast(record.id, { type: "host-log-updated", gameId: record.id });
  return bulletinChanges;
}

function writeTokenArt(gameId, key, setting) {
  const artPath = tokenArtPath(gameId, key);
  fs.mkdirSync(path.dirname(artPath), { recursive: true });
  fs.writeFileSync(artPath, JSON.stringify({
    key: tokenArtKey(key),
    gameId: safeGameId(gameId),
    setting,
    updatedAt: nowIso()
  }, null, 2));
}

function readTokenArt(gameId, key) {
  const artPath = tokenArtPath(gameId, key);
  if (!fs.existsSync(artPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(artPath, "utf8"));
  } catch {
    return null;
  }
}

function isPlainObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

const CANCELED_TOKEN_CONTENT_IDS = new Set([
  "payday-field", "drizzle-field", "drought-field", "taunt-field",
  "snow-warning-field", "sand-stream-field", "infestation-field", "surging-strikes-field",
  "electric-field-token", "grassy-field-token", "field-kit"
]);

function isCanceledTokenContent(entry) {
  const normalized = typeof entry === "string" ? { id: entry, name: entry } : entry || {};
  const id = tokenArtKey(normalized.catalogId || normalized.id || normalized.name || normalized.tokenName || "");
  return CANCELED_TOKEN_CONTENT_IDS.has(id)
    || String(normalized.tokenType || "").toLowerCase() === "field"
    || /-field-token$/.test(tokenArtKey(normalized.name || normalized.tokenName || ""));
}

function validateGameStateStructure(state) {
  const errors = [];
  if (!isPlainObject(state)) return ["state must be an object"];
  if (!Array.isArray(state.players) || !state.players.length) errors.push("state.players must contain at least one player");
  ["pokemonRecords", "interactionEvents", "transactions", "log", "lingeringStatuses"].forEach((key) => {
    if (!Array.isArray(state[key])) errors.push(`state.${key} must be an array`);
  });
  try {
    JSON.stringify(state);
  } catch {
    errors.push("state must be JSON serializable");
  }
  return errors;
}

function cloneJson(value) {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

const FORESIGHT_PRIVATE_SET_KEYS = new Set([
  "privatesetdata",
  "revealedset",
  "revealedsets",
  "setdata",
  "setsnapshot",
  "setsnapshots",
  "pokemonset",
  "pokemonsets",
  "moves",
  "moveset",
  "ability",
  "item",
  "nature",
  "evs",
  "ivs",
  "teratype"
]);

function sharedPayloadKey(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function recordReferencesForesight(record) {
  if (!isPlainObject(record)) return false;
  return [
    record.id,
    record.type,
    record.name,
    record.sourceId,
    record.sourceTokenName,
    record.tokenName,
    record.tokenDefinitionId,
    record.effectClassification
  ].some((value) => /foresight/i.test(String(value || "")));
}

function privateForesightRollback(payload) {
  return payload?.mysticForesightInstanceId || payload?.tokenId === 'foresight-curse';
}

function stripPrivateForesightSetDataFromSharedPayload(payload, { preserveForesightRollback = false } = {}) {
  let changed = false;
  const visit = (value, withinForesightRecord = false) => {
    if (Array.isArray(value)) {
      value.forEach((entry) => visit(entry, withinForesightRecord));
      return;
    }
    if (!isPlainObject(value)) return;
    const foresightRecord = withinForesightRecord || recordReferencesForesight(value);
    Object.keys(value).forEach((key) => {
      if (key === "tokenDeclarationUndo" && privateForesightRollback(value)) {
        if (!preserveForesightRollback) {
          delete value[key];
          changed = true;
        }
        return;
      }
      if (foresightRecord && FORESIGHT_PRIVATE_SET_KEYS.has(sharedPayloadKey(key))) {
        delete value[key];
        changed = true;
        return;
      }
      visit(value[key], foresightRecord);
    });
  };
  visit(payload);
  return changed;
}

function sanitizeSharedGamePayloadForDelivery(payload) {
  const sanitized = cloneJson(payload);
  const removePrivateEffectCollections = (value) => {
    if (Array.isArray(value)) return value.forEach(removePrivateEffectCollections);
    if (!isPlainObject(value)) return;
    Object.keys(value).forEach((key) => {
      if (["declarationrollbackarchives", "privateeffectrecords", "privategameplayrecords", "privategameplayreceipts", "roomaccesssecret", "roomcommandreceipts", "playerdraftreceipts", "hostaudit", "hostrepairreceipts", "avatarurl"].includes(sharedPayloadKey(key))) {
        delete value[key];
        return;
      }
      removePrivateEffectCollections(value[key]);
    });
  };
  removePrivateEffectCollections(sanitized);
  stripPrivateForesightSetDataFromSharedPayload(sanitized);
  return sanitized;
}

function normalizeTokenArtSetting(setting) {
  if (typeof setting === "string") {
    return { src: setting, fit: "cover", zoom: 1, x: 0, y: 0, rotate: 0, borderColor: "", custom: true };
  }
  if (!isPlainObject(setting)) {
    return { src: "", fit: "cover", zoom: 1, x: 0, y: 0, rotate: 0, borderColor: "", custom: false };
  }
  return {
    src: String(setting.src || setting.url || ""),
    fit: setting.fit === "contain" ? "contain" : "cover",
    zoom: Math.max(0.7, Math.min(1.5, Number(setting.zoom || 1))),
    x: Math.max(-40, Math.min(40, Number(setting.x || 0))),
    y: Math.max(-40, Math.min(40, Number(setting.y || 0))),
    rotate: Math.max(-180, Math.min(180, Number(setting.rotate || 0))),
    borderColor: /^#[0-9a-f]{6}$/i.test(String(setting.borderColor || "")) ? setting.borderColor : "",
    custom: Boolean(setting.custom)
  };
}

function compactTokenArtLibraryForState(gameId, library, { persistTokenArt = true } = {}) {
  const compacted = {};
  let changed = false;
  Object.entries(isPlainObject(library) ? library : {}).forEach(([rawKey, rawSetting]) => {
    const key = tokenArtKey(rawKey);
    const setting = normalizeTokenArtSetting(rawSetting);
    if (!setting.src) {
      changed = true;
      return;
    }
    if (key !== rawKey) changed = true;
    if (setting.src.startsWith("data:")) {
      if (persistTokenArt) writeTokenArt(gameId, key, { ...setting, custom: true });
      if (persistTokenArt || fs.existsSync(tokenArtPath(gameId, key))) {
        compacted[key] = { ...setting, src: tokenArtImageUrl(gameId, key), custom: true };
        changed = true;
      } else {
        compacted[key] = setting;
      }
      return;
    }
    compacted[key] = setting;
  });
  if (Object.keys(compacted).length !== Object.keys(isPlainObject(library) ? library : {}).length) changed = true;
  return { library: compacted, changed };
}

function compactUndoDataForStorage(undoData) {
  return saveCompactionRuntime.compactUndoData(undoData);
}

function compactUndoSnapshotsForStorage(state) {
  return saveCompactionRuntime.compactUndoSnapshots(state).changed;
}

function compactGameStateForStorage(gameId, state, { compactUndoSnapshots = false, persistTokenArt = true } = {}) {
  if (!isPlainObject(state)) return { state, changed: false };
  const next = cloneJson(state);
  let changed = false;
  if (Array.isArray(next.interactionEvents)) {
    const cleanedInteractionEvents = interactionSituationLifecycle.cleanActivityRecords(next.interactionEvents);
    changed = cleanedInteractionEvents.length !== next.interactionEvents.length || changed;
    next.interactionEvents = cleanedInteractionEvents;
  }
  const ruleset = isPlainObject(next.ruleset) ? next.ruleset : {};
  const contentLibraries = isPlainObject(ruleset.contentLibraries) ? ruleset.contentLibraries : {};
  const rulesetTokenArt = contentLibraries.tokenArt;
  const fallbackTokenArt = next.tokenArtLibrary || ruleset.tokenArtLibrary;
  const sourceTokenArt = isPlainObject(rulesetTokenArt) && Object.keys(rulesetTokenArt).length
    ? rulesetTokenArt
    : fallbackTokenArt;

  if (isPlainObject(sourceTokenArt)) {
    const result = compactTokenArtLibraryForState(gameId, sourceTokenArt, { persistTokenArt });
    ruleset.contentLibraries = { ...contentLibraries, tokenArt: result.library };
    next.ruleset = ruleset;
    changed = changed || result.changed;
  }
  if (Object.prototype.hasOwnProperty.call(next, "tokenArtLibrary")) {
    delete next.tokenArtLibrary;
    changed = true;
  }
  if (Object.prototype.hasOwnProperty.call(ruleset, "tokenArtLibrary")) {
    delete ruleset.tokenArtLibrary;
    changed = true;
  }
  if (Object.prototype.hasOwnProperty.call(next, "fieldTokens")) {
    delete next.fieldTokens;
    changed = true;
  }
  (Array.isArray(next.players) ? next.players : []).forEach((player) => {
    if (Array.isArray(player.inventory)) {
      const inventory = player.inventory.filter((entry) => !isCanceledTokenContent(entry));
      changed = inventory.length !== player.inventory.length || changed;
      player.inventory = inventory;
    }
    if (Array.isArray(player.perks)) {
      const perks = player.perks.filter((entry) => !isCanceledTokenContent(entry));
      changed = perks.length !== player.perks.length || changed;
      player.perks = perks;
    }
  });
  changed = stripPrivateForesightSetDataFromSharedPayload(next, { preserveForesightRollback: true }) || changed;
  if (compactUndoSnapshots) changed = compactUndoSnapshotsForStorage(next) || changed;

  return { state: next, changed };
}

function mergeActivityRecordLists(existing = [], incoming = []) {
  const records = new Map();
  [...existing, ...incoming].forEach((record) => {
    if (!isPlainObject(record)) return;
    const key = record.id || `${record.type || "record"}:${record.eventOrder || record.createdAt || records.size}`;
    records.set(key, { ...(records.get(key) || {}), ...cloneJson(record) });
  });
  return [...records.values()].sort((a, b) => Number(a.eventOrder || 0) - Number(b.eventOrder || 0)
    || new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
}

function mergeActivityRecordMaps(existing = {}, incoming = {}, { incomingAuthoritative = false } = {}) {
  const merged = { ...(isPlainObject(existing) ? cloneJson(existing) : {}) };
  Object.entries(isPlainObject(incoming) ? incoming : {}).forEach(([key, value]) => {
    const current = merged[key];
    if (!isPlainObject(current) || !isPlainObject(value)) {
      merged[key] = cloneJson(value);
      return;
    }
    if (incomingAuthoritative) {
      merged[key] = { ...current, ...cloneJson(value) };
      return;
    }
    const currentComplete = Boolean(current.complete) || ["resolved", "canceled", "negated"].includes(current.status);
    const incomingComplete = Boolean(value.complete) || ["resolved", "canceled", "negated"].includes(value.status);
    const currentProgress = Number(current.priorityIndex || 0);
    const incomingProgress = Number(value.priorityIndex || 0);
    merged[key] = currentComplete && !incomingComplete || currentProgress > incomingProgress
      ? { ...cloneJson(value), ...current }
      : { ...current, ...cloneJson(value) };
  });
  return merged;
}

function mergeActivitySnapshots(existing, incoming, { incomingAuthoritative = false } = {}) {
  if (!isPlainObject(existing)) return cloneJson(incoming);
  const next = { ...cloneJson(existing), ...cloneJson(incoming) };
  next.payload = incomingAuthoritative
    ? cloneJson(incoming.payload || {})
    : { ...(existing.payload || {}), ...(incoming.payload || {}) };
  next.responses = mergeActivityRecordLists(existing.responses, incoming.responses);
  next.transactions = mergeActivityRecordLists(existing.transactions, incoming.transactions);
  next.promptPriority = mergeActivityRecordMaps(existing.promptPriority, incoming.promptPriority, { incomingAuthoritative });
  next.promptResolutions = mergeActivityRecordMaps(existing.promptResolutions, incoming.promptResolutions, { incomingAuthoritative });
  if (!incomingAuthoritative) {
    const terminalStatuses = new Set(["resolved", "negated", "canceled", "expired", "withdrawn"]);
    if (terminalStatuses.has(existing.status) && !terminalStatuses.has(incoming.status)) {
      next.status = existing.status;
      next.resolvedAt = existing.resolvedAt || next.resolvedAt;
      next.resolutionMode = existing.resolutionMode || next.resolutionMode;
    }
  }
  return next;
}

function upsertGameActivity(game, incomingActivity, { incomingAuthoritative = false } = {}) {
  if (!isPlainObject(incomingActivity) || !incomingActivity.id) return null;
  if (interactionSituationLifecycle.isMisroutedResponseActivity(incomingActivity)) return null;
  const incoming = cloneJson(incomingActivity);
  game.activity ||= [];
  const activityIndex = game.activity.findIndex((entry) => entry.id === incoming.id);
  const activity = activityIndex >= 0
    ? mergeActivitySnapshots(game.activity[activityIndex], incoming, { incomingAuthoritative })
    : incoming;
  if (activityIndex >= 0) game.activity[activityIndex] = activity;
  else game.activity.unshift(activity);
  if (isPlainObject(game.state)) {
    game.state.interactionEvents ||= [];
    const stateIndex = game.state.interactionEvents.findIndex((entry) => entry.id === activity.id);
    const stateActivity = cloneJson(activity);
    if (stateIndex >= 0) {
      game.state.interactionEvents[stateIndex] = mergeActivitySnapshots(
        game.state.interactionEvents[stateIndex],
        stateActivity,
        { incomingAuthoritative: false }
      );
    }
    else game.state.interactionEvents.unshift(stateActivity);
  }
  return activity;
}

function syncGameActivitiesFromState(game) {
  if (!Array.isArray(game.state?.interactionEvents)) return;
  game.state.interactionEvents = interactionSituationLifecycle.cleanActivityRecords(game.state.interactionEvents);
  game.activity = interactionSituationLifecycle.cleanActivityRecords(game.activity || []);
  const mirrored = new Map(game.activity.map(activity => [activity.id, activity]));
  game.state.interactionEvents.forEach(activity => {
    // Historical rows already mirrored exactly need no merge or repeated deep
    // copies. Changed rows retain the existing authoritative merge semantics.
    if (!require('node:util').isDeepStrictEqual(mirrored.get(activity.id), activity)) {
      upsertGameActivity(game, activity, { incomingAuthoritative: true });
    }
  });
  saveCompactionRuntime.compactUndoSnapshots({ log: [], interactionEvents: game.activity });
  saveCompactionRuntime.compactUndoSnapshots(game.state);
  game.activity = (game.activity || [])
    .sort((a, b) => Number(b.eventOrder || 0) - Number(a.eventOrder || 0)
      || new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}

function parseSummaryScalar(rawValue) {
  const source = String(rawValue || "").trim().replace(/,$/, "");
  try {
    return JSON.parse(source);
  } catch {
    return undefined;
  }
}

function normalizeActionPhaseVersion() {
  return DEFAULT_ACTION_PHASE_VERSION;
}

function persistedActionPhaseVersion() {
  return DEFAULT_ACTION_PHASE_VERSION;
}

function scanLargeGameSummary(file, fallbackId) {
  const summary = { id: fallbackId, members: [], state: { players: [] } };
  let inState = false;
  let inPlayers = false;
  let inMembers = false;
  let currentMember = null;
  let rulesetSchemaCaptured = false;
  const fd = fs.openSync(file, "r");
  const chunk = Buffer.allocUnsafe(1024 * 1024);
  let remainder = "";
  const visitLine = (line) => {
    const topLevel = line.match(/^  "(id|name|description|status|maxPlayers|createdAt|updatedAt|version|rulesetVersion|schemaVersion|actionPhaseVersion|roomAdmission)": (.*)$/);
    if (topLevel) summary[topLevel[1]] = parseSummaryScalar(topLevel[2]);
    if (/^  "state": \{$/.test(line)) inState = true;
    else if (inState && /^  \},?$/.test(line)) inState = false;
    if (inState) {
      const stateValue = line.match(/^    "(series|gym|currentPhase|schemaVersion)": (.*)$/);
      if (stateValue) summary.state[stateValue[1]] = parseSummaryScalar(stateValue[2]);
      if (!rulesetSchemaCaptured) {
        const rulesetSchema = line.match(/^      "schemaVersion": (.*)$/);
        if (rulesetSchema) {
          summary.state.ruleset = { schemaVersion: parseSummaryScalar(rulesetSchema[1]) };
          rulesetSchemaCaptured = true;
        }
      }
      const rulesetActionPhaseVersion = line.match(/^      "actionPhaseVersion": (.*)$/);
      if (rulesetActionPhaseVersion) {
        summary.state.ruleset ||= {};
        summary.state.ruleset.actionPhaseVersion = parseSummaryScalar(rulesetActionPhaseVersion[1]);
      }
      if (/^    "players": \[$/.test(line)) inPlayers = true;
      else if (inPlayers && /^    \],?$/.test(line)) inPlayers = false;
      else if (inPlayers && /^      \{$/.test(line)) summary.state.players.push({});
    }
    if (/^  "members": \[$/.test(line)) inMembers = true;
    else if (inMembers && /^  \],?$/.test(line)) {
      if (currentMember) summary.members.push(currentMember);
      currentMember = null;
      inMembers = false;
    } else if (inMembers) {
      const stringMember = line.match(/^    (".*")(?:,)?$/);
      if (stringMember) summary.members.push(parseSummaryScalar(stringMember[1]));
      if (/^    \{$/.test(line)) currentMember = {};
      const memberValue = line.match(/^      "(userId|id|role|roomMode)": (.*)$/);
      if (memberValue && currentMember) currentMember[memberValue[1]] = parseSummaryScalar(memberValue[2]);
      if (/^    \},?$/.test(line) && currentMember) {
        summary.members.push(currentMember);
        currentMember = null;
      }
    }
  };
  try {
    let bytesRead;
    do {
      bytesRead = fs.readSync(fd, chunk, 0, chunk.length, null);
      const combined = remainder + chunk.toString("utf8", 0, bytesRead);
      const lines = combined.split(/\r?\n/);
      remainder = lines.pop() || "";
      lines.forEach(visitLine);
    } while (bytesRead > 0);
    if (remainder) visitLine(remainder);
  } finally {
    fs.closeSync(fd);
  }
  summary.playerCount = summary.state.players.length;
  return summary;
}

function readGameRecordForSummary(file, fallbackId) {
  const stats = fs.statSync(file);
  const cacheKey = `${stats.size}:${stats.mtimeMs}`;
  const cached = gameSummaryCache.get(fallbackId);
  if (cached?.cacheKey === cacheKey) return cached.record;
  // The legacy line scanner only supports indented saves. Current writes are compact JSON.
  const fd = fs.openSync(file, "r");
  const prefix = Buffer.alloc(3);
  try { fs.readSync(fd, prefix, 0, prefix.length, 0); } finally { fs.closeSync(fd); }
  const compact = prefix.toString("utf8").startsWith('{"');
  const record = stats.size <= 8 * 1024 * 1024 || compact
    ? gameRecordStore.read(file, { lazy: true })
    : scanLargeGameSummary(file, fallbackId);
  gameSummaryCache.set(fallbackId, { cacheKey, record });
  return record;
}

function listGames() {
  ensureDataDirs();
  const users = readUsers().users;
  const rejected = [];
  const excluded = [];
  const games = fs.readdirSync(GAMES_DIR)
    .filter((name) => name.endsWith(".json"))
    .map((name) => {
      const fallbackId = name.replace(/\.json$/, "");
      let game;
      try {
        game = readGameRecordForSummary(path.join(GAMES_DIR, name), fallbackId);
      } catch (error) {
        rejected.push({ id: fallbackId, reason: `Record could not be parsed: ${error.message}` });
        return null;
      }
      if (gameShellContract.isIsolatedGameRecord(game, fallbackId)) {
        excluded.push({ id: gameShellContract.gameRecordId(game, fallbackId), reason: "Isolated QA or sandbox record." });
        return null;
      }
      const rawMembers = Array.isArray(game.members) ? game.members : [];
      const memberIds = rawMembers.map((member) => typeof member === "string" ? member : member.userId || member.id || "").map(safeUserId);
      const normalized = gameShellContract.normalizeGameSummary({
        ...game,
        members: memberIds.map((userId) => ({
          userId,
          displayName: users.find((user) => user.id === userId)?.displayName || userId,
          testAccount: require("./test-account-identity.js").isGeneratedTestAccount(game, userId, users),
          roomMode: rawMembers.find((member) => roomAuthority.memberId(member) === userId)?.roomMode,
          role: rawMembers.find((member) => (typeof member === "string" ? member : member.userId || member.id) === userId)?.role || "player"
        }))
      }, { fallbackId });
      if (!normalized.ok) {
        rejected.push({ id: normalized.id, reason: normalized.reason, code: normalized.code, summary: normalized.summary || null });
        return null;
      }
      return normalized.summary;
    })
    .filter(Boolean)
    .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
  return { games, rejected, excluded, authoritativeCount: games.length + rejected.length + excluded.length };
}

function addGameMembership(gameId, userId, role = "player", participation = "") {
  const safeGame = safeGameId(gameId);
  const safeUser = safeUserId(userId);
  if (!safeUser || safeUser === "guest") return;
  const usersPayload = readUsers();
  let user = usersPayload.users.find((entry) => entry.id === safeUser);
  if (!user) {
    user = normalizeUser({ id: safeUser, displayName: safeUser, role: "player" });
    usersPayload.users.push(user);
  }
  if (!user.gameIds.includes(safeGame)) user.gameIds.push(safeGame);
  user.updatedAt = nowIso();
  writeUsers(usersPayload);
  const game = readGame(safeGame);
  game.members ||= [];
  if (!game.members.some((member) => (typeof member === "string" ? member : member.userId || member.id) === safeUser)) {
    require('./trainer-coin-account').captureSeats(game,nowIso());
    game.members.push({ userId: safeUser, role });
    if (participation) {
      roomAuthority.setParticipation(game, safeUser, participation === "player" && roomAuthority.availablePlayerSlots(game) ? "player" : "spectator");
    }
    game.version = Number(game.version || 0) + 1;
    game.updatedAt = nowIso();
    writeGame(game);
    broadcast(game.id, { type: "state-updated", gameId: game.id, version: game.version, updatedAt: game.updatedAt });
  }
  return game;
}

function siteRoleAllowsAdmin(role) {
  return ["admin", "owner", "host"].includes(String(role || "").toLowerCase());
}

function siteRoleAllowsSiteAdmin(role) {
  return ["admin", "site-admin", "superadmin"].includes(String(role || "").toLowerCase());
}

function userCanManageSite(userId) {
  const safeUser = safeUserId(userId);
  if (!safeUser || safeUser === "guest") return false;
  const user = readUsers().users.find((entry) => entry.id === safeUser);
  return Boolean(user && siteRoleAllowsSiteAdmin(user.role));
}

function gameHasAdminMember(game = {}) {
  return (game.members || []).some((member) => siteRoleAllowsAdmin(typeof member === "string" ? "player" : member.role));
}

function createOrUpdateTestUser(gameId, index) {
  const safeGame = safeGameId(gameId);
  const safeUser = safeUserId(`${safeGame}-test-player-${index}`);
  const usersPayload = readUsers();
  const existingIndex = usersPayload.users.findIndex((entry) => entry.id === safeUser);
  const existingUser = existingIndex >= 0 ? usersPayload.users[existingIndex] : {};
  const user = normalizeUser({
    ...existingUser,
    id: safeUser,
    loginId: safeUser,
    displayName: `Test Player ${index}`,
    role: "player",
    passwordSalt: "",
    passwordHash: "",
    gameIds: [...new Set([...(existingUser.gameIds || []), safeGame])]
  });
  if (existingIndex >= 0) usersPayload.users[existingIndex] = user;
  else usersPayload.users.push(user);
  writeUsers(usersPayload);
  return user;
}

function userHasAnyAdminAccess(userId) {
  const safeUser = safeUserId(userId);
  if (!safeUser || safeUser === "guest") return false;
  const user = readUsers().users.find((entry) => entry.id === safeUser);
  if (siteRoleAllowsSiteAdmin(user?.role)) return true;
  return listGames().games.some((game) => (game.members || []).some((member) => member.userId === safeUser && siteRoleAllowsAdmin(member.role)));
}

function userCanAdminGame(userId, gameId) {
  const safeUser = safeUserId(userId);
  if (!safeUser || safeUser === "guest") return false;
  const user = readUsers().users.find((entry) => entry.id === safeUser);
  if (siteRoleAllowsAdmin(user?.role) || siteRoleAllowsSiteAdmin(user?.role)) return true;
  const game = readGame(gameId);
  return (game.members || []).some((member) => {
    const memberId = typeof member === "string" ? member : member.userId || member.id;
    return safeUserId(memberId) === safeUser && siteRoleAllowsAdmin(typeof member === "string" ? "player" : member.role);
  });
}

function readBody(req) {
  if (req.classAcquisitionBody) return Promise.resolve(req.classAcquisitionBody);
  return new Promise((resolve, reject) => {
    let body = "";
    const maxBodyBytes = hostedBeta && /^\/api\/users(?:\/|$)/.test(req.url.split('?')[0]) ? 16 * 1024 : 96 * 1024 * 1024;
    // A UTF-8 character can straddle two incoming chunks.
    req.setEncoding("utf8");
    let bytes = 0;
    req.on("data", (chunk) => {
      body += chunk;
      bytes += Buffer.byteLength(chunk);
      if (bytes > maxBodyBytes) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

const omittedDeliveryKeys = new Set(["presenceChoiceReceipts", "oldFriendsReceipts", "warStoriesReceipts", "classLoanReceipts", "premiumSelectionReplay", "premiumRouteReceipts", "metamorphosisReceipts", "bugNetReplay", "bugRouteReceipts", "pandaemoniumBallots", "blackMarketExchanges","victoryRoadLoadoutResults","victoryRoadDowngradeRolls","guardianChoiceReceipts", "insuranceChoiceReceipts", "postRollWindows", "postRollReplay", "revengeSources", "declarationRollbackArchives", "surgingStrikesSources", "surgingStrikesRolls", "wickedBlowSources", "wickedBlowRolls", "wickedBlowOwnerChoices", "wickedBlowChoiceReceipts", "rebrandOrigins", "rebrandReceipts", "rebrandUndo", "temporaryOfferReplays", "temporaryOfferReceipts", "temporaryActionReceipts", "temporaryActionClosureOutcomes", "roomAccessSecret", "roomCommandReceipts", "playerDraftReceipts", "battlePreparationReceipts", "playerTeamReceipts", "arenaTrapChoiceReceipts", "silencingRepairReceipts", "graveyardRitualReceipts", "graveyardRitualUndo", "serverLockedTeams", "privateGameplayRecords", "privateGameplayReceipts", "undoFoundation", "routeActionReceipts", "routeRollReceipts", "encounterTokenReceipts", "departmentStoreReceipts", "departmentStoreReplay", "trainerChoiceReceipts", "frontierReceipts", "frontierReplay", "frontierVisitReplayKeys", "frontierResearchReplay", "centerReceipts", "graveyardVisitReceipts", "graveyardSacrificeReplay", "graveyardCurseReplay", "gameCornerReceipts", "rouletteReplay", "huntReplay", "rangerVisitReceipts", "shopReceipts", "inventoryReceipts", "transactionReceipts", "paydayPaymentReceipts", "bulletinReceipts", "bulletinReplay", "bulletinRerollReplay", "rosterReceipts", "legacyReceipts", "seriesTransitionReceipts", "seriesDraftArchives", "legacyReplay", "routeDrawReplay"]);

omittedDeliveryKeys.add('starterKitDeals');
omittedDeliveryKeys.add('starterKitHistory');
omittedDeliveryKeys.add('teamConfirmations');
omittedDeliveryKeys.add('coinBattleEvidence');
omittedDeliveryKeys.add('coinSeatHistory');
omittedDeliveryKeys.add('pendingShopOrders');
omittedDeliveryKeys.add('sailorDraws');
omittedDeliveryKeys.add('sailorPassageReplay');
omittedDeliveryKeys.add('secondChanceReplay');
omittedDeliveryKeys.add('painterCopyOffers');
omittedDeliveryKeys.add('painterCopyDecisions');
omittedDeliveryKeys.add('painterDirectUndo');
omittedDeliveryKeys.add('inventoryPurgePresence');
omittedDeliveryKeys.add('maxTestingReceipts');
omittedDeliveryKeys.add('blackbeltTrainingReceipts');
// Keep report details and reward evidence out of shared snapshots.
const privateBattleResultKeys=['burnPayoutReports','paralysisBountyReports','feedFlameUses'];
for(const key of privateBattleResultKeys)omittedDeliveryKeys.add(key);
omittedDeliveryKeys.add('paralysisBountyReceipts');
omittedDeliveryKeys.add('fullyParalyzedDeclarations');
omittedDeliveryKeys.add('fullyParalyzedReceipts');
omittedDeliveryKeys.add('castformForecastReports');
omittedDeliveryKeys.add('castformForecastReceipts');
omittedDeliveryKeys.add('burnPayoutReceipts');
omittedDeliveryKeys.add('ninjaHazardPayReports');
omittedDeliveryKeys.add('ninjaHazardPayReceipts');
omittedDeliveryKeys.add('encoreTrainingUses');
omittedDeliveryKeys.add('soundKoReports');
omittedDeliveryKeys.add('sageBlessingChoices');
omittedDeliveryKeys.add('martyrdomWindow');
omittedDeliveryKeys.add('sageIntercessions');
omittedDeliveryKeys.add('ruinResearchChoices');
omittedDeliveryKeys.add('aromaRewardUses');
omittedDeliveryKeys.add('aromaRewardReceipts');
omittedDeliveryKeys.add('schoolOfFishAwards');
omittedDeliveryKeys.add('coldStorageAwards');
omittedDeliveryKeys.add('coldStorageReceipts');
omittedDeliveryKeys.add('schoolOfFishReceipts');
omittedDeliveryKeys.add('toxicCultivationChoices');
omittedDeliveryKeys.add('toxicCultivationReceipts');
omittedDeliveryKeys.add('bitterFragranceReceipts');
omittedDeliveryKeys.add('bitterFragranceDeclarations');
omittedDeliveryKeys.add('dirtyTrickDraws');
omittedDeliveryKeys.add('liberationTacticsTriggers');
omittedDeliveryKeys.add('massLiberationDeclarations');
omittedDeliveryKeys.add('massLiberationReceipts');
omittedDeliveryKeys.add('venomSealDeclarations');
omittedDeliveryKeys.add('venomSealReceipts');
omittedDeliveryKeys.add('finalPartyCurseRolls');
omittedDeliveryKeys.add('doubleGraveSpins');
omittedDeliveryKeys.add('feedFlameReceipts');
omittedDeliveryKeys.add('gritLosses');
omittedDeliveryKeys.add('starterTrialReceipts');
omittedDeliveryKeys.add('betSlips');
omittedDeliveryKeys.add('familyBusinessRematches');
omittedDeliveryKeys.add('familyVisits');
omittedDeliveryKeys.add('flyVisits');
omittedDeliveryKeys.add('flyReplay');
omittedDeliveryKeys.add('dragonCallingVisits');
omittedDeliveryKeys.add('dragonCallingReplay');
omittedDeliveryKeys.add('cartographerReplay');
omittedDeliveryKeys.add('dejaVuReplay');
omittedDeliveryKeys.add('luckyBreakReplay');
omittedDeliveryKeys.add('collectorWheelReplay');
omittedDeliveryKeys.add('encounterExpertReplay');
omittedDeliveryKeys.add('routeDuplicateReplay');
omittedDeliveryKeys.add('voltSwitchReceipts');
omittedDeliveryKeys.add('legacySubstituteReceipts');
omittedDeliveryKeys.add('fightingDrawReplay');
omittedDeliveryKeys.add('adoptionReplay');
omittedDeliveryKeys.add('contestPrizeReplay');
omittedDeliveryKeys.add('scientistSpecimenReplay');
omittedDeliveryKeys.add('flockBonusReplay');
omittedDeliveryKeys.add('flockBonusUses');
omittedDeliveryKeys.add('flockAcquisitionChoices');
omittedDeliveryKeys.add('webHarvestChoices');
omittedDeliveryKeys.add('tradeDeadlinePresence');
omittedDeliveryKeys.add('openingClassPresenceChoices');
omittedDeliveryKeys.add('openingClassPresenceCommitted');
omittedDeliveryKeys.add('secretRentalReceipts');
omittedDeliveryKeys.add('perkCommandReceipts');
omittedDeliveryKeys.add('backupSaveChoiceReceipts');
omittedDeliveryKeys.add('vultureReceipts');
omittedDeliveryKeys.add('battleFinishDeclarations');
omittedDeliveryKeys.add('winnerPerkDeclarations');
omittedDeliveryKeys.add('teamRocketDeclarations');
omittedDeliveryKeys.add('stockpileDeclarations');
omittedDeliveryKeys.add('birthrightDeclarations');
omittedDeliveryKeys.add('classPerkDeclarations');
omittedDeliveryKeys.add('developmentPerkDeclarations');
omittedDeliveryKeys.add('gymOpeningLedger');
omittedDeliveryKeys.add('rentalScoutOpening');
omittedDeliveryKeys.add('gymEventEngine');
omittedDeliveryKeys.add('eventEngineReceipts');
omittedDeliveryKeys.add('openingFlowLedger');
omittedDeliveryKeys.add('classWindowLedger');
omittedDeliveryKeys.add('classHistoryRecoveryReceipts');
omittedDeliveryKeys.add('modifierEffectLedger');
omittedDeliveryKeys.add('facilityGymStart');
omittedDeliveryKeys.add('gymPayments');
omittedDeliveryKeys.add('momentumWheel');
omittedDeliveryKeys.add('victoryRoad');
omittedDeliveryKeys.add('formatReplacementLedger');
omittedDeliveryKeys.add('formatTeamLedger');
omittedDeliveryKeys.add('partialPreviewLedger');
omittedDeliveryKeys.add('teamRevealLedger');
omittedDeliveryKeys.add('moveFormatDeclarations');
omittedDeliveryKeys.add('openPreparationLedger');
omittedDeliveryKeys.add('openLeadLedger');
omittedDeliveryKeys.add('shortMatchLedger');
omittedDeliveryKeys.add('identityCrisis');
omittedDeliveryKeys.add('victoryRoadIdentityCrisis');
omittedDeliveryKeys.add('identityCrisisSeed');
omittedDeliveryKeys.add('modifierRouletteReplay');
  omittedDeliveryKeys.add('alterEgoReplay');
omittedDeliveryKeys.add('doubleMajor');
omittedDeliveryKeys.add('doubleMajorSeed');
omittedDeliveryKeys.add('luckyModifierAwards');
omittedDeliveryKeys.add('battleDraftLedger');
omittedDeliveryKeys.add('gymBattleDraftAssignments');
omittedDeliveryKeys.add('juggleReplay');
omittedDeliveryKeys.add('trainerControlReceipts');
omittedDeliveryKeys.add('ownedControlDeclarations');
omittedDeliveryKeys.add('emergencyExitReceipts');
function sendJson(res, status, payload) {
  if (res.playerDraftContext && fs.existsSync(gamePath(res.playerDraftContext.gameId))) {
    const { gameId, req } = res.playerDraftContext;
    const deliveryGame = res.playerDraftContext.snapshot || readGame(gameId);
    const viewerId = requestAuthenticatedUser(req)?.id || "";
    payload = privateDraftSnapshots.project(payload, deliveryGame, viewerId);
    if(!payload.privateGameplay && (payload.state || payload.stateUpdate) && deliveryGame.state &&
        (payload.version===undefined || payload.version===deliveryGame.version)){
      payload={...payload,effectStatus:require('./effect-delivery').project(deliveryGame,viewerId),
        luckyTricks:require('./class-dirty-trick').luckyView(deliveryGame,roomAuthority.controlledTrainerIds(deliveryGame,viewerId)),
        luckyShards:require('./perk-lucky-shards').view(deliveryGame,viewerId),
        luckyModifier:require('./perk-lucky-modifier').view(deliveryGame,viewerId),
        luckyFind:require('./perk-lucky-find').view(deliveryGame,viewerId),
        classPerks:require('./perk-class-change').view(deliveryGame,roomAuthority.gameplayTrainerIds(deliveryGame,viewerId)),
        darkSage:require('./perk-dark-sage').view(deliveryGame,viewerId),
        acquisitionBonus:require('./class-bonus-choice').view(deliveryGame,roomAuthority.gameplayTrainerIds(deliveryGame,viewerId))||null,
        luckyForecast:require('./class-open-forecast').luckyView(deliveryGame,roomAuthority.controlledTrainerIds(deliveryGame,viewerId))};
    }
    if(!payload.privateGameplay && (payload.state || payload.stateUpdate) &&
        (deliveryGame.state?.actionServiceSessions?.some(v=>v.status==='active'&&(v.locationId==='legacy-access'||v.luckyRite))||
         deliveryGame.state?.bulletinBoardSessions?.some(v=>v.luckyBreak&&v.status==='active'&&!v.confirmed))){
      payload={...payload,luckyRiteOffers:require('./graveyard-rite-choice').luckyOffers(deliveryGame,roomAuthority.controlledTrainerIds(deliveryGame,viewerId)),
        luckyQuestOffers:require('./bulletin-draft').luckyOffers(deliveryGame,roomAuthority.controlledTrainerIds(deliveryGame,viewerId)),
        luckyLegacyOffers:require('./legacy-services').luckyOffers(deliveryGame,roomAuthority.controlledTrainerIds(deliveryGame,viewerId))};
    }
    if(!payload.privateGameplay && (payload.state || payload.stateUpdate) && deliveryGame.state?.perkSystem?.pendingRolls?.some(r=>r.luckyBreak)){
      payload={...payload,luckyPerkOffers:require('./perk-commands').luckyOffers(deliveryGame,roomAuthority.gameplayTrainerIds(deliveryGame,viewerId))};
    }
    if(!payload.privateGameplay&&(payload.state||payload.stateUpdate)&&deliveryGame.painterCopyOffers?.length){
      const controlled=roomAuthority.controlledTrainerIds(deliveryGame,viewerId);
      if(deliveryGame.painterCopyOffers.some(row=>controlled.includes(row.playerId)))
        payload={...payload,painterCopyOffersForOwner:controlled.flatMap(id=>require('./class-copy-customization').offers(deliveryGame,id))};
    }
    payload = require("./route-private-runtime.js").project(payload, deliveryGame, viewerId);
    if ((payload.state || payload.stateUpdate) && Object.hasOwn(deliveryGame.state || {}, 'doubleMajor')) {
      payload = {...payload, secondaryClassView:require('./modifier-double-major').view(deliveryGame,roomAuthority.controlledTrainerIds(deliveryGame,viewerId))};
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "Cookie");
  }
  const compactDelivery = res.playerDraftContext?.req?.headers?.accept?.includes('application/vnd.rival-saga.lossless+json');
  let body = compactDelivery
    ? require('./game-storage-codec.js').stringify(payload, { omitKeys: omittedDeliveryKeys })
    : JSON.stringify(payload, (key, value) => omittedDeliveryKeys.has(key) ? undefined : value);
  if (compactDelivery) {
    res.setHeader('X-Saga-Encoding', 'lossless-v1');
    res.setHeader('Vary', [res.getHeader('Vary'), 'Accept'].filter(Boolean).join(', '));
  }
  const acceptsGzip = /\bgzip\b/.test(res.playerDraftContext?.req?.headers?.['accept-encoding'] || '');
  const compressed = acceptsGzip && body.length > 16384 ? zlib.gzipSync(body, { level: 1 }) : null;
  if (compressed) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', [res.getHeader('Vary'), 'Accept-Encoding'].filter(Boolean).join(', '));
  }
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": res.getHeader("Cache-Control") || "no-store",
    "access-control-allow-origin": hostedBeta?.origin || "*",
    "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
    "access-control-allow-headers": "content-type"
  });
  res.end(compressed || body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function broadcast(gameId, payload) {
  const clients = sseClients.get(safeGameId(gameId));
  if (!clients) return;
  if (payload.type === "state-updated") clients.version = payload.version;
  const message = `data: ${JSON.stringify(playerEventDelivery.project(safeGameId(gameId), payload))}\n\n`;
  clients.forEach((client) => {
    if (client.destroyed || client.writableEnded) { clients.delete(client); return; }
    // A slow client reconnects and receives the current revision instead of
    // accumulating an unbounded buffer of obsolete invalidations.
    if (!client.write(message)) client.destroy();
  });
}

function v2RoutePublicActivityFromBody(game, body = {}) {
  const stage = String(body.stage || "").trim();
  if (!V2_ROUTE_PUBLIC_ACTIVITY_STAGES.has(stage)) {
    return { ok: false, status: 400, error: "Unsupported V2 Route public activity stage." };
  }
  const state = game.state && typeof game.state === "object" && !Array.isArray(game.state) ? game.state : {};
  const actorPlayerId = String(body.actorPlayerId || "").trim();
  const actor = (state.players || []).find((player) => String(player.id || "") === actorPlayerId);
  if (!actor) return { ok: false, status: 400, error: "Activity actor must be an authoritative player." };
  const routeNumber = Number(body.routeNumber || 0);
  if (!Number.isInteger(routeNumber) || routeNumber < 1 || routeNumber > 9) {
    return { ok: false, status: 400, error: "Route public activity requires Route 1-9." };
  }
  const seriesId = String(body.seriesId || state.series || "").trim();
  if (!seriesId) return { ok: false, status: 400, error: "Route public activity requires a series." };
  const now = Date.now();
  const activity = {
    schemaVersion: 1,
    activityId: `v2-route-activity-${now}-${randomUUID().slice(0, 8)}`,
    kind: "v2-route-encounter",
    stage,
    actorPlayerId,
    actorName: String(actor.name || actor.title || actor.id || "Trainer"),
    seriesId,
    routeNumber,
    occurredAt: new Date(now).toISOString(),
    expiresAt: new Date(now + V2_ROUTE_PUBLIC_ACTIVITY_TTL_MS).toISOString()
  };
  if (stage === "obtained") {
    const pokemonRecordId = String(body.pokemonRecordId || "").trim();
    const pokemon = (state.pokemonRecords || []).find((record) => String(record.id || "") === pokemonRecordId);
    if (!pokemon || String(pokemon.trainerId || pokemon.ownerId || "") !== actorPlayerId) {
      return { ok: false, status: 400, error: "Obtained activity requires an authoritative owned Pokemon record." };
    }
    const routeMetadata = pokemon.routeEncounterMetadata || pokemon.acquisitionMetadata || {};
    if (String(routeMetadata.sourceType || pokemon.source || "").toLowerCase() !== "route encounter"
      && String(routeMetadata.sourceType || "").toLowerCase() !== "v2-route-encounter") {
      return { ok: false, status: 400, error: "Obtained activity Pokemon must come from Route Encounter." };
    }
    activity.pokemonRecordId = pokemon.id;
    activity.pokemonName = String(pokemon.name || pokemon.acquiredSpeciesName || pokemon.currentSpecies || "Pokemon");
  }
  return { ok: true, activity };
}

function serveStatic(req, res, pathname, retries = 1) {
  const route = pathname === "/" ? "/index.html" : pathname;
  if (startupAssets.serve(req, res, route)) return true;
  const assetPrefix = "/assets/";
  if (!STATIC_FILES.has(route) && !route.startsWith(assetPrefix)) return false;
  const filePath = path.join(ROOT, route.replace(/^\//, ""));
  const resolvedPath = path.resolve(filePath);
  if (route.startsWith(assetPrefix) && !resolvedPath.startsWith(path.join(ROOT, "assets") + path.sep)) return false;
  if (!fs.existsSync(filePath)) return false;
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".md": "text/plain; charset=utf-8"
  };
  const stat = fs.statSync(filePath);
  const etag = CACHED_STATIC_ROUTES.has(route)
    ? `W/"${stat.size}-${stat.mtimeMs}-${stat.ctimeMs}-${stat.ino}"`
    : `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
  const requestUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const isVersioned = requestUrl.searchParams.has("v");
  // Source files change in place during local development; numeric ?v= labels
  // are not content hashes. Revalidate them to avoid mixed runtime versions.
  const cacheControl = [".html", ".js", ".css"].includes(ext)
    ? "no-cache"
    : isVersioned
      ? "public, max-age=31536000, immutable"
      : "public, max-age=3600, must-revalidate";
  const headers = {
    "content-type": types[ext] || "application/octet-stream",
    "cache-control": cacheControl,
    "etag": etag,
    "last-modified": stat.mtime.toUTCString(),
    "x-content-type-options": "nosniff"
  };
  if (COMPRESSIBLE_STATIC_EXTENSIONS.has(ext)) headers.vary = "Accept-Encoding";
  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }

  const encoding = COMPRESSIBLE_STATIC_EXTENSIONS.has(ext)
    ? selectStaticEncoding(req.headers["accept-encoding"]) : null;
  if (encoding) headers["content-encoding"] = encoding;
  else headers["content-length"] = stat.size;

  if (req.method === "HEAD") {
    res.writeHead(200, headers);
    res.end();
    return true;
  }
  if (encoding && CACHED_STATIC_ROUTES.has(route) && stat.size <= 32 * 1024 * 1024) {
    compressedStaticAssets.get(filePath, stat, encoding).then(buffer => {
      if (res.destroyed) return;
      headers["content-length"] = buffer.length;
      res.writeHead(200, headers);
      res.end(buffer);
    }).catch(error => {
      if (res.destroyed) return;
      if (error.code === "STATIC_CHANGED" && retries > 0) {
        try {
          if (serveStatic(req, res, pathname, retries - 1)) return;
        } catch { /* A concurrent replacement may briefly disappear. Retry from the client. */ }
      }
      res.writeHead(503, { "cache-control": "no-store", "retry-after": "1" });
      res.end("Static asset temporarily unavailable");
    });
    return true;
  }
  let compressor = null;
  if (encoding === "br") {
    compressor = zlib.createBrotliCompress({
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 }
    });
  } else if (encoding === "gzip") {
    compressor = zlib.createGzip({ level: zlib.constants.Z_BEST_SPEED });
  }

  res.writeHead(200, headers);
  const stream = fs.createReadStream(filePath);
  if (compressor) stream.pipe(compressor).pipe(res);
  else stream.pipe(res);
  return true;
}

function gameStateVersionConflict(game, expectedVersion) {
  if (!Number.isInteger(Number(expectedVersion)) || Number(expectedVersion) < 0) {
    return { status: 400, payload: { error: "expectedVersion must be a non-negative integer" } };
  }
  if (Number(expectedVersion) !== Number(game.version || 0)) {
    const currentSituation = provisionalDeclarationRuntime.currentProvisional(game.state || {})
      || provisionalDeclarationRuntime.blockingActivity(game.state || {}, interactionSituationLifecycle.isBlocking)
      || provisionalDeclarationRuntime.activeDestinationCommit(
        provisionalDeclarationRuntime.actionGymState(game.state || {}) || {}
      );
    return {
      status: 409,
      payload: {
        error: "version-conflict",
        expectedVersion: Number(expectedVersion),
        currentVersion: Number(game.version || 0),
        currentSituation: sanitizeSharedGamePayloadForDelivery(currentSituation || null)
      }
    };
  }
  return null;
}

const ACTION_DESTINATION_START_GRACE_MS = 30 * 1000;

function unstartedActionDestinationExpired(commit = {}, nowMs = Date.now()) {
  if (commit.status !== provisionalDeclarationRuntime.DESTINATION_STATES.ACCEPTED || commit.operationId) return false;
  const acceptedMs = Date.parse(commit.acceptedAt || "");
  return Number.isFinite(acceptedMs) && nowMs - acceptedMs > ACTION_DESTINATION_START_GRACE_MS;
}

function orphanedActionDestinationCommit(gymState = {}) {
  const commit = provisionalDeclarationRuntime.activeDestinationCommit(gymState);
  if (!commit) return false;
  if (commit.status === provisionalDeclarationRuntime.DESTINATION_STATES.ACCEPTED && !commit.operationId) {
    return unstartedActionDestinationExpired(commit);
  }
  const operation = (Array.isArray(gymState.actionOperations) ? gymState.actionOperations : [])
    .find((entry) => entry?.id === commit.operationId);
  if (!operation || operation.status !== "resolving") return true;
  const visit = (gymState.playerVisits?.[commit.playerId] || [])
    .find((entry) => entry?.id === operation.visitId);
  return !visit
    || visit.undone
    || visit.cancelled
    || ["undone", "cancelled"].includes(String(visit.status || "").toLowerCase());
}

function actionPhaseSelectionForState(state = {}, series = state.series, gym = state.gym) {
  const key = `${series}-G${Number(gym || 1)}`;
  return state.actionPhaseState?.selections?.[key] || null;
}

function activeActionVisitForOperation(gymState = {}, operation = {}) {
  const visits = gymState.playerVisits?.[operation.playerId] || [];
  const visit = visits.find((entry) => entry?.id === operation.visitId);
  if (!visit || visit.undone || visit.cancelled) return null;
  if (["undone", "cancelled"].includes(String(visit.status || "").toLowerCase())) return null;
  return visit;
}

function incomingActionDestinationMatchesCurrent(currentCommit = {}, currentGymState = {}, incomingGymState = {}) {
  const incomingCommit = incomingGymState.destinationCommit || null;
  const incomingOperations = Array.isArray(incomingGymState.actionOperations) ? incomingGymState.actionOperations : [];
  const operationId = currentCommit.operationId || incomingCommit?.operationId || "";
  const incomingOperation = incomingOperations.find((operation) => operation.id === operationId) || null;
  const matchingOperation = incomingOperation
    && incomingOperation.playerId === currentCommit.playerId
    && incomingOperation.locationId === currentCommit.locationId
    && (!currentCommit.serviceId || incomingOperation.serviceId === currentCommit.serviceId);
  const matchingId = incomingCommit?.id === currentCommit.id;
  const sameStatus = incomingCommit?.status === currentCommit.status;
  const advancesMatchingOperation = [
    provisionalDeclarationRuntime.DESTINATION_STATES.RESOLVING,
    provisionalDeclarationRuntime.DESTINATION_STATES.COMPLETED
  ].includes(incomingCommit?.status)
    && (currentCommit.status === provisionalDeclarationRuntime.DESTINATION_STATES.ACCEPTED
      || currentCommit.status === provisionalDeclarationRuntime.DESTINATION_STATES.RESOLVING)
    && incomingCommit.operationId
    && matchingOperation
    && incomingOperation.status === (incomingCommit.status === provisionalDeclarationRuntime.DESTINATION_STATES.COMPLETED ? "completed" : "resolving");
  if (matchingId && (sameStatus || advancesMatchingOperation)) return true;
  if (incomingCommit) return false;

  const currentOperation = (Array.isArray(currentGymState.actionOperations) ? currentGymState.actionOperations : [])
    .find((operation) => operation.id === currentCommit.operationId) || {};
  if (matchingOperation && incomingOperation.status === "completed") return true;
  if (matchingOperation && !activeActionVisitForOperation(incomingGymState, incomingOperation)) return true;
  if (!incomingOperation && currentOperation.visitId) {
    const incomingVisit = (incomingGymState.playerVisits?.[currentCommit.playerId] || [])
      .find((visit) => visit?.id === currentOperation.visitId);
    return !incomingVisit
      || incomingVisit.undone
      || incomingVisit.cancelled
      || ["undone", "cancelled"].includes(String(incomingVisit.status || "").toLowerCase());
  }
  return false;
}

function authoritativeTimingOverwriteConflict(currentState, incomingState) {
  const currentDeclaration = provisionalDeclarationRuntime.currentProvisional(currentState || {});
  if (currentDeclaration) {
    const incomingDeclaration = (incomingState?.interactionEvents || []).find((entry) => entry?.id === currentDeclaration.id);
    if (!incomingDeclaration
      || incomingDeclaration.payload?.declarationStage !== provisionalDeclarationRuntime.DECLARATION_STAGES.PROVISIONAL
      || Number(incomingDeclaration.payload?.declarationRevision || 0) !== Number(currentDeclaration.payload?.declarationRevision || 0)) {
      return {
        reason: "An authoritative provisional declaration changed after this client loaded the game.",
        currentSituation: currentDeclaration
      };
    }
  }
  const currentBlocking = provisionalDeclarationRuntime.blockingActivity(currentState || {}, interactionSituationLifecycle.isBlocking);
  if (currentBlocking && !currentDeclaration) {
    const incomingBlocking = (incomingState?.interactionEvents || []).find((entry) => entry?.id === currentBlocking.id);
    if (!incomingBlocking) {
      return {
        reason: "An authoritative gameplay situation changed after this client loaded the game.",
        currentSituation: currentBlocking
      };
    }
  }
  const currentGymState = provisionalDeclarationRuntime.actionGymState(currentState || {}) || {};
  const currentCommit = provisionalDeclarationRuntime.activeDestinationCommit(currentGymState);
  if (currentCommit && !orphanedActionDestinationCommit(currentGymState)) {
    const incomingGymState = actionPhaseSelectionForState(incomingState || {}, currentGymState.series, currentGymState.gym) || {};
    if (!incomingActionDestinationMatchesCurrent(currentCommit, currentGymState, incomingGymState)) {
      return {
        reason: "An authoritative Action destination changed after this client loaded the game.",
        currentSituation: provisionalDeclarationRuntime.blockingActivity(currentState || {}, interactionSituationLifecycle.isBlocking)
      };
    }
  }
  return null;
}

function serverTokenDefinitionForItem(item) {
  if (!item || !isPlainObject(item)) return null;
  return tokenEffectContract.inventoryDefinitionFor(item) || tokenEffectContract.definitionFor(
    item.tokenDefinitionId || item.effectId || item.canonicalId || item.name || item.id
  );
}

function serverExactTokenRecord(state, playerId, inventoryRecordId, effectContractId = "") {
  const player = (state.players || []).find((entry) => String(entry.id || "") === String(playerId || ""));
  if(player&&String(inventoryRecordId).startsWith('perk-declaration:')){
    const claim=require('./perk-token-access').claim(state,player.id,inventoryRecordId,effectContractId);
    if(!claim.ok)return claim;
    if(tokenControlEffects.playerHasEmbargo(state,player.id))return {ok:false,reason:'Embargo prevents this activation.'};
    if(tokenControlEffects.tokenEmbargoActive(state))return {ok:false,reason:'Token Embargo prevents this activation.'};
    const use=tokenEffectContract.activationUsabilityFor(claim.definition);
    return use.ok?claim:use;
  }
  const index = (player?.inventory || []).findIndex((entry) => String(entry.id || "") === String(inventoryRecordId || ""));
  if (!player || index < 0) return { ok: false, reason: "The exact owned effect is no longer in this player's inventory." };
  const item = player.inventory[index];
  const definition = serverTokenDefinitionForItem(item);
  if (!definition || definition.id !== String(effectContractId || "")) {
    return { ok: false, reason: "The exact inventory record no longer matches the declared effect." };
  }
  if (definition.consumptionMode === 'consumeOnUse' && tokenControlEffects.tokenEmbargoActive(state)) {
    return { ok: false, reason: 'Token Embargo prevents consumable Token activation until Gym End.' };
  }
  const usability = tokenEffectContract.activationUsabilityFor(definition);
  if (!usability.ok) return { ok: false, reason: usability.reason || "This effect is not runtime-usable." };
  const availability = tokenInventoryRuntime.itemAvailability(item, {
    state, playerId,
    series: state.series || "",
    gym: Number(state.gym || 1),
    phase: provisionalDeclarationRuntime.phaseFor(state),
    seriesOrder: state.seriesOrder || []
  });
  if (!availability.ok) return { ok: false, reason: availability.reason || "This exact effect record is unavailable." };
  return { ok: true, player, item, index, definition };
}

function activeRosterRecords(state, playerId = "") {
  return (state.pokemonRecords || []).filter((pokemon) => (!playerId || pokemon.trainerId === playerId)
    && !["Released", "Removed"].includes(pokemon.status)
    && (pokemon.rosterType || "Active") === "Active"
    && !pokemon.breederStatus?.status
    && !pokemon.dragonDenStatus?.status);
}

function serverDeclarationHasConstructiblePath(state, playerId, definition) {
  if(tokenControlEffects.ceasefireTokenReason(state,definition))return false;
  if (["toxic-curse", "iron-ball-curse", "flame-curse"].includes(definition.id)) return activeRosterRecords(state).some(pokemon => tokenControlEffects.forcedItemCurseTarget(state, pokemon, {
    series: state.series, gym: state.gym, phase: provisionalDeclarationRuntime.phaseFor(state), seriesOrder: state.seriesOrder || []
  }).ok);
  if (definition.id === "unban-token") {
    return tokenControlEffects.activeStatuses(state, {
      series: state.series,
      gym: Number(state.gym || 1),
      phase: provisionalDeclarationRuntime.phaseFor(state),
      seriesOrder: state.seriesOrder || []
    }, (status) => status.type === "ban").length > 0
      || tokenControlEffects.legacyBanChoices(state, { series: state.series, gym: state.gym }).length > 0;
  }
  if (definition.id === "lingering-aroma") {
    return tokenControlEffects.activeExplicitOngoingEffects(state).some((effect) => tokenControlEffects.ongoingEffectBenefitsPlayer(effect, playerId));
  }
  if (Number(definition.minTargets || 0) < 1) return true;
  if (definition.targetScope === "rosterInstance") {
    return activeRosterRecords(state).some((pokemon) => {
      if (tokenControlEffects.ceasefirePokemonReason(state,definition.id,playerId,[pokemon.id])) return false;
      if ((definition.selfOnly || definition.targetControllerRelation === "self") && pokemon.trainerId !== playerId) return false;
      if ((definition.otherPlayerOnly || ["rival", "otherPlayer", "differentController"].includes(definition.targetControllerRelation)) && pokemon.trainerId === playerId) return false;
      return true;
    });
  }
  if (definition.targetScope === "singlePlayer") {
    return (state.players || []).some((player) => {
      if (definition.selfOnly || definition.targetControllerRelation === "self") return player.id === playerId;
      if (definition.otherPlayerOnly || ["rival", "otherPlayer", "differentController"].includes(definition.targetControllerRelation)) return player.id !== playerId;
      return true;
    });
  }
  return true;
}

const serverValidateDeclarationDraft = require("./token-declaration-legality.js").validate;

function serverTokenRollbackSnapshot(state, excludedActivityId = "") {
  return {
    previousPlayers: cloneJson(state.players || []),
    previousPokemonRecords: cloneJson(state.pokemonRecords || []),
    previousLingeringStatuses: cloneJson(state.lingeringStatuses || []),
    previousTokenActivations: cloneJson(state.tokenActivations || []),
    previousTokenConsumptions: cloneJson(state.tokenConsumptions || []),
    previousPlayerNotifications: cloneJson(state.playerNotifications || []),
    previousRandomPokemonSessions: cloneJson(state.randomPokemonSessions || []),
    previousInteractionEvents: cloneJson((state.interactionEvents || []).filter((entry) => entry.id !== excludedActivityId)),
    previousTransactions: cloneJson(state.transactions || []),
    previousGlobalPokemonRules: cloneJson(state.globalPokemonRules || {}),
    previousBanlistHistory: cloneJson(state.banlistHistory || []),
    previousTeambuilder: cloneJson(state.teambuilder || {}),
    previousBattleTeams: cloneJson(state.battleTeams || {}),
    previousPerkSystem: cloneJson(state.perkSystem || {}),
    previousClassStateByPlayerId: cloneJson(state.classStateByPlayerId || {}),
    previousPhaseState: cloneJson(state.phaseState || {}),
    previousEffectAuditRecords: cloneJson(state.effectAuditRecords || []),
    previousEffectOperations: cloneJson(state.effectOperations || []),
    previousCopiedTokenRelationships: cloneJson(state.copiedTokenRelationships || []),
    previousPrivateEffectRecords: cloneJson(state.privateEffectRecords || []),
  };
}

function serverNextEventOrder(state) {
  const values = [
    ...(state.interactionEvents || []), ...(state.tokenConsumptions || []), ...(state.log || [])
  ].map((entry) => Number(entry?.eventOrder || 0));
  return Math.max(0, ...values) + 1;
}

const declarationUpdateBases = new WeakMap();
function recordPainterDecision(game, body, actor, decisionId){
  if(!actor||!game.painterCopyOffers?.some(row=>row.playerId===actor))return;
  require('./class-copy-customization').closeWindow(game,actor,decisionId||('gameplay:'+game.version+':'+String(body.requestId||'')));
}
function writeAuthoritativeTimingMutation(game, body, type, activity = null) {
  const viewer=declarationUpdateBases.get(game)?.viewerId;
  const controlLabels = {
    "class-window-updated": body.command === "free" ? "started a free Class reroll" : "kept the Class",
    "series-starter-rolled": "rolled a Starter",
    "opening-flow-updated": "made a Gym opening choice",
    "gym-modifier-updated": "made a Gym Modifier choice",
    "victory-road-reward-updated": "made a Victory Road choice",
    "momentum-wheel-updated": "made a Momentum choice"
  };
  if (controlLabels[type]) trainerControl.recordDecision(game, viewer, body.playerId, controlLabels[type], nowIso());
  const isSeatDecision=['action-destination-committed','action-destination-completed','provisional-declaration-confirmed','taunt-ditto-confirmed'].includes(type)
    || viewer&&roomAuthority.controlledTrainerIds(game,viewer).includes(body.playerId)&&
       ['victory-road-reward-updated','format-replacement-updated','momentum-wheel-updated','series-starter-rolled'].includes(type)
       && !['initialize','prepare','start','advance'].includes(body.command)&&!String(body.command).startsWith('undo');
  if(isSeatDecision || (type==='series-starter-rolled' && body.hostDecision===true))recordPainterDecision(game,body,activity?.actorPlayerId||body.playerId);

  syncGameActivitiesFromState(game);
  game.version = Number(game.version || 0) + 1;
  game.updatedAt = nowIso();
  writeGame(game);
  broadcast(game.id, {
    type,
    gameId: game.id,
    version: game.version,
    updatedAt: game.updatedAt,
    clientId: body.clientId || "",
    activity: activity ? sanitizeSharedGamePayloadForDelivery(activity) : undefined
  });
  const base = declarationUpdateBases.get(game);
  if (base && game.version === base.version + 1
    && JSON.stringify(roomAuthority.controlledTrainerIds(game, base.viewerId)) === base.controlled) {
    const project = state => {
      let payload = sanitizeSharedGamePayloadForDelivery({ state });
      // Viewer projections run once in sendJson, over these changed records in
      // their original named-field context. Do not project Routes twice.
      return JSON.parse(JSON.stringify(payload, (key, value) => omittedDeliveryKeys.has(key) ? undefined : value)).state || {};
    };
    const stateUpdate = require('./referee-state-update.js').create(base.state, game.state, project,
      { unchanged: gameRecordStore.sameStoredField });
    if (stateUpdate) return { ok: true, gameId: game.id, version: game.version, updatedAt: game.updatedAt,
      stateUpdate: { ...stateUpdate, baseVersion: base.version, version: game.version, gameId: game.id },
      // The activity is already included in the changed records; avoid sending
      // its potentially large rollback payload a second time.
      activityId: activity?.id || '' };
  }
  return sanitizeSharedGamePayloadForDelivery({
    ok: true,
    gameId: game.id,
    version: game.version,
    updatedAt: game.updatedAt,
    activity,
    state: game.state
  });
}

function exactPurge(activity){return activity?.payload?.tokenId==='purge-curse';}
const serverB1OrdinaryTiming = require('./referee-control-timing');

function confirmServerProvisionalDeclaration(game, activity, body) {
  const lineage = activity.payload?.tauntParentId && require("./taunt-runtime.js").lineageReason(game, activity);
  if (lineage) return { ok: false, error: "unverified-taunt-handoff", reason: lineage };
  if (activity.payload?.tauntParentId) {
    const forced = require("./taunt-runtime.js").available(game.state, activity.payload.declaringPlayerId,
      activity.payload.exactInventoryRecordId, { excludeActivityId: activity.id, game });
    if (!forced.ok) return { ok: false, error: "forced-use-no-longer-legal", reason: `${forced.reason} Release this unavailable forced use to resume.` };
  }
  const decision = provisionalDeclarationRuntime.actionDecisionContext(game.state, { actionsPerPlayer: 3 });
  const continuation = activity.payload.interruptedContinuation || {};
  const ordinaryDeclaration = activity.payload.timingContext?.authoritativeOrdinaryControl
    || (activity.payload.effectContractId === "move-deleter" && activity.payload.timingContext?.type === "teamBuilding");
  const ordinary = ordinaryDeclaration ? serverB1OrdinaryTiming(game.state, activity.payload.effectContractId, activity.id, activity.payload.declaringPlayerId, game.serverLockedTeams, activity.payload.exactInventoryRecordId) : null;
  if (ordinaryDeclaration ? (!ordinary?.open || ordinary.context !== activity.payload.timingContext.type
    || ordinary.phase !== activity.phase
    || activity.series !== game.state.series || Number(activity.gym) !== Number(game.state.gym))
    : (decision.phase !== "action" || decision.operation || provisionalDeclarationRuntime.activeDestinationCommit(decision.gymState)
    || decision.currentPlayerId !== continuation.actionPlayerId
    || decision.actionNumber !== Number(continuation.actionNumber || 0))) {
    return { ok: false, error: "stale-timing-context", reason: "The interrupted Action decision no longer matches this declaration." };
  }
  const exact = serverExactTokenRecord(
    game.state,
    activity.payload.declaringPlayerId,
    activity.payload.exactInventoryRecordId,
    activity.payload.effectContractId
  );
  if (!exact.ok) return { ok: false, error: "stale-effect-record", reason: exact.reason };
  if((activity.payload.fundingPerk||'')!==(exact.perk||'')||(exact.perk==='the-move-deleter'&&ordinary?.context!=='teamBuilding'))
    return {ok:false,error:'stale-effect-record',reason:'Reopen this Perk declaration.'};
  if(activity.payload.previewCurse&&(!require('./perk-preview-curse').permission(game.state,exact.player.id,exact.definition,exact.item.id)||
    (exact.perk==='toxic-haze'&&exact.assignment.id!==activity.payload.toxicAssignmentId)))
    return {ok:false,error:'stale-effect-record',reason:'This Preview choice has changed.'};
  const validated = serverValidateDeclarationDraft(game.state, activity, exact.definition, body.draftSelections, game);
  if (!validated.ok) return { ok: false, error: "illegal-declaration", reason: validated.reason };

  const now = nowIso();
  const {dirtyTricks,trashTalk}=validated.draft;
  const rival=require('./class-rival-infamy');
  const declarationTargets=require('./declaration-targets');
  const infamyCost=declarationTargets.payment(game.state,exact.player.id,validated.draft);
  if((dirtyTricks||trashTalk)&&!infamyCost)return {ok:false,error:'illegal-declaration-cost',reason:'The Rival ability or required Infamy is unavailable.'};
  const declarationTargetPlayerIds = [...new Set([
    exact.definition.targetType === "player" ? validated.targetPlayer?.id : "",
    ...(validated.draft.targetPlayerIds || [])
  ].filter(Boolean))];
  const sage = require('./class-sage');
  const sabotageTargets = sage.token(game.state,exact.player.id,exact.definition.id,validated);
  let rollbackSnapshot = serverTokenRollbackSnapshot(game.state, activity.id);
  const aromaCosts = tokenControlEffects.applyLingeringAromaTargetingCosts(game.state, {
    declaringPlayerId: exact.player.id,
    targetPlayerIds: declarationTargetPlayerIds,
    sourceEffectId: activity.id
  }, { series: game.state.series, gym: Number(game.state.gym || 1), phase: provisionalDeclarationRuntime.phaseFor(game.state), now });
  if (["blocked", "systemFailure"].includes(aromaCosts.result)) {
    return { ok: false, error: "illegal-declaration-cost", reason: aromaCosts.reason };
  }
  let paydayPayment;
  try {
    const payday = require("./payday-costs.js");
    paydayPayment = payday.commit(game, {
      affectedPlayerIds: payday.tokenTargets(game.state, exact.definition.id, {
        ...validated.draft, targetPlayerId: validated.targetPlayer?.id, targetPokemonId: validated.targetPokemon?.id
      }),
      paymentId: `payday:${activity.id}${activity.payload.tauntParentId ? `:${Number(activity.payload.tauntAttempt || 0)}` : ""}`, sourceEffectId: activity.id, payerId: exact.player.id
    }, now);
  } catch (error) {
    return { ok: false, error: "illegal-declaration-cost", reason: error.message };
  }
  if (Object.hasOwn(require('./referee-resolution-command.js').supportedRoots, exact.definition.id)) {
    rollbackSnapshot = require('./declaration-rollback.js').archiveHistory(game, rollbackSnapshot);
  }
  const sagePayment = sage.commit(game.state,exact.player.id,activity.id,sabotageTargets,body.sanctuaryIds,now);
  if(sagePayment.error)return {ok:false,...sagePayment,reason:sagePayment.error};
  if(infamyCost)rival.commit(game.state,infamyCost);
  const consumedToken = exact.perk?require('./perk-token-access').receipt(game.state,exact,activity.id):exact.player.inventory.splice(exact.index, 1)[0];
  const consumption = {
    id: `token-consumption-${randomUUID()}`,
    playerId: exact.player.id,
    tokenId: consumedToken.id || "",
    tokenDefinitionId: exact.definition.id,
    tokenName: consumedToken.name || exact.definition.name,
    quantity: 1,
    consumedAt: now,
    linkedEventId: activity.id,
    linkedResponseId: "",
    promptId: `event:${activity.id}`,
    consumptionMode: exact.definition.consumptionMode || "refundIfCanceled",
    status: "consumed",
    refundStatus: "not-refunded",
    refundedAt: "", refundReason: "", restoredTokenId: "", restoredByResponseId: "", restoredAt: "",
    source: "provisional-declaration-confirmation",
    ...(exact.perk?{isVirtualActivation:true,fundingPerk:exact.perk,perkSeries:game.state.series,perkGym:Number(game.state.gym)}:{}),
    inventoryItem: cloneJson(consumedToken),
    eventOrder: serverNextEventOrder(game.state)
  };
  game.state.tokenConsumptions ||= [];
  game.state.tokenConsumptions.unshift(consumption);

  const draft = validated.draft;
  const targetPokemon = validated.targetPokemon;
  const targetPlayer = validated.targetPlayer;
  const targetText = exact.definition.id === "incinerate"
    ? `${draft.resourceSelections.length} selected rival record${draft.resourceSelections.length === 1 ? "" : "s"}`
    : targetPokemon?.name || draft.targetText || targetPlayer?.name || "";
  const shape=dirtyTricks&&declarationTargets.token(exact.definition.id,draft.choiceKind)?.shape;
  const speciesChoice=shape==='rosterSpecies';
  const rosterPair=shape==='pokemon';
  const trainerPair=shape==='trainer';
  const targetLabel = trainerPair ? draft.targetPlayerIds.map(id=>game.state.players.find(p=>p.id===id).name).join(" and ") : draft.additionalSpecies ? [targetText,draft.additionalSpecies].join(" and ") : rosterPair || speciesChoice || exact.definition.id === "surging-strikes" || draft.choiceKind === "spider-web"
    ? draft.targetPokemonIds.map(id => { const pokemon = game.state.pokemonRecords.find(record => record.id === id); const owner = game.state.players.find(player => player.id === pokemon.trainerId); return `${owner.name}’s ${pokemon.name}`; }).join(" and ")
    : targetPokemon && targetPlayer
    ? `${targetPlayer.name}'s ${targetPokemon.name}`
    : targetText || targetPlayer?.name || "the table";
  Object.assign(activity, {
    type: exact.definition.timingCategory === "curse" ? "curseToken" : "controlToken",
    title: `${exact.player.name} used ${exact.perk==='toxic-haze'?'Toxic Haze':exact.definition.name}${targetLabel ? ` on ${targetLabel}` : ""}.`,
    message: `${exact.player.name} used ${exact.perk==='toxic-haze'?'Toxic Haze':exact.definition.name}${targetLabel ? ` targeting ${targetLabel}` : ""}.`,
    targetPlayerId: targetPlayer?.id || "",
    sourceType: "token-use",
    sourceId: exact.definition.id,
    responseTypes: ["immunity"],
    eligiblePlayerIds: (game.state.players || []).map((player) => player.id).filter(Boolean),
    updatedAt: now
  });
  const speciesId = String(targetPokemon?.name || draft.targetText || "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  activity.payload = {
    ...activity.payload,
    declarationStage: provisionalDeclarationRuntime.DECLARATION_STAGES.CONFIRMED,
    confirmationState: provisionalDeclarationRuntime.DECLARATION_STAGES.CONFIRMED,
    consumptionState: provisionalDeclarationRuntime.CONSUMPTION_STATES.CONSUMED,
    mutationState: provisionalDeclarationRuntime.MUTATION_STATES.NOT_STARTED,
    declarationRevision: Math.max(1, Number(activity.payload.declarationRevision || 1)) + 1,
    confirmedAt: now,
    directedNegativeEffect: require('./perk-runtime').directsNegativeEffect(game.state,exact.definition.id,exact.player.id,{...draft,targetPlayerId:targetPlayer?.id}),
    ...(dirtyTricks?{dirtyTricks:true}:{}),
    ...(trainerPair||rosterPair?{targetPlayerIds:[...draft.targetPlayerIds]}:{}),
    ...(draft.additionalSpecies?{selectedSpeciesNames:[targetText,draft.additionalSpecies]}:{}),
    ...(speciesChoice?{selectedSpeciesNames:draft.targetPokemonIds.map(id=>{
      const record=game.state.pokemonRecords.find(p=>p.id===id);
      return record.name||record.currentSpecies;
    })}:{}),
    ...(trashTalk?{trashTalk:true}:{}),
    draftSelections: draft,
    tokenId: exact.definition.id,
    tokenName: exact.perk==='toxic-haze'?'Toxic Haze':draft.choiceKind === "spider-web" ? "Spider Web" : exact.definition.name,
    ...(validated.spiderWebClassInstanceId?{spiderWebClassInstanceId:validated.spiderWebClassInstanceId}:{}),
    tokenTimingCategory: exact.definition.timingCategory,
    livePromptType: exact.definition.timingCategory === "curse" ? "curseToken" : "controlToken",
    targetText,
    targetPlayerId: targetPlayer?.id || "",
    targetPlayerName: targetPlayer?.name || "",
    targetPokemonIds: cloneJson(draft.targetPokemonIds),
    targetPokemonId: targetPokemon?.id || "",
    targetPokemonName: targetPokemon?.name || "",
    targetType: exact.definition.targetType,
    targetScope: exact.definition.targetScope,
    selectedTargetType: exact.definition.selectedTargetType || exact.definition.targetType,
    applicationScope: exact.definition.applicationScope || "manual",
    affectedEntityType: exact.definition.affectedEntityType || exact.definition.targetType,
    selectedRosterInstanceId: targetPokemon?.id || "",
    selectedSpeciesId: speciesId,
    speciesId,
    selectedRosterInstanceIds: draft.choiceKind === "spider-web" ? cloneJson(draft.targetPokemonIds) : [targetPokemon?.id].filter(Boolean),
    affectedRosterInstanceIds: [targetPokemon?.id].filter(Boolean),
    excludedRosterInstanceIds: [],
    resourceSelections: cloneJson(draft.resourceSelections),
    resourceDefinitionId: draft.resourceDefinitionId,
    resourceName: exact.definition.id === "move-deleter" ? draft.targetText : "",
    choiceKind: draft.choiceKind,
    inventoryRecordId: draft.inventoryRecordId,
    moveName: draft.moveName,
    ...(dirtyTricks&&exact.definition.id==='knock-off-curse'?{secondGuess:draft.secondGuess}:{}),
    selectedRosterInstanceIds: draft.targetPokemonIds.length ? cloneJson(draft.targetPokemonIds) : [targetPokemon?.id].filter(Boolean),
    lingeringAromaDeclarationCostOperationId: aromaCosts.operation?.id || "",
    notes: draft.notes,
    effectApplication: exact.definition.resolverMode,
    resolutionMode: exact.definition.resolverMode,
    consumptionMode: exact.definition.consumptionMode,
    responsesAllowed: exact.definition.opensResponseWindow !== false,
    transactionsAllowed: exact.definition.transactionsAllowed !== false,
    tokenConsumptionIds: [consumption.id],
    consumptionRecordId: consumption.id,
    consumedTokenId: consumedToken.id || "",
    tokenDeclarationUndo: rollbackSnapshot,
    paydayPaymentId: paydayPayment?.id || "",
    sourceEffectId: activity.id,
    effectContractVersion: tokenEffectContract.schemaVersion
  };
  if (exact.definition.id === "revenge") require('./revenge-authority').bind(game,activity);
  if (exact.definition.id === "surging-strikes") require("./surging-strikes-runtime.js").bind(game, activity);
  if (exact.definition.id === "wicked-blow") require("./wicked-blow-runtime.js").bind(game, activity);
  activity.promptPriority = {};
  activity.promptResolutions = {};
  if (Object.hasOwn(require("./referee-resolution-command.js").supportedRoots, exact.definition.id)) {
    activity.payload.serverRefereeOwned = true;
    delete activity.payload.overextension;
    require('./perk-overextension').confirm(game.state,activity);
    const toxicHaze=exact.perk==='toxic-haze'?require('./perk-preview-curse').spend(game.state,exact):null;
    (game.refereeDeclarationReceipts ||= {})[activity.id] = { ...(toxicHaze?{toxicHaze}:{}),identity: JSON.stringify([activity.id, consumption.id, exact.player.id]), ...(sabotageTargets?{sabotageGym:require('./class-sage-sabotage').key(game.state)}:{}), ...(infamyCost?{infamyCost}:{}), ...(sagePayment.rows?{sageRows:sagePayment.rows}:{}) };
  }
  activity.situation = {
    ...(activity.situation || {}),
    status: "awaitingResponse",
    whatHappened: activity.title,
    actingPlayerId: "",
    requiredAction: "Respond or choose No Response.",
    blockingReason: `${exact.definition.name} must finish resolving before the interrupted Action continues.`,
    tokenConsumed: !exact.perk,
    mutationState: provisionalDeclarationRuntime.MUTATION_STATES.NOT_STARTED,
    mutationsStarted: false,
    mutationsCompleted: false,
    updatedAt: now
  };
  if (activity.payload.serverRefereeOwned) {
    const priority = require("./referee-priority.js");
    const current = priority.ensureInteractionPromptPriority(activity, priority.currentInteractionPromptStep(activity), game.state);
    interactionSituationLifecycle.syncActivity(activity, {
      status: current.currentPriorityPlayerId ? "awaitingResponse" : "pending", actingPlayerId: current.currentPriorityPlayerId || "",
      requiredAction: current.currentPriorityPlayerId ? "Respond or choose No Response." : "Resolve the current prompt.",
      blockingReason: `The ${exact.definition.name} situation must finish before gameplay advances.`,
      resumesAfter: activity.payload.resumesAfter || `Return to ${activity.phase || "action"}.`
    }, { now });
  }
  game.state.liveTable = { ...(game.state.liveTable || {}), currentPendingEventId: activity.id };
  game.state.effectAuditRecords ||= [];
  const declarationAudit = {
    id: `effect-audit-${randomUUID()}`,
    effectId: activity.id,
    tokenDefinitionId: exact.definition.id,
    tokenId: consumedToken.id || "",
    tokenName: exact.definition.name,
    stage: "declaration",
    userPlayerId: exact.player.id,
    originalOwnerPlayerId: exact.player.id,
    timestamp: now,
    series: game.state.series,
    gym: Number(game.state.gym || 1),
    phase: exact.perk?activity.phase:"action",
    timingWindow: [exact.perk?activity.payload.timingContext.type:"actionOpen"],
    targets: { playerId: targetPlayer?.id || "", pokemonId: targetPokemon?.id || "", text: targetLabel },
    ...(exact.perk?{perkId:exact.perk}:{}),
    tokenConsumed: !exact.perk,
    resolverMode: exact.definition.resolverMode,
    resolutionResult: "pending",
    stateMutations: [],
    undoStatus: "available"
  };
  game.state.effectAuditRecords.unshift(declarationAudit);
  activity.payload.declarationAuditId = declarationAudit.id;
  require('./class-sage-sabotage').declare(game,activity,exact.definition,[...(sabotageTargets?.owners||[]),...declarationTargetPlayerIds]);
  game.state.log ||= [];
  game.state.log.unshift({
    id: `log-${randomUUID()}`,
    action: "token",
    category: "tokens",
    player: exact.player.name,
    item: `${exact.player.name} used ${exact.definition.name}${exact.perk?' through '+(require('./perk-token-access').names[exact.perk]||'Toxic Haze'):''}.`+(sagePayment.summary?' · '+sagePayment.summary:''),
    title: `${exact.definition.timingCategory === "curse" ? "Curse" : "Control Token"} window opened`,
    summary: `${activity.title}\nThe interrupted Action remains paused until this effect resolves.`,
    type: "interaction-created",
    categories: ["tokens", "interaction"],
    tags: ["timing-window", "token", exact.definition.timingCategory, exact.definition.name],
    playerIds: [exact.player.id, targetPlayer?.id].filter(Boolean),
    tokenNames: [exact.definition.name],
    linkedEventId: activity.id,
    eventOrder: serverNextEventOrder(game.state),
    timestamp: now
  });
  return { ok: true, activity, consumption };
}

const handleCommunity = require("./community.js").createCommunity({
  dataDir: DATA_DIR,
  readBody,
  writeJson: writeJsonFile,
  authenticate: requestAuthenticatedUser,
  listAccounts: () => readUsers().users,
  sendJson,
  sendError
});

const trainerCoinCatalog = require('./trainer-coin-catalog');
// Hosted beta testers can try every portrait without writing career unlocks.
const selectableTrainerCoins = [...trainerCoinCatalog.famousCoins, ...trainerCoinCatalog.classCoins]
  .map(coin => hostedBeta ? { ...coin, target: 0 } : coin);
const selectableTrainerCoinsById = new Map(selectableTrainerCoins.map(coin => [coin.id, coin]));
const equippedCoinProgress = new Map();

function accountTrainerCoinProgress(user) {
  const coins = require('./trainer-coin-account');
  const testAccounts = require('./test-account-identity');
  ensureDataDirs();
  function* accountGames() {
    for (const name of fs.readdirSync(GAMES_DIR)) {
      if (!name.endsWith('.json') || gameShellContract.isIsolatedGameRecord({}, name.slice(0, -5))) continue;
      const game = gameRecordStore.read(path.join(GAMES_DIR, name), { lazy: true });
      if (testAccounts.isGeneratedTestAccount(game, user.id, [user])) continue;
      if (coins.couldContribute(game, user.id)) yield game;
    }
  }
  return coins.collectionProgress(accountGames(), user.id);
}

function equippedCoin(user, progress) {
  const coin = selectableTrainerCoinsById.get(user?.trainerCoinId);
  if (!coin || (coin.target && trainerCoinCatalog.progressFor(coin, progress) < coin.target)) return null;
  return coin;
}

function trainerPortraitProjection(game, users) {
  const owners = new Set((game.state?.players || []).map(player => roomAuthority.trainerOwnerId(game, player.id)).filter(Boolean));
  const portraits = Object.create(null);
  for (const user of users) {
    if (!owners.has(user.id) || !user.trainerCoinId) continue;
    const coin = selectableTrainerCoinsById.get(user.trainerCoinId);
    if (!coin) continue;
    if (coin.target && !equippedCoinProgress.has(user.id)) {
      try {
        equippedCoinProgress.set(user.id, accountTrainerCoinProgress(user));
      } catch {
        // A career save that cannot be read must not prevent opening this room.
        continue;
      }
    }
    const effective = equippedCoin(user, equippedCoinProgress.get(user.id));
    if (effective) portraits[user.id] = effective.imagePath;
  }
  return portraits;
}

// Keep the same post-inverse checks for single undo and each step of a host rewind.
function checkedUndoStep(game, user, body, now) {
  const result = require("./undo-commands.js").execute(game, user.id, body, now);
  if (!result.ok) return result;
  const decisions=game.undoFoundation?.decisions||[];
  const rootDecision=decisions.find(row=>row.id===body.decisionId);
  const cornerSteps=body.command==='undo-action'&&rootDecision?.type==='undoGameCornerVisit'?
    decisions.filter(row=>row.sessionId===rootDecision.visitId&&row.status==='available'):[];
  const undoDecision=body.command==='undo'?rootDecision:cornerSteps.findLast(row=>row.type==='undoModifierRoulette');
  const openingConflict = require('./gym-opening-commands').snapshotConflict(game, result.game.state,undoDecision);
  if (openingConflict) return { ok: false, status: 409, error: openingConflict };
  const boundaryDecision = undoDecision?.type==='undoRefereeBoundary' ? undoDecision : null;
  const gymEndModifierUndo = require('./modifier-gym-end').expiries(boundaryDecision);
  const modifierConflict = require('./modifier-resource-grant-commands').snapshotConflict(game, result.game.state,
    {allowActionVisitUndo:true,allowBountyUndo:true,gymEndModifierUndo,undoDecision});
  if (modifierConflict) return { ok: false, status: 409, error: modifierConflict };
  const reversedFacilityLedger=cornerSteps.length?cornerSteps.flatMap(row=>row.payment||row.ledger||[]):
    undoDecision?.type==='undoModifierRoulette'?undoDecision.payment:undoDecision?.ledger;
  const facilityConflict = require('./modifier-facilities').snapshotConflict(game, result.game.state,reversedFacilityLedger);
  if (facilityConflict) return { ok: false, status: 409, error: facilityConflict };
  const eventEngineConflict = require('./event-engine-commands').snapshotConflict(game, result.game.state);
  if (eventEngineConflict) return { ok: false, status: 409, error: eventEngineConflict };
  const flowConflict = require('./opening-flow-commands').snapshotConflict(game, result.game.state,{trustedUndo:body.command==='undo'});
  if (flowConflict) return { ok: false, status: 409, error: flowConflict };
  const classUndoDecision=(game.undoFoundation?.decisions||[]).find(d=>d.id===body.decisionId&&d.type==='undoRebrandDecision');
  // Compare with the verified reversal, including its cancelled unspent entitlements.
  const paymentBase = undoDecision?.type === "undoGymPayment"
    ? { ...game, gymPayments: result.game.gymPayments, victoryRoad: result.game.victoryRoad } : game;
  const rewardConflict = victoryRoadLedger.snapshotConflict(paymentBase, result.game.state, {allowInsuranceUsageUndo:true,allowGuardianUsageUndo:true,
    refereeUndo:!result.duplicate && ["undo","undo-referee-use"].includes(body.command) && rootDecision?.type==="undoRefereeResolution" ? rootDecision : null,
    gymEndModifierUndo,undoDecision,
    classlessUndoPlayerIds:boundaryDecision?.resumedClassChoices?.playerIds,
    classDecisionUndoPlayerId:classUndoDecision?.playerId,
    restrictionOrderUndoIds:(game.undoFoundation?.decisions||[]).find(d=>d.id===body.decisionId)?.restrictionOrderUndoIds||[]})
    || require('./post-payout-boundary').snapshotConflict(game, result.game.state,{undoDecision,
      allowClassDecisionUndo:rootDecision?.type==='undoRebrandDecision'||['rebrand','class-shuffle'].includes(rootDecision?.hostileReward?.before?.sliceId)});
  if (rewardConflict) return { ok: false, status: 409, error: rewardConflict };
  const paymentConflict = require('./gym-payment-commands').snapshotConflict(paymentBase,result.game.state,{allowLegacyUndo:true,undoDecision});
  if (paymentConflict) return { ok: false, status: 409, error: paymentConflict };
  if (!result.duplicate) {
    if (body.command === "undo") require("./host-controls.js").recordReversal(result.game, user, body.decisionId, result.game.updatedAt);
    syncGameActivitiesFromState(result.game);
  }
  return result;
}

async function handleApi(req, res, url) {
  if ((req.method === 'GET' && ['/api/trainer-coins/progress', '/api/trainer-coins'].includes(url.pathname)) ||
      (req.method === 'PUT' && url.pathname === '/api/trainer-coins/equipped')) {
    const user = requestAuthenticatedUser(req);
    if (!user) return sendError(res, 401, 'Sign in to see your trainer coin progress.');
    if (req.playtest) return sendError(res, 403, 'Playtest games do not contribute to trainer coin progress.');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Cookie');
    if (req.method === 'GET') {
      const progress = accountTrainerCoinProgress(user);
      if (url.pathname.endsWith('/progress')) return sendJson(res, 200, progress);
      return sendJson(res, 200, {
        progress, equippedId: equippedCoin(user, progress)?.id || '',
        coins: selectableTrainerCoins
      });
    }
    const body = await readBody(req);
    if (!isPlainObject(body) || Object.keys(body).length !== 1 || typeof body.coinId !== 'string') {
      return sendError(res, 400, 'Choose a trainer coin.');
    }
    const coin = selectableTrainerCoinsById.get(body.coinId);
    if (body.coinId && !coin) return sendError(res, 400, 'Choose a coin from the collection.');
    if (coin?.target) {
      const progress = accountTrainerCoinProgress(user);
      equippedCoinProgress.set(user.id, progress);
      if (trainerCoinCatalog.progressFor(coin, progress) < coin.target) return sendError(res, 409, 'This coin is still locked.');
    }
    const payload = readUsers();
    const account = payload.users.find(entry => entry.id === user.id);
    if (!account) return sendError(res, 401, 'Sign in to equip a trainer coin.');
    if (account.trainerCoinId !== body.coinId) {
      account.trainerCoinId = body.coinId;
      writeUsers(payload);
    }
    return sendJson(res, 200, { equippedId: body.coinId, imagePath: coin?.imagePath || '' });
  }
  if (req.method==='GET' && url.pathname==='/api/gym-modifier-guide') {
    return sendJson(res,200,require('./modifier-catalog.json').entries.map(({id,name,displayEffect,tags})=>({id,name,displayEffect,tag:tags?.[0]})));
  }
  const exportRoom = url.pathname.match(/^\/api\/game-archives\/([a-z0-9_-]+)$/);
  if ((req.method === 'GET' && exportRoom) || (req.method === 'POST' && url.pathname === '/api/game-archives')) {
    return require('./campaign-archive').handle(req, res, exportRoom?.[1], {
      dir: DATA_DIR, store: gameRecordStore, gamePath, readUsers, writeUsers,
      authenticate: requestAuthenticatedUser, sendJson, sendError
    });
  }
  const deliveryGame = url.pathname.match(/^\/api\/games\/([^/]+)(?:\/|$)/);
  if (deliveryGame) res.playerDraftContext = { gameId: safeGameId(deliveryGame[1]), req };
  if (req.method === "OPTIONS") return sendJson(res, 204, {});
  if (hostedBeta && (deliveryGame || url.pathname === '/api/games')) {
    if (!requestAuthenticatedUser(req)) return sendError(res, 401, 'Sign in to enter the beta league.');
    if (deliveryGame && !fs.existsSync(gamePath(safeGameId(deliveryGame[1])))) return sendError(res, 404, 'Game not found.');
    if (deliveryGame && /\/(?:test-members|development-reset)$/.test(url.pathname)) return sendError(res, 403, 'Development tools are disabled in the hosted beta.');
    if (deliveryGame && !['GET', 'HEAD'].includes(req.method) && !roomAuthority.linked(readGame(safeGameId(deliveryGame[1])))) return sendError(res, 403, 'Unlinked local games are read-only in the hosted beta.');
  }
  if (req.playtest && (deliveryGame || url.pathname === "/api/games")) {
    if (!requestAuthenticatedUser(req)) return sendError(res, 401, "Sign in to enter the playtest league.");
    if (deliveryGame && !fs.existsSync(gamePath(safeGameId(deliveryGame[1])))) return sendError(res, 404, "Game not found.");
    if (req.method === "POST" && url.pathname === "/api/games" && !req.playtest.isHost) {
      return sendError(res, 403, "The playtest host creates the league.");
    }
  }
  if (deliveryGame && req.method==="POST" && url.pathname==='/api/games/'+deliveryGame[1]+'/battle-replay') {
    const gameId=safeGameId(deliveryGame[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res,404,'Game not found.');
    const game=readGame(gameId),user=requestAuthenticatedUser(req);
    if (roomAuthority.linked(game) && (!user || !(game.members||[]).some(m=>m.userId===user.id)))
      return sendError(res,403,'Join this game before importing replays.');
    const body=await readBody(req);
    try {
      const log=await require('./battle-replay-server').download(body.url);
      res.setHeader('Cache-Control','no-store');
      return sendJson(res,200,{log});
    } catch(error) { return sendError(res,400,error.message+' You can paste the log directly.'); }
  }
  const playerViewMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/player-view$/);
  if (playerViewMatch && req.method === "GET") {
    const gameId = safeGameId(playerViewMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    // Identity is derived afresh from the session, never a requested player/host flag.
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "Cookie");
    return sendJson(res, 200, playerDelivery.project(readGame(gameId), requestAuthenticatedUser(req)?.id || ""));
  }
  if (!["GET", "HEAD"].includes(req.method) && req.headers.origin) {
    const expectedOrigin = hostedBeta?.origin || req.playtest?.origin || `${req.socket.encrypted ? "https" : "http"}://${req.headers.host}`;
    if (req.headers.origin !== expectedOrigin) return sendError(res, 403, "Cross-origin account and game changes are not allowed.");
  }
  if (url.pathname.startsWith("/api/community/")) return handleCommunity(req, res, url);
  if (deliveryGame && req.method === "POST" && url.pathname === deliveryGame[0] + "trainer-control") {
    const gameId = safeGameId(deliveryGame[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    const game = gameRecordStore.read(gamePath(gameId), { lazy: true });
    const user = requestAuthenticatedUser(req);
    const result = trainerControl.change(game, user, isPlainObject(body) ? body : {}, nowIso());
    if (result.error) return sendError(res, result.status, result.error);
    if (result.changed) {
      gameRecordStore.write(gamePath(gameId), game);
      gameSummaryCache.delete(gameId);
      broadcast(gameId, { type: "state-updated", gameId, version: game.version, clientId: body.clientId });
      broadcast(gameId, { type: "host-log-updated", gameId });
    }
    return sendJson(res, 200, { version: game.version, control: trainerControl.view(game, user.id), duplicate: Boolean(result.duplicate) });
  }
  if (deliveryGame && !["GET", "HEAD"].includes(req.method)) {
    const gameId = safeGameId(deliveryGame[1]);
    if (fs.existsSync(gamePath(gameId))) {
      const route = url.pathname.slice(('/api/games/' + deliveryGame[1]).length).replace(/^\//, '');
      const classGame=readGame(gameId),classGuard=require("./rebrand-save-guard.js");
      if (req.method==='POST' && require('./class-sailor-island').blocksAction(classGame,route)) {
        return requestAuthenticatedUser(req) ? sendError(res,409,'Finish the Treasure Island choice first.') : sendError(res,401,'Sign in before changing this game.');
      }
      if (req.method === 'POST' && (route === 'host-controls' ||
        (['opening-flow','victory-road','presence-choice','player-teams','roster','vulture-choice'].includes(route) && classGuard.pending(classGame)))) req.classAcquisitionBody=await readBody(req);
      const conflict = classGuard.writeConflict(classGame, route, req.method, req.classAcquisitionBody);
      if (conflict) return sendError(res, requestAuthenticatedUser(req) ? 409 : 401,
        requestAuthenticatedUser(req) ? conflict : "Sign in before changing this game.");
    }
  }
  if (url.pathname === "/api/health" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, service: "rival-saga", now: nowIso() });
  }
  if (url.pathname === "/api/site" && req.method === "GET") {
    const gameIndex = listGames();
    return sendJson(res, 200, {
      users: readUsers().users.map(publicUser),
      currentUser: requestAuthenticatedUser(req) ? publicUser(requestAuthenticatedUser(req)) : null,
      games: gameIndex.games,
      gameIndex: {
        authoritativeCount: gameIndex.authoritativeCount,
        normalizedCount: gameIndex.games.length,
        rejected: gameIndex.rejected,
        excluded: gameIndex.excluded
      },
      rulesetPatches: readRulesetPatches().patches
    });
  }
  if (url.pathname === "/api/users" && req.method === "GET") {
    return sendJson(res, 200, { users: readUsers().users.map(publicUser) });
  }
  if (url.pathname === "/api/users/login" && req.method === "POST") {
    const body = await readBody(req);
    const loginId = normalizeLoginId(body.loginId || body.id);
    const usersPayload = readUsers();
    const user = usersPayload.users.find((entry) => entry.id === loginId);
    if (!user || !verifyPassword(user, body.password)) return sendError(res, 401, "Invalid login ID or password.");
    if (user.passwordAlgorithm !== "scrypt") {
      Object.assign(user, hashPassword(body.password));
      writeUsers(usersPayload);
    }
    setLoginSession(req, res, user);
    return sendJson(res, 200, { user: publicUser(user) });
  }
  if (url.pathname === "/api/users/session" && req.method === "GET") {
    const user = requestAuthenticatedUser(req);
    return sendJson(res, 200, { user: user ? publicUser(user) : null });
  }
  if (url.pathname === "/api/users/logout" && req.method === "POST") {
    const payload = readJsonFile(LOGIN_SESSIONS_FILE, { sessions: [] });
    const hash = loginSessionHash(requestLoginToken(req));
    payload.sessions = (payload.sessions || []).filter((entry) => entry.tokenHash !== hash && Number(entry.expiresAt) > Date.now());
    writeJsonFile(LOGIN_SESSIONS_FILE, payload);
    res.setHeader("set-cookie", `rival_saga_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${hostedBeta || req.playtest || req.socket.encrypted ? "; Secure" : ""}`);
    return sendJson(res, 200, { ok: true });
  }
  if (url.pathname === "/api/users" && req.method === "POST") {
    const body = await readBody(req);
    const usersPayload = readUsers();
    const existingId = normalizeLoginId(body.loginId || body.id || body.displayName || body.name);
    const existingIndex = usersPayload.users.findIndex((entry) => entry.id === existingId);
    const authenticated = requestAuthenticatedUser(req);
    if (hostedBeta && (existingIndex < 0 || body.password) && String(body.password || '').length < 10) return sendError(res, 400, 'Use an account password of at least 10 characters.');
    if (body.createOnly && existingIndex >= 0) return sendError(res, 409, "An account with that login ID already exists.");
    if (existingIndex >= 0 && authenticated?.id !== existingId) return sendError(res, 403, "Log in to this account before changing it.");
    if (existingIndex >= 0 && String(body.password || "").trim()
      && !verifyPassword(usersPayload.users[existingIndex], body.currentPassword)) {
      return sendError(res, 403, "Your current password is required to change your password.");
    }
    if (existingIndex < 0 && !String(body.password || "").trim()) return sendError(res, 400, "Password is required for a new account.");
    if (body.createOnly && !String(body.password || "").trim()) return sendError(res, 400, "Password is required.");
    const passwordFields = String(body.password || "").trim()
      ? hashPassword(body.password)
      : existingIndex >= 0 ? {
        passwordSalt: usersPayload.users[existingIndex].passwordSalt || "",
        passwordHash: usersPayload.users[existingIndex].passwordHash || "",
        passwordAlgorithm: usersPayload.users[existingIndex].passwordAlgorithm || "sha256"
      } : {};
    const user = normalizeUser({
      id: existingId,
      loginId: existingId,
      displayName: body.displayName || body.name || "Guest Player",
      role: usersPayload.users[existingIndex]?.role || "player",
      trainerCoinId: usersPayload.users[existingIndex]?.trainerCoinId || '',
      ...passwordFields
    });
    if (existingIndex >= 0) {
      usersPayload.users[existingIndex] = {
        ...usersPayload.users[existingIndex],
        ...user,
        createdAt: usersPayload.users[existingIndex].createdAt,
        updatedAt: nowIso()
      };
    } else {
      usersPayload.users.push(user);
    }
    writeUsers(usersPayload);
    if (existingIndex >= 0 && String(body.password || "").trim()) revokeUserSessions(user.id);
    if ((existingIndex < 0 || String(body.password || "").trim()) && user.passwordHash) setLoginSession(req, res, user);
    return sendJson(res, existingIndex >= 0 ? 200 : 201, { user: publicUser(usersPayload.users.find((entry) => entry.id === user.id)) });
  }
  if (url.pathname === "/api/ruleset-patches" && req.method === "GET") {
    return sendJson(res, 200, { patches: readRulesetPatches().patches });
  }
  if (url.pathname === "/api/ruleset-patches" && req.method === "POST") {
    const body = await readBody(req);
    if (!userHasAnyAdminAccess(requestAuthenticatedUser(req)?.id)) return sendError(res, 403, "Admin access is required to create ruleset patches.");
    const patchesPayload = readRulesetPatches();
    const patch = normalizeRulesetPatch(body);
    const existingIndex = patchesPayload.patches.findIndex((entry) => entry.id === patch.id);
    if (existingIndex >= 0) patchesPayload.patches[existingIndex] = { ...patch, createdAt: patchesPayload.patches[existingIndex].createdAt };
    else patchesPayload.patches.unshift(patch);
    writeRulesetPatches(patchesPayload);
    return sendJson(res, existingIndex >= 0 ? 200 : 201, { patch });
  }
  if (url.pathname === "/api/games" && req.method === "GET") {
    const gameIndex = listGames();
    return sendJson(res, 200, { games: gameIndex.games, gameIndex });
  }
  if (url.pathname === "/api/games" && req.method === "POST") {
    const body = await readBody(req);
    const creator = requestAuthenticatedUser(req);
    if (body.members?.length && !creator) return sendError(res, 401, "Log in before creating a game with account memberships.");
    const id = safeGameId(body.id || body.name || randomUUID().slice(0, 8));
    const existing = fs.existsSync(gamePath(id));
    if (existing) return sendError(res, 409, "A game with that id already exists.");
    const game = defaultGameRecord(id, body.name || "Rival Saga Table");
    game.description = body.description || "";
    game.status = body.status || "lobby";
    game.maxPlayers = Math.max(2, Math.min(12, Number(body.maxPlayers || 5)));
    game.rulesetVersion = body.rulesetVersion || game.rulesetVersion;
    game.actionPhaseVersion = normalizeActionPhaseVersion(body.actionPhaseVersion || game.actionPhaseVersion);
    game.members = Array.isArray(body.members) ? body.members.map((member) => typeof member === "string" ? { userId: safeUserId(member), role: "player" } : {
      userId: safeUserId(member.userId || member.id),
      role: member.role || "player"
    }).filter((member) => member.userId) : [];
    if (creator) {
      game.members = [{ userId: creator.id, role: "owner" }, ...game.members.filter((member) => member.userId !== creator.id).map((member) => ({ ...member, role: "player" }))];
      if (body.readyHost === true) roomAuthority.setParticipation(game, creator.id, "player");
    }
    writeGame(game);
    game.members.forEach((member) => addGameMembership(game.id, member.userId, member.role));
    return sendJson(res, 201, { game });
  }
  const gameDeleteMatch = url.pathname.match(/^\/api\/games\/([^/]+)(?:\/delete)?$/);
  if (gameDeleteMatch && (req.method === "DELETE" || (req.method === "POST" && url.pathname.endsWith("/delete")))) {
    const gameId = safeGameId(gameDeleteMatch[1]);
    const body = await readBody(req);
    if (!userCanManageSite(requestAuthenticatedUser(req)?.id)) return sendError(res, 403, "Site admin access is required to delete game lobbies.");
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const deletedGame = readGame(gameId);
    const usersPayload = readUsers();
    usersPayload.users = usersPayload.users.map((user) => ({
      ...user,
      gameIds: (user.gameIds || []).filter((id) => safeGameId(id) !== gameId),
      updatedAt: (user.gameIds || []).some((id) => safeGameId(id) === gameId) ? nowIso() : user.updatedAt
    }));
    writeUsers(usersPayload);
    gameRecordStore.remove(gamePath(gameId));
    equippedCoinProgress.clear();
    fs.rmSync(path.join(TOKEN_ART_DIR, gameId), { recursive: true, force: true });
    broadcast(gameId, {
      type: "game-deleted",
      gameId,
      deletedAt: nowIso()
    });
    return sendJson(res, 200, { ok: true, gameId, deletedGame: { id: deletedGame.id, name: deletedGame.name } });
  }
  const roomAuthorityMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/room-authority$/);
  const developmentResetMatch=url.pathname.match(/^\/api\/games\/([^/]+)\/development-reset$/);
  if(developmentResetMatch && req.method==='POST') {
    const gameId=safeGameId(developmentResetMatch[1]);
    if(!fs.existsSync(gamePath(gameId)))return sendError(res,404,'Game not found.');
    const body=await readBody(req),game=readGame(gameId),user=requestAuthenticatedUser(req);
    const result=require('./development-reset.js').execute(game,user?.id || '',isPlainObject(body)?body:{},nowIso());
    if(!result.ok)return sendJson(res,result.status,{error:result.error,currentVersion:game.version});
    if(!result.duplicate) {
      const backupDir=path.join(DATA_DIR,'reset-backups');fs.mkdirSync(backupDir,{recursive:true});
      fs.writeFileSync(path.join(backupDir,`${gameId}-${randomUUID()}.json`),JSON.stringify(game),{flag:'wx'});
      writeGame(result.game);
      broadcast(gameId,{type:'state-updated',gameId,version:result.game.version,clientId:String(body.clientId || '')});
    }
    return sendJson(res,200,{ok:true,duplicate:Boolean(result.duplicate),version:result.game.version});
  }
const encounterTokenMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/(game-master|presence-choice|guardian-choice|insurance-choice|backup-save-choice|vulture-choice|legacy-wheel-cleanup|infestation-choice|encounter-token|route-roll|route-action|department-store|trainer-choice|frontier|pokemon-center|graveyard|game-corner|ranger|shop|inventory|transaction|bulletin|roster|legacy|series-transition|temporary-action|perk|rebrand|wicked-blow-choice|mystic-foresight-choice)$/);
  if (encounterTokenMatch?.[2] === 'rebrand' && req.method === 'GET') {
    const gameId=safeGameId(encounterTokenMatch[1]);
    if(!fs.existsSync(gamePath(gameId)))return sendError(res,404,'Game not found.');
    const game=readGame(gameId),user=requestAuthenticatedUser(req);
    if(!user||(!roomAuthority.members(game).some(m=>m.userId===user.id)&&!roomAuthority.controlledTrainerIds(game,user.id).length))return sendError(res,403,'Join this room first.');
    res.setHeader('Cache-Control','private, no-store');
    return sendJson(res,200,require('./class-owner-choice-view').view(game,user.id));
  }
  if (encounterTokenMatch?.[2] === "wicked-blow-choice" && req.method === "GET") {
    const gameId = safeGameId(encounterTokenMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const game = readGame(gameId), user = requestAuthenticatedUser(req);
    if (!user || !roomAuthority.members(game).some(member => member.userId === user.id)) return sendError(res, 403, "Join this room first.");
    res.setHeader("Cache-Control", "private, no-store");
    return sendJson(res, 200, require("./wicked-blow-choice.js").view(game, user.id));
  }
  if (encounterTokenMatch && req.method === "POST") {
    const gameId = safeGameId(encounterTokenMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req), game = readGame(gameId), user = requestAuthenticatedUser(req);
    const handler = encounterTokenMatch[2] === "game-master" ? require("./game-master-commands.js")
      : encounterTokenMatch[2] === "mystic-foresight-choice" ? require("./class-mystic-foresight")
      : encounterTokenMatch[2] === "presence-choice" ? require("./class-presence-choice.js")
      : encounterTokenMatch[2] === "guardian-choice" ? require("./guardian-choice.js")
      : encounterTokenMatch[2] === "insurance-choice" ? require("./insurance-choice.js")
      : encounterTokenMatch[2] === "backup-save-choice" ? require("./perk-backup-save.js")
      : encounterTokenMatch[2] === "vulture-choice" ? require("./perk-vulture.js")
      : encounterTokenMatch[2] === "infestation-choice" ? require("./infestation-choice.js")
      : encounterTokenMatch[2] === "wicked-blow-choice" ? require("./wicked-blow-choice.js")
      : encounterTokenMatch[2] === "rebrand" ? require("./rebrand-acquisition.js")
      : encounterTokenMatch[2] === "legacy-wheel-cleanup" ? require("./legacy-wheel-cleanup.js")
      : encounterTokenMatch[2] === "transaction" ? require("./transaction-commands.js")
      : encounterTokenMatch[2] === "perk" ? require("./perk-commands.js")
      : encounterTokenMatch[2] === "temporary-action" ? require("./temporary-action-commands.js")
      : encounterTokenMatch[2] === "series-transition" ? require("./series-transition-commands.js")
      : encounterTokenMatch[2] === "legacy" ? require("./legacy-commands.js")
      : encounterTokenMatch[2] === "roster" ? require("./roster-commands.js")
      : encounterTokenMatch[2] === "bulletin" ? require("./bulletin-commands.js")
      : encounterTokenMatch[2] === "inventory" ? require("./inventory-commands.js")
      : encounterTokenMatch[2] === "shop" ? require("./shop-commands.js")
      : encounterTokenMatch[2] === "ranger" ? require("./ranger-commands.js")
      : encounterTokenMatch[2] === "game-corner" ? require("./game-corner-commands.js")
      : encounterTokenMatch[2] === "graveyard" ? require("./graveyard-commands.js")
      : encounterTokenMatch[2] === "pokemon-center" ? require("./pokemon-center-commands.js")
      : encounterTokenMatch[2] === "trainer-choice" ? require("./trainer-choice-commands.js")
      : encounterTokenMatch[2] === "frontier" ? require("./frontier-commands.js")
      : encounterTokenMatch[2] === "department-store" ? require("./department-store-commands.js")
      : encounterTokenMatch[2] === "route-action" ? require("./route-action-commands.js")
      : encounterTokenMatch[2] === "route-roll" ? require("./route-roll-commands.js") : require("./route-encounter-commands.js");
    const result = handler.execute(game, user?.id || "", isPlainObject(body) ? body : {}, nowIso());
    const facility = facilityCommandLocations[encounterTokenMatch[2]];
    if (facility && !(encounterTokenMatch[2]==='bulletin' && ['predict','submit-review','review'].includes(body?.command)) && !result.duplicate && !(facility === 'legacy-access' && body?.command === 'initialize')
      && (result.ok || roomAuthority.controlledTrainerIds(game, user?.id).includes(body?.playerId))) {
      const closure = modifierActionRules.closureReason(game.state, facility);
      if (closure) return sendError(res, 409, closure);
    }
    if (!result.ok) return sendJson(res, result.ballRecovery?200:result.status, { error: result.error, currentVersion: game.version, ...(result.ballRecovery?{ballRecovery:result.ballRecovery}:{}), ...(result.sagaTiebreak?{sagaTiebreak:result.sagaTiebreak}:{}) });
    if (!result.duplicate) {
      const label = encounterTokenMatch[2] === "rebrand"
        ? ({ roll: "rolled a Class", lock: "confirmed a Class", reroll: "used a Reroll Token",
          "ace-unban": "completed the Ace Trainer unban", "ace-recruit": "completed Elite Recruit" }[body.command] || "made a Class choice")
        : "made a " + encounterTokenMatch[2].replaceAll("-", " ") + " decision";
      const hostReview=encounterTokenMatch[2]==='bulletin' && body.command==='review';
      if(!hostReview)trainerControl.recordDecision(result.game, user?.id, body.playerId, label, nowIso());
      if(!hostReview&&!['initialize','prepare'].includes(body.command)&&!String(body.command).startsWith('undo')&&roomAuthority.controlledTrainerIds(game,user?.id).includes(body.playerId)){
        const latest=result.game.undoFoundation?.decisions?.at(-1);
        recordPainterDecision(result.game,body,body.playerId,latest?.id!==game.undoFoundation?.decisions?.at(-1)?.id ? latest?.id : null);
      }
      syncGameActivitiesFromState(result.game); writeGame(result.game,{bulletinSource:game});
      broadcast(gameId, { type: "state-updated", gameId, version: result.game.version, clientId: String(body.clientId || "") });
    }
    if (["presence-choice","guardian-choice","insurance-choice","backup-save-choice","vulture-choice","infestation-choice"].includes(encounterTokenMatch[2]) && !result.duplicate) {
      const project = state => JSON.parse(JSON.stringify(sanitizeSharedGamePayloadForDelivery({state}),
        (key,value)=>omittedDeliveryKeys.has(key)?undefined:value)).state || {};
      const update = require('./referee-state-update').create(game.state,result.game.state,project,{unchanged:gameRecordStore.sameStoredField});
      if(update)return sendJson(res,200,{ok:true,gameId:game.id,version:result.game.version,updatedAt:result.game.updatedAt,
        stateUpdate:{...update,baseVersion:game.version,version:result.game.version,gameId:game.id}});
    }
    return sendJson(res, 200, { ok: true, duplicate: Boolean(result.duplicate), version: result.game.version, ...(result.outcome ? { outcome: result.outcome } : {}) });
  }
  const maxTestingMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/max-testing-setup$/);
  if (maxTestingMatch && req.method === "POST") {
    const gameId = safeGameId(maxTestingMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const user = requestAuthenticatedUser(req);
    if (!user) return sendError(res, 401, "Sign in as the room host to run the test setup.");
    const body = await readBody(req), game = gameRecordStore.read(gamePath(gameId), { lazy: true });
    const result = require("./max-testing-setup.js").execute(game, user, isPlainObject(body) ? body : {}, nowIso());
    if (result.error) return sendError(res, result.status, result.error);
    if (result.game) {
      gameRecordStore.write(gamePath(gameId), result.game);
      equippedCoinProgress.clear();
      gameSummaryCache.delete(gameId);
      broadcast(gameId, { type: "state-updated", gameId, version: result.game.version, clientId: String(body.clientId || "") });
    }
    return sendJson(res, 200, { version: result.game?.version ?? game.version, duplicate: Boolean(result.duplicate), data: result.data });
  }
  const hostControlsMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/host-controls$/);
  if (hostControlsMatch && ["GET", "POST"].includes(req.method)) {
    const gameId = safeGameId(hostControlsMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = req.method === "POST" ? await readBody(req) : null;
    const user = requestAuthenticatedUser(req);
    if (!user) return sendError(res, 401, "Sign in to view this room's host activity.");
    // Inspection writes carry audit metadata only and must not run gameplay lifecycle handlers.
    const game = gameRecordStore.read(gamePath(gameId), { lazy: true });
    const hostControls = require("./host-controls.js");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "Cookie");
    const result = req.method === "GET" ? hostControls.metadata(game, user, { logOnly: url.searchParams.has("log") })
      : hostControls.execute(game, user, isPlainObject(body) ? body : {}, nowIso());
    if (!result.ok) return sendError(res, result.status, result.error);
    if (req.method === "GET") return sendJson(res, 200, result);
    if (result.game) {
      const changed = result.game.version !== game.version;
      if (changed) syncGameActivitiesFromState(result.game);
      gameRecordStore.write(gamePath(gameId), result.game);
      if (changed) {
        equippedCoinProgress.clear();
        gameSummaryCache.delete(gameId);
      }
      if (changed) broadcast(gameId, { type: "state-updated", gameId, version: result.game.version });
      broadcast(gameId, { type: "host-log-updated", gameId });
    }
    return sendJson(res, 200, { ok: true, duplicate: Boolean(result.duplicate),
      version: result.game?.version ?? result.version, data: result.data });
  }
  const undoMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/undo$/);
  if (undoMatch && ["GET", "POST"].includes(req.method)) {
    const gameId = safeGameId(undoMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = req.method === "POST" ? await readBody(req) : null;
    const game = readGame(gameId), user = requestAuthenticatedUser(req);
    if (!user) return sendError(res, 401, "Sign in to use undo.");
    const undo = require("./undo-commands.js");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "Cookie");
    if (req.method === "GET") return sendJson(res, 200, undo.view(game, user.id));
    const range = body?.command === "preview-rewind" || body?.command === "rewind";
    const result = range
      ? require("./undo-range").execute(game, user, body, nowIso(), checkedUndoStep)
      : checkedUndoStep(game, user, isPlainObject(body) ? body : {}, nowIso());
    if (!result.ok) return sendJson(res, result.status, { error: result.error, blockedId: result.blockedId, currentVersion: game.version });
    if (result.preview) return sendJson(res, 200, result);
    if (!result.duplicate) {
      writeGame(result.game,{undo:body.command==='undo' || range});
      if (result.game.hostAudit?.length !== game.hostAudit?.length) broadcast(gameId, { type: "host-log-updated", gameId });
      broadcast(gameId, { type: "state-updated", gameId, version: result.game.version, clientId: String(body.clientId || "") });
    }
    return sendJson(res, 200, { ok: true, duplicate: result.duplicate, ...undo.view(result.game, user.id) });
  }
  const roomChatMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/chat\/(game|spectators|conversations|dm-[a-f0-9]{64})$/);
  if (roomChatMatch && ["GET", "POST"].includes(req.method)) {
    const gameId = safeGameId(roomChatMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = req.method === "POST" ? await readBody(req) : {};
    const game = readGame(gameId);
    const user = requestAuthenticatedUser(req);
    const channel = roomChatMatch[2];
    const permission = ["game", "spectators"].includes(channel)
      ? roomChat.access(game, user, channel, req.method === "POST")
      : user ? {ok:true} : {ok:false,status:401,error:"Sign in to use private messages."};
    if (!permission.ok) return sendError(res, permission.status, permission.error);
    // Chat is separate from gameplay snapshots and their undo/version lifecycle.
    const chatPath = path.join(DATA_DIR, "room-chat", `${gameId}.json`);
    let store = {schemaVersion:1,sequences:{},messages:[]};
    try {
      const saved = fs.existsSync(chatPath) ? JSON.parse(fs.readFileSync(chatPath, "utf8")) : null;
      // Reusing a deleted room's URL never transfers its previous private chat.
      if (saved?.roomCreatedAt === game.createdAt) {
        if (!Array.isArray(saved.messages)) throw new Error("Invalid chat storage");
        store = saved;
      }
    } catch {
      return sendError(res, 503, "Room chat is temporarily unavailable. Please try again.");
    }
    if (channel === "conversations") {
      const users = readUsers().users;
      const result = req.method === "GET" ? roomChat.conversations(game,user,store,users)
        : roomChat.createConversation(game,user,store,body?.recipientId,users,nowIso());
      if (!result.ok) return sendError(res,result.status,result.error);
      if (req.method === "POST" && !result.duplicate) {
        fs.mkdirSync(path.dirname(chatPath), {recursive:true});
        writeJsonFile(chatPath,{...result.store,roomCreatedAt:game.createdAt});
      }
      return sendJson(res,200,req.method === "GET" ? result : {ok:true,conversation:result.conversation});
    }
    if (req.method === "GET") {
      const result = roomChat.read(game, user, store, channel, url.searchParams.has("before") ? Number(url.searchParams.get("before")) : null);
      return result.ok ? sendJson(res, 200, result) : sendError(res, result.status, result.error);
    }
    const result = roomChat.post(game, user, store, channel, isPlainObject(body) ? body : {}, nowIso());
    if (!result.ok) return sendError(res, result.status, result.error);
    if (!result.duplicate) {
      fs.mkdirSync(path.dirname(chatPath), {recursive:true});
      writeJsonFile(chatPath, {...result.store,roomCreatedAt:game.createdAt});
    }
    return sendJson(res, result.duplicate ? 200 : 201, {ok:true,duplicate:result.duplicate,message:result.message});
  }
  const battlePreparationMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/battle-preparation$/);
  if (battlePreparationMatch && req.method === "POST") {
    const gameId = safeGameId(battlePreparationMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    const user = requestAuthenticatedUser(req);
    const game = readGame(gameId);
    const result = battlePreparationCommands.reveal(game, {userId:user?.id || "", isSiteAdmin:Boolean(user && userCanManageSite(user.id))}, isPlainObject(body) ? body : {}, nowIso());
    if (!result.ok) return sendJson(res, result.status, {error:result.error, currentVersion:game.version});
    if (!result.duplicate) {
      if (body.command === 'reveal-preview' && !result.game.martyrdomWindow && (result.game.state.delayedEffects || []).some(row =>
          row.status === 'pending' && row.parentEffect?.payload?.mysticForesightInstanceId)) {
        require('./referee-teleport').settle(result.game,{log:[]},nowIso());
        syncGameActivitiesFromState(result.game);
      }
      writeGame(result.game,{bulletinSource:game});
      broadcast(gameId, {type:"state-updated", gameId, version:result.game.version, clientId:String(body.clientId || "")});
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "Cookie");
    return sendJson(res, 200, {ok:true, duplicate:result.duplicate, view:playerDelivery.project(result.game, user.id)});
  }
  const playerTeamMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/player-teams$/);
  if(playerTeamMatch&&req.method==="GET"){const gameId=safeGameId(playerTeamMatch[1]);if(!fs.existsSync(gamePath(gameId)))return sendError(res,404,"Game not found.");res.setHeader("Cache-Control","private, no-store");res.setHeader("Vary","Cookie");return sendJson(res,200,{format:require("./format-team-commands").view(readGame(gameId),requestAuthenticatedUser(req)?.id||"")});}
  if (playerTeamMatch && req.method === "POST") {
    const gameId = safeGameId(playerTeamMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    const user = requestAuthenticatedUser(req);
    const game = readGame(gameId);
    // Legacy clients cannot bypass collective readiness by submitting an individual lock.
    const legacySubmission=body?.command==='submit-team';
    if (legacySubmission && roomAuthority.linked(game) &&
        !game.playerTeamReceipts?.some(r=>r.requestId===body.requestId && r.userId===user?.id && r.fingerprint?.startsWith('["submit-team"'))) {
      body.command='ready-team';
    }
    const result = ["silencing-choice","silencing-recover"].includes(body?.command)
      ? require("./silencing-repair-commands.js").execute(game,user?.id || "",body,nowIso())
      : playerTeamCommands.execute(game, user?.id || "", isPlainObject(body) ? body : {}, nowIso());
    if (!result.ok) return sendJson(res, result.status, { error: result.error, sanctuaryQuote:result.sanctuaryQuote, currentVersion: game.version });
    if(!result.duplicate && body.command==='bully') trainerControl.recordDecision(result.game,user?.id,body.playerId,"chose a Bully opponent",nowIso());
    if(!result.duplicate&&!String(body.command).startsWith('undo')&&body.command!=='painter-copy'&&(body.command==='bully'?trainerControl.openingTrainerIds(game,user?.id):roomAuthority.controlledTrainerIds(game,user?.id)).includes(body.playerId)){
      const latest=result.game.undoFoundation?.decisions?.at(-1);
      recordPainterDecision(result.game,body,body.playerId,latest?.id!==game.undoFoundation?.decisions?.at(-1)?.id ? latest?.id : null);
    }
    if(!result.duplicate&&["format-party","format-free-agent","format-keep-party"].includes(body.command)){
      if ((result.game.state.delayedEffects || []).some(row => row.status === 'pending' && row.parentEffect?.payload?.mysticForesightInstanceId))
        require('./referee-teleport').settle(result.game,{log:[]},nowIso());
      result.game.version=game.version;
      declarationUpdateBases.set(result.game,{state:game.state,version:game.version,viewerId:user.id,controlled:JSON.stringify(roomAuthority.controlledTrainerIds(game,user.id))});
      return sendJson(res,200,writeAuthoritativeTimingMutation(result.game,body,"format-party-updated"));
    }
    if (!result.duplicate) {
      writeGame(result.game,{bulletinSource:game});
      broadcast(gameId, { type: "state-updated", gameId, version: result.game.version, updatedAt: result.game.updatedAt, clientId: String(body.clientId || "") });
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "Cookie");
    if (!legacySubmission && require('./team-readiness').commands.includes(body.command)) return sendJson(res,200,{ok:true,version:result.game.version,blocked:result.blocked||[]});
    if (body.command === 'prepare-parting-shot') return sendJson(res,200,{ok:true,duplicate:result.duplicate,baseVersion:game.version,version:result.game.version});
    return sendJson(res, 200, { ok: true, duplicate: result.duplicate, view: playerDelivery.project(result.game, user.id) });
  }
  const playerDraftMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/player-drafts$/);
  if (playerDraftMatch && req.method === "POST") {
    const gameId = safeGameId(playerDraftMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    const user = requestAuthenticatedUser(req);
    const game = readGame(gameId);
    const result = playerDraftCommands.save(game, user?.id || "", isPlainObject(body) ? body : {}, nowIso());
    if (!result.ok) return sendJson(res, result.status, { error: result.error, currentVersion: game.version });
    if (!result.duplicate) {
      writeGame(result.game,{bulletinSource:game});
      broadcast(gameId, { type: "state-updated", gameId, version: result.game.version, updatedAt: result.game.updatedAt, clientId: String(body.clientId || "") });
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "Cookie");
    const ready = result.game.state.teamReadiness;
    return sendJson(res, 200, { ok: true, duplicate: result.duplicate, draftVersion: result.draftVersion,
      view: playerDelivery.project(result.game, user.id),
      teamReadiness: ready ? { gymId: ready.gymId, playerIds: ready.playerIds } : null });
  }
  if (roomAuthorityMatch && ["GET", "POST"].includes(req.method)) {
    const gameId = safeGameId(roomAuthorityMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = req.method === "POST" ? await readBody(req) : {};
    let game = readGame(gameId);
    const user = requestAuthenticatedUser(req);
    const isAdmin = Boolean(user && userCanManageSite(user.id));
    if (req.method === "GET") return sendJson(res, 200, roomAuthority.view(game, user?.id, isAdmin));
    if (!user) return sendError(res, 401, "Sign in before managing this room.");
    if (!isPlainObject(body) || !["assign-seat", "transfer-owner", "set-admission", "set-participation"].includes(body.command)
      || typeof body.userId !== "string" || typeof body.requestId !== "string" || !body.requestId.trim() || body.requestId.length > 160) {
      return sendError(res, 400, "A room command, account ID and unique request ID are required.");
    }
    const changingParticipation = body.command === "set-participation";
    if (changingParticipation && !["player", "spectator"].includes(body.participation)) {
      return sendError(res, 400, "Choose Player or Spectator.");
    }
    const fingerprint = JSON.stringify([body.command, body.playerId || "", body.userId, body.admission || "",
      body.command === "set-admission" ? createHash("sha256").update(String(body.password || "")).digest("hex") : "",
      ...(changingParticipation ? [body.participation] : [])]);
    const receipt = (game.roomCommandReceipts || []).find(entry => entry.requestId === body.requestId && entry.actorUserId === user.id);
    if (receipt) {
      if (receipt.fingerprint !== fingerprint) return sendError(res, 409, "This request ID was already used for another room change.");
      return sendJson(res, 200, { ...roomAuthority.view(game, user.id, isAdmin), duplicate: true });
    }
    const canManageRoom = isAdmin || roomAuthority.ownerId(game) === user.id;
    if (changingParticipation) {
      if (body.userId !== user.id && !(canManageRoom && body.participation === "spectator")) {
        return sendError(res, 403, "You can change your role. The host can also move players to Spectators.");
      }
    } else if (!canManageRoom) {
      return sendError(res, 403, "Only the room owner or a site administrator can manage room settings.");
    }
    if (!Number.isInteger(body.expectedVersion) || body.expectedVersion !== Number(game.version || 0)) {
      return sendJson(res, 409, { error: "The room changed. Refresh before applying this change.", currentVersion: game.version });
    }
    require('./trainer-coin-account').captureSeats(game,nowIso());
    try {
      if (changingParticipation) {
        roomAuthority.setParticipation(game, body.userId, body.participation);
      } else if (body.command === "set-admission") {
        if (!["open", "password"].includes(body.admission)) throw new Error("Choose Open or Password-protected admission.");
        const password = String(body.password || "");
        if (body.admission === "password" && (password || !game.roomAccessSecret) && (password.length < 8 || password.length > 128)) {
          throw new Error("Room passwords must contain 8–128 characters.");
        }
        game.roomAdmission = body.admission;
        if (body.admission === "open") delete game.roomAccessSecret;
        else if (password) game.roomAccessSecret = hashPassword(password);
      } else game = body.command === "assign-seat" ? roomAuthority.assign(game, body.playerId, body.userId) : roomAuthority.transfer(game, body.userId);
    } catch (error) { return sendError(res, 400, error.message); }
    const createdAt = nowIso();
    game.roomCommandReceipts ||= [];
    game.roomCommandReceipts.push({ requestId: body.requestId, actorUserId: user.id, fingerprint });
    game.roomHistory ||= [];
    game.roomHistory.push({ id: randomUUID(), type: body.command, actorUserId: user.id, playerId: body.playerId || "", userId: body.userId, createdAt,
      ...(changingParticipation ? { participation: body.participation } : {}) });
    game.version = Number(game.version || 0) + 1;
    game.updatedAt = createdAt;
    writeGame(game);
    broadcast(game.id, { type: "state-updated", gameId: game.id, version: game.version, updatedAt: game.updatedAt });
    return sendJson(res, 200, roomAuthority.view(game, user.id, isAdmin));
  }

  const gameClaimMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/claim$/);
  if (gameClaimMatch && req.method === "POST") {
    const gameId = safeGameId(gameClaimMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    const userId = requestAuthenticatedUser(req)?.id || "";
    if (!userId || userId === "guest") return sendError(res, 400, "A valid user is required.");
    const game = readGame(gameId);
    if (roomAuthority.ownerId(game)) {
      if (roomAuthority.ownerId(game) === userId) return sendJson(res, 200, { game });
      return sendError(res, 409, "This room already has an owner. Use ownership transfer instead.");
    }
    if (gameHasAdminMember(game) && !userCanAdminGame(userId, gameId)) {
      return sendError(res, 403, "This game already has an owner or host.");
    }
    addGameMembership(gameId, userId, "owner", body.readyHost === true ? "player" : "");
    const claimedGame = readGame(gameId);
    let sawClaimingUser = false;
    claimedGame.members = (claimedGame.members || []).map((member) => {
      const memberId = safeUserId(typeof member === "string" ? member : member.userId || member.id);
      if (memberId !== userId) return typeof member === "object" && ["owner", "host", "admin"].includes(member.role) ? { ...member, role: "player" } : member;
      sawClaimingUser = true;
      return { ...(typeof member === "object" ? member : {}), userId, role: "owner" };
    });
    if (!sawClaimingUser) claimedGame.members.push({ userId, role: "owner" });
    claimedGame.version = Number(claimedGame.version || 0) + 1;
    claimedGame.updatedAt = nowIso();
    writeGame(claimedGame);
    broadcast(claimedGame.id, { type: "state-updated", gameId: claimedGame.id, version: claimedGame.version, updatedAt: claimedGame.updatedAt });
    return sendJson(res, 200, { game: claimedGame });
  }
  const gameTestMembersMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/test-members$/);
  if (gameTestMembersMatch && req.method === "POST") {
    const gameId = safeGameId(gameTestMembersMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    if (!userCanAdminGame(requestAuthenticatedUser(req)?.id, gameId)) return sendError(res, 403, "Host access is required to add test accounts.");
    const initialGame = readGame(gameId);
    const maxPlayers = Math.max(2, Math.min(12, Number(initialGame.maxPlayers || 5)));
    const requested = Math.max(1, Math.min(12, Number(body.count || maxPlayers)));
    const available = roomAuthority.availablePlayerSlots(initialGame);
    const existingIds = new Set((initialGame.members || []).map((member) => safeUserId(typeof member === "string" ? member : member.userId || member.id)));
    const added = [];
    for (let index = 1; index <= 50 && added.length < Math.min(requested, available); index += 1) {
      const testUserId = safeUserId(`${gameId}-test-player-${index}`);
      if (existingIds.has(testUserId)) continue;
      const user = createOrUpdateTestUser(gameId, index);
      addGameMembership(gameId, user.id, "player", "player");
      existingIds.add(user.id);
      added.push(publicUser(user));
    }
    return sendJson(res, 200, { game: readGame(gameId), added });
  }
  const gameMembershipMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/members$/);
  if (gameMembershipMatch && req.method === "POST") {
    const gameId = safeGameId(gameMembershipMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    const userId = requestAuthenticatedUser(req)?.id || "";
    if (!userId) return sendError(res, 401, "Log in before joining a game.");
    if (!userId || userId === "guest") return sendError(res, 400, "A valid user is required.");
    const game = readGame(gameId);
    const existingMembers = Array.isArray(game.members) ? game.members : [];
    const alreadyMember = existingMembers.some((member) => safeUserId(typeof member === "string" ? member : member.userId || member.id) === userId);
    if (!alreadyMember && game.roomAdmission === "password" && !verifyPassword(game.roomAccessSecret, body.password)) {
      return sendError(res, 403, "Enter the correct room password to join. Public viewing remains available.");
    }
    const existingMembership = existingMembers.find((member) => safeUserId(typeof member === "string" ? member : member.userId || member.id) === userId);
    const joinedGame = addGameMembership(gameId, userId, existingMembership?.role || "player", body.participation === "spectator" ? "spectator" : "player");
    const joinedMember = roomAuthority.view(joinedGame).members.find(member => member.userId === userId);
    return sendJson(res, 200, {
      participation: joinedMember?.participation,
      ...(body.summaryOnly === true ? {} : { game: joinedGame })
    });
  }
  const patchApplyMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/ruleset-patches\/([^/]+)\/apply$/);
  if (patchApplyMatch && req.method === "POST") {
    const gameId = safeGameId(patchApplyMatch[1]);
    const patchId = safePatchId(patchApplyMatch[2]);
    const body = await readBody(req);
    if (!userCanAdminGame(requestAuthenticatedUser(req)?.id, gameId)) return sendError(res, 403, "Admin access is required to apply ruleset patches.");
    const patches = readRulesetPatches().patches;
    const patch = patches.find((entry) => entry.id === patchId);
    if (!patch) return sendError(res, 404, "Ruleset patch not found");
    const game = readGame(gameId);
    game.rulesetPatchHistory ||= [];
    if (!game.rulesetPatchHistory.some((entry) => entry.patchId === patch.id)) {
      game.rulesetPatchHistory.unshift({
        patchId: patch.id,
        version: patch.version,
        title: patch.title,
        appliedAt: nowIso(),
        mode: "manual-placeholder"
      });
    }
    game.rulesetVersion = patch.version || game.rulesetVersion;
    if (game.state && typeof game.state === "object") {
      game.state.ruleset ||= {};
      game.state.ruleset.version = game.rulesetVersion;
      game.state.ruleset.lastPatchId = patch.id;
      game.state.ruleset.lastPatchAppliedAt = game.rulesetPatchHistory[0]?.appliedAt || nowIso();
    }
    game.version = Number(game.version || 0) + 1;
    game.updatedAt = nowIso();
    writeGame(game);
    broadcast(game.id, {
      type: "ruleset-patch-applied",
      gameId: game.id,
      version: game.version,
      rulesetVersion: game.rulesetVersion,
      patch
    });
    return sendJson(res, 200, { game, patch });
  }
  const momentumWheelMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/momentum-wheel$/);
  if (momentumWheelMatch && ['GET','POST'].includes(req.method)) {
    const gameId=safeGameId(momentumWheelMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res,404,'Game not found.');
    const userId=requestAuthenticatedUser(req)?.id, game=readGame(gameId);
    if (!userId) return sendError(res,401,'Sign in to use your Momentum Wheel.');
    if (!isPlainObject(game.state)) return sendError(res,409,'No initialized game state.');
    res.setHeader('Cache-Control','private, no-store');
    const wheel=require('./momentum-wheel');
    if (req.method==='GET') {
      const playerId=url.searchParams.get('playerId');
      if (!roomAuthority.gameplayTrainerIds(game,userId).includes(playerId)) return sendError(res,403,'Only the controlling Trainer may view this Momentum Wheel.');
      return sendJson(res,200,{wheel:wheel.view(game,userId,playerId)});
    }
    const body=await readBody(req);
    const latest=readGame(gameId);
    const result=wheel.execute(latest,userId,body,nowIso());
    if (!result.ok) return sendJson(res,result.status,{error:result.error,currentVersion:latest.version});
    if (result.duplicate) return sendJson(res,200,{ok:true,duplicate:true,version:latest.version});
    declarationUpdateBases.set(result.game,{state:latest.state,version:latest.version,viewerId:userId,
      controlled:JSON.stringify(roomAuthority.controlledTrainerIds(latest,userId))});
    return sendJson(res,200,writeAuthoritativeTimingMutation(result.game,body,'momentum-wheel-updated'));
  }
  const paymentMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/gym-payment$/);
  if(paymentMatch && req.method==='GET') {
    const gameId=safeGameId(paymentMatch[1]);
    if(!fs.existsSync(gamePath(gameId)))return sendError(res,404,'Game not found.');
    const game=readGame(gameId),userId=requestAuthenticatedUser(req)?.id;
    if(!userId||roomAuthority.ownerId(game)!==userId)return sendError(res,userId?403:401,'Only the host can advance Gym results.');
    if(!isPlainObject(game.state))return sendError(res,409,'No initialized game state.');
    const boundary=require('./post-payout-boundary');
    const owing=require('./class-youngster-reward').pendingRoleModel(game);
    const endGym=owing?'Waiting for '+(game.state.players.find(p=>p.id===owing)?.name||'a Trainer')+' to choose moves in Shops before leaving this Gym.':'';
    return sendJson(res,200,{version:game.version,victoryRoadReason:boundary.entryReason(game),shop:boundary.shopReason(game),endGym});
  }
  if(paymentMatch && req.method==='POST') {
    const gameId=safeGameId(paymentMatch[1]);
    if(!fs.existsSync(gamePath(gameId)))return sendError(res,404,'Game not found.');
    const body=await readBody(req),game=readGame(gameId),viewerId=requestAuthenticatedUser(req)?.id||'';
    if(!isPlainObject(game.state))return sendError(res,409,'No initialized game state.');
    const result=require('./gym-payment-commands').execute(game,viewerId,body,nowIso());
    if(!result.ok)return sendJson(res,result.status,{error:result.reason,currentVersion:game.version});
    if(result.duplicate)return sendJson(res,200,{ok:true,duplicate:true,version:game.version});
    declarationUpdateBases.set(result.game,{state:game.state,version:game.version,viewerId,controlled:JSON.stringify(roomAuthority.controlledTrainerIds(game,viewerId))});
    return sendJson(res,200,{...writeAuthoritativeTimingMutation(result.game,body,'gym-payment-updated'),
      betSlipOptions:roomAuthority.controlledTrainerIds(result.game,viewerId).map(id=>require('./class-bet-slip').view(result.game,id)).filter(Boolean),
      battleFinish:require('./perk-battle-finish').view(result.game,roomAuthority.controlledTrainerIds(result.game,viewerId)),
      winnerRewards:require('./perk-winner').view(result.game,roomAuthority.controlledTrainerIds(result.game,viewerId)),
      teamRocketOptions:require('./perk-team-rocket').ownerOptions(result.game,roomAuthority.controlledTrainerIds(result.game,viewerId))});
  }
  const seriesStarterMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/series-starter$/);
  if (seriesStarterMatch && req.method === "POST") {
    const gameId = safeGameId(seriesStarterMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    if (!isPlainObject(body)) return sendError(res, 400, "Invalid Series starter command.");
    const game = readGame(gameId);
    const viewerId = requestAuthenticatedUser(req)?.id || "";
    const result = require("./series-starter").execute(game, viewerId, body, nowIso());
    if (result.offers) return sendJson(res, 200, { offers: result.offers });
    if (!result.ok) return sendJson(res, result.status, { error: result.error, currentVersion: game.version });
    if (result.duplicate) return sendJson(res, 200, { ok: true, duplicate: true, version: game.version });
    declarationUpdateBases.set(result.game, { state: game.state, version: game.version, viewerId,
      controlled: JSON.stringify(roomAuthority.controlledTrainerIds(game, viewerId)) });
    return sendJson(res, 200, writeAuthoritativeTimingMutation(result.game, body, "series-starter-rolled"));
  }
  const classWindowMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/class-window$/);
  if(classWindowMatch&&req.method==='POST'){
    const gameId=safeGameId(classWindowMatch[1]);
    if(!fs.existsSync(gamePath(gameId)))return sendError(res,404,'Game not found.');
    const body=await readBody(req),game=readGame(gameId),viewerId=requestAuthenticatedUser(req)?.id||'';
    if(!isPlainObject(game.state))return sendError(res,409,'Initialize the game before preparing Classes.');
    const result=require('./class-window-commands').execute(game,viewerId,body,nowIso());
    if(!result.ok)return sendJson(res,result.status,{error:result.reason,currentVersion:game.version});
    if(result.duplicate)return sendJson(res,200,{ok:true,duplicate:true,version:game.version});
    declarationUpdateBases.set(result.game,{state:game.state,version:game.version,viewerId,controlled:JSON.stringify(roomAuthority.controlledTrainerIds(game,viewerId))});
    return sendJson(res,200,{...writeAuthoritativeTimingMutation(result.game,body,'class-window-updated'),
      temporaryCareer:require('./temporary-career-counselor').viewForUser(result.game,viewerId),
      openEnrollment:require('./modifier-open-enrollment').viewForUser(result.game,viewerId)});
  }
  const openingFlowMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/(opening-flow|pokemon-auction)$/);
  if (openingFlowMatch && req.method === 'POST') {
    const gameId = safeGameId(openingFlowMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res,404,'Game not found.');
    const body = await readBody(req), game = readGame(gameId), viewerId = requestAuthenticatedUser(req)?.id || '';
    if (!isPlainObject(game.state)) return sendError(res,409,'No initialized game state.');
    const service=openingFlowMatch[2]==='pokemon-auction'?require('./event-auction-commands'):require('./opening-flow-commands');
    const result = (service.progress || service.execute)(game,viewerId,body,{now:nowIso(),random:require('./event-engine-commands').random});
    if (!result.ok) return sendJson(res,result.status,{error:result.reason,currentVersion:game.version});
    if (result.duplicate) return sendJson(res,200,{ok:true,duplicate:true,version:game.version});
    declarationUpdateBases.set(result.game,{state:game.state,version:game.version,viewerId,controlled:JSON.stringify(roomAuthority.controlledTrainerIds(game,viewerId))});
    return sendJson(res,200,{...writeAuthoritativeTimingMutation(result.game,body,'opening-flow-updated'),
      luckyForecast:require('./class-open-forecast').luckyView(result.game,roomAuthority.controlledTrainerIds(result.game,viewerId)),
      forecastTakeovers:require('./class-open-forecast').takeovers(result.game,roomAuthority.controlledTrainerIds(result.game,viewerId)),
      temporaryCareer:require('./temporary-career-counselor').viewForUser(result.game,viewerId),
      openEnrollment:require('./modifier-open-enrollment').viewForUser(result.game,viewerId),
      restrictedList:require('./modifier-restricted-list').viewForUser(result.game,viewerId)});
  }
  const gymModifierMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/gym-modifiers$/);
  if (gymModifierMatch && req.method === 'POST') {
    const gameId = safeGameId(gymModifierMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res,404,'Game not found.');
    const body = await readBody(req), game = readGame(gameId), viewerId = requestAuthenticatedUser(req)?.id || '';
    if (!isPlainObject(game.state)) return sendError(res,409,'No initialized game state.');
    const economyModifiers = require('./modifier-economy-commands');
    const facilityModifiers = require('./modifier-facility-commands');
    const modifierApi = require('./modifier-resource-grant-commands').supported[body.modifierId]
      ? require('./modifier-resource-grant-commands') : economyModifiers.supported.has(body.modifierId)
        ? economyModifiers : facilityModifiers.supported.has(body.modifierId) ? facilityModifiers : require('./modifier-development-commands');
    const result = modifierApi.execute(game,viewerId,body,{now:nowIso(),random:require('./event-engine-commands').random});
    if (!result.ok) return sendJson(res,result.status,{error:result.reason,currentVersion:game.version});
    if (result.duplicate) return sendJson(res,200,{ok:true,duplicate:true,version:game.version});
    declarationUpdateBases.set(result.game,{state:game.state,version:game.version,viewerId,controlled:JSON.stringify(roomAuthority.controlledTrainerIds(game,viewerId))});
    return sendJson(res,200,{...writeAuthoritativeTimingMutation(result.game,body,'gym-modifier-updated'),
      ...(['open-enrollment','classless-gym','double-major','identity-crisis'].includes(body.modifierId)?{temporaryCareer:require('./temporary-career-counselor').viewForUser(result.game,viewerId),
      openEnrollment:require('./modifier-open-enrollment').viewForUser(result.game,viewerId)}:{}),
      restrictedList:require('./modifier-restricted-list').viewForUser(result.game,viewerId),
      ...(require('./modifier-battle-drafts').supported(body.modifierId)?{battleDrafts:require('./modifier-battle-drafts').project(result.game,viewerId),
        routeScreech:roomAuthority.controlledTrainerIds(result.game,viewerId).flatMap(id=>require('./class-screech-route').view(result.game,id))}:{})});
  }
  const eventEngineMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/event-engine$/);
  if (eventEngineMatch && ['GET', 'POST'].includes(req.method)) {
    const gameId = safeGameId(eventEngineMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, 'Game not found.');
    const body = req.method === 'POST' ? await readBody(req) : null;
    const game = readGame(gameId), userId = requestAuthenticatedUser(req)?.id || '';
    const commands = require('./event-engine-commands');
    if (!userId || roomAuthority.ownerId(game) !== userId) return sendError(res, userId ? 403 : 401, 'Only the host can inspect Event engine QA.');
    if (process.env.RIVAL_SAGA_ENABLE_EVENT_ENGINE_QA !== '1' || !game.state?.testingTools?.freeMode) return sendError(res, 409, 'Event engine QA is disabled. Natural evaluation is not enabled.');
    if (req.method === 'GET') return sendJson(res, 200, commands.view(game));
    if (game.openingFlowLedger?.gymKey === `${game.state.series}:G${game.state.gym}`) return sendError(res,409,'The combined opening owns this Event evaluation.');
    const result = commands.execute(game, userId, body, { now: nowIso(), random: commands.random, policy: commands.policy() });
    if (!result.ok) return sendJson(res, result.status, { error: result.reason, currentVersion: game.version });
    if (!result.duplicate) {
      writeGame(result.game,{bulletinSource:game});
      broadcast(gameId, { type: 'state-updated', gameId, version: result.game.version, clientId: body.clientId || '' });
    }
    return sendJson(res, 200, { ok: true, duplicate: Boolean(result.duplicate), ...commands.view(result.game) });
  }
  const openingMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/gym-opening$/);
  if (openingMatch && req.method === 'POST') {
    const gameId = safeGameId(openingMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, 'Game not found.');
    const body = await readBody(req), game = readGame(gameId);
    const viewerId = requestAuthenticatedUser(req)?.id || '';
    if (!isPlainObject(game.state)) return sendError(res, 409, 'The game has no authoritative state.');
    if (game.openingFlowLedger?.gymKey === `${game.state.series}:G${game.state.gym}`) return sendError(res,409,'The combined opening owns League Stimulus.');
    const result = require('./gym-opening-commands').execute(game, body, viewerId, nowIso());
    if (!result.ok) return sendJson(res, result.status, { error: result.reason, currentVersion: game.version });
    if (result.duplicate) return sendJson(res, 200, { ok: true, duplicate: true, version: game.version });
    declarationUpdateBases.set(result.game, { state: game.state, version: game.version, viewerId,
      controlled: JSON.stringify(roomAuthority.controlledTrainerIds(game, viewerId)) });
    return sendJson(res, 200, writeAuthoritativeTimingMutation(result.game, body, 'gym-opening-updated'));
  }
  const blackMarketMatch=url.pathname.match(/^\/api\/games\/([^/]+)\/black-market$/);
  if(blackMarketMatch&&['GET','POST'].includes(req.method)){
    const gameId=safeGameId(blackMarketMatch[1]);if(!fs.existsSync(gamePath(gameId)))return sendError(res,404,'Game not found.');
    const game=readGame(gameId),userId=requestAuthenticatedUser(req)?.id||'',api=require('./black-market-crash');
    if(!userId)return sendError(res,401,'Sign in to view this ballot.');
    if(!roomAuthority.members(game).some(m=>m.userId===userId)&&!roomAuthority.controlledTrainerIds(game,userId).length)return sendError(res,403,'Join this game to view its ballot.');
    if(req.method==='GET')return sendJson(res,200,{version:game.version,exchange:api.view(game,userId,url.searchParams.get('sessionId'))});
    const body=await readBody(req),result=api.execute(game,userId,body,nowIso());
    if(!result.ok)return sendJson(res,result.status,{error:result.reason,currentVersion:game.version});
    if(result.duplicate)return sendJson(res,200,{ok:true,duplicate:true,version:game.version,exchange:api.view(game,userId,result.sessionId||body.sessionId)});
    result.game.version=game.version;
    declarationUpdateBases.set(result.game,{state:game.state,version:game.version,viewerId:userId,controlled:JSON.stringify(roomAuthority.controlledTrainerIds(game,userId))});
    return sendJson(res,200,{...writeAuthoritativeTimingMutation(result.game,body,'black-market-updated'),exchange:api.view(result.game,userId,result.sessionId||body.sessionId)});
  }
  const pandaemoniumMatch=url.pathname.match(/^\/api\/games\/([^/]+)\/pandaemonium$/);
  if(pandaemoniumMatch&&['GET','POST'].includes(req.method)){
    const gameId=safeGameId(pandaemoniumMatch[1]);if(!fs.existsSync(gamePath(gameId)))return sendError(res,404,'Game not found.');
    const game=readGame(gameId),userId=requestAuthenticatedUser(req)?.id||'',api=require('./pandaemonium-source');
    if(!userId)return sendError(res,401,'Sign in to view this ballot.');
    if(!roomAuthority.members(game).some(m=>m.userId===userId)&&!roomAuthority.controlledTrainerIds(game,userId).length)return sendError(res,403,'Join this game to view its ballot.');
    if(req.method==='GET')return sendJson(res,200,{version:game.version,ballot:api.view(game,userId,url.searchParams.get('sessionId'))});
    const body=await readBody(req),result=api.execute(game,userId,body,nowIso());
    if(!result.ok)return sendJson(res,result.status,{error:result.reason,currentVersion:game.version});
    if(result.duplicate)return sendJson(res,200,{ok:true,duplicate:true,version:game.version,ballot:api.view(game,userId,result.sessionId||body.sessionId)});
    result.game.version=game.version;
    declarationUpdateBases.set(result.game,{state:game.state,version:game.version,viewerId:userId,controlled:JSON.stringify(roomAuthority.controlledTrainerIds(game,userId))});
    return sendJson(res,200,{...writeAuthoritativeTimingMutation(result.game,body,'pandaemonium-updated'),ballot:api.view(result.game,userId,result.sessionId||body.sessionId)});
  }
  const formatReplacementMatch=url.pathname.match(/^\/api\/games\/([^/]+)\/format-replacements$/);
  if(formatReplacementMatch&&['GET','POST'].includes(req.method)){
    const gameId=safeGameId(formatReplacementMatch[1]);if(!fs.existsSync(gamePath(gameId)))return sendError(res,404,'Game not found.');
    const game=readGame(gameId),userId=requestAuthenticatedUser(req)?.id||'',api=require('./format-replacement-commands');
    if(!userId)return sendError(res,401,'Sign in to view Format replacements.');
    if(!roomAuthority.members(game).some(m=>m.userId===userId)&&!roomAuthority.controlledTrainerIds(game,userId).length)return sendError(res,403,'Join this game to view Format replacements.');
    if(req.method==='GET')return sendJson(res,200,{version:game.version,replacements:api.view(game,userId)});
    const body=await readBody(req),commandApi=['collect-format','undo-format-collection'].includes(body.command)?require('./format-replacement-collection'):['draw-format-spin','accept-format-spin','reroll-format-spin',...require('./perk-lucky-team').commands].includes(body.command)?require('./format-replacement-spin-commands'):api,result=commandApi.execute(game,userId,body,nowIso());
    if(!result.ok)return sendJson(res,result.status,{error:result.reason,currentVersion:game.version});
    if(result.duplicate||result.unchanged)return sendJson(res,200,{ok:true,duplicate:result.duplicate||false,unchanged:result.unchanged||false,version:game.version,replacements:api.view(game,userId)});
    result.game.version=game.version;
    declarationUpdateBases.set(result.game,{state:game.state,version:game.version,viewerId:userId,controlled:JSON.stringify(roomAuthority.controlledTrainerIds(game,userId))});
    return sendJson(res,200,{...writeAuthoritativeTimingMutation(result.game,body,'format-replacement-updated'),replacements:api.view(result.game,userId),
      routeScreech:roomAuthority.controlledTrainerIds(result.game,userId).flatMap(id=>require('./class-screech-route').view(result.game,id))});
  }
  const victoryRoadStageMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/victory-road-stage$/);
  if (victoryRoadStageMatch && req.method === 'GET') {
    const gameId = safeGameId(victoryRoadStageMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, 'Game not found.');
    const game = readGame(gameId), userId = requestAuthenticatedUser(req)?.id || '';
    if (!userId) return sendError(res, 401, 'Sign in to watch Victory Road.');
    if (!roomAuthority.members(game).some(m => m.userId === userId) && !roomAuthority.controlledTrainerIds(game,userId).length) return sendError(res,403,'Join this game to watch Victory Road.');
    return sendJson(res,200,require('./victory-road-stage').view(game));
  }
  const victoryRoadMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/victory-road$/);
  if (victoryRoadMatch && ["GET", "POST"].includes(req.method)) {
    const gameId = safeGameId(victoryRoadMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = req.method === "POST" ? await readBody(req) : {};
    const playerId = req.method === "GET" ? url.searchParams.get("playerId") : body.playerId;
    const game = readGame(gameId);
    if (!isPlainObject(game.state)) return sendError(res, 409, "The game has no authoritative state.");
    const rewardApi=require('./victory-road-rewards'),rewardUserId=requestAuthenticatedUser(req)?.id||'';
    const spinCommand=require('./victory-road-roll-commands').isSpinCommand(body.command);
    const rewardConfirmation=req.method==='POST'&&(spinCommand||['begin-migration','choose-migration-route','finish-migration','undo-migration','begin-all-in','confirm-all-in','undo-all-in','choose-mortgage','undo-mortgage','choose-risk','draw-token-draft','prepare-swarm','reveal-radar','draw-pokemon','reveal-route','draw-candies','claim','undo-reward','choose-shiny','undo-shiny','choose-redirect-perk','choose-perk-shuffle','choose-chairs','choose-roulette','choose-tax-retaliation','choose-waiver'].includes(body.command));
    const gateChoiceCommand=req.method==='POST'&&['choose-event-gate','reopen-event-gate','restart-event-gates'].includes(body.command);
    if(rewardConfirmation||gateChoiceCommand) {
      const result=(gateChoiceCommand?require('./event-victory-road-choice'):spinCommand?require('./victory-road-roll-commands'):rewardApi).execute(game,rewardUserId,body,nowIso());
      if(!result.ok)return sendJson(res,result.status,{error:result.reason,currentVersion:game.version});
      if(result.duplicate)return sendJson(res,200,{ok:true,duplicate:true,version:game.version});
      declarationUpdateBases.set(result.game,{state:game.state,version:game.version,viewerId:rewardUserId,controlled:JSON.stringify(roomAuthority.controlledTrainerIds(game,rewardUserId))});
      return sendJson(res,200,writeAuthoritativeTimingMutation(result.game,body,'victory-road-reward-updated'));
    }
    const access = req.method==='GET'&&(rewardApi.hostCanConfirm(game,rewardUserId,playerId)||require('./victory-road-roll-commands').hostCanConfirm(game,rewardUserId,playerId))?{ok:true}:authorizeVictoryRoadPlayer(req, game, playerId);
    if (!access.ok) return sendError(res, access.status, access.reason);
    const draftEnabled = process.env.RIVAL_SAGA_ENABLE_VICTORY_ROAD_DRAFT === "1";
    if (req.method === "GET") {
      const qualification = victoryRoadRuntime.qualification(game.state, playerId);
      const payoutBlock = require('./post-payout-boundary').pendingReason(game);
      const earned=require('./victory-road-entitlements').available(game,playerId);
      const forfeited=earned.some(e=>require('./victory-road-entitlements').validForfeiture(game,e));
      return sendJson(res, 200, {
        gameId, version: game.version, draftEnabled,
        publicStage: require('./victory-road-stage').view(game),
        qualification: {...qualification,baseRolls:forfeited?0:qualification.baseRolls,forfeitedBase:forfeited,...(payoutBlock?{ready:false,reason:payoutBlock}:{})},
        eventGateChoice:require('./event-victory-road-choice').currentView(game),entitlements:earned,
        shinyCandidates:rewardApi.shinyCandidates(game.state,playerId).map(p=>({id:p.id,name:p.name||p.species})),
        canUseFlockBonus:roomAuthority.controlledTrainerIds(game,rewardUserId).includes(playerId)&&require('./class-flock-bonus').available(game,playerId),
        canUndoReward:roomAuthority.ownerId(game)===rewardUserId,
        routeChoiceRewards:(game.victoryRoad?.rolls||[]).filter(r=>r.playerId===playerId&&r.resultId===qualification.resultId&&require('./victory-road-route-choices').supported(r)&&(!r.gateAcceptedAt||r.sliceAcceptedAt)).map(r=>({...require('./victory-road-route-choices').view(game.state,r),canUndo:roomAuthority.ownerId(game)===rewardUserId})),
        missingPieceChoices:(game.victoryRoad?.rolls||[]).filter(r=>r.playerId===playerId&&r.resultId===qualification.resultId&&require('./victory-road-missing-piece').supported(r)&&(!r.gateAcceptedAt||r.sliceAcceptedAt)).map(r=>({rollId:r.id,completed:r.rewardStatus==='completed',canUndo:roomAuthority.ownerId(game)===rewardUserId,...require('./victory-road-missing-piece').pool(game.state,r)})),
        discoveryChoices:(game.victoryRoad?.rolls||[]).filter(r=>r.playerId===playerId&&r.resultId===qualification.resultId&&require('./victory-road-discovery').supported(r)&&(!r.gateAcceptedAt||r.sliceAcceptedAt)&&roomAuthority.controlledTrainerIds(game,rewardUserId).includes(playerId)).map(r=>({rollId:r.id,sliceId:r.sliceId,completed:r.rewardStatus==='completed',active:r.discoveryActive,canUndo:roomAuthority.ownerId(game)===rewardUserId,routes:require('./victory-road-discovery').routes(game.state,playerId).filter(route=>r.sliceId!=='deep-expedition'||require('./victory-road-route-choices').routes(game.state,playerId).some(allowed=>allowed.routeId===route.routeId)),candidates:r.discoveryActive?require('./victory-road-discovery').candidates(game.state,r).map(row=>({...row,canUseFlock:r.rewardStatus!=='completed'&&require('./class-flock-bonus').available(game,playerId)&&require('./class-typed-acquisition-pool').matchesType(row.name,'Flying')})):[]})),
        perkRewardOffers:(game.state.perkSystem?.pendingRolls||[]).filter(r=>r.playerId===playerId&&r.victoryRoadSourceId&&!r.claimed).map(r=>({rollId:r.rollId,sourceId:r.victoryRoadSourceId,choices:r.choices})),
        trainingChoices:(game.victoryRoad?.rolls||[]).filter(r=>r.playerId===playerId&&r.resultId===qualification.resultId&&require('./victory-road-training').supported(r)&&(!r.gateAcceptedAt||r.sliceAcceptedAt)).map(r=>({rollId:r.id,gateId:r.gateId,sliceId:r.sliceId,riskMode:r.riskMode,migration:r.sliceId==="migration"?require("./victory-road-migration").view(game,r):null,allIn:r.sliceId==='all-in'?require('./victory-road-all-in-command').view(game,r,rewardUserId):null,mortgageCanUndo:r.sliceId==='mortgage-the-future'&&roomAuthority.ownerId(game)===rewardUserId&&Boolean(game.victoryRoad.mortgagePatches?.[r.id])&&!require('./victory-road-mortgage').reason(game,game.victoryRoad.mortgagePatches[r.id]),placement:r.placement,...(require('./victory-road-dirty-tricks').payment(game,r,rewardUserId)?{dirtyTricks:true}:{}),responsePending:Boolean(r.hostileResponse&&r.rewardStatus!=='completed'),pokemonBatch:r.pokemonBatch,pokemonAcceptedAt:r.pokemonAcceptedAt,completed:r.rewardStatus==='completed',canUndo:!r.hostileResponse&&roomAuthority.ownerId(game)===rewardUserId,...(['new-tricks','forced-trade','roster-roulette'].includes(r.sliceId)?(()=>{try{return {candidates:require(r.sliceId==='roster-roulette'?'./victory-road-roster-roulette':r.sliceId==='forced-trade'?'./victory-road-forced-trade':'./victory-road-new-tricks').candidates(game,r)}}catch(error){return {candidates:[],unavailableReason:error.message}}})():{candidates:r.sliceId==='mortgage-the-future'?require('./victory-road-mortgage').options(game,r):require('./victory-road-training').candidates(game.state,playerId,r.sliceId,r.gateId)})})),
        championPaths:(game.victoryRoad?.rolls||[]).filter(r=>r.playerId===playerId&&r.resultId===qualification.resultId)
          .flatMap(r=>require('./perk-champions-path').view(game,r,roomAuthority.gameplayTrainerIds(game,rewardUserId).includes(playerId),roomAuthority.ownerId(game)===rewardUserId)),
        spinChoices:(game.victoryRoad?.rolls||[]).filter(r=>!r.championPath&&(!r.championSelected||r.pokemonBatch||r.candyBatch||r.tokenDraft)&&r.playerId===playerId&&r.resultId===qualification.resultId&&(!r.riskMode||r.riskMode==='draft')&&(r.stage==='gate-selected'||r.rewardStatus==='pending'&&(r.pokemonBatch||r.candyBatch||r.gateAcceptedAt))).map(r=>{
          const stage=r.tokenDraft?'token-draft':r.pokemonBatch?'pokemon':r.candyBatch?'candy':r.stage==='gate-selected'?'gate':'slice';
          const window=(game.postRollWindows||[]).find(w=>w.source?.kind==='victory-road'&&w.source.rollId===r.id&&w.source.stage===stage);
          const owner=roomAuthority.gameplayTrainerIds(game,rewardUserId).includes(playerId);
          const rerollSources=owner?require('./referee-route-reroll').sources(game.state,playerId):[];
          const pending=game.state.interactionEvents?.find(e=>e.id===window?.pendingEffectId);
          return {...require('./victory-road-lucky-spin').view(game,r,stage,owner,roomAuthority.ownerId(game)===rewardUserId),
            ...require('./victory-road-lucky-batch').view(game,r,stage,owner,roomAuthority.ownerId(game)===rewardUserId),
            ...require('./perk-road-scholar').view(game,r,owner,roomAuthority.ownerId(game)===rewardUserId),breachedGateId:stage==='gate'?r.breachedGateId:undefined,canReopenFestival:stage==='gate'&&Boolean(r.personalGateIds&&r.gateAcceptedAt&&!r.tokenWheel)&&roomAuthority.ownerId(game)===rewardUserId,personalGateIds:stage==='gate'&&!r.gateAcceptedAt?r.personalGateIds:undefined,festivalOwner:owner,canPayRoadToll:stage==='gate'&&owner&&require('./victory-road-toll').available(game,r),canUndoRoadToll:stage==='gate'&&roomAuthority.ownerId(game)===rewardUserId&&require('./victory-road-toll').reversible(game,r),mortgageToken:Boolean(r.mortgageParentId&&r.sliceId==="normal-token-combined"),tokenDraft:r.tokenDraft,tokenWheel:r.tokenWheel,canUndoLoad:roomAuthority.ownerId(game)===rewardUserId,needsTarget:owner&&stage==='pokemon'&&window?.status==='responding'&&pending?.payload?.optionIndex===undefined,rollId:r.id,gateId:r.gateId,sliceId:r.sliceId,canDraw:owner,stage,pokemonBatch:r.pokemonBatch,candyBatch:r.candyBatch,status:r.choiceEventId&&stage==='gate'?'accepted':window?.status||'decision',rerollSources,tokenId:rerollSources[0]?.id||''};
        }),
        rolls: (game.victoryRoad?.rolls || []).filter(roll => roll.playerId === playerId).map(r=>({...require('./perk-road-scholar').publicRoll(r),tokenContractOffers:r.gateId==='token'&&r.sliceId==='token-contract'&&r.sliceAcceptedAt?require('./victory-road-token-contract').pool():undefined,tokenDraftOffers:r.tokenDraft?.map(id=>({id,name:require('./token-shop-data').find(t=>t.id===id)?.name||'Unavailable Token'}))}))
      });
    }
    if (body.command !== "start" || typeof body.requestId !== "string" || !body.requestId.trim() || body.requestId.length > 160) {
      return sendError(res, 400, "A start command and requestId (1–160 characters) are required.");
    }
    const result = victoryRoadLedger.startTurn(game, body, {
      random: () => randomBytes(6).readUIntBE(0, 6) / 281474976710656,
      now: nowIso(),
      requireLivePool: !draftEnabled
    });
    if (!result.ok) return sendJson(res, result.status, { error: result.reason, currentVersion: game.version });
    if (result.duplicate) return sendJson(res, 200, { ok: true, duplicate: true, roll: require('./perk-road-scholar').publicRoll(result.roll), version: game.version });
    trainerControl.recordDecision(game, rewardUserId, result.roll.playerId, "started Victory Road", nowIso());
    if(roomAuthority.controlledTrainerIds(game,rewardUserId).includes(result.roll.playerId))recordPainterDecision(game,body,result.roll.playerId);
    game.victoryRoad = result.ledger;
    game.version = Number(game.version || 0) + 1;
    game.updatedAt = nowIso();
    writeGame(game);
    broadcast(game.id, { type: "state-updated", gameId, version: game.version, updatedAt: game.updatedAt, clientId: body.clientId || "" });
    return sendJson(res, 201, { ok: true, roll: require('./perk-road-scholar').publicRoll(result.roll), version: game.version });
  }

  const destinationCommitMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/action-destination-commits$/);
  if (destinationCommitMatch && req.method === "POST") {
    const gameId = safeGameId(destinationCommitMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    if (!body.playerId || !body.locationId || !body.serviceId || !body.requestId) {
      return sendError(res, 400, "playerId, locationId, serviceId, and requestId are required.");
    }
    const game = readGame(gameId);
    if (!isPlainObject(game.state)) return sendError(res, 409, "The game has no authoritative state.");
    if (game.state.gymOpening?.status === 'pending') return sendError(res, 409, 'Finish Gym opening before taking an Action.');
    if (game.state.openingFlow && game.state.openingFlow.stage !== 'complete') return sendError(res,409,'Finish the combined opening first.');
    const gymState = provisionalDeclarationRuntime.actionGymState(game.state, { create: true });
    const access = authorizeActionPlayer(req, game, body.playerId);
    if (!access.ok) return sendError(res, access.status, access.reason);
    if (gymState.destinationCommit?.requestId && gymState.destinationCommit.requestId === String(body.requestId || "")) {
      return sendJson(res, 200, sanitizeSharedGamePayloadForDelivery({
        ok: true, duplicate: true, commit: gymState.destinationCommit, version: game.version, state: game.state
      }));
    }
    const conflict = gameStateVersionConflict(game, body.expectedVersion);
    if (conflict) return sendJson(res, conflict.status, conflict.payload);
    const reserved = provisionalDeclarationRuntime.reserveDestination(game.state, body, nowIso(), {
      actionsPerPlayer: 3,
      isBlocking: interactionSituationLifecycle.isBlocking,
      baseVisitCost: body.locationId === 'bulletin-board' && require('./bulletin-lifecycle').freeVisitSource(game.state,body.playerId) ? 0 : 1,
      allowAnyActionPlayer: Boolean(game.state.testingTools?.freeMode || game.state.testingTools?.ignoreTurnOrder)
    });
    if (!reserved.ok) {
      return sendJson(res, 409, sanitizeSharedGamePayloadForDelivery({
        error: "control-timing-closed",
        reason: reserved.reason,
        currentVersion: game.version,
        currentSituation: reserved.timing?.pending || null,
        state: game.state
      }));
    }
    trainerControl.recordDecision(game, access.user?.id, body.playerId, "started an Action", nowIso());
    const payload = writeAuthoritativeTimingMutation(game, body, "action-destination-committed");
    payload.commit = reserved.commit;
    return sendJson(res, 201, payload);
  }

  const destinationReleaseMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/action-destination-commits\/([^/]+)\/release$/);
  if (destinationReleaseMatch && req.method === "POST") {
    const gameId = safeGameId(destinationReleaseMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    const game = readGame(gameId);
    const access = authorizeActionPlayer(req, game, provisionalDeclarationRuntime.actionGymState(game.state)?.destinationCommit?.playerId);
    if (!access.ok) return sendError(res, access.status, access.reason);
    if (!isPlainObject(game.state)) return sendError(res, 409, "The game has no authoritative state.");
    const conflict = gameStateVersionConflict(game, body.expectedVersion);
    if (conflict) return sendJson(res, conflict.status, conflict.payload);
    if(game.state && provisionalDeclarationRuntime.actionGymState(game.state)?.destinationCommit?.locationId==='estate-office' &&
      require('./temporary-action-shelter').locked(game,destinationReleaseMatch[2])){
      return sendError(res,409,'Undo the Rescue Shelter declaration before cancelling this visit.');
    }
    const released = provisionalDeclarationRuntime.releaseDestination(
      game.state,
      destinationReleaseMatch[2],
      nowIso(),
      body.reason || "The selected Action destination did not start."
    );
    if (!released.ok) {
      return sendJson(res, 409, {
        error: released.reason,
        reason: released.reason === "destination-operation-started"
          ? "The Action operation already started and cannot be released as an unstarted destination."
          : "The Action destination reservation no longer exists.",
        currentVersion: game.version,
        state: game.state
      });
    }
    trainerControl.recordDecision(game, access.user?.id, released.commit?.playerId, "cancelled an Action reservation", nowIso());
    const payload = writeAuthoritativeTimingMutation(game, body, "action-destination-released");
    payload.commit = released.commit;
    payload.duplicate = Boolean(released.duplicate);
    return sendJson(res, 200, payload);
  }

  const destinationCompleteMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/action-destination-commits\/([^/]+)\/complete$/);
  if (destinationCompleteMatch && req.method === "POST") {
    const gameId = safeGameId(destinationCompleteMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    const game = readGame(gameId);
    if (!isPlainObject(game.state)) return sendError(res, 409, "The game has no authoritative state.");
    const gymState = provisionalDeclarationRuntime.actionGymState(game.state, { create: true });
    const current = gymState.destinationCommit;
    // Free appraisal visits include a colon. Match the browser's encoded ID on both finish and retry.
    let commitId;
    try { commitId = decodeURIComponent(destinationCompleteMatch[2]); }
    catch { return sendError(res, 400, "Invalid Action destination ID."); }
    // A normal post-visit save may clear the current destination. Its saved
    // completion decision still proves retries for the same completed visit.
    const completed = current?.id === commitId ? null : (game.undoFoundation?.decisions || []).findLast(row =>
      row.type === "undoActionCompletion" && row.status === "available"
      && row.series === game.state.series && Number(row.gym) === Number(game.state.gym)
      && row.afterGym?.destinationCommit?.id === commitId);
    const commit = completed?.afterGym.destinationCommit || current;
    const access = authorizeActionPlayer(req, game, commit?.playerId);
    if (!access.ok) return sendError(res, access.status, access.reason);
    if (!commit || commit.id !== commitId) {
      return sendJson(res, 409, { error: "destination-missing", reason: "The Action destination is no longer active.", currentVersion: game.version, state: game.state });
    }
    const operation = (gymState.actionOperations || []).find((entry) => entry.id === commit.operationId);
    if ((operation?.linkedFeatureType === "department-store" || operation?.locationId === "battle-tent" || operation?.locationId === "pokemon-center" || operation?.locationId === "graveyard" || operation?.locationId === "gamecorner" || operation?.locationId === "ranger-base" || operation?.locationId === "legacy-access" || operation?.locationId === "bulletin-board")
      && !roomAuthority.gameplayTrainerIds(game, requestAuthenticatedUser(req)?.id || "").includes(operation.playerId)
      && roomAuthority.linked(game)) {
      return sendError(res, 403, "Only the Trainer's account can finish this visit.");
    }
    if (!operation || (body.operationId && operation.id !== body.operationId)) {
      return sendJson(res, 409, { error: "operation-missing", reason: "The linked Action operation no longer matches this destination.", currentVersion: game.version, state: game.state });
    }
    if (commit.status === provisionalDeclarationRuntime.DESTINATION_STATES.COMPLETED && operation.status === "completed") {
      return sendJson(res, 200, sanitizeSharedGamePayloadForDelivery({ ok: true, duplicate: true, commit, operation, version: game.version, state: game.state }));
    }
    if (completed) return sendError(res, 409, "This Action completion is no longer current.");
    const conflict = gameStateVersionConflict(game, body.expectedVersion);
    if (conflict) return sendJson(res, conflict.status, conflict.payload);
    if (commit.status !== provisionalDeclarationRuntime.DESTINATION_STATES.RESOLVING || operation.status !== "resolving") {
      return sendJson(res, 409, { error: "operation-not-resolving", reason: "The Action operation is not awaiting completion.", currentVersion: game.version, state: game.state });
    }
    const blocker = actionOperationReadiness.completionBlockReason(game.state, operation);
    if (blocker) return sendJson(res, 409, { error: "location-choice-open", reason: blocker, currentVersion: game.version });
    const beforeCompletion = structuredClone(game.state);
    const linkedSession = actionOperationReadiness.linkedSession(game.state, operation);
    const completedAt = nowIso();
    if (linkedSession) {
      linkedSession.actionOperationReady = true;
      linkedSession.actionOperationFinishedAt = completedAt;
      if(operation.linkedFeatureType!=="bulletin-board")linkedSession.status = "completed";
      linkedSession.completedAt ||= completedAt;
      if (linkedSession.locationId === "battle-tent") { linkedSession.expiredTrainingCredit = linkedSession.trainingCredit || 0; linkedSession.trainingCredit = 0; }
      if (linkedSession.locationId === "gamecorner" && linkedSession.houseCredit !== undefined) { linkedSession.expiredHouseCredit = linkedSession.houseCredit; linkedSession.houseCredit = 0; }
    }
    operation.status = "completed";
    operation.completedAt = completedAt;
    operation.completionReason = "location-session-finished";
    commit.status = provisionalDeclarationRuntime.DESTINATION_STATES.COMPLETED;
    commit.completedAt = completedAt;
    if (gymState.activeActionOperationId === operation.id) gymState.activeActionOperationId = "";
    const visit = (gymState.playerVisits?.[operation.playerId] || []).find((entry) => entry.id === operation.visitId);
    if (visit) visit.actionOperationStatus = "completed";
    if (beforeCompletion) require("./action-completion-undo.js").capture(beforeCompletion, game, operation, completedAt);
    trainerControl.recordDecision(game, access.user?.id, operation.playerId, "finished an Action", nowIso());
    const payload = writeAuthoritativeTimingMutation(game, body, "action-destination-completed");
    // Completion also creates authoritative undo history. Deliver the state
    // with its version so the next client save cannot omit that history.
    payload.commit = commit;
    payload.operation = operation;
    payload.linkedSession = linkedSession || null;
    return sendJson(res, 200, payload);
  }

  const provisionalMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/provisional-declarations(?:\/([^/]+)(?:\/(draft|confirm|withdraw|release|rollback))?)?$/);
  if (provisionalMatch) {
    const gameId = safeGameId(provisionalMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    let declarationId;
    try { declarationId = decodeURIComponent(provisionalMatch[2] || ""); }
    catch { return sendError(res, 400, "Invalid declaration identifier."); }
    const operation = String(provisionalMatch[3] || "");
    const body = await readBody(req);
    const game = readGame(gameId, { beforeSettlement: record => {
      if (req.headers.prefer !== 'return=referee-update' || !['', 'draft', 'confirm'].includes(operation)
        || body.updateBaseVersion !== record.version) return;
      const viewerId = requestAuthenticatedUser(req)?.id || '';
      const baseline = gameRecordStore.read(gamePath(gameId), { lazy: true });
      if (baseline.version !== record.version) return;
      declarationUpdateBases.set(record, { state: baseline.state, version: record.version, viewerId,
        controlled: JSON.stringify(roomAuthority.controlledTrainerIds(record, viewerId)) });
    } });
    if (res.playerDraftContext) res.playerDraftContext.snapshot = game;
    if (operation === 'rollback' && req.method === 'GET') {
      if (!userCanAdminGame(requestAuthenticatedUser(req)?.id, gameId)) return sendError(res, 403, 'Host access is required to inspect rollback history.');
      const activity = game.state?.interactionEvents?.find(entry => entry.id === declarationId);
      if (!activity?.payload?.tokenDeclarationUndo) return sendError(res, 404, 'Declaration rollback not found.');
      if (privateForesightRollback(activity.payload))
        return sendError(res, 403, 'Reverse Foresight through the Activity Log.');
      try {
        return sendJson(res, 200, sanitizeSharedGamePayloadForDelivery({ version: game.version,
          snapshot: require('./declaration-rollback.js').resolve(game, activity.payload.tokenDeclarationUndo) }));
      } catch (error) { return sendError(res, 409, error.message); }
    }
    if (operation !== "release") {
      const access = authorizeActionPlayer(req, game, body.declaringPlayerId);
      if (!access.ok) return sendError(res, access.status, access.error);
    }
    if (!isPlainObject(game.state)) return sendError(res, 409, "The game has no authoritative state.");
    game.state.interactionEvents ||= [];

    if (!declarationId && req.method === "POST") {
      const opening = game.state.openingFlow;
      if (opening && opening.stage !== 'complete' && (opening.stage !== 'pre-gym' || opening.currentPlayerId !== body.declaringPlayerId)) return sendError(res,409,'Wait for your pre-Gym decision window.');
      const claimKey = String(body.claimKey || "");
      const requestedDeclarationId = String(body.declarationId || "");
      const existing = game.state.interactionEvents.find((entry) => {
        if (requestedDeclarationId && entry.id === requestedDeclarationId) return true;
        return claimKey
          && entry.payload?.claimKey === claimKey
          && provisionalDeclarationRuntime.isProvisionalActivity(entry);
      });
      if (existing) {
        return sendJson(res, 200, sanitizeSharedGamePayloadForDelivery({
          ok: true, duplicate: true, activity: existing, version: game.version, state: game.state
        }));
      }
      const conflict = gameStateVersionConflict(game, body.expectedVersion);
      if (conflict) return sendJson(res, conflict.status, conflict.payload);
      if(game.martyrdomWindow)return sendError(res,409,'Finish the Martyrdom decision before declaring another effect.');
      const exact = serverExactTokenRecord(game.state, body.declaringPlayerId, body.inventoryRecordId, body.effectContractId);
      if (!exact.ok) return sendJson(res, 409, { error: "illegal-effect-claim", reason: exact.reason, currentVersion: game.version });
      if (!["purge-curse","parting-shot"].includes(exact.definition.id) && (!exact.definition.usesControlTiming || exact.definition.isResponse || !exact.definition.timingWindows.includes("actionOpen"))) {
        return sendJson(res, 409, { error: "illegal-effect-claim", reason: "This exact effect is not legal in ordinary Action Control Timing.", currentVersion: game.version });
      }
      const ceasefireReason=tokenControlEffects.ceasefireTokenReason(game.state,exact.definition);
      if(ceasefireReason)return sendJson(res,409,{error:'illegal-effect-claim',reason:ceasefireReason,currentVersion:game.version});
      if (!serverDeclarationHasConstructiblePath(game.state, exact.player.id, exact.definition)) {
        return sendJson(res, 409, { error: "illegal-effect-claim", reason: "This effect has no constructible legal declaration path right now.", currentVersion: game.version });
      }
      const ordinaryTiming = serverB1OrdinaryTiming(game.state, exact.definition.id, "", exact.player.id, game.serverLockedTeams, exact.item.id);
      const timing = ordinaryTiming || provisionalDeclarationRuntime.controlTimingStatus(game.state, {
        actionsPerPlayer: 3,
        isBlocking: interactionSituationLifecycle.isBlocking
      });
      if (!timing.open) {
        return sendJson(res, 409, sanitizeSharedGamePayloadForDelivery({
          error: "control-timing-closed",
          reason: timing.reason,
          currentVersion: game.version,
          currentSituation: timing.pending || null,
          state: game.state
        }));
      }
      const interruptedPlayer = (game.state.players || []).find((player) => player.id === timing.decision.currentPlayerId);
      const activity = provisionalDeclarationRuntime.createActivity({
        declarationId: String(body.declarationId || `provisional-${randomUUID()}`),
        claimKey,
        declaringPlayerId: exact.player.id,
        declaringPlayerName: exact.player.name,
        effectContractId: exact.definition.id,
        effectName: exact.definition.name,
        inventoryRecordId: exact.item.id,
        series: game.state.series,
        gym: game.state.gym,
        interruptedActionPlayerId: timing.decision.currentPlayerId,
        interruptedActionPlayerName: interruptedPlayer?.name,
        interruptedContinuation: {
          series: game.state.series,
          gym: Number(game.state.gym || 1),
          phase: "action",
          actionPlayerId: timing.decision.currentPlayerId,
          actionNumber: timing.decision.actionNumber,
          selectedLocationId: timing.decision.gymState?.selectedLocationId || ""
        },
        timingContext: {
          type: "actionOpenControl",
          phase: "action",
          series: game.state.series,
          gym: Number(game.state.gym || 1),
          actionPlayerId: timing.decision.currentPlayerId,
          actionNumber: timing.decision.actionNumber
        },
        draftSelections: body.draftSelections || {}
      }, nowIso());
      if (ordinaryTiming && !ordinaryTiming.provisionalDestinationRace) {
        const label = { gymStartPreparationControl: "Gym preparation", actionOpenControl: "Action", teamBuilding: "Team Building", shop: "Shopping", postBattleControl: "Post-Battle", teamPreview: "Team Preview", sabotageCurseWindow: "Sabotage" }[ordinaryTiming.context];
        activity.phase = ordinaryTiming.phase;
        activity.message = `${exact.player.name} is declaring ${exact.definition.name} during ${label}.`;
        activity.payload.interruptedActionPlayerId = "";
        activity.payload.interruptedContinuation = { series: game.state.series, gym: Number(game.state.gym), phase: activity.phase };
        activity.payload.timingContext = { type: ordinaryTiming.context, phase: activity.phase, series: game.state.series, gym: Number(game.state.gym), authoritativeOrdinaryControl: true };
        activity.situation.blockingReason = `${label} is paused for this declaration.`;
        activity.situation.resumesAfter = `Return to ${label}.`;
        const mysticChoice=body.mysticForesight===true&&exact.definition.id==='foresight-curse'&&!exact.perk&&
          require('./class-mystic-foresight').source(game.state,exact.player.id);
        if(!mysticChoice&&ordinaryTiming.context==='teamPreview'&&require('./perk-preview-curse').permission(game.state,exact.player.id,exact.definition,exact.item.id)){
          activity.payload.previewCurse=true;
          if(exact.perk==='toxic-haze'){
            activity.payload.previewIds=require('./perk-preview-curse').targets(game);
            if(!activity.payload.previewIds.length)return sendError(res,409,'No revealed Pokémon are available.');
            activity.payload.toxicAssignmentId=exact.assignment.id;
          }
        }else if (exact.definition.id === 'foresight-curse' && ordinaryTiming.context === 'teamPreview')
          activity.payload.mysticForesightInstanceId = require('./class-mystic-foresight').source(game.state,exact.player.id).instanceId;
      }
      if(exact.perk){
        if((ordinaryTiming?.context==='teamPreview'&&!activity.payload.previewCurse)||(exact.perk==='the-move-deleter'&&ordinaryTiming?.context!=='teamBuilding'))
          return sendError(res,409,'This Perk is unavailable in that window.');
        activity.payload.fundingPerk=exact.perk;
      }
      activity.eventOrder = serverNextEventOrder(game.state);
      game.state.interactionEvents.unshift(activity);
      if (exact.definition.id === "taunt") activity.payload.tauntChoices = require("./taunt-runtime.js").choices(game.state, exact.player.id, activity.id, game);
      game.state.liveTable = { ...(game.state.liveTable || {}), enabled: true, currentPendingEventId: activity.id };
      return sendJson(res, 201, writeAuthoritativeTimingMutation(game, body, "provisional-declaration-claimed", activity));
    }

    const activity = game.state.interactionEvents.find((entry) => entry.id === declarationId);
    if (!activity) return sendError(res, 404, "Provisional declaration not found.");

    if (operation === "draft" && req.method === "PUT") {
      if (String(activity.payload?.declaringPlayerId || "") !== String(body.declaringPlayerId || "")) {
        return sendError(res, 403, "Only the declaring player may update this declaration draft.");
      }
      const updated = provisionalDeclarationRuntime.updateDraft(activity, body.draftSelections, body.expectedDeclarationRevision, nowIso());
      if (!updated.ok) {
        return sendJson(res, 409, sanitizeSharedGamePayloadForDelivery({
          error: updated.reason, currentRevision: updated.currentRevision, currentVersion: game.version, activity
        }));
      }
      const payload = writeAuthoritativeTimingMutation(game, body, "provisional-declaration-draft", activity);
      payload.declarationRevision = updated.revision;
      return sendJson(res, 200, payload);
    }

    if (operation === "confirm" && req.method === "POST") {
      if (activity.payload?.declarationStage === provisionalDeclarationRuntime.DECLARATION_STAGES.CONFIRMED) {
        return sendJson(res, 200, sanitizeSharedGamePayloadForDelivery({
          ok: true, duplicate: true, activity, version: game.version, state: game.state
        }));
      }
      const conflict = gameStateVersionConflict(game, body.expectedVersion);
      if (conflict) return sendJson(res, conflict.status, conflict.payload);
      if (!provisionalDeclarationRuntime.isProvisionalActivity(activity)) {
        return sendJson(res, 409, { error: "not-provisional", reason: "This declaration is no longer awaiting confirmation.", currentVersion: game.version });
      }
      if (String(activity.payload.declaringPlayerId) !== String(body.declaringPlayerId || "")) {
        return sendError(res, 403, "Only the declaring player may confirm this declaration.");
      }
      const currentDeclarationRevision = Math.max(1, Number(activity.payload.declarationRevision || 1));
      if (Number(body.expectedDeclarationRevision) !== currentDeclarationRevision) {
        return sendJson(res, 409, sanitizeSharedGamePayloadForDelivery({
          error: "declaration-revision-conflict", currentRevision: currentDeclarationRevision,
          currentVersion: game.version, activity
        }));
      }
      if (activity.payload?.tauntParentId) {
        const lineage = require("./taunt-runtime.js").lineageReason(game, activity);
        if (lineage) return sendError(res, 409, lineage);
      }
      if (activity.payload?.tauntParentId && activity.payload.effectContractId === "ditto-token") {
        const legal = require("./taunt-runtime.js").available(game.state, body.declaringPlayerId,
          activity.payload.exactInventoryRecordId, { excludeActivityId: activity.id, game });
        if (!legal.ok) return sendError(res, 409, `${legal.reason} Release this unavailable forced use to resume.`);
        const draft = provisionalDeclarationRuntime.normalizeDraftSelections(body.draftSelections);
        const before = structuredClone(activity), prepared = structuredClone(game);
        const pending = prepared.state.interactionEvents.find(row => row.id === activity.id);
        pending.status = "resolved";
        pending.payload.declarationStage = "confirmed";
        pending.payload.mutationState = "completed";
        pending.payload.resolutionResult = "resolved";
        if (prepared.state.liveTable?.currentPendingEventId === activity.id) prepared.state.liveTable.currentPendingEventId = "";
        const result = require("./inventory-commands.js").execute(prepared, requestAuthenticatedUser(req)?.id || "", {
          command: "ditto", playerId: body.declaringPlayerId, inventoryId: activity.payload.exactInventoryRecordId,
          definitionId: draft.resourceDefinitionId || draft.targetText, requestId: `taunt-ditto:${randomUUID()}`, expectedVersion: game.version
        }, nowIso());
        if (!result.ok) return sendError(res, result.status, result.error);
        result.game.undoFoundation.decisions.at(-1).forcedTauntDeclaration = before;
        result.game.version = game.version;
        const completed = result.game.state.interactionEvents.find(row => row.id === activity.id);
        completed.resolution = "resolved";
        completed.resolvedAt = nowIso();
        completed.situation = { ...completed.situation, status: "resolved", requiredAction: "", blockingReason: "" };
        require('./taunt-runtime').advance(result.game,completed,completed.resolvedAt);
        return sendJson(res, 200, writeAuthoritativeTimingMutation(result.game, body, "taunt-ditto-confirmed", completed));
      }
      const confirmed = confirmServerProvisionalDeclaration(game, activity, body);
      if (!confirmed.ok) {
        if(confirmed.sanctuaryQuote)return sendJson(res,409,{error:confirmed.error,sanctuaryQuote:confirmed.sanctuaryQuote});
        return sendJson(res, 409, sanitizeSharedGamePayloadForDelivery({
          error: confirmed.error, reason: confirmed.reason, currentVersion: game.version, activity
        }));
      }
      if(exactPurge(activity)){
        const declarationVersion=game.version;
        const advanced=require('./referee-auto-resolution').advance(game,activity.id);
        if(advanced.waiting)return sendError(res,409,advanced.error||'Purge could not finish its declaration.');
        Object.assign(game,advanced.game);game.version=declarationVersion;Object.assign(activity,game.state.interactionEvents.find(e=>e.id===activity.id));
      }
      trainerControl.recordDecision(game, requestAuthenticatedUser(req)?.id, body.declaringPlayerId, "confirmed an effect", nowIso());
      if (activity.payload.timingContext?.type === 'gymStartPreparationControl')
        require('./opening-flow-commands').recordControl(game, activity.payload.declaringPlayerId);
      const payload = writeAuthoritativeTimingMutation(game, body, "provisional-declaration-confirmed", activity);
      payload.consumption = confirmed.consumption;
      return sendJson(res, 200, payload);
    }

    if (["withdraw", "release"].includes(operation) && req.method === "POST") {
      if (operation === "release" && !userCanAdminGame(requestAuthenticatedUser(req)?.id, gameId)) {
        return sendError(res, 403, "Host access is required to release an abandoned declaration.");
      }
      if (operation === "withdraw" && String(activity.payload?.declaringPlayerId || "") !== String(body.declaringPlayerId || "")) {
        return sendError(res, 403, "Only the declaring player may withdraw this declaration.");
      }
      if (activity.payload?.declarationStage === provisionalDeclarationRuntime.DECLARATION_STAGES.WITHDRAWN) {
        return sendJson(res, 200, sanitizeSharedGamePayloadForDelivery({
          ok: true, duplicate: true, activity, version: game.version, state: game.state
        }));
      }
      const conflict = gameStateVersionConflict(game, body.expectedVersion);
      if (conflict) return sendJson(res, conflict.status, conflict.payload);
      if (activity.payload?.tauntParentId) {
        const forced = require("./taunt-runtime.js").available(game.state, activity.payload.declaringPlayerId,
          activity.payload.exactInventoryRecordId, { excludeActivityId: activity.id, game });
        const lineage = require("./taunt-runtime.js").lineageReason(game, activity);
        if (lineage && operation !== "release") return sendError(res, 409, lineage);
        if (forced.ok && !lineage) return sendError(res, 409, "Taunt requires this Token to be used. Complete its normal choices; it cannot be withdrawn while a legal use remains.");
        activity.payload.tauntFailureReason = lineage || forced.reason;
      }
      const withdrawn = provisionalDeclarationRuntime.markWithdrawn(
        activity,
        nowIso(),
        operation === "release" ? "Host released an abandoned unconfirmed declaration." : "Player withdrew before confirmation."
      );
      if (!withdrawn.ok) return sendJson(res, 409, { error: withdrawn.reason, reason: "Only an unconfirmed declaration may be withdrawn." });
      if (game.state.liveTable?.currentPendingEventId === activity.id) game.state.liveTable.currentPendingEventId = "";
      require('./taunt-runtime').advance(game,activity,nowIso());
      return sendJson(res, 200, writeAuthoritativeTimingMutation(
        game,
        body,
        operation === "release" ? "provisional-declaration-released" : "provisional-declaration-withdrawn",
        activity
      ));
    }

    return sendError(res, 405, "Unsupported provisional declaration request.");
  }

  const tokenArtMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/token-art\/([^/]+)(?:\/image)?$/);
  if (tokenArtMatch) {
    const gameId = safeGameId(tokenArtMatch[1]);
    const key = tokenArtKey(tokenArtMatch[2]);
    const imageRequest = url.pathname.endsWith("/image");
    if (imageRequest && req.method === "GET") {
      const record = readTokenArt(gameId, key);
      const src = String(record?.setting?.src || "");
      const match = src.match(/^data:([^;,]+);base64,(.+)$/);
      if (!match) return sendError(res, 404, "Token art image not found");
      if (hostedBeta && !/^image\/(png|jpeg|webp|gif)$/i.test(match[1])) return sendError(res, 404, 'Unsupported Token artwork.');
      const buffer = Buffer.from(match[2], "base64");
      res.writeHead(200, {
        "content-type": match[1] || "image/png",
        "cache-control": "no-cache",
        "access-control-allow-origin": hostedBeta?.origin || "*",
        "x-content-type-options": "nosniff"
      });
      res.end(buffer);
      return;
    }
    if (!imageRequest && req.method === "PUT") {
      if (hostedBeta && !userCanAdminGame(requestAuthenticatedUser(req)?.id, gameId)) return sendError(res, 403, 'Host access is required to change Token artwork.');
      const body = await readBody(req);
      const setting = body?.setting && typeof body.setting === "object" ? body.setting : {};
      if (hostedBeta && !/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(String(setting.src || ''))) return sendError(res, 400, 'Upload PNG, JPEG, WebP or GIF artwork.');
      writeTokenArt(gameId, key, setting);
      return sendJson(res, 200, {
        ok: true,
        key,
        setting: {
          ...setting,
          src: String(setting.src || "").startsWith("data:")
            ? `${tokenArtImageUrl(gameId, key)}?v=${Date.now()}`
            : String(setting.src || "")
        }
      });
    }
    return sendError(res, 405, "Unsupported token art request");
  }
  const presenceMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/presence\/activity$/);
  if (presenceMatch) {
    const gameId = safeGameId(presenceMatch[1]);
    if (req.method !== "POST") return sendError(res, 405, "Unsupported presence activity request");
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    const game = readGame(gameId);
    const normalized = v2RoutePublicActivityFromBody(game, body || {});
    if (!normalized.ok) return sendError(res, normalized.status || 400, normalized.error || "Invalid public activity.");
    broadcast(game.id, {
      type: "v2-route-public-activity",
      gameId: game.id,
      clientId: body.clientId || "",
      activity: normalized.activity
    });
    return sendJson(res, 202, { ok: true, activity: normalized.activity });
  }

  const refereeAdvanceMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/referee\/advance$/);
  if (refereeAdvanceMatch && req.method === 'POST') {
    const gameId = safeGameId(refereeAdvanceMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, 'Game not found.');
    const body = await readBody(req), game = readGame(gameId);
    if (roomAuthority.linked(game)) {
      const user = requestAuthenticatedUser(req);
      if (!user) return sendError(res, 401, 'Log in to continue this event.');
      if (!roomAuthority.controlledTrainerIds(game, user.id).length) return sendError(res, 403, 'A room Trainer is required.');
    }
    if (!require('./referee-legacy-authority.js').hasAuthoritativeDeclaration(game, body.activityId)) return sendError(res, 409, 'This event needs verified server declaration records.');
    // Automatic progress has no player-supplied choices. A stale poll is a
    // read-only refresh request, not permission to resolve against newer state.
    if (body.expectedVersion !== game.version) return sendJson(res, 200, { version: game.version, steps: [], waiting: 'refresh' });
    const result = require('./referee-auto-resolution.js').advance(game, body.activityId);
    if (result.steps.length) {
      writeGame(result.game,{bulletinSource:game});
      broadcast(gameId, { type: 'state-updated', gameId, version: result.game.version, clientId: body.clientId || '' });
    }
    return sendJson(res, 200, { version: result.game.version, steps: result.steps, waiting: result.waiting, error: result.error, resumeRequired: result.resumeRequired });
  }

  const refereePassMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/referee\/(pass|resolve|resolve-response|respond)$/);
  if (refereePassMatch && req.method === "POST") {
    const gameId = safeGameId(refereePassMatch[1]);
    if (!fs.existsSync(gamePath(gameId))) return sendError(res, 404, "Game not found.");
    const body = await readBody(req);
    const game = readGame(gameId);
    if (!(game.state?.players || []).some(player => player.id === body.playerId)) return sendError(res, 400, "Trainer not found.");
    let hostActor = null;
    if (roomAuthority.linked(game) || body.hostDecision === true) {
      const user = requestAuthenticatedUser(req);
      if (!user) return sendError(res, 401, "Log in to respond for your Trainer.");
      if (body.hostDecision === true && refereePassMatch[2] === "pass" && roomAuthority.ownerId(game) === user.id) hostActor = user;
      else if (body.hostDecision === true || !roomAuthority.gameplayTrainerIds(game, user.id).includes(body.playerId)) return sendError(res, 403, "You cannot respond for this Trainer.");
      else if (roomAuthority.activeControl(game)?.playerId === body.playerId) hostActor = user;
    }
    if (!require("./referee-legacy-authority.js").hasAuthoritativeDeclaration(game, body.activityId)) {
      if (!(game.state.interactionEvents || []).some(event => event.id === body.activityId)) {
        return sendError(res, 409, "This interaction is no longer available. Check the current Referee window.");
      }
      return sendError(res, 409, "This legacy Token chain has no verified server declaration. Preserve the save for recovery; it cannot be resumed from client-supplied records.");
    }
    if(require('./class-sage-sabotage').pending(game))return sendError(res,409,'Resolve Intercession before responding to the Curse.');
    const result = refereePassMatch[2] === "respond"
      ? require("./referee-response-command.js").apply(game, body)
      : refereePassMatch[2] === "resolve-response"
      ? require("./referee-response-resolution.js").apply(game, body)
      : refereePassMatch[2] === "resolve"
      ? require("./referee-resolution-command.js").apply(game, body)
      : require("./referee-pass-command.js").apply(game, body, nowIso(), hostActor);
    if (!result.ok) return sendError(res, result.status, result.error);
    if (!result.duplicate) {
      if (hostActor && refereePassMatch[2] !== "pass") trainerControl.recordDecision(result.game, hostActor.id, body.playerId, "made a Referee decision", nowIso());
      if(!hostActor && ['pass','respond'].includes(refereePassMatch[2]))recordPainterDecision(result.game,body,body.playerId,result.game.undoFoundation?.decisions?.at(-1)?.id);
      writeGame(result.game,{bulletinSource:game});
      broadcast(gameId, { type: "state-updated", gameId, version: result.game.version, clientId: body.clientId || "" });
    }
    if (res.playerDraftContext) res.playerDraftContext.snapshot = result.game;
    const refereeUpdate = refereePassMatch[2] === "pass"
      ? require("./referee-pass-update.js").create(game, result.game, body, result.duplicate) : null;
    return sendJson(res, 200, sanitizeSharedGamePayloadForDelivery({
      response: result.response, resolution: result.resolution, duplicate: result.duplicate, version: result.game.version,
      ...(refereeUpdate ? { refereeUpdate } : {}),
      activity: result.game.state.interactionEvents.find(entry => entry.id === body.activityId)
    }));
  }

  const gameMatch = url.pathname.match(/^\/api\/games\/([^/]+)(?:\/(state|events|activity)(?:\/([^/]+)(?:\/(responses|status))?)?)?$/);
  if (!gameMatch) return sendError(res, 404, "Not found");
  const gameId = safeGameId(gameMatch[1]);
  const resource = gameMatch[2] || "";
  const resourceId = gameMatch[3] || "";
  const subresource = gameMatch[4] || "";

  if ((req.method === "GET" || req.method === "HEAD") && !fs.existsSync(gamePath(gameId))) {
    return sendError(res, 404, "Game not found.");
  }

  if (resource === "events" && req.method === "GET") {
    const game = readGame(gameId);
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "private, no-store",
      connection: "keep-alive",
      "access-control-allow-origin": hostedBeta?.origin || "*"
    });
    res.write(`data: ${JSON.stringify({ type: "connected", gameId, version: game.version })}\n\n`);
    const clients = sseClients.get(gameId) || new Set();
    clients.version = game.version;
    clients.add(res);
    sseClients.set(gameId, clients);
    // Advertise only the committed revision, even if a notification was lost.
    const heartbeat = setInterval(() => {
      const data = JSON.stringify({ type: "heartbeat", version: clients.version });
      if (!res.destroyed && !res.writableEnded && !res.write("data: " + data + "\n\n")) res.destroy();
    }, 10000);
    req.on("close", () => {
      if (heartbeat) clearInterval(heartbeat);
      clients.delete(res);
      if (!clients.size) sseClients.delete(gameId);
    });
    return;
  }

  if (!resource && req.method === "GET") {
    const game = readGame(gameId);
    if (game.state) {
      const compacted = compactGameStateForStorage(game.id, game.state, { persistTokenArt: false });
      if (compacted.changed) game.state = compacted.state;
    }
    return sendJson(res, 200, { game: sanitizeSharedGamePayloadForDelivery(game) });
  }

  if (resource === "state" && req.method === "GET") {
    const game = readGame(gameId);
    if (res.playerDraftContext) res.playerDraftContext.snapshot = game;
    const routesInitializedOnLoad = require("./route-action-commands.js").initializeMissing(game, nowIso());
    const rentalsInitializedOnLoad = require("./ranger-visit.js").initializeMissing(game, nowIso());
    if (routesInitializedOnLoad || rentalsInitializedOnLoad) {
      writeGame(game);
      broadcast(game.id, { type: "state-updated", gameId: game.id, version: game.version, updatedAt: game.updatedAt });
    }
    let storageCompacted = false;
    if (game.state) {
      const compacted = compactGameStateForStorage(game.id, game.state, {
        compactUndoSnapshots: true,
        persistTokenArt: false
      });
      storageCompacted = compacted.changed;
      if (compacted.changed) game.state = compacted.state;
    }
    const users = readUsers().users;
    const memberIds = (game.members || []).map((member) => typeof member === "string" ? member : member.userId || member.id || "").map(safeUserId);
    return sendJson(res, 200, {
      gameId: game.id,
      name: game.name,
      version: game.version,
      updatedAt: game.updatedAt,
      storageCompacted,
      trainerPortraits: trainerPortraitProjection(game, users),
      control: trainerControl.view(game, requestAuthenticatedUser(req)?.id),
      rulesetVersion: game.rulesetVersion,
      actionPhaseVersion: persistedActionPhaseVersion(game),
      sandboxCommits: Array.isArray(game.sandboxCommits) ? game.sandboxCommits : [],
      members: memberIds.map((userId) => ({
        userId,
        displayName: users.find((user) => user.id === userId)?.displayName || userId,
          testAccount: require("./test-account-identity.js").isGeneratedTestAccount(game, userId, users),
        roomMode: (game.members || []).find((member) => roomAuthority.memberId(member) === userId)?.roomMode,
        role: (game.members || []).find((member) => safeUserId(typeof member === "string" ? member : member.userId || member.id) === userId)?.role || "player"
      })),
      privateGameplay: require("./private-gameplay-delivery.js").project(game, requestAuthenticatedUser(req)?.id || ""),
      state: sanitizeSharedGamePayloadForDelivery(game.state)
    });
  }

  if (resource === "state" && req.method === "PUT") {
    const body = await readBody(req);
    if (!body || !isPlainObject(body.state)) {
      return sendError(res, 400, "state object is required");
    }
    if (body.state.delivery === "player-view") {
      return sendError(res, 400, "Player views are read models. Use scoped player commands to save changes.");
    }
    for (const player of Array.isArray(body.state.players) ? body.state.players : []) {
      if (isPlainObject(player)) delete player.avatarUrl;
    }
    if (Object.hasOwn(body.state,'privateGameplayRecords') || Object.hasOwn(body.state,'privateGameplayReceipts'))
      return sendError(res,409,'Private gameplay decisions require an authoritative command.');
    if(Object.hasOwn(body.state,'ninjaHazardPayReports')||Object.hasOwn(body.state,'ninjaHazardPayReceipts'))return sendError(res,409,'Hazard Pay reports require their server command.');
    if(Object.hasOwn(body.state,'soundKoReports'))return sendError(res,409,'Sound KO reports require the player-team command.');
    if(Object.hasOwn(body.state,'aromaRewardUses')||Object.hasOwn(body.state,'aromaRewardReceipts'))return sendError(res,409,'Aroma Lady choices require their server command.');
    if(Object.hasOwn(body.state,'toxicCultivationChoices')||Object.hasOwn(body.state,'toxicCultivationReceipts'))return sendError(res,409,'Toxic Cultivation choices require their server command.');
    if(Object.hasOwn(body.state,'bitterFragranceReceipts')||Object.hasOwn(body.state,'bitterFragranceDeclarations'))return sendError(res,409,'Bitter Fragrance requires its server command.');
    if(Object.hasOwn(body.state,'dirtyTrickDraws')||Object.hasOwn(body.state,'liberationTacticsTriggers'))return sendError(res,409,'Dirty Trick flips require the Referee.');
    if(Object.hasOwn(body.state,'massLiberationReceipts')||Object.hasOwn(body.state,'massLiberationDeclarations'))return sendError(res,409,'Mass Liberation requires its server command.');
    if(Object.hasOwn(body.state,'venomSealReceipts')||Object.hasOwn(body.state,'venomSealDeclarations'))return sendError(res,409,'Venom Seal requires its server command.');
    const game = readGame(gameId);
    if (roomAuthority.linked(game)) {
      if (!requestAuthenticatedUser(req)) return sendError(res, 401, "Log in before saving this game.");
      if (!Number.isInteger(body.expectedVersion)) return sendError(res, 400, "A current expectedVersion is required to save an account-linked game.");
      const conflict = gameStateVersionConflict(game, body.expectedVersion);
      if (conflict) return sendJson(res, conflict.status, conflict.payload);
      if (!game.state?.players?.length && Array.isArray(body.state.moneyLedger) &&
          body.state.moneyLedger.some(row => row && require('./trainer-coin-progress').isPurchase(row))) {
        return sendError(res, 409, 'Purchase history requires settled game transactions.');
      }
      // The opponent being viewed is local navigation. Preserve old rooms'
      // stored value and discard older clients' drawer edits before ownership checks.
      if (Object.hasOwn(game.state || {}, 'opponentDrawer')) body.state.opponentDrawer = game.state.opponentDrawer;
      else delete body.state.opponentDrawer;
    }
    const restored = privateDraftSnapshots.restore(game, body.state, requestAuthenticatedUser(req)?.id || "");
    if (!restored.ok) return sendError(res, 403, restored.error);
    body.state = restored.state;
    // Round-trip omitted records without accepting altered rows. Explicit edits
    // still go through each report's snapshotConflict check below.
    for(const key of privateBattleResultKeys){
      if(game.state?.[key]&&!Object.hasOwn(body.state,key))body.state[key]=game.state[key];
    }
    for (const previous of (game.state?.interactionEvents || []).filter(event =>
      privateForesightRollback(event.payload) && event.payload.tokenDeclarationUndo)) {
      // Shared delivery omits this private rollback. Keep the server snapshot on state saves.
      const incoming = body.state.interactionEvents?.find(row => row.id === previous.id);
      if (incoming?.payload) incoming.payload.tokenDeclarationUndo = previous.payload.tokenDeclarationUndo;
    }
    const routeRestored = require("./route-private-runtime.js").restore(game, body.state, requestAuthenticatedUser(req)?.id || "");
    if (!routeRestored.ok) return sendError(res, 409, routeRestored.error);
    body.state = routeRestored.state;
    const draftRestore=require('./modifier-battle-drafts').restore(game,body.state);
    if(!draftRestore.ok)return sendError(res,draftRestore.status,draftRestore.reason);
    const openingClassConflict=require('./opening-class-presence').snapshotConflict(game,body.state);if(openingClassConflict)return sendError(res,409,openingClassConflict);
    const identityConflict=require('./modifier-identity-crisis').restore(game,body.state)||require('./modifier-double-major').restore(game,body.state);
    if(identityConflict)return sendError(res,409,identityConflict);
    const access = authorizeGameStateSave(req, game, body.state);
    if (!access.ok) return sendError(res, access.status, access.error);
    const finalPartyRewards = require('./class-final-party-rewards');
    const finalPartyConflict = finalPartyRewards.snapshotConflict(game, body.state);
    if (finalPartyConflict) return sendError(res, 409, finalPartyConflict);
    const liberationConflict = require('./class-liberation-tactics').snapshotConflict(game, body.state);
    if (liberationConflict) return sendError(res, 409, liberationConflict);
    if(require('./class-copy-customization').snapshotConflict(game.state,body.state))return sendError(res,409,'Copied customizations require a server command.');
    const trainingConflict=require('./class-sketch-training').snapshotConflict(game,body.state);if(trainingConflict)return sendError(res,409,trainingConflict);
    const loanConflict=require('./class-shared-technique').snapshotConflict(game,body.state)||require('./class-old-friends').snapshotConflict(game,body.state)||require('./class-war-stories').snapshotConflict(game,body.state)||require('./class-loan-commands').snapshotConflict(game,body.state);if(loanConflict)return sendError(res,409,loanConflict);
    const starterConflict = require("./series-starter").snapshotConflict(game, body.state);
    if (starterConflict) return sendJson(res, 409, { error: starterConflict, currentVersion: game.version });
    const rebrandConflict = require("./rebrand-save-guard.js").snapshotConflict(game, body.state);
    if (rebrandConflict) return sendError(res, 409, rebrandConflict);
    const embargoTradeConflict = require('./embargo-transaction-guard.js').conflict(game, body.state);
    if (embargoTradeConflict) return sendError(res, 409, embargoTradeConflict);
    const transactionConflict = require('./transaction-commands.js').snapshotConflict(game, body.state);
    if (transactionConflict) return sendError(res, 409, transactionConflict);
    const holidayConflict = require('./modifier-token-holiday').snapshotConflict(game.state, body.state);
    if (holidayConflict) return sendError(res, 409, holidayConflict);
    const perkConflict = require('./perk-save-guard.js').snapshotConflict(game, body.state);
    if (perkConflict) return sendJson(res, 409, { error: perkConflict, currentVersion: game.version });
    const silencingConflict = require("./silencing-repair-commands.js").snapshotConflict(game, body.state);
    const arenaConflict = require("./arena-trap-save-guard.js").snapshotConflict(game, body.state);
    if (arenaConflict) return sendError(res,409,arenaConflict);
    if (silencingConflict) return sendJson(res,409,{error:silencingConflict,currentVersion:game.version});
    const refereeConflict = require("./referee-save-guard.js").snapshotConflict(game, body.state);
    const legacyRefereeConflict = require("./referee-legacy-authority.js").snapshotConflict(game, body.state);
    if (legacyRefereeConflict) return sendError(res, 409, legacyRefereeConflict);
    if (refereeConflict) return sendJson(res, 409, { error: refereeConflict, currentVersion: game.version });
    const routeRollConflict = require("./route-roll-commands.js").snapshotConflict(game, body.state);
    const temporaryConflict = require('./temporary-action-commands.js').snapshotConflict(game, body.state);
    if (temporaryConflict) return sendError(res, 409, temporaryConflict);
    if (routeRollConflict) return sendError(res, 409, routeRollConflict);
    const routeActionConflict = require("./route-action-commands.js").snapshotConflict(game, body.state);
    if (routeActionConflict) return sendError(res, 409, routeActionConflict);
    const departmentConflict = require("./department-store-commands.js").snapshotConflict(game, body.state);
    if (departmentConflict) return sendError(res, 409, departmentConflict);
    const seriesConflict = require('./series-transition-commands.js').snapshotConflict(game, body.state);
    if (seriesConflict) return sendError(res, 409, seriesConflict);
    const legacyConflict = require('./legacy-commands.js').snapshotConflict(game, body.state);
    if (legacyConflict) return sendError(res, 409, legacyConflict);
    const rosterConflict = require('./roster-commands.js').snapshotConflict(game, body.state);
    if (rosterConflict) return sendError(res, 409, rosterConflict);
    const ceilingConflict = require('./evolutionary-ceiling-authority.js').snapshotConflict(game, body.state);
    if (ceilingConflict) return sendError(res, 409, ceilingConflict);
    const replayConflict=require('./battle-replay-server').conflict(game.state,body.state,body.battleReplaySources);
    if(replayConflict)return sendError(res,409,replayConflict);
    const bulletinConflict = require('./bulletin-commands.js').snapshotConflict(game, body.state);
    if(bulletinConflict)return sendError(res,409,bulletinConflict);
    const rangerConflict = require('./ranger-commands.js').snapshotConflict(game, body.state);
    if(rangerConflict)return sendError(res,409,rangerConflict);
    const cornerConflict = require('./game-corner-commands.js').snapshotConflict(game, body.state);
    if(cornerConflict)return sendError(res,409,cornerConflict);
    const graveyardConflict = require('./graveyard-commands.js').snapshotConflict(game, body.state);
    if (graveyardConflict) return sendError(res, 409, graveyardConflict);
    const centerConflict = require("./pokemon-center-commands.js").snapshotConflict(game, body.state);
    if (centerConflict) return sendError(res, 409, centerConflict);
    if (require("./trainer-choice-commands.js").snapshotConflict(game, body.state)) {
      return sendError(res, 409, "Confirm saved Trainer choices on the Player or Actions screen.");
    }
    const frontierConflict = require("./frontier-commands.js").snapshotConflict(game, body.state);
    if (frontierConflict) return sendError(res, 409, frontierConflict);
    const undoConflict = require("./undo-authority.js").snapshotConflict(game, body.state, requestAuthenticatedUser(req)?.id || "");
    if (undoConflict) return sendError(res, 403, undoConflict);
    const hostCorrectionConflict = require("./host-controls.js").snapshotConflict(game, body.state);
    if (hostCorrectionConflict) return sendError(res, 409, hostCorrectionConflict);
    if(!isDeepStrictEqual(game.state?.metamorphosisUses||[],body.state.metamorphosisUses||[]))return sendError(res,409,'Metamorphosis decisions require their server command.');
    const forecastConflict=require('./class-castform-forecast').snapshotConflict(game,body.state)||
      require('./class-forecast-pairing').snapshotConflict(game,body.state);
    if(forecastConflict)return sendError(res,409,forecastConflict);
    const burnConflict=require('./class-burn-payout').snapshotConflict(game,body.state);
    const smokeConflict=require('./class-smoke-signal').snapshotConflict(game.state,body.state);
    if(smokeConflict)return sendError(res,409,smokeConflict);
    const feedConflict=require('./class-feed-flame').snapshotConflict(game,body.state);
    if(feedConflict)return sendError(res,409,feedConflict);
    const packageConflict=require('./type-package-training').snapshotConflict(game,body.state);
    if(packageConflict)return sendError(res,409,packageConflict);
    if(!isDeepStrictEqual(game.state?.youngsterGymRewards||{},body.state.youngsterGymRewards||{}))return sendError(res,409,'Youngster Gym rewards require server resolution.');
    const youngsterConflict=require('./class-youngster-reward').snapshotConflict(game,body.state);
    if(youngsterConflict)return sendError(res,409,youngsterConflict);
    const gritConflict=require('./class-beginners-grit').snapshotConflict(game,body.state);
    if(gritConflict)return sendError(res,409,gritConflict);
    const wagerConflict=require('./class-bet-slip').snapshotConflict(game,body.state,requestAuthenticatedUser(req)?.id);
    if(wagerConflict)return sendError(res,409,wagerConflict);
    const rematchConflict=require('./class-family-business-command').snapshotConflict(game,body.state);
    if(rematchConflict)return sendError(res,409,rematchConflict);
    const trialRules=require('./class-starter-trial');
    const trialConflict=trialRules.snapshotConflict(game.state,body.state) || trialRules.snapshotConflict(game.state,body.state,true) || trialRules.snapshotConflict(game.state,body.state,'dragon-trial');
    if(trialConflict)return sendError(res,409,trialConflict);
    if(burnConflict)return sendError(res,409,burnConflict);
    const bountyConflict=require('./class-paralysis-bounty').snapshotConflict(game,body.state);
    if(bountyConflict)return sendError(res,409,bountyConflict);
    const transferConflict=require('./class-current-transfer').snapshotConflict(game,body.state);
    if(transferConflict)return sendError(res,409,transferConflict);
    const blackbeltConflict=require('./class-blackbelt-training').snapshotConflict(game,body.state);
    if(blackbeltConflict)return sendError(res,409,blackbeltConflict);
    if(game.state){
      const encoreConflict=require('./class-encore-training').snapshotConflict(game,body.state);if(encoreConflict)return sendError(res,409,encoreConflict);
      const shardConflict=require('./class-ruin-shards').snapshotConflict(game,body.state);if(shardConflict)return sendError(res,409,shardConflict);
      const martyrConflict=require('./class-martyrdom-transaction').snapshotConflict(game,body.state);if(martyrConflict)return sendError(res,409,martyrConflict);
      const blessingConflict=require('./class-sage-blessing').snapshotConflict(game,body.state);if(blessingConflict)return sendError(res,409,blessingConflict);
      const ruinConflict=require('./class-ruin-research').snapshotConflict(game,body.state);if(ruinConflict)return sendError(res,409,ruinConflict);
      const aromaConflict=require('./class-aroma-rewards').snapshotConflict(game,body.state);
      if(aromaConflict)return sendError(res,409,aromaConflict);
      const toxicConflict=require('./class-toxic-cultivation').snapshotConflict(game,body.state);
      if(toxicConflict)return sendError(res,409,toxicConflict);
      const bitterConflict=require('./class-bitter-fragrance').snapshotConflict(game,body.state);
      if(bitterConflict)return sendError(res,409,bitterConflict);
      const sageConflict=require('./class-sage').snapshotConflict(game,body.state);
      if(sageConflict)return sendError(res,409,sageConflict);
      const juggleConflict=require('./class-juggle').snapshotConflict(game,body.state);
      if(juggleConflict)return sendError(res,409,juggleConflict);
      const venomConflict=require('./class-venom-seal').snapshotConflict(game,body.state);
      if(venomConflict)return sendError(res,409,venomConflict);
      const dragonConflict=require('./class-dragons-presence').snapshotConflict(game,body.state);
      if(dragonConflict)return sendError(res,409,dragonConflict);
      const smokeBombConflict=require('./class-smoke-bomb').snapshotConflict(game,body.state);
      if(smokeBombConflict)return sendError(res,409,smokeBombConflict);
      const escapeConflict=require('./class-emergency-escape').snapshotConflict(game,body.state);
      if(escapeConflict)return sendError(res,409,escapeConflict);
      const hexproofConflict=require('./class-hexproof-breaker').snapshotConflict(game,body.state);
      if(hexproofConflict)return sendError(res,409,hexproofConflict);
    }
    const leavingResults=game.state && provisionalDeclarationRuntime.phaseFor(game.state)==='battle-results' && (body.state.series!==game.state.series||Number(body.state.gym)!==Number(game.state.gym)||provisionalDeclarationRuntime.phaseFor(body.state)!=='battle-results');
    if(leavingResults&&(game.state.players||[]).some(p=>require('./metamorphosis-authority').view(game,p.id)))return sendError(res,409,'Use or skip Metamorphosis before leaving Battle Results.');
    if(leavingResults){
      const trainer=(game.state.players||[]).find(p=>require('./class-blackbelt-training').view(game,p.id));
      if(trainer)return sendError(res,409,(trainer.name||'The Blackbelt')+' must use or skip Blackbelt training in the Live Referee before Shopping.');
    }
    if(leavingResults&&(game.state.players||[]).some(p=>require('./class-feed-flame').view(game,p.id)))return sendError(res,409,'Receive Feed The Flame rewards before leaving Battle Results.');
    if(leavingResults&&require('./class-castform-forecast').blocksExit(game))return sendError(res,409,'Finish Castform Forecast reports before leaving Battle Results.');
    if(leavingResults&&((game.state.burnPayoutReports||[]).some(r=>r.series===game.state.series&&Number(r.gym)===Number(game.state.gym)&&r.status==='pending')||(game.state.players||[]).some(p=>require('./class-burn-payout').context(game,p.id)&&!(game.state.burnPayoutReports||[]).some(r=>r.playerId===p.id&&r.series===game.state.series&&Number(r.gym)===Number(game.state.gym)))))return sendError(res,409,'Submit and confirm Burn Payout reports before leaving Battle Results.');
    if(leavingResults&&((game.state.paralysisBountyReports||[]).some(r=>r.series===game.state.series&&Number(r.gym)===Number(game.state.gym)&&r.status==='pending')||(game.state.players||[]).some(p=>require('./class-paralysis-bounty').context(game,p.id)&&!(game.state.paralysisBountyReports||[]).some(r=>r.playerId===p.id&&r.series===game.state.series&&Number(r.gym)===Number(game.state.gym)))))return sendError(res,409,'Submit and confirm Paralysis Bounty reports before leaving Battle Results.');
    const spiderEndChoices = tokenControlEffects.pendingSpiderWebEndChoices(game.state);
    if (spiderEndChoices.length && (body.state.series !== game.state.series || Number(body.state.gym) !== Number(game.state.gym)
      || provisionalDeclarationRuntime.phaseFor(body.state) !== 'battle-results')) return sendError(res,409,'Finish the Spider Web Keep or Release choices before advancing.');
    const actionTransitionConflict = actionOperationReadiness.phaseTransitionBlockReason(game.state || {}, body.state, { enforceRemaining: roomAuthority.linked(game) });
    if (actionTransitionConflict) return sendJson(res, 409, { error: actionTransitionConflict, currentVersion: game.version });
    const readinessConflict = require('./team-readiness').snapshotConflict(game,body.state);
    if (readinessConflict) return sendError(res,409,readinessConflict);
    const teamConflict = playerTeamCommands.snapshotConflict(game, body.state, requestAuthenticatedUser(req)?.id);
    if (teamConflict) return sendJson(res,409,{error:teamConflict,currentVersion:game.version});
    const preparationConflict=require('./open-preparation-authority').snapshotConflict(game,body.state);
    if(preparationConflict)return sendJson(res,409,{error:preparationConflict,currentVersion:game.version});
    const lineupConflict=require('./battle-preparation-commands').longMatchResultConflict(game,body.state);
    if(lineupConflict)return sendJson(res,409,{error:lineupConflict,currentVersion:game.version});
    const leadConflict=require('./open-leads').snapshotConflict(game,body.state);
    if(leadConflict)return sendJson(res,409,{error:leadConflict,currentVersion:game.version});
    const reportConflict = require("./battle-report-commands.js").snapshotConflict(game, body.state);
    if (reportConflict) return sendJson(res,409,{error:reportConflict,currentVersion:game.version});
    const revealConflict = gameplayVisibility.snapshotRevealConflict(game, body.state);
    if (revealConflict) return sendJson(res, 409, {error:revealConflict, currentVersion:game.version});
    const eventEngineConflict = require('./event-engine-commands').snapshotConflict(game, body.state);
    if (eventEngineConflict) return sendJson(res, 409, { error: eventEngineConflict, currentVersion: game.version });
    const flowConflict = require('./opening-flow-commands').snapshotConflict(game, body.state);
    if (flowConflict) return sendJson(res,409,{error:flowConflict,currentVersion:game.version});
    const classWindowConflict=require('./class-window-commands').snapshotConflict(game,body.state);
    if(classWindowConflict)return sendJson(res,409,{error:classWindowConflict,currentVersion:game.version});
    const openingConflict = require('./gym-opening-commands').snapshotConflict(game, body.state);
    if (openingConflict) return sendJson(res, 409, { error: openingConflict, currentVersion: game.version });
    const modifierConflict = require('./modifier-resource-grant-commands').snapshotConflict(game, body.state);
    if (modifierConflict) return sendJson(res,409,{error:modifierConflict,currentVersion:game.version});
    const gymEndModifiers = require('./modifier-gym-end');
    const gymEndConflict = gymEndModifiers.snapshotConflict(game,body.state) || require('./modifier-inventory-purge').snapshotConflict(game,body.state);
    if (gymEndConflict) return sendJson(res,409,{error:gymEndConflict,currentVersion:game.version});
    const statusModifierConflict = require('./modifier-status-commands').snapshotConflict(game, body.state);
    if (statusModifierConflict) return sendJson(res,409,{error:statusModifierConflict,currentVersion:game.version});
    const restrictedListConflict=require('./modifier-restricted-list').snapshotConflict(game,body.state);
    if(restrictedListConflict)return sendJson(res,409,{error:restrictedListConflict,currentVersion:game.version});
    const facilityConflict = require('./modifier-facilities').snapshotConflict(game, body.state);
    if (facilityConflict) return sendJson(res,409,{error:facilityConflict,currentVersion:game.version});
    const victoryRoadConflict = victoryRoadLedger.snapshotConflict(game, body.state);
    if (victoryRoadConflict) return sendJson(res, 409, { error: "victory-road-conflict", reason: victoryRoadConflict, currentVersion: game.version });
    const payoutBoundaryConflict = require('./post-payout-boundary').snapshotConflict(game, body.state);
    if (payoutBoundaryConflict) return sendJson(res,409,{error:payoutBoundaryConflict,currentVersion:game.version});
    const paymentConflict = require('./gym-payment-commands').snapshotConflict(game,body.state);
    if(paymentConflict)return sendJson(res,409,{error:paymentConflict,currentVersion:game.version});
    const timingConflict = authoritativeTimingOverwriteConflict(game.state, body.state);
    if (timingConflict) {
      return sendJson(res, 409, sanitizeSharedGamePayloadForDelivery({
        error: "authoritative-timing-conflict",
        reason: timingConflict.reason,
        currentVersion: Number(game.version || 0),
        updatedAt: game.updatedAt,
        currentSituation: timingConflict.currentSituation || null
      }));
    }
    game.sandboxCommits ||= [];
    const sandboxSessionId = String(body.sandboxSessionId || "").trim();
    const priorSandboxCommit = body.commitType === "token-scenario" && sandboxSessionId
      ? game.sandboxCommits.find((record) => record.sessionId === sandboxSessionId)
        || (game.state?.sandboxCommitHistory || []).find((record) => record.sessionId === sandboxSessionId)
      : null;
    if (priorSandboxCommit) {
      return sendJson(res, 200, {
        ok: true,
        alreadyCommitted: true,
        version: game.version,
        updatedAt: game.updatedAt,
        commitType: "token-scenario",
        sandboxSessionId
      });
    }
    const stateErrors = validateGameStateStructure(body.state);
    if (stateErrors.length) return sendJson(res, 400, { error: "invalid-state", details: stateErrors });
    const hasExpectedVersion = Object.prototype.hasOwnProperty.call(body, "expectedVersion");
    if (hasExpectedVersion) {
      const expectedVersion = Number(body.expectedVersion);
      if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
        return sendJson(res, 400, { error: "expectedVersion must be a non-negative integer" });
      }
      if (expectedVersion !== Number(game.version || 0)) {
        return sendJson(res, 409, {
          error: "version-conflict",
          expectedVersion,
          currentVersion: Number(game.version || 0),
          updatedAt: game.updatedAt
        });
      }
    }
    if (body.commitType === "token-scenario" && !sandboxSessionId) {
      return sendJson(res, 400, { error: "sandboxSessionId is required for a Token scenario commit" });
    }
    const resourceBoundary = {};
    const resourceConflict = require("./resource-save-guard").snapshotConflict(game, body.state, requestAuthenticatedUser(req)?.id, resourceBoundary);
    if (resourceConflict) return sendError(res, 409, resourceConflict);
    try{
      if(require('./opening-class-presence').preflight(game,body.state,nowIso())){
        game.version=Number(game.version||0)+1;game.updatedAt=nowIso();syncGameActivitiesFromState(game);writeGame(game);
        broadcast(gameId,{type:'state-updated',gameId,version:game.version});
        return sendJson(res,409,{error:'Opening Class effects need owner Presence choices in Live Referee before beginning the Gym.',currentVersion:game.version});
      }
      if(require('./gym-end-presence').preflight(game,body.state,nowIso())){
        game.version=Number(game.version||0)+1;game.updatedAt=nowIso();syncGameActivitiesFromState(game);writeGame(game);
        broadcast(gameId,{type:'state-updated',gameId,version:game.version});
        return sendJson(res,409,{error:'Gym-end effects need owner protection choices before End Shopping. Resolve them in Live Referee, then finish End Shopping.',currentVersion:game.version});
      }
    }catch(error){return sendError(res,409,error.message);}
    const beforeUndoCapture = structuredClone(game);
    const historicalTargets = require("./completed-battle-targets.js").prepareSnapshot(game, body.state);
    if (!historicalTargets.ok) return sendError(res, 409, historicalTargets.reason);
    let routesInitialized = false;
    try { routesInitialized = require("./route-action-commands.js").initializeSnapshot(game, body.state); }
    catch (error) { return sendError(res, 409, error.message); }
    let incomingState;
    let classEntryUpdate;
    let initializedSeriesStarter = false;
    try {
      require('./perk-team-building-entry').prepare(game.state,body.state);
      require('./transaction-commands').retainHistory(game,body.state);
      incomingState = require("./class-window-commands").gymEntry(game, body.state, nowIso());
      const fields=state=>Object.fromEntries(['players','classStateByPlayerId','log','moneyLedger','phaseState','lingeringStatuses','tokenConsumptions',...(incomingState.interactionEvents!==body.state.interactionEvents?['interactionEvents','liveTable']:[])]
        .filter(key=>Object.hasOwn(state,key)).map(key=>[key,state[key]]));
      // The existing Class state delivery applies the server awards to the saved client baseline.
      const baseline = fields(body.state);
      if (finalPartyRewards.boundary(game, incomingState)) {
        const finalPartyGame = {...game, state:structuredClone(incomingState)};
        const actor = requestAuthenticatedUser(req);
        const host = Boolean(actor && (roomAuthority.ownerId(game) === actor.id || userCanManageSite(actor.id)));
        finalPartyRewards.settle(game, finalPartyGame, nowIso(), {host});
        incomingState = finalPartyGame.state;
        game.undoFoundation = finalPartyGame.undoFoundation;
        game.finalPartyCurseRolls = finalPartyGame.finalPartyCurseRolls;
        game.doubleGraveSpins = finalPartyGame.doubleGraveSpins;
      }
      if(incomingState!==body.state){
        const project=state=>JSON.parse(JSON.stringify(sanitizeSharedGamePayloadForDelivery({state}),(key,value)=>omittedDeliveryKeys.has(key)?undefined:value)).state||{};
        classEntryUpdate=require('./referee-state-update').create(baseline,fields(incomingState),project);
      }
      const previousStarter = incomingState.seriesStarter;
      incomingState = require("./series-starter").initialize(game.state, incomingState);
      initializedSeriesStarter = incomingState.seriesStarter !== previousStarter;
      if (initializedSeriesStarter && incomingState.seriesStarter?.kits) {
        game.starterKitDeals = require("./starter-kits").deal(incomingState.seriesStarter.playerIds);
      }
    }
    catch(error){return sendError(res,409,error.message);}
    game.state = compactGameStateForStorage(game.id, incomingState, { compactUndoSnapshots: true }).state;
    require('./trainer-coin-progress').captureBattleEvidence(game, beforeUndoCapture.state, nowIso());
    const initializedRoomSeats = !beforeUndoCapture.state && roomAuthority.initializePlayerSeats(game);
    require('./class-beginners-grit').capture(game,beforeUndoCapture.state);
    game.latestCompletedBattleTargets = historicalTargets.source;
    game.completedBattleTargetsUnavailableReason = historicalTargets.unavailableReason;
    const replacedClassStatuses = [];
    for (const player of game.state.players || []) {
      const previous = beforeUndoCapture.state?.players?.find(row => row.id === player.id);
      const original=game.state.identityCrisis?.originals[player.id];
      const beganTemporary=original?.trainerClassInstanceId===previous?.trainerClassInstanceId&&Boolean(original);
      if (previous && !beganTemporary && (previous.trainerClass || "") !== (player.trainerClass || "")) {
        const beforeStatuses = structuredClone(game.state.lingeringStatuses || []);
        for (const status of tokenControlEffects.expireColdWaveOnClassChange(game.state, player.id, nowIso())) {
          replacedClassStatuses.push({ id: status.id, before: beforeStatuses.find(row => row.id === status.id), after: structuredClone(status) });
        }
      }
    }
    const perkEngine = require('./perk-acquisition.js').createEngine();
    try {
      for (const player of game.state.players || []) {
        if (require('./class-research-mentor').schedule(game.state,player.id).due) {
          game.state = perkEngine.transact(game.state, { command: 'award-earned', playerId: player.id }, nowIso()).state;
        }
      }
    } catch (error) { return sendError(res, 409, error.message); }
    require("./bulletin-lifecycle.js").expirePastQuests(game.state, nowIso());
    for (const player of game.state.players || []) {
      if (!require('./arena-trap-save-guard.js').active(game.state,player.id).length) continue;
      require('./token-control-effects.js').refreshForcedTeamRepairState(game.state,player.id,{
        series:game.state.series,gym:game.state.gym,phase:require('./provisional-declaration-runtime.js').phaseFor(game.state),now:nowIso(),
        teamSizeForPlayer:id=>require('./team-rule-context.js').teamSize(game.state,id)
      });
    }
    const purgePatch={arena:[],statuses:[],log:[]};let purgeEntries;
    try {purgeEntries=require('./referee-purge').settle(game,purgePatch,nowIso());}
    catch(error){return sendError(res,409,error.message);}
    const tokenLifecycle = require("./referee-lifecycle.js").settle(game.state, nowIso(), beforeUndoCapture.state);
    try {
      require('./insurance-fraud').activateScheduledEffects(beforeUndoCapture.state,game.state,tokenLifecycle,nowIso());
      gymEndModifiers.settle(game,beforeUndoCapture.state,tokenLifecycle,nowIso());
      require('./class-veteran-gym-end').settle(game,beforeUndoCapture.state,tokenLifecycle,nowIso());
      require('./class-youngster-gym-end').settle(game,beforeUndoCapture.state,tokenLifecycle,nowIso());
      require('./class-family-business').settle(game,beforeUndoCapture.state,tokenLifecycle,nowIso());
      require('./class-sketch-training').expire(game,beforeUndoCapture.state,tokenLifecycle,nowIso());
      require('./class-starter-trial').settle(game,beforeUndoCapture.state,tokenLifecycle,nowIso());
      require('./class-starter-trial').settle(game,beforeUndoCapture.state,tokenLifecycle,nowIso(),true);
      require('./class-dragon-trial').settle(game,beforeUndoCapture.state,tokenLifecycle,nowIso());
      require('./class-ace-presence').settle(game,beforeUndoCapture.state,tokenLifecycle,nowIso());
      gymEndModifiers.settle(game,beforeUndoCapture.state,tokenLifecycle,nowIso(),{restoreClasses:true});
      require('./victory-road-identity-crisis').settle(game,beforeUndoCapture.state,tokenLifecycle,nowIso());
      require('./copied-class-access').settle(game,beforeUndoCapture.state,tokenLifecycle);
      require('./copied-perk-expiry').settle(game,beforeUndoCapture.state,tokenLifecycle,nowIso());
    }
    catch(error){return sendError(res,409,error.message);}
    for(const key of ['arena','statuses','log'])tokenLifecycle[key]=[...purgePatch[key],...(tokenLifecycle[key]||[])];
    if (purgePatch.releaseChoices) Object.assign(tokenLifecycle,{releaseChoices:purgePatch.releaseChoices,releaseFocus:purgePatch.releaseFocus});
    tokenLifecycle.statuses.push(...replacedClassStatuses);
    require("./referee-teleport.js").settle(game, tokenLifecycle, nowIso());
    require('./bulletin-settlement').endShopping(game,beforeUndoCapture.state,tokenLifecycle,nowIso());
    let resumedClassChoices;
    try{resumedClassChoices=require('./modifier-classless').resume(game,tokenLifecycle,nowIso());}
    catch(error){return sendError(res,409,error.message);}
    require("./undo-commands.js").capture(beforeUndoCapture, game, { tokenLifecycle, resumedClassChoices });
    const capturedChoice=game.undoFoundation?.decisions?.at(-1);
    if (resourceBoundary.rewardEntryId && (capturedChoice?.id !== resourceBoundary.rewardEntryId ||
        capturedChoice.type !== "undoRefereeBoundary" || capturedChoice.status !== "available")) {
      return sendError(res, 409, "Save Gym Start separately so its Perk rewards can be undone with it.");
    }
    if(capturedChoice&&capturedChoice.type!=='undoRefereeBoundary'&&capturedChoice.id!==beforeUndoCapture.undoFoundation?.decisions?.at(-1)?.id&&
       roomAuthority.controlledTrainerIds(game,requestAuthenticatedUser(req)?.id).includes(capturedChoice.playerId))
      recordPainterDecision(game,body,capturedChoice.playerId,capturedChoice.id);
    if (tokenLifecycle.log?.some(row=>['youngster-gym-end','partner-bond','starter-trial','dragon-trial','family-business-growth','sketch-training-expiry'].includes(row.type)) && roomAuthority.linked(game) &&
        !game.undoFoundation?.decisions?.some(row=>row.type==='undoRefereeBoundary' && row.status==='available' && !require('./referee-boundary-undo').reason(game,row))) {
      return sendError(res,409,'Save Gym End separately so its Class rewards can be undone with it.');
    }
    if (tokenLifecycle.modifiers?.length && !game.undoFoundation?.decisions?.some(row=>
      tokenLifecycle.modifiers.every(change=>gymEndModifiers.expiries(row).some(saved=>saved.id===change.id && saved.after.expiredAt===change.after.expiredAt)))) {
      return sendError(res,409,'End Shopping must be saved separately from other gameplay changes while Gym-end Modifiers are active.');
    }
    if ((tokenLifecycle.victoryRoadIdentityCrisis || tokenLifecycle.doubleMajor || tokenLifecycle.copiedPerkExpiries?.length) && !game.undoFoundation?.decisions?.some(row=>row.type==='undoRefereeBoundary' && row.status==='available' && row.expected && !require('./referee-boundary-undo').reason(game,row))) {
      return sendError(res,409,'End Shopping must be saved separately from other gameplay changes while copied Class access changes.');
    }
    for(const entry of purgeEntries)(game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(require('./referee-purge').capture(beforeUndoCapture,game,entry));
    syncGameActivitiesFromState(game);
    game.name = body.name || game.name;
    game.rulesetVersion = game.state?.ruleset?.version || game.rulesetVersion;
    game.actionPhaseVersion = persistedActionPhaseVersion(game);
    game.version = Number(game.version || 0) + 1;
    game.updatedAt = nowIso();
    if (body.commitType === "token-scenario") {
      const stateCommit = (body.state.sandboxCommitHistory || []).find((record) => record.sessionId === sandboxSessionId) || {};
      game.sandboxCommits.push({
        ...stateCommit,
        sessionId: sandboxSessionId,
        committedRevision: game.version,
        committedAt: stateCommit.committedAt || game.updatedAt
      });
    }
    const bulletinChanges = writeGame(game,{previousDelayedRewards:beforeUndoCapture.state?.temporaryDelayedRewards});
    broadcast(game.id, {
      type: "state-updated",
      gameId: game.id,
      version: game.version,
      updatedAt: game.updatedAt,
      clientId: body.clientId || "",
      commitType: body.commitType || "",
      sandboxSessionId: body.sandboxSessionId || ""
    });
    return sendJson(res, 200, {
      ok: true,
      version: game.version,
      updatedAt: game.updatedAt,
      commitType: body.commitType || "",
      sandboxSessionId: body.sandboxSessionId || "",
      effectStatus:require('./effect-delivery').project(game,requestAuthenticatedUser(req)?.id||''),
      ...(bulletinChanges.length ? {bulletinChanges} : {}),
      ...(routesInitialized ? { initializedRoutes: game.state.v2.routeEncounterBySeriesId[game.state.series], initializedRouteSeries: game.state.series } : {}),
      ...(initializedSeriesStarter ? { seriesStarter: game.state.seriesStarter } : {}),
      ...(initializedRoomSeats ? { roomSeats: roomAuthority.view(game).seats } : {}),
      ...(classEntryUpdate ? {classEntryUpdate} : {}),
      ...(classEntryUpdate&&require('./class-double-grave-wheel').pending(game).length?(()=>{
        const ids=roomAuthority.controlledTrainerIds(game,requestAuthenticatedUser(req)?.id||'');
        return {doubleGrave:require('./class-double-grave-wheel').view(game,ids),
          routeScreech:ids.flatMap(id=>require('./class-screech-route').view(game,id))};
      })():{}),
      ...((game.betSlips?.length||game.state.battleSchedules) ? {
        betSlipOptions:roomAuthority.controlledTrainerIds(game,requestAuthenticatedUser(req)?.id||'').map(id=>require('./class-bet-slip').view(game,id)).filter(Boolean)
      } : {}),
      ...(game.gritLosses?.some(r=>r.gymId===game.state.series+':G'+Number(game.state.gym)) ? {
        beginnersGritOptions:roomAuthority.controlledTrainerIds(game,requestAuthenticatedUser(req)?.id||'').flatMap(id=>require('./class-beginners-grit').view(game,id))
      } : {}),
      ...(Object.hasOwn(game.state,'doubleMajor') ? {
        secondaryClassView:require('./modifier-double-major').view(game,roomAuthority.controlledTrainerIds(game,requestAuthenticatedUser(req)?.id||''))
      } : {}),
      perkSystem: game.state.perkSystem || {},
      tokenLifecycle
    });
  }

  if (resource === "activity" && !resourceId && req.method === "POST") {
    const body = await readBody(req);
    const game = readGame(gameId);
    const embargoTradeConflict = require('./embargo-transaction-guard.js').conflict(game, {}, [body]);
    if (embargoTradeConflict) return sendError(res, 409, embargoTradeConflict);
    const transactionConflict = require('./transaction-commands.js').activityConflict(game, body);
    if (transactionConflict) return sendError(res, 409, transactionConflict);
    if ([body, ...(game.activity || []).filter(entry => entry.id === body.id), ...(game.state?.interactionEvents || []).filter(entry => entry.id === body.id)]
      .some(require("./referee-legacy-authority.js").activity)) return sendError(res, 409, "Declare Tokens through the authoritative Referee.");
    if (require("./referee-save-guard.js").ownsActivity(game, body.id)) return sendError(res, 409, "Use Referee commands for this interaction.");
    const activity = upsertGameActivity(game, {
      id: body.id || `server-activity-${Date.now()}-${randomUUID().slice(0, 6)}`,
      ...body,
      createdAt: body.createdAt || nowIso()
    });
    game.version = Number(game.version || 0) + 1;
    game.updatedAt = nowIso();
    writeGame(game);
    broadcast(game.id, {
      type: "activity-created",
      gameId: game.id,
      version: game.version,
      clientId: body.clientId || "",
      activity
    });
    return sendJson(res, 201, sanitizeSharedGamePayloadForDelivery({ activity, version: game.version }));
  }

  if (resource === "activity" && !resourceId && req.method === "GET") {
    const game = readGame(gameId);
    return sendJson(res, 200, sanitizeSharedGamePayloadForDelivery({ activity: game.activity || [], version: game.version }));
  }

  if (resource === "activity" && resourceId && subresource === "responses" && req.method === "POST") {
    const body = await readBody(req);
    const game = readGame(gameId);
    const embargoTradeConflict = require('./embargo-transaction-guard.js').conflict(game, {}, [body.activity || {}]);
    if (embargoTradeConflict) return sendError(res, 409, embargoTradeConflict);
    const transactionConflict = require('./transaction-commands.js').activityConflict(game, body.activity);
    if (transactionConflict) return sendError(res, 409, transactionConflict);
    if (require("./referee-save-guard.js").ownsActivity(game, resourceId)) return sendError(res, 409, "Use Referee commands for this interaction.");
    if (!(game.state?.players || []).some((player) => player.id === body.playerId)) {
      return sendJson(res, 400, { error: "Choose an existing Trainer before responding." });
    }
    if (roomAuthority.linked(game)) {
      const user = requestAuthenticatedUser(req);
      if (!user) return sendJson(res, 401, { error: "Log in to respond for your Trainer." });
      if (!roomAuthority.controlledTrainerIds(game, user.id).includes(body.playerId)) {
        return sendJson(res, 403, { error: "You cannot respond for this Trainer. Check your assigned seat." });
      }
    }
    game.activity ||= [];
    const responseSources = [game.activity.find((entry) => entry.id === resourceId),
      game.state?.interactionEvents?.find((entry) => entry.id === resourceId), body.activity];
    const coldWaveResponseConflict = require("./cold-wave-guard.js").activityConflict(game, {
      id: resourceId, responses: [body]
    });
    if (coldWaveResponseConflict) return sendError(res, 409, coldWaveResponseConflict);
    if (responseSources.some(require("./referee-legacy-authority.js").activity) || require("./referee-legacy-authority.js").tokenRecord(body)) {
      return sendError(res, 409, "Use authoritative Referee responses; legacy Token chains require recovery.");
    }
    if (responseSources.some(provisionalDeclarationRuntime.isActionLocationActivity)) {
      return sendJson(res, 409, { error: "Action effects cannot be responded to." });
    }
    // A lost acknowledgement must not let a retry merge an older Activity
    // snapshot over subsequent responses or a completed resolution.
    const savedActivity = body.id && responseSources.slice(0, 2).find((entry) =>
      entry?.responses?.some((response) => response.id === body.id));
    const savedResponse = savedActivity?.responses.find((response) => response.id === body.id);
    if (savedResponse) {
      const retryIdentity = {
        ...body,
        type: body.type || "response",
        respondingToPromptId: body.respondingToPromptId || body.promptId || "",
        promptId: body.promptId || body.respondingToPromptId || ""
      };
      const responseIdentityFields = ["type", "playerId", "tokenId", "tokenName", "respondingToPromptId", "promptId"];
      if (responseIdentityFields.some((field) => String(savedResponse[field] || "") !== String(retryIdentity[field] || ""))) {
        return sendJson(res, 409, { error: "This response ID already belongs to a different response. Refresh the interaction before trying again." });
      }
      return sendJson(res, 200, sanitizeSharedGamePayloadForDelivery({
        activity: savedActivity, response: savedResponse, version: game.version
      }));
    }
    if (responseSources.slice(0, 2).some((entry) => entry && (
      provisionalDeclarationRuntime.isProvisionalActivity(entry)
      || entry.payload?.responsesAllowed === false
    ))) {
      return sendJson(res, 409, { error: "Responses are not open for this interaction. Wait for its declaration to be confirmed." });
    }
    let activity = isPlainObject(body.activity) && body.activity.id === resourceId
      ? upsertGameActivity(game, body.activity)
      : game.activity.find((entry) => entry.id === resourceId);
    if (!activity) {
      activity = {
        id: resourceId,
        title: body.activityTitle || "Respondable Activity",
        status: "open",
        responses: [],
        createdAt: nowIso()
      };
      activity = upsertGameActivity(game, activity);
    }
    activity.responses ||= [];
    const response = {
      id: body.id || `activity-response-${Date.now()}-${randomUUID().slice(0, 6)}`,
      type: body.type || "response",
      playerId: body.playerId || "",
      source: body.source || "",
      status: body.status || "",
      tokenId: body.tokenId || "",
      tokenName: body.tokenName || "",
      note: body.note || "",
      targetText: body.targetText || "",
      respondingToPromptId: body.respondingToPromptId || body.promptId || "",
      promptId: body.promptId || body.respondingToPromptId || "",
      promptStepId: body.promptStepId || "",
      createsPrompt: body.createsPrompt !== undefined ? Boolean(body.createsPrompt) : body.type !== "pass",
      canceledAt: body.canceledAt || "",
      cancelReason: body.cancelReason || "",
      eventOrder: Number(body.eventOrder || 0),
      createdAt: body.createdAt || nowIso()
    };
    if (!activity.responses.some((entry) => entry.id === response.id)) activity.responses.push(response);
    activity.status = body.activityStatus || activity.status || "open";
    activity.updatedAt = nowIso();
    activity = upsertGameActivity(game, activity);
    game.version = Number(game.version || 0) + 1;
    game.updatedAt = nowIso();
    writeGame(game);
    broadcast(game.id, {
      type: "activity-response",
      gameId: game.id,
      version: game.version,
      clientId: body.clientId || "",
      activityId: activity.id,
      activity,
      response
    });
    return sendJson(res, 201, sanitizeSharedGamePayloadForDelivery({ activity, response, version: game.version }));
  }

  if (resource === "activity" && resourceId && subresource === "status" && req.method === "PUT") {
    const body = await readBody(req);
    const game = readGame(gameId);
    const coldWaveStatusConflict = require("./cold-wave-guard.js").activityConflict(game, {
      ...((game.state?.interactionEvents || []).find(row => row.id === resourceId)
        || (game.activity || []).find(row => row.id === resourceId) || {}),
      ...(body.activity || {}), id: resourceId, status: body.status
    });
    if (coldWaveStatusConflict) return sendError(res, 409, coldWaveStatusConflict);
    const embargoTradeConflict = require('./embargo-transaction-guard.js').conflict(game, {}, [body.activity || {}]);
    if (embargoTradeConflict) return sendError(res, 409, embargoTradeConflict);
    const transactionConflict = require('./transaction-commands.js').activityConflict(game, body.activity);
    if (transactionConflict) return sendError(res, 409, transactionConflict);
    if ([body.activity, ...(game.activity || []).filter(entry => entry.id === resourceId), ...(game.state?.interactionEvents || []).filter(entry => entry.id === resourceId)]
      .some(require("./referee-legacy-authority.js").activity)) return sendError(res, 409, "Use authoritative Referee resolution; legacy Token chains require recovery.");
    if (require("./referee-save-guard.js").ownsActivity(game, resourceId)) return sendError(res, 409, "Use Referee commands for this interaction.");
    game.activity ||= [];
    let activity = isPlainObject(body.activity) && body.activity.id === resourceId
      ? upsertGameActivity(game, body.activity)
      : game.activity.find((entry) => entry.id === resourceId);
    if (!activity) return sendError(res, 404, "Activity not found");
    activity.status = body.status || activity.status;
    activity.resolutionMode = body.resolutionMode || activity.resolutionMode || "";
    activity.resolvedAt = body.resolvedAt || activity.resolvedAt || (activity.status === "open" ? "" : nowIso());
    activity.updatedAt = nowIso();
    activity = upsertGameActivity(game, activity);
    game.version = Number(game.version || 0) + 1;
    game.updatedAt = nowIso();
    writeGame(game);
    broadcast(game.id, {
      type: "activity-status",
      gameId: game.id,
      version: game.version,
      clientId: body.clientId || "",
      activityId: activity.id,
      activity,
      status: activity.status
    });
    return sendJson(res, 200, sanitizeSharedGamePayloadForDelivery({ activity, version: game.version }));
  }

  return sendError(res, 404, "Not found");
}

async function handleRequest(req, res) {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (hostedBeta) {
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      const verdict = hostedBeta.allow(req, url);
      if (!verdict.ok) {
        if (verdict.challenge) res.setHeader('WWW-Authenticate', 'Basic realm="Rival Saga Private Beta"');
        if (verdict.status === 429) res.setHeader('Retry-After', '60');
        return sendError(res, verdict.status, verdict.error);
      }
    }
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    if (serveStatic(req, res, url.pathname)) return;
    if (req.method === "GET" && SITE_SHELL_ROUTES.has(url.pathname.replace(/\/+$/, "") || "/")) {
      if (serveStatic(req, res, "/index.html")) return;
    }
    sendError(res, 404, "Not found");
  } catch (error) {
    console.error(error);
    sendError(res, 500, hostedBeta ? 'Server error' : error.message || "Server error");
  }
}

const server = http.createServer(handleRequest);

if (require.main === module) {
  ensureDataDirs();
  server.listen(PORT, () => {
    const address = server.address();
    console.log(`Rival Saga server running at http://127.0.0.1:${address?.port || PORT}`);
  });
}

module.exports = {
  server,
  handleRequest,
  validateGameStateStructure,
  stripPrivateForesightSetDataFromSharedPayload,
  sanitizeSharedGamePayloadForDelivery
};

