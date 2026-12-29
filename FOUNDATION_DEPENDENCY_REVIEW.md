> **Authority: IMPLEMENTATION ARCHITECTURE / DEPENDENCY REVIEW**
> Review and proposed checkpoints only. Not new gameplay rules, implementation, or acceptance evidence.

# Gym Modifiers, Events and Victory Road — foundation dependency review

**Victory Road update, December 11:** all twelve Gate certifications and V6.1/V6.2 are accepted. [Final certification](VICTORY_ROAD_CERTIFICATION.md) covers normal entry, earned extras, completion, correction and progression. Victory Road inventory and rollout limitations below are the retained pre-implementation review, not current runtime status.

**Execution update:** [F1 accepted](FOUNDATION_F1_STATUS.md) for controlled League Stimulus QA. [F2 accepted](FOUNDATION_F2_STATUS.md) for the catalog/selection foundation, including the user's empty-pool stopping rule. [E1 accepted](FOUNDATION_E1_STATUS.md) with confirmed startup/drought rules. [F3 accepted](FOUNDATION_F3_STATUS.md) for controlled combined opening, named Event Modifiers, pending-procedure gates and ordered pre-Gym decisions. Natural rollout remains disabled. The review below records the pre-implementation inventory; later checkpoints remain unstarted.

Reviewed **2026-11-20**. Scope: source/code inspection and planning. No gameplay code, runtime saves, feature flags or Notion pages changed; no test suites or browser QA run. Existing Token B1–B7 acceptance is retained. Checkpoint identifiers below are planning ownership, not completed work.

## Recommendation

Build **Gym-opening authority and Modifier instances first**, then the Modifier selection / Event pressure engines and a few complete effects. Develop independent Victory Road reward infrastructure after that. Do not require all 148 Modifiers before starting Events or independent Victory Road rewards.

The earlier proposed order “finish Modifiers, Events and Victory Road, then Classes/Perks” is too strict. All three include real Class/Perk effects, and Victory Road's Identity/Chaos Gates explicitly require those systems. Build shared foundations first; complete the necessary **Class/Perk lifecycle and acquisition contracts in their own milestones**, then return to their dependent effects. Do not implement Classes inside Game Master, Promotion or Rebrand.

**Recommended first execution checkpoint: F1 — Gym-opening authority with League Stimulus.** One named immediate Modifier, one narrow command boundary, a real player flow and exact-once monetary grant. Stop at that acceptance. No complete random rollout, Event resolver, Class work or Battle-page makeover in F1.

## Rules inspected

Live Notion fetched for this review:

