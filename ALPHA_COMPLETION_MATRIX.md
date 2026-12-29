> **Authority: CURRENT ALPHA READINESS**
> Updated December 1, 2026. This file is the single current alpha-completion summary. It does not create gameplay rules. RULEBOOK.md and its source-priority order remain authoritative for gameplay.
> December 11 reconciliation: Event and Victory Road rows now reflect their completed subsystem records; Class work is allocated to two tracks. Other areas retain their own stated acceptance limits.

# Rival Saga alpha completion matrix

## Status policy

Use this matrix to answer whether a system is ready for the interaction-complete alpha. Subsystem status files retain acceptance evidence and chronological history, but their old “next” statements do not override this matrix.

- **Accepted**: the bounded alpha scope has production-path evidence, persistence/reload, retry, authority and applicable undo/lifecycle coverage.
- **Partial**: meaningful production behavior exists, but required interactions or acceptance evidence remain.
- **Blocked**: implementation needs an unresolved gameplay ruling or a missing prerequisite.
- **Disabled**: the path deliberately fails closed or is unavailable in ordinary generation.
- **Not started**: no accepted production implementation exists for the named scope.

## Release definition

The Rival Saga alpha is complete when a new five-Trainer game can play the sourced normal loop from opening through Saga completion, with every currently supported Class, Perk, Token, Event, Modifier, Action destination and Victory Road result reachable through its ordinary player path. Required choices must survive reload, reject unauthorized or duplicate submissions, preserve private information, settle costs and rewards exactly once, and support the documented correction or undo boundary.

Passing declarations, helper tests or controlled QA alone do not make a system alpha-complete. Intentionally removed content is excluded. Unsupported content that remains in a live random pool is a blocker rather than an implicit reweighting.

## Current matrix

