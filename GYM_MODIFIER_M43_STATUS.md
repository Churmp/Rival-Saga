> **Authority: IMPLEMENTATION STATUS / ACCEPTANCE EVIDENCE**

# Gym Modifier M4.3 — accepted controlled QA

**Accepted 2026-12-01.** Curse Insurance now pays each Trainer $2,000 the first time they actually receive a successful new Curse during the current Gym. Natural weighted generation remains disabled.

## Accepted behavior

- The authoritative Referee evaluates Curse Insurance only after the root Curse has passed responses, protections, immunity, redirection and final resolution.
- Negated, no-effect, Purge and fully excluded uses do not pay. The Curse catalog supplies the accepted source identities; declaration text is not interpreted.
- Recipient discovery first uses newly active Curse status scope and exact exclusions. Immediate Curse effects fall back to their authoritative affected roster identities. A species-wide or multi-target Curse may pay multiple Trainers, but each Trainer can receive this Modifier award only once per Gym.
- Each award updates the Trainer's real balance and creates an individual money-ledger row bound to the source Curse interaction and Modifier instance.
- Referee undo restores the Curse, balances, money history, public award state and private exact-once identities together. Later dependent changes continue to block unsafe undo.
- Curse Insurance contributes to canonical Modifier Load and expires with the other current-Gym economy Modifiers at Battle Payout. Payment correction restores its exact pre-payout state.
- Live Referee supports Demo-only host setup/undo and compact apply/reload delivery. Natural selection remains disabled.

## Evidence

| Scope | Result |
|---|---|
| `scripts/test-modifier-economy.js` | Eligibility, controlled setup, multi-recipient detection, exact-once awards and money persistence. |
| Toxic Orb Referee integration | A successful species Curse pays both affected owners; unrelated Trainers do not receive money; serialized Referee undo restores all state and private award identity. |
| Existing Curse Referee regression | Item Curse protection, immunity, Smokescreen, Teleport, Counterspell, lifecycle and conflict cases remain passing. |
| Gym payment integration | Curse Insurance expires atomically with M4 economy effects and returns on valid payment correction. |
| Production browser flow | All seven M4 Modifiers apply, reload and render in the compact Live Referee surface without browser errors. |

## Next checkpoint

Begin the next closely related bounded pair, **M5.1 + M5.2**, against existing Battle Frontier, Department Store, Pokémon Center and Ranger Base commands. Do not broaden into M5.3 Game Corner effects.
