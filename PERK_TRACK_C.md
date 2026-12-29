> **Authority: IMPLEMENTATION PLAN / REVIEW STATUS**
> [RULEBOOK.md](RULEBOOK.md) governs gameplay. This plan groups existing Perks for review.

# Perk Track C

All 32 candidates have gameplay and browser references in the [acceptance audit](PERK_ACCEPTANCE_AUDIT.md). The [connected checks](scripts/test-token-browser.js) compare protected and exposed recipients for Max Guard and Herbalist and reverse a confirmed Steal that Sticky Hold rendered ineffective.

The [opening audit](PERK_BACKLOG_AUDIT.md) began with 31 candidates. Adding Quick Guard brings Track C to 32. Tax Collector and 13 excluded identities stay outside this track. Preserve existing work, including Lucky Break’s connected sources. Check each source independently before adding a matrix binding.

| Batch | Shared mechanic | Perks | Count |
| --- | --- | --- | --- |
| C1 | Redirect or delay a pending effect | Magician, Dark Magician, Derek Magician | 3 |
| C2 | Block incoming effects | Herbalist, Max Guard, Quick Guard | 3 |
| C3 | Apply a Token effect to an owned Pokémon | Roid Rage, Substitute Doll | 2 |
| C4 | React to targeting or a landed effect | Overextension, Iron Barbs, Emergency Exit, Downgrade | 4 |
| C5 | Curse access and Battle timing | The Move Deleter, Voodoo, Sneak Peek, Toxic Haze | 4 |
| C6 | Disable inventory or remove buffs | Token Freeze, Terminator, The Greater Reset | 3 |
| C7 | Roster changes and linked effects | Birthright, Forced Retirement, Call Of The Goated | 3 |
| C8 | Class selection and ability access | Imposter, Promotion, Master Class | 3 |
| C9 | Gym winner choices | Champion's Tribute, Shadow Realm | 2 |
| C10 | Purchases and transfers | Black Market, Heist | 2 |
| C11 | Random results and rerolls | Reroll, Champion's Path, Lucky Break | 3 |

[The current backlog](PERK_BACKLOG_AUDIT.md) tracks remaining candidates across all batches. A binding records inspected paths and evidence. It does not certify every possible interaction.

## C1 — Pending effects

Owner approved C1 recommendations. Track each Perk separately. Confirmed legal use spends the Gym allowance even if countered. A canceled selection spends nothing. Use only compatible response windows. Use the [Token rules](SAGA_TOKEN_RULES.md) and [Live Referee](LIVE_REFEREE_GAMEPLAY_CONTROLLER.md) alongside the owner rulings below.

**Connected and tested.** [Response scenarios](scripts/test-perk-magician.js) and [signed-in controls](scripts/test-token-browser.js) cover all three Perks, new priority, countered declarations, redirects within Haze and Foresight, Substitute at the replacement, delayed return, invalidation, retry, reload and ordered correction. Eligibility follows each supported source adapter. No separately delayable Token portion was identified.

### Magician

> Once Per Gym, Respond To A Targeted Effect And Change One Chosen Target To Another Legal Corresponding Target. Global All-Player Effects Are Excluded.

Use the approved Token wording above. Replace one choice before resolution. Preserve the source, costs, target type, ownership limits, other choices and target count. Reopen priority. Check the original effect’s exclusions and current Haze species and Foresight exact-record rules.

### Dark Magician

> Once Per Gym Make Yourself The Target Of An Effect.

