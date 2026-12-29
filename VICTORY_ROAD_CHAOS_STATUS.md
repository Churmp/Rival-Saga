# Chaos Gate — bounded implementation

## Chaos Gate combined certification — accepted December 10, 2026

All nine Chaos outcomes are classified for normal reward draws and paid Rerolls at fourth/fifth placement, retaining their catalog weights. Connected accepted Game Master eligibility and the existing Pandaemonium Chaos source; the earlier undefined predicates blocked the whole draw. Game Master still excludes an already-reserved upcoming setup, revalidates acceptance, and allows independent later-Gym awards. No partial wheel or new gameplay rule was introduced.

Fixed a production collection omission: accepted Game Master now has the standard reward card and Collect/Undo controls. The card explains next-Gym setup plus three-Gym City/Action benefits; the redundant accepted-spin heading is hidden after acceptance. Existing owner-choice setup and City services are unchanged.

Evidence:
- `artifacts/chaos-combined-integration.log`: 34 passing cases across the new Chaos suite, Game Master authority, catalog/runtime, and affected Roster/Risk spin boundaries. Covers all nine replacement results at both placements, saved Shiny/Gate identity, normal draws, repeated paid response chains, Immunity, Payday, exact Token/payment undo, replay, reservation exclusion and no grants before acceptance.
- `artifacts/chaos-combined-browser.log`: both production scenarios pass: normal reward draw → paid Reroll/Live Referee response resolution → reload → acceptance; Game Master acceptance → collection → reload → exact award correction. The final Game Master UI revision also passes in `artifacts/chaos-master-browser.log`. Screenshot `artifacts/chaos-master-claim.png` reviewed after removing the duplicate heading. No new browser console errors.
- Changed JS syntax checks pass. Earlier V5 setup/opening/transition and each Chaos reward's production evidence are retained rather than rerun. These counts overlap earlier focused runs.

The initial browser failure included a fixture missing Gate acceptance; repaired to use the real acceptance command. Inspection then found the missing Game Master collection card and fixed it. No unresolved checkpoint failure remains. Runtime saves were not changed.

This closes Chaos Gate's combined certification and its Game Master integration, not all Victory Road rollout. Next: reconcile the remaining Identity Gate/dependency acceptance records and whole-Victory-Road readiness, keeping Events-owned rollout separate.

## Current acceptance — V5.2 and V5.3, December 9, 2026

**Accepted:** Game Master's saved setup controller and Action/City consumers. The remaining blockers listed in the dated notes below are closed by this checkpoint; those notes retain earlier evidence and investigation history, not the current task list. Overall Chaos Gate combined spin/Reroll certification remains separate.

- The owner reveals five mutually compatible weighted Modifier offers, reloads the same offers, chooses zero to five and one eligible Event, then confirms through Live Referee. Setup correction preserves offers and refuses to bypass dependent opening work. The selected Event uses normal pressure/family resets, while other Events skip trigger checks.
- Actual HTTP opening applies the selected Modifier, supports its undo/reapplication, completes the selected Event procedure, and reaches Action Phase with the correct shared Action allowance. Late-Gym preparation uses verified completed Parties and Series standings instead of omitting eligibility prerequisites.
- Nine source-linked City grants retain normal costs, visit limits and closure. Legacy award recovery requires original reward provenance and never replenishes existing grants. Live Referee exposes the recovery action and identifies the responsible Trainer.
- Authoritative Series finalization preserves overlapping awards, independent expiration and closed destinations. Each award expires on its own schedule; the five-Action cap remains shared.

Final focused evidence: `artifacts/game-master-opening-http.log` (opening, Modifier correction and Action entry), `artifacts/game-master-late-http.log` (late-Gym eligibility), `artifacts/game-master-recovery-browser.log` (actual recovery/reveal/reload/confirm controls), and `artifacts/game-master-city-transition.log` (transition/retry/independent expiry). Each passes its named scenario. Screenshot `artifacts/game-master-setup.png` reviewed; confirmation remains visible. Changed JS syntax checks pass.

Retained evidence: `game-master-setup-integration.log` (41 shared cases), `game-master-confirm.log` (authorization, forged selection, retry, reopen and dependency guards), `game-master-city-http.log` (visit, spending, retry/reload and undo), `game-master-city-browser.log` (visit/save/reload), `game-master-city-unit.log`, and earlier Action-cap evidence below. Counts overlap; no unique-test total is claimed. No unresolved failure remains in this checkpoint. The earlier Route-save error was a Demo fixture mismatch; authoritative privacy checks were preserved.

Combined Chaos Gate certification is accepted above on December 10. No general Class migration or Events-owned Roulette rollout is included in this acceptance.

## Retained checkpoint history

## V5.2 confirmation and player-flow integration — December 9, 2026

Authenticated setup now confirms only saved Modifier IDs and a currently eligible Event; zero selected Modifiers is legal. Reopen preserves the original offer and is blocked after dependent opening begins. Weighted opening applies the confirmed selection through `modifier-selection.selectSaved` and existing activation adapters, bypasses natural saturation draws, then supplies the chosen Event to the normal Event engine. The shared source keeps `game-master` provenance for existing Modifier resolution/undo commands. Natural generation remains unchanged.

Live Referee now shows the recipient an Event selector, five compact toggles and a persistent confirmation button. Revealing choices uses the authoritative preparation endpoint. Names come from server catalogues. The connected cross-Series Gym 1 browser scenario reveals five real offers, reloads unchanged options, selects one and confirms successfully (`artifacts/game-master-setup-browser.log`); screenshot `artifacts/game-master-setup.png` reviewed and checkbox spacing corrected. Earlier zero-selection browser run also passed. Initial late-Gym fixture was rejected for missing verified prior Parties/Series standings; these prerequisites were not silently excluded from generation.

`artifacts/game-master-confirm.log` verifies owner/forged-selection rejection, retry, reopen, downstream correction blocking and actual opening-dispatch application of Extended Hours plus exactly the selected Event. `artifacts/game-master-setup-integration.log`: 41 Game Master, Modifier selection and Event tests pass. Changed JS syntax checks pass.

Full Game Master acceptance remains pending: real HTTP opening through selected Modifier resolution and Event procedure completion, late-Gym preparation with complete Battle/standings fixtures, recovery UI for older already-confirmed awards, and combined correction/transition verification. The header still uses generic no-decision/waiting text above the new setup screen; include this in final player-flow polish. Do not treat the browser confirmation alone as whole-reward certification.

## V5 continuation — December 9, 2026

City's production browser visit/save/reload now passes (`artifacts/game-master-city-browser.log`). The residual Route capability conflict was caused by the fixture changing `state.testingTools.freeMode` independently of the room's Demo configuration; the corrected linked-host fixture uses the existing Demo configuration. Authoritative Route privacy checks are unchanged. Browser verifies a real source-linked carried Black Market grant is consumed, saved and remains closed after reload; Demo fallback visibility is not mistaken for renewed Game Master access.

`game-master-commands.js` now exposes authenticated `recover-city` and next-opening `prepare` through `/game-master`. Recovery requires original award provenance, never refills any existing/closed grant set, and records receipt identity. Preparation persists compatible Modifier offers. Both paths copy only changed records, not full history/undo. Recovery still needs its dedicated HTTP/UI verification and automatic recovery entry point; setup confirmation and correction are not installed.

Approved Event ruling is implemented in the shared engine's server-only selected-Event input: chosen Event receives normal pressure/family reset, other Events skip trigger rolls, normal growth remains, and existing retry/undo replay applies. **Opening orchestration does not yet supply this input.** `artifacts/game-master-recovery-event.log`: 23 focused Game Master/recovery and Event-pressure cases pass. Full V5.2/V5.3/Game Master acceptance remains pending confirmation, orchestration, player controls and remaining production verification. No completed checkpoint evidence was discarded.

## V5.3 City consumer integration — in progress

Game Master now awards nine source-linked temporary destination grants through the existing City runtime. Their availability follows the parent award's next three Gyms across Series, while ordinary visit caps and closure rolls remain in force. Reward undo checks/removes the exact grants. The browser destination list projects the current-Series display window without rewriting authoritative provenance. New statuses explicitly retain the browser's standard non-Curse/Action defaults; the snapshot guard also canonicalizes those defaults for earlier saves, retaining strict setup/ownership equality.

