> **Authority: IMPLEMENTATION ARCHITECTURE**
> [RULEBOOK.md](RULEBOOK.md) and the applicable Class and reward rules govern eligibility.

# Dirty Tricks targeting handoff

## For Classes C

The [server contract](declaration-targets.js) is available. [Scrap Metal](class-scrap-metal.js) and [Stick-Up](class-stick-up.js) are working callers. See the [declaration inventory](DECLARATION_TARGET_AUDIT.md) for other sources. No need to reopen previously accepted migrations.

1. Choose a supported selection shape. For a new Class ID, give A the Class registry ID, the fields that uniquely identify each option, which fields must differ across picks, and the field naming the affected owner. Record the request in your queue. Own the source-specific rules, timing, UI and tests.
2. Build the eligible candidate list from the server at the source's normal window. Use `canExtend(state, playerId, classId, candidates)` to offer Dirty Tricks. This only checks the Rival allowance and distinct options. Keep separate costs and conditions in the source.
3. Authenticate, validate request shape, check retries and version, then rebuild the candidates. Call `prepare(state, playerId, classId, candidates, picks, paired)` with ordered minimal selections and a boolean. Null rejects the declaration. Success returns `{rows, owners, infamy}`. Rows are the matched server options in selection order. Owners are unique in first-selection order. Infamy is a quote or null for a single use. Never send these internal rows unfiltered to a client.
4. Apply the original source's payment sequence on its transaction copy. Commit a non-null quote once with `class-rival-infamy.commit(next.state, infamy)`. Retain the quote with the original declaration and preserve existing receipt, response and undo paths. Use the exact target identities for individual defenses. Use the deduplicated owner list for owner-based costs when the rules call for that.
5. Spotlight inherits the paid count. Revalidate the replacement picks with `select(classId, candidates, picks, paired)` alone. Quick Change follows its own fresh declaration rules. Never charge the Actor the original Rival's cost.

| Class ID | Server candidate fields | Pick fields | Pair constraint |
| --- | --- | --- | --- |
| mechanic.scrap-metal | pokemonId, trainerId | pokemonId | Different Pokémon, same owner allowed |
| rocket-grunt.stick-up | ownerId, inventoryId, cost | ownerId, inventoryId | Different visitors and inventory records |

For variable or compound selections, keep the source's existing validator. After it approves an extra selection, `payment(state, playerId, {dirtyTricks:true})` quotes 2 Infamy with the same Class and suppression checks. Reject a missing quote. This helper does not grant eligibility. Fully Paralyzed's defeated opponents and resources, Graveyard Rite tiers and Victory Road's reward limits still need their own validation. Track C can keep implementing these independently.

## Token integration

The Referee uses `token(definition.id, draft.choiceKind)` with internal declaration IDs. It supplies the selection shape, ordinary target count and any specific paired protection scope. The ordinary source can allow fewer picks. A missing contract rejects the modifier. Spider Web has its own contract under Arena Trap. Mystic Foresight remains excluded. The ordinary source still owns legal windows, additional guesses, candidate pools, subtype checks, responses and consequences.

Use the same payment quote for a validated Token draft. When Trash Talk and Dirty Tricks combine, both abilities must be available and one combined payment covers the declaration. Continue to use [existing Infamy reversal](class-rival-infamy.js) and receipt checks. Declaration identity, affected recipients and actual losses can differ after redirection or protection.

## Adding coverage

Run `npm.cmd run test:targets` for candidate matching, payment, takeover and the browser's Token option list. Run `npm.cmd run audit:targets` to check matrix IDs, source and test paths, protection scopes and direct payment references. When a source changes, review the [audit mappings](scripts/audit-declaration-targets.js) and regenerate the inventory with `npm.cmd run report:targets`. An indirect payment or a new source without a payment call can escape the scan.

Each source still needs its own test through the real command. Include an invalid second choice with no spend, the valid pair, independent protection outcomes, retry after reload and host undo. Exercise the single use and any applicable takeover separately. A successful registry check alone provides no evidence that a consequence resolves correctly.
