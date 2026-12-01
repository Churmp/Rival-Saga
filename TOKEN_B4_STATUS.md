> **Authority: IMPLEMENTATION STATUS / ACCEPTANCE CHECKPOINT**
> This records implementation and evidence; it does not create gameplay rules.

# B4 — Timed Curses and set constraints

Current: **B4 closed; B4.1–B4.9 accepted for current implemented sources.** Stop before B5. Preserve earlier passing evidence; B7 global certification remains open.

## Bounded checkpoints

| Checkpoint | Deliverable and completion criteria | Focused verification |
| --- | --- | --- |
| B4.1 Toxic Orb | Authoritative species-wide forced item, per-copy protections, two-Gym phase-anchored expiry, production selection and server routing. | Command protection/undo/expiry; response, Taunt and Payday integration; authorization/retry/reload HTTP and effect-specific player flow. |
| B4.2 Iron Ball / Flame Orb | Accepted: authoritative Iron Ball/Flame Orb, no stacking or replacement, legal activation and target filtering. | Each effect's item enforcement, protections, lifecycle and production flow; focused conflict cases. |
| B4.3 Imprison | Server-enforced neutral Nature and no EV/IV investment, with restoration on expiry. | Effective set validation, persistence/undo and player flow. |
| B4.4 Silencing | Authoritative two-move constraint with owner-controlled private repair and recovery. | Wrong-seat/private delivery, interrupted choice, legal submitted set and player flow. |
| B4.5 Haze | Up to two different species; temporary buff suppression preserving Badge reductions. | Scope/protection/suppression/expiry, persistence and player flow. |
| B4.6 Knock Off | Exact Item/TM removal and inventory/set linkage; preserve Master Ball protection. | Resource identity, atomic removal, dependent undo, server reload and player flow. |
| B4.7 Devolve | Direct-stage temporary change with required set repair and restoration. | Identity, legality, expiry, owner repair, undo and player flow. |
| B4.8 Inverse Candy | Implement current rule and integrate currently executable level-change sources. | Relevant level producers, lifecycle, retry/undo and player flow; assign unmigrated producers explicitly. |
| B4.9 Integration / acceptance | Close original B4 checklist across all nine effects; reconcile legacy saves and later-source obligations. | Relevant shared authority/response/lifecycle/set/undo regression, contract/profile/docs checks; reuse valid per-effect evidence. |

Every checkpoint retains authorization, exact resource accounting, persistence/reload, retries, logging and undo requirements where applicable. Shared foundation evidence can be reused; each effect requires its own end-to-end evidence. Unsupported future source integrations belong to their owning batch and B7 certification, not speculative expansion here.

## B4.9 final acceptance — 2026-11-16

**B4 closed for current implemented sources. B4.1–B4.9 accepted. Stop before B5.** All nine owned effects have authoritative activation/resolution, applicable response/protection handling, persistence/retry/undo and effect-specific production evidence. B7 remains the global cross-system certification gate; this closure does not certify unmigrated Classes, Perks, Events, Modifiers or B5/B6 effects.

### Closure checklist

- Toxic Orb / Iron Ball / Flame Orb: species-wide item enforcement; per-copy protections; one active item Curse per species; legal picker/redirect filters; frozen sets, expiry and undo.
- Imprison: effective neutral Nature/no EVs/no IVs; preserve configuration, private frozen sets and restoration semantics.
- Silencing: private owner move choice/recovery, legal repair, scoped persistence and dependency-aware undo.
- Haze: up to two species, suppress positive buffs while preserving Badge reductions and negative level penalties; scoped owner repair and lifecycle.
- Knock Off: exact Pokémon/resource, blind Item/TM guesses, misses consume, no private picker disclosure, final-TM repair and exact undo.
- Devolve: safe direct parent, stable identities, temporary form enforcement, scoped owner repair and exact restoration.
- Inverse Candy: temporary projection of existing/new level modifiers across current producers; authoritative frozen levels and expiry, no reward rewrites.
- Legacy compatibility: recognized old statuses expire through accepted lifecycle paths. Missing/ambiguous exact targets remain fail-closed. Newly verified conflicting legacy item statuses block submission without deleting effects or choosing a winner; duplicate same-item statuses also block. Protected copies are evaluated independently. Corrupt pre-existing locked snapshots require administrative save recovery rather than automatic invention of history; B7 retains general old-save cutover tooling.

