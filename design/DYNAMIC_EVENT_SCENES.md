# Dynamic Event Scenes — Draft Night prototype

Review art only. No gameplay authority changes. This track is independent of Token and emblem production.

- One permanent environment per event, composed separately from the participating characters.
- Resolve the equipped trainer identity by its portrait directory; all foil finishes reuse that identity. Never substitute another character or infer identity from the player's current Class.
- The revised Draft Night composition has exactly two storytelling roles: A (current picker) and B (observing rival). The seated and standing poses are purpose-built for the two roles. Unknown identities stay unillustrated and retain their trainer labels.
- `assets/event-scenes/draft-night/preview.html` is a no-save review page. Change, swap or clear the two roles freely. The actual Draft Night uses the public active picker and most recent other picker, otherwise another participant. The second role is illustrative, not a claim about turn order or another player's private choices.
- Current poses are separate transparent PNGs; the room is a separate PNG. Preserve character model continuity. More pose types, foreground masks and scene-specific lighting are deferred until the composition direction is approved.

## First review checkpoint

The first five-person lineup preview was reviewed and rejected as too static. The revised direction is a two-person interaction, with environment authored for the specific seated/standing action instead of generic positions. Both cast arrangements, room and individual pose decode, clear/restore and console were manually verified on 4173. The female B sprite is mirrored for the present review to face A; commission an exact inward-facing pose if this direction is approved. Live authenticated event flow and full-cast coverage are pending.

## Approved visual direction — Soft cinematic (C)

Steven marked the soft cinematic study as his preferred image. [Approved reference](event-scene-studies/draft-night-c-cinematic.png). This establishes the rendering direction, not approval of a production sprite pack.

- Maintain the recognizable existing equipped portrait identities, including the existing Legendary Trainer artwork, using their own A/B poses.
- Use soft, selective contour edges, dimensional anime-inspired shading, restrained expressions, coherent warm key and cool ambient lighting, and matched material detail across characters and architecture. The characters should inhabit the environment rather than look like pasted stickers.
- Author a specific interaction around roles A and B; use matched perspective, grounded contact shadows, subtle surface reflections and foreground overlap where appropriate. Do not force the entire participating roster into each image.
- Select the two relevant played identities per event; random or top-two casting is a candidate for league-wide scenes, while direct interactions should represent the actual participants. Exact casting rules remain event-specific and must be stable across refreshes and viewers.
- Next checkpoint: recreate the approved C look as independently composited room and two role poses, verify the blend when identities swap, then seek review before mass-producing other events or character poses.

## Soft cinematic layer pack — review

- [Interactive Draft Night C preview](../assets/event-scenes/draft-night/cinematic-preview.html) uses one empty room and eight separate transparent PNGs: seated A and inward-facing standing B for each of Cynthia, Steven, and both Ace Trainer identities. The seated pose includes a matching chair prop. Surface lighting, grounding and reflections are applied on top of the permanent room.
- All eight poses and the room decoded in the local manual browser review. Both Legendary and Ace arrangements, a mixed-class cast, empty room, restore and role-swapping operated correctly with no browser console errors. No live event gameplay or casting rule changed.
- [City Development A/B reference](event-scene-studies/city-development-cinematic-ab.png): a shared architectural plan connects a seated reviewer and the standing advisor. This is a full-scene study only; a future layer pack must align table edges and hands naturally.
- Await visual review of the composited pack before using it in live Draft Night or producing the complete cast. Preserve the approved C reference and older prototype for comparison.

## Reusable pose families proposal

See [Gym Event pose library](EVENT_POSE_LIBRARY_PLAN.md) for the proposed six-pose family matrix covering all 15 Events, the production estimate, and the next two composition checkpoints. Review before generating a full cast.
