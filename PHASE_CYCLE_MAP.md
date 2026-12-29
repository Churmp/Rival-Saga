> **Authority: IMPLEMENTATION ARCHITECTURE**
> Source-backed phase map and proposed implementation structure. This does not amend gameplay rules. Conflicting timing remains OPEN until clarified; do not implement one side silently.
> Implementation labels reflect the dated review below and are not current alpha status. Use [Alpha completion matrix](ALPHA_COMPLETION_MATRIX.md) for current readiness.

# Rival Saga phase cycle and effect insertion map

Reviewed September 30, 2026; payout timing clarified October 1, 2026. Planning only: no gameplay code changed.

## Scope and source status

The base loop comes from Notion Chapter 2; class lifecycle from Chapter 9; Event windows from Chapter 10; Modifier ordering and structural exceptions from Chapter 11; Perk triggers from Chapter 8; Series transition from Chapter 13. [Retrieved source excerpts](docs/PHASE_CYCLE_NOTION_SNAPSHOT.md) preserve the relevant text. Connector responses carry September source timestamps; this map records what was returned, not a claim of independently verified later edits.

Steven resolved payout timing (C1) and Pre-Gym ordering (C2) on October 1, 2026; the local timing rules and Notion cycle pages now reflect those rulings. Modifier setup timing (C3) is also agreed: rulesets activate immediately by default; choices/setup resolve in their designated window unless written rules require earlier resolution. The [rulebook source-priority policy](RULEBOOK.md) still applies.

Design status: the underlying sourced rules are identified below; the proposed queue/data design is PROPOSED. Implementation status is separate: WORKING / PARTIAL / MISSING reflects the inspected code and existing verification, not new full-cycle QA.

## Base loop

```mermaid
flowchart TD
  A[Pre-opening Class lifecycle when due] --> B[Incoming pending work and Gym-start effects]
  B --> C[Modifier generation]
  C --> D[Event evaluation]
  D --> E[Opening setup and immediate Events]
  E --> F[Pre-Gym decisions and preparation Control]
  F --> G[Action turns and location operations]
  G --> H[End-of-Action procedure]
  H --> I[Team Building and Team Lock]
  I --> J[Sabotage and required revisions]
  J --> K[Preview timing, permitted reveals and team adjustments]
  K --> L[Rival Battles and reporting]
  L --> M[Finalize results]
  M --> N[Resolve reward and payout-input effects]
  N --> NP[Calculate and pay Battle Payout]
  NP --> O[Remaining End-of-Battle effects and required post-payout Events]
  O --> P[Victory Road]
  P --> Q[Shop Phase]
  Q --> R[Gym-end effects, expiry and cleanup]
  R --> S{Gym 9?}
  S -->|No| A
  S -->|Yes| T[Series transition or Saga completion]
  T -->|Next Series| A
```

The diagram shows the normal path. All three initial timing clarifications are agreed; explicit effect exceptions still apply. These boxes are processing stages, not a demand for a separate page or manual host button for every stage.

## Transition and ownership table

“Server” below is the intended authority, not a claim that every current transition is server-owned. A player owns their choices; the server validates and commits them. Host administration does not grant private data.

