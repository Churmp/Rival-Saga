> **Authority: PROJECT TODO**
> Implementation checklist derived from the rulebook and explicit user decisions. It does not create gameplay rules. Verified behavior belongs in `IMPLEMENTATION_STATUS.md`.
> This file retains historical work packages. [Alpha completion matrix](ALPHA_COMPLETION_MATRIX.md) is the current project-wide queue; follow an older “next” statement only when the matrix points to its owning section.

## Manual tools audit — October 16

See [League Manager tool audit](docs/LEAGUE_MANAGER_TOOL_AUDIT.md). Preserve useful host editing capabilities; prioritize Demo, Max Resources and Full Reset rather than migrating every old helper. Current Max/Reset/import paths are client snapshot mutations and conflict with new server protections. No tools were removed.

## Active scope — Action Phase, October 16

Use [the current Action Phase checklist](ACTION_PHASE_CHECKLIST.md) for completion work. It supersedes older migration next-step notes below. Battle-page work, tiebreak UI and final Saga completion are parked. Fresh tests pass, but shared-save authority gaps, disabled Game Corner games and automatic Bulletin adjudication remain open.

## Series transition checkpoint — 2026-10-16

Normal linked progression now settles Series points before final Shopping; carryover, cleanup and incoming Battle Box shuffle are connected. Two-player standard-schedule ties resolve through existing head-to-head rules. Remaining structural work: competitive tiebreak battle entry for unresolved multi-player ties, final Saga completion, and clearer transition readiness presentation. Unsupported effects, modified schedules and old facility recovery remain separate exceptions.

## Action-phase Legacy completion checkpoint — 2026-10-11

- Connected and browser-tested: initialization, Random Retrieval, Direct Retrieval, Transfer and free duplicate-Legacy encounter acquisition, with Ticket accounting and host undo.
- Ball declarations apply to a chosen Legacy copy under the existing legality/refund rules; persistent development remains attached.
- Main remaining Legacy feature: automatic end-of-Series carryover, persistence cleanup and new-Series Battle Box shuffle. Existing-save initialization remains a separate recovery flow.

## Legacy initialization checkpoint — 2026-10-11

- Added and browser-tested one-time explicit Battle Box setup for old unassigned Legacy records. No Action/Ticket cost, no automatic changes to runtime saves, no repeat reshuffle.
- Next: direct/transfer linked-browser scenarios and free duplicate-Legacy encounter acquisition. Full Series carryover and automatic new-Series shuffle still need integration; do not reuse this recovery command to reshuffle an already assigned pool.

## Legacy interface checkpoint — 2026-10-10

- Added: Route-adjacent Legacy Access panel, explicit Action entry, server service controls, older Ticket compatibility and client membership preservation.
- Verified linked browser: one-candidate random retrieval, save/reload and host undo; desktop/mobile panel reviewed.
- Next: Battle Box initialization and Series transition wiring; direct/transfer browser scenarios; separate free duplicate-Legacy encounter choice. Existing saves without a Battle Box remain unavailable rather than silently shuffled.

## Legacy server service checkpoint — 2026-10-10

- Implemented: authorized Action visit; random/direct retrieval and inactive swap; exact Ticket charging; saved random replay; shared completion; host undo; targeted snapshot protection.
- Verified: command scenarios and isolated HTTP persistence/reversal. Browser UI remains unimplemented.
- Next: audit old Legacy Ticket records and Battle Box initialization, then add Legacy Access beside Routes and run a linked browser playthrough. Do not silently shuffle runtime saves.
- Still separate: free duplicate-Legacy encounter selection, Series transition integration and broader shared-state economy migration.

## Legacy implementation progress — 2026-10-10

- Added and tested the internal server roster transition module for the three distinct pools, exact-instance retrieval and inactive/Battle Box swaps.
- Next: authorized Legacy visit/choice commands, Ticket payment, persisted random offers and host undo; then snapshot protection and the Route-adjacent interface.
- Not yet connected to live gameplay. Current team-reference checks belong in the command integration. Existing saves have not been assigned or shuffled into Battle Boxes.

## Agreed Legacy Access implementation — 2026-10-10

The roster/service distinction is now settled in [RULEBOOK.md](RULEBOOK.md). Implement in this order:

1. Represent inactive Legacy History, Battle Box membership and current-Series roster eligibility separately on stable Pokémon identities. Audit old saves before assigning any existing Legacy records to a Battle Box; do not silently shuffle user saves.
2. Add the server-authorized Legacy Access visit through shared Action accounting and destination completion.
3. Add Random Retrieval (Battle Box to current roster, 1 Ticket), Direct Retrieval (same destination, 2 Tickets), and Transfer (inactive/Battle Box swap, 1 Ticket). Save random offers across retry, reload and host undo.
4. Add a Legacy Access entry alongside Routes, showing Battle Box contents and the three service buttons. Reuse player authority, inventory accounting, logs and host undo.
5. Integrate the separate free duplicate-Legacy choice into normal encounter acquisition, preserving the original Pokémon and its development.
6. Verify seat isolation, insufficient Tickets, capacity, stable identity, stale requests, save/reload and undo dependencies in command and linked-browser tests before marking complete.

## Current migration checkpoint — 2026-10-10

- Completed: protect roster release lifecycle against shared-save resurrection/deletion/duplication; linked HTTP rejection and host undo verified.
- Next roster work: map the old Active/Legacy controls to current Legacy History/Battle Box/transfer rules before migrating; do not preserve a free-transfer shortcut by default.
- Still open: evolution, manual adjustments, trades and broader roster/economy snapshot authority. Token effects remain deferred.

## Roster release server migration — 2026-10-10

Existing player-sheet release now uses a seated-player server command with version/retry checks, exact Pokémon identity, release Series/Gym/reason/timestamp, Pokémon history, shared ownership-list synchronization and host undo. Development stays on the same record for Center restoration. Rentals, facility-held/reserved Pokémon and current team selections cannot be released; historical Gym teams do not block release.

Validated ownership/stale-state/dependency cases, persisted release/refund and historical-team behavior, plus linked browser release/save/reload/undo. This migrates a roster producer; direct shared snapshot authority for roster species/status/development remains open until other existing roster writers are migrated. Roster moves/evolution/manual adjustments and trade paths remain to audit. Token effects and automatic quest adjudication remain deferred.

