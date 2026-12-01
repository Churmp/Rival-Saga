> **Authority: IMPORTED RULES REFERENCE**
> Retrieved via connected Notion for F2 on 2026-11-20. Source metadata reports its snapshot as 2026-10-01; this is not a claim of a later edit. Explicit user rulings override this snapshot.

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3dcee8471dea8199a86efedb47f06a53 as of 2026-10-01T06:42:19.921Z:
<page url="https://app.notion.com/p/3dcee8471dea8199a86efedb47f06a53" icon="🎛️">
<ancestor-path></ancestor-path>
<properties>
{"title":"11. Gym Modifiers"}
</properties>
<iconMetadata>{"type":"emoji","emoji":"🎛️"}</iconMetadata>
<content>
<callout icon="🔒" color="green_bg">
<b>Website Implementation Baseline:</b> The current Gym Modifier catalog, compatibility rules, timing rules, rarity weights, saturation values, and listed numeric effects are locked for implementation. These rules are intentionally fresh and may be revised later when real Rival Saga play data exposes a balance or usability issue; until such a revision is explicitly approved, the website should treat the values below as authoritative rather than provisional.
</callout>

<callout icon="🎛️" color="blue_bg">
<b>Gym Modifiers</b> are global rules or state changes layered over normal play. They do not create a dedicated league-wide resolution procedure the way Gym Events do. Multiple Modifiers may coexist when their rules are compatible.
</callout>

# Implementation-Locked System Rules

- The Modifier library is intentionally expandable. There is <b>no design cap</b> on how many Modifiers may exist as long as each has a clean, useful design.
- Natural Gym Modifiers use frequency weighting rather than equal odds.
- Gym Modifiers use a <b>saturation-based rolling loop</b> rather than a single yes/no roll. At Gym Start, begin from the Gym's current <b>Modifier Load</b>, including persistent carryover Modifiers. Roll to add another natural Modifier using the approved saturation table below. On a successful add, select one eligible Modifier from the weighted catalog, add that top-level Modifier to the Gym, increase Modifier Load by 1, and immediately roll again using the new load. Stop when an add check fails.
- <b>Implementation-locked saturation baseline:</b> 0 active → 80% add / 1 active → 80% / 2 active → 70% / 3 active → 45% / 4 active → 25% / 5 active → 10% / 6+ active → 2%. These are the values the website should implement. Future live testing may justify an explicit balance revision, but implementation should not treat them as placeholders.
- With 0 active Modifiers, the approved table creates a <b>20% clean-Gym chance</b> and approximately <b>2.15 newly rolled Modifiers per clean-start Gym on average</b>. The chance of additional Modifiers still falls sharply as the Gym becomes more saturated, allowing frequent 2–4 Modifier Gyms and occasional extreme multi-Modifier Gyms without using a hard cap.
- Each successful natural addition uses one unified weighted pool rather than rolling a rarity bucket first. Approved baseline weights are <b>Common 10 / Uncommon 6 / Rare 3 / Very Rare 1</b> per eligible concept. This keeps the rarity of an individual Modifier meaningful as the catalog expands toward 100–150+ concepts.
- <b>Natural Modifiers may repeat across Gyms within the same Series.</b> There is no Series-level repeat protection. With a large catalog, repeated concepts are accepted as true RNG rather than filtered out.
- During a single Gym's saturation loop, a Modifier that is already active is normally removed from the eligible natural-selection pool unless that Modifier explicitly supports multiple simultaneous instances or stacking. This prevents a successful add from producing a redundant no-op while preserving true repeats across different Gyms.
- <b>Frequency never creates a Gym-number eligibility restriction.</b> Common, Uncommon, Rare, and Very Rare describe only weighted selection frequency. Each Modifier's own <b>Eligibility</b> line determines when it may appear.
- Forced Modifier sources do not consume the natural Modifier roll unless their source explicitly says so. They obey true eligibility and compatibility rules unless the source explicitly overrides them.
- Default duration is the current Gym unless written otherwise.
- A battle-structure or teambuilding Modifier is ineligible if, after all active rules are applied, any player cannot construct the legal <b>Team Lock Pool, Battle Party, and Battle Lineup</b> required by that Gym's current format. The validator must use the sizes required by the active rules rather than assuming a fixed Party of 6.
- <b>No-op eligibility rule:</b> whenever a source randomly selects a Modifier from an eligible pool, a candidate is ineligible if every part of that candidate would be fully redundant, suppressed, or incapable of affecting the Gym given the state already active at the moment of selection. This applies to natural selection and to forced/nested random Modifier selection unless that source explicitly overrides normal eligibility. A later suppressor may still be selected when it would meaningfully shut down an earlier effect; the rule prevents wasted additions, not legitimate reversals.
- Compatibility exclusions exist only when effects genuinely contradict one another. Strange but functional combinations are allowed.
- <b>Parameterized legality rule:</b> if a Modifier is legal in concept but a randomly generated parameter or target could make it illegal or impossible under the current state, generate only from the currently legal parameter/target set and reroll invalid results. If <b>no legal parameter set exists</b>, that Modifier is ineligible. This applies to rolled types, facilities, Routes, Gates, marked Pokémon, and similar random setup values.
- Modifier frequency describes <b>how often it should appear</b>, not a strict power rating.

# Reviewed Battle, Teambuilding & Legality Modifiers

The following section is approved as part of the completed first Gym Modifier catalog.

## All-Out Offense

<p>
<b>Effect:</b> Every Party Pokémon must know at least 2 damaging moves.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Common

## Torment

<p>
<b>Effect:</b> A Pokémon cannot select the same move on consecutive turns.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Technical Battle

<p>
<b>Effect:</b> Damaging moves with listed Base Power above 90 are illegal.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Item Clause

<p>
<b>Effect:</b> No duplicate held items within a Party.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Ability Clause

<p>
<b>Effect:</b> No duplicate Abilities within a Party.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## No Setup

<p>
<b>Effect:</b> Moves whose primary effect directly raises the user's stats are illegal. Secondary boosts from damaging moves remain legal.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Tier Diversity

<p>
<b>Effect:</b> The Battle Party must contain Pokémon from at least <b>3 different Battle Tiers</b>.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Uncommon

## Restricted Division

<p>
<b>Effect:</b> No more than 2 Party Pokémon may exceed the current Natural Battle Tier through Badge access.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Uncommon

## Tier Showcase

<p>
<b>Effect:</b> At least 2 Party Pokémon must be exactly the current Natural Battle Tier.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Common

## Natural League

<p>
<b>Effect:</b> Every Party Pokémon must be at or below the current Natural Battle Tier. Above-tier Badge access is suppressed for the Gym.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

## Open Preparation

<b>Effect:</b> Open Preparation adds a special <b>Party Lock</b> checkpoint inside Team Building.

1. Team Building begins normally.
2. Each player secretly selects exactly 6 Pokémon and submits a <b>Party Lock</b>.
3. Party Lock fixes only the identities of those 6 Pokémon. Moves, Abilities, held items, forms, legal customization, leads, and other build details are <b>not</b> locked yet.
4. Once all five players have Party Locked, all 30 selected Pokémon are revealed simultaneously.
5. Team Building resumes. Players may continue customizing their six locked Pokémon using any legal options still available to them.
6. Players then submit the normal <b>Team Lock</b>, which locks the finished teams as usual.

<p>
<b>Modified sequence:</b> Team Building begins → Secret Party Lock → Party Reveal → Team Building continues → Team Lock → Sabotage → Team Preview → Rival Battles.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Rare

## Hidden Information

<p>
<b>Effect:</b> Normal Team Preview is skipped; opposing Parties remain hidden until battle begins.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Hidden-Information Timing Rule

Effects that normally resolve during Team Preview still receive their normal timing window if they do <b>not</b> require revealed information; their controller must choose targets <b>blind</b>.

If an effect explicitly requires information that Team Preview would have revealed in order to select or validate a target, that effect <b>misses timing</b> and cannot resolve in that window.

Hidden Information therefore removes information, not the timing window itself.

## Tera Festival

<p>
<b>Effect:</b> League-wide Terastallization access is opened for the Gym. Normal one-use battle limits still apply.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Tera Embargo

