> **Authority: IMPLEMENTATION STATUS / ACCEPTANCE CHECKPOINT**
> This records evidence and remaining work; it does not create gameplay rules.

# B2 — Trainer restrictions, costs and forced decisions

B5 dependency closure — 2026-11-18: Arena Trap, Foresight and Revenge legal-use/cost integration is accepted; Purge and Parting Shot cannot be forced by ordinary Control Taunt because of their phase-exclusive timing. [B5.7 integration](TOKEN_B5_STATUS.md) records the corrected audit and production evidence. B6 and future-system obligations remain assigned to their owners.

2026-11-15: **B2 accepted for current migrated sources. B2.1/B2.2/B2.4/B2.5 accepted; B2.3 staged acceptance and B7 obligations retained.** B1 evidence is retained in [TOKEN_B1_STATUS.md](TOKEN_B1_STATUS.md). No B3 work started. All five original B2 acceptance rows remain required.

## Tracked acceptance checkpoints

The remaining work is split into B2.1–B2.5 at the user's request. Preserve completed implementation and passing evidence; this is a scope split, not a restart or reduction of acceptance requirements. Stop after the assigned checkpoint and record its acceptance separately. B2 is accepted only when all five checkpoints pass. No checkpoint is accepted merely because its planning document or contract exists.

| Checkpoint | Focus | Completion criteria | Targeted verification | Status |
| --- | --- | --- | --- | --- |
| B2.1 | Finish Embargo's transactions and remaining consumer gates | Server-authorized voluntary transaction lifecycle and protected resource writes prevent bypasses even without a transaction record; either participant's Embargo blocks offer/accept/complete. Preserve declines, system payments, forced transfers, prior effects and ownership. Finish the finite inventory of current Token activation entry points and close actual missing gates. | Command legality/resource/authorization cases; API wrong-seat, stale version, retry and snapshot bypass cases; production offer/accept/reload flow; relevant undo and expiry. Reuse existing Embargo/Route evidence unless changed. | Accepted; authoritative transactions and resource guards implemented and verified below. |
| B2.2 | Implement Payday's authoritative cost and payment handling | Server-owned current-Gym status; charge every opposing active Payday once per activation under Steven's November 10 ruling, stacking each use; apply payments atomically with legal activation. Enforce affordability and Safeguard; preserve required response, refund/undo and expiry semantics without inventing rules. | Focused affected-target/cost tables; insufficient funds and protected-player cases; auth, retries, persistence and undo; one production activation/payment/reload flow. Escalate affected declaration/response tests when the shared cost hook changes. | Accepted; Payday A/B/C evidence below |
| B2.3 | Implement Taunt's forced-choice and recovery flow | Only select an exact owned Token with a legal use at the actual timing. Persist decision ownership for the targeted Trainer's normal choices, revalidate resources/legality, and resume the interrupted situation safely. Resolve protection and response handling; no double consumption or dead-end recovery. | Legal/illegal selection tables; wrong-seat, changed inventory, stale choice, interrupted reload and retry tests; one production handoff/resolution flow; relevant undo. | Staged accepted for current authoritative sources; later-source obligations below. |
| B2.4 | Complete Cold Wave's current activation boundaries and Rebrand's bounded Class acquisition contract | Gate every currently implemented Class/Perk activation boundary while retaining ownership, charges and resolved gains. Implement Rebrand targeting, eligible wheel, legal rerolls and authoritative replacement through a shared Class-change boundary, including fresh identity/lifetime and frozen-state resume. Per Steven’s revised scope, Class acquisition rewards/choices and general Class-loss cleanup belong to the separate Class milestone; explicit nonblocking placeholders are permitted. Do not implement further Class-specific adapters in B2.4. | Boundary inventory plus focused suppression/resumption tests; wheel exclusions, reroll costs/auth and shared Class-change handoff; persisted choice/recovery/undo and a production Rebrand flow. Reuse Cold Wave's existing production evidence where valid. | Accepted under Steven’s revised Token-only scope; Cold Wave evidence retained, Rebrand production and response/undo verification passed. Class-system obligations deferred explicitly. |
| B2.5 | Final B2 integration and acceptance | Reconcile all five Token rows and B1 response dependencies against the original B2 criteria. Close known defects and required old-save handling; verify logging, exact resources, persistence, recovery and undo. No unresolved Token transaction bypass; Class acquisition placeholders are explicit obligations of the separate Class milestone. | Assemble retained evidence first; run only missing cross-checkpoint interactions and affected milestone profiles. Syntax/docs/contract checks on the final candidate. Repeat successful checks only when subsequent changes invalidate them. | Accepted for current scope; final evidence and explicit later-source obligations below. |

Each acceptance report records implemented behavior, exact checks run, retained evidence, unresolved issues and an explicit accepted/not-accepted decision. A larger architectural dependency is documented with scope and risk rather than absorbed into an unbounded checkpoint. Newly introduced consumers must meet the same gates in their owning checkpoint; B2.5 checks the completed B2 integration.

Current checkpoint: **B2.5 accepted; B2 closed for current migrated sources**. B2.1/B2.2 and staged B2.3 evidence are retained. Cold Wave current legacy-write boundaries are closed. Rebrand now runs through production Referee and the shared Class-change placeholder boundary. Earlier staging notes below are historical; current milestone evidence follows.

### Production Rebrand and B2.5 review — 2026-11-15

Rebrand is now an authoritative root: confirmation eligibility, response resolution, persistent wheel handoff, owner-only RNG/reroll/lock commands, Class replacement, receipt privacy, dedicated-write freeze and legacy-save guards. Production Referee UI supports roll/reroll/keep and reload; Payday reroll confirmation uses the existing fee prompt. Taunt recognizes Rebrand and preserves forced-owner control. Immunity negates without a wheel; Smokescreen redirects to a legal rival; Teleport revalidates and opens the wheel on return. Class abilities/rewards remain the separate Class milestone, not implemented by Rebrand.

Focused evidence: full HTTP declaration → confirmation → passes → root resolution → roll → lock → reload; premature parent undo rejects, then lock/roll/parent reversals succeed. Authenticated browser uses production controls through roll, exact Reroll consumption, lock and reload. Desktop screenshot reviewed; reused themed buttons, emphasized result and hid wheel scrollbar chrome. Cold Wave prior evidence retained. First-save crash fixed by tolerating a null previous snapshot in Class replacement cleanup.