### Final verification and preserved evidence

- Shared Referee commands **371/371**, 39 files, passed on final integration.
- Full B4 production browser **28/28** passed with console checks: all nine effects, applicable Sabotage/response/repair flows, refresh and undo. BROWSER-018 was migrated into **REF-B4-KNOCK-TM**, preserving final TM loss, persisted revision, unchanged private move until owner repair, exact resource restoration and revision removal on server undo. Removed its superseded forced-local-resolution/equipped-choice implementation; no test was skipped to hide a failure.
- Team validation, team commands, private draft/team/repair delivery, Battle preparation, undo and Series cleanup **70/70** passed, including the new malformed-legacy item-Curse check.
- Legacy foundation/standard-Curse/privacy selection: **53/57 initially passed**; all four stale expectations corrected, then **4/4** targeted rerun passed. TCF-001 now matches the established species Ban contract; TCF-030 references the current shared reroll planner; SCL-001 includes Inverse Candy; SCL-008 checks the existing stale-confirmed-target fizzle/no-refund behavior. SCL-009 and private draft HTTP reload now use empty unrelated Perk state, preserving all persistence/privacy assertions.
- Retained B4.8 transport **120/120** (unchanged transport/commands), per-producer and expiry evidence, and earlier B1–B3/checkpoint evidence. Did not rerun unchanged transport or unrelated broad suites merely for a new checkpoint.
- All nine runtime verification records checked; aggregate coverage contains all B4 command files. Added omitted shared team-validation/server-team/private-draft suites to the existing aggregate profile (55 file paths checked); no runner rewrite. JavaScript syntax **7/7 files** and matrix/contract audit passed. Docs audit recorded at close.

### Explicit remaining ownership — not B4 blockers

**B7 legacy controller test maintenance: nine previously recorded failures remain, not rerun or counted as passing.** test-token-controller-integration.js TCI-001,003,004,005,005B,008,009,011 import obsolete Perk ownership/offers in initial legacy save fixtures. TCI-006 expects Clear Smog to erase temporary Rage development, contrary to the accepted user ruling. These cover B1/B3/B5 mechanics; reconcile fixtures/expectations at B7 while preserving assertions for unrelated state. No production bypass or weaker import policy was added to make them pass. This list supersedes the historical 14-failure backlog below: the other five have been closed, along with the obsolete Knock Off browser flow.

Later Class/Perk/Event/Modifier effects must integrate the shared level, species-protection, private-repair and lifecycle contracts in their owning batches. B5 owns battle-bound/private-information hooks; B6 owns outstanding encounter/inventory sources; B7 owns global cutover/legacy certification and cross-batch combinations. No new work in those batches was started.

## B4.8 Inverse Candy acceptance — 2026-11-16

**Accepted for current implemented sources. Stop before B4.9.** Live Notion 7.6 Candy Tokens (source edited 2026-10-05) supplies price/duration; Steven's explicit ruling reverses **all existing and new level modifiers temporarily**. Added the missing executable catalog/contract entry and authoritative species-wide Curse, reusing standard per-instance protection and two-Gym phase-anchored lifecycle. Underlying grants, base level, Badge requirements and non-level rewards remain unchanged.

Shared calculation: team-build-validation.js projects the sign reversal once after existing Haze suppression, with structured/string duplicate handling. Both browser and server consume this calculation; additional active Inverse statuses do not multiply the sign flip. referee-curse-sets.js updates current frozen sets at resolution. referee-lifecycle.js refreshes affected frozen levels after relevant Inverse/Haze/Rage expiry and timed-grant cleanup, using conflict-safe idempotent merge. Historical teams are unchanged. Outgoing-Series cleanup uses the established temporary-Curse policy.

Producer closure: Rare/Common Candy and Rage, Frontier training, Legendary Hunt training, Vending rewards, Dragon's Den and scheduled Trial rewards all write the already-consumed levelBonus representation. Legacy Day Care's +3 Levels string uses the same projection. No per-producer reward rewrite or Class migration was needed. Copy/transfer/inheritance retains original development and evaluates it under the current recipient's active Curse. Future Class/Perk/Event/Modifier sources must feed this shared representation; alternate level calculators or mid-battle reward producers require their owning-batch integration and B7 certification.