<p>
<b>Effect:</b> Terastallization cannot be used this Gym.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

## Weather License

<p>
<b>Effect:</b> Roll Rain, Sun, Sand, or Snow. Each player may temporarily assign the matching weather-setting Ability to one Pokémon for the Gym: <b>Drizzle, Drought, Sand Stream, or Snow Warning</b>. No other weather-related Abilities are included.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Terrain License

<p>
<b>Effect:</b> Roll Electric, Psychic, Grassy, or Misty Terrain. Each player may temporarily assign the matching Terrain-setting Ability to one Pokémon for the Gym: <b>Electric Surge, Psychic Surge, Grassy Surge, or Misty Surge</b>. No other Terrain-related Abilities are included.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Ability Draft

<p>
<b>Effect:</b> During Team Building, each player receives <b>5 random eligible temporary Abilities</b>, chooses 1, and may assign it to one Pokémon for the Gym.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Rare

## Move Draft

<p>
<b>Effect:</b> During Team Building, each player receives <b>5 random eligible temporary Moves</b>, chooses 1, and may assign it to one Pokémon for the Gym.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Type Tax

<p>
<b>Effect:</b> Roll 2 types. Each matching Party Pokémon incurs a \$500 Battle Payout deduction, maximum \$2,000.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Common

## Sponsored Types

<p>
<b>Effect:</b> Roll 2 types. Each matching Party Pokémon adds <b>\$500</b> to that player's Battle Payout. There is <b>no payout cap</b>.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Monotype Cup

<p>
<b>Effect:</b> Every Pokémon in each trainer's required <b>Battle Party</b> must share at least one common type. Under normal battle structure this means all 6; a format that legally changes Battle Party size changes the number that must satisfy Monotype Cup.  
</p>

<p>
<b>Duration:</b> 1 Gym when active  
</p>

<p>
<b>Eligibility:</b> Gym 4+  
</p>

<b>Frequency:</b> Rare

### Monotype Campaign

Monotype Cup remains in the normal Modifier pool even when the table cannot currently satisfy it.

- If Monotype Cup is rolled and every player can already build a legal monotype <b>Battle Party of the size currently required by active rules</b>, <b>Monotype Cup activates immediately</b> for that Gym. Under normal structure that size is 6.
- If it is rolled while the league is not yet eligible, the roll becomes a <b>visible Monotype Campaign</b> instead of being discarded or rerolled.
- The Monotype Campaign lasts for <b>up to 4 Gyms, including the Gym in which it begins</b>. It remains visibly active so players know the league is trying to build toward a Monotype Cup. Players may deliberately play into that goal or ignore it.
- The natural Modifier addition that creates the Campaign counts normally for that Gym. While the Campaign persists, it contributes <b>1 Modifier Load</b> when determining that Gym's saturation-based chance to add further natural Modifiers. It does not automatically consume or block future successful Modifier additions.
- When the Campaign begins, each player chooses a <b>Focus Type</b> currently represented by at least 2 Pokémon on their roster. If a player has no type represented by at least 2 roster Pokémon, that player may instead choose any type represented by at least 1 Pokémon they own. Focus Types guide acquisition support but do not force a player's eventual Monotype Cup type.
- While the Campaign is active, each <b>successful natural Modifier addition</b> uses a dedicated Campaign selection lane: <b>25%</b> of additions select from the currently eligible <b>Monotype Support</b> pool, while <b>75%</b> select from the normal eligible weighted Modifier pool excluding Monotype Support. If no Monotype Support Modifier is eligible, use the normal pool instead. Modifiers inside the Support pool still use their normal relative rarity weights. <b>25% is the implementation-locked Campaign Support value.</b> Future live testing may justify an explicit balance revision, but the website should implement 25% as the current rule. This fixed lane is used instead of a simple weight multiplier so Campaign support does not weaken automatically as the overall Modifier catalog expands.
- If Draft Night or Pokémon Auction occurs during the Campaign, its Pokémon pool is generated with a strong bias toward the five current Focus Types. Other acquisition systems may also use Focus Types when their written rules say so.
- At the start of each Campaign Gym, check whether every player can legally build a monotype <b>Battle Party of the size required by effects already active at Gym opening</b>. Under normal structure this is 6 Pokémon. The qualifying type does <b>not</b> have to be that player's Focus Type.
- If all five players qualify at Gym opening, the <b>Monotype Cup activates for that Gym</b> and the Campaign ends immediately.
- Becoming eligible later during that Gym does not activate the Cup mid-Gym; eligibility is checked again at the next Gym opening.
- If the fourth Campaign Gym begins without league-wide eligibility, that Gym receives the normal Campaign support but the Campaign expires at Gym end. There is <b>no penalty</b> for failing to reach Monotype Cup eligibility.
- A Monotype Campaign may begin late in a Series and may <b>carry across a Series boundary</b> for the remainder of its normal four-Gym duration. Campaign support remains active during that time. Monotype Cup itself still obeys its normal Gym eligibility, so a carried Campaign can provide support during early-Series Gyms without necessarily producing a Cup.

The Campaign changes opportunity, not obligation: players may chase type depth, compete over Focus-Type acquisitions, build toward a different type, or refuse to cooperate with the setup entirely.

## Encounter Injection Reference

Encounter/Route Injection mechanics use the canonical <b>Encounter Injection</b> rules in <b>7.10 Effect Conflicts & Resolution</b>. Individual Gym Modifiers only define the Injection they grant; they do not redefine the underlying overlay, stacking, ownership, or expiration rules.

## Type Diversity

<p>
<b>Effect:</b> The finalized <b>Battle Party</b> must represent at least 8 distinct Pokémon types. The required count stays 8 even if another legal format changes Battle Party size.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+ plus live legality check  
</p>

<b>Frequency:</b> Uncommon

## Type Rivalry

<p>
<b>Effect:</b> Roll 2 types. Each Party must contain at least 1 Pokémon of each rolled type.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+ plus live roster eligibility check  
</p>

<b>Frequency:</b> Uncommon

## Clean Sweep

<p>
<b>Effect:</b> Win while losing no more than 2 Pokémon and gain +\$1,000.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Prospect Showcase

<p>
<b>Effect:</b> Field at least one Pokémon acquired during the previous 2 Gyms to gain +\$750 at Battle Payout.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+ and only if every player owns at least one qualifying Pokémon  
</p>

<b>Frequency:</b> Common

## Fresh Faces

<p>
<b>Effect:</b> No more than 2 Pokémon from your previous Battle Phase Party may return.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+ plus live legality check  
</p>

<b>Frequency:</b> Uncommon

## Old Reliables

<p>
<b>Effect:</b> At least 3 Pokémon from your previous Battle Phase Party must return.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+. It may roll only if, after all effects already active at Gym opening are considered, <b>every player still owns and can legally field at least 3 Pokémon from their previous Battle Phase Party</b>. Purges, releases, Restricts, Bans, Victory Road effects, or other removals can make Old Reliables ineligible.  
</p>

<b>Frequency:</b> Common

## Open Format

<p>
<b>Effect:</b> High-tier/customization Moves and Abilities normally outside standard legality become available for legal customization during this Gym. Anything permanently created legally during Open Format remains usable afterward.  
</p>

<p>
<b>Hard-forbidden rule:</b> Open Format never bypasses Rival Saga's global forbidden list. <b>Wonder Guard remains forbidden</b>; future effects placed on the hard-forbidden list remain forbidden as well.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

## Move Embargo

<p>
<b>Effect:</b> Custom/injected Moves are suppressed for the Gym. Normal legal learnset Moves remain usable.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

## Ability Embargo

<p>
<b>Effect:</b> Custom/injected Abilities are suppressed for the Gym. Natural/standard legal Abilities remain usable.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

## Power Creep

<p>
<b>Effect:</b> Treat the Natural Battle Tier as 1 tier higher for everyone.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

## Power Recession

<p>
<b>Effect:</b> Treat the Natural Battle Tier as 1 tier lower for everyone, never below LC.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Rare

## Restricted List