## Bulletin Gym rollover persistence — 2026-10-10

After an accepted shared-state save, the server expires unfinished quests from earlier known Gyms and marks their active sessions expired. Completed/paid and failed quest history is preserved. Expiry is idempotent and does not create an undo decision. Free-visit eligibility now uses an exact known Series/Gym distance of one, including Gym 9 to the next Series Gym 1; unknown Series cannot qualify through the old fallback.

Validated command lifecycle cases and linked-browser Shop-to-next-Gym save/reload, second ordinary save, zero-Action earned visit and host entitlement refund. Current-Gym quests remain available through Shop; old outcomes are already rejected by the command current-Gym check. Generic economy/inventory/roster snapshot authority remains open; automatic quest evidence and Token effects remain deferred.

## Bulletin confirmation and save protection — 2026-10-09

Connected confirmation now runs on the server, requires the finished three-quest selection, closes the shared Action operation/reservation, and keeps the quest session active for later claims. Host confirmation undo restores its draft and Action checkpoint. Normal browser cleanup of the completed destination reservation is tolerated; a new destination or later Action change blocks undo.

Linked snapshot saves reject Bulletin session additions/deletions/duplicates, quest/reward/status edits and server-owned visit/operation changes. Normal session defaults are compared consistently. Confirmation, reroll/replay, normal save/reload and host undo pass linked-browser regression; command tests cover forged records and lifecycle checkpoints. Automatic quest evidence integration, generic economy/inventory/roster input authority, and broader phase-expiry integration remain separate work. Token effects remain deferred.

## Bulletin draft choices migration — 2026-10-09

Linked quest rerolls and existing Quest Log discard now use server commands. They require the acting seat and current unconfirmed Bulletin operation. First reroll is free; later rerolls consume an available canonical Reroll inventory record. Private bulletinRerollReplay saves replacements by Gym/player/source quest ID across undo. Host draft undo restores the session and exact inventory checkpoint while retaining saved results. Command tests cover discard, free/paid rerolls, replacement replay and exact refund; linked browser reroll/reload/undo/replay passes.

Next migrate confirmation and close direct browser writes to Bulletin sessions and Action records. Automatic quest evidence and generic Token effects remain deferred. This step preserves the existing contextual Reroll use rather than expanding Token mechanics.

## Bulletin visit and initial draft migration — 2026-10-09

Bulletin start now validates the seated actor, Action turn and reserved destination on the server, creates the shared Action operation/session, and draws the initial three quests (four for the existing Quest Log perk). Private bulletinReplay retains the initial draft by Series/Gym/player across host visit undo. Earned next-Gym free visits cost zero Actions and undo restores their entitlement. Command tests and linked-browser visit/reload/undo pass.

Rerolls, Quest Log discard and confirmation remain client-driven and are next. Session snapshot protection is not complete until those writers migrate; initial draft replay alone does not secure all draft edits. Outcome commands already own payout/failure. Automatic quest evidence integration and Token effects remain deferred.

## Bulletin Board outcome migration — 2026-10-09

Existing player-confirmed quest completion/failure now uses authenticated server commands with version/retry checks. The shared official quest catalog moved unchanged from app.js to bulletin-quest-data.js; the server derives rewards from difficulty and checks title/description membership, writes payment/ledger/log, awards completed-all next-Gym free-visit eligibility, and supports host outcome undo. Linked browser payment/reload/refund/failure and focused command tests pass. Quest achievement is still player-confirmed; automatic evidence integration remains deferred.

Next migrate Bulletin Board visit creation, draft/rerolls and confirmation, preserving revealed results across undo, then protect those session inputs from legacy snapshot writes. Those inputs remain client-driven today, so this payout migration is not full Bulletin Board authority. Generic balance/inventory/roster snapshot closure remains outstanding. Token-effect work stays deferred.

## Action roster data foundation and scope — 2026-10-09

Steven has deferred Token-effect implementation and stated Follow Me is being removed; do not expand Token mechanics while completing Action Phase migration. Removal/catalog reconciliation is deferred to the Token rules pass.

The existing per-game server save contains permanent pokemonRecords, player inventories (items/TMs/Tokens), money ledger, Action sessions and private server records. Stable Pokémon instance IDs connect roster records to team drafts and locked snapshots. Base stats come from shared species data; development belongs to the instance and effective stats are derived during team validation. Rentals remain temporary Action-session records. No separate competing player-sheet Pokémon store is needed.

Shared team-rule-context.syncOwnershipLists now derives player display name/ID lists from canonical pokemonRecords for the browser and server Graveyard sacrifice, Center restoration and Legendary Hunt acquisition. It preserves exact records/development and team references, includes Legacy ownership, excludes released/removed records, and does not insert rentals into permanent ownership. Existing command checkpoints continue to handle undo. This consolidates derivation; it does not yet prohibit all legacy roster or inventory snapshot writes. Next keep migrating Action producers and their persistence boundaries; Token effects remain deferred.

## Ditto inventory conversion migration — 2026-10-09

Connected Ditto conversions now use an authenticated inventory command, reusing the canonical Token-copy helper and ordinary Control timing. The server validates the exact owned usable record, destination definition, version and retry receipt; consumes Ditto, preserves Follow Me consumption copies and Safeguard protection, records the conversion, and stores host undo privately. Generated copy operations omit broad client rollback snapshots. Undo conservatively requires all inventory and copy/consumption checkpoints to remain unchanged.

Verified: command tests cover conversion/retry/persisted undo, invalid inputs/ownership/timing, cooldown and post-payout timing, and Follow Me inventory dependency; linked browser conversion/reload/host refund passes. This migrates Ditto only. Other Token resolution/response producers and generic inventory/roster/economy snapshot authority remain open.

## Shop checkout migration — 2026-10-09

Connected cart checkout and Buy Now now use the Shop server command. Existing utility/resource definitions moved from app.js into shared shop-data.js. The server resolves standard products and named variants, enforces timing/TM access, prices quantities, spends current-Gym Hunt credit, grants inventory, writes ledger/log and supplies host undo with balance/inventory dependency checks. Private retry receipts prevent duplicate payment. A quote mismatch rejects checkout instead of silently charging a changed price. Legacy Ticket quantities use progressive per-ticket prices; older same-price multi-ticket cart rows must be rebuilt as individual additions. Custom catalog overrides are not supported by this command.