Verification:
- Inverse-specific suite **17/17**; final combined Inverse/lifecycle run **24/24**. Covers existing/new positive and negative modifiers, duplicate display labels, actual Candy/Rage/Vending/delayed rewards, protections, exact identity, authorization, response chains, Teleport, expiry, simultaneous timed expiry, legacy lifecycle, frozen-set merge, Series cleanup, retries and undo.
- Commands profile **368/368** and transport **120/120** passed. Subsequent narrow expiry cleanup was verified with the final focused run above; other passing evidence retained. Devolve/B1–B3 evidence was not reopened.
- Effect-specific production browser **3/3**: Control selection/reload/undo, Sabotage server-owned level, and Immunity. Browser and server both show level 97 for a +3 modifier while retaining the original +3 grant. Haze neighboring browser **3/3** passed after shared level changes.
- Team/form/player-team/battle-preparation plus Frontier/Vending/Dragon producer suites **77/77**; Series cleanup/preview **8/8**; catalog reconciliation **3/3**. Syntax **18 files**, final lifecycle syntax, matrix/contract checks passed. Documentation audit recorded at close.

No unresolved B4.8 failures. Two early expiry test failures exposed unnecessary validation-context creation for states without locked teams; final lifecycle limits that work to relevant locked teams, and all affected checks pass. Retained unrelated legacy failures remain assigned below to B4.9/B7, without exclusion or reclassification. B4.9 has not started.

## B4.7 acceptance — 2026-11-16

**Accepted for current implemented sources. Stop before B4.8 Inverse Candy.** Reused the existing species-wide resolver and temporary overlay contract: one safe direct pre-evolution for one phase-anchored Gym. Server declaration validation rejects missing/duplicate/inactive anchors and unavailable parents before consumption. The authoritative resolver supplies bundled parent data; browser hints cannot choose the result. Exact roster identity and permanent development remain unchanged.

- Production routing and legacy authority protection enabled. Substitute/Curse Immunity protect individual copies; Immunity negates the species effect; Counterspell, Smokescreen and Teleport use existing authoritative response paths. Payday charges and Taunt handoff verified.
- Shared form legality prevents evolving out of an active Devolve. Sabotage opens private affected-set revisions with membership, Badge allocations and unrelated sets frozen. Owner confirmation uses existing authenticated team commands, persists the revised locked set, and blocks stale parent undo. Missing/ambiguous drafts fail atomically with a recovery message; no silent replacement set is invented.
- Server lifecycle expires/restores overlays, including legacy records, with conflict-safe merge and retry. Ending a later overlay cannot resurrect an expired earlier one. Whole-use undo restores the exact Token/state; operation snapshots stay private.

Evidence (reuse rather than rerun):
- Final focused Devolve suite **14/14**: parent/identity, protection, response, delayed return, restoration, owner repair, forbidden evolved form, wrong seat, retry, legacy/conflicting lifecycle merge and undo.
- Commands profile **352/353 initially passed**. The sole failure was the legal-use witness fixture in test-referee-taunt.js (only unevolved targets); added Kadabra and reran that unchanged audit successfully **1/1**. The final Devolve suite adds one restoration case after that profile. No unresolved command failures; unaffected passing cases retained.
- Transport **117/117** (4 files), including Devolve-specific Payday, Taunt and locked-phase timing cases **3/3**.
- Production B4 browser **24/24**, including Devolve Control selection/reload/undo, Sabotage owner repair/reload/dependent-undo rejection, and Immunity. Temporary test backend only; user saves untouched.
- Shared team/form/validation/player-team/battle-preparation suites **43/43**. Syntax **19 files**; matrix/contract checks passed. Docs audit recorded at close.

Retained obligations: B4.9/B7 legacy failures listed below remain assigned there and were not silently excluded or reclassified. Later acquisition/Class/Perk producers still require their owning-batch integration and B7 cross-system certification. B4.8 has not started.

## B4.6 acceptance — 2026-11-16

**Accepted for current implemented sources. Stop before B4.7.** Steven settled both questions: exact Pokémon/resource scope, blind Item or TM guessing, and Token consumption on a miss. No private set-based options are exposed. The trainer-first picker accepts a name independently of the opponent's inventory/set. Server declarations discard client resource IDs; client buildSlot hints never determine a hit.