<p>
<b>Effect:</b> Each player secretly Restricts 2 Pokémon owned by other players for the current Gym. Reveal all selections simultaneously.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<p>
<b>Frequency:</b> Rare  
</p>

<b>Classification note:</b> This has some Event-like resolution structure, but remains a Gym Modifier for now.

## Type Lock

<p>
<b>Effect:</b> Roll 9 legal types. <b>All Party Pokémon must possess at least one listed type.</b>  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 4+ plus live roster eligibility check  
</p>

<b>Frequency:</b> Rare

## Ceasefire

<p>
<b>Effect:</b> No Ban, Restrict, Curse, forced release, forced trade, or steal effects may be initiated this Gym.  
</p>

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Rare

# Removed From This Section

- <b>Ability Lock</b> — removed.
- <b>Close Quarters</b> — removed.
- <b>Giant Killer</b> — removed rather than converting it into an overall team-tier comparison rule.
- <b>Old Type Draft concept</b> — removed. Requiring a player to obtain an encounter of a rolled type can punish them despite repeated legitimate encounter attempts. The separately designed acquisition-focused Type Draft concept is a different mechanic and may be revisited in the acquisition section.

# Compatibility Rules Locked So Far

- <b>Tera Festival</b> cannot coexist with <b>Tera Embargo</b>.
- <b>Open Preparation</b> and <b>Hidden Information</b> may coexist: Party Lock / Party Reveal still occurs for Open Preparation, while the normal later Team Preview remains skipped. The revealed information is Pokémon identity only; finished sets remain hidden.
- <b>Fresh Faces</b> cannot coexist with <b>Old Reliables</b>.
- <b>Power Creep</b> cannot coexist with <b>Power Recession</b>.
- <b>Open Format</b> may coexist with <b>Move Embargo</b> and <b>Ability Embargo</b>. New injected/custom customization may still be created when otherwise legal, but the relevant Embargo suppresses its use for the Gym.
- <b>Restricted List</b> may coexist with <b>Ceasefire</b>. Ceasefire takes priority and prevents new Restricts from being created while it is active.
- <b>Monotype Cup</b> cannot coexist with <b>Type Diversity</b>; a six-Pokémon monotype Party cannot satisfy the 8-distinct-type requirement.
- <b>Maintenance Day</b> cannot coexist with <b>Power Outage</b>.
- Facility closures and facility buffs use <b>state-aware targeting</b>: a closed facility cannot be selected for a buff, and a facility already carrying a positive facility Modifier cannot be selected for closure. Later target generation rerolls among currently eligible facilities.
- <b>Roster Amnesty</b> and <b>Ceasefire</b> are prevention effects, not automatic incompatibilities. When either prevents a later Ban / Restrict / Curse / forced-release / forced-trade / steal effect, the prevention takes priority and the prohibited portion fails to resolve.
- While <b>Ceasefire</b> is active, <b>Trade Deadline's mandatory trade requirement and its failure penalty are suppressed</b>. Ceasefire does not prohibit genuinely voluntary Pokémon trades, so voluntary systems such as Trading Season may still function.
- Temporary Move and Ability grants are injected customization. They may coexist with Move / Ability Embargo because assignment does not force use; the relevant customization is simply suppressed while the Embargo remains active. Only effects that force a specific Move or Ability require a hard legality conflict check.
- Any combination that fails the live battle-structure validator after normal suppression, prevention, and priority rules are applied is ineligible. The validator checks the legal <b>Team Lock Pool, Battle Party, and Battle Lineup</b> required by the active format rather than assuming six Pokémon.

## Hard Incompatibility Groups

The following pairs cannot coexist because they require mutually exclusive game states. A later natural roll from one of these groups is ineligible while the conflicting effect is active.

- <b>Tera Festival ↔ Tera Embargo</b>
- <b>Fresh Faces ↔ Old Reliables</b>
- <b>Power Creep ↔ Power Recession</b>
- <b>Maintenance Day ↔ Power Outage</b>
- <b>Short Match ↔ Long Match</b>
- <b>Open Preparation ↔ Long Match</b>
- <b>Open Preparation ↔ Late Registration</b>
- <b>Long Match ↔ Late Registration</b>
- <b>Type Clause ↔ Monotype Cup</b>
- <b>Type Clause ↔ Half-Monotype</b>
- <b>Identity Crisis ↔ Open Enrollment</b>

Other overlaps should prefer normal suppression, prevention, state-aware targeting, or the No-op Eligibility Rule rather than creating new hard incompatibilities.

## No-op Eligibility Examples

- If <b>No Held Items</b> is already active, later candidates whose entire effect only grants, reveals, restricts, or modifies held-item use are ineligible when they would do nothing. A later No Held Items roll may still meaningfully suppress an earlier held-item Modifier.
- If <b>Hidden Information</b> has already removed Team Preview, a later information Modifier that operates only through that missing preview is ineligible when no part of it could resolve.
- If <b>Token Embargo</b> is already active, a later <b>Token Holiday</b> candidate is ineligible; Token Embargo may still roll later and suppress an already-active Token Holiday.
- If <b>False Alarm</b> is already active, later Event-chance boosters that cannot affect that Gym's Event evaluation are ineligible.
- If <b>Classless Gym</b> is already active, later temporary Class-grant/replacement Modifiers are ineligible when their Class effects would be completely suppressed for the whole Gym.

## Modifier Load

<b>Modifier Load</b> is the number of top-level Gym Modifier instances attached to the current Gym for saturation and modifier-count rewards.

- Every top-level natural, forced, or carried Modifier instance counts as 1 while assigned to that Gym, including an immediate Modifier that already resolved earlier in the same Gym.
- A parent Modifier's nested sub-effects do <b>not</b> create extra Modifier Load unless a rule explicitly says they become independent Modifiers. <b>City Festival counts as 1</b>, not 3, even though it activates two facility bonuses.
- A persistent <b>Monotype Campaign</b> counts as 1 while active. A Modifier carried into the next Gym by <b>Rule Echo</b> counts as 1 in that next Gym.
- <b>Hazard Pay</b>, <b>Modifier Jackpot</b>, and future effects that reference the number of Gym Modifiers use Modifier Load unless they explicitly define another count.

# Meta-Control Decision

The old automatic Restrict windows at <b>Gyms 3 and 7 will not return</b>. Natural long-term meta correction should come primarily from the Event system and other modern control mechanics.

If live play shows that the current Meta Event rate is not enough, adjust that Event-engine knob or add new low-impact Meta Events rather than restoring fixed Gym-number Restrict windows.

One candidate future Event is a lightweight Restrict round that gives every player a Restrict. If created, it should be capable of appearing frequently <b>without reducing the occurrence rate of Ban List, Pandaemonium, Purge, Great Reset, or other major Meta Events</b>; its Event-engine interaction would therefore need to avoid normal family cooling or use another non-displacing implementation.

# Routes, Encounters & Acquisition — Locked

The entries below are approved and locked through the current review pass.

## Migration Shift

<b>Effect:</b> Permanently reroll <b>70% of every Route's unrevealed permanent residents</b>. Revealed residents are untouched. Each replacement resident uses that Route's normal <b>Regional Variance</b> rules.

<p>
<b>Duration:</b> Permanent Route-state change  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<p>
<b>Frequency:</b> Uncommon  
</p>

<b>Design note:</b> Migration Shift is intentionally extreme. Gym Modifiers are allowed to create major state changes when the design is clean enough to justify them.

## Loaner Program

<b>Effect:</b> Reveal a shared pool of <b>5 Pokémon from the current Natural Battle Tier</b>. Each player may choose to use <b>1</b> Pokémon from that revealed pool for the current Gym. Choosing a Loaner is optional. Multiple players may choose the same revealed species unless another rule specifically says otherwise.

Loaners are temporary. They cannot be permanently modified, traded, released for value, moved into Legacy, or otherwise converted into permanent roster ownership. They disappear after Battle Payout.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

## Buyback Program

<b>Effect:</b> Players may release up to <b>2 eligible evolved roster Pokémon</b> for cash during the Gym. Unevolved Pokémon are not eligible for Buyback.

<b>Buyback value:</b> <b>LC Elite / Safari = \$1,000</b>, then <b>+\$500 for each Battle Tier step above that baseline</b>.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Trading Season

