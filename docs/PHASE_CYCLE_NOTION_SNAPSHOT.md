> **Authority: SOURCE SNAPSHOT**
> Retrieved September 30, 2026 through the Notion connector. This records returned source text, not implementation completion or a resolution of conflicting local rules. The connector's source timestamps are retained below.

# Phase-cycle source excerpts

Historical note — October 1, 2026 (C3): Steven approved immediate Modifier ruleset activation by default, with player choices/setup in the designated opening setup window unless written rules require earlier resolution. Live Notion 2.2, 2.3 and 11.A now distinguish activation from setup; the older selection-procedure wording below is historical.

Historical note — October 1, 2026 (C2): Steven selected previous-Gym placement for Pre-Gym decisions, first through fifth, unless an effect explicitly specifies otherwise. Gym 1 retains established initial order. Live Notion 2.2, 2.3 and 2.9 now reflect this; the original Series Rank wording below is historical.

Historical note — October 1, 2026: Steven clarified C1 payout timing. Live Notion pages 2.2, 2.6 and 2.7 and the local timing rules now put payout-input effects before calculation/payment and remaining End-of-Battle effects after payment by default. The original excerpts below are preserved as retrieval history, not the current ruling; see [the phase-cycle map](../PHASE_CYCLE_MAP.md).

This is a focused lifecycle reference, not a complete class, perk, Event or Modifier catalog. See [the phase-cycle map](../PHASE_CYCLE_MAP.md) for interpretation and open decisions.

## 2.2 Gym Cycle Overview

Source: https://app.notion.com/p/3ceee8471dea8131a9edd3072cc3410a?pvs=204

Connector timestamp: 2026-09-20T13:13:48.851Z

# One Gym
A Gym is one complete Rival Saga gameplay cycle.
# Gym Transition Sequence
Gym transitions use the following canonical order.
## Gym Ends
1. **Resolve Pending Effects** — resolve effects specifically waiting for the outgoing Gym to end.
2. **Gym-End Effects** — resolve expiration, payout-adjacent, cooldown, duration, and other written Gym-end effects.
## Gym Begins
1. **Resolve Pending Effects** — resolve effects specifically waiting for the new Gym to begin.
2. **Gym-Start Effects** — resolve effects whose written timing is Gym Start.
3. **Roll Gym Modifiers** — run the natural **saturation-based Modifier loop** using the number of Modifiers already active for this Gym. Each successful add activates the selected Modifier for saturation and engine-facing purposes, increases the active count, and triggers another add check at the new saturation level. Continue until an add check fails. Other Modifier rolls belonging to this window resolve according to their source. Choices, targets, and other setup procedures resolve in the Modifier/Event resolution step below.
4. **Roll Gym Events** — evaluate the Event engine using the current game state, including any already-active Modifier rules that alter Event evaluation such as Event Forecast or Family Forecast.
5. **Resolve Modifier / Event Setup** — resolve rolled Modifier setup and all Gym-opening Events according to their written timing and the normal effect-resolution priority rules.
6. **Pre-Gym Decisions** — players resolve optional control-timing and other pre-Gym decisions in current **Series Rank Order, 1st through 5th**, unless an effect explicitly gives a different order.
7. **Action Phase begins.**
# Standard Play
1. **Action Phase** — trainers spend their available Actions on locations and other legal Action Phase options.
2. **Battle Phase** — trainers build and lock teams, sabotage resolves, teams are previewed, and Rival Battles are played.
3. **Battle Results** — battle records, differential, Gym Placement, Saga Points, Momentum, and other result-based outcomes are finalized.
4. **End-of-Battle resolution** — effects that specifically resolve at End of Battle Phase are completed before leaving the Battle Phase.
5. **Battle Payouts** — Rival Battle payouts, Gym Placement payout, Momentum payout, and other result-based cash payouts are paid.
6. **Post-Battle / post-payout resolution** — Events or effects with a required post-Battle or post-payout window resolve.
7. **Victory Road** — every trainer resolves their normal base Victory Road reward and any additional rolls. Victory Road is the dedicated bridge between Battle and Shop; it is not part of either phase.
8. **Shop Phase** — trainers may make the Gym's normal Shop purchases and resolve effects that explicitly use Shop timing. Money and rewards already earned during the Gym, including applicable Victory Road rewards, are available unless a specific effect says otherwise.
9. **Gym-End sequence** — after Shop Phase closes, resolve the outgoing Gym's pending Gym-End effects, expirations, cooldown/duration advancement, and other written cleanup before the next Gym begins.
Shop Phase is part of the outgoing Gym. Effects or Quests that expire at the **end of the Gym** remain active through Shop Phase unless their own text gives an earlier expiration.
# Modified Flow
Some effects can add options, bonuses, temporary privileges, or extra resolution windows. Those effects do not change the base flow unless they explicitly say they do.
# Gym Event Windows
Gym Events use dedicated resolution windows rather than behaving like passive Gym Modifiers.
- **Gym-opening Events** resolve during the pre-Gym resolution sequence above.
- **Post-Battle / post-payout Events** resolve after Battle Payout when their rules require the just-used Parties or current cash totals.
- More than one Event may trigger in the same Gym.
See **10. Gym Events** for the complete Event catalog, timing rules, and Pressure system.

