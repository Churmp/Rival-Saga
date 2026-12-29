> **Authority: IMPLEMENTATION STATUS**
> Controlled QA checkpoint evidence.

# Gym Modifiers M6.2 and M6.3

Accepted for controlled QA on 2026-12-01. All five can be staged in Live Referee at Gym Start in Demo Mode. Natural weighted generation remains disabled.

| Modifier | Eligibility | Verified behavior |
| --- | --- | --- |
| Route Rush | Gym 1+ | The first normal Route Action records a zero spend and opens a normal encounter. Later Route Actions spend one. Host undo restores the free Action opportunity and retains encounter replay. |
| Transit Strike | Gym 2+ | One eligible open destination costs two Actions. Reservation rejects the visit when only one remains. A paid visit advances turn rotation once. |
| Express Service | Gym 1+ | The first visit to one eligible open destination is free per Trainer. The second visit pays its ordinary cost. |
| Free Exploration | Gym 1+ | The authoritative Extra Encounter checkout grants the first purchase at $0, including with a zero balance. Ordinary Token use stays separate. Undo of the unused purchase restores the waiver. |
| Public Transit | Gym 2+ | Committing the third different non-Route visit grants one Action. The authenticated scenario undoes and replays the qualifying visit, then spends the recovered Action. Repeat visits leave the allowance at one bonus. |

Transit Strike and Express Service use the M6.1 destination pool. They draw different locations and avoid existing closures. Later closures avoid both saved visit-cost targets. Free visits follow the existing free-visit timing during an available Action turn, including preserving a separately earned zero-cost Bulletin visit.

Verification includes 136 Action server tests, 79 Route tests, 29 focused modifier and payment tests, and production browser scenarios for M6.1 and M6.2–M6.3. The final focused rerun covers five changed lifecycle and pricing cases. The browser activates all five, reloads their targets, then claims a free Extra Encounter and opens its first normal Route Action for zero Actions.
