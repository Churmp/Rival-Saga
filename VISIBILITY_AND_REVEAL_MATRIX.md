> **Authority: IMPLEMENTATION ARCHITECTURE**
> This document records agreed audiences and current delivery coverage. It does not create gameplay rules.

# Visibility and Reveal Matrix

Account identity and current Trainer assignment determine private access. Room ownership and site administration do not confer rival-set access. The server derives the viewer from the authenticated session, never request fields or display names.

| Information | Assigned Trainer | Other players, room owner, site admin and spectators | Current enforcement |
| --- | --- | --- | --- |
| Team lock/progress | Visible | Visible | Player view and legacy team projection |
| Drafts and draft names | Own only | Hidden | Scoped draft maps, including known undo aliases |
| Locked team identities before Preview | Own only | Hidden | Shared executable policy |
| Locked team identities from Preview onward | Visible | Public identities, plus existing public Badge/tier summaries in legacy views | Shared executable policy; unknown steps hide identities |
| Prepared Ranger Reserve lineup | Visible | Six selected identities and Reserve/swap identifiers after Preview; no sets | Allowlisted public Reserve projection in both delivery paths |
| Moves, Ability, Item, EVs, IVs, nature, set notes | Own only by default | Hidden, including after Preview, except explicit report disclosure below | Shared team-set policy in legacy projection; owned records in player view |
| Revision targets, instructions and baselines | Affected Trainer only | Progress only | Known revision/task/repair collections and aliases |
| Ranger Battle Report | Recipient Trainer's current assigned account only | Hidden unless that Trainer independently receives a report | Immutable server records and recipient projection; public logs contain no selections or sets |
| Foresight disclosure | Not delivered yet | Not delivered yet | Effect-specific source/recipient integration remains unavailable |
| Game chat | Current assigned Trainer accounts, including earlier history | Hidden from non-Trainers, including an unassigned owner/admin | Room-chat service |
| Spectator chat | Visible | Visible; sending requires login | Room-chat service |
| Direct messages | The two participating accounts | Hidden; seat replacement does not transfer messages | Room-chat service |
| Live update stream | Revision notice | Revision notice | Allowlisted event delivery; no private set payload |

`gameplay-visibility.js` is the first executable portion of this matrix. It centralizes team identity timing, set ownership, unknown-disclosure denial and the generic-save reveal guard. It is used by both `player-delivery.js` and `private-team-snapshots.js`. Chat and revision projections currently enforce their rows in their existing dedicated modules; this matrix is not a claim that every transport has migrated to a single schema.

Ranger reports use `private-gameplay-delivery.js` and the explicit recipient-grant policy. Only the current Gym is delivered, and an unrevealed/unknown battle step hides reports. The browser keeps the model out of shared state and local storage. Reassignment revokes the former account's access on its next read and gives the replacement account the Trainer's reports. Generic exports omit raw private records. Adaptive Loadout's second set is not implemented and is not implicitly covered by ordinary reports.

## Reveal transition

The existing Reveal Team Preview control sends `POST /api/games/:id/battle-preparation` for account-linked rooms. The server checks owner/admin command authority, expected version, current Gym and Sabotage phase, all locked teams, revision windows/tasks and blocking interaction events. It advances the step, records a public-safe room-history event and saves once. Request IDs deduplicate retries, with authorization checked again before replay.

Locked instances must still belong to that Trainer's current battle roster, including current-Gym rentals. Empty or duplicate selections, released/transferred records and expired rentals reject reveal until the team is repaired. This roster guard does not certify the rest of a set's legality.

The server also checks locked Tera selections and Ranger Item permit usage against current inventory, catalog and effect data. A failure tells the host that a team needs repair without identifying its Item, type or Pokémon. Full set legality and server-generated snapshots remain separate unfinished work.

A generic linked-game snapshot cannot change an unrevealed Gym to Team Preview, Rival Battles or Battle Data Reporting. This includes historical/new Gym keys. Unlinked local/demo workflows retain their existing behavior. Existing games already at a revealed step remain visible under the existing phase-based policy; no save migration is performed.

The server reveal write now includes roster/rental evolution, public-summary grants, reveal markers and Pokémon/activity histories. The browser reloads the result and does not perform the gameplay evolution itself. Lost responses do not leave evolution unfinished or repeat it on retry. Frozen private sets remain unchanged and are not delivered to the host.

The server additionally checks reachable forms, Series evolution locks and Badge allocations using shared rules and bundled catalogs. Invalid forms block disclosure with a generic error; neither the selected species nor the private set is included. Stored effective tier caps are not used as authority. Saved state still has legacy write paths, so this check alone is not full submission certification.

Move and Ability access is also bound to real catalogs, saved grants and the effect runtime at reveal. Unavailable moves and Ability Seal violations reject with a generic error. Existing nonblocking Ability warnings stay nonblocking. Validation uses the locked identity over any conflicting identity in the private set snapshot.

The production reveal path now calls the shared team validator with its complete provider interface bound to real server catalogs, effects and controller logic. Detailed validation issues remain inside the server; the host receives a generic repair failure. This includes Arena Trap, team capacity, bans/Restrict and Item restrictions. It still validates saved snapshots rather than creating certified submissions.

## Outstanding authority boundaries

- New linked-room submissions and scoped Sabotage set confirmations now use server-created snapshots and atomic player commands. Older locks are not retroactively certified. Connected Team Preview membership revisions remain unavailable until their command/reveal workflow exists.
- Legacy broad writes still exist. The new snapshot guard protects the reveal boundary in the generic state endpoint; it does not prove every other mutation path is authoritative.
- The SPA still consumes a filtered legacy snapshot. Arbitrary effect/history aliases need an allowlisted read-model migration before whole-payload privacy can be claimed.
- Battle Report/Foresight need immutable snapshots, explicit recipient grants, timing checks and tests for reassignment/reconnect/undo. Do not grant host/admin omniscience as an interim solution.
- Already learned information cannot be made secret again by undo. Current projections hide discarded identities, but a complete disclosure-history policy remains to be implemented.

See [Foundation report](FOUNDATION_REPORT.md), [Platform blueprint](PLATFORM_BLUEPRINT.md) and [Implementation status](IMPLEMENTATION_STATUS.md).
