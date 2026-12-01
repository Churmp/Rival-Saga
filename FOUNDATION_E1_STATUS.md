> **Authority: IMPLEMENTATION STATUS / VERIFICATION EVIDENCE**

# E1 — Event Pressure and scheduling foundation

**Accepted 2026-11-20 for the bounded E1 Pressure/scheduling foundation.** Both user rulings are configured and verified without test policy overrides. F3 remains unstarted. Natural Event evaluation is disabled.

## Scope delivered

- `event-catalog.json`: all 15 canonical Events, five families, exact Growth/Reset/Recovery/cap values, explicit Gym restrictions, 12 opening / two post-payout / one Victory Road timing assignments, descriptions and owning resolver checkpoints. The Purge explicitly has no response permission.
- `event-pressure-engine.js`: initial Event Pressure draws; once-per-Gym growth for every Event, including ineligible ones; capped family recovery; randomized eligible order; clamped 92% trigger chance; immediate Event and family resets after each trigger; multiple triggers; persistent drought/storm streaks across Series.
- Trusted Modifier inputs support prevention and Event/family chance multipliers. Prevention still retains growth/recovery, creates no trigger/reset draws and resets no Pressure. The actual Forecast/False Alarm/Surge integrations remain F3 work.
- Every trigger creates a durable **scheduled** procedure with source, exact Series/Gym, timing and owning resolver batch. No reward, roster mutation or completed Event is fabricated. E2–E16 own those procedures; F3 owns normal opening/phase integration.
- Engine checks and RNG are retained. Host undo restores the pre-evaluation values after Gym growth, retains historical results and cancels scheduled procedures. Reapplying uses the identical saved outcomes without new randomness. Started/resolved procedures or a later Gym evaluation prevent this narrow undo.
- `event-engine-commands.js` and `/api/games/:id/event-engine`: authenticated host, Demo Mode and explicit `RIVAL_SAGA_ENABLE_EVENT_ENGINE_QA=1` gate. Server owns randomness, eligibility/rules input, receipts and versions. Client-supplied Pressure, RNG and eligibility do not influence evaluation. This is controlled QA, not a natural rollout or player UI.
- Private `game.gymEventEngine` and `game.eventEngineReceipts` are omitted from ordinary game delivery. Responses provide compact evaluation/procedure summaries. Snapshots cannot forge the ledger or escape a pending evaluation. Generic undo respects the pending boundary. Existing server Series finalization preserves the engine state.

## Confirmed rulings

1. **Starting Family Multiplier:** every family starts a new Saga at **1.0**, before normal Gym recovery.
2. **Drought recipient:** choose once before Event checks using highest Pressure × Family Multiplier, break exact ties randomly, and retain that recipient for the Gym.

Both values are set in the production catalog and recorded in RULEBOOK.md. The final 15-test run uses production policy defaults in both model and HTTP tests; only RNG remains deterministic for reproducible verification. Initial pre-recovery family values are explicitly asserted. No unresolved E1 rulings or test failures remain.

## Verification evidence

| Evidence | Result |
|---|---|
| `node --test scripts/test-event-pressure.js scripts/test-event-engine-server.js` | **15/15**, [run log](artifacts/e1-engine.log). Source catalog/range parity, initialization/growth, probability boundaries, random order, family cooldown, multiple triggers, pacing thresholds/ties, prevention, multiplier composition, unsupported eligibility, scheduled timing, HTTP authentication/forgery/retry/reload, exact-once undo/replay and real Series-finalizer preservation. |
| Focused neighboring integration: `test-gym-opening.js`, `test-undo-server.js`, `test-series-transition-finalize.js` | **11/11**, [run log](artifacts/e1-neighbors.log). Justified by new server snapshot/undo guards and private delivery keys. |
| Syntax | All five changed/added JavaScript files passed `node --check`. |

The first Series HTTP scenario tried a direct client Series change and was correctly rejected by the existing coordinator. The fixture was corrected to use the existing completed-Series fixture and actual server finalization endpoint; no production guard was weakened. Downstream Event procedures are marked completed only in that transition fixture, not by E1.

F1's passing browser evidence, F2's 14 tests, Token certification and the accepted performance baseline are preserved. F1's focused command/HTTP tests were included only because the shared server guards changed. No broad Token regression, browser suite or performance sweep was repeated. There is no new UI to visually test, and no individual Event is marked `verifiedComplete`. Runtime saves and Notion pages were not modified.

Source: [Notion Chapter 10](https://app.notion.com/p/3dcee8471dea81bfb5c3ef142cc67f2e), fetched 2026-11-20; connector revision 2026-11-01. [Retained source](docs/EVENT_E1_NOTION_SNAPSHOT.md). [Foundation plan](FOUNDATION_DEPENDENCY_REVIEW.md).

Stopped at E1 acceptance before F3. Final focused verification passed 15/15 after removing policy overrides; changed-test syntax checks passed. The earlier 11/11 neighboring checks remain valid and were not repeated for a configuration-only closure. F3 owns the controlled combined-opening integration; E2–E16 remain separate procedure implementations.
