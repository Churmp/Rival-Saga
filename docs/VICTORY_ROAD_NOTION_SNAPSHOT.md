# Victory Road — Notion source snapshot

> Authority: SOURCE SNAPSHOT. The finished Notion rulebook remains canonical. Captured 2026-09-27. This reference does not establish implementation completion.

Historical capture: V0's [2026-11-21 source snapshot](sources/victory-road-v0.json) supersedes this for current implementation. In particular, the Token Gate table below is obsolete; current rules require the persistent 12-space wheel. See [V0 reconciliation](../VICTORY_ROAD_V0_STATUS.md).


## 12.1 Victory Road Qualification

Source: https://app.notion.com/p/3ceee8471dea810f932bd30a26756950?pvs=204

# Base Qualification
After every Gym, **every trainer receives 1 full Victory Road roll** once Gym Placement is known.
Gym Placement changes that trainer's eligible Gates and later reward weighting; it does not determine whether the trainer receives the base roll.
# Champion Gym
The **Champion Gym follows the normal Victory Road rule**. Every trainer still receives 1 base Victory Road roll after the Champion Gym unless another explicit effect modifies the number of rolls.
# Additional Rolls
Specific rewards and effects may grant additional Victory Road rolls. Each additional full roll resolves normally through **Gate selection → Gate sub-spin → reward resolution** unless its source says otherwise. Each full roll also receives its normal independent **Shiny check**.

## 12.2 Placement & Reward Chances

Source: https://app.notion.com/p/3ceee8471dea81319fe8e61016f40930?pvs=204

# Placement & Reward Chances
Victory Road is a **post-Battle Phase reward system** whose available Gates and reward quality are influenced by **Gym Placement**.
# Gate Eligibility by Gym Placement
Placement first determines which Gates may appear on the player's first Victory Road spin.
## 1st Place
Eligible Gates:
- Training
- Discovery
- Mastery
- Token
- City
- Identity
- Sanctuary
- Format
**Control, Roster, Risk, and Chaos are not available to 1st Place.**
## 2nd–3rd Place
Eligible Gates:
- All 1st-Place Gates
- Control
- Roster
- Risk
**Chaos is not available to 2nd or 3rd Place.**
## 4th–5th Place
All **12 Gates** are eligible, including **Chaos**.
# Placement Philosophy
- Lower Gym placements receive better access to disruptive, comeback-oriented, and high-variance Gates.
- Higher placements retain access to strong personal progression and premium rewards, but not every comeback/disruption category.
- Placement may also affect the **sub-spin inside an eligible Gate**.
- Gate eligibility and slice weighting are separate balance layers.
- Placement changes probability/access; it does not rewrite a reward's effect unless that reward explicitly scales by placement.
# Locked Gate Probabilities
These are the official base first-spin probabilities by **Gym Placement**. A dash means the Gate is not eligible for that placement.
<table fit-page-width="true" header-row="true">
<tr>
<td>Gate</td>
<td>1st</td>
<td>2nd</td>
<td>3rd</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>Training</td>
<td>18%</td>
<td>14%</td>
<td>11%</td>
<td>8%</td>
<td>6%</td>
</tr>
<tr>
<td>Discovery</td>
<td>17%</td>
<td>14%</td>
<td>12%</td>
<td>9%</td>
<td>8%</td>
</tr>
<tr>
<td>Mastery</td>
<td>5%</td>
<td>7%</td>
<td>9%</td>
<td>10%</td>
<td>10%</td>
</tr>
<tr>
<td>Token</td>
<td>15%</td>
<td>12%</td>
<td>10%</td>
<td>8%</td>
<td>6%</td>
</tr>
<tr>
<td>City</td>
<td>14%</td>
<td>11%</td>
<td>9%</td>
<td>8%</td>
<td>6%</td>
</tr>
<tr>
<td>Identity</td>
<td>8%</td>
<td>9%</td>
<td>9%</td>
<td>8%</td>
<td>7%</td>
</tr>
<tr>
<td>Sanctuary</td>
<td>14%</td>
<td>11%</td>
<td>9%</td>
<td>8%</td>
<td>7%</td>
</tr>
<tr>
<td>Control</td>
<td>—</td>
<td>5%</td>
<td>8%</td>
<td>10%</td>
<td>10%</td>
</tr>
<tr>
<td>Roster</td>
<td>—</td>
<td>4%</td>
<td>7%</td>
<td>10%</td>
<td>12%</td>
</tr>
<tr>
<td>Format</td>
<td>9%</td>
<td>8%</td>
<td>8%</td>
<td>7%</td>
<td>7%</td>
</tr>
<tr>
<td>Risk</td>
<td>—</td>
<td>5%</td>
<td>8%</td>
<td>9%</td>
<td>11%</td>
</tr>
<tr>
<td>Chaos</td>
<td>—</td>
<td>—</td>
<td>—</td>
<td>5%</td>
<td>10%</td>
</tr>
<tr>
<td>**Total**</td>
<td>**100%**</td>
<td>**100%**</td>
<td>**100%**</td>
<td>**100%**</td>
<td>**100%**</td>
</tr>
</table>
Placement-specific slice probabilities are locked on the individual Gate pages. Gate probability and slice probability are separate layers: first roll the Gate using this table, then use that placement's sub-spin inside the selected Gate.

## 12.3 Gates

Source: https://app.notion.com/p/3ceee8471dea81659e12d736503dc049?pvs=204

<callout icon="🔒" color="green_bg">
	**IMPLEMENTATION LOCKED — All 12 Victory Road Gates, their approved slice pools, placement eligibility, and placement-specific distributions are finalized.** Individual Gate pages hold the canonical effect text and probability tables.
</callout>
## Gate Structure
Victory Road uses a **two-spin system**:
1. First spin selects a Victory Gate.
2. Second spin selects a slice from that Gate.
Lower placements receive stronger odds both when selecting a Gate and within that Gate's sub-spin. **Gate and slice distributions are locked for implementation.** A future effect may allow a player to choose a Gate, but that player still uses their placement-specific sub-spin.
## Design Rules
- Gates are thematic promises, not strict filing categories. Useful overlap is allowed.
- Rough target: **about 10 strong slices per Gate**. Do not add filler just to hit a number.
- Strong effects should usually be balanced with **rarity, eligibility, cost, duration, charges, restrictions, or consequences** rather than being made boring.
- Premium Gates can simply appear less often on the first spin. **Mastery** is the clearest example.
- Lower placements should have better access to premium/transformative outcomes; 1st and 2nd can still high-roll at lower odds.
## Status Key
✅ Approved/locked · 🟡 Working/strong direction · 🟠 Open rule/balance detail · ⚪ Not yet reviewed
---
<page url="https://app.notion.com/p/3cfee8471dea813b925aff04ee29eb7b">12.3.1 Training Gate</page>
<page url="https://app.notion.com/p/3cfee8471dea819c8415ea12d396f1fd">12.3.2 Discovery Gate</page>
<page url="https://app.notion.com/p/3cfee8471dea81adb233eb103414d7be">12.3.3 Mastery Gate</page>
<page url="https://app.notion.com/p/3cfee8471dea81809417d9f1f4efaf74">12.3.4 Token Gate</page>
<page url="https://app.notion.com/p/3cfee8471dea817982cac39e7ce5ed55">12.3.5 City Gate</page>
<page url="https://app.notion.com/p/3cfee8471dea8141887efe153622dbce">12.3.6 Identity Gate</page>
<page url="https://app.notion.com/p/3cfee8471dea81288a29cded57533def">12.3.7 Sanctuary Gate</page>
<page url="https://app.notion.com/p/3cfee8471dea8161925ac0a4d14fd5b4">12.3.8 Control Gate</page>
<page url="https://app.notion.com/p/3cfee8471dea819da9c2db0cd6026fa0">12.3.9 Roster Gate</page>
<page url="https://app.notion.com/p/3cfee8471dea8112917dc274707626b0">12.3.10 Format Gate</page>
<page url="https://app.notion.com/p/3cfee8471dea81a9863fef732216c46b">12.3.11 Risk Gate</page>
<page url="https://app.notion.com/p/3cfee8471dea8187b1a2ec5921088a83">12.3.12 Chaos Gate</page>
<page url="https://app.notion.com/p/3cfee8471dea81c78d59f91bc004baf5">12.3.A Cross-Gate Decisions</page>

## 12.4 First Spin

Source: https://app.notion.com/p/3ceee8471dea8185a459f6c51a1eb8d0?pvs=204

# First Spin — Gate Selection
Whenever a player receives a Victory Road roll, the first spin selects **which Victory Road Gate** the reward will come from.
# Procedure
1. Determine the player's current **Gym Placement** for the Victory Road result.
2. Build that placement's eligible Gate pool under **12.2 Placement & Reward Chances**.
3. Apply the current placement-specific Gate weights.
4. Spin/select **1 Gate** from that eligible pool.
5. Move to that Gate's **sub-spin** under **12.5**.
# Eligibility Before Probability
A Gate that is not eligible for the player's placement cannot appear merely because it exists in the 12-Gate catalog.
Eligibility is checked before weighting or random selection.
# Gate-Choice Effects
If another effect explicitly lets a player **choose a Gate**, skip the random first-spin selection as instructed by that effect. The chosen Gate must satisfy any eligibility rules imposed by the choosing effect.
Unless the effect also changes the sub-spin, the player still resolves the chosen Gate using the applicable placement-specific sub-spin rules.
# Multiple Victory Road Rolls
Each full Victory Road roll is resolved independently: **Gate selection → Gate sub-spin → reward resolution**.
Base Victory Road qualification is defined in **12.1 Victory Road Qualification**: every trainer receives 1 base full roll after every Gym unless another explicit effect modifies that number.

## 12.5 Gate Sub-Spins

Source: https://app.notion.com/p/3ceee8471dea81ec8137c5abf9d8a59b?pvs=204

# Gate Sub-Spins
After the first Victory Road spin selects a Gate, resolve that Gate's own reward wheel or sub-spin.
# Procedure
1. Open the selected Gate's current approved reward pool.
2. Apply any placement-specific eligibility and weighting rules for that Gate.
3. Roll **1 eligible reward result**.
4. Resolve that result according to its specific text and **12.9 Victory Road Timing & Resolution**.
# Gate Access vs. Slice Access
Being eligible for a Gate does not automatically mean every slice inside that Gate must use identical odds.
Placement-specific sub-spin design may:
- Change slice weights.
- Exclude a slice when its own eligibility rule says so.
- Increase access to stronger comeback or high-variance outcomes for lower placements.
The exact approved slice text controls over generic Gate rules.
# Special Gate Procedures
Some Gates replace the ordinary generic sub-spin with their own procedure. **Token Gate**, for example, uses its completed Token Roulette as the Gate's sub-spin.
When a Gate defines a bespoke resolution procedure, use that procedure rather than adding an unnecessary extra wheel.
# Locked Probability Rules
Exact placement-specific slice weights are now **locked on each individual Gate page**.
The listed percentages are the Gate's base sub-spin weights for that Gym Placement. When a slice is unavailable because of a placement restriction or live eligibility check, remove that slice before rolling and **renormalize the remaining eligible weights** unless the slice's own text specifies a different reroll procedure.
If the game state changes after wheel generation and makes the selected result unusable, follow that slice's specific fallback text.

## 12.6 Shiny Rolls

Source: https://app.notion.com/p/3ceee8471dea813a8513d103d724fe65?pvs=204

# Shiny Rolls
Every **full Victory Road roll** has an independent **15% chance** to also produce a **Shiny unlock**.
The Shiny check is an **overlay on the normal Victory Road result**, not a Gate, slice, replacement reward, or reroll. Resolve the Victory Road Gate and Gate sub-spin normally; if the Shiny check succeeds, the player receives the normal reward **and** the Shiny unlock.
# Shiny Unlock
A Shiny unlock allows the player to choose **1 owned Pokémon** and permanently mark that individual Pokémon as **Shiny**.
The Shiny unlock grants **no additional gameplay reward, Victory Road roll, cash, Token, stat benefit, tier benefit, or battle effect**. Shiny is intentionally a cosmetic bonus layer.
If an effect grants multiple full Victory Road rolls, **each full roll receives its own independent Shiny check** unless that effect explicitly says otherwise.
# Persistence
Shiny identity is cosmetic and permanent to that individual Pokémon. It may persist with that Pokémon through Legacy under normal persistent-identity rules.