Evidence: `artifacts/game-master-city-http.log` passes actual Black Market reservation/visit, Action spending, retry, reload and exact undo. `artifacts/game-master-city-unit.log` passes 16 Game Master, City and offer checks, including three-Gym cross-Series availability and retained closure. Earlier 26-case baseline is in `artifacts/game-master-city-foundation.log`.

**Not accepted:** `artifacts/game-master-city-browser.log` reaches the actual carried Black Market visit and closes its grant, but explicit browser save rejects with “Route eligibility is server-owned.” Initial Game Master default-field mismatch was fixed; the remaining Route delivery/save mismatch needs focused investigation, not exclusion. The browser test remains failing and records the issue. Existing saved Game Master awards without City grants still need an authoritative recovery path. Setup commands/Event application remain pending the Event-pressure ruling; no forced Event reset policy has been invented.

## V5.2 saved Modifier offers — December 8, 2026

Approved: offer five mutually compatible Modifiers, not a conflicting menu requiring subset repair. `game-master-modifier-offers.js` prepares distinct, frequency-weighted offers through existing eligibility providers, checking compatibility in both directions (including suppression). Parameter draws are saved with the offers. Preparation does not activate effects or grant rewards; replay returns the saved offer without RNG. A depleted legal pool stops, while missing integrations fail explicitly instead of silently changing gameplay eligibility.

Two focused tests pass in `artifacts/game-master-modifier-offers.log`: draw-order compatibility, distinct offers, no activation/mutation, persisted retry, wrong-Gym rejection and empty/unsupported pools. **This is preparation infrastructure only, not V5.2 production acceptance.** Still required: authenticated setup commands, eligible Event choice, opening application/correction and Live Referee/browser verification. Existing Game Master setup gate remains closed, preserving earlier accepted evidence.

## Universal Action cap integration — December 8, 2026

The approved global five-Action cap supersedes the earlier proposed Game Master-specific limit. Each award contributes +1 for its own next three Gyms; all sources share the same total allowance, independent of spending. Implemented in the existing shared Action authority, with no hidden surplus queue or compensation. Game Master is explicitly preserved by Series transition while its normal timer and next-Gym setup obligation remain authoritative.

Evidence retained in `artifacts/action-cap-focused.log` (3 cases), `artifacts/action-cap-http.log` (fifth paid visit, retry/reload, sixth rejection and excess-claim undo), `artifacts/action-cap-browser.log` (display/reload), `artifacts/action-cap-transition.log` (authoritative finalization), `artifacts/action-cap-integration.log` (18 Game Master/transition cases), `artifacts/action-cap-runtime.log` (15 shared runtime cases), and `artifacts/action-cap-free-regression.log` (3 existing free/bonus encounter regressions). Counts overlap and are not a unique-test total.

Action-cap checkpoint accepted: Tunnel Vision's Gold definition and authoritative visit consumers now record a location-bound grant or cap denial on the third spent Action at that destination. Retry cannot spend the source marker; a denied grant never queues. Shared UI destination eligibility explains its restriction. Route records protect the new fields against client edits. Free Exploration's actual extra encounter remains usable after five spent Actions, with no cash charge, retry, reload and Token-restoring undo.

Additional evidence: `artifacts/action-cap-spend-regression.log` (215 passing focused/shared spend and Perk cases), `artifacts/action-cap-tunnel-http.log` (production grant, wrong destination, retry, reload, open and completed visit undo), `artifacts/action-cap-tunnel-free-http.log` (free-at-cap case passes; its earlier Tunnel undo failure is superseded by the dedicated log), `artifacts/action-cap-tunnel-browser.log` (connected production Ranger trigger and reload), and `artifacts/action-cap-completion-temporary.log` (completion and temporary-source regression). Twenty changed JS files passed syntax checks. The browser fixture initially lacked a linked room; it now uses the existing host fixture and an assigned Trainer. The completion-undo failure exposed an absent-versus-undefined UI selection comparison; fixed without relaxing gameplay state equality.

Game Master itself is not fully accepted: Modifier-offer compatibility remains the separate pending V5.2 ruling, and setup-control/City consumers retain their own acceptance requirements. No Events-owned Roulette work was added.

## Current Victory Road ownership and V5 continuation — December 8, 2026

This chat owns Victory Road implementation; the Events workflow owns shared Event/Modifier rollout, including Modifier Roulette. Preserve overlapping work instead of duplicating its migrations.

