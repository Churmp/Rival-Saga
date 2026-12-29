> **Authority: IMPLEMENTATION STATUS**
> Shared work and handoffs only. [RULEBOOK.md](RULEBOOK.md) governs gameplay. [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) records detailed verification.

# Rival Saga shared coordination

Chats editing this checkout share files. Each chat has its own conversation. This board is updated by hand. A missing row does not guarantee a file is idle.

## Current work and handoffs

Keep one row per active track. Include the date, checkpoint, files or functions likely to overlap, last relevant check, and next step. Replace your row when the work changes. Remove completed rows once the owning status document records the handoff.

| Track and date | Scope and overlap | Evidence and next step |
| --- | --- | --- |
| Standings UI Dec 29 | Full-bleed Hall of Champions with prestigious metallic podium portraits; scoped styles and focused UI test, no gameplay changes | Raised first place, enlarged portrait medallions, accented scores and added gold/silver/bronze text outlines plus dark contrast shadows to names and small stats, with no card shells. Chrome standings passed at 2560/1600/1280/900/650/390px, including equipped portrait decode, equal tied-leader sizing, edge alignment, docked Referee clearance, art decode, transparency, lap rollover and long names. Refresh only. Git fetch denied; connected comparison shows main three commits ahead of bb2d1bd3. Verified locally; scoped GitHub publication. |
| MVP Race UI Dec 29 | Full-bleed arena, top ten paired Pokemon/Trainer portraits, quieter contenders, collapsible performance/log and scoped card-to-history selection (`renderMvpRace`, `renderMvpBattleViewer`, MVP click handler, index, CSS, focused test). No scoring changes. | Chrome MVP and Standings cases passed at 2560/1600/1280/900/650/390px; tested top ten equipped portrait decode, owner association, lower ranks, image containment, score order, filter scope, no-battle states and relevant Gym navigation. Refresh only. Git metadata writes denied; connected main six commits ahead of local bb2d1bd3. Scoped GitHub publication; shared local metadata still read-only. |
| AI Playtest 2 Dec 29 | Five-seat server and Battle preview checks, campaign-live-sync and test-token-browser | Draw saved with Battle entry in app.js. Four campaigns through Gym 2 matched all five views before and after reveal. 30 focused tests passed. Refresh clients. Earlier Middleman and stale message fixes still need idle restart if pending. |
| Human QA 2 Dec 29 | Action interiors, centered choices, local Frontier and Ranger art | Eight previews reviewed at four widths. Frontier offline art regression, navigation, Center and bonus slot passed. Refresh client, no restart. |
| Shared client · Dec 29 | Restarted 4173 at 2:03 PM after confirming idle saves. Includes C37 and b034dfaf Trainer choices. | Health passed. HTML, app.js, CSS, shop data, Trainer card and player sheet matched disk. Refresh saved tabs. |
| Trainer art Dec 29 | [Token art audit](design/TOKEN_ART_AUDIT.md) | Extra Encounter B installed and verified against the served image. Repel awaiting circular review. No restart required. |
| VR and five-Trainer campaign runs | Before every automated playtest use `npm.cmd run playtest:latest -- vr` or `npm.cmd run playtest:latest -- campaign` with the desired test pattern. | Log the fetched main SHA. See AGENTS.md for pending scenarios and GitHub fallback. |
| Pre-Gym Control Dec 28 | Opening priority, ordinary timing, server declarations, Live Referee | Ordered Control, passes and response blocking passed HTTP tests. Chrome on Frick copies verified both Tokens and Roster Juggle. Restarted 4175. Refresh client. |
| Class preparation Dec 28 | Class window, rebrand, opening flow and read compatibility | 356 focused cases and two Chrome scenarios passed including updated HTTP regression. Frick copy advanced to Action. Restarted 4175, refresh client. |
| Gym End Dec 28 | referee-boundary-undo, app.js phase advance, Family Business HTTP test | 48 tests and Frick copy clicks through Gym 2 passed. Restarted 4175. Refresh client. |
| Shop retirement Dec 28 | app.js, checkout, class registry, repairs, save guard and QA | Removed level gates, progression and passive. Frick copy sync and settlement passed. Updated server running on 4175. Refresh client. |
| Shopping sync Dec 28 | Pandaemonium client normalization, app.js, index and P3 browser regression | Chrome on a Frick copy saved and reloaded Shopping. All three V4-PANDA cases passed. Refresh only, no restart. |
| Direct Bans Dec 28 | Ban List, Pandaemonium, Lobbyist, Events and Victory Road | 5 Chrome cases, 23 legacy and 655 regression cases passed including corrected fixture reruns. New server on 4175. Windows denied restarting 4174. Older servers require restart. |
| Momentum rosters Dec 28 | app.js Momentum choices, Road CSS and index cache keys | 23 tests and Chrome checks on copies passed. See VICTORY_ROAD_UI_STATUS.md. Refresh only, no restart. |
| Campaign QA · Dec 29, 2026 | C40 passed on fetched 1c20b858. Evolution picker and Clear Smog undo over Victory Road development. | 37 focused checks and both Gyms passed. Refresh for picker. Restart blocked by policy, 4173 PID 124796 still needs restart for server fix. |
| Shiny reveal Dec 28 | Victory Road showClaims, confirmation, UI assets and index cache keys | Verified collection, reveal, reload, undo, mobile and ordinary rolls on copies. See VICTORY_ROAD_UI_STATUS.md for preview limits. Refresh only, no restart. |
| Road handoff Dec 28 | Victory Road stage and private progress, host queue, app.js Momentum panel, index and Road CSS | 31 tests and current/legacy response browser replays passed on copies. Both servers restarted at the Perk handoff. Refresh saved tabs. |
| Victory Road UI · Dec 28, 2026 | Subsequent wheel edits observed in `app.js`, `index.html` and `victory-road-ui.js` | See [UI verification](VICTORY_ROAD_UI_STATUS.md). C21 predates these edits. Check the relevant player flow if shared spin or handoff behavior changes. |
| Perks and Rerolls · Dec 28, 2026 | [Perk acceptance audit](PERK_ACCEPTANCE_AUDIT.md) covers 151 of 152 active Perks. Tax Collector remains a separate track. | [Recorded evidence](IMPLEMENTATION_STATUS.md#perk-acceptance-audit) includes 2,431 gameplay checks and 129 browser cases. Both servers restarted for manual QA. |

## Working together

All chats follow the [shared client and Git rules](AGENTS.md#shared-live-client-and-github-main). Fetch before editing, publish each verified change and confirm it reached main. Report unsynced work and any restart needed before handing off.

1. Read the relevant row and check the working tree. For overlapping work, name the functions or screen you will edit. Coordinate incompatible changes before proceeding. Independent work can continue.
2. Re-read shared sections immediately before patching. Preserve other edits, including script versions in `index.html`. Stage only your work unless the user requests a workspace checkpoint.
3. At handoff record what passed, what remains open and whether the running server needs a restart. Reuse existing evidence unless a dependency changed. Test the affected interaction when tracks meet.

## Local server and recovery

Use one shared development server on [port 4173](http://127.0.0.1:4173/). See the shared client row above for the latest startup check. Keep automated tests on disposable servers with isolated data.

- The usual play server is [port 4173](http://127.0.0.1:4173/). Check the listener before restarting. Leave other ports and temporary test servers alone.
- Backend changes need a fresh process. Wait for saves to finish. After restart check [health](http://127.0.0.1:4173/api/health), the served page and the changed behavior where relevant. Refresh existing tabs after a successful save. A healthy server alone does not verify gameplay.
- The local tag `recovery-2026-12-28-perks` captures the Perk handoff and concurrent Victory Road and design work. The earlier `recovery-2026-12-28-c21` remains available. Both exclude live saves, account data, dependencies and local test artifacts.
- Inspect with `git show --stat recovery-2026-12-28-perks`. For recovery, open a separate checkout with `git worktree add --detach ../rival-saga-recovery recovery-2026-12-28-perks` instead of resetting the shared workspace. Keep live data separate.