| Source | Relevant finding |
|---|---|
| [2.3 Gym Opening](https://app.notion.com/p/3e1ee8471dea816c8283f104d995a2f3) | Incoming effects → Gym-Start effects → Modifier generation → Event evaluation → opening procedures → pre-Gym decisions → Action Phase. A Modifier's rules can affect subsequent rolls before its setup choices finish. |
| [10. Gym Events](https://app.notion.com/p/3dcee8471dea81bfb5c3ef142cc67f2e) | 15 Events, five families; persistent Pressure/family multipliers; no Heat gate; multiple Events possible. Opening, post-payout and Victory Road timing differ. |
| [11. Gym Modifiers](https://app.notion.com/p/3dcee8471dea8199a86efedb47f06a53) and [11.A implementation specification](https://app.notion.com/p/3deee8471dea8138b2ebc7ee682e94c8) | 148 entries, confirmed by counting effect sections. Weighted saturation, no-op/conflict/parameter checks, top-level versus nested load, activation order and durable logs. |
| [4.8.3 Modifier Roulette](https://app.notion.com/p/3ceee8471dea8133ac5cf8f9e92c5e2a) | Existing Game Corner dependency: global add/change/remove/choose, not a separate Modifier system. No Bust; costs $1,000. |
| [12. Victory Road](https://app.notion.com/p/3ceee8471dea8195a8fedb45f0b5e268), [qualification](https://app.notion.com/p/3ceee8471dea810f932bd30a26756950), [Gates](https://app.notion.com/p/3ceee8471dea81659e12d736503dc049), [timing](https://app.notion.com/p/3ceee8471dea8143875fef20c6f1a00b), [2.7 window](https://app.notion.com/p/3e1ee8471dea8175a23adfbf55c29b72) | A base reward for every Trainer including Gym 9; after results/payouts and required procedures, before Shop. Additional rolls have distinct entitlements. Reward text controls immediate versus future timing. |
| [City](https://app.notion.com/p/3cfee8471dea817982cac39e7ce5ed55), [Identity](https://app.notion.com/p/3cfee8471dea8141887efe153622dbce), [Format](https://app.notion.com/p/3cfee8471dea8112917dc274707626b0), [Risk](https://app.notion.com/p/3cfee8471dea81a9863fef732216c46b), [Chaos](https://app.notion.com/p/3cfee8471dea8187b1a2ec5921088a83), [cross-Gate notes](https://app.notion.com/p/3cfee8471dea81c78d59f91bc004baf5) | Real dependencies on temporary facilities, Class/Perk lifecycle, private team structure, future obligations, ballots and next-Gym setup overrides. Same names can have different source-specific rules. |

This is a dependency review, not a fresh certification of all 124 Victory Road distribution rows or every child slice. The local September snapshot/catalog remain useful; V0 must reconcile live detailed pages before implementing each reward batch. Follow RULEBOOK.md source priority and explicit user rulings rather than treating older prose as current law.

## What exists now

| System | Existing implementation / evidence | Remaining gap |
|---|---|---|
| Gym Modifiers | Generic statuses, global species rules, effective team rules and timed grants are usable building blocks. No dedicated current 148-entry catalog, saturation engine, Modifier instance ledger or authoritative global Modifier command was found in the inspected JS. Game Corner labels Modifier Roulette unavailable. | Build catalog/eligibility/lifecycle and source-owned global activation; connect actual consumers. Token/global species rules are not the Modifier system. |
| Gym Events | Live Referee pending interactions, owner choices, private delivery and post-payout procedures exist. No dedicated Event catalog/Pressure/family engine or current 15-Event implementation was found. | Persistent pacing state, timed announcement/procedure queue, secret simultaneous decisions, individual Event resolvers and recovery. Existing interactionEvents are generic interactions, not evidence Gym Events are implemented. |
| Victory Road | victory-road-catalog.js: 12 Gates / 124 weighted rows; qualification, interval selection, explicit eligibility and independent Shiny logic in victory-road-runtime.js. Server-owned draft ledger, seat authentication, RNG and retry/version protection in victory-road-ledger.js and server.js. Read-only browser panel. | Server endpoint accepts only start; no live slice/reward completion. GET says rewardsAvailable:false; POST disabled unless QA draft flag set. Extra/forfeited entitlements, stage choices, applicable Reroll adapters, actual reward grants, host confirmation, undo/recovery and Shop exit remain. |
| Existing tests | 13 Victory Road model/server tests plus read-only browser scenario are documented. Inspected test definitions cover weights, stages, eligibility, authentication, retries, persistence and disabled production draws. | These are foundation tests, not reward-delivery certification. Not rerun here. Some “battle authority” tests inspect source text; their names must not be mistaken for real HTTP authorization proof. |

Code anchors: [Victory Road plan](VICTORY_ROAD_IMPLEMENTATION.md), [runtime](victory-road-runtime.js), [ledger](victory-road-ledger.js), [server](server.js), [read-only UI](victory-road-ui.js), [tests](scripts/test-victory-road.js), [server tests](scripts/test-victory-road-server.js), [browser test](scripts/test-action-locations-browser.js).

### Reuse and limits

- **Commands/persistence:** reuse room authorization, expected versions, receipts, small authoritative responses and existing durable storage. Keep heavy audit/undo details server-side, away from routine click delivery.
- **Opening/phase progression:** app.js performPhaseAdvance still performs ordinary phase changes locally; server snapshot access restricts phase edits to the host but that is not the seven-step opening protocol. Add a narrow server-owned opening boundary. Do not rewrite all phase transitions in the first checkpoint.
- **Payout inputs:** calculateGymResults/applyGymResultToPlayers/finalizeGymResults still contain client-side calculation and mutation; payout modifiers is currently an empty array. Identify/migrate the necessary authoritative settlement boundary before payout-changing Modifiers or VR entry depend on it. Do not assume host authorization makes computed outcomes authoritative.
- **Battle structure:** team-rule-context.js teamSize accounts for existing 6/7/8-member Ranger cases, not the full independent Team Lock Pool / Battle Party / per-battle Lineup model. Short Match, Long Match, Open Preparation and Late Registration need explicit work, separate from visual Battle-page redesign.
- **Temporary facilities:** all nine temporary destination types are listed implemented in temporary-action-runtime.js. Reuse their commands, costs, use caps and expiry; granting access is different from visiting. Existing VIP/service effects still require a source-by-source grant/consumer audit, not wholesale reconstruction.
- **Token effects:** reuse result adapters, target identity, protections and ledgers, but not automatic Token wrapping. An Event Clear Smog, Token Clear Smog and VR reward are distinct sources and can have different choices, costs and timing.
- **Pending results:** pending-result-authority.js currently permits host confirmation for Rebrand, Route acquisition and Game Corner claims. It does not yet include Victory Road. Extend deliberately with saved-result and response checks.
- **Series boundaries:** Event Pressure persists across Series; individual Modifier/grant lifetimes vary. series-transition-cleanup.js is deliberately allowlisted. Add declared resolvers, not blanket clearing. series-transition-preview.js already requires completed Gym 9 VR for every Trainer: do not fake completion to get past this blocker.

## Bounded foundation checkpoints

Every checkpoint stops after its acceptance; later family work is not implicit. New sources use the existing UI style: compact current decision, visible confirmation row, trainer-first browsing, hidden IDs, hidden scrollbars. Preview any genuinely new voting/draft layout before implementing it.

| ID | Exact deliverable and acceptance | Verification scope |
|---|---|---|
| F1 | Server-owned Gym-opening instance and **League Stimulus only**. Save one source/Gym identity, grant $3,000 per Trainer once, expose completion in Live Referee and prevent Action entry while its work is pending. Reconnect resumes; causal host undo preserves logs and cannot duplicate awards. Controlled QA activation only; no natural full-pool enablement. | Focused command/auth/resource tests, real HTTP retry/reload/undo, one production browser flow; phase-forgery rejection. |
| F2 | Structured 148-entry Modifier catalog and deterministic selection engine: 80/80/70/45/25/10/2% saturation, 10/6/3/1 frequency weights, load, duplicates, legal parameters, no-op and canonical conflicts. Save every draw/selection/revision. Typed eligibility providers may report unsupported; they must never call unsupported “legally ineligible.” No new effect consumers. | Table/weight boundaries, injected deterministic RNG, carryover load, immediate rule ordering and failed-selection atomicity. Live natural rollout remains unavailable until its eligible pool is fully supported. |
| E1 | All 15 Event definitions and exact Pressure/family/pacing engine. Persist growth even while ineligible; randomized evaluation order, immediate family cooldown, multiple triggers, drought/storm rules and Series persistence. Produces durable scheduled procedures, not fake completed Events. | Deterministic boundary tests and HTTP retry/reload/Series preservation. No statistical simulator or balance tuning needed. |
| F3 | Join opening stages with E1 and Modifier rules: generation before evaluation; rules apply immediately; later setup choices queue at their proper window; pre-Gym placement order last. Integrate the named Forecast/False Alarm/Surge batch from M14; other effects remain separately owned. | One controlled combined opening with restart/duplicate command, prevention/no-reset semantics and unresolved-choice progression rejection. |
| F4 | Narrow authoritative result/payout → post-payout → VR → Shop boundary, using existing results and current post-payout effects. Separate correction/undo dependencies; do not redesign battle reporting or silently recompute historical results. | Settlement/payment retry, pending Purge/Event blocking, changed results and entitlement dependency rejection, Gym 9/Series boundary checks. Scope further if inspection exposes a larger scoring-authority migration. |
| F5 | Shared battle-structure rule context for Lock Pool/Party/Lineup and private step ordering, only when the first M10/VR Format work begins. Preserve normal 6 and existing Ranger cases. | Legality/server-lock and privacy tests plus affected Token flows only. No full battle simulation. |

F2 and E1 can be developed without every effect resolver, but that does not authorize a reduced-odds production rollout. F1 can close independently of F2/E1/Classes. F4 and F5 are explicit prerequisites for their consumers, not hidden additions to F1.

F4 execution status: [F4.3 acceptance](FOUNDATION_F43_STATUS.md). **Bounded foundation accepted:** authoritative payment, dependency-aware correction and production progression gates. V/source batches still own actual reward resolution and full entitlement lifecycle; natural VR remains disabled. Test completion fixtures do not certify those consumers.

## Modifier execution inventory

[Modifier checkpoints](docs/FOUNDATION_MODIFIER_CHECKPOINTS.md) assign **all 148 live entries exactly once** to 74 bounded rows, including F1. They are scopes, not 74 estimated sessions. Most hold up to three related effects; complex procedures stand alone. This avoids an unbounded “implement Modifiers” batch.

| Family | Scope | Dependency / stopping boundary |
|---|---|---|
| M3 | Remaining immediate grants and temporary access | Existing money/inventory/acquisition adapters; grants do not activate granted Tokens. |
| M4 | Prices, cash rewards and battle payouts | Explicit price ordering and F4 for payout consumers. |
| M5 | Facility services | Modify canonical location commands, never duplicate locations. |
| M6 | Actions, opening/closing locations and visit budgets | Existing Action/visit authority; reflect only current legal choices. |
| M7 | Routes, acquisition, migration, loans and drafts | Real Route provenance, eligibility and ownership; complex random choices remain separate rows. |
| M8 | Token/Curse suppression, amnesty, inventory and transactions | Reuse accepted Token contracts; new source interactions get targeted verification. |
| M9 | Team legality and effective overlays | Server legality plus import/export/effective-set consumers; do not destroy underlying stored development. |
| M10 | Battle structure, preview and private choices | F5; dedicated UI approval where necessary. |
| M11 | Torment / live battle execution | Requires explicit enforcement agreement with the actual battle platform; website text alone is not enforcement. |
| M12 | Class identity/suppression/temporary replacement | Class lifecycle and ability work in its own milestone. |
| M13 | VR odds, Gate choice, closure and rerolls | VR entitlements/stage contract; canonical ordering when combined. |
| M14 | Forecasts, nested City Festival, Jackpot, Echo and Campaign | E1, full applicable eligibility, facility adapters and persistent carryover; Monotype Campaign belongs with Cup. |

**M15 — Modifier Roulette** follows working global add/remove/replace and enough complete eligible-pool coverage for honest live use. Verify $1,000 exact payment, saved 40/30/25/5 outcome, legal choice, undo and changed-state revalidation; do not invent a Bust or silently filter unimplemented results.

**M16 — Modifier acceptance:** all 148 dispositions and source entry points reconciled, full legal weighted pool supported, consumer enforcement and durations verified, no unexplained no-op or unresolved current authority/privacy/resource defect. External battle-enforced effects need an agreed, working enforcement surface before claiming their acceptance.

## Event checkpoints

E1 owns pacing only. Each row below is a separate procedure, not a combined Event mega-batch. All use sealed/private choices where written, durable saved RNG, authenticated owner inputs, exact-once commit, applicable undo and Live Referee progression.

| ID | Event | Completion boundary / dependency |
|---|---|---|
| E2 | Clear Smog | Five secret rival-target submissions, simultaneous reveal, overlap once, canonical permanent-development removal. Confirm the Event's response/consumption interpretation from detailed rules before coding. |
| E3 | Great Reset | One saved random reset group, league-wide eligible removal, exact before/after provenance; no player chooses category. |
| E4 | The Purge | F4 post-payout brought snapshot; absolute release, no responses or protection, retained history. Reuse Token resolver primitives with Event source. |
| E5 | Ban List | Authoritative Ban Point ballot, secret locks, ranking/cutoff and universal Ban commit. Audit current ballot authority before reuse. |
| E6 | Pandaemonium | E5 plus direct Unban procedure; Event version, not VR roller advantage. |
| E7 | City Development | Public decision procedure grants a real global Modifier/facility instance. M5/M14 source support required. |
| E8 | Draft Night | Saved shared acquisition pool, prescribed draft order, reservation/claim and no duplicate awards. Detailed pool/order must be pinned first. |
| E9 | Pokémon Auction | F4 current funds, durable lots/bids, legal bidding/order, payment and exact acquisition; unavailable Gym 9. |
| E10 | Final Cut | Saved random endangered pool, rescue/acquisition draft and exact remaining removals; locate final pool size/order rules before implementation. |
| E11 | Roster Roulette | Historical brought identities and neutral distribution, no VR roller-first advantage. Resolve fixed “30/6” wording against variable formats before coding. |
| E12 | Rival Contest | Five categories/rounds, secret submissions and votes, simultaneous reveals, 25 hidden votes through contest end, dense ranks and tied rewards. UI review first. |
| E13 | Victory Road Choice | Announcement now, deferred eligible Gate choice for base reward only; no extra complete outcomes. Requires VR base/extra separation. |
| E14 | Promotion | Shared Class choice/acquisition/loss/on-obtain lifecycle, no Event-specific Class engine. |
| E15 | Class Shuffle | Shared simultaneous Class ownership/exclusion/unique assignment and on-obtain processing. |
| E16 | Perk Shuffle | Current Perk catalog/ownership/lifecycle and same-tier non-consumable shuffle. |
| E17 | Event acceptance | All 15 procedure rows and E1 pacing closed; cross-window/restart/privacy integration, no silent removed Events or automatic host impersonation. |

## Victory Road checkpoints

Retain the existing 12-Gate/124-row foundation, not a rewrite. A weighted row is not always one distinct effect: Token Gate combines six ordinary spaces, and several names repeat with different source contracts.

| ID | Deliverable / acceptance |
|---|---|
| V0 | Reconcile each current live Gate/slice source against existing 124 weighted rows; pin eligibility, parameters, source-specific differences and exact owning batch. Fetch child details before that batch. No draws enabled by this inventory. |
| V1 | Base/extra/forfeited entitlements, saved stage transitions, pinned placement/catalog, each full roll's independent Shiny result, exactly-once progression and F4 entry/exit authority. No reward duplication on refresh/retry. |
| V2 | Reward transaction and pending choices: one simple Token grant through actual inventory command, receipt/history, reload, causal undo, saved result restoration and permitted host confirmation. Shiny recipient/unlock is a separate durable choice alongside reward. |
| V3 | Source-owned post-roll response adapter: approved Gate/slice Reroll timing, no acceptance before responses finish, repeated legal rerolls, costs, negation, saved replacement, host confirmation cannot reroll. No generic random-result bypass. |
| V4 | Reward families below in named sub-batches; maximum three straightforward slices or one complex procedure per execution checkpoint. The finite allocation is in the reward inventory. |
| V5 | Modifier/Event integrations and Game Master: normal generation replacement, eligible full Event choice, five legal Modifier options, independent three-Gym City/Action access. Requires M/E and City grants; not a foundation shortcut. |
| V6 | Live release acceptance: all weighted eligible outcomes have actual legality and resolution, all players finish base/extra rolls, correct Shop/Series transition, no hidden unsupported-outcome filtering, effect-specific player evidence and shared regression. Only then remove the normal-play draw restriction. |

Reward inventory: [Victory Road reward checkpoints](docs/FOUNDATION_VICTORY_ROAD_CHECKPOINTS.md). Priorities: Training/Token and independent City grant adapters first; Discovery/Mastery/Sanctuary/Control/Roster next as their real dependencies permit. Identity, advanced Format, Risk obligations and Chaos finish after their supporting systems.

Current VR checkpoint: [V2 accepted](VICTORY_ROAD_V2_STATUS.md), preserving [V1](VICTORY_ROAD_V1_STATUS.md) and [V0](VICTORY_ROAD_V0_STATUS.md). Saved Rebrand Token delivery and separate Shiny confirmation/forfeiture now have authoritative and player-flow evidence. Next is V3's source-owned post-roll response adapter; random production rollout remains disabled.

Do not directly fire a Token declaration for every similarly named VR reward. Automatic awards do not become player-activated paid Tokens; an award that grants an inventory Token is distinct from later using that Token. The same name does not authorize reusing target scope or response timing without source comparison.

## Dependency loops and release policy

- **Modifiers ↔ Events:** shared eligibility data is inspectable without executing either engine. Modifier rules establish the Event evaluation context; Events may later create Modifier instances. One orchestrator orders these transactions, rather than two engines recursively starting each other.
- **VR ↔ Modifiers/Events:** entitlement/selection contracts can be built independently; Game Master and global changes integrate only after those procedures exist.
- **All three ↔ Classes/Perks:** identity rows explicitly wait for canonical lifecycle/copy/on-obtain/ability support. Work on those shared systems in separate milestones before certifying dependent sources. No artificial circular “must finish everything first.”
- **Formats ↔ Events:** battle snapshots retain actual brought IDs and structure. Event roster redistribution rules still need explicit interpretation where text assumes 30 Pokémon.
- **Partial implementation is not gameplay ineligibility.** Controlled tests can inject a named effect/result. Normal random generation must not exclude an unfinished legal result and renormalize. Until full applicable support exists, keep the live feature disabled; any intentionally smaller release pool needs explicit rules approval.

## Decisions to settle when their owning checkpoint starts

No answer is required to begin F1. Do not reopen settled Token rulings.

1. Final Cut's pool sizes/draft order and Draft Night/Auction detailed procedure values are not specified fully on the fetched Event chapter. Locate linked/existing detailed rules first, then ask only what remains missing.
2. Roster Roulette's 30-Pokémon/five-groups-of-six wording versus legal altered Party sizes; do not infer padding, truncation or ineligibility.
3. Modifier Roulette Change/Remove when there is no active Modifier, and a successful saturation check with no legal candidates: inspect complete source/compatibility text, then settle any missing fallback without inventing a Bust.
4. Battle-execution-only effects such as Torment need a defined enforcement surface. Team validation cannot prove per-turn behavior.
5. New simultaneous Event and VR procedures need exact response/choice timing, tie handling and undo boundary from their own rules; generic Token timing is not permission to invent them.
6. The old VR plan assumes missing private delivery generally; Token migration now supplies private-delivery foundations. Still verify each new recipient/choice rather than declaring the entire source solved.
7. Full payout authority may be larger than a small adapter. F4 must document that scope if discovered, not expand F1 or silently accept client-computed payouts.

## Testing and completion discipline

- This review executes no suites and certifies no new gameplay. Inspection of tests is evidence of coverage intent only; retained passes remain subject to actual changed code/rules/fixtures.
- During implementation: changed-case tests first; focused HTTP and real browser flow at each effect/checkpoint completion. Preserve auth, resources, private choices, retry/reload, causal undo and immutable random outcomes.
- Shared opening/eligibility/private-delivery/settlement changes justify relevant cross-system regression. Simple grants do not justify rerunning all 1,095 Token aggregate tests.
- Measure performance only at shared integration milestones or demonstrated regressions. Small responses and bounded hot-state data are acceptance requirements; detailed selection audit belongs in durable history, not every UI payload.
- Stop at explicit checkpoint acceptance or a necessary ruling. Finish all named effects in the assigned row; do not drift to another family.
- A catalog definition, registered resolver, unimplemented placeholder or passing infrastructure test is not an effect completion claim. Add named end-to-end evidence to each row before acceptance.
- No broad simulator, new general effects framework, Battle-page makeover, live-save rewrite or wholesale testing-infrastructure rewrite is part of this plan.