The authoritative resolver checks the current saved set, using frozen locked sets when present. It derives one exact matching inventory resource, validates unique identity/current ownership, applies Master Ball/Safeguard/Curse Immunity/Substitute protection, and updates only server-owned state. Wrong guesses and protected results disclose no unrelated set values. Item hits clear the locked held Item and linked draft fields. If TM removal eliminates actual access, private move-only revisions open for affected sets of that owner; another TM copy or natural/other source preserves access. Membership, Badges and unrelated set choices stay frozen. Missing/ambiguous private repair provenance fails safely rather than mutating partially. Legacy sets with no linked resource ID use a stable server-side matching-record order; exact links take precedence.

Immunity, Counterspell, Teleport and Smokescreen pass. Redirected guesses retain the guessed resource name; no replacement set options are revealed. Payday charges and refunds once, including missed activations; Taunt can force blind Control-timing use. Sabotage is legal, other locked phases reject new activation. Reload/retry preserve results, and Referee undo restores exact resources and set fields; a later confirmed repair blocks unsafe parent reversal.

Verification:
- Knock Off command suite **16/16 passed**; shared Referee commands **340/340 passed** across 37 files.
- Shared transport **114/114 passed**, including added Knock Off Payday/Taunt/timing cases.
- Full B4 production browser selection **21/21 passed**: Knock Off ordinary hit, locked-set Sabotage hit, miss, Immunity, reload and whole-use undo; picker assertions confirm trainer-first blind input without equipped choices. All 17 retained neighboring flows also passed.
- Adjacent team/draft/private-repair/preview/undo suites **42/42 passed**. Knock Off-specific command cases verify TM final-copy repair, owner confirmation/retry, wrong-seat rejection, natural-source retention and parent dependency rejection.
- Existing SEB-003 foundation baseline **1/1 passed** before migration; it is not counted as current blind-guess acceptance. Aggregate QA now includes the new command suite.
- Final syntax, generated contract/matrix and documentation audits accompany acceptance.

No unresolved B4.6 failure. Development-time fixes corrected the Safeguard operation category and replaced an incompatible TM test fixture with a compatible move; no protection assertion was waived. The old BROWSER-018 test uses forced local resolution and equipped-choice assumptions superseded by the locked blind-guess ruling; its legacy fixture reconciliation remains B4.9/B7 work and it was not rerun as current production proof. The 14 previously recorded unrelated failures remain tracked, not silently excluded. General Class/Perk integration and B7 certification remain separate.

## B4.5 acceptance — 2026-11-16

**Accepted for current implemented sources. Stop before B4.6.** Live Notion 7.4 was rechecked (page 3ceee8471dea811ba983dc051d5a4279, last edited 2026-09-23T21:27:06.318Z). Steven explicitly confirmed that Haze affects every copy of each selected species, overriding the prior exact-instance resolver. One or two different species may be selected. Underlying development remains intact; Badge reductions and negative level penalties stay active. Still-valid buffs return after phase-anchored two-Gym expiry.

Production Referee routing supports canonical/legacy identity, unique Active anchors, per-copy Curse Immunity before Substitute, whole-effect Immunity, Counterspell restoration, Teleport, and Smokescreen for a single selected anchor. Two-anchor Haze is not a single-target Smokescreen opportunity. Payday charges/refunds once; Taunt can force a legal Control-window use. Sabotage is allowed; Team Lock, Team Preview and Rival Battles are rejected.

Current private locked sets lose suppressed level bonuses. If lost buff access or EV capacity makes an affected set illegal, the existing owner-only Sabotage revision workflow opens for that set, freezing team membership, Badge assignments and unrelated sets. Configured development is preserved. Missing or ambiguous active drafts fail safely before committing resolution; recovery uses the existing team/draft workflow, not a new global repair system. Referee undo reverses the status, level and revision changes; later accepted revisions remain dependencies that prevent unsafe parent reversal. Historical sets are not rewritten by expiry. Public resolution/operation records omit private inverse snapshots.

