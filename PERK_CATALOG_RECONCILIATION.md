> **Authority: MIGRATION PLAN / IMPLEMENTATION STATUS**

# Perk catalog reconciliation

This first inventory covers the explicitly tiered expansion lists and Survivor Tier Lock in [Chapter 8](https://app.notion.com/p/3e1ee8471dea8103893ee8eaeeef1f45). Runtime matches use normalized names from the December 1 baseline. A matching name still requires effect, uses and save-identity review. The compatibility and low-end cleanup mappings appear below. A catalog match alone does not establish that an activation is playable.

| Perk | Chapter 8 tier | Runtime ID and tier at baseline |
| --- | --- | --- |
| Quest Log | Silver | `quest-log` (Silver) |
| Training Account | Silver | `training-account`; acquired and exercised in a connected Frontier visit. |
| House Player | Silver | `house-player` (Silver) |
| Clearance Hunter | Silver | `clearance-hunter` (Silver) |
| Grave Picker | Silver | `grave-picker`. Four options per Graveyard Rite. |
| Full Service | Silver | `full-service`. One free Curse treatment and one free Restrict treatment per Center visit. |
| Rental Scout | Silver | `rental-scout`. Personal current-tier option captured at Gym Start and delivered to its controlling seat. |
| Sixth Man | Silver | `sixth-man`. Two temporary Levels in Battle Party Slot 6. |
| Market Watcher | Silver | `market-watcher`. One eligible rival purchase can receive the $500 discount each Shop Phase. The Shop charges the price after the largest available discount. The owner chooses once at Shop close before Gym-End cleanup. |
| Rules Lawyer | Silver | `rules-lawyer`. Available in Silver offers. Exempt one party member from one of 19 individual Gym Modifier restrictions. Collective requirements stay in force. |
| Scout Network | Gold | `scout-network`. Inspect two revealed Pokémon per opponent with a Ranger Base Battle Report. |
| Reserve Captain | Gold | `reserve-captain`. Two registered Reserve swaps, before different Rival Battles. |
| Ace Slot | Gold | `ace-slot`. One fewer required Badge in Battle Party Slot 1. |
| Undertaker | Gold | `undertaker`. One Rite per $5,000 of Destroy Value. |
| Field Specialist | Gold | `field-specialist`. Choose a field and an exact party member during Team Building. The matching Ability is available for that Gym. |
| Road Scholar | Gold | `road-scholar`. [Choose a Gate and resolve one of two results](scripts/test-perk-road-scholar.js) on a matching spin. Bonus spins resolve normally. |
| Franchise Owner | Gold | `franchise-owner`. [Pays $500 per Action spent by a rival](scripts/test-perk-franchise-owner.js). Routes covers numbered Routes only. Legacy Access pays $0. |
| A Bigger Blacker Market | Gold | P5. The retired paid multi-Unban retains `a-bigger-blacker-market`, including name-only ownership. Old pending offers refresh. Connected acquisition grants the one-use redesign as `a-bigger-blacker-market-unban`. Its owner chooses eligible species in Team Building and keeps one at Gym End. |
| VIP Card | Crystal | `vip-card`. [The chosen facility grants its City upgrade on visits that spend Actions](scripts/test-perk-vip-card.js). |
| Shop Regular | Silver | `shop-regular`. Once per Gym the owner can discount one selected unit at the Department Store, during ordinary Shop settlement or on a Market Watcher copy. |
| Insurance Fraud | Silver | Silver is locked. The [original Perks sheet, E42](https://docs.google.com/spreadsheets/d/1QmDmkw2gLB9k-Q3BAsJsn0HjJCc_ML66HSZBAfeR0c8/edit#gid=1236909720&range=E42) grants $3,000 once per Gym when another player uses a Negative Effect on the owner. Negation leaves the allowance available. The effect must apply. Owner P5. Recurring. |
| Lucky Break | Silver | `lucky-break` (Gold at baseline, corrected to Silver) Owner P5. Recurring. |
| Dark Magician | Silver | `dark-magician` (Gold at baseline, corrected to Silver) Owner P5. Recurring. |
| Backup Save | Silver | `backup-save` (Gold at baseline, corrected to Silver) Owner P5. Recurring. |
| Cool Move | Silver | `cool-move` (Gold at baseline, corrected to Silver) Owner P5. 2 uses. |
| Cool Ability | Silver | `cool-ability` (Gold at baseline, corrected to Silver) Owner P5. 2 uses. |
| STABMons | Silver | `stabmons` (Gold at baseline, corrected to Silver) Owner P5. 1 use. |
| Budget Build | Silver | `budget-build`. Gym Results awards $3,000 when all locked species fit the personal Natural Tier cap. Owner P4. Recurring. |
| Matching Outfits | Silver | `matching-outfits`. Gym Results awards $2,000 for three matching held Items. Owner P4. Recurring. |
| Homegrown | Silver | `homegrown` (Silver). At Gym payment, three or more returning party members each gain one Level. A Pokémon loses its Homegrown Levels when omitted. |
| Fan Favorite | Silver | `fan-favorite`. $1,500 once per Gym for a current owner of a top-five Saga KO leader. Owner P4. Recurring. |
| The Move Deleter | Silver | `the-move-deleter` (Silver) Owner P5. Recurring. |
| Tax Collector | Silver | `tax-collector` (Silver) Owner P5. Recurring. |
| Vulture | Silver | `vulture` (Silver) Owner P5. Recurring. |
| Fresh Rotation | Silver | `fresh-rotation`. P4. At least three newcomers earn $2,000. Owner P4. Recurring. |
| Stubborn | Silver | `stubborn`. P4. The same six earn $2,500. Owner P4. Recurring. |
| Fair Play Bonus | Silver | `fair-play-bonus` (Silver) Owner P4. Recurring. |
| Middleman | Silver | `middleman` (Silver) Owner P4. Recurring. |
| Broke Boy Bonus | Silver | `broke-boy-bonus` (Silver) Owner P4. Recurring. |
| Last Place Luck | Silver | `last-place-luck`. One Momentum for fourth or fifth in post-Gym Series standings. Owner P4. Recurring. |
| Iron Wall | Silver | `iron-wall`. Gym payment awards +2 Levels to each registered party Pokémon with zero KOs in the current Gym. |
| Derek Magician | Silver | `derek-magician` (Silver) Owner P5. Recurring. |
| Token Freeze | Silver | `token-freeze` (Silver) Owner P5. Recurring. |
| Cursed Blessing | Silver | `cursed-blessing` (Silver) Owner P4. Recurring. |
| Old Friends | Silver | `old-friends` (Silver) Owner P2. Recurring. |
| Instant Fusion | Silver | `instant-fusion` (Silver) Owner P5. 1 use. |
| Graveyard Pass | Silver | `graveyard-pass`. Two uses. Each covers the Action cost of a Graveyard visit. Owner P2. 2 uses. |
| The Sell Mechanic | Silver | `the-sell-mechanic` (Silver) Owner P2. 1 use. |
| Frontier Pass | Silver | Retains `dragon-pass`, two uses on acquisition. Active Breeder Pass and R&D Trial ownership also exclude it from offers. Owner P2. 2 uses. |
| Ranger Pass | Silver | `ranger-pass`. Two uses. Each covers the Action cost of a Ranger Base visit. Owner P2. 2 uses. |
| Route Pass | Silver | Retains `grotto-pass` for saved offers and assignments. Two uses on new claims. Owner P3. 2 uses. |
| Team Medic | Silver | `team-medic`. Three uses. Each covers the Action cost of a Pokémon Center visit. Owner P2. 3 uses. |
| Max Guard | Crystal | `max-guard` (Gold at baseline). Recurring permanent Safeguard. [Owner split](RULEBOOK.md#max-guard-and-quick-guard). |
| Quick Guard | Crystal | `quick-guard` (promoted from Gold). Recurring once-per-Gym Immunity response. |
| Badge Bandit | Gold | `badge-bandit` (Gold). P5 connected owner choice, protection and ordinary Badge loss verified. Recurring. |
| Forced Retirement | Gold | `forced-retirement` (Gold) Owner P5. Recurring. |
| Family Business | Gold | `family-business` (Gold) Owner P3. Recurring. |
| Smog Stockpile | Gold | Retains `the-great-reset`, three uses on acquisition. Owner P5. 3 uses. |
| Birthright | Gold | `birthright` (Gold) Owner P5. 1 use. |
| Bluntmons | Gold | `bluntmons` (Gold) Owner P5. 1 use. |
| Terminator | Gold | `terminator` (Gold) Owner P5. 3 uses. |
| Secret Badge | Gold | `secret-badge`. Gold. Adds one to the effective Badge total while owned and unsuppressed. Owner P4. Recurring. |
| Limit Testing | Gold | `limit-testing` (Silver at baseline, corrected to Gold) Owner P4. Recurring. |
| Toxic Haze | Gold | `toxic-haze` (Silver at baseline, corrected to Gold) Owner P5. 1 use. |
| Promotion | Crystal | `promotion` (Gold at baseline, corrected to Crystal) Owner P5. 1 use. |
| Anti-Carry | Crystal | `anti-carry` (Silver at baseline, corrected to Crystal) Owner P5. Recurring. |
| Route Cartographer | Silver | `route-cartographer`. P3 Routes. After the free encounter from a paid exploration, privately reveal one random hidden resident on the same Route. |
| Adaptable | Silver | `adaptable`. At opening Modifier Load 3 or higher, choose one party member during Team Building for +2 temporary Levels this Gym. |
| Perk Broker | Gold | `perk-broker`. P1.2 Acquisition. One optional same-tier replacement per normal offer. |
| Lobbyist | Gold | `lobbyist`. Two additional points in normal Ban Point ballots. |
| Flex Slot | Gold | `flex-slot`. The exact Slot 5 member can register two legal sets and choose privately before each Rival Battle. |
| Career Counselor | Gold | `career-counselor`. [Private wheel choice](scripts/test-perk-career-counselor.js) and permanent Class Shuffle, plus [Identity Crisis and Double Major](scripts/test-temporary-career-counselor.js) for their original durations. |
| Déjà Vu | Silver | Restored in the Silver pool. Offers up to two legal unowned replacements on a free duplicate reroll. A rolled Infestation immediately settles the encounter loss. |
| Equipment Manager | Silver | `equipment-manager`. Two legal shared held Items for Slot 4. Choose the Item independently of the set. Complete-set inspections reveal both. |
| Trade School | Silver | `trade-school`. The recipient can grant +2 permanent Levels to one exact Pokémon in a voluntary trade. Passing preserves the Gym allowance. |
| Family Reunion | Gold | Returns the selected matching Legacy copy and opens the free replacement encounter. Each encounter has its own pre-roll Ball declaration. |
| Showboat | Silver | `showboat`. Once per Gym during Team Building, reveal and lock one Pokémon’s submitted set for +2 temporary Levels during the Battle Phase. Reveals and locks both sets when the Pokémon has two. |
| Tunnel Vision | Gold | Implemented through authoritative Action spend paths: third Action at one location grants one location-bound Action, once per Gym, subject to the global five-Action cap. Grant/cap-denial stored on the source Action; retry, reload, undo and production browser evidence in VICTORY_ROAD_CHAOS_STATUS.md. |

## Compatibility reworks and low-end cleanup

These 72 distinct entries map the earlier Chapter 8 sections to baseline runtime identities. Route Regular, Route Pass, Smog Stockpile and Frontier Pass have explicitly renamed predecessors. Frontier Pass also absorbs Breeder Pass and R&D Trial. Route Regular and Route Pass retain their Grotto IDs, Smog Stockpile retains The Great Reset ID, and Frontier Pass retains the Dragon Pass ID. Frontier visits accept the independent Breeder Pass and R&D Trial counters. The [checkpoint record](PERK_IMPLEMENTATION_PLAN.md) lists the acquisition, activation and undo evidence.

| Current Perk | Runtime identity | Chapter 8 section |
| --- | --- | --- |
| Lucky Break | `lucky-break` | P5. [Route comparisons](scripts/test-route-roll-commands.js) include single rolls and one Déjà Vu slot. [Find a Passage](scripts/test-class-sailor-island.js) and [Bug Net](scripts/test-bug-route.js) retain their Class pools. [Premium Selection](scripts/test-premium-route.js) compares one exact-tier offer. [Fly](scripts/test-birdkeeper-fly.js), [Double Grave](scripts/test-double-grave-wheel.js) and [Second Chance](scripts/test-protagonist-chance.js) compare one eligible result. [Dragon Calling](scripts/test-dragon-calling.js) locks on reveal. [Fighting Draw trades](scripts/test-class-fighting-draw-producers.js) resolve bonuses in sequence. [Fighting Draw precedes Flock Bonus](scripts/test-class-fighting-draw.js) in either Class order. [Release recovery](scripts/test-perk-vulture.js) and [Momentum](scripts/test-flock-bonus-momentum.js) keep the original acquisition fixed. [Parlay](scripts/test-gym-payment.js) and [Family Business](scripts/test-class-family-business.js) preserve the other Pokémon. [Candidate pairs](scripts/test-route-action-commands.js) cover Family Reunion and Explorer’s Luck. [Class wheels](scripts/test-perk-career-counselor.js) and [Road Scholar](scripts/test-perk-road-scholar.js) share the allowance with [Victory Road batches and Pokémon options](scripts/test-perk-lucky-batch.js), [Gate and reward spins](scripts/test-perk-lucky-spin.js) and [Momentum](scripts/test-momentum-wheel.js). [Screech](scripts/test-class-screech.js) hands only finalized results to the beneficiary. [Perk Offers](scripts/test-perk-lucky-offer.js) and [Perk Ascension](scripts/test-victory-road-perk-offers.js) preserve required tiers. [Battle Box retrievals](scripts/test-legacy-commands.js) and [Family Visit](scripts/test-route-action-commands.js) compare one offer. Informational reveals are ineligible. [Dark Sage](scripts/test-perk-dark-sage.js), [Bulletin](scripts/test-bulletin-commands.js) and [Graveyard](scripts/test-graveyard-commands.js) compare one result. [Open Forecast](scripts/test-open-forecast.js), [Class Items](scripts/test-perk-lucky-find.js) and [Dirty Trick](scripts/test-class-dirty-trick.js) use the same allowance. [Shards](scripts/test-perk-lucky-shards.js) compare one position after the full reveal. [Discovery](scripts/test-victory-road-discovery.js) and [Events](scripts/test-class-fighting-draw-market.js) resolve Class bonuses separately. Other sources remain open. |
| Beast In A Dream | `beast-in-a-dream` | P3. [Both pre-roll declarations](scripts/test-route-action-commands.js) share one use. [Paid Apex recovery](scripts/test-action-locations-browser.js) restores that use without creating a Token. |
| Mr. Beast | `mr-beast` | P3. Gym Start grants one Beast Ball below three. |
| Dreamer | `dreamer` | P3. Gym Start grants one Dream Ball below three. |
| Route Regular | `grotto-regular` | Route / Encounter |
| Encounter Pro | `encounter-pro` | P3. Choose at Route confirmation once per Gym. Passing keeps it available. The bonus belongs to the selected visit and shares its undo. |
| Route Pass | `grotto-pass` | Route / Encounter |
| Wildcard | `wildcard` | Team Building. Two temporary Badges apply to the owner's chosen Battle Party slot for the Gym. |
| Badge Master | `badge-master` | Gym settlement counts newly crossed three-win Series thresholds. |
| Comeback Kid | `comeback-kid` | Gym settlement grants one Badge and one Momentum for three or more losses. |
| Punching Up | `punching-up` | Gym payment compares effective Badges at Team Building entry. |
| Beatdown | `beatdown` | Choose a rival before the matchup in connected or offline play. Defeat the chosen lower-Badge rival for one Badge. |
| Secret Badge | `secret-badge` | Badges / Natural Tier |
| Badge Bandit | `badge-bandit` | Badges / Natural Tier |
| Limit Removal | `limit-removal` | Team Building. Waives the chosen slot's Natural Tier cap and normal Badge cost for the Gym. Independent legality rules still apply. |
| Limit Testing | `limit-testing` | P4. Waive the normal Badge cost on one owned over-cap Pokémon in standard Slot 1–6. Keep that position empty for the following Gyms equal to its tier excess. [Checklist](PERK_IMPLEMENTATION_PLAN.md) |
| Budget Build | `budget-build` | Badges / Natural Tier |
| Low Tier Menace | `low-tier-menace` | P4. Choose a registered Pokémon for temporary Levels equal to its locked form’s tier deficit below the trainer’s Natural Tier cap during Battle Phase. |
| Power Limiter | `power-limiter` | P4 fielded species above Gym cap, normal Restrict and owner correction verified |
| Coaching | `coaching` | Battle / Team Building |
| Reinforcements | `reinforcements` (Crystal) | P4. Free Reserve Registration each Gym, using the ordinary Reserve lineup rules. |
| Counter Team | `counter-team` | Battle / Team Building |
| Substitute Doll | `substitute-doll` | Battle / Team Building |
| Old Reliable | `old-reliable` | Battle / Team Building |
| Fresh Blood | `fresh-blood` | Battle / Team Building |
| Tera Specialist | `tera-specialist` | P4 named Tera permission and Team Lock verified |
| Mega Specialist | `mega-specialist` | P4 eligible Mega Stone permission and Team Lock verified |
| Z-Move Specialist | `z-move-specialist` | P4 eligible Z-Crystal permission and Team Lock verified |
| Gimmick Guy | `gimmick-guy` | Battle Mechanics / Gimmicks |
| Instant Fusion | `instant-fusion` | Battle Mechanics / Gimmicks |
| Roid Rage | `roid-rage` | Tokens / Curses / Protection |
| Blockade | `blockade` | P3. Gym Start grants one Embargo below three. |
| Foresight | `foresight` | P3. Gym Start grants one Foresight Curse below three. |
| Max Guard | `max-guard` | Tokens / Curses / Protection |
| Quick Guard | `quick-guard` | Tokens / Curses / Protection |
| The Move Deleter | `the-move-deleter` | Tokens / Curses / Protection |
| Toxic Haze | `toxic-haze` | Tokens / Curses / Protection |
| Voodoo | `voodoo` | Tokens / Curses / Protection |
| Derek Magician | `derek-magician` | Tokens / Curses / Protection |
| Invisibility Cloak | `invisibility-cloak` | P3. Gym Start grants one Smokescreen Token below three. |
| Arena Trap | `arena-trap` | P3. Gym Start grants one Arena Trap Token below three. |
| Reroll | `reroll` | Tokens / Curses / Protection |
| Overextension | `overextension` | Tokens / Curses / Protection |
| Smog Stockpile | `the-great-reset` | Tokens / Curses / Protection |
| Meta Maker | `meta-maker` | Mandatory Gym Start choice from different rival rosters. The species-wide Restricts apply during the next two Gyms. |
| Team Rocket | `team-rocket` | Connected post-payout Steal for a Gym winner, with ordinary responses and exact-instance transfer. |
| Backup Save | `backup-save` | Control / Ownership |
| Forced Retirement | `forced-retirement` | Control / Ownership |
| Vulture | `vulture` | Control / Ownership |
| Bill | `bill` | P2. One optional zero-Ticket Legacy Transfer per Gym. |
| Family Business | `family-business` | P3. Gym Start grants one Legacy Ticket below two. |
| Old Friends | `old-friends` | P2. One-Ticket Random Retrieval shows up to five eligible Battle Box Pokémon. |
| Fan Favorite | `fan-favorite` | Economy |
| Elite Sponsor | `elite-sponsor` | P3. Gym Start pays the base Rival Battle win amount once. |
| Income Perk | `income-perk` | P4. Double normal Rival Battle win and loss cash. |
| Cool Move | `cool-move` | Classes / Permanent Development |
| Cool Ability | `cool-ability` | Classes / Permanent Development |
| Champion's Path | `champion-s-path` | Classes / Permanent Development |
| Frontier Pass | `dragon-pass` | Classes / Permanent Development |
| Small Sponsor | `small-sponsor` | P4. Once per Gym, declare a Pokémon and upcoming rival, then earn $500 per KO in that battle up to $2,500. |
| Bench Warmer | `bench-warmer` | P4. At Battle Results, choose one benched Pokémon for +2 Levels or two for +1 each. |
| Close Game | `close-game` | Low-End Quality Cleanup. Gym Results pays $1,000 and one Momentum once for a 0–1 loss. |
| Underdog Story | `underdog-story` | Gym payment uses rank separation at Battle Phase entry. |
| Hype Sponsor | `hype-sponsor` | P4. A 6–0 Rival Battle win earns $2,000 once per Gym. |
| Weak Spot | `weak-spot` | P4. Chapter 8 sets Gold. Claim, Vending pool and historical slot accounting use Gold. The owner privately receives the submitted held Item and Ability for each revealed opposing Pokémon above the Gym’s Natural Tier cap. |
| Matching Outfits | `matching-outfits` | Low-End Quality Cleanup |
| Tax Collector | `tax-collector` | Low-End Quality Cleanup |
| Fair Play Bonus | `fair-play-bonus` | Low-End Quality Cleanup |
| Middleman | `middleman` | Low-End Quality Cleanup |
| Broke Boy Bonus | `broke-boy-bonus` | Low-End Quality Cleanup |
| The Sell Mechanic | `the-sell-mechanic` | Low-End Quality Cleanup |
| Pokerus | `pokerus` | P4. Each registered party member gains one Level at Gym payment. Consecutive appearances stack. An omitted Pokémon loses its Pokerus Levels. |
| Last Place Luck | `last-place-luck` | Low-End Quality Cleanup |

## Additional executable definitions

These live catalog rows fall outside the preceding two inventories. Tier and uses are recorded from the executable catalog. The assigned batch owns effect verification.

| Perk | Runtime ID | Runtime tier | Uses per grant | Batch |
| --- | --- | --- | --- | --- |
| Extra Action | `extra-action` | Crystal | Recurring | P2 |
| Threat Assessment | `threat-assessment` | Silver | Recurring | P4 |
| Master Class | `master-class` | Crystal | Recurring | P5 |
| Imposter | `imposter` | Silver | Recurring | P3 |
| Sneak Peek | `sneak-peek` | Crystal | Recurring | P5 |
| Shadow Realm | `shadow-realm` | Crystal | Recurring | P5 |
| Minor Inconvenience | `minor-inconvenience` | Silver | Recurring | P4 |
| Sticky Hold | `sticky-hold` | Gold | Recurring | P5 |
| Iron Barbs | `iron-barbs` | Gold | Recurring | P5 |
| Magician | `magician` | Crystal | Recurring | P5 |
| Heist | `heist` | Gold | Recurring | P5 |
| Type Sponsor | `type-sponsor` | Silver | Recurring | P4 |
| Herbalist | `herbalist` | Gold | Recurring | P5 |
| Specialist Bonus | `specialist-bonus` | Silver | Recurring | P4. Gym payment awards +1 Level per Pokémon whose locked form shares a type with at least three other party members. |
| Bench Boss | `bench-boss` | Gold | Recurring | P4 |
| Battle Pass | `battle-pass` | Gold | Recurring | P4 |
| Black Market | `black-market` | Crystal | Recurring | P2 |
| Grudge Match | `grudge-match` | Silver | Recurring | P4 |
| Spotlight Battle | `spotlight-battle` | Silver | Recurring | P4 |
| Final Gambit | `final-gambit` | Crystal | Recurring | P4 |
| Call Of The Goated | `call-of-the-goated` | Silver | Recurring | P5 |
| Champion's Tribute | `champion-s-tribute` | Crystal | Recurring | P5 |
| Downgrade | `downgrade` | Gold | Recurring | P5 |
| Move Maniac | `move-maniac` | Crystal | Recurring | P4 |
| Competitive Battler | `competitive-battler` | Crystal | Recurring | P4 |
| Pit Stop | `pit-stop` | Gold | Recurring | P4 |
| Emergency Exit | `emergency-exit` | Gold | Recurring | P5 |
| The Greater Reset | `the-greater-reset` | Crystal | 1 | P5 |
| Interest | `interest` | Silver | Recurring | P4 |
| Dark Sage | `dark-sage` | Gold | Recurring | [Connected Gym Start](PERK_TRACK_B.md#dark-sage) |
