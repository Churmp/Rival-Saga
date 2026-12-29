> **Authority: PLAYTEST ASSESSMENT**
> December 26, 2026 · Local Windows working tree based on e5e0c43. This is a dated assessment of the integrated working files. It does not certify a clean checkout or change gameplay rules.

# Rival Saga playtest readiness

**Go for a private, unscored Gym with five trusted Trainers and a spectator.** Use a disposable room. The later-Series and finale rehearsal passed with prepared history. Independent-device testing and sustained campaign play remain open before competitive standings and public recruitment.

## Track review

The [Effect Matrix inventory](../EFFECT_MATRIX_AUDIT.md) and [Class assignments](../CLASS_PARALLEL_PLAN.md) account for 38 Classes. A binding connects an ability to shared guidance or gameplay code. It cannot establish whether every interaction works.

| Track | Classes | Native bindings | What to test |
| --- | ---: | ---: | --- |
| [A](../CLASS_TRACK_A.md) | 10 | 53/53 | Response priority, choosing or passing on defenses, host correction, bonus Action order and personal reminders. Observe whether players recognize when their turn starts. |
| [B](../CLASS_TRACK_B.md) | 10 | 64/64 | Flock Bonus and Dragon Trial after reload and Class loss. Both primary and secondary guidance checks passed after the latest changes. Include fixed acquisition rewards in a later session. |
| [C](../CLASS_TRACK_C.md) | 9 | 57/57 | Try finding an earned reward after losing a Class. Check Family Visit and Later, Loser on returning to a Route. Casino Regular and Daycare Pairing still need dedicated usability review. |
| [D](../CLASS_TRACK_D.md) | 9 | 56/56 | Watch whether the Sage owner notices Blessing before payout. Test Actor's Open Forecast takeover before final confirmation. CD112 records the ruling. CD132 closed Actor. |

All 38 Classes appear in the catalog. [Chromium checks](../scripts/test-action-locations-browser.js) found exactly one Player Sheet card with rule text for each of the 230 abilities. The [Actor audit](../scripts/audit-actor-coverage.js) reports zero outstanding copy flags and zero pending timing reviews.

**All 230 abilities have reviewed links to their native gameplay handlers.** The [last 28 bindings](../class-track-d-matrix.js) preserve the original commands. [Regression checks](../scripts/test-class-d-matrix.js) follow Cursed Mark through Substitute and reversal after reload, and verify that Martyrdom preserves shields and reverses payments, Class loss and team changes. The focused run passed 438 tests. Separate Chromium checks passed for Actor, Dirty Trick, Momentum Screech and Berry Access.

