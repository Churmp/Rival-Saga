> **Authority: IMPLEMENTATION STATUS / VERIFICATION EVIDENCE**

# F4.1 — Authoritative standard Gym payment

**Accepted 2026-11-21 for standard Gym payment and durable reward entitlements. Stop before F4.2.** This does not accept F4 overall or claim delivery of future Momentum/VR/Class reward consumers.

## Verified contract

- Authenticated host `/gym-payment` computes from saved current-Gym Rival Battle records. It rejects incomplete/duplicate/invalid matchups, stale requests, pending interactions/input procedures and invalid monetary values. Client amount/placement fields do not determine the result.
- `gym-placement.js` is shared by browser preview and server. Only current-Gym battles count. Record → initial tied-group head-to-head/mini-table → overall Gym differential → competition-ranked shared placement. No recursive head-to-head reset for a smaller subset, roster-order tiebreak or extra battle. Every shared winner receives full first-place money, Saga Points and a Legacy Ticket.
- Fixed placement money, win/loss payout, Momentum decay/gains, top-two streaks, current-Series points-leader catch-up, Saga/Series points, normal Badge awards and existing Perk threshold offers commit once. Gym 9 preserves Badge/purchase counters for final Shop. Removed the legacy automatic Gym-number salary increase; historical payments are not recalculated or repaid.
- All reached Momentum thresholds create source-bound pending entitlements: 2 Wheel after VR, 3 extra next Action, 5 following-Shop Firesale. Retry retains identical entitlements without spending Momentum. An unresolved Wheel blocks Shop/Gym/Series escape. Entitlements are not fake completed rewards.
- Purge uses the existing authoritative resolver in the same candidate transaction. Missing source/participant evidence fails the whole payment without partial money or releases. Historical Battle target capture remains source-validated.
- Private `gymPayments` retains source battles, per-player before values, monetary rows, result, request receipts and Purge changes; ordinary delivery omits it. Command responses reuse compact authoritative updates. Existing logs/history are retained.
- Linked client snapshots cannot mint/replace results. Saved payment results, source battles and ledger/history rows cannot be erased through ordinary saves or generic undo. Existing pre-payment historical undo retains its legacy dependency path. **New compound-payment correction/undo is intentionally unavailable pending F4.2**, with its evidence retained for that work.
- Existing finalize UI invokes the authoritative command. Browser reload and actual backend restart retain one payment and its rewards. No runtime data was edited.

## Evidence

| Check | Result |
|---|---|
| Payment + Purge + F1/F3 opening + E1 server + VR boundary + Series finalize + undo suites | **46/46**, `artifacts/f41-integration.log`; 11 payment cases include cumulative thresholds, current-Gym mini-tables, partial ties, shared full rewards, streak/catch-up, exact-once Perk offers, payment/Purge atomicity and immutable evidence. |
| Production payment/restart and production Purge/payment/reload | **2/2**, `artifacts/f41-browser.log`. Payment preview rerun after the Series-leader preview correction: **1/1**, `artifacts/f41-preview.log`. |
| Syntax and documentation | `artifacts/f41-acceptance-checks.log`. |

The original new-payment browser exposed the missing static-script allowlist entry; fixed. The older Purge browser fixture uploaded a synthetic payout snapshot, which the new authority correctly rejects. It now uses real payment and checks combined release evidence; legacy Purge undo remains covered by its unchanged eight focused cases. Compound new-payment undo is explicitly F4.2, not certified by the older browser's prior undo pass. No failures were excluded from the current runs.

F1/F2/E1/F3, prior F4 boundary checks and unaffected Token evidence remain retained. F2's unchanged 14-test selection evidence was not rerun. This is not another broad Token certification.

## Remaining ownership

- **F4.2:** dependency-aware correction/refund/undo of the new compound payment.
- **F4.3 and source-owned reward work:** required reward resolution and VR/Shop orchestration. Momentum Wheel outcomes, next-Action consumption and Firesale discount consumption remain unimplemented consumers; the saved pending entitlements must be used, never silently dropped or duplicated. The Wheel cannot be skipped to enter Shop.
- **Class/Perk/Modifier source checkpoints:** nonstandard payout rates and result-triggered abilities must register/resolve their payout inputs before payment. This checkpoint implements standard economy plus existing earned Perk offers; it does not certify all Class/Perk payout abilities. Explicit pending payout-input procedures already reject payment.
- Normal Victory Road rollout remains disabled. No new reward completion bypass exists.

Sources: [1.4 updated Gym tiebreaks](https://app.notion.com/p/3ceee8471dea81fa90a9e6352b63f5c5), edited 2026-11-21 14:22 UTC; [3.2 Momentum](https://app.notion.com/p/3ceee8471dea81fc82f7db2764ab51fd) plus Steven's cumulative-threshold ruling; [local rule priority](RULEBOOK.md); [original F4 checkpoints](FOUNDATION_F4_STATUS.md).