| Stage | Entry and acting party | Inserted work / completion gate | Information | Current implementation |
| --- | --- | --- | --- | --- |
| Pre-opening Class lifecycle | New Saga or due Class lifecycle; affected player controls ordinary own rolls | Initial Classes before Series 1 Gym 1; free Gym 1/5 rerolls; lifetime replacement; finalize ownership then on-obtain work before continuing. Ordering between coincident free and forced rerolls needs exact source/ruling before implementation. | Class ownership is separate from ability-specific private choices | PARTIAL: class data/UI exist; full authoritative lifecycle not verified |
| Incoming pending / Gym-start effects | Outgoing cleanup finished; server identifies due sources | Resolve scheduled work, grant recurring resources, update due Class age and carryover state at the prescribed boundary. No ordinary Control interruptions during procedures. | Public progress, recipient-only private choices | PARTIAL: individual expiry/trigger paths exist; unified ordered transaction missing |
| Modifier generation | Opening state established; server RNG | Carryover load, saturation loop, eligibility, legal parameters and instance records. Engine-facing rules affect later rolls. Rulesets activate immediately unless explicitly delayed; choices/setup resolve after Event evaluation unless written rules require earlier resolution. | Announce legal public Modifier state; keep private targets private | MISSING: complete current catalog/engine integration |
| Event evaluation | Active engine-facing Modifiers established; server RNG | Pressure growth/recovery and eligible randomized checks; persist which Events fired and when they must resolve. More than one may fire. | Public announcements do not reveal private submissions | MISSING: current Pressure engine and routed procedures |
| Opening setup / immediate Events | Opening rolls recorded; server schedules, relevant players decide | Resolve targets, setup, immediate Events and nested on-obtain effects. A post-payout Event is scheduled here, not executed early. No unresolved required setup may leak into Actions. | Per-procedure visibility; simultaneous reveals require all submissions | MISSING as a unified system; reuse existing effect resolvers |
| Pre-Gym decisions / preparation Control | Opening setup complete; eligible player acts | Optional decisions, declarations and response chains use previous-Gym placement, first through fifth, unless explicitly overridden; Gym 1 uses established initial order. Existing consecutive-pass rule applies to preparation Control. | Current actor and waiting state public; private choices remain scoped | PARTIAL: Control/provisional timing exists; expanded opening sequence unfinished |
| Action turn decision | Player has an eligible turn/Action | Control remains open before accepted destination commitment. Provisional declarations resume this same decision if withdrawn. | Public destination decision status | WORKING for tested commitment/provisional paths; broader phase authority PARTIAL |
| Accepted location operation | Server accepts commitment; current player resolves | Apply cost, outcome, choices, grants, visit triggers and any regained Actions before finding the next decision. Finish all pending work. Native Actions do not create response windows. | Public results except explicitly private information | PARTIAL: substantial location runtime; older writes and listed feature gaps remain |
| End-of-Action procedure | All Action entitlements and operations settled | Mandatory work, then eligible ordered optional offers such as Honey; resume acquisition if an offer creates it. Enter Team Building once only after completion. | Player-specific offers with public waiting state | PARTIAL: Honey and dedicated paths exist; general boundary scheduler unfinished |
| Team Building | End-of-Action complete; each assigned Trainer edits | Legal grants/drafts, early snapshots used by perks, format checks. Optional early Party Lock under Open Preparation. | Private by default; only explicit earlier reveals become public | WORKING ordinary drafts/validation; Modifier exceptions MISSING |
| Team Lock | Last required Trainer confirms Ready in linked Team Building | Freeze server-validated sets together and enter Sabotage automatically. All required submissions and explicit exceptions such as Counter Team must settle before progressing. | Lock progress public; ordinary team identities and sets hidden | WORKING ordinary server lock; conditional submission ordering MISSING |
| Sabotage | Required locks exist; legal actor declares | Apply legal effects and scoped repairs; wait for every required revision/operation. Ordinary Control remains closed. | Hidden teams remain hidden; affected player receives repair instructions | WORKING scoped set confirmation; full effect/membership coverage PARTIAL |
| Preview timing and reveal | Sabotage and required repairs settled | Apply current reveal policy, Preview effects and structural adjustments. Hidden Information removes normal disclosure, not the timing window. | Identity, Item-only, Moves/Ability/Item or private grants as explicitly permitted | WORKING ordinary atomic Preview and Ranger reports; Modifier-aware policies MISSING |
| Post-Preview preparation | Preview reached; affected players choose | Final Party from larger pool → replacements → Gym-wide lead → per-battle lineup. Insert final-team-dependent Class effects at their written point. Exact Report ordering relative to these steps is not assumed. | Some choices secret until simultaneous reveal | PARTIAL: Ranger Reserve works; generic larger-pool/replacement/lead workflows MISSING |
| Rival Battles / reporting | Legal ready lineups; battle participants report | Before-battle choices, battle outcomes, KO/stat tracking and after-battle triggers. Final results wait for required records/decisions. | Battle disclosures follow current information rules | PARTIAL: schedules/reporting exist; full authoritative commands and format integration unfinished |
| Results / End-of-Battle / payout | Required battles complete; server calculates, players resolve legal choices | Finalize results; resolve reward/payout-input effects including applicable Momentum; calculate and pay; resolve remaining End-of-Battle and required post-payout work before Victory Road. General End-of-Battle timing defaults to after payment unless explicitly overridden. Record finalized inputs rather than reading mutable later state. | Public results; private offers handled separately | PARTIAL: current result application combines several operations |
| Required post-payout work | Payout available; scheduled participants act | Purge Event uses just-used Parties; Auction uses current cash. Resolve required procedures before Victory Road. Do not conflate the Purge Event with a Purge Token. | Event-specific secret/visible stages | PARTIAL individual post-payout paths; full Event routing MISSING |
| Victory Road | Results, required end work and payout complete | Base reward plus additional rolls; deferred Victory Road Choice changes base Gate selection only. Resolve all required rewards before Shop. | Source-specific choices and public rewards | PARTIAL catalog/qualification/draft ledger; live reward settlement MISSING and disabled |
| Shop | Victory Road fully settled; players spend | Shop-start effects, purchases, eligible quest progress and Shop-timed effects. Shop is still the outgoing Gym and costs no Action. | Normal product/inventory visibility rules | WORKING tested purchasing; complete phase gate/effect integration PARTIAL |
| Gym-end cleanup | Shop closes; server with required player choices | Pending Gym-end work → expiration → cooldown/duration advancement → remaining cleanup. Never expire End-of-Gym quests before Shop. | Public progression, private retained data remains scoped | PARTIAL: scattered cleanup functions, not one complete authoritative boundary |
| Series/Saga transition | Gym 9 completed normally | Finalize standings/tiebreaks and Series points at prescribed result timing; retain final Shop, then carryover selection, temporary resets, Battle Box growth/shuffle and new Series. At Saga end skip next-Series-only work. | Private selections follow their own reveal policy | PARTIAL legacy progression; full Chapter 13 procedure not verified |