## 2.3 Gym Opening

Source: https://app.notion.com/p/3e1ee8471dea816c8283f104d995a2f3?pvs=204

Connector timestamp: 2026-09-20T13:13:23.480Z

The Gym Opening prepares the game state before players receive their normal Action Phase freedom.
Resolve the opening in this order:
1. **Incoming pending effects** — resolve effects specifically waiting for this Gym to begin.
2. **Gym-Start effects** — resolve effects whose written timing is Gym Start.
3. **Gym Modifier generation** — run the normal saturation-based Modifier process. Generated Modifiers become active for this Gym according to their own timing.
4. **Gym Event evaluation** — evaluate the Event engine after the current Gym's Modifier state is established, including any active rules that alter Event evaluation.
5. **Opening setup and procedures** — resolve Modifier setup, Gym-opening Events, random targets, choices, facility additions, temporary rules, or other procedures created by the opening rolls.
6. **Pre-Gym decisions** — resolve optional control-timing or other pre-Gym decisions in current Series Rank Order, 1st through 5th, unless an effect specifies another order.
7. **Begin the Action Phase.**
Gym Modifiers are persistent rules layered onto normal play; Gym Events create dedicated procedures or resolution windows. Their complete rules and catalogs are maintained in the dedicated **Gym Modifiers** and **Gym Events** chapters.

## 2.6 Results, Payouts & Advancement

Source: https://app.notion.com/p/3ceee8471dea817abf7be87fc87bb1ca?pvs=204

Connector timestamp: 2026-09-20T13:21:14.622Z

# Gym Results
After all Rival Battles for a Gym are complete, each trainer receives a **Gym Placement** based on that Gym's competitive results, including wins, losses, and battle differential.
Gym Placement is the immediate competitive result of the Gym. It is also used by other systems that depend on individual-Gym performance.
# Saga Points
Each Gym awards **Saga Points**. Saga Points are Rival Saga's long-term competitive score and are the currency used to determine both Series Placement and Saga Placement.
Saga Points earned during the current 9-Gym Series contribute to:
- **Series Placement** — ranking by Saga Points earned during the current Series.
- **Saga Placement** — ranking by total Saga Points accumulated across the entire Saga.
At the end of a Series, Series Placement stops accumulating for that Series and the next Series begins its own 9-Gym standings. The earned Saga Points remain part of the trainer's cumulative Saga total.
# Advancement
Gym advancement can update:
- Gym Placement
- Saga Points
- Series Placement
- Saga Placement
- Money and battle payouts
- Placement-based rewards
- Momentum
- Temporary effect durations
- Cooldowns
- Gym-based progression
- Eligibility for later systems such as Victory Road
# Post-Results Flow
After Results & Advancement, resolve **End-of-Battle Phase effects**, then pay all applicable **Battle Payouts** and complete any required post-Battle / post-payout resolution. The Gym then enters the dedicated **Victory Road window**, followed by the **Shop Phase**, then End-of-Gym cleanup.
# End of Series
After Gym 9, final Series Placement determines the Series finish. The final Gym still receives its normal Shop Phase before the Series transition and Legacy procedure continues.
# End of Saga
After **Series 9, Gym 9 — the 81st Gym of the Saga** — final Saga Placement determines the winner of Rival Saga, subject to any applicable tiebreak rules.
# Central References
Exact economy values are maintained in **Chapter 3**. Victory Road rules are maintained in **Chapter 12**. Exact Saga Point awards and formal Series/Saga Placement tiebreak procedures are maintained in **3.8 Saga Points & Placement**. Perk Offer rules and Perk ownership are maintained in **Chapter 8 — Perks**.

