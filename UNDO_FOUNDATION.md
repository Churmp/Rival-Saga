> **Authority: IMPLEMENTATION ARCHITECTURE**
> Server undo contract and integration guidance. This does not create gameplay rules.

# Undo foundation

## Host rewind

In linked rooms, expand an earlier decision in the Activity Log and select **Rewind to before this**. The host previews the selected decision and all newer outstanding decisions across Trainers, including filtered rows. The newest step runs first. A blocked individual step can succeed after its dependencies are reversed. The preview contains IDs and version only. Ordinary undo requests remain available to seated Trainers.

The server limits each range to 20 decisions to bound simulation cost. It rejects unsupported gaps marked undoable, missing checkpoints, protected phase transitions, Gym changes and any failing per-step checks. Only supported decisions are reversed. Automatic triggers, history and revealed outcomes retain their existing rules. Whole-Token undo is a separate explicit host option where the Referee allows restoring the exact Token.

Both preview and confirmation call the existing undo route. Confirmation recomputes the sequence against the expected version and requires an exact match to the preview IDs. A successful rewind closes the selected decisions and creates one range review, retry receipt and room revision. A failed range writes nothing.

## Battle results and payout

A host can **Reopen matchup** for a scheduled Rival Battle or **Restore previous result** after editing a score. Each manual save must describe one match. Newer reports for other matches can stay in place when their records, schedule slots and stat history still match. Undo newer edits to the same match first. The server restores displaced entries in the 300-row stat feed and keeps later reports reversible. After payout, rewind to before the move to Gym Payout first, then select the match in Rival Battles.

**Undo simulation** removes a supported host test batch together. The Activity Log and Battle screen share one checkpoint. A range rewind can include the batch. Earlier manual results stay in place unless the range also selects them. Older simulations without a checkpoint keep their Battle screen control. Team Preview stays revealed.

**Reverse Gym payout** uses the same payment reversal as the Battle screen. Both controls close the same decision. Original payment evidence and the separate payment reversal audit survive a range rewind. Used rewards, revealed Victory Road or Momentum outcomes and random Perk offers can prevent reversal. The host can still rewind supported later decisions without changing those outcomes. Older battle saves and payments without Activity Log checkpoints retain their existing controls.

## Phase returns

The host's **Back to [phase]** button follows the most recent saved phase change, even when log filters hide it. To go farther, expand an earlier phase entry and preview the full rewind. Confirming changes the phase for everyone. Settled Shop orders reopen for editing when their settlement is reversed.

Supported transitions within a Gym include Gym Start to Actions, Actions to Team Building, Team Building to Team Lock, Team Lock to Sabotage, Team Preview to Rival Battles, Rival Battles to Gym Payout, Gym Payout to Victory Road, Victory Road to Shopping and Shopping to Gym End, including the Market Watcher path. The server requires a matching saved inverse for each step. Opening a Gym, disclosing teams, changing Gyms, unrecognized changes and pending dependencies can block a return. Existing rooms gain these checkpoints on future supported advances.

## Ownership and entry point

Only the current room owner executes undo. Site administrators have no implicit bypass. Seated players may request reversal of decisions belonging to their current Trainer; requests do not authorize reversal. Hosts approve or decline through the Activity Log. Unlinked demos keep their legacy single-controller handlers.

`GET /api/games/:id/undo` returns actor-scoped availability and requests, never inverse state. `POST` accepts `command` (`request`, `decline`, `undo`), `decisionId`, `requestId`, `expectedVersion`, and optional `reason` (500 characters maximum). Every mutation authenticates against current ownership, checks a version, and writes the game atomically. Retry receipts bind the same actor/request ID to the exact command. Ownership changes revoke old-host retry authority too.

## Server-owned reversal data

`undo-commands.js` stores `undoFoundation` outside the shared state payload. Existing accepted snapshot saves can capture one known decision at a time. Inverse values come from the server's before/after records, not `undoData` supplied by the client. Known initial adapters cover purchases, Badge purchases and manual Token grants, provided the save changes only their supported fields. Unknown Trainer changes, unknown shared-state changes and ambiguous multi-decision batches do not get an adapter.

