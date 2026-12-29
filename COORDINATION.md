> **Authority: IMPLEMENTATION STATUS**
> Shared work and handoffs only. [RULEBOOK.md](RULEBOOK.md) governs gameplay. [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) records detailed verification.

# Rival Saga shared coordination

Chats editing this checkout share files. Each chat has its own conversation. This board is updated by hand. A missing row does not guarantee a file is idle.

## Current work and handoffs

Keep one row per active track. Include the date, checkpoint, files or functions likely to overlap, last relevant check, and next step. Replace your row when the work changes. Remove completed rows once the owning status document records the handoff.

| Track and date | Scope and overlap | Evidence and next step |
| --- | --- | --- |
| Momentum rosters Dec 28 | app.js Momentum choices, Road CSS and index cache keys | 23 tests and Chrome checks on copies passed. See VICTORY_ROAD_UI_STATUS.md. Refresh only, no restart. |
| Campaign QA · Dec 28, 2026 | C21 completed. Live Referee recovery and School of Fish in `app.js`, Battle type lookup, Blackbelt exit message in `server.js` | [Five-Trainer C21](docs/PLAYTEST_READINESS.md#cascading-rewards-and-competing-recovery--c21) passed through Gym 4 Center visits. C22 is proposed. No active file reservation. |
| Shiny reveal Dec 28 | Victory Road showClaims, confirmation, UI assets and index cache keys | Verified collection, reveal, reload, undo, mobile and ordinary rolls on copies. See VICTORY_ROAD_UI_STATUS.md for preview limits. Refresh only, no restart. |
| Road handoff Dec 28 | Victory Road stage and private progress, host queue, app.js Momentum panel, index and Road CSS | 31 tests and current/legacy response browser replays passed on copies. Port 4173 restart denied by Windows. Refresh for the fallback, restart for exact multi-seat pending status. |
| Victory Road UI · Dec 28, 2026 | Subsequent wheel edits observed in `app.js`, `index.html` and `victory-road-ui.js` | See [UI verification](VICTORY_ROAD_UI_STATUS.md). C21 predates these edits. Check the relevant player flow if shared spin or handoff behavior changes. |
| Perks and Rerolls · Dec 28, 2026 | [Perk acceptance audit](PERK_ACCEPTANCE_AUDIT.md) covers 151 of 152 active Perks. Tax Collector remains a separate track. | [Recorded evidence](IMPLEMENTATION_STATUS.md#perk-acceptance-audit) includes 2,431 gameplay checks and 129 browser cases. Restart the play server before testing the new backend changes manually. |

## Working together

1. Read the relevant row and check the working tree. For overlapping work, name the functions or screen you will edit. Coordinate incompatible changes before proceeding. Independent work can continue.
2. Re-read shared sections immediately before patching. Preserve other edits, including script versions in `index.html`. Stage only your work unless the user requests a workspace checkpoint.
3. At handoff record what passed, what remains open and whether the running server needs a restart. Reuse existing evidence unless a dependency changed. Test the affected interaction when tracks meet.

## Local server and recovery

Last verified restart on port 4173 was Dec 28, 2026 at 7:29 PM local time, with the working tree including the later Perk edits. Health passed. A fresh Chrome session loaded the home page with 172 script responses and no console errors. Update this note on the next restart.

- The usual play server is [port 4173](http://127.0.0.1:4173/). Check the listener before restarting. Leave other ports and temporary test servers alone.
- Backend changes need a fresh process. Wait for saves to finish. After restart check [health](http://127.0.0.1:4173/api/health), the served page and the changed behavior where relevant. Refresh existing tabs after a successful save. A healthy server alone does not verify gameplay.
- The local tag `recovery-2026-12-28-perks` captures the Perk handoff and concurrent Victory Road and design work. The earlier `recovery-2026-12-28-c21` remains available. Both exclude live saves, account data, dependencies and local test artifacts.
- Inspect with `git show --stat recovery-2026-12-28-perks`. For recovery, open a separate checkout with `git worktree add --detach ../rival-saga-recovery recovery-2026-12-28-perks` instead of resetting the shared workspace. Keep live data separate.