Milestone checks: 172/172 command tests; 80/80 transport tests; all six B2 browser cases passed. Contract audit passes for 49 Tokens. Full Referee browser profile initially passed 31/32: Taunt's test requested /api/games//state before its reloaded game ID initialized. Shared reload fixture now waits for the correct game ID; full rerun passed **32/32**. B2.4 is accepted under the revised Token-only scope; B2.5 remains open for the sandbox issues below. Test-only HTTP insertion into the wrong loop was corrected; no production guard was relaxed.

**B2.5 resolved issues:** sandbox suite **26/26 passes**. TSB-019/021 now assert the existing server-authority contract: migrated effects cannot be bulk-committed from client snapshots, rejection/retry leave authoritative state and commit receipts unchanged, and the sandbox remains reviewable/discardable. Existing successful eligible-commit coverage remains in the suite. No runtime authority exemption was added. **Correction to the earlier diagnosis:** TSB-027's marker was not retired; the fixture declared Purge outside Sabotage. It now enters Sabotage, asserts a resolved marker, and retains post-payout release, candidate idempotence and exact-discard coverage. All three failures are resolved, not skipped.

**Final acceptance:** Embargo gates, Payday activation costs/exact refunds, current-source Taunt choices/recovery, Cold Wave boundaries and Rebrand replacement/response/UI/undo are accepted under the revised scope. Retained milestone evidence: 172 command, 80 transport, 32 Referee browser passes; this closure changes only sandbox tests and acceptance docs, so those production results remain valid without reruns. Final sandbox: 26 passes. Syntax, documentation and 49-Token contract audits pass.

**Remaining obligations, not hidden B2 prerequisites:** B3–B6 must connect their future Control sources to Taunt and shared cost/authority boundaries; B7 reconciles global certification. Class on-obtain rewards, general Class lifecycle/loss behavior and prototype adapters belong to the separate Class milestone. Legacy Class Change is a distinct self-only guided definition, not an alias for Rebrand and not confirmed among the 49 current-source Tokens; retain its compatibility review for B7/Class work rather than invent retirement or a migration. Existing protected-Class snapshot guards still apply. The sandbox can preview/discard migrated effects, but cannot commit those client-produced mutations into a live game; use authoritative commands for live effects. No sandbox-to-command replay migration is claimed.

Stop at B2 acceptance. B3 has not started.

### Revised Class-system boundary — 2026-11-13

Steven explicitly separated Class implementation from Token migration. This supersedes earlier requirements below that made full on-obtain support a B2.4 blocker. Rebrand now delegates replacement to class-change.js. Default completion records acquisition/loss-cleanup as not implemented for the Class milestone, without granting rewards, queuing retroactive rewards, or freezing play. Previous Class state is retained in the change record for later reconciliation. Existing adapters are preserved in class-acquisition-prototype.js and exercised only via an internal test injection, not the default Rebrand path.

Verification: 19/19 focused Rebrand tests pass after extraction, including four new default-path cases (Mystic, Painter, Winstrate Family, Veteran): owner authorization, fresh identity/Age, Cold Wave cleanup, nonblocking completion, serialized retry and reversal. Reran the adapter file because extraction changed its execution boundary. Production routing/UI remains unconnected; B2.4 is not yet accepted. Next: wire the Token flow with the shared placeholder boundary, not more Class adapters.

### Rebrand backend checkpoint — 2026-11-13

The adapter inventory below is preserved Class-milestone prototype evidence, not a requirement for Rebrand completion.

**Implemented in staging, not production-enabled; B2.4 remains unaccepted.** rebrand-acquisition.js now owns the 38-Class eligible pool, server RNG, actor-owned wheel/reroll decisions, target-owned acquisition choices, exact Reroll consumption and Payday payments, persistent continuation, fresh Class instance/Age 0, Cold Wave replacement cleanup, command replay receipts and dependency-aware reversal. This module is not yet connected to the production Referee/API; its pending-activity marker alone does not prove every server command respects the freeze.

Completed on-obtain adapters: fixed Firebreather/Electrician/Ninja TMs and Birdkeeper Boots; Mystic's Psychic TM choice and two Shrine Uses; Blackbelt Fighting TM and Ruin Maniac Rock TM choice paths; Guitarist's Sound/Normal/Electric TM selection with Class-instance-scoped Sound classification; Parasol Lady's weather TMs and exact $2,000-per-already-owned-TM compensation with ledger; Rich Kid's two Premium Selection charges; Ace Trainer's two Badge Points. Automatic Class grants are not extra Payday activations.

Veteran's optional Battle Box rebuild is implemented in class-acquisition-legacy.js: exact unique owned Legacy records, current 8+3-per-Series capacity, no fabricated Pokémon, committed-record checks, stable development, optional decline, serialization/retry and reversal. Detailed source Veteran!A17:F60 clarified that Veteran also grants a new Best Friend Pokémon from Great Ball tier or below; that acquisition/protection/Class-loss cleanup remains a required pending adapter. Rebuild completion does not silently complete Best Friend.

Verification: **10/10 test-referee-rebrand-acquisition tests** pass; changed-JS syntax passes. This includes fixed reward and owner-choice flows, ownership/lock exclusions, unauthorized decisions, insufficient funds, exact-once fees/rewards, preserved refund tombstones through successive undo, and Veteran roster integrity. Source-specific tests sometimes seed a trusted wheel result to isolate the acquisition adapter; this is not production browser evidence. No unchanged broad suite was rerun for these isolated staging modules. Existing accepted evidence is retained.

Remaining Token-scope work (revised by Steven):
1. Referee root/responses, API/undo routing, private delivery, save/freeze guards and player UI.
2. Taunt integration and effect-specific production verification; final B2.4 acceptance then B2.5 integration.
Class acquisition adapters, lifetime advancement/expiry, Class-lock lifecycle and general Class-loss cleanup are assigned to the separate Class milestone. Preserve existing adapters; do not expand them here.