Live [Chaos Gate](https://app.notion.com/p/3cfee8471dea8187b1a2ec5921088a83) was rechecked. Game Master chooses one eligible Event and toggles zero through five randomly offered eligible Modifiers for the next Gym; it grants all temporary City locations and +1 Action for the next three Gyms at normal costs and limits. The old 10-offer/choose-three text in the historical snapshot is superseded.

- V5.1 award/reservation evidence remains retained. `victory-road-game-master.js` stores the obligation and three-Gym coverage, but this is not consumer acceptance.
- V5.2 still needs its owner-authorized saved setup controller and Live Referee choices. Reuse the now-complete catalog adapters and Event procedures. Normal opening intentionally refuses to bypass a pending Game Master obligation.
- V5.3 Action allowance is accepted above. Temporary-City access consumers still need transition/use-limit/browser verification.
- Resolved rulings: mutually compatible Modifier offers; each overlapping Game Master independently contributes +1 Action subject to the global five-Action cap. Existing setup reservation remains separate from overlapping benefit durations; no simultaneous setup priority is invented.
- Next: connect the saved offers to the bounded V5.2 setup controller, then finish V5.3 City consumers and combined Chaos certification. Earlier Rule Echo and individual Gate evidence is preserved.

## V5.2 M10.7 integration closure — December 4, 2026

Open Leads passed controlled QA. Server and browser checks cover private choices after the final Party changes, one simultaneous reveal, lead-first matchup starts and result recording, Reserve lineups, reload, expiry and payout correction. Short Match is next. [Modifier checkpoints](docs/FOUNDATION_MODIFIER_CHECKPOINTS.md).

Retained evidence: `artifacts/v5-m107-http.log` (two named/saved production cases), `artifacts/v5-m107-browser.log` (production lead selection, reload, matchup and recorded lead), and `artifacts/v5-m107-integration.log` (35 passing Open Leads, battle preparation, Reserve and Format checks). Reviewed `artifacts/m107-lead-picker.png`; confirmation stays visible in the floating window. JavaScript syntax checks pass. Earlier information-batch evidence remains intact.

## V5.2 information batch closure — December 4, 2026

Completed M10.5, M10.6 and M10.10 together. Retained existing Open Books/Scouting Report/Partial Preview work. Added Public Inventory's current-state Token summary and trainer-first Live Referee disclosure without another inventory snapshot. Added Open Teamsheets through existing Preview commit/public-slot policies: capture only Moves, Ability and item for actually revealed slots. Canonical fields sanitize historical delivery; Format swaps retain published sheets for unchanged members. Hidden and battle-start-only identities receive no retroactive sheet. The existing inspector displays the limited public fields.

Final evidence: 136 shared cases passed in `artifacts/v5-information-integration.log`; its new test-file syntax failure was fixed and both cases pass in `artifacts/v5-open-teamsheets-unit.log`. Three cases pass in `artifacts/v5-m106-unit.log`. Named/saved HTTP flows pass for M10.5 (`artifacts/v5-m105-m106-http.log`), M10.6 including actual Ditto conversion (`artifacts/v5-m106-http.log`), and M10.10 (`artifacts/v5-m1010-http.log`). Browser flows pass for M10.5 (`artifacts/v5-m105-m106-browser.log`), M10.6 (`artifacts/v5-m106-browser.log`) and M10.10 (`artifacts/v5-m1010-browser.log`). Total final coverage: 150 passing checks. The earlier M10.6 assertion inspected all Trainers rather than the intended Trainer; corrected and rerun. The initial M10.10 fixture used Gym 2; corrected to its canonical Gym 3 minimum. No failing cases were excluded. Syntax checks pass. Reviewed `artifacts/m106-public-tokens.png` and `artifacts/m1010-public-sheet.png`.

M10.10 was accepted alongside the earlier disclosure modifiers. Full Game Master and natural weighted rollout remain gated. Earlier passing evidence retained.

## V5.2 M10.5–M10.6 integration closure — December 4, 2026

Open Books, Scouting Report, Partial Preview and Public Inventory passed controlled QA. The named and saved-opening HTTP cases cover Preview disclosure, private Team Lock draws, scheduled matchup start, live Token conversion and payout correction. The production browser covers actual concealment controls and public Token display. Open Leads is next. Full Game Master and natural catalogue rollout remain gated. [Modifier checkpoints](docs/FOUNDATION_MODIFIER_CHECKPOINTS.md).

## V5.2 M10.2–M10.4 integration closure — December 4, 2026

Verified existing Hidden Information, Late Registration and Free Agency integrations without rewriting their source implementations. Hidden Information retains blind preview timing/private Foresight while denying revealed-information consumers, reveals only started matchups, preserves private sets and Reserve lineups, and rejects forged starts/reporting. Late Registration checks an affordable exact-eight pool, then publishes private six-member choices together. Free Agency follows those choices, preserves retained sets, and publishes optional replacements together. Named and saved-opening paths cover payout expiry/correction; browser paths cover real controls and reload.

Evidence: `artifacts/v5-m102-http.log` (2), `artifacts/v5-m102-browser.log` (1), `artifacts/v5-m102-integration.log` (38 battle-preparation/Format/Reserve/privacy checks), `artifacts/v5-m103-http.log` (2 combined M10.3/M10.4 scenarios), `artifacts/v5-m103-browser.log` (1 combined flow): 44 passing checks. Relevant syntax checks pass. No production changes were required. Controlled-QA source acceptances remain in the Modifier inventory. Next is M10.5 Open Books, Scouting Report and Partial Preview. Full Game Master and natural catalogue rollout remain gated; prior evidence is preserved.

## V5.2 M10.1 integration closure — December 4, 2026

Verified the now-integrated Open Preparation source rather than duplicating concurrent implementation. Named and saved-opening HTTP paths cover five private Party Locks, simultaneous identity reveal, unchanged-six final Team Lock with editable sets/order, unauthorized access, retry, forged-save rejection, payout expiry and correction. The production browser submits Party Lock, reloads the reveal and edits moves/Ability before final Team Lock. Source implementation and controlled-QA acceptance remain recorded in the Modifier checkpoint inventory; full Game Master is still gated.

Evidence: `artifacts/v5-open-preparation-authority.log` (6), `artifacts/v5-m101-http.log` (2), `artifacts/v5-m101-integration.log` (130), `artifacts/v5-m101-privacy.log` (11), and `artifacts/v5-m101-browser.log` (1): 150 passing checks total. Added an actual Team Building reveal-state screenshot to the browser scenario because its prior generic screenshot showed only the opening controls; reviewed `artifacts/m101-party-reveal.png`. Relevant syntax checks pass. No gameplay edits were necessary. Next is M10.2 Hidden Information, preserving its blind-response timing and existing Open Preparation reveal semantics.

## V5.2 M10 prerequisite — Open Preparation authority, December 4, 2026

Current Notion Chapter 11 confirms an identity-only secret Party Lock, simultaneous reveal, then normal customization and Team Lock. Hidden Information preserves blind preview timing; it must not simply delete the timing window. Existing `format-team-commands.js` covers later Format choices, not this earlier checkpoint.

Added staged `open-preparation-authority.js`: authenticated exact-six submissions, source-scoped private ledger, simultaneous reveal with earlier ownership revalidation, retry receipts, identity-only final-Team-Lock validation and viewer-specific projection. It clones only its bounded ledger, leaving state/history untouched. `artifacts/v5-open-preparation-authority.log`: five focused cases pass, including JSON reload, stale/forged requests, hidden rival selections, reordered/customized builds and invalidated ownership. Syntax checks pass.

The [Gym Modifier checkpoint](docs/FOUNDATION_MODIFIER_CHECKPOINTS.md) records subsequent M10.1 and M10.2 acceptance for controlled QA, including the separate blind-timing rule and per-matchup reveal for Hidden Information. Natural catalogue generation remains disabled.

## V5.2 M9.15 server integration closure — December 4, 2026

Verified Berry Season, Level Equalizer and Type Specialization through their existing saved-selection production API path. Temporary Berry access adds no inventory; effective Level 100 preserves stored development; specialization grants only the rolled type's moves to qualifying pre-battle species and respects Move Embargo. Team Lock commits the effective set; payout expires access and correction restores it.

Evidence: `artifacts/v5-m915-http.log` — one combined HTTP scenario passes selected apply/undo/reapply, Team Lock, durable reads, payout and correction for all three sources. `artifacts/v5-m915-integration.log` — 130 adapter, selector and server-team checks pass. Relevant JavaScript syntax checks pass. Existing implementation retained without production edits. This closes server integration verification only; no new browser or import/export evidence is claimed. Preserve source player-flow evidence separately. Registry coverage observed at 121/148 includes concurrent work and is not acceptance evidence for those additional entries. Next review is the M10 structural adapters and their F5 prerequisite; full Game Master acceptance and natural generation remain gated.

## V5.2 M9.12–M9.14 server integration closure — December 4, 2026

Verified the existing workspace integrations together: Inheritance Exhibition, Half-Monotype, Type Clause; No Recovery, Priority Ban, Protect Embargo; No Held Items, Choice Embargo, Open Equipment. Retained their implementations without redundant rewrites. The HTTP scenarios exercise saved opening authority, legal versus rejected teams, exact Inheritance/borrowed-item limits, final Party rules, forbidden access, payout expiry and correction. Shared rule checks preserve exceptions such as drain moves and zero inherent priority.

Evidence: `artifacts/v5-m912-m914-http.log` — eight passing HTTP scenarios covering the nine sources; `artifacts/v5-m912-m914-integration.log` — 137 passing adapter, roster-feasibility, selector and server-team checks. Relevant syntax checks pass. No failures required production edits. Retain earlier browser evidence where already recorded; this checkpoint does not invent new browser coverage or declare unfinished source UI accepted.

The registry now covers 116/148 catalog entries. Next is M9.15 (Berry Season, Level Equalizer, Type Specialization), whose underlying consumers must be completed/verified before registering them. Other remaining groups are battle structure/information, Class identity, Victory Road entitlements and orchestration. Full Game Master acceptance remains pending, including its dedicated player flow.

## V5.2 M9.11 exhibition adapters — December 4, 2026

Bluntmons, Alphabet Cup and AAA Exhibition now resolve saved opening selections. Bluntmons uses the request-local roster feasibility provider, including pending rule overlays, and reuses the source's live activation check. Move and Ability access remain in existing team authority; no new grant or assignment system was added.

Evidence: `artifacts/v5-m911-integration.log` — 132 passing adapter/feasibility/selection/team checks. `artifacts/v5-m911-http.log` — named and non-Demo weighted-opening scenarios pass through actual Team Lock, exact AAA assignment, both Embargoes, hard-forbidden access, forged snapshot rejection, payout expiry and correction. New focused cases verify per-source authorization, reload/retry, legal-Party shortfall and source undo without changing Pokémon records. Syntax checks pass. Existing source browser evidence retained; no UI changed. All three server adapters are verified; full Game Master acceptance still depends on remaining sources and its own UI flow.

## V5.2 Type Lock storage and adapter closure — December 4, 2026

Type Lock now uses the live roster provider and saved opening activation. Its legal options retain their original order in an explicit versioned dictionary/mask representation. All 48,620 possible tuples round-trip exactly; worst-case option JSON falls from 4,229,997 to 194,749 bytes. Selected parameters remain readable nine-Type arrays. No odds, RNG draws, gameplay rules, history or undo records were removed. Old array-based pools remain readable, including an interrupted selection retried after reload.

Evidence: `artifacts/v5-type-lock-integration.log` — 163 passing storage, selection, opening, roster-feasibility, adapter and server-team checks. `artifacts/v5-type-lock-http.log` — both named and selected-opening M9.10 flows pass; the selected variant now uses non-Demo saved authority for all three Modifiers, including Type Lock, through Team Lock, payout and correction. Changed JS syntax passes. Original browser evidence retained; no UI changed. The prior Type Lock storage dependency is closed. Full Game Master choices/UI and remaining catalog sources still gate final acceptance.

## V5.2 M9.10 owner/slot permission adapters — December 4, 2026

Battle Ready Week and STABMons Exhibition now resolve saved opening selections. Focused cases verify owner authorization, one temporary grant, dependent source undo, locked-team rejection, exact Badge reduction, first-two-slot access, Move Embargo and unchanged stored Pokémon development.

Evidence: `artifacts/v5-m910-permissions.log` contains the passing adapter/team batch; `artifacts/v5-m910-permissions-http.log` passes named and selected-permission HTTP flows through Team Lock, payout and correction. The selected-permission scenario retains Demo for its separate named Type Lock setup; it does not certify Type Lock's opening adapter. The initial fixture inadvertently disabled that named setup, then was corrected without changing production gates. Syntax checks pass. Original M9.10 browser evidence retained; no UI changes.

Type Lock remains pending: its provider can produce tens of thousands of nine-type tuples, while the selection engine retains `attempt.pool` including all legal parameters. Do not register that full representation without a bounded compact-storage design preserving uniform choice, persisted RNG and replay. This is a concrete saved-history risk, not a new gameplay ruling or permission request. These two permission adapters are verified; full Game Master acceptance remains pending.

## V5.2 roster-feasibility integration closure — December 4, 2026

Type Diversity, Type Rivalry, Fresh Faces, Old Reliables and Roster Audit now have combined saved-opening verification. The live-state provider bridge and source adapters were already present in the workspace and were retained. New boundary coverage proves that selection does not persist full rosters, evaluates current ownership without mutation, distinguishes missing history/pending setup from impossible targets, and rejects stale Type Rivalry eligibility without redrawing its saved pair.

Evidence: `artifacts/v5-roster-feasibility.log` — 129 passing provider, adapter, selection and team-validation checks; `artifacts/v5-roster-feasibility-http.log` — nine named/weighted HTTP cases covering the five sources, exact historical Parties, final Party validation, payout and correction, shortfalls and saved Audit marks. New test syntax passes. Earlier browser evidence retained; no UI changed. This closes the five-source server adapter verification batch, not full Game Master certification. Pending setup deliberately blocks further feasibility assessment until resolved; full-catalog rollout still awaits remaining structural/permission, identity, Victory Road and orchestration sources.

## V5.2 larger roster/Party batch — December 4, 2026

Power Creep, Power Recession, Prospect Showcase and Restricted List now resolve saved opening selections. Compact eligibility checks reuse current acquisition provenance and legal opposing targets; activation independently rechecks live state. Restricted List reuses private owner ballots, simultaneous reveal, exact-instance restrictions, progression blocking and source correction. Power shifts retain mutual exclusion and existing Badge/Team Lock consumers. No separate status or ballot implementation was introduced.

Evidence: `artifacts/v5-roster-batch.log` — 136 passing adapter, selection and server-team checks; `artifacts/v5-roster-batch-http.log` — four new non-Demo HTTP scenarios, including both owners' Restricted List submissions, durable reload, unauthorized requests, retries and opening-source undo; `artifacts/v5-roster-batch-lifecycle.log` — nine existing M9.7/M9.9 HTTP/lifecycle checks pass through Team Lock, payout and correction. Changed-file syntax checks pass. Earlier controlled-QA/browser evidence remains retained; this is server integration acceptance for these four adapters, not full Game Master acceptance.

### Remaining adapter inventory and larger-batch cadence

At this checkpoint, 93/148 catalog entries have registered providers. Registration is not runtime certification. The 55 unregistered entries are grouped below; do not treat them as legally ineligible or silently generate from a reduced pool.

- Roster feasibility (5): Type Diversity, Type Rivalry, Fresh Faces, Old Reliables, Roster Audit. Require compact authoritative feasibility inputs, saved targets/history, live revalidation and source correction; do not guess from roster counts.
- Remaining M9 permissions/formats (18): Type Lock through Type Specialization, excluding already registered entries. Check underlying source readiness first; batch compatible team-access rules separately from owner choices and random parameters.
- M10 battle structure/information (14): separate private delivery and owner-choice flows from deterministic team structure, retaining source-specific Team Lock and payout evidence.
- M12 identity (4), M13 Victory Road (8): reuse their lifecycle/entitlement contracts; keep general Class implementation separate.
- Orchestration/execution (6): four M14 entries, Torment, and League Stimulus. League Stimulus already has F1 authority and requires reconciliation, not duplicate implementation.

Next priority is the roster-feasibility family, with a bounded eligibility design before registration. Finish related adapters plus their real commands/HTTP in one batch where practical; avoid stopping after each registration. Full catalog eligibility, Game Master opening choices and browser flow remain final acceptance obligations.

## V5.2 Open Format adapter — December 4, 2026

Open Format now uses the saved opening permission bridge. A selected-source scenario enters Frontier, purchases and resolves a normally unavailable Huge Power grant, reloads it and corrects the Modifier. Correction closes expanded acquisition access without deleting or disabling the permanent grant. Wonder Guard remains excluded. No new grant representation or lifecycle was introduced.

Evidence: `artifacts/v5-m9-open-format.log` — 124 passing adapter, Frontier and server-team checks. Initial focused fixture omitted the purchase command's required category string; corrected the request and passed. Syntax checks pass. Retain prior M9.8 HTTP coexistence/lifecycle and browser evidence; no UI changed. This accepts the Open Format server adapter, not full Game Master production. Remaining roster-feasibility and structural adapters still require their own bounded integration.

## V5.2 M9.8 Embargo adapters — December 4, 2026

Move Embargo and Ability Embargo now resolve saved opening selections through the existing permission authority. New scenarios verify independent injected-trait suppression, retained natural access and unchanged stored development, plus unauthorized rejection, reload/retry and source undo restoring access.

Evidence: `artifacts/v5-m9-embargo-adapters.log` — 108 passing adapter/server-team checks; `artifacts/v5-m9-embargo-http.log` — the M9.8 HTTP coexistence/permanent-grant lifecycle scenario passes. Syntax checks pass. Original M9.8 browser evidence retained; no UI changed. These two server adapters are verified. Open Format's permanent-grant dependencies and Type Rivalry's roster-feasibility integration remain separate work; full Game Master acceptance is pending.

## V5.2 M9.4 Tera adapter closure — December 4, 2026

Tera Festival and Tera Embargo now resolve saved opening selections through existing permission authority. New checks exercise actual Tera access, mutual exclusion, unauthorized activation, reload/retry and correction. The concurrently present Weather License parameter adapter is preserved, not rebuilt.

Evidence: `artifacts/v5-m9-tera.log` — 106 passing adapter/server-team checks, including saved Weather License rolls; `artifacts/v5-m9-tera-http.log` — both M9.4 Team Lock/payout-undo HTTP scenarios pass. Syntax checks pass. Existing M9.4 browser evidence retained; no new UI or full Game Master certification is claimed. This closes the bounded Tera server adapters. Remaining catalog adapters still gate full opening rollout.

## V5.2 M9.3 division adapters — December 4, 2026

Restricted Division, Tier Showcase and Natural League now resolve saved opening selections through the existing Party-rule bridge. These rules use current personal Natural Tier; they do not generate a random tier parameter. Existing Fast Track and Badge-limit validation remains unchanged.

Evidence: `artifacts/v5-m9-division.log` — 100 passing adapter/server-team checks, including all three saved sources, actual validation before/after activation, reload/retry and undo. Existing personal Fast Track and waived/Badge-boosted slot cases pass in the team suite. Syntax checks pass. This verifies the server adapter checkpoint only; no new browser certification or full Game Master acceptance is claimed. Next bounded candidate: M9.4 Tera rules and Weather License, with Weather's saved parameter handled explicitly.

## V5.2 M9.2 Party clause adapters — December 4, 2026

Ability Clause, No Setup and Tier Diversity now connect saved opening selections to existing server team validation. No new team-rule implementation or player UI was introduced. Host authority, selected identity, catalog Gym bounds, persisted activation, receipt retries and correction reuse the established Party clause bridge.

Evidence: `artifacts/v5-m9-party-clauses.log` — 92 passing adapter and server-team-rule checks. New tests exercise real team validation before activation, after reload and after undo for each source, plus unauthorized activation and saved-selection replay guarantees. The initial Tier Diversity fixture used Gym 2; corrected to its legal Gym 3 without changing eligibility. Syntax checks pass. This verifies the server adapters only; it is not new browser evidence or full Game Master acceptance. Remaining parameterized M9 division rules are the next bounded candidate.

## V5.2 Type Injection adapter — December 4, 2026

Type Injection now resolves saved opening selections, requiring initialized Route populations. Existing Action-turn owner choices and private delivery remain source-owned. Source undo now rejects active personal Injection choices; source reapplication retains `injectionReplay`, preventing correction from silently replacing the saved four-resident pool. Encounter dependencies still block choice undo.

Evidence: `artifacts/v5-m7-injection.log` — 125 passing adapter and Route command checks. New selected-source scenario covers owner authority, private projection, reload/retry, dependent encounter rejection and choice/source undo followed by exact result replay. The initial fixture lacked Action turn order; adding ordinary turn setup fixed it without weakening timing checks. Syntax checks pass. M7.3 production browser evidence retained; no UI changed. This closes the Type Injection server adapter checkpoint, not full Game Master acceptance. Remaining catalog adapters require inventory against the current registry before choosing the next bounded family.

## V5.2 M7.4 population adapters — December 4, 2026

New Arrivals and Cross-Regional Migration now resolve saved opening selections through the existing population resolver. Compact setup flags distinguish missing/incomplete populations and pending encounters from legal readiness, without exposing residents. Activation still checks live Route encounters. Existing source identity, seed retention, visitor privacy, discovery dependencies and payout behavior remain unchanged.

Evidence: `artifacts/v5-m7-population-adapters.log` — 59 passing adapter checks; `artifacts/v5-m7-population-http.log` — the passing M7.4 HTTP Route Actions/payout scenario. New cases verify unauthorized rejection, stale pending encounters, permanent versus temporary populations, reload/retry, dependent undo and exact replay. Syntax checks pass. Original M7.4 browser evidence retained; no UI changes. These two adapters are accepted at the server integration boundary, not full Game Master production. Next bounded source: Type Injection's owner-choice integration.

## V5.2 M7.1/M7.2 acquisition adapters — December 4, 2026

Migration Shift and Loaner Program now resolve saved opening selections through their existing source authority. Compact opening context reports Migration availability without exposing residents, and Loaner's natural-tier candidate count without generating offers. Missing/incomplete Route setup and outstanding encounters remain unsupported, distinct from no hidden permanent residents. Activation independently uses live populations and authoritative offers.

Evidence: `artifacts/v5-m7-acquisition-adapters.log` — 57 passing adapter checks; `artifacts/v5-m7-acquisition-http.log` — 5 passing focused HTTP/payment checks. New cases cover selected identity, unauthorized use, saved migration replay, discovery-dependent undo, Loaner owner choices, reload/retry and retained offers after correction. Combined verification exposed incomplete Route metadata in neighboring fixtures; availability now returns unsupported rather than throwing, and the rerun passes. Syntax checks pass. Existing M7.1/M7.2 browser evidence retained; no UI changed. These server adapters are verified; full Game Master UI/catalog acceptance remains pending. Remaining M7 sources, including Type Injection and Route population additions, are separate adapter checkpoints.

## V5.2 M7 roster-market adapters — December 4, 2026

Buyback Program and Trading Season now resolve persisted opening selections through their existing facility authority. Both preserve source identity and normal Gym eligibility; only the host can activate or correct them. Outstanding source-tagged roster payouts block selected-source undo until the underlying release/trade is reversed. Existing eligibility, payout, once-per-Gym limits and transaction inverses remain source-owned.

Evidence: `artifacts/v5-m7-roster-market.log`, 77 passing adapter/roster/transaction checks. New selected-source cases exercise actual Buyback releases and accepted trades, payout provenance, unauthorized activation, retry/reload, dependent undo, restored ownership/cash and source reapplication. Syntax checks pass. Retain M7.3's original production browser evidence; no UI changed. This accepts these two server adapters, not all M7 or Game Master production. Migration Shift, Loaner Program and remaining Route adapters still need separate selection integration.

## V5.2 M6 Action-benefit adapter verification — December 4, 2026

Extended Hours, Public Transit, Route Rush and Free Exploration saved-selection adapters pass focused benefit, per-Trainer usage, retry/reload and dependency-aware correction checks. A production-command Free Exploration purchase retains the selected source, rejects premature source undo, and permits source correction after purchase undo. Existing implementation was retained; this checkpoint adds integration evidence, not new gameplay rules.

Evidence: `artifacts/v5-m6-benefits-focused.log` (5 passing checks) and `artifacts/v5-m6-route-integration.log` (63 passing Route command/HTTP checks). Adapter/resolver/test syntax checks pass. Retain the separate 119-check closure/pricing evidence and original M6 browser evidence. This accepts the bounded Action-benefit adapter verification only; Game Master choices, full-catalog opening rollout and production acceptance remain pending. Next: assess the remaining M7 selection adapters against their existing source contracts.

## V5.2 facility M5.5 adapters — December 4, 2026

Research Breakthrough, Intensive Training and Dark Moon now register saved-opening adapters. Existing Frontier rare-offer logic, Day Care/Group Training grants and Graveyard Rite quality remain source-owned and unchanged. The bridge preserves exact instance provenance, requires legal opening/Gym conditions, rechecks facility closure, and supports retry/reload and selected-source correction.

Evidence: `artifacts/v5-facility-55.log` — 68 passing adapter, Frontier and Graveyard checks, including the accepted M5.5 consumer paths and new saved-selection cases. No UI changes; earlier browser/HTTP bridge evidence remains retained. Other concurrently added adapters are preserved. Game Master full production acceptance and natural-generation certification remain pending. Next bounded family: M6 Action rules, with parameter generation and closure conflicts handled explicitly.

## V5.2 facility adapters M5.3/M5.4 — December 3, 2026

Casino Night, High Stakes, Loyalty Program, City Pass, Rescue Week and Seller's Market now use saved opening selection authority. The facility adapter maps Game Corner closure eligibility correctly. Selected-source correction rejects outstanding tagged payments and Casino Night visits; Seller's Market retains its original inventory baseline through undo/reapply. Existing costs, allowances, payout multipliers, restoration and sale mechanics are unchanged.

Evidence: `artifacts/v5-facility-53-54.log` — 65 passing selected-adapter, original facility, Game Corner, Center and Department Store checks. New cases cover all six saved sources, reload/retry, dependent correction and Seller's Market baseline replay. Earlier HTTP bridge/browser evidence remains retained; this checkpoint adds no UI and does not certify the full Game Master flow. Registry: 30 providers. Next: M5.5 facility adapters, then the separate Action-rule families. Natural generation remains gated.

## V5.2 facility adapters M5.1/M5.2 — December 3, 2026

Move Research Grant, Ability Research Grant, Frontier VIP, Department Store VIP, Center Subsidy and Ranger Mobilization now resolve saved opening selections through the existing facility command. Selection receives compact current-Gym facility context and excludes closed locations; activation independently rechecks closures and hard conflicts. Existing service limits, offers, credits and prices are unchanged. Source identity, retry, current opening authority and pending-state restoration on undo follow the resource adapter contract.

Evidence: `artifacts/v5-facility-adapter.log`, 36 passing adapter, original facility consumer and production HTTP checks. Covers all six selections, non-Demo resolution, unauthorized requests, saved reload/retry/undo, closure eligibility and stale-closure rejection. No UI changes; retain earlier accepted facility browser evidence. Twenty-four providers are registered. Full Game Master setup/UI and natural generation remain pending. Next: facility M5.3/M5.4, with source-specific parameters and dependency checks rather than blanket registration of the entire facility service.

## V5.2 economy adapter checkpoint — December 3, 2026

Prize Money, Hazard Pay, Cost of Living, Sale Week, Knockout Bonus, Curse Bounty and Curse Insurance now register selection providers and activate through their existing economy authority. Exact selected identity/source and activation order are preserved in public and private instances. Host-only current-opening resolution, version/receipt checks and non-Demo source validation remain enforced. Selected-source undo rejects outstanding recorded payments and restores the pending selection. Normal pricing, load/payout, Curse awards and expiry consumers are retained.

Verification: `artifacts/v5-economy-adapter.log` retains 12 passing original economy/HTTP checks and the initial adapter run; three new test expectations were corrected (price breakdown `.finalPrice`, and catalog coverage rather than an arbitrary unsupported-count threshold). `artifacts/v5-economy-adapter-focused.log` then passes all 16 adapter cases. HTTP evidence covers unauthorized rejection, non-Demo selected activation, persisted payout source identity, retry and reversal. Eighteen providers are registered; full-catalog generation and Game Master production acceptance remain pending. Existing browser evidence is preserved because no UI behavior was changed here.

Next bounded work: accepted facility Modifiers, starting with M5.1/M5.2. Do not enable a reduced Game Master pool or treat adapter acceptance as whole-reward acceptance.

## V5.2 development adapter checkpoint — December 3, 2026

TM Giveaway, Badge Grant, Item Rental and Move Tutor Day now register selection providers and resolve saved opening instances through the existing development command. The bridge validates source identity, Gym, opening stage, parameters and host authority. Rental/Tutor choices remain owner-authorized and can use their existing HTTP command without Demo Mode when backed by the saved selection. Existing Team Lock checks and reward legality remain intact. Selected TM draws and rental pools survive source undo/reapply without fresh RNG.

Evidence: `artifacts/v5-development-adapter-final.log` contains 66 passing adapter, original development/resource and Gym-payment checks; its one failure was the new HTTP fixture placing Badge Grant in Gym 1 before its legal Gym. Corrected to Gym 2; the targeted production HTTP scenario passes in `artifacts/v5-development-http-final.log`. Coverage includes all four saved-selection activations, owner choice, reload, rental/Badge expiry and correction, grant undo and retained replay. The earlier resource bridge evidence is preserved. Eleven selection providers are now registered; remaining catalogue entries stay explicitly unsupported.

This is server-adapter acceptance only. The existing Demo choice UI has not been promoted to a complete natural-opening/Game Master UI. Game Master production acceptance, normal generation and full Chaos certification remain pending. Next bounded source family: accepted economy Modifiers M4.1/M4.2, followed by the remaining families in the Modifier plan.

## V5.2 resource adapter checkpoint — December 3, 2026

Encounter Grant, Reroll Grant and Token Drop now have shared selection providers and a saved-selection activation bridge. `opening-modifier-adapters.js` registers these alongside the four existing Event-related providers; unimplemented catalogue entries remain unsupported, never excluded as a shortcut. The generation command uses this registry and server-derived Trainer context by default.

The existing opening HTTP endpoint accepts host resolve/undo commands for an exact pending selected instance in the current Gym. The bridge reuses the existing resource command, bypassing its Demo-only gate solely for a validated server-owned selection. Source identity, current opening stage, phase, version, request receipt and legal empty parameters are checked. Undo restores the pending selection; Token Drop reapplies retained per-Trainer results. No new general Modifier engine or browser layout was introduced.

Evidence: `artifacts/v5-resource-adapter-integration.log` — 31 passing adapter, production HTTP, original resource, selection and Game Master checks. Includes non-Demo HTTP resolution, unauthorized/forged rejection, durable reload/retry, causal undo, retained RNG, and unchanged unsupported-pool blocking. Existing M3.1 browser evidence remains retained; Game Master UI/browser certification is still pending. No natural generation enabled. This closes only the three-resource adapter checkpoint; the seven registered providers do not constitute a complete 148-entry selection integration.

Next bounded adapter work: remaining M3 resource/development sources (TM Giveaway, Badge Grant, Item Rental, Move Tutor Day), reusing their accepted resolvers. Keep Game Master production acceptance and full Chaos certification pending until the full required selection and Event integrations are verified.

## Current work — Game Master (V5), December 3, 2026

Canonical Chaos page rechecked December 3: choose one eligible Event and enable zero to five randomly presented eligible Modifiers at next-Gym opening; gain +1 Action and temporary City access for the next three Gyms. The old catalog description (three of ten Modifiers) is superseded. Full Chaos certification must wait for this outcome; no partial wheel is enabled.

| Checkpoint | Completion boundary | Current status |
|---|---|---|
| V5.1 | Authoritative award, saved next-Gym obligation, timing/provenance, retry/reload, snapshot rejection and guarded correction. | Foundation verified, 38 source/neighbor checks in `artifacts/v5-1-integration.log`. |
| V5.2 | Owner-controlled opening Event selection and persisted five-Modifier offers, legal subset, ordinary selection bypass, setup correction and Live Referee UI. | Pending selection-adapter integration; unique setup reservation is implemented. |
| V5.3 | Wire three-Gym Action and City benefits, actual Series transition/use limits, production browser flow and final source acceptance. | Pending. Stored coverage is not proof of consumer integration. |
| Chaos combined | All nine outcomes enabled/classified; normal weighted spins, Reroll responses, saved results and actual browser certification. | Pending V5 acceptance. |

V5.1 uses the existing reward claim/receipt/undo path and a narrow lingering-status record; no full-state snapshot is added. Normal opening refuses to bypass a pending obligation. Natural Game Master generation remains disabled. Resolved December 3: only one accepted Game Master per upcoming Gym. Server eligibility excludes a reserved result; acceptance and claim revalidate against competing awards. Unaccepted discarded landings do not reserve setup. Accepted collection undo retains the reservation. Later Gyms are independent, including Series boundaries.

Reservation evidence: eight focused checks in artifacts/v5-1-reservation.log and 32 affected reward/post-roll checks in artifacts/v5-1-reservation-integration.log pass. No production UI/browser acceptance is claimed for Game Master yet. Earlier reward evidence remains retained, and unrelated Class work is unchanged.

V5.2 dependency review: the existing combined-opening selector supplies only the four opening-event-modifiers providers. At Gym 5 its 148-entry catalogue reports four eligible and 144 unsupported adapters; this is an adapter coverage count, not a claim that 144 gameplay mechanics are absent. Natural opening remains controlled-QA-only. EVENT_IMPLEMENTATION_PLAN.md still leaves Promotion, Class Shuffle and Perk Shuffle procedures plus natural rollout unfinished. Complete the relevant shared eligibility/activation adapters and Event procedures in their owning checkpoints before full Game Master setup acceptance. Do not silently exclude unimplemented legal outcomes, enable a partial wheel, or rebuild those systems inside this reward.

## V4-chaos.8 — accepted December 2, 2026

Three production choice cards select Level, Certification or Customization Reset. Server commitments bind that category to rival recipients; the roller, temporary effects, Curses and unrelated development remain unchanged. Personal Immunity excludes its Trainer. Teleport preserves the category and applies it to current ownership on return, without reopening responses. Exact Substitute and Guardian Angel protections, Ceasefire and shared move-grant narrowing reuse existing contracts. Undo restores only affected development and protection records.

Evidence: `artifacts/v4-chaos8-focused.log` (8 passing source checks); `artifacts/v4-chaos8-integration.log` (31 neighboring checks passed, plus the original six source checks; one added Guardian fixture initially used its award Gym instead of an active covered Gym and is corrected in the focused run). `artifacts/v4-chaos8-browser.log` passes actual category selection, HTTP claim, Live Referee passes/automatic resolution, backend reload and host step undo. Screenshot `artifacts/v4-chaos8-choice.png` reviewed. The browser fixture now awaits authoritative reload before undo and uses step undo rather than whole Token-use undo. Changed JavaScript syntax checks pass.

Earlier accepted Migration and Gate evidence remains intact. Stop before combined Chaos certification and the separately scoped Game Master milestone. No runtime saves modified.

Implementation status only; [RULEBOOK.md](RULEBOOK.md) governs gameplay. [Canonical Chaos Gate](https://www.notion.so/3cfee8471dea8187b1a2ec5921088a83) fetched December 1, 2026. Its Pandaemonium exactly-eleven wording is superseded by the explicit user rulings and accepted ballot implementation. Risk Gate combined certification remains accepted.

| Checkpoint | Scope | Acceptance boundary |
|---|---|---|
| V4-chaos.1 | Pandaemonium | Existing Roster/Chaos source acceptance retained; no repeated implementation. |
| V4-chaos.2 | New World Order | Authoritative 20% cash transfers, personal protections/responses, decided Teleport policy, income modifiers, exact retry/reload/undo and production browser flow. Accepted. |
| V4-chaos.3 | Roster Roulette | Reuse accepted Roster resolution; verify Chaos source binding and actual player flow without reopening redistribution rules. |
| V4-chaos.4 | Class Shuffle | Accepted: simultaneous assignment, protections, whole-shuffle Teleport, optional swap and existing acquisition authority. |
| V4-chaos.5 | Black Market Crash | Accepted: voluntary private contributions, exact Token conservation, roller choice, random remainder, guaranteed Ditto, production flow and correction. |
| V4-chaos.6 | Perk Shuffle | Accepted: active non-consumables become any eligible same-tier Perks; two saved roller loadouts, no result Rerolls, protections, production UI and undo. |
| V4-chaos.7 | Migration | Accepted: nine-Route regeneration, one free normal encounter, production UI/Reroll, persistence and source correction. |
| V4-chaos.8 | The Great Reset | Three distinct permanent-development categories, protection/response scope, temporary effects preserved, exact correction. |
| V5 | Game Master | Existing separate opening/Event/Modifier integration milestone; do not expand one Chaos reward into full Event migration. |
| Combined | Gate/slice spin and Reroll | All source outcomes implemented/classified, locked placement weights, paid responses, persisted results and production certification. |

## V4-chaos.7 — accepted December 2, 2026

Approved scope: regenerate all nine Routes with normal Regional Variance; reset current discoveries while retaining historical encounters/acquisitions; select one ordinarily accessible Route for one normal random encounter, with no Action spent. The Extra Encounter Token's Gym-number limit does not apply.

Production commands bind the accepted reward, recipient, Series/Gym, exact operation and opportunity. Other Route actions remain Action-bound. The encounter uses existing Ball preparation/recovery, active-roster exclusion, normal Reroll responses, exact Legacy retrieval and acquisition. Applicable Rich Kid/Bug Catcher encounter choices reuse their providers; unrelated Action-Phase-only Token permissions remain unchanged. The compact reward card reuses the Route reveal and controls. Shopping cannot bypass unfinished Migration.

Correction reverses dependent acquisition, Reroll and Ball operations before population replacement. It restores prior populations/knowledge, retains existing history, rejects later Route changes and preserves the saved generation seed. Route Reroll dependency comparison now ignores monotonic counters, derived context and already-undone Pokémon log entries; it still checks actual gameplay state. Acquiring Migration's rerolled result closes its post-roll window atomically, and acquisition undo restores that window. Referee undo retains monotonic Route counters.

Verification: 106 focused/neighboring checks in artifacts/v4-chaos7-integration.log; 47 Route/Referee undo checks in artifacts/v4-chaos7-undo.log. Production browser scenario exercises actual HTTP/UI regeneration, Route choice, draw, Live Referee Reroll, acquisition, final confirmation, reload, and dependent/source correction: artifacts/v4-chaos7-browser-final.log. Screenshot: artifacts/v4-chaos7-encounter.png. Additional focused checks cover forged source/owner, inaccessible selection, no Action charge, duplicate retries, Ball customization, Legacy identity/development and Class encounter choices. Earlier population and Gate evidence remains valid.

Browser verification fixed missing static routing, reward-card refresh after Route commands, post-roll completion and dependency-aware undo. Fixture-only issues (initial test registration order, completion wait and undo selector/Class provenance) were corrected. No outstanding checkpoint failure or gameplay ruling. No runtime saves modified. Stop here; V4-chaos.8 remains unstarted and unfinished Chaos outcomes still gate whole-Gate generation.

## V4-chaos.6 — accepted December 1, 2026

Canonical Chaos text rechecked: replace every Trainer's active non-consumable Perks with eligible same-tier Perks; preserve Silver/Gold/Crystal counts; roller receives two complete replacement loadouts and chooses one. Production source enabled; unfinished Chaos slices still gate normal whole-Gate generation.

Reuse `perk-acquisition.loadout` and `replaceLoadout` for ownership, temporary lifetime/slot metadata, canonical generation, pending-offer reconciliation and saved replay. The existing operation replaces all Perks or one exact Perk, so this source needs a bounded non-consumable selection policy rather than sequential single replacements. Reuse hostile reward recipient protections and private result storage. Do not migrate general Perk abilities.

User approved any eligible same-tier replacement, including consumables, and final results with no Reroll window. Participating non-consumable slots are released together before generation; existing consumables remain owned and untouched. Rivals receive saved replacements; roller selects one of two persisted alternatives. Temporary expiry/slot metadata remains, and replacement consumables receive their normal uses. Personal Immunity, Witness and Guardian protections are honored; Teleport delays only the responding Trainer's portion and returns without new responses.

Evidence: artifacts/v4-chaos6-integration.log — 25 passing affected engine, source, Class Shuffle and Black Market checks. artifacts/v4-chaos6-browser-final.log — production confirmation, responses, second-loadout selection, exact selected names, reload and host undo passed. artifacts/v4-chaos6-loadouts.png visually reviewed after fixing horizontal list layout and adding Perk descriptions; confirmation buttons remain fixed. Syntax and documentation audits pass.

Browser testing found and fixed missing HTTP command routing. An earlier fixture selector syntax error was corrected. One separate initial-save run failed with a null phaseState error before entering this mechanic; subsequent unchanged fixture saves passed, and no unrelated save implementation was changed here. Preserve earlier accepted evidence. Stop at acceptance before V4-chaos.7 Migration.

Acceptance: authoritative participant/Perk filtering, same-tier counts, two persisted roller alternatives, legal owner selection, recipient-scoped responses/protections and delayed handling, unchanged consumables and existing temporary expiry, retry/reload/undo, compact production UI and browser verification. Earlier passing evidence remains intact. Scope stops before Migration.

## V4-chaos.2 — source review, December 1

Notion specifies taking 20% of every other Trainer's current cash and transferring it to the roller. Existing hostile Victory Road handling provides personal Immunity and target-specific delayed portions; existing Witness Protection/Safeguard/Guardian boundaries must apply according to their normal resource rules. `cash-income.js` supplies any Advance Payment reduction on the recipient's credit, while the outgoing theft remains its gross amount. Use existing source receipts and Referee correction, not full-state copies or a new cash system.

Two decisions requested before implementation: round each percentage theft down to $5 and take nothing from nonpositive balances; for Teleport, preserve and cap the original amount versus recalculate on return versus unavailable timing. These details are not established by the one-sentence canonical source. No transfer implementation or acceptance claimed while they are pending.

Planned UI: compact reward summary with rival names and calculated amounts, protection outcomes in the existing response flow, and a persistent confirmation button. Internal IDs remain hidden. Focused verification must cover multiple rivals, protected portions, zero/debt balances, rounding, Advance Payment, normal response resolution, the approved delayed policy, authorization, reload/retry and exact undo; then one actual production browser flow.

Identity's additional-Class-ability dependency remains explicitly separate. Earlier accepted Risk, Roster, Pandaemonium and Token evidence is preserved; no unchanged tests were rerun for this source review.

## V4-chaos.2 — accepted December 1, 2026

The approved rounding and Teleport rulings supersede the pending source review above. Implemented server-calculated cash commitments and transfers through the existing hostile Trainer adapter. Personal Immunity excludes only the responding rival. Witness/Safeguard take priority over Guardian Angel. Advance Payment reduces incoming cash once, retaining gross outgoing theft. Delayed portions preserve their original amount, cap at available cash, and return without responses. Exact source undo restores balances, ledger and protection state; generic saves cannot rewrite source cash or affected balances.

UI: compact Trainer/amount summary, existing themed card and fixed confirmation; internal IDs hidden. Screenshot `artifacts/v4-chaos2-confirm.png` visually reviewed. No runtime saves edited.

Evidence:
- `artifacts/v4-chaos2-integration.log`: 26/26 source and affected Incinerate/Asset Seizure/Total Embargo checks. Authorization, forged amount/save rejection, responses, protection priority, income reduction, rounding/debt, reload/retries and undo.
- `artifacts/v4-chaos2-delayed.log`: 1/1 additional check: later wealth cannot increase delayed theft; exact return undo restores balances and pending return.
- `artifacts/v4-chaos2-browser.log`: 1/1 production spin acceptance, confirmation, Live Referee resolution, reload and host HTTP undo. Balances verified; no new console errors.
- Changed JavaScript syntax checks passed; earlier accepted evidence retained.

Initial checks exposed a missing cash snapshot guard and UI insertion error, both fixed. A protection fixture incorrectly changed the reward Gym; corrected to an earlier protection award without changing the commitment. No failed case excluded. No unresolved observed failures or rulings.

Acceptance covers this saved reward, not unfinished Chaos random generation. Stop here. Next: V4-chaos.3 Roster Roulette's Chaos binding, reusing its accepted implementation. Class dependencies and Game Master remain separate.

## V4-chaos.3 — accepted December 1, 2026

Roster Roulette now accepts its canonical Chaos binding as well as Roster Gate. The existing completed-Battle source, protection/owner choices, persisted groups, contribution-based extras, atomic transfers and correction are unchanged. Registered Chaos live eligibility without enabling the unfinished whole Gate.

Verification:
- `artifacts/v4-chaos3-integration.log`: 15/15 focused Roster Roulette checks. New fourth/fifth-place Chaos production cases verify protected quotas, exact identities/counts, serialized choices, receipt retries and undo; a Chaos Teleport case verifies whole-exchange delay and no new response window on return. Existing Roster checks remain passing after widening the source allowlist.
- `artifacts/v4-chaos3-browser-final.log`: 1/1 actual Chaos saved-spin acceptance, protected redistribution, group choice, reload before/after choice and HTTP host undo. No new browser errors. Existing shared UI reused without layout changes.
- Changed JavaScript syntax checks passed. Earlier Roster/Pandaemonium/Risk evidence retained.

A transient file lock interrupted the first edit attempt. The resumed targeted edit completed; an initial browser invocation without the newly added scenario was stopped and is not acceptance evidence. The subsequent named scenario passed. No unresolved observed gameplay failures or rulings.

Stopped at acceptance. Next inventory checkpoint is V4-chaos.4 Class Shuffle, which must preserve the existing Class acquisition boundary rather than absorb a general Class migration. Normal Chaos random generation remains gated by unfinished slices.

## V4-chaos.4 / V4-identity.8 — Class Shuffle source review

Reviewed canonical Identity and Chaos definitions December 1, 2026. Both require simultaneous unique permanent Classes, release participating outgoing Classes into the eligible pool, exclude each recipient's own previous Class, and start fresh Class lifetimes. Chaos alone adds an optional roller swap that cannot return either affected Trainer to their old Class. Existing Class on-obtain behavior belongs to `class-change.finalize`, not the reward.

Bounded execution:
1. Persist one server-owned simultaneous allocation after applicable responses. Verify uniqueness, previous-Class exclusion, protected/locked occupancy and stable reload/retry.
2. Present the allocation and Chaos-only legal swap through shared compact Trainer cards with persistent confirmation. Apply the locked assignment atomically, hand supported acquisition choices to their owners through existing Class sessions, and retain source-bound correction.
3. Verify both source bindings, protection/delay policy, acquisition handoff, forged assignments, source undo and actual browser flow. Preserve prior Class acquisition evidence; do not migrate additional abilities or rewards here.

Pending user decisions: protected/locked Trainers sitting out with their Classes still occupied; whether Teleport delays the entire shuffle; whether revealed Class results allow individual paid Rerolls or only Chaos's optional swap. No production eligibility enabled or gameplay implementation accepted while these boundaries are unsettled.

Reuse findings: `rebrand-acquisition.eligible` excludes all occupied Classes and is therefore not directly suitable for simultaneous release. Reuse its canonical catalog with an explicitly simultaneous pool. `class-change.finalize` owns fresh identity, Cold Wave cleanup, supported on-obtain initialization and source provenance. Current Promotion demonstrates acquisition continuations and resource correction; do not create independent Class grant logic inside Shuffle.

## Class Shuffle A — assignment contract complete; production acceptance pending

User settled all three response decisions: protected/locked Trainers sit out with Classes occupied; Teleport delays the whole shuffle; revealed results are final except Chaos's legal optional swap. No pending ruling remains.

Split this larger source into A (simultaneous allocation) and B (production response/choice/acquisition/undo and browser acceptance). A is implemented in `class-shuffle-assignment.js`: shared canonical catalog; participant Classes released together; nonparticipant Classes remain occupied; no own previous Class; unique randomized assignment; immutable saved allocation; stale Class identity checks; Chaos-only swaps excluding either player's old Class. A protected/nonparticipating roller has no allocation to swap. Empty participation is a no-op. No existing Class change or reward generation path is enabled by A.

`artifacts/v4-chaos4-assignment.log`: 5/5 focused tests cover both Gate contracts, released versus retained occupancy, legal/illegal swaps, saved-result reload, locks, stale instances, forged assignments and invalid RNG. Input state remains unchanged. Syntax and documentation checks pass. Earlier source and Gate evidence retained; no unchanged production tests rerun.

Next B must select participants after protections, persist this plan inside the original response chain, delay the whole exchange when Teleported, provide visible confirmation/swap controls, atomically finalize through the existing Class system, route supported owner acquisition choices, and verify source correction plus both production paths. Do not mark V4-chaos.4 or V4-identity.8 accepted based on allocation tests. Normal Chaos/Identity generation remains gated. No general Class ability migration is included.

## Class Shuffle B — production accepted, December 1, 2026

V4-chaos.4 and V4-identity.8 are accepted. Both sources persist simultaneous unique assignments excluding each participant's previous Class. Locked/protected Trainers retain their occupied Classes. Immunity, Witness Protection and Guardian Angel respect recipient scope; Teleport delays the entire shuffle and returns without new responses. Only Chaos permits a legal roller swap. No individual result Rerolls.

All Class replacements precede existing Class-owned on-obtain processing. Choices belong to the new owners. Untouched pending acquisition allows source undo; completed child choices must be reversed first. Browser verification exposed the pending-acquisition undo guard; its narrow correction is verified. Existing save guards protect assigned Classes and instances.

Evidence: retained assignment five checks; artifacts/v4-chaos4-integration.log 56/56 affected integration checks; artifacts/v4-chaos4-browser.log 2/2 actual Chaos/Identity confirmation, reload and host-undo scenarios; artifacts/v4-chaos4-final-authority.log 9/9 source checks, including Guardian consumption and forged Class save rejection. The last focused rerun adds authority coverage. Initial confirmation screenshot reviewed at artifacts/v4-chaos4-confirm.png. Changed JavaScript syntax checks and documentation audit pass.

Earlier evidence is preserved. No general Class ability migration. Normal Chaos/Identity generation remains gated by unfinished rewards. Stop at paired acceptance; next is V4-chaos.5 Black Market Crash.
## Black Market Crash — accepted December 1, 2026

Canonical Chaos page rechecked December 1, 2026: each Trainer contributes up to three owned Tokens; each receives the same count back; roller chooses first, remaining assignments are random; roller additionally gains one Ditto Token. Production source now enabled; full Chaos Gate generation remains gated by other unfinished slices.

- A: private owner contribution commands, immutable submissions, exact inventory validation, persisted progress and seat-specific delivery. Reuse Pandaemonium's private-session/progress pattern, not its Ban rules.
- B: saved roller choice and random remainder, atomic exact-record transfer, canonical Ditto grant, retries and dependency-aware undo; shared compact Live Referee UI and real production browser verification.
- Acceptance requires both, with authorization/privacy, conservation, zero/short contributions, reload/retry and correction evidence. Preserve existing Class Shuffle and earlier Gate evidence.

User approved voluntary zero-to-three contributions, no hostile responses or protection consumption, own Tokens returning, and guaranteed bonus Ditto even for an empty pool. Both A and B are complete. Submitted inventory records remain private until the roller's pool choice; receipts and rollback data are excluded from general delivery. Exact Token state travels unchanged. Reserved/consumed records reject. Final confirmation revalidates ownership and source records; stale contributions can be corrected in reverse order. Host undo restores the exchange only when affected inventories remain unchanged; later inventory changes must be reversed first. Retrying a correction/reconfirmation preserves the saved random allocation for the same pool and selection.

Evidence: artifacts/v4-chaos5-integration.log (17 passing affected source/HTTP/neighbor checks); artifacts/v4-chaos5-final.log (7 focused and HTTP checks, including final auto-resolution guard); artifacts/v4-chaos5-browser-final.log (one production browser scenario: all seats contribute, pool choice, reload and host undo). Screenshot artifacts/v4-chaos5-choice.png reviewed; fixed confirmation controls and hidden record IDs retained. Syntax and documentation checks pass. Earlier Class Shuffle, Token and Gate evidence preserved. No runtime saves modified.

Stopped at acceptance. Next: V4-chaos.6 Perk Shuffle.

