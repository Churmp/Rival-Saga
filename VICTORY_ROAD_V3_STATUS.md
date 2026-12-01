# V3 — source-owned post-roll responses

Implementation status only; [RULEBOOK.md](RULEBOOK.md) governs rules. **Accepted — source-owned Gate/reward response integration, 2026-11-22.** Preserve [V2 acceptance](VICTORY_ROAD_V2_STATUS.md). Natural random rollout remains disabled while other Gates are unfinished.

## Mastery Gate combined certification — accepted, 2026-11-24

- All ten Mastery reward predicates are defined. Verified full catalog weights at all five placements and replacement into every reward while preserving Gate, Shiny result and uncollected gameplay state. Individual Mastery reward delivery, single-Pokemon draft Rerolls, private choices, costs and undo retain their accepted V4-mastery.1–9 evidence.
- artifacts/v3-mastery-focused.log: **3/3 passed**. Actual Immunity negates the declared reward Reroll without changing its result or charging Payday again; whole-use undo restores the exact Token, saved result and payment once, with replay receipts preserved.
- artifacts/v3-mastery-integration.log: **29/29 passed** across source-owned spin and HTTP boundary suites. Covers shared source/owner identity, acceptance, retry/persistence and response boundaries alongside the new Mastery cases. Earlier unchanged reward suites were not rerun.
- artifacts/v3-mastery-browser.log: **1/1 passed** through production saved Mastery Gate acceptance, authoritative reward draw, Reroll declaration, Live Referee display, reload while responses block acceptance, Demo-seat passes, automatic resolution, replacement acceptance and persisted reload. Individual V4 production collection evidence supplies the subsequent reward-specific delivery checks.
- Both changed test files pass syntax checks. No production code or gameplay rule changes were needed; no failing scenario was excluded.
- **Accepted; stop here.** No unresolved current-scope failures or rulings. This closes Mastery's combined spin/Reroll checkpoint, not unrestricted natural rollout across unfinished Gates. Earlier Training, Discovery and Token evidence is retained.

## Discovery Gate combined certification — accepted, 2026-11-23

- All ten Discovery reward predicates are defined. Focused checks preserve catalog weights at all five placements and exercise replacement into each reward without altering the Gate, Shiny result or gameplay state before collection. Earlier V4-discovery.1–4 production delivery evidence remains valid.
- `artifacts/v3-discovery-focused.log`: **3/3 passed**, covering all-slice eligibility/replacement, actual Immunity negation with one Payday charge, and whole-use undo restoring the private result, exact Token and payment once. `artifacts/v3-discovery-integration.log`: **26/26 passed** across the affected spin and HTTP boundary suites, including the three new cases.
- `artifacts/v3-discovery-browser-final.log`: **1/1 passed** through saved Discovery Gate acceptance, authoritative reward draw, Reroll declaration, reload while responses block acceptance, Demo-seat passes, automatic resolution, replacement acceptance and persisted reload. This certifies the combined spin handoff; individual reward collection, private choices and reward undo retain their accepted V4 browser evidence. Both changed test files pass syntax checks. No production changes were needed.
- A first test launch followed an unavailable Python executable and had no matching new test; it was stopped without results. The corrected Node-based edit and final browser run above provide the evidence. No failing gameplay test was excluded.
- **Accepted; stop here.** No unresolved current-scope ruling or failure. Training and earlier Token evidence retained. Unrestricted natural rollout remains disabled for unfinished Gates; this acceptance does not certify them.

## Final acceptance

