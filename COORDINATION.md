> **Authority: IMPLEMENTATION STATUS**
> Shared work and handoffs only. [RULEBOOK.md](RULEBOOK.md) governs gameplay. [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) records detailed verification.

# Rival Saga shared coordination

Chats editing this checkout share files. Each chat has its own conversation. This board is updated by hand. A missing row does not guarantee a file is idle.

## Current work and handoffs

Keep one row per active track. Include the date, checkpoint, files or functions likely to overlap, last relevant check, and next step. Replace your row when the work changes. Remove completed rows once the owning status document records the handoff.

| Track and date | Scope and overlap | Evidence and next step |
| --- | --- | --- |
| Stadium artwork Dec 29 | COMPLETE 81 regional stages, temporary random Team Builder arena on each entry, stable through edits, without replacement per loaded browser session; no game-state mutation. | All 81 artwork assets published at f9411d7f. Random preview active locally, controlled by TEAM_ARENA_RANDOM_PREVIEW. JS syntax, docs audit, diff whitespace and served cache/entry hook verified; updated regression covers full rotation, stable editing and original regional fallback. Fresh isolated browser regression blocked by Git metadata access; main resolved to d2539aa0, exact isolated tree not verified. Shared checkpoint includes the random preview and concurrent Team Builder changes; full isolated regression remains blocked by Git access. Refresh only. |
| Standings UI Dec 29 | Full-bleed Hall of Champions with prestigious metallic podium portraits; scoped styles and focused UI test, no gameplay changes | Raised first place, enlarged portrait medallions, accented scores and added gold/silver/bronze text outlines plus dark contrast shadows to names and small stats, with no card shells. Chrome standings passed at 2560/1600/1280/900/650/390px, including equipped portrait decode, equal tied-leader sizing, edge alignment, docked Referee clearance, art decode, transparency, lap rollover and long names. Refresh only. Git fetch denied; connected comparison shows main three commits ahead of bb2d1bd3. Locally verified; Standings and MVP published together via GitHub connector at 0757f081. |
| MVP Race UI Dec 29 | Cinematic top ten retained for every combination of filters and sorts; selected-sort heading, paired portraits and compact remaining entries. No scoring changes. | Prior Chrome layout and picker checks retained as historical evidence. New all-sort and combined-filter regression added; JS syntax and docs audit passed. Fresh browser run blocked: Git transport unavailable and isolated connected tree could not be verified. Refresh only. Local Git metadata read-only. |
| Shops UI Dec 29 | Compact shop command bar, one-line category headings, hidden redundant root context, shorter product shelves, retained folder/filter/order controls. New Department Store and Game Corner assets remain in use. | Syntax/documentation/whitespace and served control/cache checks passed. Browser regression updated for compact command bar and TM geometry; fresh run blocked by Git transport and unavailable verified isolated tree. Refresh only. |
| Human QA Dec 29 | Saved choices in Actions and Player, server handler and undo b034dfaf | Chrome four choices, host undo, UX32/33 and card passed. Campaign QA restarted 4173 at 2:03 PM. |
| AI Playtest UI Dec 29 | Track 2: baseline natural STAB Tera access across shared permission runtime, server adapter and client, excluding natural types from limited off-type permits and Full Palette fees. Rulebook/architecture and regression fixtures updated. | JS syntax and docs audit passed. New dual-type, evolution, Team Lock/reload/retry and Painter payment assertions pending fresh isolated run: Git transport blocked; connected main resolved to 0ada7021 but exact tree not verified. Git metadata read-only; locally changed, unpublished. Backend restarted at 7:35 PM after idle-save check; health and served permission cache verified. Refresh client. |
| AI Playtest 2 Dec 29 | Nine-Series Saga campaigns and Frontier eligibility reused in Victory Road | Six 81-Gym runs with scripted matches, production payouts and rewards, five with Shop orders. SAGA-81 checks Advance Payment across eight handoffs. 73 focused cases, two C5 and two five-browser runs passed. Restarted idle 4173 and verified health. |
| Human QA 2 Dec 29 | Action interiors, centered choices, local Frontier and Ranger art | Eight previews reviewed at four widths. Frontier offline art regression, navigation, Center and bonus slot passed. Refresh client, no restart. |
| Shared client — Dec 29 | Restarted 4173 at 7:35 PM for shared natural Tera permission rule after checking idle saves. | Backend health and updated permission-script cache key verified; game saves preserved. Refresh clients. |
| Trainer art Dec 29 | [Token art audit](design/TOKEN_ART_AUDIT.md) | Embargo B3 served byte-for-byte. Checked 108, 42 and 34 px circles and custom overrides. Class Change in review. Refresh only. |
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

**Artwork handoff:** Do not generate artwork in one turn and defer retrieving its bytes to another. If generation returns a local file, copy that file directly into the project; if it returns inline image data, capture the exact PNG bytes into the workspace within the same tool session (bounded chunk transfers, then validate signature, dimensions and size). Encode full-size WebP for the browser where practical and verify actual image decode from the served asset. This workflow was verified by the Hall of Champions import without manual downloads. A Library-only original with no local bytes is a separate transfer dependency; do not imply it is installed.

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
