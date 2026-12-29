> **Authority: IMPLEMENTATION ARCHITECTURE**
> [RULEBOOK.md](RULEBOOK.md) governs gameplay. The matrix locates existing implementations and evidence.

# Shared Effect Matrix

The [remaining Perk audit](PERK_BACKLOG_AUDIT.md) separates retired identities and ongoing work from the [Track B review](PERK_TRACK_B.md). It does not change offer eligibility.

## Protection, recovery and acquisition Perks

The [four bindings](perk-recovery-matrix-bindings.js) follow the command that creates each opportunity. Empty phase lists mean the source determines timing. These Perks do not open separate Token response windows.

| Perk | Existing behavior and correction |
| --- | --- |
| Sticky Hold | [Steal](token-control-effects.js) and supported theft or removal commands check the affected owner. The passive check creates no separate undo decision. |
| Backup Save | [Release planning](perk-backup-save.js) groups eligible records by owner for simultaneous releases. The source reverses an archive committed with the release. A separate [recovery offer](perk-vulture.js) allows the owner to archive or pass and has its own correction. |
| Vulture | An eligible rival may pay $2,000 for a recoverable release or pass. Undo the [claim or pass](perk-vulture.js) before correcting the release. A source may withdraw an unanswered offer. |
| Perk Broker | The [acquisition engine](perk-acquisition.js) checks entitlement at offer creation and use. The [command](perk-commands.js) retains the same-tier replacement for replay after [correction](perk-undo.js). |

The [Perk review](PERK_IMPLEMENTATION_PLAN.md) and [catalog reconciliation](PERK_CATALOG_RECONCILIATION.md) track outstanding work. Catalog descriptions alone do not establish a resolution path.

## Battle preparation and development Perks

The [battle bindings](perk-battle-matrix-bindings.js) cover 20 existing Perks. The [matrix checks](scripts/test-effect-matrix.js) compare the slot, Specialist and development entries with their runtime registries.

- **Ten team and Battle effects.** Ace Slot and Sixth Man follow submitted positions. Wildcard and Limit Removal affect this Gym. [Limit Testing](limit-testing.js) also records future empty slots at lock. Four Specialist choices attach to one drafted Pokémon. Low Tier Menace uses the registered battle form.
- **Two private reports.** Scout Network expands the [Ranger report](battle-report-commands.js), which cannot be undone after disclosure. [Weak Spot](team-preview-modifiers.js) records visible above-cap opponents for each entitled owner at Preview.
- **Three species decisions.** Meta Maker uses rival Active Rosters at opening. Power Limiter checks fielded species before payout. The [redesigned Market](perk-market-unban.js) has its own identity and Gym End choice. Its binding does not apply to the retired release-based Perk.
- **Five Referee declarations.** [Cool Move, Cool Ability and Coaching](perk-development.js) share recipient checks. Coaching renews its allowance each Gym. Smog Stockpile and Team Rocket use the existing Clear Smog and Steal resolution paths. The lifecycle links identify declaration correction, and the undo links identify resolution correction.

## Economy, payout and passive reward Perks

The [reward bindings](perk-reward-matrix-bindings.js) cover 46 existing Perks. Filter the [audit](EFFECT_MATRIX_AUDIT.md) with `node scripts/audit-effect-matrix.js --json --source=perk --phases=gymPayout` to inspect settlement and pre-payment choices together.

| Group | Entries | Where to check corrections |
| --- | ---: | --- |
| Gym Start inventory and Elite Sponsor | 8 | [Opening correction](referee-boundary-undo.js) covers the grant. Later Token use follows its own command. |
| Gym Results and party Levels | 25 | [Payment undo](gym-payment-undo.js) restores settlement. Beatdown, Small Sponsor and Bench Warmer have earlier owner decisions. Badge Bandit has a [separate inverse](perk-badge-bandit.js) before payment. |
| Trade, Insurance Fraud, Shop and Legacy | 7 | Follow the source transaction or service. Insurance Fraud links the Referee path. Other applications reverse with their own source, as recorded in the [Perk plan](PERK_IMPLEMENTATION_PLAN.md). |
| Passive allowances and team budget | 6 | Extra Action, Secret Badge and Reserve benefits link to ownership correction. Locked teams retain their submitted registration. Tunnel Vision follows the originating visit and Lobbyist follows its ballot. |

Entries with source-dependent timing leave phases empty. The [matrix checks](scripts/test-effect-matrix.js) compare recurring grants with their inventory definitions and distinguish party Levels that expire on omission from permanent grants.

## Route and facility Perks

The [Action Perk bindings](perk-action-matrix-bindings.js) index 21 existing implementations. This batch covers six Route effects, six facility pass identities and nine other facility or purchase benefits. The [Perk plan](PERK_IMPLEMENTATION_PLAN.md) tracks gameplay decisions separately.

- Route Pass and Encounter Pro follow visit correction. Family Reunion follows acquisition correction. Déjà Vu uses reroll history, while Route Cartographer restores private discoveries.
- Frontier Pass, Breeder Pass and R&D Trial share the Frontier entry command. Their saved uses remain separate. Team Medic, Ranger Pass and Graveyard Pass use the [facility pass handler](facility-visit-pass.js).
- Rental Scout captures its private option at Gym Start. Shop Regular uses a single allowance across the Department Store, Shopping and Market Watcher. The remaining benefits link to their visit, treatment or sacrifice commands.

Inspect the batch alongside other Action Perks with `node scripts/audit-effect-matrix.js --json --source=perk --phases=action`. These links document current behavior without deciding pending rulings.

## Gym Modifiers

**December 27, 2026.** The [Modifier bindings](modifier-matrix-bindings.js) cover all 148 [catalog entries](modifier-catalog.json). The [opening adapters](opening-modifier-adapters.js) validate saved selections. Follow the resolution link to the actual grant, choice, price, team rule or settlement. An empty phase list means timing depends on the consumer. The undo link points to the relevant decision or to source removal for shared passive rules. Later purchases and payout corrections keep their own dependencies.

| Catalog batches | Reviewed | Boundaries |
| --- | ---: | --- |
| F1 and M3–M4 | 15 | League Stimulus, resource grants, rental and Tutor choices, prices, Curse awards and payouts |
| M5–M6 | 23 | Facility visits, High Stakes, Action allowance, saved closures, visit and purchase costs |
| M7–M8 | 30 | Route changes, acquisition, trades, releases, status changes, Token use and Gym End losses |
| M9.1–M9.15 | 45 | Party legality, temporary permissions, private choices, effective sets and Battle payouts |
| M10–M11 | 15 | Private decisions, Preview disclosure, lineups, drafts, public inventory and manual Torment |
| M12 | 4 | Temporary primary Classes, secondary access, suppression and deferred acquisition |
| M13 | 8 | Personal and shared Gates, wheel weights, Shiny chance and Road Toll |
| M14 | 8 | Event pressure, Jackpot, Rule Echo, City Festival and Monotype Cup |

