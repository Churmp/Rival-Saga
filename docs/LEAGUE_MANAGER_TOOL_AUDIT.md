> **Authority: IMPLEMENTATION AUDIT**
> October 16, 2026. Observed code and recommendations, not new gameplay rules. No controls were removed or executed during this audit.

# League Manager and manual-tool audit

## Agreed purpose

League Manager is to become the host's explicit game-editing surface, capable of adding/removing game content and correcting state at any time. Preserve useful capabilities, not duplicate interfaces. Ordinary gameplay remains server-validated; host editing does not grant visibility of opponents' hidden teams/sets. Steven regularly uses Demo, Max Resources and occasional Full Reset.

## Findings that change the current plan

1. Demo is not an isolated game copy. The header toggle and Free Testing controls edit the active state's testingTools.freeMode/ignoreTurnOrder and save it. Token Scenario Sandbox is a separate mechanism. Do not describe today's Demo as a safe clone.
2. Max All Players is much more than money: balance 999999, Momentum/Badges at least 99, all shop levels 4, six copies of each testing Token, item/TM samples, and 26 Pokémon per player. It deletes/replaces its prior testing roster. This client snapshot path conflicts with current linked-game roster guards.
3. Full Reset generates a fresh client state while preserving the current ruleset and Token art library. applyDevelopmentReset has no confirmation, is directly wired to its button, and reports completion after asynchronous saveState. It is not a server reset transaction and cannot reliably reset protected linked games.
4. Import and backup restore also replace the client state, call asynchronous saveState, then immediately show success. Server rejection can leave the local interface and server inconsistent. Their confirmations do not establish that persistence succeeded.
5. Export/backup serialize the browser's persistable state. Backups are localStorage records (up to 20), not server backups. They are not complete multiplayer recovery packages: private server team data, receipts and other authoritative top-level records are outside the browser projection.
6. Two League Manager surfaces coexist: the global Admin page is largely a ruleset-patch scaffold; the in-game Ruleset / Repair modal contains actual tools. Opening the modal itself is not an authorization boundary. Most older handlers mutate local state and rely on the general save route rather than purpose-specific host commands.

## Tool inventory and disposition

| Existing tool | Current behavior / limitation | Recommendation |
| --- | --- | --- |
| Header Demo toggle, Free Testing checkbox/button, Acting As selector | Shared testing mode on current state; multiple controls for the same setting. Does not grant server seat ownership or reveal hidden teams. | KEEP and CONSOLIDATE. One clearly labeled testing control, with visible game scope. Decide explicitly whether a future demo creates a separate room; do not silently change existing semantics. |
| Max All Players For Testing | Broad client mutation of money, stats, inventory and roster; roster guards reject linked saves. | KEEP, high priority. One host server transaction with preview of what it changes and repeat-use behavior. Distinguish resource top-up from replacement of test Pokémon. |
| Full Game/Test Reset | Fresh client state; ruleset/art retained; no handler confirmation; protected linked state cannot be reset this way. | KEEP, high priority. Dedicated host reset transaction, explicit room target, confirmation and server recovery checkpoint. Define what happens to memberships/chat separately from gameplay. |
| Give Test Resource | Fixed money/Token shortcuts. | MERGE into League Manager resource editing. Keep useful shortcuts if they use the same command. |
| Manual balance ledger controls | Older free-form add/subtract path. | MERGE into one money editor, not a second authority path. |
| Game State Repair: money, Saga Points, Momentum, TM/Item levels | Local edit, required note and confirmation; can touch derived score/perk logic. | KEEP as host editing categories; server must reconcile dependent records rather than accepting a replacement snapshot. |
| Set Series/Gym/Phase | Direct state repair, now conflicts with transition/reveal guards in some cases. | KEEP as advanced host repair, not normal progression. Server must explicitly repair associated operations, payouts and private state; do not disable guardrails globally. |
| Action Count Repair / reset player/all Actions | Edits visit accounting locally. | KEEP within Action repair. Show affected visits and pending operations; use the shared Action accounting system. |
| Player-sheet Add Pokémon / roster correction | Newly server-owned, owner-only, supported species + reason, saved log and undo. | KEEP capability; MOVE into League Manager eventually. Existing handler may remain a shortcut. |
| Roster evolution and ordinary release | Normal player decisions now server-owned. | KEEP in normal gameplay. They are not substitutes for host correction tools. |
| Other manual Pokémon/item/Token grants, trades, buffs/nerfs, testing grants | Mixed local handlers with different permissions and persistence paths; some now blocked by roster guards. | CONSOLIDATE useful host edits. Migrate only selected tools; do not port every obsolete helper. Normal trades and normal effect use remain separate gameplay systems. |
| Save export / file and pasted JSON import | Browser-state serialization and replacement, not a full server game backup. | REMOVE from everyday controls; retain only as an explicitly designed legacy migration/debug workflow if needed. Do not treat current JSON as authoritative restore data. |
| Local backup snapshot / restore | Browser-local store, not shared with other devices; lacks authoritative private records. | REPLACE with server recovery checkpoints. Optional download must respect hidden information. Do not give hosts private sets through exports. |
| Recalculate Derived Stats | normalizeState, schedule status sync and ownership display lists. | KEEP as advanced maintenance if still needed; server-owned and idempotent, not a substitute for missing source records. |
| Simulate Current Battle Phase | Fills unrecorded battles after Team Preview. | HIDE in developer/testing tools. Not needed for the core League Manager editor. Defer Battle-page work. |
| Test pending Encounter/Control/Curse/Class events | Artificial scenario fixtures. | HIDE in developer tools; retain for QA only while useful. |
| Token Scenario Sandbox launch/discard/commit | Separate temporary scenario infrastructure. | RETAIN for development QA, hidden from normal host editing. Audit commit separately; never use sandbox labels to bypass server authorization. |
| Token catalog editor | Per-game ruleset editing; several current commands only use baseline server catalog. | SEPARATE Ruleset section. Do not imply custom prices/effects work everywhere until server consumers support them. |
| Token art / sprite search-preview | Content/presentation tools. | KEEP under optional Content tools; not a gameplay-authority migration priority. |
| Pokémon tier overrides | Ruleset customization affects eligibility. | KEEP under Ruleset tools; validate and version server-side before treating as live game rules. |
| Ruleset patch drafts page | Explicit scaffold, real package validation/migration/rollback unfinished. | HIDE placeholder navigation until useful; do not build a patch platform merely to finish Actions. |
| Activity-log export | Downloadable history, distinct from restoring a game. | KEEP optional; permission-filtered public/player-visible history. |
| Teambuilder Showdown import/export | Team set exchange, not game Save/Load. | KEEP. Separate from legacy game backups; existing privacy/validation rules still apply. |
| Saved indicator, automatic save, game loading/reconnection | Necessary live-server persistence and recovery plumbing. | KEEP. No manual Save button is needed, but failure/retry visibility and reliable reload remain essential. |

