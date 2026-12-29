> **Authority: IMPLEMENTATION STATUS**
> Presentation and verification only. [RULEBOOK.md](RULEBOOK.md) governs gameplay.

# Victory Road production UI

## Before battle results

The cinematic stage stays open before qualification. Gate odds changes the sample placement without starting a roll. A live queue replaces the preview. Checked in Chrome on an isolated Gym 2 save at 1440 and 390 px, including placement changes, League & rewards and a simulated incoming turn. Static client refresh only.

## Shopping sync after Pandaemonium

On a copy of Frick, confirming Shopping at revision 257 failed because client defaults changed the protected acquisition and resolved event. Preserve those server records verbatim. Chrome saved revision 258, reloaded in Shopping and retained the undoable phase entry. A changed owner still failed the guard. V4-PANDA-P3 now checks the reloaded save snapshot against the server records before correction.

## Momentum roster choices

Clear Smog ranks legal targets using the shared removal check. Empty rolls offer inspection and explicit completion. Restriction Order keeps one pick per eligible Trainer and Injection uses the recipient's roster. Species acquisition remains separate. Chrome on isolated Frick copies covered an empty roll through Shopping and reload, mobile search, two buffed rosters, five Restriction Order picks and Injection collection. The Momentum Wheel and Flock Bonus suites passed 23 tests. No change to odds or resolution.

## Momentum and Shopping handoff

After the final roll, show pending Momentum owners, the controlled Trainer's private wheel and the host's Shopping confirmation when clear. The stage exposes only next destination and pending Trainer IDs. The host picker also uses this list. A running older server can use the host payment check once per version. Multiple earned wheels on that fallback require manual review until restart.

Dec 28. Four stage checks and 27 Momentum, delivery and completion tests passed. Isolated Frick replays covered manual control, automatic handoff, spin, controlled Cash result, collection, reload and Shopping confirmation. The legacy response replay also reached confirmation. The live save was unchanged.

## Cosmetic Shiny reveal

Full rolls show the bonus only after the main reward is collected. The saved pending choice survives reload. The celebration follows a matching confirmed award. The current color treatments approximate Sandile, Electrike, Wurmple and Mudkip using local artwork. Other species retain their regular art with the Shiny unlock label until dedicated colors are available.

Dec 28, 2026. Isolated five-seat Chrome replay covered Insurance Policy collection, reveal, reload, selection, confirmation, saved individual identity and independent Shiny undo. A 390px reduced-motion replay completed and an ordinary roll skipped the reveal. The completion, rewards and Sanctuary suites passed 17 tests. Frontend refresh only.

## Live wheel presentation

The active stage uses one of the existing Trainer landscapes per Gate, with Coronet Peak before the reveal. The wheel scales with available screen space. The League & rewards popover contains turn order, watching, receipts and refresh. Gate odds open separately. Required reward forms remain on the page. Skip, reduced motion and saved results use the same landing. The VR-HOST test checks the landscape and league popover.

## Gate artwork and host play

The twelve Gates use distinct SVG emblems and theme colors. A wheel preview uses the active placement pool before any draw. The landing emblem appears after the animation or Skip. The primary stage action uses the existing reward command when there is one simple decision and scrolls to the full choices otherwise.

The host can take the current Trainer's seat through normal temporary control. Release returns it without rerolling. The room's control record and Host Log remain authoritative. This is manual play, with no automatic grants, phase skipping or changes to odds. The VR-HOST case in [browser tests](scripts/test-token-browser.js) covers take, spin, release and preservation of the roll.


## UI1–UI2 — dedicated stage and existing reward integration

Status: **focused UI checkpoint accepted**, December 11, 2026. Five production browser scenarios pass; retained resolver evidence and the six independently reproduced legacy test failures are distinguished below.

Implemented December 11, 2026 from the approved animated prototype. The separate Victory Road navigation destination contains the current wheel/decision, compact rewards and league sidebar, Demo host seat selector, collected receipts and collapsed odds explorer. Live Referee links retain the floating response UI. Existing source-specific reward handlers remain connected, including correction controls. Generic Training Pokémon choices reuse sprites and the compact grid.

