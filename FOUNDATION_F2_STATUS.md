> **Authority: IMPLEMENTATION STATUS / VERIFICATION EVIDENCE**

# F2 — Modifier catalog and selection foundation

**Accepted for the bounded F2 selection foundation.** The user-confirmed empty-pool rule is implemented and verified. Natural generation remains disabled. F3, Events and individual Modifier consumers have not started.

## Delivered

- `modifier-catalog.json`: 148 literal stable IDs and definitions, 43 Common / 63 Uncommon / 38 Rare / 4 Very Rare; 10/6/3/1 weights; separate earliest-Gym values, duration metadata, subsystem/ownership tags, 12 City Festival entries and their facilities, four Monotype Support entries, canonical symmetric hard conflicts and named integration handlers. Handler names are contracts, not claims that their consumers exist.
- `modifier-selection.js`: one durable saturation attempt per step using 80/80/70/45/25/10/2%, without a gameplay count cap. Current top-level assigned instances include resolved immediate awards, forced effects and carryovers; nested effects do not increase load. Same-Gym nonstackable duplicates are excluded, without Series-wide repeat protection.
- True static conflicts and explicit one-way no-op suppression are enforced. Dynamic legality is a typed provider contract: `eligible` with complete legal parameter tuples, `ineligible` with a rule reason, or `unsupported`. Any unresolved provider blocks selection across the full pool; it is never silently removed to renormalize the odds. Owning M/F batches supply real roster, format, resource, target and prevention consumers.
- Campaign selection uses its 25% support lane and normal relative weights, falling back to the normal lane when support is unavailable. Activated rule context and Campaign state are committed before the next attempt; setup can remain pending. No player rewards are applied by this kernel.
- All saturation/selection/parameter draws, pools, reasons, selected identities, rule-context changes and revisions are retained. Failed activation commits no partial context/instance and retries reuse saved draws. A blocked attempt can resume with a repaired integration without receiving another random outcome.
- `modifier-generation-commands.js`: internal host/Demo-only adapter with versions, command-bound receipts and one generation per Gym. The returned private ledger is persistable through the existing game record store. It does not install a public endpoint, add UI, change F1's command path or enable random generation. F3 owns orchestrator integration, authoritative context/carryover inputs, delivery protection and phase progression.

## Acceptance checklist

- [x] Catalog parity, frequencies, minimum Gyms, ownership and City Festival/Support metadata.
- [x] Saturation and weighted interval boundaries; no hard count cap.
- [x] Hard conflicts, allowed overlaps, one-way suppression, duplicate filtering and legal parameter tuples.
- [x] Carryover/top-level/nested load and resolved immediate instances.
- [x] Campaign lane, fallback and immediate rule ordering before subsequent draws.
- [x] Atomic failure, serialized recovery, replay-safe receipts and unchanged player resources.
- [x] Successful-add/empty-eligible-pool generation stops without an award, extra draw or host decision; verified across reload and recovery of a previously blocked attempt.

**User ruling applied:** when saturation succeeds but no legally eligible Modifiers remain, generation completes with `empty_eligible_pool`. The successful check and history remain saved. Unsupported integrations still block rather than masquerading as legal exclusions. This ruling does not invent a cross-lane fallback when a selected Campaign lane is empty but legal Modifiers remain in another lane; that distinct case remains fail-safe for the Campaign integration owner.

## Evidence and retained guarantees

`node --test scripts/test-modifier-selection.js`: **14/14 passed**, [run log](artifacts/f2-selection.log). Covers the catalog against the fetched snapshot, probability boundaries, every declared conflict pair, suppression direction, campaign ordering, legal target tuples, load invariants, provider failures and disk-backed receipt/reload behavior. Fake providers in these tests represent owning integrations explicitly; their passing tests do not certify those Modifiers' gameplay effects.

All three added JavaScript files passed `node --check`. No browser scenario is appropriate yet: F2 adds no production player path or UI, and no effect is being labeled `verifiedComplete`. F1 browser/HTTP evidence, Token B1–B7 certification and performance evidence remain valid; their code paths were not changed or rerun. No runtime data or Notion pages were modified.

Sources: [Chapter 11](https://app.notion.com/p/3dcee8471dea8199a86efedb47f06a53), [11.A implementation specification](https://app.notion.com/p/3deee8471dea8138b2ebc7ee682e94c8), [retained catalog snapshot](docs/MODIFIER_F2_NOTION_SNAPSHOT.md). Connector metadata reports the source snapshot as 2026-10-01; it was fetched for this implementation on 2026-11-20, not asserted to have been edited that day. Explicit user rulings still override it.

Stopped at F2 acceptance. Natural rollout remains unavailable until the full applicable pool has real integrations; no reduced-odds release is authorized. The final focused suite passed 14/14 after the ruling, changed-JavaScript syntax checks passed, and prior unaffected F1/Token evidence is preserved.
