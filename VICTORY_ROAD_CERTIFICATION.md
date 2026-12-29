> **Authority: IMPLEMENTATION STATUS**
> Verification and remaining work only. [RULEBOOK.md](RULEBOOK.md) governs gameplay.

# Victory Road final certification

Current: **Victory Road certification closed. V6.2 accepted December 11, 2026**, following V6.1 on December 10. All twelve Gates have individual-source and combined spin/Reroll acceptance, plus the completion/progression evidence below. Older chronological statements about unfinished Gates or globally disabled draws are superseded by this record. This is not blanket certification of Classes, Perks, Events or Modifiers.

## Retained Gate evidence

| Gate | Accepted source and combined evidence |
| --- | --- |
| Training | [V3 final acceptance](VICTORY_ROAD_V3_STATUS.md), [individual rewards](VICTORY_ROAD_V4_STATUS.md) |
| Discovery | [Combined spins](VICTORY_ROAD_V3_STATUS.md), [individual rewards](VICTORY_ROAD_V4_STATUS.md) |
| Mastery | [Combined spins](VICTORY_ROAD_V3_STATUS.md), [current single-result Reroll changes](VICTORY_ROAD_MASTERY_STATUS.md) |
| Token | [Token status](VICTORY_ROAD_TOKEN_STATUS.md) |
| City | [City status](VICTORY_ROAD_CITY_STATUS.md) |
| Sanctuary | [Sanctuary status](VICTORY_ROAD_SANCTUARY_STATUS.md) |
| Control | [Control status](VICTORY_ROAD_CONTROL_STATUS.md) |
| Roster | [Roster status](VICTORY_ROAD_ROSTER_STATUS.md) |
| Format | [Format status](VICTORY_ROAD_FORMAT_STATUS.md) |
| Risk | [Risk status](VICTORY_ROAD_RISK_STATUS.md) |
| Chaos | [Chaos status](VICTORY_ROAD_CHAOS_STATUS.md), including Game Master consumers |
| Identity | [Identity status](VICTORY_ROAD_IDENTITY_STATUS.md), including resolved Class Shuffle undo regression |

These records retain their exact production, protection, lifecycle, private-choice and undo boundaries. Reuse the evidence unless a relevant change invalidates it; no need to replay every reward to close the remaining cross-Gate work.

## V6.1 — normal production entry and full-pool readiness: accepted

- Reconciled the twelve-Gate / 124-weighted-row inventory. Every generic positive-weight outcome returns an explicit live eligibility decision at all five placements. Only explicit ineligibility filters a result; surviving relative weights are unchanged and probabilities renormalize. Token's bespoke persistent wheel retains its separate accepted certification.
- Ordinary starts pass complete live-pool readiness for every placement, without the draft flag, forced Gate, preseeded spin, or browser-supplied eligibility. Five representative Gate intervals preserve the published Gate odds. Initial exploratory execution also passed all Gate intervals; the retained suite limits repeated expensive readiness work to five starts because interval selection already has accepted catalog coverage.
- Unresolved readiness fails before RNG or persisted entitlement consumption. A failed start leaves the saved game unchanged. No partial wheel silently discards an unknown source.
- HTTP verifies explicit seat ownership (including host denial), stale-version rejection, concurrent exact retries, one base entitlement, a fresh read and no second base roll. Repeat start returns the original Gate/Shiny result without further randomness.
- Chromium verifies **Start base roll → saved Gate → reload → Accept Gate → normal reward draw → reload → Accept reward**. The Token-wheel branch is supported if randomly landed. This test does not claim collection of every random reward; the retained Gate-specific tests own that evidence. Acceptance alone grants nothing.
- Removed the unused hardcoded `rewardsAvailable:false` API field. `qualification`, saved choices and authoritative command validation remain the actual availability contract. No gameplay, RNG, history, undo or save transport was changed.

Evidence:

- `artifacts/vr-v6-entry-integration.log`: **5/5 passed** (three cross-Gate model cases, two HTTP cases).
- `artifacts/vr-v6-entry-http-final.log`: **2/2 passed** after removing obsolete metadata; supersedes those HTTP cases only.
- `artifacts/vr-v6-entry-browser.log`: **1/1 passed** with normal production readiness; `artifacts/vr-production-entry.png` shows the saved reward controls.
- JavaScript syntax checks passed for the server, certification fixture and changed tests. Documentation audit recorded separately in `artifacts/vr-v6-entry-docs.log`.
- Initial `vr-v6-entry-unit.log` / `vr-v6-entry-pools.log` failure was a new test expectation comparing original probabilities with renormalized eligible probabilities. Corrected the assertion to check unchanged weights and the legal total; production selection was correct. No unresolved failure was excluded.

## V6.2 — completion, progression and correction: accepted

Closed the cross-Gate checkpoint using accepted source evidence, focused integration and actual production browser controls. No gameplay ruling or server authority change was needed.

### Fixed player-flow gap

