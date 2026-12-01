> **Authority: IMPLEMENTATION ARCHITECTURE**
> Recovery record, 2026-11-29. Not gameplay authority or Class acceptance. Windows is primary. No integration is authorized by this document.

# Windows / Cloud recovery and integration plan

## Checkpoint

| Work | Status |
| --- | --- |
| Preserve Windows working tree and Git state | Complete; verified private snapshot and history bundle |
| Identify commit exclusions | Complete preliminary classification; no staging or deletion |
| Preserve Cloud Class source | Cloud reports verified source/recovery archives and Git bundle |
| Retrieve Cloud source into Windows | Pending user Save as of recovery archive |
| Exact three-way code comparison | Pending artifact transfer; dependency comparison below is preliminary |
| Current Notion rules review | Chapter 9, 14 relevant Class pages, Control and Protection fetched; reported behavior reviewed, runtime acceptance not claimed |
| Integration | Not started; requires reviewed plan and explicit continuation |

## Preserved Windows baseline

- Checkout: `C:\Users\Steven\Documents\Rival Saga`, branch `main`.
- HEAD: `337e6fa843a23fcdd78833365ae7c447d604ccd7`.
- Private snapshot: `artifacts/recovery-20261129/windows-private-snapshot/`.
- Captured 16,920 files / 1,874,411,928 bytes, including `.git`, source, relevant untracked files, assets, runtime saves, local profiles, dependencies and generated evidence. No copy errors or skipped links. The recovery output directory itself was excluded to prevent recursion.
- Every copy was SHA-256 verified. A subsequent source/runtime content comparison found no changes; Git status before/after matched. The live server was not stopped or modified. This is a stable file snapshot, not a claim of a transactional database backup under concurrent writes.
- Staged patch empty; unstaged binary patch, status, tracked/ignored path lists and per-file hashes retained alongside snapshot.
- `windows-history.bundle` verified as complete history for all current refs. This is private: history may include old unwanted files.
- `windows-source-candidates.tar.gz`: 1,209 existing source-candidate files, 147,239,749 bytes. SHA-256 `d1ffa716ea4acc8125a68cd3a7460dfff8ca2418a741bfa347da4e5413ee44d9`. Archive entries checked; full snapshot contains the authoritative per-file hashes.
- Snapshot is on the same disk and under ignored `artifacts/`; it protects against mistaken edits, not disk failure or deletion of the entire project. Make an additional private off-disk copy before eventual integration.

### Commit classification

`file-classification.json` records each path and tracked/untracked/ignored category. Counts are paths, not the abbreviated directory entries shown by ordinary Git status.

| Category | Count / treatment |
| --- | --- |
| Tracked source candidates | 482; review diff and retain |
| Untracked source candidates | 727; includes authoritative migrations, tests, docs and UI; preserve rather than assume disposable |
| Tracked browser crash artifacts | 2; exclude from a future source checkpoint after approval, retaining private backup |
| Ignored runtime files | 1,170; do not commit or upload |
| Ignored generated evidence/logs | 1,069; retain privately; publish only deliberately selected sanitized evidence |
| Ignored dependencies/caches | 6,946; no source commit |

Do not commit `data/users.json`, `data/login-sessions.json`, games, backups, encounters, simulations, save-compaction backups, browser profiles, credentials, `.env`/private keys, `node_modules`, cache directories or this recovery folder. Preserve `data/ruleset-patches.json` and `data/token-art/` privately: they may contain intentional customization worth separately reconciling into approved source assets later. Do not discard them as generic cache.

Two existing tracked paths needing later index cleanup: `.codex-chrome-log-profile/Crashpad/metadata` and `.codex-chrome-log-profile/CrashpadMetrics-active.pma`. No index cleanup was performed. Common high-confidence credential-pattern scanning found no matches in source-candidate text; this is not a guarantee that all source/history is secret-free. `.gitignore` currently covers data, artifacts, node_modules, logs and two script caches, but not all profile/credential patterns.

## Cloud preservation and retrieval

Originating chat: **Implement trainer classes**, ID `6b0b0993-6e1c-83ea-85af-0372f4c110df`, host `durable`, checkout `/workspace/Rival-Saga`.

Cloud confirmed the same base commit and branch as Windows. Cloud reports 485 current files, including one new `trainer-class-catalog.js`, and 24 changed/new files; no staged changes. The recovery-only request made no gameplay edits, commits, pushes or checkout changes. Ignored runtime/credentials remained in Cloud, outside the transferable export. Shared-filesystem identity with the other cloud chat is not established.