## 2.7 Victory Road Window

Source: https://app.notion.com/p/3e1ee8471dea8175a23adfbf55c29b72?pvs=204

Connector timestamp: 2026-09-20T13:13:23.497Z

<callout icon="🏆" color="gray_bg">
	**Victory Road is not part of the Battle Phase or Shop Phase.** It is the post-battle reward window between them.
</callout>
# Entry Timing
Victory Road begins only after the competitive Battle Phase has fully resolved.
Before entering Victory Road:
1. Rival Battles are complete.
2. Battle Results and Gym Placement are finalized.
3. Effects that resolve at **End of Battle Phase** are resolved.
4. **Battle Payouts** and other result-based cash payouts are paid.
5. Any post-Battle or post-payout Event/effect that must resolve before Victory Road is completed in its written window.
Players therefore enter Victory Road with their Battle Phase finished and their earned payout money already available.
# Victory Road
Every trainer then resolves their normal base Victory Road reward and any additional Victory Road rolls they have earned, using the dedicated **Victory Road** chapter.
Victory Road rewards may create immediate benefits, permanent changes, future-duration effects, temporary privileges, or rules that begin in a later phase. Resolve each reward according to its own text.
# Exit Timing
After all required Victory Road resolution is complete, proceed to the **Shop Phase**.
Money or resources gained from Victory Road are available in the Shop Phase unless the reward itself says otherwise.

## 🛒 2.8 Shop Phase

Source: https://app.notion.com/p/3dfee8471dea8124843ef9846b81c2f7?pvs=204

Connector timestamp: 2026-09-20T13:21:53.990Z

# Shop Phase
The **Shop Phase** is the final normal player-spending window of the outgoing Gym. It begins **after the Victory Road window has fully resolved** and ends before End-of-Gym cleanup.
Shop Phase does **not** cost an Action.
# Available Resources
During Shop Phase, trainers may spend money on products currently available to them through Rival Saga's live shop systems, including applicable **TMs, Items, Tokens, Legacy Tickets,** and other products explicitly assigned to Shop timing.
Each product uses its current listed price, eligibility, unlock requirements, ownership rules, and purchase limits. A shop-specific rule controls when it is more restrictive than this general page.
# Money Available
Money and rewards already earned during the current Gym are available during that Gym's Shop Phase unless an effect explicitly withholds, redirects, or delays them. This includes normal Battle Payouts and any Victory Road rewards that produce spendable resources immediately.
# Quests & End-of-Gym Effects
Shop Phase is still part of the outgoing Gym.
A Bulletin Board Quest or other effect that expires at **End of Gym** remains active through Shop Phase unless its own text gives an earlier deadline. Eligible Shop purchases or spending may therefore satisfy a Quest before it expires.
# Department Store Relationship
The **Department Store** is an Action Phase location that offers selling and discounted/alternative shopping benefits. It does not replace the normal Shop Phase.
A trainer who does not visit the Department Store may still make normal Shop Phase purchases at their standard current prices.
# Closing Shop Phase
When Shop Phase closes, the Gym proceeds to its normal **Gym-End sequence**: pending End-of-Gym effects resolve, expiring effects are removed, cooldowns and durations advance, and the next Gym or Series transition begins.

## 2.10 Between Gyms

Source: https://app.notion.com/p/3ceee8471dea810dac38d1450bf761d6?pvs=204

Connector timestamp: 2026-09-21T19:51:11.210Z

# Between Gyms
The period between Gyms is a **state transition**, not a separate free-play phase. The outgoing Gym must finish its normal Shop and cleanup before the next Gym's opening effects begin.
# Outgoing Gym
After the Battle Phase, payouts, required post-Battle resolution, and Victory Road are complete:
1. Complete the outgoing Gym's **Shop Phase**.
2. Resolve effects specifically waiting for **End of Gym**.
3. Expire effects whose duration ends with that Gym.
4. Advance cooldowns and multi-Gym duration tracking under Chapter 7.
5. Finalize any remaining Gym-specific cleanup or state changes.
Quests and other effects that expire at **End of Gym** remain active through Shop Phase unless their own text gives an earlier deadline.
# Persistent State
The following normally remain between ordinary Gyms unless a rule changes them:
- Active roster ownership and individual Pokémon identity.
- Permanent customization and permanent Pokémon-specific buffs/debuffs.
- Money and inventory.
- Saga Points, Series standings, and Saga standings.
- Legacy Tickets and other persistent trainer resources.
- Multi-Gym effects whose duration has not yet expired.
# Temporary State
Effects written as **this Gym** or **until End of Gym** expire during outgoing-Gym cleanup. A temporary effect does not become permanent merely because it changed a Pokémon's usable configuration for that Gym.
# Incoming Gym
After outgoing cleanup is complete, the next Gym begins with its own pending Gym-start effects, Modifier/Event setup, Pre-Gym Decisions, and Action Phase under **2.2 Gym Cycle Overview**.
# Series Boundary
After Gym 9, use the expanded **Chapter 13 — Legacy & Series Transition** procedure instead of treating the transition as an ordinary between-Gym cleanup. Badges reset and other Series-specific state is handled there.

