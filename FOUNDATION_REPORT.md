> **Authority: IMPLEMENTATION STATUS**
> This report describes code and verification. It does not change gameplay rules or agreed platform decisions.

# Rival Saga foundation report — updated September 30, 2026

## Current foundation position

Accounts/Trainer authority, room and direct chat, scoped drafts, server-created locks, Sabotage set confirmation and atomic public Preview are implemented. The production team validator has its trusted rule context. Hosts do not gain private rival sets. Ranger Reserve preparation now uses an assigned-player command and publishes the six selected identities while preserving all seven frozen sets. This increment passed 116 focused Node checks and its isolated browser command/reload/privacy scenario.

Private Ranger Battle Reports are now connected: confirmed selections create immutable server records, with recipient-only delivery and a Battle-tab panel. The flow checks current Ranger visits, all revealed teams, Scout Network, account ownership and retries. Reports stay out of shared state, logs and local storage; host authority does not reveal them. Full-refresh testing also found and fixed a session/game-loading race. Validation for this increment: 136 focused Node checks, the 25-check player-delivery suite and 26 isolated browser scenarios passed; desktop/mobile layouts were reviewed.

Foundation completion still requires effect-driven locked-membership revisions and migration of remaining authoritative gameplay writes/private delivery aliases. Foresight needs its own grant source integration, and Adaptive Loadout needs two-set submission/selection before its report variant can work. Ranger visits/purchases and battle results still use older paths. The complete foundation is not yet certified; passing focused checks does not establish safety for every legacy payload.

## Earlier implementation increments

The sections below are historical progress records. Statements about outstanding provider bindings, submission commands or Preview atomicity describe those earlier stages; the current position above and current implementation status take precedence.

Preview evolution and public-summary grants are now part of the server's single reveal write, alongside history, phase and version. Server-only tests demonstrate that losing the response does not lose or repeat the evolution. Rentals remain rentals. Browser gameplay no longer completes evolution after the response. The next membership-revision work needs an effect-to-revision opening path: the existing generic membership opener currently has no runtime callers. Private report delivery and older write/read paths also remain unfinished.

Server-created team locks now work through an assigned-player command, along with scoped Sabotage set confirmation. The shared normalizer derives level/stat limits, the server computes effect-adjusted frozen sets, and one write persists the team/progress/history/version. The browser's end-to-end scenario verifies lost-response retry, reload, confirmation and subsequent Preview. Generic saves cannot create locks or replace managed frozen sets. Remaining foundation work includes connected membership revisions, post-preview evolution atomicity, explicit private report grants and reduction of legacy write/delivery paths. The whole foundation is not yet complete.

The production reveal path now invokes the existing shared team validator with all of its trusted providers bound. This adds the real Token controller's Arena Trap/forced-capacity checks, legacy and structured bans/Restrict, immunity/expiry, and Item restrictions to the earlier catalog and permission work. Current Gym metadata is server-selected. The validator does not mutate state or disclose its detailed rival issues to the host. Atomic submission/revision confirmation and server-generated normalized snapshots are still unfinished; the older migration paragraphs below record intermediate stages.

The move/Ability adapter is now connected to the production reveal command. Natural moves, compatible owned TMs, classification exclusions, stored/perk grants and Ability grants use the same shared catalog/grant context as the browser. Validation uses the chosen evolution and original roster instance, real effects and an explicit clock. Ordinary Ability mismatches remain warnings; Ability Seal remains a hard restriction. Complete submission/revision transactions, remaining effect/membership checks and server-created snapshots still need implementation. Validation for this increment: 93 focused Node checks and 23 isolated browser scenarios passed.

The latest form/Badge increment connects the production reveal command to shared evolution/Series-lock decisions and tier/Badge calculations. Real bundled catalogs, saved overrides and active effects determine legality; a browser-provided effective tier cap cannot authorize a form. Tests cover unreachable species, branch locks, overspending, overrides, expiring reductions and private-safe rejection. Full submission/revision authority and move/Ability bindings remain outstanding. Earlier paragraphs below describe the migration stages, not the final completion of the adapter.

The subsequent provider migration adds `team-rule-context.js`: shared roster/rental selection, exact-instance lookup, grant lifetime with an explicit clock and effect context backed by the actual Token effect runtime. The production reveal command now checks locked instances against the server's current battle roster. Full form/tier, move/Ability and Item/Tera legality and server snapshot construction remain unfinished; this does not complete submission or revision confirmation.

