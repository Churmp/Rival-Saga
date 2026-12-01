> **Authority: IMPLEMENTATION STATUS / VERIFICATION EVIDENCE**

# F1 — Gym-opening authority and League Stimulus

**Accepted 2026-11-20 for controlled QA activation. Stop before F2.**

## Completed contract

- Authenticated room host can stage League Stimulus in Demo Mode at Gym Start. There is one durable instance per Series/Gym, with source, rules version, activation order, receipts and append-only audit events. No natural generation is enabled.
- Resolve grants exactly $3,000 to every current Trainer, including Trainers in debt. The server validates money, commits all recipients together and records individual money-ledger entries. This system award neither consumes a Token nor creates Payday/response handling.
- Pending opening blocks snapshot phase/Gym escape, destination commits and client phase advance. Snapshots cannot forge or erase the opening projection, audit or monetary history. Generic undo cannot overwrite those records.
- Live Referee offers host QA setup, pending resolution, recipient/result summary, history and host undo, retaining the existing floating/resizable layout and visible action row. Ordinary phase progression follows the existing Gym Start flow after this checkpoint resolves.
- Reload resumes pending/completed work. Retry IDs are bound to command and Gym; an old resolve retry after undo does not re-award money. A new resolution after undo restores exactly one effective grant.
- Host undo restores original balances and returns the same source to pending. Original award history remains; compensation entries record the reversal. A dependency fingerprint refuses undo after later gameplay changes. This is deliberately conservative, not a general rollback-through-arbitrary-intervening-decisions engine.
- Commands return the existing small authoritative state-update format. Private receipts/undo metadata are omitted from ordinary delivery. No runtime saves were edited.

## Evidence

| Check | Result |
|---|---|
| `node --test scripts/test-gym-opening.js` | **4/4**, `artifacts/f1-focused.log`: host/authentication, Demo/timing/version gates, concurrent retries, compact delivery, persistent readback, exact-once grant/refund/re-resolution, initial save, malformed money/overflow, forged phase/record/history rejection, destination blocking and dependency rejection. |
| Opening + existing Victory Road/undo HTTP suites | **10/10**, `artifacts/f1-server.log` (before the fourth opening case was added). Existing 7 neighboring tests retained; no relevant changes since their pass. |
| `node --test --test-name-pattern=F1-OPENING scripts/test-token-browser.js` | **1/1**, `artifacts/f1-browser.log`: authenticated production setup, pending reload, actual controls, grant, completion reload, undo, re-resolution, normal phase transitions and Action reload; browser errors checked. |
| UI review | `artifacts/f1-opening.png`; recipient summary and confirmation actions within the existing floating panel. Browser assertion checks Undo remains within the panel bounds. |
| JavaScript syntax | All five changed JS files passed `node --check`. |

The initial browser run exposed a new-room null-state guard error; fixed and covered directly. Early UI fixture failures were caused by collapsed/navigation state, corrected using the established panel navigation. No unresolved F1 failures or gameplay rulings remain.

## Limits and retained evidence

F1 implements this named opening procedure only. The seven-stage orchestration, 148-entry selection catalog, saturation, Event evaluation and natural rollout remain F2/E1/F3 work. “Opening complete” in this QA card means the staged F1 procedure is complete, not certification of those future engines. Existing unrelated legacy mutation surfaces are not a new global authority migration.

Token B1–B7 certification and its **1,095-pass aggregate**, restored Trainer-root browser evidence and performance baseline are unchanged. Only one new F1 browser case was added to the existing harness; unrelated Token cases were not rerun. See [Token handoff](TOKEN_IMPLEMENTATION_FINAL_HANDOFF.md) and [foundation plan](FOUNDATION_DEPENDENCY_REVIEW.md).

To try it: connected Demo room → Gym Start → Live Referee **Host** → **Stage League Stimulus** → **Resolve opening**. This does not enable random Modifiers in normal games. Restart the backend to load the new endpoint.
