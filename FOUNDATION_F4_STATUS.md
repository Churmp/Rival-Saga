> **Authority: IMPLEMENTATION STATUS / VERIFICATION EVIDENCE**

# F4 — Results, payout and reward boundaries

**Current checkpoint update, 2026-11-21: [F4.3 accepted](FOUNDATION_F43_STATUS.md). F4's bounded foundation is closed.** [F4.1](FOUNDATION_F41_STATUS.md) payment and [F4.2](FOUNDATION_F42_STATUS.md) correction evidence are retained. Actual Victory Road/Event/Momentum reward delivery remains source-owned work, not certified by boundary fixtures. The earlier progress/ruling requests below are historical evidence, superseded by these acceptance records.

**In progress, not accepted — 2026-11-20.** Inspection exposed the larger scoring/payment authority dependency anticipated by F4's scope clause. The original acceptance requirements remain intact. No historical result was recomputed, no runtime save changed, and no natural Victory Road rollout enabled.

## Implemented boundary fixes

- `post-payout-boundary.js` reads current required procedures, pending Purge and the private E1 post-payout queue. It does not mutate or pretend to resolve them.
- Victory Road qualification and draft-start commands reject pending Purge/post-payout Events. Snapshot attempts to enter Victory Road/Shop or escape to another Gym/Series cannot erase the blocker in the same request. Series transition preview also checks the private queue.
- Saved Victory Road rolls protect their complete finalized source result, including other Trainers' placements and payout fields, rather than just the rolling Trainer's rank. Generic undo now checks these dependencies as well as ordinary snapshot writes.
- Terminal procedures release the boundary. Victory Road-timed Events retain their own later window and do not masquerade as pending post-payout work.

## Evidence

- **23/23** focused Victory Road HTTP, Purge, Series finalization and undo tests: `artifacts/f4-boundary.log`. Covers ownership, no-spend rejection, concurrent draft retry, persisted readback, forged source/phase writes, private Event blockers and terminal/deferred procedure handling.
- Initial new test failure was a malformed fixture: its private Event ledger omitted the required `evaluations` array. Fixed the fixture; E1 production code was not changed. No outstanding failed test from this slice.
- Syntax/documentation checks and opening/Event guard neighbors are recorded in `artifacts/f4-checks.log` and `artifacts/f4-opening-neighbors.log`.
- No new UI was added. This is HTTP/command boundary evidence, not F4 production player-flow acceptance.
- F1/F2/E1/F3 and Token evidence remain retained. Existing passing tests are not evidence that the missing payout transaction is authoritative.

## Why the remaining work is larger than a transition wrapper

1. `app.js` still calculates and applies Gym results in `calculateGymResults`, `applyGymResultToPlayers` and `finalizeGymResults`. The browser changes balances, Momentum, Saga Points, Series performance, Badge Points and pending Perk awards together, then uploads a snapshot. No dedicated authoritative Gym payout receipt exists.
2. Re-finalization calls `restoreGymResultUndoData`. The legacy undo bundle can restore entire money-ledger/Perk/state collections. Reusing it behind a new endpoint without dependency separation could overwrite later valid work; merely freezing the final result does not make payment exact-once.
3. Purge is already server-resolved at the payout boundary; its accepted release/undo implementation should be reused. The payment transaction must commit atomically with the appropriate boundary effects and preserve their undo ownership.
4. Victory Road currently has a QA-only Gate draw and no full reward completion path. F4 must enforce required entitlements without claiming that the V batches' reward resolvers exist, or adding a fake completion bypass.

F4's original plan explicitly says: **“Scope further if inspection exposes a larger scoring-authority migration.”** This record applies that provision; it does not lower the acceptance bar or mark F4 complete.

## Bounded remaining execution checkpoints

| Checkpoint | Scope and completion criteria | Focused verification |
|---|---|---|
| F4.1 — Authoritative Gym result/payment | Reuse existing result data and established scoring rules through a dedicated authenticated command. Validate source battles/official result, freeze payment inputs, commit all current awards exactly once, retain individual money/history entries and integrate existing Purge handling. Keep battle reporting UI and general Class/Perk implementation separate; represent unsupported required source work explicitly. Preserve already finalized historical results without repaying them. | Server calculation/payment cases; unauthorized/stale/duplicate requests; failure atomicity; reload/restart; ordinary and Gym 9 payouts; pending input effects. |
| F4.2 — Corrections and undo dependencies | Separate immutable result/payment evidence from reversible award changes. Reject corrections after dependent post-payout work, Victory Road entitlement use or later spending unless those dependencies have been properly reversed. Never restore unrelated whole-history collections. | Exact-once reversals/retry; intervening spend/result changes; preserved history; existing Purge undo; entitlement and Series dependencies. |
| F4.3 — Production sequence and final F4 acceptance | Connect result/payment → required post-payout work → Victory Road → Shop to existing controls. Require all base/additional entitlements, preserve pending future-owned rewards, retain Gym 9 Shop before Series transition. Finish an effect-specific production browser flow and relevant integration checks. | Actual controls, reload, pending Event/Purge blocks, authoritative phase-forgery rejection, incomplete reward blocks and Gym 9 boundary. Completed reward test fixtures prove the boundary only, not future reward resolvers. |