- All eleven Training Gate rewards now have live eligibility and saved-delivery support (V4-training.1–4). Added owner-only `draw-reward`: requires accepted Gate, trusted full eligibility, exact source/version and durable receipt. Host may confirm saved spins but cannot generate a new reward on another Trainer's behalf. Drawing creates a mandatory reward decision window; pending responses/acceptance block premature collection.
- Separate Gate and reward controls now reach real production draw, repeated Reroll machinery, response completion, acceptance and source-owned reward collection. Choices are hidden until reward acceptance. Shiny remains independent and unchanged. Unsupported Gates still fail the whole draw before costs; no reduced probability pool or Class expansion.
- Closed two integration defects found by browser QA: a panel refresh could detach the command's old card and discard its successful readback; and reward collection recognized only the original selection, rejecting a valid recorded Reroll replacement. Current readback refreshes the connected panel and reward provenance recognizes server-recorded replacements while retaining undo history.
- `artifacts/v3-final-integration.log`: **39/39 passed**, including exact source/authorization, draw/accept receipts, retry persistence, reward replacement/collection, actual Immunity and Payday, whole-use reward undo restoring the private result/exact Token/payment once, and affected HTTP/reward/Route/Rebrand window neighbors.
- `artifacts/v3-reward-browser.log`: **1/1 passed** from saved Training Gate through Gate acceptance, actual reward draw, reward Reroll, reload during responses, Demo-seat passes, automatic resolution, reward acceptance, collection and reload. `artifacts/v3-final-neighbor-browser.log`: **2/2 passed**, retained Gate and Candy Jar flows after shared UI/command changes. Earlier effect-specific V4 evidence remains valid. Changed JavaScript syntax checks passed.
- **V3 accepted.** This certifies the shared spin/response framework with a fully implemented Training Gate; it does not claim other Gates' eligibility/rewards are complete or enable unrestricted natural rollout. Next reward work: V4-discovery.1. No remaining failed test is silently excluded.

## Historical checkpoints (superseded by final acceptance above)

2026-11-22: user authorized moving to [V4 reward work](VICTORY_ROAD_V4_STATUS.md) and returning here later. Retain all Gate verification; full V3 certification remains outstanding.

## Scope and acceptance

1. Bind Gate/reward decisions to exact server-owned roll, owner, finalized result, placement, catalog revision and stage. Never accept client-supplied pools or outcomes.
2. Reuse post-roll windows and Referee declaration/negation handling: repeated legal Rerolls, exact-once consumption/Payday, no reward confirmation during a response chain, durable replacement and deterministic undo/replay.
3. Connect owner controls and permitted host confirmation to the existing Live Referee; host confirmation cannot grant a new roll. Verify HTTP persistence/retries and an actual browser response flow.
4. Keep unimplemented reward eligibility distinct from rule ineligibility. No reduced production probability pool and no Class implementation expansion.

## Current evidence

- `post-roll-victory-road.js` is registered with the shared window engine. Gate replacements use canonical placement weights; reward replacements require a trusted live eligibility provider and fail safely when unavailable. Authenticated `reroll-spin` / `accept-spin` commands now use the existing Victory Road endpoint and small authoritative updates.
- `node --test scripts/test-post-roll-victory-road.js`: **2/2 passed**, including exact source/owner/placement, persistence, invalid receipts, duplicate identities, claimed rewards, obsolete catalogs and wrong stages. These are source-validator tests, not response integration certification.
- Existing Route/Rebrand adapter review identified reuse points in `post-roll-window.js` and `referee-route-reroll.js`. Victory Road's private ledger will need explicit capture/reversal alongside shared window undo; updating only public state would lose its outcome history.
- Current Notion 12.4 was fetched and matches the retained source. General Reroll text permits ordinary random results unless excluded, but does not explicitly settle returning to Gate selection after seeing its reward.

## Locked ruling and next action

User confirmed two separate spins and separate Reroll opportunities: accept the Gate, then resolve its reward spin. The Shiny check remains unchanged. Acceptance locks that stage; repeated legal Rerolls remain permitted before acceptance.