[Owner ruling](RULEBOOK.md#dark-magician). Use Follow Me targeting for one beneficial or negative selection. Replace it with the owner or an eligible owned Pokémon. Preserve costs, source, restrictions and other targets. Reopen priority. No global or targetless effects and no ongoing Token copies.

### Derek Magician

> Once per Gym, you may use Teleport without owning a Teleport Token to delay an eligible Token effect that targets only other Trainers or their Pokémon.

[Owner ruling](RULEBOOK.md#derek-magician). Test the targets regardless of who declared the effect. Reject targetless effects and any selection including the owner or their Pokémon. Evaluate a portion separately only when Teleport already permits that split. Preserve ordinary return timing and revalidation.

### Acceptance checks for implementation

- Exercise each response through a controlled Trainer and verify legal targets, confirmation, once-per-Gym usage, retry, reload, logging and ordered undo.
- Test a restricted self-only buff, a multi-target declaration, a protected replacement and an effect with no alternate target. Verify priority after a redirect.
- Swap declarers while holding targets fixed for Derek Magician. Cover mixed targets, independently delayable portions and a target that becomes illegal before return.
- Verify effect-specific resolution before reporting completion. Keep work already in progress separate.

## C2 — Effect prevention

Owner approved C2 with the [Max Guard and Quick Guard split](RULEBOOK.md#max-guard-and-quick-guard). Herbalist is Gold. Max Guard and Quick Guard are Crystal. All three are recurring.

**Connected and tested.** [Protection scenarios](scripts/test-perk-protection-response.js) cover effective ownership, suppression, mixed and self-applied Curses, later roster entry, Quick Guard prompt eligibility, whole-effect negation and a counter without a copy. [Purge](scripts/test-referee-purge.js) bypasses Herbalist. [Signed-in controls](scripts/test-token-browser.js) cover Quick Guard reload and undo. Check new hostile sources as their response adapters are added.

### Herbalist

> You Are Immune To Curses.

[Approved ruling](RULEBOOK.md#herbalist). Automatically exclude the owner and their Active Roster Pokémon from preventable Curses, including self-inflicted and species-wide applications. Preserve Substitute and other defensive resources. Check other Trainers’ copies independently. Purge bypasses protection and Move Deleter still changes global Move legality.

Approved display text — You and your Active Roster Pokémon are immune to preventable Curses, including your own. Purge and global Move Deleter rules still apply.

### Max Guard

> Safeguard is always active while you own this Perk.

[Owner ruling](RULEBOOK.md#max-guard-and-quick-guard). Keep the original Max Guard identity and apply ordinary Safeguard scope while owned.

### Quick Guard

> Once per Gym, when an eligible negative effect targets you or one of your Pokémon, you may resolve Immunity without spending an Immunity Token.

[Owner ruling](RULEBOOK.md#max-guard-and-quick-guard). Quick Guard has its own identity. Offer an optional response only when the owner, an owned Pokémon or an owned inventory resource is targeted and ordinary Immunity is legal. Follow ordinary counters and exclusions. Once eligible, negate the pending effect at its normal scope, including all of Restrict or Incinerate. Passing preserves the use. Spend it on confirmed declaration even if countered. No inventory Token is created by a counter. Herbalist prevents new canonical Curses from any source without cleansing or replaying prior applications. When it already protects all of the owner's affected Pokémon, Quick Guard cannot be used solely to protect other Trainers.

### Acceptance checks for implementation

- Apply a Curse to matching Pokémon across two Trainers, including a protected copy with Substitute. Check self-application, all copies protected, Purge and Move Deleter.
- Test standing Max Guard protection across Gym changes, loss of ownership and simultaneous ownership of Quick Guard.
- Test Quick Guard with no Token, a declined response, an unrelated rival target, a counter, species-wide resolution, multiple selected resources, Gym reset, retry, reload and undo. Check that owning Quick Guard alone grants no standing Safeguard.

## C3 — Pokémon enhancements and protection

Owner approved C3. Both are recurring Crystal Perks. [Roid Rage](RULEBOOK.md#roid-rage) and [Substitute Doll](RULEBOOK.md#substitute-doll) each start available and have independent rolling two-Gym cooldowns across Series. Unused opportunities do not accumulate.

**Connected and tested.** [Commands](scripts/test-perk-owned-control.js) cover independent cooldowns across Series, prevention, both uses in one Gym, extension, expiration, protection order and retry. [Signed-in controls](scripts/test-action-locations-browser.js) cover both declarations, reload and ordered host undo. [Ordinary Rage Candy Bar](scripts/test-token-browser.js) retains its shared benefits and correction path. Snatch can redirect the Doll onto a recipient with an ordinary Substitute. The declaration owner retains the cooldown.

### Roid Rage

> Once every 2 Gyms, choose 1 Pokémon you own and give it the canonical Rage Candy Bar effect without owning or spending a Rage Candy Bar.

Use ordinary Control timing. The [Rage Candy Bar rules](SAGA_TOKEN_RULES.md) grant +3 levels, +252 EV cap and Restrict immunity together for two Gyms. Reuse on the same Pokémon extends the duration by two Gyms. Clear Smog preserves the temporary bonuses.

### Substitute Doll

> Once every 2 Gyms, choose 1 Pokémon you own. The first eligible negative effect that would successfully target that Pokémon during the current Gym is negated.

Check immunities first, then the Doll before persistent Substitute. Expire unused protection at Gym End. Use ordinary Control timing. Protect only the exact Pokémon. Exclude Ban and Restrict. Old Reliable takes priority over the Doll. Each Perk starts cooldown on confirmed use even if countered or the Doll never triggers.

### Acceptance checks for implementation

- Verify both uses in one Gym, the next eligible Gym across a Series transition, no banking, no inventory cost, retry, reload and undo.
- Check shared duration with an ordinary Rage Candy Bar, one protected copy under Restrict and expiration of all three benefits together.
- Check a prevented effect, a beneficial effect, Purge, multiple targets, consecutive hits with both protections and expiration without a hit.

## C4 — Reactive effects

Owner approved [C4 and the shared reaction rules](RULEBOOK.md#reactive-perks--shared-c4-rulings). [Overextension](scripts/test-perk-overextension.js) records direct targets at confirmation for connected Referee Token and shared Class and Perk declarations. [Signed-in coverage](scripts/test-token-browser.js) verifies the third award, reload and whole-use correction. Check new declarations outside those paths separately. [Iron Barbs](scripts/test-perk-iron-barbs.js) uses successful Referee results. The signed-in Rare Candy case verifies individual correction and passing while the Level stays applied. Tests cover multi-owner Curses, league-wide Unban, blocked effects, bank debt, Guardian Angel, Presence, Insurance Fraud and no loop. Review sources that settle outside the Referee separately.

- **[Overextension](RULEBOOK.md#overextension) · Silver.** Count distinct confirmed opposing declarations, including beneficial and prevented ones. Give one inventory Immunity Token after the third finishes each Gym.
- **[Iron Barbs](RULEBOOK.md#iron-barbs) · Gold.** Once per successful opposing activation affecting the owner or an owned Pokémon, optionally charge that Trainer $1,000 to the bank. Verify protections and loop prevention.
- **[Emergency Exit](RULEBOOK.md#emergency-exit) · Gold.** Once per Gym, transfer one landed ongoing negative effect between eligible owned Active Roster Pokémon. Apply recipient defenses to the shifted effect after removing the original application.
- **[Downgrade](RULEBOOK.md#downgrade) · Gold.** Once per Gym, permanently exchange the affected Pokémon for a random eligible fully evolved Pokémon exactly one Battle Tier lower. Check post-lock legality, empty pools and fresh development.

Compare blocked, redirected, beneficial, global and multi-target results. Verify independent limits, reload, retry and ordered correction.

**[Emergency Exit](perk-emergency-exit.js).** [Command coverage](scripts/test-perk-emergency-exit.js) includes standard Curses, Haze, Devolve, Ability Hex, Common Candy and [Arena Trap](emergency-exit-arena.js). A confirmed shift spends the use and detaches one application before resolving protection. Keep source, expiration and other copies. Move Arena Trap’s lock and Curse immunity together, recalculate compensation and keep voluntary selections. [Signed-in tests](scripts/test-token-browser.js) cover a shifted Iron Ball into Substitute and Arena Trap before compensation, including reload and correction. Check other sources separately. Engineer’s later Current Transfer retains its own activation rules.

**[Downgrade](perk-downgrade.js).** The [pool](perk-downgrade-pool.js) and [tests](scripts/test-perk-downgrade-pool.js) cover exact lower-tier draws, duplicate exclusions, current forms, empty pools and replay validation. [Shared decisions](scripts/test-perk-emergency-exit.js) cover both orders on distinct hits, one response per hit, permanent removal, Lucky Break, correction and mandatory locked-slot repair. [Browser coverage](scripts/test-token-browser.js) includes the exchange, ending Arena Trap, reload and undo.

## C5 — Curses and Battle timing

Owner approved C5, including [Move Deleter’s Control classification](RULEBOOK.md#the-move-deleter) and [Toxic Haze’s single activation](RULEBOOK.md#toxic-haze). Preserve source-specific timing and costs.

- **The Move Deleter · Silver.** [Chapter 8](docs/ACTION_PHASE_DEPENDENCIES_NOTION_SNAPSHOT.md) grants one use without an inventory Token during Team Building per Gym. [Move Deleter](SAGA_TOKEN_RULES.md#move-deleter) makes one Move illegal for everyone through Gym End. Allow affected Move repairs.
- **[Voodoo](RULEBOOK.md#voodoo) · Gold.** One free Curse per Gym. Mark that specific Curse used for the Series on confirmation, even if countered. Exclude Purge. Check Sneak Peek timing separately.
- **[Sneak Peek](RULEBOOK.md#sneak-peek) · Crystal.** Opens additional Curse timing during actual Preview before Counter Team submissions. Each declaration still needs a legal source. No Preview means no opportunity.
- **[Toxic Haze](RULEBOOK.md#toxic-haze) · Gold, single use.** Select one to six revealed eligible Pokémon of distinct species. Apply two-Gym Haze to matching copies with independent protection checks. Preserve Badge reductions.

[The Move Deleter and Voodoo](perk-token-access.js) are connected to Live Referee. [Declaration coverage](scripts/test-provisional-declaration-server.js) checks all ten Voodoo claims in Sabotage, two-species Haze, independent inventory, payment, negation, loss and reacquisition, scoped Move repairs, retry and whole-use correction. [Browser cases](scripts/test-token-browser.js) cover cancel, confirm, reload and resolution undo. [Sneak Peek and Toxic Haze](perk-preview-curse.js) now use the same Preview timing. Sneak Peek accepts inventory and Voodoo. Toxic Haze uses one consumable and one response chain. Server tests cover six distinct species, Partial Preview, Hidden Information, whole-use correction, Quick Guard, Magician, protection, Overextension and Iron Barbs. [Counter Team](scripts/test-perk-party-order.js) waits for passes and mandatory repairs. Signed-in tests exercise both Preview pickers and reload.

## C6 — Inventory and buff removal

Owner approved [C6](RULEBOOK.md#c6-inventory-and-buff-removal), including direct inventory targeting for Quick Guard and Overextension. Verify each new source separately.

- **[Token Freeze](RULEBOOK.md#token-freeze) · Silver.** Once per Gym, lock one opposing inventory Token copy through Gym End, including response use. Preserve existing declarations and track the copy through transfers.
- **[Terminator](RULEBOOK.md#terminator) · Gold, three uses.** Destroy one exact Item per use. Include equipped Items, TMs and the owner’s own Items. Respect destruction protections and allow necessary repairs.
- **[The Greater Reset](RULEBOOK.md#the-greater-reset) · Crystal, single use.** One global Clear Smog activation covers eligible opposing Active Roster Pokémon. Preserve the owner’s roster, temporary benefits and protected development.

[Inventory checks](scripts/test-perk-inventory-control.js) and [signed-in browser cases](scripts/test-token-browser.js) cover Token Freeze and Terminator, including exact copies, protection, use limits, transfer, retry, reload and undo. [The Greater Reset checks](scripts/test-perk-greater-reset.js) cover one global response chain, individual protections, full Payday payment, actual removals and locked set correction. The signed-in browser case covers confirmation, reload and undo.

## C7 — Roster changes and linked effects

Owner approved C7, including [Birthright](RULEBOOK.md#birthright), [Forced Retirement](RULEBOOK.md#forced-retirement) and mandatory linked removal before Emergency Exit or Downgrade.

- [x] **[Birthright](RULEBOOK.md#birthright) · Gold, one use.** Choose two distinct Active Roster Pokémon during Action Phase. [Resolution checks](scripts/test-perk-birthright.js) cover release and Inheritance, forbidden access, grant lifetimes, Immunity, Rescue Shelter, Backup Save, Tax Collector, Haze, Clear Smog, retry and undo. The [browser case](scripts/test-token-browser.js) confirms the free release and persisted grant.
- [x] **[Forced Retirement](RULEBOOK.md#forced-retirement) · Gold.** [Command checks](scripts/test-perk-forced-retirement.js) cover nomination limits, payment, response priority, protection, exact Battle Phase exclusions and undo. The [browser case](scripts/test-token-browser.js) reloads before the rival chooses and again after resolution.
- [x] **[Call Of The Goated](RULEBOOK.md#call-of-the-goated) · Silver.** [Roster checks](scripts/test-perk-goated.js) cover exact acquisition, protected and applied Curses, theft, development removal, donor restrictions, replacement, expiry and undo. [Forced Retirement](scripts/test-perk-forced-retirement.js) checks both outcomes on a linked nominee. The [browser cases](scripts/test-token-browser.js) check form choice, mandatory removal, reload and undo.

Test authorization, resource integrity, reload, retry, undo and team legality before marking any effect complete.

## C8 — Trainer Class manipulation

Owner approved [Imposter](RULEBOOK.md#imposter), [Promotion](RULEBOOK.md#promotion) and [Master Class](RULEBOOK.md#master-class), including shared ability limits and the ownership duration for Limit Break Training.

- [x] **Imposter · Silver.** Gym Start offers a pass or a free permanent Class wheel. The owner retains Imposter and can use Career Counselor, Lucky Break and ordinary Reroll Tokens.
- [x] **Promotion · Crystal, single use.** The owner can cancel the private Class pick freely. Confirmation spends the use and opens responses. Successful resolution uses [direct acquisition](class-promotion-reward.js).
- [x] **[Master Class](RULEBOOK.md#master-class) · Crystal.** Choose one ability on acquisition. [Registry and gameplay checks](scripts/test-perk-master-class.js) cover every choice, duplicate access, Loan obligations, Bet Slip isolation, Limit Break Training ownership and correction. The [browser case](scripts/test-token-browser.js) exercises choice, cancellation, borrowing and reload.

[Class Perk checks](scripts/test-perk-class-change.js) cover locks, empty pools, ordinary timing, shared Stance Swap usage, Classless Gym, Starter Research replay, response priority, Immunity, Teleport, retry and undo. The [C8 browser cases](scripts/test-token-browser.js) cover owner controls, pass and correction, persisted results and Promotion resolution undo.

## C9 — Gym winner rewards

Owner approved [C9 winner timing and eligibility](RULEBOOK.md#c9-gym-winner-rewards). Both are recurring Crystal Perks. Check ownership at confirmation, including shared winners. Resolve after required payout procedures and before Victory Road.

- [x] **[Champion’s Tribute](RULEBOOK.md#champions-tribute).** Confirm the exact brought Pokémon remains on the same rival’s Active Roster. Validate a permanent Move and eligible owned recipient before release. Check protection, recovery and legal Move Injection.
- [x] **[Shadow Realm](RULEBOOK.md#shadow-realm).** Optional Ban then optional Unban on distinct species. Respect the selected Ban target’s Substitute, species-wide scope, six-Gym re-Ban protection and independent Restrict status.

[Winner reward tests](scripts/test-perk-winner.js) cover shared first place, stale targets, protection, release recovery, delayed returns, passing, retries and ordered correction. The [signed-in browser case](scripts/test-token-browser.js) exercises payout, teaching, both league-wide decisions and reloads. The linked donor test covers the same exact roster link as [Call Of The Goated](scripts/test-perk-goated.js).

## C10 — Economy and transactions

**Connected and tested.** Both Perks recur each Gym. [Black Market tests](scripts/test-perk-black-market.js) and [Shop browser cases](scripts/test-action-locations-browser.js) cover the two independent unit selectors, automatic ties, caps, credit, Department Store, Market Watcher and undo. [Heist tests](scripts/test-perk-heist.js) and the [signed-in payout case](scripts/test-token-browser.js) cover partial balances, multiple owners, defenses, Iron Barbs, Field Research timing, reload and ordered correction.

- **[Black Market](RULEBOOK.md#black-market) · Crystal.** Apply an uncapped 50% discount to one eligible unit across Shopping, Department Store or Market Watcher. Compare actual savings under the [purchase rules](RULEBOOK.md#purchase-discounts). Check ties, quantity edits, failed checkout, remaining discount caps and payment restrictions.
- **[Heist](RULEBOOK.md#heist) · Gold.** Automatically steal up to $500 from each opposing Trainer after Battle Payout. Check each balance and protection independently. Verify actual proceeds, income modifiers, partial prevention, retries, reload and payout correction.

## C11 — Random results and rerolls

Owner approved [C11 shared result rules](RULEBOOK.md#c11-shared-result-rules). All 32 Track C rulings are approved. See the [implementation audit](PERK_BACKLOG_AUDIT.md) for outstanding work. Preserve existing Lucky Break integrations and source-specific exceptions.

- [x] **[Reroll](scripts/test-route-roll-commands.js) · Gold.** Three free uses per Gym under [ordinary post-roll rules](RULEBOOK.md#reroll-post-roll-timing--2026-11-18). Check independent inventory, confirmed costs, response windows, repeated use and source-specific units.
- [x] **[Champion’s Path](RULEBOOK.md#champions-path) · Gold.** [Private comparison tests](scripts/test-perk-champions-path.js) cover Festival pairs and chosen wheel costs. Generate two independent complete Victory Road alternatives with normal placement odds. Respect Road Scholar, duplicates and private choice. Spend wheel resources only on accepted results.
- [x] **[Lucky Break](RULEBOOK.md#lucky-break) · Silver.** [Reviewed sources](PERK_IMPLEMENTATION_PLAN.md#roll-coverage) connected. The beneficiary can compare one eligible pending result per Gym. Passing preserves the use. Respect exclusions, fixed inputs, batch size and existing choices.

Test one eligible Gate or reward replacement while preserving the other complete alternative. Verify no mixing, duplicate grants, rerolled cosmetic checks or reopened discarded choices. Check reload, retry, shared allowance and ordered correction.