<b>Effect:</b> The first qualifying player-to-player Pokémon trade each trainer completes this Gym awards <b>+\$1,000 to both participants</b>. Each trainer can earn this bonus only once.

<b>Qualification:</b> A pure cash transfer, cash-for-cash exchange, or other transaction whose only meaningful exchanged value is money does <b>not</b> count. A qualifying Trading Season trade must actually transfer Pokémon ownership between players.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Common

## Type Injection

<b>Effect:</b> Every player receives <b>1 free standard Type Injection activation</b> for the Gym. Choose a type and generate that Injection's normal temporary resident pool. The Injection uses the canonical Encounter Injection rule, so it becomes a personal Route overlay that persists across that player's later encounters for the remainder of the Gym's Action Phase.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<p>
<b>Frequency:</b> Uncommon  
</p>

<b>Monotype Support:</b> Yes

## New Arrivals

<b>Effect:</b> Every Route permanently gains <b>1 additional resident</b> generated through that Route's normal Regional Variance rules. No existing resident is displaced.

<p>
<b>Duration:</b> Permanent Route-state change  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Cross-Regional Migration

<b>Effect:</b> Every Route gains <b>2 temporary non-native residents</b> for the Gym. These visitors intentionally ignore the Route's normal native-region preference but still obey normal tier and encounter-generation legality.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

## Open Season

<b>Effect:</b> Paid Extra Encounters cost <b>\$1,500 instead of \$2,500</b> this Gym.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Conservation Order

<b>Effect:</b> Paid Extra Encounters cannot be purchased or spent this Gym. Normal Route Actions still grant their usual free encounter. Already-owned Extra Encounter resources remain stored and are not consumed.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Route Survey

<b>Effect:</b> Each player chooses 1 Route and privately reveals <b>5 random unrevealed permanent residents</b> from that Route without spending an Action. Surveyed residents remain in their normal Route positions and are not acquired or removed by the survey.

<p>
<b>Duration:</b> Immediate information gain; revealed knowledge persists normally  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Repel Grant

<b>Effect:</b> Each player gains <b>1 Gym-only Repel use</b>. Choose a Route and actual Battle Tier; suppress exactly <b>5 eligible permanent residents</b> of that tier when at least 5 eligible residents exist. Normal Repel legality applies, including Elite / Premium eligibility rules.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

## Mystery Adoption

<b>Effect:</b> Each player receives <b>1 random permanent Pokémon at or below the current Natural Battle Tier</b>. Normal duplicate-protection rules apply.

<p>
<b>Duration:</b> Permanent acquisition  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Rare

## Type Bounty

<b>Effect:</b> Roll <b>3 types</b>. Whenever a player permanently acquires a Pokémon this Gym matching at least one rolled type, that player gains <b>\$1,000</b>. A dual-type Pokémon pays only once even if both types match. There is <b>no payout cap</b>.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<p>
<b>Frequency:</b> Common  
</p>

<b>Monotype Support:</b> Yes. During an active Monotype Campaign, use the five current Focus Types as the bounty-type set instead of rolling unrelated types.

## Type Draft

<b>Effect:</b> Roll <b>5 different types</b>. In reverse Series Placement order, each player claims one of the five types. That player's <b>first Route Action</b> this Gym automatically receives a free standard Type Injection using their drafted type. There is no requirement to acquire a Pokémon of that type and no punishment for failing to do so.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<p>
<b>Frequency:</b> Uncommon  
</p>

<b>Monotype Support:</b> Yes

## Removed From Routes / Acquisition

- <b>Collector's Market</b> — removed.

# Implementation Status

The current <b>147-Modifier Gym Modifier catalog is implementation-locked</b> across battle / teambuilding / legality, routes / encounters / acquisition, Action Phase / city / facilities, economy / control / inventory / roster state, Victory Road, Event interaction, information, Trainer Classes, held items, battle formats, and Modifier-meta effects. Resolution priority, compatibility groups, No-op Eligibility, Parameterized Legality, rarity weighting, Modifier Load, Monotype Campaign behavior, and Gym-start timing are defined. Website implementation should use these rules and numbers as authoritative. Real playtesting may later justify explicit balance revisions without implying that the present implementation is unfinished.

# Action Phase / City / Facility Modifiers — Locked

This is the canonical approved Action Phase / City / Facility modifier section.

## Extended Hours

<b>Effect:</b> Every player gains <b>+1 normal Action</b> for the current Gym.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Rare

## Maintenance Day

<b>Effect:</b> Randomly close <b>1 non-Route Action location</b> for the current Gym. A closed location cannot be visited or used while Maintenance Day is active. Routes are never selected by Maintenance Day.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Power Outage

<b>Effect:</b> Randomly close <b>2 different non-Route Action locations</b> for the current Gym. Closed locations cannot be visited or used while Power Outage is active. Routes are never selected by Power Outage.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

## City Festival

<b>Effect:</b> Randomly activate <b>2 different eligible positive facility Modifiers</b> for the current Gym. The two selected bonuses must apply to different facilities. A facility that is already buffed or currently closed is not an eligible City Festival target. City Festival does not maintain a separate generic facility-bonus matrix; it uses the existing facility-specific bonus Modifiers.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Rare

<b>City Festival Eligible pool:</b> <b>Move Research Grant, Ability Research Grant, Frontier VIP, Department Store VIP, Center Subsidy, Ranger Mobilization, Casino Night, Rescue Week, Seller's Market, Research Breakthrough, Intensive Training,</b> and <b>Dark Moon</b>. Future facility-specific positive Modifiers must be explicitly tagged <b>City Festival Eligible</b> before entering this pool. City Festival still chooses two different facilities, so two bonuses for the same facility cannot be selected together.

## Move Research Grant

<b>Effect:</b> Every Battle Frontier visit is guaranteed to include at least <b>1 move-focused Training Offer</b> among its normal Training Offers.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Ability Research Grant

<b>Effect:</b> Every Battle Frontier visit is guaranteed to include at least <b>1 Ability-focused Training Offer</b> among its normal Training Offers.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Frontier VIP

<b>Effect:</b> Battle Frontier visits reveal <b>4 Training Offers instead of 3</b>, and the normal Training Credit is increased by <b>\$1,000 per visit</b>.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

## Department Store VIP

<b>Effect:</b> The Department Store's normal shopping discount improves from <b>25% to 40%</b>, and the normal shopping savings cap increases from <b>\$5,000 to \$8,000</b>. Clearance and Token Counter remain separate and otherwise use their normal rules.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

## Center Subsidy

<b>Effect:</b> The Pokémon Center's normal free treatment removes <b>up to 2 total Curses and/or Restricts instead of 1</b>. Paid Curse Treatment and Restrict Treatment cost <b>\$1,000 instead of \$2,000</b> while the Modifier is active.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Common

## Ranger Mobilization

<b>Effect:</b> Every Ranger Base visit receives its normal Battle Report plus <b>1 free Ranger Field Service</b>.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Casino Night

<b>Effect:</b> Every Game Corner visit grants <b>+\$2,000 additional House Credit</b>.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Removed / Rejected From This Batch

- <b>Public Works</b> — removed.
- <b>Closed City</b> — removed. Closing nearly every non-Route Action location is not interactive enough; facility-disruption Modifiers should close no more than <b>2 locations at once</b>.
- Bespoke weak versions of every Action location are not required for Maintenance Day. Facility closure is the canonical negative implementation.
- Bespoke generic Festival versions of every facility are not required. City Festival uses the existing positive facility-specific Modifier pool instead.

# Economy, Control, Inventory & Roster-State Modifiers — Approved

## High Stakes

<b>Effect:</b> All normal Rival Battle cash payouts are multiplied by <b>1.5×</b> this Gym. Modifier-specific or bonus payouts are not multiplied unless they explicitly count as Rival Battle payout.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

## Curse Purge

<b>Effect:</b> When this Modifier activates, <b>all currently active Curses immediately expire</b>.

<p>
<b>Duration:</b> Instant  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

## Lingering Curses