Verification:
- Haze Referee suite **12/12 passed**; shared command profile **324/324 passed** across 36 files.
- Shared transport **111/111 passed**, including Haze Payday, Taunt, timing, persistence, retry and whole-use undo.
- Full B4 browser selection **17/17 passed**, including Haze two-species activation, Sabotage level/set handling, refresh/undo and Immunity. Existing Haze selector test subsequently **1/1 passed**, retaining distinct-species selection assertions after removing unrelated imported Perks and updating the obsolete exactly-two wording expectation.
- Adjacent team/draft/preview/private-repair/validation/undo selection **55/55 passed**, including five Haze foundation cases and an explicit negative-level preservation case. Haze-specific owner revision completion, wrong-seat rejection and retry also pass in the command suite.
- Aggregate coverage includes both Haze files. Final JavaScript syntax, generated matrix/contract and documentation audits accompany acceptance.

No unresolved B4.5 failure. An initial isolated browser authentication setup failure did not recur in the focused rerun or complete B4 selection. The previously recorded 14 unrelated legacy failures remain assigned to B4.9/B7; they were not rerun or waived. Future Class/Perk producers and global certification remain separate obligations.

## B4.4 acceptance — 2026-11-16

**Accepted for current implemented sources. Stop before B4.5.** Silencing uses authoritative species-wide two-move enforcement, exact Active anchors, per-copy Curse Immunity/Substitute, ordinary Control and explicit Sabotage timing, Immunity/Counterspell, Smokescreen and Teleport. Payday/Taunt integration, phase-anchored two-Gym expiry, retries and dependency-aware undo pass. Expiry restores move capacity; it does not reconstruct moves the owner deliberately removed.

Each affected Trainer receives a private server-owned choice. The server validates two distinct saved moves, current ownership, exact identity and locked-set provenance. It updates only that draft and its applicable current locked set. Four-move submitted sets remain invalid until repaired; no silent truncation is committed. Public results/logs and API responses contain no rival choices or private retry fingerprints. Generic saves cannot forge completion. Refresh/reconnect preserves choices; missing records and missing locked-set drafts can be recovered with Restore move choice. Original server roots support causal choice/recovery undo. External save damage or unrelated gameplay still blocks unsafe parent reversal; recovery never fabricates a Token refund.

Verification:
- Focused Silencing **13/13 passed**; shared Referee commands **312/312 passed** across 35 files.
- Transport **108/108 passed**, including Silencing Payday/Taunt/timing and owner-only choice/recovery, retry, generic-save rejection and private delivery.
- B4 browser family **13/13 passed** before the final recovery UI addition. Final full-editor ordinary and Sabotage Silencing flows and the added missing-draft recovery case passed. Retained Immunity and ten neighboring B4 cases remain valid: the final command change is Silencing-only. Ordinary/Sabotage verify choice undo then whole-use undo; damaged-save recovery verifies safe parent rejection.
- Adjacent draft/team/preview/privacy selection **31/32 passed**; separate undo suites **13/13 passed**. The old HTTP privacy fixture fails before its assertions on new-game Perk import; see separate backlog below. Effect-specific privacy and transport pass.
- Aggregate QA includes the new Silencing suite; commands discover it automatically. Final syntax, contract/matrix and documentation checks accompany this checkpoint.

Resolved during verification: private receipt redaction; confirmation saving unrelated editor initialization (now flushes existing edits without creating a generic snapshot); missing-draft recovery UI; and fixture selection of an already-undone decision. The browser harness now applies its existing decorative Master Ball sprite stub during shared startup: nine neighboring cases initially failed only on restricted external image downloads, then all 13 passed without disabling console checks.

Unrelated failure retained for B4.9/B7: test-private-draft-snapshots.js, “HTTP snapshots and activity responses filter drafts; round-trip saves preserve rival secrets,” fails initial seed with “New games cannot import Perk ownership or offers.” Its diagnostic now includes the server error. This is additional to the 13 legacy failures below; none were disabled or waived. General Class/Perk sources and B7 global certification remain open.

## B4.3 acceptance — 2026-11-16

**Accepted for current implemented sources. Stop before B4.4.** Steven confirmed species-wide Imprison, with Foresight remaining an exact-Pokémon reveal exception. Live Notion 7.4 Curses was rechecked (last edited 2026-09-23T21:27:06.318Z); the written penalty remains no EV/IV investment and neutral Nature for two Gyms.