## 2.9 Timing & Effect Windows

Source: https://app.notion.com/p/3ceee8471dea81ed9dd1e0cfa007034b?pvs=204

Connector timestamp: 2026-09-20T13:13:36.509Z

# Timing Windows
Rival Saga effects are resolved according to the phase or timing window written on the effect. Categories and timing are separate concepts: for example, a Control Token can still be reactive if its gameplay requires reaction timing.
# Declared Effects
When an effect is reactive to another effect being declared, the reaction must occur before the original effect finishes resolving unless the specific rule says otherwise.
# Shared-Window Resolution Priority
When multiple effects enter the same resolution window and their order can materially change the result, use these priority brackets unless a specific effect explicitly overrides them:
1. **Information / Reveal** — effects that reveal, inspect, identify, or otherwise expose existing state resolve first.
2. **Removal / Cleanup / Prevention** — effects that remove existing state or establish a prohibition on creating new state resolve next. An active prevention remains in force against later effects in the same window.
3. **Permanent State Transformation** — rerolls, replacements, conversions, or other effects that change persistent game state resolve next.
4. **Additions / Grants / Temporary Overlays** — effects that add new resources, residents, temporary access, buffs, or overlays resolve after permanent transformations.
5. **Player-Ordered Decisions** — optional Pre-Gym Decisions resolve after shared system setup in current Series Rank Order from 1st through 5th unless another rule gives a different order.
If multiple effects occupy the same bracket and no rule establishes an order, resolve them in randomized order. Once an earlier effect changes eligibility or target availability, later effects use the updated state.
## Example: Reveal Before Replacement
If **Route Survey** and **Migration Shift** resolve in the same Gym-start window, Route Survey's information reveal resolves first. Migration Shift then rerolls only residents still eligible under its written rules; residents already protected from replacement by being revealed remain untouched.
# Suppression and Prevention
An effect that says a game state **cannot be created, initiated, or used** takes priority over a later effect that would create, initiate, or use that state. The later effect is not automatically incompatible; only the prohibited part fails or remains suppressed.
This is why effects such as **Ceasefire** or **Roster Amnesty** can coexist with a Modifier that would normally create a Restrict: the prevention effect wins and no new Restrict is created.
# Conflicts
Use a hard incompatibility only when two effects cannot produce a coherent legal game state even after normal prevention, suppression, eligibility, and priority rules are applied. Strange, redundant, or partially suppressed combinations are allowed.
When a conflict remains unclear, use **Chapter 7 — Tokens, Curses & Effects** and **Chapter 10 — Referee, Rulings & Edge Cases**.

## 🎓 9. Trainer Classes

Source: https://app.notion.com/p/3d6ee8471dea8114b965d13d8e668f89?pvs=204

Connector timestamp: 2026-09-21T19:51:43.775Z

<callout icon="🎓" color="gray_bg">
	**Official Trainer Class chapter.** Rival Saga currently has **38 completed Trainer Classes**, each maintained as a native child page below. These pages are the player-facing Class catalog for the current rulebook.
</callout>
<callout icon="🔒" color="green_bg">
	**CORE CLASS RULES LOCKED — Class ownership/uniqueness, initial assignment, Gym 1/Gym 5 free rerolls, Reroll Token access, 9-Gym lifetime, Class Age timing, on-obtain sequencing, copied-Class handling, persistence defaults, simultaneous Class changes, and Rebrand resolution are finalized for the current ruleset.** Individual Class ability pages remain separately auditable and are not automatically locked by this callout.