Artifacts in the originating cloud chat at `/workspace/shared/downloads/rival-saga-recovery-337e6fa/`:

| Artifact | SHA-256 | Purpose |
| --- | --- | --- |
| `rival-saga-recovery.tar.gz` | `d1a8fdffde40e3f0f33093245580a1dfabd04977a822321b40b82888aa0848c1` | Approximately 1.1 MB; complete changed-file copies, binary patches, status and manifests; sufficient for comparison with common base |
| `rival-saga-source.tar.gz` | `9b740ace3fbc3e5eda5b60c82c872fe2f9ad1a3eae284261cbd0615edbd99aef` | All 485 current files; about 26 MB |
| `rival-saga-base.bundle` | `38fca18f8a2729301bbf6928e80e674ad86ffcc8f1da60c752d5c04f4750689c` | Cloud committed main history; about 29 MB |

Use Save as in the originating chat to download the recovery archive into local `artifacts/recovery-20261129/`. Cloud-local links are not Windows filesystem paths. Available tools here provide chat history, not direct cloud filesystem download. Do not publish the archive to GitHub merely to move it. Verify its hash before extraction; inspect archive paths, reject traversal, links and unexpected files, then extract only into a new isolated recovery directory. Never extract into the project root. Do not execute imported scripts during comparison.

## Integration boundaries: preserve Windows implementations

### Confirmed Cloud dependency map

Read-only inspection by the originating Cloud chat confirms its **only `server.js` change is the static allowlist entry for the Class catalog**. Class RNG, payments, rewards, wheel ownership, phase payouts and Team Lock bonuses are computed in the client and persisted through `pushBackendState` / `PUT /api/games/:gameId/state`. The version check does not make those calculations server-authoritative. Live Referee activity/response endpoints record client-created events; they do not independently compute Class rewards or Shard costs.

- Type Vision: `v2PrivateRouteKnowledgeIds` → `getRouteViewForPlayer`, using client profile control and permanent resident types. Port the rule selector into Windows private delivery; do not leak hidden resident data through shared snapshots.
- Acquisition: `startTrainerClassWheelActivation`, `createTrainerClassWheelSession`, `completeTrainerClassWheelSpin`, `finishWheelSession`, `grantTrainerClassAcquisitionRewards`, `setTrainerClass`. Keep Windows server wheel authority and adapt reward logic only.
- Phase rewards: `performPhaseAdvance`, `applyGymStartClassRewards`, `applyPreBattleClassRewards`, `finalizeGymResults`, `applyGymResultToPlayers`. Move source-specific calculations into existing Windows command hooks rather than restoring client payouts.
- Collector: `v2ResolveCollectorWheel`, `v2AvailableClassRouteReroll`, `recordAppraiseCatch`, `appraiseCollection`, `recordAppraiseGameCornerEntry`, `declareAppraiseRivalEffect`, `teamShowcaseLevelBonus`. Recover selectors/UI/scenarios; bind mutations to authoritative opportunities, declarations and locked sets.
- Shards: `gainRuinManiacShards`, `redeemRuinManiacWorkshop`, `v2UseMasterBallOnOpportunity`, `useRuinManiacNegate`, `spendRuinManiacNegateShards`, `refundTokenConsumption`. Treat these as behavioral prototypes to port, not safe transactions to enable unchanged.

Exact Cloud changed/new paths: `AGENTS.md`, `ARCHITECTURE.md`, `IMPLEMENTATION_STATUS.md`, `RULEBOOK.md`, `TOKEN_EFFECT_MATRIX.md`, `app.js`, `index.html`, `server.js`, `styles.css`, `token-control-controller.js`, `token-control-effects.js`, `token-effect-contract.js`, `token-qa-browser.js`, `token-qa-harness.html`, `trainer-class-catalog.js`, and nine scripts: `test-action-phase-workspace.js`, `test-control-token-foundation.js`, `test-token-browser.js`, `test-token-controller-integration.js`, `test-token-lifecycle-slice.js`, `test-token-sandbox.js`, `test-v2-route-browser-mount.js`, `test-v2-route-runtime-sequences.js`, `token-controller-test-fixture.js`.

Cloud also confirmed both tracked crash-profile files are in its full source archive; exclude those from integration. Reported Cloud verification includes three pre-existing Honey/Reroll failures. Keep those results as provenance, not a reason to weaken the accepted Windows fixtures. This map is supported by Cloud read-only inspection; exact local hunk comparison still awaits artifact transfer.

