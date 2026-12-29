> **Authority: IMPLEMENTATION STATUS**
> Controlled QA checkpoint evidence.

# Gym Modifiers M6.1

Accepted for controlled QA on 2026-12-01. All three modifiers can be staged from Live Referee at Gym Start in Demo Mode. Natural weighted generation remains disabled.

| Modifier | Eligibility | Verified behavior |
| --- | --- | --- |
| Extended Hours | Gym 1+ | Adds one normal Action per Trainer through the shared allowance. Turn rotation and Action completion use the new total. An authenticated Trainer starts and finishes Action 4, while Action 5 is rejected. |
| Maintenance Day | Gym 2+ | Saves one eligible facility closure. Reservation is rejected without spending an Action, the browser shows the closed location, and Demo undo reopens it. |
| Power Outage | Gym 3+ | Saves two different eligible closures. Both reject reservation without spending, direct service calls are blocked, and the browser retains both after reload. |

The draw pool consists of the seven standard city destinations and the separate Legacy Access visit alongside Routes. Numbered Routes, retired facilities and player-specific temporary destinations are outside this pool. A closed location and a location-specific positive Modifier cannot be staged together. Maintenance Day and Power Outage are mutually exclusive. Demo undo followed by reapplication reuses the saved draw while its locations remain eligible.

Verification passed for 51 focused modifier, payment and Action completion tests, 136 Action server regression tests, and the production browser scenario. Payout correction restores the exact saved modifier states. The broader workspace check still reports a pre-existing CSS assertion failure for the Action screen height selector. That selector is present in the repository baseline and M6.1 changes no CSS.
