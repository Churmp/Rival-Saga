# City Gate — bounded implementation

Implementation status only; [RULEBOOK.md](RULEBOOK.md) governs gameplay. Source: [Notion City Gate](https://www.notion.so/3cfee8471dea817982cac39e7ce5ed55). Retain accepted Training, Discovery, Mastery and Token Gate evidence. No unrestricted natural rollout while other City rewards remain unfinished.

## Checkpoints

| Checkpoint | Scope | Acceptance |
|---|---|---|
| V4-city.1 | Award foundation and Black Market Access | Accepted: next-Gym privilege, Gym 9 carry, canonical visit, retry/reload and undo. |
| V4-city.2 | Reassignment Office, Estate Office and Fusion Lab | Accepted: source-owned grants, canonical consumers, unstable closure, costs, duration/carry and undo. |
| V4-city.3 | Vending Machine and Dragon's Den | Accepted: source grants through canonical saved-offer consumers, fixed recipient, delayed reward, closure and correction evidence. |
| V4-city.4 | Sanctions Office, Repo Office and Swap Meet | Accepted: first-place exclusion, source grants, canonical opposed-effect consumers, ownership/payment, closure and undo. |
| V4-city.5 | Department Store VIP | Accepted: canonical five-offer/free Clearance, three full-value sales, duration/carry and authoritative undo. |
| V4-city.6 | Battle Frontier VIP | Accepted: five saved offers, current-pool Rare guarantee, single-offer $5,000 credit, duration/carry and undo. |
| V4-city.7 | Route Pass | Accepted: two sequential free encounters through canonical Route opportunities, three-Gym duration/carry and whole-Action undo. |
| V4-city.8 | Bulletin Board Insider | Accepted: six saved Quests, keep three, one free reroll, ordinary lifecycle and dependent undo. |
| V4-city.9 | Pokémon Center Platinum | Accepted: free treatment, per-visit Restoration Credit/free Immunity, paid escalation, duration/carry and dependent undo. |
| V4-city.10 | Ranger Contract and Graveyard License | Accepted: canonical two-report/half-price services, boosted Destroy Value/four Rite offers, carry and dependent undo. |
| V4-city.11 | High Roller | Accepted: $5,000 visit credit, $1,500 loss credit, normal game limits, duration/carry and undo. |
| V4-city.12 | Headstart and shared duration review | Accepted: shared stacking Headstart, independent two-Gym duration, actual Series transition and all City grant duration boundaries. |
| Combined | Complete City pool and spin certification | Accepted: all 18 slices, placement weights/exclusions, normal draw, repeated Rerolls, Immunity/Payday and exact correction; retained individual production evidence. |

Each checkpoint includes focused authoritative tests plus an actual production path for newly connected rewards. Reuse accepted consumer tests where unchanged; broaden only for changed shared boundaries. Missing consumers remain explicit dependencies, never probability pruning. Read each child rule when its checkpoint starts. Catalogue Vending Machine copy reconciled to the twelve-offer rules in city.3.

## V4-city.1 — accepted

- User ruled durations begin next Gym; Gym 9 awards carry into Gym 1 of the next Series. Existing older privileges still expire at transition. Recorded in RULEBOOK.md. New victory-road-city.js grants Black Market via the existing temporary Action runtime for Gyms 1–8. Gym 9 grants remain pending-series and the authoritative Series finalizer binds them exactly once to the actual selected next Series. No assumed region order.
- Accepted reward is required, no choices/cost/visit is consumed at collection. Existing receipts, private reward delivery, snapshot protection and exact grant comparison protect retry/reload/undo. Used or changed grants block reward reversal. Existing Black Market consumer still grants one Unban Token, costs one Action, optionally charges $5,000 for an immediate Unban without protection and closes after one visit. No duplicate resolver added.
- Compact shared reward UI displays next-Gym access and visible collection. Reviewed artifacts/v4-city1-claim.png. Existing ninth-slot destination UI is reused.
- artifacts/v4-city1-integration.log: **31/31 passed** across new City cases, actual Series finalization, rewards and HTTP. Covers free award, authority/invalid choices, exact-once collection/reversal, persistence, expiry, used-grant undo rejection, paid canonical visit, deferred Gym 9 grant through full transition and exclusion of older access. artifacts/v4-city1-browser.log: **1/1 passed** for production acceptance/collection, reload and undo.
- artifacts/v4-city1-final-focused.log: **7/7 passed** including existing Black Market authority/payment/one-Action/closure/undo cases, City cases and a Vault case after correcting its discovered log-label condition. No reward mechanics changed for Vault. Earlier evidence retained; no failures excluded.
- **Stop before V4-city.2.** Black Market is accepted, not the entire City Gate. Other slices remain unimplemented in Victory Road eligibility; do not remove their weight to enable early rolling.


## V4-city.2 — accepted

- Read canonical Reassignment Office, Estate Office and Fusion Lab child pages. Existing resolvers match their permanent-development rules; connected all three reward IDs to existing temporary Action grants. Collection is free and future-dated, costs remain at visits. Three-Gym duration comes from the canonical temporary destination catalogue, including three Gyms after a deferred Gym 9 award binds to the next Series. Ordinary earlier awards still truncate at Series end. No Class migration or duplicate effect resolver.
- Existing UI displays destination-specific titles and shared next-Gym/three-visit access summary. Reviewed artifacts/v4-city2-fusion-lab.png; corresponding Reassignment/Estate captures also produced. Existing destination selection screens retained.
- artifacts/v4-city2-integration.log: **34/34 passed** across new source-to-consumer cases, city.1, existing temporary Actions and reward contracts. Each newly awarded grant was used through its actual authoritative visit command, with correct cost, one Action, development resolution and closure. Cases cover authorization, free award, retry/reload, unconsumed reward undo, used-grant rejection, 33%/50% closure boundaries, automatic third-use closure, expiry and Gym 9 carry. Existing effect-specific tests retain identity, donor release/consumption, Inheritance/Fusion legality, Haze/Clear Smog and visit undo/replay coverage.
- artifacts/v4-city2-browser.log: **3/3 passed**, one per destination, through production reward acceptance, collection, reload and host undo. Five changed JS files passed syntax. No user/runtime save touched, unresolved failures or new rulings. Earlier evidence retained.
- **Accepted; stop before V4-city.3 — Vending Machine and Dragon's Den.** Full City Gate pool remains gated until its other checkpoints are complete.


## V4-city.3 — accepted

- Read current canonical Vending Machine and Dragon's Den pages, retaining explicit prior user rulings (Data Breach at Team Preview, capped Mutation tier, impossible-offer recovery and Trial rewards at original expiry). Connected both City slices to existing source-owned grant/consumer paths. Dragon's Den maps the catalogue ID dragon-s-den to runtime dragons-den. Three-Gym/three-use availability and Gym 9 carry reuse the accepted award lifecycle.
- Vending retains twelve equally weighted offers without replacement, saved three-offer choice, no universal closure roll and its existing offer-specific rewards/followups. Dragon retains fixed random recipient, mandatory saved legal deal, post-resolution closure and delayed Trial reward. No new Reroll target or effect path introduced. Replaced stale merchandise-dispenser text in victory-road-catalog.js without changing IDs, weights or catalogue revision.
- Shared reward UI distinguishes Vending's three visits without suggesting a random closure. Reviewed artifacts/v4-city3-vending-machine.png; Dragon's Den capture also produced.
- artifacts/v4-city3-integration.log: **34/34 passed**, covering new award-to-start-to-resolve paths, saved offers through JSON reload, exact-once retries, costs/one Action, no visit consumed at reveal, closure differences, used-grant undo rejection and Gym 9 carry. Existing focused suites cover all twelve Dragon deals, Vending effect branches, saved outcome replay and delayed Trial expiry. Earlier accepted response/consumer evidence remains valid; these implementations were unchanged.
- artifacts/v4-city3-browser.log: **2/2 passed** through actual production reward acceptance, collection, reload and host undo for both destinations. Five changed JS files pass syntax. No unresolved rule conflict or failure, no runtime-save changes.
- **Accepted; stop before V4-city.4 — Sanctions Office, Repo Office and Swap Meet.** Preserve earlier evidence; entire City pool and unrestricted rollout remain pending later checkpoints.


## V4-city.4 — accepted

- Read canonical Sanctions Office, Repo Office and Swap Meet pages; preserve explicit user species-wide Sanctions ruling. Connected the three City source IDs to their existing temporary Action consumers. Added claim-time placement 2–5 validation for these first-place-excluded rewards; published generation weights unchanged. Awards are free and start next Gym, with shared three-Gym/three-use lifecycle and Gym 9 carry.
- Reused compact shared reward cards and existing trainer-first destination screens. Reviewed artifacts/v4-city4-swap-meet.png; other destination captures also produced. No parallel targeting/protection resolver or timing change.
- artifacts/v4-city4-integration.log: **34/34 passed** across source-to-consumer cases, city.1, existing temporary Actions and reward contracts. New grants were actually used through their authoritative visit commands: species-wide two-target Restrict, exact cooldown-bearing asset at canonical 25% cost, and exact active-roster swap at $4,000. One Action and post-resolution closure verified. Includes placement rejection, free collection, authorization, retry/reload, grant undo/dependency guards, closure thresholds/use cap, duration and transition boundary. Existing consumer cases preserve protection, identity/development and undo/replay checks.
- artifacts/v4-city4-browser.log: **3/3 passed** through actual production acceptance, collection, reload and host undo, using legal second-place fixtures. Four changed JS files passed syntax. No unresolved failures/rulings; no user/runtime saves touched. Earlier evidence retained.
- **Accepted; stop before V4-city.5 — Department Store VIP.** Other City upgrades and combined Gate certification remain pending.


## V4-city.5 — accepted

- Read canonical Department Store VIP: three Gyms, five Clearance offers, one free final-sale product and up to three full-listed-value Item/TM sales per visit. Added an authoritative City privilege in temporaryActionGrants, starting next Gym and using the accepted Gym 9 pending-Series binding. It is an upgrade, not an extra destination or a three-use unstable location.
- Shared upgradeActive now recognizes active Department Store City grants alongside existing Vending upgrades; Vending's following-Gym location block remains exclusive to that source. Canonical Department Store start/pricing/sale resolvers remain in use. Visits store a server-owned City grant reference, and reward reversal rejects dependent Store visits. Existing snapshot guard protects grants; visit guard now also protects that reference.
- Reused reward card and existing Store screen. Reviewed artifacts/v4-city5-claim.png. No new store tier, fee, credit or parallel shop introduced.
- artifacts/v4-city5-integration.log: **30/30 passed**, including actual City-granted Store start, five distinct offers, free Clearance with resale rejection, exactly three full-value sales, transaction/start undo and saved-offer replay. Covers three-Gym expiry, no Vending penalty introduced by City, cross-Series carry, wrong-player rejection and forged privilege/visit-source rejection; existing Store, City, Vending and reward tests pass.
- artifacts/v4-city5-browser.log: **1/1 passed** for actual production award acceptance, collection, reload and host undo. Eight changed JS files pass syntax. No unresolved failures or rulings; no live runtime data changed. Prior evidence retained.
- **Accepted; stop before V4-city.6 — Battle Frontier VIP.** Entire City pool and unrestricted rollout remain pending later checkpoints.


## V4-city.6 — accepted

- Read canonical Battle Frontier VIP. Added a three-Gym City upgrade to the existing award/runtime bridge, starting next Gym with accepted Gym 9 carry. Shared upgrade predicate maps battle-tent to battle-frontier-vip. Existing Frontier start/ready/purchase resolvers supply five saved offers, current-pool Rare guarantee and $5,000 Training Credit, consumed against one offer under ordinary credit rules. No new destination, Rare pool, cash grant or Vending penalty.
- Frontier sessions retain an immutable cityGrantId. Reward reversal requires dependent location sessions to be undone; session snapshots reject source forgery. Existing undo/replay restores exact offers and credit. Department Store's same dependency contract retained.
- Shared reward card states duration and benefits; existing Frontier screen unchanged. Reviewed artifacts/v4-city6-claim.png.
- artifacts/v4-city6-integration.log: **26/26 passed**, including City-granted Frontier start/ready, five distinct offers with a current Rare, one-offer credit exhaustion, correct cash top-up, request retries, JSON reload, purchase/start/ready undo and exact saved-offer replay. Duration, Gym 9 carry, no ninth-slot entry, no City-induced Vending penalty and source forgery covered. Existing Frontier offer-resolution suite, Department VIP, City transition and Vending tests passed.
- artifacts/v4-city6-browser.log: **1/1 passed** through actual production reward acceptance, collection, reload and host undo. Seven changed JS files passed syntax. No unresolved failures/rulings, no runtime-save changes. Earlier evidence retained.
- **Accepted; stop before V4-city.7 — Route Pass.** Full City Gate certification remains pending.


## V4-city.7 — accepted

- Read canonical Route Pass: three Gyms, two free encounters per Route Action, normal subsequent $2,500 encounters, no Extra Encounter Token creation/consumption for the allowance. Connected City upgrade to the existing Route Pass branch through shared upgradeActive. Normal duplicate/resident/Legacy/ball/resolution rules unchanged.
- Route parent/child actions carry the source City grant ID under immutable snapshot validation. Reward reversal blocks dependent live Route actions; whole-Action undo clears that dependency. Reused next-Gym duration and Gym 9 binding. No parallel encounter UI, destination or new Token path.
- artifacts/v4-city7-integration.log: **72/72 passed** across City Route Pass, Route Action/encounter and neighboring City upgrade tests. Verifies actual City-granted sequential encounters for one Action, no Tokens spent/generated, saved state, child ordering, ownership, acquisition, whole-Action undo/replay and grant dependency release. Existing Route coverage includes second-encounter Beast/Dream/Master Ball, duplicate/Legacy rules and paid Extra Encounter behavior. Duration/carry/no Vending penalty covered.
- artifacts/v4-city7-browser.log: **1/1 passed** through actual production reward acceptance, collection, reload and host undo. Reviewed artifacts/v4-city7-claim.png. Seven changed JS files pass syntax. No unresolved failures or rulings; no runtime-save changes. Earlier evidence preserved.
- **Accepted; stop before V4-city.8 — Bulletin Board Insider.** Full City certification remains pending.


## V4-city.8 — accepted

- Read canonical Bulletin Board Insider. Connected three-Gym City privilege to the existing six-Quest/keep-three Bulletin resolver through the shared upgrade predicate. Starts next Gym with accepted Gym 9 carry; no extra destination or Vending next-Gym penalty. Normal once-per-Action-Phase limit, one free reroll, quest payouts/expiration and all-three-completion reward remain unchanged.
- Bulletin sessions record cityGrantId under existing whole-session snapshot protection. Reward undo requires dependent Bulletin visits to be undone; undoing the visit releases that dependency and preserves saved quest replay. Existing quest-selection UI retained; shared reward card describes benefits. Reviewed artifacts/v4-city8-claim.png.
- artifacts/v4-city8-integration.log: **16/16 passed** across City Insider, Bulletin commands/lifecycle and neighboring City upgrades. Actual City-granted visit reveals six, requires exactly three retained before confirmation, preserves one free reroll, rejects repeat visit, survives JSON reload and replays exact original/replacement quests after undo. Duration, Gym 9 carry, source forgery, dependency release and no Vending penalty covered. Normal quest lifecycle/payout evidence retained and relevant checks passed.
- artifacts/v4-city8-browser.log: **1/1 passed** through actual production award acceptance, collection, reload and host undo. Seven changed JS files passed syntax. No unresolved failure/ruling or live data changes; earlier evidence preserved.
- **Accepted; stop before V4-city.9 — Pokémon Center Platinum.** Full City certification remains pending.


## V4-city.9 — accepted

- Connected the canonical three-Gym Platinum privilege to existing Center services, starting next Gym with Gym 9 carry. Visits retain an immutable City grant reference; dependent visits must be reversed before the reward. Existing treatment/restoration legality and Center UI remain unchanged. No additional destination or Vending penalty.
- artifacts/v4-city9-integration.log: **18/18 passed** across City Platinum, canonical Center commands and neighboring City upgrades. Verifies free Curse/Restrict treatment, separate $4,000 per-visit Restoration Credit, cash top-ups, one free Emergency Immunity without increasing paid prices, source/credit forgery rejection, service/start undo, expiry and cross-Series carry. Existing consumer evidence retained.
- artifacts/v4-city9-browser.log: **1/1 passed** through production acceptance, collection, backend reload and host undo. Reviewed artifacts/v4-city9-claim.png; eight changed JS files passed syntax. No unresolved failures/rulings or live-save changes.
- **Accepted; stop before V4-city.10 — Ranger Contract and Graveyard License.** Full City certification remains pending.


## V4-city.10 — accepted

- Read canonical Ranger Contract and Graveyard License pages. Connected both three-Gym City privileges to existing authoritative consumers, beginning next Gym with Gym 9 carry. Visits retain immutable City grant references; reverse dependent visits before reversing the reward. No extra destination, Vending penalty or parallel service implementation. Shared reward cards summarize benefits; existing service screens retained.
- artifacts/v4-city10-integration.log: **34/34 passed** across new City source-to-consumer cases, Ranger/Graveyard commands, private Battle Reports and prior Center integration. Covers all six discounted Field Services, two-report entitlement, paid accounting, retry/reload, service/start undo, boosted sacrifice value before severity brackets, four saved Rite offers and exact undo/replay. Duration, Gym 9 carry and source forgery checks pass. Existing private report timing/selection and normal sacrifice/Token/Rite consumer tests passed.
- artifacts/v4-city10-browser.log: **2/2 passed** through production award acceptance, collection, reload and host undo, one per reward. Reviewed artifacts/v4-city10-graveyard-license-claim.png; Ranger capture also saved. Ten changed JS files passed syntax. No unresolved failures or rulings; no live runtime saves changed. Prior evidence retained.
- **Accepted; stop before V4-city.11 — High Roller.** Full City pool certification and unrestricted rollout remain pending.


## V4-city.11 — accepted

- Read canonical High Roller rules. Connected the three-Gym City privilege to existing Game Corner consumers, starting next Gym with Gym 9 carry. Each visit starts with $5,000 House Credit; complete losses grant $1,500 toward another eligible unplayed game under existing rules. Normal prices, odds, once-per-visit/Gym limits and credit restrictions unchanged. Visits retain immutable City grant IDs for dependent reward undo.
- artifacts/v4-city11-integration.log: **19/19 passed** across City High Roller, Game Corner commands, Vending integrations and prior City Ranger/Graveyard cases. New source-to-consumer test follows actual Roulette start/loss into Hunt with exact credit/payment, request retries, JSON reload, no repeat loss credit/replay and reverse-order service/start undo. Closed visits cannot spend credit. Existing tests cover cash top-ups, reward outcomes and restrictions. Duration, Gym 9 carry and snapshot forgery covered.
- artifacts/v4-city11-browser.log: **1/1 passed** through production acceptance, collection, backend reload and host undo. Reviewed artifacts/v4-city11-claim.png; existing Game Corner UI retained. Eight changed JS files pass syntax. No unresolved failures/rulings or live-save changes. Earlier evidence preserved.
- **Accepted; stop before V4-city.12 — Headstart and shared duration review.** Full City certification remains pending.


## V4-city.12 — accepted

- Read canonical City Headstart: explicitly the same stacking +1 Action/next-two-Gyms effect as Training. Added City eligibility and authoritative reward support using the existing Headstart resolver, status/allowance consumer, snapshot guard and undo. City collection requires accepted landing and no supplied choices. No temporary destination grant or duplicate allowance implementation. Existing compact Headstart reward card reused.
- artifacts/v4-city12-integration.log: **18/18 passed** across City Headstart/duration review, existing Training Headstart, City award/finalization and reward contracts. Verifies source authority, accepted landing, exact-once retry, JSON persistence, independent stacked durations, exact reward undo and actual Series finalization preserving remaining Headstart Gyms. Reviewed all 17 other City slices at early-Gym, Gym 8 and Gym 9 boundaries, including one-Gym Black Market, three-Gym truncation, deferred binding to the actual next Series and no rebinding old privileges. Headstart retains its explicitly shared Training carry behavior rather than generic City access truncation.
- Initial duration test lacked the required player fixture; corrected fixture and passed, with no production workaround. artifacts/v4-city12-browser.log: **1/1 passed** through production acceptance, collection, authoritative allowance, reload and host undo. Reviewed artifacts/v4-city12-claim.png. Five changed JS files passed syntax. No unresolved failures/rulings or live-save changes; earlier evidence retained.
- **Accepted; stop before combined City Gate spin/Reroll certification.** All individual City checkpoints are accepted; combined Gate certification and unrestricted Victory Road rollout remain pending.


## Combined City Gate certification — accepted

- artifacts/v4-city-combined.log: **5/5 passed**. Classifies the complete City pool at all five placements, preserving published weights and excluding Sanctions/Repo/Swap Meet for first place. Every legal replacement retains Gate identity and the original Shiny result. All 18 rewards complete through accepted replacement, canonical claim, JSON reload, duplicate receipt and exact reward undo. Deterministic replacements enumerate every landing; a separate normal authoritative draw exercises production selection.
- Normal Gate acceptance/draw followed by two paid reward Rerolls keeps separate windows, rejects reopening the accepted Gate and blocks acceptance during responses. Only the final accepted reward is granted; both exact Reroll Tokens are consumed once. Actual Referee Immunity negates a charged City Reroll without changing the saved result or refunding Payday. Whole-use undo restores the exact Token, prior result and Payday balances once, including retry receipts.
- Retain city.1–12 production browser, source-to-consumer, persistence, duration, private service and undo evidence. This checkpoint changes tests/documentation only; no production behavior, fixture shared with previous tests, catalogue or environment changed, so no unchanged browser suite or broad regression rerun. New test file passes syntax; documentation audit passed. No unresolved failures or rule questions.
- **City Gate combined certification accepted.** All individual rewards and combined spin/Reroll flow are accepted. Unrestricted Victory Road natural rollout remains disabled for other unfinished Gates; their probabilities are not pruned. Stop before starting another Gate.
