> **Authority: IMPLEMENTATION REFERENCE / SOURCE SNAPSHOT**
> Notion and explicit user rulings remain authoritative. This is the bounded Rebrand acquisition source snapshot, not a claim that Class abilities are implemented.

# B2.4 Class acquisition sources — 2026-11-12

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea8114b965d13d8e668f89 as of 2026-10-21T05:52:12.257Z:
<page url="https://app.notion.com/p/3d6ee8471dea8114b965d13d8e668f89" icon="🎓">
<ancestor-path></ancestor-path>
<properties>
{"title":"9\\. Trainer Classes"}
</properties>
<iconMetadata>{"type":"emoji","emoji":"🎓"}</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Official Trainer Class chapter.</b> Rival Saga currently has <b>38 completed Trainer Classes</b>, each maintained as a native child page below. These pages are the player-facing Class catalog for the current rulebook.
</callout>

<callout icon="🔒" color="green_bg">
<b>CORE CLASS RULES LOCKED — Class ownership/uniqueness, initial assignment, Gym 1/Gym 5 free rerolls, Reroll Token access, 9-Gym lifetime, Class Age timing, on-obtain sequencing, copied-Class handling, persistence defaults, simultaneous Class changes, and Rebrand resolution are finalized for the current ruleset.</b> Individual Class ability pages remain separately auditable and are not automatically locked by this callout.
</callout>

The <b>Rival Saga Trainer Class Compendium — V2 Updated — 2026-08-18</b> remains a source/provenance and detailed implementation reference where a Class page explicitly points to an Exact / Detailed Rule or Website Handling note that has not yet been migrated natively. Current rulebook terminology and later locked rulings always override older source labels or superseded systems.

Historical source text may therefore mention retired names or mechanics. Those references do not restore old systems; use the current equivalents and shared compatibility rules in this chapter.

# Class Lifecycle

## Class Eligibility & Uniqueness

Trainer Classes are <b>globally unique while owned</b>. Two players cannot own the same Trainer Class at the same time.

Whenever a player rolls or rerolls a Class, the result must be an <b>eligible Class they do not already own</b>. A Class reroll can never return the same Class that player is replacing, even if that old Class would otherwise become unowned during the change.

Classes currently owned by other players are not eligible results during an ordinary individual Class roll.

### Simultaneous Class Changes

When an effect such as <b>Class Shuffle</b> changes multiple players' Classes simultaneously, temporarily release the participating players' current Classes from the occupied pool for that resolution.

Each participant must still finish with a <b>different Class from the one they personally had before the shuffle</b>, and all finalized Class results must remain globally unique. A player may therefore receive a Class that another participating player owned immediately before the shuffle, provided no duplicate ownership exists in the final state.

## Initial Class Assignment

Before <b>Series 1, Gym 1</b> begins, every player receives a randomly rolled eligible Trainer Class.

After the initial roll, each player has their normal <b>free Gym 1 Class reroll option</b>. A player may keep the Class they rolled or use that free reroll to generate a different eligible Class.

## Free Class Rerolls

Every player receives <b>1 free Class reroll option at the beginning of Gym 1 and Gym 5</b>.

These rerolls occur in the pre-Gym Class window before that Gym begins normal play. A free Class reroll is optional. If used, the newly rolled eligible Class permanently replaces the player's previous Class and becomes their actual Trainer Class.

## Reroll Tokens & Class Wheels

<b>Reroll Tokens may be used on normal Class rolls and rerolls</b>, including initial Class assignment, the free Gym 1 / Gym 5 rerolls, and the forced reroll caused by Class lifetime expiration, unless a specific source explicitly prevents rerolls.

The player who controls the Class roll is the player who may spend Reroll Tokens on it. Rebrand is the important exception to ordinary self-rolls: the Rebrand user controls the target's Class wheel and therefore controls reroll-token use for that resolution.

Every rerolled result must still obey Class eligibility and global uniqueness.

## Class Lifetime

A Trainer Class receives a full <b>9 counted Gyms</b> of lifetime.

When a Class is first obtained, its <b>Class Age is 0</b>. Class Age advances only when a new Gym begins while that player already holds the Class.

- A Class obtained <b>before a Gym begins</b>, including through the normal Gym 1 / Gym 5 pre-Gym Class window, counts that upcoming Gym as <b>Gym 1</b> of its lifetime.
- A Class obtained <b>during an active Gym</b> remains at Class Age 0 for the rest of that Gym. Its first counted Gym is the next Gym that begins.
- After the Class has completed its <b>9th counted Gym</b>, it expires before the next Gym begins and is forcibly rerolled into a different eligible Class.

The replacement Class starts a fresh lifetime. This means a trainer who keeps the same Class for its full natural lifespan can, for example, use one Class for all 9 Gyms of a Series and receive the forced replacement before the next Series begins.

Obtaining a different Class through any permanent Class-change effect also creates a new Class instance with its own fresh 9-Gym lifetime unless that effect explicitly says otherwise.

## Obtaining a Class & On-Obtain Effects

When a player obtains a Trainer Class, resolve the Class change first. The new Class becomes that player's actual Trainer Class before any ability that says <b>"when you obtain this Class"</b> resolves.

Use this order:

1. <b>Obtain the Class</b> — finalize the Class result and replace the previous Class.
2. <b>Update Class state</b> — the new Class is now the player's actual Class and begins at Class Age 0.
3. <b>Resolve on-obtain effects</b> — resolve any ability triggered by obtaining that Class.
4. <b>Continue normal play</b> — after all required on-obtain resolution is complete.

This same ordering applies whether the Class came from the initial assignment, a free reroll, the 9-Gym forced reroll, Rebrand, Promotion, Class Shuffle, or another explicit permanent Class-change effect.

## Copying a Class Is Not Obtaining It

Temporarily copying, borrowing, suppressing, or gaining access to another Trainer Class's ability <b>does not count as obtaining that Trainer Class</b> unless the effect explicitly says that actual Class ownership changes.

A copied Class ability therefore:

- Does not trigger <b>"when you obtain this Class"</b> effects.
- Does not start or replace a Class lifetime.
- Does not make the copying player the owner of that Class.
- Does not violate global Class uniqueness merely because another player currently owns the copied Class.

The player's actual owned Trainer Class remains unchanged.

## Class-Dependent vs. Permanent Effects

Losing a Trainer Class removes effects whose continued existence depends on still owning that Class, unless the effect explicitly says otherwise.

By default:

- <b>Class-dependent effects</b> disappear when the player loses the Class. This includes temporary bonuses, permissions, stored privileges, or Pokémon modifications whose text or function requires the Class to remain owned.
- <b>Permanent Pokémon development</b> already granted by the Class remains attached to that Pokémon after the Class is lost, unless the effect explicitly gives it a shorter duration.

<b>Blackbelt</b> is the canonical distinction: a priority move permanently taught through <b>Priority Training</b> remains part of that Pokémon's permanent identity, while <b>Limit Break Training's +252 EV Cap</b> lasts only until the trainer loses Blackbelt.

When an individual Class ability explicitly defines its own persistence, that specific wording overrides this default.

## Rebrand Procedure

<b>Rebrand</b> is a Control-timing Class-change effect.

When Rebrand resolves:

1. Choose the legal target specified by the Rebrand source.
2. <b>Freeze the current game state.</b> Normal play does not continue while the Class wheel is resolving.
3. Generate the target player's new Class using the eligible <b>Class wheel</b>.
4. The <b>player who used Rebrand</b> controls this wheel resolution and is the player allowed to spend legal <b>Reroll Tokens</b> on the Class result. The targeted player does not gain reroll authority merely because their Class is being changed.
5. Once the Class result is finalized, the target immediately obtains that Class using the normal Class-change and on-obtain sequence above.
6. After all required Class and on-obtain resolution is complete, <b>resume the frozen game state</b>.

