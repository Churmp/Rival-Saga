> **Authority: IMPLEMENTATION STATUS / VERIFICATION EVIDENCE**

# V0 — Victory Road catalog reconciliation

**Accepted for catalog/source inventory — 2026-11-21.** No reward resolver or natural draw rollout is certified. F4's accepted payment, correction and progression evidence is retained. F5 remains deferred until battle-format consumers require it.

## Findings and corrections

- Captured all 12 Gate pages, Chapter 12's nine framework pages, chapter index and cross-Gate decisions: **23 sources**, with URLs/edit metadata in [the snapshot](docs/sources/victory-road-v0.json).
- All 12 first-spin distributions and all **117 ordinary slice rows** match current Notion tables. The remaining **7 entries** are Token wheel reward kinds, not ordinary placement-weighted slices.
- Token Gate's old table was obsolete. Current definition: 12 persistent spaces, initially six normal Tokens and six independently generated Wildcards; duplicates allowed. Loads cost $2,500 each, maximum two, replacing a random normal space. Every landed space refills with a normal Token before additional spins. Wildcard generation is Double Spin 30%, Triple Spin 20%, Token Draft 15%, Token Vault 15%, Ditto Duo 10%, Token Contract 10%. Normal Token minimum values are $5k/$6k/$7k/$8k/$9k by placement.
- Removed obsolete Token slice weights from the active catalog, renamed Double/Triple Spin display names while retaining stable IDs, and marked the bespoke wheel mode. Generic selection now refuses this Gate instead of using false odds. Actual generation/loading/refill/cascade execution is future Token reward work.
- Updated stale Black Market Access and Total Embargo preview descriptions. The former grants an Unban Token with an optional $5,000 immediate Unban; the latter blocks all Tokens and voluntary player transactions, not a fictional negative-Token category.
- Preview retains the existing layout and shows Wildcard-generation odds explicitly, not misleading final-spin probabilities. Catalog revision is now `notion-2026-11-21`; old saved QA rolls are not silently reinterpreted under it.

## Sources and ownership

[All 124 reward entries](docs/VICTORY_ROAD_V0_SOURCE_MAP.md) have exactly one owner in the existing **83 bounded execution rows**, including V5 Game Master. Placement eligibility, direct detailed-page links and inline Gate contracts are mapped. Linked child details must be fetched at the owning batch; V0 does not claim every child page's full live eligibility/resolution has already been reviewed.

Source distinctions retained for later work:

- Direct VR rewards are not automatically Token activations. Control Gate expands target counts; Roster/Chaos rewards and Class Shuffle variants have separate contracts. General Class work stays separate.
- Full Recovery excludes no-op outcomes and provides a free same-Gate fallback if eligibility changes. Monotype must be satisfiable and rechecked at Team Building. Risk allows Cash Out; Mortgage forfeits only the following base roll, preserving extras. Formats, roster-size assumptions and source protections need their assigned checkpoints.
- V1 must pin each base/extra identity, placement and revision; persist one independent Shiny check per full roll; handle explicit base forfeiture without a fake completed reward; and integrate F4's completion gate. V2 owns actual grants/choices; V3 owns source-approved reroll responses.
- Still source-owned: the exact stronger-Token weighting above the mandatory value floors (Notion specifies the direction but no numeric formula), variable-size Roster Roulette, and unresolved consequence probabilities if detailed rules do not specify them. Ask at those batches, not by guessing or blocking V1 now.

## Evidence and limits

- `scripts/check-victory-road-sources.js`: exact current table parity plus one owner for each entry. Source capture is read-only; audit does not enable rewards.
- **15/15** runtime and HTTP tests: `artifacts/v0-verification.log`. Covers unchanged Gate weighting, stale/repeated transitions, Shiny and private draft boundaries; explicitly rejects generic Token selection.
- **1/1** production browser preview/reload: `artifacts/v0-browser.log`. All displayed wheel rules tested; players, Pokémon and log unchanged by browsing. Initial fixture reload warning was fixed by flushing fixture setup before observing the read-only preview.
- Syntax/documentation: `artifacts/v0-checks.log`.

No runtime saves changed, no full Token regression rerun, and no partial weighted pool enabled. **Next: V1 entitlement/stage lifecycle.** Stop at this inventory checkpoint.