<b>Effect:</b> Every Curse with a finite Gym duration lasts <b>+1 additional Gym</b>. This applies both to Curses already active when the Modifier begins and to Curses created during the Gym.

<p>
<b>Duration:</b> 1 Gym rule change  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Roster Amnesty

<b>Effect:</b> Immediately remove all current <b>Restricts</b>. No new Restricts may be created for the remainder of the Gym.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Total Amnesty

<b>Effect:</b> Ignore the <b>Universal Ban List</b> for Battle eligibility this Gym. No Pokémon is permanently Unbanned; normal Ban List legality returns when the Gym ends.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

## Roster Audit

<b>Effect:</b> Randomly mark <b>3 currently legal Pokémon</b> on each player's roster. That player's Battle Party must include at least <b>1</b> of their marked Pokémon.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+ plus live legality check  
</p>

<b>Frequency:</b> Uncommon

## Inventory Purge

<b>Effect:</b> At Gym opening, randomly mark <b>up to 2 consumable Tokens</b> currently owned by each player. If a player owns only 1 eligible consumable Token, mark that 1. If they own none, nothing is marked. Any marked Token still unused at Gym end is destroyed. Tokens acquired after Gym opening are unaffected.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 4+  
</p>

<b>Frequency:</b> Rare

<b>Design note:</b> Inventory Purge is targeted pressure, not a full-inventory wipe. It should threaten a small random slice of stored consumables while leaving the rest of the inventory safe.

## Trade Deadline

<b>Effect:</b> Each player must complete at least <b>1 qualifying Pokémon trade</b> during the Gym or lose <b>\$3,000</b> at Gym end. Pure money transactions do not qualify.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Identity Crisis

<b>Effect:</b> Each player receives a <b>random temporary eligible Trainer Class</b> for the current Gym. Their normal Trainer Class returns after the Gym ends.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

### Classification Notes

- <b>Roster Amnesty</b> removes temporary Restricts; <b>Total Amnesty</b> temporarily suspends Universal Ban List legality. They are separate effects.
- <b>Identity Crisis</b> is temporary. The <b>Class Shuffle Gym Event</b> remains a permanent Class replacement effect.

# Victory Road Modifiers — Approved

## Victory Road Festival

<b>Effect:</b> Each player rolls <b>2 different Victory Road Gates instead of 1</b>, chooses which Gate to enter, then resolves that Gate's normal sub-spin and reward procedure.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Rare

## Gate Breach

<b>Effect:</b> Roll <b>1 global Breached Gate</b> when this Modifier activates. Each player still rolls their normal personal Gate, but may choose to enter either their own rolled Gate or the Breached Gate before resolving the selected Gate's normal sub-spin. Every player resolves their choice independently; there is no shared reward pool.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 4+  
</p>

<b>Frequency:</b> Very Rare

### Victory Road Modifier Interaction

<b>Victory Road Festival</b> and <b>Gate Breach</b> may coexist. When both are active, each player rolls 2 different personal Gates and may choose either personal Gate or the global Breached Gate before resolving normally.

### Victory Road Modifier Resolution Order

When multiple Victory Road Modifiers coexist, resolve the Gate-selection layer in this order:

1. <b>Build the legal/open Gate pool.</b> Gate Closure and any other closure/eligibility rules remove unavailable Gates first.
2. <b>Apply Gate weighting.</b> Use normal placement weighting unless Equal Road replaces it, then apply Gate Spotlight, Detour, and other legal weight changes to the remaining pool.
3. <b>Roll personal Gate result(s).</b> Victory Road Festival changes this to 2 different personal Gates.
4. <b>Resolve legal reroll rights</b>, including Road Toll or another independent reroll source.
5. <b>Add the shared Breached Gate option</b> if Gate Breach is active.
6. <b>Choose the Gate</b>, then resolve that Gate's normal sub-spin and reward procedure.

All Gate-target generators use the currently open eligible Gate pool. A Gate already closed cannot later become a Spotlight, Detour, or Breached Gate target. If a later closure would target a Gate already explicitly selected by one of those persistent Gate-target effects, reroll the closure target among other eligible Gates rather than creating a dead/cancelled target.

# Event-Interaction / Forecast Modifiers

## Event Forecast

<b>Effect:</b> Randomly choose <b>1 currently eligible Gym Event</b>. That Event's Effective Pressure is multiplied by <b>1.75×</b> for the current Gym's Event evaluation. The Event is still not guaranteed to trigger.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

<b>Implementation value:</b> <b>1.75×</b> is locked for the current website implementation. Future playtesting may justify an explicit balance revision.

Player-facing presentation may use the selected Event's identity, such as <b>Ban List Rumors, Purge Warning, Auction Buzz, Draft Fever, Contest Season, Reset Alert,</b> or <b>Pandaemonium Watch</b>, while the underlying catalog entry remains Event Forecast.

## Family Forecast

<b>Effect:</b> Randomly choose <b>1 Event family</b> with at least one currently eligible Event. Every eligible Event in that family has its Effective Pressure multiplied by <b>1.35×</b> for the current Gym's Event evaluation.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

<b>Implementation value:</b> <b>1.35×</b> is locked for the current website implementation. Future playtesting may justify an explicit balance revision.

Player-facing family names may vary while the underlying catalog entry remains Family Forecast. Current presentation candidates include <b>Meta Instability</b> for Meta Correction, <b>Acquisition Boom</b> for Acquisition, <b>Identity Flux</b> for Identity, <b>Roster Turbulence</b> for Roster Turnover, and <b>Festival Season</b> for Opportunity.

### Forecast Resolution Rules

- Forecast multipliers apply before the Event engine evaluates trigger chances for that Gym.
- Forecasts modify only that Gym's <b>effective trigger chance</b>. They do <b>not</b> permanently modify stored Event Pressure or family multipliers.
- If the selected Event or Event family has no eligible Event by evaluation time, the Forecast has no further effect.
- Multiple Forecast effects may coexist. When more than one applies to the same Event, their multipliers stack multiplicatively unless a future rule explicitly overrides that interaction.
- Forecasts do not guarantee Events and do not override normal Event eligibility, timing, family cooling, pacing, or multi-Event rules.

# Catalog Audit Status

The combined Round 1 + Round 2 Gym Modifier catalog has completed its compatibility, overlap, timing, eligibility, frequency, and implementation-facing audit. After removing duplicate / redundant concepts, the live catalog contains <b>147 approved Modifiers</b>.

<b>Post-audit frequency counts:</b> 43 Common / 62 Uncommon / 38 Rare / 4 Very Rare. With the approved 10 / 6 / 3 / 1 concept weights and assuming every concept were eligible, a successful Modifier addition would resolve approximately <b>46.7% Common / 40.4% Uncommon / 12.4% Rare / 0.4% Very Rare</b>. No frequency retuning is required from this audit.

Future additions should use the established saturation, rarity-weighting, No-op Eligibility, parameterized-legality, battle-structure validation, and compatibility frameworks rather than reopening this audit unless playtesting exposes a specific issue.

# Round 2 — Batch A Approved Modifiers

The following modifiers are approved as the first expansion batch after the completed Round 1 catalog. <b>Chaos Dividend</b> was removed before approval because it overlapped too heavily with Hazard Pay.

## Economy & Reward Modifiers

### League Stimulus

<b>Effect:</b> Every player immediately gains <b>\$3,000</b>.

<p>
<b>Duration:</b> Immediate  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Prize Money

<b>Effect:</b> After normal Rival Battle payout multipliers resolve, every player's Rival Battle cash payout gains a flat <b>+\$1,000</b> this Gym. This Modifier bonus is not multiplied by High Stakes unless a future effect explicitly says otherwise.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Hazard Pay

<b>Effect:</b> At Battle Payout, every player gains <b>+\$500 for each point of the Gym's Modifier Load</b>.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

### Cost of Living

<b>Effect:</b> Cash prices charged by Action locations cost <b>+\$500</b> this Gym. Effects or services that are normally free remain free unless they explicitly have a listed cash price.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Sale Week

<b>Effect:</b> Cash prices charged by Action locations cost <b>\$500 less</b> this Gym, minimum <b>\$0</b>. Effects or services that are normally free remain free.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Resource & Progression Modifiers