## Recommended organization (proposal, not implemented)

One in-game League Manager with three primary areas:

- Game edits: Trainers, money/resources, Pokémon/development, effects, results and Action repairs. Search/select the target, show the intended change, apply through a host command, retain before/after history and appropriate undo.
- Testing: Demo/free testing and Max Resources. Keep fixture creation and simulation collapsed in developer-only tools.
- Recovery: Full Reset and server checkpoints. Old JSON import/export can be removed from everyday navigation.

Ruleset/content customization can be a secondary area. Site Admin remains a platform role, distinct from ownership of a single room. Editing authority must not automatically expose private gameplay information.

## Implementation priority

1. Preserve the tools Steven actually uses: migrate Max Resources and Full Reset, then clarify/consolidate Demo. Avoid another blanket migration of all manual tools.
2. Define a shared host-edit command pattern and migrate money/inventory correction into it. Reuse the roster correction example but reconcile dependencies for every edited field.
3. Use those explicit correction paths to finish ordinary save protections. Host power belongs in authorized commands, not an exemption from validation.
4. Consolidate duplicate controls and hide developer fixtures/placeholders. No deletion is proposed for automatic persistence or team import/export.
5. Add full server recovery/checkpoints if needed; current browser backups cannot be relabeled as complete server backups.

Details to settle at implementation time: whether Full Reset preserves room membership/chat/history; whether Max Resources keeps its current 26-Pokémon package or offers a separate roster option; whether Demo remains an in-room override or becomes an isolated test room. This audit does not choose these destructively.

## Evidence and limits

Inspected index.html sections siteAdminPanel/adminToolsModal and app.js handlers: adminExportPayload, readAdminBackups, writeAdminBackups, applyImportedSaveText, restoreBackupSnapshot, recalculateDerivedStats, openAdminTools, renderActionDemoControls, setAdminFreeTestingMode, maxAllPlayersForTesting, giveAdminTestResource, applyAdminManualRepair, applyAdminPhaseRepair, Action repair handlers and applyDevelopmentReset. Reviewed server state authorization/command routing, roster guards and roster-repair.js.

This is a static code audit. No reset, import, resource grant, sandbox commit or real-game edit was executed. No fresh browser certification of these legacy tools is claimed. Documentation links were validated.

## Implemented user disposition — 2026-10-16

Following the audit, Steven requested cutting manual saves and battle simulation and keeping team import/export exclusively in Teambuilder. Removed the Save / Load, Game Backups / Restore and Battle Phase Testing sections and their client handlers. Recalculate Derived Stats moved to Game State Repair. Automatic server saves/load remain; no existing saves or browser backup data were deleted. The standalone developer simulation script is retained outside the website. Earlier inventory recommendations above are historical; this disposition supersedes them for those controls. Demo, Max Resources and Full Reset still need the server work identified above.