- Implemented repeated replacement/negation through shared windows, Gate acceptance guard before the reward draw, normal Referee Gate declaration/Token consumption, private saved-roll capture/reversal and deterministic replay. Reversal retains the outcome history and refuses later reward/choice dependencies.
- `artifacts/v3-adapter.log`: **12/12 passed**, covering V3 source/replacement/replay plus unchanged Route/Rebrand window neighbors affected by registration. Additional focused Gate declaration test **1/1 passed**: exact Token consumption, normal response event, acceptance blocked while responding, negation retaining the result without refunding the used Token.
- Remaining: authenticated receipt-backed commands, authoritative live reward-eligibility registration, acceptance transactions, Live Referee/player controls, end-to-end costs/response/undo/persistence verification. Do not expose reward-spin Reroll while eligibility is unavailable or treat unsupported slices as ineligible.

## Command and Gate UI checkpoint

- Added receipt-bound owner Reroll and owner/host acceptance. Host authority alone cannot spend another player's Token. Exact ownership, Token identity/availability, Embargo, version and pending-response gates are checked before consumption. Acceptance records the fixed spin and its actor in private history; retries cannot duplicate that transition.
- Gate controls display the saved Gate, Accept Gate and an available Reroll; a pending chain directs players to Live Referee and hides acceptance. Reroll opens the existing Referee panel. Host read access is limited to a validated saved Gate awaiting confirmation.
- `artifacts/v3-commands.log`: **24/24 passed**, including the V3 source/commands, V2 rewards and HTTP suites. Actual HTTP flow covers Reroll, duplicate retry, Referee passes/resolution, persisted revision and host acceptance without another draw. The HTTP test explicitly uses the Referee resolve endpoint after passes, matching the client-driven resolution architecture; it does not assume pass itself resolves.
- `artifacts/v3-browser.log`: **1/1 passed**, exercising Gate controls, declaration, Live Referee display, persistence/reload and hidden acceptance during responses. Fixture opens the Referee panel explicitly for inspection. Full browser chain completion remains outstanding.
- Remaining acceptance: reward eligibility integration, reward-spin production flow, full browser response completion, actual negation/Payday and causal undo integration. Unsupported reward-spin commands currently fail before costs; this is an implementation boundary, not gameplay ineligibility. V3 remains **not accepted**.

Then implement replacement/replay and Referee integration as one bounded transaction family, test focused changed cases and shared post-roll neighbors, and finish player-flow verification. No acceptance claim from source validation alone.

## Verified Gate completion and explicit reward dependency

- `artifacts/v3-integration.log`: **43/43 passed** across V3, shared Route/Rebrand windows, undo commands, Victory Road HTTP and V2 reward tests. Includes actual Immunity resolution with Payday charged once, and whole-use undo restoring the exact Token, payment and original private Gate result. Receipt replays cannot consume/refund twice.
- Fixed whole-chain undo omitting `victoryRoad` when copying back its reversal plan. Private roll restoration now survives the generic whole-use undo path; outcome history/replay remains retained.
- `artifacts/v3-browser.log`: **1/1 passed** with the complete Gate flow: declare from the saved Gate panel, reload during responses, pass each Demo seat using Live Referee controls, automatic resolution, then accept the Gate. A fixture synchronization correction waits for automatic completion after priority becomes complete rather than clicking a nonexistent fourth Pass button.
- `victory-road-eligibility.js` is the production integration point for reward owners. Rebrand Token eligibility is implemented; unknown reward predicates return undefined and abort the entire weighted draw before costs. Both declaration preflight and replacement resolution use this interface. Explicitly false means gameplay-ineligible; undefined never removes a reward from the wheel.
- Gate portion is verified. **Full V3 remains unaccepted:** no Gate currently has a complete live reward-eligibility handler, so there is no honest production reward-spin end-to-end case yet. Implementing all Identity predicates would cross into separately owned Class/Perk work. The adapter and slice-window tests are retained but are not substitute production evidence.
- Next productive work is the first bounded V4 reward family sufficient to complete a Gate's eligibility contract, then return to V3 for reward draw/response/UI integration and certification. Keep this obligation attached to V3; do not repeat accepted Gate checks absent relevant changes. Natural rollout remains disabled.