For M9, the [team validator](team-build-validation.js) checks 21 Party clauses. [Team access](team-access-context.js) supplies the Exhibition and type rules, including the final Party after Late Registration. [Restricted List](modifier-restricted-list.js) keeps ballots private until the joint reveal. The host can reopen a submission before reveal. Its opening correction and payout expiry have separate paths. [Battle Ready Week](modifier-battle-ready.js) reverses a Trainer’s own grant through its choice command.

Type Tax, Sponsored Types, Clean Sweep and Prospect Showcase use [Battle payout calculation](modifier-economy.js) and [payment correction](gym-payment-undo.js). Open Format, Power Creep and Power Recession last through payout and expire at [Gym End](modifier-gym-end.js).

M10 separates [private reports and concealment](team-preview-modifiers.js) from [public Preview slots](gameplay-visibility.js). Torment remains a manual Battle rule. The server handles activation and expiry. M12 uses [Gym entry](class-window-commands.js) for primary and secondary assignments. [Classless Gym](modifier-classless.js) resumes a deferred acquisition only for the retained Class.

M13 distinguishes [Gate and reward weighting](victory-road-runtime.js) from [Road Toll payment and reversal](victory-road-toll.js). Equal Road uses fourth-place weights. M14 separates [Event evaluation](event-pressure-engine.js) from [Jackpot settlement](modifier-jackpot.js). The Rule Echo undo link covers Roulette changes to its source. A [carried Modifier](modifier-rule-echo.js) retains its own correction rules.

Inspect with `node scripts/audit-effect-matrix.js --json --source=modifier`. The [coverage tests](scripts/test-effect-matrix.js) require exact agreement with the full catalog and check opening providers, decision paths and evidence links. [Presence](PRESENCE_SOURCE_AUDIT.md) classifies all 148 entries separately. See the [gameplay checkpoints](docs/FOUNDATION_MODIFIER_CHECKPOINTS.md) for production evidence and limitations.

## Gym Events

The [Event bindings](event-matrix-bindings.js) cover all 15 [catalog procedures](event-catalog.json). [Event Pressure](event-pressure-engine.js) schedules them at Gym Start. The matrix phase identifies when a procedure resolves. Inspect the paths with `node scripts/audit-effect-matrix.js --json --source=event`.

| Timing | Events | Correction |
| --- | --- | --- |
| Gym opening | Ban List, Pandaemonium, Clear Smog, Great Reset, City Development, Rival Contest, Draft Night, Promotion, Class Shuffle, Perk Shuffle, Final Cut and Roster Roulette | [Opening flow](opening-flow-commands.js) routes corrections to each procedure. The undo link identifies its restart or correction handler. |
| After payout | The Purge and Pokémon Auction | [Purge restart](purge-event-restart.js) uses the payment record. [Auction commands](event-auction-commands.js) handle bid and pass correction. |
| Victory Road | Victory Road Choice | [Gate commands](event-victory-road-choice.js) reopen a base Gate choice before its reward starts. |

All six Events with connected [Presence reviews](PRESENCE_SOURCE_AUDIT.md) link their protection step. Owner decisions do not open Token response windows. City Development and Victory Road Choice leave downstream protection to the awarded source. The [Event plan](EVENT_IMPLEMENTATION_PLAN.md) retains procedure-specific gameplay evidence.

## Token commands and responses

**December 27, 2026 — 50 of 50 catalog Tokens reviewed.** The [Token bindings](token-matrix-bindings.js) use current catalog IDs. The [shared matrix](effect-matrix.js) maps legacy declaration names to those same records. Inspect a family with `node scripts/audit-effect-matrix.js --json --source=token` or add `--modes=response` for the six responses.

| Path | Entries | Where to follow the effect |
| --- | ---: | --- |
| Referee roots | 36 | [Resolution dispatch](referee-resolution-command.js) selects the individual resolver. Reroll starts in its [source window](referee-route-reroll.js). Purge has no response window and settles separately after payout. |
| Pending responses | 6 | [Response confirmation](referee-response-command.js) checks the pending parent. [Resolution](referee-response-resolution.js) handles priority, redirects, negations and delayed effects. Empty phase lists mean the parent determines timing. |
| Direct commands | 8 | Seven Route Tokens use [Route actions](route-action-commands.js) or [encounter commands](route-encounter-commands.js). Ditto uses [inventory conversion](inventory-commands.js). Each links to its own correction path. |

The [coverage tests](scripts/test-effect-matrix.js) check canonical keys, production exports, test references, routing and correction boundaries. The undo link locates the indicated step. Further choices such as Class acquisition or Ball recovery can have separate dependent corrections. Presence remains an operation-level review for Tokens. A binding adds no player permissions or availability indicators. Retain the [B7 production evidence](TOKEN_IMPLEMENTATION_FINAL_HANDOFF.md) for gameplay.

## Actions and temporary Actions

The [destination bindings](action-matrix-bindings.js) cover all nine Action entries and nine temporary destinations in the [audit](EFFECT_MATRIX_AUDIT.md). Legacy Access opens by cycling the Routes tile and keeps its own visit and undo commands. Battle Frontier uses the catalog key `battle-tent`. For multi-step visits the undo link points to the opening decision. Later purchases, draws and service choices can have their own inverses.

[Temporary visits](temporary-action-commands.js) check grant availability and record completed uses. Dragon’s Den and Vending Machine use [saved offers](temporary-offer-commands.js) with separate delayed effects. Repo Office and Swap Meet use a direct owner decision. Sanctions Office checks species protections. The [Presence audit](PRESENCE_SOURCE_AUDIT.md) keeps these reviews at the operation level so a protection on one choice does not apply to the entire destination.

The [matrix tests](scripts/test-effect-matrix.js) compare both sets of keys with their catalogs and check the distinct visit paths. Use `node scripts/audit-effect-matrix.js --json --source=temporary-action` or `--source=action` to inspect links and evidence.

## VR-M11–M12 — Format and Risk integration

**Victory Road matrix coverage is complete across all 12 Gates.** The [generated audit](EFFECT_MATRIX_AUDIT.md) covers 124 of 124 catalog entries, including the final 10 Format and 9 Risk rewards. Each Gate and reward pair has a [binding](victory-road-matrix-bindings.js) with a resolution path, an undo path, test references and a matching award protection review.

- Format separates personal access from hostile restrictions. The team access factory supplies move, Ability and donor options for the covered Party slots. Format Inheritance leaves donors on the roster. Late Registration, Open Roster and Free Agent use the private preview and finalization commands. Monotype and Type Clause link to feasibility checks and the [replacement plan](format-replacement-plan.js). The [replacement collection command](format-replacement-collection.js) applies the result in the covered Gym before Team Lock.
- Risk entries describe the named reward branch. [Reward execution](victory-road-rewards.js) also handles the common Cash Out and Token offer choices. Bounty Hunter and Ironman use finalized Battle Results. Devil’s Contract follows the Pokémon, while No Insurance restricts the roller. Advance Payment links the income calculation separately from the initial award.
- Mortgage and All In use their own correction commands. Mortgage can open a separate Normal Token Reroll. All In retains its saved consequence. Tax Season links each retaliation to its own response window and disallows Teleport.

