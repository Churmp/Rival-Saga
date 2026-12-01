> **Authority: SOURCE SNAPSHOT**
> Retrieved 2026-10-27 from https://app.notion.com/p/3ceee8471dea817d87fde556c4be4729?pvs=204. Live Notion governs; this is evidence, not a new ruling.

Here is the result of "fetch" for the Page with URL https://app.notion.com/p/3ceee8471dea817d87fde556c4be4729 as of 2026-10-05T14:22:56.203Z:
<page url="https://app.notion.com/p/3ceee8471dea817d87fde556c4be4729">
<ancestor-path>
<parent-page url="https://app.notion.com/p/3ceee8471dea81ea8ce1ebc1cdd6d2b7" title="7. Tokens & Curses"/>
<ancestor-2-page url="https://app.notion.com/p/3ceee8471dea81b99410dc1ba1a20bb8" title="Rival Saga Rulebook"/>
</ancestor-path>
<properties>
{"title":"7.3 Protection Tokens"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
# Protection Tokens

Protection Tokens prevent, negate, redirect, preserve, tax, or otherwise defend against hostile effects. Protection is not one universal mechanic; each Token protects only the targets and effect types named by its own rules.

Protection category does not determine timing. Use <b>7.7 Reaction Timing</b> for Root, Response, Counter-Response, Open Response, and persistent-effect rules.

# Core Rules

- A Protection Token does not automatically protect every Pokémon or resource owned by its user.
- Global or non-targeting effects cannot be redirected unless the Protection effect explicitly says they can.
- A confirmed hostile Token normally remains consumed even when Protection defeats it.
- Protection does not retroactively undo an effect that has already fully resolved unless its text explicitly creates a later remedy.

# Current Protection Effects

## Immunity — \$9,000

<b>Timing: Open Response.</b>

Immunity is the high-end general negation/protection Token. It may enter at any unresolved point in an effect chain where its protected target and effect remain legal. When it resolves, make the protected target unaffected by the relevant effect according to Immunity's legal targeting rules.

Immunity is not unanswerable. Legal Counter-Responses may answer it; <b>Brick Break</b> is explicitly capable of responding to Immunity when its normal Protection-negation requirements are satisfied.

## Counterspell

<b>Timing: Counter-Response.</b>

Counterspell may be used when one of your Tokens is negated. When it legally resolves, the original effect remains negated, but the exact Token that was negated returns to its original owner and enters a <b>1-Gym cooldown</b>.

Counterspell may answer a legal Response, Counter-Response, or Open Response when its trigger is satisfied. Its restoration is a specific exception to normal Token consumption.

## Safeguard

<b>Timing: Root Effect. Duration: current Gym.</b>

While active:

- Your Money, Tokens, and Items cannot be <b>stolen, destroyed, or copied</b>.
- You are unaffected by <b>Snatch, Taunt, Payday, and Embargo</b>.

Safeguard expires at Gym End.

<b>Infestation interaction:</b> Safeguard does not remove Infestation and does not prevent an Infestation result from being rolled. If a protected player rolls Infestation, the encounter is still lost and the Infestation is consumed normally, but Safeguard blocks the resulting Money, Item, or Token theft.

## Substitute

<b>Timing: Root Effect → persistent buff.</b>

Attach Substitute to <b>1 exact Pokémon you own</b>. The initial Substitute activation may be responded to normally. Once it successfully resolves, Substitute becomes a persistent buff attached to that Pokémon and persists until it protects that Pokémon from an effect; it does not expire merely because the Gym ends.

When an effect would affect that exact Pokémon, consume Substitute and exempt that Pokémon from the effect. This later trigger is the operation of an already-established buff and does <b>not</b> reopen the original Substitute activation window. If the effect affects multiple Pokémon or the whole table, it continues against its other legal targets.

<b>Ban exception:</b> if a species-wide Ban is declared through an exact Pokémon anchor and that selected Pokémon has Substitute, consume that Substitute and negate the <b>entire Ban</b>. The species is not Banned, and it cannot be Banned again during that same phase.

<b>Purge interaction:</b> Substitute protects its exact attached Pokémon from Purge. Consume the Substitute and exempt that Pokémon; Purge continues against every other affected Pokémon normally.

## Parting Shot

<b>Timing: Root Effect, restricted to Team Preview.</b>

During <b>Team Preview</b>, replace <b>1 Pokémon on your locked Battle Party</b> with <b>1 eligible Pokémon from your Active Roster</b>.

- The replacement must leave the final Battle Party legal.
- Reveal the incoming Pokémon as part of the swap.
- Reconfirm the revised Battle Party before Rival Battles begin.

Parting Shot is an explicit post-Team-Lock replacement effect; it does not reopen unrestricted Team Building. It is intentionally useful as counterplay to Curses, but it is <b>not</b> a Response to being Cursed and may be used for other legal purposes.

## Teleport

<b>Timing: Response.</b>

Teleport responds to an eligible pending <b>Root Effect declaration</b>. When Teleport resolves, delay that exact declaration until the <b>next Gym's matching phase</b>:

- Preserve the original declaration and original targets.
- Do not allow the delayed effect to retarget merely because game state changes.
- When the matching phase opens next Gym, revalidate the original declaration once.
- If it remains legal, resume its normal response/resolution window.
- If it is no longer legally resolvable, use the normal no-effect / correction rules rather than inventing a new target.
- A delayed declaration returns only once; it cannot reopen repeatedly after refresh or later phase changes.

## Smokescreen

<b>Timing: Response.</b>

Smokescreen responds to a <b>single-target effect</b> aimed at you or one of your Pokémon.

Spin/select among the players <b>once</b> to determine the replacement player:

- If the original effect targets a player, that rolled player becomes the replacement target when legal.
- If the original effect targets a Pokémon, choose one legal corresponding Pokémon belonging to the rolled player.
- Smokescreen <b>replaces</b> the original target; it never adds an additional target.
- If the wheel returns the original targeted player, or the rolled player has no legal corresponding target, keep the original target.

## Revenge

<b>Timing: Root Effect, with a post-Battle prerequisite.</b>

After the Battle Phase, Revenge may be used if another player <b>Cursed a Pokémon on your team and you brought that Cursed Pokémon to the Battle Phase this Gym</b>.

Choose <b>2 Pokémon from that player's Battle Phase team</b>. Release both chosen Pokémon and destroy the <b>Items those two Pokémon were holding</b>.

Its prerequisite does not make Revenge a Response; Revenge begins its own effect chain after the qualifying event has already occurred.

## Brick Break

<b>Timing: Counter-Response.</b>

When a Protection effect is activated, Brick Break may respond to a legal pending Protection Response, Counter-Response, or Open Response:

1. Negate that Protection effect.
2. Gain <b>1 temporary canonical copy</b> of the exact Protection Token that was negated.

Brick Break may legally answer <b>Immunity</b>. The copy keeps that Token's normal definition, timing, and targeting rules. If unused, the temporary copy expires at the <b>next Gym boundary</b>.

Brick Break succeeds as one linked resolution: if the Protection cannot legally be negated/copied, Brick Break does not partially create the copy.

## Payday

<b>Timing: Root Effect. Duration: current Gym.</b>

After Payday resolves, whenever another player would use an effect that <b>negatively affects you</b>, that player must pay <b>you \$1,000</b> as an additional cost to use that effect against you.

If that player cannot or will not pay the additional cost, they cannot use that effect against you. Payday expires at Gym End.

# Retired / Removed

<b>Cleanse Tag is not part of the live Token pool.</b> Curses and Graveyard access have been reduced, and broad repeatable Curse immunity is intentionally excluded so Curse interaction remains decision-driven rather than defaulting to Cleanse Tag spam.

<b>After You is retired</b> and is not part of the current Token pool.

# Canonical Pool

When another system refers to the current <b>Protection Token pool</b>, use the live catalog on this page and later explicit rulebook rulings. Do not restore removed or benched Protection Tokens merely because they appeared in an older spreadsheet or website build.
</content>
</page>
