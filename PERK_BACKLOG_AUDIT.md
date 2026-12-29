> **Authority: IMPLEMENTATION STATUS**
> Generated from the current catalog and shared matrix. Refresh with `node scripts/audit-perk-backlog.js --write`.

# Perk implementation audit

Active Perks — **152** (71 Silver, 51 Gold, 30 Crystal). 15 additional identities are excluded from fresh offers.

The [shared matrix](EFFECT_MATRIX_AUDIT.md) covers 150 of 167 Perk identities. The 17 unbound entries split into 13 excluded from fresh offers, 1 held for ongoing work and **3 review candidates**.

**Active catalog** — 148 with matrix entries, 2 without an identified Perk activation, 1 with partial work and 1 held separately. Matrix coverage alone does not certify complete gameplay.

**Implementation or verification underway** — Lucky Break (`lucky-break`).

Pending Presence reviews among candidates — 0. Presence is a separate check, so these counts are not additional Perks.

## Outside the queue

**Active work** — Tax Collector (`tax-collector`). Recheck with the owner before taking over.

**Excluded from fresh offers** — A Bigger Blacker Market (`a-bigger-blacker-market`), Class Training (`class-training`), Legal Team (`legal-team`), Magical Cups (`magical-cups`), PC Pass (`pc-pass`), RNJesus (`rnjesus`), Safari Guide (`safari-guide`), Shop Plug (`shop-plug`), Storage Upgrade (`storage-upgrade`), Super Soldier (`super-soldier`), TM Plug (`tm-plug`), Token Minimalist (`token-minimalist`), Wheel Shark (`wheel-shark`). The retired Market ID is separate from the bound redesign. Breeder Pass and R&D Trial already have legacy-use bindings.

## Review queue

The [Track C review](PERK_TRACK_C.md) records approved rulings. Implementation notes reflect a manual source and test review. Refresh those notes when work starts or coverage changes. Similar Tokens, rewards, Events and Classes do not establish a Perk activation.

### Token declarations and restrictions (1)

| Perk | Catalog ID | Review | Presence |
| --- | --- | --- | --- |
| Reroll | `reroll` | [Three free uses](RULEBOOK.md#reroll-perk) pending. Existing Token and source-specific rerolls are independent. | not-applicable |

### Opening, economy and random results (2)

| Perk | Catalog ID | Review | Presence |
| --- | --- | --- | --- |
| Champion's Path | `champion-s-path` | [Ruling approved](RULEBOOK.md#champions-path), implementation pending | not-applicable |
| Lucky Break | `lucky-break` | [Routes, Class wheels, Victory Road, Momentum, Perk Offers, Battle Box retrievals, Dark Sage, Bulletin and Graveyard](PERK_IMPLEMENTATION_PLAN.md) implemented, other random sources pending | not-applicable |
