> **Authority: IMPLEMENTATION STATUS / ACCEPTANCE EVIDENCE**

# Gym Modifiers M3.1 — accepted controlled QA

**Accepted 2026-12-01.** Encounter Grant, Reroll Grant and Token Drop now resolve through a host-only, server-owned Gym-opening command. This checkpoint does not enable natural Modifier generation or a reduced weighted pool.

## Accepted behavior

- Encounter Grant gives every Trainer one canonical Extra Encounter Token; Reroll Grant gives every Trainer one canonical Reroll Token.
- Token Drop independently saves one server RNG result per Trainer and grants from the normal purchasable, non-retired Token catalog at a listed price of $3,000 or less.
- Grants use stable source and inventory identities. Request receipts make retries exact-once; private effect ledgers are omitted from ordinary delivery.
- Host undo removes only the exact unspent grants. Used, moved or otherwise missing awards block undo until dependent work is reversed.
- Public Modifier instances and audit rows are snapshot guarded. Live Referee exposes compact Demo apply/undo controls during Gym opening.

## Evidence

| Scope | Result |
|---|---|
| `node --test scripts/test-modifier-resource-grants.js` | **3/3**: authorization, Demo/timing/version gates, legal Token pool, saved RNG, exact league-wide grants, retries, reload/delivery, causal undo and snapshot protection. |
| `node --test --test-name-pattern=M3.1-MODIFIERS scripts/test-token-browser.js` | **1/1**: production UI apply for all three effects, compact reload, visible undo, exact inventory reversal and browser-console check. |
| JavaScript syntax checks | `app.js`, `server.js`, command module, shared grant primitive and focused test pass `node --check`. |

## Next checkpoint

M3.2 + M3.3 are now accepted. Continue with **M4.1 + M4.2**: the first authoritative economy and payout Modifier pair.
