> **Authority: IMPORTED RULES REFERENCE**
> Fetched for E1 on 2026-11-20. Connector reports source revision 2026-11-01. Explicit user rulings supersede this reference.

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3dcee8471dea81bfb5c3ef142cc67f2e as of 2026-11-01T16:04:04.371Z:
<page url="https://app.notion.com/p/3dcee8471dea81bfb5c3ef142cc67f2e">
<ancestor-path></ancestor-path>
<properties>
{"title":"10. Gym Events"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🔒" color="green_bg">
<b>IMPLEMENTATION LOCKED — The Gym Event catalog, timing windows, Event families, Pressure engine, pacing corrections, and implementation values are finalized for the current ruleset.</b> Future changes require an explicit rules revision rather than implementation-time interpretation.
</callout>

<callout icon="🎲" color="purple_bg">
<b>Gym Events</b> are dedicated league-wide occurrences that create a special resolution window. Unlike Gym Modifiers, an Event interrupts normal flow or creates a procedure that the table must actively resolve.
</callout>

# Event vs. Gym Modifier

Use the following test:

- If the effect can simply appear on the Gym screen and normal play continues under it, it is a <b>Gym Modifier</b>.
- If the game pauses or creates a dedicated resolution procedure for the table, it is a <b>Gym Event</b>.

Event classification describes <b>how the effect resolves</b>, not how powerful it is or how long its consequences last.

# Event Timing

Events do not all resolve at the same point in the Gym.

## Gym-Opening / Immediate Events

Ban List, Clear Smog, Pandaemonium, Great Reset, Rival Contest, City Development, Draft Night, Promotion, Perk Shuffle, Class Shuffle, Final Cut, and Roster Roulette normally resolve during the Gym-opening Event window when triggered.

## Post-Battle / Post-Payout Events

- <b>The Purge</b> resolves after the Battle Phase and Battle Payout because it acts on the Party that was just used.
- <b>Pokémon Auction</b> resolves after Battle Payout so all players have their current cash available for bidding.

## Special Timing

- <b>Victory Road Choice</b> is rolled and announced through the normal Event engine, but its reward procedure is deferred until the <b>post-Battle Victory Road window</b>, after Gym Placement is known. It resolves when each player's normal base Victory Road reward would resolve.

More than one Event may trigger in the same Gym. Events are not capped at one per Gym.

# Multiple Events

When multiple Events trigger, each resolves in the timing window appropriate to that Event. Events from the same family naturally reduce the chance of further related Events through the Event Pressure system, but additional Events can still occur when their Pressure remains high enough.

# Event Families

Families control the broad rhythm of related Events. They are not rolled separately; each family modifies the Pressure of the Events inside it.

<table fit-page-width="true" header-row="true">
<tr>
<td>
Family
</td>
<td>
Events
</td>
<td>
Role
</td>
</tr>
<tr>
<td>
<b>Meta Correction</b>
</td>
<td>
Ban List, Clear Smog, Pandaemonium, The Purge, Great Reset
</td>
<td>
Controls long-term power growth, entrenched pieces, and competitive escalation.
</td>
</tr>
<tr>
<td>
<b>Opportunity</b>
</td>
<td>
Rival Contest, City Development, Victory Road Choice
</td>
<td>
Creates positive league-wide opportunities, rewards, or agency.
</td>
</tr>
<tr>
<td>
<b>Acquisition</b>
</td>
<td>
Draft Night, Pokémon Auction
</td>
<td>
Adds meaningful Pokémon acquisition moments without clustering them too heavily.
</td>
</tr>
<tr>
<td>
<b>Identity</b>
</td>
<td>
Promotion, Perk Shuffle, Class Shuffle
</td>
<td>
Changes or refreshes trainer identity systems.
</td>
</tr>
<tr>
<td>
<b>Roster Turnover</b>
</td>
<td>
Final Cut, Roster Roulette
</td>
<td>
Creates ownership movement and roster disruption.
</td>
</tr>
</table>

# Current Event Catalog

## Ban List

Players complete the normal Ban Point ballot. The result permanently updates the <b>Universal Ban List</b>.

Ban List is Rival Saga's primary long-term competitive power-control Event. It is unavailable during Gyms 1–2.

## Clear Smog

Every player receives 1 Clear Smog and secretly targets 1 Pokémon owned by another player. Targets are revealed simultaneously.

A targeted Pokémon loses all eligible permanent development removed by Clear Smog, including applicable Levels/development, Battle Certification or Badge reductions, custom or injected Moves, custom or injected Abilities, and other eligible permanent Pokémon buffs.

Duplicate targets overlap; additional Clear Smogs on the same Pokémon do not create additional removals after the first resolution.

## Pandaemonium

A league-wide mass Ban ballot using the normal Ban Point system is followed by direct Unbans. Pandaemonium functions as a chaotic alternative form of meta correction rather than a normal Ban List.

It is unavailable during Gyms 1–2.

## The Purge

The Purge affects the Pokémon used in the immediately preceding Battle Phase. It resolves after Battle Payout using the canonical Purge procedure. <b>No Pokémon can be shielded or exempted</b>, including by Substitute, Immunity-style protections, Classes, Perks, or Items. There is <b>no response window</b> at announcement or resolution; no effect can negate, delay, redirect, or otherwise prevent The Purge. All eligible Pokémon that participated in the preceding Battle Phase are subject to its unrecoverable release.

It is unavailable during Gyms 1–2.

## Great Reset

Randomly select 1 of the following reset groups and apply that reset league-wide according to the Event procedure:

- <b>Level Reset</b>
- <b>Certification / Badge Reduction Reset</b>
- <b>Pokémon Buff Reset</b>

The reset category is random; no player chooses which category occurs.

## Rival Contest

Rival Contest is a five-round secret Pokémon contest.

Each round:

1. Reveal one Contest category.
2. Every player privately submits 1 eligible Pokémon.
3. Reveal all five submitted Pokémon simultaneously.
4. Every player privately votes for one Pokémon they do not own.
5. Keep all votes hidden until the entire Contest ends.

All <b>25 votes</b> across the five rounds count toward final standings. Ties use <b>dense ranking</b>: for example, 1 / 1 / 2. Every tied player receives the full reward for that placement.

### Rival Contest Rewards

<table fit-page-width="true" header-row="true">
<tr>
<td>
Placement
</td>
<td>
Reward
</td>
</tr>
<tr>
<td>
<b>1st</b>
</td>
<td>
\$10,000 + 1 Move / Ability Injection + 1 random Pokémon 2 tiers above the current Battle Tier
</td>
</tr>
<tr>
<td>
<b>2nd</b>
</td>
<td>
\$7,500 + 1 Move / Ability Injection
</td>
</tr>
<tr>
<td>
<b>3rd</b>
</td>
<td>
\$5,000 + STAB Injection
</td>
</tr>
<tr>
<td>
<b>4th</b>
</td>
<td>
\$3,000
</td>
</tr>
<tr>
<td>
<b>5th</b>
</td>
<td>
\$3,000
</td>
</tr>
</table>

Contest categories may mix competitive statistics, long-term history, flavor, and comedy. Examples include <b>The Real MVP</b>, <b>Most Wins</b>, <b>Most Deaths</b>, and lowest-tier Pokémon still seeing meaningful use.

## City Development

The table votes or chooses which temporary Action Phase facility, facility upgrade, or city privilege becomes available.

The <b>Event</b> is the league-wide decision procedure. The resulting facility or privilege is then treated as a <b>Gym Modifier</b> for its written duration.

## Victory Road Choice

Victory Road Choice modifies each player's <b>normal base Victory Road reward</b> for that Gym while still producing only <b>1 final reward</b>.

During the post-Battle Victory Road window, after Gym Placement is known:

1. Each player chooses <b>1 Victory Road Gate</b> that is normally eligible for their current Gym Placement instead of making the normal first Gate spin.
2. Resolve that Gate's <b>single normal placement-specific sub-spin</b>.
3. The resulting slice is that player's Victory Road reward.

Players do <b>not</b> generate several complete Victory Road outcomes and choose between them. Victory Road Choice moves the choice to the <b>Gate</b> while preserving the normal one-result reward structure.

Any <b>additional Victory Road rolls</b> granted by another effect are separate from the modified base reward and resolve normally unless that effect explicitly says otherwise.

## Draft Night

Resolve an immediate shared Pokémon draft. Draft Night does not require players to have cash available and therefore normally resolves immediately when triggered.

## Pokémon Auction

Special Pokémon are offered in a league-wide auction. Auction lots may include Pokémon with upgrades, buffs, or unusual customization according to the Event's generated lot rules.

The Auction resolves <b>after Battle Payout</b> so current cash is available. Pokémon Auction is unavailable during Gym 9.

## Promotion

Players receive unusual agency to <b>choose</b> their new eligible Trainer Classes instead of randomly rerolling them. The chosen Class permanently replaces the previous Class according to normal Class eligibility rules.

## Perk Shuffle

Every player rerolls all active non-consumable Perks into random eligible Perks of the same tier, preserving their current tier counts.

## Class Shuffle

Every player randomly rolls a new eligible Trainer Class. Resolve all participating Class changes as one simultaneous shuffle under Chapter 9.

The participating players' old Classes are temporarily released from the occupied pool, so one player may roll a Class that another player just had. However, each player must receive a Class <b>different from their own pre-shuffle Class</b>, and the final set of Classes must contain no duplicates.

Each finalized Class permanently replaces that player's previous Class and begins a fresh normal Class lifetime.

## Final Cut

Random Pokémon from player Parties are placed <b>at risk</b>; players do not choose which Pokémon enter the endangered pool.

Players then draft which endangered Pokémon are saved or acquired. Pokémon left unresolved at the end face the Event's removal or release consequence.

Final pool-size and draft-order implementation values may be stored with the Event resolver rather than inferred from this summary.

## Roster Roulette

Take the 30 Pokémon brought to the relevant Battle Phase — 6 per player — and randomly shuffle them into <b>5 new groups of 6</b>. Redistribute those groups using the neutral Event distribution procedure.

The Event version does not use the Victory Road roller-first advantage.

# Pressure System

<callout icon="⚙️" color="gray_bg">
The Pressure system is an internal pacing engine. Players do not need to calculate it during normal play, but these values are part of the official implementation reference.
</callout>

There is <b>no Heat gate</b>. Every Event owns one persistent Pressure value and belongs to one family with one persistent Family Multiplier.

- Pressure and Family Multipliers <b>do not reset at Series boundaries</b>.
- At the beginning of a new Saga, an Event starts at a random value inside its own post-fire reset range.
- Each Gym, every Event gains a random amount from its Growth range, including Events that are temporarily ineligible.
- Each family recovers by a random amount each Gym up to its cap.
- Eligible Events are evaluated in randomized order.
- Multiple Events may trigger in the same Gym.

## Trigger Formula

<code>Trigger Chance = clamp((Event Pressure × Family Multiplier × Pacing Multiplier) / 100, 0, 0.92)</code>

The maximum trigger chance for a single check is <b>92%</b>.

When an Event fires:

1. Reset that Event's Pressure to a random value from its Reset range.
2. Reset its Family Multiplier to a random value from that family's post-fire range.
3. Continue evaluating remaining Events; later Events from that family use the newly cooled multiplier.

# Pressure-Only Pacing Control

This pacing correction performs the useful anti-drought and anti-storm job that Heat previously handled without adding a separate gate.

## Drought Correction

Only the single eligible Event with the highest <code>Pressure × Family Multiplier</code> receives the drought boost:

- After <b>3 consecutive Event-less Gyms:</b> ×1.8
- After <b>4 consecutive Event-less Gyms:</b> ×25
- After <b>5+ consecutive Event-less Gyms:</b> ×100

## Storm Correction

Applied to all eligible Events:

- After <b>3 consecutive Gyms containing at least 1 Event:</b> ×0.55
- After <b>4 consecutive Event Gyms:</b> ×0.03
- After <b>5+ consecutive Event Gyms:</b> ×0.0005

These are multipliers, not hard guarantees or cooldowns.

# Family Implementation Values

<table fit-page-width="true" header-row="true">
<tr>
<td>
Family
</td>
<td>
Recovery / Gym
</td>
<td>
Post-Fire Multiplier Reset
</td>
<td>
Cap
</td>
</tr>
<tr>
<td>
Meta
</td>
<td>
0.07–0.11
</td>
<td>
0.52–0.68
</td>
<td>
1.25
</td>
</tr>
<tr>
<td>
Opportunity
</td>
<td>
0.07–0.11
</td>
<td>
0.55–0.72
</td>
<td>
1.25
</td>
</tr>
<tr>
<td>
Acquisition
</td>
<td>
0.08–0.12
</td>
<td>
0.48–0.66
</td>
<td>
1.28
</td>
</tr>
<tr>
<td>
Identity
</td>
<td>
0.07–0.11
</td>
<td>
0.55–0.72
</td>
<td>
1.25
</td>
</tr>
<tr>
<td>
Roster
</td>
<td>
0.08–0.12
</td>
<td>
0.50–0.68
</td>
<td>
1.28
</td>
</tr>
</table>

# Event Implementation Values

<table fit-page-width="true" header-row="true">
<tr>
<td>
Event
</td>
<td>
Family
</td>
<td>
Growth / Gym
</td>
<td>
Post-Fire Reset
</td>
<td>
Target / 9 Gyms
</td>
</tr>
<tr>
<td>
Ban List
</td>
<td>
Meta
</td>
<td>
2.752291–3.166614
</td>
<td>
11.023960–14.131385
</td>
<td>
\~1.65
</td>
</tr>
<tr>
<td>
Clear Smog
</td>
<td>
Meta
</td>
<td>
0.145663–0.188148
</td>
<td>
0.523477–0.842115
</td>
<td>
\~0.26
</td>
</tr>
<tr>
<td>
Pandaemonium
</td>
<td>
Meta
</td>
<td>
0.145916–0.193424
</td>
<td>
0.487801–0.784724
</td>
<td>
\~0.24
</td>
</tr>
<tr>
<td>
The Purge
</td>
<td>
Meta
</td>
<td>
0.147174–0.195091
</td>
<td>
0.492006–0.791488
</td>
<td>
\~0.24
</td>
</tr>
<tr>
<td>
Great Reset
</td>
<td>
Meta
</td>
<td>
0.140950–0.180025
</td>
<td>
0.427386–0.793716
</td>
<td>
\~0.265
</td>
</tr>
<tr>
<td>
Rival Contest
</td>
<td>
Opportunity
</td>
<td>
0.232957–0.286422
</td>
<td>
0.687413–1.222068
</td>
<td>
\~0.40
</td>
</tr>
<tr>
<td>
City Development
</td>
<td>
Opportunity
</td>
<td>
0.168914–0.210893
</td>
<td>
0.574709–0.924532
</td>
<td>
\~0.33
</td>
</tr>
<tr>
<td>
Victory Road Choice
</td>
<td>
Opportunity
</td>
<td>
0.144660–0.181151
</td>
<td>
0.399118–0.741219
</td>
<td>
\~0.30
</td>
</tr>
<tr>
<td>
Draft Night
</td>
<td>
Acquisition
</td>
<td>
0.265904–0.323176
</td>
<td>
0.736349–1.309065
</td>
<td>
\~0.45
</td>
</tr>
<tr>
<td>
Pokémon Auction
</td>
<td>
Acquisition
</td>
<td>
0.252157–0.311991
</td>
<td>
0.769293–1.367633
</td>
<td>
\~0.41
</td>
</tr>
<tr>
<td>
Promotion
</td>
<td>
Identity
</td>
<td>
0.156992–0.197610
</td>
<td>
0.464207–0.825257
</td>
<td>
\~0.32
</td>
</tr>
<tr>
<td>
Perk Shuffle
</td>
<td>
Identity
</td>
<td>
0.127387–0.164977
</td>
<td>
0.365455–0.678702
</td>
<td>
\~0.29
</td>
</tr>
<tr>
<td>
Class Shuffle
</td>
<td>
Identity
</td>
<td>
0.055324–0.074618
</td>
<td>
0.153568–0.318950
</td>
<td>
\~0.17
</td>
</tr>
<tr>
<td>
Final Cut
</td>
<td>
Roster
</td>
<td>
0.242787–0.295080
</td>
<td>
0.672333–1.195259
</td>
<td>
\~0.43
</td>
</tr>
<tr>
<td>
Roster Roulette
</td>
<td>
Roster
</td>
<td>
0.067914–0.091391
</td>
<td>
0.205419–0.381493
</td>
<td>
\~0.20
</td>
</tr>
</table>

# Expected Long-Run Rhythm

The locked calibration targets approximately <b>5.94 Event instances per 9 Gyms</b>, or about <b>53.5 Event instances across an 81-Gym Saga</b>.

Approximate family frequency per 9 Gyms:

- <b>Meta Correction:</b> 2.65
- <b>Opportunity:</b> 1.03
- <b>Acquisition:</b> 0.85
- <b>Identity:</b> 0.78
- <b>Roster Turnover:</b> 0.63

The final calibration intentionally makes Ban List the backbone of Meta Correction while still allowing Pandaemonium, Purge, Great Reset, and Clear Smog to supplement permanent meta control.

# Gym Modifier Interaction

Gym Modifiers may manipulate Event Pressure without forcing an Event outright.

- <b>Event Forecast</b> modifies the effective Pressure of one named Event for that Gym.
- <b>Family Forecast</b> modifies the effective Pressure of all Events in one family for that Gym.

Use the current canonical Gym Modifier text for their exact multipliers and eligibility. Those Modifier values are separate from the locked Event-engine values above.
</content>
</page>
