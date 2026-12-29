> **Authority: IMPLEMENTATION PLAN / INVENTORY**
> Planned scopes from current Notion, with completion recorded per checkpoint.

# Foundation Modifier checkpoint inventory

Reviewed 2026-11-20. All **148** live Modifier entries from [Chapter 11](https://app.notion.com/p/3dcee8471dea8199a86efedb47f06a53) are assigned once below. Rule Echo/Monotype Campaign companion rules are part of their owning work, not extra catalog entries. Removed/held concepts are excluded.

## Current checkpoint and execution order

### M15.2 Double Major and Open Enrollment

- [x] Double Major draws distinct secondary Classes from the unoccupied pool after primary replacements. Its private seed reproduces the draw. A newer copied Class survives removal, and correcting the original activation restores displaced copies and their counters. HTTP coverage includes owner-only details, a Bug Catcher secondary using Sticky Web at Team Lock, End Shopping expiry and correction.
- [x] Open Enrollment accepts choices at Gym Start. Action Phase Roulette can remove or replace an active enrollment. This restores the original Class identity, paused lifetime and counters for each Trainer who switched. Replacement eligibility uses those restored Classes. Chromium verifies the primary and secondary Class displays through replacement, reload and correction.

### M15.2 Native Season and Route replacements

- [x] Native Season replaces half the unrevealed permanent slots on each Route, rounded to the nearest whole slot. Known residents stay in place. Undo and replay restore the same residents from the saved draw. Changing Native Season to Migration Shift or New Arrivals draws against the restored population.
- [x] Removing Native Season after a catch restores the original residents and preserves the Trainer’s Pokémon and encounter history. An open encounter on an affected Route blocks removal. The HTTP regression covers a standalone catch and a catch followed by a Route Festival bonus encounter. It also covers removal correction, payout and payout undo. Chromium verifies an Extra Encounter catch remains on the roster after removal and reload.

### M15.2 Ability Draft and Move Draft

- [x] Either draft can replace its matching Embargo. An active Embargo excludes the corresponding draft from Add. Team Lock protects both sources, and a pending draft Reroll or saved assignment blocks removal and source correction.
- [x] For each Roulette source, the Trainer can draw five private offers, reopen the choice with the same offers and assign it to an eligible Pokémon. Authenticated HTTP tests cover retries, Trainer isolation, Team Lock, payout expiry and payout undo.
- [x] Chromium verifies both Reroll Tokens are spent, the five replacement offers survive reload, and Team Lock saves the selected Ability and Move on their respective Pokémon.

### M15.2 Mystery Adoption and League Stimulus

- [x] Mystery Adoption saves one eligible species per Trainer. A stale selection rejects the entire replacement. HTTP coverage verifies a permanent adoption, Discovery Bonus, release and release undo, replay of the original Pokémon IDs, and retention through payout correction.
- [x] League Stimulus grants each Trainer $3,000 in base income. Advance Payment reduces the affected Trainer's award to $1,500. The HTTP case verifies protected payment records, an Extra Encounter purchase and refund, exact balance restoration, and replay without duplicate awards.
- [x] Follow-up for Route Survey and Repel Grant. After all Trainer choices and the Roulette sources are undone, replaying the same sources and choices restores the saved surveyed and suppressed residents.

### M15.2 temporary Route residents

- [x] Cross-Regional Migration saves two non-native visitors per Route in the private Modifier ledger. New encounters use the current source. Removing it preserves visitors already attached to an encounter. The Route HTTP case verifies hidden identities, correction and replay, acquisition, payout expiry and payout undo.
- [x] Type Injection grants each Trainer one personal four-resident pool. Removing the source preserves an earned Injection through the Action Phase. Re-adding it lets Trainers with an unused activation choose. HTTP checks cover authorization, retry, host correction, exact replay, privacy between Trainers and reversible payout cleanup. Chromium verifies that the Route control shows the chosen type after removal and reload.

### M15.2 permanent Route changes

- [x] New Arrivals adds one permanent resident to each Route. Migration Shift rerolls 70% of unrevealed permanent residents and preserves known slots. Both use the existing Regional Variance rules and a saved private draw. A completed change counts toward Modifier Load and cannot be selected for removal.
- [x] Verified correction and replay for both outcomes. Production HTTP tests catch a changed resident through the Route Action, check the hidden population before discovery, and retain the catch and populations through payout correction. Sequential undo restores the original residents. Later discoveries protect the corresponding results.

### M15.2 Power Creep and Power Recession

- [x] Add either tier shift, replace it with the opposing shift, remove it, and undo each change against its saved source. The ordinary eligibility rules prevent both shifts from stacking. Team Lock prevents later changes to the locked Party's tier.
- [x] Verify the downstream effects of both shifts. The Team Lock HTTP cases check Badge costs, the locked tier, persistence through payout, End Shopping expiry and correction. Ranger command cases check all three rental offers, the price paid and reversal after undoing a dependent visit. Previously revealed rental offers survive correction.

### M15.2 match sizes and Party selection

Short Match, Long Match, Late Registration and Free Agency use the Action Phase Roulette lifecycle. Team Lock guards additions, removals and corrections. The HTTP scenarios in `scripts/test-gym-payment.js` cover private four-member lineups per matchup, affordable eight-member Parties through results, and simultaneous publication of Late Registration selections and Free Agency swaps. Payout undo restores the relevant battle records and Modifier state. The Game Corner spin remains a separate checkpoint.

### M15.2 Tera and customization rules

Roulette supports Tera Festival, Tera Embargo, Move Embargo and Ability Embargo. HTTP Team Lock checks verify the effective Tera Type and retained build preference, and reject embargoed moves or abilities while retaining permanent development. All four expire at payout and return on payout undo. Focused checks cover correction after reload, locked-Party dependencies and replacing Festival with Embargo.

### M15.2 tier-clause integration — 2026-12-08

- Restricted Division, Tier Showcase and Natural League now use Roulette's existing reversible Battle Party clause lifecycle. Current-Gym Team Lock prevents adding, removing or correcting these rules; earlier locks do not acquire a new meaning.
- `artifacts/m152-tier-roulette-http.log`: 3 staged Roulette outcomes reach production HTTP Team Lock, reject illegal Parties, accept corrected Parties, expire on payout and restore through payout undo, preserving the locked snapshot.
- `artifacts/m152-tier-roulette-integrity.log`: 3 focused cases verify add/remove/reload-safe correction and unchanged state after prohibited locked mutations. Changed JavaScript syntax checks pass.
- This closes these three lifecycle integrations, not the complete Game Corner Roulette flow. The actual Roulette spin/choice UI remains gated by the remaining M15.2 handlers; earlier named-rule browser and Rule Echo evidence is preserved.

### M14.3 Rule Echo — controlled-QA acceptance, 2026-12-07

- All catalogued one-Gym sources remain in the target draw. Current legality is rechecked before receiving-Gym load; invalid saved effects expire without replacement. Private source records and normal consumer/lifecycle authorities are reused.
- Shared evidence: `artifacts/m143-current-integration.log` (14 checks), `artifacts/m143-catalog-coverage.log` (complete target pool), and `artifacts/m143-combined-production.log` (111 HTTP scenarios). Earlier effect-specific browser evidence below remains valid.
- Final browser gaps: `artifacts/m143-class-carry-browser-final.log` (Identity Crisis and Double Major activate on Action entry, survive reload, keep private state hidden and create no on-obtain awards); `artifacts/m143-route-carry-browser-final.log` (Native Season and Cross-Regional Migration retain saved populations through authoritative opening/reload, without exposing private population patches). Their normal gameplay consumers, expiry, retries and correction retain the combined HTTP and earlier normal-source browser evidence.
- Failed logs remain available. Class fixtures initially omitted complete primary-Class history. The first Route run hit `timing.flowStateFor is not a function` during concurrent workspace edits; that call was absent from the current source before the passing rerun. No production fix for that transient error is attributed to this checkpoint.
- **Accepted for controlled QA.** This closes the carryover reconciliation previously marked pending below; it does not enable natural weighted generation or certify unrelated Modifier Roulette/Event rollout work. No new gameplay ruling or runtime save modification was required.

### M16 weighted opening catalog reconciliation

Reverified December 11, 2026. The Gym 6 HTTP catalog test reaches all 148 Modifiers through production weights, eligibility and legal parameters. Selected setup actions resolve, reopen and resolve again. Ordinary linked rooms reach Event evaluation through weighted opening in all nine Gyms. Demo, ordinary and legacy Gym Starts pass Chromium verification.

The connected Chromium handoff uses saved RNG draws in an ordinary linked room. It draws Sale Week during Gym Start, completes Event evaluation and both Trainers’ owner-only passes, and charges $500 less for the Extra Encounter purchase. The Game Corner replaces the natural source with Prize Money. After reload, undo restores Sale Week and the House Credit while preserving the earlier Route payment and Event evaluation. Torment remains a manual battle rule under [RULEBOOK.md](../RULEBOOK.md). [E17 acceptance](../EVENT_IMPLEMENTATION_PLAN.md).

### Five-Trainer Gym progression

The connected Chromium scenarios use five authenticated Trainer seats with Demo Mode off and legal starting teams. Weighted Gym 1 opening selects Sale Week, the owner decisions enter Action, and Rigged Modifier Roulette replaces Sale Week with Prize Money for $1,000 House Credit. The room completes 15 ordered Actions, five Team Locks, Team Preview and ten manually reported Rival Battles. Payout posts one ledger entry per Trainer, each with the $1,000 Prize Money bonus, and a retry issues no additional payment.

The shared-first-place scenario gives each Trainer a 2–2 record and zero total battle differential. After five City Gate Headstart claims, it verifies a Shop checkout, End Shopping, Prize Money expiry, and a new weighted Gym 2 opening. Payment and purchase history survive reload. With Demo Mode off, the distinct-placement scenarios confirm that Shopping waits for the fifth-place Trainer’s Momentum Wheel. The Trainer can reload and claim the saved result once, then proceed through Shopping into weighted Gym 2. Opening, Roulette, Victory Road and Momentum Wheel use deterministic draws for verification. [Browser scenarios](../scripts/test-token-browser.js).

### Momentum Wheel reward checkpoint

The nine equally likely results are available in normal play on the Victory Road page. Clear Smog takes up to two exact Active Roster targets and uses the shared resolver to remove eligible permanent development, preserving temporary effects and applicable protections. The Master Ball result grants one Master Ball directly to the Trainer’s inventory. Restriction Order takes one eligible choice per Trainer and restricts every copy of each selected species for the next two Gyms. The five-Trainer browser run verifies all five copies through reload, Shopping and the next Gym. Command coverage verifies duplicate species selections, later-acquired copies, Presence protection, expiry and Series rollover. Shared game delivery omits the wheel ledger. Only the earning Trainer may begin and collect the spin, after Victory Road is complete. The receipt unlocks Shopping without rewriting Gym payout history. [Momentum rules](https://app.notion.com/p/3ceee8471dea81fc82f7db2764ab51fd).

### Extra Action and Firesale checkpoints

- **Extra Action.** The paid three-Momentum entitlement adds one Action in the next Gym only, including a Series rollover. Existing sources stack within the five-Action cap. The Action command tests admit a fifth reservation and reject a sixth. The five-Trainer browser scenario spends the extra slot in the next Gym. [Gym 2 campaign checkpoint](#gym-2-campaign-checkpoint).
- **Firesale.** The paid five-Momentum entitlement discounts eligible Items, TMs and Tokens by 50% up to $5,000 in total savings. The first discounted checkout opens the savings cap for that Shop. Unused awards can carry forward, and overlapping awards share one cap. Browser evidence covers the discounted cart, reload, host undo and a repeat purchase. Command coverage checks the cap, eligibility, duplicate requests and timing. [Momentum rules](https://app.notion.com/p/3ceee8471dea81fc82f7db2764ab51fd) · [Browser scenarios](../scripts/test-token-browser.js).

### Gym 2 campaign checkpoint

- **Opening and Class preparation.** The normal five-Trainer room advances from Gym 1 End Shopping through Gym 2 weighted opening and Event evaluation. All five Trainers use their own accounts to keep their Classes and pass their pre-Gym decisions. Deterministic draws allow this scenario to advance without an additional Modifier or Event choice.
- **Action completion and Team Building.** Four Trainers spend four Actions each and the Trainer who earned Extra Action spends five with Headstart. The browser finishes the fifth Pokémon Center visit and the server rejects a rival’s reservation and a sixth Action. Host undo reopens the same visit, and completion retry and re-finish retain one spent slot. All 21 completed Actions survive reload and the host enters Gym 2 Team Building. [Browser scenario](../scripts/test-token-browser.js).
- **Team Lock and Preview.** The five Trainers submit fresh Gym 2 drafts through their own accounts and lock six Pokémon each. The spectator cannot save or lock a Trainer’s team, sees only lock status before Preview, and sees species after the reveal. Drafts, exact roster identities and set details stay private.
- **Rival Battles and payout.** Ten manually reported Gym 2 battles survive reload. Payment makes one entry per Trainer, and retry returns the original payment. Undo restores all five pre-payment balances and cancels that payment’s Victory Road entitlements. Re-payment matches the original awards, preserves Gym 1’s teams, Battle records, results and payout entries, and opens Gym 2 Victory Road with five new entitlements. [Browser scenario](../scripts/test-token-browser.js).
- **Victory Road and Momentum.** All five Trainers claim City Gate Headstarts tied to the corrected Gym 2 payout. One claim uses the Victory Road page, and the other four use the authenticated game commands. The spectator’s claim is rejected. Reload and retry preserve exactly one Headstart per Trainer. Shopping stays locked until all five base claims and the earned Momentum Wheel claims settle.
- **End Shopping and Gym 3 entry.** A Gym 2 checkout is charged once across retry. End Shopping persists across reload. Gym 3 begins weighted opening with both prior Gyms’ Battle, payout and reward records intact. Each Trainer has five Actions available for Gym 3 from the overlapping Headstarts. The test uses deterministic reward draws from each Trainer’s live placement pools. [Browser scenario](../scripts/test-token-browser.js).

### Gym 3 campaign checkpoint

- **Weighted opening and Class preparation.** The weighted pool selects Maintenance Day, and the live facility rules reject a Game Corner reservation without spending an Action. Event evaluation completes with no triggers under the deterministic draws. The five Trainers keep their Classes and complete their own Pre-Gym passes in Gym 2 placement order.
- **Actions and Team Building.** Each Trainer completes five Pokémon Center visits in the saved Action order. All 25 completions survive reload, the server rejects a sixth reservation, and Gym 1 and Gym 2 Action records remain intact when the host opens Team Building. [Browser scenario](../scripts/test-token-browser.js).
- **Team Lock and Preview.** All five Trainers save fresh drafts and lock six Pokémon each. A spectator cannot save or lock a team, sees lock status before Preview, and sees only species after the reveal. Both earlier Gyms’ teams are preserved.
- **Rival Battles and payout.** Ten manually reported results survive reload. Payout expires Maintenance Day and retry creates no duplicate award. Undo restores the saved closure, Trainer balances, and scoring fields, and cancels the five Victory Road entitlements. Re-payment expires the closure again, issues five new entitlements, and opens Victory Road. Both prior Gyms’ teams, Battle results, payouts and Victory Road rolls remain intact. [Browser scenario](../scripts/test-token-browser.js).

- **Rewards and progression, December 26.** The spectator’s claim was rejected. All five Trainers collected Headstart, including one through the browser. Repeating each claim returned a duplicate acknowledgement. After Shopping and reload, Gym 4 opened at Pre-Gym with five Actions available per Trainer. The saved Gym 3 result, ten battles, five completed rolls and five corresponding Headstarts matched the records from before progression.

### M14.3 remaining-choice browser verification — 2026-12-07

- Type Draft carryover: `artifacts/m143-type-draft-browser-final.log` passes the actual Live Referee pick, reload and host undo. Original five types survive; prior picks do not consume this Gym's draft. The initial failed log is retained: the fixture omitted current Series scores, and the server correctly rejected unresolved standings. Only fixture data changed.
- Restricted List carryover: `artifacts/m143-restricted-browser.log` passes opening/reload, retained revealed target, client Party rejection and absence of private ballot records in delivered state. Existing production Team Lock/protection/payout correction coverage remains in the 111-case combined evidence.
- `artifacts/m143-catalog-coverage.log` adds a catalog-level acceptance check: every current-Gym source is present in the Rule Echo target pool, without silently omitting a lifecycle. This check does not substitute for consumer verification.
- No gameplay or natural-rollout switches changed. Carryover-specific browser reconciliation remains for temporary Class assignments and Route population sources; retain prior normal-source consumer evidence rather than rerunning it.

### M14.3 combined production verification — 2026-12-07

- Current one-Gym catalog coverage reports no missing Rule Echo handlers. This is handler coverage, not natural-rollout acceptance.
- `artifacts/m143-current-integration.log`: 14 shared carryover/eligibility checks pass.
- `artifacts/m143-combined-production.log`: 111 production HTTP scenarios pass together, including saved targets, Class/roster/Route consumers, privacy, retries, expiry and correction. Earlier browser evidence remains preserved.
- `artifacts/m143-enrollment-browser-final.log`: carried Open Enrollment displays the real choice form, submits a fresh decision and preserves it after reload. Initial browser/diagnostic failures are retained; the fixture lacked the authoritative completed Class window. No production gate was weakened.
- Equal Road's fourth-place ruling is implemented; stale unresolved-odds notes below were corrected. Full M14.3 browser-evidence reconciliation and natural rollout remain separate acceptance work.

### M14.3 Monotype Cup carryover evidence

- A legal carried Cup retains its one-Gym Party requirement. If current rosters cannot satisfy it, the carryover expires without replacement or a new Campaign. Both saved `campaignRequired:false` metadata and parameterless converted Cups use current feasibility.
- `artifacts/m143-cup-http.log`: production opening, persisted source, Team Lock rejection/acceptance, expiry and correction pass. `artifacts/m143-cup-expiry.log`: impossible carryover adds neither load nor Campaign. `artifacts/m143-cup-browser.log`: production opening/reload and client Party validation pass.
- Equal Road uses the approved fourth-place wheels. Receiving-Gym HTTP coverage verifies the saved Rule Echo source, load and all five Gate distributions. Chromium verifies the Token floor after reload.

### M14.3 Roster Audit carryover evidence

- Carryover retains original Trainer/identity marks that remain currently legal. It never draws replacements, follows transferred marks to a new Trainer, or imposes a requirement on a Trainer with no surviving marks. If none survive, it expires without adding load.
- Focused HTTP evidence: `artifacts/m143-roster-audit-http.log` (1 pass: saved marks, legal filtering, team validation, payout expiry/undo); `artifacts/m143-roster-audit-empty-final.log` (1 pass: transferred marks expire, retry, unchanged roster).
- Production browser evidence: `artifacts/m143-roster-audit-browser.log` (1 pass: authoritative opening, reload, client team validation rejects an unmarked Party and accepts its surviving mark).
- The first empty-mark test assumed an empty array where the server omits absent modifier state; corrected the assertion only. Failed output retained in `artifacts/m143-roster-audit-empty.log`. Full M14.3 remains pending; earlier evidence remains preserved.

### M14.3 Move/Ability Draft carryover evidence

- Both drafts retain per-Trainer offers and Reroll pools in a new private source record. Old receipts, sealed choices and assignments do not consume the receiving Gym's choice. Original source history and Pokémon development remain untouched. Trainers who never drew still use the normal first-draw path.
- `artifacts/m143-drafts-http.log`: 2 cases verify retained offers, owner-only delivery/selection, fresh targets, retry, reopening, preserved prior history, payout expiry and correction.
- `artifacts/m143-drafts-browser.log`: 2 production opening, actual draft-form submission and reload scenarios. Existing draft timing, temporary duration and Reroll rules remain unchanged.
- These two carryovers are verified. Full M14.3 and natural rollout remain pending.

### M14.3 Type Bounty carryover verification

- Reviewed the current carryover implementation and preserved it. Saved Type Bounty types come from the authoritative effect ledger when weighted selection did not contain the later roll; ordinary and Campaign-derived types remain unchanged.
- `artifacts/m143-bounty-carry-http.log`: 2 production Route cases cover both sources, dual-type single payment, retry, acquisition undo, payout expiry and correction.
- `artifacts/m143-bounty-carry-browser.log`: production opening and reload retain the exact saved types. Earlier Type Bounty consumer evidence remains valid.
- Choice-renewal ruling resolved: fresh recipient/customization choices for Move Tutor Day and Battle Ready Week, prior permanent rewards retained, original random parameters preserved where applicable. Full M14.3 remains incomplete.

### M14.3 renewed development choices

- Move Tutor Day and Battle Ready Week renew owner choices. Saved completion flags and choices do not consume the receiving Gym's opportunity; previous permanent tutoring is unchanged. Move Tutor Day accepts its saved `opportunities: 1` metadata without mistaking it for a new random parameter tuple.
- `artifacts/m143-renewed-choices-http.log`: both production choices pass authorization, retry, duplicate-use rejection, old reward preservation and payout correction. `artifacts/m143-renewed-choices-browser.log`: both actual choice screens and reload pass.
- `artifacts/m143-renewed-choices-parameters.log`: saved tutor metadata and immutable original choice history. After the tutor metadata fix, its HTTP/browser cases pass again in `artifacts/m143-tutor-final-http.log` and `artifacts/m143-tutor-final-browser.log`. Battle Ready evidence remains valid.

### M14.3 Badge Grant carryover evidence

- Badge Grant now carries through Rule Echo. The normal grant helper creates one temporary point per current Trainer and fresh private expiry records from receiving-Gym balances. Prior grant records are not reused or exposed in carried public state.
- `artifacts/m143-badge-http.log`: carryover authorization, exact-once retry, fresh grant accounting, delivery, payout expiry, undo and payout replay; neighboring temporary Badge/rental expiry also passes (2 cases).
- `artifacts/m143-badge-browser.log`: production opening handler and reload show the single point increase. `artifacts/m143-badge-development.log`: 4 existing development cases pass after reusing the grant helper.
- No new Badge or Class rules. Remaining saved-choice and roster/acquisition carryovers still prevent full M14.3 acceptance.

### M14.3 City Festival carryover evidence

- City Festival retains its saved bonus selection, including a one-bonus shortfall. Its nested sources activate in the receiving Gym, reserve their facilities and contribute no additional Modifier Load. An illegal saved combination expires without replacement. Seller's Market uses the receiving Gym's starting inventory; stale Festival inventory snapshots are discarded.
- `artifacts/m143-festival-http.log`: 2 HTTP cases for legal/closed-facility carryover, retry, single load, inventory baseline, payout expiry and correction. `artifacts/m143-festival-adapters.log`: 3 checks including preserved shortfalls and invalid combinations.
- `artifacts/m143-festival-browser-final.log`: 2 passing production scenarios for carryover/reload and existing Festival correction/replay. Initial failures remain in `artifacts/m143-festival-browser.log`: a separate Inventory Purge preflight dereferenced null state during new-game creation. A narrow initial-state guard fixed it.
- `artifacts/m143-bootstrap-unit.log` and `artifacts/m143-bootstrap-purge.log`: initial-save guard and existing Purge settlement/undo pass. `artifacts/m143-festival-opening-regression.log`: 2 shared-opening checks preserve Gate and Forecast carryovers.
- This composite carryover is verified. Remaining Rule Echo target lifecycles and natural rollout are not accepted.

### M14.3 suppression carryover evidence

- Total Amnesty and Classless Gym now use Rule Echo's existing saved-source carryover and receiving-Gym eligibility contract. No suppression or Class acquisition rules changed.
- `artifacts/m143-suppression-http.log`: 2 production cases. Total Amnesty suspends Bans without deleting history, expires at payout, and resumes on payout undo. Carried Classless Gym defers automatic grants and owner choices, cancels the replaced Class's bundle, survives payout, resumes at End Shopping, and verifies dependent correction and reward replay.
- `artifacts/m143-suppression-browser.log`: 2 production opening-handler/reload scenarios confirm the carried source and effective Ban/Class suppression in the browser.
- Existing named/saved consumer evidence remains valid. These carryovers are verified; full Rule Echo acceptance and natural rollout remain pending.

### M15 Modifier Roulette

| Checkpoint | Acceptance |
|---|---|
| M15.1 | Pricing lifecycle verified for Cost of Living and Sale Week. Action Phase add, change and remove use shared eligibility, preserve earlier purchases, keep the same Modifier IDs in public and server records, and reverse after dependent purchases are undone. The HTTP test uses the ordinary Route purchase endpoint against saved changes. |
| M15.2 | Verified for staged outcomes. Preflight accounts for every catalog entry and reassesses each replacement against the current Gym. Source history, timing and dependent gameplay still determine availability in a specific save. |
| M15.3 | Verified through the live Game Corner. The visit takes House Credit before cash, saves the wheel and owner choices, and records a causal undo for the whole spin. |

M15.2 also supports Curse Bounty and Curse Insurance. A canceled Roulette source preserves its awards for the current Gym, and a newly added source can pay Trainers who have yet to receive that award. The Center HTTP and referee resolution scenarios verify suppressed payments while removed, no second award after reactivation, and correction of the actual granting source.

M15.2 adds Open Season, Free Exploration, Conservation Order and Route Rush. Route HTTP checks verify the $1,500 price, the first-purchase allowance across removal and reactivation, protection of stored Extra Encounters, and Route Rush’s first free Action. Correction waits for dependent Route Actions and Extra Encounter spends to be undone.

M15.2 adds Gate Closure, Gate Spotlight, Detour, Gate Breach, Victory Road Festival, Golden Road and Road Toll. Action Phase replacement revalidates the saved Gate, and the server rejects mutations and corrections once a current-Gym roll exists. Controlled Victory Road HTTP checks cover payout, persisted Gate choices, Road Toll, End Shopping expiry and reversal. Equal Road uses the approved fourth-place Gate and reward wheels. Live Victory Road readiness remains gated by unfinished reward eligibility.

M15.2 facility coverage adds Center Subsidy, Rescue Week, City Pass, Loyalty Program and Casino Night. HTTP checks cover saved Center visit terms, restoration prices after removal, preserved discount limits after reactivation, and new-visit House Credit. Visit correction clears the dependency before correcting the Casino Night mutation.

M15.2 also supports Department Store VIP and Ranger Mobilization. HTTP tests verify the 40% discount and $8,000 cap, one free Ranger Field Service, and the existing Battle Report. Correction waits for the purchase and dependent visit, then a new visit uses ordinary terms. Department Store Clearance offers remain the same on replay.

M15.2 Battle Frontier coverage adds Move Research Grant, Ability Research Grant, Frontier VIP, Research Breakthrough and Intensive Training. Five HTTP cases verify guaranteed offers, visit credit, rare-offer odds and the Day Care Level bonus. Correction waits for the affected visit to be undone. Replaying the same source restores its exact saved offers.

M15.2 adds Dark Moon and Seller’s Market. Graveyard HTTP checks verify unchanged Destroy Value, higher Rite quality, correction after sacrifice undo, and replay of the exact saved offers. Seller’s Market uses the private Gym Start inventory snapshot. HTTP checks cover full-price sales for matching starting Items, ordinary resale for same-Gym acquisitions, and normal terms after correction. Missing Gym Start evidence blocks activation.

M15.2 adds Extended Hours and Public Transit. Both recalculate remaining Actions from existing visit history. Public Transit grants one Action after three distinct non-Route locations, including qualifying visits made before activation. Removing an allowance preserves earlier spends. HTTP checks verify the fourth Action and require release or undo of a dependent reservation or visit before correcting its source.

M15.2 adds Maintenance Day and Power Outage. The saved destinations use the normal closure pool and are rechecked after a replacement. HTTP checks verify that a closed Game Corner rejects new play, its open visit can finish, and a later reservation or visit must be released or undone before restoring a closure.

M15.2 adds Route Festival and Trail Closure. Replacements recheck saved Route numbers against the current pool. An undrawn encounter on a legal Trail Closure target pauses preflight. HTTP checks verify the two sequential Festival encounters from one paid Action, preservation of earned encounters after removal, exact draw replay, and correction of an exploration made after reopening a closed Route.

M15.2 adds Explorer’s Luck and Catch & Release. A revealed Explorer’s Luck choice remains usable after removal and replays the same candidates after correction. Catch & Release retains the acquisition record and pays only while the exact granting source is active. Removing and re-adding it leaves earlier offers tied to their original source. HTTP verifies owner choice, retry, payment and acquisition undo.

M15.2 adds Type Bounty and Discovery Bonus. Type Bounty retains a legal rolled trio or the active Campaign’s saved Focus Types, including repeats. Discovery Bonus requires recorded Gym Start ownership and preserves one award per Trainer across source replacement. Route HTTP tests cover a dual-type payout, a released opening species, reactivation and undo.

M15.2 adds Buyback Program and Trading Season. Their existing Gym-scoped payment records retain the two-Pokémon Buyback cap and one Trading Season bonus per Trainer across Roulette sources. HTTP checks cover removal, reactivation, cash-only trades, a newly eligible trade partner, and release or trade correction.

M15.2 adds No Recovery, Priority Ban, Protect Embargo, All-Out Offense, Technical Battle, Item Clause, No Held Items and Choice Embargo. Each clause rejects an illegal Team Lock, accepts a corrected Party, expires at payout and returns on payout undo. A current Gym lock blocks adding, removing or correcting these clauses. Draft Parties and earlier Gym locks leave the outcomes available. These checks stage the Roulette result before exercising the normal HTTP commands. Game Corner access still depends on the remaining Roulette checkpoints.

M15.2 adds Ability Clause, No Setup, Tier Diversity, Open Equipment, Berry Season, Level Equalizer, Type Specialization, Weather License and Terrain License. Staged Roulette outcomes pass Team Lock, payout and correction through HTTP. Equipment permissions preserve owned inventory, Level Equalizer preserves permanent level bonuses, and each license permits only one holder using its granted Ability. Replacement validates the saved type, weather or terrain and correction restores the exact prior roll.

M15.2 adds Type Tax, Sponsored Types and Clean Sweep. Type Tax and Sponsored Types use the saved pair and count matching members of the locked Party once each. Clean Sweep pays only qualifying wins. The normal payout command attributes each entry to its Roulette source, expires the source, and reproduces the same awards after correction. Roulette replacement and removal preserve the exact type pair for correction.

M15.2 adds STABMons, Alphabet Cup, AAA, Inheritance and Bluntmons Exhibitions, plus Half-Monotype, Type Clause and Type Diversity. Roulette checks every current roster for the four outcomes with a Party feasibility requirement. Staged Roulette effects passed the normal HTTP Team Lock, expiry and payout correction flows, including exact donor and Ability holder checks. Preflight respects both customization Embargoes and recalculates eligibility when a replacement removes one.

M15.2 adds Fresh Faces, Old Reliables and Prospect Showcase. The returning-Party clauses require verified previous Gym Parties and use the latest verified Gym when Roulette activates them. Replacement rechecks every Trainer's roster and correction restores the original clause and Gym reference. Staged results passed the normal HTTP Team Lock, payout and payout undo flows. Prospect Showcase paid $750 for a fielded prospect and zero for one left on the bench.

M15.2 adds Type Rivalry and Type Lock. Roulette preflight lists only rolls that every Trainer can field. Activation rechecks the saved pair or nine Types and retains their recorded order. Tests reject a roll one Trainer cannot field even when a different roll is eligible. Staged results passed normal HTTP Team Lock, payout expiry and payout undo. Replacement correction restores the original roll.

M15.2 adds Open Books, Open Teamsheets, Partial Preview, Scouting Report and Torment. Staged results passed normal HTTP Team Lock, Preview, payout and correction checks. Teamsheets and held Items appear only in their authorized slots, and Scouting Reports stay private to their recipients. A current Gym lock blocks changes to these outcomes. Torment remains a manual battle rule until the Rival Saga battle simulator can enforce it.

M15.2 adds Open Preparation, Hidden Information, Open Leads and Public Inventory. Staged results passed the normal HTTP Party Lock, Team Preview, lead choices and payout correction. Open Preparation protects the first committed Party identities before normal Team Lock. Public Inventory shows live consumable Token counts without individual inventory records.

M15.2 adds Trade Deadline, Token Holiday and Token Embargo. End Shopping charges only Trainers without a completed Pokémon trade, preserves the charge source and reverses settlement. Token Holiday preserves the once-per-Trainer allowance across Roulette sources. Token Embargo blocks declarations, Extra Encounters and Ditto while voluntary trades work normally. Correction waits for later Token uses to be undone, and both Token Modifiers expire at End Shopping.

M15.2 adds Encounter Grant, Reroll Grant, Token Drop and Badge Grant. The three Token outcomes resolve immediately, retain their awards, and stay out of the active removal pool. Roulette stores each Trainer's exact Token Drop result. Route HTTP checks cover Extra Encounters and Rerolls, including blocked grant correction while the Token is spent and successful correction after undo. Badge Grant adds one temporary point per Trainer. Team Lock and payout checks verify the point is usable, expires, and returns on payout undo. Replacement and correction preserve permanent Badge Points.

M15.2 adds TM Giveaway and Move Tutor Day. TM Giveaway saves each Trainer's exact normal-pool draw and grants permanent TM access. HTTP tests verify Team Lock, persistence through payout, and correction blocked while an offer references the granted TM. Trainers use the normal authenticated Move Tutor Day choice. Removing or replacing the source preserves learned moves and spent opportunities for the Gym. Rule Echo starts a fresh opportunity in the receiving Gym. Team Lock, payout expiry and payout correction pass with staged Roulette results.

M15.2 adds Item Rental and Battle Ready Week. Roulette saves the five exact rental offers and opens the normal Trainer choices. Removal revokes only the source's borrowed items or Badge reductions before Team Lock. Correction restores the exact rewards. HTTP checks cover owner authorization, Team Lock, payout and correction. Gym Modifier rentals cannot be traded or sold.

M15.2 adds Route Survey and Repel Grant. Staged Roulette effects use the normal Trainer choice commands during an open Action turn. Survey knowledge stays private, and Repel suppresses five eligible residents for the choosing Trainer when available. Removal keeps completed results, and reactivation preserves spent opportunities for the Gym. HTTP checks cover retries, exact replay after choice undo, payout expiry and correction.

M15.2 adds Roster Amnesty and Total Amnesty. Roster Amnesty clears current Restricts, blocks new ones while active and keeps cleared Restricts cleared on removal. Roulette correction restores the exact cleared records or waits for intervening Restricts to be undone. Total Amnesty changes Battle eligibility while preserving Ban records. Removal checks whether an existing Roster Audit depends on the exception. Both outcomes passed staged Team Lock, payout expiry and payout undo through HTTP.

M15.2 adds Curse Purge and Lingering Curses. Curse Purge expires the Curses active at the time of the Action, restores affected Devolve overlays and resolves immediately. Lingering Curses extends finite Curses without spending Presence. Removing and re-adding it in the same Gym preserves existing extensions without adding another Gym to the same Curse. Correction restores the exact prior statuses and waits for intervening Curses to be undone. Staged Team Lock, payout and payout undo passed through HTTP.

M15.2 adds Open Format and Roster Audit. Open Format changes access to new Apex training and preserves permanent grants when removed or expired. Correction waits for later customization grants. Roster Audit validates the exact saved marks against each current roster, with up to three legal targets per Trainer. Correction refuses to restore marks that no longer qualify. Staged HTTP checks cover Frontier training, Team Lock, payout, End Shopping and correction.

M15.2 adds Inventory Purge and Ceasefire. Inventory Purge validates the exact saved marks against Gym-opening ownership, preserves Tokens used since opening, and settles through the current owner's Presence decision at End Shopping. Ceasefire prevents new negative effects against opposing Pokémon and suppresses Trade Deadline. Staged HTTP scenarios verify declaration legality, Token settlement, reload, Presence and End Shopping correction. Source tests verify removal and correction for both Modifiers.

M15.2 adds Loaner Program and City Festival. Loaner Program retains five eligible natural-tier offers and uses authenticated Trainer choices. Removal or activation correction waits until dependent Loaner choices are undone. City Festival adds eligible bonuses for distinct facilities under one load-bearing source. Removal cancels the parent and all its bonuses together. Staged HTTP checks cover Loaner privacy, retries, store terms, payout expiry and correction. Source tests cover replacement tier eligibility, facility combinations, exact replay and private Seller's Market inventory.

M15.2 verifies the opening timing for Event Forecast, Family Forecast, Event Surge, False Alarm and Modifier Jackpot. Add and Change reject these outcomes after the opening window, and Remove and Change cannot target their completed opening sources. Tests cover the transition to Action after a prevented Event evaluation, Jackpot settlement both below and at its payment threshold, and unchanged Event and money records after staged Roulette changes and correction.

M15.2 adds Type Draft and Rule Echo. Type Draft preserves the five saved types and private Route draw, checks current Series standings, and applies the normal first Route Action bonus. Rule Echo saves the exact eligible target in the completed opening record and uses the next Gym's weighted opening to resolve carryover. Staged HTTP tests cover ordered picks, private Route replay, payout correction, next-opening retry and cancellation of a saved target.

M15.2 adds Monotype Cup before Team Lock when every Trainer can field a legal Party. The Campaign fallback keeps its Gym-opening timing. Staged HTTP tests verify an ineligible roster, mixed-type Team Lock rejection, legal Team Lock, End Shopping expiry and undo. Removing the Cup is reversible while the restored Party rule remains feasible.

M15.2 completes the last three staged outcomes. A saved Gym with complete history passes the Roulette pool check before and after each activation.

- Restricted List uses authenticated, private ballots and reveals them together. If Ceasefire ends in Action, Trainers can finish an outstanding Gym Start ballot before Team Lock. Removing the List ends its active Restricts and preserves earlier Substitute interception. Chromium verifies submission, public reveal, reload and Team Lock.
- Identity Crisis draws distinct eligible Classes after protecting locked Classes and Trainers who spend Presence. The private seed reproduces the draw. Action removal and End Shopping restore the original Class instances, counters and lifetime pauses. Correction reinstates the exact temporary assignments.
- Classless Gym suppresses Class effects for affected Trainers. Removal resumes deferred rewards and choices during Action, while ordinary expiry resumes them at End Shopping. Replacement eligibility uses the released roster and preserves pending Class choices. HTTP tests verify identical automatic grants on replay and restore a deferred session after its owner undoes their choice. Primary and secondary Ace Trainer tests verify Presence spending and correction for both Class Modifiers.

M15.2 accounts for all 148 catalog entries, with 143 Action Phase lifecycles and five effects whose opening windows have closed. Open Enrollment counts as a lifecycle because its active temporary Classes can be removed.

### M15.3 live Game Corner

- [x] Payment and spin. A reserved, server-owned Game Corner visit permits one $1,000 spin. Eligibility and affordability are checked before charging or drawing. House Credit, cash and facility discounts share the normal visit payment ledger. Command tests cover the four weighted results, both empty-Gym conversions, retries and a loss in another game funding Roulette.
- [x] Choices and delivery. The acting Trainer chooses the target when required and chooses the incoming Modifier on Rigged Wheel. Saved Presence choices remain owner-only. Unfinished results prevent leaving the visit. HTTP verifies the next Department Store visit and purchase use the selected bonus. Chromium verifies the panel and saved choice after reload.
- [x] Causal correction. Host undo removes or restores the exact Modifier and refunds the exact payment. Undo and replay retain the wheel and private draws. Dependent decisions block correction. HTTP verifies a discounted payment refund and Token grant reversal. Chromium verifies undo and replay through the connected game.

A Gym 6 HTTP scenario exercises all 127 Rigged Wheel additions offered in that save. Each passes purchase, selection and correction. Mystery Adoption and League Stimulus also pass whole-visit undo through the normal Action command. The case uses Trainers without Type Vision so an immediate Route reveal does not create a dependency.

### M14.3 customization carryover evidence

- Move Embargo and Ability Embargo now participate in Rule Echo selection and carryover using the existing receiving-Gym eligibility checks and saved source contract.
- `artifacts/m143-customization-http.log`: 2 production cases cover unauthorized opening, retry, persisted carryover, rejected injected-trait Team Lock, accepted alternative, payout expiry and payout undo. Permanent injected Moves/Abilities remain intact throughout.
- `artifacts/m143-customization-browser.log`: 2 browser cases exercise the production opening handler, reload, native trait availability and suppression of only the corresponding injected trait.
- No acquisition, injection-pool or existing Embargo consumer rules changed. Prior Party/preview, presentation and Forecast evidence remains preserved. These two carryovers are verified; M14.3 as a whole remains incomplete.

### M14.3 presentation carryover / M14.4 evidence

- Added Torment, Public Inventory, Open Leads and Open Teamsheets to Rule Echo's supported lifecycles. Existing consumers are unchanged; Torment remains manually enforced.
- `artifacts/m143-presentation-http-final.log`: 4 production opening/payout cases verify source identity, retry, delivery, expiry and correction. Private carryover provenance survives public projection.
- `artifacts/m143-presentation-m144-http.log`: City Festival HTTP passes. Initial carryover assertions expected private metadata in the public projection after undo; corrected to check public contract fields and authoritative private origin separately. Failure log retained.
- `artifacts/m143-m144-adapters.log`: 2 checks for Festival closures/shortfalls/saved replay and Rule Echo's refusal to omit unsupported targets.
- `artifacts/m143-m144-browser.log`: 6 passing scenarios: four carried sources through the existing production opening handler and reload, plus Festival activation/correction/replay and named Demo controls. Natural weighted selection remains gated.
- Full M14.3 acceptance still requires the remaining structured Party/preview, saved-choice, Class, roster/acquisition and composite target lifecycles. This slice does not accept the whole effect. Preserve the separately recorded Forecast carryover evidence.

### M14.1–M14.2 acceptance evidence

- `artifacts/m141-eligibility.log`: 2 focused checks for live Forecast eligibility, including the weighted adapter. Without a historical Battle Party, Final Cut and Roster Roulette cannot be Forecast targets.
- `artifacts/m141-opening-http.log`: 4 opening HTTP checks; `artifacts/m142-jackpot-http.log`: 2 Jackpot settlement/correction checks.
- `artifacts/m141-m142-browser.log`: 2 production flows, including backend restart, saved Forecast targets, False Alarm opening, ordered Action entry and Jackpot reload/reopen/replay.
- `artifacts/m141-opening-browser.log` retains the initial failure: the old F3 fixture omitted completed Class preparation. The fixture now supplies that prerequisite; production Class gates were not weakened.
- Existing [F3 evidence](../FOUNDATION_F3_STATUS.md) and E1 prevention, Gym-scoped rules, saved RNG and dependent-undo evidence remain valid. No Event-engine algorithm or Token/Class consumer changed.
- Equal Road uses the approved fourth-place distribution; actual Gym placement remains unchanged. Remaining Rule Echo carryovers and natural rollout have separate checkpoints.

Foundations **F1, F2, E1, F3 and F4.3 are accepted**. **M3.1–M7.7 are accepted 2026-12-01** for controlled QA. Natural weighted generation remains disabled. **M7.8 was accepted 2026-12-02** for controlled QA. **M7.9 was accepted 2026-12-02** for controlled QA. **M7.10 was accepted 2026-12-02** for controlled QA. **M7.11 was accepted 2026-12-02** for controlled QA. **M7.12 was accepted 2026-12-02** for controlled QA. **M8.1 was accepted 2026-12-02** for controlled QA. **M8.2–M9.1 were accepted 2026-12-03** for controlled QA. **M9.2–M10.12 were accepted 2026-12-04** for controlled QA. The F5 battle structure, server lock, privacy and Ranger checks passed for these consumers. **M11.1 Torment website support is accepted under manual enforcement**. M12 Class-related Modifiers are next, subject to their lifecycle dependencies; simulator enforcement remains deferred. Do not turn incomplete handlers into a reduced live pool.

| Order | Checkpoints | Stop condition |
|---|---|---|
| 1 | M3.1 | Accepted: canonical Extra Encounter/Reroll grants, saved eligible Token Drop RNG, retry/reload, exact unspent undo and production browser flow. |
| 2 | M3.2 + M3.3 | Accepted: saved TM/pool RNG, temporary Badge enforcement/expiry, shared rental pool with authenticated choices, compatible-move tutoring, payout correction and production browser flow. |
| 3 | M4.1 + M4.2 | Accepted: authoritative payout evidence, post-service flat Action pricing, exact-once Curse Bounty, payout expiry/correction and production browser flow. |
| 4 | M4.3 | Accepted: post-protection Curse success detection, multi-recipient exact-once awards, Referee undo, payout lifecycle and production browser flow. |
| 5 | M5.1 + M5.2 | Accepted: Frontier guarantees/VIP, Store rate/cap, Center allowance/base price, Ranger free service, causal undo and payout lifecycle. |
| 6 | M5.3 + M5.4 | Accepted: Game Corner credit, normal Rival Battle multiplier, visit discounts, restoration pricing, and Gym Start resale eligibility. |
| 7 | M5.5 | Accepted: rare-offer chance, Day Care Levels, and Graveyard Rite quality with saved results and undo. |
| 8 | M6.1–M6.3 | Accepted: Action availability, server-owned visit costs, first-use benefits, and the Public Transit refund. |
| 9 | M7.1–M7.12 | Route/acquisition families in listed order, pairing adjacent simple rows only. Preserve hidden residents and saved RNG. |
| 10 | M8.1–M8.5 | Token, Curse, transaction and roster interactions through accepted source contracts. |
| 11 | M9.1–M9.15 | Team legality/overlays in listed order; each row needs Team Lock plus import/export/effective-set evidence. |
| 12 | M10.1–M10.12 | Begin only with F5 battle-structure authority; keep private Party/Lineup decisions private. |
| 13 | M11.1 | Manual enforcement approved. Verify website activation, clear player reminder, Gym expiry and correction; defer automatic move enforcement to the integrated Pokémon simulator. |
| 14 | M12.1–M12.4 | Identity Crisis, Classless Gym, Double Major and Open Enrollment pass controlled QA. |
| 15 | M13.1–M13.5 | Seven Victory Road modifiers pass controlled QA. Equal Road now uses the approved fourth-place Gate and reward distribution. |
| 16 | M14.1–M14.5 | Finish orchestration/carryover effects against complete compatible consumers. |
| 17 | M15 / M16 | M15 covers Game Corner Roulette. M16 catalog reconciliation and the natural Event rollout are complete. |

Every effect checkpoint must prove source authorization, legal parameters, exact-once persistence/reload, lifecycle/expiry where applicable, causal undo, public/private delivery, real consumer enforcement and one production browser path. Passing catalog/handler declarations alone is not acceptance.

See [dependency review](../FOUNDATION_DEPENDENCY_REVIEW.md) for ordering, shared acceptance, testing and release gates. Numbers identify ownership, not an instruction to execute dependent work early. Each row is an execution checkpoint with at most three named effects; complex procedures have their own row. If source detail makes a row unexpectedly large, split that row explicitly before coding; never absorb another family.

| Checkpoint | Effects | Required integration / acceptance emphasis |
|---|---|---|
| F1 | League Stimulus | First server-owned opening instance; exact $3,000 grant to every Trainer, retry/reload, causal undo and Action-entry guard. No full random catalog enabled. |
| M3.1 ✅ | Encounter Grant; Reroll Grant; Token Drop | Accepted controlled QA. Canonical inventory grants, saved per-Trainer RNG for the price-filtered normal Token pool, exact unspent undo and guarded audit history. [Evidence](../GYM_MODIFIER_M31_STATUS.md). |
| M3.2 ✅ | TM Giveaway; Badge Grant; Item Rental | Accepted controlled QA. Saved league-wide TM RNG, temporary Badge capacity, shared five-item pool, authenticated borrowing, payout expiry and correction. [Evidence](../GYM_MODIFIER_M32_M33_STATUS.md). |
| M3.3 ✅ | Move Tutor Day | Accepted controlled QA. One authenticated compatible unowned-TM move per Trainer, permanent exact-Pokémon access grant, Team Lock enforcement and causal undo. [Evidence](../GYM_MODIFIER_M32_M33_STATUS.md). |
| M4.1 ✅ | Prize Money; Hazard Pay; Cost of Living | Accepted controlled QA. Saved flat/load payout breakdowns, canonical Modifier Load and shared positive Action-location cash-price adjustment. [Evidence](../GYM_MODIFIER_M41_M42_STATUS.md). |
| M4.2 ✅ | Sale Week; Knockout Bonus; Curse Bounty | Accepted controlled QA. $0-clamped Action pricing, battle-record KO evidence, first player-controlled Center cleanse bounty, exact-once persistence and causal undo. [Evidence](../GYM_MODIFIER_M41_M42_STATUS.md). |
| M4.3 ✅ | Curse Insurance | Accepted controlled QA. Post-protection successful-Curse detection, exact affected-Trainer awards, money history, Referee causal undo and payout correction. [Evidence](../GYM_MODIFIER_M43_STATUS.md). |
| M5.1 ✅ | Move Research Grant; Ability Research Grant; Frontier VIP | Accepted controlled QA. Composed saved offer guarantees, four-offer reveal, +$1,000 credit, replay and causal undo. [Evidence](../GYM_MODIFIER_M51_M52_STATUS.md). |
| M5.2 ✅ | Department Store VIP; Center Subsidy; Ranger Mobilization | Accepted controlled QA. Normal Store rate/cap, Center allowance/base price and first free Ranger service through authoritative sessions. [Evidence](../GYM_MODIFIER_M51_M52_STATUS.md). |
| M5.3 ✅ | Casino Night; High Stakes; Loyalty Program | Accepted controlled QA. Saved House Credit, win/loss cash multiplier, and second-visit credit. [Evidence](../GYM_MODIFIER_M53_M54_STATUS.md). |
| M5.4 ✅ | City Pass; Rescue Week; Seller's Market | Accepted controlled QA. Three-location cash discount, half-price restoration, and exact Gym Start inventory eligibility. [Evidence](../GYM_MODIFIER_M53_M54_STATUS.md). |
| M5.5 ✅ | Research Breakthrough; Intensive Training; Dark Moon | Accepted controlled QA. Saved Frontier rare rolls, Day Care Levels and TM choice, and capped Rite quality at the original Destroy Value. [Evidence](../GYM_MODIFIER_M55_STATUS.md). |
| M6.1 ✅ | Extended Hours; Maintenance Day; Power Outage | Accepted controlled QA. Shared Action budget, persisted random closures, availability checks at reservation and service use, and payout restoration. [Evidence](../GYM_MODIFIER_M61_STATUS.md). |
| M6.2 ✅ | Route Rush; Transit Strike; Express Service | Accepted controlled QA. Zero-cost first Route Action and saved facility targets with normal encounter, visit and turn behavior. [Evidence](../GYM_MODIFIER_M62_M63_STATUS.md). |
| M6.3 ✅ | Free Exploration; Public Transit | Accepted controlled QA. First purchase waiver and once-per-Trainer Action refund derived from three distinct visits. [Evidence](../GYM_MODIFIER_M62_M63_STATUS.md). |
| M7.1 ✅ | Migration Shift | Accepted controlled QA. Regional Variance rerolls hidden permanent residents and preserves reveal state. [Evidence](../GYM_MODIFIER_M71_M72_STATUS.md). |
| M7.2 ✅ | Loaner Program | Accepted controlled QA. Shared saved pool, private optional choices in Teambuilder, and payout removal and correction. [Evidence](../GYM_MODIFIER_M71_M72_STATUS.md). |
| M7.3 ✅ | Buyback Program; Trading Season; Type Injection | Accepted controlled QA. Recoverable release payments, exact-once trade bonuses, and a saved personal encounter overlay pass the server and production browser flows. [Evidence](../GYM_MODIFIER_M73_STATUS.md). |
| M7.4 ✅ | New Arrivals; Cross-Regional Migration; Open Season | Accepted controlled QA. Permanent Route additions, saved hidden non-native visitors, and paid Extra Encounter pricing pass the server and production browser flows. [Evidence](../GYM_MODIFIER_M74_STATUS.md). |
| M7.5 | Conservation Order; Route Survey; Repel Grant | Accepted for controlled QA. Focused HTTP and production browser cases cover Extra Encounter restrictions, private survey discovery, five-resident Repel, reload, expiry and undo. |
| M7.6 ✅ | Mystery Adoption; Type Bounty | Mystery Adoption accepted. Type Bounty passed controlled opening, reload, Monotype selection, dual-type Route acquisition, multiple Class awards, accepted trades, Honey, Quick Ball, Discovery and source undo checks. Steal pays for the final transferred Pokémon and reverses with the transfer. Retired Game Corner Ticket closure preserves the saved result without a roster award or bounty. Accepted for controlled QA. |
| M7.7 ✅ | Type Draft | Accepted for controlled QA. Five saved types, reverse Series Placement picks, first normal Route Action injection, replay and payout passed focused HTTP and browser checks. |
| M7.8 ✅ | Native Season; Trail Closure | Accepted for controlled QA. HTTP and browser cases cover seasonal replacement, permanent catch, restoration, payout undo, Festival exclusion, blocked exploration and reload. |
| M7.9 ✅ | Explorer's Luck | Accepted for controlled QA. The first normal random Route encounter saves a weighted pair and waits for a Trainer choice. Focused HTTP and browser tests cover selection, discovery, reload, retry, undo, shortfall and expiry. |
| M7.10 ✅ | Discovery Bonus | Accepted for controlled QA. Route and trade cases verify the first new permanent species, ownership exclusions, Type Bounty stacking, expiry and source undo. Production browser coverage verifies payment after reload. |
| M7.11 ✅ | Route Festival | Accepted for controlled QA. HTTP and browser coverage verifies a saved eligible Route, Trail Closure exclusion, one spend for two encounters, replay, grouped undo and expiry. The Route suite verifies free exploration and a depleted bonus pool. |
| M7.12 ✅ | Catch & Release | Accepted for controlled QA. HTTP, browser, trade and Honey evidence covers the offer, exact acquisition payment, reload, retry, eligibility, expiry and undo. |
| M8.1 ✅ | Curse Purge; Lingering Curses; Roster Amnesty | Accepted for controlled QA. HTTP and browser checks cover opening changes, Devolve restoration, exact undo, new Curse duration and Restrict prevention, and payout expiry. |
| M8.2 | Total Amnesty; Roster Audit; Inventory Purge | Accepted 2026-12-03 for controlled QA. HTTP, Party lock and browser checks cover opening, eligibility, payout, End Shopping, exact Token settlement, reload and undo. |
| M8.3 | Trade Deadline | Accepted 2026-12-03 for controlled QA. HTTP and browser coverage verifies qualifying transfers, cash-only exclusions, Ceasefire, End Shopping settlement, reload and undo. |
| M8.4 | Token Holiday | Accepted 2026-12-03 for controlled QA. HTTP and browser checks cover the first successful use, later consumption, responses, exact reload and undo, and End Shopping expiry. Direct command tests cover encounter Tokens, Dream Ball customization and Ditto. |
| M8.5 | Token Embargo; Ceasefire | Accepted 2026-12-03 for controlled QA. HTTP and browser coverage verifies setup, activation and response gates, voluntary trades, Quick Ball and Honey, modifier suppression, reload, End Shopping and undo. |
| M9.1 | All-Out Offense; Technical Battle; Item Clause | Accepted 2026-12-03 for controlled QA. Shared effective-set checks cover Team Lock, Late Registration, Showdown import/export, forced equipment, payout and payout undo. |
| M9.2 | Ability Clause; No Setup; Tier Diversity | Accepted 2026-12-04 for controlled QA. Browser, HTTP and shared-validator checks cover distinct Abilities, direct self-boosts, selected forms' Battle Tiers, Showdown import/export, Team Lock, reload and payout undo. |
| M9.3 | Restricted Division; Tier Showcase; Natural League | Accepted 2026-12-04 for controlled QA. Server and browser checks cover Party counts, personal Natural tiers, form selection, Badge suppression, Showdown import/export, Team Lock and payout undo. |
| M9.4 | Tera Festival; Tera Embargo; Weather License | Accepted 2026-12-04 for controlled QA. HTTP and browser checks cover temporary Tera access, mutual exclusion, the saved weather roll, one exact licensed Pokémon, Showdown import/export, Team Lock, reload, payout expiry and undo. In-battle Tera rules are enforced by the Showdown format. |
| M9.5 | Terrain License; Type Tax; Sponsored Types | Accepted 2026-12-04 for controlled QA. Browser and HTTP checks cover stable rolls, separate Terrain and Weather assignments, import, Team Lock, final Party typing, capped tax, uncapped sponsorship, reload, payout, and correction. |
| M9.6 | Type Diversity; Type Rivalry; Clean Sweep | Accepted 2026-12-04 for controlled QA. Roster feasibility, legal paired Types, Showdown import/export, Team Lock, Late Registration's final six, recorded faint counts, payout, reload and correction verified. |
| M9.7 | Prospect Showcase; Fresh Faces; Old Reliables | Accepted 2026-12-04 for controlled QA. Verified acquisition timing, full-Party eligibility, exact previous Party identities, Late Registration, Showdown, Team Lock, payout, reload, and correction. |
| M9.8 | Open Format; Move Embargo; Ability Embargo | Accepted 2026-12-04 for controlled QA. Browser, HTTP and Route checks cover expanded grants, forbidden picks, coexistence, independent battle-use restrictions, Team Lock, durable grants, payout correction and End Shopping undo. |
| M9.9 | Power Creep; Power Recession; Restricted List | Accepted 2026-12-04 for controlled QA. Browser and HTTP checks verify tier and Badge effects, mutual exclusion, private exact-instance picks, joint reveal, shortfalls, Substitute and Ceasefire, Team Lock, expiry and undo. |
| M9.10 | Type Lock; Battle Ready Week; STABMons Exhibition | Accepted 2026-12-04 for named controlled QA. Browser and HTTP checks verify feasible nine-Type rolls, the free temporary Badge reduction, STAB access by final Party slot, Move Embargo, Showdown, Team Lock, reload, expiry and undo. |
| M9.11 | Bluntmons Exhibition; Alphabet Cup Exhibition; AAA Exhibition | Accepted 2026-12-04 for named controlled QA. Live roster feasibility, final Party slots, forbidden access, both Embargoes, exact Ability assignment, Showdown, Team Lock, reload, payout expiry and undo are verified. |
| M9.12 | Inheritance Exhibition; Half-Monotype; Type Clause | Accepted 2026-12-04 for controlled QA. Named and saved opening setup, live roster feasibility, one exact donor and recipient, both Embargoes, Showdown, Team Lock, Late Registration, payout expiry and correction were verified. |
| M9.13 | No Recovery; Priority Ban; Protect Embargo | Accepted 2026-12-04 for controlled QA. Named and saved setup, move-picker feedback, Showdown import and export, Team Lock, expiry and payout correction verified. |
| M9.14 | No Held Items; Choice Embargo; Open Equipment | Accepted 2026-12-04 for controlled QA. Named and saved setup, item-picker feedback, Showdown import and export, one temporary loan, Team Lock provenance, expiry and payout correction verified. |
| M9.15 | Berry Season; Level Equalizer; Type Specialization | Accepted 2026-12-04 for controlled QA. Named and saved setup, Berry provenance, Showdown import and Copy Export, effective Level 100, pre-battle typing, Move Embargo, Team Lock, reload, expiry and payout correction verified. |
| M10.1 | Open Preparation | Accepted 2026-12-04 for controlled QA. Named and saved setup, private exact-six Party Lock, simultaneous identity-only reveal, unavailable-pick repair, normal Team Lock, reload, payout expiry and correction verified. |
| M10.2 | Hidden Information | Accepted 2026-12-04 for controlled QA. Blind Preview timing, private choices, revealed-target timing misses, early Open Preparation compatibility, per-matchup reveal, Reserve privacy, result recording, payout expiry and correction verified. |
| M10.3 | Late Registration | Accepted 2026-12-04 for controlled QA. Named and saved setup, affordable exact-eight Team Lock Pool, private final-six selection, joint reveal, reload, expiry and payout correction verified. |
| M10.4 | Free Agency | Accepted 2026-12-04 for controlled QA. Private optional one-member swap after final Party selection, frozen retained sets, simultaneous reveal, result provenance, expiry and payout correction verified. |
| M10.5 | Open Books; Scouting Report; Partial Preview | Accepted 2026-12-04 for controlled QA. Named and saved setup, item-only public Preview, private Team Lock scouting and concealment choices, per-matchup reveal, reload, payout expiry and correction verified. |
| M10.6 | Public Inventory | Accepted 2026-12-04 for controlled QA. Named and saved setup, public consumable Token names and counts, authoritative inventory changes, browser reload, payout expiry and correction verified. |
| M10.7 | Open Leads | Accepted 2026-12-04 for controlled QA. Final Party timing, private picks, joint reveal, lead-first matchups and results, Reserve legality, reload, payout expiry and correction verified. |
| M10.8 | Short Match | Accepted 2026-12-04 for controlled QA. Separate final Party and private four-member lineups, Open Leads and Reserve enforcement, blind matchup reveal, exact result reporting, reload and payout correction verified. |
| M10.9 | Long Match | Accepted 2026-12-04 for controlled QA. Weighted and named opening, live eligibility and Badge budget, eight-member Team Lock, eight-member matchup starts and results, history and payout correction verified. |
| M10.10 | Open Teamsheets | Accepted 2026-12-04 for controlled QA alongside M10.5–M10.6. Named/saved setup, public Moves/Ability/item only, hidden-slot exclusion, canonical historical delivery, browser inspector, reload and payout correction verified. |
| M10.11 | Ability Draft | Accepted 2026-12-04 for controlled QA. Five private offers from the shared injection rules, paid whole-offer Reroll before acceptance, optional exact-Pokémon assignment, Team Lock, expiry and correction verified. |
| M10.12 | Move Draft | Accepted 2026-12-04 for controlled QA. Private Move offers, paid Reroll before acceptance, exact Move access at Team Lock, expiry, correction and preserved permanent development verified. |
| M11.1 | Torment | Website support accepted for controlled QA under approved manual enforcement. Named/saved activation, authorization, retry, scheduled matchup/result submission, reload, Gym payout expiry and correction verified. The Battle page explicitly labels the rule manually enforced. Automatic move enforcement remains a separate simulator obligation. Evidence: `artifacts/m111-http.log` (2 cases), `artifacts/m111-browser.log` (1 production flow). |
| M12.1 ✅ | Identity Crisis | Accepted for controlled QA. The named and saved opening paths assign random eligible temporary Classes as Action begins, preserve Class locks, and skip on-obtain rewards and choices. Payout retains the temporary Classes. End Shopping restores each original instance, history and counters with one Gym paused; correction reinstates the same temporary identities. HTTP checks cover access, retry, private state and restoration. The production browser verifies the visible temporary Class, reload, End Shopping and correction (`artifacts/m121-http.log`, `artifacts/m121-browser.log`, `artifacts/m121-class-regression.log`). |
| M12.2 ✅ | Classless Gym | Accepted for controlled QA. Suppression lasts through End Shopping; only the retained Class receives its deferred on-obtain bundle. Replacement cancels the outgoing bundle without blocking another legal Class change; unchanged pre-existing Classes receive no repeat rewards. Named/saved HTTP checks verify replacement cancellation, source undo restoring the obligation, End Shopping awards/owner choices, correction and starter replay (2 tests, `artifacts/m122-replacement-http.log`). Production browser passes reload and owner-choice flow (`artifacts/m122-replacement-browser.log`); 14 focused lifecycle/acquisition checks pass (`artifacts/m122-replacement-regression.log`). Earlier M12.2 evidence remains valid. |
| M12.3 ✅ | Double Major | Accepted for controlled QA through M12.3a–c. Named/saved production activation, unique occupied-Class exclusion, post-replacement assignment, secondary ability access, private delivery, reload, Team Lock, End Shopping expiry and correction are verified. Natural weighted rollout remains a separate milestone. |
| M12.4 ✅ | Open Enrollment | Accepted for controlled QA using existing evidence: `artifacts/m124-http.log` (6 Class-modifier cases) and `artifacts/m124-browser.log` (1 production flow). Verified owner-only optional selection, Class reservations, locked/occupied rejection, retry, reopening choices, Action-entry blocking, temporary Web Spinner access, no Gambler acquisition grants, original identity/history restoration with paused lifetime, and correction. Browser screenshot reviewed; evidence reused without rerunning unchanged checks. |
| M13.1 ✅ | Victory Road Festival | Controlled QA verifies two distinct personal Gates, Trainer choice, interaction with Gate Breach and Road Toll, reward draw, and End Shopping expiry and correction. |
| M13.2 ✅ | Gate Breach | Controlled QA verifies a saved shared Gate, independent Trainer choices and rewards, opening replay, and End Shopping expiry and correction. |
| M13.3 | Gate Closure; Equal Road; Gate Spotlight | Closure and Spotlight pass controlled QA for saved targets, Gate odds, expiry and correction. Equal Road uses fourth-place Gate/reward weights, ignores actual-placement-only exclusions, and retains other eligibility checks. |
| M13.4 ✅ | Detour; Golden Road | Controlled QA verifies the saved Detour weighting, doubled Shiny chance, opening replay and End Shopping correction. |
| M13.5 ✅ | Road Toll | Controlled QA verifies payment, single-slot replacement, retry, refund and replay. A Festival roll retains its other personal Gate and original Shiny result. |
| M14.1 ✅ | Event Forecast; Family Forecast; False Alarm | Controlled QA accepted. Forecast selection now uses the same live Event eligibility as evaluation in named and weighted opening paths. Saved targets, multiplication, prevention without Pressure reset, authorization, restart/reload and ordered progression verified. Retain F3/E1 correction and Gym-scoped rules evidence. See evidence below. |
| M14.2 ✅ | Event Surge; Modifier Jackpot | Controlled QA accepted. Surge multiplication verified in the combined opening. Jackpot counts top-level final load, pays once at four or more, excludes nested effects, rejects dependent correction and replays the saved settlement. HTTP and production browser evidence below. |
| M14.3 | Rule Echo | Partial controlled QA. Event Forecast and Family Forecast now preserve their saved targets and recheck live eligibility before adding load. HTTP checks cover retries, a target that lost eligibility, False Alarm, receiving-Gym evaluation, and the following Gym. Other unsupported one-Gym targets still pause a mixed pool. |
| M14.4 ✅ | City Festival | Controlled QA verifies two saved, distinct facilities, one load entry, duplicate protection, dependent-use checks, exact opening replay, Battle Payout expiry and correction. Production browser verifies host application, reload and reopening the saved pair. |
| M14.5 ✅ | Monotype Cup | Controlled QA verifies weighted Cup activation and Campaign conversion at opening, mixed-Type rejection and legal Team Lock, continued enforcement after payout, and End Shopping expiry and correction. Campaign evidence covers Focus choices and correction after reload in the browser, cross-Series carryover, fourth-Gym expiry, the 25% support lane, and Draft Night and Pokémon Auction. A Trainer with no owned Pokémon has no eligible Focus choice under the current rules. |

### Double Major bounded execution

- **M12.3a ✅ — Secondary identity and lifecycle:** Four gated HTTP scenarios verify ordinary primary Classes, Identity Crisis, Open Enrollment and later Classless Gym. Saved secondary identities exclude occupied Class names and persist through payout. Reload, snapshot protection and exact End Shopping correction preserve the secondary identities and counters. Primary histories remain with the Class lifecycle, and secondary assignments create no acquisition bundle. Evidence is in `artifacts/m123a-http.log`. Follow-up closes shared Class-selection reservation of occupied secondary Classes until expiry; the reservation test plus all four affected HTTP scenarios pass in `artifacts/m123a-secondary-reservations.log` (5 tests). Production remains gated for M12.3b–c.
- **M12.3b ✅ — Existing ability consumers:** Accepted for the currently implemented Class abilities. Shared access covers Team Lock, Route vision, passive payouts, Fisherman actions, Premium Selection, Presence, Bug Net, Web Harvest, Spider Web, Metamorphosis, Loans and Old Friends. Secret Rental reads the granting source but has no options without a Rental Stable. Best Friend protection/growth and War Stories correctly require the actual acquisition-owned Best Friend, which secondary Veteran does not receive. Primary acquisition/lifetime/lease checks remain intentionally primary-only. No unrelated absent Class abilities were implemented or removed from the gameplay pool. Production enablement remains M12.3c.
- **M12.3b evidence (partial):** Verified combined Type Vision, Web Spinner Team Lock, Veteran ticket checkout, Ace Trainer Momentum and Badge payout, Rich Kid income and Compensation Payout, Fisherman Chosen Catch and Catch And Release, and earned Premium Selection charge spending and replay (`artifacts/m123b-class-sources.log`, `artifacts/m123b-http.log`). Classless Gym suppresses both sources. Cold Wave remains bound to its Class instance. The production browser confirms existing Class paths still work (`artifacts/m123b-browser-regression.log`). Secondary Class browser delivery remains gated for M12.3c.
- **M12.3b source integrity:** Premium Selection's secondary spending/replay test rejects expired and wrong-Gym sources, client-selected source kinds, and correction against a different secondary identity (`artifacts/m123b-premium-source-integrity.log`). Presence now earns at Gym entry and revalidates the original Class instance, Gym and available count before spending. Token roots, direct Rites, Smog and Great Reset use the exact counter inverse. Tested owner authorization, reload, stale prompts, delayed returns, End Shopping correction and replay (`artifacts/m123b-presence-http.log`, `artifacts/m123b-presence-regression.log`, `artifacts/m123b-presence-browser.log`).
- **M12.3c ✅ — Production acceptance:** Named and saved opening activation is enabled for controlled QA. Five HTTP scenarios pass (`artifacts/m123c-opening-verification.log`): ordinary primary, Identity Crisis, Open Enrollment, later Classless suppression and saved opening. Three projection/browser-runtime checks pass (`artifacts/m123c-delivery-contract.log`), preserving public Class names while hiding other Trainers' identity/counters and avoiding writes to shared browser state. Browser assignment/reload/expiry/correction passes (`artifacts/m123c-secondary-browser.log`); a separate production browser scenario verifies secondary Web Spinner through actual Team Lock and exact End Shopping correction (`artifacts/m123c-teamlock-browser.log`). The Trainer-card screenshot was reviewed. Earlier ability evidence remains valid. No claim is made that previously unimplemented Class abilities are now implemented; those remain with their Class milestones.

The [Rulebook](../RULEBOOK.md) records the pool ruling. The draw excludes owned and effective primary Classes and assigns distinct secondary Classes.

M12.3b closing evidence: `artifacts/m123b-final-consumers.log` (55 cases) covers Spider Web roots/responses/source undo, secondary Metamorphosis, Old Friends, Loans and rental regression. `artifacts/m123b-final-consumer-browser.log` (7 production browser scenarios) covers Spider Web activation and owner end choices, Metamorphosis, rental/repair, Loans and Old Friends. `artifacts/m123b-acquisition-boundaries.log` (16 cases) adds no-secondary-acquisition guarantees and Old Friends correction rejection against a different secondary identity. Earlier Presence, passives and encounter evidence remains valid; counts overlap and are not a unique-test total. Changed JavaScript syntax passes. The remaining browser secondary-source presentation is expressly assigned to M12.3c, not certified here.

M12.3b Bug Catcher source verification: Bug Net and Metamorphosis record the granting Class, and Web Harvest checks that instance when claiming its reward. Spider Web binds the server-selected Class at confirmation and carries that identity through responses, Teleport revalidation and source undo. HTTP verifies confirmation, reload and whole-use undo, including an attempted client source override. Focused and production browser regressions cover the Bug Catcher paths (`artifacts/m123b-bug-source-http.log`, `artifacts/m123b-bug-source-regression.log`, `artifacts/m123b-bug-source-browser.log`).
