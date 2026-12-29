> **Authority: IMPLEMENTATION PLAN**
> Proposed host workflows for a live room. Gameplay rulings come from the [Rulebook](RULEBOOK.md).

# Host Control Room Plan

## Take Control checklist

- [x] Start from the waiting Trainer in Live Referee or choose a Trainer in Options → Host Controls → Trainers.
- [x] Keep the account assignment, show who is acting, release or reclaim, and invalidate control after seat or host changes.
- [x] Verify a linked Trainer's Ace Trainer unban, recruit and Class continuation, including reload.
- [x] Exercise normal response priority, stale writes, retries, player reclaim, Host Log and protected private team views.
- [x] Check a Route Action, opening Clear Smog protection and a Momentum spin with a handoff.
- [ ] Verify each remaining location, transaction, shop, Event, Modifier and Victory Road branch through its own browser flow. Check private option delivery before adding access to further choices.
- [ ] Review team editing and lock, ballots, private reports, and special Class and Perk prompts separately. Private team sets, reports and chat follow account ownership.

Control lasts through reload until release, reclaim, or a change in the host or assigned seat. The actual room owner stays signed in as themselves. The host can control one additional Trainer at a time. The server applies normal gameplay costs and priority. See [implementation evidence](IMPLEMENTATION_STATUS.md#host-controls-first-checkpoint).

The room host can open **Options → Host Controls** at any point in a Saga, including while a wheel result, player choice, battle, or Series transition is pending. From there, the host can see what is holding up play, correct a mistake at its source, and resume from a consistent game state. Everyone in the room can review host inspections and corrections in the Activity Log.

## What the host can fix

| Area | Host actions |
| --- | --- |
| **Roster** | Add a missing Pokémon, correct its species or form, restore an accidental release, transfer ownership, or correct roster status, evolutions, levels, certifications, moves, Abilities, and effects. Act on the exact copy and check loans, facilities, and team references before applying. |
| **Inventory and economy** | Grant, remove, transfer, or correct Items, Tokens, cash, Shards, Badges, and other resources. Correct expiry, reservations, charges, missing rewards, and duplicate payments. Keep related inventory records, balances, and the ledger in agreement. |
| **Phase progression** | Diagnose blockers, resume an interrupted operation, advance through a legal boundary, or recover to a named checkpoint. Preview required choices, skipped or repeated work, and the consequences for the next Gym or Series. |
| **Events and Modifiers** | Inspect what is scheduled, active, or waiting on a choice. Correct erroneous setup or application, confirm saved results when permitted, reopen a choice, or restart the same Event. Repair an incorrect Modifier's application, duration, affected facilities, and downstream grants as one operation where supported. |
| **Live Referee and Actions** | Find the current actor, response priority, Action count, pending effect, and saved encounter or wheel. Reopen a supported decision, repair a misrecorded Action, or resolve a valid pending result through its existing workflow. Recover obsolete records with a reason and a preview of affected costs or rewards. |
| **Battle and standings** | Request a team revision, reopen an eligible lock or report, correct a score or placement, and reconcile affected standings, payout, rewards, and completed-battle history through the owning subsystem. Show the host which Trainer needs to act while preserving private team details. |
| **Trainer and room** | Correct seat assignments and hand off room ownership using existing room authority. Repair misapplied Classes, Perks, restrictions, protections, rentals, and expiry through their lifecycle. Surface the current seat, responsible account, and outstanding obligations. |

## Access and repair flow

Place the host-only entry in the existing Options catalog. Open the tools in an overlay and return the host to their previous view when it closes. Keep routine gameplay navigation and Live Referee focused on play. Inside the overlay, lead with the current Series, Gym, phase, and most urgent blocker. Trainer tabs lead into searchable roster and inventory pickers. Use the existing themed panels, compact Pokémon grids, readable duplicate labels, and a confirmation area that stays visible while the details scroll. Narrow windows stack the panels. [Shared UI decisions](UI_DECISIONS.md)

Put the visual phase picker under **Host Controls → Phase Progression**. Show the current Gym's path with completed, current, upcoming, and blocked stages. Expand steps such as Team Lock, Team Preview, Gym Payout, and Victory Road where they belong in the flow. Selecting a node opens its history, blockers, and available actions. The next eligible node can offer **Advance** through the normal transition. A supported correction offers **Preview Repair** and a separate confirmation. [Phase cycle map](PHASE_CYCLE_MAP.md)

1. **Select the problem.** Open a blocker, Trainer asset, or Activity Log entry. Show the current value, the originating decision when available, and the available repairs.
2. **Preview the correction.** Show the before and after, linked costs or rewards, affected Trainers, any decisions that will reopen, and where play will resume. For balance corrections, show the resulting balance and ledger entry. For chronology changes, show the affected boundaries in order.
3. **Apply and verify.** Record a reason and commit against the previewed revision. Report the persisted result, update connected players with their permitted view, and link to the Host Log entry and reversal when available. A stale preview refreshes against the room's current state before it can be applied.

## Host Log

Add a **Host Log** filter to the shared Activity Log and show its entries in the main timeline. Each entry names the acting host and the time, with a plain action label such as **Viewed**, **Changed**, or **Reversed**. The server records **Viewed** when it delivers a specific inspection or repair preview through Host Controls, including when the host closes the preview without applying it. Opening Options, browsing categories, reading ordinary public gameplay screens, and automatic refreshes stay outside this trail. An intentional repeat inspection is a new entry. Retrying the same request produces one entry.

Use the most specific description permitted by the room's reveal rules. Everyone could see “Host viewed Team Lock status,” while private team contents remain restricted to their authorized viewers. If naming the specific record or Trainer would itself disclose hidden information, use a room-safe category. Apply the same rule to reasons and before/after summaries, since free text can disclose private information too. Host access follows existing room authority and reveal rules. [Visibility and reveal matrix](VISIBILITY_AND_REVEAL_MATRIX.md)

## Progression and emergency recovery

- **Start with the stalled operation.** Resume the saved result, reopen the specific step, or finish the normal transition through its owning subsystem. A phase recovery reconciles the cursor, pending procedures, rewards, and linked records together.
- **Preserve Event outcomes.** Restarting an Event reverses its effects and choices and returns to the beginning of the same scheduled Event with its original trigger and generation result. Reopening one choice reverses dependent resolution and preserves independent choices and revealed history. Modifier choice repairs preserve the trigger and revealed outcomes and follow the source's timing. A privately submitted choice reopens for its authorized owner unless the source explicitly permits a host decision. [Rulebook](RULEBOOK.md)
- **Handle table rulings explicitly.** When a correction falls outside ordinary timing or eligibility, use a named host repair that records the ruling, affected records, and downstream handling. Rules for replacing an already revealed Event or Modifier result, skipping mandatory procedures, or reopening finalized history require explicit rulings before those controls ship.
- **Recover from an unsupported or damaged state.** Advanced Recovery previews a server-held checkpoint in isolation and lists the gameplay progress and settlements that restoration would affect. Live restore requires a validated restore path, a backup of the current room, explicit host confirmation, and preservation of account assignments, audit history, and previously revealed information. When those guarantees cannot be met, surface the blocker and provide a redacted diagnostic report for repair.

## Server and audit contract

Use named server repairs backed by the owning gameplay subsystem. Reuse current room-owner authorization, revision checks, retry receipts, atomic persistence, and actor-scoped delivery. Reserve bypasses for the specific repair being applied. Server-side planning checks exact instances and dependencies across roster, inventory, pending effects, private teams, and phase records. The commit repeats those checks against current state. Preview responses and audit summaries respect existing reveal rules. [Undo foundation](UNDO_FOUNDATION.md) · [Visibility and reveal matrix](VISIBILITY_AND_REVEAL_MATRIX.md)

Persist a successful repair and its audit entry together. Persist an inspection entry before delivering its details. Log inspections independently of gameplay revision checks so opening a preview cannot invalidate it. Keep server audit records append-only. Retain the reason, impacted Trainers, source decision, and any reopened work at the appropriate visibility, and link corrections and reversals to the original history. Store inverse data privately and offer reversal only when the affected subsystem can validate dependencies. If reversal is blocked, identify the intervening work and surface the next repair where one exists.

## Implementation checkpoints

| Checkpoint | Build and acceptance |
| --- | --- |
| **1. Host Controls and direct corrections** | Open from Options during active play and show the Host Log in the existing Activity Log. Reuse the host roster-add command, extend exact-instance roster and inventory corrections, and ship paired balance and ledger edits. Verify that another player can see a closed-without-changes inspection and a committed correction, that retries produce one entry, and that entries survive restart. Exercise duplicate roster selection, a dependent record, and reversal. |
| **2. Phase picker and stuck decisions** | Ship the phase picker, blocker view, saved-result confirmation, and repairs for a stuck Action and one supported phase boundary. Verify that selecting a node leaves gameplay where it is, pending work survives reconnect, and a repaired boundary runs exactly once. Use boundary commands for live changes and show useful blockers where a transition cannot proceed. |
| **3. Event and Modifier repair** | Complete one Event restart, one Event choice reopen, and one Modifier choice or application repair end to end before extending coverage. Verify preserved draws, isolated reversal of dependent changes, correct recipients, and replay with the same saved result. |
| **4. Consequential corrections and recovery** | Add Battle, payout, standings, and Series settlement adapters, then cover remaining lifecycle and room repairs. Validate the checkpoint recovery path with a disposable damaged room, including its effect on later decisions and revealed information. |

Every checkpoint requires end-to-end evidence for each new repair through the live room, including host-only access, stale-preview rejection, duplicate retry, reload, audit visibility, and reversal or a clear dependency blocker. Test with separate host and player sessions, including one ownership handoff and at least one private choice or team reference where relevant. Record verified behavior in [Implementation Status](IMPLEMENTATION_STATUS.md) and update [Architecture](ARCHITECTURE.md) as the repair contracts ship.