All 23 [matrix tests](scripts/test-effect-matrix.js) passed. The coverage check now derives every expected key from the catalog, so adding a reward without a binding fails the check. This review preserves the existing [Format](VICTORY_ROAD_FORMAT_STATUS.md), [Risk](VICTORY_ROAD_RISK_STATUS.md) and [production certification](VICTORY_ROAD_CERTIFICATION.md) evidence. The matrix locates the source commands. Authorization, private delivery and gameplay remain with those commands. No new browser run was needed.

## VR-M9–M10 — Roster and Chaos integration

**Accepted for matrix integration, December 26.** All 9 Roster and 9 Chaos slices have reviewed [bindings](victory-road-matrix-bindings.js), bringing coverage to **105 of 124**.

- Exact Battle-source targeting, forced trades, releases and redistribution keep their source-specific selection and protection paths. Musical Chairs and Roster Roulette link their saved choice commands; the matrix does not give either a new reshuffle window. Roster Roulette keeps independent Gate keys and combined evidence for Roster and Chaos.
- Loan Shark links the exact-identity loan registry and Battle Results settlement separately from initial hostile resolution/undo. Its existing cross-Series return obligation and Graveyard exclusion remain unchanged. Waiver Claim links release-and-claim continuation but deliberately has no delayed-return link: Teleport is not legal for this reward.
- Pandaemonium uses its dedicated ballot/consequence command and private view in both Gates, without a response window. Black Market Crash uses its voluntary contribution/exchange command and private view. Neither is routed through the generic hostile reward command merely because several Trainers participate.
- Game Master links future setup control separately from its Action/City grants. Migration links population reset, normal free Route encounter commands and source-owned correction. New World Order retains its saved cash amount for delayed portions; The Great Reset retains current ownership on delayed return. Chaos Class Shuffle and Perk Shuffle retain their saved result choices without new Reroll stages.

Verification: **20 matrix tests passed**, including exact reviewed Gate coverage, historical-source links, loan lifecycle, redistribution choices, non-response procedures, setup/encounter separation and source-specific undo references. JavaScript syntax, generated-matrix and documentation audits passed. Preserve [Roster](VICTORY_ROAD_ROSTER_STATUS.md), [Chaos](VICTORY_ROAD_CHAOS_STATUS.md) and [final certification](VICTORY_ROAD_CERTIFICATION.md) evidence. No runtime/UI logic changed; this is not fresh gameplay/browser certification.

## VR-M7–M8 — City and Identity integration

**Accepted for matrix integration, December 26.** All 18 City and 10 Identity slices have reviewed [bindings](victory-road-matrix-bindings.js), bringing coverage to **87 of 124**.

- City collection grants access, not a free execution of the destination's service. Entries link later availability and the actual visit command separately from reward resolution/undo. Upgrade benefits retain their facility consumers; temporary destinations retain visit limits. The next-Series binding handles awards waiting at Gym 9. City Headstart uses the same Action allowance and cap as Training Headstart, with its own source evidence.
- Promotion links permanent acquisition through the shared Class finalizer. Classy and Dual Citizenship link secondary access and expiry through `copied-class-access`; they do not create on-obtain rewards. Dual Citizenship also retains its existing temporary Perk grant. Identity Crisis links the separate temporary-primary restoration lifecycle, preserving reserved originals and paused Class history.
- Roll a Perk and Perk Ascension create offers; subsequent choices use `perk-commands.execute`. The acquisition factory link locates its `rewardOffer` and `ascensionCandidates` implementation, not a new permission adapter. Rebrand Token remains an inventory grant. Hostile Perk replacements and Class Shuffle keep the existing response/undo commands; redirected Perk selection continues within the original chain. These entries use Identity combined evidence, not Control's broader family name.

Verification: **17 matrix tests passed**, covering all reviewed Gate keys, City grant/use separation, shared Headstart authority, permanent versus copied/temporary Classes, Perk offers, redirected selections and full reward/Referee undo references. Syntax, generated-matrix and documentation audits passed. Preserve [City](VICTORY_ROAD_CITY_STATUS.md), [Identity](VICTORY_ROAD_IDENTITY_STATUS.md) and [final certification](VICTORY_ROAD_CERTIFICATION.md) evidence, including the previously closed Class Shuffle undo regression. No runtime/UI logic changed and no new gameplay/browser certification is claimed.

## VR-M5–M6 — Discovery and Token integration

**Accepted for matrix integration, December 26.** All 10 Discovery and 7 Token Gate slices have reviewed [bindings](victory-road-matrix-bindings.js), bringing coverage to **59 of 124**.

- Random Pokémon offers use the existing personal-tier and Active-roster exclusion source, while Missing Piece keeps its deliberate-choice pool. Lottery Pick remains random without a manual species selection. Single-result Pokémon Rerolls remain separate from whole-batch Token Draft/Vault Rerolls.
- Survey Team links to private revelation without acquisition. Uncharted Territory and Deep Expedition link saved resident choices to immediate acquisition. Type Radar retains accessible-Route selection; Swarm retains hidden-first sampling and discovery changes only when its batch is accepted. These entries do not grant access to other Trainers' private results.
- Normal Token links to the persistent wheel and its acceptance-time refill. Token Contract retains its separate credit quote rather than random placement-floor eligibility. Double/Triple Draw link the authoritative bonus-spin queue and individual saved child stages, not an immediate inventory grant.
- All 17 bindings retain complete reward-command undo, including current acquisition follow-ups, inventory dependencies, private discoveries and queued-spin reversals. The matrix does not execute these paths.

Verification: **14 matrix tests passed**, including exact Gate coverage, source-specific random/chosen acquisition links, reveal-only operations, credit versus draft validation, queued spins and complete reward undo references. JavaScript syntax, documentation and generated-matrix audits passed. Prior private-delivery and gameplay evidence remains valid: [Discovery rewards](VICTORY_ROAD_V4_STATUS.md), [combined spins](VICTORY_ROAD_V3_STATUS.md), [Token Gate](VICTORY_ROAD_TOKEN_STATUS.md) and [final certification](VICTORY_ROAD_CERTIFICATION.md). No runtime/UI changes or fresh browser certification were needed.

## VR-M3–M4 — Training and Mastery integration

**Accepted for matrix integration, December 26.** All 11 Training and 10 Mastery slices now have detailed [bindings](victory-road-matrix-bindings.js), bringing Victory Road coverage to **42 of 124**. The source command remains [reward execution](victory-road-rewards.js); links to development `apply` functions are navigation into that transaction, not independent permission to grant a reward.

- Headstart links to the shared capped Action allowance, Fast Track to personal Natural Tier, and Ace Pass to its exact Pokémon grant lifetime. Later use is not classified as Victory Road-only timing. No duration or Action-cap behavior changed.
- Candy Jar retains its whole-batch Reroll. Experimentation, Move Draft and Ability Draft point to their saved per-Pokémon selections and existing roll command; one Pokémon's selection is replaced at a time. Direct injections do not acquire an extra Reroll stage through the matrix.
- Inheritance and DNA Splice retain distinct donor capture semantics and the existing Rescue Shelter decision before committing release and development. Masterpiece links its source cost validation. All 21 entries point undo to the complete reward transaction, preserving payments, Class follow-ups and dependency checks around the underlying development patch.