| Area | Current status | Accepted boundary | Alpha completion gate | Current next checkpoint |
| --- | --- | --- | --- | --- |
| Repository/release baseline | **Accepted** | Reviewable commits, this current matrix, a lockfile install from a clean checkout and an isolated five-account fixture are verified | Preserve the tagged snapshot; keep later feature work out of the baseline tag | Use `alpha-baseline-2026-12-01` as the release-engineering reference |
| Accounts, rooms and persistence | **Partial** | Login, room ownership, seat authority, private projections, retry/version handling and segmented saves have focused evidence | Final five-account reconnect/privacy sweep; remove remaining broad shared-save aliases | Close remaining authoritative writer gaps with their owning systems |
| Opening and phase coordinator | **Partial** | F1, F2, E1, F3 and F4.3 foundations accepted; production Pre-Gym Class window covers initial assignments, due replacements, Gym 1/5 rerolls and age entry | One ordered production loop for Modifier/Event work, Actions, teams, battles, payout, Victory Road, Shop, cleanup and Series/Saga transition | Reconcile current phase acceptance against the alpha loop |
| Action Phase shared authority | **Partial** | Destination commands, Action accounting, pending-work gates and core undo paths exist | Close money/inventory/status/ownership snapshot bypasses and complete combined multiplayer acceptance | Follow ACTION_PHASE_CHECKLIST.md current unchecked items |
| Routes / Legacy Access | **Partial** | Core exploration, acquisition, Route Tokens and Legacy services are implemented | Final combined browser/private-delivery pass and shared-writer closure | Resolve retained combined Legacy regression and final QA |
| Battle Frontier | **Partial** | Main visit, Battle Ready, offers, research and permanent development are implemented | Verify every offer and downstream Player Sheet/Teambuilder consumer | Final production browser pass |
| Department Store | **Partial** | Visits, purchases, Clearance, Token Counter, sales and undo are implemented | Final limits/funds/reload/undo QA and shared currency/inventory closure | Final production browser pass |
| Game Corner | **Partial / disabled content** | House Credit, Token Roulette, Legendary Hunt and M15.3 Gym Modifier Roulette run through the connected visit | Implement and enable Alter Ego | Alter Ego identity and Perk choices |
| Graveyard | **Partial** | Visit, sacrifice, Rite selection, Curse grants, targeted effects and undo exist | Full Rite-family, protection, lifecycle and browser acceptance | Final production browser pass |
| Ranger Base | **Partial** | Permits, rentals, Reserve and Adaptive foundations exist | Full rental, selected-set, report/reveal and battle lifecycle acceptance | Finish downstream battle consumers |
| Pokemon Center | **Partial** | Visits, treatments, costs, restoration and undo exist | Full treatment/eligibility/lifecycle browser acceptance | Final production browser pass |
| Bulletin Board | **Partial** | Visit, draft, rerolls, player-confirmed claims and rewards work | Automatic quest evidence/adjudication and final lifecycle QA | Implement cross-system quest evidence last |
| Team Building and Team Lock | **Partial** | Private drafts, server lock, ordinary legality, formats and several revisions work | All membership/replacement/lead/lineup structures and Modifier-aware validation | Finish missing structural consumers with their effects |
| Rival Battles and reporting | **Partial** | Schedules, preparations, reports and result/payment foundations exist | Complete authoritative reporting/correction, all trigger consumers and full multiplayer flow | Certify battle-to-payment production sequence |
| Series transition and Saga ending | **Partial** | Settlement, carryover, cleanup and new-Series commands have focused coverage | Competitive unresolved ties, final Saga completion and full boundary QA | Production Series/Saga acceptance |
| Ordinary Tokens | **Accepted for current sources** | Fifty current-source Tokens passed B7.4 aggregate certification; future-source obligations are recorded | Re-run only integrations affected by unfinished Classes, Perks, Events, Modifiers and Victory Road | Preserve TOKEN_IMPLEMENTATION_FINAL_HANDOFF.md obligations |
| Victory Road: Training, Discovery, Mastery, Token, City, Sanctuary, Control, Roster, Format | **Accepted for current scope** | Individual/combined Gate evidence and V6.2 completion/progression certification closed | Retain evidence and include in full campaign acceptance; new Class/Perk interactions own their integration tests | Follow [final certification](VICTORY_ROAD_CERTIFICATION.md); do not restart completed Gates |
| Victory Road: Identity | **Accepted for current scope** | All Identity results and combined acceptance retained in V6.2 certification | Verify newly added Class interactions through their owning Class batches | Preserve existing copied-access and identity contracts |
| Victory Road: Risk | **Accepted for current scope** | All Risk results and completion/progression accepted in V6.2 | Verify new dependent effects through their owning implementation batches | Preserve Risk timing, costs, consequences and undo |
| Victory Road: Chaos | **Accepted for current scope** | All Chaos results, Game Master consumers and combined certification closed | Include in full campaign acceptance; test new source interactions when introduced | Preserve [final certification](VICTORY_ROAD_CERTIFICATION.md) |
| Trainer Class acquisition | **Accepted for audited acquisition inventory** | All 38 audited Classes have an implemented acquisition result: 18 reward bundles and 20 no-reward completions | Retain source-bound choice, retry and undo evidence while lifecycle/abilities are added | Shared Class lifetime and exact loss cleanup |
| Trainer Class lifecycle and abilities | **Partial** | Lifecycle/recovery and source-specific ability batches recorded through C55; acquisition acceptance remains separate | Complete remaining assigned abilities, source connections and whole-Class production acceptance without restarting retained work | [Track A](CLASS_TRACK_A.md): Blackbelt and existing integrations; [Track B](CLASS_TRACK_B.md): Firebreather/Engineer first; [ownership plan](CLASS_PARALLEL_PLAN.md) |
| Perk acquisition/loadout | **Partial** | Offers, global uniqueness, claims, replacement, Ascension and loadout rerolls exist | Certify all ordinary Perk abilities and their phase consumers | Inventory current Perk ability gaps by trigger family |
| Gym Modifiers | **Accepted for the current in-app scope** | M16 weighted opening reconciles all 148 entries, with ordinary Gym Start and M15.3 Roulette verified in Chromium | Include Gym Modifiers in the full five-Trainer alpha loop; Torment stays manual under the current ruling | Preserve the M16 evidence for combined alpha acceptance |
| Events | **Accepted for current procedure scope** | E1–E17 procedures, ordinary Pressure evaluation, opening/post-payout timing and cross-phase replay accepted | Retain [Event evidence](EVENT_IMPLEMENTATION_PLAN.md) and include in full campaign acceptance; new Class interactions need their own evidence | Connect new Class/Perk consumers; do not restart Event rollout |
| Performance | **Partial** | Storage/transport improvements and retained baseline exist | Meet PERFORMANCE_PLAN.md release measurements for routine interactions and large saves | Resume B5.3 only at relevant integration milestone |
| Alpha acceptance | **Partial campaign evidence** | Five authenticated Trainers reached Gym 3 Victory Road after 25 ordered Actions, five private Team Locks, spectator-safe Preview, ten Rival Battles and payout correction | One complete five-Trainer plus spectator campaign covering ordinary generation, reloads, corrections, privacy and Saga completion | Continue Gym 3 reward claims, End Shopping and Gym 4 entry |