`team-form-rules.js` additionally supplies evolution-catalog traversal and tier/Badge arithmetic to the browser and Node. Real imported-data tests cover lineage and branching. Species-tier lookup/Series-lock assembly, move/Ability access, Item/Tera access and effective locked-snapshot creation are still required by the production validator. Confirmation now fails explicitly while the client catalog is loading rather than evaluating against empty fallback move data.

The move/Ability selection loops now live in `team-access-rules.js`, bound to the browser's existing catalog/classification/effect/perk helpers. Omitted grant-target IDs and legacy Ability buffs under Haze were corrected and regression-tested. The production server still needs trusted access-provider bindings; sharing the query module is not equivalent to server certification. Item/Tera rules and snapshot construction remain outstanding.

The subsequent Item/Tera increment adds `team-permission-rules.js`, shared species identity helpers, and the first production bindings in `server-team-rules.js`. The reveal command checks Ranger Item/Tera permissions from saved state and real catalogs/effects without returning private failure details. Invalid types and duplicate-index permission reuse were fixed. Item/Tera decision bindings are now implemented; remaining legality groups and atomic submission/revision/snapshot creation still need integration.

Linked rooms now reveal through a versioned, idempotent server command. Generic state saves cannot move an unrevealed Gym into a public battle step. The server checks current phase, locked teams, revision completion and pending interactions before advancing; ownership/admin capability permits the command but never rival-set access. Both team-delivery paths share the initial executable [Visibility and Reveal Matrix](VISIBILITY_AND_REVEAL_MATRIX.md).

This completes the reveal transition independently of the larger rule-provider migration. It does not certify client-created locks/revision confirmations or move post-reveal evolution processing onto the server. The recommended provider/submission/revision work below remains necessary. No runtime game data was modified by the tests.

## Changes in this pass

### Shared team validation

`team-build-validation.js` now contains the existing draft legality evaluator, previously embedded in `app.js`. The browser calls that module through an explicit context of trusted rule providers. The evaluator can also run in Node without a DOM, storage, or a logged-in browser. Missing providers, including the effect and forced-membership engines, reject evaluation instead of silently skipping checks.

The extraction preserves the existing distinctions between errors and warnings. It covers roster ownership, duplicate roster instances, Badge budgets and requirements, reachable forms, species Ban/Restrict, move access and active move restrictions, Tera access, Ability Seal, item restrictions, Arena Trap and Ranger item validation. Existing ordinary unknown-Ability and unowned-item checks remain warnings; this pass does not invent stricter game rules or claim those warnings are adequate for production submission validation.

The same module now calculates rule context from supplied personal/global statuses, display buffs and active structured buffs. It preserves Haze suppression, forced items, move limits, Ability Seal, EV/IV/nature restrictions, Badge penalties, Restrict immunity and private-reveal flags. It avoids counting a structured buff and its display label twice. Status lifetime selection and catalog access remain the responsibility of trusted runtime providers.

### Shared revision scope

`player-revision-scope.js` is now shared by the browser and server. It compares roster order, Badge assignments and unchanged sets consistently, without treating JSON object-key order as a gameplay change. Missing captured scope rejects validation. The browser ignores other players' operation tasks when determining its editable set scope.

The scoped draft endpoint continues to require an assigned account, current game version, existing active draft, current Sabotage phase, open window and captured baseline. Stale Gym/Series windows and missing active drafts are rejected. Draft persistence never changes the locked set or confirms a revision.

Membership revisions and sequential completion of complex multi-target operations still need the authoritative revision transaction. Do not treat the scoped save endpoint as a replacement for that transaction.

### Account-switch cleanup

Identity reset now also clears cached revision windows/tasks and causal draft/team undo-field arrays. Previously, those aliases could retain private targets or set copies after the main private maps were cleared. A browser regression test injects sentinel secrets into those aliases and verifies their removal. Other unmigrated effect/history structures still need review.

## Foundation already connected across previous passes