Verified: 66 Action/Shop command tests and linked browser Buy Now/cart purchase/reload/refund; syntax checks pass. Generic balance/inventory/roster browser-save authority and broader item-consumption migration remain open. This migrates purchase producers without claiming that all economy state is server-protected.

## Shop transaction migration — 2026-10-09

Badge Point purchases now use the Shop server endpoint in linked rooms, retaining the existing $4,000 plus $1,000 per prior Series purchase rule and Shop-only timing. The command owns payment, Badge count, purchase count, ledger/log, retry receipts and host undo. Local/demo behavior remains unchanged. Command tests cover pricing, retries, authorization, timing, funds and persisted undo; linked browser purchase/reload/refund passes. General cart/direct item checkout and shared economy snapshot authority remain unmigrated; migrate those existing producers next rather than redesigning their gameplay.

## Ranger saved-visit identity checks — 2026-10-09

Linked saves now reject duplicate Ranger visit IDs (including duplicates disguised as another destination), conversion of another destination into Ranger, and browser lifecycle/accounting edits to older Ranger visits. This prevents injected entitlements and reactivation of cancelled visits through these paths. Unchanged legacy records remain accepted. Command regression coverage and the linked Ranger purchase/reload/undo/completion browser scenario pass; generic balance, inventory and roster save authority remains open.

## Ranger Adaptive Loadout purchase migration — 2026-10-08

Completed this slice: migrate Adaptive Loadout payment/entitlement to Ranger server commands and verify browser reload/host undo. Continue auditing remaining Action service writers and legacy shared balance/inventory/roster producers; do not treat Ranger purchase migration as complete global save authority.

## Ranger rental migration — 2026-10-08

Rental purchase now uses the Ranger server command: saved option validation, server Gym-tier pricing, once-per-Gym enforcement, ledger/log/payment and exact temporary rental record. It integrates with the existing battle roster rather than the permanent collection. Host purchase undo refunds and removes the rental only while session, balance and team checkpoints remain unchanged.

Saved rental pools cannot be rewritten or supplied by linked browser saves. New visits initialize on the server; older active visits with missing pools initialize once on state load, persist with a version update, and preserve existing three-option pools. Linked browsers no longer generate missing pools.

Validation: three Ranger command tests cover permissions, rentals, replay/undo dependencies, next-Gym disappearance and one-time legacy pool initialization. Browser rental purchase/reload/battle-roster visibility/refund and visit completion regression passes. Full private team-lock/battle lifecycle QA and generic shared economy/roster authority remain separate work. Next audit remaining Ranger adapters and purchase/log snapshot fields before moving to Bulletin Board integration.

## Ranger visit and permission purchases — 2026-10-08

The ranger endpoint now owns visit creation, Tera/Z-Move/Mega Permit purchases, and once-per-Gym Reserve registration. It validates seat ownership, active Action operation, prices and funds; writes ledger/session/log records; and exposes host visit/purchase undo with dependency checks. Existing report, reserve-lineup and adaptive commands are reused unchanged. Browser snapshots cannot forge these permissions or visit accounting. Purchase undo conservatively blocks any later team/builder changes.

Browser QA found rental-pool initialization invalidated the visit undo checkpoint. The server now initializes the same shared Gym pool before recording the visit, preserving existing saved pools. This fixes visit refund after viewing Ranger; rental purchase and broader pool authority still need migration.

Validation: command coverage for all permits, Reserve/team-size integration and full refund; linked browser permit/registration/reload/undo/visit refund/replay/completion passes. Next: rental pool protection, rental purchase and exact temporary-record undo, then audit remaining Ranger paths. General roster/economy snapshot trust remains open.

## Hunt reward lifecycle checkpoint — 2026-10-08

The linked-browser bonus-Action regression passes: a server-claimed +2 Actions reward produces allowance 5 in both shared timing and the Route ledger, survives visit completion and subsequent save/reload, and leaves four Actions after the spent visit. The existing local/demo cash-out lifecycle test also passes for training, Tokens, Shop Credit checkout/undo, and next-Gym expiry. No production change was required for those connections.

Keep the distinction: Shop checkout is still a legacy client mutation, so the local Shop Credit test does not prove server-authorized checkout. General economy/inventory/roster authority remains open. Game Corner's currently available game commands are migrated; Alter Ego/Modifier Roulette remain deferred. Next Action destination audit: Ranger Base visit, rental and rewards, reusing existing report/reserve/adaptive server commands. Bulletin Board remains late in the agreed order.

## Legendary Hunt server migration — 2026-10-08

The Game Corner endpoint now owns Hunt start/payment, once-per-Gym eligibility, round rolls, continue choices, cash-out and Legendary packages. Shared reward definitions remain in legendary-hunt.js; server eligibility reuses the same tier/status data. Private huntReplay retains each round's roll and offers by player/Gym, including after visit undo. Rewards include cash/ledger, Tokens/Candies/Shop Credit, Badges, bonus Actions, exact-instance development and Legendary roster acquisition. Host undo checks session/player/reward records and ledger dependencies; newly acquired Pokémon referenced by team data cannot be removed by undo.

Browser snapshots now reject changes to Hunt, House Credit, played games, purchases, loss-credit markers, results and pending choices. Generic player inventory/currency/roster inputs remain a separate trust gap. Custom Token catalog overrides remain unsupported by server Game Corner rewards. Alter Ego and Modifier Roulette remain disabled for their existing dependency reasons.

Validation: command coverage for the full reward catalog and Legendary package, payment/replay, ownership and team-reference undo; browser Hunt start/roll/replay and Legendary acquisition/reload/undo. This is not complete lifecycle QA for every reward, including later Shop Credit spending or bonus-Action use. Next audit Game Corner edge cases and reward consumers, then remaining Ranger/Bulletin migration as scoped.

## Token Roulette server migration — 2026-10-08