## 12.7 Temporary Rewards

Source: https://app.notion.com/p/3ceee8471dea81a994adc0a3a8f46195?pvs=204

# Temporary Victory Road Rewards
A temporary Victory Road reward creates an advantage, privilege, protection, rule change, or resource that expires after its written duration.
# Common Temporary Forms
Temporary rewards may include:
- Additional or improved Action Phase options.
- Temporary access to premium services.
- Extra Actions for a fixed number of Gyms.
- Temporary protection or immunity.
- Temporary Pokémon development or legality changes.
- Gym Modifiers or other future-Gym rules.
- Loans, temporary roster access, or other expiring privileges.
# Duration
Every temporary reward must state **when it begins** and **how long it lasts**.
If measured in Gyms, use the normal phase-anchored duration rules in **7.9 Duration & Expiration** unless the reward gives a more specific timing rule.
# City Gate Direction
City Gate commonly creates temporary Action Phase privileges lasting roughly **3–5 Gyms**, though individual City rewards may use shorter or longer written durations.
A City reward may create a new Action option, improve an existing Action location, or grant a passive Action Phase privilege. It should not be written as bypassing a universal once-per-location rule because no such general rule exists.
# Expiration
When the written duration ends, remove the temporary access or effect without deleting legitimate permanent gains already earned through it unless the reward explicitly says otherwise.

## 12.8 Permanent Rewards

Source: https://app.notion.com/p/3ceee8471dea818396d3d690f7baa8bb?pvs=204

# Permanent Victory Road Rewards
A permanent Victory Road reward changes persistent trainer or Pokémon state and does not expire through normal Gym cleanup.
# Common Permanent Forms
Permanent rewards may include:
- Permanent Pokémon customization.
- Permanent Badge requirement changes such as Battle Certification.
- Permanent roster or ownership changes.
- Persistent trainer identity or Perk changes.
- Permanent Route-state changes.
- Other rewards whose text explicitly says they persist.
# Resolution
A permanent reward takes effect when its Victory Road result resolves unless the slice explicitly gives a later trigger or requires a later choice.
# Pokémon Identity
When a permanent reward is attached to an individual Pokémon, it becomes part of that Pokémon's persistent Rival Saga identity unless the reward explicitly says otherwise.
Qualifying permanent Pokémon identity can survive through Legacy under **Chapter 13**.
# Permanent Does Not Mean Unremovable
Permanent means the effect has no normal expiration. Another legal effect may still remove, replace, reroll, trade, release, cleanse, or otherwise alter it if that later effect explicitly has authority to do so.
For example, permanent added customization can still interact with effects such as Clear Smog or other rules that explicitly remove the relevant persistent state.

## 12.9 Victory Road Timing & Resolution

Source: https://app.notion.com/p/3ceee8471dea8143875fef20c6f1a00b?pvs=204

Victory Road resolves in its own **post-Battle, pre-Shop window**. It begins only after Battle Results and Gym Placement are finalized, End-of-Battle Phase effects have resolved, Battle Payouts have been paid, and any required post-Battle / post-payout resolution that precedes Victory Road is complete.
## Reward Resolution
Victory Road does **not** use one universal reward timing. The selected reward determines when and how it resolves.
- Rewards that grant an immediate benefit should normally **resolve immediately** when won.
- Rewards that create a future effect, duration, debt, protection window, Action privilege, Gym Modifier, or next-Gym rule begin and expire according to their own effect text.
- Permanent rewards take effect when the reward resolves unless the slice explicitly states a later trigger.
- If a reward requires choices, targets, drafts, rerolls, or other resolution steps, complete those steps as part of resolving that Victory Road result unless the effect explicitly creates a later decision window.
The slice's specific text always overrides the general timing rules above.

## 🏋️ 12.3.1 Training Gate

Source: https://app.notion.com/p/3cfee8471dea813b925aff04ee29eb7b?pvs=204

<callout icon="✅" color="green_bg">
	**COMPLETED GATE — Training Gate has 11 approved active slices.**
</callout>
Training Gate covers immediate Pokémon and trainer growth, preparation, investment, and accelerated progression. Training generally favors legal/normal progression; rule-breaking customization belongs more naturally in Mastery.
## Approved Active Slices
1. **Action Replay** — resolve the standard Day Care/Breeder development package 3 times immediately.
2. **Starter Pack** — gain 1 Badge, 1 Extra Encounter, and 2 Rerolls.
3. **Lake of Rage** — gain 2 Rage Candy Bar effects.
4. **Headstart** — +1 Action for the next 2 Gyms.
5. **Battle Certification** — permanently reduce one Pokémon's Badge requirement by 1.
6. **Ace Pass** — one Pokémon ignores its Badge requirement for 2 Gyms.
7. **Fast Track** — treat your personal Natural Battle Tier as 1 tier higher for the next Gym.
8. **Candy Jar** — draw 10 Candies using the approved Candy Jar distribution.
9. **Intensive Training** — one Pokémon gains +5 Levels and 2 legal TM moves.
10. **Power Level** — choose a Fully Evolved Pokémon at least 2 Battle Tiers below the current Natural Battle Tier; it gains +4 Levels per full tier below, with no cap.
11. **Rare Candy XL** — one Pokémon immediately gains +10 Levels.
## Removed During Final Review
- **Level Break** — cut because its proposed versions overlapped other Level rewards or required unnecessary bookkeeping.
- **Sacrifice Training** — cut because releasing an expendable Pokémon made the large Level payoff too easy to access.
## Design Note
Training is allowed to have more than 10 slices when each reward has a distinct progression role. Preserve exciting effects and balance strong Training results through probability, eligibility, duration, or other natural constraints rather than flattening their payoff.
<page url="https://app.notion.com/p/3cfee8471dea81149a35f5af08654a14">12.3.1.1 Action Replay</page>
<page url="https://app.notion.com/p/3cfee8471dea81528e99ebb9f840f938">12.3.1.2 Starter Pack</page>
<page url="https://app.notion.com/p/3cfee8471dea81e19a7adfbfee3027e0">12.3.1.3 Lake of Rage</page>
<page url="https://app.notion.com/p/3cfee8471dea813bbcb4f542c9e98185">12.3.1.4 Headstart</page>
<page url="https://app.notion.com/p/3cfee8471dea81f8b283f079a439ca12">12.3.1.5 Battle Certification</page>
<page url="https://app.notion.com/p/3cfee8471dea812e947ecd3b0b41e99d">12.3.1.6 Ace Pass</page>
<page url="https://app.notion.com/p/3cfee8471dea8140bbe5f0c76ece2330">12.3.1.7 Fast Track</page>
<page url="https://app.notion.com/p/3cfee8471dea81838a61c19ecc92f0e3">12.3.1.8 Candy Jar</page>
<page url="https://app.notion.com/p/3cfee8471dea8189934df81303512cbc">12.3.1.9 Intensive Training</page>
<page url="https://app.notion.com/p/3cfee8471dea814f9d0ced631496ac85">12.3.1.10 Level Break</page>
<page url="https://app.notion.com/p/3cfee8471dea8176942dfff8ca3dfb1b">12.3.1.11 Power Level</page>
<page url="https://app.notion.com/p/3cfee8471dea81b3acc4cacf053f23f2">12.3.1.12 Rare Candy XL</page>
<page url="https://app.notion.com/p/3cfee8471dea81b996a3f3c46d948975">12.3.1.13 Sacrifice Training</page>
## Locked Slice Distribution
These are the normal baseline Training Gate weights by **Gym Placement**.
<table fit-page-width="true" header-row="true">
<tr>
<td>Slice</td>
<td>1st</td>
<td>2nd</td>
<td>3rd</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>Action Replay</td>
<td>15%</td>
<td>13%</td>
<td>11%</td>
<td>9%</td>
<td>8%</td>
</tr>
<tr>
<td>Starter Pack</td>
<td>14%</td>
<td>12%</td>
<td>10%</td>
<td>9%</td>
<td>8%</td>
</tr>
<tr>
<td>Lake of Rage</td>
<td>10%</td>
<td>10%</td>
<td>9%</td>
<td>9%</td>
<td>8%</td>
</tr>
<tr>
<td>Headstart</td>
<td>11%</td>
<td>10%</td>
<td>10%</td>
<td>9%</td>
<td>8%</td>
</tr>
<tr>
<td>Battle Certification</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
<td>9%</td>
<td>8%</td>
</tr>
<tr>
<td>Ace Pass</td>
<td>4%</td>
<td>6%</td>
<td>8%</td>
<td>10%</td>
<td>12%</td>
</tr>
<tr>
<td>Fast Track</td>
<td>3%</td>
<td>5%</td>
<td>7%</td>
<td>9%</td>
<td>11%</td>
</tr>
<tr>
<td>Candy Jar</td>
<td>10%</td>
<td>10%</td>
<td>9%</td>
<td>8%</td>
<td>7%</td>
</tr>
<tr>
<td>Intensive Training</td>
<td>10%</td>
<td>10%</td>
<td>9%</td>
<td>8%</td>
<td>7%</td>
</tr>
<tr>
<td>Power Level</td>
<td>8%</td>
<td>8%</td>
<td>9%</td>
<td>10%</td>
<td>11%</td>
</tr>
<tr>
<td>Rare Candy XL</td>
<td>5%</td>
<td>6%</td>
<td>8%</td>
<td>10%</td>
<td>12%</td>
</tr>
</table>

## 🧭 12.3.2 Discovery Gate

Source: https://app.notion.com/p/3cfee8471dea819c8415ea12d396f1fd?pvs=204

<callout icon="✅" color="green_bg">
	**COMPLETED GATE — Discovery Gate has 10 approved slices with locked placement weights.**
