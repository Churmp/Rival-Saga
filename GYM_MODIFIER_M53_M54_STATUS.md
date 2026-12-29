> **Authority: IMPLEMENTATION STATUS**
> Controlled QA checkpoint evidence.

# Gym Modifiers M5.3 and M5.4

Accepted for controlled QA on 2026-12-01. The host can activate all six from Live Referee during Gym Start in Demo Mode. Natural weighted generation remains disabled.

| Effect | Verified production command behavior |
| --- | --- |
| Casino Night | Game Corner adds $2,000 of House Credit to each visit. Roulette spends it, retries preserve it, and purchase undo returns it. |
| High Stakes | Gym Payment multiplies normal win/loss cash by 1.5. Placement, Momentum, and flat Modifier payouts keep their own amounts. Payment correction restores the instance. |
| Loyalty Program | The exact second visit can use up to $1,000 against eligible cash charges in that visit. The Center scenario spends the allowance across two services and checks serialized undo. |
| City Pass | A positive cash quote can use up to $500 once per location, at three different locations per Trainer. The Center scenario verifies cash, evidence, retry and undo. The quote tests cover the cap, excluded locations and zero-price floor. |
| Rescue Week | Center halves the eligible restoration base before service credits and price adjustments. Center undo restores the release, credits and payment evidence. |
| Seller's Market | Store pays full catalog value for eligible exact inventory held at Gym Start. Tests cover final-sale rejection, opening and same-Gym acquisitions, persisted retry, and sale undo. |

City Pass applies before Loyalty when both qualify, so any remaining Loyalty credit can pay for another qualifying charge in that visit. Current Graveyard services spend Destroy Value, which leaves both cash benefits unused. For a save already at Gym Start without a historical inventory baseline, controlled Seller's Market activation captures the inventory then. Fresh Gym Start saves capture it before later opening changes.

Evidence includes 52 focused modifier, facility and payment tests, 132 Action server regression tests, and a production browser scenario that activates all six, reloads from the backend, and checks the Referee panel and browser errors. The next checkpoint is M5.5. [Checkpoint plan](docs/FOUNDATION_MODIFIER_CHECKPOINTS.md).
