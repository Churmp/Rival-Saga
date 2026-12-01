> **Authority: IMPLEMENTATION ARCHITECTURE**
> Website design decisions, not gameplay rules. The finished rulebook remains gameplay authority.

# Saga Platform Blueprint

Design status is AGREED / PROPOSED / OPEN. Implementation status is WORKING / PARTIAL / MISSING; these are separate dimensions. Existing implementation is not implicit agreement.

## Agreed decisions — September 27, 2026

- A Saga has a persistent room across sessions, with membership, chat, standings and history.
- Room admission types are Open and Password-protected. Invitation-only/request-approval proposals were superseded by Steven.
- Both room types remain publicly spectatable. Watching grants neither a Trainer seat nor private information.
- The room owner assigns the five Trainer seats. Account identity and persistent Trainer identity are separate.
- One room owner; ownership is transferable. No co-host role.
- Players may vote to replace room ownership. This does not remove the former owner's Trainer seat or game assets.
- A site administrator exists independently of room ownership and cannot be removed from that role by room vote.
- Hosting does not grant access to other players' hidden teams or sets. Administrative authority must remain separate from information visibility.
- Spectator chat is visible to spectators and optionally to players. Game chat is inaccessible to spectators.
- Newly assigned replacement players receive earlier game-chat history. Access follows the current Trainer assignment and is revoked from the former account.
- One-to-one private messaging is requested; group chats are explicitly excluded. The current implementation creates account-pair conversations within a room, independently of Trainer assignment.
- Live Referee is a player-specific view of authoritative server state, not the engine that keeps a game running.
- Teambuilder owns set editing and submission. Battle provides shared progress and visibility-appropriate team views. Live Referee provides current instructions and private results.
- Teams and sets lock before Sabotage. Teams remain hidden until the correct reveal timing. Team Preview reveals Pokémon identities; Battle Report grants selected submitted-set information privately after preview.
- Battle Report should deliver saved submitted sets automatically through authorized server access; players do not re-enter or manually message those sets.

## Proposed, not agreed

- An owner-replacement proposal names an accepting successor and passes with three of five Trainer-seat votes; spectators do not vote. Thresholds, deadlines, concurrent votes, vacancies and recovery remain open.
- A collapsible right-side communications drawer with Game / Spectators / Global tabs; narrower displays use an overlay. Its placement alongside Live Referee needs mockups and review.
- Room lifecycle: setup, active, completed, archived. Archive behavior is not yet agreed.

## Next architecture work

The current implementation order is maintained in [the project TODO](TODO.md): map phase flow, finish the shared controls needed by Actions, complete Action destinations individually, then pass Action acceptance before moving to another major gameplay area. The older architecture inventory below is background, not a competing priority queue.

1. Complete room membership, seat replacement, owner-vote and administrator boundaries.
2. Inventory public/private information by field, audience, reveal trigger and retention rule, including logs, exports, notifications and reconnects.
3. Define authoritative commands, validation, RNG, atomic state/history persistence, idempotency and recovery. Do not require full event sourcing merely to adopt commands and events.
4. Design server-filtered player/spectator views and real-time channels before enabling private-set effects.
5. Mock up Teambuilder, an Action destination and Battle Preview with chat and Live Referee visible together.
6. Derive implementation milestones from agreed decisions; preserve functioning parts of the current site during migration.

## Current implementation boundary

The existing app has account sessions, explicit Trainer assignments, transferable room ownership, Open/password admission, frozen team snapshots and client-side reveal projections. Room members may join without taking a Trainer seat; public viewing remains available. Owner assignment/transfer and admission controls are now in the lobby, backed by versioned authenticated commands and room history. Existing explicit assignments are preserved; membership order no longer assigns or renames Trainers.

Persistent Game/Spectators chat has an in-game drawer and separate server storage. Game chat requires a current Trainer seat even for hosts/admins, and replacements receive its earlier history. Spectator chat is publicly readable; sending requires login. Private messages, server-created team locks, scoped Sabotage set confirmation, atomic Preview, Reserve lineups and ordinary private Ranger reports are now implemented. Remaining legacy writes/private aliases are not fully migrated. Adaptive Loadout, Foresight integration, general membership revisions, dedicated spectator presentation and voting remain unfinished. See the latest [implementation status](IMPLEMENTATION_STATUS.md) for tested boundaries.

Steven authorized further implementation overnight on September 27, prioritizing Victory Road. This does not approve unanswered chat, voting or membership decisions.
