# Status emblem rollout

**Design-decisions record.** No gameplay or visibility rules are defined here.

## Approved visual system - December 30, 2026

All 106 designs in Sets 01-14 are approved, with the following explicit replacements:

- Set 01: Substitute Attached uses shape study C (seated green decoy).
- Set 03: Cold Wave uses a blue-to-purple gradient; Devolve uses purple and red.
- Set 05: Lingering Hex uses separated flames in a clean hourglass; Ability Seal uses the complete lower point and short ribbon tails.
- Tier Access remains a spare design, not an established gameplay status.
- Safe Haven and Protective Custody share the same protection emblem. Similar source names do not grant new gameplay equivalence.

The shared style is gold-rimmed hard enamel with readable silhouettes. Source artwork and status emblems remain separate asset types; show exact source, target, duration, charges, and other details using existing authorized game presentation data. No private choices may leak through badges or tooltip text.

## Asset checkpoint

- [x] 106 canonical IDs in `assets/status-emblems.js` and a one-to-one source-cell map in `status-emblem-sources.json`.
- [x] Reusable HTML renderer and `assets/status-emblems.css` with explicit verified-asset availability and text fallback.
- [x] Windows PowerShell 7 asset extraction tool: `scripts/export-status-emblems.ps1`.
- [x] Downloaded all 17 original source sheets into `design/emblem-sources/` via the signed-in Library browser; 23,187,433 bytes copied without modifying originals.
- [x] Exported 106 separate 256x256 transparent PNGs; inspected the complete grid at 96px and 24px, refined matte removal and excluded caption fragments. All PNGs have transparent corners; original sheets preserved locally and in Library.
- [x] Individual files at `assets/status-emblems/<id>.png` and verified availability list; live shell loads the registry from `assets/status-emblems.js` (existing static asset route). All 108 registry, stylesheet and PNG live requests returned HTTP 200.
- [x] First presentation checkpoint: collection and Banlist markers, Team Builder curse badges (public scout effect presentation is local until the existing scouting changes are published), battle slot inspector, opponent drawer, existing Live Referee public badges, Graveyard Rite and Curse options, Ranger services, Training/House Credits and Victory Road reward explorer. Existing labels, controls and state authority retained.
- [ ] Follow-up: live visual acceptance and effect-specific visibility regression, remaining Center/Battle Frontier, History and Victory Road resolved outcomes; audit further placements from existing data rather than inventing status mappings.

Source check: `pwsh -File scripts/export-status-emblems.ps1 -CheckOnly`. Export: `pwsh -File scripts/export-status-emblems.ps1`. The script stages all crops and rejects boundary-touching output instead of silently truncating it. Inspect every result before enabling UI. Do not use the presence of an icon as evidence of an effect's implementation or as authority to change a game rule.

## Art checklist remaining (source inventory, not unique asset count)

| Track | Known source count | Next work |
| --- | ---: | --- |
| Tokens | 50 illustrated concepts, 33 approved at verified main | Continue the existing Token audit, starting at Unban. |
| Trainer Class identities and named abilities | 38 current Class sources, 230 named entries | Existing portraits/coins are separate; reconcile shared effects, named ability scenes and nested entries. |
| Perks | 150 inventory names | Resolve 29 compatibility survivors; audit existing/reusable art before unique scenes. |
| Gym Events | 15 | Audit event reveal art, existing assets and shared scenes. |
| Gym Modifiers | 148 | Extract current authoritative catalog, map shared status effects, then design modifier-specific identity emblems where useful. |
| Victory Road | 12 Gates, 124 result concepts | Existing Gate identities/environments are separate; audit result artwork, nested outcomes, and reusable effects. |
| Action Phase | 8 baseline destinations, 14 training offers, 8 Rite families, 80 quests, 4 games + nested outcomes, 12 machine offers | Eight Rite emblems and service/credit concepts have approved designs; reconcile existing location art and assign shared or source-specific illustrations. |
| World and resource identities | Not yet counted | Regional Routes, shops/inventory resources, remaining nested effects, shared economy and status vocabulary. |
| Chibis, reactions, collectibles, achievements | Placement-led | Expand only where real UI uses have been established. |

The earlier 766-row core inventory is a source list, not a required number of unique assets. The 106 approved emblems reduce duplication but do not complete that art inventory. Every Gym Modifier does not automatically need a unique painted scene or a new status icon. Audit current content before production.

## Current handoff

Published and confirmed main at `2b8ead87b59918734dc2543fcaca171c6af3f3ea` (106 GitHub PNG blob hashes matched local). All 106 approved individual assets exported and inspected, 108 live resources returned HTTP 200. Read-only Frick spectator verified the Badge Hex and Restricted art on real roster cards at 26px with complete accessible labels; Ranger interior required trainer sign-in, so authenticated Action visual acceptance remains pending. JS syntax and docs audit passed. No backend or gameplay change; refresh only. Local Git metadata is read-only; automated fresh-tree gameplay/browser regressions remain pending.

