> **Authority: IMPLEMENTATION STATUS**
> Generated with npm.cmd run report:targets. See [targeting handoff](DECLARATION_TARGETS.md).

# Dirty Tricks declaration inventory

This is a code map. A listed test is a path to inspect. A missing match does not decide eligibility. Local paths retain source-specific handling, including work in progress on other tracks.

## Shared Token declaration paths

24 registered Token IDs. Base is the ordinary selection count or upper bound. Dirty Tricks extends it by one. Scope describes the existing protection lookup. A dash delegates to the source.

| Matrix key | Declaration ID | Selection | Base | Owner constraint | Scope |
| --- | --- | --- | ---: | --- | --- |
| token:embargo | embargo | trainer | 1 | source | players |
| token:cold-wave | cold-wave | trainer | 1 | source | players |
| token:infestation | infestation | trainer | 1 | source | players |
| token:rebrand | rebrand | trainer | 1 | source | players |
| token:taunt | taunt | trainer | 1 | source | players |
| token:common-candy | common-candy | pokemon | 1 | source | roster |
| token:clear-smog | clear-smog | pokemon | 1 | source | roster |
| token:steal-token | steal-token | pokemon | 1 | source | roster |
| token:wicked-blow | wicked-blow | pokemon | 1 | source | roster |
| token:arena-trap | arena-trap | pokemon | 1 | different | roster |
| token:knock-off | knock-off-curse | pokemon | 1 | source | resolvedRoster |
| token:restrict-token | restrict-token | catalogSpecies | 1 | source | — |
| token:extra-ban-token | extra-ban-token | catalogSpecies | 1 | source | — |
| token:devolve-token | devolve-token | rosterSpecies | 1 | source | resolvedRoster |
| token:silencing | silencing-curse | rosterSpecies | 1 | source | roster |
| token:imprison | imprison-curse | rosterSpecies | 1 | source | roster |
| token:toxic-orb | toxic-curse | rosterSpecies | 1 | source | roster |
| token:iron-ball | iron-ball-curse | rosterSpecies | 1 | source | roster |
| token:flame-orb | flame-curse | rosterSpecies | 1 | source | roster |
| token:inverse-candy | inverse-candy | rosterSpecies | 1 | source | roster |
| token:haze | haze-curse | rosterSpecies | 2 | source | resolvedRoster |
| token:foresight | foresight-curse | activeRoster | 5 | source | resolvedRoster |
| token:surging-strikes | surging-strikes | participants | 2 | source | resolvedRoster |
| token:revenge | revenge | participants | 2 | same | resolvedRoster |

## Class, Action and Gate paths

| Matrix key | Path | Selection | Source | Tests |
| --- | --- | --- | --- | --- |
| class:mechanic.scrap-metal | shared | Two Steel participants, same owner allowed | [source](class-scrap-metal.js) | [tests](scripts/test-scrap-metal.js) |
| class:rocket-grunt.stick-up | shared | Different visitors and exact inventory records | [source](class-stick-up.js) | [tests](scripts/test-class-stick-up.js) |
| class:aroma-lady.bitter-fragrance | local | Different Berry holders with Battle evidence | [source](class-bitter-fragrance.js) | [tests](scripts/test-class-bitter-fragrance.js) |
| class:dragon-tamer.dragons-presence | local | Pokémon with a specific buff per pick | [source](class-dragons-presence.js) | [tests](scripts/test-dragons-presence.js) |
| class:snowboarder-skier.permafrost | local | Different rivals, ability and Frost for each | [source](class-stance.js) | [tests](scripts/test-class-stance.js) |
| class:engineer.fully-paralyzed | local | An extra resource within a defeated Trainer plan | [source](class-fully-paralyzed-command.js) [preview](class-paralysis-bounty.js) | [tests](scripts/test-fully-paralyzed-rival.js) |
| action:graveyard | local | Rite family and tier determine base limit | [source](graveyard-commands.js) | [tests](scripts/test-graveyard-commands.js) |
| victory-road:control/restriction-order | local | Placement determines base limit | [source](victory-road-dirty-tricks.js) | [tests](scripts/test-victory-road-restriction-order.js) |
| victory-road:control/the-smog-thickens | local | Base limit of three | [source](victory-road-dirty-tricks.js) | [tests](scripts/test-victory-road-restriction-order.js) |
| class:bug-catcher.spider-web | variant | Arena Trap variant, three different Trainers for a paid expansion | [source](spider-web-authority.js) | [tests](scripts/test-provisional-declaration-server.js) |
| class:actor.steal-the-spotlight | takeover | Inherits committed count and payment | [source](class-actor-response.js) | [tests](scripts/test-class-actor.js) |
| class:actor.quick-change | takeover | Starts a new use without the paid expansion | [source](class-actor-response.js) | [tests](scripts/test-class-actor.js) |
| class:plasma-grunt.mass-liberation | excluded | Explicit cap of two per rival | [source](class-mass-liberation.js) | [tests](scripts/test-class-mass-liberation.js) |
| class:mystic.foresight-preview | excluded | Class preview does not extend the Foresight Token | [source](token-declaration-legality.js) | [tests](scripts/test-provisional-declaration-server.js) |

## Review queue

Direct payment references in top-level JavaScript files — class-bitter-fragrance.js, class-dragons-presence.js, class-fully-paralyzed-command.js, class-paralysis-bounty.js, class-stance.js, graveyard-commands.js, victory-road-dirty-tricks.js. This scan catches literal payment calls. Dynamic helpers and indirect dispatch need review.

Other Token definitions outside this shared modifier allowlist — token:beast-ball-token, token:brick-break, token:class-change, token:counterspell, token:ditto-token, token:dream-ball-token, token:extra-encounter-token, token:honey-token, token:immunity, token:incinerate, token:master-ball-token, token:move-deleter, token:parting-shot, token:payday, token:purge, token:quick-ball-token, token:rage-candy-bar, token:rare-candy, token:repel-token, token:reroll-token, token:safeguard, token:smokescreen, token:snatch, token:substitute, token:teleport, token:unban-token.

Use node scripts/audit-declaration-targets.js --json for all other unmapped catalog entries. They include passive abilities and containers. They are not an implementation backlog.
