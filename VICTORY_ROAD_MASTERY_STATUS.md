# Mastery Gate — bounded implementation

Implementation status only; [RULEBOOK.md](RULEBOOK.md) governs gameplay. Training and Discovery Gate acceptance and earlier Token evidence are retained. Natural rollout remains disabled while Gates are unfinished.

## Checkpoints

Standing Reroll policy: one Token replaces one selected Pokemon's selection; every other selection stays fixed. Apply this to subsequent Pokemon-based reward checkpoints.

Reuse the existing [reward inventory](docs/FOUNDATION_VICTORY_ROAD_CHECKPOINTS.md); no general Class or Perk migration.

| Checkpoint | Deliverable | Completion and focused verification |
|---|---|---|
| V4-mastery.1 | Move Injection; Almost Any Ability | Exact owned target, canonical injection legality, permanent grant, authoritative production choices, reload/retry, snapshot guard and dependent undo. Accepted below. |
| V4-mastery.2 | Inheritance | Accepted below: atomic donor release/recipient identity, production choices, reload/retry, suppression/removal and dependent reversal. |
| V4-mastery.3 | Experimentation | Accepted below: persisted three selections, single-Pokemon Rerolls, production grant and undo. |
| V4-mastery.4 | Move Draft | Accepted: eight distinct legal moves per chosen Pokemon, single-Pokemon Rerolls, authoritative grant/reload/retry/undo. |
| V4-mastery.5 | Ability Draft | Accepted: four distinct legal Abilities per target, selected-Pokemon Reroll, production grant/reload/retry/undo. |
| V4-mastery.6 | STAB Technique | Accepted: exact target, Type-matching legal move choice, permanent grant and production reload/undo. |
| V4-mastery.7 | DNA Splice | Accepted: active donor traits, permanent additive grants, atomic donor release, production persistence and dependent undo. |
| V4-mastery.8 | Tera Crown | Accepted: permanent exact-Pokemon all-Tera access, team permissions, production claim/reload and dependent undo. |
| V4-mastery.9 | Masterpiece | Accepted: either injection free or both for $5,000, authoritative choices/payment, production reload and exact-once refund. |
| Mastery combined certification | Gate reward spin and Reroll | Accepted: all ten predicates/placement weights, production spin/Reroll responses, negation, reload and causal undo; individual delivery evidence retained. |

Fetch detailed rules at each owning checkpoint; do not infer unresolved draft, cost or timing rules from these planning labels. Every reward requires its own production browser scenario. Run changed-case tests first, relevant shared integration at completion, and broader checks only for changed shared guarantees. Stop after each authorized checkpoint.

## V4-mastery.1 — accepted, 2026-11-23