| System | Current implementation |
| --- | --- |
| Accounts and Trainer seats | Explicit account-to-seat assignment; display names do not confer ownership; conflicting assignments fail closed. |
| Room ownership | One owner, transfer and seat administration through versioned room commands; room membership does not itself occupy a Trainer slot. |
| Admission | Open/password joining, with public viewing independent of membership. |
| Player read model | Session-derived public/private projection; host authority is not a private-set visibility grant. |
| Draft persistence | Scoped draft command with version conflicts, request deduplication, ownership checks and private response projection. |
| Browser saving | Conservative routing through one save queue; conflicting/stale replies do not silently overwrite newer edits. |
| Live updates | Revision notices rather than full private activity payloads; clients reload current state and handle reconnects. |
| Migrated private collections | Drafts, locked/previous teams, repair maps, revision baselines and revision targets/tasks have collection-specific projection and restoration. |
| Team Preview | Public team identity summaries, not full sets; browser checks cover pending evolution and retention of server-only sets. |
| Identity changes | Queued work is invalidated and known private caches/local snapshots are cleared. |

These are implemented paths, not a claim that all legacy endpoints or arbitrary nested copies have equivalent protection. The SPA still hydrates a partially filtered legacy snapshot rather than exclusively using the explicit player read model.

## Work required before authoritative revision confirmation

The remaining problem is supplying the evaluator with trusted server data, not writing another copy of its decision loop. The exported `requiredProviders` list is the concrete binding contract.

| Provider group | Remaining server integration |
| --- | --- |
| Roster and rentals | Resolve the active roster, exact-instance ownership, rental lifetime and item permits from authoritative state. |
| Species and evolution | Bind imported species/evolution data, Series evolution locks, form reachability and tier/Badge calculations. |
| Moves and Abilities | Bind natural learnsets, compatible owned TMs, research/class/manual grants, effect suppression and the existing banlists. |
| Effects | Select active personal/global statuses and buffs with the same lifetime and immunity rules used by the client. |
| Items and Tera | Bind owned items, forced-item overrides, rental permits and access grants. |
| Snapshot creation | Produce the effective locked set on the server after validation; never accept a client's assertion that a snapshot is legal. |

Then implement one atomic, versioned confirmation command: authenticate the affected seat; locate the current open window; validate its scope and full draft; replace only the permitted locked snapshots; advance child/parent progress; add a public-safe event; save once; and deduplicate retries. Confirmed targets and remaining windows must be reconciled in the same transaction for multi-target operations.

Only after that command is connected should the legacy linked-game confirmation writer be retired. The current client confirmation function and generic snapshot authority are still transitional.

## Other outstanding foundation and feature work

- Replace remaining legacy broad writes with commands that authorize each affected operation. Host gameplay bypasses must not become private-information rights.
- Move remaining effect/history aliases to explicit public/private projections, then retire legacy full-snapshot hydration for linked games.
- Implement authoritative team submission and reveal transitions, including server legality and effective-set snapshots.
- Build Battle Report/Foresight private disclosure delivery around immutable set snapshots and explicitly authorized recipients/timing.
- Room chat is now implemented with separate player and spectator audiences; moderation, unread alerts, search and global chat remain future work.
- Finish owner-replacement voting only after its still-open voting rules are decided; do not infer vote thresholds or admin powers.
- Complete Victory Road reward adapters and progression. Its catalog/qualification/browsing foundation exists; live reward mutation remains disabled.

## Verification

Final run: **122 tests passed** (102 focused Node checks and 20 Action browser scenarios). JavaScript syntax checks, documentation audit (39 Markdown files), Token contract audit (45 catalog Tokens), and whitespace checks passed. The whitespace check reported existing Windows line-ending notices, not errors.

Validation uses isolated temporary games and servers, not the user's runtime saves. Relevant suites cover shared legality decisions, revision scope, HTTP ownership/reloads, scoped writes, public/private delivery, SSE, room membership/authority, stale saves, backend persistence, browser Action flows, account-cache clearing, Battle/Sabotage wiring and Token sandbox isolation. Browser tests also check runtime errors.

The shared evaluator tests use controlled rule providers to exercise its decisions. They are not evidence that the production server has those providers connected. The Action browser suite exercises the real browser providers after extraction. Static contract tests establish wiring, not complete gameplay behavior.

## Recommended implementation order

1. Bind trusted server rule providers to the shared evaluator and compare browser/server results on the same saved fixtures.
2. Implement atomic revision confirmation, then submission/reveal commands, including retry, stale-version and multi-target tests.
3. Finish explicit private delivery and remove linked-game dependence on legacy broad snapshots.
4. Add Battle Report/private grants and chat on those boundaries.
5. Connect Victory Road rewards to authoritative commands and the existing effect matrix.

No new rule decision was needed for this pass. The remaining server/provider migration is engineering work; voting policy remains a separate design question.
