> **Authority: IMPLEMENTATION STATUS / VERIFICATION EVIDENCE**

# F3 — Opening-stage integration

**Accepted 2026-11-20 for the bounded controlled-opening integration. Stop at F3.** Natural Modifier generation and Event rollout remain disabled.

## Delivered and verified

- Authenticated `/opening-flow` commands own the seven-stage sequence: incoming effects → Gym-Start effects → Modifiers → Event evaluation → opening procedures → pre-Gym decisions → Action. The host advances automatic QA stages; each Trainer controls their own pre-Gym pass. Existing Demo seat permissions still apply.
- Two explicitly named Demo profiles exercise League Stimulus, Event Forecast, Family Forecast and Event Surge; the Gym 3+ prevention profile adds False Alarm last. These are controlled sources, **not** a reduced natural weighted pool. F2 eligibility, parameter and instance validation are reused; F1 owns its monetary grant; E1 owns Pressure, RNG and scheduling.
- Forecast targets are server-selected and persisted. Event/family/Surge multipliers combine before evaluation without permanently changing stored Pressure or family multipliers. False Alarm preserves growth/recovery, prevents triggers and causes no resets. Client-supplied results cannot determine the roll.
- Pending interactions, Class results and post-roll decisions block advancement. Pending Modifier setup and current opening Event procedures block the setup stage. Post-payout/Victory Road procedures retain their own later timing. No placeholder Event is falsely marked complete.
- Pre-Gym order uses the previous finalized Gym's placements, saved once for the flow; Gym 1 uses the initial roster order. Missing previous results fail safely. Only the current controlled seat may initiate a root declaration or pass. Legal pre-Gym Tokens use existing declaration/withdrawal/response handling. Action destinations remain closed until the final pass automatically enters Action.
- Requests are bound to actor, command, Gym and parameters. Concurrent retries do not duplicate grants, target draws or evaluation. Backend restart and browser reload preserve the stage and results. Earlier Gym source records/draws are archived when the next controlled opening starts.
- Public state contains a compact stage, current Trainer and announced Modifier/Event summaries. Private generation, receipts and RNG remain server-side. Commands reuse existing small authoritative updates. No runtime saves or shared storage/cache implementations were changed.
- Snapshot and generic undo guards retain progression/history and reject early phase escape. Standalone F1/E1 mutations cannot unwind sources already owned by the combined flow. This is a dependency guard, not a new compound-opening rollback feature; accepted standalone F1 grant undo and E1 evaluation replay remain intact.
- The existing floating/resizable Live Referee shows the stage, current Trainer and pinned action row. Demo controls use existing seat authorization. No new layout framework or second tab was introduced.

## Evidence

| Check | Result |
|---|---|
| Focused F3 cases in `scripts/test-gym-opening.js` | **4/4**, `artifacts/f3-http.log`: stage ordering, exact-once concurrent grant, compact delivery/private omission, prevention without resets, multiplication before evaluation, unresolved procedures/choices, authorization/phase/history guards, ordered passes, old receipt replay and archived source preservation. |
| Opening + provisional timing + undo HTTP + Series finalization | **30/30**, `artifacts/f3-integration.log`. Includes the four accepted F1 HTTP cases and current F3 cases. Scoped regression justified by opening phase/undo guards and shared Control timing integration. |
| Production F3 and neighboring F1 browser flows | **2/2**, `artifacts/f3-browser.log`: actual controls, backend process restart on an isolated store, browser reload, persisted Forecast targets, previous-placement order, pre-Gym Token claim/withdrawal without consumption, automatic Action entry, F1 grant/undo/re-resolution, no new browser errors. |
| Visual review | `artifacts/f3-opening.png`; current Trainer and opening summary in existing panel, actions within visible panel bounds. |
| Syntax and documentation | Changed JS syntax checks and `npm run audit:docs`; final output in `artifacts/f3-checks.log`. |

The first browser attempt failed because its fixture omitted the existing scoring migration version, causing legacy scoring cleanup to erase seeded placements. Corrected the fixture; no production scoring migration was changed. No unresolved F3 test failures or rulings remain.

## Explicit boundaries and retained evidence

- E2–E16 own actual Event procedure resolution. A triggered opening Event currently stops the controlled flow until its owning resolver exists; there is no skip/pretend-completion button. Use the False Alarm profile for the complete no-trigger path.
- Other Modifier families, full natural selection/carryover rollout and future Class/Perk Gym-Start hooks remain in their assigned checkpoints. Incoming/Gym-Start stages enforce known pending-work boundaries; they do not invent unimplemented source effects.
- F1's grant/undo evidence is retained and its changed-neighbor tests pass again. F2's **14/14** selection evidence and E1's **15/15** engine/server evidence remain valid: their modules and rules were not changed. Token B1–B7 certification and accepted responsiveness baseline are preserved. No broad Token rerun or optimization pass was performed.
- To try: connected Demo room at Gym Start → Live Referee **Host** → **Test opening · Forecasts** or, from Gym 3, **Test opening · False Alarm**. Previous finalized placements must exist after Gym 1. Restart the backend to load the endpoint.

Sources: [foundation checkpoints](FOUNDATION_DEPENDENCY_REVIEW.md), [2.3 Gym Opening](https://app.notion.com/p/3e1ee8471dea816c8283f104d995a2f3), [Modifier source snapshot](docs/MODIFIER_F2_NOTION_SNAPSHOT.md), [Event source snapshot](docs/EVENT_E1_NOTION_SNAPSHOT.md). This record adds no gameplay ruling.