### Encounter Grant

<b>Effect:</b> Every player receives <b>1 Extra Encounter</b>.

<p>
<b>Duration:</b> Permanent resource gain  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Reroll Grant

<b>Effect:</b> Every player receives <b>1 Reroll</b>.

<p>
<b>Duration:</b> Permanent resource gain until spent  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Token Drop

<b>Effect:</b> Every player receives <b>1 random eligible consumable Token with a listed price of \$3,000 or less</b> from the normal Token pool. Token Drop uses price as its power filter; Tokens do not require a separate rarity tier system.

<p>
<b>Duration:</b> Permanent resource gain until spent  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

### Badge Grant

<b>Effect:</b> Every player gains <b>+1 temporary Badge</b> for the current Gym. The temporary Badge may be spent only for normal Badge-access legality during this Gym and disappears at Gym end.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Battle Ready Week

<b>Effect:</b> Every player may apply <b>Battle Ready</b> to 1 Pokémon for free this Gym. This uses the normal Battle Ready effect and duration.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Battle Format Modifiers

### STABMons Exhibition

<b>Effect:</b> Party Slots <b>1–2 for every player</b> use STABMons legality. Each Pokémon in those slots may use otherwise-illegal Moves that match one of its own types, subject to the normal Rival Saga hard-forbidden rules. Temporary off-learnset Move access created by STABMons is treated as <b>injected/custom Move access</b> for Move Embargo and No-op Eligibility interactions.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+ plus live legality support  
</p>

<b>Frequency:</b> Rare

### Bluntmons Exhibition

<b>Effect:</b> Party Slots <b>1–2 for every player</b> may not use Moves that match either of that Pokémon's own types.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+ plus live legality check  
</p>

<b>Frequency:</b> Uncommon

### Alphabet Cup Exhibition

<b>Effect:</b> Party Slots <b>1–2 for every player</b> use Alphabet Cup legality. Each Pokémon in those slots may use otherwise-illegal Moves whose names begin with the same first letter as that Pokémon's species name, subject to the normal Rival Saga hard-forbidden rules. Temporary off-learnset Move access created by Alphabet Cup is treated as <b>injected/custom Move access</b> for Move Embargo and No-op Eligibility interactions.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

### AAA Exhibition

<b>Effect:</b> Each player may assign <b>1 Battle Party Pokémon</b> any temporary Ability allowed under the canonical <b>Almost Any Ability / Ability Injection legality rules</b>. Rival Saga's hard-forbidden Ability rules still apply. The temporary Ability is <b>injected/custom Ability access</b> for Ability Embargo and No-op Eligibility interactions.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

### Inheritance Exhibition

<b>Effect:</b> Each player may choose <b>1 Battle Party Pokémon</b> to inherit from 1 different Pokémon currently in that player's roster. The recipient keeps its own species, typing, stats, level, item, and identity, but while Inheritance is active it may use the donor's legal movepool and 1 legal Ability available to that donor. The donor is not consumed or altered. The borrowed movepool and Ability count as <b>injected/custom Move and Ability access</b>; Move Embargo and Ability Embargo suppress their respective portions independently.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

## Team-Building Modifiers

### Half-Monotype

<b>Effect:</b> Party Slots <b>1–3</b> for every player must share at least 1 type. Each player chooses which shared type satisfies the rule.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+ plus live legality check  
</p>

<p>
<b>Frequency:</b> Uncommon  
</p>

<b>Monotype Support:</b> Yes

### Type Clause

<b>Effect:</b> No type may appear on more than 1 Pokémon in a player's full Party. A dual-type Pokémon occupies both of its types for this restriction.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 4+ plus live legality check  
</p>

<b>Frequency:</b> Rare

### Late Registration

<b>Effect:</b> Every player creates an <b>8-Pokémon Team Lock Pool</b> instead of the normal 6. After Team Preview, all players secretly choose which <b>6 of those 8 become the finalized Battle Party</b>, then reveal those final six simultaneously. Under normal battle-size rules, that 6-Pokémon Battle Party also supplies the Battle Lineup.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+ plus live roster legality check  
</p>

<b>Frequency:</b> Rare

### Free Agency

<b>Effect:</b> After Team Preview and after any required Battle Party selection from a larger Team Lock Pool, every player may secretly replace <b>1 Pokémon in their finalized Battle Party</b> with any other eligible roster Pokémon. All replacements are revealed simultaneously. Declining to replace is allowed.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Battle-Rule Modifiers

### No Recovery

<b>Effect:</b> Moves whose primary effect is restoring the user's or an ally's HP are illegal. Incidental healing from damaging Moves, Abilities, held items, drain effects, or other secondary mechanics remains legal unless another rule says otherwise.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Priority Ban

<b>Effect:</b> Moves with <b>positive inherent priority</b> are illegal. Priority granted dynamically by an Ability, item, field state, or other effect does not make an otherwise-zero-priority Move illegal.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Protect Embargo

<b>Effect:</b> Moves whose primary effect is granting the user or its side a Protect-style full-turn shield against incoming Moves are illegal. This includes standard Protect-family defensive Moves; effects that merely reduce damage, grant immunity to a category, or create a field condition are not included unless they function as a direct Protect-style shield.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Action Phase Modifiers

### Route Rush

<b>Effect:</b> Each player's <b>first Route Action</b> this Gym costs <b>0 Actions</b>. The Action still resolves normally and grants its normal encounter opportunity.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

### Transit Strike

<b>Effect:</b> Randomly choose <b>1 eligible open non-Route Action location</b>. Visiting that location costs <b>2 Actions instead of 1</b> this Gym. The location remains fully usable. A location already targeted by <b>Express Service</b> is not eligible for Transit Strike.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Express Service

<b>Effect:</b> Randomly choose <b>1 eligible open non-Route Action location</b>. Each player's first visit to that location this Gym costs <b>0 Actions</b>. Later visits cost the normal amount. A location already targeted by <b>Transit Strike</b> is not eligible for Express Service.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

## Encounter & Route Modifiers

### Free Exploration

<b>Effect:</b> Each player's <b>first paid Extra Encounter</b> this Gym costs <b>\$0</b>. It is still an Extra Encounter and otherwise uses normal rules.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Native Season

<b>Effect:</b> At Gym opening, temporarily replace <b>50% of each Route's currently unrevealed permanent resident slots</b> with seasonal residents generated using that Route's normal tier/encounter legality but an <b>intensified Regional Variance profile that heavily favors the Route's native region</b>. Revealed permanent residents are never replaced. The original unrevealed residents are preserved underneath the seasonal state and return unchanged when the Gym ends. Seasonal residents exist only for this Gym; acquiring one is a normal permanent acquisition for the player, but does not delete or alter the preserved original resident beneath that temporary slot.

<p>
<b>Duration:</b> 1 Gym temporary Route-state replacement  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Token & Curse Modifiers

### Token Holiday

<b>Effect:</b> The first consumable Token each player successfully activates this Gym resolves normally but is <b>not consumed</b>. That player's later consumable Token uses consume normally.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Rare

### Token Embargo

<b>Effect:</b> Consumable Tokens cannot be activated this Gym. Existing passive, permanent, or already-resolved Token effects remain in force according to their normal durations.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

### Curse Bounty

<b>Effect:</b> The first time each player successfully removes one of their own active Curses this Gym <b>through a player-controlled treatment, Token, facility service, or other player-initiated effect</b>, that player gains <b>+\$1,500</b>. Automatic/global cleanup such as <b>Curse Purge</b> does not trigger Curse Bounty.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Common

### Curse Insurance

<b>Effect:</b> The first time each player receives a successful new Curse this Gym, the cursed player gains <b>+\$2,000</b>.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Victory Road Modifiers

### Gate Closure

<b>Effect:</b> Randomly close <b>1 eligible Victory Road Gate</b> for the current Gym. If a player would roll the closed Gate, reroll until an open Gate is produced. The closed Gate cannot be chosen through Gate-selection effects while this Modifier is active.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Common

## Event-Engine Modifiers

### False Alarm

<b>Effect:</b> No Gym Event may trigger during this Gym's Event evaluation. Event Pressure and family recovery/growth still update normally, and no Event Pressure is reset merely because False Alarm prevented triggering. The accumulated state carries forward into later Gyms.