</callout>
Pokémon acquisition and information through the Route/encounter ecosystem. The primary levers are **Reveal, Encounters, Tier, and Choice**.
## Slice Quick Reference
1. **Route Explorer** — gain 3 Extra Encounter Tokens.
2. **Survey Team** — choose 1 Route and reveal all of its remaining hidden residents.
3. **Uncharted Territory** — reveal 5 residents on 1 Route, then immediately encounter 1 of your choice.
4. **Draft Pick** — generate 5 Pokémon 1 Battle Tier above current and choose 1.
5. **Rare Sighting** — generate 3 Pokémon 2 Battle Tiers above current and choose 1.
6. **Lottery Pick** — randomly obtain 1 Pokémon 3 Battle Tiers above current.
7. **Missing Piece** — choose any eligible Pokémon 2 Battle Tiers above current.
8. **Swarm** — reveal 6 random residents from 1 Route and choose 2 to encounter.
9. **Type Radar** — choose a Type, reveal hidden matching Route residents, then add 1 matching resident to your roster.
10. **Deep Expedition** — reveal an entire Route, then encounter 1 resident of your choice.
## Design Note
Acquisition is already exciting. Keep Discovery effects direct and avoid unnecessary bespoke systems. Full Route reveals are acceptable Victory Road-scale rewards.
<page url="https://app.notion.com/p/3cfee8471dea81d5af91cbee51f2cf1a">12.3.2.1 Route Explorer</page>
<page url="https://app.notion.com/p/3cfee8471dea81d89c1ff5aef460026f">12.3.2.2 Survey Team</page>
<page url="https://app.notion.com/p/3cfee8471dea81afab6bc639ac09c2dd">12.3.2.3 Uncharted Territory</page>
<page url="https://app.notion.com/p/3cfee8471dea81cc834ffb120082a34d">12.3.2.4 Draft Pick</page>
<page url="https://app.notion.com/p/3cfee8471dea81ddaac1dbe9e4d7e453">12.3.2.5 Rare Sighting</page>
<page url="https://app.notion.com/p/3cfee8471dea814890b2d034c832da6f">12.3.2.6 Lottery Pick</page>
<page url="https://app.notion.com/p/3cfee8471dea815fb38fcb8f6ecef824">12.3.2.7 Missing Piece</page>
<page url="https://app.notion.com/p/3cfee8471dea8144aeb1cc5e9086ad14">12.3.2.8 Type Radar</page>
<page url="https://app.notion.com/p/3cfee8471dea811d86c3d871b0046edb">12.3.2.9 Swarm</page>
<page url="https://app.notion.com/p/3cfee8471dea81fd8803e43432047ddd">12.3.2.10 Deep Expedition</page>
## Locked Slice Distribution
<table fit-page-width="true" header-row="true">
<tr>
<td>Slice</td>
<td>1st</td>
<td>2nd</td>
<td>3rd</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>Route Explorer</td>
<td>15%</td>
<td>13%</td>
<td>11%</td>
<td>9%</td>
<td>8%</td>
</tr>
<tr>
<td>Survey Team</td>
<td>13%</td>
<td>12%</td>
<td>10%</td>
<td>9%</td>
<td>8%</td>
</tr>
<tr>
<td>Uncharted Territory</td>
<td>14%</td>
<td>12%</td>
<td>11%</td>
<td>10%</td>
<td>8%</td>
</tr>
<tr>
<td>Draft Pick</td>
<td>13%</td>
<td>12%</td>
<td>11%</td>
<td>10%</td>
<td>9%</td>
</tr>
<tr>
<td>Rare Sighting</td>
<td>8%</td>
<td>10%</td>
<td>11%</td>
<td>12%</td>
<td>13%</td>
</tr>
<tr>
<td>Lottery Pick</td>
<td>5%</td>
<td>6%</td>
<td>8%</td>
<td>10%</td>
<td>12%</td>
</tr>
<tr>
<td>Missing Piece</td>
<td>2%</td>
<td>4%</td>
<td>7%</td>
<td>10%</td>
<td>13%</td>
</tr>
<tr>
<td>Type Radar</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
<td>9%</td>
<td>8%</td>
</tr>
<tr>
<td>Swarm</td>
<td>11%</td>
<td>11%</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
</tr>
<tr>
<td>Deep Expedition</td>
<td>9%</td>
<td>10%</td>
<td>11%</td>
<td>11%</td>
<td>11%</td>
</tr>
</table>

## 🧬 12.3.3 Mastery Gate

Source: https://app.notion.com/p/3cfee8471dea81adb233eb103414d7be?pvs=204

<callout icon="✅" color="green_bg">
	**COMPLETED GATE — Mastery Gate has 10 locked slices and a locked placement-specific distribution.** Mastery is intentionally one of the strongest Gates.
</callout>
Permanent or high-impact Pokémon customization beyond ordinary limitations. Mastery should feel dangerous to hit rather than padded with weak outcomes.
## Slice Quick Reference
1. **Move Injection** — permanently teach 1 Pokémon any Move Injection-legal move.
2. **Almost Any Ability** — permanently grant 1 Pokémon any allowed injected Ability.
3. **Inheritance** — release 1 Pokémon and give another Pokémon the donor's full move-and-Ability identity.
4. **Experimentation** — resolve a Silph Co. R&D customization roll for each of 3 Pokémon.
5. **Move Draft** — for up to 3 Pokémon, generate 8 injectable moves each and permanently choose 1 for each.
6. **Ability Draft** — for up to 3 Pokémon, generate 4 allowed injected Abilities each and permanently choose 1 for each.
7. **STAB Technique** — permanently teach 1 Pokémon any allowed move matching one of its Types.
8. **DNA Splice** — release 1 Pokémon and permanently give another Pokémon 1 move and 1 Ability from that donor.
9. **Tera Crown** — permanently give 1 Pokémon access to all Tera Types.
10. **Masterpiece** — gain a free Move Injection or Almost Any Ability, or pay \$5,000 to apply both to the same Pokémon.
## Balance Principle
Mastery is balanced primarily through a **lower first-spin Gate probability**, especially for higher placements, plus internal placement weighting. Do not weaken the Gate just to normalize its average reward.
<page url="https://app.notion.com/p/3cfee8471dea8192a42df9505d02ae91">12.3.3.1 Move Injection</page>
<page url="https://app.notion.com/p/3cfee8471dea8126b6ceef248a74135d">12.3.3.2 Almost Any Ability</page>
<page url="https://app.notion.com/p/3cfee8471dea814abd25e725e82f7f75">12.3.3.3 Inheritance</page>
<page url="https://app.notion.com/p/3cfee8471dea81cb9ee5f77d8090a2ea">12.3.3.4 Experimentation</page>
<page url="https://app.notion.com/p/3cfee8471dea810c9584eefabba51f10">12.3.3.5 Move Draft</page>
<page url="https://app.notion.com/p/3cfee8471dea81419c5fc2bcb0052d6b">12.3.3.6 Ability Draft</page>
<page url="https://app.notion.com/p/3cfee8471dea8103abd7d4fb26ebfdfa">12.3.3.7 STAB Technique</page>
<page url="https://app.notion.com/p/3cfee8471dea810d8eaec3ce12f75c73">12.3.3.8 DNA Splice</page>
<page url="https://app.notion.com/p/3cfee8471dea81efbf97c640261a94bf">12.3.3.9 Tera Crown</page>
<page url="https://app.notion.com/p/3cfee8471dea8132a0f4d040430fe920">12.3.3.10 Masterpiece</page>
## Locked Slice Distribution
<table fit-page-width="true" header-row="true">
<tr>
<td>Slice</td>
<td>1st</td>
<td>2nd</td>
<td>3rd</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>Move Injection</td>
<td>5%</td>
<td>7%</td>
<td>9%</td>
<td>11%</td>
<td>13%</td>
</tr>
<tr>
<td>Almost Any Ability</td>
<td>5%</td>
<td>7%</td>
<td>9%</td>
<td>11%</td>
<td>13%</td>
</tr>
<tr>
<td>Inheritance</td>
<td>8%</td>
<td>9%</td>
<td>10%</td>
<td>11%</td>
<td>11%</td>
</tr>
<tr>
<td>Experimentation</td>
<td>15%</td>
<td>14%</td>
<td>12%</td>
<td>10%</td>
<td>8%</td>
</tr>
<tr>
<td>Move Draft</td>
<td>15%</td>
<td>14%</td>
<td>12%</td>
<td>10%</td>
<td>9%</td>
</tr>
<tr>
<td>Ability Draft</td>
<td>14%</td>
<td>12%</td>
<td>11%</td>
<td>10%</td>
<td>8%</td>
</tr>
<tr>
<td>STAB Technique</td>
<td>15%</td>
<td>13%</td>
<td>11%</td>
<td>10%</td>
<td>9%</td>
</tr>
<tr>
<td>DNA Splice</td>
<td>7%</td>
<td>8%</td>
<td>9%</td>
<td>10%</td>
<td>11%</td>
</tr>
<tr>
<td>Tera Crown</td>
<td>13%</td>
<td>12%</td>
<td>11%</td>
<td>9%</td>
<td>8%</td>
</tr>
<tr>
<td>Masterpiece</td>
<td>3%</td>
<td>4%</td>
<td>6%</td>
<td>8%</td>
<td>10%</td>
</tr>
</table>

## 🎟️ 12.3.4 Token Gate

Source: https://app.notion.com/p/3cfee8471dea81809417d9f1f4efaf74?pvs=204

<callout icon="✅" color="green_bg">
	**COMPLETED GATE — Token Gate uses a 12-space Victory Road Token Roulette.**
</callout>
Token Gate is itself the Token Roulette sub-spin. Landing on Token Gate does **not** lead to another generic Gate slice before the roulette; the Token Roulette is the Gate's reward wheel.
## Slice Quick Reference
- **Normal Token** — gain the Token displayed on that space; displayed Tokens obey your placement's minimum-value floor.
- **Token Draft** — reveal 6 eligible Tokens, choose 3.
- **Ditto Duo** — gain 2 Ditto Tokens.
- **Token Contract** — receive \$15,000 of immediate-use Token Credit.
- **Double Draw** — make 2 additional Token Gate spins.
- **Triple Draw** — make 3 additional Token Gate spins.
- **Token Vault** — reveal 8 eligible Tokens, choose 4.
## Wheel Composition
The wheel has **12 spaces**:
- **6 Normal Token spaces**
- **1 Token Draft**
- **1 Ditto Duo**
- **1 Token Contract**
- **1 Double Draw**
- **1 Triple Draw**
- **1 Token Vault**
There are **no Bust spaces** on the Victory Road version. Every result is a meaningful reward.
## Normal Token Spaces
The 6 Normal Token spaces display **6 specific eligible Tokens** selected dynamically when the wheel is generated. Avoid duplicate displayed Tokens when possible.
Token quality is **value-banded by Gym Placement**. Worse Gym Placement improves the floor and increases the density of stronger/premium Tokens, while higher placements can still high-roll premium Tokens.
The Normal Token spaces use a locked **minimum listed-value floor by Gym Placement**:
- **1st place:** \$5,000+
- **2nd place:** \$6,000+
- **3rd place:** \$7,000+
- **4th place:** \$8,000+
- **5th place:** \$9,000+
Within each eligible pool, worse Gym Placement should still weight the displayed Tokens more heavily toward the strongest/highest-value options. The floor is mandatory; it is not merely a weighting preference.
## Special Results
### Token Draft
Reveal **6 eligible Tokens**. Choose **3** and gain them.
### Ditto Duo
Gain **2 Ditto Tokens**.
Victory Road remains an intentional source of Ditto Tokens.
### Token Contract
Receive **\$15,000 of Token Credit** and immediately spend it on any eligible Tokens you choose. Unspent credit disappears.
### Double Draw
Make **2 additional Token Gate spins**.
### Triple Draw
Make **3 additional Token Gate spins**.
Additional spins may themselves trigger Double Draw or Triple Draw, allowing cascades.
### Token Vault
Reveal **8 eligible Tokens**. Choose **4** and gain them.
## Gate Notes
- Token Gate intentionally overlaps with Game Corner's Token Roulette, but this is the **Victory Road-scale version** of that experience.
- Unlike Control Gate, Token Gate is primarily about **banking Tokens for later use**, rather than immediately resolving amplified Token effects.
- Duplicate reward concepts are acceptable inside the roulette: Token Draft and Ditto Duo may appear here even though they are also recognizable standalone reward concepts.
- The normal Token spaces pull from the broad eligible Token pool rather than being restricted to one Token category.
## Locked Result Distribution
The six displayed Normal Token spaces are represented below as one combined probability bucket. The specific displayed Tokens still obey the placement-specific minimum-value floor above.
<table fit-page-width="true" header-row="true">
<tr>
<td>Result</td>
<td>1st</td>
<td>2nd</td>
<td>3rd</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>Normal Token — combined</td>
<td>64%</td>
<td>58%</td>
<td>50%</td>
<td>42%</td>
<td>34%</td>
</tr>
<tr>
<td>Token Draft</td>
<td>10%</td>
<td>11%</td>
<td>12%</td>
<td>13%</td>
<td>14%</td>
</tr>
<tr>
<td>Ditto Duo</td>
<td>6%</td>
<td>7%</td>
<td>8%</td>
<td>9%</td>
<td>10%</td>
</tr>
<tr>
<td>Token Contract</td>
<td>6%</td>
<td>7%</td>
<td>8%</td>
<td>9%</td>
<td>10%</td>
</tr>
<tr>
<td>Double Draw</td>
<td>6%</td>
<td>7%</td>
<td>9%</td>
<td>10%</td>
<td>11%</td>
</tr>
<tr>
<td>Triple Draw</td>
<td>3%</td>
<td>4%</td>
<td>5%</td>
<td>7%</td>
<td>9%</td>
</tr>
<tr>
<td>Token Vault</td>
<td>5%</td>
<td>6%</td>
<td>8%</td>
<td>10%</td>
<td>12%</td>
</tr>
</table>