</callout>
The **Rival Saga Trainer Class Compendium — V2 Updated — 2026-08-18** remains a source/provenance and detailed implementation reference where a Class page explicitly points to an Exact / Detailed Rule or Website Handling note that has not yet been migrated natively. Current rulebook terminology and later locked rulings always override older source labels or superseded systems.
Historical source text may therefore mention retired names or mechanics. Those references do not restore old systems; use the current equivalents and shared compatibility rules in this chapter.
# Class Lifecycle
## Class Eligibility & Uniqueness
Trainer Classes are **globally unique while owned**. Two players cannot own the same Trainer Class at the same time.
Whenever a player rolls or rerolls a Class, the result must be an **eligible Class they do not already own**. A Class reroll can never return the same Class that player is replacing, even if that old Class would otherwise become unowned during the change.
Classes currently owned by other players are not eligible results during an ordinary individual Class roll.
### Simultaneous Class Changes
When an effect such as **Class Shuffle** changes multiple players' Classes simultaneously, temporarily release the participating players' current Classes from the occupied pool for that resolution.
Each participant must still finish with a **different Class from the one they personally had before the shuffle**, and all finalized Class results must remain globally unique. A player may therefore receive a Class that another participating player owned immediately before the shuffle, provided no duplicate ownership exists in the final state.
## Initial Class Assignment
Before **Series 1, Gym 1** begins, every player receives a randomly rolled eligible Trainer Class.
After the initial roll, each player has their normal **free Gym 1 Class reroll option**. A player may keep the Class they rolled or use that free reroll to generate a different eligible Class.
## Free Class Rerolls
Every player receives **1 free Class reroll option at the beginning of Gym 1 and Gym 5**.
These rerolls occur in the pre-Gym Class window before that Gym begins normal play. A free Class reroll is optional. If used, the newly rolled eligible Class permanently replaces the player's previous Class and becomes their actual Trainer Class.
## Reroll Tokens & Class Wheels
**Reroll Tokens may be used on normal Class rolls and rerolls**, including initial Class assignment, the free Gym 1 / Gym 5 rerolls, and the forced reroll caused by Class lifetime expiration, unless a specific source explicitly prevents rerolls.
The player who controls the Class roll is the player who may spend Reroll Tokens on it. Rebrand is the important exception to ordinary self-rolls: the Rebrand user controls the target's Class wheel and therefore controls reroll-token use for that resolution.
Every rerolled result must still obey Class eligibility and global uniqueness.
## Class Lifetime
A Trainer Class receives a full **9 counted Gyms** of lifetime.
When a Class is first obtained, its **Class Age is 0**. Class Age advances only when a new Gym begins while that player already holds the Class.
- A Class obtained **before a Gym begins**, including through the normal Gym 1 / Gym 5 pre-Gym Class window, counts that upcoming Gym as **Gym 1** of its lifetime.
- A Class obtained **during an active Gym** remains at Class Age 0 for the rest of that Gym. Its first counted Gym is the next Gym that begins.
- After the Class has completed its **9th counted Gym**, it expires before the next Gym begins and is forcibly rerolled into a different eligible Class.
The replacement Class starts a fresh lifetime. This means a trainer who keeps the same Class for its full natural lifespan can, for example, use one Class for all 9 Gyms of a Series and receive the forced replacement before the next Series begins.
Obtaining a different Class through any permanent Class-change effect also creates a new Class instance with its own fresh 9-Gym lifetime unless that effect explicitly says otherwise.
## Obtaining a Class & On-Obtain Effects
When a player obtains a Trainer Class, resolve the Class change first. The new Class becomes that player's actual Trainer Class before any ability that says **"when you obtain this Class"** resolves.
Use this order:
1. **Obtain the Class** — finalize the Class result and replace the previous Class.
2. **Update Class state** — the new Class is now the player's actual Class and begins at Class Age 0.
3. **Resolve on-obtain effects** — resolve any ability triggered by obtaining that Class.
4. **Continue normal play** — after all required on-obtain resolution is complete.
This same ordering applies whether the Class came from the initial assignment, a free reroll, the 9-Gym forced reroll, Rebrand, Promotion, Class Shuffle, or another explicit permanent Class-change effect.
## Copying a Class Is Not Obtaining It
Temporarily copying, borrowing, suppressing, or gaining access to another Trainer Class's ability **does not count as obtaining that Trainer Class** unless the effect explicitly says that actual Class ownership changes.
A copied Class ability therefore:
- Does not trigger **"when you obtain this Class"** effects.
- Does not start or replace a Class lifetime.
- Does not make the copying player the owner of that Class.
- Does not violate global Class uniqueness merely because another player currently owns the copied Class.
The player's actual owned Trainer Class remains unchanged.
## Class-Dependent vs. Permanent Effects
Losing a Trainer Class removes effects whose continued existence depends on still owning that Class, unless the effect explicitly says otherwise.
By default:
- **Class-dependent effects** disappear when the player loses the Class. This includes temporary bonuses, permissions, stored privileges, or Pokémon modifications whose text or function requires the Class to remain owned.
- **Permanent Pokémon development** already granted by the Class remains attached to that Pokémon after the Class is lost, unless the effect explicitly gives it a shorter duration.
**Blackbelt** is the canonical distinction: a priority move permanently taught through **Priority Training** remains part of that Pokémon's permanent identity, while **Limit Break Training's +252 EV Cap** lasts only until the trainer loses Blackbelt.
When an individual Class ability explicitly defines its own persistence, that specific wording overrides this default.
## Rebrand Procedure
**Rebrand** is a Control-timing Class-change effect.
When Rebrand resolves:
1. Choose the legal target specified by the Rebrand source.
2. **Freeze the current game state.** Normal play does not continue while the Class wheel is resolving.
3. Generate the target player's new Class using the eligible **Class wheel**.
4. The **player who used Rebrand** controls this wheel resolution and is the player allowed to spend legal **Reroll Tokens** on the Class result. The targeted player does not gain reroll authority merely because their Class is being changed.
5. Once the Class result is finalized, the target immediately obtains that Class using the normal Class-change and on-obtain sequence above.
6. After all required Class and on-obtain resolution is complete, **resume the frozen game state**.
A Class ability cannot be activated merely in response to Rebrand to escape or invalidate the pending Class change unless an effect explicitly has legal reaction timing that says otherwise.
#

