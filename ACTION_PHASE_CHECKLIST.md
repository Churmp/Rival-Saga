> **Authority: IMPLEMENTATION CHECKLIST**
> Code and test inventory as of October 16, 2026. This is not a rules source. Gameplay authority remains [RULEBOOK.md](RULEBOOK.md).
> This dated subsystem checklist retains Action evidence. [Alpha completion matrix](ALPHA_COMPLETION_MATRIX.md) controls current project-wide readiness and execution order.

# Action Phase completion checklist

Scope: the eight Action destinations and the shared systems necessary to use them. Battle-page redesign, competitive tiebreak UI, final Saga ending, and exhaustive Perk/Class/Token effect work are parked. The Routes tile cycles to Legacy Access, which keeps its own visit and Action cost.

Checked boxes mean the named implementation exists with recorded focused coverage; they do not certify every combination. Unchecked QA items are verification work, not necessarily missing code. Historical entries in IMPLEMENTATION_STATUS.md describe stages of migration; later entries supersede earlier "next" items.

## Current evidence

Fresh runs on October 16:

- Action server suite: 98 passed.
- Route server suite: 34 passed.
- Undo suite: 36 passed. Some coverage overlaps the other suites; these are not 168 distinct gameplay features.
- Disposable-server shared-save probe: own balance increase, invented ordinary encounter Token, and owned species alteration were still accepted (HTTP 200). Rival balance alteration was rejected (403). Probe exit 1 represents reproduced gaps, not a broken audit.
- Browser scenarios were inspected, not rerun for this checklist. Prior recorded browser passes remain historical evidence; full final Action QA is still open.

## Shared Action foundation — implemented, authority closure incomplete

- [x] Player-scoped destination commands, Action accounting, active-operation checks and version/retry handling exist.
- [x] Completion blocks unresolved encounters, choices, games and required rewards.
- [x] Action-to-Team-Build progression checks unfinished work and remaining Actions.
- [x] Host undo and non-host undo requests exist; destination adapters preserve revealed random results where implemented.
- [x] Reject direct committed-species edits on existing Pokémon IDs in linked saves, including host saves; evolution/reveal/undo regression checks pass.
- [x] Block linked shared-save creation/deletion/replacement of Pokémon IDs; provide an explicit owner-only manual correction command with reason and undo.
- [x] Close shared-save edits to balances, money history, inventories, shop levels, scoring, visit counts and the [audited roster fields](docs/ACTION_SHARED_STATE_WRITERS.md). Host testing and resource corrections use commands.
- [x] Initial bounded [writer map](docs/ACTION_SHARED_STATE_WRITERS.md): separates linked commands/local fallbacks and identifies evolution, trades, corrections, effects and payout dependencies.
- [x] Normal roster evolution migrated with catalog/branch validation, exact identity, reload and host undo.
- [ ] Finish per-field caller checks and migrate necessary writers before locking fields; do not use a blanket write ban.
- [ ] Final two-account browser sweep: ownership, host permissions, retries, reload, completion, undo dependencies and no unwanted response windows.
- [ ] Verify each meaningful decision has a usable undo entry/request path; automated expiry and random rerolls must retain their agreed constraints.

Evidence: [readiness checks](action-operation-readiness.js), [server](server.js), [undo commands](undo-commands.js), [save audit](docs/ROUTE_SHARED_STATE_AUDIT.md).

## 1. Routes — core flow implemented

- [x] Server exploration, tier/regional selection, acquisition and encounter completion.
- [x] Reroll, Extra Encounter, Repel, Honey, Dream Ball, Beast Ball, Master Ball and Quick Ball command flows.
- [x] Saved random replay and host-approved Beast/Dream declaration changes after undo.
- [x] Continue navigation and shared structured roster buffs have browser regression coverage.
- [x] Legacy Access: random/direct retrieval, inactive transfer, older-save initialization and duplicate-Legacy acquisition, with Ticket accounting and undo.
- [ ] Fix the order-dependent combined browser failure affecting Legacy direct/transfer and duplicate-Legacy selection (passes in isolation; reproduced without the latest guard).
- [ ] Recheck the eight-token browser scenarios and multiplayer private encounter delivery at final QA.
- [x] Reject general save changes to Route balance, ordinary inventory and committed species inputs for players and hosts.

Evidence: route-*-commands.js modules, [Route HTTP tests](scripts/test-route-action-server.js), [browser scenarios](scripts/test-v2-route-runtime-sequences.js).

## 2. Battle Frontier — main visit chain implemented

- [x] Choose one Pokémon; give Gym-only Battle Ready; reveal offers for that same Pokémon.
- [x] Server purchases, training credit, reward choices and permanent development.
- [x] Move Research / Ability Research use shared legality pools; saved choices and Ability reroll replay.
- [x] Pending choices block completion; active-visit effects and accounting have snapshot guards.
- [ ] Final browser pass through each training offer, Research counts (5 moves / 4 Abilities), refund/undo and player-sheet/Teambuilder display.
- [ ] Protect grants after the visit completes as part of shared roster authority; current active-visit guard is not permanent protection.

Evidence: [commands](frontier-commands.js), [training](frontier-training-commands.js), [tests](scripts/test-frontier-commands.js).

## 3. Department Store — main visit chain implemented