## F4.1 work in progress — 2026-11-21

**Current ruling status: Gym ties resolved and implemented; only Momentum threshold selection remains unanswered.** The following initial progress paragraph is historical; see the dated update below for current evidence.

**Not accepted; two requested gameplay rulings are pending.** The authoritative standard payment calculation/command and connected finalize-button transport are implemented provisionally. Server-owned receipts bind actor/request/Gym; all recipients commit together; historical results are refused rather than repaid. Fixed placement salaries replace the legacy automatic $500-per-Gym increase. Winner Legacy Ticket, current Saga Point/Badge/Momentum awards and existing earned Perk offer generation are included. Purge uses its existing resolver in the same candidate transaction. New payment records retain source battles, individual money rows and change evidence for F4.2; new-payment undo remains unavailable until that checkpoint. Existing legacy undo retains its old path unless a new payment depends on it.

Current evidence: four focused payment HTTP tests plus eight existing Purge tests pass (**12/12**, `artifacts/f41-current.log`). Tests cover unauthorized/stale/incomplete/pending-input/overflow rejection, concurrent exact-once grant, private receipt omission, historical payment preservation, fixed Gym 9 amounts and result/source/history guards. This is preliminary evidence, not full acceptance. Syntax/documentation evidence: `artifacts/f41-checks.log`.

### Updated Gym ruling applied — 2026-11-21

Notion 1.4 now defines record → head-to-head/mini-table → total differential → genuine shared Gym rank. `gym-placement.js` supplies the same competition ranking to server payment and browser preview. All shared first-place Trainers receive their full rewards and Legacy Ticket; skipped ranks receive no separate award. Series/Saga tiebreak code is unchanged. **6/6** payment/ranking tests (`artifacts/f41-ties.log`) and **1/1** actual browser preview/finalize/reload (`artifacts/f41-browser.log`) pass. The initial browser failure exposed a missing static-script allowlist entry; fixed and rerun successfully. The earlier tie blocker below is resolved. Momentum thresholds remain unresolved, and the other F4.1 integration checks remain outstanding; this is not F4.1 acceptance.

Original ruling requests (status superseded by the update above):

1. **Gym ranking:** 1.4 leaves the final record+differential tie unresolved; the old client instead uses head-to-head before differential and eventually roster order. Asked whether the authoritative order is wins → differential → competitive tiebreak, or wins → head-to-head → differential → competitive tiebreak. Pending that answer, any equal-win ranking fails safely with no payment; no arbitrary roster-order fallback is used.
2. **Momentum reward thresholds:** 3.2 explicitly leaves cumulative 2/3/5 rewards versus highest-reached-only unresolved. A paid result retains each eligible Trainer's final Momentum and an `awaiting-rule` reward check; no reward is falsely resolved or silently discarded. Threshold choice and subsequent required-reward gating still need implementation after the answer.

Remaining F4.1 verification: exact new-payment/Purge atomic integration and rollback-on-failure, streak/Series-leader catch-up cases, Perk threshold retention, actual finalize UI and backend restart, and impacted snapshot/legacy browser fixtures. The old Purge browser fixture directly uploads a new result; it will need a trusted historical fixture or the new payment path rather than weakening the new authority guard. No browser acceptance or F4.2 implementation is claimed.

Next action: apply the two rulings, finish current payment integration and verification, then record F4.1 acceptance. Preserve F1/F2/E1/F3 and earlier F4 boundary evidence; only relevant changed-path evidence needs renewal. Do not start F4.2 or redesign Battle reporting.

Additional sources: [3.2 Momentum](https://app.notion.com/p/3ceee8471dea81fc82f7db2764ab51fd), [1.4 Placements & Winning](https://app.notion.com/p/3ceee8471dea81fa90a9e6352b63f5c5), [3.8 Saga Points & Placement](https://app.notion.com/p/3dcee8471dea816a8e27dde458591887), fetched 2026-11-21. The earlier boundary review did not cover these unresolved scoring/reward details.

## Sources checked this turn

- [2.7 Victory Road Window](https://app.notion.com/p/3e1ee8471dea8175a23adfbf55c29b72), edited 2026-10-01: payout-input effects before payment; remaining End-of-Battle work defaults to after payment; required rewards before Shop. This newer explicit timing takes precedence over older 6.6 wording.
- [6.6 Battle Results](https://app.notion.com/p/3ceee8471dea81e1b998c85507a02e97), edited 2026-09-22: finalized result is the downstream source; corrections follow Chapter 14.
- [6.7 Battle Payouts](https://app.notion.com/p/3ceee8471dea819d95dae104b21c315c) and [3.1 Money & Payouts](https://app.notion.com/p/3ceee8471dea816d94a1d88b69137a62): $1,250 win / $500 loss, placement $4,000/$3,500/$3,000/$2,500/$2,000, no automatic Gym-number salary increase.
- [Original F4 acceptance](FOUNDATION_DEPENDENCY_REVIEW.md) and [F3 accepted evidence](FOUNDATION_F3_STATUS.md).