Game Corner commands now own Roulette entry payment, initial wheel, every spin, cascading extra spins, Draft/Vault choices, Token awards and eligible complete-loss credit. Private rouletteReplay retains wheels and sequential outcomes/options by Gym/player/Action ordinal across undo; sendJson omits it. undoTokenRoulette restores the unchanged session, actor balance/inventory and its own ledger rows. Browser saves cannot rewrite Roulette state, choices or Roulette payment records. The server uses the standard shared Token catalog; custom room catalog overrides are not implemented in this command.

Validation: focused tests exercise every wheel-space type, saved replay, payment/rewards, undo and loss-credit eligibility; browser flow covers entry, spin, reload, replay and full reversal before visit undo/completion. Pending choice coverage in that browser flow depends on its draw; deterministic choice coverage is at command level. Legendary Hunt remains client-driven, so general House Credit/shared economy authority is still open. Next migrate Legendary Hunt and then close shared Game Corner payment/session fields.

## Game Corner visit migration — 2026-10-08

Game Corner visit creation now uses the game-corner server endpoint with authenticated actor, accepted destination, turn/allowance and blocking-state validation. game-corner-visit.js grants $2,000 House Credit ($3,000 with existing House Player), links the shared operation, and records undoGameCornerVisit. Host undo requires an unchanged visit and Gym state; snapshot saves cannot fabricate starts, change visit identity/accounting or finish/reopen visits. Private gameCornerReceipts support retry safety.

Validation: command test covers base/bonus credit, ownership, duplicate retry, accounting guard and JSON-persisted undo; browser test covers start, reload, Action refund, replay, completion and subsequent save. Credit spending and rewards are still client-driven: next migrate Token Roulette, then Legendary Hunt. Alter Ego and Modifier Roulette remain unavailable pending their dependencies. This does not yet close House Credit or global inventory/economy input trust.

## Graveyard browser completion checkpoint — 2026-10-08

The linked-browser regression now covers an older awaiting-resolution Rite: completion is rejected while pending; recovery closes its obsolete interaction without applying the effect; the server applies the chosen effect; undo remains usable; normal completion and a subsequent snapshot save/reload preserve exactly one Action spend. Pending Token recovery also has command tests, including refusal of already-applied/mismatched records.

Graveyard's main decision migration is functional. This is not full effect lifecycle or multiplayer privacy QA: generic inventory/roster/status writes remain open, and legacy corrupted records are deliberately rejected. Next destination: Game Corner's currently available games, keeping unfinished class/identity and Modifier systems deferred. npm run test:action-server now provides a combined focused regression command for Store, Frontier, Center, Graveyard and shared completion.

## Graveyard pending recovery and save audit — 2026-10-08

recover-pending validates the acting account, current operation and saved unresolved interaction. It closes the obsolete interaction and reopens the saved Rite target selection (or Token selection) without applying effects or charging value. Live Referee redirects linked-room legacy resolution to recovery; the Graveyard panel offers Reopen Saved Selection. Already-applied, terminal or mismatched records are rejected rather than guessed.

Snapshot saves now reject changes to Graveyard Rite/result records, pending links, interaction payload/status and fabricated interaction events. Main Graveyard decisions have server commands; broader inventory/roster/status input writes still remain outside this boundary. Validation: eleven Graveyard command tests and two browser regressions; legacy recovery itself has focused command coverage, not a dedicated browser migration scenario. Remaining QA includes legacy recovery variants, completion and effect lifecycle interactions before declaring full gameplay verification.

## Graveyard Token removal — 2026-10-08

Token destruction/theft now uses the server Graveyard command, validating the active visit, completed Rites, exact inventory instance, remaining Destroy Value and existing Sticky Hold/Safeguard protections. Host undo restores affected inventories and session accounting if unchanged. Snapshot writes cannot edit removal accounting. Existing tokenValue/default valuation is preserved; general legacy inventory writes remain an open authority boundary.

Validation: focused destruction/theft/retry/refund and Safeguard checks, plus browser destruction/reload/undo integrated with Rite resolution. Older pending Graveyard interaction recovery and final cross-path audit remain unfinished; do not claim complete Graveyard migration yet.

## Graveyard effect progress — 2026-10-08

- Done: server target validation and immediate non-Curse Rite resolution; protection-aware undo; command coverage for all tiers and browser Badge Hex/reload/undo proof.
- Next: Token destruction/theft and older pending-interaction compatibility, then final Graveyard audit.
- Generic economy/roster/status save authority and broader effect lifecycle QA remain open.

## Graveyard selection progress — 2026-10-08

- Done: server Rite choice, weighted Curse pool, retained offers, Grave Robbery allowance, host selection undo, and browser reload/replay checks.
- Next: non-Curse Rite target/effect resolution, then Token destruction/theft. Preserve non-responsive Action effects and existing protection behavior.
- Broader legacy roster/economy/status writes remain tracked separately.

## Remaining Action migration audit — 2026-10-07

- Graveyard: server start, sacrifice/pricing/Rite rolls, host undo and retained replay are now implemented and browser-tested. Next: Rite selection and Curse offer rolls, then non-Curse effects and Token destruction/theft. Existing Curse Token award command is reused.
- Game Corner: current gameplay remains client-driven; identity games/modifier rewards have known deferred dependencies.
- Ranger Base: server-backed report/reserve/adaptive subfeatures exist; visit, rental and other reward mutations still need an individual audit.
- Bulletin Board: integration remains late in the agreed order.
- Cross-destination: legacy economy/inventory/roster/status saves remain open. Command migration does not by itself secure their inputs.

## Center migration update — 2026-10-07

- Server commands now cover visit/Care Packages, restoration, Emergency Immunity and Curse/Restrict treatment, with host undo adapters.
- Verified the linked treatment/free-paid/undo/reload flow. Broader Curse lifecycle and legacy status/economy save authority remain open.
- Next: audit the remaining Action destinations and shared mutation paths before claiming Action Phase server migration complete.

## Current migration progress — 2026-10-07

- Done this slice: server Center visit start, shared Action spend, Care Package delivery, host visit undo and guarded visit/operation records; focused command and linked browser checks pass.
- Next Center slice: Curse/Restrict treatment across player, roster, lingering and global-rule scopes, with dependent undo.
- Still open: legacy shared economy/inventory/status inputs; Care Package browser scenario across real prior-Gym results. Classes/perks expansion stays deferred.

# Rival Saga implementation roadmap

## Pending reward boundary checks — 2026-10-16