Sources: [cycle/opening](https://app.notion.com/p/3ceee8471dea8131a9edd3072cc3410a), [timing priority](https://app.notion.com/p/3ceee8471dea81ed9dd1e0cfa007034b), [Shop](https://app.notion.com/p/3dfee8471dea8124843ef9846b81c2f7), [between Gyms](https://app.notion.com/p/3ceee8471dea810dac38d1450bf761d6), [Classes](https://app.notion.com/p/3d6ee8471dea8114b965d13d8e668f89), [Series transition](https://app.notion.com/p/3ceee8471dea815e85cfc43b5d988dd2). Working claims are bounded by [implementation status](IMPLEMENTATION_STATUS.md).

## How effects attach to this cycle

Do not create one separate Class phase, Perk phase or Modifier phase. The source's written timing determines its insertion point.

| Effect behavior | Where it belongs | Concrete source examples |
| --- | --- | --- |
| Recurring boundary grant/choice | Named opening/end procedure | Mr. Beast/Dreamer inventory grants; Elite Sponsor money; Tax Collector opening target |
| Persistent rule adjustment | Queries used during ordinary operations | Route Regular price; City Pass discount; Item Clause legality; Income Perk payout |
| Optional declared action | Source's legal window, then pause/resume its parent operation | Coaching, Forced Retirement or Rebrand; activation permissions must come from full source text |
| Event-triggered reaction or grant | Exact event occurrence, not the next convenient phase | Vulture on recoverable release; Badge Master at win threshold; Public Transit when third different non-Route location qualifies |
| Information disclosure | Specific audience/fields at its specified checkpoint | Scouting Report after Lock; Open Books at Preview; Ranger report during Preview |
| Inserted structural checkpoint | Inside the existing phase | Open Preparation adds identity-only Party Lock/reveal and returns to building |
| Special team structure | Separate pool, Party and battle lineup selection | Late Registration 8→6; Free Agency replacement; Short Match 4v4 |
| Deferred Event | Announced when triggered, executed in its later window | Auction after payout; Victory Road Choice at each base reward |
| Chained ownership change | Finish change, then on-obtain effects, then resume parent | Rebrand, Promotion and Class Shuffle |
| Delayed lifetime/carryover | Explicit expiry/revalidation boundary | Class Age; Rule Echo; Monotype Campaign across Series |

Examples are insertion-point evidence, not a declaration that those effects are implemented. Perk examples come from [Chapter 8](https://app.notion.com/p/3e1ee8471dea8103893ee8eaeeef1f45); Modifier examples from [Chapter 11](https://app.notion.com/p/3dcee8471dea8199a86efedb47f06a53); Events from [Chapter 10](https://app.notion.com/p/3dcee8471dea81bfb5c3ef142cc67f2e).

### Shared-window ordering

Notion 2.9 specifies, when order matters: information/reveal → removal/cleanup/prevention → permanent transformations → additions/grants/temporary overlays → player-ordered decisions. Same-bracket ties without a specific rule use randomized order, and later resolutions use updated eligibility. This is not permission to ignore an effect's explicit earlier/later timing.

The implementation should persist the chosen order and outcomes once. Reloading must not reroll tie order or reopen finished offers. Prevention can suppress only the prohibited portion; unusual combinations are not automatically hard conflicts.

**Still to reconcile:** local mandatory-before-optional boundary rules versus these brackets when both could apply to the same procedure. Do not assume every optional reveal jumps ahead of mandatory work; capture the exact case before requesting a ruling.

### Structural and visibility exceptions that the foundation must allow

- **Team Lock Pool, Battle Party and Battle Lineup are distinct.** Normal equality of sizes does not justify one hardcoded six-Pokémon structure.
- **Open Preparation:** reveal identities before finished sets lock, then resume building. It is not ordinary Team Preview and must not leak unfinished sets.
- **Hidden Information:** retain Preview timing but omit its normal reveal. Effects requiring revealed targets miss timing; effects not requiring that information may choose blind.
- **Partial Preview / Open Books / Open Teamsheets:** disclosure is field- and Pokémon-specific, not one global “everything public” switch.
- **Counter Team:** changes who submits/reveals before whom. It cannot be implemented by simply requiring all five ordinary locks first.
- **Post-Preview:** finalize Party, resolve replacements, lock mandatory lead, choose per-battle lineups. Ranger services and effects must declare which collection they use.
- **Snapshot-dependent effects:** Underdog Story fixes standings at Battle start; later standings cannot change its eligibility. Close Game and Last Place Luck can affect Momentum before its payout calculation.
- **Rocket Grunt:** on-obtain supply, Action-location trigger and final-team-dependent levels are different hooks. The fetched Class page abbreviates supply details and points to the source compendium; do not infer its remaining handling from that summary.

These examples establish architectural requirements now. Implementing all of them is later effect work, except where an Action feature directly depends on them. [Modifier source](https://app.notion.com/p/3dcee8471dea8199a86efedb47f06a53), [Perk source](https://app.notion.com/p/3e1ee8471dea8103893ee8eaeeef1f45), [Rocket Grunt source](https://app.notion.com/p/3d6ee8471dea811c8707c38c63c8718c).

## Proposed shared procedure record

Reuse the effect matrix for effect eligibility/resolution and the visibility matrix for audience/fields. Add phase attachment metadata rather than duplicating effects in a second engine:

- Source definition ID and owned instance ID; Saga/Series/Gym identity and rules version.
- Trigger/checkpoint, occurrence identity, mandatory/optional flag and usage limit.
- Affected Trainer versus decision controller; they can differ, as with Rebrand.
- Eligibility check, priority bracket, persisted tie order and dependencies.
- Required snapshot inputs: standings, just-used Party, declared targets or original price.
- Public waiting/progress record plus separately authorized private choices/results.
- Status: queued, waiting for player, resolving, completed, skipped or no longer eligible; reason attached.
- Parent operation and resume checkpoint; one successful commit for outcome, usage/cost, history and progression.
- Duration, expiration/revalidation hook and undo/correction policy.

The scheduler determines what must happen next. Live Referee displays the appropriate player's part. Unsupported required work must block with a specific reason rather than disappear or be marked successful. Passive modifiers normally alter an operation's rule query without manufacturing a player prompt.

## Timing clarification decisions

| ID | Conflict / question | State |
| --- | --- | --- |
| C1 | Finalize results → reward/payout-input effects → calculate and pay → remaining End-of-Battle and required post-payout work → Victory Road. General End-of-Battle effects default to after payment unless explicitly overridden; post-payout costs/transfers use paid balances. | AGREED — Steven, October 1, 2026; local timing and Notion 2.2/2.6/2.7 updated; runtime still PARTIAL |
| C2 | Pre-Gym decisions, including preparation Control, use previous-Gym placement, first through fifth, unless explicitly overridden. Gym 1 retains established initial order. | AGREED — Steven, October 1, 2026; Notion 2.2/2.3/2.9 and local timing aligned |
| C3 | Immediate ruleset activation by default; choices/setup after Event evaluation unless written rules require earlier resolution. | AGREED — Steven, October 1, 2026; Notion 2.2/2.3/11.A aligned; implementation remains MISSING |

Further detailed checks, not assumed rulings: coincident forced/free Class rerolls; normal Perk Offer decision placement when several thresholds are crossed; relative timing of Ranger reports and legal post-Preview alterations; precedence of mandatory/optional classification versus priority brackets. Check detailed sources and actual interactions before expanding the question list.

## Code findings and immediate scope

Inspected `app.js` `gymPhases`, `nextPhaseTarget`, `performPhaseAdvance`, result/payout application, and the current command modules. This was a static mapping pass, not new gameplay QA.

- The broad state list is `start`, `action`, `battle`, `battle-results`, `shop`; Victory Road and other stages are nested flow states. That representation need not dictate UI or rules.
- Phase progression and portions of payout/cleanup still mutate client state and save it; the existing lock, Sabotage confirmation and Preview commands are narrower server-owned exceptions.
- Current result application awards points, Perk entitlements, Momentum and cash together; it also resets Gym-9 Badge/purchase counters there. Chapter 13 keeps the final Shop before transition resets. Split these responsibilities during lifecycle implementation; do not silently change them in this planning pass.
- Current shared team visibility uses a small set of “revealed steps.” Hidden/partial/early disclosure needs an explicit policy per field and Pokémon before those Modifiers can be enabled.
- The present code does not contain the complete current Modifier saturation/Event Pressure integration. A placeholder or phase label is not a working engine.

**Next bounded work:** specify the server-owned opening/Action-boundary scheduler and its tests. Start with the Action path and existing effects. Preserve the later hooks without implementing every catalog entry before completing Actions.

## References

- [Implementation roadmap](TODO.md)
- [Retrieved cycle source excerpts](docs/PHASE_CYCLE_NOTION_SNAPSHOT.md)
- [Modifier implementation/logging specification](https://app.notion.com/p/3deee8471dea8138b2ebc7ee682e94c8)
- [Visibility and reveal matrix](VISIBILITY_AND_REVEAL_MATRIX.md)
- [Existing timing rules, with the conflicts noted above](TIMING_AND_PHASES.md)
- [Current implementation evidence](IMPLEMENTATION_STATUS.md)