## 10. Gym Events

Source: https://app.notion.com/p/3dcee8471dea81bfb5c3ef142cc67f2e?pvs=204

Connector timestamp: 2026-09-22T03:26:29.657Z

<callout icon="🔒" color="green_bg">
	**IMPLEMENTATION LOCKED — The Gym Event catalog, timing windows, Event families, Pressure engine, pacing corrections, and implementation values are finalized for the current ruleset.** Future changes require an explicit rules revision rather than implementation-time interpretation.
</callout>
<callout icon="🎲" color="purple_bg">
	**Gym Events** are dedicated league-wide occurrences that create a special resolution window. Unlike Gym Modifiers, an Event interrupts normal flow or creates a procedure that the table must actively resolve.
</callout>
# Event vs. Gym Modifier
Use the following test:
- If the effect can simply appear on the Gym screen and normal play continues under it, it is a **Gym Modifier**.
- If the game pauses or creates a dedicated resolution procedure for the table, it is a **Gym Event**.
Event classification describes **how the effect resolves**, not how powerful it is or how long its consequences last.
# Event Timing
Events do not all resolve at the same point in the Gym.
## Gym-Opening / Immediate Events
Ban List, Clear Smog, Pandaemonium, Great Reset, Rival Contest, City Development, Draft Night, Promotion, Perk Shuffle, Class Shuffle, Final Cut, and Roster Roulette normally resolve during the Gym-opening Event window when triggered.
## Post-Battle / Post-Payout Events
- **The Purge** resolves after the Battle Phase and Battle Payout because it acts on the Party that was just used.
- **Pokémon Auction** resolves after Battle Payout so all players have their current cash available for bidding.
## Special Timing
- **Victory Road Choice** is rolled and announced through the normal Event engine, but its reward procedure is deferred until the **post-Battle Victory Road window**, after Gym Placement is known. It resolves when each player's normal base Victory Road reward would resolve.
More than one Event may trigger in the same Gym. Events are not capped at one per Gym.
# Multiple Events
When multiple Events trigger, each resolves in the timing window appropriate to that Event. Events from the same family naturally reduce the chance of further related Events through the Event Pressure system, but additional Events can still occur when their Pressure remains high enough.

## 🎛️ 11. Gym Modifiers

Source: https://app.notion.com/p/3dcee8471dea8199a86efedb47f06a53?pvs=204

Connector timestamp: 2026-09-23T15:21:16.192Z