- Corrected next-step scope: do not migrate obsolete Day Care/Dragon’s Den deposit-return mechanics as current gameplay. Current Day Care is a Frontier offer; current Dragon’s Den is a Victory Road City Gate system.
- Done: block unresolved facility notifications and modern Action choices at Series boundary, including inconsistent completed session flags.
- Remaining: explicit old-save reward recovery where needed, current City Gate reward implementation, remaining active-effect cleanup and final-Saga/tiebreak flows.

## Series timer cleanup integration

- Done: connect existing due-timer expiry, Rage linked cleanup, Devolve restoration, timed global-rule expiry and temporary location inventory cleanup to transition.
- Next: server facility return/reward-choice flows and explicitly supported cleanup for remaining active effects. Longer timers and unknown active state still block; do not silently discard them.

## Host Series finalizer connected — 2026-10-11

- Done: host finalization command, linked Next Series integration, supported expiry/reset, private draft archival, atomic roster/shuffle/phase commit and browser persistence/privacy verification.
- Next: connect real cleanup resolvers for active lingering/global rules and outstanding facilities; complete required Victory Road reward resolution where missing.
- Remaining lifecycle: competitive tiebreak entry, modified schedules, automatic Series settlement before final Shopping, final-Saga handling.

## Transition preview — 2026-10-11

Added a pure read-only transition preview with two passing frozen-input tests. It lists carryover/archive IDs, Badge/counter resets, temporary effects, private draft archival requirement and readiness blockers without mutating state or rolling a shuffle. The finalizer patch was rejected by automatic approval review and was not applied. See [the concrete commit plan](docs/SERIES_TRANSITION_COMMIT_PLAN.md). No live games changed.

## Series settlement — 2026-10-11

- Done: one-time server Series placement payout and host control; source guards; browser payout/save/reload verification.
- Remaining prerequisite: dedicated competitive tiebreak procedure for unresolved equal standings, support for rule-modified schedules, and automatic settlement before final Shopping.
- Next transition work: timed cleanup, Badge/counter reset, private-draft rollover and atomic next-Series command requiring settled payouts and every carryover confirmation.

## Carryover UI and final-Shop timing — 2026-10-11

- Done: carryover selector in Gym 9 Shops, room confirmation status, actual browser confirmation/reload/host-undo test.
- Done: preserve final-Shop Badge/counter values; prevent linked games from taking the old Series-change shortcut.
- Next: implement the authoritative finalization command and its payout, cleanup and all-Trainer readiness checks; enable the next-Series control only with that complete path.

## Series transition next steps — 2026-10-11

- Done: server-owned carryover confirmations, host undo, pure roster preservation/archive and saved Battle Box shuffle core; eight focused tests including HTTP persistence.
- Next: move the Gym 9 next-Series boundary behind a server coordinator with verified payout/tiebreak, Victory Road and final-Shop prerequisites.
- Map outgoing temporary effects/facilities, Badge and Series purchase counters, private drafts and final-Saga behavior before enabling automatic commit.
- Add player carryover selection UI and host readiness display; atomically commit only after all Trainers confirm. Replace client Series advancement and reject shared-state bypasses.
- End-to-end QA must cover reload, concurrent confirms, undo before commit, no phase rewind, unchanged permanent development and no reshuffle on retries.

## Current priority — base Routes authority acceptance

October 7 Center migration: restoration and Emergency Immunity now use server commands and shared host undo, with command/browser tests. Next migrate visit creation/Care Packages and Curse/Restrict treatment, retaining shared status semantics. General roster/economy snapshot writes remain open.

October 7: Frontier completion/operation and active-visit effect snapshot bypasses are closed and browser-tested. After-visit effect lifecycle and global economy/roster authority remain open. Next destination migration can proceed while those shared dependencies stay explicitly tracked.

October 7 Frontier training: purchases/credit, research pools/reroll and reward grants now use server commands with retained randomness and shared undo. Next audit direct roster-effect writes and completion/operation snapshot aliases, then proceed to the next destination. All shared economy/roster trust gaps remain tracked until their legacy writers migrate.

October 7 Frontier progress: start, Action spend, private offer roll, Battle Ready selection and their host undo/replay now use server commands. Next migrate purchase/credit, research choice/reroll and reward resolution together, then protect all session and effect writes. Existing class/perk modifiers remain deferred except preserving already-supported behavior.

October 7 completion check: Department Store's shared server completion works through browser reload; forged completion, linked operation changes and Action-spend deletion are blocked. Next migrate Battle Frontier start/selection/offers/payment/research/rewards and shared undo as one coherent chain. Global economy/roster write restrictions remain cross-destination dependencies.

October 7: Department Store start, Action linkage, saved random offers and host visit undo/replay now run on the server. Next verify its shared completion boundary and close remaining store snapshot aliases before moving to Battle Frontier. Global inventory/economy writes still need migration across destinations.

Token Counter purchases have now migrated with the other Department Store transactions. Next is authoritative visit creation and saved random offers, including shared Action spend/linkage and undo replay. Do not mark the whole Department Store server-owned yet.

October 6 direction: migrate the remaining Action destinations. Department Store item/TM purchases, Clearance and sales now use server commands with host undo. Next finish its visit creation/Action linkage, saved random offers and Token Counter; then audit Battle Frontier, Pokémon Center, Graveyard, Game Corner, Ranger Base and Bulletin Board individually. Existing server-backed subfeatures should be reused. Keep classes/perks deferred. Close shared snapshot input writes as their legitimate producers migrate.

The [shared-state audit](docs/ROUTE_SHARED_STATE_AUDIT.md) reproduces editable own balance, encounter Token inventory and owned species through legacy saves. Migrate legitimate transactions before freezing these fields, then run base Routes acceptance QA. Route-record deletion through snapshots is now blocked. Classes and perks, including Route Cartographer and Beast In A Dream, are deferred. Older progress notes below are historical and do not define the current ordering.

October 6: combined Beast/Dream post-reveal undo now works, with original declarations retained unless the host uses the explicit amendment approval button. Browser replay keeps the same Pokémon. Next Route work: production effect grants (Route Cartographer and Beast In A Dream), plus final acceptance and shared-state authority dependencies.

