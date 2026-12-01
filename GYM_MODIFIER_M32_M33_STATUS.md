> **Authority: IMPLEMENTATION STATUS / ACCEPTANCE EVIDENCE**

# Gym Modifiers M3.2 + M3.3 — accepted controlled QA

**Accepted 2026-12-01.** TM Giveaway, Badge Grant, Item Rental and Move Tutor Day now resolve through the shared server-owned Gym Modifier boundary. Natural weighted generation remains disabled.

## Accepted behavior

- TM Giveaway independently saves one normal-catalog TM draw per Trainer and grants canonical TM inventory records.
- Badge Grant adds one real Badge Point for current-Gym Team Lock legality. Authoritative Battle Payout removes the temporary point before retaining the ordinary earned Badge; payment correction restores the pre-payout temporary state.
- Item Rental saves five distinct normal held-item results. Each authenticated Trainer may borrow one revealed item; duplicate choices are legal. Exact rental records disappear at Battle Payout and return on valid payment correction.
- Move Tutor Day allows each authenticated Trainer to choose one owned Active Pokémon and one normally compatible unowned TM move. The permanent exact-Pokémon move-access grant is enforced by the existing Team Lock access runtime.
- Commands are host-only for setup/undo and seat-authenticated for player choices. Saved receipts, RNG, pool identities and source records survive reload; exact dependent resources block unsafe undo.
- Live Referee uses compact active-Modifier cards, shared rental choices and trainer-first Pokémon/move selectors. Move data loads on demand instead of blocking ordinary opening rendering.

## Evidence

| Scope | Result |
|---|---|
| `node --test scripts/test-modifier-development.js` | **4/4**: saved pools/RNG, exact grants, authorization, compatible move validation, real access consumption, lifecycle and causal undo. |
| Focused M3.2 payment case in `scripts/test-gym-payment.js` | **1/1**: Badge/rental payout expiry and exact correction restoration. |
| M3.1–M3.3 plus payment, selection and Team access/validation regression | **61/61**. |
| `node --test --test-name-pattern="M3.1-MODIFIERS|M3.2-M3.3-MODIFIERS" scripts/test-token-browser.js` | **2/2**; the new M3.2/M3.3 flow applies all four effects, completes both player choices, reloads, verifies canonical state and checks browser errors. |
| JavaScript syntax checks | Changed browser, server, payment, command and test files pass `node --check`. |

## Next checkpoint

Implement **M4.1 + M4.2** together: Prize Money, Hazard Pay, Cost of Living, Sale Week, Knockout Bonus and Curse Bounty. Reuse authoritative payment and purchase inputs, pin ordering between overlapping price/payout modifiers, and keep historical results immutable.
