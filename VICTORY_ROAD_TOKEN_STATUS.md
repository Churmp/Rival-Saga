# Token Gate — bounded implementation

Implementation status only; [RULEBOOK.md](RULEBOOK.md) governs gameplay. Preserve accepted Training, Discovery, Mastery and Token-system evidence. Natural rollout stays disabled while Gates are unfinished.

## Checkpoints

| Checkpoint | Scope | Acceptance / focused verification |
|---|---|---|
| V4-token.1 | Persistent wheel foundation and Normal Token | Exact 12 slots (6 normal/6 independently weighted Wildcards), placement value floors, displayed-Token uniqueness where possible, saved wheel/landing, up to two paid pre-spin Loads, normal grant/refill, response-safe Reroll handoff. Authoritative ownership, atomic costs, retries/reload, source restrictions, dependent undo and production browser evidence. |
| V4-token.2 | Token Draft | Accepted: six saved placement-weighted offers, whole-batch Rerolls, three canonical grants, production reload/undo. |
| V4-token.3 | Ditto Duo | Accepted: two canonical Ditto copies, accepted-landing validation, production collection/reload and dependent undo. |
| V4-token.4 | Token Contract | Accepted: server-priced $15,000 selection, duplicate purchases without placement floor, atomic grants, expired remainder and production undo. |
| V4-token.5 | Double Spin | Accepted: two persisted bonus spins, nested Double continuation, unchanged-wheel Rerolls, serialized collection and dependency-aware undo/replay. |
| V4-token.6 | Triple Spin | Accepted: three additional spins through shared queue, mixed nested cascades, response/retry/reload and dependent undo verification. |
| V4-token.7 | Token Vault | Accepted: eight placement-weighted offers, whole-batch Reroll, four atomic grants, cascade continuation and production reload/undo. |
| Combined certification | Full Token Gate resolution | Accepted: all six Wildcards in one persistent-wheel cascade, exact odds, collection/completion and reverse-order undo; retained per-reward response/HTTP/browser evidence. |

Unsupported Wildcard landings must remain explicitly pending for their owning checkpoints, never be removed from generation or silently converted into Normal Tokens. This permits staged normal-result verification without claiming full Gate acceptance.

## V4-token.1 — accepted for its staged scope, 2026-11-24