October 6: revealed Route/Extra Encounter starts now refund through host undo while retaining each Route outcome, per Steven's clarification that another Route may be chosen. Remaining: compound post-reveal Ball-declaration undo, effect-backed reveal/injection grants and final acceptance/shared-state dependencies.

October 6: Master Ball selection undo now refunds the Ball and reopens the pending source without refunding its Action/Extra Encounter. Command and linked-browser replay tests pass. Remaining Route-specific work: random post-reveal activation reversal preserving outcomes, effect-backed reveals/injections, and final acceptance coverage; shared-state authority remains a dependency.

October 6 Route completion progress: pre-reveal normal Action and Extra Encounter starts now support host undo with command and browser evidence. Remaining: post-reveal activation reversal without outcome fishing, Master Ball selection undo, production effect grants and shared-state authority dependencies. Keep work scoped to Routes.

October 6: confirmed Repel suppression correlation leak fixed. Selected IDs remain server-side, and Extra Encounter uses server eligibility. Remaining migration includes production effect grants, shared inventory/currency/roster authority, and initial activation undo; continue targeted privacy QA as those systems connect.

October 6 audit finding fixed: full-game responses no longer deliver the internal undo store or Route/Encounter retry collections. Owner/player/anonymous HTTP checks and the undo suite pass. Continue auditing suppression correlations and historical state aliases.

October 6 Repel delivery: unknown resident tiers are now omitted; server aggregate capabilities drive Repel controls and pass undo/replay checks. Continue the final historical-alias/suppression privacy audit before declaring Route privacy complete.

October 6 privacy progress: temporary pools and private reveal/injection operation copies are viewer-scoped; quality/generation metadata stays server-side. Next: replace hidden per-resident tier delivery with server Repel capabilities and audit remaining historical aliases. Authoritative effect grants are still outstanding.

October 6: canonical Route resident identities and knowledge/preference maps now use player-specific delivery with no host bypass. Remaining privacy work includes historical effect aliases, temporary pools and tier/quality metadata; do not label full Route privacy complete yet.

October 5 private-runtime milestone: linked responses no longer expose Route seeds or saved reroll/Repel replay selections. Save/reload and preserved reroll outcomes pass browser checks. Next privacy work is hidden residents, per-player knowledge and remaining metadata; effect grants and broader inventory/currency trust remain outstanding.

October 5 purchase milestone: Extra Encounter payment/Token award now uses a server command with shared host undo, validated through linked-browser reload/refund. Remaining Route migration: effect-backed knowledge/temporary injections, private delivery, shared inventory/currency/roster trust, and initial Action/Extra Encounter/Master Ball activation undo.

October 5 effect boundary: browser writes can no longer fabricate Route knowledge or temporary residents. Unrestricted development injection/reveal adapters are disabled in linked rooms; standalone demos retain them. Next implementation needs concrete server-owned effect grants before these generic adapters become production commands. Private Route delivery is still outstanding.

October 5 handoff: linked browsers no longer generate provisional populations. Missing legacy populations initialize once on server load, and first/new-Series saves return server populations. Existing populations persist. Next: knowledge/temporary-effect commands and private Route delivery; shared inventory trust and activation undo remain tracked separately.

October 5 initialization progress: linked-room saves now authoritatively generate missing current-Series populations and return them to the browser. Existing populations persist. Still needed: remove provisional client generation entirely, migrate knowledge/temporary effects, and restrict hidden Route delivery.

October 5: duplicate preference toggles now use server commands with ownership/knowledge checks, retry persistence and browser-save protection. Verified through command tests and a linked-browser OFF/reload/ON scenario. Next priority is pre-command population initialization; then knowledge/temporary effects and private Route delivery. Earlier entries below are historical.

October 4 acquisition milestone: server-owned roster creation, Beast/Dream grants/Apex refunds, linked settlement and acquisition undo now pass focused command and browser tests. Next: duplicate preferences and pre-command population initialization, then knowledge/temporary effects and player-specific hidden Route delivery. Extra Encounter purchasing, shared inventory trust and initial activation undo remain tracked work. Earlier progress entries below are historical.

October 4: Beast/Dream declaration and exact Ball consumption now run on the server, sharing legality with Frontier. Next priority is authoritative acquisition including permanent grants/Apex refunds, then the remaining initialization, knowledge/temporary effects and hidden-delivery boundaries. Declaration undo is connected; this does not complete acquisition migration.

October 4 migration progress: Master Ball and Repel now use server commands, and the Master Ball snapshot exception is removed. Linked acquisition/undo settles and reopens both the source Action and selection operation. Next: Beast/Dream declarations and grants, authoritative acquisition, knowledge/temporary effects, initialization and hidden delivery. Token purchasing and activation undo remain outstanding where noted below.

Updated: October 3, 2026.

October 4: Extra Encounter activation and its automatic draw now use the server command; pre-draw Ball choices, reload and acquisition undo remain connected. Extra Encounter purchase and activation undo are still outstanding. Master Ball migration should remove the remaining selection compatibility exceptions next.

Route migration: free/paid rerolls and normal Action/opportunity/draw now use authenticated server commands, server RNG and retry receipts. Rerolls retain shared undo. Browser snapshots cannot rewrite existing roll history, normal Action spends or saved permanent populations. Next: migrate client initialization before the first command, Extra Encounter/Repel/Master Ball/Beast/Dream, temporary pool effects and acquisition. Restrict hidden population delivery and protect shared inventory/roster inputs as part of completion, not optional polish. Initial Action/spend undo remains separate unfinished work.

Encounter Tokens: Beast/Dream declarations and permanent grants are connected to Route Effects; failed Apex choices refund the Ball. Quick Ball release/steal and Honey base copying now use server commands and shared undo. Remaining follow-ups include the Beast In A Dream Perk variant and full authoritative migration of legacy Route draws/declarations.

Latest Route undo progress: normal, Extra Encounter and Master Ball acquisitions reopen the same revealed result through shared host undo. Encounter rerolls retain their replacement. Repel refunds its Token while retaining its resident selection for repeat use. Remaining: initial Route choice/spend, Extra Encounter activation and Master Ball selection/Token-use reversals.

## Direction

**AGREED:** Structure and phase flow come before specific effects. Finish the Action Phase before moving into another major gameplay area. Work on one bounded part at a time and reuse existing systems.

