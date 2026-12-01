> **Authority: IMPLEMENTATION PLAN**
> This document describes proposed code; it does not add gameplay rules.

# Series transition commit plan

The read-only preview is implemented in series-transition-preview.js. It does not change a game, roll randomness or return private team contents. Tests use frozen synthetic fixtures.

## Proposed host command

Implement and test a version-checked, retry-safe server command. Do not invoke it against existing saves during development. The host will explicitly invoke it during normal play.

Before committing, require completed final Shopping, settled Series payout, completed Gym 9 Victory Road, every Trainer's carryover confirmation, an unplayed incoming Series and no outstanding gameplay operations. Revalidate selected exact roster identities. Active lingering effects and outstanding facility/reservation commitments require their real cleanup resolvers; do not silently delete them.

Commit together on a cloned game, then persist once:

- Preserve selected carryover instances and their permanent forms, moves, Abilities, levels and history.
- Mark unselected current-roster instances unavailable using historical Released records; do not delete history. Retrieved Legacy instances also need a carryover slot.
- Expire supported outgoing Gym/Series effects and cooldowns, preserving explicitly persistent effects. Return expired rentals using their lifecycle rules.
- Reset Trainer Badges and Series purchase counters after final Shopping.
- Archive private drafts in server-only storage before clearing the active draft. Keep historical locked teams and battle sets private and unchanged.
- Shuffle incoming Battle Boxes once, save exact results, and reuse the saved commit on retry.
- Enter the new Series at Gym 1 Start, log the automatic transition and prohibit phase-rewind undo.

Final-Saga handling and unresolved competitive tiebreak procedures require separate integration; do not invent another region or randomly decide standings.

## Verification required before enabling

Use disposable server fixtures and a browser scenario for host-only authorization, all-player readiness, atomic failure, retry/reload, no reshuffle, permanent identity preservation, private archive delivery, old-save bypass rejection and no phase rewind. Never use runtime data/ saves as test fixtures.

## Approval and implementation status

Automatic approval review rejected writing the first finalizer patch because it combined roster releases, effect expiry, clearing drafts and Series advancement without sufficiently explicit authorization and end-to-end validation. No part of that patch was applied. Only the read-only preview was subsequently implemented. Approval requested is to implement and test the described command, not to transition any existing game now.

Steven explicitly approved this plan on October 11, 2026. The finalizer is implemented and tested on disposable fixtures only. The earlier approval block is resolved. Supported transitions are connected; unsupported cleanup dependencies still stop the commit. See IMPLEMENTATION_STATUS.md for current limitations.
