> **Authority: IMPLEMENTATION STATUS / VERIFICATION EVIDENCE**

# F4.2 — Payment correction and undo

**Accepted — 2026-11-21.** Bounded automatic payment reversal is authoritative and dependency-aware. F4.3 has not begun; F4 overall remains incomplete. [Original requirements](FOUNDATION_F4_STATUS.md) and [F4.1 evidence](FOUNDATION_F41_STATUS.md) remain in force.

## Verified behavior

- Host-only `/gym-payment` undo binds request, actor, Gym and payment. Stale/unauthorized commands fail without mutation. Concurrent retries reverse once; the old pay request cannot pay again after undo.
- New payments capture compact award inverses and dependency fingerprints. Undo restores only owned award fields, winner Tickets and compound Purge changes. It preserves Battle records, original payment/result evidence, unrelated history and original money rows; compensating money and audit rows are appended. Pending Momentum entitlements are cancelled with their source result.
- The existing results panel has a host correction button. After reversal, Battle results can be corrected and a fresh payment confirmed. Exactly one result remains active; every prior payment/reversal stays auditable. Ordinary snapshots and generic undo cannot erase that evidence.
- Later money transactions, Trainer/resource changes, reward consumption, effect decisions, post-payout procedures, Victory Road outcomes, Series settlement, later Gym/history changes and changed Purge participants block unsafe reversal. Properly reversed spending permits reversal again.
- Production Purge reversal restores its exact participants/marker without undoing its original Token declaration. Re-payment performs release once again. Normalization now preserves resolved statuses and `releasedByEffectId`; the prior reload bug recreated an active Purge marker and rejected the next save.

## Deliberate correction limits

[Chapter 14.6](https://app.notion.com/p/3ceee8471dea818496b6eae61e6738fe) requires minimal correction and preservation of known randomness. Payments that generated random Perk offers cannot be automatically unwound into a fresh draw. Saved Victory Road outcomes likewise block rewind. These require a Referee remedy preserving known outcomes, not removal of the gate or silent reroll. General outcome-preserving administrative repair is outside F4.2.

Payments written before F4.2 lack verified inverse records and fail safely with an explicit recovery message. No inverse is guessed, historical payout recomputed, or real save rewritten. Source-specific reward consumers remain F4.3/future source work; they must honor payment dependency contracts.

## Evidence

| Scope | Result |
|---|---|
| Focused new HTTP/command cases | 3/3 initially; compound Purge reversal case also passed independently. Included in final integration below. |
| Payment, Purge, opening/Event, VR, Series and existing undo integration | **49/49**, `artifacts/f42-integration.log`. |
| Real production payment/correction and Purge/reversal/re-payment, reload, retained history | **2/2**, `artifacts/f42-browser.log`; payment scenario includes backend restart. |
| Related Revenge release normalization | `artifacts/f42-release-neighbor.log`. |
| Syntax and documentation | `artifacts/f42-checks.log`. |

Initial browser failures are recorded in `artifacts/f42-purge-debug.log`: the Purge normalization defect caused a rejected save; the following scenario inherited its unsaved-page warning. The production fix passes both scenarios together. No failing case was excluded. Earlier unaffected F1/F2/E1/F3 and Token certification evidence is retained; no broad Token recertification was performed.

Next checkpoint: F4.3 production reward/progression boundary. Stop here until requested.