Verification: **12 matrix tests passed**, including export/evidence checks, Gate-qualified duplicate IDs, complete reward undo links, paid/donor distinctions, timed consumers and separate random customization sources. JavaScript syntax, generated-matrix freshness and documentation audits passed. Prior availability/private-delivery checks remain valid because no provider or delivery logic changed. Preserve [Training reward evidence](VICTORY_ROAD_V4_STATUS.md), [Mastery reward evidence](VICTORY_ROAD_MASTERY_STATUS.md) and their [combined certification](VICTORY_ROAD_CERTIFICATION.md). This is navigation integration; no new gameplay/browser acceptance or runtime fix is claimed.

## VR-M1–M2 — Sanctuary and Control integration

**Accepted for matrix integration, December 26.** The [Victory Road bindings](victory-road-matrix-bindings.js) cover all 9 Sanctuary and 12 Control rewards: 19 new bindings and the expanded Insurance Policy and Guardian Angel entries. All 124 Victory Road rows already had Gate-qualified identities and award protection joins. Detailed path review now covers 21 of 124; an unbound row is not evidence of a broken reward.

The bindings distinguish collection from later use. Control Package grants ordinary Tokens; their declarations remain separate. Sanctuary protection grants link to their own later protection and owner-choice paths. Ongoing protections defer to source timing rather than claiming that they operate only during Victory Road. Hostile Control rewards link to the existing commitment, response, recipient resolution, delayed-return and Referee undo authorities. New Tricks retains its exact completed-Battle source; Wicked Blow and Surging Strikes retain their Victory Road targeting rather than inheriting ordinary Token targeting.

No runtime dispatch, permission, save or UI behavior changed. Existing private Victory Road task hints in [delivery](private-gameplay-delivery.js) and source-specific reward/Referee controls remain authoritative. [Availability](effect-availability.js) enumerates explicit providers, not all matrix bindings: adding a definition does not create an activation button or authorize a spend. Missing facets remain unclassified; these navigation links do not assert full live availability coverage.

Verification: 27 tests passed across [matrix](scripts/test-effect-matrix.js), [availability](scripts/test-effect-availability.js) and [private delivery](scripts/test-effect-delivery.js). Coverage includes Gate-specific identities, grant/use separation, hostile routing and undo references, private opportunities, session authority, reload and out-of-order delivery. Export/evidence checks validate navigable references, not gameplay correctness. Preserve the existing [Sanctuary](VICTORY_ROAD_SANCTUARY_STATUS.md), [Control](VICTORY_ROAD_CONTROL_STATUS.md), [certification](VICTORY_ROAD_CERTIFICATION.md) and [UI](VICTORY_ROAD_UI_STATUS.md) evidence; no fresh gameplay or browser acceptance is claimed by this metadata pass.

For new Victory Road rewards, add the Gate-qualified binding and evidence alongside the source, run the matrix tests and regenerate the audit. Review gameplay and private delivery when those paths change.

## EM1 — Inventory and handoff

Use the [generated coverage report](EFFECT_MATRIX_AUDIT.md) for counts, exceptions, pending reviews and named paths. This is a snapshot of the local registries. It cannot detect an ability absent from every registry or establish parity with Notion. No saves, player sessions or unreleased outcomes are inputs.

| Area | Reuse | Audit finding and integration constraint |
| --- | --- | --- |
| Classes | [Registry](class-copy-registry.js), [ability sources](class-ability-source.js), [owner choices](class-owner-choice-view.js) | Copy mode and pending flags concern copying. Appraise Collection has a native command despite a pending flag. Resolve native, secondary and borrowed sources with their own suppression, ownership and lifetime checks. |
| Perks | [Definitions](team-access-context.js), [runtime](perk-runtime.js) | Resolve effective sources and consumption at the relevant timing. The report lists pending Presence classifications. Leave those open until the underlying operation is reviewed. |
| Tokens | [Current identities](token-notion-catalog.js), [declarations](token-effect-contract.js), [inventory](token-inventory-runtime.js), [values](token-value.js) | Legacy names can refer to the same Token. Quick Ball has a Route command and a text-only legacy declaration. Check the actual command and tests before drawing conclusions about use. |
| Events and Modifiers | [Event catalog](event-catalog.json), [Modifier catalog](modifier-catalog.json), [Presence audit](PRESENCE_SOURCE_AUDIT.md) | Preserve source timing. Inventory Purge marks at opening and tests protection at destruction. The Purge Event and Purge Curse have distinct unavoidable resolution paths. |
| Victory Road | [Gate slices](victory-road-catalog.js), [award boundaries](effect-protection-matrix.js) | Slice names and IDs repeat. A grant's protection review does not cover the later use of Insurance Policy or Guardian Angel. Track both stages. |
| Actions | [Locations](modifier-action-rules.js), [Routes](route-action-commands.js), [temporary destinations](temporary-action-runtime.js) | Eight main destinations with Legacy Access on the Routes cycle button. Battle Frontier retains the battle-tent ID. Temporary destinations include secret Actions. These are containers. Audit nested services and individual choices separately. |
| Responses and defense | [Declaration legality](token-declaration-legality.js), [priority](referee-priority.js), [responses](referee-response-resolution.js), [defense](universal-defense.js), [Presence](class-presence-choice.js) | Keep eligibility, costs, response priority, source alternatives, owner decisions, automatic protection and consequences in existing resolvers. Preserve exact recipient identities even when the same owner has multiple decisions. |
| Player guidance | [Client](app.js) functions renderTrainerClassPanel, renderAppraisal, liveClassPrompt and playerAgendaTask | These controls already draw on different providers. The permanent sheet needs all visible sources, the Referee needs the current decision, and Agenda needs personal reminders. Optional use never creates a readiness requirement. |
| Authority and history | [Room authority](room-authority.js), [private delivery](private-gameplay-delivery.js), [reveal policy](VISIBILITY_AND_REVEAL_MATRIX.md), [undo](undo-commands.js) | Preserve server checks, existing receipts, retry and undo. Derive current state from the authoritative snapshot on reload. Avoid parallel counters or histories. |

Items, TMs, nested services, copied instances and every individual effect of a compound reward are outside this catalog count. Aggregate Class, Action and lifecycle reviews remain in `groups` until a specific source can be matched. Coverage of a family alone cannot prove recipient safety.

## EM2 — Definition contract, version 1

[Build the index](effect-matrix.js) with `build()` in local tooling. The result contains sorted rows, visibility policy, Token aliases and exclusions, unmatched declarations and aggregate reviews. No player data is needed. Keep this complete index on the developer side.