## 🏙️ 12.3.5 City Gate

Source: https://app.notion.com/p/3cfee8471dea817982cac39e7ce5ed55?pvs=204

<callout icon="🔒" color="green_bg">
	**IMPLEMENTATION LOCKED — City Gate is final and ready to build**
</callout>
City Gate grants temporary **Action Phase privileges**. A City slice either adds a temporary personal Action option or upgrades an existing Action location.
There are **no open design TODOs on this Gate**. Implementation should follow the child slice pages directly. Any future balance change requires an explicit rules revision rather than an implementation-time interpretation.
## City Gate Implementation Contract
- Winning a City slice grants its privilege immediately; winning the slice itself does **not** spend an Action or consume a use.
- Costs listed on a City Action are paid **when that Action is used**, not when the Victory Road reward is won.
- Temporary City privileges expire at the end of their stated duration or at **Series transition**, whichever happens first.
- Existing Action Phase timing, eligibility, ownership, protection, and undo/history rules continue to apply unless a City slice explicitly overrides them.
- Buffs to existing locations must modify the canonical location resolver; implementation should not create a duplicate parallel version of the location.
- Newly granted Actions should appear as temporary personal Action destinations only while the privilege is active.
## Unstable City Action Lifecycle
The following slices use the shared unstable-location lifecycle: **Reassignment Office, Sanctions Office, Repo Office, Swap Meet, Fusion Lab, Estate Office, and Dragon's Den**.
- Duration: **3 Gyms**.
- Maximum: **3 uses/visits**.
- After use 1: roll **33%** to permanently lose access.
- After use 2: roll **50%** to permanently lose access.
- After use 3: access ends automatically.
- The closure roll happens **after the current use fully resolves**. Closure never cancels or reverses the use that triggered it.
- A failed closure roll leaves the privilege active until its duration, next closure roll, or use cap ends it.
## Slice Quick Reference
1. **Black Market Access** — temporary bulk Unban Action.
2. **Reassignment Office** — redistribute eligible permanent buffs and certify an involved Pokémon.
3. **Vending Machine** — choose 1 of a random Staple TM, \$3,000+ ordinary Item, or \$4,000–\$10,000 Token.
4. **Department Store VIP** — expanded Clearance and premium selling privileges.
5. **Battle Frontier VIP** — 5 offers, guaranteed Rare, \$5,000 Training Credit.
6. **Route Pass** — 2 free encounters per Route Action.
7. **Bulletin Board Insider** — reveal 6 Quests and choose 3.
8. **Pokémon Center Platinum** — free Curse/Restrict treatment, \$4,000 Restoration Credit, free Emergency Immunity.
9. **Ranger Contract** — stronger Battle Reports and 50% Ranger Field Service pricing.
10. **Graveyard License** — +25% Destroy Value and 4-choice Rites.
11. **High Roller** — \$5,000 Game Corner House Credit and improved loss credit.
12. **Sanctions Office** — multi-target Restricts or a permanent Ban.
13. **Repo Office** — paid theft of Tokens, TMs, or Items.
14. **Swap Meet** — forced active-roster Pokémon trade.
15. **Fusion Lab** — paid permanent Scientist-style Fusion.
16. **Estate Office** — paid permanent Inheritance.
17. **Dragon's Den** — random recipient + forced choice among 3 elite Dragon Deals.
18. **Headstart** — +1 Action for the next 2 Gyms; shared with Training Gate.
## Explicitly Not in the Pool
- Hex Dealer
- Smuggler's Market
- Action Broker
- Private Tutor
- Candy Shop
<page url="https://app.notion.com/p/3cfee8471dea81cbb71ceeab727f1cb9">12.3.5.1 Black Market Access</page>
<page url="https://app.notion.com/p/3cfee8471dea81cd931bdf161178a246">12.3.5.2 Reassignment Office</page>
<page url="https://app.notion.com/p/3cfee8471dea81529de7ee85717a3528">12.3.5.3 Vending Machine</page>
<page url="https://app.notion.com/p/3cfee8471dea81aaa619f5a8211e9274">12.3.5.4 Department Store VIP</page>
<page url="https://app.notion.com/p/3cfee8471dea8174a521dbe6c5f4d3b2">12.3.5.5 Battle Frontier VIP</page>
<page url="https://app.notion.com/p/3cfee8471dea817b97b7fc8fe27a939d">12.3.5.6 Route Pass</page>
<page url="https://app.notion.com/p/3cfee8471dea81f18676f25fdab02f1f">12.3.5.7 Bulletin Board Insider</page>
<page url="https://app.notion.com/p/3cfee8471dea81ac9f27cc5f21349667">12.3.5.8 Pokémon Center Platinum</page>
<page url="https://app.notion.com/p/3cfee8471dea810db98cdae5e5d286bb">12.3.5.9 Ranger Contract</page>
<page url="https://app.notion.com/p/3cfee8471dea817b9a90c658040f0d94">12.3.5.10 Graveyard License</page>
<page url="https://app.notion.com/p/3cfee8471dea81c69a38eaaa6a1c7f08">12.3.5.11 High Roller</page>
<page url="https://app.notion.com/p/3d1ee8471dea810dbce6e8f002818fa2">12.3.5.12 Sanctions Office</page>
<page url="https://app.notion.com/p/3d1ee8471dea81a18467e5ff7ce6bb91">12.3.5.13 Repo Office</page>
<page url="https://app.notion.com/p/3d1ee8471dea81fa8ae7cd92bcc3a206">12.3.5.14 Swap Meet</page>
<page url="https://app.notion.com/p/3d1ee8471dea81eb9f4cdd14189e02d2">12.3.5.15 Fusion Lab</page>
<page url="https://app.notion.com/p/3d1ee8471dea8188ab29c795488f15a9">12.3.5.16 Estate Office</page>
<page url="https://app.notion.com/p/3d1ee8471dea81b59b90fc85485802ea">12.3.5.17 Dragon's Den</page>
<page url="https://app.notion.com/p/3d1ee8471dea81f985baec78bf6c8720">12.3.5.18 Headstart</page>
<page url="https://app.notion.com/p/3cfee8471dea813297ead6a15fb63bdc">12.3.5.A Archived Mechanic Action Ideas</page>
## Locked Slice Distribution
<table fit-page-width="true" header-row="true">
<tr>
<td>Slice</td>
<td>1st</td>
<td>2nd</td>
<td>3rd</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>Black Market Access</td>
<td>5%</td>
<td>5%</td>
<td>5%</td>
<td>4%</td>
<td>4%</td>
</tr>
<tr>
<td>Reassignment Office</td>
<td>4%</td>
<td>5%</td>
<td>5%</td>
<td>5%</td>
<td>5%</td>
</tr>
<tr>
<td>Vending Machine</td>
<td>10%</td>
<td>7%</td>
<td>6%</td>
<td>6%</td>
<td>5%</td>
</tr>
<tr>
<td>Department Store VIP</td>
<td>9%</td>
<td>7%</td>
<td>6%</td>
<td>6%</td>
<td>5%</td>
</tr>
<tr>
<td>Battle Frontier VIP</td>
<td>9%</td>
<td>7%</td>
<td>6%</td>
<td>6%</td>
<td>5%</td>
</tr>
<tr>
<td>Route Pass</td>
<td>8%</td>
<td>7%</td>
<td>6%</td>
<td>5%</td>
<td>4%</td>
</tr>
<tr>
<td>Bulletin Board Insider</td>
<td>8%</td>
<td>7%</td>
<td>6%</td>
<td>5%</td>
<td>4%</td>
</tr>
<tr>
<td>Pokémon Center Platinum</td>
<td>8%</td>
<td>7%</td>
<td>6%</td>
<td>5%</td>
<td>4%</td>
</tr>
<tr>
<td>Ranger Contract</td>
<td>7%</td>
<td>6%</td>
<td>6%</td>
<td>5%</td>
<td>4%</td>
</tr>
<tr>
<td>Graveyard License</td>
<td>6%</td>
<td>6%</td>
<td>6%</td>
<td>5%</td>
<td>5%</td>
</tr>
<tr>
<td>High Roller</td>
<td>7%</td>
<td>6%</td>
<td>6%</td>
<td>5%</td>
<td>4%</td>
</tr>
<tr>
<td>Sanctions Office</td>
<td>—</td>
<td>3%</td>
<td>5%</td>
<td>7%</td>
<td>8%</td>
</tr>
<tr>
<td>Repo Office</td>
<td>—</td>
<td>3%</td>
<td>5%</td>
<td>6%</td>
<td>8%</td>
</tr>
<tr>
<td>Swap Meet</td>
<td>—</td>
<td>3%</td>
<td>5%</td>
<td>6%</td>
<td>8%</td>
</tr>
<tr>
<td>Fusion Lab</td>
<td>4%</td>
<td>5%</td>
<td>6%</td>
<td>6%</td>
<td>8%</td>
</tr>
<tr>
<td>Estate Office</td>
<td>4%</td>
<td>5%</td>
<td>5%</td>
<td>6%</td>
<td>7%</td>
</tr>
<tr>
<td>Dragon's Den</td>
<td>4%</td>
<td>5%</td>
<td>5%</td>
<td>7%</td>
<td>8%</td>
</tr>
<tr>
<td>Headstart</td>
<td>7%</td>
<td>6%</td>
<td>5%</td>
<td>5%</td>
<td>4%</td>
</tr>
</table>
1st Place cannot roll **Sanctions Office, Repo Office, or Swap Meet**.

## 🎭 12.3.6 Identity Gate

Source: https://app.notion.com/p/3cfee8471dea8141887efe153622dbce?pvs=204

<callout icon="✅" color="green_bg">
	**COMPLETED GATE — 10 approved slices.**
