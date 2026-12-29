> **Authority: IMPLEMENTATION ARCHITECTURE**
> Implementation plan and verified boundaries, not new gameplay rules.

# Victory Road implementation

December 11 current delivery: **Victory Road certification is closed** for all twelve Gates and the current cross-Gate contracts. Qualified Trainers use **Start base roll** and earned **Start extra roll** controls on the Battle page. Normal production checks the complete live pool before drawing, persists authoritative results, and resumes saved decisions after reload. V6.2 verifies real grants, Shiny, forfeiture, exact correction and progression; extras cannot bypass unfinished results. [Final certification and limits](VICTORY_ROAD_CERTIFICATION.md). The unused `rewardsAvailable:false` response flag has been removed. General Class/Perk/Modifier/Event rollout remains separately owned.

## Historical foundation plan

The remainder records the earlier staged implementation. Statements below about disabled draws, read-only UI or missing reward resolvers describe those historical milestones, not current availability. Use the linked final certification record for current status and preserved Gate evidence.

Current sequencing review (2026-11-20): [Foundation dependency review](FOUNDATION_DEPENDENCY_REVIEW.md) and [bounded reward inventory](docs/FOUNDATION_VICTORY_ROAD_CHECKPOINTS.md). These supersede the broad work ordering below without changing gameplay rules or the retained foundation evidence. Token migration now provides reusable private-delivery, response and undo contracts; each new Victory Road source still needs its own integration. Draws remain disabled in normal play. Completing all Gates depends on Modifier/Event procedures and separate Class/Perk lifecycle work.

## Source and current delivery

The [Chapter 12 snapshot](docs/VICTORY_ROAD_NOTION_SNAPSHOT.md) contains the nine chapter sections, twelve Gate pages and cross-Gate decisions fetched from the finished Notion rulebook on September 27, 2026. Individual child slice pages have not all been fetched; read those before implementing detailed rewards. The live Notion rulebook remains the source of truth.

Delivered: immutable catalog of all 12 Gates and **124 weighted outcome rows**, exact placement-specific weights, a shared qualification/selection library and a read-only Battle-page rules panel. The Token Gate's six normal spaces form one combined probability row, so 124 rows does not mean 124 distinct wheel spaces or unique effects. The same named effect can have different Gate-specific rules; notably Chaos Class Shuffle adds an option absent from Identity Class Shuffle.

The panel derives base qualification from finalized results, displays placement odds and explains the independent 15% Shiny bonus. It does not grant, consume or persist rolls. Extra rolls and forfeitures are not yet reflected. A server-owned draft roll ledger and authenticated endpoint are implemented and tested; mutations are disabled in normal play until reward resolvers exist. No reward is marked `verifiedComplete`.

## Server draft boundary

`GET /api/games/:id/victory-road?playerId=...` returns the authorized trainer's qualification and saved rolls only. Linked games require an explicit `siteUserId` or membership `playerId`/`trainerId` assignment. Host/admin roles and membership-array position do not grant another player's choices. Fully unlinked local demos retain access.

`POST /api/games/:id/victory-road` accepts `command: "start"`, `playerId`, `requestId` and `expectedVersion`. It is disabled by default. Isolated QA enables `RIVAL_SAGA_ENABLE_VICTORY_ROAD_DRAFT=1` on its temporary server. **Do not enable this flag for a real Saga yet:** the saved Gate awaits reward eligibility/resolution and intentionally blocks leaving its window. The normal website has no draw button.

The server uses cryptographic RNG, stores the Gate and Shiny result once, and atomically writes `game.victoryRoad` with a new game version and a server-owned audit event. This ledger lives outside the client-writable `game.state`. A repeated request returns the same outcome, a second request cannot spend the same base entitlement, and concurrent retries are serialized by the server's synchronous read/validate/write section. Legacy state saves cannot forge the ledger, undo its source placement/results or advance past a pending draft. The endpoint returns no whole-game snapshot.

Still needed at this boundary: extra-roll grants, forfeitures, reward transactions, dedicated rollback/recovery, secure delivery of future private choices and result completion. Existing broader snapshot transport privacy remains unresolved elsewhere in the app.

## Boundaries already established

