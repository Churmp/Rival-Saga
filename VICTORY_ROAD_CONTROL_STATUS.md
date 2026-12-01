# Control Gate — bounded implementation

Implementation plan/status only; [RULEBOOK.md](RULEBOOK.md) governs gameplay. Canonical [Control Gate](https://www.notion.so/3cfee8471dea8161925ac0a4d14fd5b4) fetched 2026-11-26 (page edit 2026-11-01). Preserve accepted Training, Discovery, Mastery, Token, City and Sanctuary evidence. This finer checkpoint plan supersedes the grouped Control rows in [the original inventory](docs/FOUNDATION_VICTORY_ROAD_CHECKPOINTS.md), without removing rewards or changing weights.

## Checkpoints

| Checkpoint | Reward | Acceptance boundary |
|---|---|---|
| V4-control.1 | Control Package | Accepted: ordinary Ban/Unban inventory grants, authoritative claim, retries/reload, dependent undo/reclaim and production UI. |
| V4-control.2 | Restriction Order | Accepted with hostile-reward response integration; retained species selection, shortfalls, lifecycle and undo evidence. |
| V4-control.3 | The Smog Thickens | Accepted: exact targets, canonical permanent-development removal, responses/protections, production reload and undo. |
| V4-control.4 | Wicked Blow | Accepted: one legal Active-roster target per rival, current-tier/LC-floor reroll, stage-qualified ceiling, responses, private saved RNG and production undo. |
| V4-control.5 | Surging Strikes | Accepted: up to six exact targets/max three per Trainer, one-tier/LC-floor rerolls, stage-qualified ceilings, personal responses, delayed return and production undo. |
| V4-control.6 | Incinerate | Accepted: up to two eligible Items/TMs per rival, production selection, personal responses/protections, exact delayed return and source undo. |
| V4-control.7 | Asset Seizure | Accepted: up to two eligible Tokens per rival, exact resource identity, personal responses/protections, shortfalls and production undo. |
| V4-control.8 | New Tricks | Accepted: exact authoritative brought targets, next-Gym cross-Series restrictions following transfers, personal responses and production undo. |
| V4-control.9 | No Escape | Accepted: one-per-rival exact next-Battle obligation, shared opposing-slot cap, lapse, responses and undo. |
| V4-control.10 | Total Embargo | Accepted: one rival, next-Gym all-Token/voluntary transaction gates, personal responses, Trainer Smokescreen, lifecycle and undo. |
| V4-control.11 | Rebrand | Accepted: up to two legal rivals, personal responses, sequential authoritative Class wheels/Rerolls, host confirmation and dependent undo; general Class acquisition remains separate. |
| V4-control.12 | Loadout Reroll | Accepted: shared Perk replacement, preserved tier counts/temporary lifetime, normal consumable uses, personal responses, private replay and undo. |
| Combined | Gate certification | Accepted: all twelve outcomes classified, placement weights intact, separate Gate/reward Reroll windows, production response/reload/undo evidence retained. |

For each reward: verify changed cases first, affected shared integration at completion, and an effect-specific production browser scenario. Retain earlier passing evidence unless invalidated. Verify authorization, costs/resources, persistence, retries and dependency-aware undo. Existing Token mechanics supply reusable contracts, not automatic certification of these wider rewards. Resolve timing, protection, shortfall and target ambiguities at their owning checkpoint. General Class/Perk work remains separate; an unavailable dependency keeps the affected reward and complete Gate certification pending. Natural rollout stays disabled while any weighted outcome is unsupported.

## V4-control.1 — accepted (2026-11-26)

The current reward grants two banked Tokens, not immediate Ban/Unban activations. Existing multi-item grants, receipts, compact claim cards and undo/reclaim identity contracts can be reused. The shop's `extra-ban-token` is the canonical Ban inventory definition; `unban-token` is the canonical Unban.

Steven explicitly approved the ordinary Unban Token, including its usual six-Gym re-Ban protection when used. Updated the canonical Notion paragraph to remove the conflicting no-protection sentence and distinguish banked Tokens from immediate effects. No Token activation rules changed.

- Reused the authoritative multi-item reward grant, exact inventory identities, snapshot guard, durable receipts and dependency-aware undo/reclaim. Collection requires an accepted slice, takes no choices, and does not consume an Action, charge money, change Badges or activate either Token. Unknown Control outcomes still block the incomplete pool instead of redistributing weights.
- Reused the compact shared reward card with a two-Token summary, one collection button, normal Shiny choice and host undo. Reviewed artifacts/v4-control1-picker.png; hidden IDs and visible controls retained.
- artifacts/v4-control1-focused.log: 2/2 passed, covering authority, accepted-result gate, forged choices, exact grants, no activation/cost, persistence, retry, spent-Token undo dependencies, snapshot protection and reclaim identities.
- artifacts/v4-control1-integration.log: 27/27 passed across shared rewards, HTTP authority and source/catalog contracts. artifacts/v4-control1-browser-final.log: 1/1 passed through production acceptance, collection, Shiny selection, reload, ordered Shiny/reward undo. Initial browser fixture used the wrong Gate draw value; replaced it with a placement-derived value and passed without production workaround.
- Changed JavaScript syntax and documentation audit passed. No unresolved failures or rulings; no live saves changed. Earlier Gate evidence preserved. **Stop before V4-control.2 Restriction Order.** Full Control Gate certification/natural rollout remain pending.

## V4-control.2 — accepted (2026-11-26)

- Explicit user rulings: distinct species/all copies, target count equals Gym placement, use all available on shortfall, cover the next two played Gyms including Series carry, apply immediately while honoring existing protections without a response window. New Tricks remains a separate exact-brought-instance contract.
- Reused canonical Restrict creation, protection interception, authoritative reward choices/receipts, snapshot guards and changed-status inverse patches. New source-specific start offset leaves ordinary timers unchanged. Existing Restricts are excluded; Ceasefire leaves no legal targets. Empty shortfalls finish without fabricating a reward. No inventory, money or Action is consumed.
- Compact Trainer-first species picker deduplicates species, retains selection across Trainers and shows a persistent count/confirmation. Accepted-spin boilerplate is hidden after acceptance. Reviewed artifacts/v4-control2-picker.png. IDs remain hidden.
- artifacts/v4-control2-integration.log: **107/107 passed**, covering focused reward cases and affected reward, HTTP, canonical Control, Safe Haven and actual Series preview/cleanup/finalization suites. Includes authorization, invalid/duplicate choices, all species copies, no current-Gym impact, two-Gym expiry, retry/reload, no response event, snapshot protection, dependent undo and restored Substitute.
- artifacts/v4-control2-protections.log: **1/1 additional case passed**, checking Safe Haven and personal Restrict immunity exclusions without consuming continuous protection.
- artifacts/v4-control2-browser-acceptance.log: **1/1 production scenario passed**, covering accepted saved reward, cross-Trainer choices, confirmation, persisted statuses, reload and host undo. Unrelated browser/consumer evidence retained.
- Resolved failures: test used a nonexistent Substitute helper; malformed legacy species candidates were filtered; actual Series finalization needed this source's managed carryover allowance; browser fixture had more targets than initially assumed. UI review also required selecting the visible Battle page before capture. Final affected checks pass; no unresolved failures or rule questions.
- Changed JS syntax and documentation audit passed. No live data modified. **Stop before V4-control.3 The Smog Thickens.** Full Gate certification and unrestricted rollout remain pending.


## Hostile reward response integration — active prerequisite to V4-control.3

The user approved personal-scope Immunity and normal single-target Smokescreen for hostile Victory Road rewards. Earlier immediate application is superseded; no response integration is accepted yet. Preserve all unaffected reward evidence.

Bounded execution: (1) authoritative reward-root provenance and saved target commitments, personal negation and legal counter-response handling; (2) single-target Smokescreen routing with no new response window at resolution; (3) connect Restriction Order and The Smog Thickens, owner protection choices, source-specific correction and production verification. Ordinary Immunity dual-mode support is a separate affected Token obligation, not a reason to reopen unrelated Token mechanics.

Inspection confirmed referee-response-command currently accepts only confirmed token-use roots, and referee-response-resolution verifies a consumed Token for both the response and its parent. Reward roots must authenticate against the saved Victory Road roll instead of fabricating a consumed Token. Keep actual response Token consumption, Counterspell restoration, Brick Break copying and receipt/undo boundaries. Guardian Angel owner selection must reuse its existing pending-choice mechanism. No general Class/Perk implementation is included.

Teleport ruling approved: delay only the affected target's portion until the next Gym's matching phase; other targets resolve normally. Ordinary Teleport remains unchanged. Integration must persist the delayed portion separately from completed portions, retain the original reward provenance, and prevent retries or undo from applying either portion twice. Include targeted persistence/reload, next-Gym return and dependent undo verification. Implementation/acceptance remains pending.

### Response source foundation — verified internally, production acceptance pending

- Added `victory-road-hostile-response.js`: Restriction Order source authentication checks the accepted saved outcome, started entitlement and exact ledger target commitment. No fabricated Token consumption. The server-only commitment builder validates distinct legal species and placement shortfalls without applying protections or rewards during declaration.
- Referee response commands/resolution now recognize authenticated hostile reward roots. Immunity records only the responding Trainer's affected exact Pokémon exclusions and leaves the root pending. Real response Tokens retain consumption, priority, retry, Brick Break, Counterspell and ordered undo behavior. Counterspell cannot restore the reward itself. Unintegrated root responses fail closed.
- Snapshot guard protects ledger-linked reward activities before any pass/response receipt exists.
- Focused source/command checks: **8/8 passed** (`scripts/test-victory-road-hostile-response.js`), including forged commitments, personal scope, real consumption/retry, persisted state, response undo and counter-responses. Initial test referenced an unexported guard helper; corrected it to exercise public `snapshotConflict`, then passed.
- `artifacts/vr-hostile-response-foundation-integration.log`: **59/59 passed** across existing response resolution, ordered undo, Smokescreen and Teleport. This supports unchanged ordinary Token behavior, not Victory Road Teleport acceptance.
- Production Restriction Order is now connected: confirmation atomically saves targets and opens a managed Referee event without applying statuses. Priority completes through existing automatic resolution. Personal Immunity exclusions survive application; source-specific root undo restores the pending reward ledger and keeps already-resolved responses. Host correction uses Referee history; the old reward-only undo button is hidden for these roots. Zero-target shortfalls still finish without an empty hostile window.
- Partial Teleport now persists exact affected Pokémon IDs, uses the existing authenticated delayed-effect record and Series binding, and resumes only that portion without a new response window. Steven approved a fresh two-Gym duration on return. Exact returned recipients now receive separate phase-anchored Restricts; original species statuses retain their exclusions and original expiry. Late protections and exact current eligibility are rechecked; no replacement targets.
- `artifacts/vr-hostile-response-integration.log`: **93/93 passed**, including 11 source/response cases, updated Restriction Order production-command tests, existing Token response/Teleport/undo/legacy-authority, auto-resolution and shared reward/training tests.
- `artifacts/vr-hostile-response-browser-immunity.log`: **1/1 passed** through actual accepted reward UI, confirmed targets, reload while pending, legal Immunity availability/consumption, priority passes, automatic resolution, reload and HTTP host undo. `artifacts/vr-hostile-response-browser-teleport.log`: **1/1 passed** through the same production path using Teleport. The return-phase browser extension now passes; see the duration evidence below.
- Fixed integration failures: HTTP declaration authority initially assumed a consumed root Token; the reward-source verifier now supplies this proof. HTTP undo initially rejected legitimate source status changes; only IDs from the already-authorized server undo decision are permitted through the Restriction Order guard. Browser auto-resolution needed to wait for the scheduled completion request. The focused retry test was corrected to compare equally serialized states rather than undefined properties lost on JSON reload.
- **Checkpoint still open.** Next: The Smog Thickens exact-target application and its single-target Smokescreen path, owner protection choices and production certification. Existing immediate-claim evidence is retained only for unaffected behavior. No other Control reward or Class/Perk work started; no live data modified.

### Teleport fresh-duration ruling — implemented and verified

- Returned exact recipients receive a two-Gym timer anchored to their actual return phase. No other copy inherits the extension. Late Substitute, current Active eligibility, next-Series binding and cleanup are verified. Return resolution never opens a response window.
- `artifacts/vr-hostile-teleport-fresh-duration.log`: **42/42 passed**, including source responses, duration boundaries, Series carryover, late protection, retry/undo, original Restriction Order and ordinary Teleport/lifecycle regressions.
- `artifacts/vr-hostile-teleport-return-browser.log`: **1/1 passed**, covering production reward confirmation/Teleport, automatic resolution, reload, root undo, then an isolated fixture advanced to the return boundary. The normal browser save triggers server return settlement, persists the fresh timer without a response window, reloads and reverses the return through HTTP host undo. This does not claim a full multi-Gym playthrough.
- Browser verification found missing default event/prompt fields that caused hydration save conflicts; server reward events now include those defaults. Return delivery now uses exact added/changed status rows, with idempotent merge and conflict rejection, rather than an unsupported full-status-list field. No full-state delivery was added. Debug failure evidence remains in `artifacts/vr-hostile-teleport-return-debug.log`.
- This closes the duration question, not the broader Smog/Smokescreen checkpoint. Earlier unaffected evidence remains retained.

## V4-control.3 and hostile response integration — accepted (2026-11-26)

This acceptance supersedes the pending status above for Restriction Order and The Smog Thickens only. Ordinary Token Immunity dual-mode integration remains a separate obligation; remaining Control rewards retain their own checkpoints.

- The Smog Thickens confirms zero to three distinct legal Active-roster identities. Nonempty selections open an authenticated reward response root; no development is removed at confirmation. Canonical Clear Smog removes eligible permanent buffs and exact move grants across all four existing stores, preserves temporary/protected traits and unrelated copies, and honors opposing-target Ceasefire.
- Personal Immunity leaves other targets intact. Smokescreen redirects only a one-exact-target reward, with authoritative target validation and no reopened response timing. Multi-target Smog rejects Smokescreen before spending. Teleport saves only its owner's portion and returns through a no-response managed event, rechecking current targets and protections.
- Substitute precedes Guardian Angel. Owner-choice prompts commit no partial removal or protection consumption; authenticated owner confirmation resumes the existing event. Source-linked Referee undo restores development, protection uses and reward state, with dependent changes blocked. No full-state requests/history-copy path added.
- Trainer-first searchable four-column picker retains cross-Trainer choices, distinguishes copies without IDs and leaves confirmation outside the scroll area. Redundant accepted-spin heading removed. Reviewed artifacts/v4-control3-picker.png after refinement.
- artifacts/v4-control3-integration.log: **68/68 passed** (Smog, hostile roots, ordinary Clear Smog/Smokescreen, Guardian Angel). Includes source authorization, retries, multi-store removal/inverse, exact selection, personal responses, owner choice and delayed return. artifacts/v4-control3-shared.log: **41/41 passed** (shared reward/training, Teleport, lifecycle and auto-resolution).
- artifacts/v4-control3-browser.log: **1/1 passed** on an isolated backend: actual saved-reward acceptance, cross-Trainer selection, no early mutation, pending reload, legal personal Immunity, automatic resolution, durable development changes and HTTP root undo. This is not a separate browser playthrough of every response variant; those variants have focused command evidence and retain their earlier ordinary-flow browser evidence.
- Thirteen changed JavaScript syntax checks pass. Documentation audit recorded at completion. No gameplay test failures or unresolved rulings remain in this checkpoint; no live runtime saves changed. Full Control Gate generation remains disabled rather than silently dropping unfinished weighted outcomes. **Stop before V4-control.4 Wicked Blow.**

## V4-control.4 — rule reconciliation started (2026-11-26)

Fetched canonical Control Gate directly on 2026-11-26. Wicked Blow says one owned Pokémon per rival, two tiers below final evolution; Gate notes retain ordinary targeting unless overridden. RULEBOOK.md's later current-species ruling and pokemon-reroll-plan.js instead use current species, and wicked-blow-choice.js explicitly retires owner evolution decisions. Do not resurrect the old owner-choice flow merely because the original checkpoint mentions it.

Pending user decisions: current-species versus final-evolution tier; entire Active roster versus latest-completed-Battle targets; skip rivals with no legal target versus require all rivals eligible. No gameplay code changed or prior tests rerun while these boundaries are unsettled.

Reuse map: pokemon-reroll-plan.js supplies canonical species/tier/acquisition planning; wicked-blow-runtime.js supplies retained results and dependency checks; token-control-effects.resolveWickedBlow supplies development-preserving exact mutation; surging-strikes-resolution.js demonstrates multiple independent targets and atomic protection choices. The accepted hostile reward adapter supplies declaration provenance, personal responses, delayed portions and source-ledger undo. Adapt source validation explicitly; never fabricate a historical Battle record to bypass ordinary Token eligibility. Preserve authoritative random outcomes across retries/undo and universal active-roster duplicate exclusion for this reward's random replacements. No general Class work or shared planner rewrite is authorized by this checkpoint.

Next after rulings: source-specific exact selection and planning; connect hostile response/return paths and compact Trainer-first choices; focused source/response/persistence/undo tests and one production browser scenario. Stop at V4-control.4 acceptance, before Surging Strikes. V4-control.3 and earlier passing evidence remain retained.

## November 26 final rules update — shared ceiling foundation

The supplied official ruling settles current committed species tier/no owner evolution choice. Victory Road retains its stronger source target counts. The old final-evolution plan is superseded. An asynchronous shortfall question remains pending for a rival with no legal two-tier-down target; no default has been invented.

Implemented: source-linked exact Evolutionary Ceiling status creation in the shared successful reroll resolver; lowest-active-limit helper in shared team form legality and direct server evolution; browser evolution filtering; immutable shared-save protection; actual outgoing-Series expiration with retained history and no species reset. Ceiling records stay outside ordinary Curses/development buffs. Existing current-tier planner preserves future high-tier evolutionary potential in replacement pools.

Evidence:
- artifacts/evolutionary-ceiling-focused.log: 30/30 ordinary reroll, roster, Series and initial ceiling checks passed.
- artifacts/evolutionary-ceiling-rules.log: 7/7 expanded ceiling cases passed (overlaps the first four focused cases; not 37 unique tests). Includes separate repeated applications, current tier/exact drop, LC Bagon with stronger future evolution, shared team-form legality, authoritative direct evolution, immutable saves, Clear Smog preservation, actual Series finalization and retained source history.
- artifacts/evolutionary-ceiling-browser.log: 2/2 production ordinary Token scenarios passed: real declaration/response completion, persisted ceilings after reload, browser legality helper and HTTP undo removing ceilings while preserving permanent development. A new-room null-state guard failure was found and fixed; both scenarios then passed. No live data modified.
- Ten changed JavaScript syntax checks passed; documentation audit run after recording this checkpoint.

Remaining before full acceptance: Victory Road Wicked Blow/Surging Strikes source-specific selection, saved RNG and response/return routing with new ceilings; effect-specific production verification; expanded cross-producer protection/transfer/cleansing certification as warranted. Full Control Gate natural rollout remains disabled. Ordinary Token scope has not been widened, and later Control rewards have not started. Preserve all unaffected earlier evidence.

### LC-floor clarification — implemented (2026-11-26)

Steven superseded the full-downgrade requirement: low-tier Pokémon remain targetable; both planners use max(LC, current tier minus required steps). LC rerolls in LC; LC Elite hit by Wicked Blow rerolls in LC. Evolutionary Ceiling still records the original current tier. This resolves the pending tier-shortfall concern; no historical, ownership or protection restriction is removed.

- Shared pokemon-reroll-plan.js now applies the floor; Victory Road consumers will inherit it when connected. No changes to ordinary target counts or saved-RNG contracts.
- artifacts/reroll-lc-floor.log: 30/30 affected planner, Token command and ceiling tests passed. Four obsolete low-tier-rejection expectations were updated after failing under the new rule; no production failure remained.
- artifacts/reroll-lc-floor-browser.log: 1/1 actual LC Wicked Blow scenario passed through production declaration/response completion, reload, LC ceiling and HTTP undo. Higher-tier browser evidence remains retained.
- Earlier no-clamp evidence is superseded only for low-tier eligibility. Full Victory Road integration remains pending; this is not V4-control.4 acceptance.

## November 27 evolutionary-stage exception — shared/ordinary checkpoint verified

Explicit user ruling supersedes all-successful-reroll ceiling creation. Shared authority classifies the original committed species using the exact-form evolution graph: Eevee and middle stages add none; terminal and single-stage species add independent ceilings. The planner captures original species, species ID and completion before RNG; qualified status records retain that provenance. Existing records are never rewritten for an exempt reroll. Current-tier calculation, LC floor, development inheritance and ordinary historical targeting are unchanged.

The cached evolution catalog avoids rebuilding species data for every target preview. Retained Wicked Blow and Surging Strikes outcomes missing the new metadata are replayed with refreshed source classification, not rerolled. Existing already-applied ceilings are not retroactively erased.

- artifacts/ceiling-stage-integration.log: **38/38 passed**, covering both effects on unevolved/middle/fully evolved/single-stage targets, preservation of an earlier ceiling, repeated qualifying sources, current-tier/LC rules, permanent development, Series cleanup, snapshot authority, protections, retry and source undo. Earlier all-target-ceiling expectations are superseded, not reused as current evidence.
- artifacts/ceiling-stage-browser.log: **3/3 passed**: ordinary fully evolved Wicked Blow, LC Eevee Wicked Blow (now no ceiling), and ordinary two-target Surging Strikes. Actual declarations, response completion, persistence/reload and HTTP source undo pass. Retained ordinary browser scenarios were changed only for the new ceiling assertions.
- Nine changed JavaScript syntax checks pass; documentation audit run after recording evidence.

**Not full acceptance:** Victory Road Wicked Blow/Surging Strikes have not yet been connected to production reward resolution. They must reuse this shared planner/authority, retain their larger counts and receive their own response/protection/delayed-return/RNG/undo and production browser evidence. V4-control.4 remains next; V4-control.5 is authorized for the same shared ruling but not accepted. No live saves were changed and no unrelated system migration was started.

## V4-control.4 Wicked Blow — accepted (2026-11-27)

Uses each rival's eligible current Active roster, with exact identity and one selection per eligible rival. No fabricated historical Battle source: ordinary Token planners retain their historical default; the Victory Road factory supplies its explicit source validator. LC remains targetable. No future evolution choice is requested.

- Shared planning preserves current-species intrinsic tiers, LC floor, exact identity and eligible development. Only original terminal/single-stage Pokémon gain new ceilings; exempt rerolls preserve existing ones. Random acquisition excludes the recipient's currently owned Active-roster species; Legacy-only species remain eligible. Acquisition-root keys are cached; preview never draws.
- Private per-source/per-target outcomes survive source undo. Replay revalidates the original target and retained result against current tier/pool legality without new RNG. The server omits this private store from delivery. Ordinary Token behavior remains unchanged.
- Uses the accepted hostile reward declaration, personal Immunity, single-target-only Smokescreen and partial Teleport contracts. Multi-target Smokescreen rejects before spending. Delayed exact portions return through the existing no-response event path; each resolves using current species and protections. Substitute and Guardian Angel prevent mutation/draw/ceiling creation; Ceasefire filters opposing targets.
- Trainer-first picker enforces one selection per rival, retains other selections and keeps confirmation outside scrolling. Reviewed artifacts/v4-control4-picker.png. Full Control Gate generation remains disabled while other weighted outcomes are unfinished.
- artifacts/v4-control4-integration.log: **106/106 passed** across new reward, Smog/Restriction Order response integration, shared reward/training, Smokescreen/Teleport, ordinary planners/Token resolution and ceiling rules. Six effect-specific cases include source scope, choices, saved-result replay/undo, late return, protections, pool exclusions and response legality.
- artifacts/v4-control4-browser.log: **2/2 passed**: new Wicked Blow production saved-spin acceptance, cross-Trainer selection, pending reload, personal Immunity, automatic resolution, permanent-development persistence, private-delivery check and HTTP source undo; also reran Smog because its shared picker changed. These are not claims of separate browser runs for every response combination.
- Resolved failures: saved replay compared final result tier metadata with preview metadata; retained source calculation is now recorded separately. Browser found missing shared-picker local variables; initialized them and both scenarios passed. No unresolved failures or gameplay rulings remain in this checkpoint. Earlier unaffected evidence retained; no live saves modified.

**Stop before V4-control.5 Surging Strikes.** Its six-target/max-three-per-player production integration remains unfinished; the complete two-source rules update and full Control Gate certification are not accepted yet.

## V4-control.5 Surging Strikes — accepted (2026-11-27)

The reward uses the accepted downgrade adapter with its own one-tier planner and explicit source rules: zero to six distinct eligible Active-roster targets, maximum three per Trainer, including the recipient's own Pokémon. Server validation independently enforces both caps. Ordinary Token targeting remains two historical targets; no ordinary timing or scope changed.

- Shared current-species calculation, LC floor, stage-qualified ceiling creation, existing ceiling preservation, permanent development, Active-roster duplicate exclusion and private retained RNG are reused. Six-target undo/replay produces identical retained results without drawing again.
- Personal Immunity and Teleport affect only the responding owner's selected targets; other targets resolve. Delayed exact portions return without new response timing. Single-target reward Smokescreen is allowed, while multi-target reward and ordinary two-target Surging Strikes remain ineligible. Substitute precedes Guardian Angel; pending owner choices consume no protection or RNG, then resolve only remaining legal targets. Released exact targets are skipped without replacement.
- Trainer-first grid retains selections, disables choices at three for the displayed Trainer or six total, and keeps confirmation outside scrolling. Reviewed artifacts/v4-control5-picker.png. Self-selection is available; Ceasefire retains its opposing-target restriction.
- artifacts/v4-control5-integration.log: **97/97 passed**, including source choices/caps, six independent outcomes, retained RNG and source undo, personal responses/delayed return, single-target-only Smokescreen, multi-target Guardian choice, permanent development/ceiling rules and affected Smog/reward/ordinary response suites.
- artifacts/v4-control5-browser.log: **1/1 passed** through the actual production saved reward, six selections across Trainers, disabled extra selections, pending reload, Immunity protecting one owner's three targets, remaining three rerolls, persistence/private delivery and HTTP source undo. Response variants beyond this browser scenario use the focused command evidence above and retained shared evidence.
- Changed JavaScript syntax and documentation audit checked at completion. No unresolved failures or rulings; earlier unaffected passing evidence retained. No live runtime data modified.

**Stop before V4-control.6 Incinerate.** Both ordinary and Victory Road Wicked Blow/Surging Strikes now use the November 27 ceiling exception. Full Control Gate certification/natural rollout remain pending because the other weighted rewards are unfinished.

## V4-control.6 Incinerate — resource foundation; acceptance pending

User ruling: destroy up to two available eligible Items/TMs from each rival; a rival with one or none does not block the reward. Canonical Control Gate text was read before implementation. Ordinary Incinerate remains one resource per rival.

- Shared validation accepts the source-specific count only through internal options. The new reward selection adapter checks exact owner/resource identities and excludes ambiguous IDs, Master Balls, Tokens and category containers. It is not yet enabled in production.
- Corrected rollback's one-resource-per-owner assumption: multiple removals restore separate exact records at their original inventory positions. Affected owner IDs are unique, preventing downstream per-Trainer protection from being consumed repeatedly for the same Trainer.
- `artifacts/v4-control6-resource-foundation.log`: **15/15 passed**, comprising nine focused batch/source checks and six existing ordinary Incinerate command cases. Covers zero/one/two-resource shortfalls, invalid selections, Item/TM Safeguard, protected Trainer portions, injected failures after multiple removals, ordinary Immunity/Counterspell/Brick Break, persistence, source undo and retry. Syntax checks pass for all three changed/new JS files. No production browser evidence claimed for this reward.
- Pending rule question: on a Teleported portion's return, skip originally selected resources no longer owned, or select replacements? Do not invent this behavior.
- Next: authoritative reward claim/response routing with personal Immunity and partial Teleport, Guardian/Witness protection integration, Trainer-first resource picker, source persistence/retry/undo tests and actual production browser verification. Full Gate rollout remains disabled. Earlier accepted evidence retained; no live data changed. Stop before Asset Seizure.

## V4-control.6 Incinerate — accepted (2026-11-27)

Supersedes the pending foundation note above. Approved Teleport ruling: only originally selected resources still owned by the original Trainer can be destroyed on return. Missing or transferred resources are skipped without replacements.

- Trainer-first searchable resource cards enforce two selections per rival, or all available when fewer exist. Master Balls, Tokens, category containers and ambiguous identities are excluded. Internal IDs remain hidden; confirmation stays outside scrolling. Reviewed artifacts/v4-control6-picker.png after correcting search styling and separating resource names/categories.
- Production claim saves the exact source commitment, opens Referee priority, and never consumes a fabricated root Token. Immunity excludes the responding Trainer's whole portion only. Teleport saves exact owner/resource pairs, returns without response timing, and rechecks current ownership/eligibility/protections. Smokescreen remains unavailable for resource targeting.
- Witness and Safeguard precede Guardian Angel. One Guardian use protects the Trainer's two selected resources; other rivals still resolve. Shared destruction plans preserve individual operation history and restore multiple resources in original order on failure. Ordinary Incinerate retains its one-resource contract and whole-effect Immunity.
- Resolution receipts protect destroyed resource IDs from client resurrection. Source undo restores exact inventories, operation history and the pending reward; repeat resolution requests cannot destroy twice. No live saves changed.
- artifacts/v4-control6-integration.log: **87/87 passed**, covering the resource foundation, new production command path, ordinary Incinerate, shared hostile rewards, downgrade/Smog, Teleport and reward/training boundaries. artifacts/v4-control6-production.log: **5/5 passed** after adding explicit duplicate-request assertions; these five are included in the affected integration set, not five additional unique cases.
- artifacts/v4-control6-browser.log: **1/1 passed** through saved-spin acceptance, cross-Trainer Item/TM selection, pending reload, legal personal Immunity, automatic resolution, durable inventories and HTTP source undo. Browser console remained clear. The final rerun was justified by styling and destroyed-resource receipt changes.
- Eleven JS syntax checks and documentation audit pass. No unresolved rulings/failures remain for this checkpoint. Earlier unaffected evidence retained. Full Control Gate rollout stays disabled while other weighted outcomes remain unfinished.

**Stop before V4-control.7 Asset Seizure.**

## V4-control.7 Asset Seizure — accepted (2026-11-27)

Canonical Control Gate page fetched this checkpoint: choose two Tokens from each other player and destroy them under normal ownership/protection rules. Explicit user shortfall ruling: destroy up to two available per rival, including one or none.

- New source adapter keeps Token eligibility separate from Incinerate's Item/TM rules. Reuses existing Graveyard Token destruction eligibility, excluding reserved, consumed/removed, indestructible, Legacy/Game Corner and non-Token inventory. Ambiguous identities are excluded; choices must name exact current owners and different resources.
- Shared hostile resource transport authenticates the accepted reward and saved selections. Personal Immunity protects only the responder's portion; partial Teleport returns exact selected Tokens still owned, skipping unavailable resources without replacements or new response timing. Smokescreen is unavailable for resource targets.
- Witness, Sticky Hold and Safeguard precede Guardian Angel. One Guardian use protects the Trainer's whole selected portion, without affecting other rivals. No fake root Token is consumed. Source drafts isolate mutation; history records each destruction with its exact resource and original inventory index. Receipts guard against client resurrection. Replay is idempotent and source undo restores exact inventories/protection use/operations/reward state.
- Reused Trainer-first searchable picker with retained selections, counts, hidden IDs and fixed confirmation area. Reviewed artifacts/v4-control7-picker.png; its Incinerate toast is retained UI from the preceding isolated regression scenario, not the Asset Seizure title.
- artifacts/v4-control7-integration.log: **90/90 passed**, including eight Asset Seizure cases for production response/resolution, persistence/retry/undo, shortfalls/empty inventories, excluded Tokens, forged identities, Sticky Hold, Safeguard/Witness/Guardian priority, personal Immunity and exact delayed returns, plus affected shared reward/response suites.
- artifacts/v4-control7-browser.log: **2/2 passed**: Asset Seizure saved-spin acceptance, cross-Trainer selections, pending reload, legal personal Immunity, automatic resolution, durable inventory and HTTP undo; Incinerate rerun because resource transport and picker changed. Browser console checks pass.
- Ten changed/new JavaScript syntax checks and documentation audit pass. No unresolved rules or failures. Earlier unaffected evidence preserved; no live runtime data changed. Full Gate generation remains disabled while other weighted outcomes are unfinished.

**Stop before V4-control.8 New Tricks.**

## V4-control.8 New Tricks — source foundation; acceptance pending

Canonical Control Gate fetched for this checkpoint: Restrict every Pokémon brought by every other player for one Gym. Retain the explicit prior user ruling that New Tricks affects exact brought Pokémon, not all copies of their species.

- `victory-road-new-tricks.js` binds the reward's own Series/Gym to the existing authoritative completed-Battle validator and captured preview owner. Does not use a newer latest-completed pool or a browser roster. Captured ownership is separate from current ownership; no transfer gameplay policy is inferred yet.
- `artifacts/v4-control8-source.log`: **4/4 passed** for exact targets, same-species nonparticipants, persisted source selection despite newer history, missing/incomplete/ambiguous provenance, and captured ownership after transfer. Both new JS syntax checks pass. No production acceptance claimed.
- Pending user rulings: does the one-Gym Restrict cover the next Gym including next Series Gym 1; and do restrictions follow transferred exact targets or require continued ownership by the original rival?
- Next: implement source-specific timing/ownership once answered; reuse exact protection, personal response/delayed return, lifecycle and undo contracts; add player-facing confirmation and production browser verification. Keep missing authoritative Battle history fail-closed. Preserve earlier accepted evidence; stop before No Escape.

## V4-control.8 New Tricks — accepted (2026-11-27)

Supersedes the pending source-foundation note. User rulings: restrict the exact brought Pokémon for the next Gym, including across Series, and follow transferred Pokémon. No Gym 9 compensation or replacement reward.

- Source binding uses the reward's completed Series/Gym and verified preview/results, not later historical pools or browser choices. Captured rival ownership defines participants; current ownership controls personal responses. Missing or ambiguous completed history fails closed. Client target choices cannot omit or substitute participants. The managed event records its historical source so dependent history correction remains guarded.
- Applies canonical instance restrictions, never species-wide restrictions. Identity survives transfers and species changes. Scheduled status begins next Gym and expires at the following Gym boundary; actual Series-transition command verified. New Tricks is explicitly allowed through the Series resolver boundary without opening that boundary to arbitrary instance effects.
- Personal Immunity excludes only the responder's exact current targets. Teleport returns its saved portion without a new response window and applies the existing fresh-duration convention for one Gym at the returning phase. Substitute and existing Restrict protections retain their contracts; Ceasefire prevents opposing application. Source undo restores statuses/protections and pending reward; retries cannot duplicate resolution. Status snapshot guard rejects unauthorized removal.
- Read-only Trainer-grouped target review reuses the compact grid and external confirmation area, with hidden IDs and an explicit unavailable-history message. No manual target picker. Reviewed artifacts/v4-control8-picker.png.
- artifacts/v4-control8-integration.log: **84/84 passed**, including eleven New Tricks cases plus affected source history, Series transition, shared Restriction Order, hostile response, Smog/downgrade/resource reward and training checks. Earlier four source checks remain represented in the expanded suite; no double counting.
- artifacts/v4-control8-browser.log: **1/1 passed**: saved-spin acceptance, automatic twelve-target review, pending reload, personal Immunity protecting one rival's six Pokémon, six remaining exact restrictions, persistence and HTTP source undo. No browser console errors.
- Fifteen changed/new JavaScript syntax checks and documentation audit pass. No unresolved rulings or failures. Prior unaffected evidence retained and no live runtime data modified. Full Control Gate generation remains disabled until remaining weighted outcomes are complete.

**Stop before V4-control.9 No Escape.**

## V4-control.9 No Escape — selection foundation; acceptance pending

Canonical Control Gate fetched: choose one Pokémon owned by each other player; each must be brought to the next Battle. User rulings: an unavailable/illegal target's requirement lapses without replacement; after Gym 9, carry to the next Series' first Battle only if the Pokémon is on its original Trainer's Active roster.

- Existing forced-team status, validation and repair contracts identified in `token-control-effects.js` and `arena-trap-authority.js`. Do not reuse Arena Trap's current-Gym mutation, compensation or activation timing for this future-Battle source.
- `victory-road-no-escape.js` validates one exact available Active-roster choice per eligible rival, binds the original owner, excludes temporary/facility/ambiguous records and honors Ceasefire. The bound-owner check rejects transferred, released or inactive targets without selecting substitutes. Production reward routing is not enabled.
- `artifacts/v4-control9-source.log`: **4/4 passed** for exact per-rival selection, invalid targets, original-owner checks and Ceasefire. Both new JS syntax checks pass. No production acceptance claimed.
- Pending rule: if combined forced-team obligations exceed team slots or Badge capacity, does the Trainer choose which No Escape obligations lapse (preserving other forced effects), or do newest No Escape obligations lapse first?
- Next: future-Battle scheduled status and legality/lapse lifecycle, bounded overflow recovery under the ruling, personal responses/protections, Trainer-first selection, persistence/retry/undo and effect-specific production browser verification. Keep earlier evidence; stop before Total Embargo.

### V4-control.9 ruling integration — universal opposing lock limit

User replaced the proposed overflow choice with one universal opposing forced-slot allowance per Trainer. Recorded in Notion 7.2 Arena Trap, 12.3.8 No Escape and 15.7 reference. Additional opposing activations are illegal even if aimed at the already-forced Pokémon. Existing normal Arena Trap once-per-Gym rule remains; self-imposed choices do not count. No Escape production acceptance is still pending.

- `opposingTeamLockReason` is shared by Arena Trap authoritative eligibility, its underlying resolver, browser target eligibility and No Escape candidates. It recognizes other source types through forced-team payloads, including scheduled obligations, rather than just checking the Arena Trap name. Existing source-id retry handling remains intact.
- `artifacts/opposing-lock-integration.log`: **63/63 passed**, covering cross-source rejection without mutation, self/expired exclusions, scheduled locks, existing Arena declaration/responses, compensation/overflow, persistence/undo, expiry, and No Escape selections. `artifacts/opposing-lock-browser.log`: **1/1 passed**, including the browser target validator rejecting a Class-style opposing lock before the normal production Arena flow, owner compensation, repair, reload and expiry.
- Seven changed JS syntax checks and docs audit pass. No live data changed; accepted evidence retained. No Escape scheduling, owner lifecycle/legality lapse, personal response integration and its own production browser acceptance remain next. There is no longer a pending overflow gameplay ruling.

## V4-control.9 No Escape — accepted

Supersedes the selection-foundation and pending production notes above. Universal one opposing forced slot per Trainer is the approved conflict policy; no replacement or overflow-choice rule was invented.

- Accepted reward and server-validated one-per-eligible-rival choices bind exact identities and original owners. Shared Referee responses support personal Immunity, single-target Smokescreen, and Teleport's saved original-owner portion; delayed returns and redirects do not reopen responses. Substitute precedes Guardian Angel. No ordinary root Token, Arena compensation, or Arena Curse immunity is fabricated.
- Source-specific scheduled statuses reserve the shared opposing slot immediately but enforce team inclusion only next Gym. Shared draft/lock validators require the exact Pokémon. Authoritative lifecycle lapses transferred, released, inactive, Banned/Restricted or unaffordable obligations without replacement, and expires them after the required Battle. Lifecycle patches and logs use the existing boundary correction contract. Gym 9 status survives actual Series finalization; Legacy-only copies are not forced. A copy still Active under its original owner remains eligible in the next Series.
- Trainer-first compact picker reuses the existing reward component, hidden IDs, search and visible confirmation. Reviewed artifacts/v4-control9-picker.png. Snapshot guard protects status records; source undo reverses changed statuses/protections. No new full-state requests or history copying added to normal interactions.
- artifacts/v4-control9-integration.log: **91/91 passed** across No Escape, Arena authority/commands/owner decisions, Referee lifecycle, New Tricks and Smog's shared responses. artifacts/v4-control9-focused.log: **13/13 passed**, including one additional snapshot/Badge lapse case; twelve overlap the integration run, not additional coverage counts.
- artifacts/v4-control9-browser.log: **1/1 passed** through actual saved-spin acceptance, Trainer selection, pending reload, personal Immunity, remaining-rival resolution, persistence and HTTP source undo. No new browser errors. Repeated once after correcting the source event's Arena semantic marker.
- During focused verification, invalid fixture phase names, incomplete Series setup and an inactive-current-Gym Guardian fixture were corrected to canonical fixtures. No unresolved test failures. Earlier passing evidence retained; live data untouched.

**Stop before V4-control.10 Total Embargo.** Whole Control Gate certification remains separate.

## V4-control.10 Total Embargo — foundation complete; ruling and production pending

Canonical Control Gate fetched November 28: choose one rival; block all Token uses/activations and voluntary player-to-player transactions for next Gym; existing effects, forced transfers and system purchases/payments remain legal under their own rules.

- Source adapter validates one rival, applies current Witness Protection/Safeguard before Guardian Angel, and creates a scheduled canonical Embargo status. Shared consumer gate recognizes this source next Gym (including Series boundary); lifecycle does not prematurely expire the scheduled status and ends it at the affected Gym end. Source-specific snapshot/undo uses existing status patches. No production reward routing or UI enabled yet.
- artifacts/v4-control10-focused.log: 5/5 source checks. artifacts/v4-control10-integration.log: 30/30 across this source, transaction guard, lifecycle and No Escape integration. These overlap, not additive coverage. All affected JS syntax and docs checks pass.
- artifacts/v4-control10-foundation.log retains an unrelated failure: scripts/test-embargo-current-rules.js legacy activation VM fixture lacks backendSync for startTrainerClassWheelActivation. No app.js changes in this checkpoint. The new cross-Series test initially exposed missing seriesOrder in playerHasEmbargo; fixed and passing. Do not silently exclude the legacy failure from final certification.
- Pending user ruling: may Smokescreen redirect this single-Trainer Victory Road effect as it does ordinary Embargo, or is Victory Road Smokescreen limited to exact Pokémon? No response rule invented.
- Next: implement trainer-target hostile reward commitment/response adapter, pending and delayed resolution, compact rival selector, production-path persistence/retry/undo and browser verification; resolve the legacy fixture failure before acceptance. Keep general Class work separate. Stop before Rebrand.

## V4-control.10 Total Embargo — accepted (November 28)

Supersedes the pending foundation note. User approved normal Trainer-target Smokescreen for this single-target reward. Canonical Notion text remains one rival, next Gym, all Tokens and voluntary player transactions; resolved effects/system payments/forced transfers retain their normal rules.

- Production accepted-spin claim binds one rival in the authoritative reward ledger and opens Referee responses. Personal Immunity stops that Trainer's portion. Smokescreen can redirect to another legal rival using verified response receipts; resolution opens no new window. Teleport retains the Trainer and resumes without responses, scheduling a fresh next-Gym interval from return. No root Token or Payday cost fabricated.
- Reuses ordinary Embargo consumer gates via a source-marked scheduled status. All Token families and both trade participants are covered. Current Gym stays usable, affected Gym blocks, Gym-end expires, actual Series transition carries correctly. Witness Protection/Safeguard precede Guardian Angel. Existing effects/inventory are untouched. Snapshot forgery, unauthorized claim, retry, reload and source undo checked.
- Compact Trainer buttons and visible confirmation reuse reward UI; visual review corrected default button styling and added theme-safe selected state. Reviewed artifacts/v4-control10-false-picker.png.
- artifacts/v4-control10-integration.log: **71/71 passed**, including twelve source/production cases plus ordinary Embargo, transactions, lifecycle and affected hostile-reward integrations. Earlier focused runs overlap this final set. artifacts/v4-control10-browser.log: **2/2 passed**, normal application and personal Immunity, actual acceptance/selection, pending reload, persistence and HTTP undo; no new browser errors. One normal-path visual rerun passed after button styling only (artifacts/v4-control10-visual.log).
- Legacy activation VM failure was a fixture omission: provided backendSync disabled context for the existing Rebrand entry point. No production workaround. An initial browser test title referenced a loop-local variable; corrected the test registration. All final checks pass; no unresolved rulings/failures. No live saves modified and prior accepted evidence retained.

**Stop before V4-control.11 Rebrand.** Full Control Gate certification/natural generation remains pending remaining slices.

## V4-control.11 Rebrand — foundation; acceptance pending

Canonical Control Gate fetched November 28: choose two other Trainers and permanently reroll each Class using canonical Rebrand/Class rules. General Class acquisition/loss behavior remains the separate Class milestone, using class-change.js placeholders as already authorized.

- Identified reusable boundaries: rebrand-acquisition target locks/eligible Class pool, authoritative roll/Reroll/confirm and private origins; post-roll-rebrand response windows; class-change replacement/Cold Wave cleanup; pending-result host confirmation, write freeze and dependency-aware undo.
- Existing runtime permits one pending Class wheel. Production adapter must sequence the two verified recipients, recompute legal pool after the earlier confirmed replacement, and make source undo wait for dependent wheel decisions. Do not create parallel Class RNG or acquisition behavior.
- New disconnected source foundation validates distinct rivals, uses shared target eligibility (including Class locks/legacy Painter safety), plans personal exclusions and Guardian prevention without changing Classes or mutating input. artifacts/v4-control11-foundation.log: **4/4 passed**. No existing accepted tests rerun because production routing remains untouched.
- Pending ruling: if fewer than two rivals can legally change Class, affect all available or require two? Strict two-choice foundation is not enabled in production and is not a shortfall ruling.
- Remaining acceptance: authoritative multi-recipient wheel continuation; personal Immunity/Teleport and source-dependent Smokescreen rules; persisted results and independent legal Rerolls; freeze/reload/retry/host confirmation; production selection/UI and effect-specific browser verification; dependency-aware undo. Stop before Loadout Reroll. No production acceptance claimed.

## V4-control.11 Rebrand — accepted (November 28)

Supersedes the pending foundation note. User ruled that fewer than two legal rivals means affect every available rival, including one or none. Shared target authority retains Class-lock/legacy Painter safety and Witness Protection. No duplicate targets, actor targets or caller-supplied Class results.

- Accepted reward binds recipients before personal responses. Immunity removes only its recipient; Teleport retains one rival for a no-response delayed return. Smokescreen follows normal Trainer redirection only when the entire commitment contains one target. Safeguard/Witness Protection precede Guardian Angel. Empty shortfall completes without fabricated Class rewards.
- Reuses canonical Rebrand session/origin creation, controller permissions, private RNG, Reroll responses, result persistence, host confirmation and class-change replacement. Two recipients queue serially; second cannot roll before first confirms, and current occupied Classes determine its pool. Existing Class on-obtain/loss markers remain explicitly unimplemented under the separate Class milestone; this checkpoint does not certify general Class behavior.
- Queued sibling sessions are ignored only by their own verified wheel's Reroll declaration gate. Other pending interactions still block. Class locks, choices, exact-once Reroll consumption and confirmation receipts remain authoritative. Source undo requires dependent wheel/Reroll decisions undone first. Narrow post-payout boundary permission permits authorized Rebrand/source undo without phase changes; it cannot enter Shop or bypass pending payout procedures.
- Browser exposed the post-payout undo blocker and focused Reroll verification exposed the queued-sibling blocker; both fixed at their existing authority boundaries. Final source installation copies only the session collection/private-origin map it changes, avoiding mutation of the prior game snapshot. No new normal-click full-state requests.
- artifacts/v4-control11-integration.log: **81/81 passed** across source/production Rebrand, ordinary Class Change/Rebrand, post-roll windows, and affected hostile rewards. artifacts/v4-control11-final-focused.log: **7/7 production cases passed** after final snapshot-isolation correction (overlap, not additional coverage). artifacts/v4-control11-browser.log: **1/1 passed** through real target selection, response completion, two sequential roll/confirm screens with reloads, four HTTP wheel undos then source undo. No browser errors. Reviewed artifacts/v4-control11-false-picker.png; adjusted Trainer/Class separation after visual review.
- Syntax and documentation audit pass. No unresolved checkpoint failures or rulings, no live data changes. Earlier evidence retained.

**Stop before V4-control.12 Loadout Reroll.** Full Gate certification remains pending; Class acquisition/loss lifecycle remains a separate documented system obligation.

## V4-control.12 and combined Control certification — accepted (November 28)

Completed as one paired deliverable under the user's updated cadence. General multi-target shortfalls now default to as many legal targets as possible; explicit source constraints remain intact.

Loadout rulings: outgoing Perks may return; temporary replacements keep original expiry/beyond-slot status; consumable replacements get normal full uses; replacements apply immediately after responses, with no secondary result Reroll window.

- Extended perk-acquisition.js with shared loadout ownership/replace operations. Uses canonical catalogue and perk-runtime ownership (including suppressed but owned Perks, legacy mirrors and active temporary assignments), preserves Silver/Gold/Crystal counts, enforces global uniqueness/offer bans, refreshes stale pending offers and fails closed on unverified/ambiguous ownership or impossible pools. Temporary lifetime/source-expiry metadata survives. No parallel Perk engine or broad ability migration.
- Authoritative reward commitment permits one Trainer including self. Personal Immunity, exact Trainer Teleport return and single-Trainer Smokescreen use the existing hostile adapter. Opposing Witness Protection/Guardian apply without wasting protection on self-chosen replacement. Immutable private victoryRoadLoadoutResults supports source undo/replay without fresh draws; normal delivery omits it. Existing snapshot guard and source dependency undo remain effective.
- Compact Trainer selector reuses shared reward UI and visible confirmation. Reviewed artifacts/v4-control12-false-picker.png. Browser normal and Immunity cases both verify persistence, delivery privacy and HTTP source undo.
- Combined certificate classifies all twelve Control outcomes for placements 2–5 with unchanged original weights; first place remains ineligible. Separate Gate/reward decisions, repeated paid reward Rerolls, actual Immunity negation, exact-once consumption/payment/refund, reload, and no premature grant are checked. Prior per-slice production evidence is retained, not rerun wholesale.
- artifacts/v4-control-final-integration.log: **59/59 passed**, including Loadout source/production cases, five combined cases, shared Perk acquisition/commands/save guards, post-roll Victory Road and affected Trainer-target rewards. Earlier focused runs overlap this final set. artifacts/v4-control12-browser.log: **2/2 passed**. artifacts/v4-control-combined-browser.log: **1/1 passed** through actual Gate acceptance, normal reward draw, reward Reroll, Live Referee passes, reload and accepted result with Shiny unchanged. No browser errors.
- Syntax and docs audit pass. No unresolved checkpoint failures/rulings. General Perk/Class abilities remain their own implementation milestones. No live saves changed or global Victory Road rollout enabled: other unfinished Gates still govern that launch boundary.

**Control Gate is closed.** Next work should select the next unfinished Gate and pair bounded related checkpoints where practical.
