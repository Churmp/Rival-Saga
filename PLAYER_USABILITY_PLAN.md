> **Authority: IMPLEMENTATION PLAN / ACCEPTANCE CHECKLIST**
> December 21, 2026. See [audit](PLAYER_USABILITY_AUDIT.md) and [gameplay authority](RULEBOOK.md).

# Player experience

## Usability checklist · December 22

- [x] UX1. Response guidance and Pass emphasis use the same enabled options as the response buttons. Covered a Youngster with only a redirect, affordable and unaffordable Shard Fusion, and an empty hand.
- [x] UX2. Agenda and Live Referee show public targets and the likely consequence. Group exact Pokémon by Trainer, distinguish duplicate copies, name species for global restrictions and keep hidden selections private. All 65 registered Referee roots have preview text.
- [x] UX3. Fit the Referee below the actual navigation bar. Check floating, expanded and restored layouts, including short landscape screens.
- [x] UX4. Show **Respond** and **Defend** in the header. A current response notification opens the same decision as Agenda. Expired notifications have no effect.
- [x] UX5. Show regular and bonus rounds, Actions remaining, current Trainer and next eligible Trainer in Agenda. Hide predictions during unfinished visits and interruptions.
- [x] UX6. Explain passing on the current response and identify the parent in nested responses. Check Immunity, Brick Break and Counterspell through reload.
- [x] UX7. Explain the 2.5-second Auto-pass delay, pause and return to Ask in Agenda. Keep Ask as the default.
- [x] UX8. Agenda and Live Referee follow the same ordered decision across overlapping prompts. Verified private protection choices, compulsory Substitute followed by an optional claim, required and optional rewards, reload and host undo.
- [x] UX9. A generic background tab cue and an opt-in turn chime use the current owner's Agenda signal. Sound starts off and resets on leaving the game or reloading. Repainting the same task does not replay the chime.
- [ ] UX10. Run U6b with people. Measure pass frequency and time spent waiting separately from decision time. Check actual touch and sound on different devices.
  - [Observer worksheet](docs/playtest-observer.html) and [recording instructions](docs/PLAYTEST_READINESS.md#observing-a-handoff) ready. The simulated timer and CSV checks do not measure human pacing.

## Handoffs and outcomes · December 26

- [x] UX11. [Walk through a Gym](PLAYER_USABILITY_AUDIT.md#december-26-walkthrough--ux11) from the player's perspective. Identify the decision owner, destination and remaining human checks. [Staged Chromium checks](scripts/test-action-locations-browser.js) cover twelve points, including both linked preparation states, plus carryover and the final Saga.
- [x] UX12. Agenda and Live Referee share the next step and navigation. Check free previews, committed visits, Ready and editing, private revisions, final Shopping and the host's last settlement. Opening Team Builder from either surface clears the floating panel.
- [x] UX13. Show the latest resolved Referee interaction from this Gym in Agenda and the idle Referee. Keep the next choice first. [Chromium checks](scripts/test-token-browser.js) cover Revenge into Vulture, automatic Substitute, redacted targets, reload, host undo and one Compensation Payout per surface. History and Activity Log show the breakdown. Dedicated Action and reward results remain in their own screens. Only effects with matching visible receipts contribute extra detail.

- [x] UX14. Keep Pass and its explanation available while scrolling a long list of responses. Show an option count for multiple choices. Check a single option, an empty hand, unavailable offers and 16 staged options in portrait and landscape.
- [x] UX15. Open Agenda at the current task. Hand keyboard focus to the decision area when following a response. Check Enter, Tab through choices, Escape back to the header and a live render with focus elsewhere. [Chromium coverage](scripts/test-action-locations-browser.js) includes a real keyboard sequence in a staged response and an independent multiplayer pass and undo.

## Player Sheet

- [x] UX16. Keep the existing Trainer frame, scenery, opacity controls and grid density. Distinguish owned copies and show up to two effect labels and an overflow count on a tile. [Route browser coverage](scripts/test-v2-route-runtime-sequences.js) checks staged active and expired grants on a newly acquired Pokémon through reload.
- [x] UX17. Select a Pokémon to inspect tier, MVP score, KOs, effects and restrictions in the existing action menu. Check two copies with different Ban eligibility, keyboard open and return, and viewport fit at 320, 390 and 1440 px. [Trainer card checks](scripts/test-trainer-card-browser.js) use isolated game data and block external sprites. Physical devices and player feedback remain open.

- [x] UX18. Search the current inventory tab and inspect quantities, unit values, rules and move stats without leaving the sheet. Keep Trainer art and the opacity setting visible through Inventory and Abilities. [Inventory and appearance](scripts/test-trainer-card-browser.js) cover 320, 390 and 1440 px, keyboard return and saved appearance.
- [x] UX19. Explain blocked and reserved copies on inspection. Recheck permissions and eligibility on Review. A rival can see public details without private play options. Use the usual destination for contextual tools such as Route effects. [Inventory checks](scripts/test-trainer-card-browser.js) cover an unavailable response, a restricted Item and a stale choice. [Quick Ball](scripts/test-action-locations-browser.js) covers mixed reserved and available copies.
- [x] UX20. A review focuses the eligible Referee choice or opens the existing encounter picker. A declaration can reserve a Token before final confirmation. [Referee checks](scripts/test-token-browser.js) verify Substitute selection, clearing, reload and withdrawal, and Immunity against Incinerate. [Quick Ball](scripts/test-action-locations-browser.js) shows the release cost, saved result, reload and host undo. These are focused paths through the shared controls. Observe response speed and clarity during UX10.

## Action destinations

- [x] UX21. Keep browsing free and put the selected payment on the confirmation control. Recheck turn and Action availability when changing payment. Preserve the exact Frontier Pokémon and eligible pass across a same-player refresh. [Browser checks](scripts/test-action-locations-browser.js) cover Transit Strike with one Action left, a rival’s turn, switching a VIP visit to a pass and back, Route and facility pass use, reload and undo.
- [x] UX22. Explain what the visit unlocks before confirmation. Keep rewards hidden and account for changes to the Store discount, Center treatments, House Credit, Bulletin and Ranger visits. Preserve the artwork behind translucent panels. Check destination spacing and reachable confirmation at 320, 390 and 1280 px. [Signed-in checks](scripts/test-action-locations-browser.js) follow a Game Corner draft through reload and reverse Center services and entry.

- [x] UX23. Show the latest result, actual Action cost and remaining benefits within the current visit. Keep the artwork visible. A completed visit can show its last result to its owner. [Store and Center checks](scripts/test-action-locations-browser.js) cover signed-in purchases, reload, spectator exclusion and undo.
- [x] UX24. Explain required rewards, Rites, games and quest choices before Finish Visit. Show step takes the player to the existing control without spending or submitting. [Frontier checks](scripts/test-action-locations-browser.js) cover a pending choice after reload, server refusal to finish early, keyboard focus and layout at 320, 390 and 1280 px.
- [x] UX25. Share the next step with Agenda and show the acting Trainer and handoff in the destination bar. Preserve Route, temporary destination and Legacy choice screens. [Handoff checks](scripts/test-action-locations-browser.js) cover a signed-in paid visit, repeated finish clicks, a spectator view and staged free and final turns.

## Returning to multiplayer

- [x] UX26. Agenda shows what changed while the signed-in Trainer was away, with Activity Log and Dismiss below the current decision. The [browser checks](scripts/test-action-locations-browser.js) cover an unchanged tab, Action usage, a phase change, team progress, a response handoff across reload, a spectator and an account switch. This is a comparison of current progress with the previous view. Activity Log retains the detailed history.
- [x] UX27. Agenda and the idle Live Referee open the acting Trainer’s workspace. A mandatory visit choice uses the existing Show step control. The Frontier check reaches training from both surfaces without selecting or buying anything. Other visits use their existing choice controls when available.
- [x] UX28. Show the public response priority holder while waiting. Team Building names the Trainers still preparing, using the same readiness rules as the counter. Private decisions keep their own waiting view. Verified a five-seat response with a spectator, undo and private Presence, plus staged readiness changes and Agenda controls at 320, 390 and 1280 px.

Human check for UX10. Have a player step away during a response, then come back during someone else's visit. Can they tell whose turn it is and return to their next choice without prompting?

## Following Referee decisions

- [x] UX29. Live Referee shows a collapsible response order below the choices. Open steps follow current priority. History retains declaration order and labels closed steps by outcome. [Chromium checks](scripts/test-token-browser.js) follow Restrict, Immunity and Counterspell and keep Pass reachable at 320 × 760, 800 × 390 and 1280 × 820.
- [x] UX30. Show selection count, maximum and preserved Substitutes during optional protection. Keep Pass available after a selection. Verified Insurance Policy and Guardian Angel on duplicate targets, selection changes, passing both into automatic Substitute and Vulture, and staged mixed Trainer and Pokémon choices. Presence shows the selected cost. Mandatory Backup Save retains its own confirmation.
- [x] UX31. Agenda and Referee retain the latest completed result while a subsequent chain is pending. Match earlier responses to their own public log and audit entries. Verified Brick Break, Counterspell, delayed Teleport, missing or undone receipts, reload and whole-use undo. A response that directly ends the chain can supply the final result.

Human check for UX10. Ask players to predict which effect resolves next, decide whether to save a Substitute, and explain what Counterspell returned after the chain closed.

## First Gym and recovery

- [x] UX32. Open **How to play this step** under the current Agenda task. The guide follows the phase and current decision, distinguishes the signed-in Trainer from the viewed sheet and links to My abilities and Gym rules. Spectators get public guidance. [Chromium checks](scripts/test-action-locations-browser.js) cover 320, 390 and 1280 px.
- [x] UX33. A blocked phase change explains the next step and offers navigation. Checked an unfinished Battle Frontier choice, remaining Actions, a pending facility reward, Double Grave collection and Screech, and private team revisions. A live handoff updates the prompt. Clearing the blocker dismisses it and requires a fresh advance.
- [x] UX34. [Five-Trainer rehearsal](scripts/test-token-browser.js) reached Gym 4 with Demo off. Three Gyms recorded 15, 21 and 25 Actions and ten battles each. Reload, retry, correction of a fifth visit, payout undo and repayment, Victory Road, Shopping and privacy passed. The rehearsal uses controlled draws, prepared teams and a mix of browser and API commands. A separate [six-session check](scripts/test-action-locations-browser.js) covered five Trainers and a spectator during response handoff, reconnect and undo.

Human check for UX10. Have a new player find their abilities while viewing a rival and resume a blocked visit without coaching. Measure time spent locating the next choice separately from time spent deciding.

## Foundation

- [x] U1. Share round selection across server and browser. Preserve free visits, one turn for two-Action Transit Strike, pending operations, reload and correction. With allowances 3/5/4/4/3 the bonus rounds are B C D, then B.
- [x] U2. Audit eight destinations, Legacy and secret Actions. Allow inspection while waiting. Block illegal commits, preserve valid free uses and allow a committed visit to finish.
- [x] U3. Replace the Agenda count beside LR with a compact personal signal. Retain an expandable checklist, phase map and navigation. Test collapsed, waiting, owner, spectator, reload and narrow widths.
- [x] U4. Reconcile Team Lock and Referee messages. Check representative required decisions through Gym End, owner privacy, host blockers and reconnects. See coverage below.
- [x] U5. Implement opt-in response timing through the existing authorized Pass command. Verify cancellation, stale requests, privacy, reload and host correction. Carry independent device playtesting into U6.
- [x] U6a. Exercise live response delivery to five independent Trainer accounts and one spectator, reconnect the next responder, undo while a third Trainer browses Battle and check all six views.
- [ ] U6b. Run the [uncoached multiplayer playtest](PLAYER_USABILITY_AUDIT.md#scope-and-follow-up) on separate devices. Check physical touch, time to find a decision, missed signals, reminders, and perceived Auto-pass pacing. The optional-opportunities discussion remains paused.

## Evidence and next checks

- [UX2 and UX8 browser checks](scripts/test-token-browser.js) verify preview text coverage across the Referee registry and representative public and private targets. Foresight identifies five copies. A staged queue exercises Insurance Policy, Guardian Angel, Presence and a redacted waiting view. The authenticated Revenge case passes both optional defenses, consumes Substitute on one target and offers only the released Pokémon to Vulture. Reload and separate host reversals restore the claim and release. Registry coverage checks text availability only.
- Victory Road keeps the server's saved response owner and return point across reload. Waiver Claim checks the saved decision directly. The Restriction Order follow-up is closed. Both Immunity and Teleport now run against Red's matching Active and Legacy Lucario in the browser. The stored copy neither needs protection nor earns compensation.

- [EM30–31](EFFECT_MATRIX.md#em3031--concurrent-choices-and-required-rewards) stages twelve steps in Chromium and checks the current phase marker, destination and both attention signals. For U6b, ask a player with two simultaneous Class choices to find the second one, then observe whether they can distinguish an earned reward from an optional promotion without coaching.

- [Rotation tests](scripts/test-action-rotation.js) exercise four complete sequences, serialized reload, removing a visit from the count, a free visit and a pending Route.
- [Browser tests](scripts/test-action-locations-browser.js) check eight standard destinations, Legacy, Black Market, Reassignment Office, Vending Machine, Sanctions Office, Repo Office, Swap Meet, Fusion Lab, Estate Office and Dragon's Den. The preview check uses an authenticated game with simulated turn order. Separate visit scenarios cover confirmation, reload and host correction.
- U3–4. [Agenda browser cases](scripts/test-action-locations-browser.js) cover collapsed response navigation, remaining Actions and next seat, the host Action blocker, Class preparation, Class reward ownership, Meta Maker, eight owner prompts including Presence and Mass Liberation payment, Team Building and Lock, an earned and unfinished Victory Road reward, and Gym End repayment. Shortcut visibility passed at 390 and 1264 px. Owner prompt combinations use targeted fixtures. This is not every Class or automatic protection sequence. Include an automatic protection immediately followed by a manual choice in U6b.
- U6a. Six isolated Chromium sessions in one temporary room received the pass and undo via live events, without forced state refresh. Only the priority owner had the response signal. The spectator had no Auto-pass control. Opening Battle during Actions previously created a schedule and conflicted with remote undo. The browsing Trainer now stays on Battle with a clean save and receives the restored priority.
- The earlier balance-write follow-up is closed in the [shared-save writer audit](docs/ACTION_SHARED_STATE_WRITERS.md#reproduced-boundaries).

## Approved response timing

**Pass ahead** appears in the Live Referee header or the collapsed interaction alert while you wait on an optional response in Ask mode. It passes once when your turn arrives. Choose **Cancel pass** to reconsider. Keep the tab in focus. A new response, connection loss or switching tabs clears the choice.

**Ask** is the default. In Agenda, enable **Auto-pass** for optional server-backed response priority on your own seat. Shift + P switches modes. Hold P or the Hold button to pause. Releasing starts a fresh 1.5 seconds. Click Ask to stop. LR highlights locally. Reload, losing focus, going offline or changing game, account or seat resets the mode.

Use a short cancellable delay before submitting each pass. Cancel locally on pause, lost connection or changed priority. Resuming cannot retract an accepted pass. Bind requests to the exact seat, interaction, prompt and version. Route them through normal authorization, receipts, history and correction. Require explicit choices for mandatory decisions, selectable protection, costs, targets and reward acceptance. Never auto-activate anything.

[Controller tests](scripts/test-referee-auto-pass.js) cover rapid toggles, overlapping holds, nested priority, later rounds, stale saves and rejection. [Signed-in Chromium](scripts/test-action-locations-browser.js) covers a real pass, replay, a competing client ID, reload, host undo, simulated spectator switch and 390/1264 px controls. U6 still needs simultaneous independent devices, physical touch and perceived pacing. Keep the delay independent of response inventory. A public pass carries no preference or eligibility indicator.
