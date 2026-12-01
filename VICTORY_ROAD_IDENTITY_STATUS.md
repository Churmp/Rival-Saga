# Identity Gate — bounded implementation

Implementation status only; [RULEBOOK.md](RULEBOOK.md) governs gameplay. Canonical [Identity Gate](https://www.notion.so/3cfee8471dea8141887efe153622dbce) reviewed November 28, 2026. Preserve all accepted earlier Gate evidence. Checkpoint numbers retain the [original inventory](docs/FOUNDATION_VICTORY_ROAD_CHECKPOINTS.md); dependency order starts with .5/.6, reusing accepted Perk replacement authority without general Class migration.

| Checkpoint | Scope | Status / acceptance boundary |
|---|---|---|
| V4-identity.1 | Promotion | Accepted at the existing Class-change boundary: authoritative choice, fresh instance, locks, Cold Wave cleanup, reload and undo; Class on-obtain remains owned by the Class milestone. |
| V4-identity.2 | Classy | Blocked on shared additional-Class-ability authority. User ruling: choose only unoccupied Classes. No grant-only placeholder is accepted. |
| V4-identity.3 | Roll a Perk / Rebrand Token | Accepted: normal offer grant and core claim; ordinary Rebrand Token production delivery retained and rechecked. |
| V4-identity.4 | Perk Ascension | Accepted: exact permanent Silver/Gold sacrifice, three next-tier offers, core slot limits and undo. |
| V4-identity.5 | Perk Rebrand | Accepted: exact active Perk, same-tier replacement, attacker redirect choice, responses, persistence and undo. |
| V4-identity.6 | Loadout Reroll | Accepted: source routing, responses, immediate replacement, persistence, private replay and undo. |
| V4-identity.7 | Dual Citizenship | Pending: temporary Class ability plus non-consumable Perk, beyond-slot lifecycle. |
| V4-identity.8 | Class Shuffle | Pending: simultaneous unique Class allocation excluding each original. |
| V4-identity.9 | Identity Crisis | Pending: temporary random Classes and restoration. |
| Combined certification | Gate/slice spins and Reroll | Pending all rewards; do not redistribute unfinished reward weights. |

## V4-identity.6 acceptance — November 28, 2026

Reuses Control Gate's shared Loadout resolver and Perk engine. Only the source allowlist, authoritative hostile routing and source eligibility changed. All active Perks are replaced immediately after responses, preserving tier counts and temporary lifetime; normal consumable uses reset and outgoing Perks may return. No new result-choice window or full-state delivery was introduced.

- artifacts/v4-identity6-integration.log: 11/11 passed (six Identity checks and five retained Control routing checks). Covers saved authoritative selection, Immunity, Teleport return without responses, Trainer Smokescreen, Guardian, retry, serialization, source undo and replay. Confirms unfinished Identity slices remain unsupported.
- artifacts/v4-identity6-browser.log: 2/2 passed through saved-spin acceptance, Trainer selection, confirmation, Live Referee resolution/Immunity, reload, private delivery and HTTP undo. Screenshot artifacts/v4-identity12-false-picker.png reviewed; existing compact Trainer choices and visible confirmation retained.
- Earlier shared Perk lifetime, global uniqueness, tier and consumable tests remain valid: the Perk engine did not change.
- Changed JavaScript syntax checks and documentation audit passed (artifacts/v4-identity6-docs.log).

Acceptance is for the saved Identity Loadout reward production path, not full Identity Gate generation. Perk Rebrand (.5) is now accepted below. No other pending checkpoint is accepted by this result.

## V4-identity.5 acceptance — November 28, 2026

Perk Rebrand uses the existing shared replacement engine for one exact assignment (or verified legacy ownership), leaving other Perks unchanged. The original tier, temporary expiry and beyond-slot metadata are preserved; eligible outgoing Perks may return and new consumables get normal uses. Trainer-first selection exposes names/tiers, not internal identifiers. Responses resolve before immediate application; no replacement-result Reroll is introduced.

User ruling: after a successful Smokescreen redirect to another Trainer, the attacking reward recipient chooses one active Perk on that Trainer. The existing chain pauses for that choice, persists across reload, then finishes without reopening responses. The command verifies the controller, source lineage, current target and active ownership. Forged choices, stale versions and duplicate requests cannot produce extra replacements. Existing Smokescreen no-effect outcomes retain the original target. Teleport retains the exact selected Perk; a missing selection on return is skipped without spending Guardian protection.

Evidence:
- artifacts/v4-identity5-integration.log: 47/48 passed across Perk Rebrand, both Loadout sources, shared acquisition/command/save guards, Rebrand and Total Embargo. The sole failure was a test calling the save guard by the wrong exported function name. Corrected test only: artifacts/v4-identity5-guard-recheck.log, 1/1 passed. Thus all 48 cases have passing evidence; no production failure remains unresolved.
- artifacts/v4-identity5-browser.log: 2/2 production browser flows passed (normal replacement and Immunity), including confirmation, reload, private delivery and HTTP undo.
- artifacts/v4-identity5-redirect-browser.log: 1/1 passed. An authoritative Smokescreen chain pauses; actual Live Referee controls resume after reload, without another response window. Screenshot artifacts/v4-identity-perk-redirect.png reviewed; existing floating window and fixed confirmation retained.
- Changed JavaScript syntax checks and documentation audit passed (artifacts/v4-identity5-docs.log).

Paired .5/.6 checkpoint complete. Other Identity slices and combined Gate certification remain pending. Next bounded pair: .3 (Roll a Perk / retained Rebrand Token delivery) and .4 (Perk Ascension), using existing acquisition offers rather than expanding Class abilities. Earlier Gate and Token evidence remains retained.

## V4-identity.3/.4 acceptance — November 28, 2026

Canonical Identity Gate fetched again for this pair. Roll a Perk generates exactly one additional normal offer, even with existing pending offers, without changing earned Saga Point thresholds. Shared odds, distinct eligible choices, global ownership, Crystal Safety, normal slot replacement and consumable handling apply. Rebrand Token remains an ordinary inventory grant; no Class migration.

Ascension accepts only a permanent active owned Silver/Gold Perk. Explicit user ruling excludes temporary Perks. The exact selected ownership is removed when the three next-tier choices are generated; choosing one uses the existing Perk command and destination-tier slot limits. Unknown/temporary/Crystal sacrifices and insufficient eligible offer pools fail without mutation. Fixed-tier offers remain fixed-tier if shared ownership refresh replaces an unavailable choice.

Both rewards expose the existing styled three-card Perk chooser directly under the saved reward. Generation is authoritative and durable. Same-request retries do not duplicate offers. Source undo requires unchanged Perk state and owned Perks; later claims/offers must be undone first. Reclaim reuses the original offer and sacrifice identity instead of generating a new batch. The Shiny bonus remains separately available. General Perk abilities remain outside this checkpoint.

Evidence:
- artifacts/v4-identity34-integration.log: 39/39 passed. New source checks cover authorization, generation, serialization, retries, exact sacrifice, temporary exclusion, next-tier options, destination slot replacement, shortages, Crystal Safety, existing offers, snapshot protection, dependent undo and stable reclaim. Shared Perk engine/commands/save guards, Perk Rebrand and ordinary VR grants passed after the shared changes.
- artifacts/v4-identity34-browser.log: 3/3 passed for Roll a Perk, Ascension and Rebrand Token through actual saved-spin acceptance, claim, reload and (for offers) core Perk selection.
- artifacts/v4-identity34-visual.log: one repeated Ascension scenario for visual capture; not counted as additional functional coverage. artifacts/v4-identity34-offer.png reviewed.
- Changed JavaScript syntax checks and documentation audit passed (artifacts/v4-identity34-docs.log).

Stop at this pair's acceptance. .1 Promotion, .2 Classy, .7 Dual Citizenship, .8 Class Shuffle, .9 Identity Crisis and combined Gate certification remain pending. Retain prior passing evidence. Natural generation stays disabled while any legal Gate slice is unfinished.

## V4-identity.1 — Promotion source accepted, November 28, 2026

Promotion selects an eligible unoccupied Class through the existing Class-change boundary. Server checks ownership and Class locks again at confirmation, creates a fresh exact Class instance/age-zero lifetime, clears suppression attached to the previous Class, and records the permanent change. Source retry, serialization, snapshot protection and dependency-aware undo are implemented. Later Class changes block reversal. Picker uses searchable compact Class buttons and a visible confirmation area.

This is source integration acceptance at the user-approved boundary used by Rebrand: class-change.js still records on-obtain and old-Class cleanup as not implemented, owned by the separate Class milestone. This does not certify Class abilities or their on-obtain rewards.

Evidence: artifacts/v4-identity1-integration.log, 18/18 passed across Promotion, VR Rebrand and reward commands. artifacts/v4-identity1-browser.log, 1/1 passed through actual saved-spin acceptance, Class selection, confirmation, reload and HTTP undo. artifacts/v4-identity1-picker.png reviewed. Changed JavaScript syntax checks and documentation audit passed (artifacts/v4-identity1-docs.log). Earlier passing evidence retained.

## V4-identity.2 — bounded dependency finding

User ruled Classy can select only unoccupied Classes. This source-specific eligibility is stricter than the general copied-ability rule, which permits copied abilities without changing global Class ownership. Chapter 9 was fetched again and confirms copying does not obtain a Class, change its lifetime, or fire on-obtain abilities.

There is no shared additional-Class-ability execution boundary to connect Classy to yet. Current class-change.js handles actual owned Class identity and explicit future acquisition placeholders; app.js initializes trainerClassAbilities to empty lists. An expiring record alone would not grant an operational ability. No Classy reward was enabled, and its eligibility remains unimplemented so the Gate cannot silently reweight around it. Do not mark .2 accepted.

Required owning Class-system work: distinguish actual ownership from temporary ability access, route implemented Class consumers through that access, retain copied-ability suppression/expiry semantics without on-obtain, then return for Classy's four-Gym production/undo certification. This is a dependency, not authorization to migrate every Class in this checkpoint. Pair stopped after Promotion acceptance and this bounded blocker. Dual Citizenship shares the access dependency; Class Shuffle/Identity Crisis remain separately scoped.