Production routing accepts canonical Imprison inventory and the legacy contract alias. Exact Active anchors, species identity/current ownership, per-copy Curse Immunity before Substitute, whole-effect Immunity, Counterspell restoration/cooldown, Smokescreen species redirection, Teleport return, recognized legacy expiry, retry, private delivery and undo are verified. Imprison can coexist with an item Curse. Ordinary saved stat/item configuration is preserved; effective stats return after expiry. Previously accepted historical team snapshots are not rewritten on expiry.

Closed a current-source gap discovered during integration: migrated Curses were incorrectly routed through an ordinary-Control-only gate during Sabotage. The explicit Curse timing permission now opens only that Sabotage window after the existing blocking checks. Ordinary Control Tokens still receive no locked-Battle exception. `referee-curse-sets.js` applies the new Curse’s item/stat fields to affected current-Gym private locked sets, without touching moves, configured drafts, historical teams or protected copies; the existing private Referee diff captures exact undo. This necessary shared correction also covers the three B4.1/B4.2 item Curses. Silencing/move repair is not enabled.

Verification:
- Imprison command suite **12/12 passed**; final shared Referee command profile **298/298 passed** across 34 files. A subsequent additional forced-item locked-set preservation case passed **1/1** without rerunning unchanged profiles.
- Final transport profile **104/104 passed**, including Imprison Payday exact-once payment/refund, Taunt owner handoff/retry/undo, and all four migrated Curses allowing Sabotage while rejecting Team Lock, Team Preview and Rival Battles.
- Final B4 production browser selection **10/10 passed**: Imprison ordinary activation/refresh/undo, Imprison Sabotage private locked-stat mutation/refresh/exact undo, Imprison Immunity negation, and the seven retained item-Curse/filter flows.
- Adjacent player-team, Battle preparation, private-team and undo suites **28/28 passed**, including the B4.3 private submitted-set test. Existing SCL-006 effective-set override evidence remains **1/1 passed** from the independent pre-routing check.
- Changed JavaScript syntax, contract/matrix freshness and documentation audits passed. The aggregate profile includes `scripts/test-referee-imprison.js`; Referee commands discover it automatically.

No unresolved B4.3 failures. Development-time test construction/assertion errors were corrected before the final runs. The 13 unrelated legacy failures recorded below remain assigned to B4.9/B7 and were not rerun or silently waived. General Class/Perk integration and B7 global certification remain separate.

## B4.2 acceptance — 2026-11-16

**Accepted for current implemented sources. Stop before B4.3.** Iron Ball and Flame Orb use the production Referee path, canonical inventory aliases, exact species anchors, per-copy Curse Immunity/Substitute handling, two-Gym phase-anchored expiry (including recognized legacy statuses), receipt-bound responses, private team-set enforcement and undo. Immunity, Counterspell, Smokescreen and Teleport pass for each effect. Taunt forced use and Payday charging/refunds pass over HTTP. No Class/Perk migration or general activation-indicator redesign was introduced.

Steven’s ruling supersedes B4.1’s unresolved conflict boundary: **one active item-holding Curse per species**, including the same item. Shared `forcedItemCurseTarget` drives the browser picker/availability, server claim, confirmation, Taunt and redirect legality. The resolver independently rejects a conflict. No Token or Payday charge is committed on an illegal claim or stale confirmation. Protected copies cannot bypass the species block; expiry restores eligibility. B4.1 evidence is retained except where this new rule required family verification.

Verification:
- Referee commands: **286/286 passed** across 33 files, including the now-parameterized three-item family suite, all nine conflict pairs, and Smokescreen destination filtering.
- Transport: **98/98 passed** across four files, including per-effect Payday/Taunt cases and three blocked-claim/stale-confirmation cases asserting unchanged server state and no payment.
- Production browser: **7/7 passed**: each item’s activation/selection/server result/refresh/whole-use undo, each item’s Immunity response, and current target/activation filtering. The filter case was rerun after adding duplicate-identity rejection and passed.
- Private submitted sets: **3/3 passed** for all items; server locks carry the forced item while ordinary saved item configuration remains intact, retries remain idempotent and moves remain private.
- Changed JavaScript syntax, contract/matrix freshness and documentation audit passed. Existing coverage profiles retain the family suite through `scripts/test-referee-toxic-orb.js`; it is parameterized rather than copied into redundant files.