- [x] Server visit/offer generation, normal purchases, Clearance, Token Counter and sales.
- [x] Server prices, allowances, inventory/ledger/log writes and host reversal.
- [x] Player-authorized completion and protected visit/Action records.
- [ ] Final browser pass through purchase limits, sale eligibility, insufficient funds, reload and dependency-aware undo.
- [x] Protect shared inventory and currency. Department Store purchase, reload, finish and History undo passed in Chromium.
- [ ] Custom room Token catalog pricing is unsupported; keep separate from the standard-rules completion target unless requested.

Evidence: [commands](department-store-commands.js), [visit](department-store-visit.js), [tests](scripts/test-department-store-commands.js).

## 4. Game Corner — partial, two games available

- [x] Server visit, House Credit, Token Roulette and Legendary Hunt.
- [x] Saved rolls/reward choices, Legendary acquisition, loss credit and host undo.
- [x] Hunt bonus Actions and Shop Credit have recorded consumer/lifecycle checks.
- [ ] Alter Ego: disabled; needs Class/Perk overlays and Identity Draft integration. Shared rule data is not playable implementation.
- [ ] Modifier Roulette: disabled; needs the global Modifier system and server command integration. Agreed behavior remains immediate global add/remove/change, stacking on add, and remove/change converts to add when empty.
- [ ] Final browser checks for Roulette choice branches and Hunt reward consumption/refund dependencies.
- [x] Chaos Table is intentionally excluded, not an unfinished feature to restore.

Evidence: [enabled server commands](game-corner-commands.js), [disabled UI cards](action-location-services.js), [Hunt](legendary-hunt-commands.js), [Roulette](token-roulette-commands.js).

## 5. Graveyard — main decisions implemented

- [x] Server visit, sacrifice, Destroy Value, Rite selection and targeting.
- [x] Curse selection grants inventory Tokens; non-Curse Rites resolve their targeted effects without a response window.
- [x] Token destruction/theft, refund/undo and saved pending-selection recovery.
- [ ] Final browser checks for each Rite family, sacrifice eligibility, Token grants and undo order.
- [ ] Wider effect expiry/protection combinations and corrupted historical saves remain a later effect/recovery pass.
- [ ] Close shared status/inventory/roster input writes where they bypass this destination.

Evidence: [visit commands](graveyard-commands.js), [ritual commands](graveyard-ritual-commands.js), [recovery](graveyard-recovery.js), [tests](scripts/test-graveyard-ritual-commands.js).

## 6. Ranger Base — purchases implemented; later consumers need their own QA

- [x] Server visits, permits, Reserve registration, rentals and Adaptive Loadout purchase.
- [x] Saved rental pools, temporary rental roster, normal team-building rules and purchase undo.
- [x] Separate server modules exist for private Battle Reports, Reserve choices and Adaptive sets.
- [ ] Final Action-only purchase/eligibility/completion/reload/undo pass.
- [ ] Full rental/team-lock/report-reveal/Reserve/Adaptive battle lifecycle QA remains with the Battle work, not a reason to redesign the Battle page now.
- [ ] Shared roster/economy authority remains open.

Evidence: [purchase commands](ranger-commands.js), [report commands](battle-report-commands.js), [Reserve](ranger-reserve-commands.js), [Adaptive](ranger-adaptive-commands.js).

## 7. Pokémon Center — main visit chain implemented

- [x] Server visit, restoration, emergency immunity and treatment commands.
- [x] Pricing/payment, exact records, logging and host reversal.
- [ ] Final browser checks for each treatment, restored development, target eligibility and dependency-aware undo.
- [ ] Shared source roster/status protection remains open; exhaustive effect-removal combinations are deferred.

Evidence: [commands](pokemon-center-commands.js), [treatments](pokemon-center-treatment.js), [tests](scripts/test-pokemon-center-commands.js).

## 8. Bulletin Board — visit/claims implemented; automatic adjudication missing

- [x] Server entry, quest selection, rerolls, confirmation and saved replay.
- [x] Player-confirmed success/failure, payout, host undo and next-Gym free-visit eligibility.
- [x] Old quest expiry and next-Gym eligibility boundary checks.
- [ ] Automatic quest achievement detection is not implemented. Current claims rely on player confirmation.
- [ ] Keep automatic cross-system quest evidence integration last, as requested.
- [ ] Final browser checks for claim/failure/expiry, paid rerolls, free-visit consumption and undo.

Evidence: [commands](bulletin-commands.js), [drafts](bulletin-draft.js), [lifecycle](bulletin-lifecycle.js), [tests](scripts/test-bulletin-commands.js).

## Work order

1. Extend the linked-save probes for new resource fields and audit remaining status and effect-specific writers as those paths change.
2. Recheck Department Store, Frontier, Center and Graveyard end-to-end; fix concrete failures.
3. Recheck Routes/Legacy and Ranger Action purchases; park Battle-dependent consumer QA explicitly.
4. Recheck the two available Game Corner games. Decide when to build the specific prerequisites for Alter Ego and Modifier Roulette; neither should be reported as complete while disabled.
5. Recheck Bulletin visit/claim flow, then integrate automatic quest evidence only when its source systems are ready.
6. Run the final combined Action multiplayer/save/reload/undo pass and record remaining exceptions.

Completion must distinguish “all currently enabled Action flows verified” from “every rulebook Action feature implemented.” Disabled games and manual quest adjudication prevent the latter claim today.
