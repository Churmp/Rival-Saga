# Format Gate — bounded implementation

Implementation status only; [RULEBOOK.md](RULEBOOK.md) governs gameplay. Canonical [Format Gate](https://www.notion.so/3cfee8471dea8112917dc274707626b0) read November 29, 2026, supplemented by explicit November 30 user rulings. Normal Format generation is enabled following the acceptance below. Earlier pending/disabled entries are historical evidence, superseded by this current checkpoint.

| Checkpoint | Scope | Acceptance |
|---|---|---|
| V4-format.1a | STABMons and Alphabet Cup | Accepted: next-Gym Party Slots 1–2, authoritative reward and move legality, Team Lock, UI, persistence/retry/undo. |
| V4-format.1b | Bluntmons | Accepted: Trainer-first hostile responses, next-Gym slot restrictions, reload/retry/undo and production player flow. |
| V4-format.2 | Almost Any Ability | Accepted: approved AAA options in actual slots 1–2, next-Gym lifecycle, authoritative Team Lock and production claim/reload/undo. |
| V4-format.3 | Inheritance | Accepted: private optional donor choices, distinct owned donors, next-Gym slot access, Team Lock, production editor persistence and reward undo. |
| V4-format.4 | Monotype and Type Clause | Accepted, including hostile replacements, recursive feasibility fallback and production collection. |
| V4-format.5 | Late Registration | Structural dependency completed within .4: up to eight preview members, all submitted Badge costs, six final members. |
| V4-format.6 | Open Roster | Structural dependency completed within .4: eight-member previews visible, private simultaneous selections and joint reveal. |
| V4-format.7 | Free Agent | Structural dependency completed within .4: one post-joint-reveal replacement or Keep, authoritative final participant history. |
| Combined | Normal spins and Reroll | Accepted: full ten-result placement weighting, ordinary and replacement browser flows, paid responses, negation, retry and exact whole-use undo. |

The structural consumers use the existing locked-preview and final-Party boundaries, without a general Battle-page rewrite. The first two move rewards reuse actual current Party array position without changing normal team size or Ranger capacity.

## V4-format.4 accepted — November 30, 2026

### Combined spin and Reroll certification accepted — November 30, 2026

The separate combined checkpoint closes the ordinary Format wheel verification gap without rerunning accepted reward consumers. `artifacts/v4-format-combined.log` passes 23/23 affected post-roll checks, including new Format coverage for all ten outcomes and unchanged weights at placements 1–5, preserved Gate/Shiny/state, actual Immunity negation, exact Reroll consumption, Payday payment and whole-use refund, persisted result restoration and duplicate command/undo receipts. The shared separate Gate/reward window, repeated Reroll and closed-window checks also pass.

`artifacts/v4-format-combined-browser.log` passes the actual normal Format Gate acceptance, reward draw, paid Reroll, Live Referee response passes, reload and final result acceptance. The saved result has revision two, exactly one Reroll consumption and an accepted result window; no new browser errors. Retained replacement-spin browser, individual reward claims/undo and structural team-selection evidence complete the source coverage. No production code change or new ruling was needed. Initial new negation/undo assertions incorrectly assumed an explicitly stored initial revision of one; they now assert exact equality with the original saved revision, including legacy implicit revision one. No unresolved failure or excluded scenario. Changed test-file syntax and documentation audit pass. Stop at acceptance; no next Gate started.

Monotype and Type Clause work through ordinary and replacement production sources. Hostile replacements retain personal responses and source-specific delayed portions. Team Building checks replace an impossible reward family, including descendant and returned restrictions, with a same-Gym result from the original eligible placement-weighted pool. Draw, paid Reroll, confirmation and collection are available in the Live Referee. A pending replacement no longer steals focus from its child response event.

Late Registration locks six to eight preview members with all submitted Badge costs, then chooses six without editing frozen sets. Open Roster sees that preview and submits privately alongside it; no early reveal occurs. Free Agent then uses the actual team editor to replace one member, preserving the other members' sets/order/Badge allocations. All-Open-Roster tables can enter preview without early locks. Private choices, finalization and phase progression remain server-owned; reloads and retries preserve decisions. Final Battle participant history contains the final Party. Foresight retains earlier reports and extends them for incoming members.

Evidence retained or completed:

- `artifacts/v4-format-final-integration.log`: 102/102 focused integration checks covering constraints, replacement transactions/spins/collection, responses, Team Lock and preview.
- `artifacts/v4-format-shared-regression.log`: 51/51 affected privacy, historical targets, Foresight, Parting Shot, Ranger and existing Format access checks.
- `artifacts/v4-format-final-structural.log`: 7/7 final structural checks after the compact transaction fork, including input immutability, retained history/undo references, Foresight extension and forged response-window rejection.
- `artifacts/v4-format-ordinary-browser.log`: 3/3 production hostile Format claims, personal responses, reload and host correction.
- `artifacts/v4-format-structural-browser.log`: actual joint private choices, eight-member preview, reload, Free Agent editor and final participant receipt pass after the compact fork. `artifacts/v4-format-structural.png` visually reviewed.
- `artifacts/v4-format-spin-browser.log`: production replacement draw, paid Reroll response resolution, reload, acceptance and collection pass.
- Earlier .1–.3 and replacement HTTP/undo evidence remains valid and retained. No unrelated failures excluded.

Browser checks exposed and fixed parent/child response routing, required-choice demo following, and demo editor access. Stale preparation fixtures were corrected to legal Abilities and canonical Arena Trap metadata; validators were not weakened. The final new Foresight fixture initially omitted its private-record array and was corrected before passing. No remaining current-scope blocker. Structural selection is final after joint reveal; this checkpoint does not introduce general rollback of an already-started Battle. Source reward corrections retain their existing guarded undo boundaries.

## V4-format.1a accepted — November 29, 2026

Both accepted saved rewards grant a server-owned, next-Gym Format status. STABMons grants matching-Type moves; Alphabet Cup grants matching species-first-letter moves. The shared browser/server move-access context uses effective battle species and the actual Party index supplied by validation. Extra access applies only to indices 0–1; a forged slotIndex does not confer access. Existing excluded moves and independent negative move restrictions remain in the normal validation pipeline. No permanent Pokémon development or inventory Item is created.

Access begins in the next Gym, survives Gym 9 to the next Series, and is inactive after that covered Gym. Duplicate statuses do not stack move options or extend duration. Authoritative claims retain existing Shiny, receipt, save and host undo contracts; undo requires the award Gym and unchanged effect. Snapshot writes cannot forge or erase the Format status. Team Lock stores the accepted move with its grant provenance. Normal interactions without an applicable Format do not scan the extra move catalog.

UI reuses compact reward cards with a single Collect format/Undo reward control and existing move-list source chips. No new full-state requests or history copies added. Source eligibility recognizes these two slices only; remaining Format slices are unresolved rather than silently excluded.

Evidence:

- `artifacts/v4-format-moves-integration.log`: 58/58 across source-specific claims, expiry/cross-Series behavior, exact slot checks, actual private Team Lock, shared access/validation/submission and existing training rewards.
- `artifacts/v4-format-moves-browser.log`: 2/2 actual STABMons and Alphabet Cup acceptance, claim, reload, next-Gym browser move access in slot 1 versus slot 3, and host undo.
- `artifacts/v4-format-stabmons.png` and `artifacts/v4-format-alphabet-cup.png`: reward-card visual review. Changed JavaScript syntax and documentation audit passed.

Initial fixture failures were corrected: the new Team Lock fixture needed real assigned Badge Points, the undo command must omit disallowed fields rather than send undefined choices, and browser move checks must await the lazily loaded teambuilder catalog. A preexisting Arena Trap test used obsolete `roster-instance` scope and old error copy; updated it to the canonical enum and the current required-member error. The restored test still verifies forced inclusion, pending customization and Ranger capacity. No production gameplay workaround or excluded failure was used.

Next: V4-format.4 Monotype and Type Clause, with separate acceptance for feasibility/recheck and hostile response handling.

## V4-format.1b accepted — November 29, 2026

User ruling: slot effects target the Trainer first. Bluntmons commits every rival server-side, opens the existing hostile reward response window and schedules a next-Gym restriction only for remaining recipients. Personal Immunity protects that Trainer’s two slots; Teleport delays only their portion and returns without new responses, scheduling the next Gym from return. Witness Protection precedes Guardian Angel. Multi-Trainer declarations cannot use Smokescreen. No exact Pokémon Substitute is consumed.

Shared browser/server move access denies matching-Type moves in actual Party positions 1–2, including inherited, injected and other Format grants; later slots, other Trainers and nonmatching moves remain unaffected. Retained lifecycle evidence covers award-Gym inactivity, next-Gym expiry and cross-Series scheduling. Normal Format spins remain blocked until the other slices and combined certification pass.

Evidence:

- `artifacts/v4-bluntmons-integration.log`: 21/21 focused source/response, move legality and affected Format/Trainer-response integration checks. Includes authorization, committed all-rival targets, retry, saved undo, personal Immunity, Teleport return, Witness/Guardian ordering and forged snapshot rejection.
- `artifacts/v4-bluntmons-browser.log`: 1/1 real production claim, Live Referee personal Immunity availability/resolution, reload, first-two-slot move denial and HTTP host undo. No new browser errors.
- `artifacts/v4-format-bluntmons.png`: compact shared reward card visually reviewed.
- Browser verification exposed a genuine undo guard omission: the Format guard now honors only exact status IDs provided by the existing authoritative undo decision. Untrusted snapshot writes still cannot remove statuses. Initial Witness test fixture incorrectly advanced the award Gym; corrected to a valid prior-Series protection without weakening its assertions.
- Changed JavaScript syntax and documentation audit passed. Prior .1a, Roster and Token evidence retained; reran only affected Format and Trainer-response contracts. No unresolved checkpoint failures.

## V4-format.2 accepted — November 29, 2026

Canonical Format Gate reread: next-Gym Party Slots 1–2 may each use approved AAA options. Reuses the established Ability pool and generic AAA legality filter, without the separate Apex customization exceptions. Natural Abilities and independently granted traits remain available under their own rules; Ability Seal still overrides additional access. No permanent development is created. Actual Party array positions drive the browser catalog and both server validation paths; a forged slotIndex does not confer access.

Reuses the positive Format reward/status/expiry/undo contract. Reward delivery now includes gateId to distinguish temporary Format AAA from the existing permanent Mastery reward with the same slice ID. Compact claim UI and existing Ability picker are retained; no extra full-state requests or history copies.

Necessary authority correction: unavailable selected Abilities now reject Team Lock instead of producing a warning. This closes out-of-slot and expired-Format bypasses. Two old warning expectations were updated to assert rejection; unrelated item warning behavior is retained.

Evidence:

- `artifacts/v4-format-abilities-integration.log`: 42/43 initially passed across AAA claims, shared access/validation, private Team Lock and HTTP submission. The sole failure was the old Ability-warning expectation; its corrected targeted test passes in `artifacts/v4-format-abilities-validation.log`. All 43 cases now have passing evidence, without rerunning the unchanged 42.
- `artifacts/v4-format-abilities-neighbors.log`: 16/16 affected positive Format and Mastery checks; preserves same-name source separation.
- `artifacts/v4-format-abilities-browser.log`: 1/1 production accept/claim, persistence/reload, real browser Ability catalog slot availability and host undo; no new browser errors.
- `artifacts/v4-format-almost-any-ability.png`: shared reward card visually reviewed. Changed JavaScript syntax and documentation audit passed.

No unresolved checkpoint failures. Prior evidence preserved. Normal Format generation remains disabled pending the remaining slices and combined certification.

## V4-format.3 accepted — November 29, 2026

Format Inheritance reuses the temporary Format status and shared move/Ability access rather than the permanent Mastery acquisition (which consumes a donor). During the covered Gym, each of the first two actual Party slots may choose a different current Active Roster donor, or retain its own identity. Donors remain unchanged and can be benched. Choices remain private draft data, persist through reload, and are revalidated at Team Lock; self, duplicate, unowned, released, missing and out-of-slot donors reject. The submitted set preserves its exact donor reference alongside frozen moves and Ability. No donor sacrifice or permanent development is created.

Donor movepool/Ability access replaces native identity, preserving independently legal grants and restrictions. Active added donor traits use existing access/lifetime handling; expired temporary traits do not become permanent. Actual slot indices, next-Gym/cross-Series duration, browser/server parity and source-specific Mastery separation remain enforced. UI uses a collapsible four-column donor picker with selected state and disabled donors already used by another slot.

Evidence:

- `artifacts/v4-format-inheritance-integration.log`: 60/60 affected Format, Mastery, team validation, actual private Team Lock and HTTP submission checks.
- `artifacts/v4-format-inheritance-status-regression.log`: 22/22 affected Format and Bluntmons checks after normalizing new status defaults.
- `artifacts/v4-format-inheritance-legacy.log`: 19/19 focused legacy-default and hostile-response checks; strengthened exact legacy undo assertion also passes in `artifacts/v4-format-inheritance-legacy-undo.log`.
- `artifacts/v4-format-inheritance-browser.log`: 1/1 production claim/reload/undo, then a covered-Gym editor fixture using the real donor button, private draft persistence/reload and donor preservation; no new browser errors. `artifacts/v4-format-inheritance-picker.png` reviewed visually.
- Changed JavaScript syntax and documentation audit passed.

Browser verification found a production mismatch: normalizing Format statuses added isCurse/phase defaults and caused legitimate editor saves to fail. New awards now include those defaults; exact comparisons canonicalize only those harmless defaults for older Format awards, retaining gameplay-field protection and saved-decision undo limits. Browser setup failures were fixed in fixtures (quoted selector, linked account, retained seeded roster, lazy catalogue loading), without bypassing production guards. All checkpoint failures resolved; earlier evidence preserved. Normal Format spins remain disabled pending remaining slices and combined certification.

## V4-format.4 — constraint groundwork; acceptance pending

Shared browser/server validation now checks Monotype’s actual first three slots for a common Type and Type Clause’s entire submitted Party for repeated Types (both Types count). It uses selected battle species, applies only to the targeted Trainer in the next Gym, and supports Gym 9 carryover. These consumers do not enable reward activation, source eligibility or recovery.

User ruled: Type Clause uses the same feasibility fallback, and impossibility replaces the entire reward. No gameplay question remains from the prior checkpoint.

Evidence: `artifacts/v4-format-team-constraints.log` 13/13 focused constraints and shared validation checks. Changed JavaScript syntax and docs audit passed. No production acceptance claimed. Next: apply rulings, implement authoritative feasibility/recovery and hostile routing, then verify production paths. Prior accepted evidence retained.

### Feasibility/replacement planning checkpoint

`format-team-feasibility.js` searches current owned legal forms and Badge assignments for a full legal team, using existing evolution/form and final team validation. It rejects unavoidable Type overlaps and insufficient legal roster size, and does not mutate game state. Pending Arena Trap customization or exhausted search budget returns blocked, never false ineligibility.

`format-replacement-plan.js` verifies the original completed reward and its grant-owned status IDs. An impossible current recipient produces a whole-source cancellation plan, including other recipients and source-owned delayed portions; unrelated effects and original ledger history remain untouched. It retains all ten placement-weighted candidate outcomes. This is deliberately read-only preparation, not a persisted replacement or production completion.

Evidence: `artifacts/v4-format-feasibility.log` 10/10 constraint/search/replacement-planning cases; changed JS syntax and docs audit passed. Earlier 13 constraint/shared-validation checks retained.

Remaining dependency: ordinary VR source qualification requires the original post-Battle window. The replacement must instead have an authoritative Team Building source, durable result/claim/response handling, UI and undo. Its full eligible pool can include the unfinished Late Registration/Open Roster/Free Agent slices. Do not prune them or enable these negative rewards without a finishable fallback. Next implementation work is the replacement transaction and source context, with later-slice resolution explicitly dependent on V4-format.5–7. V4-format.4 is not accepted; reward routing and browser certification remain outstanding.

### Whole-reward replacement transaction — November 30, 2026

The internal `format-replacement-commands.js` transaction now creates one serializable server-owned replacement obligation, cancels only the original reward's active restrictions and delayed portions, and preserves the original Victory Road ledger. It retains all ten placement-weighted candidates. Cancelled return activities are resolved through the shared lifecycle. A new required replacement choice takes their Live Referee focus and blocks Team Lock. No replacement outcome is drawn yet.

Recipient/host authorization, version checks, Team Building timing and locked-team rejection precede mutation. Request receipts prevent repeated mutation; undo followed by a fresh recheck creates separate lineage. Host undo restores only the source-owned rows and pointer, rejects later dependent changes, and preserves unrelated activity and history. Rollback snapshots do not alias live rows; unrelated rows are not cloned.

Evidence: `artifacts/v4-format-replacement-commands.log` — 8/8 focused checks, including JSON persistence/reload, retry, cross-Series context, authorization, delayed activity closure, safe undo and repeated recheck lineage. Two initial fixture failures used invalid placeholder timestamps; corrected to real server timestamps, with an explicit invalid-timestamp rejection check. The HTTP boundary is now connected at `/format-replacements`: its isolated-server test passes in `artifacts/v4-format-replacement-server.log`, proving durable save/reload, exact-once version changes, member isolation, compact updates, private rollback omission, retries and host undo. HTTP verification exposed activity sorting during save; undo now compares exact affected rows by ID without depending on array order. The added focused check verifies Team Lock and ordinary Token resolution cannot skip the pending replacement. No completed reward or browser acceptance is claimed; the replacement spin, claim and player controls remain unfinished. Earlier constraint and feasibility evidence remains valid.

Next: wire the distinct Team Building replacement source to durable result/response/claim handling and player UI, with source undo dependency guards; integrate later Format outcomes before enabling the full fallback. V4-format.4 remains in progress. V4-format.5–7 are dependencies, not removed candidates.


### Replacement spin/Reroll adapter — November 30, 2026

`post-roll-format-replacement.js` supplies a separate Team Building source to the existing post-roll window engine. It verifies original reward lineage, recipient, placement, covered Gym, required choice and canonical weights. The saved result is independent of the original post-Battle roll. Current feasibility excludes impossible Monotype/Type Clause outcomes; blocked feasibility stops the draw. All other original weighted outcomes, including unfinished structural Formats, remain present. Saved results survive serialization and repeated Rerolls without rewriting the original reward.

The shared Referee Reroll path now recognizes this source, checks ownership/Token availability before payment, and reuses normal response priority, Immunity, replay and exact source undo. Source-specific capture restores the replacement record alongside its window; later replacement changes block unsafe undo. No new HTTP spin command or player controls are enabled yet: claim/response handoff and V4-format.5–7 consumers must make the full fallback finishable first. V4-format.4 remains unaccepted.

Evidence: `artifacts/v4-format-replacement-spin.log` — 7/7 focused source, saved-result, repeated Reroll, real Referee resolution/Immunity, whole-use Token/Payday refund and dependency checks. `artifacts/v4-format-reroll-neighbors.log` — 27/28 shared Route/Rebrand/VR cases passed initially; the remaining expectation incorrectly treated Promotion as unfinished. It now checks still-unfinished Classy; `artifacts/v4-format-reroll-eligibility.log` passes that corrected case. Thus all 28 have valid passing evidence. No production workaround or excluded failure. Prior transaction/HTTP/constraint evidence retained; browser acceptance still pending.


### Replacement command boundary — November 30, 2026

`format-replacement-spin-commands.js` now authenticates recipient-only draws/Rerolls and recipient-or-host confirmation of saved results. Strict bodies reject client outcomes; version-bound receipts prevent duplicate draws, payments or confirmations. Confirmation freezes the exact saved slice, closes its Reroll window and retains the required collection event. It grants nothing independently. This service is deliberately not exposed by HTTP until collection and every possible result can finish.

Evidence: `artifacts/v4-format-replacement-spin-commands.log` — 3/3 command scenarios covering authorization, saved reload, exact-once retries, stale/forged inputs, host confirmation, actual Reroll resolution and closed-window rejection. `artifacts/v4-format-confirmation-integration.log` — 15/15 affected source/window/transaction checks after adding accepted-result reads. Prior HTTP and neighboring Reroll evidence retained. Syntax and documentation checks pass.

Resolved by the user November 30: the replacement covers the same Gym. The current fetched Notion page does not specify this fallback duration (and its older Type Clause text remains superseded by the explicit user fallback ruling). Collection/UI and structural Format result consumers remain unfinished; V4-format.4 is not accepted.


### Same-Gym collection and Live Referee UI — November 30, 2026

Implemented collection for the four existing positive consumers: STABMons, Alphabet Cup, Almost Any Ability and Inheritance. A server-accepted result grants an exact source-owned Format status for the covered current Gym, closes its required choice, preserves the original reward history, and uses request receipts for exact-once collection. The shared browser/server access provider recognizes the explicit replacement Gym without changing ordinary next-Gym awards. Host correction restores the accepted result and required choice, rejecting later status changes or Team Lock.

Live Referee uses the existing floating/resizable screen with a compact result name, recipient, current-Gym duration and persistent Collect control. Host undo is available on the collected-result screen. Required choices are excluded from generic auto-resolution and display Choice/Pending rather than response priority. Delivery uses compact authoritative updates; rollback data remains private.

Evidence: `artifacts/v4-format-collection-integration.log` — 27/27 collection, affected ordinary Format access and HTTP-boundary checks; `artifacts/v4-format-collection.log` — 6/6 strengthened collection checks after binding the accepted post-roll window. `artifacts/v4-format-collection-browser.log` — production collection, reload and host undo through real UI, with no new browser errors. `artifacts/v4-format-collection.png` reviewed; confirmation stays visible. Browser checks found and fixed generic auto-resolution and screen-routing omissions, rather than suppressing their failures. Changed JavaScript syntax and docs audit pass. Prior evidence retained.

Acceptance remains pending for the complete requested flow. Hostile replacement collection (Bluntmons, Monotype and Type Clause) still needs its response handoff; Late Registration/Open Roster/Free Agent need their structural consumers. Public draw/Reroll/confirmation routing remains disabled so a user cannot roll an unfinished result. The pool is unchanged; unsupported outcomes reject collection without granting or closing the obligation. This is partial production verification, not V4-format.4 acceptance.

Structural rulings now settled: all eight Late Registration Pokémon must fit the Badge budget; multiple Open Roster Trainers choose privately after ordinary previews and reveal together. These do not imply the structural consumers are implemented. Remaining bounded order: hostile collection/response handoff; V4-format.5–7 consumers; complete spin/collection/UI certification and activation.


### Hostile replacement responses — November 30, 2026

Bluntmons, Monotype and Type Clause replacement collection now hands off to the existing hostile reward response lifecycle through a distinct private replacement source. It preserves the original completed Victory Road ledger and applies source-owned statuses for the covered current Gym. Personal Immunity exempts only its Trainer; Teleport delays only that portion, returns without a fresh response window, and gives it fresh returned-Gym coverage. Witness Protection precedes Guardian Angel. Shared Referee resolution undo restores the private source record and affected protections/statuses. UI response eligibility includes both constraint Formats; group Smokescreen remains illegal, while single-Trainer roots are recognized. Hostile outcomes use Referee history correction, not the positive Collect undo button.

Evidence: artifacts/v4-format-hostile-integration.log — 48/48 focused hostile replacement, collection, transaction, ordinary Bluntmons and shared hostile response checks. artifacts/v4-format-hostile-browser.log — production Collect, personal Immunity, automatic resolution, reload and HTTP host undo pass with no new browser errors. The initial browser undo failures exposed incomplete fixture grant arrays, missing finalized results and a completed reward with an unfinished stage. Fixtures now model those production records; no server guard was bypassed or weakened. Earlier accepted evidence is retained.

V4-format.4 remains pending. Structural consumers (Late Registration, Open Roster, Free Agent), full replacement spin controls and ordinary constraint reward activation are not enabled. The renewed impossibility fallback for a constraint replacement/returned portion still needs integration. Two structural ordering rulings are pending: whether Open Roster sees Late Registration's eight-Pokémon preview or final six, and whether an Open Roster recipient can subsequently use Free Agent after the joint reveal. These answers control the shared reveal sequence; do not invent an order or claim structural acceptance.