- Canonical Notion fetched: [Mastery Gate](https://www.notion.so/3cfee8471dea81adb233eb103414d7be), [Move Injection](https://www.notion.so/3cfee8471dea8192a42df9505d02ae91), [Almost Any Ability](https://www.notion.so/3cfee8471dea8126b6ceef248a74135d), and [Customization & Identity](https://www.notion.so/3ceee8471dea8125a6c5f131101992b2). Permanent exact-Pokemon grants; shared Standard/Apex policy uses Natural Tier, not invested Battle Tier; Wonder Guard is forbidden. No separate VR banlist or Frontier purchase is introduced.
- `victory-road-mastery.js` owns target/choice validation and grant creation. Reuses the authoritative development transaction/patch, persisted receipts, source identity, private readback, snapshot guard, logging and dependent undo. Existing consumers receive canonical permanent `moveGrant` / `abilityGrant` buffs. No resource charge or new random sub-roll. Only these two Mastery predicates are enabled; unknown rewards still block the combined draw rather than change probabilities.
- Shared compact reward UI presents owned Pokemon followed by searchable legal customization choices, a selected-choice summary and visible confirmation. Shiny remains independent. Screenshots reviewed; existing Training flow preserved.
- `artifacts/v4-mastery-focused.log`: **3/3 passed**, covering both real reward claims, authorization/forged choice rejection, exact identity, Natural Tier/Apex/forbidden pools, persistence, receipt retries, snapshot guard, resource preservation and dependent undo.
- `artifacts/v4-mastery-integration.log`: **37/37 passed**, including those three cases and affected Training, rewards and HTTP boundary tests. `artifacts/v4-mastery-browser.log`: **2/2 passed**, one production choice/claim/reload/undo flow per reward. `artifacts/v4-mastery-shiny-neighbor.log`: **2/2 passed**, Move Injection with Shiny/undo plus the affected Action Replay picker. Eight changed JavaScript files pass syntax checks.
- **Accepted; stop before V4-mastery.2.** No unresolved failure or required ruling. This accepts saved reward delivery, not full Mastery Gate spins or unrestricted natural rollout. Earlier Training/Discovery/Token evidence remains valid.

## V4-mastery.2 — accepted, 2026-11-23

- [Inheritance's detailed Notion rule](https://www.notion.so/3cfee8471dea814abd25e725e82f7f75) fetched: release one Pokemon and give another its complete move/Ability identity as a permanent buff. Native access returns under Haze suppression or Clear Smog removal. Retained user ruling includes added donor access with original lifetimes.
- New source-owned handler validates two distinct available owned Active Roster identities, reuses `inheritance-capture.js`, replaces an earlier Inheritance, releases the donor normally, and synchronizes ownership indexes. Both Pokemon changes commit in one existing authoritative reward transaction; no Estate fee or Action is charged. Completed Battle records remain historical evidence and are not rewritten. Record-local logs and the reward log retain provenance.
- Reuses saved reward authorization, request/choice binding, retry and reload, development snapshot guard, ordinary release authority guard, and exact-record dependent undo. Reversal restores both original records and ownership indexes; later recipient/donor changes block it. Donor-first/recipient-second shared grid shows an explicit release summary and visible confirmation. Screenshot reviewed.
- `artifacts/v4-inheritance-focused.log`: **1/1 passed**, covering real reward claim, invalid/same/rival targets, added permanent/temporary access, recipient native-access replacement, lifetime expiry, Haze, Clear Smog, release guard, retries, historical team preservation and dependent undo. Initial test failures were malformed Haze status and an untargeted fixture move grant; corrected to canonical `hazeCurse` and exact donor grant identity. No gameplay failure was excluded.
- `artifacts/v4-inheritance-integration.log`: **38/38 passed**, including the focused case and affected Mastery/Training/reward/HTTP contracts. `artifacts/v4-inheritance-browser.log`: **1/1 passed**, actual donor/recipient selection, confirmation, reload and host undo. Nine changed JavaScript files pass syntax checks. Earlier V4-mastery.1 and Training/Discovery/Token evidence retained.
- **Accepted; stop before V4-mastery.3 — Experimentation.** No unresolved ruling or current-scope failure. Mastery's combined spin certification and unrestricted natural rollout remain pending.

## V4-mastery.3 — accepted, 2026-11-24

- User settled the Reroll unit: replace one Pokemon's six-option selection per Token. The same revised rule replaces one offered Pokemon for Draft Pick, Rare Sighting and Swarm; remaining options stay fixed and exclusions apply. Earlier whole-batch expectations are superseded only for these sources. Lottery Pick, Missing Piece and Candy Jar retain their respective contracts.
- Experimentation now supports authoritative three-target preparation, persisted two-Ability/four-move selections, selected-result Reroll through the Live Referee, acceptance, three permanent grants, Shiny handling, retries and dependent reward undo. Reuses canonical Silph legality and Natural Tier pools, the existing private post-roll adapter, receipts, development patch and snapshot guard. No training visit, Action or fee is introduced.
- Selection index is validated before consumption, bound into the command receipt and saved response payload, and included in the RNG replay key. Resolution/replay cannot change untouched options. Empty pools reject without spending. Older pending multi-option Rerolls without a selected index require owner selection through a recovery control; they do not silently reroll everything, consume another Token, or reopen responses. Completed historical outcomes remain untouched.
- `artifacts/v4-experimentation-integration-final.log`: **71/71 passed**, covering Experimentation, revised Discovery rewards, Mastery, shared rewards/HTTP, and affected Victory Road/Route/Rebrand post-roll contracts. Includes real Referee passes/automatic resolution, exact-once whole-use Token refund, negation preservation, indexed receipt binding, legacy selection recovery, persisted grants and reward undo. `artifacts/v4-experimentation-final-focused.log`: **3/3 passed** before the final integration run.
- `artifacts/v4-single-reroll-browser-final.log`: **5/5 passed** — Draft Pick, Rare Sighting, Lottery Pick, Swarm and Experimentation through production Reroll/response/acceptance, grant, reload and undo. Experimentation selects the middle result and verifies both untouched selections exactly. Its final choice screen was visually reviewed. Seventeen changed JavaScript files pass syntax checks.
- Initial verification failures were superseded missing-index Swarm expectations, quoting in the new browser fixture, a stale fixture version after real Referee passes, and the recovery command hitting the ordinary pending-interaction guard. Corrected all; no current-scope failure excluded. Prior unaffected evidence retained; changed whole-batch evidence replaced by the final logs above.
- **Accepted; stop before V4-mastery.4 — Move Draft.** No unresolved ruling. Mastery combined spin certification and unrestricted natural rollout remain pending.

## V4-mastery.4 — accepted, 2026-11-24

- [Move Draft's detailed Notion rule](https://www.notion.so/3cfee8471dea810c9584eefabba51f10) fetched: choose up to three Pokemon, generate eight injectable moves each, and permanently add one chosen move per Pokemon. Reuses canonical Natural Tier legality with no separate banlist. User reaffirmed single-Pokemon Rerolls for ongoing implementation.
- Extended existing customization handling: one to three distinct available owned targets, eight unique legal moves each, saved identity/order, receipt validation, result acceptance and atomic permanent grants. Reroll replaces only the selected target's eight moves; no target swapping after seeing options. Shared exact-once consumption/refund, response, replay, privacy, snapshot and undo contracts retained.
- UI reuses the Pokemon grid, grouped move choices and visible confirmation. `artifacts/v4-move-draft-focused.log`: **2/2 passed**, including one-to-three target generation, uniqueness, invalid targets, actual Referee resolution, selected-only replacement, negation, recovery, whole-use refund and persisted reward undo.
- `artifacts/v4-move-draft-integration.log`: **52/52 passed** across affected customization, Pokemon rewards, Mastery, reward/HTTP and Victory Road post-roll contracts. `artifacts/v4-move-draft-browser.log`: **1/1 passed** through generation, reload, middle-target Reroll/responses, acceptance, grant, reload and host undo; both untouched selections compared exactly. `artifacts/v4-move-draft-neighbor.log`: **1/1 passed**, Experimentation's affected shared flow. Screenshot reviewed; eleven changed JS files pass syntax checks.
- **Accepted; stop before V4-mastery.5 — Ability Draft.** No unresolved current-scope failures or ruling. Earlier unaffected evidence preserved; full Mastery Gate spin certification and natural rollout remain pending.

## V4-mastery.5 — accepted, 2026-11-24

- [Ability Draft's detailed Notion rule](https://www.notion.so/3cfee8471dea81419c5fc2bcb0052d6b) fetched: choose up to three Pokemon, generate four allowed injected Abilities each, permanently grant one chosen result each. Uses existing Natural Tier Standard/Apex legality and forbidden-Ability filtering without a separate banlist.
- Added bounded configuration to the existing customization draft implementation. One to three distinct available owned Pokemon, four unique legal Ability choices per Pokemon, persisted selections and exact identities, single-Pokemon Reroll via the Live Referee, acceptance and atomic permanent grants. Untouched selections remain identical; no target swapping after generation. Reuses receipts, private source delivery, snapshot protection, selected-index replay, exact-once Token refund and dependent reward undo.
- Shared draft UI displays four Ability choices per Pokemon with visible confirmation; final screenshot reviewed. `artifacts/v4-ability-draft-focused.log`: **2/2 passed**, source command lifecycle plus one-to-three target generation, uniqueness and pre-RNG rejection. `artifacts/v4-ability-draft-integration.log`: **54/54 passed**, including affected Experimentation/Move Draft, Pokemon reward, Mastery, shared reward/HTTP and post-roll cases.
- `artifacts/v4-ability-draft-browser.log`: **1/1 passed**, actual target selection, generation, reload, middle-target Reroll, Referee passes/resolution, unchanged neighboring selections, acceptance, grant, reload and host undo. Eleven changed JavaScript files pass syntax checks. Earlier unaffected evidence retained.
- **Accepted; stop before V4-mastery.6 — STAB Technique.** No unresolved failures or additional rulings. Mastery combined spin certification and unrestricted natural rollout remain pending.

## V4-mastery.6 — accepted, 2026-11-24

- [Detailed Notion rule](https://www.notion.so/3cfee8471dea8103abd7d4fb26ebfdfa) fetched: permanently teach one Pokemon any allowed move matching either of its Types. Direct choice, not a random draft; no new Reroll stage or STABMons format permission.
- Reuses the canonical Frontier STAB pool, current committed species Types and Natural Tier injection restrictions. Exact owned available target and selected move validate before the existing permanent development transaction. Shared receipt, source authority, snapshot guard, Shiny and dependent undo retained. Searchable move grid and visible confirmation reuse accepted UI.
- Focused verification exposed an existing shared catalog-key bug: STAB and category filtering used compact keys against hyphenated move catalog IDs, omitting multiword moves. Corrected those two lookups to the canonical identity key. No probability or gameplay rule change.
- `artifacts/v4-stab-focused.log`: **1/1 passed**, both Types, off-Type rejection, multiword moves, Natural Tier/Apex restrictions, committed species changes, authorization, persistent exact grant, retry/snapshot and dependent undo. `artifacts/v4-stab-integration.log`: **48/48 passed**, including affected Frontier, Mastery, Training, reward and HTTP cases. `artifacts/v4-stab-browser-final.log`: **1/1 passed** through real target/move choice, confirmation, reload and host undo after the shared lookup fix. Screenshot reviewed; eight changed JS files pass syntax checks.
- **Accepted; stop before V4-mastery.7 — DNA Splice.** No unresolved failures or rulings. Earlier unaffected evidence retained; shared filtering evidence refreshed above. Full Gate certification/natural rollout remain pending.

### Retained Experimentation generation checkpoint (superseded by acceptance above)

- Fetched [Experimentation](https://www.notion.so/3cfee8471dea81cb9ee5f77d8090a2ea) and [Training Offers](https://www.notion.so/3ceee8471dea81d2a8d7dabaf20f6ae8): choose three Pokemon; generate two Abilities and four moves for each using Silph Co. R&D; choose one result per Pokemon.
- Asked whether one Reroll replaces one Pokemon's six-option selection or all three selections. Do not assume the answer or enable production routing before it is settled.
- Added isolated `victory-road-experimentation.js` generation using the existing Silph legality pools: distinct owned available targets, per-selection uniqueness, Natural Tier restrictions, complete target validation before RNG. `artifacts/v4-experimentation-generation.log`: **2/2 passed**; both new files pass syntax checks. No production code path changed; earlier evidence retained.
- Not accepted. Remaining: durable source-bound choices, appropriate Referee Reroll unit/response/acceptance, permanent grant transaction, undo, UI and effect-specific production browser verification. Resume from this foundation after the ruling; do not rerun unchanged generation evidence.


## V4-mastery.7 — accepted, 2026-11-24

- Fetched [DNA Splice](https://www.notion.so/3cfee8471dea810d8eaec3ce12f75c73). User explicitly includes currently active added traits, including temporary ones: the selected move and Ability become permanent. Recipient retains its existing identity. No random result or Reroll stage.
- Source-owned handler validates two distinct available owned Active Roster Pokemon and current donor access. Both permanent canonical grants and ordinary donor release commit atomically through existing reward transactions, ownership synchronization, logging, receipts, persistence, snapshot guards and dependent undo. Existing historical Battle teams remain unchanged.
- Shared UI presents donor/recipient grids, searchable traits, a release summary and visible confirmation. Reviewed production screenshot: artifacts/v4-dna-splice-choices.png. Readback and reward/Shiny routing use existing contracts.
- Fixed a directly relevant shared access gap: Inheritance's early return hid separately added move/Ability grants. It now retains those grants alongside inherited identity; focused DNA/Inheritance coexistence and existing team-access checks pass. No general Class/Perk migration.
- artifacts/v4-dna-integration.log: **45/45 passed** across Mastery (including two DNA cases), Training, rewards, HTTP and team access. Covers unauthorized/forged targets, inactive trait rejection, exact release/grants, temporary-to-permanent conversion, native identity, Haze/Clear Smog, persistence, retries, ownership indexes, snapshot protection and dependent/exact-once undo.
- artifacts/v4-dna-browser.log: **1/1 passed** through production donor/recipient/trait choices, confirmation, persisted donor release/two grants, reload and host undo. Repeated after the shared access correction, not as an unchanged audit. Ten changed JavaScript files pass syntax checks. Earlier unaffected evidence retained.
- **Accepted; stop before V4-mastery.8 — Tera Crown.** No unresolved current-scope failure or ruling. Mastery combined spin certification and unrestricted natural rollout remain pending.


## V4-mastery.8 — accepted, 2026-11-24

- Fetched [Tera Crown](https://www.notion.so/3cfee8471dea81efbf97c640261a94bf): choose one Pokemon and permanently allow all Tera Types. Reuses canonical clearable teraCrown buff and existing team-permission consumer. No inventory item, fee or random/Reroll stage.
- Added exact owned available Active Roster selection to the existing Mastery transaction, readback, eligibility, reward logging and Shiny routing. Shared compact picker and visible confirmation reused; production screenshot reviewed (artifacts/v4-tera-crown-choices.png).
- artifacts/v4-tera-integration.log: **42/42 passed** across Mastery, Training, rewards and HTTP. Tera-specific coverage verifies every supported Type, invalid Type and unrelated Pokemon rejection, authorization/forged choices, permanence across Gyms, Haze suppression, Clear Smog removal, persistence/retries, snapshot protection and dependent/exact-once undo.
- artifacts/v4-tera-browser.log: **1/1 passed** through actual saved-reward selection, confirmation, reload and host undo. Seven changed JavaScript files pass syntax checks. No shared permission consumer changes required; earlier passing evidence retained.
- **Accepted; stop before V4-mastery.9 — Masterpiece.** No unresolved current-scope failure or ruling. Combined Mastery spin certification and unrestricted natural rollout remain pending.


## V4-mastery.9 — accepted, 2026-11-24

- Fetched [Masterpiece](https://www.notion.so/3cfee8471dea8132a0f4d040430fe920): free Move Injection or Almost Any Ability, or $5,000 for both on the same Pokemon. Reuses canonical Natural Tier customization legality and permanent grants; no random/Reroll stage.
- Source handler validates exact owned target and traits; rejects insufficient funds before mutation. Combined grant/payment commits in the existing reward transaction. Saved payment patch and request receipts support exact-once charge/refund, persistence and dependent undo. Later Pokemon or balance changes block reversal; authoritative snapshot guards protect grants/payment. Free modes require no funds.
- Shared picker shows three priced modes, searchable choices and visible confirmation. Production screenshot reviewed (artifacts/v4-masterpiece-choices.png); Clear choices uses secondary-button styling.
- artifacts/v4-masterpiece-integration.log: **45/45 passed** across Mastery, Training, reward and HTTP contracts. Three specific cases cover free move, free Ability and paid pair, invalid/unauthorized requests, insufficient funds, unchanged state on rejection, persistence/retries, dependency guards and exact-once refund.
- artifacts/v4-masterpiece-browser.log: **1/1 passed** through paid production selection, confirmation ($6,000 to $1,000), reload and host undo (back to $6,000). Eight changed JS files pass syntax checks. The old unresolved-catalog assertion was superseded: all Mastery predicates now exist; the all-ineligible fixture correctly fails with No legal slice. Final integration has no excluded failure.
- **Accepted; stop before combined Mastery spin/Reroll certification.** All individual Mastery rewards are implemented; combined certification and unrestricted natural rollout remain pending. Earlier unaffected evidence retained.


## Mastery Gate combined certification — accepted, 2026-11-24

- All ten Mastery reward predicates are defined. Verified full catalog weights at all five placements and replacement into every reward while preserving Gate, Shiny result and uncollected gameplay state. Individual Mastery reward delivery, single-Pokemon draft Rerolls, private choices, costs and undo retain their accepted V4-mastery.1–9 evidence.
- artifacts/v3-mastery-focused.log: **3/3 passed**. Actual Immunity negates the declared reward Reroll without changing its result or charging Payday again; whole-use undo restores the exact Token, saved result and payment once, with replay receipts preserved.
- artifacts/v3-mastery-integration.log: **29/29 passed** across source-owned spin and HTTP boundary suites. Covers shared source/owner identity, acceptance, retry/persistence and response boundaries alongside the new Mastery cases. Earlier unchanged reward suites were not rerun.
- artifacts/v3-mastery-browser.log: **1/1 passed** through production saved Mastery Gate acceptance, authoritative reward draw, Reroll declaration, Live Referee display, reload while responses block acceptance, Demo-seat passes, automatic resolution, replacement acceptance and persisted reload. Individual V4 production collection evidence supplies the subsequent reward-specific delivery checks.
- Both changed test files pass syntax checks. No production code or gameplay rule changes were needed; no failing scenario was excluded.
- **Accepted; stop here.** No unresolved current-scope failures or rulings. This closes Mastery's combined spin/Reroll checkpoint, not unrestricted natural rollout across unfinished Gates. Earlier Training, Discovery and Token evidence is retained.

See [combined source-owned certification](VICTORY_ROAD_V3_STATUS.md) for the retained Training/Discovery boundaries.