<p>
<b>Duration:</b> Current Gym's Event evaluation  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Very Rare

### Event Surge

<b>Effect:</b> Multiply the Effective Pressure of <b>every currently eligible Gym Event by 1.20×</b> for this Gym's Event evaluation. Event Surge stacks <b>multiplicatively</b> with Event Forecast, Family Forecast, and other legal Effective Pressure multipliers unless an effect explicitly says otherwise.

<p>
<b>Duration:</b> Current Gym's Event evaluation  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

## Inventory & Development Modifiers

### Item Rental

<b>Effect:</b> Reveal a shared pool of <b>5 eligible held items</b>. Each player may borrow <b>1</b> revealed item for the Gym. Multiple players may choose the same revealed item unless another rule says otherwise. Rental items disappear after Battle Payout and cannot be sold, traded, or converted into permanent ownership.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

### TM Giveaway

<b>Effect:</b> Every player receives <b>1 random eligible TM</b> from the normal TM pool.

<p>
<b>Duration:</b> Permanent resource gain  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Move Tutor Day

<b>Effect:</b> Each player may teach <b>1 Pokémon 1 normally legal Move</b> this Gym without paying that Move's normal acquisition or training cost. This does not bypass move-legality restrictions or hard-forbidden rules.

<p>
<b>Duration:</b> 1 Gym opportunity; legal learned Move persists normally  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Modifier-Saturation Modifier

### Modifier Jackpot

<b>Effect:</b> If the Gym reaches <b>Modifier Load 4 or higher</b>, every player immediately gains <b>\$2,000</b> once. Check after the natural saturation loop and any other Gym-opening top-level Modifier generation is complete. Nested sub-effects do not increase Modifier Load. It does not pay again if the load later changes.

<p>
<b>Duration:</b> Immediate conditional payout  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

## Removed From Round 2 Batch A

- <b>Chaos Dividend</b> — removed because its reward pattern overlapped too heavily with <b>Hazard Pay</b>.

# Round 2 — Batch B Approved

The following modifiers passed review and are approved for the live Gym Modifier catalog.

## Battle Rewards

### Knockout Bonus

<b>Effect:</b> Gain <b>+\$150 for every opposing Pokémon you KO</b> across the Gym's Rival Battles.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Held Items

### No Held Items

<b>Effect:</b> Held items cannot be used in Rival Battles this Gym.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Rare

### Choice Embargo

<b>Effect:</b> <b>Choice Band, Choice Specs, and Choice Scarf</b> cannot be used this Gym.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Open Equipment

<b>Effect:</b> Each player may temporarily use <b>1 otherwise legal held item they do not own</b> on one Party Pokémon for this Gym. The item is not gained permanently.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Berry Season

<b>Effect:</b> Berry ownership requirements are ignored for the entire Battle Party this Gym. Each Party Pokémon may equip <b>1 otherwise legal Berry</b> whether or not the trainer owns that Berry. Berries used through Berry Season are temporary access only and are not added to inventory.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Trainer Classes

### Classless Gym

<b>Effect:</b> All Trainer Class effects are suppressed for the Gym. Players retain their normal Classes and regain their effects when the Gym ends.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Rare

### Double Major

<b>Effect:</b> Each player receives <b>1 random eligible secondary Trainer Class</b> in addition to their <b>current primary Trainer Class after any Class-replacement effects resolve</b>. The secondary Class is drawn from eligible Classes other than that current primary Class. The temporary secondary Class disappears at Gym end.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

### Open Enrollment

<b>Effect:</b> At Gym Start, each player may temporarily switch to <b>any currently eligible Trainer Class</b> for this Gym. Their normal Class returns afterward.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

## Information & Team Preview

### Open Books

<b>Effect:</b> Team Preview also reveals the <b>held item of every revealed Pokémon in the current Team Lock Pool</b>. Pokémon hidden by a stronger information-hiding rule remain hidden.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Scouting Report

<b>Effect:</b> After Team Lock, each player privately learns the <b>Moves and Ability of 1 random locked Pokémon belonging to each opponent</b>.

<p>
<b>Duration:</b> Immediate information gain for the Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Rare

### Partial Preview

<b>Effect:</b> At normal Team Preview, each player may keep <b>2 locked Pokémon hidden</b> until battle. All other Pokémon in that player's current Team Lock Pool are revealed normally. If normal Team Preview has already been removed, Partial Preview is a no-op and is not eligible to be added later. <b>Partial Preview is also ineligible while Open Preparation is already active</b>, because Open Preparation's earlier Party Reveal has already exposed every locked Pokémon identity.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Public Inventory

<b>Effect:</b> Each player's current <b>consumable Token inventory</b> is public information for the Gym. Acquisitions and expenditures update the visible information normally.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Open Leads

<b>Effect:</b> After Team Preview and after any legal post-preview Battle Party changes are complete, every player secretly chooses <b>1 lead Pokémon for the Gym</b>. All five leads are revealed simultaneously. That Pokémon is locked as that trainer's lead for <b>every Rival Battle that Gym</b> and must be included in any smaller per-battle Battle Lineup required by another format modifier.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Post-Preview Battle-Structure Order

When multiple legal effects change the trainer's battle structure after Team Preview, use this order unless a specific effect explicitly overrides it:

1. <b>Finalize Battle Party</b> from any larger Team Lock Pool, such as Late Registration's 8 → 6 selection.
2. <b>Resolve legal post-preview replacements</b>, such as Free Agency.
3. <b>Lock any Gym-wide lead requirement</b>, such as Open Leads. The locked lead must remain in every later Battle Lineup.
4. <b>Choose per-battle Battle Lineups</b> when a format requires a subset of the Battle Party, such as Short Match's 4v4 lineups.
5. Begin Rival Battles.

## Victory Road

### Equal Road

<b>Effect:</b> Victory Road placement weighting is suspended this Gym. Every player uses the same neutral/base Gate and reward odds regardless of Gym Placement.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Gate Spotlight

<b>Effect:</b> Randomly choose <b>1 currently open eligible Victory Road Gate</b>. Its normal Gate-selection weight is <b>doubled</b> for this Gym.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Detour

<b>Effect:</b> Randomly choose <b>1 currently open eligible Victory Road Gate</b>. Its normal Gate-selection weight is <b>halved</b> for this Gym.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Golden Road

<b>Effect:</b> The normal <b>15% Shiny chance on each full Victory Road roll is doubled to 30%</b> this Gym.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

### Road Toll

<b>Effect:</b> After a player's personal Victory Road Gate result(s) are rolled, that player may pay <b>\$2,000</b> to reroll <b>1 chosen personal Gate result</b> once. The replacement result must be accepted in that slot. If Victory Road Festival produced two personal Gates, Road Toll rerolls only one of the two and the player still chooses normally among the resulting legal options.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Facility & Action-Phase Rules

### Loyalty Program

<b>Effect:</b> Each player's <b>second visit to the same eligible facility</b> this Gym gains <b>\$1,000 location-specific credit</b> usable during that visit. Eligible facilities are <b>Battle Frontier, Graveyard, Game Corner, Ranger Base, and Pokémon Center</b>. Routes and Department Store are not eligible. The credit follows that facility's normal spending restrictions, cannot create cash back, and expires unused if the visit contains no qualifying cash spend.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### City Pass

<b>Effect:</b> The first qualifying cash purchase or paid service each player completes at up to <b>three different eligible facilities</b> this Gym is <b>\$500 cheaper</b>. Eligible facilities are <b>Battle Frontier, Graveyard, Game Corner, Ranger Base, and Pokémon Center</b>. The <b>Department Store and Routes are not eligible</b>. The discount cannot reduce a transaction below \$0.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Shared Price-Modifier Order

When multiple effects modify the same cash price, resolve them in this order unless a specific effect explicitly overrides it:

1. <b>Facility-specific replacement / percentage pricing</b> — establish the transaction's modified facility price first, such as Center Subsidy, Rescue Week, Department Store VIP, Clearance, or another written percentage/replacement rule.
2. <b>Global flat price changes</b> — apply effects such as Cost of Living or Sale Week.
3. <b>Transaction-specific discounts / credits</b> — apply effects such as City Pass or Loyalty Program last.