A Class ability cannot be activated merely in response to Rebrand to escape or invalidate the pending Class change unless an effect explicitly has legal reaction timing that says otherwise.

## Shared V2 Class Compatibility Rules

### Type Packages

Existing customization, recipient-cost, and release-material privileges remain. <b>Type Vision</b> replaces the old Hidden Grotto clause: while holding a matching Type Package, privately know permanent Route residents whose natural typing matches either class type, even if they have not been publicly discovered.

### Game Corner

Game Corner results cannot be rerolled, replaced, repeated, or manipulated by ordinary outside reroll effects unless the specific Game Corner game or effect explicitly permits it. <b>Gambler — Casino Regular</b> is an explicit exception.

### Unrecoverable Releases

Graveyard sacrifices and other releases explicitly marked <b>unrecoverable</b> cannot be intercepted or recovered. This overrides effects such as <b>Breeder — Rescue Shelter</b> and <b>Professor — Sent To The Professor</b>. Scientist Fusion donors are explicitly unrecoverable.

### Legacy / Battle Box

<b>Legacy</b> is the historical collection. <b>Battle Box</b> is the eligible Legacy subset, not the active roster. Class effects reference these states directly rather than the removed PC Action or artificial Legacy generation.

## Customization Power Rules

### Apex Eligibility

<b>Safari, Safari Elite, Poké, and Poké Elite Natural Tier Pokémon</b> may receive Standard or Apex custom Moves and Abilities. Higher Natural Tiers may receive Standard customization only.

Eligibility is anchored to <b>Natural Tier</b>, not current Battle Tier, Levels, EVs, Battle Certification, Legacy buffs, or later investment.

- <b>Standard:</b> Normal legal customization. Natural move/Ability access is unaffected unless another rule says otherwise.
- <b>Apex:</b> Intentionally extreme customization reserved for Apex-eligible lower Natural Tiers. Apex is not a universal ban list.
- <b>Forbidden:</b> Cannot be granted through customization to any Pokémon.

### Explicit exceptions to Apex customization restrictions

- <b>Apex restrictions govern ordinary Move/Ability customization or Injection; they are not a universal access ban.</b> Specific game mechanics can explicitly bypass them.
- <b>Fusion</b>, including City Gate Fusion Lab and Scientist Fusion, is such an exception: it grants the Host donor Move/Ability <b>access</b>, not an ordinary Injection. This may include Apex-listed Moves or Abilities on a Host that would not normally qualify for Apex customization (for example, Fishious Rend transferred from Dracovish).
- <b>Forbidden</b> Moves/Abilities (including Wonder Guard) are <b>not</b> granted through Fusion. General legality checks remain.
- Future <b>Trainer Class and Perk</b> mechanics may specify additional, narrowly defined Apex exceptions. No blanket Apex exemption is created for other effects.

### Apex Moves

- Fishious Rend
- Last Respects
- Double Iron Bash
- Quiver Dance
- Victory Dance
- Shell Smash
- Geomancy
- Fillet Away

### Apex Abilities

- Moody
- Huge Power
- Pure Power
- Contrary
- Shadow Tag
- Arena Trap
- Hadron Engine
- Orichalcum Pulse
- Simple
- Water Bubble

### Forbidden

- Wonder Guard

### Balance Watchlist — Currently Standard / Legal

- Shift Gear
- Rage Fist
- Population Bomb
- Shed Tail

## Source Status

The Aug. 18 V2 compatibility audit is marked complete. Updated class tabs preserve unchanged abilities and replace V1 collisions with the locked V2 rulings. Historical balance/matrix tabs remain reference-only when they conflict with the V2 class tabs and shared rules above.

Some player-facing Quick Read cells in the source intentionally use <b>…</b> as shorthand. When a class page contains that shorthand, use the class's detailed <b>Exact / Detailed Rule</b> and <b>Ruling / Website Handling</b> in the linked V2 compendium for full implementation behavior until that detailed ruling is migrated natively into Notion.

---

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)

<page url="https://app.notion.com/p/3d6ee8471dea81f99dfff868f7dcc890">
Fisherman
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81358f6fe5a7f204df96">
Aroma Lady
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81dcb654eaa6d5534e1a">
Firebreather
</page>

<page url="https://app.notion.com/p/3d6ee8471dea8124afa5d5836a36dd4a">
Electrician
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81e4a63de0fc4487a1c9">
Ninja
</page>

<page url="https://app.notion.com/p/3d6ee8471dea8145aebac0e731089f2c">
Youngster
</page>

<page url="https://app.notion.com/p/3d6ee8471dea8191bf2dc68d37646a61">
Mystic
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81e8ac03f4ae190e07f6">
Hex Maniac
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81008c47fefd9b1df6f9">
Bug Catcher
</page>

<page url="https://app.notion.com/p/3d6ee8471dea814fb2d9ef2fc7ddc2cd">
Birdkeeper
</page>

<page url="https://app.notion.com/p/3d6ee8471dea816c8735e645cefb3ef3">
Blackbelt
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81cb95bcf68db92e1da0">
Mechanic
</page>

<page url="https://app.notion.com/p/3d6ee8471dea817bb4a2cba73293179b">
Snowboarder Skier
</page>

<page url="https://app.notion.com/p/3d6ee8471dea811d9dedfae8c6ed490c">
Dragon Tamer
</page>

<page url="https://app.notion.com/p/3d6ee8471dea8153bd9bc980b0d25eb6">
Fairy Tale Girl
</page>

<page url="https://app.notion.com/p/3d6ee8471dea815db228e3b97b2f1805">
Plasma Grunt
</page>

<page url="https://app.notion.com/p/3d6ee8471dea811ebd5cc7c8b0bbce0c">
Hiker
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81fe8d9cc63f1501bd08">
Parasol Lady
</page>

<page url="https://app.notion.com/p/3d6ee8471dea811c8707c38c63c8718c">
Rocket Grunt
</page>

<page url="https://app.notion.com/p/3d6ee8471dea813eadb9de490bef4639">
Sailor
</page>

<page url="https://app.notion.com/p/3d6ee8471dea817cb2facba8614e07f6">
Professor
</page>

<page url="https://app.notion.com/p/3d6ee8471dea8153bdaad30be8c8a9ea">
Ace Trainer
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81b1ad0ccd394e646a13">
Rich Kid
</page>

<page url="https://app.notion.com/p/3d6ee8471dea8198ac6cd78cd482d3cf">
Collector
</page>

<page url="https://app.notion.com/p/3d6ee8471dea8157a85ed76dc06eaac6">
Veteran
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81b69191c2a579802aac">
Gambler
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81c89792ca5cd6d3575d">
Ranger
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81859fd1d087ba55b1aa">
Breeder
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81ec9d68e9ba2693d744">
Juggler
</page>

<page url="https://app.notion.com/p/3d6ee8471dea8164a085d45a7fc7c899">
Rival
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81e79888c11f177d7aac">
Protagonist
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81b58d54f14b39b23af2">
Guitarist
</page>

<page url="https://app.notion.com/p/3d6ee8471dea813d8dd7c6c47dd94fc3">
Painter
</page>

<page url="https://app.notion.com/p/3d6ee8471dea8130bae4d9d9fc048464">
Scientist
</page>

<page url="https://app.notion.com/p/3d6ee8471dea812789f8cb8a39c2f8f4">
Winstrate Family
</page>

<page url="https://app.notion.com/p/3d6ee8471dea8112bd4ce1dfaa3a4b51">
Actor
</page>

<page url="https://app.notion.com/p/3d6ee8471dea8182b995d445dcb17596">
Ruin Maniac
</page>

<page url="https://app.notion.com/p/3d6ee8471dea81fda5e7dba259a648fd">
Sage
</page>
</content>
</page>

