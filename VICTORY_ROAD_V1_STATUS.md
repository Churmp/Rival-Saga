> **Authority: IMPLEMENTATION STATUS / VERIFICATION EVIDENCE**

# V1 — Saved entitlement and stage lifecycle

**Accepted — 2026-11-21**, for the source-owned entitlement/stage foundation. Natural draws remain disabled. Actual reward grants, Shiny recipient confirmation and reroll responses remain V2/V3; no grant or completion bypass was added.

## Verified contracts

- Authoritative Gym payment saves one base entitlement per Trainer, pinned to result, placement, Series/Gym and catalog revision. Retry cannot issue another copy. Legacy QA rolls can be adopted without changing their saved Gate, Shiny result or revision.
- Internal source adapters issue extra full rolls using a stable source/ordinal identity. They are not HTTP grant commands. Unstarted extras may be revoked by their owning source; started outcomes cannot be revoked into fresh randomness.
- A source can schedule forfeiture of the following Gym's base reward, including the next selected Series after Gym 9. The entitlement records explicit forfeiture provenance and consumes no Gate/Shiny randomness. Extras remain available. Multiple records targeting the same base do not fabricate additional future forfeitures.
- Starting a saved entitlement pins Gate and independent Shiny outcome once. Retries bind request, Trainer and entitlement. The player must finish a prior saved outcome before starting another. The source-only slice transition saves its legal pool and selected reward; it rejects stale sources, repeated selection, unsupported legality, old catalog revisions and generic Token-wheel selection.
- Pending Shiny decisions and reward delivery remain separate obligations. A terminal stage label alone does not satisfy a V1 roll with pending reward/cosmetic status. No timeout clears a result or grants another roll.
- Payment undo cancels unstarted base entitlements without deleting history and restores an applied forfeiture obligation for the corrected payment. Later extra grants must first be reversed through their source; any started roll still blocks payment undo.
- F4 Shopping/Series boundaries recognize proven base forfeiture while still requiring all extras and pending choices. Missing or fabricated forfeiture evidence does not satisfy the base obligation.
- Shared game serialization omits the entire private ledger. Authorized readback returns only the selected controlled Trainer's records. Demo host access uses existing explicit controlled-seat rules and does not expose genuine opponents' records.
- Existing Victory Road preview has one click-to-read saved-roll summary. No polling or full-state fetch was added. Actual reward selection UI belongs to V2; all ordinary draw restrictions remain intact.

## Evidence

| Scope | Result |
|---|---|
| Runtime, source lifecycle, HTTP, payment, Purge, Series and undo integration | **54/54**, `artifacts/v1-integration.log`. |
| Additional independent extra-roll Shiny case | **1/1**, `artifacts/v1-extra-shiny.log`. |
| Production payment/restart/readback/correction, Purge, phase progression and Token preview | **4/4**, `artifacts/v1-browser.log`. |
| Changed-JS syntax and docs | `artifacts/v1-checks.log`. |

Early integration exposed a private-key serialization collision with F4's public `victoryRoad` reason string. Renamed that public field to `victoryRoadReason` in server/client/tests; did not expose the private ledger. Preserved the existing duplicate-stage error contract after its assertion caught wording drift. No failures excluded.

## Handoff

V2 must implement the first real reward transaction and pending reward/Shiny choices through trusted receipt-bearing commands. The internal `select` adapter is not a public eligibility or reward-award API. Terminal fixtures in lifecycle tests represent that future authority, not current reward completion. V3 then owns Reroll responses. Future source producers must call the entitlement adapters, retain source identity and respect correction dependencies.

The V0 source inventory and F4 evidence remain retained; only affected guarantees were rerun. No real saves changed and no Class work began. Stop at V1 acceptance.