Earned extra rolls were source-bound and usable through the authoritative endpoint, but the page only displayed their count. Added **Start extra roll** beside the existing controls, using the exact saved entitlement and a stable retry request. It stays disabled while the player's preceding reward, Shiny, response or Token cascade remains unfinished. A forfeited base is now displayed as zero, without hiding earned extras. Double clicks cannot launch a second roll; the server remains the authority. Updated the UI script version for cached clients. Existing theme components are reused; no internal IDs are displayed and no full-state request was added.

### Acceptance mapping

| Requirement | Evidence |
| --- | --- |
| Real base/extra completion and forfeiture | New Gym 2 and Gym 9 scenarios use authoritative starts, accepted spins and real reward grants, not fabricated completed-roll fixtures. Three Trainers resolve four rolls while one base is forfeited. Extra entitlement IDs, independent Shiny, exact inventory identities and duplicate receipts are checked. |
| Pending decisions and host permissions | Actual Shiny completion blocks the next roll and Shopping; pending responses, Purge and post-payout Events retain their gates. HTTP confirms host acceptance of a saved spin/result, response completion, seat-specific private reads and rejection of forged state/extra grants. Gate-specific owner-choice and paid Reroll evidence is retained. |
| Progression and cross-Series | Browser enters Shopping only after all rewards and Shiny finish, then reloads there. Model checks cover Gym 2 and Gym 9 next-Gym/Series guards after real completion. F43 HTTP and Series preview guards pass. Accepted Loan Shark, City, protection, Class and other source-specific Series lifecycle evidence remains in the Gate records. |
| Correction and integrity | Browser undoes Shiny and reward, restores exactly the prior inventory, reclaims identical award IDs, and confirms Shiny again. Integration covers retry/reload, source-bound forfeiture, payout undo/repay, later dependency rejection, private ledger protection and history retention. A started random outcome still blocks payout reversal; undoing the grant does not erase its known roll or permit a free redraw. |
| Final failure review | No unresolved Victory Road certification failure remains. The recorded Identity Class Shuffle undo and saved-opening fixture failures were already closed by Identity combined certification. General Class/Perk/Modifier work recorded by other chats remains with those owners and is not relabeled as a Victory Road failure or silently certified. |

### Verification performed

- `artifacts/vr-v6-completion-focused.log`: **2/2 passed**, real multi-entitlement completion/correction and Gym 2/Gym 9 progression.
- `artifacts/vr-v6-completion-integration.log`: **19/19 passed**, relevant entitlement, reward, payment correction and post-payout integration.
- `artifacts/vr-v6-http-final.log`: **5/5 passed**, reward retry/undo, host spin confirmation, extra/forfeiture/private readback and forged escape rejection.
- `artifacts/vr-v6-browser-final.log`: **3/3 passed**, extra-roll UI including forfeited base and double click/reload; reward/Shiny correction through Shopping; retained V6.1 normal start/spin flow rerun because the shared UI changed. `artifacts/vr-extra-controls.png` visually reviewed; compact existing toolbar styling and hidden internal identifiers retained.
- Syntax checks passed for changed JavaScript; documentation audit in `artifacts/vr-v6-final-docs.log`.
- Initial new test failures were fixture/harness issues: the model lacked a finalized payment ID required by the post-Shop transition guard, and the browser clicked phase advance without confirming the existing modal. Both were corrected without weakening production guards. The extra-roll control omission above was the actual production defect found and fixed.

Total this checkpoint: **26 automated integration cases and 3 browser scenarios passed**. Earlier accepted Gate/source, Token, performance and V6.1 evidence remains retained; no blanket replay was performed. Runtime saves were untouched.

### Original completion checklist — satisfied

Acceptance:

1. Base and earned extra rolls resolve once; forfeiture consumes only the intended base entitlement. One player's pending roll cannot be bypassed by starting another. Independent Shiny choices remain correctly tracked.
2. Pending response/owner-choice stages survive reload and block premature completion. Host confirmation can finish a saved result within its existing permissions, without choosing hidden results or rerolling another seat.
3. Shopping/next-Gym/Series progression stays blocked by genuine pending obligations and succeeds once they finish. Gym 9 and cross-Series source durations retain their accepted contracts.
4. Reward and payout/source correction preserve exact grants, identities, private delivery, history and dependency-aware undo. No duplicate entitlement, grant or Reroll charge on retry.
5. Review recorded outstanding failures against this boundary; close actual current failures or assign unrelated source work explicitly. Publish a final handoff with the retained evidence and limits.

Testing scope was focused missing scenarios, relevant entitlement/post-payout/undo integration at completion, and production browser flows through completion and the next phase. Existing Gate Reroll/protection/collection suites were reused rather than replayed solely for the certification label.

Completion rule met: V6.2's checks plus the retained Gate evidence close current Victory Road certification. No required checkpoint remains here. New speculative combinations go to a backlog; future sources and unrelated Class/Perk/Modifier/Event rollout retain their own acceptance requirements. Certification preserves each reward's documented scope and is not a promise that no future QA defect can exist. Stop at acceptance.