**PROPOSED:** The milestone breakdown and destination order below. This is a dependency schedule, not a calendar estimate. Dates will not be invented before the remaining work is inspected.

This replaces the obsolete September 15 checklist. Chaos Table remains cut. Day Care and Silph are Frontier offers, not separate destinations. Do not revive old Ranger credits, escalating visits or Graveyard Curse-wheel mechanics.

## Implementation order

| Order | Work package | Completion checkpoint |
| --- | --- | --- |
| 1 — NEXT | Map the phase cycle | One sourced transition table with ownership, required work and unresolved decisions |
| 2 | Finish shared controls needed by Actions | Correct player acts; pending work blocks progression; retries/reloads cannot skip or duplicate work |
| 3 | Complete Action destinations, one at a time | Each required location feature and downstream handoff works |
| 4 | Action Phase acceptance and freeze | Multiplayer Action round, destination scenarios and handoff into Team Building pass |
| 5 — later | Remaining Battle and post-Gym structures | Complete each area separately in the sourced phase order |
| 6 — later | Remaining specific effects and platform improvements | Integrate into established systems with individual runtime evidence |

Milestones 1–2 are bounded prerequisites for Actions. They do not require finishing every Battle effect, Victory Road reward, class, perk or room-management feature first. An effect required by an Action destination belongs in milestone 3; unrelated effects wait.

## Existing work to retain

These have working implementations and focused evidence; do not rebuild them without a concrete defect:

- Account sessions, explicit Trainer assignments, room ownership/admission, room chat and private messaging.
- Player-specific drafts and team delivery; hosts do not gain hidden-set access.
- Server-created locks, scoped Sabotage set confirmation and atomic public Preview.
- Ranger Reserve lineup commands and ordinary private Battle Reports, including Scout Network.
- Existing Action visits, Frontier Research, Legendary Hunt and location browser scenarios.
- Effect matrix, shared legality providers, logging, persistence and sandbox infrastructure.

This is not certification of every combination or older write path. The latest entries in [implementation status](IMPLEMENTATION_STATUS.md) supersede earlier historical gaps.

## 1. Phase-cycle map — next work package

Draft delivered: [phase cycle and effect insertion map](PHASE_CYCLE_MAP.md), with [retrieved source excerpts](docs/PHASE_CYCLE_NOTION_SNAPSHOT.md). Core mapping is complete; C1, C2 and C3 are agreed and recorded in Notion. Implementation gaps remain separately tracked.

- [x] Read the returned Notion lifecycle sources and compare local timing rules; record conflicts rather than silently reconciling them.
- [x] Produce a transition table with entry, authority, work/completion gates, visibility and implementation status.
- [x] Cover the complete Gym and Series/Saga transition path.
- [x] Map current broad phase aliases and nested flow states without changing rules.
- [x] Mark transitions WORKING / PARTIAL / MISSING using inspected code and existing test evidence.
- [x] Separate Action prerequisites from later effect implementation.
- [x] Confirm Victory Road → Shop → outgoing-Gym cleanup from the fetched source.
- [x] Resolve C1 payout/end-effect order: finalize results, resolve payout-input effects, pay, then remaining End-of-Battle/post-payout work before Victory Road. Record October 1 ruling locally and in Notion.
- [x] Resolve C2 Pre-Gym ordering: previous-Gym placement, first through fifth, with explicit effect exceptions and established initial order for Gym 1; update Notion 2.2/2.3/2.9.
- [x] Resolve C3: immediate Modifier ruleset activation by default; choices/setup after Event evaluation unless written rules require earlier resolution. Align Notion 2.2/2.3/11.A.

**Done when:** the whole loop and its implementation gaps are reviewable in one table. Mapping the whole loop does not mean implementing every phase before returning to Actions.

## 2. Shared structure needed by Actions

Priority update, October 2: shared undo comes next; Bulletin Board integration moves near the end, while Game Corner and Ranger Base are paused. Host-only access is connected to existing log undo and the Ritual server command. Next migrate decision reversals with dependency checks, retained random outcomes and audit history; integrate Routes, then add player undo requests and host review.

Undo progress: the shared server command/request/review path and initial deterministic adapters are working with HTTP and separate-account browser evidence. Remaining integrations are Routes/random-outcome retention, older multi-step Action decisions and the Ritual request adapter. Linked rooms refuse unsafe legacy fallback. See [integration contract](UNDO_FOUNDATION.md).

October 1 progress: server completion now rejects unresolved linked choices, required follow-ups and mismatched sessions; phase saves cannot erase unfinished visits. Linked games also reject advancement with unused Actions. These safeguards are verified, while the broader accounting and boundary scheduler tasks below remain open.

- [ ] Audit and finish Gym-start readiness → Action decision → accepted destination → location resolution → next Action → End-of-Action procedure → Team Building.
- [ ] Finish server authority over progression and Action accounting, including bonus Actions and completion, using existing versioned commands and retry receipts. No voluntary passing; players use available Actions (October 1 ruling).
- [ ] Make Live Referee show the logged-in player's required decision or a clear waiting reason. Progress must not depend on one browser staying open.
- [ ] Enforce Control timing: destination selection is open; accepted commitment closes Control until settlement. Native Action effects do not open opponent response windows.
- [ ] Persist ordered mandatory/optional boundary work, required choices, eligible offers, Skip where allowed and automatic continuation. Connect existing effect implementations rather than creating another engine.
- [ ] Verify reloads, reconnects, duplicate clicks, stale versions and simultaneous players cannot spend twice, reroll saved offers or bypass unfinished work.
- [ ] Identify each remaining Action write's command boundary, server RNG, ledger/log entry, privacy and undo policy. Migrate location-specific writes as that location is completed below.

**Done when:** the shared Action sequence runs across accounts and a server reload without lost decisions or duplicate mutations. Remaining work has a destination/effect name, rather than an open-ended foundation label.

## 3. Complete Action destinations

First reconcile each destination against [the Action source snapshot](docs/ACTION_PHASE_NOTION_SNAPSHOT.md), newer rulebook material and explicit user rulings. These are known starting points, not a fresh certification of every existing feature.

Complete one destination before starting the next. Change this proposed order only for a concrete dependency and record why.