Current adapters restore only affected Trainer fields and remove their exact ledger entries. Other Trainers, unrelated ledger entries and current UI remain intact. Same-Trainer changes to those fields, ledger changes, Gym changes or phase-state changes block reversal. This is conservative dependency checking, not a complete semantic dependency graph. The original log entry remains marked undone; a server-owned review/reversal entry is added. The private checkpoint retains the original transaction evidence.

Generic snapshot saves cannot change undo markers or erase decision history, even for hosts. Protected server audit fields cannot be rewritten. This does not make every legacy gameplay save authoritative: arbitrary gameplay writes still need migration with their subsystem.

## Random outcomes and private information

No generic adapter reverses random reveals or recreates a wheel/session. Such decisions remain unavailable until their adapter preserves revealed outcomes and defines a safe resume point. Never restore a broad snapshot merely because the actor is the host. Private sets, draft data and inverse checkpoints must never enter host delivery.

`route-undo.js` adds dedicated adapters for normal Route acquisition and unresolved encounter rerolls in linked rooms. Acquisition reversal removes the unchanged acquired Pokémon and reopens the same result; it retains the Action spend, population, discoveries and monotonic counters. Team references, changed Pokémon/encounter records and later Route Actions block reversal. Reroll reversal restores the previous revision and exact consumed Token, removes the associated Token operation/retry record, and stores the already revealed replacement on that encounter. Repeating the reroll must use that resident; an ineligible saved replacement blocks without consuming the Token. Inventory or encounter changes block reversal. Route undo keeps all revealed outcomes. Returning to an earlier phase is a separate host decision.

These adapters capture new decisions only, after flushing the prior encounter to the backend. Acquisition also supports Extra Encounter and Master Ball operation records: it reopens their same result without refunding the already consumed Token. Finalization checks the result's existing acquisition to prevent duplicate Pokémon through a Master Ball operation and its source Action. Route selection/spend, Repel, Master Ball selection/Token use, Extra Encounter activation and other Route effects still need dedicated adapters. Unlinked demos do not expose these new server-only reversal buttons. Strict record comparisons can also block older decisions after subsequent reversals; this is not a general multi-step rewind stack.

Ritual reward undo retains its separate server command and latest-version checkpoint. It restores the already revealed choices, retains original/reversal history and gives the host only availability metadata. It is not yet routed through the shared player-request workflow.

## Connecting the next feature

Beast/Dream declarations use `route-ball-undo.js` and are reversible only while the exact opportunity remains unrevealed. Acquisition undo includes a failed Apex Ball refund in its inventory dependency check. Quick Ball/Honey use server-captured `undoEncounterToken` decisions: exact affected Pokémon and Trainer fields must match before reversing transfer/release/copy and Token consumption. Unrelated rosters remain untouched; changed records or team references block reversal.

Repel uses `route-repel-undo.js`: server capture checks the exact added suppression and Token consumption, approval requires the affected Route and inventory to remain unchanged, and reversal preserves a per-Route/Token/tier resident selection for replay. Later encounter activity on that Route blocks reversal because it used the suppressed pool. Replay validates eligibility before consuming the refunded Token. Extra Encounter activation, Master Ball selection/Token use and Route choice/spend remain separate integrations.

1. Identify one committed player decision and its exact state writes, costs, rewards and ownership.
2. Record inverse data on the server at that commit, including before/after values and any dependency/reveal boundary.
3. Add an explicit adapter; reject unknown changes instead of silently restoring them.
4. Revalidate dependencies at host approval time. Requests must never reserve permission or freeze validity.
5. Reverse atomically, retain original history, append an audit event, and persist a retry receipt.
6. Verify authorization, ownership transfer, unrelated-player preservation, dependent-change rejection, reload, retry and real browser controls.

Do not infer completion from registration alone. Remaining Route effects and older Action-session reversals still require these integrations; historical decisions without captured server data are not retroactively certified.

## Verification

`npm.cmd run test:undo` covers policy, command behavior, actual HTTP persistence and Ritual reversal. The Action browser suite includes separate-account request/approval controls. These establish the shared path and initial integrations, not every legacy undo handler.