- Gym placement determines both distributions; Saga/Series placement is not a substitute.
- All trainers qualify after each Gym, including Gym 9, subject to explicit modifying effects.
- Rewards belong after finalized results, payouts and required post-payout procedures, before Shopping.
- `victory-road-catalog.js` contains the source weights; zero entries are real placement exclusions.
- `victory-road-runtime.js` requires explicit boolean eligibility for every candidate before the second draw. An absent integration is an error, never a reason to remove that slice and improve other odds.
- Randomness must be injected by the future authoritative server command. There is no implicit browser random source.
- Selection records pin result ID, player, placement and catalog revision, and have separate earned, Gate-selected and reward-pending stages. The selection library never claims that selecting a reward applies it.
- The Shiny check is independent of the Gate draw and is not repeated on the second spin. Applying the cosmetic result to an exact owned Pokémon still needs its resolver and sprite handling.
- Token Gate's second spin is the dedicated Roulette, not an extra generic wheel followed by Roulette. Its cascading spins are not additional full Victory Road rolls.
- Game Corner Chaos Table was cut; Victory Road Chaos Gate remains canonical.

## Next implementation order

1. **Extend the authoritative command boundary.** The base Gate draw, ledger, ownership, retry and stale-save protections are implemented behind the QA flag. Add extra-roll/forfeiture provenance, reward-stage transactions, dedicated rollback/recovery and private choice delivery. Apply no partial state on a rejected command.
2. **Shared reward adapters.** Extract existing development, inventory, acquisition, money, release/restore and status application into server-usable adapters. Preserve exact Pokémon identity, protection checks and existing ledgers. A reward transaction should produce its choices, effects and audit records together.
3. **Training / Discovery / Token.** Implement complete pools and eligibility before enabling their live draws. Read each child slice's detailed rules, especially Candy distribution, Day Care package and acquisition eligibility. Persist Token wheels and cascade queues; enforce placement value floors and avoid duplicate displayed Tokens where possible.
4. **Temporary privileges and next-Gym effects.** Centralize starts, expiry, Series boundaries, visit caps, closure rolls and stacking; make existing Action resolvers consult the same records. Do not add parallel copies of Frontier, Center or Ranger.
5. **Mastery / Sanctuary / Control / Roster.** Reuse customization legality and interaction protections, with automatic operations for multi-player effects. Snapshot eligible brought teams before ownership can change. Implement temporary loans and exact return ownership.
6. **Identity / Format / Risk / Chaos.** Complete Class/Perk lifetime and on-obtain behavior, private team-legality changes, post-preview edits, ballots, shared drafts, future-roll forfeitures and all-source cash modifiers. These gates depend on shared systems, not unanswered Victory Road design.
7. **Enable the live sequence.** Require complete eligibility and resolution support for the full weighted pool. Connect Live Referee choices, phase blocking, reward logging, persistence and explicit dependency-aware undo. Run effect-specific end-to-end QA before claiming completion.

## Integration map

| Gate | Weighted rows | Systems required before live rewards |
| --- | ---: | --- |
| Training | 11 | Development, Badge costs, Candies, natural tier, extra Actions |
| Discovery | 10 | Persistent Route populations, reveals, encounter/acquisition legality |
| Mastery | 10 | Injection lists, donor inheritance, releases, permanent exact-instance buffs |
| Token | 7 | Inventory catalog/value bands, Roulette, drafts, credit and cascades |
| City | 18 | Temporary personal Actions, location upgrades, duration/use lifecycle |
| Identity | 10 | Class uniqueness/lifetimes/on-obtain, Perk offers and replacements |
| Sanctuary | 9 | Protection resolver, personal Restrict exemptions, Unbans and restoration |
| Control | 12 | Canonical targeting, protection, curse/control operations and resources |
| Roster | 9 | Brought snapshots, permanent ownership, temporary loans and ballots |
| Format | 10 | Team-slot legality, hidden locks, preview changes and legal fallback |
| Risk | 9 | Choice/cash-out, future rewards, obligations, delayed payouts and retaliation |
| Chaos | 9 | League ballots, Modifiers, roster/Class/Perk redistribution and Route regeneration |

## Validation

`npm run test:victory-road` runs thirteen checks covering source-table parity, every weighted interval, placement restrictions, legality renormalization, unknown eligibility rejection, qualification timing including Gym 9, independent Shiny checks, serialization, repeat/stale transition rejection, default-disabled live draws, server authentication, host impersonation rejection, disk readback, concurrent retries and snapshot protection.

`npm run test:victory-road-browser` uses an isolated temporary server/game. It checks qualification display, Gate/placement browsing, unavailable outcomes, no gameplay mutation from browsing, reload, narrow layout and browser errors. These tests validate the foundation, draft persistence and panel, not reward delivery or complete website transport privacy.