A transaction can never be reduced below <b>\$0</b> and excess discount/credit never becomes cash back.

### Public Transit

<b>Effect:</b> After a player visits <b>3 different non-Route Action locations</b> during this Gym, they immediately regain <b>1 Action</b>. Each player may trigger Public Transit once.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Rescue Week

<b>Effect:</b> Pokémon Center restoration costs for eligible recently released Pokémon are <b>50% lower</b> this Gym.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Seller's Market

<b>Effect:</b> Department Store resale value improves from <b>75% to 100%</b> this Gym <b>only for eligible TMs and Items the player already owned at Gym Start</b>. Anything acquired during the current Gym uses the normal resale rate and all normal final-sale restrictions. This prevents discounted same-Gym purchases from being resold for profit.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Research Breakthrough

<b>Effect:</b> The Battle Frontier's normal chance for a visit to upgrade an offer into a <b>rare Training Offer is doubled</b> this Gym.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Intensive Training

<b>Effect:</b> Battle Frontier Daycare training grants <b>+4 levels instead of +3</b> this Gym. Other Daycare benefits remain normal.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Dark Moon

<b>Effect:</b> Graveyard sacrifices are treated as <b>one reward-quality step higher</b> when determining their sabotage / negative-effect offer quality, <b>capped at the Graveyard's highest normal reward-quality tier</b>. This changes reward quality, not the Pokémon's actual sacrifice value or identity.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

## Routes & Acquisition

### Trail Closure

<b>Effect:</b> Randomly close <b>1 eligible Route</b> for the Gym. The closed Route cannot be selected for Route Actions or encounter generation while this Modifier is active. Other Routes remain normal. A Route already specifically buffed by <b>Route Festival</b> is not an eligible Trail Closure target.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

### Explorer's Luck

<b>Effect:</b> Each player's first normal Route encounter this Gym reveals <b>2 encounter candidates from that Route instead of 1; choose 1</b> to become the pending encounter result. Both candidate identities are revealed. The unchosen candidate is not acquired or consumed. If it is a permanent resident, it stays in its Route slot and remains <b>revealed</b>; if it came from a temporary encounter overlay, it remains or expires according to that overlay's normal rules.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Uncommon

### Discovery Bonus

<b>Effect:</b> The first time each player permanently acquires a species they did not previously own this Gym, gain <b>+\$1,000</b>.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

### Route Festival

<b>Effect:</b> Randomly choose <b>1 currently open eligible Route</b>. Every normal Action spent exploring that Route grants <b>2 free encounters instead of 1</b> for this Gym. A Route already closed by Trail Closure cannot be selected.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Rare

### Catch & Release

<b>Effect:</b> A Pokémon permanently acquired during this Gym may be immediately released for <b>\$1,000</b> instead of simply being discarded. Each acquisition may use this option only once.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 1+  
</p>

<b>Frequency:</b> Common

## Battle Formats

### Short Match

<b>Effect:</b> Rival Battles are <b>4v4</b> instead of 6v6. Under otherwise-normal structure, each player still uses a 6-Pokémon Team Lock Pool / Battle Party, then chooses a <b>4-Pokémon Battle Lineup</b> from that Party for each Rival Battle.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Rare

### Long Match

<b>Effect:</b> Rival Battles are <b>8v8</b> instead of 6v6. Each player uses an <b>8-Pokémon Team Lock Pool, 8-Pokémon Battle Party, and 8-Pokémon Battle Lineup</b> for the Battle Phase.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+ and only if every player can legally field 8 eligible Pokémon after all active rules are applied  
</p>

<b>Frequency:</b> Rare

### Open Teamsheets

<b>Effect:</b> At Team Preview, the <b>Moves, Ability, and held item</b> of every Pokémon that is actually revealed by the current Team Preview rules are revealed to all players. A Pokémon kept hidden by Partial Preview or another stronger information-hiding effect remains fully hidden; Hidden Information suppresses the normal Team Preview entirely.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Very Rare

### Level Equalizer

<b>Effect:</b> Every Pokémon used in the Battle Phase is temporarily treated as <b>Level 100</b> for this Gym. Actual stored Pokémon levels are unchanged.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 3+  
</p>

<b>Frequency:</b> Rare

## Modifier-Meta Effects

### Rule Echo

<b>Effect:</b> Randomly choose <b>1 other active one-Gym Modifier</b>. Carry that same Modifier instance, including any already-rolled parameters or targets that remain meaningful, into the next Gym. At the next Gym opening, recheck its normal legality and eligibility against the new game state. If the carried instance cannot legally function, it expires without replacement. Otherwise it remains active for that Gym and then expires normally unless another effect extends it again. Rule Echo itself does not echo.

<p>
<b>Duration:</b> Immediate extension effect  
</p>

<p>
<b>Eligibility:</b> Gym 4+ and requires at least 1 other eligible one-Gym Modifier  
</p>

<b>Frequency:</b> Very Rare

## Removed / Held From Round 2 Batch B

- <b>First Blood</b> — removed; too much overlap with other Battle reward incentives.
- <b>Participation Award</b> — removed; plain +\$1,000 payout overlapped existing simple cash effects.
- <b>Bounty Board</b> — removed.
- <b>Winning Streak</b> — held out of the live catalog for now; not approved strongly enough to keep.
- <b>No Switching</b> — removed.
- <b>Early Expiration</b> — removed.
- <b>Chain Reaction</b> — removed; guaranteeing another Modifier is not interesting enough to justify being a Modifier itself.
- <b>Stabilizer</b> — removed. Its intended effect was to stop the saturation loop immediately when rolled, but a Modifier whose primary effect is simply preventing further Modifiers was not compelling enough to keep.
- <b>Item Draft</b> — removed as a duplicate of <b>Item Rental</b>.
- <b>Road Insurance</b> — removed; <b>Road Toll</b> keeps the optional Gate-reroll concept and adds a cash decision.
- <b>Victory Bonus</b> — removed because unconditional +\$1,000 overlapped the catalog's existing simple cash rewards.
- <b>Chaos Pay</b> — removed as a duplicate of <b>Modifier Jackpot</b>.

# Website Implementation & Logging

The canonical implementation/telemetry handoff for Gym Modifiers is maintained in <mention url="https://app.notion.com/p/3deee8471dea8138b2ebc7ee682e94c8">11.A Modifier Implementation & Logging Spec</mention>. The website should implement the current catalog and numbers as written here, and record enough structured resolution data to support later balance audits from real play.

<page url="https://app.notion.com/p/3deee8471dea8138b2ebc7ee682e94c8">
11.A Modifier Implementation & Logging Spec
</page>

# Late Catalog Addition — Type Specialization

## Type Specialization

<b>Effect:</b> Roll 1 Pokémon type. Every Battle Party Pokémon that has the rolled type as part of its normal legal pre-battle typing may use <b>any otherwise-legal Move of the rolled type</b>, even if that Move is not normally in that Pokémon's movepool. This expanded access applies <b>only to the rolled type</b> and does not extend to the Pokémon's other type(s).

Example: if <b>Water</b> is rolled, Swampert may use any otherwise-legal Water-type Move, but gains no expanded Ground-type movepool from this Modifier. If <b>Ground</b> is rolled, the reverse applies.

Temporary off-learnset Move access created by Type Specialization is treated as <b>injected/custom Move access</b> for Move Embargo, No-op Eligibility, and normal hard-forbidden Move interactions. Terastallization or other in-battle type changes do not create eligibility for the expanded movepool; qualification is checked from the Pokémon's legal pre-battle typing.

<p>
<b>Duration:</b> 1 Gym  
</p>

<p>
<b>Eligibility:</b> Gym 2+  
</p>

<b>Frequency:</b> Uncommon

<b>Catalog count update:</b> Type Specialization raises the live implementation catalog to <b>148 Modifiers</b>: <b>43 Common / 63 Uncommon / 38 Rare / 4 Very Rare</b>. This supersedes the earlier 147-entry post-audit count snapshot.
</content>
</page>
