> **Authority: USABILITY AUDIT / RECOMMENDATIONS**
> December 21, 2026. Observations and proposed acceptance checks only. [Rulebook](RULEBOOK.md) governs gameplay.

# Can the next player tell what to do?

## December 26 walkthrough · UX11

This review followed the prompts and destinations in the browser and source. It records what the interface offers. UX10 still needs people playing without coaching.

| Handoff | What the player can do | What to watch in playtesting |
| --- | --- | --- |
| Pre-Gym and Gym Start | Follow Class setup, enrollment and opening choices in Live Referee. Choose Done at the end of the personal pre-Gym step. | Does the host know when to begin? Can others tell when their turn arrives? |
| Actions | Preview for free, commit inside the destination, or resume a visit. Agenda shows remaining Actions and bonus rounds. | Does a player recognize an unfinished visit when returning from another screen? |
| Responses and defenses | Respond, Defend or Review takes precedence over phase navigation. Last result can explain an automatic save while a new choice is waiting. | Can a defender tell what passing lets happen? Does the next owner notice the handoff? |
| Team Building and Lock | Confirm Ready in Team Builder. Ready shows the count in Battle. Editing can reopen preparation. The last confirmation locks the teams together. | Can someone who is ready tell they can wait? Check Open Roster separately. |
| Sabotage and Team Preview | Locked teams stay hidden during Sabotage. A required revision directs its owner to Team Builder. Other players wait. Preview directs Trainers to Battle. | Can the owner find the affected slots and reconfirm? |
| Rival battles and payout | Find the matchup and report in Battle. The host finalizes. A finalized placement supplies the Trainer's payout. | Do players know where to check the amount? |
| Victory Road | Start a roll or finish an outstanding private reward. Other Trainers can review progress. | Does a player coming back after a response find the saved reward? |
| Shopping and Market Watcher | Check repayments, required rewards and orders in Shops. Eligible Market Watchers can choose or pass after closing. | Can a player distinguish a required choice from optional shopping? |
| Gym End and Series transition | Return to Live Referee for Gym End. Gym 9 carryover points to Shops until confirmed. The last Series ends with standings instead. | Can the host and a returning Trainer distinguish a pending confirmation from the final settlement? |

The [staged Gym](scripts/test-action-locations-browser.js) checks phase markers and destinations, plus specific readiness, revision and Series states. [Referee browser cases](scripts/test-token-browser.js) exercise selected live resolutions and reversals. The walkthrough does not simulate every combination in the table.

**December 21 follow-up.** See the [implementation checklist](PLAYER_USABILITY_PLAN.md). The original out-of-turn probe read the button's own disabled property. An ancestor fieldset also prevents activation. The six services blocked clicks but disabled other browsing controls as well. Use `:disabled` for effective availability. Observations below describe the original build.

The most useful prompt is often inside the Live Referee. The most important improvement is to tell the correct player when to open it. Keep ordinary browsing, team planning and shop comparison available while someone else acts.

## Findings in priority order

| Priority | Observed behavior | Player impact | Acceptance check |
| --- | --- | --- | --- |
| 1 | A pending Restrict gave Gold priority. With the Referee collapsed, the launcher still said LR / Open Live Referee. Opening it showed Gold's Choice, Immunity and Pass. | Everyone can wait on a player who has no visible reason to open the panel. | When an authorized answer is needed, show **Your response** in the header on every tab. One click opens the exact pending choice. Recompute after reload, answer, undo and seat change. Never display private options to others. |
| 1 | Team Lock showed “No decision pending” and “No player waiting” alongside “Gold, confirm and lock your battle team.” | A trainer may reasonably think they are done. | An unlocked owner sees **Lock your team** and a direct link. After server acknowledgement show **Team locked** and public progress. Keep the party and sets hidden. |
| 1 | A skipped seat can give another trainer consecutive turns while others still have Actions. See reproduction below. | Changes who can act before a rival, including competition for shared resources. | Check the intended order for unequal allowances. Exercise the same sequences in client, authoritative commands, reload and host undo before shipping a rotation change. |
| 2 | With Gold viewing and Red acting, the main Action screen emphasized Gold's 3/3 Actions. The Players toggle had zero rendered width on both sampled desktop widths. The open Referee correctly identified Red. | The player has to explore a location or open another panel to discover whose turn it is. | Show **Red is acting · You're next · 3 Actions left** when appropriate. Distinguish a resolving visit from a fresh turn. Show a short queue on demand, with reasons for skips or free visits. |
| 2 | Routes and Frontier disabled confirmation out of turn. Store, Game Corner, Graveyard, Ranger Base, Center and Bulletin Board disabled a containing fieldset. An attempted Store start left the save version and visit list unchanged. | The fieldset can also disable browsing controls. | Keep previews usable. Disable only the currently illegal commit, with the reason beside it. Recheck per source for a legal free visit, Demo control, special access or ongoing visit. |
| 2 | The host's Battle Phase button appeared enabled before all Actions were spent. Its tooltip listed order. The advance guard required all Actions. | Clicking becomes the way to discover the blocker. | Show the exact blocker and a route back to the pending task. Respect actual host and test permissions. |
| 2 | Agenda showed 0 with three Actions left, 6 from Team Building through Team Preview, 5 on Victory Road and 1 at both Shopping and Gym End. It counts reference lines. | The number looks like a task count and never tracks actual completion. | Use **Phase guide** for the static list. Reserve counts for current tasks, update after each resolution and omit irrelevant tasks. Include a direct route to any outstanding Momentum reward. |
| 3 | At 390 × 760, Frontier confirmation began below the viewport even with a small roster. All four sampled confirmations were reachable by scrolling. | A player can miss the next step. | Keep the selected Pokémon and commit cost visible with long lists. Check keyboard focus, zoom, on-screen keyboard and touch separately. |