**Team Lock regression follow-up, December 26.** Of the 151 failures reported at [CD132](../CLASS_TRACK_D.md#cd132--actor-final-acceptance-and-closeout), 144 reproduced on the current checkout. Updated the test drafts and confirmed required seats before testing locks and payout. The three affected suites passed 504 of 506 together. The two remaining M9.11 cases passed on rerun after the rivals used legal moves under Bluntmons. Another 141 related checks passed. This closes the three-suite handoff. The full 127-file selection was not rerun.

[Late Registration](../scripts/test-team-readiness.js) now rejects incorrect pool sizes and pools without a legal final party before recording approval. [Chromium](../scripts/test-token-browser.js) exercised individual confirmations in a host-controlled room, collective lock, Preview, Free Agency and reload. [School of Fish](../scripts/test-class-school-of-fish-browser.js) exercised private delivery and Activity Log correction. These automated runs used temporary rooms.

## Shared evidence

- The December 26 [five-Trainer scenario](../scripts/test-token-browser.js) runs with Demo off. The standard case covers 15, 21 and 25 Actions, 15 Team Locks and 30 reported battles through Gym 4 entry. It exercises Sage Blessing through the owner’s Live Referee, payout retry, host undo and re-payment. The spectator sees species at Preview and cannot confirm a team or claim a reward.
- The [extended run](../scripts/five-trainer-series.js) continues through Gym 9. The first Pokémon Center visit in each later Gym uses the signed-in browser. The remaining visits use authenticated commands. An older save with Red selected in the opponent drawer also passed the Gym 7 opening visit after the local navigation fix.
- Gym 9 Shopping awards the Series payout once. The host cannot choose for rivals. One Trainer changes all three choices following host undo. After transition and reload, Johto Gym 1 has 15 carried Pokémon, 15 Legacy Pokémon in the five Battle Boxes, 11 slots per box and the starter procedure pending. These small rosters do not test an overflowing box in this walkthrough.
- Temporary Windows file locks interrupted an earlier run. [Storage tests](../scripts/test-game-record-store.js) now force both transient and persistent failures. A failed Center save leaves the prior reservation intact. The same command can be retried without spending an extra Action.
- The walkthrough uses controlled draws, prepared rosters and a mix of browser actions and authenticated commands. It gives evidence for continuity across Gyms. Independent-device usability and unrestricted Class combinations still need human testing.
- The [private playtest](../scripts/test-private-playtest.js) and [alpha fixture](../scripts/test-alpha-fixture.js) checks passed, including joining and restarting from a backup. These used temporary storage.
- Six [Chromium scenarios](../scripts/test-action-locations-browser.js) passed, covering five signed-in seats and a spectator, response handoff, reconnect, Activity Log requests and host approval, seat and room ownership changes, private sets, chat audiences and refresh.
- The [authorization regression](../scripts/test-action-authorization.js) rejects the previously accepted $500 increase. The [shared-save audit](ACTION_SHARED_STATE_WRITERS.md) rejected 80 unauthorized resource edits across a seated player and host with stored state unchanged. Chromium covered purchases, host corrections, Action resets, Player Sheet Ticket grant, undo request and approval. These checks apply to established account-linked rooms.
- Keep the [alpha matrix](../ALPHA_COMPLETION_MATRIX.md) as the release checklist. Its older Class summary predates the four-track work. The full campaign, all Perk interactions, automatic Bulletin Board evidence and physical-device pacing have not been certified here.

## Second Series opening — C1

The [five-Trainer handoff](../scripts/five-trainer-next-series.js) starts with settled Kanto Gym 9 in a disposable room. It uses five separate accounts with Demo off, three selected Pokémon and three other roster members per Trainer, and Classes obtained in Gym 5. Only fixture setup writes the save. The host finalizes twice with the same request. Each Trainer keeps their Class, rolls their regional starter in Live Referee and passes the pre-Gym window. Checks cover wrong-seat and early requests, retries, reload between rolls, retained money, Saga Points, tickets, Class identity and age, reset Badges and purchase counts, and the first Johto Action allowance.

At Action start the room has 15 retained Pokémon, 15 in Battle Boxes and five new starters. Open Roster, Headstart and Black Market Access are available to their recipient. The separate [Class expiration test](../scripts/test-series-transition-finalize.js) exercises a Class obtained at the start of Kanto Gym 1, its mandatory replacement, and starter receipt isolation.

The C2 fixture includes Fully Paralyzed covering Gym 9, pending restrictions from the superseded carryover rule and Sound KO Silence on the same Pokémon. After reload in Johto, both debuffs have expired and both Leftovers copies are available. The [declaration test](../scripts/test-fully-paralyzed-declaration.js) covers Gym 8 selection, responses, retries, undo, Gym 9 enforcement, rejection of new Gym 9 declarations and the Hoenn handoff.

Run `node --test --test-name-pattern=C1-C2 scripts/test-token-browser.js`. This short run complements the uninterrupted Kanto rehearsal below. It uses prepared outgoing results and controlled opening draws. It does not exercise overflowing Battle Boxes or the remaining Johto Gyms.

## Battle Box overflow — C3

Run `node --test --test-name-pattern="C3.*Five Trainers" scripts/test-token-browser.js`. The [overflow fixture](../scripts/five-trainer-box-overflow.js) starts at settled Kanto Gym 9 in a disposable room. Five accounts confirm zero to three carryovers. Their Legacy pools combine newly archived Pokémon, prior Battle Box members and inactive history. Opening draws are controlled. The server shuffles the actual Battle Boxes.

| Eligible Legacy Pokémon | In Johto Battle Box | Inactive |
| ---: | ---: | ---: |
| 16 | 11 | 5 |
| 11 | 11 | 0 |
| 10 | 10 | 0 |
| 12 | 11 | 1 |
| 18 | 11 | 7 |

After reload the non-host Trainer whose turn is first opens Legacy Access and swaps an inactive Pokémon into a full box. The test checks exact identities, permanent development, rejection of unauthorized and wrong-pool submissions, one Ticket and one Action spent, retry, host undo and reload. The [successive shuffle test](../scripts/test-series-transition-finalize.js) separately resumes at settled Kalos Gym 9 to exercise an 11-to-14 slot transition into Johto and retain both draw records.

## Second Series gameplay rehearsal — C4

**December 27, 2026 · Passed in linked segments.** Johto completed 212 Actions, 45 Team Locks, 90 Rival Battles, nine payouts and 45 base Victory Road rewards. The host corrected a carryover choice before entering Hoenn. Hoenn Gym 1 reloaded before starter rolls with 15 active carryovers and 20 Legacy records, all 35 identities accounted for and Battle Box capacity 14. The Kanto archive, prior battle records and results matched across the saved checkpoints.

The run resumed the same saved progression at the openings of Gyms 5 and 9 after adding the required Shared Garden choice and fixing settlement of sparse score histories. The browser also now preserves exact Fully Paralyzed records when saving after expiry. The fixed test copy isolated concurrent edits after a script load failure. An intermittent Gym 1 Preview stall did not recur on the successful path. Its cause remains open. This evidence covers linked progression, not an uninterrupted two-Series run or separate devices.

Performance observation for future testing: the expanded Gym 6 fixture measured 41.2 MB, including 31.4 MB of Class-change undo records after five simultaneous expirations. These are serialized test record sizes before storage compression. No history was pruned.

Run the [Johto scenario](../scripts/five-trainer-johto.js) separately in a stable working tree. It starts from prepared Kanto Gym 9 results in a disposable room. It uses the [shared Series driver](../scripts/five-trainer-series.js) with five linked accounts, a spectator and Demo off. A single Chromium profile switches accounts. The runner combines browser interactions with authenticated production commands.

```powershell
$env:RIVAL_SAGA_SECOND_SERIES = '1'
try {
  node --test --test-name-pattern='C4.*Five Trainers' scripts/test-token-browser.js
} finally {
  Remove-Item Env:RIVAL_SAGA_SECOND_SERIES
}
```

Each Trainer starts with four Legacy Tickets, keeps three Pokémon, rolls a Johto starter and spends two Actions retrieving two more Pokémon from the Battle Box. This room uses ordinary six-member teams. C1 retains its separate Open Roster check. Controlled opening, Class, Momentum and Victory Road draws make progression reproducible. The four remaining Gyms of each Kanto Class run out before Johto Gym 5. The replacement Classes include Aroma Lady, whose Shared Garden choice must resolve before payment.

## Later Series and Saga completion — C5

**Accepted December 27, 2026 for the bounded rehearsal.** The [campaign fixture](../scripts/five-trainer-saga.js) prepares Gym results, Class windows, roster additions and completed Victory Road rolls. It carries the same game through production Series settlement, carryover, Battle Box shuffles and starter commands, with serialization between Series. Two independent Chromium runs use disposable rooms and one browser profile switching accounts.

- **Eighth to ninth Series.** After Paldea, the host could choose only Galar. The room retained 72 Gym results and 720 battles. Five Trainers kept Classes, rolled starters, passed opening and reloaded in Action. Each had four active Pokémon, 32 in the Battle Box and six in inactive Legacy History.
- **Final Shopping and standings.** The record contained nine Series settlements, 81 Gym results, 810 Rival Battles, 405 completed reward records and 210 distinct Pokémon. Three Trainers tied on 264 Saga Points each. The host corrected one tiebreak result, reloaded, completed all three matches and finalized once. All five Trainers and the spectator saw the same ranking. Only the winner gained a win, all five Trainers received completion credit and the spectator received neither. Early, non-host and duplicate finalizations were checked separately from a retry of the original request.
- **Integrity.** Final Shopping rejects additional carryover. The server checks each settled Series for one battle per pair per Gym before ranking. A damaged archive missing a single reference previously changed the winner in this fixture. The [focused cases](../scripts/test-saga-completion.js) also cover unique record IDs, invalid Gym numbers, direct completion without a tie and protected historical results.

Run `npm.cmd run test:series-transition` for the transition suite and `node --test --test-name-pattern='\[C5\]' scripts/test-token-browser.js` for both browser cases. C5 does not measure 81 Gyms of live Action history, undo growth or independent-device delivery. C4's Preview and Class undo observations remain open.

## Ability interactions — C6

The [Sabotage rehearsal](../scripts/campaign-ability-browser.js) starts from prepared locked teams and uses separate signed-in Chromium contexts for three Trainers, a nonplaying host and a spectator on one machine. Each Trainer acts through the Live Referee. The host corrects the chain through the browser's undo command. Reproduce both cases with `node --test --test-name-pattern='\[C6\]' scripts/test-action-locations-browser.js`.

- Hex Maniac paid three Releases. Mystic reconnected, bought Immunity through Emergency Escape and paid $4,500 once. A retry succeeded without another charge. The server rejected a stale alternate payment and a spectator response. Brick Break negated Immunity and granted a temporary copy. Counterspell restored the purchased Token on cooldown. The chain finished automatically. Substitute spared one Meganium, Cursed Mark attached to it and the other two copies received Stall.
- Ace Trainer reconnected during a private Presence choice and protected one of two Meganium. A prior Cursed Mark propagated Stall to another species. Only the two affected locked slots required revisions. A non-host could not undo either scenario. Ordered host corrections restored inventory, balances, releases, protections, Presence and locked teams.

Both cases passed with no browser exceptions, console errors or unexpected dialogs. Nine related Token browser cases and 166 focused checks passed. This covers two linked interactions on a local server. Independent devices, sustained load and other Class pairings remain separate.

## Two Gyms of combined effects — C7

Run `node --test --test-name-pattern='\[C7\]' scripts/test-token-browser.js`. The [interaction rehearsal](../scripts/campaign-perk-interactions.js) uses the five-Trainer campaign runner in a disposable room with Demo off. It starts with prepared teams, Classes, two Perks per Trainer and $20,000 each. It uses one Chromium profile switching accounts and authenticated server commands. The opening, Modifier Roulette, Momentum and Victory Road draws are controlled. Token Roulette draws remain random. Battle reports use scripted winners, with the order reversed in Gym 2.

| Point in play | Verified interaction |
| --- | --- |
| Both openings | Elite Sponsor paid once per Gym. Two Blockade grants became two Embargo declarations each Gym. Mystic purchased Emergency Escape, and Sage used a Center Immunity. The first Center response used the Live Referee buttons. |
| Action Phase | Sale Week applied after the better store discount. Shop Regular survived a better discount, then applied once. Clearance Hunter expanded the offers and Franchise Owner received 11 payments across both Gyms. The roller replaced Sale Week with Prize Money. |
| Battle and payout | Ten team locks and 20 reports. Badge Case and Battle Pass followed placement and wins. Fair Play Bonus and Income Perk paid alongside Prize Money, which expired before Gym 2. Bet Slip paid six correct picks each Gym, including a corrected Hedge in Gym 2. Both Parlay choices resolved. |
| Gym handoffs | House Player and Casino Regular combined on free visits. The first Full House Jackpot funded Gym 2 Token Roulette without consuming credit. Five Trainers spent 35 Actions across two Gyms. Ten Headstarts left each Trainer with five Actions at Gym 3 entry. Gym 1 battles and both Mystic receipts remained intact. |

The room exposed three production issues. Browser normalization discarded Class purchase fields, Emergency Immunity lacked a recognized response ID, and browser-only Token expiry blocked the next Gym. The corrected run passed alongside 131 focused checks and three related browser regressions. [Lifecycle coverage](../scripts/test-referee-lifecycle.js) verifies exact expiry undo. C7 does not cover every ability, independent devices or a fully random campaign.

## Hostile abilities and competing defenses — C8

Run `node --test --test-name-pattern='\[C8\]' scripts/test-token-browser.js`. The [connected rehearsal](../scripts/campaign-hostile-interactions.js) starts at Kanto Gym 3, the first legal draw for both Class Modifiers. It supplies prior standings, Party history, builds, Perks, balances and inventory. The isolated test server fixes draws. Five authenticated seats use Chromium and ordinary HTTP commands in the same room with Demo overrides off. Battle outcomes are reported through the browser.

| Window | Checks |
| --- | --- |
| Double Major | Cold Wave suppresses Gambler while the secondary Mystic pays once to negate Blockade’s Embargo. Perk suppression stops Franchise Owner while Sage stays available. Rocket Grunt and Actor each pay for their own Stick-Up. Actor also gets a free Ranger Base visit through Casting Call. |
| Battle Results | Secondary Blackbelt teaches Aqua Jet and declines Limit Break. Green reports two Paralysis Bounty targets for host confirmation. Silver’s Bully prevents Green’s Fully Paralyzed from imposing a restriction. |
| Identity Crisis | Blue passes on Guardian Angel at opening. Temporary Mystic answers Embargo and temporary Rocket Grunt steals an Item. Green and Silver reach five paid Actions each from Momentum and Headstart. Franchise Owner resumes. |
| Five Steals | Red declines Insurance, letting Substitute intercept the first hit. Insurance saves the second. The third transfers only Red’s Abra. Blue allocates Guardian Angel and Ace Trainer’s Presence to successive attempts against a different Abra. |
| Gym 5 entry | Check exact owners, unique Pokémon IDs, original Class identities, paused ages, Infamy, Actor’s role and permanent training from Blackbelt and temporary Guitarist. Verify earlier Victory Road rolls survive the later claims and reload. |

The December 27 fresh run passed into Gym 5 in 252 seconds with 35 paid Actions, one free visit, 20 battles and ten Victory Road claims. It caught legacy browser defaults altering Fully Paralyzed events and two Sanctuary protection records, plus Host panel navigation invalidating Gym-end undo. All three saves passed after correction. Focused checks passed for Engineer declarations and reports (28 Node, three browser), Insurance and Guardian Angel (47), Referee lifecycle (nine), and Double Major and Identity Crisis correction (12). One browser switched accounts. Independent devices and uncontrolled draws remain separate checks.

## Hostile Events and forced roster changes — C9

Run `node --test --test-name-pattern='\[C9\]' scripts/test-token-browser.js`. The [five-seat rehearsal](../scripts/campaign-chaos.js) seeds two prior Gyms, standings, teams, Classes, Perks and inventory. The isolated backend controls draws. One Chromium session changes accounts and uses authenticated HTTP commands alongside browser controls, with Demo off. No live saves are involved.

| Window | Evidence |
| --- | --- |
| Clear Smog and Final Cut | Five secret choices. Presence saves one Pidgey’s permanent development and all five keep temporary bonuses. Presence protects a Charmander, Backup Save archives another, three are released and five Bulbasaur change owners. Insurance Fraud pays once. |
| Contested effects | Mystic spends $4,500 to negate Blockade’s Embargo. Immunity stops Steal and Counterspell restores that exact Token on cooldown. In a second chain Immunity negates Immunity and the exact Abra moves. Retried responses return duplicate receipts. |
| Sale Week, Extended Hours and Center Subsidy | Four paid Actions per Trainer plus a free Ranger visit. Check store pricing, Clearance Hunter, Shop Regular, Franchise Owner, Elite Sponsor, Center purchases and Rocket Grunt’s Stick-Up. |
| Battle and rewards | Rebuild five legal teams, verify draft privacy, reject spectator writes, reveal, report ten matches and check payouts including Battle Pass. Claim five rewards with retries and reload. |
| Gym 4 opening | Roster Roulette uses the new Parties. Presence, Insurance Policy and Guardian Angel together exclude four Pokémon. Check each allocation, unique identities, unchanged roster counts and ownership in the reconnected Action screen. |

December 28 passed in 90 seconds with 12 ownership changes at Roulette. Clear Smog and Final Cut now use searchable Trainer tabs with a pinned confirmation row. A browser hit test checks the selected card and confirmation are visible together. Changing Trainers clears the previous target. Focused browser coverage also passed for sealed choices, both roster Events’ saved restarts and Counterspell undo. The run uses reported battles and controlled draws. Independent devices and uncontrolled draws remain outside this checkpoint.

## Interrupted defenses and Class changes — C10

Run `node --test --test-name-pattern='\[C10\]' scripts/test-token-browser.js`. The [interference rehearsal](../scripts/campaign-interference.js) uses C9’s isolated, five-account setup with controlled draws and ordinary gameplay commands. It begins with two completed Gym records and ends during Kanto Gym 4 Actions.

| Window | Evidence |
| --- | --- |
| Gym 3 opening | Sale Week, Extended Hours, Center Subsidy and Double Major overlap. Gold uses one Presence against Great Reset and the other against Final Cut. Verify the card limit, deselection, permanent versus temporary development, Backup Save, Insurance Fraud and exact transfers. |
| Contested effects | Reconnect after each Immunity in a Steal chain. Substitute stops the surviving attempt. A second Steal moves that same Abra. Mystic stops Cold Wave while a separate Cold Wave suppresses Sage and leaves secondary Actor active. |
| Actions and Battle | Green’s secondary Youngster excludes the sole Series leader from Stick-Up. Green takes Blue’s purchase. Red copies Stick-Up against Gold. Complete 20 Actions and a free visit, lock five Magikarp with Splash, report ten battles and claim five Victory Road rewards. |
| Phase checks | Before Shopping, identify who must choose Level rewards without exposing private choices. Green applies three Beginner’s Grit Levels through Battle. After Shopping, pause the next Gym for Green to teach two Role Model moves. Verify each blocked phase stays saved and advancement works after the owner acts. |
| Gym 4 opening | Gold spends Presence to keep Ace Trainer through Identity Crisis. Blue reserves Guardian Angel for Roulette. Insurance, Guardian Angel and the remaining Presence protect three exact Pokémon. Twelve change owners. Verify roster counts and owners after reconnect, then use temporary Mystic against Blockade. |

The December 28 run passed in 163 seconds. Splash already existed as move 150. Removing the singles exclusion restored 36 level-up entries and 13 compatibility entries using the existing importer. The browser and server both recognized Magikarp’s level 1 move. Separate Role Model correction scenarios now isolate their test sessions after Host Log authorization warnings between rooms. The rehearsal uses a single browser and reported battles, with independent device concurrency and battle simulation outside its scope.

## Loans under pressure — C11

Run `node --test --test-name-pattern='\[C11\]' scripts/test-token-browser.js`. The [loan rehearsal](../scripts/campaign-loans.js) uses five authenticated Trainers and a spectator in a temporary room. Two earlier Gym records are seeded. Draws and battle outcomes are controlled. All later changes use gameplay commands and browser interactions.

| Window | What to check |
| --- | --- |
| Gym 3 | Play through Clear Smog and Final Cut under Sale Week, Extended Hours and Center Subsidy. Use the free Ranger visit, Stick-Up and shop Perks. After Battle, Red borrows Blue’s and Green’s Abra. Silver earns Insurance Policy and Blue earns Guardian Angel. |
| Gym 4 | Roster Roulette moves 16 Pokémon while Insurance, Guardian Angel and Presence save four. Red trades Blue’s Abra for Silver’s unborrowed Abra. Check the lender on both sides, confirm the Graveyard exclusion, then use Rare Candy. Gold overcomes Immunity to steal Green’s Abra. Substitute stops a second theft. Counterspell restores another Steal on cooldown. |
| Gym 5 | Insurance renews and protects Silver’s borrowed Abra. Neither loan joins a Battle Party. Check private team locks, public previews and all ten results per Gym. At payout both Abra must return once with the correct identities and development. Retry, undo, re-pay and reconnect. |

For manual QA, offer two copies of the same species. The lender and time left should be readable before accepting. A loan indicator should disappear on return. The active turn remains available in Table details while reviewing a trade.

December 28 verification passed in 391 seconds with 65 paid Actions, one free visit, 30 reported matches and ten Victory Road claims. The next trade and counteroffer scenario passed in the same browser. Payout now accepts the exact expiration of a Final Party rollback record at the 50-entry limit. Undo removes newly appended loan history rows after compact storage and preserves the original development. This run exercises one browser switching accounts, with no independent device concurrency or battle simulation.

## Evolution and transferred training — C12

Run `node --test --test-name-pattern='\[(C12|C12-PICKER|REF-B3-SURGING|BROWSER-026)\]' scripts/test-token-browser.js`. The [training campaign](../scripts/campaign-development.js) starts from two seeded Gym records. It uses five signed-in seats in one Chromium browser, an isolated backend, controlled draws and reported battle results. Frontier's replay fixes the offers. Each visit, purchase, customization and subsequent transfer uses the normal commands.

| Window | What to check |
| --- | --- |
| Gym 3 opening and Actions | Combine The Great Reset, Final Cut, four Modifiers including Double Major, copied Stick-Up and a free Ranger visit. Train all five Pokémon with Battle Ready, a permanent Ability and move, and a trial move. Retry Red’s three training choices. |
| Evolution and theft | Red evolves Abra into Kadabra. Competing Immunities and Substitute stop the first Steal. Green steals it on the second attempt and evolves it into Alakazam. Red takes Green’s Abra and evolves it. Reject commands from the old owner and attempts to act as the new one. Blue removes Gible from the indicated draft slot and evolves it into Gabite. |
| Team Lock and results | Inspect all five sixth-slot snapshots for the exact Pokémon, injected Ability and both moves. Reject locked evolution. Report ten matches, collect Class rewards, pay out, resolve Victory Road and finish shopping. |
| Gym 4 | Verify that Roulette respects Insurance, Guardian Angel and Presence. Temporary Mystic answers Blockade. Only permanent training remains available for all five Pokémon. Check the new owner’s Gabite evolution and reversal after reconnecting. |

The separate Eevee case checks all eight tier labels and an exact-copy ceiling. The browser blocks remote sprites, exercising the initials fallback. The screenshot is saved as `c12-evolution.png` in the system temporary directory. The Surging Strikes case checks reload, saving before undo, and loading old paired name and ID lists without creating extra Pokémon.

## Development under pressure — C13

The two rehearsals follow [C12](#evolution-and-transferred-training--c12) through the same Gym 3 team submissions, then take different Victory Road paths in separate temporary rooms. Each uses five accounts, controlled draws and ten reported matches. Run either with `node --test --test-name-pattern='\[C13\]' scripts/test-token-browser.js` or substitute `C13-DONORS` for `C13`.

- [Suppression and rerolls](../scripts/campaign-suppression.js). In Gym 4, Haze both trained Psychic species, Devolve Gold’s Gabite, then have Blue steal Green’s Alakazam. Check the new owner’s collection and actual team access. Use Wicked Blow, hit that same identity again with Surging Strikes alongside Kadabra, then Clear Smog. Inspect another Trainer’s sheet and save before host undo. The rerolled species, ownership and ceilings must stay intact while the removed development returns.
- [Donor rewards](../scripts/campaign-donors.js). Use Gold’s trained Gible for Inheritance and Green’s stolen, evolved Alakazam for DNA Splice. Check the two Magikarp before and after the Gym change. Inheritance should lose trial Ice Beam and retain Dragon Darts and Drizzle. DNA Splice should retain the selected trial Surf and Levitate permanently, without copying Psystrike. Neither released donor can enter Roulette.

For manual QA, check the collection detail before and after Haze. Paused traits should be distinguishable from active bonuses. Devolve should name the temporary form, and a reroll limit should show the lowest applicable tier.

December 28 verification passed in 183 seconds for suppression and 118 seconds for donor rewards. Roulette moved 12 and 14 Pokémon respectively. In the donor run, Blue received the Inheritance Magikarp and Red received the DNA Splice Magikarp. Their team builders matched server eligibility after reconnect. In the suppression run, Blue's stolen Alakazam became Aipom and then Gulpin. Host undo restored the removed training on Gulpin after a sheet change and save. Replacement species can vary.

## Money under pressure — C14

Run `node --test --test-name-pattern='\[C14(-TAX)?\]' scripts/test-token-browser.js`. These use isolated local rooms and real browser and server commands. The [five-Trainer campaign](../scripts/campaign-finance.js) seeds two prior Gyms, controls draws, and reports ten Gym 3 matches. It switches accounts in one browser. The [debt sequence](../scripts/campaign-debt.js) continues through Gym 4 Actions.

- Stack two Blue Paydays. Green pays $2,000 on Blockade even when Blue spends $4,500 on Mystic. Check paid Stick-Up and its Actor copy, Shop Regular with Sale Week, and the free Ranger visit. Confirm Green’s $40,000 Advance Payment once, then advance through Shopping with Gold's Witness Protection.
- After Roster Roulette, Red pays $1,000 to activate Cold Wave and Green nets $500. Safeguard stops Red's Infestation loss of money but the encounter is lost. Blue starts the next theft with $1,000 and ends $2,000 in debt. Green nets $1,500. Undo, replay, then repay Blue $2,500. Reject further undo of the theft and verify $500 on reload. A separate $115 transfer to Green nets $55.
- In the separate Tax Season room, protect one retaliation with Immunity. Verify Rich Kid compensation for the other successful thefts, the roller's reduced income, reload and single-step correction.

For manual QA, open each Trainer's balance. The newest theft should be first. Check available funds separately from debt, the original income and reduction on Green's ledger, and both savings on Red's Loaded Dice purchase.

## Resource exhaustion and recovery — C15

Run `node --test --test-name-pattern='\[C15(-SHOP|-RANGER)?\]' scripts/test-token-browser.js`. The [campaign](../scripts/campaign-recovery.js) uses five accounts in one browser with two prior Gyms seeded and controlled random draws. The two shorter rooms isolate Shop credit and Ranger Mobilization.

- Play Great Reset and Final Cut. Two Steals leave Blue with five active Pokémon. Infestation rolls an empty Token pool for Red, $3,000 from Blue's empty balance and an empty Item pool for Silver. Every lost encounter must advance the turn with no pending theft.
- Restore Blue's exact Charmander with Platinum credit, reload and collect Emergency Immunity. Reject a second purchase. Finish the visit, use Ranger Base and accept $3,250 to clear debt and buy an Air Balloon for the remaining $250. Lock the recovered six, report ten matches, collect rewards, finish Shopping and verify protected transfers through Gym 4 Roster Roulette.
- In debt, use a free rental and check paid permits after reload. Compare Broke Boy Bonus cash with Shop credit. Settle a covered order, reload and undo. An uncovered order must still block settlement.

## Interrupted trades and responses — C16

Run `node --test --test-name-pattern='\[(C16|REF-B2-TRADE|REF-BROWSER-006)\]' scripts/test-token-browser.js`. The [campaign](../scripts/campaign-interruptions.js) plays five accounts in one browser with two earlier Gyms seeded and controlled draws.

- During Incinerate, try trading the selected Leftovers. Verify refusal without mutation and exclusion in the picker. Trade the second copy to a previously empty rival, retry and confirm unchanged response priority. Resolve only the original two targets and save again.
- Offer Abra and Immunity for cash and another Immunity. Spend both Tokens on opposing responses to Steal, reconnect, let Substitute prevent theft, then steal Abra on the second attempt. Check the unavailable terms, server refusal, counter draft and decline. The browser saves `c16-trade.png` in the system temporary folder.
- Complete 20 Actions, a free Ranger visit, original and copied Stick-Up, ten matches, rewards and Shopping. Verify the next Gym's protected roster and ownership after reload.

## Competing Party requirements and Sabotage — C17

Run `node --test --test-name-pattern='\[C17\]' scripts/test-token-browser.js`. The [rehearsal](../scripts/campaign-disruption.js) uses five signed-in accounts, a spectator, two seeded Gyms and controlled draws. It starts in Gym 3.

- Take Red’s last reserve and trap Blue’s Magikarp. Reject a rival’s attempt to choose its Ability and retry the owner’s choice. Play 20 Actions and the free Ranger visit.
- During Sabotage, mark five targets with Foresight, resolve Sage’s Intercession after reconnecting, then use Silencing. Both Sanctuary payment prompts are expected. Two Pidgey owners keep two moves each, all five Trainers reconfirm, and Sage passes Martyrdom.
- In Team Preview, reject Red’s Parting Shot without spending it. Keep Blue’s required Magikarp and replace Pidgey with Abra. Confirm that Gold retains the earlier report and receives Abra’s set privately. Check `c17-picker.png` in the temporary folder.
- Report ten Rival Battles, finish rewards in placement order and enter Gym 4. Check the temporary Class changes, Roster Roulette protections and exact ownership after reload.

## Private sets and joint leads — C18

Run `node --test --test-name-pattern='\[C18\]' scripts/test-token-browser.js`. The [two rehearsals](../scripts/campaign-preview.js) start after two seeded Gyms. Five signed-in Trainers and a spectator use separate Hidden Information and Partial Preview games. Both draw Open Leads, Double Major, Sale Week, Extended Hours and Center Subsidy with The Great Reset and Final Cut.

- Play Gym 3 through team lock. Steal the last reserve, force Magikarp into Blue’s Party and register two Gible sets for Silver.
- Check zero versus four public slots. In Partial Preview hide Squirtle and Gible. Keep Magikarp, swap Pidgey for Abra and reconfirm. In Hidden Information reject Parting Shot without a state change.
- Choose five leads privately and reveal them together. Check the count in Live Referee. Check the first slot on both sides of every reported match, including Blue’s replacement in Partial Preview.
- Reject an early start and another account’s set choice. Alternate Silver’s sets, retry submissions and check the spectator view after each match. Finish ten results, payout, Victory Road, Shopping and Gym 4 Roster Roulette. Check ownership and protected identities after reload.

The browser saves `c18-swap.png` and `c18-lead.png` in the temporary folder.

## Competing lineups and Final Gambit — C19

Run `node --test --test-name-pattern='\[C19\]' scripts/test-token-browser.js`. The [rehearsal](../scripts/campaign-lineups.js) starts after two seeded Gyms with five signed-in Trainers, a spectator and controlled draws.

- Combine Short Match, Open Leads, Double Major, Extended Hours, Sale Week and Center Subsidy. Use Arena Trap on Blue’s Magikarp, then make it the lead. Register seven on Silver, rotate the Reserve and alternate sets.
- Submit the two sides from the same starting version for each matchup. Reject the stale second choice, retry and preserve the first. Only the owner sees their private four.
- In Blue versus Green, use Final Gambit on each side. Reject a replacement for an excluded Pokémon, then revise an unaffected slot. Under the confirmed ruling, Squirtle leads while Magikarp sits out, then Magikarp returns for the next matchup.
- Check the 2v2 report and nine 4v4 reports. Complete payout, Victory Road and Shopping. Verify that Gym 4 Roster Roulette counts 31 brought Pokémon including Silver’s Reserve, honors three protections and preserves every roster size on reload. Inspect `c19-lineup.png` in the temporary folder.

## Waiver Claim and loan returns — C20

Run `node --test --test-name-pattern='\[C20\]' scripts/test-token-browser.js`. The [five-Trainer rehearsal](../scripts/campaign-waiver.js) builds on [Loan Shark](../scripts/campaign-loans.js) after two seeded Gyms, with controlled draws and reported match results.

- Complete Gym 3 including Final Cut. Borrow Blue’s and Green’s Abra, resolve Roster Roulette, trade one Abra to Silver and steal the other as Gold. Preserve the individual lenders and the Rare Candy development.
- Bring both in Gym 4. After payout, protect two other targets of Waiver Claim with Substitute and Immunity. Check that the two Abra show their different lenders and remaining duration. Claim Silver’s Abra as Red. Check that Silver receives one Insurance Fraud payment.
- In Gym 5 reject Silver’s attempt to restore the claimed Pokémon. Have Gold pay to restore the remaining Abra. Bring both in their new Parties. Check the original lenders, exact identities, saved ownership fields, Battle history and one return per loan across reload, retry, payout correction and re-payment.

## Cascading rewards and competing recovery — C21

Run `node --test --test-name-pattern='\[C21\]' scripts/test-token-browser.js`. The [five-Trainer rehearsal](../scripts/campaign-cascade.js) starts after two seeded Gyms. It uses controlled Event, Modifier and reward draws, signed-in browser and server commands, and reported Battle outcomes.

- Resolve Clear Smog and Final Cut with Unshaken, Presence, Backup Save and two Vulture passes. Play Gym 3 Actions, assign School of Fish’s Level before preview and report all ten matches.
- Claim Blue’s Poliwrath through Waiver Claim. Finish Green’s private Lucky Break comparison before either Vulture can act. Reload the offers and check Gold and the spectator cannot see them. Have Gold recover Red’s Abra and Green recover Silver’s Kubfu. Check two Fighting Draw grants, one Insurance Fraud payment, no repeated Vulture charges and no claim on a taken Pokémon.
- Protect Blue’s earned Reroll through Cold Storage. Try leaving early, resolve Green’s two Blackbelt trainings, then enter Shopping. Check the next spin and Gym opening can evaluate Kubfu’s evolution. Follow Roster Roulette into Gym 4 and visit the Center as all five Trainers. Only Gold can restore the remaining Abra. Reject recovery of claimed or archived Pokémon and verify exact ownership after reload.

## Class changes and inherited rewards — C22

Run `node --test --test-name-pattern='\[C22\]' scripts/test-token-browser.js`. The [Class handoff rehearsal](../scripts/campaign-class-handoff.js) reuses C21’s isolated five-Trainer game, controlled draws and ten reported match results. It starts after two seeded Gyms and reaches Gym 4.

- Silence Blackbelt with Cold Wave. Change Green’s Class through Promotion in the Live Referee. Check that an occupied Class is absent, filtering clears a hidden selection and the confirmation stays visible. Interrupt the stance choice, switch accounts, reject rival choices and a competing Promotion, reconnect, retry and undo. Only Green can confirm the stance.
- Check Frost against all four rivals. Verify Master Class retains Fighting Draw alone from Blackbelt. Track both grants through Waiver Claim and Vulture. Reject Blue’s attempt to start Promotion during Green’s private Lucky Break comparison. Keep Blue’s exact School of Fish Reroll through Cold Storage and visit the Center with all five Trainers.
- Change Blue from Fisherman to Professor. Undo the resolution and check that all three new starters disappear. Reconnect as a rival and then Blue. Only Blue should see Resume Resolution on the main Referee screen. Resume and compare the starter draws, roster records, protected Token and Promotion use after reload.

## Temporary Classes and retained abilities — C23

Run `node --test --test-name-pattern='\[C23\]' scripts/test-token-browser.js`. Both five-Trainer rooms start with two seeded Gyms, controlled draws and Demo Mode off. Use authenticated browser and server commands and report the ten matches per played Gym. These scenarios exercise decisions and effects around Battle, not simulated combat.

- [Double Major and Identity Crisis](../scripts/campaign-class-expiry.js) builds on C8. In Gym 3, Silver receives Priority Training from both Blackbelt and Master Class. Confirm one grant, then compete with Blue’s separate training. In Gym 4, test the retained ability while both primary Classes are replaced. Check that filtering out a selected move clears confirmation and that scrolling leaves search, Skip and Teach accessible. Reject rival choices, expired training and repeat use. Retain all four permanent grants through Gym 5. Check that Actor restores its prior Role until Casting Call replaces it, blocking premature Gym Start.
- [Dual Citizenship and contested rewards](../scripts/campaign-copied-rewards.js) seeds two prior awards using the reward authority, then plays the final covered Gym. Track the borrowed Perks, School of Fish, Lucky Break, two Vultures, Cold Storage and both trainings. Attempt to interrupt the private comparison. After Roster Roulette, check the donors, the borrowers’ remaining Master Class abilities and the distinction between a permanent move, conditional EV capacity and the Restrict cost.

## Encounter chains and Blackbelt training — C24

Run `node --test --test-name-pattern='\[C24\]' scripts/test-token-browser.js`. The [five-Trainer rehearsal](../scripts/campaign-encounters.js) starts after two seeded Gyms. It controls the Collector Wheel hit sequence and Route population, then uses signed-in browser and server actions with Demo Mode off. Report ten Gym 3 Battles and continue into Gym 4. No live saves or simulated combat.

- Give Gold Collector access through Classy, Web Harvest through Master Class, Encounter Pro, Route Cartographer and Lucky Break. Reject an early draw and another Trainer’s attempt. Buy once, retry, reconnect, take two Wheel encounters before Encounter Pro and compare Lucky Break options. Match four separate results to four exact roster records for one Action. Repeated species can be legitimate on Routes. The companion Route command test skips each purchase, including after the final Wheel miss.
- Continue through Waiver Claim, Vulture, Fighting Draw, Cold Storage and both Blackbelt choices. Check the 540 × 460 Referee with an entire choice row and confirmation visible. Change Limit Break targets directly. Continue through Roster Roulette and competing Center recovery attempts. The companion Blackbelt test distinguishes a registered Short Match reserve from an unregistered same-species bench copy.

## Action economy and interrupted encounters — C25

Run `node --test --test-name-pattern='\[C25\]' scripts/test-token-browser.js`. The [five-Trainer campaign](../scripts/campaign-economy.js) uses two seeded Gyms, controlled Events, Modifiers and Collector Wheel outcomes. Play Gym 3 through the first round of Gym 4 Actions via signed-in browser and server commands. Record ten match results, without simulating combat.

- With Extended Hours active, Silver uses Ranger Authority and spends three Actions at Ranger Base. The free visit does not advance Tunnel Vision. Spend the fifth Action only at Ranger Base. Red reaches the cap before receiving Tunnel Vision. Reject sixth Actions for both Trainers.
- Gold combines Headstart and Extended Hours. On the fifth Action, skip Web Harvest, catch again through Encounter Pro, buy Web Harvest, then resolve two free Collector encounters. Reconnect during Lucky Break. Confirm four separate catches, one purchase and uninterrupted priority. The menu and Route detail count the same discoveries for the controlling player.
- Appraise one catch for cash and a free Game Corner visit at zero remaining Actions. Reject Red’s completion, reconnect as Gold, finish through the browser and retry the encoded completion. Check one payout, unchanged Action consumption and Red’s resumed turn.
- Continue through Waiver Claim, Fighting Draw, Vulture, Cold Storage, Blackbelt training, Roster Roulette and Center recovery. Confirm that Tunnel Vision resets independently of next Gym’s Momentum and Modifier grants.

## Paid abilities and interrupted negotiations — C26

Run `node --test --test-name-pattern='\[C26\]' scripts/test-token-browser.js`. The [five-Trainer negotiation](../scripts/campaign-negotiation.js) uses two seeded Gyms and controlled outcomes. Signed-in players use the browser and ordinary game commands through Gym 4's first Action round. The rehearsal records ten Rival Battle results without simulating combat.

- Blue activates two Paydays and buys Green's Sandshrew. Silver offers a permanent Seasonal change for $1,500. Blue counters at $875. Keep the exact Pokémon, form, owner and Ranger fixed.
- Gold uses Collector through Classy. Compare $600 cash only with Silencing Curse at a net cost of $1,400. Attempt acceptance during responses and check that nothing moves. Blue negates the Curse with Immunity. Both $1,000 fees stand.
- Reload as Silver, accept the original counter and check one payment pair and one form change. Use Seasonal on Silver's own Vulpix with Natural Adaptation. Check the saved Appraisal against the original server event before continuing.
- Complete 20 Actions and one free Ranger visit, the Battle round, Waiver Claim, Fighting Draw, Vulture, Cold Storage, Blackbelt training, Roster Roulette and Center recovery. Check the new form and unique identities into Gym 4.
- Focused Seasonal and Actor cases cover counters in either direction, stale ownership, changed terms, Role suppression, Quick Change attribution, retry and undo. Preserve the ordinary trade and appraisal browser checks.

## Paid copies and redirects — C27

Run `node --test --test-name-pattern='\[C27\]' scripts/test-token-browser.js`. The [five-Trainer campaign](../scripts/campaign-pressure.js) uses two seeded Gyms and controlled draws. Play through normal signed-in browser sessions and server commands, recording ten match results without simulating combat.

- Use Double Major alongside Sale Week, Extended Hours and Center Subsidy. Activate two Paydays on Blue and one on Gold. Trade down to $4,995 on Green and $4,000 on Red.
- Reject Green’s $5,000 Stick-Up in the UI and on the server. Transfer $5, target Blue’s exact Air Balloon, verify both Payday fees and finish at $0.
- Red copies the theft through Actor’s Quick Change against Gold. Verify Gold’s Immunity keeps the Item, Red spends the copy and the full $4,000, and replaying the response does not charge twice.
- Fund the remaining Actions through trades. Silver uses Master Class for Dragon’s Presence with $3,000. Pay Gold $1,000, then have Green redirect to Blue through Rookie Interference. Reject Green’s attempt to pay on Silver’s behalf. Reconnect as Silver, accept the extra $2,000 and choose the buff on Blue’s Pidgey.
- Compare the reloaded declaration and suppression with server records. Advance through Team Preview, Battle Results, Victory Road and Roster Roulette into Gym 4. Verify the protected Pokémon, identities and roster sizes.

## Competing defenses and limited cash — C28

Run `node --test --test-name-pattern='\[C28\]' scripts/test-token-browser.js`. The [five-Trainer campaign](../scripts/campaign-spotlight.js) starts after two seeded Gyms. It uses controlled draws, signed-in browser seats and ordinary server commands. Record the ten match results without simulating combat.

- Stack two Paydays on Blue and one each on Gold, Red and Green. After Department Store purchases, Green pays $5,000 to target Blue’s Air Balloon. Reject the wrong seat and an unpaid retarget. Red spends one Spotlight and the last $1,000 to take Gold’s Air Balloon and gain Grunt Muscle. Keep Blue’s purchase intact.
- Put Substitute on Red’s Abra. Green attempts Steal. Blue spends $5,500 on Mystic’s Immunity, including Payday. Green spends the last $2,000 answering with Counterspell. Check that exactly one Steal returns on cooldown, the theft stays negated and Substitute remains active.
- Gold targets Blue’s Abra. Check the $1,500 shortfall for Emergency Escape and use Quick Guard for the $1,000 Payday fee. Fund Green’s second Steal against Red and verify Substitute is consumed only then.
- Complete the remaining Actions, team locks, Battle Results, Victory Road and Gym 4 Roster Roulette. Compare protected identities, roster counts and ownership after reconnect. UX14–15 covers response visibility and keyboard controls. The Actor pair-steal browser case covers two visitors, replay and correction.

## Competing reactions and delayed returns — C29

Run `node --test --test-name-pattern='\[C29\]' scripts/test-token-browser.js` with the [five-Trainer campaign](../scripts/campaign-returns.js). Start after two seeded Gyms with controlled draws. Switch signed-in seats and use normal commands, recording the ten match results without simulating combat.

- Negate two Steals with Mystic and Quick Guard. Restore each exact Token with Counterspell. Redirect Cold Wave with Double Major’s Rookie Interference, reconnect as Silver and check the previous response is unchanged. Hide the exhausted redirect and reject a second attempt without changing the game.
- Use Derek Magician and Mystic to delay another Cold Wave and a Steal. Finish Gym 3 and verify protected identities and roster sizes through Roster Roulette. The final Gym 4 opening pass should finish both cooldowns and open only Cold Wave before another save.
- Check the returning Trainer, effect, target, original Gym and Class suppression in the Referee. Answer each return with Immunity and complete the first Center visit. [Teleport regressions](../scripts/test-referee-teleport.js) cover blocked destination commits, retries, correction and reopening the queue without a second charge.

## Returning effects across Class and ownership changes — C30

Run `npm.cmd run playtest:latest -- campaign "\[C30\]"` from the project root. Require one matching test and record the fetched SHA. The [campaign](../scripts/campaign-handover.js) starts after two seeded Gyms and uses controlled draws, signed-in seats and ordinary server commands. Report the ten scheduled matches without simulating combat.

- Delay Gold’s Steal with Mystic. Let Green take the same Abra. Use Derek Magician to delay Cold Wave. A separate Cold Wave suppresses Red’s Sage while Double Major’s Actor can still copy Green’s Stick-Up. Gold delays that paid copy.
- Finish the Gym, including Victory Road, and confirm Identity Crisis replaces Sage with Mystic. Check the last opening pass before a browser save. The lost Steal target must end without replacement, then Cold Wave must open on Red. Resolve it against temporary Mystic.
- Check the copied Stick-Up opens immediately despite Actor having expired. Reject early Center visits. Verify the selected Air Balloon transfers once, Red pays only at declaration, all three returns have distinct history and Red sees the Item after reconnect. Finish the first Center visit.

## Repeated Teleports through evolution — C31

Run `npm.cmd run playtest:latest -- campaign "\[C31\]"` and record the fetched SHA. The [campaign](../scripts/campaign-relay.js) uses two seeded Gyms, controlled draws, signed-in browser actions and server commands. Enter results for the twenty scheduled matches across Gyms 3 and 4. No combat simulation is required.

- Delay Steal with Derek Magician, evolve the targeted Abra into Kadabra, then apply Devolve. Finish Gym 3 under Double Major and Cold Wave. Confirm that Safeguard has ended and the final pre-Gym pass removes Devolve before Steal returns.
- With Quick Guard available, use temporary Mystic to pay $1,750 for a second Teleport. Keep Insurance available. Evolve the same Kadabra into Alakazam. Contest five other Steals with Substitute, Insurance, Guardian Angel and Presence, then complete Gym 4 and restore the original Classes.
- At Gym 5 the Referee should identify Alakazam, both Teleports and the original Gym. Check that Mystic is gone, renewed Insurance can protect the target, the attacker spent one Steal and reconnecting shows the same Pokémon with no pending chain.

## Loans across the Series transition — C32

Run `npm.cmd run playtest:latest -- campaign "\[C32\]"` and record the fetched SHA. The [campaign](../scripts/campaign-crossing.js) seeds the Kanto Gym 9 handoff with two Gym 8 loans, uses the declaration and response endpoints for Steal and Teleport, then resumes from settled Gym 9. The Johto starter draw gives Green a second Water Pokémon. Match outcomes are reported manually through the game flow.

- Keep both Abra through the transition outside the Battle Box. Check that the returning Steal names Kanto Gym 9 and identifies Blue as the lender. Evolve that Abra into Kadabra as Gold.
- Trade both loans through Swap Meet. Check the lender and remaining Gym on both cards. As Silver, save an unchanged view without advancing the room version, then Steal Kadabra. Neither ownership change makes the loan permanent or permits a Graveyard sacrifice.
- Lock teams with the loans benched. Resolve Green’s School of Fish before preview, report all ten matches and finalize results. Retry payment and check both exact owners, development, loan counters and return history after reconnecting.
- In the room below the first Perk threshold, undo payout and pay again. In the other room Red reaches eight Saga Points. Confirm that automatic undo refuses to discard the new Perk offers and leaves both returns intact.

## Competing resource claims — C33

Run `npm.cmd run playtest:latest -- campaign "\[C33\]"` and record the fetched SHA. The [campaign](../scripts/campaign-claims.js) starts with two seeded Gyms, controlled Route residents and draws. Use signed-in seats and production commands with Demo Mode off.

- Use Collector, Encounter Pro, Web Harvest and Lucky Break. Reconnect between catches. Check four distinct acquisitions and one charge for a temporary Arena Trap Token.
- Offer that Token to Blue for an Air Balloon. Have Silver request the same Token from Gold for $1,000. Green targets all four rivals with Incinerate. Check that the pending payment is reserved and a spare Leftovers can trade during responses.
- After destruction, Gold should see Silver’s offer even though Blue has an older unanswered offer. Accept it. The Token and cash move exactly once. Blue must see both missing resources and be able to decline. A stale acceptance cannot debit either side.
- Exercise School of Fish before preview, report the ten matches, then try to trade the Waiver Claim acquisition during a private Fighting Draw comparison. Reconnect, finish the choice and resolve the competing recoveries. Check temporary Token expiry in Gym 4.

## Competing Class rewards — C34

Run `npm.cmd run playtest:latest -- campaign "\[C34\]"` and record the fetched SHA. The [campaign](../scripts/campaign-research.js) starts with a settled Kanto Gym 9, a Dual Citizenship award from Gym 8 and two Shards of each color per researcher. The Johto starter draw supplies Totodile. Shard colors are random.

- Keep Classes through transition, take both Artifact Finds without spending Lucky Break and retrieve two Legacy Pokémon per Trainer. Use School of Fish before preview and report all ten battles.
- Choose Ancient Power for Blue before Gold. Check that payout waits. Resolve three private Field Research batches with different Lucky Break decisions. Test wrong seats, stale requests, spectator privacy, reload and retry.
- Finish Victory Road and search for a TM in Shopping. Both native and copied Workshop can exchange three matching Shards. Silver retained only Field Research. At Johto Gym 2 use Lucky Break on Gold’s Artifact Find. Check that Blue loses copied access and keeps the permanent Level and TM.

## Interrupted Workshop exchanges — C35

Run `npm.cmd run playtest:latest -- campaign "\[C35\]"` and record the fetched SHA. The [campaign](../scripts/campaign-workshop.js) uses C34’s Kanto handoff, Johto draws and signed-in seats. Gold and Blue have Promotion. Blue starts with two Red, three Green and three Blue Shards. Silver holds Cold Wave.

- Attempt Cold Wave and Promotion during Field Research. Neither can spend or interrupt. Complete the three private awards and all five Victory Road turns.
- Prepare Gold’s Workshop exchange, suppress the Class and then become a Plasma Grunt. The stale recipe must fail at both steps. Blue’s copied Workshop remains available.
- Exchange three Green Shards for Aqua Ring. Reconnect during responses. Reject a competing conversion and Promotion. Show a waiting message even with another affordable recipe. Undo the exchange and restore the exact copies.
- Promote Blue to Professor, repeat the exchange and answer Gold’s Dirty Trick with Shard Fusion. Verify the three Green, two Blue and two Red payments. End Shopping, undo that boundary and replay into Gym 2. Only the copied access expires. The TM, starters and permanent research Level remain.

## Contested loan trades — C36

Run `npm.cmd run playtest:latest -- campaign "\[C36\]"` and record the fetched SHA. The [campaign](../scripts/campaign-contested-loans.js) reuses C32’s Kanto Gym 9 handoff, two loans and delayed Steal. Continue with five signed-in seats through Johto Gym 1 payout.

- Gold offers Blue the borrowed Abra for $500 and one exact Legacy Ticket. Evolve it before Blue replies. Check the review shows Kadabra, the original Abra offer and Blue’s loan return.
- Spend the Ticket on retrieval. Use Swap Meet and Steal to move both loans. Reject the old offer without transferring anything and show both unavailable entries.
- Counter Silver’s proposed exchange of the two loans at $250. Accept and verify both holders and the ledger. Reject the competing purchase of the same Abra.
- Leave Red’s bid for Kadabra pending through Team Lock. Verify acceptance is blocked in the Referee and on the server. Decline, then send an unrelated cash payment and retry it.
- Report ten matches. Check payout, retry, undo and re-payment against the final holders, original lenders, permanent Levels and the committed evolution.

## Competing loan recovery — C37

Run `npm.cmd run playtest:latest -- campaign "\[C37\]"` and record the fetched SHA. The [campaign](../scripts/campaign-loan-recovery.js) uses C20’s controlled draws, two seeded Gyms and five signed-in seats.

- Pass on the Final Cut releases. Borrow two Abra through Loan Shark, trade one and steal the other. Apply Candy to both. Clear the Level, Certification, Psystrike and Levitate on Gold’s borrowed Abra. Verify the other Abra keeps its Level.
- After Gym 4, protect both Magikarp against Waiver Claim. Red takes the developed Abra. Check that only the other Abra is available to Vulture, even with competing requests.
- Claim for $2,000, retry and correct the claim. Verify the exact released record and balance return. Pass both recovery decisions, restore at the Center and reject competing restoration attempts.
- Report Gym 5 results, retry payment, undo and pay again. Check the final holders, loan history, retained Level and missing move and Ability through the team builder.

## Competing release claims — C38

Run `npm.cmd run playtest:latest -- campaign "\[C38\]"` and record the fetched SHA. The [campaign](../scripts/campaign-destinations.js) starts after two seeded Gyms with five signed-in seats, controlled draws and five individually trained Kadabra priced at Poké tier for Buyback.

- Resolve Clear Smog and Final Cut with Presence, Insurance Fraud and Backup Save. Pass Vulture. Sacrifice one Kadabra at the Graveyard, retry and verify no recovery prompt opens.
- Pass Rescue Shelter on three Buybacks. Gold pays Professor twice. Claim the first with Vulture, retry, undo and reclaim it. Archive the second through Backup Save. Red allows Professor to take the third. Check payment amounts, priority and the rejection of stale or unrelated claims.
- Rescue Red’s other Kadabra before Buyback pays. Play the Gym, report all ten battles, collect rewards and resolve Roster Roulette with competing protections. Choose a TM for the Daycare return and verify its three additional Levels.
- Visit the Center with all five Trainers. Verify that the original owners cannot recover any of the five Kadabra, while the three ordinary Final Cut releases can still be restored. Check the saved ownership and roster destinations after reconnecting.

## Legacy preservation and recovery — C39

Run `npm.cmd run playtest:latest -- campaign "\[C39\]"` and record the fetched SHA. The [campaign](../scripts/campaign-preservation.js) uses C32’s Kanto Gym 9 handoff with two active loans, a delayed Steal and controlled starter and opening draws. Mixed Legacy pools and release histories are seeded. Battle Box membership is shuffled by the server.

- As Red, open Shops and choose three carryovers. Check both loans separately, the selection limit and deselection. Reject another seat’s confirmation and unavailable picks. Retry the transition and check 15 preserved identities, five full boxes of 11 and three inactive Pokémon per Trainer.
- After the delayed Steal, evolve the borrowed Abra. Make four same-species transfers, including a signed-in card selection, host correction and replay. Retrieve those four exact Pokémon and two more from Red’s box. Check Tickets, ownership and pool membership.
- Restore four previous-Gym Final Cut losses at the Center. Deny older releases, sacrifices, other Trainers’ releases, borrowed active Pokémon and already retrieved copies. Check failed requests leave the saved version unchanged.
- Resolve Swap Meet, another Steal, School of Fish, ten matches and payout. Retry, undo and reapply payout. Check both third-party holders on undo, both exact returns on replay, unique records and unchanged historical box membership.

## Evolution limits and inherited traits — C40

Run `npm.cmd run playtest:latest -- campaign "\[C40\]"` and record the fetched SHA. The [campaign](../scripts/campaign-lineage.js) starts from two completed Kanto Gyms using the C13 setup, controlled draws, reserve teams and an Eevee with two prior Evolutionary Ceilings.

- Play Gym 3 through Frontier training, contested theft, Team Lock, ten reports and payout. Claim Inheritance and DNA Splice, retry and reload. Check temporary access expires while the copied permanent traits follow their exact recipients through Roster Roulette.
- Steal Eevee, reject stale and unauthorized evolution attempts and check Haze suppression and undo. Verify four available branches, four blocked branches and the stricter Safari Elite limit. Evolve both recipients. Reject switching branches under Devolve.
- Correct Devolve and Surging Strikes, then transform Gyarados with Wicked Blow. Clear Smog must remove permanent development and leave its ceiling intact. Host undo must restore the transformed Pokémon’s precise development without regranting the reward.
- Restore the Inheritance donor via the Center and retry. Lock the recipient with the inherited Ability and move. Complete ten more reports and payout, then compare all individual identities.

## Reproduce the full first Series

The December 26 run passed in 537 seconds from Kanto Gym 1 to Johto Gym 1 on a fixed copy of the Windows working tree. One room completed 211 Actions, 45 Team Locks, 90 battles and 45 base Victory Road rewards. The checks end before the Johto starter rolls. Concurrent Route and Bulletin Board edits are outside the fixed run. The current local site passed a separate Chrome startup and script check after restarting the development server.

Run the [extended scenario](../scripts/five-trainer-series.js) separately from routine browser checks. Allow several minutes. It uses a disposable backend, one Chromium profile switching accounts, and controlled draws. It stops on a failed handoff.

```powershell
$env:RIVAL_SAGA_FULL_SERIES = '1'
try {
  node --test --test-name-pattern='FIVE-TRAINER-GYM. Gym 3 Team Lock' scripts/test-token-browser.js
} finally {
  Remove-Item Env:RIVAL_SAGA_FULL_SERIES
}
```

## First session

1. Freeze one build for the session. Start a separate room, leave Demo Mode off and use five independent accounts plus a spectator. Test normal sign-in and joining on actual devices.
2. Give players the goal of finishing a Gym without explaining where to click. The host should record when a hint becomes necessary. Time finding the next step separately from choosing what to do.
3. Include a private response with a reconnect, a choice between protecting and passing, an undo requested through Activity Log and a return to an unfinished visit. Observe bonus turns if available.
4. Have the spectator check that Team Lock conceals parties, Preview reveals only allowed information and private chat stays private. Observe handoffs from reported battles through payout and earned rewards.
5. Finish Shopping, reload, and ask the next Trainer to start Gym 2. Stop and preserve the room on any private information leak, unexplained balance change, duplicated reward or required step that no authorized player can complete. Record the Gym, acting seat, last click and visible message.

See the [human usability checklist](../PLAYER_USABILITY_PLAN.md) for timing, touch and notification checks.

## Observing a handoff

Open the [observer worksheet](playtest-observer.html) as a local file on a separate device or screen. It has no connection to the game. Use seat letters and record only what you can observe without asking a player to show private information. Sample one handoff at a time, including ordinary turns as well as interruptions.

1. Press **Prompt appeared** when the cue reaches the player. Press **First correct click** when the player finds the relevant control. Press **Stop timer** at submission or when observation stops. Skip the middle step if the first click was also the submission or you missed it.
2. Choose the seat and step. Count any host reminders or blocked clicks. Save as **Completed**, **Passed** or **Stalled**. Use Response for an individual priority turn and Defense for a separate protection choice. Record only observable outcomes. Keep Auto-pass preferences private.
3. Download the CSV before closing or refreshing. One row covers one observation. Blank split times mean the first click wasn't separately timed. Pass frequency uses completed and passed Response rows. Stalls stay in the file and are excluded from the averages. Timings include the observer's reaction time.
4. After the Gym, compare how long people took to find controls with how long they spent deciding. Check whether several short passes added up to a long wait. Ask about missed notifications, touch, sound and perceived pacing. Record reconnects and network delays separately so they aren't mistaken for player confusion.
