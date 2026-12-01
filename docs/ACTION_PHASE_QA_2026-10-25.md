# Action Phase QA — 2026-10-25

## Outcome

### Follow-up fixes — 2026-10-26

- The complete Route mount/runtime browser run now passes **61/61**, including Ball interactions, Route Pass handoff, persistence, undo, and Legacy access. Closing the previous page's live-update connection before test navigation removed the long-run timeouts.
- Fixed misleading save errors: server rule rejections now retain their actual explanation instead of claiming another client changed revision zero. Two focused regression tests pass.
- Fixed the player-sheet delegated keyboard/click handlers for non-element event targets. Restored active buff information in compact card hover text and accessible labels without expanding the grid.
- Updated browser fixtures to synchronize roster lists, isolate stored navigation/account state, use current preview/selection controls, await purchases, and undo the actual visit decision rather than its completion entry. Center restoration, Battle Report lost-reply recovery/privacy, Curse Ritual reward/undo, Frontier development/research, Hunt, room assignment, and Action ownership pass in focused runs.
- Fixed Battle Report retry selections being cleared by a render after a lost acknowledgement. Selection drafts are memory-only and scoped to game, account, identity epoch, Gym, Trainer and report session; cleanup removes them. The regression deliberately renders between failure and retry and checks reuse of the original request ID.
- Corrected remaining QA setup/timing: reload server-derived Route eligibility after adding an Adaptive opponent; disable Demo control overrides for private-team and room-chat revocation checks; await Hunt choices after reward-data loading. Focused Adaptive, report, chat and save-error tests pass **22/22**.
- User-reported game-opening failure reproduced on the actual local server: `temporary-vending-rules.js` returned 404 and `SagaVendingRules` was undefined. The server process predated the new asset allowlist. Restarted only the confirmed port-4173 server, verified the asset returns 200, and opened Beta8 to the visible Action Phase. No reset or save deletion was performed.

The sections below preserve the original QA observations before these fixes.

Server-side Action Phase checks pass, including the new paired Route Pass Ball scenarios. Broad browser suites are **not clean**. Failures below are test observations, not all confirmed gameplay defects. No gameplay implementation was changed during this QA pass; only regression tests and this report were added. Test servers used temporary data directories, not user saves.

## Passing checks

- Action server suite: 115/115.
- Route rolls/server/privacy suite: 37/37 (before the three new Ball cases).
- Temporary destinations, Dragon, Vending resolvers/shared rewards/integrations: 60/60.
- New Route Pass second-encounter Beast Ball, Dream Ball and Master Ball scenarios: 3/3. Each verifies acquisition, one Action spent, serialization and whole-Action undo restoring the exact Ball.
- Isolated connected-browser Route Pass handoff: first acquisition selects the second opportunity; Dream Ball grant survives authoritative reload; total cost remains one Action.
- Isolated browser Ball scenarios: host approval of amended choices, Beast/Dream permanent grants, and Extra Encounter/Repel/Master Ball exact-once reload all pass (3/3).
- Battle Report server scenarios: 9/9; this does not cover the browser recovery failure below.
- Sandbox: 26/26. Documentation and Token contract audits pass.

## Reproduced browser failures

1. **Location start controls:** Graveyard's older browser scenario cannot find `[data-modern-start]` after its `prepareLocation` helper. The same missing-start pattern affects several older location tests. Graveyard fails independently as well as in the broad suite; determine whether the helper targets the wrong workspace or the current UI omits access before treating these as gameplay failures.
2. **Center linked save conflict:** the isolated restoration/immunity scenario fails at visit start with “unsaved local changes and another client has already changed the game.” It does not reach restoration. Investigate fixture setup and real save reconciliation separately.
3. **Private Battle Report:** the isolated lost-response scenario times out waiting for the report request/button recovery. This remains unresolved; passing server report tests do not establish browser correctness.
4. **Player-sheet buff assertion:** the isolated Continue scenario reaches the player sheet but expects `STAB Injection: Steam Eruption` in the roster row; the row contains only Pokémon name/tier. Check current intended details presentation before calling this a missing effect.
5. **Static Route layout assertion:** the mount test expects a fixed viewport `height` rule while the stylesheet currently has `display:block; width:100%; min-width:0; max-height:100%; margin:0`. This is a source-contract mismatch, not evidence of a visually reproduced layout defect.

## Cross-test contamination evidence

Room/account setup fails in the broad location run but passes alone. Beast/Dream browser controls also fail in the broad runtime sequence yet pass in isolation. These differences indicate order-sensitive setup or state leakage requiring diagnosis; do not count every subsequent missing-control failure as a separate gameplay bug.

## Completed broad Route/browser run

The combined mount/runtime run finished with **50 passed, 10 failed**. Failures were the static geometry assertion, roster buff-text assertion, Game Corner visit timeout, Center save conflict, Route undo/reacquisition timeout, Beast/Dream control lookup, destination preview assertion, and three Legacy retrieval/transfer control scenarios. The Legacy scenarios reported an unmounted panel, missing clickable control, and missing encounter choice respectively; they have not been isolated yet. The new connected Route Pass test was added after this run started and passed separately.

Passing connected scenarios included Shop Badge purchase/refund, Ditto conversion/undo, Bulletin payout/undo and rollover, roster release/undo, and Series carryover/finalization. This is mixed regression evidence, not a clean Action Phase sign-off. Prioritize save reconciliation and browser fixture isolation before interpreting the remaining UI failures.

## Remaining coverage

The new connected Route Pass test exercises the command/navigation handoff rather than every mouse-click affordance. The complete Vending Machine remains disabled and cannot yet receive end-to-end player QA. Full broad-browser success is not claimed.