| Order | Destination | Finish or verify |
| --- | --- | --- |
| A | Routes | Current encounter/acquisition flow, remaining Route undo gap, saved outcomes, ownership and turn handoff |
| B | Department Store | Sale slot, discounts and separate caps, Clearance final sale, Token offers, inventory identity and refunds/undo |
| C | Battle Frontier | One selected Pokémon receives Battle Ready and targeted training; three offers, credit, remaining offer variants, Research pools, exact-instance grants and expiry |
| D | Pokémon Center | Free/paid treatment, restoration, Care Package, progressive Immunity, costs, eligibility and undo |
| E | Graveyard | Ritual now awards selected Curse Tokens from the weighted pool, with atomic inventory delivery, retry and undo; actual Curse effects activate separately. Finish remaining legacy write migration and broader protection/perk acceptance |
| F | Game Corner | Alter Ego replaces Trainer Cards/Perk Slots. Shared payment/loss-credit checks and tested card/tier/operation generators exist; next connect authoritative identity rewards and global Modifier effects before enabling the new games. Standard Rare Candy consumption is connected; verify remaining reward variants. |
| G | Ranger Base | Visit/permit authority, rental lifecycle, Reserve and report entitlement; Adaptive Loadout's two legal frozen sets, per-battle selection and both sets in reports |
| H | Bulletin Board | Quest choices/reroll, progress evidence, rewards/carryover; Most Wanted marking and battle-result linkage; distinguish manual reporting from automated completion |

For each destination:

- [ ] Reconcile current rules and dependencies; remove obsolete or misleading options.
- [ ] Complete authoritative costs, limits, random outcomes, selections, rewards and visit completion.
- [ ] Reuse the effect matrix/grants for Pokémon, inventory, money and permission changes.
- [ ] Verify account authority and private/public delivery.
- [ ] Connect required consumers: Teambuilder, inventory use, shopping credit, battle setup or quest tracking.
- [ ] Reconcile Activity Log, ledger and allowed undo without erasing unrelated later work. Private disclosures have an explicit non-undoable boundary.
- [ ] Pass effect-specific runtime, reload/retry, rejection and multiplayer checks.
- [ ] Make the UI clearly show cost, target, pending choice and completion; update verified status.

**Dependency rule:** Build the smallest complete supporting integration an Action feature requires. Adaptive Loadout needs a two-set submission/selection path, but not every Battle effect. A required missing Action feature keeps the Action Phase PARTIAL.

Current Ranger slice: two-set submission, private per-battle selection/export, two-set reports and scoped Set 2 repairs now have runtime coverage. Reserve combinations have focused command coverage across two battles. Next finish chosen-set held-item consumers and broader combined-effect acceptance. Ranger work precedes the proposed destination order because it completes the existing private team/report integration; it does not certify the other destinations.

Route generation updated, October 3: current Notion 4.2.2 preserves the early-game exception for Routes 1–2. Both generators now use 65/35 regional preference and per-resident 70/10/10/5/5 curve spread for Routes 3–9, with 1–9 clamping. Existing populations are preserved. Normal acquisition and encounter reroll now have server undo adapters, including replacement preservation/refund. Remaining adapters include Extra Encounter acquisition, Route selection/spend, Repel and Master Ball. Automatic Event/Modifier triggers remain fixed.

## 4. Action Phase acceptance and freeze

- [ ] Run a complete five-Trainer Action round with separate authenticated sessions and a spectator; check host privacy.
- [ ] Exercise normal/bonus Actions, eligible repeat visits, pending choices, disconnections, stale commands and reconnects.
- [ ] Verify every required destination feature has runtime evidence, not just a contract declaration or wiring test.
- [ ] Finish the last visit, resolve End-of-Action work in order and enter Team Building exactly once.
- [ ] Verify rewards reach their consumers, costs reconcile, awards cannot duplicate and temporary effects expire correctly.
- [ ] Review responsive UI and player-specific instructions; resolve misleading controls and console errors.
- [ ] Publish a completion report with explicit blockers, if any. Mark Actions complete only when required features and acceptance criteria are satisfied.

**Scope stop:** After acceptance, keep Actions closed except for defects or explicit rule changes.

## 5. Later structural work — after Action acceptance

Implement separate work packages in the order established by the phase map:

- [ ] Remaining team membership/revision workflows, battle readiness and reveal transitions; preserve completed lock/Preview work.
- [ ] Authoritative battle recording/correction, payout, standings and End-of-Battle offers.
- [ ] Victory Road qualification, roll settlement and rewards. Reuse [the existing catalog and ledger](VICTORY_ROAD_IMPLEMENTATION.md); keep live mutation disabled until rewards can settle safely.
- [ ] Shopping/cleanup, temporary-resource expiry and next-Gym/Series transitions under the sourced rules.
- [ ] Remaining broad gameplay snapshot writes and private-data aliases, migrated with their relevant subsystem.

## 6. Later effects and platform backlog

Do not pull these ahead of Actions without a direct dependency:

- [ ] Foresight's source/target/recipient and expiration integration; do not assume its disclosure rules match Battle Report.
- [ ] Remaining Tokens and guided-only paths, selected from the current effect matrix rather than obsolete completion counts.
- [ ] Class, perk, salary and Gym Modifier behavior not already required by Action features, grouped by phase.
- [ ] Remaining temporary Pokémon/permission grants, forced membership and multi-Gym lifetimes.
- [ ] Effect-specific rulings, consumption/refund outcomes, redirection and response compatibility; consult current sources first.
- [ ] Owner-replacement voting, archive lifecycle, dedicated spectator presentation and communications polish. Voting thresholds/archive behavior remain OPEN. No co-hosts or group chats.
- [ ] Preserve stable Shops unless a defect or necessary reward integration requires changes.

## Updating this list

Keep design status (AGREED / PROPOSED / OPEN) separate from implementation status (WORKING / PARTIAL / MISSING). Check a task only after its completion condition is verified.

End each work package with what works, where to find it, validation, blockers and the next bounded task. Update this checklist and [implementation status](IMPLEMENTATION_STATUS.md) together. QA uses isolated data, never real saves as fixtures.

**Next task:** use [the agreed phase map](PHASE_CYCLE_MAP.md) to specify the bounded server-owned opening/Action procedure scheduler and its acceptance tests. Do not resume unrelated specific effects.