</callout>
Identity Gate manipulates **Trainer Classes, Perks, and player-level identity**. It can permanently reshape a trainer, temporarily layer identities, reroll Perk builds, or create league-wide Class changes.
## Slice Quick Reference
1. **Promotion** — permanently change to any eligible Trainer Class.
2. **Classy** — temporarily gain an eligible second Class ability for 4 Gyms without changing your actual Class.
3. **Roll a Perk** — generate 1 normal three-choice Perk Offer.
4. **Rebrand Token** — gain 1 Rebrand Token.
5. **Perk Ascension** — upgrade 1 Silver Perk into a choice of Gold Perks, or 1 Gold Perk into a choice of Crystal Perks.
6. **Perk Rebrand** — replace 1 active Perk owned by any player with a random eligible Perk of the same tier.
7. **Loadout Reroll** — reroll all active Perks owned by 1 player while preserving their tier counts.
8. **Dual Citizenship** — for 2 Gyms, copy another player's current Trainer Class and 1 active non-consumable Perk.
9. **Class Shuffle** — every player permanently rerolls their Trainer Class simultaneously.
10. **Identity Crisis** — every player uses a random temporary Trainer Class for 2 Gyms, then returns to their original Class.
## Detailed Slice Rules
### 12.3.6.1 Promotion
Choose any eligible Trainer Class and **permanently change to that Class**. Use the canonical Promotion / Trainer Class rules.
### 12.3.6.2 Classy
Choose any eligible Trainer Class. Gain that Class ability **in addition to your normal Trainer Class for 4 Gyms**. Your actual Trainer Class does not change.
### 12.3.6.3 Roll a Perk
Generate **1 normal Perk Offer** using the existing core Perk system. Use its normal three-choice generation, tier odds, slot limits, duplicate rules, replacements, Crystal Safety behavior, and consumable/persistent handling.
### 12.3.6.4 Rebrand Token
Gain **1 Rebrand Token**. Resolve it using the canonical current Rebrand Token rules. This replaces the old Demotion Victory Road concept.
### 12.3.6.5 Perk Ascension
Choose 1 active **Silver or Gold Perk** and remove it.
- Silver → reveal **3 eligible Gold Perks**; choose 1.
- Gold → reveal **3 eligible Crystal Perks**; choose 1.
Gain the chosen Perk normally under the core Perk system.
### 12.3.6.6 Perk Rebrand
Choose **any player**, including yourself, and choose 1 active Perk they own. Remove that Perk and replace it with **1 random eligible Perk of the same tier**. The target chooses nothing about the replacement. Normal Perk eligibility rules apply.
### 12.3.6.7 Loadout Reroll
Choose **yourself or another player**. Reroll every active Perk that player owns. Each Perk is replaced by a **random eligible Perk of the same tier**, preserving the player's number of Silver, Gold, and Crystal Perks. No replacement choices are offered.
### 12.3.6.8 Dual Citizenship
Choose **1 other player**. For the next **2 Gyms**, gain that player's current Trainer Class ability and copy **1 active non-consumable Perk** they own. Your own Class and Perks remain active. The copied Class and Perk do not consume your normal Class/Perk slots and expire after 2 Gyms. **Consumable Perks cannot be copied.**
### 12.3.6.9 Class Shuffle
**Every player rerolls their Trainer Class simultaneously.** Temporarily release the five old Classes from the occupied pool for this resolution. A player may receive a Class another player owned immediately before the shuffle, but no player may receive their own previous Class and the five finalized Classes must remain unique.
Each new result permanently becomes that player's actual Trainer Class, begins a fresh normal Class lifetime, and resolves any normal on-obtain effects under Chapter 9.
### 12.3.6.10 Identity Crisis
Force every player into a **random eligible temporary Trainer Class for 2 Gyms**. Each player's original Trainer Class is preserved underneath and restored when the 2-Gym effect ends.
## Gate Notes
- Identity Gate may contain full-table effects when the affected system is specifically **Trainer identity**.
- Class and Perk effects should reuse their canonical systems rather than creating duplicate Victory Road-only rules.
- **Class Shuffle** is the permanent full-table Class rewrite.
- **Identity Crisis** is the temporary full-table Class rewrite with restoration afterward.
- The old **Lateral Move** / simple one-Perk self-respec direction is superseded by Perk Rebrand and Loadout Reroll.
## Locked Slice Distribution
<table fit-page-width="true" header-row="true">
<tr>
<td>Slice</td>
<td>1st</td>
<td>2nd</td>
<td>3rd</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>Promotion</td>
<td>24%</td>
<td>14%</td>
<td>12%</td>
<td>9%</td>
<td>7%</td>
</tr>
<tr>
<td>Classy</td>
<td>—</td>
<td>14%</td>
<td>12%</td>
<td>10%</td>
<td>8%</td>
</tr>
<tr>
<td>Roll a Perk</td>
<td>24%</td>
<td>14%</td>
<td>12%</td>
<td>9%</td>
<td>7%</td>
</tr>
<tr>
<td>Rebrand Token</td>
<td>14%</td>
<td>10%</td>
<td>10%</td>
<td>8%</td>
<td>7%</td>
</tr>
<tr>
<td>Perk Ascension</td>
<td>13%</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
<td>9%</td>
</tr>
<tr>
<td>Perk Rebrand</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
</tr>
<tr>
<td>Loadout Reroll</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
</tr>
<tr>
<td>Dual Citizenship</td>
<td>—</td>
<td>8%</td>
<td>10%</td>
<td>12%</td>
<td>13%</td>
</tr>
<tr>
<td>Class Shuffle</td>
<td>—</td>
<td>4%</td>
<td>7%</td>
<td>10%</td>
<td>14%</td>
</tr>
<tr>
<td>Identity Crisis</td>
<td>5%</td>
<td>6%</td>
<td>7%</td>
<td>12%</td>
<td>15%</td>
</tr>
</table>
1st Place cannot roll **Classy, Dual Citizenship, or Class Shuffle**.

## 🛡️ 12.3.7 Sanctuary Gate

Source: https://app.notion.com/p/3cfee8471dea81288a29cded57533def?pvs=204

<callout icon="✅" color="green_bg">
	**COMPLETED GATE — 9 approved slices.**
</callout>
Sanctuary Gate is the Victory Road home for **protection, recovery, insurance, Ban/Restrict freedom, and defensive comeback tools**. It should reuse existing protection and recovery systems where possible rather than creating unnecessary new permanent statuses.
## Slice Quick Reference
1. **Safe Haven** — protect 3 owned Pokémon from major opposing control effects for 2 Gyms.
2. **Insurance Policy** — for 3 Gyms, prevent the first forced Pokémon ownership loss or release against you each Gym.
3. **Guardian Angel** — for 2 Gyms, negate the first negative effect that successfully targets you or one of your Pokémon each Gym.
4. **Protection Package** — reveal 5 distinct Protection Tokens and choose 3.
5. **Jailbreak** — escape current Restricts, Unban 2 Pokémon, and become immune to new Restricts for the next Gym.
6. **Full Recovery** — clear all Curses, escape current Restricts, and restore every currently eligible released Pokémon.
7. **Protective Custody** — heavily protect 1 owned Pokémon from opposing control effects for 3 Gyms.
8. **Ceasefire** — activate the Ceasefire Gym Modifier for the next Gym.
9. **Witness Protection** — for 2 Gyms, other players cannot target you as a player with negative effects.
## Detailed Slice Rules
### 12.3.7.1 Safe Haven
Choose **3 Pokémon you own**. For the next **2 Gyms**, opposing players cannot target those Pokémon with **Curses, Bans, Restricts, forced releases, forced trades, or steals**.
### 12.3.7.2 Insurance Policy
For the next **3 Gyms**, the first time each Gym another player would force you to **lose ownership of or release a Pokémon**, prevent that effect on that Pokémon.
### 12.3.7.4 Guardian Angel
For the next **2 Gyms**, the first negative effect that successfully targets **you or one of your Pokémon** each Gym is negated.
### 12.3.7.5 Protection Package
Reveal **5 distinct eligible Protection Tokens** from the current Protection Token pool. Choose **3** and gain them. They become ordinary Tokens in your inventory and follow their normal canonical timing and effect rules.
### 12.3.7.6 Jailbreak
Become **exempt from every currently active Restrict** affecting you or your Pokémon. The underlying universal Restrict remains active for other players.
Then **Unban 2 currently Banned Pokémon of your choice**.
For the **next Gym**, you and your Pokémon are **immune to new Restricts**.
### 12.3.7.7 Full Recovery
Immediately:
- Remove **all Curses** affecting you or your Pokémon.
- Become **exempt from every currently active Restrict** affecting you or your Pokémon. The underlying universal Restrict remains active for other players.
- Restore every **currently eligible released Pokémon** you own under the normal Pokémon Restoration rules.
Full Recovery does **not** extend normal restoration eligibility or restore Pokémon that are otherwise unrecoverable.
If Full Recovery would have **no legal effect at all** — no Curse to remove, no active Restrict exemption to gain, and no eligible released Pokémon to restore — Full Recovery is ineligible. If it is rolled because the game state changed after wheel generation, make a **free Sanctuary Gate reroll**.
### 12.3.7.8 Protective Custody
Choose **1 Pokémon you own**. For the next **3 Gyms**, that Pokémon cannot be **Banned, Restricted, Cursed, forcibly released, forcibly traded, or stolen** by opposing players.
### 12.3.7.9 Ceasefire
Activate the **Ceasefire Gym Modifier** for the next Gym. During that Gym, players cannot use effects that **Ban, Restrict, Curse, forcibly release, forcibly trade, or steal Pokémon**.
### 12.3.7.10 Witness Protection
For the next **2 Gyms**, other players cannot target **you as a player** with negative effects. Pokémon-specific effects may still target your Pokémon normally.
## Gate Notes
- **Clean Slate was removed** because standalone Curse/Restrict cleanup was too small for a Victory Road reward.
- Restrict cleanup is a **personal exemption**, not deletion of the universal Restrict itself.
- **Full Recovery** is situational and may be unavailable by placement or live game state; its dead-result reroll prevents a zero-value Victory Road result.
- Sanctuary may contain several protection effects with different scale/duration profiles: Guardian Angel, Safe Haven, and Protective Custody intentionally overlap while protecting different amounts for different lengths.
- Protection Token rewards should use the current canonical **Protection Token** pool rather than a separate Victory Road-only protection catalog.
- Sanctuary does **not** extend the normal Pokémon Restoration window merely to make restoration a reward. Recovery effects respect existing restoration eligibility unless explicitly changed later.
- Broad full-table protection can belong here when its theme is specifically defensive; **Ceasefire** is a Sanctuary Gym Modifier rather than a Chaos effect.
## Locked Slice Distribution
<table fit-page-width="true" header-row="true">
<tr>
<td>Slice</td>
<td>1st</td>
<td>2nd</td>
<td>3rd</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>Safe Haven</td>
<td>10%</td>
<td>11%</td>
<td>12%</td>
<td>14%</td>
<td>15%</td>
</tr>
<tr>
<td>Insurance Policy</td>
<td>10%</td>
<td>10%</td>
<td>11%</td>
<td>13%</td>
<td>14%</td>
</tr>
<tr>
<td>Guardian Angel</td>
<td>10%</td>
<td>10%</td>
<td>11%</td>
<td>13%</td>
<td>14%</td>
</tr>
<tr>
<td>Protection Package</td>
<td>15%</td>
<td>14%</td>
<td>13%</td>
<td>12%</td>
<td>11%</td>
</tr>
<tr>
<td>Jailbreak</td>
<td>10%</td>
<td>12%</td>
<td>13%</td>
<td>16%</td>
<td>18%</td>
</tr>
<tr>
<td>Full Recovery</td>
<td>20%</td>
<td>16%</td>
<td>10%</td>
<td>—</td>
<td>—</td>
</tr>
<tr>
<td>Protective Custody</td>
<td>10%</td>
<td>10%</td>
<td>11%</td>
<td>14%</td>
<td>15%</td>
</tr>
<tr>
<td>Ceasefire</td>
<td>7%</td>
<td>7%</td>
<td>8%</td>
<td>9%</td>
<td>8%</td>
</tr>
<tr>
<td>Witness Protection</td>
<td>8%</td>
<td>10%</td>
<td>11%</td>
<td>9%</td>
<td>5%</td>
</tr>
</table>
**Full Recovery is not on the 4th- or 5th-place wheel.** It is also dynamically ineligible when it would have no legal effect.

## ⛓️ 12.3.8 Control Gate

Source: https://app.notion.com/p/3cfee8471dea8161925ac0a4d14fd5b4?pvs=204

<callout icon="✅" color="green_bg">
	**COMPLETED GATE — 12 approved slices.**
