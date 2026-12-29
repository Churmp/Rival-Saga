# Roster Gate — bounded implementation

Implementation status only; [RULEBOOK.md](RULEBOOK.md) governs gameplay. Canonical [Roster Gate](https://www.notion.so/3cfee8471dea819da9c2db0cd6026fa0) fetched November 28, 2026. User authorized moving here while remaining Identity/Class dependencies stay tracked separately. Retain accepted Gate and Token evidence; no general Class work.

## Checkpoints

Numbers preserve the [original inventory](docs/FOUNDATION_VICTORY_ROAD_CHECKPOINTS.md). .1 is split to keep distinct ownership contracts bounded. Start .2 first because its complete shared effect already exists. Pair subsequent related work where practical, without merging unrelated lifecycle or ballot systems.

| Checkpoint | Scope | Completion and testing boundary |
|---|---|---|
| V4-roster.2 | New Tricks | Accepted: same exact-brought, next-Gym effect as Control Gate; source routing, responses, persistence, retry and undo. |
| V4-roster.1a | Forced Trade | Accepted: two exact completed-Battle targets, different owners, atomic exchange, protections, whole-trade Teleport, production reload/undo. |
| V4-roster.1b | End of the Road | Accepted: one exact legal target per rival, release/restoration records, personal responses/protections and undo. |
| V4-roster.3 | Hostile Takeover | Accepted: two exact permanent transfers, at most one per rival; shortfalls, protection, inventory/roster integrity and undo. |
| V4-roster.4 | Loan Shark | Accepted for the approved two-covered-Gym lifecycle, including cross-Series carryover, Graveyard restriction, return and undo. Saga end requires no extra loan resolution. |
| V4-roster.5 | Musical Chairs | Accepted: saved one-out/one-in redistribution, personal protection sit-outs, whole-exchange Teleport, optional two-result swap, production reload/retry/undo. |
| V4-roster.6 | Roster Roulette | Accepted: completed-Battle source, personal protection choices, saved equal groups and contribution-sized extras, first group choice, whole-exchange Teleport, production reload/retry/undo. |
| V4-roster.7 | Waiver Claim | Accepted: personal release protections, one exact claim, whole-reward Teleport, restoration, production reload/retry and compound undo. |
| V4-roster.8 | Pandaemonium | Direct Unbans, reverse-order Bans and one roller pickup. Both Gates tested with reload and correction. Legacy ballots remain resumable. |
| Combined certification | Normal Gate/reward spins and Reroll | Accepted: all nine rewards classified, original placement weights preserved, normal generation enabled, paid Reroll responses/retries/reload/undo verified. |

All checkpoints require source-specific production evidence, controller authorization, stable persisted choices/results, safe retries and dependency-aware undo. Use focused changed-case tests, affected integration tests at acceptance, and one actual browser flow per new source. Preserve shared verification unless relevant code changes invalidate it. Each new lifecycle/atomic mutation receives its own targeted regression scope.

## Forced Trade ruling — November 28, 2026

Explicit user answer: Teleport delays the entire Forced Trade until the next Gym's matching phase. Both Pokémon stay in place until the atomic exchange resolves; no one-sided transfer. Retain the existing no-new-responses-on-return rule. This is a source-specific exception to ordinary personal-portion delay for independent multi-target rewards. Implemented and verified in V4-roster.1a. Default legal-target shortfalls do not authorize a one-sided trade.

## V4-roster.2 — accepted November 28, 2026

Only source support, hostile routing and eligibility changed. Reuses victory-road-new-tricks.js unchanged resolution behavior: targets come from the rewarded Gym's completed server Battle records, with original brought ownership distinct from current ownership. Restriction follows each exact identity for the next Gym, including Series boundaries. Personal Immunity, Substitute, Ceasefire and Teleport retain existing behavior. Incomplete/ambiguous Battle provenance fails closed. Other Roster slices remain unsupported.

- artifacts/v4-roster2-integration.log: 22/22 passed, eleven Roster-source checks and eleven existing Control-source checks after shared routing edits. Covers exact targets, protection, delayed return, cross-Series duration, persistence, retry/undo and provenance rejection.
- artifacts/v4-roster2-browser.log: 1/1 actual Roster saved-spin acceptance, confirmation, personal Immunity, remaining resolution, reload and HTTP undo passed.
- Existing New Tricks UI reused; completed Roster rewards retain the separate Shiny claim panel. No new targeting UI or full-state request added.
- Changed JavaScript syntax checks and docs audit passed (artifacts/v4-roster2-docs.log).

Next: Pandaemonium; its ballot authority is separate from the accepted roster release/transfer contracts. Roster Gate itself is not accepted or enabled for normal generation yet.

## V4-roster.1a — accepted November 28, 2026

Forced Trade binds two exact completed-Battle identities and their current, different owners. Server validation rejects forged, ambiguous, ineligible and same-owner selections. Both transfers commit together, preserve identity/permanent development, clear former-owner private draft references and record ownership operations. Immunity, Substitute, Insurance or Guardian prevention cancels the exchange without a one-sided transfer. Teleport persists both selections and delays the entire exchange; return has no new response window and cancels if either original ownership commitment is no longer valid.

- artifacts/v4-roster1a-integration.log: 38 passing cases across Forced Trade, both New Tricks sources and Perk Rebrand; one stale Identity availability expectation failed because Promotion is now implemented.
- Corrected that expectation and its counterpart to reference unfinished Classy. artifacts/v4-roster1a-eligibility-recheck.log: both affected checks pass. No production failure remains from that run; successful neighboring checks were retained.
- artifacts/v4-roster1a-browser.log: two production flows pass (exchange and Immunity prevention), including reload and HTTP undo. Screenshots retained under artifacts/v4-roster1a-*.png.
- Targeted cases include whole-trade Teleport return, protection consumption/undo, stale delayed ownership, exact provenance, development preservation and private draft cleanup.
- JavaScript syntax checks and documentation audit passed. Roster Gate normal generation remains disabled pending its remaining sources and combined certification.


## V4-roster.1b — accepted November 28, 2026

End of the Road uses current exact Active Roster selections, one per rival with legal candidates. Missing legal targets are skipped without fabrication. The reward opens the existing hostile response flow: personal Immunity excludes that recipient, Teleport delays only their exact selection and returns without new responses, and single-target shortfalls permit normal Smokescreen. Group rewards cannot be redirected. Existing Substitute, Insurance and Guardian protection applies in that order; independent remaining targets still resolve. Ceasefire prevents opposing releases.

The existing release helper retains exact identity, owner, permanent development and release timing for normal Pokémon Center restoration. Private draft selections are cleared and ownership lists synchronized. No held Item destruction or extra loss consequence is added.

- artifacts/v4-roster1b-integration.log: 32/33 passed across twelve End of the Road checks, ten Forced Trade checks and eleven Roster New Tricks checks. The one failure was the restoration fixture's unpriced Abra; using the established priced Rotom-Wash fixture fixed it. artifacts/v4-roster1b-restoration.log: the corrected restoration check passed through the actual Center command.
- Verification includes authorization rejection, exact targeting/shortfalls, protection and undo, Teleport return, Ceasefire, Smokescreen single/group eligibility, serialized reload, exact-once retry and paid restoration. Earlier unaffected evidence retained.
- artifacts/v4-roster1b-browser.log: production saved-spin acceptance, trainer-first target selection, one rival's Immunity, other rival's release, reload and HTTP undo passed. Picker adds search, compact responsive cards and retained confirmation outside its scrolling grid. Screenshot: artifacts/v4-roster1b-true.png.
- Changed JavaScript syntax checks and documentation audit passed (artifacts/v4-roster1b-docs.log). No unresolved checkpoint failure. Stop before Hostile Takeover; normal Roster Gate generation remains disabled until remaining sources and combined certification are accepted.


## V4-roster.3 — accepted November 28, 2026

Hostile Takeover selects two exact current Active Roster Pokémon from different rivals, falling back to one or zero when fewer rivals have legal targets. Uses ordinary Steal's ownership transfer, attached permanent move grants, private team cleanup and operation records. Identity, permanent development and history are retained; no new Pokémon or inventory copy is created.

The shared hostile response flow protects each recipient independently. Immunity excludes that recipient; Teleport delays only their exact theft and returns without another response window. Smokescreen is available only for a single-target shortfall. Ceasefire blocks theft; Sticky Hold prevents transfer without consuming Insurance/Guardian. Applicable target protection, Insurance and Guardian are evaluated before theft. Invalidated exact targets are skipped without substitution.

- artifacts/v4-roster3-integration.log: 35/35 passed (13 Hostile Takeover, 12 End of the Road, 10 Forced Trade). Includes distinct-owner/shortfall validation, identity ambiguity, rental exclusion, protection, delayed return, authorization, exact-once retries, private draft cleanup, preserved development, snapshot tamper rejection and dependency-aware persisted undo.
- artifacts/v4-roster3-browser.log: 2/2 actual saved-spin acceptance, shared trainer/search picker, Live Referee completion, reload and HTTP undo passed: both thefts and one personally protected theft. Screenshots artifacts/v4-roster3-false.png and artifacts/v4-roster3-true.png reviewed.
- The initial new unit fixture omitted the third Trainer's placement; correcting that fixture allowed source qualification. No production failure remains.
- Changed JavaScript syntax checks and documentation audit passed (artifacts/v4-roster3-docs.log). Earlier unaffected evidence retained. Stop before Loan Shark. Normal Roster Gate generation remains disabled until remaining sources and combined certification pass.

## V4-roster.4 — initial dependency review (superseded by approved ruling below)

Historical planning boundary: not accepted at that point; no production enablement then. The canonical reward borrows one Pokémon from each of two rivals for the next two Gyms, then returns the exact identities to their original owners. Existing Steal/Forced Trade transfer, private draft cleanup, hostile personal responses and undo can be reused. No existing Pokémon loan lifecycle was found.

Required user rulings requested: whether borrowed Pokémon may undergo later ownership changes/releases; whether loans carry across Series without consuming carryover selections or end at transition; whether return occurs at second covered Battle resolution or Gym end. Do not invent these boundaries. Purge remains subject to its existing unavoidable ruling.

Implementation touchpoints after rulings: source-bound exact original-owner/borrower record; authoritative phase return under existing undo capture; Series roster cleanup integration (currently archives or preserves according to current owner); snapshot protection of loan provenance; appropriate target/ownership gates. Keep general Class work separate.

Acceptance scope: source selection and legal shortfalls, actual transfer/response path, independent protected or delayed portions, exact-once original-owner return, lifecycle/reload/retry and dependent undo, plus a production browser flow. Test the approved Series and subsequent-ownership contracts directly. Retain earlier accepted evidence; no gameplay tests rerun during this read-only implementation investigation.


## V4-roster.4 — production checkpoint accepted November 28, 2026

The user's final Loan Shark ruling supersedes the pending questions above. victory-road-loan-shark.js owns source selection and personal responses; roster-loans.js records exact Pokémon, original lender, initial borrower, source reward, covered finalized-Gym keys/count and completed return outcome. Current holder/state is read from the single Pokémon record, never copied into a replacement Pokémon.

The existing Gym payment finalization command settles loan counters and returns in the same authoritative transaction. Opening phases, Team Building and merely being brought do not count. Each loan covers the next two finalized Gyms after its reward Gym. Returns ignore intervening holder changes, preserve current development and attached effects, and do not revive unavailable/released Pokémon. A delayed portion still references the original reward's covered Gyms. Normal temporary expiry remains separate.

Series transition excludes active loan identities from ordinary carryover selection/archive/shuffle, leaving them on the current holder's Active Roster without a Legacy Ticket or extra Legacy copy. Graveyard hides active loans and rejects stale/forged sacrifices before value, Rites or ownership mutation. Other ownership changes remain legal. Server save guards prevent modifying or inventing loan provenance even without prior Referee receipts.

Payment correction has a compact loan inverse for counters, current record changes, ownership lists/grants and appended history. It rejects dependent later changes; re-finalization counts a Gym once and returns once. Holder-added permanent moves follow the Pokémon. Perk award detection distinguishes return-related move-grant bookkeeping from genuinely generated random Perk offers. Existing source undo is retained. No routine full-state request or prior-history copy was added; return history comparison examines appended records only.

Evidence:
- artifacts/v4-roster4-integration.log: 77/77 passed across Loan Shark, Hostile Takeover, Gym payment/HTTP correction, Series roster/finalization and Graveyard.
- artifacts/v4-roster4-provenance.log: both targeted provenance checks passed, including the added no-existing-receipts forgery case (one additional distinct check beyond the integration run).
- artifacts/v4-roster4-final-browser.log: 3/3 production browser flows passed: acquisition and two finalized-result returns with reload/retry; personal Immunity and HTTP source undo; Gym 9 acquisition, actual Series finalization without carryover picks, and new-Series Gym 1/2 payouts returning the original identities.
- Focused lifecycle checks include third-party Steal, voluntary/forced trade, changed species/development, retained Curses, legal paid restoration, unavailable/unrecoverable releases, both Gym 8/9 Series examples, Graveyard rejection for later holders, and correction/re-finalization.
- A production null-handling bug discovered by the cross-Series browser scenario was fixed narrowly: sparse saved Series-performance entries no longer crash payment lookups. Initial cross-Series fixture blockers (missing result Series/Gym and mismatched completed entitlement IDs) were corrected without weakening production gates.
- JavaScript syntax and docs audit passed; screenshot artifacts/v4-roster4-false.png reviewed. Earlier unaffected evidence retained.

Saga-end clarification accepted: the Saga ends when it ends. An unfinished loan requires no post-Saga return, replacement reward, early return or extra Gym. This closes the previously reported rule caveat; the existing finalized-results-driven lifecycle needs no change. Passing verification remains valid. Normal Gate generation remains disabled pending all remaining sources/combined certification.

Stop here. Next: Musical Chairs.

## V4-roster.5 — Musical Chairs accepted

Approved rulings: protected Trainers keep their selected Pokémon and sit out both sides of redistribution. Teleport delays the entire redistribution; earlier personal exclusions remain attached to its return. Only the optional two-result swap follows the saved shuffle; no paid reshuffle. All available Trainers, including the roller, contribute one legal exact Active Roster Pokémon.

victory-road-chairs.js saves a server-generated bijection after responses and applicable protections. Ownership stays unchanged while the roller reviews it. Protection consumption is staged with before-images and committed with the final exchange. The actor-authorized choose-chairs command keeps the allocation or swaps two participating Trainers' incoming results; it never accepts client-generated outcomes. Transfers retain exact identity/development and loan provenance while detaching private drafts and carrying permanent move grants. Changed participants/protections fail safely without another draw. Automatic resolution pauses for this choice; no new response window opens.

Evidence (November 28, 2026):
- artifacts/v4-roster5-integration.log: 37/37 passed (12 Musical Chairs checks plus affected Forced Trade, Hostile Takeover and auto-resolution checks). Covers saved allocation, optional swap, actor authorization, invalid requests, retries, reload, exact source undo, protection use/undo, Immunity, whole-exchange Teleport return, stale participants, loan/development preservation and forged snapshot rejection.
- artifacts/v4-roster5-browser.log: 2/2 actual production flows passed: selecting one per Trainer, response completion, saved allocation reload, optional swap or keep, personal Immunity, final ownership, HTTP undo and no new console errors. Screenshot artifacts/v4-roster5-false-allocation.png reviewed; shared floating window and pinned confirmation actions retained.
- The initial browser failure was a collapsed-panel fixture setup; it now explicitly opens the Live Referee as existing choice scenarios do. Production routing and the automatic-resolution choice guard were completed before the passing run. No failures were excluded.
- Changed JavaScript syntax and documentation audit passed. Prior unaffected acceptance evidence retained. No new full-state delivery/history-copy path introduced.

Stop at this acceptance. Next checkpoint: V4-roster.6 Roster Roulette. Normal Roster Gate generation stays disabled until remaining sources and combined certification pass.

## V4-roster.6 — Roster Roulette accepted

Canonical Roster Gate fetched November 28, 2026; subsequent approved user rulings are recorded in RULEBOOK.md. Only protected Pokémon stay. Positive contributors receive equal-sized base groups using the smallest contribution count; random extras fill each larger contribution. The roller chooses a base group first, remaining groups are randomly assigned, and nobody loses roster size. Zero contributors sit out. Teleport postpones the whole exchange; no paid reshuffle or new response window follows group generation.

victory-road-roster-roulette.js binds server-captured completed-Battle identities and current legal owners. Responses and Substitute precede grouped Insurance/Guardian choices. Each owner selects only their covered Pokémon; no policy expands to an entire team. Protection changes remain staged until transfer. The saved server plan contains groups, extras and random recipient order; choose-roulette accepts only a saved group ID from the authorized roller. Changed participants or protection state reject without a new draw. Reuses Musical Chairs' exact-record commit boundary, preserving permanent development, loan provenance and private draft cleanup. Equal incoming/outgoing counts and unique identities are checked before mutation.

Small shared fix: Insurance choice completion can advance to a different Trainer's Insurance choice instead of treating that next owner as an invalid repeat. Same-owner invalid choices still reject. Automatic resolution pauses for the group choice. Production UI uses compact group cards, explicit selection and pinned confirmation in the existing floating Live Referee.

Evidence:
- artifacts/v4-roster6-integration.log: 75/75 passed across Roster Roulette (12), Musical Chairs, Forced Trade, Insurance, Guardian Angel and automatic resolution. Includes the five-player 29-Pokémon example, source identity/provenance, individual protection, independent owner choices, whole-exchange Teleport, stale state/forgery rejection, no paid reshuffle, reload, exact retries and undo.
- artifacts/v4-roster6-browser.log: 2/2 production browser flows passed. Actual reward confirmation, responses, saved groups across reload, actor group selection, equal ownership counts, a protected Pokémon retained, HTTP source undo and no new console errors. Repeated after the visual review corrected default gray button styling; artifacts/v4-roster6-true-allocation.png reviewed.
- Changed JavaScript syntax checks and documentation audit passed. Earlier unaffected evidence retained; no unrelated tests rerun or failures omitted.

Stop at acceptance before V4-roster.7 Waiver Claim. Remaining sources and combined certification still gate normal Roster Gate generation.

## V4-roster.7 — Waiver Claim accepted

**December 1 timing correction accepted:** Teleport is now illegal against Waiver Claim, superseding the historical whole-reward delay ruling below. Server rejection is atomic and the response UI excludes it. Other protections remain valid. Evidence: artifacts/v4-risk-6-teleport.log (11 checks) and artifacts/v4-risk-6-teleport-browser.log (two production flows). Earlier unrelated evidence remains intact; older delay evidence is superseded, not repeated.

Canonical Roster Gate rechecked November 28, 2026. User approved whole-reward Teleport. Reuses End of the Road's one-per-rival legality, legal shortfalls, personal Immunity and release protection evaluation. A saved eligible-claim list follows response completion; protected Pokémon are excluded. The roller chooses one exact identity through choose-waiver. Releases, protection consumption and the one acquisition commit together after that choice; the unclaimed Pokémon retain original release ownership/timing and ordinary paid Center restoration. No new response window opens. Zero successful releases complete without an acquisition.

Permanent development, attached state and Loan Shark provenance follow the claimed identity. Permanent move grants follow ownership; private drafts do not. Stale ownership/protection changes reject instead of silently replacing the claim pool. Teleport defers the entire sequence and preserves prior personal exclusions. Single-target shortfall Smokescreen uses the existing redirect contract; multi-target Smokescreen remains illegal.

Evidence:
- artifacts/v4-roster7-integration.log: 58/58 passed across Waiver Claim (10), End of the Road, Musical Chairs, Roster Roulette, automatic resolution and Smokescreen. Covers production release/claim, exact identity/development/loan retention, authorization, protected targets, all-protected/shortfalls, Teleport, stale/forged choices, paid restoration, reload, retry and compound undo.
- artifacts/v4-roster7-browser.log: 2/2 production browser flows passed, with and without personal Immunity. Actual Trainer-first selections, response flow, saved claim pool across reload, final claim, release counts, HTTP undo and no new console errors. artifacts/v4-roster7-false-allocation.png reviewed; pinned confirmation and shared visual style retained.
- Initial restoration test stopped at the newly introduced pending choice; corrected fixture to finish claiming the other Pokémon before testing restoration. Initial browser fixture still selected the roller from Musical Chairs; corrected to rivals only. Both corrected checks passed; no failure was excluded.
- Changed JavaScript syntax and docs audit passed. Earlier unaffected evidence preserved. No routine full-state requests or history snapshots introduced.

Next: V4-roster.8 Pandaemonium. It needs a distinct Ban Point ballot/roller-last visibility contract and is not closely related enough to combine with Waiver Claim. Normal Roster Gate generation remains disabled until that source and combined certification pass.

## V4-roster.8 — Pandaemonium bounded plan

December 28 update. The following point ballot plan documents legacy saves. New procedures follow the direct Ban rules in RULEBOOK.md and the checks in IMPLEMENTATION_STATUS.md.

Canonical Chaos Gate and 5.5 Bans/Restricts fetched November 28, 2026. User rulings supersede the old exactly-11 text for Pandaemonium: any otherwise legal species may receive votes, including unowned species; unused points and complete abstention are allowed; only positive-vote species can be selected, up to eleven. Do not randomly Ban zero-vote species. Current Series standings after the rewarded Gym determine allowances; shared ranks receive equal allowances with competition-rank gaps (1, 2, 2, 4, 5). Normal allowances remain 5/7/9/11/13.

| Checkpoint | Acceptance boundary | Verification |
|---|---|---|
| P1 — Ballot calculation and session core | Complete for internal engine only: frozen participant budgets/pool, private projections, opponent locks then roller lock, positive-vote tally/cutoff, stable retry and dependency-aware correction. No source enablement. | Focused engine, authorization, serialization, privacy and correction checks. |
| P2 — Source authority and production voting | Bind only a verified accepted Pandaemonium reward to server-computed standings and eligible pool; persist server-only sessions; authenticated HTTP commands/private delivery; Live Referee voting with visible confirmation; block duplicate starts and conflicting progression. | Source/HTTP authorization and persistence tests plus actual multi-seat browser lock/reload/privacy scenario. |
| P3 — Ban application, Unbans and acquisition | Apply ballot Bans with existing legality/protections; simultaneous direct two-Unban choices, overlaps once without replacement; roller acquires one exact eligible Unbanned species; define any unresolved response/protection interaction before coding it. | Result application, overlap/shortfalls, source acquisition, retries and compound/dependent undo. |
| P4 — Combined certification | All source stages resolve via production, restore on reload, preserve privacy, history and undo; both Gate entries share one implementation without premature normal Gate rollout. | Relevant affected integration, browser lifecycle and milestone checks; preserve prior evidence. |

P1 evidence: artifacts/v4-roster8-ballot-core.log — 11/11 passed. ban-point-ballot.js provides canonical budgets and top-count cutoff sampling without replacement, drawing only across a cutoff tie. pandaemonium-ballot.js provides internal session initialization, authenticated lock/correction commands, own-ballot-only projections and roller-only totals before resolution. Host status alone does not reveal submitted votes. The session remains outside browser-writable state. Correction retains outcomes keyed by identical aggregate totals; an application dependency blocks correction until later consequences are undone. No gameplay Bans are applied by this core.

Initialization deliberately accepts server-supplied participant placements and an eligible catalog, not a public request body. P2 must independently establish their provenance before attaching a session to a live game. Passing core tests do not certify production authority, transport privacy, durable server saves or the complete reward. No HTTP route or UI is enabled yet. Changed-file syntax checks and docs audit passed. Earlier roster/token evidence untouched.

### P2 production voting acceptance — November 29, 2026

Accepted for voting only. An accepted authoritative reward starts one server-owned session with current Series shared-rank allowances and an eligible species catalog including unowned species. Client budgets, pools and forged sources are rejected. Individual ballots stay private; the roller receives aggregate totals only after other Trainers lock. Live Referee provides species search, demo seat switching and pinned lock/abstain controls. Pending ballots block progression, ordinary auto-resolution and forged snapshot completion.

Persistence, duplicate starts/submissions, reload, roller-last voting and host last-vote correction are verified. Voting uses compact authoritative updates. Final tally remains pending for P3; this checkpoint does not apply Bans or acquisitions or enable normal Gate generation.

Evidence: `artifacts/v4-roster8-p2-integration.log` (16/16 core/source/Referee checks), `artifacts/v4-roster8-p2-http.log` (1/1 authenticated private transport and persistence scenario), `artifacts/v4-roster8-p2-browser.log` (1/1 multi-seat production lock/reload/totals/correction), `artifacts/v4-panda-p2.png` (visual review). Changed JavaScript syntax checks passed. Earlier accepted evidence remains valid. No unrelated failing tests were excluded from these targeted runs.

Next: P3 — Ban application, direct Unban choices and acquisition; P4 retains final combined certification. Pandaemonium as a complete reward remains unaccepted.

### P3 groundwork — response boundary subsequently settled

Rechecked canonical Chaos Gate and 5.5 on November 29. Their standard Ban Phase wording does not settle whether this Victory Road ballot opens personal response windows. Asked the user to choose standard direct ballot application or personal Victory Road responses before wiring consequences. Prior user ballot/count rulings still supersede older Notion exactly-eleven text.

Independent Unban stage helpers now freeze one shared currently-Banned pool, require up to two distinct choices per participant, allow overlap without replacement, and apply the union only after every participant locks. They preserve Restricts, grant no Unban Token protection, reject stale selected Bans, and do not mutate input state. This is internal groundwork, not an authenticated production stage; command integration, correction/undo, UI and acquisition remain outstanding. Shared Unban history accepts a source label while retaining Jailbreak's default behavior.

Focused Unban and existing Jailbreak verification: `artifacts/v4-roster8-p3-unbans.log`; changed JavaScript syntax checks passed. P1/P2 evidence preserved. P3 is not accepted.

### P3 accepted — November 29, 2026

User settled the response boundary: Pandaemonium uses standard Ban Phase application, without individual Immunity/Teleport or a whole-reward Immunity cancellation. The accepted ballot applies directly after the roller confirms its saved result; no response chain is opened. Existing species eligibility/protection checks remain authoritative and are rechecked before application.

Production commands now apply the Bans, collect each Trainer's direct Unban choices from one saved pool, apply overlapping selections once, and let the roller collect one newly created Pokémon of an Unbanned species. Shortfalls use all available species; an empty pool completes without inventing an acquisition. Other owners' copies and Restricts remain unchanged. Non-Token Unbans grant no re-Ban protection. Unban selections remain private until application. Referee species cards, search, demo seat controls and pinned confirmation cover every stage.

Server-owned receipts prevent duplicate changes. The reward ledger completes only after acquisition/empty-pool completion; shared progress remains blocking beforehand. Host `undo-consequences` reverses the compound result before ballot corrections, rejects later changes to affected legality or the acquired Pokémon, and restores the pending reward. Narrow legality and acquisition patches preserve unrelated history; snapshot guards reject forged consequence edits. Audit log records stage completion without exposing private selections.

Evidence: `artifacts/v4-roster8-p3-integration.log` — 21/21 across consequence commands, Unban helpers, source authority/private HTTP, Jailbreak compatibility and Referee automatic resolution. `artifacts/v4-roster8-p3-browser.log` — 2/2: retained P2 ballot flow and P3 actual application, multi-seat Unbans, reload, acquisition and HTTP compound correction. `artifacts/v4-panda-p3-unbans.png` visually reviewed. Changed JavaScript syntax and documentation audit passed. No failing cases excluded. Earlier unaffected evidence preserved.

Next: P4 combined certification, including both Gate bindings and source/correction boundaries. Normal random rollout remains disabled until final acceptance; this P3 checkpoint does not accept the entire Roster Gate.

### P4 accepted — November 29, 2026

Pandaemonium is accepted through its Roster and Chaos source paths. Final certification validates matching authoritative entitlement, result, placement and catalog, pending progression, no response chain for ballot Bans, overlap/shortfalls, reload, stable retry, compound correction and reapplication without duplicate identities. A stale acquire retry after undo cannot silently grant again. Completed reward UI now shows completion and the host's working Undo reward button instead of reopening a completed ballot.

Source verification now reuses the existing post-roll source reader rather than checking only a subset of provenance. This closes mismatched entitlement/result/catalog records without changing shared spin behavior. P4's Chaos browser flow verifies the actual completed-card Undo button. No new gameplay rulings were needed.

Evidence: `artifacts/v4-roster8-p4-integration.log` — 36/36 focused milestone checks covering ballot core, source, consequences, private HTTP, both Gate bindings, Jailbreak compatibility and automatic Referee behavior. `artifacts/v4-roster8-p4-browser.log` — 1/1 Chaos production lock, reload, Unbans, acquisition and visible host correction. Retain P3's two passing production flows and earlier unaffected Roster evidence. Changed-file syntax checks and documentation audit passed. No failed checks excluded.

Next: Roster Gate combined normal-spin and Reroll certification. Pandaemonium's source is complete, but normal Roster/Chaos generation remains fail-closed pending their Gate-level acceptance; this is explicitly tested. Do not classify unfinished Chaos slices as ineligible or redistribute their probability.

## Roster Gate combined certification — accepted November 29, 2026

All nine reward sources are accepted and normal Roster generation is now enabled by adding Pandaemonium's live eligibility predicate. First place remains ineligible for this Gate. Second place retains its seven weighted slices; third through fifth retain all nine. No weights or target-shortfall rules changed. Chaos remains fail-closed until its remaining sources are implemented.

Combined checks cover every legal placement pool and replacement landing, preserved Gate/Shiny state, normal Gate acceptance then reward generation, repeated paid Rerolls, response windows, Immunity against the Reroll attempt, exactly-once Token/Payday accounting, persisted results, whole-use undo and retries. Pandaemonium's accepted Ban Phase exception remains separate from the normal response window on a Reroll Token.

Evidence: `artifacts/v4-roster-combined-integration.log` — 112/112 across combined spins and all nine accepted reward families. `artifacts/v4-roster-combined-browser.log` — 1/1 actual normal reward draw, paid Reroll, multi-seat responses, reload and accepted saved result. Earlier effect-specific browser evidence remains valid. Updated the previous P4 fail-closed assertion to expect Roster enabled and Chaos still blocked; this is the intended rollout change. Changed JavaScript syntax and documentation audit passed. No failures excluded or gameplay requirements weakened.

Roster Gate is closed. Continue with the next unfinished Victory Road Gate in a separately bounded checkpoint; retain Identity/Class dependencies in their existing owning work.