## Release-baseline checklist

- [x] Current source is split into reviewable baseline commits.
- [x] Obsolete chronological statements are explicitly retained as history and subordinated to this matrix.
- [x] One current alpha matrix exists.
- [x] A clean checkout reproduces syntax, documentation, Token-contract and fixture checks.
- [x] The disposable five-account alpha fixture starts without reading or writing `data/`.
- [x] The baseline commit IDs and exact validation results are recorded below.

## Validation record

Complete this table when the baseline commits exist. Do not copy historical results into it.

| Check | Baseline result |
| --- | --- |
| Clean checkout / install | Passed from detached commit `759ff47` plus the recorded portability fixes; `npm.cmd ci` installed 86 packages from the lockfile |
| `node --check app.js` and `server.js` | Passed 2026-12-01 |
| `npm.cmd run audit:docs` | Passed: 126 Markdown files, 16 authority banners |
| `npm.cmd run audit:token-contract` | Passed: 50 current-source Tokens, 52 reconciled legacy definitions |
| `npm.cmd run test:token-sandbox` | Passed: 26/26 |
| `npm.cmd run test:alpha-fixture` | Passed: 3/3 |
| Newly landed Class/Modifier/Risk focused checks | Passed: 21/21 |
| Disposable server smoke | Passed on port 4174 with five fixture members and isolated temporary data |

Baseline commits through static assets:

- `483b670` — exclude local browser profiles.
- `73c0014` — documentation and source-evidence baseline.
- `3f804db` — Action, Battle and Team services.
- `4bee35f` — Token and Referee services.
- `501f110` — identity, Modifier, Event and Victory Road services.
- `914a408` — integrated client/server runtime.
- `b244158` — automated verification and disposable fixture.
- `a40e10d` — trainer presentation assets.
- `759ff47` — final alpha baseline metadata and current checkpoint reconciliation.

The final baseline reference is the annotated Git tag `alpha-baseline-2026-12-01`. Work on V4-risk.5 All In that began after `759ff47` is deliberately retained as post-baseline working-tree development and is not part of the tagged snapshot.

## Evidence routing

- Gameplay rules: RULEBOOK.md, then its documented source-priority order.
- Current alpha readiness: this file.
- Latest verified implementation entries and chronological evidence: IMPLEMENTATION_STATUS.md.
- Subsystem acceptance evidence: the applicable `*_STATUS.md` or implementation plan.
- Open execution order: the current checkpoint named in this matrix, then the owning bounded plan.
- Historical `artifacts/*.log` and `artifacts/*.json` links identify workstation-local evidence and are not clean-checkout dependencies.