</callout>
Control Gate uses **Victory Road-scale versions of established control mechanics**. A Control slice should not merely resolve an ordinary Token effect when the Victory Road version can widen its reach, increase its intensity, or otherwise create a stronger board-changing result.
## Slice Quick Reference
1. **Control Package** — gain 1 Ban Token and 1 Unban Token.
2. **Restriction Order** — Restrict a number of Pokémon equal to your Gym Placement for 2 Gyms.
3. **The Smog Thickens** — permanently Clear Smog up to 3 Pokémon.
4. **Wicked Blow** — reroll 1 Pokémon owned by each rival 2 Battle Tiers downward.
5. **Surging Strikes** — reroll up to 6 Pokémon 1 Battle Tier downward, with a maximum of 3 targets per player.
6. **Incinerate** — destroy 2 eligible TMs or Items from every other player.
7. **Loadout Reroll** — reroll every active Perk owned by 1 player while preserving tier counts.
8. **New Tricks** — Restrict every Pokémon every rival brought to Battle Phase for 1 Gym.
9. **Rebrand** — permanently reroll the Trainer Classes of 2 other players.
10. **Asset Seizure** — destroy 2 Tokens owned by each other player.
11. **No Escape** — force 1 Pokémon owned by each other player into the next Battle Phase.
12. **Total Embargo** — for the next Gym, 1 rival cannot use Tokens or enter voluntary player-to-player transactions.
## Detailed Slice Rules
### 12.3.8.1 Control Package
Gain **1 Ban Token** and **1 Unban Token**.
Each Token is banked normally and resolves the corresponding Ban or Unban state change when legally used. Unbanning a Pokémon does not grant protection from a later legal Ban.
### 12.3.8.2 Restriction Order
Restrict a number of Pokémon equal to your **Gym Placement** for **2 Gyms**. You choose all targets.
### 12.3.8.3 The Smog Thickens
Choose up to **3 Pokémon** and resolve **Clear Smog** on each, permanently removing eligible permanent buffs under the canonical Clear Smog rules.
### 12.3.8.4 Wicked Blow
Choose **1 Pokémon owned by each other player**. Reroll each chosen Pokémon into a random Pokémon **2 Battle Tiers below** its final-evolution Battle Tier.
### 12.3.8.5 Surging Strikes
Choose up to **6 Pokémon total**. No single player may be targeted more than **3 times**. Reroll each chosen Pokémon into a random Pokémon **1 Battle Tier below** its final-evolution Battle Tier.
### 12.3.8.6 Incinerate
Choose **2 eligible TMs or Items from every other player** and destroy them. Use normal Incinerate eligibility and protection rules.
### 12.3.8.7 Loadout Reroll
Choose **1 player**. Reroll every active Perk they own into a random eligible Perk of the same tier, preserving that player's Silver, Gold, and Crystal Perk counts.
### 12.3.8.8 New Tricks
Restrict **every Pokémon brought to the Battle Phase by every other player** for **1 Gym**.
### 12.3.8.9 Rebrand
Choose **2 other players**. Each permanently rerolls their Trainer Class under the canonical Rebrand / Trainer Class rules.
### 12.3.8.10 Asset Seizure
Choose **2 Tokens from each other player** and destroy them, subject to normal Token ownership and protection rules.
### 12.3.8.11 No Escape
Choose **1 Pokémon owned by each other player**. Each chosen Pokémon **must be brought to the next Battle Phase**.
### 12.3.8.12 Total Embargo
Choose **1 other player**. During the next Gym, that player **cannot use Tokens and cannot enter voluntary player-to-player transactions**.
Normal system purchases/payments and forced transfers still resolve unless another rule prevents them.
## Gate Notes
- **Gym Placement** means placement in the individual Gym. **Series Placement** remains the separate Saga Point ranking.
- Control Gate may overlap thematically with other Gates, but should avoid duplicating City-style temporary Action spaces.
- The core design rule is: **do not merely resolve the ordinary Token; ask what the Victory Road version of that control mechanic should look like.**
- Existing canonical targeting, protection, legality, and interaction rules still apply unless a slice explicitly overrides them.
## Locked Slice Distribution
Control Gate is unavailable to 1st Place.
<table fit-page-width="true" header-row="true">
<tr>
<td>Slice</td>
<td>2nd</td>
<td>3rd</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>Control Package</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
</tr>
<tr>
<td>Restriction Order</td>
<td>14%</td>
<td>12%</td>
<td>10%</td>
<td>9%</td>
</tr>
<tr>
<td>The Smog Thickens</td>
<td>5%</td>
<td>7%</td>
<td>9%</td>
<td>10%</td>
</tr>
<tr>
<td>Wicked Blow</td>
<td>3%</td>
<td>5%</td>
<td>8%</td>
<td>10%</td>
</tr>
<tr>
<td>Surging Strikes</td>
<td>4%</td>
<td>7%</td>
<td>9%</td>
<td>10%</td>
</tr>
<tr>
<td>Incinerate</td>
<td>6%</td>
<td>7%</td>
<td>8%</td>
<td>9%</td>
</tr>
<tr>
<td>Loadout Reroll</td>
<td>12%</td>
<td>10%</td>
<td>8%</td>
<td>7%</td>
</tr>
<tr>
<td>New Tricks</td>
<td>8%</td>
<td>9%</td>
<td>10%</td>
<td>10%</td>
</tr>
<tr>
<td>Rebrand</td>
<td>7%</td>
<td>8%</td>
<td>8%</td>
<td>8%</td>
</tr>
<tr>
<td>Asset Seizure</td>
<td>8%</td>
<td>8%</td>
<td>8%</td>
<td>8%</td>
</tr>
<tr>
<td>No Escape</td>
<td>13%</td>
<td>9%</td>
<td>6%</td>
<td>5%</td>
</tr>
<tr>
<td>Total Embargo</td>
<td>10%</td>
<td>8%</td>
<td>6%</td>
<td>4%</td>
</tr>
</table>

## 📦 12.3.9 Roster Gate

Source: https://app.notion.com/p/3cfee8471dea819da9c2db0cd6026fa0?pvs=204

<callout icon="✅" color="green_bg">
	**COMPLETED GATE — Roster Gate has 9 approved slices.**
</callout>
Roster Gate manipulates roster ownership and composition through permanent trades, steals, releases, temporary loans, and large-scale redistribution. Gate overlap is allowed when the effect's gameplay result meaningfully changes the rosters players can field.
## Slice Quick Reference
1. **Forced Trade** — permanently trade 2 chosen Battle Phase Pokémon owned by different players.
2. **End of the Road** — release 1 Pokémon owned by each other player.
3. **New Tricks** — Restrict every Pokémon every rival brought to Battle Phase for 1 Gym.
4. **Hostile Takeover** — permanently take 2 Pokémon from other players, maximum 1 from any single player.
5. **Loan Shark** — borrow 1 Pokémon from each of 2 rivals for the next 2 Gyms.
6. **Musical Chairs** — randomly redistribute 1 Pokémon from each player, then optionally swap any two results.
7. **Roster Roulette** — reshuffle all 30 Battle Phase Pokémon into five new groups of 6; choose your group first.
8. **Waiver Claim** — release 1 Pokémon from every rival, then keep 1 of the four released Pokémon.
9. **Pandaemonium** — resolve the league-wide Ban/Unban upheaval, then acquire 1 Pokémon Unbanned through it.
## Detailed Slice Rules
### 1. Forced Trade
Choose **2 Pokémon brought to the Battle Phase**, owned by two different players. Their owners **permanently trade those Pokémon**. You choose both Pokémon.
### 2. End of the Road
Choose **1 Pokémon owned by each other player**. Each chosen Pokémon is **released**. Normal Pokémon Center restoration rules still apply.
### 3. New Tricks
Restrict **every Pokémon brought to the Battle Phase by every other player** for **1 Gym**.
### 4. Hostile Takeover
Choose **2 Pokémon owned by other players**, with no single player losing more than 1. You **permanently steal both Pokémon**.
### 5. Loan Shark
Choose **1 Pokémon owned by each of 2 other players**. Those Pokémon join your roster for the **next 2 Gyms**, then automatically return to their original owners with their identity intact.
### 6. Musical Chairs
Choose **1 Pokémon from each player**, including yourself. Randomly redistribute the 5 Pokémon so every player receives exactly 1. After the redistribution, **you may swap any two players' results**. The swap does not have to involve your own result.
### 7. Roster Roulette
Take all **6 Pokémon each player brought to the Battle Phase** — 30 Pokémon total. Randomly shuffle them into **5 new groups of 6**. You choose which group becomes yours first; the remaining 4 groups are randomly assigned to the other players.
### 8. Waiver Claim
You choose **1 Pokémon from each other player's roster** and release all 4. Then choose **1 of those Pokémon** and add it to your roster. The other 3 follow normal restoration rules.
### 9. Pandemonium
Resolve the current **Pandaemonium** event using the canonical Chaos Gate rules:
- Every player receives their normal Ban Points based on **Series Placement**.
- All players except the roller submit first; the roller sees the submitted totals and assigns their Ban Points last.
- Resolve the normal **top-11 Ban Point ballot** with random cutoff resolution when needed.
- After the Ban Ballot, every player directly **Unbans 2 currently Banned Pokémon**.
- After all Unbans resolve, the roller adds **1 Pokémon that was Unbanned through Pandemonium** directly to their roster.
Pandemonium intentionally also appears in Chaos Gate; Roster Gate keeps it because the final reward includes a direct roster acquisition.
## Gate Notes
- Roster Gate is intentionally one of Victory Road's more disruptive Gates.
- Effects may be extremely powerful when their identity is fundamentally about changing ownership or forcing roster turnover.
- **New Tricks** may also appear in Control Gate; the overlap is intentional because it forces every rival to dig deeper into their roster for the next Gym.
- Normal restoration rules apply unless a slice explicitly says otherwise.
## Locked Slice Distribution
Roster Gate is unavailable to 1st Place.
<table fit-page-width="true" header-row="true">
<tr>
<td>Slice</td>
<td>2nd</td>
<td>3rd</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>Forced Trade</td>
<td>21%</td>
<td>16%</td>
<td>10%</td>
<td>7%</td>
</tr>
<tr>
<td>End of the Road</td>
<td>14%</td>
<td>12%</td>
<td>10%</td>
<td>8%</td>
</tr>
<tr>
<td>New Tricks</td>
<td>14%</td>
<td>12%</td>
<td>10%</td>
<td>8%</td>
</tr>
<tr>
<td>Hostile Takeover</td>
<td>—</td>
<td>6%</td>
<td>14%</td>
<td>17%</td>
</tr>
<tr>
<td>Loan Shark</td>
<td>15%</td>
<td>12%</td>
<td>10%</td>
<td>8%</td>
</tr>
<tr>
<td>Musical Chairs</td>
<td>20%</td>
<td>16%</td>
<td>10%</td>
<td>7%</td>
</tr>
<tr>
<td>Roster Roulette</td>
<td>—</td>
<td>6%</td>
<td>14%</td>
<td>17%</td>
</tr>
<tr>
<td>Waiver Claim</td>
<td>5%</td>
<td>8%</td>
<td>13%</td>
<td>17%</td>
</tr>
<tr>
<td>Pandaemonium</td>
<td>11%</td>
<td>12%</td>
<td>9%</td>
<td>11%</td>
</tr>
</table>
2nd Place cannot roll **Hostile Takeover or Roster Roulette**. Pandaemonium remains a middle-weight result rather than a top-end jackpot.

## ⚔️ 12.3.10 Format Gate

Source: https://app.notion.com/p/3cfee8471dea8112917dc274707626b0?pvs=204

<callout icon="✅" color="green_bg">
	**COMPLETED GATE — Format Gate has 10 approved slices.**