## Fisherman

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81f99dfff868f7dcc890 as of 2026-09-09T16:56:40.198Z:
<page url="https://app.notion.com/p/3d6ee8471dea81f99dfff868f7dcc890">
<ancestor-path></ancestor-path>
<properties>
{"title":"Fisherman"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Water / Ice

Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the \$5,000 recipient discount.…

### Tackle Box

When you gain this class, gain 3 of each Rod type.

### Chosen Catch

Before resolving a Route encounter, choose 1 known Water- or Ice-type permanent resident on that Route. If your encounter rolls a Pokémon naturally matching Water or Ice, you may acquire the chosen resident instead.

### Catch And Release

When you encounter a Water- or Ice-type Pokémon, you may immediately reroll that encounter. When you catch or reroll a duplicate Water- or Ice-type Pokémon, gain \$500.

### School Of Fish

For every 2 Water- or Ice-type Pokémon you brought, gain 1 Extra Encounter Token and 1 Reroll Token, then choose 1 Water- or Ice-type Pokémon you brought; it permanently gains 1 Level.

### Drag Under

When any player rolls a wheel, you may release 1 Water- or Ice-type Pokémon from your roster. That player must reroll that wheel.

### Cold Storage

Whenever you release a Water- or Ice-type Pokémon, choose 1 Token you own. That Token cannot be stolen or destroyed until the End of the Next Gym. You may still use it normally.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Aroma Lady

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81358f6fe5a7f204df96 as of 2026-09-09T16:56:40.213Z:
<page url="https://app.notion.com/p/3d6ee8471dea81358f6fe5a7f204df96">
<ancestor-path></ancestor-path>
<properties>
{"title":"Aroma Lady"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Grass / Fairy

Shared Grass / Fairy Type Package. Includes Type Vision: privately know permanent Route residents whose natural typing matches either class type, even if not publicly discovered.

### Berry Access

All legal Berries are available to you without needing to own that Berry.

### Berry Harvest

Once per Gym at End of Battle Phase, if you brought a Berry, choose 1 Berry you brought and add it to your inventory.

### Berry Market

At End of Battle Phase, gain \$300 for every Berry brought to Battle Phase by another player. Each Berry counts separately.

### Shared Garden

At End of Battle Phase, for each other player who brought 0 Berries, choose 1 Pokémon you brought to Battle Phase. That Pokémon gains 2 levels. The same Pokémon may be chosen more than once.

### Bitter Fragrance

At End of Battle Phase, pay \$1,000 and choose one Pokémon that brought a Berry to Battle Phase. Restrict that Pokémon for 1 Gym.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Firebreather

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81dcb654eaa6d5534e1a as of 2026-09-09T16:56:40.230Z:
<page url="https://app.notion.com/p/3d6ee8471dea81dcb654eaa6d5534e1a">
<ancestor-path></ancestor-path>
<properties>
{"title":"Firebreather"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Fire / Fighting

Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the \$5,000 recipient discount.…

### Will-O-Wisp

When you gain this class, obtain Will-O-Wisp permanently.

### Flame Act

At Team Lock, if you brought at least 1 Fire- or Fighting-type Pokémon, gain 1 Flame Orb Curse. If you brought at least 3, gain 3 Flame Orb Curses instead.

### Feed The Flame

At the End of the Battle Phase, count the Pokémon brought holding Flame Orb because of your Flame Orb Curses. Rewards are cumulative: 1 grants +1 Level to a Fire/Fighting Pokémon you brought; 2 grants an Egg Move; 3 grants an Incinerate Token; 5 grants an additional Incinerate Token.

### Burn Payout

At End of Battle Phase, gain the burn payout once for each unique Pokémon species burned during the Battle Phase. Deduplicate by species across all players and games: four Meganium count once; Meganium and Bayleef count twice.

### Smoke Signal

Once per Gym, when another player protects a Pokémon from your Flame Orb Curse, regain that Flame Orb Curse. You cannot use another Curse during that Sabotage, and cannot use the regained Flame Orb Curse on that protected Pokémon during that Sabotage.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Electrician

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea8124afa5d5836a36dd4a as of 2026-09-09T16:56:40.244Z:
<page url="https://app.notion.com/p/3d6ee8471dea8124afa5d5836a36dd4a">
<ancestor-path></ancestor-path>
<properties>
{"title":"Electrician"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Electric / Steel

Uses the shared Electric package with Steel secondary.

### Thunder Wave

When you obtain this class, permanently obtain Thunder Wave.

### Live Wire

All Pokémon in your party may learn Volt Switch.

### Current Transfer

Your Electric- and Steel-type Pokémon may transfer buffs and nerfs between each other. During Team Building, transfer buffs or nerfs. After Team Lock, only nerfs may be transferred, including during Sabotage and Team Preview. Curses count as nerfs.

### Paralysis Bounty

At End of Battle Phase, gain \$200 for each unique opposing Pokémon you paralyzed during the Battle Phase.

### Fully Paralyzed

At End of Battle Phase, for each player you defeated this Gym, choose 1 Pokémon, 1 Item, 1 TM, and 1 Token. That player cannot use the chosen resources during the next Gym.

### Volt Switch

Before one of your battles begins, permanently swap 1 Pokémon in your party for 1 Electric- or Steel-type Pokémon in your roster.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Ninja

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81e4a63de0fc4487a1c9 as of 2026-09-09T16:56:40.258Z:
<page url="https://app.notion.com/p/3d6ee8471dea81e4a63de0fc4487a1c9">
<ancestor-path></ancestor-path>
<properties>
{"title":"Ninja"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Poison / Grass

Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the \$5,000 recipient discount.…

### Toxic

When you gain this class, obtain Toxic permanently.

### Hazard Pay

At the end of the Battle Phase, gain \$300 for each unique opposing Pokémon that became poisoned or badly poisoned because of your effects this Gym, and \$150 for each unique opposing Pokémon that became paralyzed or asleep because of your effects.…

### Toxic Cultivation

At the end of the Battle Phase, each Poison-type or Grass-type Pokémon you brought to Battle Phase gains +1 level.…

### Venom Seal

Once per Gym during Team Building, choose 1 type. No players can bring Pokémon of that type to Battle Phase. A dual-type Pokémon cannot be brought if either of its types matches the sealed type.

### Smoke Bomb

At any time, you may pay half the normal price of a Smokescreen Token to immediately purchase and use a Smokescreen Token.…

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Youngster

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea8145aebac0e731089f2c as of 2026-09-09T16:56:40.274Z:
<page url="https://app.notion.com/p/3d6ee8471dea8145aebac0e731089f2c">
<ancestor-path></ancestor-path>
<properties>
{"title":"Youngster"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 24 full class re-evaluation
</callout>

## Abilities

### Partner Pokémon

When you gain this class, choose any Pokémon you can legally add to your Active Roster. Add it to your Active Roster and make it your Partner Pokémon. If your Partner leaves your roster, choose a new Partner at the start of the next Action Phase.

### Beginner's Grit

Whenever you lose a battle, choose 1 Pokémon you brought to that battle. That Pokémon gains +1 level. There is no use limit.

### Partner Bond

At the end of each Gym, if your Partner Pokémon was brought to Battle Phase, it gains +1 level. If it scored 3 or more KOs that Gym, it gains +1 additional level. If it scored 6 or more KOs, it learns 1 legal Egg Move.

### Partner Promise

Once per Gym, when another player's effect would release, steal, or forcibly remove your Partner Pokémon from your roster, prevent that effect. Costs are not refunded.

### Role Model

At the end of each Gym, choose another player's Gym MVP. Then choose 1 Pokémon you brought to Battle Phase this Gym. That Pokémon permanently learns 2 moves that the chosen Gym MVP can legally learn.

### Rookie Interference

While you have this class, the highest-ranked player in the current Series and their Pokémon are unaffected by your effects.…

### Breakout Performance

At the end of each Gym, if 1 Pokémon on your Battle Phase team scored 10 or more KOs, you may trigger Breakout Performance.…

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Mystic

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea8191bf2dc68d37646a61 as of 2026-09-20T13:29:25.507Z:
<page url="https://app.notion.com/p/3d6ee8471dea8191bf2dc68d37646a61">
<ancestor-path></ancestor-path>
<properties>
{"title":"Mystic"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="✅" color="green_bg">
<b>Current-system integration:</b> Foresight Preview is an intentional class override of normal Foresight. Shrine is a charge-based class ability that temporarily unlocks <b>Dragon's Den, the current ninth Action location,</b> for Mystic during the current Gym. Dragon's Den is not part of Battle Frontier.
</callout>

<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Psychic / Dragon

Shared Psychic / Dragon Type Package. Includes Type Vision: privately know permanent Route residents whose natural typing matches either class type, even if not publicly discovered.

### Psychic TM

When you obtain this class, choose and permanently obtain any Psychic-type TM.

### Emergency Escape

At any legal time, immediately buy an Immunity or Teleport Token for 50% off and use it.

### Foresight Preview

You may use Foresight Tokens during <b>Team Preview</b>. When you do, <b>replace Foresight's normal targeting and reveal procedure</b> with this class effect: every player chooses <b>3 sets from their team</b> and reveals those sets <b>only to you</b>.

This is an intentional Mystic enhancement to Foresight, not an additional reveal layered on top of the normal 5-Pokémon Foresight effect.

### Psychic Payday

Gain \$500 for each Psychic-type Pokémon you bring to Battle Phase.

### Shrine

When you obtain Mystic, gain <b>2 Shrine Uses</b>. Whenever you <b>win a Gym</b>, gain <b>1 Shrine Use</b>. Unused Shrine Uses persist while you retain Mystic.

During the <b>Action Phase</b>, spend <b>1 Shrine Use</b> to gain personal access to <b>Dragon's Den for the current Gym</b>.

For the rest of that Gym, Dragon's Den becomes one of your available Action options. Each Dragon's Den visit still costs <b>1 Action</b> and follows the normal Dragon's Den visit rules, including its random recipient, 3 legal Dragon Deals, forced choice, visit limit, and closure rolls.

Shrine changes only how Mystic gains access: this Shrine-granted access expires at the <b>end of the current Gym</b> instead of using Dragon's Den's normal City Gate access duration.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Hex Maniac

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81e8ac03f4ae190e07f6 as of 2026-09-09T16:57:19.611Z:
<page url="https://app.notion.com/p/3d6ee8471dea81e8ac03f4ae190e07f6">
<ancestor-path></ancestor-path>
<properties>
{"title":"Hex Maniac"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Ghost / Bug

Uses the shared Ghost package with Bug secondary.

### Double Grave

After Team Preview and all team alterations are complete, gain 1 Curse Wheel roll for every 2 Ghost- or Bug-type Pokémon on the final Battle Phase team. A Pokémon counts once even if both types.

### Hexproof Breaker

After another player prevents or becomes unaffected by one of your Curses, or after a locked-team swap removes a Pokémon from one of your Curse applications, resolve that prevention/swap first.…

### Cursed Mark

For the current Gym and next 2 Gyms, every Curse you successfully resolve also affects each legally targetable Pokémon carrying your Cursed Mark. Marks expire after duration or immediately when you lose Hex Maniac.

### Ability Hex

During Sabotage, choose one Pokémon on a locked Battle Phase team and overwrite its ability with Truant, Slow Start, or Stall for the Battle Phase. The Pokémon must use the overwritten ability. Ability Hex counts as a Curse.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Bug Catcher

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81008c47fefd9b1df6f9 as of 2026-09-09T16:57:19.636Z:
<page url="https://app.notion.com/p/3d6ee8471dea81008c47fefd9b1df6f9">
<ancestor-path></ancestor-path>
<properties>
{"title":"Bug Catcher"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Bug / Ground

Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the \$5,000 recipient discount.…

### Bug Net

Once per Gym when any player has a pending encounter, use Bug Net to replace it. On yourself: 1 random Bug from the current Battle Tier or lower. On an opponent: 1 random Bug from a tier lower than current; they must take it. No opponent use if no lower tier exists.

### Spider Web

While you have this class, when you use an Arena Trap Token, you may turn it into Spider Web. Choose up to 2 different players; you may choose yourself as one.…

### Web Spinner

While you have this class, your Bug-type and Ground-type Pokémon may learn Sticky Web.

### Web Harvest

Once per Gym, immediately after you catch a Bug- or Ground-type Pokémon, you may pay \$2,000 to gain 1 Temporary Arena Trap. It expires at the End of the Gym.

### Metamorphosis

Once per Gym, at the End of the Battle Phase, choose 1 Bug-type Pokémon you brought. Permanently transform it into any Bug-type Pokémon from the next Battle Tier or below.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Birdkeeper

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea814fb2d9ef2fc7ddc2cd as of 2026-09-09T16:57:19.657Z:
<page url="https://app.notion.com/p/3d6ee8471dea814fb2d9ef2fc7ddc2cd">
<ancestor-path></ancestor-path>
<properties>
{"title":"Birdkeeper"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Flying / Normal

Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the \$5,000 recipient discount.…

### Heavy-Duty Boots

When you obtain this class, obtain 1 Heavy-Duty Boots permanently.

### Flock Bonus

Once per Gym, whenever you obtain a Flying-type Pokémon, you may immediately add another random Flying-type Pokémon to your roster.

### Fly

When taking a Route Encounter Action, you may Fly instead: release 2 Flying-type Pokémon, choose any Route, reveal 4 encounter options, and acquire up to 2. You may release 1 additional Flying-type Pokémon to reroll all 4 options once.

### Shared Movepool

Your Flying types have access to moves from the last 3 Flying types you caught. If one of those last 3 Flying types is removed from the roster, access is lost until a new Flying type is caught.…

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Blackbelt

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea816c8735e645cefb3ef3 as of 2026-09-09T16:57:19.678Z:
<page url="https://app.notion.com/p/3d6ee8471dea816c8735e645cefb3ef3">
<ancestor-path></ancestor-path>
<properties>
{"title":"Blackbelt"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Fighting / Dark

Uses the shared Fighting package with Dark secondary.

### Fighting TM

When you obtain this class, permanently obtain 1 Fighting-type TM.

### Unshaken

Your Pokémon's buffs cannot be changed or removed by other players.

### Fighting Draw

Whenever you obtain a Fighting-type Pokémon, immediately add another random Fighting-type Pokémon to your roster.

### Priority Training

At End of Battle Phase, choose 1 Pokémon you brought and permanently teach it any priority move.

### Limit Break Training

At End of Battle Phase, choose 1 Pokémon you brought. Restrict it, then increase its EV Cap by 252. The EV-cap increase remains until you lose Blackbelt.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Mechanic

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81cb95bcf68db92e1da0 as of 2026-09-09T16:57:19.702Z:
<page url="https://app.notion.com/p/3d6ee8471dea81cb95bcf68db92e1da0">
<ancestor-path></ancestor-path>
<properties>
{"title":"Mechanic"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Steel / Fire

Shared Steel / Fire Type Package. Includes Type Vision: privately know permanent Route residents whose natural typing matches either class type, even if not publicly discovered.

### Full Shop Access

Your Item and TM Shops are completely unlocked.

### Salvage Market

During Shop Phase, you may sell Items, TMs, and Tokens for 50% of their value.

### Iron Ball Supply

At Start of Battle Phase, gain 1 Iron Ball Curse.

### Steel Spark

Once per Gym, when you obtain a Steel- or Fire-type Pokémon, immediately gain 1 free Route encounter opportunity. This does not spend an Action.

### Scrap Metal

At End of Battle Phase, choose any Steel-type Pokémon a player brought. Release it. Then gain \$3,000 and 1 Iron Ball Curse.

### Overload Loop

If a Pokémon with an Iron Ball Curse was brought to Battle Phase, you may use Scrap Metal again.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Snowboarder Skier

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea817bb4a2cba73293179b as of 2026-09-09T16:57:58.635Z:
<page url="https://app.notion.com/p/3d6ee8471dea817bb4a2cba73293179b">
<ancestor-path></ancestor-path>
<properties>
{"title":"Snowboarder Skier"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 24 full class re-evaluation
</callout>

## Abilities

### Type Package --- Ice / Ghost

Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the \$5,000 recipient discount.…

### Frost Counters

Frost Counters are player statuses applied by your Snowboarder / Skier abilities. A player can have a maximum of 3 Frost Counters from you.…

### Stance Swap

Once per Gym, during any legal control-effect window, you may activate Stance Swap. It cannot be activated as a response.…

### Shared Technique

During Team Building, choose 2 Ice-type Pokémon from your roster. Those Pokémon cannot be brought to Battle Phase. Your Ice-type Pokémon brought to Battle Phase may learn any moves known by those 2 chosen Pokémon for this Battle Phase.…

### Cold Front

While in Snowboarder Stance, during the Action Phase, the first time each Gym you visit the same location as another player, apply 1 Frost Counter to that player.

### Powder Trail

While in Skier Stance, at the end of the Battle Phase, apply 1 Frost Counter to each player you defeated this Gym.

### Cold Tax

After you switch into Snowboarder Stance, you may trigger Cold Tax. Each player pays you \$250 for each Frost Counter they have from you.

### Downhill Target

After you switch into Skier Stance, you may trigger Downhill Target. Choose 1 player with at least 1 Frost Counter from you.…

### Permafrost

After you switch stances, after the new stance trigger resolves or is skipped, you may trigger Permafrost. Remove 3 Frost Counters from 1 player. Choose 1 Trainer Class ability that player controls. That ability is Frozen until that player changes classes. A Frozen ability cannot be used and has no effect. This effect ignores Trainer Class abilities.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Dragon Tamer

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea811d9dedfae8c6ed490c as of 2026-09-21T19:51:43.775Z:
<page url="https://app.notion.com/p/3d6ee8471dea811d9dedfae8c6ed490c">
<ancestor-path></ancestor-path>
<properties>
{"title":"Dragon Tamer"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Dragon / Flying

Shared Dragon / Flying Type Package. Includes Type Vision: privately know permanent Route residents whose natural typing matches either class type, even if not publicly discovered. Listed Dragon ability pool remains Pressure, Rough Skin, Dragon's Maw, Neuroforce, Mega Launcher, Mold Breaker.

### Dragon Calling

Once per Gym when taking a Route Encounter Action, pay \$2,000 and use Dragon Calling instead of the normal encounter. Choose Dragon or Flying, generate 4 random Pokémon of that type from up to 2 Battle Tiers above current, and choose 1 to acquire.

### Dragon Trial

At the end of each Gym, if 2 different Dragon-type Pokémon you brought to Battle Phase each scored 4 or more KOs, both Pokémon gain +3 levels and 1 legal Egg Move.

### Badge Offering

Once per Gym, consume a Badge on a party slot containing a Dragon-type Pokémon. That Badge has x3 effect. The boosted slot must contain a Dragon-type Pokémon during Battle Phase or the boost is lost.…

### Dragon's Presence

Once per Gym during Team Building, choose 1 opposing Pokémon being prepared for Battle Phase. Haze 1 non-natural buff from that Pokémon for this Battle Phase only.

### Ancient Roar

Once per Gym, when another player's Pokémon would be swapped for a different Pokémon after Team Lock, you choose which eligible Pokémon on their locked team is swapped in. Ancient Roar does not create a swap; it only controls an existing forced swap.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Fairy Tale Girl

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea8153bd9bc980b0d25eb6 as of 2026-09-17T21:54:21.439Z:
<page url="https://app.notion.com/p/3d6ee8471dea8153bd9bc980b0d25eb6">
<ancestor-path></ancestor-path>
<properties>
{"title":"Fairy Tale Girl"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Fairy / Psychic

Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the \$5,000 recipient discount.…

### Silencing Aura

When a Pokémon gains a buff, you may apply Silencing Curse to that Pokémon. The buff resolves first; Silence is a follow-up effect, not prevention. If Silence resolves, the affected player revises that Pokémon to 2 legal move slots.

### Vow of Silence

During Team Building, apply Silencing Curse to one Pokémon you own for <b>2 Gyms</b>.

### Fairy Tale Transformation

When a Pokémon you own becomes Silenced, immediately give that Pokémon <b>1 Normal- or Fairy-type move</b> and <b>1 Ability ending in -ate or -ize</b>. These grants are <b>permanent</b> and remain on that Pokémon after the Silencing Curse ends.

### Curtain Call

When you use a Parting Shot Token or equivalent Parting Shot-style effect, cleanse the relevant Curse, then you may swap a Pokémon on your team for a Pokémon in your roster and Silence the swapped-in Pokémon.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Plasma Grunt

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea815db228e3b97b2f1805 as of 2026-09-09T16:57:58.679Z:
<page url="https://app.notion.com/p/3d6ee8471dea815db228e3b97b2f1805">
<ancestor-path></ancestor-path>
<properties>
{"title":"Plasma Grunt"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Dark / Poison

Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the \$5,000 recipient discount.…

### Liberation Tactics

At Start-of-Gym Resolution, gain 1 Wicked Blow Token.

### Corrupt Payroll

After Team Preview is complete and teams move into actual battles, gain \$500 for each Dark-type or Poison-type Pokémon on your locked Battle Phase team. A Dark/Poison Pokémon counts twice.

### Dirty Trick

Once per Gym, when another player uses an activated effect or resolves a triggered effect, call heads or tails and flip a coin.…

### Pokémon Center Shutdown

While you have this class, the Pokémon Center is closed. Players cannot use it.

### Mass Liberation

Once per series during the Action Phase, choose up to 2 Pokémon from each other player's active roster. Each chosen Pokémon's owner may pay you \$3,000 per chosen Pokémon to prevent its release.…

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Hiker

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea811ebd5cc7c8b0bbce0c as of 2026-09-09T16:57:58.694Z:
<page url="https://app.notion.com/p/3d6ee8471dea811ebd5cc7c8b0bbce0c">
<ancestor-path></ancestor-path>
<properties>
{"title":"Hiker"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 24 full class re-evaluation
</callout>

## Abilities

### Type Package --- Ground / Rock

Shared Ground / Rock Type Package. Includes Type Vision: privately know permanent Route residents whose natural typing matches either class type, even if not publicly discovered.

### Random Find

At the beginning of every Gym, obtain 1 random Item.

### Old Trail

The first time each Gym you take a Route Encounter Action, choose a Route, reveal 3 random undiscovered permanent residents there as normal public discoveries, resolve your normal encounter on that Route, and gain 1 Extra Encounter Token.

### Trail Experience

Whenever you obtain a Rock- or Ground-type Pokémon, gain 1 Trail Counter. Whenever you catch 2 Pokémon that were not in any other player's Active Roster when caught, gain 1 additional Trail Counter. Each Trail Counter adds 50 EVs to your Stone EV Pool; spending one permanently reduces the pool by 50 EVs.

### Field Work

Whenever you gain a Trail Counter, gain \$250.

### Trailside Trading

During the Shop Phase, you may sell Items you own for half their purchase price. Spend 1 Trail Counter while selling an Item to sell it for its full purchase price instead.

### Rock Slide

At the End of the Battle Phase, you may spend 3 Trail Counters to use Wicked Blow on 1 Pokémon another player brought to that Battle Phase.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Parasol Lady

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81fe8d9cc63f1501bd08 as of 2026-09-09T16:57:58.710Z:
<page url="https://app.notion.com/p/3d6ee8471dea81fe8d9cc63f1501bd08">
<ancestor-path></ancestor-path>
<properties>
{"title":"Parasol Lady"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Weather Institute

Permanently obtain Rain Dance, Sunny Day, Sandstorm, and Snowscape; gain \$2,000 for each already owned.

### Weather Ball Coverage

All Pokémon in your party may learn Weather Ball.

### Open Forecast

After all Gym Modifiers are rolled, choose 1 rolled modifier slot. Roll 1 additional modifier from that slot's same rarity pool, then choose whether the slot keeps its original modifier or uses the new one. The slot's rarity and total modifier count do not change.

### Forecast Partner

Gain Castform.

### Castform Forecast

Castform gains 2 levels for each unique weather condition set during Battle Phase.

### Forecast Pairing

During Team Building, choose up to 2 configured weather-related moves or abilities for \$3,000 each. Orichalcum Pulse and Mega Sol are blocked entries. The Forecast Pool is a configured whitelist.

### Forecast Transfer

At End of Gym, if you used 2 Forecast Pairing selections, release both recipients and pay \$5,000 to permanently transfer one selected move or ability to a different Pokémon.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Rocket Grunt

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea811c8707c38c63c8718c as of 2026-09-09T16:58:32.640Z:
<page url="https://app.notion.com/p/3d6ee8471dea811c8707c38c63c8718c">
<ancestor-path></ancestor-path>
<properties>
{"title":"Rocket Grunt"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Stick-Up

During Action Phase, when you visit the same location as another player, pay \$2,000 to steal 1 TM they own or \$3,000 to steal 1 Item they own. Master Ball Items cannot be stolen; Master Ball and Ultra Ball TMs remain legal targets.

### Team Rocket Supply

When you obtain this class, gain 2 Temporary Steal Tokens. They count mechanically as Steal Tokens and use normal Steal Token rules/counterplay, but may only be used at End of Battle Phase while you still hold Rocket Grunt.…

### Grunt Muscle

After Team Preview and all team alterations are complete, each Pokémon on your final Battle Phase team gains 3 temporary levels for every individual Battle Tier step it is below the current Battle Tier cap. Elite tiers count as individual steps.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Sailor

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea813eadb9de490bef4639 as of 2026-09-09T16:58:32.660Z:
<page url="https://app.notion.com/p/3d6ee8471dea813eadb9de490bef4639">
<ancestor-path></ancestor-path>
<properties>
{"title":"Sailor"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Life on the Seas

On your first Route Encounter each Gym, you may choose a Heading and receive a free standard Type Injection. If the Pokémon you finally acquire naturally matches the Heading, gain that Type Plate and keep sailing on your next Route Encounter; miss and the voyage ends for the Gym.

### Treasure Island

Once per Gym, Find a Passage can replace a Sailor Route result with 1 random current-tier-or-lower Pokémon of a chosen type. While holding 3 different Type Plates, you may destroy them to Discover Treasure Island for a six-Pokémon above-tier customized choice, \$5,000, and a random Treasure Cache.

### Smuggled Technique

Spend a Type Plate to smuggle one illegal same-type move into Battle Phase.

### Helping Hand

Sell each other player one extra Action per Action Phase.

### Maroon

Sacrifice five Pokémon to erase EVs from five chosen types for everyone, including yourself.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Professor

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea817cb2facba8614e07f6 as of 2026-09-09T16:58:32.682Z:
<page url="https://app.notion.com/p/3d6ee8471dea817cb2facba8614e07f6">
<ancestor-path></ancestor-path>
<properties>
{"title":"Professor"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Starter Research

When you gain this class, randomly receive 1 Grass starter, 1 Fire starter, and 1 Water starter. Each gains +1 Level.

### Sent To The Professor

Whenever another player releases a Pokémon, add that Pokémon to your roster. The releasing player may pay you \$1,000 to prevent this and release it normally. This applies even when the Pokémon is released as a cost, unless that release is explicitly marked unrecoverable.

### Starter Trial

At the end of each Gym, if you brought 2 or more starter Pokémon to Battle Phase, check each starter on your Battle Phase team. Each starter that scored 5 or more KOs gains +2 Levels and 1 legal Egg Move.

### Research Mentor

While you currently hold Professor, roll for a perk every 6 Saga Points instead of every 8. If you lose Professor, return to the normal perk schedule.

### Graduate Research

Once per Gym during the Action Phase, release 1 starter Pokémon that has completed a Starter Trial. During the next Gym, the Pokémon in your first team slot may learn 1 move of its own primary type.…

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Ace Trainer

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea8153bdaad30be8c8a9ea as of 2026-09-21T19:51:42.278Z:
<page url="https://app.notion.com/p/3d6ee8471dea8153bdaad30be8c8a9ea">
<ancestor-path></ancestor-path>
<properties>
{"title":"Ace Trainer"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Elite Recruit

When you obtain this class, Unban 1 Pokémon. Then choose 1 Pokémon from exactly one Battle Tier above the current Battle Tier cap and add it to your roster. Normal Battle Tier legality still applies.

### Untouchable

At Start of Gym, gain 1 Presence for every 2 battles won during the previous Gym, max 2. When you or one of your Pokémon would be affected by a negative effect, spend 1 Presence to prevent that effect against that player or Pokémon.…

### Momentum Mastery

Your Momentum payout is \$750 per Momentum instead of \$500.

### Badge Case

When you obtain this class, gain 2 Badges. Whenever you win a Gym, gain 1 Badge.

### Elite Conditioning

At End of Battle Phase, each Pokémon you brought to Battle Phase gains 50 additional EVs.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Rich Kid

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81b1ad0ccd394e646a13 as of 2026-09-09T16:58:32.720Z:
<page url="https://app.notion.com/p/3d6ee8471dea81b1ad0ccd394e646a13">
<ancestor-path></ancestor-path>
<properties>
{"title":"Rich Kid"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Rental Stable

When you obtain this class, select 1 Pokémon from every Tier and add the selected Pokémon to your Rental Stable.

### Secret Rental

Once per Gym, secretly bring 1 Rental Pokémon to Battle Phase. During Team Preview, pay \$1,000 multiplied by that Rental Pokémon's Tier value. A rental can only be used once.

### Premium Selection

After rolling a normal Route encounter, spend 1 charge and \$2,000 to generate 8 random Pokémon from that result's exact Battle Tier and choose 1 to acquire instead. Start with 2 charges; a Gym win restores 1, max 2.

### Daddy's Money

At the start of every Gym, gain \$2,500.

### Compensation Payout

If a Pokémon you own or an encounter you rolled is banned, stolen, cursed, restricted, or rerolled by another player, immediately gain \$1,000.

### Loan

During the Action Phase, you may take a \$10,000 loan. You cannot take another loan while unpaid debt remains. Repay \$11,000 total to clear the loan.…

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Collector

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea8198ac6cd78cd482d3cf as of 2026-09-17T21:54:15.385Z:
<page url="https://app.notion.com/p/3d6ee8471dea8198ac6cd78cd482d3cf">
<ancestor-path></ancestor-path>
<properties>
{"title":"Collector"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Collector Wheel

Each independent Route encounter opportunity begins its own Collector Wheel chain. This includes the normal Route encounter, separately purchased Extra Encounters, and independent free encounter opportunities.

For each opportunity, resolve its first encounter normally. After acquiring that Pokémon, spin Collector Wheel: a 55% hit grants another full encounter on the same Route. After each acquisition created by that chain, spin again and continue until a miss.

A new purchased or independent free encounter opportunity starts a new chain even if an earlier Collector Wheel chain already ended during the same Action Phase. The Collector Wheel itself cannot be rerolled.

### Team Showcase

For every 10 Pokémon in your party, your team gains +1 level for this Gym.

### Appraise Collection

Before the Action Phase ends, choose 1 Pokémon caught during the current Action Phase by any player. Gain \$600 multiplied by that Pokémon's tier value.…

### Complete The Collection

When you have caught a Pokémon of every type, you may Promote into another class.

### Type Collector

Once per Gym, when your Route encounter rolls a Pokémon whose natural type is represented among Pokémon you own, you may reroll that encounter.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Veteran

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea8157a85ed76dc06eaac6 as of 2026-09-09T16:59:09.874Z:
<page url="https://app.notion.com/p/3d6ee8471dea8157a85ed76dc06eaac6">
<ancestor-path></ancestor-path>
<properties>
{"title":"Veteran"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Best Friend

Gain an untouchable signature partner that steadily develops.

### Old Friends

Borrow one Legacy move for your current Battle Phase team.

### Legacy Discount

Buy Legacy Tickets for half price.

### War Stories

When you obtain Veteran, completely rebuild your Battle Box from eligible Legacy Pokémon up to its current maximum. After each Gym where Best Friend battled, you may retire 1 other active teammate you brought to Legacy and gain 1 Legacy Ticket.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Gambler

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81b69191c2a579802aac as of 2026-09-09T16:59:09.894Z:
<page url="https://app.notion.com/p/3d6ee8471dea81b69191c2a579802aac">
<ancestor-path></ancestor-path>
<properties>
{"title":"Gambler"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Bet Slip

Bet \$500 on every battle you are watching; correct picks pay \$1,000.

### Hot Streak

Parlay a correct payout onto later predictions and keep doubling until you cash out or miss.

### Parlay

Call three winners correctly to earn a premium Pokémon choice.

### Hedge

Change one prediction immediately before that battle starts.

### House Odds

Start with rerolls, buy them cheaply, and use them on anyone's rolls.

### Casino Regular

Once per Action Phase, visit Game Corner without spending an Action. Once during that visit, reroll 1 eligible Game Corner result; the specific game defines whether its result is eligible, and resolved choices cannot be rewound.

### Full House Jackpot

If every Bet Slip prediction you made is correct, your next Game Corner visit comps the base entry cost of every game once. Upgrades still cost normally and all game restrictions remain.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Ranger

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81c89792ca5cd6d3575d as of 2026-09-09T16:59:09.913Z:
<page url="https://app.notion.com/p/3d6ee8471dea81c89792ca5cd6d3575d">
<ancestor-path></ancestor-path>
<properties>
{"title":"Ranger"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Ranger Authority

Use Ranger Base once per Gym without spending an Action.

### Seasonal

Freely adapt your own forms and sell permanent form changes to other players.

### Natural Adaptation

Your first self-form change each Gym permanently develops that Pokémon.

### Encounter Expert

Once per Gym, reroll every Pokémon result generated by one encounter and keep the new results.

### Field Experience

Your entire submitted team gains Levels equal to the current Gym number.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Breeder

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81859fd1d087ba55b1aa as of 2026-09-18T03:11:29.262Z:
<page url="https://app.notion.com/p/3d6ee8471dea81859fd1d087ba55b1aa">
<ancestor-path></ancestor-path>
<properties>
{"title":"Breeder"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Selective Breeding

Battle Frontier <b>Day Care</b> is always available to you as an extra Training Offer. Once per Gym when using it, choose 1 trained Pokémon; instead of its normal TM reward, it permanently gains any legal Move or 1 AAA-approved Ability, while still gaining +3 Levels.

### Daycare Pairing

Whenever you use Battle Frontier <b>Day Care</b>, you may train a second Pokémon even if the offer normally trains only one. Both receive normal Day Care training; Selective Breeding may enhance only one.

### Rescue Shelter

Rescue another player's would-be release and adopt it next Gym.

### TM Discount

Buy your first TM each Gym for half price.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Juggler

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81ec9d68e9ba2693d744 as of 2026-09-09T16:59:09.952Z:
<page url="https://app.notion.com/p/3d6ee8471dea81ec9d68e9ba2693d744">
<ancestor-path></ancestor-path>
<properties>
{"title":"Juggler"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Juggle

Your abilities exchange equivalent game pieces between two other players.

### Catch Juggle

Swap two Pokémon that different players caught this Action Phase.

### Roster Juggle

Pay \$2,000 to exchange active-roster Pokémon between two players.

### Prop Juggle

Temporarily exchange two opponents' submitted held Items.

### Keep One in the Air

A Pokémon Juggle earns you a random Pokémon from the stronger exchanged tier.

### Hot Potato

Redirect one Sabotage effect away from your Pokémon.

### Street Performance

Collect \$500 from every player you affected with Juggler abilities.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Rival

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea8164a085d45a7fc7c899 as of 2026-09-09T16:59:09.974Z:
<page url="https://app.notion.com/p/3d6ee8471dea8164a085d45a7fc7c899">
<ancestor-path></ancestor-path>
<properties>
{"title":"Rival"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Infamy

Annoy each opponent once per Gym to gain Infamy, but lose it when you lose battles.

### Bully

Pick one player to ignore completely and gain Infamy for beating them.

### Notorious

Dominating at maximum Infamy permanently expands your reputation.

### Bad Reputation

Lock in teamwide Levels equal to half your Infamy.

### Dirty Tricks

Spend 2 Infamy to add 1 additional legal target to a negative effect.

### Trash Talk

When you use a Silencing Curse, you may spend 1 Infamy to make its Silence permanent.

### Later, Loser

Trade 1 Infamy and two current-Natural-Tier-or-higher Pokémon for a Master Ball effect on a pending Route encounter.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Protagonist

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81e79888c11f177d7aac as of 2026-09-09T16:59:40.449Z:
<page url="https://app.notion.com/p/3d6ee8471dea81e79888c11f177d7aac">
<ancestor-path></ancestor-path>
<properties>
{"title":"Protagonist"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Fame

Help or transact with each opponent once to gain Fame, but lose Fame when you lose battles.

### Rising Star

Keep growing your maximum Fame when the whole table already knows you.

### Star Power

Lock in teamwide Levels equal to half your Fame.

### Save the Day

Spend 2 Fame to remove one entire player and their Pokémon from a negative effect.

### Second Chance

Once per Gym for each opponent, after their encounter result is finalized but before acquisition, offer Second Chance as a Transaction. If accepted, generate one additional result from the same encounter source/rules and let them choose the original or new result.

### Shared Reward

Create the same valuable Token for yourself and another player.

### Supporting Cast

Choose a co-star and copy one eligible ability they perform.

### Plot Twist

After seeing teams, legally rewrite one of your Pokémon's submitted sets.

### Fan Favorite

Earn \$1,000 the first time another player helps you each Gym.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Guitarist

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81b58d54f14b39b23af2 as of 2026-09-09T16:59:40.464Z:
<page url="https://app.notion.com/p/3d6ee8471dea81b58d54f14b39b23af2">
<ancestor-path></ancestor-path>
<properties>
{"title":"Guitarist"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 13 Class Balance 2.0 continuity handoff
</callout>

## Abilities

### Type Package --- Normal / Electric

Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the \$5,000 recipient discount.…

### Sound TM

When you gain this class, choose 1 Sound Move TM, 1 Normal-type Move TM, or 1 Electric-type Move TM. If a Normal- or Electric-type move is chosen, it counts as a Sound move only for Guitarist abilities while you hold this class.

### Encore Training

After Battle Phase, choose 1 Pokémon in your party that used a Sound move during Battle Phase. Permanently give it Punk Rock, any ability ending in -ate or -ize, or 1 Sound move. A Pokémon can learn a maximum of 2 Sound moves through Encore Training.

### Sound KO Silence

Every Pokémon knocked out by one of your Sound moves during Battle Phase is affected by Silencing Curse for 1 Gym.

### Screech

Twice per Gym, after you roll a wheel or after an opponent rolls a wheel, you may reroll that wheel 3 times and choose 1 result to replace the original result.

### Improved Screech

Twice per series, when using Screech, you may improve it. After rerolling the wheel 3 times, choose 2 results instead of 1; both chosen results replace the original result.

### Win Recharge

After winning a Gym, restore 1 Screech use.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Painter

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea813d8dd7c6c47dd94fc3 as of 2026-09-09T16:59:40.478Z:
<page url="https://app.notion.com/p/3d6ee8471dea813d8dd7c6c47dd94fc3">
<ancestor-path></ancestor-path>
<properties>
{"title":"Painter"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Artist’s Toolkit

Gain a large control and encounter toolkit when Painter is obtained, then remain locked into Painter through the End of the next Gym.

### Sketch Access

While you have Painter, your Pokémon may select Sketch during Team Building. Sketch occupies a normal move slot. If Painter is lost, Painter-granted Sketch access ends and all pending or active Sketch Training statuses are removed.

### Sketch Training

Privately bring one Pokémon with Sketch; during the next Gym it may use any legal move in one move slot while Painter is retained.

### Class Smeargle

Gain a class-only Smeargle that permanently Levels up for every illegal move or Ability you bring to Battle Phase.

### Copy the Customization

Pay \$2,000 to permanently copy another player’s newly granted custom move or Ability onto one of your Pokémon.

### Paint

Once per Gym, spend an Action to create temporary copies of another player’s active-roster Pokémon and one Token they own.

### Full Palette

Select any legal Tera Type in Team Builder; each otherwise-illegal Tera Type brought costs \$500 after Battle Phase.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Scientist

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea8130bae4d9d9fc048464 as of 2026-10-21T05:52:12.257Z:
<page url="https://app.notion.com/p/3d6ee8471dea8130bae4d9d9fc048464">
<ancestor-path></ancestor-path>
<properties>
{"title":"Scientist"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Fusion

A Fusion combines a host's battle identity with a released donor's move and Ability access. <b>Fusion access is an explicit exception to normal Apex Natural Tier injection restrictions</b>: a donor's legal Apex-listed Moves/Abilities can be accessible to a Host that would not qualify for an Apex Injection. <b>Forbidden access (such as Wonder Guard) remains barred.</b> See the canonical Apex rule in Chapter 9 and the Fusion mechanics in City Gate Fusion Lab.

### Fusion Lab

Pay \$3,000 and sacrifice one Pokémon to permanently fuse its access into another.

### Specimen Procurement

Each new Fusion immediately awards 1 random Pokémon from the combined Safari + Safari Elite pool.

### Field Research

Earn \$500 per Fusion brought to Battle Phase.

### Contingency Protocol

Sacrifice a normal Pokémon to protect a Fusion, twice per Gym.

### Experimental Stability

Fusions ignore Haze and Clear Smog while Scientist is active.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Winstrate Family

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea812789f8cb8a39c2f8f4 as of 2026-09-09T16:59:40.503Z:
<page url="https://app.notion.com/p/3d6ee8471dea812789f8cb8a39c2f8f4">
<ancestor-path></ancestor-path>
<properties>
{"title":"Winstrate Family"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Family Archive

When you obtain Winstrate Family, move 3 Pokémon from Legacy into your Battle Box, then move 3 Pokémon from your Battle Box into your active party.

### Family Visit

Once per Gym when taking a Route Encounter Action, you may also make a free Legacy Encounter: reveal 3 random Battle Box Pokémon and choose 1 to retrieve.

### Family Business

After a loss, call a rematch with temporary current-tier family members.

### Legacy Substitute

Bring one Legacy Pokémon back for the rest of the Gym.

### Family Memory

Release the returning Legacy Pokémon so a current teammate inherits its battle identity.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Actor

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea8112bd4ce1dfaa3a4b51 as of 2026-09-09T16:59:40.516Z:
<page url="https://app.notion.com/p/3d6ee8471dea8112bd4ce1dfaa3a4b51">
<ancestor-path></ancestor-path>
<properties>
{"title":"Actor"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Role

Keep one copied Trainer Class ability as your current Role.

### Casting Call

Choose your Role at the Start of each Gym.

### Quick Change

Copy and immediately perform another player's eligible ability.

### Steal the Spotlight

Take over someone's ability, then steal a different Role from their class.

### Costume Change

Give a Pokémon Illusion for one battle and pay afterward.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Ruin Maniac

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea8182b995d445dcb17596 as of 2026-09-09T17:00:08.752Z:
<page url="https://app.notion.com/p/3d6ee8471dea8182b995d445dcb17596">
<ancestor-path></ancestor-path>
<properties>
{"title":"Ruin Maniac"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> July 24, 2026 balance pass
</callout>

## Abilities

### Type Package --- Rock / Water

Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the \$5,000 recipient discount.

### Rock Collection

When you obtain Ruin Maniac, permanently obtain any 1 Rock-type TM.

### Artifact Find

At the Start of each Gym, gain 1 random Item.

### Excavation

Once per Gym when taking a Route Encounter Action, you may Excavate instead of the normal encounter to gain 3 random Shards. Each Shard is independently Red, Blue, or Green.

### Field Research

At the End of the Battle Phase, gain 1 random Shard for each Rock- or Water-type Pokémon you brought.

### Ancient Power

At 2 brought Rock/Water Pokémon, permanently give 1 brought Rock/Water Pokémon +1 Level. At 3, permanently give 1 brought Rock/Water Pokémon access to 1 TM Move available to it. Rewards are cumulative.

### Smashed

Rock-type Pokémon below the current Battle Tier that you brought may use Head Smash and either Reckless or Rock Head during that Battle Phase.

### Workshop

During the Shop Phase, spend 3 matching Shards to obtain any legal TM in that category: Red for Physical, Blue for Special, or Green for Status.

### Shard Fusion

Spend mixed Shard recipes to immediately use Negate, Master Ball, or Wicked Blow. The replicated effect is used immediately and is not added to your bag.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>

## Sage

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3d6ee8471dea81fda5e7dba259a648fd as of 2026-09-09T17:00:08.769Z:
<page url="https://app.notion.com/p/3d6ee8471dea81fda5e7dba259a648fd">
<ancestor-path></ancestor-path>
<properties>
{"title":"Sage"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
<callout icon="🎓" color="gray_bg">
<b>Status:</b> V2 Updated — Aug 18, 2026

<b>Source Basis:</b> Finalized Class Balance 2.0 design session
</callout>

## Abilities

### Indulgence

Pay other players \$500 the first time they sabotage someone other than you.

### Sanctuary

Opponents must pay you \$1,000 to sabotage you.

### Martyrdom

Take the whole table's Sabotage onto yourself, get paid, and lose the class.

### Blessing

Reward one untouched Battle Phase Pokémon with a Blessing.

### Divine Favor

Blessings permanently grant Levels, then an Egg Move, then an approved Ability.

### Intercession

The first Curse aimed at someone else gives one of your Pokémon a Blessing.

---

The Aug. 18 V2 compendium also contains the host/Codex timing and implementation ruling for every ability on this page. Use the source compendium for those detailed implementation notes until they are migrated into this page.

[Source compendium](https://docs.google.com/spreadsheets/d/1ObzejSzy1hOsAYtpFilIKSU-j3iR2d7D9y4p5ny7BFs/edit)
</content>
</page>