Family Archive ruling resolved by Steven: transfer up to three available eligible inactive Legacy into the Battle Box, filling empty slots before swapping existing Box members out; then choose up to three eligible Box Pokémon for the active roster, including preexisting members. Shortfalls expire without replacement rewards. The staged adapter now enforces both ordered owner-controlled steps, capacity and committed-record checks. Five focused Family Archive tests pass (full/partial/empty pools, swaps, authorization, serialization, retry, development preservation and successive undo). The prior 10 adapter tests remain retained evidence; they were not rerun for this addition. Production integration remains pending. Reuse docs/TRAINER_CLASS_ACQUISITION_NOTION_SNAPSHOT.md rather than repeating the Class survey.

### B2.4 active checkpoint — 2026-11-12

**Not accepted.** This checkpoint still requires actual Rebrand acquisition, wheel/rerolls, on-obtain completion, freeze/resume, Taunt integration, lifecycle/undo and production verification. Source review alone is not implementation.

Class-replacement ruling implementation: Cold Wave records the current Class name/instance identity. A different instance is not suppressed. Accepted legacy Class changes expire the old Class suppression server-side and return the status patch to the browser; reacquiring the former Class cannot revive it. Legacy statuses without an instance binding also expire on the first accepted replacement. Shared snapshots cannot forge Class-instance identity. Future authoritative Rebrand acquisition must call expireColdWaveOnClassChange as part of replacement before on-obtain execution; this hook does not by itself implement Rebrand.

Verification after this change: **4/4 focused Cold Wave tests**, **B2.4-COLD-WAVE-HTTP passed** including accepted replacement, delivered-state reload and return-to-old-Class persistence; **146/146 command** and **78/78 transport** profiles passed. The HTTP test initially attempted to resubmit private disk state and was corrected to use the delivered state like the browser; no Route guard was weakened. Perk suppression and stored/permanent gains remain intact.

B2.5 readiness review: blocked by the original B2.4 Rebrand implementation requirements, not by a rules question. Do not certify B2.4 through a B2.5 status change. Next implementation is the authoritative Rebrand acquisition flow and its required hooks; existing B2.1–B2.3 evidence is retained.