- A definition uses `kind:id`. Victory Road uses `victory-road:gateId/sliceId`. A Token alias resolves to a single current definition. For future player views, retain the room, owner, source instance and exact copy or grant separately. A definition key alone cannot identify a spend.
- Each row retains the source name, origin and source-specific facts. `presenceBoundary` records the exact matched scope. Null means no direct join. A missing binding means no individual path review yet.
- Add navigation metadata to [bindings](effect-matrix-bindings.js) beside new work. Record modes, phase checkpoints, trigger, operations, surfaces, named exports and test files. Empty phase lists defer to source timing. Modes may overlap. Multiple sources may share an operation while enforcing different rules.
- Link resolution and any reviewed eligibility, usage, targeting, cost, response, protection, lifecycle, delivery and undo functions. Missing links are unclassified. Export checks validate names only. Require effect-specific end-to-end evidence for completion under [implementation status](IMPLEMENTATION_STATUS.md).
- The visibility lists describe future permitted fields. Apply source visibility before exposing name, public rules, charges, used status or reset timing. Keep live availability, reasons, opportunities, legal targets, responses, selections and unrevealed outcomes owner-only, including when another player hosts. Apply inventory permissions before grouping Tokens by current ID and ordering by value. Retain exact copies for validation and undo.

### Working with the audit

~~~powershell
npm.cmd run report:effects
npm.cmd run audit:effects
npm.cmd run test:effects
node scripts/audit-effect-matrix.js --json --source=class --missing=resolution
node scripts/audit-effect-matrix.js --json --operations=release-pokemon
node scripts/audit-effect-matrix.js --json --key=class:collector.appraise-collection
~~~

The report command rewrites only the generated Markdown. The audit checks identity collisions, stale or missing joins, unknown bindings, exported functions, test paths and snapshot freshness. Refresh after reviewing a catalog or binding change. JSON without filters returns the full index. Combined filters intersect. Operation, mode, phase and surface filters cover reviewed bindings only.

## EM3 — Server availability pilot

[forOwner(game, userId, playerId, now)](effect-availability.js) checks current gameplay control and returns the Trainer ID, game version and matching rows. Unauthorized reads return undefined. Each row uses the EM2 key and modes. Only ready and decision are actionable. A passive benefit can apply with no button to press. A missing row can mean no current source or no adapter. Reload and undo derive fresh rows from the restored records.

| Source | Example owner guidance | Server evidence |
| --- | --- | --- |
| Collector · Appraise Collection | Choose a Pokémon to appraise. | Native window and acquisition view, current Gym use from the undo ledger. Cash remains a separate choice from optional follow-ups. |
| Ace Trainer · Untouchable | Choose whether to protect your inventory in the Live Referee. | Current pending source, recipient scope and allowance. Charges alone never create a prompt. Zero earned differs from zero after use. |
| Ace Trainer · Elite Conditioning | Consecutive Battle Phase appearances increase the EV cap automatically. | Current capacity by exact owned Pokémon and eligible rentals. No activation or duplication of the payout. |
| Quick Ball | You need an eligible Route encounter to release. | Shared activation and participant checks, exact unreserved copies, eligible release, rival encounter and Payday budget. One row even with multiple copies. |

[Pilot tests](scripts/test-effect-availability.js) compare reads to command outcomes. Status is advisory and commands recheck the complete current state. No request handler, client projection, automatic action or new history was added. Internal IDs, reasons and per-Pokémon bonuses must stay out of public payloads. In particular, Quick Ball legality checks team references. Before exposing that indicator in EM4, check for inference about rival private builds and limit detail accordingly. No arbitrary copied ability support is implied by the native Class adapters.

## EM4 — Viewer delivery for the pilots

[Effect delivery](effect-delivery.js) produces a versioned `effectStatus` snapshot. Full room loads return it in `privateGameplay`, player-view reads in `private`, and state saves and version-matched state updates at the response root. Read `currentPrivateGameplayView()?.effectStatus` in the client. Keep it out of gameplay state, activity history and saves. Receipts without state still use their existing refresh path.

- `usage` is the same for each viewer. Public primary and current secondary Class sources identify the Trainer, Class slot and definition. Collector shows a one-use allowance. Presence uses the committed count. Omit the used flag when opening history is missing or expiry erased the counter. A pending choice never reduces the public count.
- `byPlayer` contains only controlled seats with current gameplay authority. Temporary host control alone gives no private rows. Each row carries its definition key, status, message and applicable remaining count or personal EV bonuses. Exact Token copies, private instance IDs, targets and prompt IDs stay with their authorized workflows. A waiting marker keeps the shared Referee moving while hiding the Presence offer and answer from other accounts.
- Quick Ball's delivered `choose` state means the player can begin selection. It uses owned inventory and encounter history. It cannot certify a target, cost or team eligibility. Changing the only rival encounter's draft or locked team must leave this message identical. The existing command validates the exact pair.
- Read statuses for guidance only. On a client update replace the rows as a unit, including empty arrays. Ignore older versions. A version-only change needs no redraw. Existing game, account, save epoch and Gym checks govern the private cache.

See [delivery tests](scripts/test-effect-delivery.js) for the exact viewer boundaries, command and reload sequence. This review covers the pilot projection and shared Presence fields. Other legacy payload fields and unbound effects still need individual review.

## EM5 — Player sheet pilot

Open **Player → Abilities** beside Collection. [Sheet navigation](ui/player-sheet.js) keeps the user's filters local. Explicitly opening the tab brings it into view on short screens. The sheet reads current Class sources and EM4 guidance. Public views show tracked Class descriptions and authorized usage. Owners also see timing, availability, personal EV bonuses and recognized grouped Tokens ordered by value. Reference entries are informational and have no verified availability. Tickets remain in their existing inventory.

| Pilot | Player action |
| --- | --- |
| Appraise Collection | Choose a Trainer, Pokémon and benefit. Only Confirm Appraisal submits the existing command. |
| Untouchable | Open Live Referee for a pending decision. Spending or keeping Presence happens in the Referee. |
| Elite Conditioning | Read the automatic benefit and current bonuses. No activation is needed. |
| Quick Ball | Select the release, rival and encounter. Release and use Quick Ball submits the exact Token and encounters. The server checks the pair. |

The [shared encounter helper](route-encounter-eligibility.js) checks exact copies for the sheet, Route controls and server command. A reserved, consumed, ambiguous or unavailable first copy cannot hide a usable later one. The server continues to validate ownership, timing, cost and protection. See [sheet browser checks](scripts/test-action-locations-browser.js) and [Route recovery checks](scripts/test-token-browser.js).

## EM-T — Declaration targeting

The [targeting inventory](DECLARATION_TARGET_AUDIT.md) connects EM2 keys to 24 Token declarations and 14 related paths. [Server contracts](DECLARATION_TARGETS.md) share selection constraints and Infamy quotes. Scrap Metal and Stick-Up demonstrate different ownership requirements. The source still determines which candidates are legal and which recipients reach defense or resolution. Conditional limits and compound selections remain local.

Use [contract tests](scripts/test-declaration-targets.js) and the source's own tests when extending coverage. The browser option check compares supported Token IDs. It does not verify every picker or replace server validation.

## EM6–7 — Live Referee and personal Agenda

The [sheet guidance functions](ui/player-sheet.js) use the current Referee seat and version-matched private effect rows. The [app](app.js) derives the main task once per Referee render. Its owner, destination, checklist and attention indicator keep their existing priority.