<callout icon="🔒" color="green_bg">
	**Website Implementation Baseline:** The current Gym Modifier catalog, compatibility rules, timing rules, rarity weights, saturation values, and listed numeric effects are locked for implementation. These rules are intentionally fresh and may be revised later when real Rival Saga play data exposes a balance or usability issue; until such a revision is explicitly approved, the website should treat the values below as authoritative rather than provisional.
</callout>
<callout icon="🎛️" color="blue_bg">
	**Gym Modifiers** are global rules or state changes layered over normal play. They do not create a dedicated league-wide resolution procedure the way Gym Events do. Multiple Modifiers may coexist when their rules are compatible.
</callout>
# Implementation-Locked System Rules
- The Modifier library is intentionally expandable. There is **no design cap** on how many Modifiers may exist as long as each has a clean, useful design.
- Natural Gym Modifiers use frequency weighting rather than equal odds.
- Gym Modifiers use a **saturation-based rolling loop** rather than a single yes/no roll. At Gym Start, begin from the Gym's current **Modifier Load**, including persistent carryover Modifiers. Roll to add another natural Modifier using the approved saturation table below. On a successful add, select one eligible Modifier from the weighted catalog, add that top-level Modifier to the Gym, increase Modifier Load by 1, and immediately roll again using the new load. Stop when an add check fails.
- **Implementation-locked saturation baseline:** 0 active → 80% add / 1 active → 80% / 2 active → 70% / 3 active → 45% / 4 active → 25% / 5 active → 10% / 6+ active → 2%. These are the values the website should implement. Future live testing may justify an explicit balance revision, but implementation should not treat them as placeholders.
- With 0 active Modifiers, the approved table creates a **20% clean-Gym chance** and approximately **2.15 newly rolled Modifiers per clean-start Gym on average**. The chance of additional Modifiers still falls sharply as the Gym becomes more saturated, allowing frequent 2–4 Modifier Gyms and occasional extreme multi-Modifier Gyms without using a hard cap.
- Each successful natural addition uses one unified weighted pool rather than rolling a rarity bucket first. Approved baseline weights are **Common 10 / Uncommon 6 / Rare 3 / Very Rare 1** per eligible concept. This keeps the rarity of an individual Modifier meaningful as the catalog expands toward 100–150+ concepts.
- **Natural Modifiers may repeat across Gyms within the same Series.** There is no Series-level repeat protection. With a large catalog, repeated concepts are accepted as true RNG rather than filtered out.
- During a single Gym's saturation loop, a Modifier that is already active is normally removed from the eligible natural-selection pool unless that Modifier explicitly supports multiple simultaneous instances or stacking. This prevents a successful add from producing a redundant no-op while preserving true repeats across different Gyms.
- **Frequency never creates a Gym-number eligibility restriction.** Common, Uncommon, Rare, and Very Rare describe only weighted selection frequency. Each Modifier's own **Eligibility** line determines when it may appear.
- Forced Modifier sources do not consume the natural Modifier roll unless their source explicitly says so. They obey true eligibility and compatibility rules unless the source explicitly overrides them.
- Default duration is the current Gym unless written otherwise.
- A battle-structure or teambuilding Modifier is ineligible if, after all active rules are applied, any player cannot construct the legal **Team Lock Pool, Battle Party, and Battle Lineup** required by that Gym's current format. The validator must use the sizes required by the active rules rather than assuming a fixed Party of 6.
- **No-op eligibility rule:** whenever a source randomly selects a Modifier from an eligible pool, a candidate is ineligible if every part of that candidate would be fully redundant, suppressed, or incapable of affecting the Gym given the state already active at the moment of selection. This applies to natural selection and to forced/nested random Modifier selection unless that source explicitly overrides normal eligibility. A later suppressor may still be selected when it would meaningfully shut down an earlier effect; the rule prevents wasted additions, not legitimate reversals.
- Compatibility exclusions exist only when effects genuinely contradict one another. Strange but functional combinations are allowed.
- **Parameterized legality rule:** if a Modifier is legal in concept but a randomly generated parameter or target could make it illegal or impossible under the current state, generate only from the currently legal parameter/target set and reroll invalid results. If **no legal parameter set exists**, that Modifier is ineligible. This applies to rolled types, facilities, Routes, Gates, marked Pokémon, and similar random setup values.
- Modifier frequency describes **how often it should appear**, not a strict power rating.

## ✨ 8. Perks

Source: https://app.notion.com/p/3e1ee8471dea8103893ee8eaeeef1f45?pvs=204

