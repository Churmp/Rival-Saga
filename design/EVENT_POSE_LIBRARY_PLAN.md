# Gym Event pose library — proposed production plan

Visual design proposal only. [RULEBOOK.md](../RULEBOOK.md) defines the actual Event procedures; the [dynamic scene plan](DYNAMIC_EVENT_SCENES.md) records the approved Soft Cinematic rendering direction. No changes to Event timing, choices, identities or authority follow from these pictures.

## Reusable role families

Each equipped character identity receives its own six poses, not a redesigned portrait. Author with common perspective, scale anchors, directional warm key light and cool ambient fill. A faces inward from the left and B from the right; do not mirror asymmetric costumes or hair. The labels below are artistic roles, not gameplay assignments.

| Family | A pose | B pose | Reusable setting geometry |
| --- | --- | --- | --- |
| Choice / deliberation | Seated forward, evaluating an option; relaxed bent arm and neutral grip | Standing inward, open-handed presentation or discussion | Low shared table, compatible chair seat and foot anchors; optional choice tile or document |
| Consultation / inspection | Perched on a stool or leaning at a working-height table, hand resting naturally on its surface | Standing opposite, leaning slightly to indicate a shared point of interest | Shared plan, registry or display; standardized contact height and foreground table edge |
| Witness / reaction | Three-quarter standing toward a central phenomenon, weight shifted, thoughtful attention | Inward-facing observer, subtle turn or restrained reaction, feet grounded | Monumental machine, reveal stage, gate or outcome display; foreground scenery and specific visual focal point |

The first Draft Night pack already demonstrates Choice roles but has its draft tiles and chair baked into its individual poses. Keep it as the benchmark; later neutral-pose variants should separate swappable props or compatible furniture wherever feasible. No need to discard verified art to satisfy an abstract asset rule.

## Event-to-pose coverage

| Gym Event | Family | A/B interaction and distinct scene |
| --- | --- | --- |
| Draft Night | Choice | Seated picker considering a tile, rival presenting or discussing an available choice; twilight draft lounge. |
| Pokémon Auction | Choice | Trainer evaluating a publicly offered lot, rival weighing a competing bid; auction salon with podium and lot display. Never imply a bid that did not occur. |
| Final Cut | Choice | Trainer evaluating a rescue draft option, rival considering the remaining pool; quieter roster archive with endangered-pool display. |
| Promotion | Choice | Trainer considering an eligible new Class, rival reviewing the choices; league career office with class emblems. |
| Ban List | Consultation | Trainer assessing the public registry, rival reviewing the board; regulatory council desk and ban registry. |
| Pandaemonium | Consultation | Trainer weighing an unban/ban decision, rival examining the changing registry; opposing illuminated registry sections. |
| City Development | Consultation | One trainer studies a plan, the other indicates a detail; terrace drafting table overlooking a city under construction. Use the existing cinematic reference as the composition guide. |
| Rival Contest | Consultation | Two trainers examine a public contest display; judging gallery. Do not represent a secret submission or vote in the image. |
| Clear Smog | Witness | Two trainers watching a cleansing effect after public reveal; restrained clinical or mist-filled chamber. Do not associate a concealed target or vote with a specific trainer. |
| The Purge | Witness | Two solemn witnesses of an emptying roster hall; subdued aftermath, no triumphant or accusatory pose. A special solemn variant may be worthwhile if the neutral poses do not fit. |
| Great Reset | Witness | Two trainers observing the changing central league mechanism; huge luminous chamber. Neither is depicted choosing the random category. |
| Victory Road Choice | Witness | One trainer contemplating the available gates, another observing the crossroads; wide monumental gates. Do not imply the rival chooses on the player's behalf. |
| Perk Shuffle | Witness | Two trainers watching perk emblems rearrange; luminous archive or vault. |
| Class Shuffle | Witness | Two trainers watching class crests reroute; identity hall with distinct insignia architecture. |
| Roster Roulette | Witness | Two trainers watching a redistribution mechanism; circular roster chamber. Neither is shown controlling the random outcome. |

## Production and integration rules

- Environments and foreground/furniture masks are authored around the pose geometry, not by placing generic standees into arbitrary empty spaces. Each environment has an individual central prop, perspective, depth, lighting treatment and purposeful poses.
- Save transparent role cutouts individually under the equipped identity and role family. Record per-role anchor/scale and, where needed, prop attachment, foreground mask and contact shadow. A separate prop layer must align with a real grip; commission a variation rather than force awkward hands or fake contact.
- Standardize a small set of contact geometries (chair seat, stool/table edge, floor stance) and use compatible scene-specific furniture. The approved Draft Night chair can remain part of a temporary role sprite; durable packs should use consistent prop geometry.
- Keep the cast rendering soft cinematic with matched ambient light; per-scene color grading, shadows and reflected light should support the environment without destroying skin/hair/costume colors. Do not recompute or regenerate full scenes when a cast changes.
- Select actual equipped portraits; event-specific casting policy remains separate from the pose library. Purely random or league-wide scenes can use a stable illustrative pair, not a false claim of participation in a specific outcome. Private choices and target information must never become visible through scene art.
- If a role asset is unavailable, retain the player's identity label and abstain from substituting another character. Preserve the existing portraits where the artwork is not available.

## Estimated scope and checkpoints

98 existing identities (86 original class/starting identities and 12 Legendary Trainer portraits) × 6 poses = 588 character layers, plus 15 environments and scene-specific reusable props/masks. The naive plan of 98 × 15 × 2 would require 2,940 character layers; a six-pose library cuts that by 80%, before selective bespoke exceptions. This is an estimate, not a mandate to generate them all at once.

1. Use the four existing Draft Night review identities to prototype neutral Choice, Consultation and Witness families (24 total slots across the six poses). Test more than one scene per family before bulk production. The current eight Draft Night cutouts are already valid scene-specific studies, not automatically universal neutral assets.
2. Review a Consultation scene (City Development) and Witness scene (Great Reset or a neutral random outcome) using the same four identities. Verify swaps, contact geometry, visual identity and natural blend across all three families.
3. Once approved, reuse the families across the mapped environments, prioritizing played/equipped identities and remaining Legendary portraits before full-cast expansion. Add bespoke variants only for genuinely different actions or an unsuitable emotional tone, such as a solemn Purge or walking toward a Victory Road gate.
4. Maintain a coverage checklist by identity × family × role and event scene. A completed environment alone does not mean all casts are ready; keep independent art review and live integration checkpoints.

## Two-identity reuse prototype

[Open the interactive review gallery](../assets/event-scenes/pose-library-review/index.html). The two original Ace Trainer identities can occupy either role in four settings: Draft Night (existing Choice cutouts), City Development and Ban List (one shared Consultation pair of A/B files per identity), and Great Reset (Witness cutouts). The eight new cutouts are individual transparent PNGs, and the three new environments are independent images. Swap, clear and restore the cast without regenerating a scene. Both consultation backgrounds intentionally share table geometry; the seated role still has its stool baked into the prototype. Witness roles remain less interactive than Consultation and are candidates for a more purposeful action or foreground contact before production. The prototype is review-only; no gameplay or live Event rendering changed.

Local browser review verified the default cast in all four rooms, the swapped Consultation and Witness identities, exact identical Consultation file paths across City Development and Ban List, empty/restore, decoded images and a clean console. Expand beyond the two test identities only after visual review; do not interpret this as six production-ready poses for the full cast.