</callout>
Format Gate creates temporary Battle Phase and teambuilding formats. It can either give the roller access to a limited Other Metagame-style advantage or force opponents to build under a temporary format restriction.
A core balancing rule is **slot-limited formats**: extremely powerful formats usually apply only to specific party slots rather than an entire team. This keeps the effect hidden during team building while still creating counterplay once teams are revealed.
## Slice Quick Reference
1. **STABMons** — your Party Slots 1–2 gain STABMons move legality for the next Gym.
2. **Bluntmons** — rivals' Party Slots 1–2 cannot use moves matching their own Types for the next Gym.
3. **Alphabet Cup** — your Party Slots 1–2 gain Alphabet Cup move legality for the next Gym.
4. **Almost Any Ability** — your Party Slots 1–2 may use approved AAA Abilities for the next Gym.
5. **Inheritance** — your Party Slots 1–2 may each inherit a different roster Pokémon's movepool and Ability access for the next Gym.
6. **Monotype** — every rival's Party Slots 1–3 must share at least one Type for the next Gym.
7. **Type Clause** — every rival must build a 6-Pokémon team with no repeated Types for the next Gym.
8. **Late Registration** — lock 8 Pokémon, then choose the final 6 after Team Preview.
9. **Open Roster** — choose your 6-Pokémon Battle Party after seeing every rival's locked team.
10. **Free Agent** — after Team Preview, replace 1 Pokémon on your locked team with another eligible roster Pokémon.
## Detailed Slice Rules
### 1. STABMons
For the next Gym, your **Party Slots 1–2** use STABMons legality.
Each Pokémon in those slots may use normally illegal moves that match one of its own types.
### 2. Bluntmons
For the next Gym, **Party Slots 1–2 of every other player** follow Bluntmons restrictions.
Pokémon in those slots may not use moves that match either of their own types.
### 3. Alphabet Cup
For the next Gym, your **Party Slots 1–2** use Alphabet Cup legality.
Each Pokémon in those slots may use normally illegal moves whose names begin with the same first letter as that Pokémon's species name.
### 4. Almost Any Ability
For the next Gym, your **Party Slots 1–2** may each use an approved Almost Any Ability option.
Normal AAA legality restrictions still apply.
### 5. Inheritance
For the next Gym, your **Party Slots 1–2** may each inherit from **1 different Pokémon currently in your roster**.
Each inheriting Pokémon:
- Keeps its own **species, typing, base stats, level, item, and other normal identity**.
- Loses access to its own normal move and Ability identity while Inheritance is active.
- Gains access to the donor Pokémon's **entire legal movepool**.
- May use **1 legal Ability available to the donor Pokémon**.
- Does **not** gain the donor's typing, stats, form, item, or other species-specific properties.
The donor must be a different Pokémon from the recipient, and **the same donor cannot be used for both Party Slots 1 and 2**. Donors are not consumed, removed, or altered.
### 6. Monotype
For the next Gym, **every other player** must build their Battle Phase team so that **Party Slots 1–3 share at least one type**.
Each player chooses which shared type they satisfy the rule with.
Monotype is only eligible when every affected player can legally field at least one 3-Pokémon combination sharing a type. Recheck this at Team Building; if the requirement can no longer be legally satisfied, reroll the Format Gate slice.
### 7. Type Clause
For the next Gym, **every other player's full 6-Pokémon Battle Phase team may contain no repeated types**.
A dual-type Pokémon consumes both of its types. If a Pokémon is Flying/Steel, no other Pokémon on that team may be Flying or Steel.
### 8. Late Registration
For the next Gym, you may **Team Lock 8 Pokémon**.
After Team Preview, choose which **6** become your actual Battle Phase team.
### 9. Open Roster
For the next Gym, **you do not Team Lock until after Team Preview**.
After seeing every other player's locked team, choose any **6 eligible Pokémon from your roster** as your Battle Phase team.
### 10. Free Agent
For the next Gym, during **Team Preview**, after every other player's locked team has been revealed, you may replace **1 Pokémon on your locked team** with any other eligible Pokémon from your roster. Reveal the replacement immediately; the replacement is final.
## Gate Notes
- Format Gate intentionally mixes **Pokémon Other Metagame-style formats** with Rival Saga-specific teambuilding formats.
- Positive formats such as STABMons, Alphabet Cup, AAA, and Inheritance are deliberately limited to **Party Slots 1–2** so the roller receives a strong but answerable advantage.
- Negative formats may target **all other players**, but usually restrict only specific party slots or impose a teambuilding puzzle rather than simply disabling entire rosters.
- **Type Clause currently affects all 6 party slots** and may be nerfed later if actual roster construction proves too restrictive.
- Formats that require live battle-engine changes to stats, typing, field behavior, or move mechanics are reserved for future Project Origin support rather than current Frontier Gate implementation.
## Locked Slice Distribution
<table fit-page-width="true" header-row="true">
<tr>
<td>Slice</td>
<td>1st</td>
<td>2nd</td>
<td>3rd</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>STABMons</td>
<td>7%</td>
<td>9%</td>
<td>11%</td>
<td>12%</td>
<td>12%</td>
</tr>
<tr>
<td>Bluntmons</td>
<td>17%</td>
<td>15%</td>
<td>12%</td>
<td>9%</td>
<td>6%</td>
</tr>
<tr>
<td>Alphabet Cup</td>
<td>7%</td>
<td>9%</td>
<td>11%</td>
<td>12%</td>
<td>12%</td>
</tr>
<tr>
<td>Almost Any Ability</td>
<td>5%</td>
<td>7%</td>
<td>9%</td>
<td>12%</td>
<td>14%</td>
</tr>
<tr>
<td>Inheritance</td>
<td>5%</td>
<td>7%</td>
<td>9%</td>
<td>11%</td>
<td>12%</td>
</tr>
<tr>
<td>Monotype</td>
<td>4%</td>
<td>6%</td>
<td>8%</td>
<td>11%</td>
<td>13%</td>
</tr>
<tr>
<td>Type Clause</td>
<td>16%</td>
<td>14%</td>
<td>12%</td>
<td>9%</td>
<td>6%</td>
</tr>
<tr>
<td>Late Registration</td>
<td>14%</td>
<td>13%</td>
<td>12%</td>
<td>10%</td>
<td>9%</td>
</tr>
<tr>
<td>Open Roster</td>
<td>5%</td>
<td>7%</td>
<td>9%</td>
<td>11%</td>
<td>13%</td>
</tr>
<tr>
<td>Free Agent</td>
<td>20%</td>
<td>13%</td>
<td>7%</td>
<td>3%</td>
<td>3%</td>
</tr>
</table>
Live legality checks can make a format temporarily ineligible; if so, renormalize the remaining Format Gate weights.

## 🏆 12.3.11 Risk Gate

Source: https://app.notion.com/p/3cfee8471dea81a9863fef732216c46b?pvs=204

<callout icon="✅" color="green_bg">
	**COMPLETED — Risk Gate is locked.**
</callout>
Risk Gate offers oversized rewards in exchange for meaningful costs, vulnerability, debt, wagers, commitments, or retaliation. Risk should still feel like a Victory Road reward: the danger changes the price, consequence, or upside rather than simply making the player receive nothing.
## Universal Fallback
### Cash Out
Whenever you decline a Risk Gate result, choose **1**:
- **\$6,000**
- **Token Draft** — reveal **3 eligible normal/strong Tokens**, choose **1**
Then your Risk Gate ends.
## Slice Quick Reference
1. **Blood Price** — permanently sacrifice 1 Pokémon so another can inherit 1 legal Move or Ability from it.
2. **Devil's Contract** — give 1 Pokémon a Move Injection and Ability Injection, but its Curses cannot be removed for 3 Gyms.
3. **Bounty Hunter** — mark a rival for the next Gym; beating them pays a Badge and bonus cash, while losing pays them.
4. **Ironman Contract** — give Party Slots 1–3 temporary Battle Certifications next Gym and make them permanent with a 2–2 or better record.
5. **Mortgage the Future** — choose any legal Victory Road result now, but forfeit your normal base Victory Road reward next Gym.
6. **All In** — heavily buff 1 Pokémon and Arena Trap it for 4 Gyms, then spin a consequence wheel.
7. **Tax Season** — take 6 Pokémon from rivals, then each rival takes 1 of your pre-existing Pokémon.
8. **Advance Payment** — gain \$40,000 now, then receive 50% less cash from all sources for 4 Gyms.
9. **No Insurance** — gain 1 Badge and a Move or Ability Injection, but lose access to Protection Tokens next Gym.
## Detailed Slice Rules
### 1. Blood Price
Choose **1 Pokémon you own** and permanently release it. This release is **unrecoverable**.
Choose **1 different Pokémon you own**. It gains **1** of the following from the sacrificed Pokémon:
- **1 Move Injection** using a move available from the sacrificed Pokémon
- **1 Ability Injection** using an Ability available from the sacrificed Pokémon
Normal customization eligibility rules still apply.
**Blood Price is the common / standard Risk Gate result.**
### 2. Devil's Contract
Choose **1 Pokémon**.
It immediately gains:
- **1 Move Injection**
- **1 Ability Injection**
For its next **3 Gyms**, Curse effects on that Pokémon **cannot be removed**.
### 3. Bounty Hunter
Choose **1 other player** as your target for the next Gym.
Immediately gain **\$3,000**.
If you defeat that player in your Rival Battle during the next Gym:
- Gain **1 Badge**
- Gain an additional **\$5,000**
If that player defeats you instead, **they gain \$5,000**.
### 4. Ironman Contract
For the next Gym, the Pokémon that occupy **Party Slots 1–3** during the Battle Phase are treated as if they each have **1 Battle Certification** for that Gym.
You do **not** choose those Pokémon when Ironman Contract is received. Build your team normally and decide which Pokémon occupy Slots 1–3 during normal team building.
After the Gym, if you finish with a **2–2, 3–1, or 4–0 Rival Battle record**, the 3 Pokémon that occupied Slots 1–3 permanently gain those Battle Certifications.
If you finish **1–3 or 0–4**, the temporary Battle Certifications expire.
### 5. Mortgage the Future
Immediately choose **any named Victory Road slice or Gate result** and receive that reward instead. Your choice does **not** have to be normally available to your current Gym Placement, but the chosen result must be legally resolvable in the current game state.
You cannot choose **Mortgage the Future** itself.
At the **next Gym's Victory Road window**, your normal base Victory Road reward is forfeited. You do not make that base Gate or slice roll. Any additional Victory Road rolls granted by other effects remain available unless their own rules say otherwise.
### 6. All In
Choose **1 Pokémon you own**.
That Pokémon becomes **Arena Trapped for 4 Gyms**:
- It **must be brought** to every Battle Phase during that period.
- It **cannot be Cursed** while the Arena Trap protection remains active.
It immediately gains:
- **+5 Levels**
- **1 Move Injection**
- **1 Ability Injection**
Then spin the **All In Consequence Wheel**:
- **Clean Getaway** — nothing further happens.
- **Repo** — the Pokémon is released. Normal Pokémon Center restoration rules apply.
- **Bad Contract** — it loses its Arena Trap Curse protection and immediately receives **1 random eligible Curse**. The Arena Trap itself remains.
- **Hostage Situation** — choose another player. That player controls the Pokémon for the **next 2 Gyms**, after which it returns to you. The Arena Trap timer continues to advance during those Gyms.
- **Signing Bonus** — gain **\$10,000**.
- **Sweetheart Deal** — reduce the Arena Trap duration from **4 Gyms to 2 Gyms**.
### 7. Tax Season
Steal **1 Pokémon from every other player**.
Then steal **2 additional Pokémon** from any other player or players you choose.
You steal **6 Pokémon total**.
Afterward, every other player steals **1 different Pokémon from your roster**.
- They cannot choose any Pokémon you just stole through Tax Season.
- You lose **4 of your pre-existing Pokémon total**.
### 8. Advance Payment
Immediately gain **\$40,000**.
For the next **4 Gyms**, **all cash you gain from any source is reduced by 50%**.
- This includes Battle payouts, Gym Placement payouts, quests, sales, Events, Modifiers, Action Phase rewards, cash prizes, cash transfers from other players, and other cash-producing effects.
- The initial **\$40,000** from Advance Payment is not reduced.
- Existing cash is unaffected.
- After the fourth Gym, cash income returns to normal.
### 9. No Insurance
Immediately gain:
- **1 Badge**
- **Choose 1: Move Injection or Ability Injection**
For the **next Gym**, you cannot use **Protection Tokens**.
## Design Notes
- Risk results may always be declined through **Cash Out**.
- Blood Price is intentionally a more common, agency-heavy Risk result.
- Risk Gate can contain permanent costs, delayed debt, next-Gym challenges, temporary vulnerability, ownership retaliation, and consequence wheels.
- The Gate does **not** require exactly 10 slices; these 9 cover distinct risk profiles without adding filler.
- **Advance Payment** is an immediate cash windfall followed by a temporary economy penalty: all later cash gains are halved for 4 Gyms rather than tracked through a debt balance.
## Locked Slice Distribution
Risk Gate is unavailable to 1st Place.
<table fit-page-width="true" header-row="true">
<tr>
<td>Slice</td>
<td>2nd</td>
<td>3rd</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>Blood Price</td>
<td>26%</td>
<td>19%</td>
<td>12%</td>
<td>7%</td>
</tr>
<tr>
<td>Devil's Contract</td>
<td>11%</td>
<td>12%</td>
<td>13%</td>
<td>14%</td>
</tr>
<tr>
<td>Bounty Hunter</td>
<td>18%</td>
<td>15%</td>
<td>11%</td>
<td>7%</td>
</tr>
<tr>
<td>Ironman Contract</td>
<td>14%</td>
<td>14%</td>
<td>14%</td>
<td>13%</td>
</tr>
<tr>
<td>Mortgage the Future</td>
<td>5%</td>
<td>8%</td>
<td>11%</td>
<td>14%</td>
</tr>
<tr>
<td>All In</td>
<td>9%</td>
<td>10%</td>
<td>12%</td>
<td>13%</td>
</tr>
<tr>
<td>Tax Season</td>
<td>—</td>
<td>4%</td>
<td>8%</td>
<td>12%</td>
</tr>
<tr>
<td>Advance Payment</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
<td>10%</td>
</tr>
<tr>
<td>No Insurance</td>
<td>7%</td>
<td>8%</td>
<td>9%</td>
<td>10%</td>
</tr>
</table>
2nd Place cannot roll **Tax Season**.

