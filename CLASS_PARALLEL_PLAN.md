> **Authority: IMPLEMENTATION ARCHITECTURE**
> Work allocation, not gameplay rules or completion certification. RULEBOOK.md and current Notion Class pages control gameplay.

# Parallel Trainer Class work

Expanded December 12, 2026: split the original Track A into A and C, and the original Track B into B and D, in the primary Windows checkout. This allocates remaining implementation and verification, not equal effort, and does not restart accepted acquisition bundles or earlier checkpoints.

## Start here

For ability discovery, see [EM1–2](EFFECT_MATRIX.md). Use stable source IDs and link reviewed handlers in [bindings](effect-matrix-bindings.js). Coordinate shared edits, then regenerate the report after catalog changes. Existing Class work can continue independently.

### December 26 Effect Matrix handoff

[Track D closed Actor at CD132](CLASS_TRACK_D.md#cd132--actor-final-acceptance-and-closeout) and released its reservations. The [aggregate review](docs/PLAYTEST_READINESS.md#track-review) records 230 Player Sheet cards, 230 reviewed native bindings and the completed Team Lock regression follow-up. The Actor copy review has zero open flags.

### Original Effect Matrix assignments

Use the [EM16–17 guidance pattern](EFFECT_MATRIX.md#em1617--legacy-and-team-choices) for existing abilities. Preserve native timing, confirmations, protections and undo. Keep readiness, targets and reasons private to the controlling player. Only usage and charges are public. Verify Sheet, Agenda and Live Referee guidance against the actual forms in each relevant phase.

| Track | Batch | Scope |
| --- | --- | --- |
| [D](CLASS_TRACK_D.md) | EM-D01–02 | Guitarist’s Encore Training and Ninja’s Toxic Cultivation in Battle Results. Actor stays paused. |
| [B](CLASS_TRACK_B.md) | EM-B01–02 | Finish CB107–108 first, then Sailor’s Helping Hand and Treasure Island. |
| [A](CLASS_TRACK_A.md) | EM18–19 | Rich Kid’s Loan and Secret Rental. Own shared contract changes and consolidated evidence. |
| [C](CLASS_TRACK_C.md) | Existing queue | Continue current work independently. |

Prepare source checks and track-specific tests in parallel. For this batch D registers first, then B, then A. Reserve exact files in the owning queue before editing. Keep each turn short, including shared bindings, usage, availability, Sheet or guidance changes and any required `report:effects` and `audit:effects` refresh. Record registration release in the queue as soon as the shared work is ready so the next track can start during independent browser QA. If blocked, release the turn with a precise handoff. Check all reservations again before any follow-up edit.

### Original Class assignments

- **Track A — existing Class chat:** [Track A work queue](CLASS_TRACK_A.md). Finish Blackbelt and maintain the existing acquisition/protection integrations.
- **Track B — this Class chat:** [Track B work queue](CLASS_TRACK_B.md). Finish Firebreather and Engineer; retain CB01–CB06 evidence.
- **Track C — new Class chat:** [Track C work queue and startup instructions](CLASS_TRACK_C.md). Start with Professor and Breeder; retain their existing acquisition and lifecycle work.
- **Track D — new Class chat:** [Track D work queue and startup instructions](CLASS_TRACK_D.md). Start with Aroma Lady and Ninja.
- Historical checkpoints C1–C55 remain in [the Class implementation plan](CLASS_IMPLEMENTATION_PLAN.md). New work uses **CA01…**, **CB01…**, **CC01…** or **CD01…** in the owning track file. Two chats must not allocate the same global checkpoint number or keep appending to the same history file.
- Events are implemented through [E17](EVENT_IMPLEMENTATION_PLAN.md); all twelve Victory Road Gates have [closed V6.2 certification](VICTORY_ROAD_CERTIFICATION.md). New Class interactions with those systems belong to the Class batch. Do not restart their completed rollout.

## Class ownership

| Track A — 10 Classes | Track C — 9 Classes |
| --- | --- |
| Blackbelt | Professor |
| Ace Trainer | Breeder |
| Rich Kid | Winstrate Family |
| Veteran | Painter |
| Fisherman | Scientist |
| Bug Catcher | Gambler |
| Youngster | Juggler |
| Ranger | Rival |
| Collector | Protagonist |
| Rocket Grunt | — |

A retains the active Blackbelt producer/Unshaken audit, Elite Recruit follow-up, and the previously developed Class families nearest that work. C starts an independent queue; no partially edited implementation is transferred. C owns remaining abilities and acceptance for its nine Classes, while all prior acquisition/lifecycle evidence stays valid unless relevant changes invalidate it. Counts balance ownership, not estimated implementation effort.

| Track B — 10 Classes | Track D — 9 Classes |
| --- | --- |
| Firebreather | Aroma Lady |
| Engineer | Ninja |
| Birdkeeper | Mystic |
| Mechanic | Hex Maniac |
| Snowboarder Skier | Plasma Grunt |
| Dragon Tamer | Guitarist |
| Fairy Tale Girl | Actor |
| Hiker | Ruin Maniac |
| Parasol Lady | Sage |
| Sailor | — |

B retains the active Firebreather/Engineer batch and a concentrated group for the Type Package audit. D receives a fresh queue with no in-flight B implementation to transfer. These are work groupings, not new assertions about Class rules. Shared Type Package infrastructure remains a single implementation: B audits existing consumers and sends any shared-contract gap to A; D reuses the accepted contract and verifies its own Class consumers.

Each track owns its Classes' remaining abilities, lifecycle cleanup, Class-specific UI, tests and acceptance record. Existing code is reusable regardless of which track owns the source Class. Acquisition coverage is recorded separately in [the acquisition audit](CLASS_ACQUISITION_AUDIT.md); an enabled acquisition does not certify the whole Class.

## Shared-file coordination

Use one writer per shared file at a time. Before editing, read all existing track files' **Current edit reservation** sections and the current file contents. Reserve the exact shared files needed for one bounded batch, then release them at the checkpoint. Do not overwrite another chat's edits, restore whole files, or copy older Cloud versions over Windows work. Other workstreams' active reservations also take precedence.

- Track A owns changes to **shared contracts**: Class identity/access/suppression/lifetime, acquisition replay, protection/response semantics, payment and undo boundaries. Other tracks reuse them and record any missing capability in its handoff section. Similar effect names do not authorize different rules or a parallel framework.
- All tracks may integrate their own abilities through existing entry points. For shared dispatch/UI files such as `server.js`, `player-team-commands.js`, `private-gameplay-delivery.js`, `app.js`, `index.html` and `styles.css`, reserve the file before making narrow registration/rendering changes. A reservation is limited to that batch; it is not permanent ownership of the whole app.
- If a file is already reserved, finish independent Class modules and focused tests, then record the exact integration needed. Do not mark the ability complete while production wiring is pending. Track A handles shared-contract requests at its next checkpoint; no additional gameplay ruling is needed for routine wiring.
- Prefer dedicated Class-family modules and test files. Each track should use its own browser suite using the existing fixture/CDP utilities, rather than edit the large `scripts/test-token-browser.js` concurrently. If an existing harness must change, reserve it first.
- Each track updates **only its own queue**. Track A consolidates `CLASS_IMPLEMENTATION_PLAN.md`, `IMPLEMENTATION_STATUS.md`, architecture/protection inventories and the alpha matrix at checkpoints, incorporating the other tracks' evidence. Do not run competing generators against the same generated matrix.
- Run temporary servers on separate ports and isolated data directories. Do not restart the shared development server during another chat's QA. Never edit real `data/` saves as fixtures.

## Acceptance for every track

1. Check current native Notion wording, explicit rulings and existing behavior by function before implementation. Record the rule source and actual gaps; preserve accepted work.
2. Reuse authoritative commands, owner delivery, exact Class instances and suppression/copy access. Identify the source's actual protection and undo/correction boundary.
3. Complete the related pair through production wiring, logging, payments, retry, persistence/reload, loss/expiry and applicable undo. Include effect-specific server and browser evidence; only ask for genuinely unresolved rules.
4. Record changed files, exact tests/artifacts, remaining dependencies and released reservations in the owning track. Passing helper tests alone is not completion.

## Message for the new Track D chat

> Work on **Trainer Classes Track D** in the existing Windows Rival Saga checkout. Read AGENTS.md, RULEBOOK.md, CLASS_PARALLEL_PLAN.md and CLASS_TRACK_D.md, then inspect all existing track reservations. Start with Aroma Lady and Ninja. Reconcile current Notion rules with existing behavior before choosing the implementation batch. Reuse existing server authority, acquisition, owner-choice, protection, lifecycle and undo systems. Complete effect-specific server and browser verification. Write checkpoints as CD01, CD02, etc. in CLASS_TRACK_D.md. Track B retains Firebreather/Engineer and CB01–CB06; do not restart that work. Track A owns shared-contract changes and aggregate evidence. Honor reservations, preserve all other work and real saves, and ask only for genuinely unresolved gameplay rulings, quoting the relevant effect text.

## Message for the new Track C chat

> Work on **Trainer Classes Track C** in the existing Windows Rival Saga checkout. Read AGENTS.md, RULEBOOK.md, CLASS_PARALLEL_PLAN.md and CLASS_TRACK_C.md, then inspect all four tracks' current reservations. Start with Professor and Breeder. Reconcile current native Notion rules with existing Windows behavior before selecting a pair of unfinished abilities. Preserve accepted acquisition, lifecycle, Token and Victory Road work. Reuse existing server authority, Class access, owner choice, protection/effect matrix, development, payment and source-owned undo contracts. Verify actual server and browser flows. Record CC01, CC02, etc. only in CLASS_TRACK_C.md. Track A retains Blackbelt, shared-contract changes and aggregate evidence; B/D retain their published ownership. Reserve narrow shared-file edits, use isolated test servers/data, and ask only for genuinely unresolved rules with the relevant effect text. Do not create a separate Cloud implementation or restart completed migrations.