| Source | Guidance and navigation |
| --- | --- |
| Appraise Collection | A ready status and a nonempty current offer open the existing Pokémon picker. |
| Quick Ball | A choose status opens encounter selection. The server still validates the release and rival target on confirmation. |
| Untouchable | Match the current owner's pending Presence decision and count. Show the affected scope and remaining Presence. Save the Day retains its separate Fame prompt. |
| Insurance Policy and Guardian Angel | The assigned owner's existing optional prompt supplies the protection name, limit and pass option. Backup Save keeps its own instructions. |
| Market Watcher and Victory Road | The existing offer or private reward task directs the owner to Shops or Victory Road. The Shop reminder makes the pass option explicit. |
| Elite Conditioning | Remains a passive sheet entry. No reminder, readiness requirement or confirmation. |

The two optional Action shortcuts appear in Agenda below the main task and in ordinary Referee play. Pending decisions and resolving visits take precedence. A shortcut rechecks the seat and current offer, navigates to the Trainer's Abilities tab, clears incompatible filters and focuses the picker. It never submits a command. All confirmations, retry receipts and undo stay with the original source.

See [guidance checks](scripts/test-effect-guidance.js) and [browser scenarios](scripts/test-action-locations-browser.js). The six-session test uses a seeded inventory threat after an authenticated response and undo. Only the affected Trainer receives the specific reminder. Broader coverage requires matching a source's authorized status and existing UI, then testing its exact timing, privacy and confirmation behavior.

## EM8–9 — Manual Class abilities

Player → Abilities groups these entries by primary or secondary Class. Agenda offers a shortcut when the server reports an available choice and the current prompt allows it. Live Referee keeps its original picker and confirmation. Browsing spends nothing. The original declaration owns fees, responses, protection, settlement, retry and undo.

| Batch | Ability | Timing | Existing picker |
| --- | --- | --- | --- |
| EM8 | Mass Liberation | Action Phase, once per Series | [Choose threatened Pokémon](class-mass-liberation.js). Owners retain payment and protection choices. |
| EM8 | Scrap Metal | End of Battle Phase | [Choose eligible Steel types](class-scrap-metal.js). Usage is public. Overload Loop eligibility stays private. |
| EM8 | Venom Seal | Team Building before any lock | [Choose a type](class-venom-seal.js). Delayed seals alone do not spend the new Gym's use. |
| EM8 | Ability Hex | Sabotage | [Choose species, Ability and sacrifices](ability-hex-command.js). |
| EM9 | Catch Juggle | Action Phase | [Choose eligible acquisitions from two rivals](class-juggle.js). |
| EM9 | Roster Juggle | Action Phase, Team Building or Shopping | [Choose eligible Pokémon from two rivals](class-juggle.js) during an ordinary control window. |
| EM9 | Prop Juggle | Sabotage | [Choose occupied slot numbers](class-prop-juggle.js). The picker hides Pokémon and held Items. |

For another source, register the [binding](effect-matrix-bindings.js), expose a read of actual expenditure to [public usage](class-manual-usage.js) and check the existing owner offer in [availability](effect-availability.js). Add timing and an open-only control in [the sheet](ui/player-sheet.js). Include the relevant private picker field in the on-demand refresh. Never point a shortcut at a control that submits immediately. Borrowed abilities and mandatory decisions retain their own entry points.

[Source tests](scripts/test-manual-class-guidance.js) cover privacy, eligibility, reload, retry and undo. [Browser scenarios](scripts/test-action-locations-browser.js) open each picker from both paths, including a newer status with stale picker data, confirm a real declaration and verify availability after authenticated host undo and reload. These checks cover navigation through declaration. Subsequent resolution remains covered by each source's tests.

## EM10–11 — Battle Results and Wicked Blow

| Source | Owner navigation | Public usage |
| --- | --- | --- |
| [Bitter Fragrance](class-bitter-fragrance.js) | Abilities and Agenda open the [Battle Results picker](bitter-fragrance-ui.js) for that Trainer. The original confirmation pays the base cost and applicable fees. Dirty Tricks retains its paired choice. | Count paid declarations this Gym. A paired declaration counts once. |
| [Rock Slide](class-rock-slide.js) | Focus the rival chooser before Battle payout. The original confirmation spends three Trail Counters. | Show the remaining uses out of two independently of Trail Counters or target availability. |
| [Shard Fusion](class-shard-fusion.js) | Focus Wicked Blow's target control during ordinary control timing. Confirmation spends the four exact Shards. | Count only Wicked Blow declarations this Gym. Master Ball and Negate keep their own entry points. |

The [private availability check](effect-availability.js) uses each source's legal offer. No Berry evidence, affordable target list or private resource checks enter public counters. Rock Slide and Shard Fusion share [Wicked Blow resolution](wicked-blow-runtime.js). [Manual guidance tests](scripts/test-manual-class-guidance.js) verify all three through Substitute, reload and ordered host correction. Reversing resolution restores protection. Reversing the declaration restores usage and the original payment.

## EM12–13 — Workshop and personal Fusion Lab

The [sheet, Agenda and Live Referee](ui/player-sheet.js) offer review when the controlled Trainer has a current legal choice. Opening a form spends nothing. Review checks the current private revision and focuses the existing form for that seat and phase. No second form, response chain or undo history is created.

| Source | Confirmation and timing | Corrections |
| --- | --- | --- |
| [Workshop](class-ruin-shards.js) | During Shopping, choose a matching TM and click **Exchange Shards**. The same three exact Shard records must qualify for preview and payment. | Count declarations this Gym. Another exchange remains available with a valid payment. Dirty Trick can stop the TM grant. Host correction restores the three copies in order. |
| [Scientist’s Fusion Lab](class-scientist.js) | During ordinary Control in Actions, Team Building or Shopping, choose a distinct eligible host and donor and click **Confirm Fusion**. No Action is used. | [Personal Fusion](class-scientist-lab.js) spends its fee and Gym use at declaration. Only resolution consumes the donor. Reverse responses and resolution before correcting the payment. City Gate’s location Action remains separate. |

These personal effects do not spend defensive resources merely for opening, paying or selecting a donor. The source commands keep their original response and protection rules. Public usage omits candidate IDs, inventory checks and reasons. See [owner, response and undo cases](scripts/test-manual-class-guidance.js) and [signed-in browser coverage](scripts/test-action-locations-browser.js).

## EM14–15 — Seasonal and Stance Swap

During Actions, Team Building before lock and Shopping, **Review** in Abilities, Agenda or Live Referee focuses the controlled Trainer’s current form. It spends nothing. Eligibility follows the source command. Only the controller sees the options and reasons.

| Source | Explicit confirmation | What the sheet reports |
| --- | --- | --- |
| [Seasonal](class-seasonal.js) | **Declare Seasonal** opens the response chain for an own change. **Offer permanent change** sends terms to the other owner, who must accept before the form and payment change. | Own declarations and accepted services this Gym. Pending, declined, copied and undone uses are excluded. Natural Adaptation depends on the first successful own change. A delayed change requiring a new Egg Move links to the private Referee choice after priority completes. |
| [Stance Swap](class-stance.js) | **Switch to Snowboarder** or **Switch to Skier** opens the response chain. | One use per Gym. Initial stance selection and the separate Cold Tax, Downhill Target and Permafrost choices do not consume another use. |