## Timing and fairness

**Ordinary Actions.** Retain ordered commitments. A player can change a later player's legal options. Let players browse and plan in parallel, then refresh the cost, target and eligibility before spending. Avoid moving the viewport on a background update.

**Reproduced skipped-seat sequence.** In [the shared turn calculation](provisional-declaration-runtime.js), set the order to A B C D E. Record each completed visit under the acting trainer. Ordinary costs yield three full rounds. Giving only B the Extra Action perk yields those rounds followed by B. Now charge A two Actions on the first visit under Transit Strike and one on the second. Everyone else pays one per visit.

| Round | Current calculation | If advancing from the last occupied seat |
| --- | --- | --- |
| 1 | A B C D E | A B C D E |
| 2 | A B C D E | A B C D E |
| Remaining | **B B** C D E | B C D E B |

Both sequences spend exactly the same budgets. The calculation starts at total turn units modulo seat count and scans past exhausted trainers. Skipping A does not advance that count. The next search therefore starts at B again. Compare `actionDecisionContext` with `actionTurnInfo` in [the client](app.js). A fix should preserve the one-seat cost of a two-Action visit, zero-cost timing, unresolved visits and historical undo. This was a runtime simulation, not a five-account playthrough.

**Responses.** [Priority](referee-priority.js) puts directly affected eligible players first, then rotates through eligible seats. That ordering gives the target the first meaningful defensive decision. Ordinary location visits already skip response priority. In a five-seat Restrict fixture with empty inventories and all five eligible, the [pass handler](referee-pass-command.js) recorded B, C, D, E, A before resolution. A nested response in the same fixture excluded its responder and needed four passes. [Automatic resolution](referee-auto-resolution.js) can handle a completed window. It does not eliminate these preceding decisions.

Keep priority and optional protections. First improve the current responder's notification and make Pass explain its scope. Before considering automation, verify **all** legal sources, including Class, Perk, redirect and pending defensive choices. A visible automatic skip can leak private information. A hand with no response Tokens alone is insufficient evidence. Do not collect binding passes from later seats before the chain is known.

## Proposed shared prompt

Keep one compact, persistent line with one contextual button, derived from existing server permissions, active interaction, phase and private owner choices. It should follow the current legal step, never create a new timing window.

| Situation | Owner sees | Other players see |
| --- | --- | --- |
| Open response | Your response · Review | Waiting for a response |
| Unfinished visit | Finish your Graveyard visit · Resume | Gold is resolving an Action |
| Turn available | Your turn · 2 Actions left · Choose location | Gold is acting |
| Team confirmed | Team locked · 3 of 5 ready | Public readiness only |
| Pending private reward | Choose your reward · Open Victory Road | Public phase progress only |
| All requirements met | Host can advance · Continue | Waiting for host |

Use the most specific permitted public wording. Never expose a private decision, its existence or the owner's identity where that would reveal hidden information. Separate required work from optional opportunities. Announce a newly actionable task once, preserve focus while typing, and restore the same task after reconnecting. Avoid a competing dashboard.

## Scope and follow-up

Used isolated Chromium games through the [Action browser harness](scripts/test-action-locations-browser.js), a linked host seat with testing overrides disabled, controlled phase and response fixtures, and the shared server decision functions. Sampled 1264, 1850 and 390 CSS-pixel widths. No live saves were used. The tests establish interface states and command counts. They do not measure human reaction times, a full competitive match or every Class interaction.

For the next playtest use five independent accounts plus a spectator. Give each player no coaching for the first Gym. At each handoff record whether the correct person can name their next step, time to first correct click, attempts on blocked controls, required passes, and host reminders. Separate time spent choosing from time spent discovering whose turn it is. Include a reconnect during a response, an unclaimed reward, a pending optional Class effect, an unequal Action budget, and an undo while another player is browsing.