Fetched [canonical Token Gate](https://www.notion.so/3cfee8471dea81809417d9f1f4efaf74). Locked: twelve spaces, six normals/six independent Wildcards, no Bust, $2,500 per random Load (maximum two before first spin), persistent normal refill, placement floors $5k/$6k/$7k/$8k/$9k, Wildcard odds 30/20/15/15/10/10. Token Roulette is the reward spin itself, not a further generic slice draw.

Existing generic VR runtime intentionally rejects this selection mode. Game Corner supplies canonical Token eligibility/grant precedents, but its Action sessions and roulette settlement must not be reused as a Victory Road visit or fee. New source-owned wheel state is required; existing Referee/Reroll receipts, authoritative delivery and undo remain reusable.

User approved listed-value powers 0/1/2/3/4 by placement, and unchanged-wheel Rerolls with refill only on final acceptance. Recorded in RULEBOOK.md. Both rulings implemented; no remaining question.

- New source-owned victory-road-token-wheel.js persists twelve exact slots, normal prices/identities, six independent weighted Wildcards, pre-spin Loads and the final landing. Generation respects catalog eligibility and placement floors, avoids duplicate normal display where possible, and never drops unfinished Wildcards. Random slot selection is server-owned.
- Existing VR command endpoint supports reveal, Load, host undo-Load and wheel spin. Loads cost $2,500 atomically, maximum two before spinning; receipts prevent duplicate charges/refunds. Later balance changes block Load reversal. Gate acceptance is required; no extra generic slice draw or Action fee is introduced.
- Rerolls reuse the real Live Referee declaration/response chain and post-roll adapter. Persist exact slot IDs in replay so duplicate Wildcards/normal labels cannot change replay identity. No Reroll or rejected landing changes wheel slots. Acceptance refills exactly one slot and retains its original landing for collection. Normal Token collection uses canonical inventory grants, source provenance, request receipts, snapshot guards and dependency-aware reward undo. Wheel/Load state remains server-owned; existing small authoritative delivery is reused.
- Shared production UI reveals a compact twelve-space grid, Load count/cost, Spin, pending result, Accept/Reroll and normal collection. Host can read pending Token landings and confirm saved results; new randomness stays Trainer-owned. Reviewed artifacts/v4-token1-wheel.png.
- artifacts/v4-token1-integration.log: **51/51 passed** across wheel, VR source/HTTP/reward/catalog and Referee Reroll suites. Includes all five floors/formulas, uniqueness/composition, paid Load limits/authorization/retry/refund, first-spin boundary, unchanged repeated Rerolls, Wildcard pending behavior, normal claim persistence/dependent undo, actual Immunity/Payday response and whole-use undo restoring the exact wheel/result/Token/payment once. The focused response log separately records five passing cases; earlier passing evidence retained.
- artifacts/v4-token1-browser.log: **1/1 passed** for real reveal, paid Load and refund, saved-wheel reload, authoritative normal spin/acceptance, inventory grant, reload and undo. Normal collection uses an isolated all-normal saved-wheel fixture representing depleted Wildcards to avoid random browser retries; initial 6/6 generation, Load and response behavior are independently covered. No user/runtime save was changed.
- Initial verification exposed sampling metadata leaking into restored slots and repeat sampling inside lookup; both fixed. An editing substitution initially left old UI controls in place; syntax/browser checks caught it, final controls pass. No failure excluded. Eleven changed JS files pass syntax checks.
- **Accepted; stop before V4-token.2 — Token Draft.** Acceptance is for wheel foundation and normal collection. Wildcards remain saved pending owning checkpoints; cascading bonus-spin queues and special grants are not certified. Full Token Gate and unrestricted natural rollout remain disabled until later checkpoint certification.


## V4-token.2 — rule review started, 2026-11-24

Re-fetched canonical Token Gate: Token Draft reveals six eligible Tokens and grants three selected offers. The page specifies normal-space placement floors/weighting but does not explicitly extend them to Draft offers, nor define Reroll of the revealed draft. Two rulings are pending: whether Draft uses the normal-space floors/weights, and whether a paid Reroll replaces one selected offer or only the pre-acceptance wheel landing can be rerolled.

Retain V4-token.1 evidence. Implement after rulings: authoritative persisted six-offer selection, exact three distinct offered identities, atomic canonical grants, retries/reload, consumed/transferred-grant undo guards and actual production selection/collection/undo. Reuse existing inventory and VR receipts; no general Token rewrite. No new acceptance or changed gameplay claimed in this rule-review step.


## V4-token.2 — accepted, 2026-11-24

- User settled the two questions: use Normal Token floors/weights; a paid Reroll replaces all six offers after revealing the draft, with no return to the wheel and no individual-offer Rerolls. This is a Token Draft exception to single-Pokemon Rerolls. Notion Gate text and explicit ruling govern; recorded in RULEBOOK.md.
- Source-owned victory-road-token-draft.js samples six distinct eligible catalog Tokens using the retained placement pool/weights and rejects insufficient pools. Owner-only reveal persists offers/revision; receipts prevent repeated generation. Three distinct saved choices grant atomically via canonical inventory delivery, with source metadata, reload/retry, consumed/transferred-resource undo guards and exact-once reversal.
- Added a token-draft post-roll stage to the existing Referee source adapter, result replay and command routing. Earlier Gate/wheel stages reject once the batch exists. Reroll replaces the whole saved batch, retains wheel/landing/source, charges once and uses ordinary responses. Acceptance gates collection; completed rewards cannot reroll. Host may confirm saved outcomes but cannot generate the draft on another Trainer's behalf.
- Shared UI exposes six named choices and a three-choice counter with visible collection button. Shiny remains separate. Reviewed artifacts/v4-token2-choices.png on the visible Battle page. Fixed the shared Shiny change handler reacting to unrelated checkboxes; draft reveal/collection now have correct player-facing log entries.
- artifacts/v4-token2-focused.log: **4/4 passed**, covering all placement pools, saved generation, invalid/duplicate selections, wheel closure, whole-batch response/reload/grant/undo, actual Immunity with Payday, and whole-use undo restoring the exact prior batch, wheel, Token and payment once.
- artifacts/v4-token2-integration.log: **47/47 passed** across draft, wheel, VR source/HTTP/reward and Referee Reroll suites. The additional whole-use case was subsequently verified in the four-case focused log; unchanged integration successes retained rather than rerun.
- artifacts/v4-token2-browser.log: **1/1 passed** through actual reveal, Reroll declaration, Live Referee responses, reload during the response window, acceptance, three selections, collection, reload and host undo. Initial browser console errors exposed the checkbox/Shiny handler issue and were fixed. A visual-review navigation experiment timed out; final scenario uses the actual Battle navigation button, and both browser assertions and visible screenshot pass. No failures excluded.
- Nine changed JavaScript files pass syntax checks. **Accepted; stop before V4-token.3 — Ditto Duo.** Prior Token-wheel, Mastery, Discovery, Training and Token-system evidence retained. Remaining Wildcards/cascades and full Gate certification are still pending; natural rollout remains disabled.


## V4-token.3 — accepted, 2026-11-24

- Canonical Token Gate rule grants two Ditto Tokens as an intentional Victory Road source. Uses existing unpurchasable Ditto catalog entry and canonical inventory grant; normal weighted Token eligibility remains unchanged and does not include Ditto.
- Authoritative collection requires an accepted Ditto Duo landing and rejects supplied choices. Atomically grants two distinct inventory identities with canonical definition/source provenance, no charge or immediate activation. Existing receipts prevent duplicate grants/refunds; consumed/transferred/changed copies block undo. Reuses unchanged wheel acceptance/refill and response guarantees.
- Shared reward card displays 2 Ditto Tokens with collection, independent Shiny and host undo controls; reviewed artifacts/v4-token3-claim.png. Removed unsupported-Wildcard notice only for this implemented reward.
- artifacts/v4-token3-integration.log: **29/29 passed**, including the new Ditto-specific case and affected normal-wheel, Token Draft, reward and HTTP suites. Covers acceptance/authorization/choice rejection, distinct copies, source-only availability, unchanged balance, persistence, replay, snapshot guard and dependency-aware exact-once undo.
- artifacts/v4-token3-browser.log: **1/1 passed** through production acceptance, collection of two copies, reload and host undo. First run timed out in the post-reload UI read; the fixture now explicitly awaits authoritative state loading before reopening saved rewards. Final browser flow and console checks pass; no gameplay failure excluded. Four changed JS files pass syntax checks.
- **Accepted; stop before V4-token.4 — Token Contract.** No new ruling required. Earlier passing evidence preserved; other Wildcards/cascades and combined Gate certification remain pending.


## V4-token.4 — rule review started, 2026-11-24

Fetched current Notion Token Gate (edited 2026-11-24): Token Contract grants $15,000 immediate-use Token Credit; unused credit disappears. It does not specify whether normal-space placement floors apply to chosen purchases, nor whether multiple copies of a Token can be purchased. Requested those two rulings before implementing catalog/quantity validation.

Planned bounded contract: accepted exact Token Contract landing, server-priced selection totaling at most $15,000, atomic canonical inventory grants with no player-cash conversion or carryover, source-owned receipt/persistence and dependency-aware exact-once undo. Reuse shared selection UI with visible remaining credit/confirmation and production claim/reload/undo evidence. Preserve V4-token.1–3 evidence; no full roulette or shop refactor. No acceptance claimed yet; stop before Double Spin.


## V4-token.4 — accepted, 2026-11-24

- User settled pool/quantity rulings: no placement floor; repeated eligible purchases permitted subject to explicit limits; credit never becomes cash/carryover. Current canonical purchasable Token catalog has no per-type ownership/purchase caps; unpurchasable, retired, disabled and invalid-price entries are excluded. Rules recorded in RULEBOOK.md.
- Source-owned victory-road-token-contract.js validates the accepted exact landing, canonical prices, safe integer quantities, one cart row per Token and the $15,000 ceiling before mutation. Canonical grants commit atomically with saved spent/discarded credit metadata and selected quantities. Duplicate copies have separate identities; no cash or inventory credit is issued. Empty selection explicitly discards all credit. Existing receipts, source guards and consumed/transferred-resource dependent undo are reused; reversal restores the pending reward, never refunds cash.
- Production UI supplies searchable quantity cards, prices, bounded scrollbar-free scrolling and visible remaining/expiring credit and confirmation. Shiny stays separate. Reviewed artifacts/v4-token4-claim.png. No separate shop visits, purchase fees or activation rules introduced.
- artifacts/v4-token4-integration.log: **32/32 passed**, including three new Contract cases plus affected Ditto/Draft/wheel/reward/HTTP suites. Covers below-floor fifth-place eligibility, duplicate purchases, full/partial spend, retired/unpurchasable rejection, overspend/forged prices/invalid quantities, unauthorized claim, no mutation on rejection, persistence/retry, no cash change, snapshot guard and dependent exact-once undo.
- artifacts/v4-token4-browser.log: **1/1 passed** through accepted Contract, two Restrict copies ($10,000 spent, $5,000 discarded), unchanged cash, collection/reload and host undo. Six changed JS files pass syntax checks. A scripted UI text edit initially failed syntax validation and was corrected before browser verification; no test failures excluded.
- **Accepted; stop before V4-token.5 — Double Spin.** No remaining current-scope ruling or failure. Prior evidence retained; cascades and remaining rewards/full Gate certification remain pending.


## V4-token.5 — accepted for its staged scope, 2026-11-24

- Source-owned victory-road-token-cascade.js persists the root bonus queue and exact child rolls on the same refilled twelve-slot wheel. Double Spin adds two additional spins; each child must finish responses, acceptance and collection before the next spin. Nested Double consumes its queued spin and adds two. Children have no new Gate/Shiny draw. Root completion remains blocked while any queued/active reward remains.
- Existing VR endpoints, Live Referee Reroll responses and reward handlers are reused. Queue operations require current authoritative entitlement, owner authorization and existing progression guards; corrections are host-only. Retry receipts prevent duplicate queue additions. Undo requires later rewards/spins and Rerolls to be reversed first. Removed active child rolls remain archived with their exact wheel/results/windows, so reissuing a reversed bonus spin replays saved randomness rather than drawing again. No live user save was modified.
- Production UI shows remaining bonus spins and Spin again, or the outstanding reward, with host correction controls using existing shared styling. Reviewed artifacts/v4-token5-queue.png.
- artifacts/v4-token5-integration.log: **63/64 passed initially** across Double, Contract, Ditto, Draft, wheel, source adapter, HTTP, rewards, Referee Reroll and entitlements. The one failure was an outdated/random fixture assuming every Wildcard was unsupported; it could now land on implemented Double Spin. Changed it to explicitly select still-unimplemented Triple Spin. artifacts/v4-token5-wheel-final.log: **4/4 passed** after that fixture-only correction; the other 60 passing cases remain valid. No production failure excluded.
- Five Double-specific tests cover queue serialization/completion, nested Double, exact-once claim and host reversal, saved replay, stale entitlement rejection, pending-response acceptance rejection and actual bonus Reroll resolution without queue consumption or early refill. artifacts/v4-token5-browser.log: **1/1 passed** for two production bonus spins, accepted rewards, reload and reverse-order host undo. The browser uses an isolated depleted-Wildcard wheel for deterministic normal children; nested Double is verified in the focused authoritative test. Ten changed JS files pass syntax checks.
- **Accepted; stop before V4-token.6 — Triple Spin.** Triple Spin and Token Vault still remain explicitly pending if landed on; their completion and full Token Gate combined certification belong to later checkpoints. Earlier evidence retained. No unresolved current-scope ruling.


## V4-token.6 — accepted for its staged scope, 2026-11-24

- Triple Spin now adds three additional Token Gate spins through the accepted Double Spin queue. Its exact accepted landing is required; no inventory Token or extra Gate/Shiny roll is created. Each child finishes before the next draws from the updated twelve-slot wheel. Mixed Double/Triple chains consume one pending spin and add only that landing's two/three spins. Existing authorization, request receipts, source provenance, completion gates and archived-result undo/replay are reused.
- Production reward card displays three additional spins and the existing remaining-count/Spin again controls. Reviewed artifacts/v4-token6-queue.png. No new UI layout, endpoint or state delivery path.
- artifacts/v4-token6-integration.log: **44/44 passed** across the parameterized Double/Triple queue cases, wheel, Draft, Ditto, Contract, rewards and HTTP suites. Includes three-spin completion, same/mixed nested bonuses, exact-once claim/refund, dependent correction, replayed saved results, current entitlement rejection and actual Reroll responses without consuming a queued spin or refilling early. Earlier passing source/Referee/entitlement evidence remains valid; those shared implementations did not change.
- artifacts/v4-token6-browser.log: **1/1 passed** through production Triple collection, three bonus rewards with reloads, completion and reverse-order undo. The isolated browser fixture uses a depleted-Wildcard wheel for deterministic normal children; focused authoritative tests cover mixed cascades. No user/runtime save touched, console failures or unresolved test failures. Six changed JS files pass syntax checks.
- The pending-Wildcard test now explicitly selects Token Vault, since Triple is implemented; no probability or unsupported-result behavior was removed. **Accepted; stop before V4-token.7 — Token Vault.** Full Gate certification remains pending; earlier evidence retained.


## V4-token.7 — rule review, 2026-11-24

Fetched current Notion 12.3.4: Token Vault reveals eight eligible Tokens and grants four. The explicit placement-floor/weighting and post-reveal whole-batch Reroll ruling names Token Draft only. Asked whether Vault inherits both rules before choosing its generation pool or Reroll behavior. No production changes or tests run; accepted evidence retained.

Bounded implementation once settled: parameterize the existing saved Token selection flow for eight offers/four grants, retain owner-only generation, source/response guards, exact-once grants, cascade settlement and dependent undo. Reuse compact offer grid and visible selection count/confirmation. Verify focused pool/selection/response cases and a production reveal, selection, reload and undo scenario. Stop at Vault acceptance before combined Gate certification.


## V4-token.7 — accepted

- User approved Token Draft placement floors/weighting and one Reroll replacing all eight offers. Recorded in RULEBOOK.md. The existing source-owned draft module now selects eight/four for Vault and retains six/three for Draft. Uses existing private saved offers, post-roll response stage, exact-once canonical grants and dependent undo; revealing closes earlier wheel stages. Bonus queues settle only after collection. No new endpoint or general-system refactor.
- Shared compact UI displays eight offers, four-selection count and collection action; whole-batch acceptance/Reroll remains separate. Reviewed artifacts/v4-token7-choices.png. Internal IDs stay hidden.
- artifacts/v4-token7-integration.log: **45/45 passed** across Vault, Draft, Double/Triple queues, wheel, rewards and HTTP. Five Vault cases cover placement pools, distinct offers, invalid/duplicate selections, authorization, retry/reload, whole-batch Reroll, Immunity negation, Payday payment/whole-use undo and Vault inside a bonus queue. Existing passing unrelated evidence retained.
- Production browser Vault scenario passed in artifacts/v4-token7-browser.log: eight offers, real Reroll responses, four selected grants, reload and undo. Initial Vault and neighboring Draft browser attempts exposed fixture reload synchronization: explicit authoritative-load waits now precede reopening saved panels. Draft rerun passed in artifacts/v4-token7-draft-browser-final.log. No production failure excluded or unresolved. Seven changed JS files pass syntax checks. No user/runtime saves modified.
- **Accepted; stop before combined Token Gate certification.** All individual Token Gate reward checkpoints now accepted; combined certification and unrestricted natural rollout are not claimed here.


## Combined Token Gate certification — accepted

- artifacts/v4-token-combined.log: **2/2 passed**. One authoritative integration scenario resolves Triple → Double → Draft → Ditto → Contract → Vault on the same twelve-space wheel. Confirms only the accepted slot refills, queue counts and completion gates, 12 granted Tokens with unchanged cash, JSON reload checkpoints, duplicate request receipts and full reverse-order reward/spin correction restoring the original inventory. All five removed children remain archived for exact replay. Deterministic legal landings isolate the combined path; random generation itself is covered separately.
- The second case verifies published Wildcard weights 30/20/15/15/10/10 and both boundaries of each weighted interval. No source was removed or probability pruned. Existing V4-token.1 evidence covers initial six/six composition, paid Load generation/limits, placement floors/weighting, unchanged-wheel Rerolls and normal grants.
- Retained V4-token.2–7 evidence covers each actual production path, private saved results, response/Immunity/Payday behavior, safe retries, reload and dependent undo. Latest affected integration was 45/45; Vault and neighboring Draft browser scenarios passed after fixture synchronization correction. Double/Triple production continuation evidence remains valid. No unchanged broad suite or browser scenario rerun: this checkpoint changed only the combined test and status documentation, not production behavior.
- **Token Gate combined certification accepted.** No current Token Gate rule conflict or unresolved failure. Unrestricted Victory Road natural rollout remains disabled for other unfinished Gates; this acceptance does not certify them or change their odds. Stop here before starting another Gate.