| Cloud area | Current Windows owner / dependency | Integration disposition |
| --- | --- | --- |
| Class catalog, descriptions, Type Packages | Current Notion Class pages; `class-change.js`; existing local acquisition prototypes | Recover definitions after rule review. Distinguish defined, implemented and verified status. Do not equate catalog presence with effect completion. |
| Class acquisition / Rebrand | `rebrand-acquisition.js`, `rebrand-save-guard.js`, `post-roll-rebrand.js`, `class-change.js`, Victory Road Rebrand | Keep server authorization, final-result timing, actor-controlled rerolls, queue/freeze and undo. Port on-obtain handlers into this boundary. Compare existing local `class-acquisition-prototype.js` before duplicating fixed grants. |
| Route Type Vision, Fisherman, Collector, Hiker, Excavation, Steel Spark | `route-action-commands.js`, route roll/acquisition/undo commands, private delivery and Route Effect API | Recover rule-specific selectors and decisions; all RNG, consumption, counters and acquisition stay authoritative. Preserve 65/35 regional variance and current encounter Tokens. Never restore older client-driven mutation paths. |
| Payouts, Shards, Gym income | `gym-payment-calculation.js`, `gym-payment-commands.js`, `gym-payment-undo.js`, Gym opening and Series finalizers | Attach source-tagged effects at their canonical pre/post payout or Gym hook. Preserve exactly-once receipts, corrections, phase ordering and RNG replay. |
| Team Showcase / class permissions | `server-team-rules.js`, `team-set-rules.js`, `team-rule-context.js`, private locked snapshots | UI preview and exported sets must match authoritative validation. Class-dependent bonuses must disappear when lost/suppressed without deleting permanent development. |
| Shard Fusion / Collector hostile follow-ups | Existing Referee declarations, protection, cost, exact target and rollback contracts | Reuse current effects with Class-specific costs and timing. No synthetic inventory Token or manual-only replacement for automatic local resolvers. |
| Shared Wicked Blow / ceilings | `wicked-blow-*`, `completed-battle-targets.js`, `evolutionary-ceiling-authority.js`, Victory Road downgrade and Series cleanup | Keep newer Windows implementation. Cloud tests may supply useful cases; do not replace resolver or weaken server-owned ceiling guards. |
| Shared app/server/Token catalog/matrix | Windows 50-Token migration, Victory Road batches, authority, storage, private delivery and compact-update contracts | No whole-file replacement. No broad patch apply or blind cherry-pick. Port Class-specific hunks individually only after dependency mapping. |

The Cloud historical reports explicitly used a 45-Token catalog and 50/50 Regional Variance. Windows `TOKEN_MIGRATION_PLAN.md` records 50-Token acceptance and `route-generation-rules.js` has 65/35. These are direct reasons not to merge shared files wholesale. The common committed base does not establish that either working tree contains the other's recent work.

## Notion conformance review: preliminary, not runtime certification

Fetched native pages on 2026-11-29; full responses retained under `artifacts/recovery-20261129/notion/`. Their reported edit times do not by themselves resolve precedence. Later explicit rulings and Chapter 9 supersession control. Earlier cloud tests and summaries are evidence to investigate, not acceptance on Windows.