Gate and reward spins animate toward an already-persisted server result over 5.1 seconds. Skip, replay and reduced-motion presentation never draw, accept or grant anything. New Gate records retain the original weighted pool, as reward records already do. Token wheels show their saved slots; after acceptance the displayed landing is preserved despite the ordinary slot refill. Festival/chosen-Gate decisions retain their normal selectors instead of pretending a manual selection was a spin. Legacy records without saved odds show their result without fabricating a distribution.

The authenticated, member-only `/victory-road-stage` projection exposes Trainer progress and public Gate/reward wheels only. It excludes Pokémon batches, private discoveries, customizations, inventory and response decisions. The visible page checks this small feed every two seconds; leaving the page stops checks, and hidden documents do not request updates. Spectators can watch or replay, never confirm another Trainer's reward through that view. Recent spins catch up to their server timestamp. Spectators follow the active Trainer by default. The server enforces placement order independently of animation timing. Players can explore odds during a spin without remounting the wheel. Private decision data is refreshed after the owner's response resolves. No full-state fetch or history snapshot was added for animation.

### Verification

- `artifacts/vr-ui-visual-final.log`: production Chromium page/wheel/spectator flow, Battle Certification selection/claim, persisted reload, host undo, authorized Demo seat switching without reassignment, reduced motion, odds explorer, narrow layout and console check. Desktop and mobile reviewed in `artifacts/vr-ui-wheel.png` and `artifacts/vr-ui-mobile.png`.
- `artifacts/vr-ui-browser.log`: normal unseeded Gate/reward entry and reload; paid Reroll through real Live Referee responses with the new page refreshing its replacement. The first combined run also exposed two old Battle-page navigation fixtures; neither failure is silently excluded.
- `artifacts/vr-ui-completion-browser.log`: both updated fixtures pass on Victory Road—extra entitlement/double-click/reload and real reward/Shiny collection/correction through Shopping.
- `artifacts/vr-ui-http.log`: public member access, unauthenticated/outsider denial, foreign private-read denial, watching without mutation; retained HTTP claim/retry/undo path.
- `artifacts/vr-ui-integration.log`: 29/35 passed across catalog/runtime, post-roll and public projection checks. Six existing post-roll expectations fail: three assume incomplete Identity eligibility; three expect unadjusted placement pools in Discovery/Mastery/Format.
- `artifacts/vr-ui-before-metadata.log`: an isolated in-memory backout of this checkpoint's two authority metadata additions reproduces the identical six failures (18/24). Source files and assertions were not altered. These remain test-maintenance work outside this UI checkpoint; no claim that the entire regression suite is green.
- Changed JavaScript syntax checks pass. `artifacts/vr-ui-docs.log`: documentation audit passes, 143 Markdown files and 16 authority banners. Local development server serves the new module at `127.0.0.1:4173` (HTTP 200); no user saves were edited for QA.

Focused UI acceptance covers the dedicated production page, persisted Gate/reward animation, public watching, existing effect confirmation routing, responses and completion/correction boundaries above. Earlier individual-Gate acceptance remains evidence for the unchanged resolvers.

## UI3 — shared recipient choices and completed receipts

Status: **accepted**, December 11, 2026. This is a presentation and selection-correctness checkpoint; reward authority and wheel behavior are unchanged.

Generic Training/Mastery/protection recipient choices now use searchable compact Pokémon cards, readable duplicate-copy labels, a bounded keyboard-scrollable choice area and a separate confirmation/selection summary. Single-recipient selection replaces the previous recipient correctly: previously a second click could highlight a different Pokémon while still submitting the first. Safe Haven can deselect a recipient; multi-step TM choices retain their source's selection requirements. Completed reward cards collapse while preserving their original correction handlers. Public league polling preserves unchanged sidebar nodes, open receipts and keyboard focus.

Verification:

- `artifacts/vr-ui3-browser.log`: two production browser scenarios pass—exact recipient replacement and confirmation, long-roster scrolling, search/focus, completed disclosure, reload/undo, polling stability; retained real reward/Shiny/correction/Shopping flow.
- `artifacts/vr-ui3-final.log`: final visual adjustments verified through the production page, plus focused browser-rendered chooser contracts for Move Injection recipient replacement, Intensive Training's same-Pokémon/two-TM choice, Safe Haven's selection cap/deselection and Action Replay's three choices. The latter checks the UI's submitted commands, not a second server-effect certification.
- `artifacts/vr-ui3-mobile.log`: narrow confirmation accessibility and final desktop/mobile screenshots (`artifacts/vr-ui3-choices.png`, `artifacts/vr-ui-mobile.png`). External sprites use the harness's fallback when blocked.
- Changed JavaScript syntax checks and the documentation audit pass (`artifacts/vr-ui3-docs.log`). Existing authority, response and per-Gate evidence remains retained; the six previously recorded legacy post-roll failures were not rerun or dismissed.

## UI4 — review-ready player flow

Status: **accepted for user review**, December 11, 2026. The dedicated production tab retains the animated wheel, public watching, Demo seats and existing source handlers. No gameplay rules, authority, saves or undo formats changed.

- A compact next-step panel distinguishes Gate/reward decisions, responses, collection, Shiny selection, extra rolls and completion. Response/completion states link to the existing Live Referee. The current step is marked accessibly; redundant accepted-spin headings disappear when the actual chooser is present.
- Discovery and Shiny choices use sprites, searchable long lists, keyboard-scrollable grids and exact-value selection summaries. Token Draft enforces its selection count in the UI; Token Contract keeps its original credit calculation with readable quantities. Confirmation stays outside each scrolling grid. Search never substitutes another target or clears a hidden selection.
- Shared read rendering ignores older server versions and reuses the current view for equal versions. This closes an observed race where a late duplicate read erased Token Draft selections. Explicit refresh still reads authority without rebuilding an unchanged choice form. No additional polling, full-state requests or history copies were added.
- Collection and Shiny confirmation remain independent. Pending commands display Saving feedback and prevent repeated submissions through the same card; failed requests restore valid controls and retained choices.

### Verification and review handoff

`artifacts/vr-review-acceptance.log`: **14/14 production Chromium scenarios pass**. Coverage includes normal unseeded entry, paid Reroll/Live Referee response, extra-roll blocking, generated Pokémon rewards, Survey Team, Uncharted Territory, Swarm, Type Radar, Token Draft, Token Contract, Shiny collection, persisted reload, undo and progression to Shopping. The UI scenario also verifies same-version refresh preserves exact selection, Shiny search does not enable empty confirmation, filtering retains a hidden selected target, public watching, Demo seats, reduced motion, narrow layout and browser errors.

Earlier runs are retained: `artifacts/vr-review-browser.log` exposed the mixed reward/Shiny button-selection issue; `artifacts/vr-review-final.log` exposed duplicate reads clearing Token Draft choices. Both are fixed and included in final acceptance. `artifacts/vr-review-shiny.log` and `artifacts/vr-review-refresh.log` record their focused closures. Existing per-Gate authority evidence remains valid.

Desktop/mobile and completion screenshots were reviewed: `artifacts/vr-ui3-choices.png`, `artifacts/vr-ui-mobile.png`, `artifacts/v4-token2-choices.png`, `artifacts/v4-token4-claim.png` and `artifacts/vr-review-complete.png`. Syntax checks pass; `artifacts/vr-review-docs.log` records the documentation audit. The local server serves the current UI module (HTTP 200); refresh the app to load its new asset versions. Test fixtures used isolated servers, not local user saves.

Review focus: the full spin-to-collection rhythm, selection density and confirmation placement, watching another Trainer, and the handoff to/from Live Referee. All existing effect-specific controls remain connected; further bespoke layout adjustments should follow actual review feedback.

## Retained limitations and follow-up scope

1. Specialized complex reward layouts retain their accepted handlers and can be refined from review feedback; this is not a redesign of every source-specific screen.
2. Nested Pokémon/Candy/Token-offer batches retain their normal selection and Reroll rules. Animation covers Gate/reward wheels, not every nested random reward.
3. Reconcile the six older post-roll test expectations against current accepted source/placement contracts in a separate bounded maintenance pass. Do not change live odds to satisfy old fixtures.
