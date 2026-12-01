> **Authority: IMPLEMENTATION STATUS / VERIFICATION EVIDENCE**

# F4.3 — Reward progression boundary

**Accepted — 2026-11-21.** F4's bounded result/payment → post-payout → Victory Road → Shopping foundation is closed. This does **not** certify natural Victory Road automation, unimplemented Event procedures or Momentum reward consumers. [Original F4 requirements](FOUNDATION_F4_STATUS.md) and the source-owned checkpoints in [the dependency review](FOUNDATION_DEPENDENCY_REVIEW.md) remain intact.

## Delivered

- Existing advance controls check a small host-only `/gym-payment` GET before changing local phase. Missing payment, pending interactions, Purge, post-payout Events and unfinished rewards explain the blocker without dirtying the browser or producing a save conflict. No new polling/full-state delivery was added.
- Server snapshot and generic undo boundaries independently enforce the same conditions. Client edits cannot skip payment, erase pending work while advancing, fabricate private reward completion, or enter Shopping before required rewards finish.
- Each Trainer needs a completed source-bound base Victory Road roll. Additional started rolls and registered private entitlements must finish; forfeiture is accepted only from a private entitlement record, never a client assertion. Pending Victory Road-timed procedures and Momentum Wheels also block Shopping. V1 still owns entitlement creation, legal forfeiture and source-specific resolution.
- Next-Action and Firesale entitlements remain saved with the original payment. This boundary neither drops them nor pretends to deliver them.
- Gym 9 cannot bypass Shopping. New-payment Series finalization checks base/additional rewards and Momentum choices as well as its existing final-Shop/settlement/carryover requirements.
- F4.1 payment and F4.2 append-only correction/undo continue to work through real browser reload and Purge release/reversal/re-payment.

## Verification

| Scope | Evidence |
|---|---|
| Payment, progression, Purge, opening/Event, VR, Series and undo integration | **52/52**, `artifacts/f43-integration.log`. |
| Production advance controls, payout, VR entry, blocked Shopping, reload, completed-fixture Shopping entry; retained payment/Purge correction flows | **3/3**, `artifacts/f43-browser.log`. |
| Changed JavaScript syntax and documentation | `artifacts/f43-checks.log`. |

Completed reward receipts are **trusted test fixtures only**. They verify exit integration, not future reward resolvers. Production still has no reward-completion bypass and natural VR draws remain disabled.

Two test adjustments were necessary: the HTTP snapshot fixture initially sent private Route state instead of the delivered projection; it now round-trips the public GET correctly. The earlier Momentum test expected its blocker before missing VR rewards; it now supplies completed VR fixtures so it continues to isolate the Momentum gate. No production permission was loosened and no failure was excluded.

## Retained obligations / stopping point

- V0/V1 and reward families own full-pool reconciliation, base/extra/forfeiture lifecycle and actual reward resolution. Their commands must preserve this boundary and payment dependencies. The provisional entitlement reader is an integration contract, not V1 acceptance.
- Event source checkpoints own resolving scheduled procedures. Momentum Wheel, next-Action and Firesale consumers remain future source work. A game with an unresolved required reward correctly stays pending.
- Earlier F1/F2/E1/F3, unaffected Token evidence and F4.1/F4.2 evidence are retained. No broad Token recertification or runtime save edits occurred.
- Stopped at F4.3 acceptance; no F5, Event, Class or Victory Road reward implementation started.
