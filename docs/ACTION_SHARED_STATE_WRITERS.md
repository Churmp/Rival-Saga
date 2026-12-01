> **Authority: IMPLEMENTATION AUDIT**
> Observed code paths and migration dependencies, not gameplay rules.

# Action shared-save writer map — October 16, 2026

This bounded audit distinguishes real remaining browser writers from local/demo fallbacks. It does not authorize a blanket ban on fields or claim all dynamic call paths were traced.

## Reproduced boundaries

The updated scripts/audit-route-shared-state.js resets its disposable game before each probe and checks both the seated player and room owner. The target for the first three probes is the assigned player's Trainer, even when the request is made by the host.

| Change through shared snapshot | Seated player | Host |
| --- | --- | --- |
| Increase assigned Trainer balance | Accepted | Accepted |
| Add unprovenanced ordinary Master Ball | Accepted | Accepted |
| Replace assigned Trainer species with Mewtwo | Accepted | Accepted |
| Increase another Trainer balance | Rejected | Accepted |

Host authority intentionally permits administration, but these arbitrary snapshots are not a validated/audited correction command. A future field guard must apply to hosts too, with explicit correction tools preserved. All probes use temporary server storage; no user saves are changed. Exit 1 means gaps remain.

## Already routed through commands

- Department Store visit, purchase, sale and Token Counter: department-store-commands.js.
- Frontier start, Battle Ready, purchase, Research reroll and reward choice: frontier-commands.js / frontier-training-commands.js. action-location-services.js returns through sendFrontierCommand in linked rooms before its old mutation code.
- Center, Graveyard, Ranger and enabled Game Corner decisions: their destination command modules. Ranger/Corner handlers similarly return through linked commands.
- Routes encounter Tokens, purchases and acquisition: route command modules.
- Bulletin visit, draft and player-confirmed outcome: bulletin commands.
- Ordinary Shop checkout and Badge purchases: shop-commands.js / shop-checkout.js.
- Ditto conversion: inventory-commands.js. This does not migrate every inventory use.
- Roster release and Legacy transfers: roster-commands.js / legacy-commands.js. This does not migrate arbitrary evolution/development/ownership edits.

Do not re-migrate these merely because a search finds their local mutation fallback. Preserve local/demo behavior unless intentionally retired.

## Remaining writer families and required boundary

| Fields | Concrete client entry points | Why a blanket guard is premature | Bounded next implementation |
| --- | --- | --- | --- |
| Pokémon name/current species and history | evolvePokemonTo, manualEvolvePokemon, openEvolutionFlow in app.js | Normal evolution still changes the browser record and saves; manual fallback accepts arbitrary text. | Move existing evolution into a roster command using shared catalog and Series branch locks; preserve instance development and host undo. Reject unsupported custom species explicitly rather than treating typed text as authority. |
| Money and inventory/ownership transfers | applyTransactionMoney, transaction inventory resolution in app.js | Trade application still performs browser mutations; must retain the existing consent/commit workflow. | Migrate transaction commit, not just its displayed ledger entry; validate exact assets and both parties' authorization. |
| Host money/resource corrections | adjustBalance, giveAdminTestResource, applyAdminManualRepair, maxAllPlayersForTesting | These currently share the same snapshot route as gameplay. Host snapshot exemption would preserve the exploit indefinitely. | Explicit server correction commands with reason, actor, before/after records and reversible checkpoints; keep bulk test setup separate from production play. |
| Ordinary inventory use and effect rewards | consumeInventoryToken and effect resolution handlers in app.js | Ditto and encounter Tokens are migrated, but other consumers/granters still mutate shared collections. | Inventory mutation ownership must move with each supported resolver. Do not infer valid changes from client-provided logs, source labels or consumption arrays. |
| Automatic payouts and old wheel rewards | applyGymResultToPlayers, generic wheel resolution | These use the same balance/ledger fields as Action purchases. | Migrate existing payout transaction before freezing balances across all phases; do not redesign Battle UI or add new reward effects. |
| Manual development / old roster tools | addPokemonModifier, createPokemonRecord and testing helpers | Protecting all roster fields would break still-supported tools and expiry paths. | Separate cosmetic edits, legal development commands and explicit host repair; audit each field before protection. |
| Older effect reversal | client rollback helpers including restoreCausalTokenEffectUndoData and legacy inventory restore | Restoring a snapshot can undo unrelated newer changes. | Route supported decisions through dependency-checked server undo; do not whitelist arbitrary previousState payloads. |

## Migration order and acceptance gate

1. Start with ordinary evolution: it is an identifiable legal writer behind the demonstrated species gap and can reuse team-form-rules.js catalog/branch logic. Include exact identity, valid evolution path, phase/team-lock constraints, retries, persistence and host undo before enabling a species guard.
2. Enumerate any remaining committed-species writers (forms, transformations, corrections) before closing that field. A partial guard must not be described as complete roster authority.
3. Give host corrections an explicit command boundary, then migrate existing transaction/payout writers needed to close money and inventory safely.
4. Re-run adversarial probes for player and host, and legitimate Action/browser save/reload/undo checks after each guard.

No production guard was added in this audit. The three player-owned snapshot gaps remain open. This work must stay bounded to existing writer migration; implementing the entire Perk/Class/effect catalog is not a prerequisite task being silently added here.


## Evolution migration checkpoint — October 16

Normal linked evolution now uses roster-evolution.js through the existing roster endpoint, with catalog/branch checks, replay safety and host undo. Browser reload and reversal passed. The writer map above records the starting audit; evolution is no longer a linked client mutation. Remaining transformation/correction callers must be checked before protecting species fields globally.

## Existing-ID guard checkpoint — October 16

Direct species changes on existing IDs now return 409 for player and host. Normal evolution, preview and undo still pass. A new independent replacement-ID probe is accepted for both: roster creation/deletion remains the next boundary, and the original table describes the pre-guard baseline. Money and ordinary Token injection remain open.

## Deletion/replacement guard checkpoint — October 16

Existing-ID deletion and replacement now return 409 for player and host. Server acquisition/undo continue to work. Appending fabricated records remains accepted in a new probe. Older browser bulk testing resets and legacy rollback deletion must migrate to commands; they are no longer accepted through linked snapshots.

## Roster membership closure checkpoint — October 16

Established linked snapshots now reject appended IDs as well as deleted/replaced IDs. The owner-only repair-add command replaces player-sheet manual additions with a supported-species correction, required reason, audit log and host undo. Current Action acquisitions remain server commands. Older generic manual grants, random-session helpers and bulk test additions are no longer accepted through linked snapshots and still need migration. The three roster membership/species probes are now blocked for host and player; money/inventory injection and other roster fields remain separate work.