[Protection and undo checks](scripts/test-manual-class-guidance.js) cover personal benefits, negation and ordered correction. [Browser coverage](scripts/test-action-locations-browser.js) includes the three destinations, two-account acceptance and a seeded Teleport return. [Stance browser coverage](scripts/test-class-b-browser.js) exercises saved follow-ups.

## EM16–17 — Legacy and team choices

The sheet, Agenda and Live Referee open the existing owner controls. Review and browsing spend nothing. The server checks the current build, roster or completed battle record again at confirmation.

| Ability | When and what confirms | Usage and host correction |
| --- | --- | --- |
| [Old Friends](class-old-friends.js) | During Team Building, choose a Legacy donor and an unused move. **Grant to** the chosen team member confirms the Gym grant. | One use per Gym. Move history belongs to the Veteran tenure. Undo dependent team changes and Team Lock first. |
| [Shared Technique](class-shared-technique.js) | **Save donors** commits the eligible Ice donors. **Clear saved donors** reverses the selection through the same team command. Eligible Open Roster selections can happen at Team Preview. | Editable until personal lock. The public used flag survives clearing. Only the owner sees current picks. Host undo restores each prior selection and reversing the first save removes the used flag. |
| [War Stories](class-war-stories.js) | At Gym end, **Retire to Legacy · +1 Ticket** retires an eligible participant brought alongside Best Friend. | One use per Gym. Host undo restores the exact Pokémon and removes the Ticket. Reverse later spending first. |

These owner choices use no hostile response or protection window. [Guidance and resource tests](scripts/test-manual-class-guidance.js) cover frozen abilities, pending decisions, Substitute, Presence, retry and correction. [Browser checks](scripts/test-action-locations-browser.js) exercise stale offers, signed-in navigation, forced refreshes, narrow layouts and the host command.

## EM18–19 — Rich Kid

Review from Abilities, Agenda or Live Referee focuses the current Trainer’s existing form. Reviewing costs nothing. Neither borrowing nor rental preparation is a hostile effect. Ordinary protections remain available. Pending interactions and suppression still gate new activations.

| Ability | Confirmation | Visibility and host correction |
| --- | --- | --- |
| [Loan](class-loan-commands.js) | **Borrow $10,000** in Actions creates $11,000 of debt. **Confirm repayment** in Shops at Gym end records the chosen amount, including a required zero payment when broke. | Public use tracks the Gym borrowed. Repayment remains an owner obligation after Class loss. Undo later balance changes first, then reverse the payment or borrowing through the Activity Log. |
| [Secret Rental](secret-rental-commands.js) | **Prepare rental** in Team before personal lock selects a temporary Pokémon. During Sabotage, **Replace unpaid rental** opens a revision limited to that slot when payment or use is impossible. | Selection and lock spend nothing. [Team Preview](server-team-rules.js) charges only a fielded rental and marks its stable entry used. Public usage changes at payment. Host undo of preparation or repair respects later draft, lock and payment changes. |

[Guidance tests](scripts/test-manual-class-guidance.js) and [browser checks](scripts/test-action-locations-browser.js) exercise owner delivery and correction. Original [Loan](scripts/test-class-loan.js) and [rental](scripts/test-secret-rental.js) checks cover settlement boundaries.

## EM20–22 — Rich Kid, Ace Trainer and Veteran

The [nine added entries](class-track-a-matrix.js) complete sheet and matrix coverage for all 15 native abilities in these three Classes. [Owner guidance](class-track-a-guidance.js) uses the existing source, suppression and setup checks. Only the current owner receives private decisions. Public usage and charges are tied to the Class instance.