Connector timestamp: 2026-09-22T21:32:08.324Z

<callout icon="✨" color="gray_bg">
	**Perks are a persistent trainer-progression system.** Saga Points and certain other effects generate Perk Offers; the Perk chapter defines how offers, ownership, tier slots, replacement, uniqueness, and special Perk sources work.
</callout>
# Perk Offers
For every **8 Saga Points** accumulated, a trainer earns **1 normal Perk Offer**, unless another rule explicitly changes that trainer's threshold.
A normal Perk Offer generates **3 distinct eligible Perk choices**. Each choice independently rolls its tier:
- **Silver:** 67%
- **Gold:** 28%
- **Crystal:** 5%
Choose **1** offered Perk or decline the offer.
# Perk Slots
A trainer may normally hold:
- **3 Silver Perks**
- **2 Gold Perks**
- **1 Crystal Perk**
If the chosen Perk's tier is already full, gaining it requires replacing **1 owned Perk of that same tier**. If the trainer does not want to replace one, they may decline the new Perk instead.
The replaced Perk immediately returns to normal eligibility.
# Eligibility & Global Uniqueness
Perks are **globally unique while owned** unless a specific effect says otherwise.
Normal offers exclude:
- Perks already owned by any player.
- Duplicate copies within the same offer.
- Perks that are otherwise currently unavailable or ineligible.
If a Perk becomes owned while the same Perk is sitting in another unresolved offer, that stale choice must be refreshed into a legal eligible choice before that offer resolves.
# Crystal Safety
After the **first Crystal Perk appears in a normal Perk Offer**, every other player receives **1 guaranteed Crystal choice in their next normal Perk Offer**.
That guaranteed Crystal replaces one of the three normal choices. The other two choices roll their tiers normally.
Crystal Safety guarantees a Crystal **choice**, not automatic ownership; the player may still decline it or may need to replace their current Crystal Perk if their Crystal slot is full.
# Consumable Perks
Some Perks are consumable and have a limited number of uses defined by their own text.
A consumable Perk occupies its normal tier slot while it remains owned. Each legal activation reduces its remaining uses. When the Perk is fully consumed and removed, it returns to the eligible Perk pool unless its own rule says otherwise.
# Other Perk Sources
Victory Road, Game Corner, Events, Trainer Classes, and other explicit effects may grant, reroll, copy, replace, or temporarily provide Perks.
When an effect says to generate a **normal Perk Offer**, use this chapter's normal offer, eligibility, uniqueness, slot, and Crystal Safety rules unless that effect explicitly overrides one of them.
<callout icon="✅" color="green_bg">
	**Compatibility audit complete.** The old spreadsheet catalog has been cleaned against the current Rival Saga systems. Entries explicitly removed below are retired. Entries explicitly reworked below use the replacement text here. All other spreadsheet Perks advance to the balance/tier audit with their existing effect concept intact. **This audit does not lock final tier placement, prices, payout values, or power balance.**
</callout>

## 🧬 13. Legacy & Series Transition

Source: https://app.notion.com/p/3ceee8471dea815e85cfc43b5d988dd2?pvs=204

Connector timestamp: 2026-09-21T19:50:51.588Z

# Series Transition Procedure
After **Gym 9** of a Series, complete the outgoing Gym normally before the next Series begins.
1. **Finalize the Series** — resolve Gym 9 Results, any applicable Series/Saga Placement tiebreaks, and the End-of-Series Saga Point payout.
2. **Complete the final Shop Phase** — the outgoing Series keeps its normal end-of-Gym Shop window, including any purchases whose prices or counters are still tied to that Series.
3. **Choose End-of-Series Carryover** — each trainer may select up to **3 Pokémon** from the outgoing roster to preserve through Legacy under **13.1**.
4. **Clear temporary state** — temporary Gym/Series effects, temporary restrictions, and cooldown state that do not persist through Legacy expire under **13.10**. Trainer **Badges reset after Gym 9**.
5. **Prepare the new Battle Box** — apply the Battle Box capacity for the incoming Series, including the normal **+3 capacity per Series** growth.
6. **Series Start Shuffle** — fill the Battle Box through the full random shuffle from the trainer's eligible Legacy pool under **13.4**.
7. **Begin the next Series** — the new Series then uses its own standings, region/configuration, and normal Gym-opening flow.
If there is no next Series because the Saga has ended, steps that exist only to prepare another Series are skipped.
