> **Authority: IMPLEMENTATION STATUS**
> Controlled QA checkpoint evidence.

# Gym Modifiers M5.5

Accepted for controlled QA on 2026-12-01. The host can stage these three modifiers in Live Referee during Gym Start in Demo Mode. Natural weighted generation remains disabled.

| Modifier | Eligibility | Verified behavior |
| --- | --- | --- |
| Research Breakthrough | Gym 2+ | The normal Frontier rare upgrade chance is 2 in 3 instead of 1 in 3. A guaranteed rare offer stays guaranteed, and move and Ability guarantees preserve the rolled rare slot. The exact offer batch survives reload and Action undo. |
| Intensive Training | Gym 1+ | Day Care grants four permanent Levels and the usual learnable TM choice at the normal price. Group Training grants three Levels. Purchase and choice undo restore the exact Pokémon, funds and visit. |
| Dark Moon | Gym 3+ | Raises Tier 1 offers to Tier 2 and Tier 2 offers to Tier 3. Tier 3 stays at the cap. Destroy Value, sacrificed identities, Rite count and offer count use the usual calculation. Undo restores the sacrifices and reuses the exact saved offers. |

Verification passed for 52 focused modifier, Frontier, Graveyard and payment cases, 136 Action server regression cases, and the production browser scenario. Browser coverage activates and reloads all three through Live Referee, starts a Frontier visit against the server, checks the +4 Day Care card and finishes its TM choice, then reserves Graveyard and reloads the resulting upgraded Rites. A deterministic saved Day Care lineup keeps purchase coverage independent of the random visit draw. The focused tests check every rare-roll outcome directly and exercise the actual replay, retry and undo paths.
