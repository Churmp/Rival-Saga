> **Authority: SOURCE SNAPSHOT**
> Retrieved 2026-10-27 from https://app.notion.com/p/3ceee8471dea8139a715e3f06236d345?pvs=204. Live Notion governs; this is evidence, not a new ruling.

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3ceee8471dea8139a715e3f06236d345 as of 2026-10-21T05:51:08.197Z:
<page url="https://app.notion.com/p/3ceee8471dea8139a715e3f06236d345">
<ancestor-path>
<parent-page url="https://app.notion.com/p/3ceee8471dea81ea8ce1ebc1cdd6d2b7" title="7. Tokens & Curses"/>
<ancestor-2-page url="https://app.notion.com/p/3ceee8471dea81b99410dc1ba1a20bb8" title="Rival Saga Rulebook"/>
</ancestor-path>
<properties>
{"title":"7.2 Control Tokens"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
# Control Tokens

Control Tokens directly alter another game object, resource, player choice, legality state, or competitive condition. Control is an effect category; it does <b>not</b> automatically determine timing.

Unless a Control Token explicitly has reaction timing, it uses ordinary Control timing under <b>7.7 Reaction Timing</b>.

# Control vs. Protection

A Control Token can still be reactive when its actual mechanic is control rather than defense. <b>Snatch</b> is the canonical example.

# Current Locked Control Effects

## Snatch — \$5,000

<b>Timing: Response.</b>

When another player declares a <b>beneficial self-targeted effect</b>, Snatch may be declared as a Response and redirect/steal that benefit to the Snatch user, provided the redirected effect remains legal for its new recipient.

Snatch is <b>Control</b>, not Protection. <b>Snatch is the current name of the former Follow Me effect; Follow Me is no longer the live Token name.</b>

## Surging Strikes — \$12,000

Choose <b>2 Pokémon brought to the Battle Phase</b>. Reroll each chosen Pokémon into a random Pokémon <b>1 Battle Tier below that Pokémon's final-evolution Battle Tier</b>.

The two targets may be split between different players. Resolve each target separately.

## Wicked Blow — \$11,000

Choose <b>1 Pokémon brought to the Battle Phase</b>. The target may belong to <b>you or any other player</b>.

Reroll that Pokémon into a random Pokémon <b>2 Battle Tiers below its final-evolution Battle Tier</b>.

Wicked Blow does not distinguish between friendly and opposing targets. Any utility gained from targeting your own Pokémon is legal unless another rule makes that specific target illegal.

# Pokémon Reroll Development Rule

When an effect rerolls or replaces a Pokémon with a new Pokémon, the resulting exact Pokémon <b>inherits the original Pokémon's eligible permanent development and buffs</b>. A Pokémon reroll is not a Clear Smog and does not erase investment merely because the species changes.

This rule applies to <b>Wicked Blow, Surging Strikes, and other Pokémon-reroll effects</b> unless a more specific effect explicitly says otherwise.

Inherited development includes applicable permanent Levels, Battle Certification or Badge-requirement reductions, injected/custom Moves and Abilities, and other permanent Pokémon buffs. If inherited development creates a species-specific legality conflict, resolve that conflict using the normal legality rules for that development rather than automatically deleting the development.

<b>Clear Smog remains the dedicated effect for permanently removing eligible Pokémon development.</b>

# Ban / Restrict / Unban Control

Ban, Restrict, and Unban are separate state changes even when delivered through Control effects.

- <b>Ban</b> and <b>Restrict</b> are not interchangeable.
- <b>Unban</b> does not remove Restrict unless the effect explicitly says it does.
- <b>Protection is source-specific:</b> Using an <b>Unban Token</b> protects its selected species from being Banned again for <b>6 Gyms</b>. Other Unban methods do <b>not</b> provide protection. No Unban prevents Restrict.

# Specific Text Controls

The Control family contains additional Tokens and effects. Their individual text controls targeting, duration, and legality. Do not infer an effect from its category alone, and do not restore removed legacy Control Tokens solely because they remain in an older implementation file.

# Canonical Clear Smog Effect

<b>Timing: Root Effect. Target: exactly 1 Pokémon.</b>

<b>Clear Smog</b> permanently removes eligible permanent Pokémon development from <b>1 chosen eligible Pokémon</b>.

Eligible removal includes, when present and not explicitly protected from Clear Smog:

- Permanent Level/development gains that the applicable Clear Smog source is allowed to remove.
- Battle Certification and other permanent Badge requirement reductions.
- Custom or injected Moves.
- Custom or injected Abilities.
- Inheritance, Fusion access, and other permanent Pokémon buffs that explicitly count as removable development.

Clear Smog affects exactly <b>1 Pokémon per use</b>. Multiple Clear Smogs on the same Pokémon do not create extra removal after all eligible development has already been removed.

Clear Smog is <b>permanent removal</b>. <b>Haze</b> is temporary suppression. Do not treat them as interchangeable.

A specific Class, reward, or effect may explicitly make its development immune to Clear Smog; that specific rule controls.

# Additional Canonical Control Tokens

## Embargo

Update verified from live Chapter 7.2 on 2026-11-01 (page edited 2026-11-01T20:43:23.300Z): Embargo blocks every Token family, including responses. It blocks new use/activation, not ownership or previously resolved ongoing effects. Other players may still use their own Tokens. “Negative” describes effects, not a Token classification.

<b>Timing: Root Effect. Duration: current Gym.</b>

While a player is affected by <b>Embargo</b>:

- They cannot use or activate <b>any Token</b>, including responses, regardless of family or purpose.
- They cannot initiate, offer, accept, or complete a <b>voluntary player-to-player transaction</b>.

For Embargo, a player-to-player transaction includes negotiated payments, trades, transfers of Pokémon, Tokens, Items, or other resources, and any other voluntary exchange or compensation between players.

Embargo does <b>not</b> prevent ordinary purchases or payments to game systems such as the Shop or Action locations, mandatory costs imposed by rules, or forced transfers/trades that resolve without the Embargoed player's voluntary agreement.

Embargo expires at <b>Gym End</b>. A player cannot bypass Embargo by compensating or trading with another player so that the other player uses a negative Token on their behalf.

## Cold Wave — \$8,000

Choose <b>1 player</b>, then choose <b>Trainer Class</b> or <b>Perks</b>. Suppress the chosen system for that player until the <b>end of the current Gym</b>.

- <b>Trainer Class:</b> all Trainer Class abilities that player currently controls are suppressed.
- <b>Perks:</b> all Perks that player currently controls are suppressed.

Suppression does not undo effects that already resolved, remove ownership, consume stored resources or charges, or remove permanent Pokémon development already granted. When Cold Wave expires, the suppressed Class/Perks resume normally.

<b>Price: \$8,000.</b>

## Restrict — \\\$5,000

Choose <b>1 eligible Pokémon species</b>. That species becomes <b>Restricted for 2 Gyms</b>.

Restrict is a global species eligibility state for the duration of this Token. It prevents that species from being brought to the Battle Phase, but does not remove owned copies from rosters.

Restrict is separate from Ban. <b>Unban does not remove Restrict.</b>

## Arena Trap — \$6,500

Before Team Lock, choose <b>1 exact Pokémon from another player's Active Roster</b> that can legally be brought under the current Gym's Teambuilder rules.

That exact Pokémon is immediately forced into that player's Battle Phase team and remains <b>locked</b> for the current Battle Phase:

- The exact roster instance must be brought; another copy of the same species does not satisfy Arena Trap.
- The Arena Trapped Pokémon cannot be removed or replaced through normal Team Building.
- The Arena Trapped Pokémon is <b>immune to Curses</b> while Arena Trap remains active.
- If adding it makes the team exceed the legal team size, the owner removes another otherwise-removable Pokémon; the trapped Pokémon cannot be the repair choice.
- Any Badge assignment required to make the trapped Pokémon legal is preserved.

If the trapped Pokémon is at least <b>2 ordered Battle Tiers below the current Natural Tier</b>, its owner chooses <b>1 temporary compensation grant</b> for that Pokémon:

- 1 AAA-approved Ability, or
- 1 injectable Move.

The compensation belongs only to that exact Pokémon and expires with Arena Trap after the Battle Phase.

A player cannot be affected by more than <b>1 normal Arena Trap in the same Gym</b> unless a more specific effect explicitly overrides that limit.

## Incinerate — \$17,000

Choose <b>1 eligible TM or Item from each other player</b> who owns at least one legal target. Destroy each chosen resource.

- Choose independently for each rival.
- <b>Master Ball Items are ineligible.</b>
- Incinerate never destroys a resource from the user.
- A rival with no eligible TM or Item is simply skipped.
- If no rival has an eligible target, Incinerate resolves with no effect after a legal confirmed use.

## Steal — \$18,000

Choose <b>1 exact Pokémon from another player's Active Roster</b> and permanently transfer that Pokémon to your Active Roster.

The individual Pokémon keeps its permanent identity and development when ownership changes. Normal protection and ownership-transfer rules apply; effects that specifically prevent or intercept Pokémon theft can stop the transfer.

## Rebrand — \\\$11,000

Choose <b>1 other player</b> and freeze the current game state while Rebrand resolves.

Roll that player's replacement Trainer Class on the eligible <b>Class wheel</b>. The result cannot be the target's current Class and cannot be a Class currently owned by another player. The <b>Rebrand user controls the wheel resolution</b> and may spend their legal <b>Reroll Tokens</b> on that Class roll. The targeted player does not control rerolls for this resolution.

Once the final Class result is locked, the target immediately obtains that Class. The Class change resolves first, then any <b>"when you obtain this Class"</b> effects resolve under <b>Chapter 9 — Trainer Classes</b>. The new Class begins its normal fresh Class lifetime. After all required Class-change resolution is complete, resume the frozen game state.

Trainer Class abilities cannot be activated merely as a response to Rebrand to avoid the reroll unless an effect explicitly has legal reaction timing that says otherwise.

## Extra Ban — \$13,500

Choose <b>1 eligible Pokémon species</b>. Ban that species league-wide.

The Ban remains until a legal Unban or another rule explicitly removes it.

## Unban — \$13,500

Choose <b>1 currently Banned Pokémon species</b> and remove its Ban.

Unban does <b>not</b> remove Restrict. <b>Using the Unban Token uniquely protects the unbanned species from being Banned again for the next 6 Gyms.</b> A later Ban cannot affect that species while this Token-granted protection is active. Restrict remains legal; it is not blocked by Unban Token protection. <b>All non-Token Unbans, including Black Market Access's paid Unban, grant no such protection.</b>

# Restored Control Tokens

## Taunt

<b>Timing: Root Effect.</b>

Choose <b>1 other player</b> and <b>1 Token they own</b>. That player must immediately use the chosen Token if it has a legal use. The targeted player retains any targeting, mode, or other choices that the chosen Token normally gives its user.

If the chosen Token has no legal use at that time, it cannot be selected for Taunt.

## Infestation — \$7,000

<b>Timing: Root Effect.</b>

Choose <b>1 other player</b>. That player becomes <b>Infested</b> until the Infestation triggers.

While a player is Infested, add <b>1 Infestation result</b> to every Route encounter pool that player personally uses, including Routes they gain access to after becoming Infested. This is <b>one shared Infestation state</b>, not a separate copy attached to each Route.

When that player rolls the Infestation result:

1. The current encounter is <b>lost</b>.
2. Randomly determine one theft outcome:
   - Steal <b>\$3,000</b> from that player.
   - Steal <b>1 Item</b> from that player.
   - Steal <b>1 Token</b> from that player.
3. If Item or Token is rolled, the <b>Infestation user chooses</b> the specific eligible Item or Token stolen.
4. Remove that Infestation from the player and therefore from <b>all Routes</b> they use.

<b>Safeguard interaction:</b> Safeguard does not prevent the Infestation result from being rolled and does not prevent the encounter from being lost. Safeguard blocks the theft component because Money, Items, and Tokens are protected. After the blocked theft, Infestation is still consumed and removed normally.

Infestation is a <b>Control Token</b>, not an Encounter Token. The current Encounter Token category is reserved for effects used around a player's own encounters to improve or manipulate those encounters; Infestation instead imposes a persistent hazard on another player.
</content>
</page>