Completed current-boundary work:
- Added cold-wave-guard.js to the existing transaction/activity and shared-state guard entry points. Suppressed Class/Perk activations and nested responses reject server-side; stripping source metadata from an existing suppressed activity does not bypass the check. The legacy status-only endpoint and direct response endpoint also check suppression. Suppressed Class charge state cannot be changed by a snapshot.
- No currently executable dedicated Class ability command exists (the app's Class ability catalog is empty). Generic Class/Perk UI activation already checks suppression; the matching server bypasses are now closed. This does not claim full arbitrary-state authority or implement Class abilities.
- Current passive consumers Clearance Hunter, Quest Log and House Player already use perk-runtime effectiveSources/has. Suppression retains source ownership and applied prior gains; authoritative visit checks cover suppression and existing undo. Earned Perk acquisition remains allowed. Future Class activation and on-obtain commands must check suppression themselves.
- Passing evidence: **146/146 Referee command tests**, **78/78 transport tests** (including B2.4-COLD-WAVE-HTTP), **14/14 Cold Wave / first-pass Perk / Perk command tests**. HTTP cases assert rejected activation, response, status update and charge snapshot leave the persisted file unchanged. UI files unchanged; prior Cold Wave browser evidence retained.

Source review (do not repeat on continuation): current Notion 7.2 revision November 8, Chapter 9 revision October 21, and all 38 native Class child pages captured in [Class acquisition source snapshot](docs/TRAINER_CLASS_ACQUISITION_NOTION_SNAPSHOT.md). Chapter 9 owns uniqueness, full nine-counted-Gym lifetime, Age 0 on acquisition, acquisition-before-on-obtain and controller-owned legal Rerolls. The old client wheel has fewer Classes and no authoritative acquisition/on-obtain transaction; moving its random roll alone cannot satisfy Rebrand.

Finite required on-obtain inventory identified: permanent TM/Item grants (Firebreather, Electrician, Ninja, Mystic, Birdkeeper, Blackbelt, Parasol Lady, Guitarist, Ruin Maniac); initial resources (Mystic, Rich Kid, Rocket Grunt, Ace Trainer); choices/roster or Legacy setup (Ace Trainer, Rich Kid, Veteran, Winstrate Family); Painter toolkit, Class-only Smeargle and loss lock. Other abilities remain outside the general Class migration scope, except Class-dependent loss cleanup required by an actual replacement. Detailed sheet rules must be consulted where native pages abbreviate a required acquisition effect.

Painter exact acquisition details were read from the linked V2 compendium, Painter!A17:H42: 1 Restrict, 1 Haze, 3 Move Deleters, 1 Extra Ban, 1 Clear Smog, 1 Arena Trap, 1 Dream Ball, 1 Beast Ball (no Infestation); Class-only Smeargle; cannot lose/change/reroll/replace Painter through End of the next Gym. Losing Painter removes Class-only Smeargle and Painter-dependent Sketch states, while toolkit inventory remains. This specific Class lock must be respected by Rebrand.

**Resolved ruling — Steven:** Class suppression belongs to the current Class instance, not the Trainer indefinitely. Switching Classes ends that suppression. The newly obtained Class is active immediately, including on-obtain effects; reacquiring the previous Class does not revive its former suppression. Do not defer or skip the new Class's acquisition rewards. Perk suppression is unchanged by this Class-specific ruling.

**Acceptance reconciliation:** The user requested closing B2.4 after settling this ruling. Inspection still finds no authoritative Rebrand acquisition module/command or production Rebrand verification. B2.4 therefore remains unverified under its original acceptance criteria; this is an implementation gap, not an unresolved user decision. No completion evidence has been invented or requirements silently waived.

Next action: implement the bounded authoritative acquisition transaction and its required hooks, then connect Rebrand root/wheel and Taunt. Keep all 38 eligible Classes in the pool subject to real uniqueness/lock rules; do not remove Classes just because a hook is unimplemented. Do not enable a partially resolving Rebrand or start B2.5. Syntax passed for all five changed JS files; documentation audit passed (82 files, 16 authority banners).

### B2.3 staged acceptance — 2026-11-12

**Accepted for current authoritative sources using the B1 staged model, as requested by Steven.** No current-scope failure remains. This does not certify all later-source integrations or mark Taunt globally verifiedComplete. B2.4 had not started at this acceptance checkpoint. B3 does not wait for its own integrations to exist before it may begin; B7 retains the global certification gate.

Rules unchanged: Taunt resolves first; only Control-timing activation Tokens can be selected, never responses. The exact Token must have a legal use under its normal timing, and its owner retains all normal choices. A missing server adapter is an implementation limitation, never a gameplay ineligibility rule.

#### Current-source audit and owning batches

Audit sources: the effective Token contract (including overrides), production authoritative picker in app.js, provisional confirmation in server.js, referee-resolution-command.js supported roots, inventory-commands.js, and Route action/reroll/encounter command dispatchers. Historical verifiedComplete labels on client resolvers do not prove current server authority.

| Source family | Audit finding / obligation | Owner |
| --- | --- | --- |
| Restrict, Extra Ban, Unban, Substitute, Safeguard, Incinerate, Move Deleter, Rare Candy, Common Candy, Rage Candy Bar | Existing authoritative roots; legal-use witness, exact-owner handoff and normal declaration/resolution adapter included. Existing effect resolution evidence retained. | B2.3 closed; B1 root evidence retained |
| Taunt, Payday, Embargo, Cold Wave | All four current B2 roots use the same adapter; nested Taunt circular witnesses reject without mutating state. Cold Wave's further Class/Perk boundaries remain B2.4 work. | B2.3 closed |
| Ditto | Existing direct authoritative command integrated; owner chooses output, atomic payment/consumption, retry, reload and undo/reopen verified. | B2.3 closed; B6 retains wider Ditto certification |
| Rebrand; legacy Class Change | Rebrand is an authoritative root with Taunt legal-use and owner handoff integration, production wheel/reload and undo evidence. Class Change remains a distinct self-only compatibility definition, absent from the reviewed 49-Token catalog; do not alias it to Rebrand or presume retirement. | Rebrand closed B2.4/B2.5; Class Change compatibility B7/Class milestone |
| Clear Smog, Steal, Wicked Blow; Surging Strikes | Legacy roster resolvers are not authoritative Referee roots. Add forced-use integration with each migrated source; Surging Strikes requires its source implementation as well. | B3 |
| Toxic Orb, Haze, Silencing, Iron Ball, Knock Off, Flame Orb, Imprison, Devolve; Inverse Candy | Legacy Curse/set resolvers or missing source contract; bind exact targeting/modes to authoritative source commands and owner choices. | B4 |
| Arena Trap, Foresight, Parting Shot, Revenge, Purge | Battle-source integration and source-specific timing/private delivery remain owned here. Evaluate Taunt eligibility against each canonical timing at integration; Purge never gains a response window. Purge currently uses only its sabotage boundary, not an ordinary Control window. | B5 |
| Extra Encounter, Reroll, Repel, Quick Ball, Honey, Beast/Dream/Master Ball; Infestation | Existing direct Route consumers use source-specific encounter/result timing and are not ordinary Control activations in the effective contract. No additional B2 ordinary-Control adapter is required. Recheck timing and add a forced-use adapter only for a canonically Control-eligible source when B6 closes its source contract, including Infestation. | B6 |
| Lingering Aroma | Retired by current source; kept only as history, not deferred as an eligible source. | No Taunt integration |
| All future source rows | Each owner closes Taunt legality, choice routing, consumption/payment, persistence/retry and undo interactions with its source. Reconcile this table in B2.5 and B7; no unsupported-as-ineligible shortcut. | B7 global certification |

#### Recovery and dependency-aware undo contract

- Receipt-backed serialized handoffs resume normally, including name-only legacy inventory records and absent optional attempt/owner metadata. Exact resource and decision ownership remain checked.
- An unconfirmed handoff without matching server parent/declaration/resolution evidence cannot activate a Token. Only the host may release that unverified requirement, with a persisted reason and no resource changes or invented refunds. Release retries are idempotent. Valid handoffs with legal uses cannot be released even by a host; genuinely unavailable uses retain the verified owner-release path.
- Already-confirmed receipt-free legacy chains retain B1's fail-closed, preserve-save-for-reviewed-recovery policy. They are not reinterpreted as unconfirmed declarations or automatically refunded. No inference of old spending from client flags. Preserve a backup for reviewed recovery; no general save repair/import rewrite is introduced here.
- Before child confirmation, host parent undo removes the forced declaration from both persisted activity mirrors, restores the parent Token/payment exactly once, and preserves the selected owner's Token. Ordinary draft edits do not prevent this reversal.
- After a child has confirmed, independent parent refund is blocked by its dependency history. Undo the child to reverse its activation and reopen its mandatory choice. The parent remains spent; full cross-activation chain rollback is not offered. This is the existing conservative administrative undo boundary, not a change to Taunt gameplay. The rejection now explains that boundary rather than promising an impossible sequence of undos. Refunded consumption/payment tombstones remain intact. B7 retains the broader cross-system undo review, not a prerequisite for this checkpoint.

#### Verification and retained evidence

Final changed-source runs: **146/146 Referee command tests**, **77/77 transport tests**, **1/1 REF-B2-TAUNT production browser test**. The transport profile includes six focused Taunt scenarios: Rare Candy, Ditto, unavailable-use release, unverified legacy handoff recovery, parent whole-use undo and compatible legacy resume. They verify owner/wrong-seat behavior, repeat requests, persisted resources, exact-once Payday/refunds, child undo/reconfirmation, parent dependency rejection with unchanged state, and host-only legacy release. The command audit witnesses legal choices for every one of the 14 current roots plus Ditto without mutating state.

Retained: earlier 14/14 direct inventory/undo tests (those implementations unchanged this turn), all accepted B1/B2.1/B2.2 evidence not invalidated, Taunt protection/response/circular-chain tests included in the final command profile. Production encoding bug fixed previously remains covered. No unrelated failure was omitted or waived. Final syntax checks passed for all five changed JS files; documentation audit passed (81 files, 16 authority banners). No unchanged catalog audit was rerun.

Stop here. Next checkpoint is B2.4 only when assigned. Original full gameplay semantics and B7 global certification obligations remain intact.

## B2.2 execution checkpoints — Payday A, B and C

Steven split the remaining work on November 10. Preserve the payment foundation and all still-valid evidence below. Original B2.2 acceptance is unchanged: all three checkpoints must close. Each actual activation has one confirmation payment identity; declaration drafts, response resolution, delayed returns and retries are not additional activations. Each corresponding undo refunds that activation at most once. A newly declared response is its own activation.

| Checkpoint | Bounded responsibility and completion criteria | Verification | Status |
| --- | --- | --- | --- |
| Payday A | Canonical ordinary self-owned root contract, exact-source stacking statuses, server resolution, Gym-end lifecycle and response compatibility. Backend staging must not enable incomplete payment consumers. | Exact owner/auth, source identity/retry, persistence, save guard, undo, expiry, Immunity and Teleport return; retain shared response/payment evidence. | Accepted; production activation verified in C. |
| Payday B | Current direct Token consumers only: Ditto, Route Token rerolls, Extra Encounter, Repel, encounter Balls, Master Ball, Quick Ball and Honey; atomic fees and correct individual/grouped undo. | Focused consumer commands; affordability, retry, reload and exact-once individual/group refunds. | Accepted; direct payments and individual/grouped refunds verified. |
| Payday C | Currently executable Class/Perk activation boundaries integrate payment or fail safely while Payday applies. Production fee UI, activation enablement and final B2.2 acceptance. No general Class migration. | Supported/unsupported boundary cases; production Payday activation/payment/reload flow and required response edges; final affected integration checks, reusing A/B evidence. | Accepted; production path and bounded Class/Perk guards verified. |

### Payday B/C acceptance — 2026-11-10

**Accepted without reducing original B2.2 requirements.** Payday is now available through the authoritative production picker. Each distinct active Payday stacks; only confirmation of a new activation charges. Passes, resolution, delayed returns and retries do not create another fee. Host declaration/whole-use undo refunds that activation once; ordinary negation/redirection/delay does not refund it.

Payday B: existing Ditto, Token reroll, Extra Encounter, Repel, Beast/Dream Ball, Master Ball, Quick Ball and Honey commands commit their fee before returning success. Existing command authorization, exact inventory, version checks and retries remain authoritative. Private payment IDs attach to the new undo decision and any extended Route-start group. Reverse payments newest-first; shared receipt tombstones prevent an individual Ball reversal followed by grouped undo from refunding twice. Insufficient funds reject the entire command without saving its consumption or outcome. A missing safe undo record fails closed.

Payday C boundary: current Perk command actions are award-earned/manual/claim/decline, not ability activations; automatic acquisition and passive benefits remain exempt. No general Class ability command was introduced. During active Payday, generic activity/state/status/response writes cannot introduce legacy Token/Class/Perk effects; Class assignment/state changes and new legacy Class/Perk effect logs also fail closed. Existing Perk ownership guard remains in force. Authoritative current consumers integrate fees; unsupported ability activations remain unavailable instead of free. Future activated abilities must adopt the cost contract in their owning migration. This is not a claim that every generic legacy snapshot field elsewhere in the app is server-authoritative.

Production UI uses one concise fee confirmation showing total and recipient names before chargeable server requests; it does not display internal IDs. Canceling sends no activation request. Server recomputes costs and affordability; the preview cannot authorize a client-supplied amount. No general Battle/Class UI redesign.

Verification:

- Direct-consumer/payment/undo integration: **77/77 passed** across inventory, Route action, Route encounter, Route reroll, undo and Payday suites. Twelve new paid-consumer cases cover all listed consumers, affordability, persisted retry, dependent-spending rejection and individual/grouped refunds. Master Ball whole-Action reversal is tested through the actual action-group command.
- Added exemption checks: **2/2 passed** for automatic duplicate rerolls and earned Perk claim; unknown Perk activation commands reject.
- Final affected Referee command profile: **137/137 passed**. Transport profile: **71/71 passed**, including production Payday declaration and stacked confirmation/payment/undo HTTP paths.
- Added Class/Perk boundary HTTP cases: **8/8 passed**, covering state, activity, response and status writes with unchanged saved bytes. Included in the final transport count.
- Focused production browser: **1/1 passed**, Payday picker, fee recipient/amount confirmation, exact charge, authoritative resolution, normal save/reload and console checks. Seeded opposing Payday proves that activating Payday itself pays another owner's fee.
- Retain A's effect-specific lifecycle/response/Teleport-return checks and earlier payment identity/whole-chain refund evidence. No all-system broad audit was run.
- Final syntax check: **21 changed JavaScript files passed**. Updated matrix/contract audit passed (49 current Tokens, 48 reconciled definitions); documentation audit passed (81 Markdown files, 16 authority banners). No price was invented for Payday: the contract audit accepts a canonical definition with an unspecified reviewed price without requiring an obsolete shop entry.
- The final browser case also cancels the fee prompt first, verifies the Token and balance remain intact, then confirms successfully. No runtime game saves were used as fixtures or overwritten.

Failures resolved during this checkpoint: Repel fixture lacked five residents; Master Ball grouped test initially called the wrong undo level; a null initial game state exposed a real guard bug, now covered; a local editing error temporarily broke app syntax, repaired before the passing browser run. No test or runtime error was silently excluded. No remaining B2.2 failure is known. Retained unrelated later-batch requirements remain assigned to B2.5/B3–B7.

Stop here; **B2.3 has not begun**.

### Historical Payday A evidence

Payday A evidence: `scripts/test-referee-payday.js` covers canonical self-owned metadata and release gate, persisted exact-owner resolution/retry/save protection/undo, independent stacking and same-source deduplication, ambiguous/mismatched owner rejection, Immunity, Gym-end expiry and Teleport next-Gym return with original consumption. Combined with affected lifecycle, Safeguard, Trainer-restriction, Teleport and canonical-catalog suites: **38/38 passed**. The later strengthened Payday Teleport-return case passed independently. Initial failures were test setup errors (response priority and an unresolved root blocking expiry), corrected without weakening the assertions or production guards. Payment and HTTP evidence below remains retained, not rerun.

The canonical definition is deliberately blocked in ordinary gameplay until B/C close. Its resolver can handle server-confirmed records, but this checkpoint does not claim an enabled production picker or effect-specific browser acceptance. Those remain explicit C release requirements. The matrix audit permits a blocked canonical definition with no reviewed price to remain absent from the legacy shop; it does not invent a price or advertise Payday as purchasable. Contract audit passes: 49 current Tokens, 48 reconciled definitions. No broader migration audit or B2.3 work was begun.

Changed-JS syntax passed for ten files. Documentation audit passed (81 Markdown files, 16 authority banners). The command profile discovers the new Referee test automatically; it was also added explicitly to broad coverage. No payment or HTTP suite was repeated without a relevant change.

## Historical B2.2 payment/declaration checkpoint — 2026-11-10

Rule authority: [Steven's November 10 Payday rulings](RULEBOOK.md#payday-rulings--2026-11-10). Latest ruling replaces both negative-target-only eligibility and the once-per-Trainer cap. Every other active Payday charges $1,000 per activation, including multiple uses by one owner; Safeguard exempts the payer. No charge for automatic awards, passes or resolution. The earlier source summary below is historical and superseded for Payday.

Implemented: `payday-costs.js` derives beneficiaries and stacking from server state, checks the full amount before mutation, records paired ledger entries and private retry receipts, and supports dependency-checked reversal. Root confirmation and Referee response confirmation now commit the fee with consumption. Private payment receipts are withheld from HTTP delivery. Generic snapshot saves cannot change paid participants' balances or payment ledger; Payday statuses join the existing Referee status guard. Resolution-only undo retains declaration costs; response-declaration and whole-use/whole-chain undo refund the corresponding fees and retain retry tombstones. Payday itself is still unavailable: this is payment integration, not effect completion.

Verified evidence (staged; no claim of a single clean combined run):

- `scripts/test-payday-costs.js`: 6 passing cases covering stacked beneficiaries, self-exclusion, affordability/invalid identities, conservation, Safeguard, expiry, serialized retries, reversal and command-local references.
- `scripts/test-payday-responses.js`: 4 initial passing cases; added whole-chain refund case passed separately. Covers consumption/payment atomicity, persisted retry, host reversal, no fee on pass/resolution, snapshot protection and root-plus-response refunds.
- `[B2.2-PAYDAY-HTTP]` in `scripts/test-provisional-declaration-server.js`: actual claim/confirmation, authorization rejection, exact stacked payment, disk persistence/retry, private receipt delivery, resolution, whole-use undo and undo retry passed. Uses seeded Payday statuses; does not certify Payday Token activation or browser UI.
- Affected regression command ran the two Payday files plus `test-referee-response-resolution`, `test-undo-commands`, `test-transaction-commands`, `test-referee-legacy-authority` and the full provisional HTTP file: **100/101 passed**. The one failure was an obsolete blanket-Payday-rejection fixture. Replaced it with an exact unaffordable Payday status and retained a separate unsupported-hook case; that changed test then passed. No unrelated failures were suppressed. The additional whole-chain case also passed afterward.
- Added the two Payday files to existing command and broad coverage profiles. Retain accepted B1/B2.1 evidence except where these shared cost/undo/guard changes require the affected checks above.
- Changed-JS syntax passed for 12 files; documentation audit passed (81 Markdown files, 16 authority banners). No catalog/contract change was made, so no unchanged contract audit was repeated.

Remaining finite work before B2.2 acceptance:

1. Payday's canonical root definition, exact-owner stacking statuses, lifecycle, response compatibility and production activation/reload path. Keep it unavailable until consumer coverage is ready.
2. Direct Token consumers: Ditto, Route Token rerolls, Extra Encounter, Repel, encounter Balls, Master Ball, Quick Ball and Honey. Couple fees to their existing authoritative consumption and undo. Route Ball declarations also extend grouped Route-start undo; both individual and grouped reversals must refund each payment once. Do not attach a generic refund blindly to both decisions.
3. Map currently executable Class/Perk effect declarations and either integrate the cost or explicitly fail closed while Payday applies; automatic acquisition/awards remain exempt. No full Class migration belongs in this checkpoint.
4. Compact fee display before confirmation, current catalog/matrix text, and the remaining required activation/consumer/browser integration evidence. Reuse verified payment/HTTP evidence above rather than rerunning unchanged checks.

**B2.2 not accepted.** No production-complete or `verifiedComplete` claim; no B2.3 work started.

## Source and finite scope

Live Notion 7.2 Control Tokens fetched this cycle, last edited 2026-11-08T14:27:52.740Z: [source](https://www.notion.so/3ceee8471dea8139a715e3f06236d345). Protection source fetched for Payday: [7.3](https://www.notion.so/3ceee8471dea817d87fde556c4be4729). Payday is a current-Gym root imposing a $1,000 additional cost paid to its beneficiary by another player using an effect negatively affecting them. Safeguard's specific exceptions still apply. Rebrand is controlled by its user, excludes current/other-owned Classes, permits legal Reroll Tokens and completes on-obtain effects before resuming.

| Token | Current owner and verified work | Remaining acceptance |
| --- | --- | --- |
| Embargo | Server declaration, Referee resolution, save guard and lifecycle; production picker through reload; status undo; existing all-Token gates and Safeguard rules | B2.1 accepted for current production consumers and voluntary transactions; retain its evidence for B2.5 integration. System payments and forced transfers remain legal. |
| Cold Wave | Same server path; exact Trainer plus class/perks choice; suppression retains ownership/prior gains; production reload and status undo | Audit each implemented Class activation boundary. Missing authoritative Class lifecycle is a dependency, not proof of complete suppression. |
| Payday | Current rule verified; not enabled by this change | Canonical definition and status; classify affected Trainers at every supported negative-effect declaration; additional cost/affordability/Safeguard atomically with consumption, retries and undo; production flow. |
| Taunt | Current rule verified; not enabled by this change | Enumerate legally usable owned Tokens at the actual timing; persist target-controlled choice and exact source; auth/recovery/resume; reject impossible choices without consumption; production flow. |
| Rebrand | Current rule verified; legacy client wheel identified | Server-owned eligible wheel, actor-owned rerolls, fresh Class lifetime and on-obtain hooks, persisted freeze/resume and recovery; production flow. |

## Concrete architectural gaps — do not silently widen scope

- Closed in B2.1: voluntary trades now use a narrow server command and protected resource writes. The earlier snapshot-only architecture is retained below as historical evidence, not an open transaction blocker. System payments and forced transfers continue through their own server commands.
- `createTrainerClassWheelSession`, `completeTrainerClassWheelSpin` and `setTrainerClass` are client-owned. The setter assigns a Class and logs; it is not an authoritative fresh-lifetime/on-obtain transaction. No Class acquisition command hook was found in the command/runtime modules. Rebrand must not be certified by merely moving the random roll to the server. Determine the bounded Class acquisition contract before enabling it; the entire Class ability migration is outside B2.
- Payday and Taunt are unfinished implementation, not rules ambiguities. No new ruling from the user is currently needed.

## This checkpoint's changes

- Embargo/Cold Wave enter the server-owned allowlists, protected legacy status/inventory paths and Gym-end cleanup. Missing/duplicate/inconsistent Trainer targets fail before root mutation.
- Confirmed declarations now persist their target Trainer in the payload as well as the activity. Trainer-target Smokescreen updates both, retaining Cold Wave's selected system. Its roll remains server-owned; the landed Trainer is the corresponding target, with no invented Pokemon selection.
- Fixed Embargo's stale response activation metadata which prevented the real picker from opening its ordinary declaration. No theme/layout change.
- Added `test-referee-trainer-restrictions.js`; command profile discovers it automatically, and the broad coverage runner now includes it explicitly. No test framework rewrite.

## Verification evidence

- Referee commands: **101/101**, 13 files, after the runtime changes. Four additional Immunity/Teleport cases subsequently passed in focused runs. Two initial Immunity test failures assumed a negated root needed another resolution; fixed the fixture expectation to assert the already-terminal negation, with no runtime relaxation.
- Transport: **55/55**, four files, after fixing the missing confirmation payload target. Includes two new real HTTP claim/confirm/pass/resolve/persist/retry flows.
- Referee browser: **28/28**, including both new production picker/confirmation/resolution/reload paths. Earlier focused Embargo failure exposed the stale activation metadata and was fixed before this profile run.
- Pure rules + initial family commands: **11/11** (Cold Wave rules, Embargo gates/trades/Safeguard, first four new command cases). Client trade tests do not certify a server transaction boundary.
- New command cases prove identity, wrong resolver, stale version, mutation-free rejection, duplicate retry, protected snapshot, undo, expiry, server Smokescreen redirection, Immunity and Teleport scheduling. Existing B1 nested response and delayed-return evidence is reused; no claim of new per-root delayed-return end-to-end coverage.
- No known unresolved test failure from these executed profiles. Broader old Token tests were not run or silently declared green. Runtime data was not changed by fixtures; tests use temporary servers/saves.

## Continue without reconstructing B1

Next bounded work is B2.2 Payday, after explicit assignment. B2.1's transaction/consumer row is accepted; Taunt and Rebrand remain assigned to their later checkpoints. Keep the five rows above open until their production paths and critical negatives meet the original [migration acceptance checklist](TOKEN_MIGRATION_PLAN.md). Run focused changed cases first; reuse the 101-command/55-transport/28-browser evidence unless runtime changes invalidate it. B2 ends only when all five rows and their required response edges close, not when declarations merely become available.

Runtime fingerprint (same filename/hash algorithm as B1): `b79fcd43753327d7b8c06b24a1d11486f81dec3c7e892d145b40f7eaeeb82551`. Final syntax checks passed for all 13 changed JS files; contract audit passed (49 current/47 legacy), docs audit passed (81 Markdown/16 authority banners).


## Historical continuation — Embargo transaction write guard (superseded by B2.1)

The interrupted patch had created only the guard module. It is now connected to state PUT and generic activity create/response/status writes. New or changed voluntary transaction terms involving either currently Embargoed participant reject before persistence; unchanged history and an unchanged offer's decline remain allowed. Legacy resource aliases and participant relabeling are checked against prior copies. The guard uses the saved Embargo state, not caller-supplied expiry. Malformed collections reject safely.

This is **defense in depth, not transaction migration acceptance**. It does not infer a trade from arbitrary balance/ownership mutations with no transaction record; closing that path still needs the narrow authoritative transaction command and protected resource boundary described above. Forced-transfer/system-payment commands are unchanged. No whole-game authority claim is made.

Entry-point audit confirmed existing Embargo gates in server declaration validation, Referee responses, Ditto inventory commands, Route encounter commands, Route Token rerolls and Route Action Token variants (Extra Encounter, Master Ball, Repel, Beast/Dream Balls). Their subordinate Ball/Repel helpers are reached through the guarded Route Action command. Existing local trade/activation checks remain useful UI guards, not authority evidence.

Verification: 5 focused guard cases passed; 4 new HTTP cases reject forged trades through all four write surfaces and assert the save file remains byte-identical. Affected transport profile **59/59** passed, and the two B2 production browser save/reload flows passed. Prior command and broader browser evidence is retained; no unchanged gameplay resolver suite was rerun. Both command and broad coverage profiles now include the guard tests. B2 remains in progress; no row is newly accepted by this safeguard alone.


## B2.1 acceptance — 2026-11-10

**Accepted. Stop before B2.2.** No reduction to the original B2 criteria; Payday, Taunt and Class/Rebrand work remains assigned to later checkpoints.

- Authoritative /transaction commands now own offers, recipient acceptance and decline. Seat checks apply before retries; expected versions, exact ownership and affordability revalidate before mutation. One acceptance moves the original Pokemon/Item/TM/Token records and money atomically, preserves development and Token runtime state, cleans current private draft references, writes both money-ledger entries and logs, and supports host-only undo. Lost acknowledgements reuse request identities; successful retries cannot reapply transfers.
- Production trade controls route to those commands. Connected unlinked rooms must sign in/establish ownership; they no longer fall back to local trade mutations. Offline/scenario helpers remain separate. Services/notes remain promises, not executable compensating effects or an automatic two-way barter engine.
- Generic state/activity writes cannot invent or alter trade terms. Embargoed balances, exact inventory and roster ownership are protected even when no transaction record is sent. Completed server-trade resources and ledger stay protected too. Direct host snapshot edits to these fields are intentionally rejected; legitimate system changes and host undo use server commands. The initial import boundary remains the existing documented host/bootstrap policy, not a new global authority certification.
- Either participant's Embargo blocks offer and acceptance, including an offer made before Embargo. Declining remains allowed. System purchases/payments, free duplicate rerolls and forced Swap Meet transfers remain legal. Existing exact-player current-Gym Embargo records use current rules even if their old payload lacks the modern flags; expiry remains server-owned. Existing effects and ownership are not deleted.
- Consumer inventory closed for current production paths: ordinary declarations; all supported Referee responses; Ditto; Route Extra Encounter, Master Ball, Repel, Beast/Dream Ball, Quick Ball, Honey and Token rerolls. Subordinate Ball/Repel helpers are reached through guarded Route commands. Graveyard destruction/costs, rewards, purchases and resolution of an already-declared effect are not new Token activations. New consumers added by later batches must use the same gate; B2.5 checks those integrations.

Legacy handling: exact-ID pending offers in the current Gym are revalidated at acceptance; stale or text-only offers can be declined and reoffered with exact identities. Ambiguous/missing participants or disconnected legacy event-only records are preserved and fail closed for reviewed save repair, not auto-adopted or deleted. Receipt-free legacy Token chains retain B1's recovery policy. Runtime saves in data/ were not edited by this work.

Verification evidence:

- Referee commands: **118/118** across 15 files (includes new transaction and guard suites).
- Transport: **61/61**, including real account/seat authorization, retry/persistence, concealed private receipts, host undo and record-free resource-bypass rejection.
- Browser: **28 existing Referee/B2 cases passed** in the combined run. New authenticated trade flow passed its gameplay/reload/undo checks but hit a sandbox network denial loading the external Master Ball badge image. Its exact decorative asset is now fulfilled by the test fixture; the focused trade case then passed with all console checks intact. This does not verify external image availability. No gameplay failure was excluded and the other 28 cases were not redundantly rerun.
- Affected undo/temporary-action/Shop/Embargo integration: **41/41**. After correcting the legacy payload gate, the affected Embargo, transaction, Route and Ditto suites passed **60/60**; this covers the changed branch and retains the unaffected integration evidence.
- Current-source Embargo/Safeguard and B1 response/expiry evidence retained. No unrelated failing gameplay test remains from this checkpoint's executed scopes. Broader historical Token suites remain B2.5/B7 work, not claimed green.

Test fixture corrections were limited to real account setup (anonymous fixtures do not exercise authenticated commands), independent login cookies (a second login must not revoke the first fixture's session), and the single deterministic decorative image. Production authorization was not relaxed.

### Rebrand command transport checkpoint — 2026-11-13

POST /api/games/:id/rebrand now routes authenticated wheel commands to the staged runtime. The endpoint requires an existing server-origin session; Rebrand root activation is still disabled. rebrand-save-guard.js rejects forged/deleted acquisition and Class-change records, changed wheel/consumption/pending progress, generic changes to acquired Class identity/state, and Trainer/timing changes during a pending wheel. Referee activity guards recognize private-origin child IDs. JSON delivery excludes rebrandOrigins, rebrandReceipts and rebrandUndo.

Verification: B2.4-REBRAND-HTTP passes for signed-out/wrong-seat rejection, persisted roll/lock, exact retry, delivery and snapshot forgery rejection. The fixture starts at a server-created session, not a real declaration; this is not full Token E2E. An initial fixture check was corrected to capture disk state after GET normalization and to use an impossible forged Class instead of a possible random result. Because server routing and shared Referee authority changed, command (165/165) and transport (79/79) profiles were run and passed.

Remaining: root confirmation/responses and Taunt handoff, complete mutation freeze boundaries, production UI, authenticated undo and parent dependencies. Explicitly verify undo after server sync/GET normalization: staged whole-state checkpoints currently predate transport normalization, so helper-only undo evidence is insufficient. No Class adapter work is required. B2.4 remains open; B2.5 not started.

### Rebrand undo checkpoint — 2026-11-13

Wheel decisions now register with the existing undo command system: host-authorized reversal, player requests, version checks and replay receipts. Comparison normalizes activity mirrors/default collections but retains gameplay/resource dependencies. Undo review history survives successive reversals; reversed Payday receipt tombstones remain. New focused paid-reroll test verifies wrong-seat rejection, changed-balance dependency rejection, exact refund/Token restoration and idempotent retry. Extended staged-session HTTP test verifies signed-out rejection, lock undo after GET/reload, repeated undo request and successive roll undo. The fixture now initializes Routes before creating the wheel; actual intervening Route initialization correctly remains a dependency, not ignored normalization. Root activation, complete freeze/response/Taunt integration and UI remain pending. B2.4 not accepted.

### Pending-wheel write freeze — 2026-11-14

A central HTTP write gate now freezes gameplay while a private-origin Rebrand wheel is unfinished. Rebrand commands and authenticated recovery/seat/chat paths remain available; unrelated undo decisions are blocked until the wheel finishes or is reversed. This closes dedicated-command bypasses beyond generic snapshot protection. The existing staged-session HTTP case checks 11 write paths (Shop, inventory, temporary actions, Perks, snapshots, activity creation/status, destination commits, Series transition, team submission, ruleset application) reject without changing persisted data. Roll/lock, reload, host undo and retries still pass. Read paths are unchanged; games must initialize normal Route state before wheel decisions, and an actual later initialization remains an undo dependency.

Verification after shared routing/undo changes: 166/166 command and 79/79 transport tests passed; changed JavaScript syntax checks passed. Earlier undo checkpoint evidence is retained. Root activation/response resolution, Taunt source integration, player UI and full declaration-to-completion E2E remain next. Do not treat the staged-session transport tests as root acceptance. No Class adapter work added.

### Rebrand confirmation eligibility — 2026-11-15

Confirmation now calls the same targetReason boundary as the wheel opener: exact unique rival identity, existing Class locks/legacy Painter history and at least one eligible replacement. Invalid targets are rejected before confirmation consumption/payment, preventing a later wheel dead end. Focused legality test covers legal rival, self, active/expired lock, legacy Painter, duplicate Trainer identity and exhausted pool. Shared declaration legality changed, so command (167/167) and transport (79/79) profiles were rerun and passed; changed-JS syntax passed. Root resolution/handoff is still not enabled; this checkpoint closes its confirmation prerequisite only. Next remains root/response handoff plus UI and Taunt integration, with production E2E required.