## 🎲 12.3.12 Chaos Gate

Source: https://app.notion.com/p/3cfee8471dea8187b1a2ec5921088a83?pvs=204

<callout icon="✅" color="green_bg">
	**COMPLETED GATE — Chaos Gate has 9 locked slices.**
</callout>
Chaos Gate contains the largest league-wide and system-level events. A Chaos result should materially shake one of Rival Saga's major pillars for the whole table while giving the roller a clear edge inside that upheaval.
## Slice Quick Reference
1. **Pandaemonium** — run a league-wide Ban ballot and mass Unban, then add 1 Pokémon Unbanned through the event to your roster.
2. **New World Order** — take 20% of every other player's current cash.
3. **Game Master** — choose 3 of 10 revealed Gym Modifiers for the whole league next Gym and gain +1 Action for 3 Gyms.
4. **Roster Roulette** — reshuffle all 30 Battle Phase Pokémon into five groups of 6 and choose your group first.
5. **Class Shuffle** — permanently reroll every player's Trainer Class, with the roller receiving an extra post-roll swap option.
6. **Black Market Crash** — redistribute contributed Tokens through a shared pool; the roller chooses first and gains a Ditto Token.
7. **Perk Shuffle** — reroll everyone's active non-consumable Perks by tier; the roller chooses between 2 replacement loadouts.
8. **Migration** — regenerate every Route's resident population and gain immediate bonus encounters in the new ecosystem.
9. **The Great Reset** — choose a Level, Certification, or Pokémon-development reset to apply to every other player.
## Detailed Slice Rules
### 1. Pandaemonium
Pandaemonium creates a league-wide legality upheaval using the standard Ban Point system, followed by direct personal Unbans.
#### Mass Ban Ballot
Every player receives their normal Ban Points based on **Series Placement**:
- **1st — 5**
- **2nd — 7**
- **3rd — 9**
- **4th — 11**
- **5th — 13**
All players except the Pandaemonium roller assign and lock their Ban Points first. Their totals are then revealed to the roller.
The **Pandaemonium roller assigns their Ban Points last**, after seeing the other players' submitted totals.
Resolve the ballot using the normal Ban Phase rules: the **11 highest-voted Pokémon are Banned league-wide**, with random cutoff resolution only when necessary to reach exactly 11 Bans.
#### Mass Unban
After the Ban Ballot resolves, **every player directly chooses 2 currently Banned Pokémon to Unban**. These are personal choices, not an Unban ballot.
If multiple players choose the same Pokémon, that Pokémon is simply Unbanned once; overlapping choices are not refunded or reassigned.
#### Pandaemonium Acquisition
After all Unbans resolve, the Pandaemonium roller chooses **1 Pokémon that was Unbanned through Pandaemonium and adds it directly to their roster**.
If another player owned that Pokémon, this does not remove their copy; Bans are species-wide eligibility rules, while the Pandaemonium reward creates a roster acquisition for the roller.
### 2. New World Order
Steal **20% of each other player's current cash balance**. All stolen cash is transferred directly to the Chaos roller.
### 3. Game Master
Reveal **10 Gym Modifiers**. The Chaos roller chooses **3**; all 3 apply to the **entire league during the next Gym**.
The roller also gains **+1 Action for the next 3 Gyms**.
### 4. Roster Roulette
Take all **6 Pokémon each player brought to the Battle Phase** — 30 Pokémon total. Randomly shuffle them into **5 new groups of 6**.
The Chaos roller chooses which group becomes theirs first. The remaining 4 groups are randomly assigned to the other players.
Roster Roulette intentionally also remains available in Roster Gate.
### 5. Class Shuffle
Every player randomly rolls a new eligible Trainer Class using the simultaneous Class Shuffle rules from Chapter 9. The five old Classes are temporarily released from the occupied pool, so players may roll one another's former Classes, but no player may end with their own pre-shuffle Class and all five finalized Classes must remain unique.
After all 5 results are revealed, the Chaos roller may take **any 1 of the five rolled Classes** for themselves. If the roller takes another player's result, that player receives the **roller's originally rolled Class** instead.
That swap is legal only if both affected players still finish with Classes different from their own pre-shuffle Classes. A swap that would return either player to their old Class is not an eligible choice.
After the final assignment is locked, all five players obtain their new Classes normally, begin fresh Class lifetimes, and resolve applicable on-obtain effects.
Class Shuffle intentionally also remains available in Identity Gate.
### 6. Black Market Crash
Each player contributes **up to 3 Tokens they own** to a shared pool.
A player may only receive as many Tokens from the pool as they contributed. If a player contributes 1 Token, they receive 1 Token back; if they contribute 2, they receive 2; if they contribute 3, they receive 3.
Shuffle the shared pool. The Chaos roller chooses their replacement Tokens first, up to the number they contributed. Every other player then receives random Tokens from the remaining pool until they have received exactly as many as they contributed.
After the redistribution, the Chaos roller gains **1 Ditto Token**.
### 7. Perk Shuffle
Every player rerolls **all active non-consumable Perks** into random eligible Perks of the same tier, preserving each player's existing Silver, Gold, and Crystal Perk counts.
The Chaos roller generates **2 complete replacement loadouts** for their own Perks and chooses which loadout to keep.
### 8. Migration
Reshuffle and regenerate **every Route's resident population** across the league. Migration replaces the current persistent Route resident pools with new resident pools while preserving the normal **Regional Variance** rules, so each region retains its recognizable encounter identity.
After the reshuffle, the Migration roller immediately receives bonus encounter opportunities from the new Route ecosystem based on the tier they pursue:
- If they pursue a Pokémon at the **current Gym's Natural Battle Tier or lower**, they receive **2 encounter opportunities**.
- If they pursue a Pokémon **above the current Gym's Natural Battle Tier**, they receive **1 encounter opportunity**.
These are immediate Migration bonus encounters and do not require spending a normal Route Action.
### 9. The Great Reset
The Chaos roller chooses **1 reset** to apply to **every other player in the league**. The roller and all of their Pokémon are unaffected.
Choose 1:
- **Level Reset** — reset all Pokémon owned by the other players back to their baseline/original levels.
- **Certification Reset** — remove all Battle Certifications and other permanent Badge reductions from the other players' Pokémon.
- **Pokémon Reset** — remove all eligible permanent Pokémon buffs and active Curses from the other players' Pokémon.
## Gate Identity
Chaos is a collection of effects that **shake a major pillar of Rival Saga**: legality, economy, Gym rules, rosters, Trainer Classes, Tokens, Perks, Routes/acquisition, or Pokémon progression. Strong effects may also appear in their natural thematic Gates; Chaos does not require exclusivity. The defining rule is that the table changes for everyone while the roller receives the strongest position inside the disruption.
## Locked Slice Distribution
Chaos Gate is available only to 4th and 5th Place.
<table fit-page-width="true" header-row="true">
<tr>
<td>Slice</td>
<td>4th</td>
<td>5th</td>
</tr>
<tr>
<td>Pandaemonium</td>
<td>13%</td>
<td>10%</td>
</tr>
<tr>
<td>New World Order</td>
<td>13%</td>
<td>11%</td>
</tr>
<tr>
<td>Game Master</td>
<td>12%</td>
<td>14%</td>
</tr>
<tr>
<td>Roster Roulette</td>
<td>8%</td>
<td>15%</td>
</tr>
<tr>
<td>Class Shuffle</td>
<td>12%</td>
<td>11%</td>
</tr>
<tr>
<td>Black Market Crash</td>
<td>15%</td>
<td>7%</td>
</tr>
<tr>
<td>Perk Shuffle</td>
<td>14%</td>
<td>8%</td>
</tr>
<tr>
<td>Migration</td>
<td>10%</td>
<td>9%</td>
</tr>
<tr>
<td>The Great Reset</td>
<td>3%</td>
<td>15%</td>
</tr>
</table>

## 📌 12.3.A Cross-Gate Decisions

Source: https://app.notion.com/p/3cfee8471dea81c78d59f91bc004baf5?pvs=204

<callout icon="📌" color="gray_bg">
	**Cross-Gate historical/coordination notes.** All 12 Gates are now implementation locked; this page preserves decisions that apply across Gates or explain removed/merged concepts. Individual Gate pages and the current Victory Road framework control if this page ever conflicts with them.
</callout>
## Wheel Structure
- Victory Road uses a **Gate → Slice** two-spin system.
- Placement affects both Gate odds and slice odds.
- Lower placements receive stronger comeback access; higher placements can still high-roll at lower rates.
- A future effect may let a player **choose a Gate**, but the player still uses their placement-specific Gate sub-spin.
## Global Reward Decisions
- **Shiny:** no longer exists as a Gate slice or standalone Victory Road reward. Every full Victory Road roll instead has an independent **15% Shiny chance**. A successful check grants a cosmetic Shiny unlock for 1 owned Pokémon while the normal Victory Road reward resolves unchanged.
- **Choose Your Path:** removed.
- **Team Rocket:** removed.
- **Ground Zero:** removed because Field Tokens are obsolete.
- **The Great Reset:** restored to Victory Road as a **Chaos Gate** slice. The roller chooses one league-wide reset to apply to every other player while remaining unaffected.
- **Lateral Move:** merged into the broader Roll a Perk concept.
- **Missing Piece + He's a Staple:** consolidated toward the stronger Missing Piece acquisition identity.
- Avoid unnecessary Token wrappers when an effect can resolve directly.
## Existing Strong Effects to Preserve
- **Forced Trade:** intentionally strong; roller chooses both Battle Phase Pokémon and the trade is permanent.
- **End of the Road:** roller releases 1 Pokémon from each other player; normal restoration rules may still matter.
- **Destroy Tokens effect:** preferred direction is destroy **1 Token from each other player**, rather than mass-targeting one player.
- **Clear Smog vs Haze:** Clear Smog is permanent buff removal; Haze is temporary suppression. Both can coexist.
- **Lake of Rage:** 2 Rage Candy Bar effects.
## Resolved Cross-Gate Implementation
- **Probability assignment:** complete. Gate probabilities are locked in **8.2 Placement & Reward Chances** and placement-specific slice distributions are locked on each Gate page.
- **Gym Modifier interactions:** resolved by the canonical **2.9 Gym Modifiers** framework. Victory Road Modifier sources use the established forced-Modifier, compatibility, conflict, load, and resolution-order rules there.
**Token Roulette is resolved through the completed Token Gate. Victory Road Challenge is superseded by the completed Risk Gate.**
## Design Philosophy
Victory Road should often feel **premium and game-changing**. Balance exciting effects through access, rarity, cost, eligibility, duration, or consequences rather than flattening them into generic rewards.

