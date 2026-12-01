> **Authority: IMPLEMENTATION STATUS / ACCEPTANCE EVIDENCE**

# Gym Modifiers M4.1 + M4.2 — accepted controlled QA

**Accepted 2026-12-01.** Prize Money, Hazard Pay, Cost of Living, Sale Week, Knockout Bonus and Curse Bounty now resolve through authoritative economy consumers. Natural weighted generation remains disabled.

## Accepted behavior

- Prize Money adds a saved flat $1,000 to each Trainer's Rival Battle payout after the ordinary salary, win/loss and Momentum calculation.
- Hazard Pay reads the canonical current-Gym Modifier Load and adds $500 per top-level Modifier to every Trainer's saved payout.
- Knockout Bonus derives each Trainer's $150-per-KO award from the exact immutable Rival Battle records used by Gym payment. The saved result and money ledger retain the per-effect breakdown.
- Cost of Living and Sale Week adjust positive cash prices charged by Action locations by +$500 and −$500 respectively. Existing service-specific discounts and credits resolve first; the Modifier adjustment applies to the resulting cash price, clamps at $0, and leaves normally free services free. If both effects are active, they cancel.
- Price enforcement is shared by Department Store purchases, Frontier training, Pokémon Center services, Ranger Base, Game Corner entry, temporary Action destinations, Route Extra Encounters and Ball recovery. Department Store sales, rewards and the ordinary Shop Phase are not Action-location charges.
- Curse Bounty pays $1,500 on the first player-controlled removal of that Trainer's own active Curse. The current real consumer is Pokémon Center treatment; automatic/global cleanup is excluded. Exact-once identity, money history and treatment undo are retained together.
- Setup/undo remains host-owned and Demo-only. All six effects expire at Battle Payout; payment correction restores the exact active instances and saved awards. Controlled setup now contributes to canonical Modifier Load.

## Evidence

| Scope | Result |
|---|---|
| `scripts/test-modifier-economy.js` | Controlled eligibility/retry/undo, price ordering/clamp, Load/KO payout evidence, exact-once Curse Bounty and reversal. |
| Focused Gym payment case | All three payout effects commit saved breakdowns, expire atomically and restore on correction. |
| Pokémon Center integration case | First qualifying cleanse pays once; a second cleanse does not; reverse-order treatment undo restores Curse, balance and award identity. |
| Action location regression | Department Store, Frontier, Center, Ranger, Game Corner and Action completion suites retain their existing no-Modifier behavior. |
| Production browser flow | Applies all six effects from Live Referee, reloads compact UI/state and verifies private effect-ledger persistence without browser errors. |

## Next checkpoint

Implement **M4.3 Curse Insurance** as its own bounded checkpoint, reusing the authoritative Curse/removal and payout boundaries without broadening into M5 facility discounts.
