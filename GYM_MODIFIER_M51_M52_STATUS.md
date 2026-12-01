> **Authority: IMPLEMENTATION STATUS / ACCEPTANCE EVIDENCE**

# Gym Modifiers M5.1 + M5.2 — accepted controlled QA

**Accepted 2026-12-01.** Move Research Grant, Ability Research Grant, Frontier VIP, Department Store VIP, Center Subsidy and Ranger Mobilization now resolve through their existing authoritative facility commands. Natural weighted generation remains disabled.

## Accepted behavior

- Move Research Grant and Ability Research Grant independently guarantee their offer family in every saved Battle Frontier roll. Both compose without duplicate identities or exceeding the reveal capacity.
- Frontier VIP reveals four Training Offers instead of three and adds $1,000 to the visit's existing Training Credit. Existing Training Account and temporary upgrade behavior remain source-owned.
- Department Store VIP changes only normal shopping to a 40% discount with an $8,000 visit savings cap. Clearance, sales and Token Counter keep their separate rules.
- Center Subsidy gives two total normal free Curse/Restrict treatments instead of one, then sets the paid treatment base to $1,000. Center credit resolves after that base; flat economy Modifiers resolve after credit.
- Ranger Mobilization keeps the normal Battle Report and makes exactly the first successful Ranger Field Service free. A free service stays free under Cost of Living; later services use existing Ranger and economy ordering.
- Facility sessions save their exact Modifier flags and source identities. Browser snapshots cannot alter offers, caps, allowances or free-service consumption. Existing host undo restores session and resource accounting.
- All six effects contribute to Modifier Load, expire at Battle Payout and return unchanged on valid payment correction. Setup and opening undo remain Demo-only and host-owned.

## Evidence

| Scope | Result |
|---|---|
| `scripts/test-modifier-facilities.js` | Setup eligibility/retry/undo, composed Frontier guarantees and exact Store rate/cap. |
| Frontier integration | Four saved offers, both guarantee families, +$1,000 credit, replay-safe state and training regressions. |
| Store/Center/Ranger integrations | Real purchase/treatment/service enforcement, accounting and causal undo. |
| Gym payment integration | All six facility instances expire atomically and restore on correction. |
| Production browser flow | All six effects apply and reload in compact Live Referee UI without browser errors. |

## Next checkpoint

Implement **M5.3 + M5.4** next. Keep Game Corner ordering and remaining visit/reward scopes explicit; do not absorb M5.5 research/training effects.