### Separate legacy regression failures — retained, not waived

Broader legacy suites were also executed because the shared controller/contract changed. **13 failures remain outside B4.2; assign reconciliation to B4.9/B7 test maintenance.** No failing test was disabled or its assertion weakened to claim acceptance:
- `test-control-token-foundation.js`: TCF-001 expects Extra Ban roster-instance scope instead of its existing species contract; TCF-030 searches for the superseded final-evolution reroll implementation text.
- `test-token-controller-integration.js`: TCI-001, 003, 004, 005, 005B, 008, 009 and 011 fail at initial fixture save because current authority rejects imported Perk ownership/offers. TCI-006 expects Clear Smog to remove temporary Rage development, contrary to the accepted ruling.
- `test-standard-curse-tokens.js`: SCL-008 expects an old stale-target refund path where the current exact-target guard blocks resolution; this guard already covered Toxic Orb in B4.1. SCL-009’s Imprison reload fixture hits the same Perk-import rejection.

Those legacy files produced 50/61 and 13/15 passing cases respectively (the second total includes `test-live-referee-token-regressions.js`). Their failures do not exercise the new forced-item conflict rule. Current production/transport evidence above covers the migrated item family; global certification is still open. Existing malformed/conflicting legacy statuses are not silently deleted or reprioritized by this checkpoint.

## B4.1 evidence and remaining work — 2026-11-16

Rules inspected: live Notion **7.4 Curses**, page `3ceee8471dea811ba983dc051d5a4279`, last edited 2026-09-23T21:27:06.318Z. Steven explicitly confirmed Toxic Orb, Iron Ball and Flame Orb affect **every copy of the selected species**. See RULEBOOK.md.

**B4.1 accepted.** Production client/server routing is enabled. Canonical inventory ID `toxic-orb` and legacy contract ID `toxic-curse` are reconciled without accepting mismatched Token identities. Server resolution validates the exact Active anchor, applies the species-wide forced item, checks Curse Immunity before each copy's Substitute, and preserves inventory and unrelated development. Smokescreen changes the species together with the anchor. Immunity negates the whole Curse; Counterspell restores the exact Token on cooldown while retaining its pending negation; Teleport preserves the declaration and consumption through return. Snatch does not apply to this hostile Curse.

Server-created private submitted sets enforce Toxic Orb while leaving the saved ordinary item choice intact. Authoritative expiry includes recognized legacy Toxic Orb statuses; unknown or ambiguous pending anchors remain fail-closed, not silently retargeted. Existing legacy-authority guards now include canonical Toxic Orb inventory and Curse statuses.

Verification on 2026-11-16:
- Focused Toxic Orb plus affected response/Smokescreen/Teleport/legacy-authority/lifecycle/Taunt/team/undo suites: **117/117 passed**. Includes ten Toxic Orb cases; no staged allowlist injection remains.
- Shared transport profile: **91/91 passed**, including added Toxic Orb Payday and Taunt HTTP cases. These verify exact-once charge/refund, confirmation retries, forced-use owner handoff, persistence and dependent undo. Expanded transport was justified by shared response identity and legacy-authority changes.
- Production browser **REF-B4-TOXIC** and **REF-B4-TOXIC-IMMUNITY**: **2/2 passed**, using canonical catalog inventory, real production handlers and temporary backend saves. Normal resolution/refresh/whole-use undo and Immunity negation/refresh pass without new browser errors.
- Added server-created private submitted-set case: **1/1 passed**; forced item persists in the lock, draft item is preserved, retry is idempotent and private moves remain private.
- Changed JavaScript syntax, generated matrix/contract audit and documentation audit passed. Aggregate QA includes the new Toxic Orb suite; the Referee command profile discovers it automatically.

Failures found during this checkpoint were resolved: production catalog/contract identity mismatch and Smokescreen's stale species field; test-only response naming, closed-chain passing, returned-event retry identity and nonexistent browser helper assumptions were corrected. No unrelated failures were encountered or excluded.

Historical B4.1 boundary, now closed by B4.2 above: conflicting forced-item precedence was unresolved at B4.1 acceptance. This does not certify their production paths or later Class/Perk Curse sources. B4.1 does not change held-item mechanics during battle or rewrite the Battle page.