| Recovered/reported slice | Rule review and required integration checks |
| --- | --- |
| Fixed on-obtain grants: Firebreather, Electrician, Ninja, Birdkeeper, Parasol Lady | Native pages support the reported grants and weather-TM duplicate compensation. Require exact inventory identity, final acquisition only, no copied-Class grants, suppression replacement handling and undo. |
| Ace Trainer Momentum Mastery / Badge Case | Native page supports $750 per Momentum, +2 acquisition Badges and +1 Gym-win Badge. Check final Momentum, real Gym winner, payout correction and Series reset ordering. |
| Aroma Lady Berry Market / Mystic Psychic Payday / Rich Kid Daddy's Money | Native pages support $300 per rival brought Berry, $500 per brought Psychic at post-preview/pre-battle, and $2,500 Gym-start income. Bind to authoritative participation/form snapshots and exactly-once hooks. |
| Collector Wheel / Type Collector / Team Showcase | Native page supports independent 55% chains, a once-per-Gym natural-type reroll, and +1 level per 10 party Pokémon. Verify source-opportunity identity, full normal encounters, private RNG, reload/undo, and canonical definition of party. |
| Collector Appraise Collection | Native page supports current-Action catches, $600 times tier value and the two follow-up branches. Cloud reports LC=1 through Master Elite=12, from a user clarification. The fetched page does not explicitly define those numbers; retain the clarification as provenance before acceptance. Rival effects and free-entry gameplay are acknowledged partial in Cloud. |
| Hiker Old Trail | Native page supports first Route Action: three random undiscovered permanent public residents, normal encounter, Extra Encounter Token. Use approved legal-target shortfall policy and current authoritative Route APIs. |
| Ruin Maniac Excavation / Field Research / Workshop | Native page supports three independent Shards replacing encounter, one Shard per distinct brought Rock/Water Pokémon, and three matching Shards for a category TM during Shop. Verify colors are replay-stable and payments atomic. |
| Ruin Maniac Shard Fusion | Native page supports 2 Red+Blue Negate, 2 Red+Green Master Ball, 2 Blue+Green Wicked Blow, used immediately without bag addition. Cloud's Negate-as-Immunity interpretation came from a separate user ruling; preserve that exact ruling. Wicked Blow Shard payment remains unfinished. Do not claim a simulated Victory Road window proves all Gates. |
| Fisherman Catch And Release | Cloud imposed one free reroll per result to prevent repeated triggers. Native wording permits an immediate reroll on encountering Water/Ice and pays for catching/rerolling duplicates; it does not explicitly establish that restriction or a before-Action duplicate snapshot. Flag these choices for targeted rule reconciliation, not automatic import. |
| Mechanic Steel Spark | Native page says obtain Steel/Fire once per Gym. Cloud excludes transfers and defaults non-Route acquisitions to the progression Route. Those details are not explicit on the fetched page; compare general acquisition rules before accepting them. |
| Class lifetime, loss and copies | Chapter 9 requires global uniqueness, age-zero acquisition, nine counted Gyms, Gym 1/5 rerolls, on-obtain sequencing and class-dependent cleanup. Cloud explicitly leaves major lifecycle parts open. Windows placeholders also remain gaps, not proof of completion. |

Key sources: [Chapter 9](https://app.notion.com/p/3d6ee8471dea8114b965d13d8e668f89), [Collector](https://app.notion.com/p/3d6ee8471dea8198ac6cd78cd482d3cf), [Ruin Maniac](https://app.notion.com/p/3d6ee8471dea8182b995d445dcb17596), [Fisherman](https://app.notion.com/p/3d6ee8471dea81f99dfff868f7dcc890), [Mechanic](https://app.notion.com/p/3d6ee8471dea81cb95bcf68db92e1da0), [Control](https://app.notion.com/p/3ceee8471dea8139a715e3f06236d345), [Protection](https://app.notion.com/p/3ceee8471dea817d87fde556c4be4729). Additional Class citations are embedded in the saved source responses.

## Proposed bounded integration order — not executed

1. Finish exact recovery comparison: verify archive; compare common-base → Cloud and common-base → preserved Windows; classify every changed path/hunk as new Class logic, overlapping newer system, obsolete rule, generated artifact, or unresolved. Record dependencies and missing server hooks.
2. Present the exact port list for approval. Create a reviewed Windows source checkpoint only after explicit path selection and exclusions; preserve all unrelated untracked files. No reset, clean, stash overwrite, force-push or wholesale merge.
3. Recover catalog and lifecycle contracts together; then fixed on-obtain grants through the existing server Class boundary. Verify uniqueness, Cold Wave replacement, real-vs-copied ownership, required owner choices, retries, loss cleanup and source undo.
4. Recover payout/Gym hooks with their source-specific counters. Then Route Type Vision and the simplest Route Class family through existing private delivery and authoritative RNG/cost contracts.
5. Recover Shard spending and hostile Class effects through the established Referee; recover team modifiers through server set validation. Leave genuinely unfinished abilities explicitly unfinished; do not restore manual placeholders where newer automatic effects exist.
6. Accept two closely related bounded slices at a time. Each has exact Notion citations, changed-case tests, source-specific authenticated end-to-end evidence, persistence/reload, retry, cost integrity, privacy, expiry and undo where applicable. Shared authority/lifecycle changes get affected cross-family regressions. Preserve unaffected accepted Token/Victory Road evidence; do not restart migration batches.

Stop now at recovery and planning. No source gameplay changes, merges, destructive operations, commits or pushes have been performed. Exact code-level validation remains pending transfer of the Cloud archive; it must not be represented as complete.