| Class | Player interaction | Protection and correction |
| --- | --- | --- |
| [Rich Kid](https://app.notion.com/p/3d6ee8471dea81b1ad0ccd394e646a13) | Rental Stable opens the current setup task. Premium Selection reopens the existing Route roll. Only spending the charge pays the adjusted price and reveals up to eight replacements. The last paid choice stays available at zero charges. | Reviewing spends no defenses. Undo the replacement before the payment to restore the original roll, balance and charge. Daddy’s Money follows the opening ledger. Compensation Payout follows the resolved opposing effect and its reversal. |
| [Ace Trainer](https://app.notion.com/p/3d6ee8471dea8153bdaad30be8c8a9ea) | Elite Recruit follows the owner’s unban and recruit steps. Momentum Mastery and Badge Case explain their automatic benefits. | Class acquisition owns setup and initial Badges. Gym payment owns subsequent payout and Badge corrections. Presence remains on its existing response path. |
| [Veteran](https://app.notion.com/p/3d6ee8471dea8157a85ed76dc06eaac6) | Best Friend opens setup and later shows the owner their linked Pokémon and EV bonus. War Stories follows any pending Battle Box rebuild. Legacy Discount explains Ticket pricing. | Existing Best Friend protection and Gym settlement remain authoritative. The original shop transaction owns Ticket refunds. |

[Focused tests](scripts/test-class-a-guidance.js) cover private and public delivery, reload, retry, source changes, protection and ordered correction. [Browser scenarios](scripts/test-action-locations-browser.js) exercise live Route review and seeded acquisition handoffs. These bindings do not certify every possible encounter source or Class combination.

## EM23–24 — Fisherman and Bug Catcher

All six abilities for [Fisherman](https://app.notion.com/p/3d6ee8471dea81f99dfff868f7dcc890) and all six for [Bug Catcher](https://app.notion.com/p/3d6ee8471dea81008c47fefd9b1df6f9) have matrix entries and sheet cards. Drag Under and Cold Storage reuse earlier bindings. Both Type Packages use the [shared training panel](ui/track-b-abilities.js).

| Ability | Decision and correction |
| --- | --- |
| Chosen Catch | Review opens the pending Route. Choosing a resident draws the encounter. If it qualifies, acquisition is a separate decision. Host correction restores the original declaration and roll. |
| Catch And Release | Review opens the qualifying Water or Ice result. The explicit reroll or acceptance controls retain duplicate payment and replay handling. |
| Drag Under and Cold Storage | The Referee owns release, responses, eligible rolls and protected Token selection. Reverse dependent choices before correcting the source. |
| School of Fish | The actual locked Party determines the award. Correcting the Level allocation restores the owner choice without duplicating Tokens. |
| Bug Net | Check current revision, pending responses, lower tiers, eligibility, Rookie Interference, Payday and retained replay before offering a target. Rival review stays on the acting Trainer’s controls. Replacement and fees reverse together. |
| Web Harvest | Review a Route catch on its result screen or other acquisitions in the Referee. The original purchase creates the temporary Token. Undo restores the offer and payment. |
| Spider Web and Web Spinner | Spider Web stays inside the Arena Trap declaration with its normal response, recipient protection and whole-use undo. Sticky Web access uses team validation with no permanent grant. |
| Metamorphosis | Eligible Battle Results open the original Referee choice. Skip closes this Gym’s opportunity without reporting a transformation. Undo reopens the decision. |
| Both Type Packages | Review opens the correct training panel. Only confirmation commits the materials and price. Release interception, Class-specific training limits and dependent reward correction remain with the training command. |

See [guidance tests](scripts/test-class-a-guidance.js), [signed-in navigation checks](scripts/test-action-locations-browser.js) and the [existing Token integration suite](scripts/test-token-browser.js).

## EM25–26 — Ranger and Collector

All five abilities for [Ranger](https://app.notion.com/p/3d6ee8471dea81c89792ca5cd6d3575d) and all five for [Collector](https://app.notion.com/p/3d6ee8471dea8198ac6cd78cd482d3cf) have native matrix and sheet entries. Seasonal and Appraise Collection retain their existing declarations. The [owner guidance](class-track-a-guidance.js) opens the original controls without submitting a command. Public usage flags exclude results, candidate lists, matching types and acquisition history.

| Ability | Review, confirmation and correction |
| --- | --- |
| Ranger Authority | Review opens the Ranger Base preview. Starting the qualifying visit spends the free visit. Services keep their normal prices. Undo restores availability after dependent purchases are reversed. |
| Seasonal and Natural Adaptation | Seasonal uses the existing response chain. A delayed Egg Move choice opens in Live Referee after priority clears. Negation leaves the bonus available. Undo restores the prior form, grants and usage. |
| Encounter Expert and Type Collector | Review returns to the exact pending encounter. The original reroll control confirms the replacement. Eligibility, stale offer rejection, replay and undo stay with Route commands. Encounter Expert also handles Explorer’s Luck and Déjà Vu pairs. |
| Field Experience and Team Showcase | Team validation supplies the temporary Levels. The owner can see the current bonus and Collector’s eligible roster count. No separate activation or undo is needed. |
| Collector Wheel | Acquisition owns the spin. On a hit, review opens the free encounter after any pending Web Harvest choice. Draw and acquisition remain separate. Ordered correction restores the previous result and preserves replay. |
| Complete the Collection | The owner's card lists missing types, then opens the existing promotion choices. Choosing the new Class commits the promotion. Undo restores Collector and the offer. |
| Appraise Collection | Its existing owner picker, appraisal payment, optional follow-up, defenses and undo remain on the original commands. |

See [guidance](scripts/test-class-a-guidance.js), [Route rerolls](scripts/test-route-roll-commands.js), [Seasonal](scripts/test-class-seasonal.js), [private delivery](scripts/test-effect-delivery.js) and [browser coverage](scripts/test-action-locations-browser.js).

## EM27–29 — Blackbelt, Youngster and Rocket Grunt

All 53 native Track A abilities now have a reviewed binding and sheet entry. The final 14 bindings reuse the [owner guidance](class-track-a-guidance.js) and the [shared Type Package panel](ui/track-b-abilities.js). Fighting Draw and Partner Promise retain their earlier bindings. Review opens the existing control and leaves the server revision unchanged.

| Source | Player controls and confirmation |
| --- | --- |
| [Blackbelt](https://app.notion.com/p/3d6ee8471dea816c8735e645cefb3ef3) | The acquisition session still requests the Fighting TM choice. The Fighting / Dark package uses normal training. In Battle Results each training card opens its own Referee tab. Training and skipping are independent decisions with separate undo. Only training reports a use. Limit Break pays Restrict before granting its EV cap. Fighting Draw stays attached to the originating acquisition. Unshaken also applies to pending Snatch. |
| [Youngster](https://app.notion.com/p/3d6ee8471dea8145aebac0e731089f2c) | Initial Partner setup and replacement use the existing Referee choices. Partner Promise precedes Substitute. Rookie Interference shows a redirect only at eligible response priority. Beginner’s Grit opens Battle for each unclaimed loss. Partner Bond, Role Model and Breakout Performance open the matching Gym End reward in Shopping. Breakout usage spans the Series. An earned reward still offered by its original command remains accessible after promotion. |
| [Rocket Grunt](https://app.notion.com/p/3d6ee8471dea811c8707c38c63c8718c) | Stick-Up opens the earlier visitor picker. Confirmation pays the cost and starts the existing response chain. Team Rocket Supply counts the owner's current Class-issued copies and opens Declare Effects after payout. Claiming Steal is a separate click. Grunt Muscle shows the owner's temporary Level bonuses using the locked team validation context. |

The [current Stick-Up expiry](CLASS_TRACK_A.md) remains provisional. The [Fighting TM acquisition flow](scripts/test-referee-rebrand-acquisition.js) guarantees the grant and asks the recipient to select the TM. Notion calls the grant automatic without specifying how to select the move. No acquisition or timing rule was changed.

See [server guidance tests](scripts/test-class-a-guidance.js), [Action and sheet browser checks](scripts/test-action-locations-browser.js) and [Referee and Activity Log browser checks](scripts/test-token-browser.js). Copy flags and secondary lease behavior remain separate acceptance work.

## EM30–31 — Concurrent choices and required rewards

- **EM30.** The sheet and Agenda can select a current owner choice in Live Referee. [Blackbelt with Bug Catcher](scripts/test-token-browser.js) covers both training tabs and Metamorphosis, including a stale private picker, reload, spending a choice, and undo. Switching between them leaves the game revision unchanged. A new revision or reload returns to normal Referee priority.
- **EM31.** Agenda separates required rewards under **Before advancing**. Live Referee highlights their **Collect** buttons. Beginner’s Grit opens Battle. Partner Bond, Role Model and [Dragon Trial](scripts/test-class-b-browser.js) open the matching reward in Shops. Breakout Performance remains optional. The [Youngster cases](scripts/test-token-browser.js) cover both promotion orders and restoration after undo.

The [Gym walkthrough](scripts/test-action-locations-browser.js) stages twelve phase states in an authenticated browser and checks one current map step, a destination control and matching attention signals. The separate room test exercises five Trainer accounts and a spectator. Neither replaces [uncoached testing](PLAYER_USABILITY_PLAN.md). Other Class pairings use the same selection path where their Referee options are mapped. They have not all been played together.

## Class binding coverage

All 230 Class abilities have native references. The [Track D bindings](class-track-d-matrix.js) complete the remaining 28. The matrix is an index. Only the existing commands authorize changes. The [binding checks](scripts/test-class-d-matrix.js) run with `npm.cmd run test:effects`.

- Dirty Trick, Smoke Bomb, Emergency Escape and both Screech modes enter the existing response chain. Cursed Mark uses the initiating Curse's defenses and reversal. Foresight Preview retains private owner choices after the original response window.
- Gym opening grants can pause for Dirty Trick. The undo coordinator distinguishes the original grant from a resolved response. Party rewards, Gym payments and Route replacements each reverse through their own parent decision.
- Berry Access, Smashed and Pokémon Center Shutdown follow the active source. They create no independent spend or undo record. Martyrdom preserves shields during mandatory absorption and reverses as one transaction.
