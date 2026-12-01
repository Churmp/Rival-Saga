# V2 — reward transactions and saved choices

Implementation status only; gameplay authority remains [RULEBOOK.md](RULEBOOK.md). V2 is **accepted** for the bounded first saved reward transaction and cosmetic-choice contract. Preserve [V1 evidence](VICTORY_ROAD_V1_STATUS.md). Natural random rollout remains disabled; V3 owns Reroll integration and general Class implementation remains separate.

## Implemented and focused evidence

- First supported saved outcome: Identity Gate's Rebrand Token. Internal canonical inventory grant does not activate the Token or charge Payday.
- Authenticated Trainer or host confirmation of an authoritative saved selection; stale versions, unsupported client fields and unrelated accounts rejected.
- Durable claim receipts prevent duplicate grants. Host reversal requires the original unchanged inventory Token and no subsequent Victory Road outcome; reversal preserves the selected result and reclaim preserves inventory identity.
- Pending Shiny choices remain pending after the Token grant; unresolved current post-roll windows block confirmation.
- Implemented authoritative Active Roster-only Shiny confirmation and explicit cosmetic forfeiture when no eligible non-Shiny target exists. Selection-bound retries, host-only Shiny undo, current-owner/roster dependency checks and client normalization preserve the award. Legacy snapshot guards reject cosmetic, awarded-Token and reward-log mutations.
- Latest verification: reward, entitlement and HTTP suites **23/23 passed** after Shiny confirmation and save-guard changes. Subsequent focused Shiny undo coverage **1/1 passed**, including non-host rejection, ownership dependency and preserving unrelated Shiny records. Changed JavaScript syntax checks passed. Browser verification and broader undo-path integration remain outstanding; these results do not certify those paths.
- 2026-11-21: `node --test --test-name-pattern='V2' scripts/test-victory-road-rewards.js scripts/test-victory-road-server.js` **5/5 passed**. Includes actual HTTP persisted claim, retry and host undo with natural rollout disabled. Syntax checks passed for both new runtime modules, server and both affected test files.

## Final acceptance evidence

- `artifacts/v2-integration.log`: **24/24 passed** across reward, entitlement and HTTP tests. Actual authoritative trade/undo accepts the awarded Token; dependent reward undo is blocked until transfer reversal. Generic undo cannot reverse a reward without its dedicated adapter.
- `artifacts/v2-browser.log`: **1/1 passed** through production saved-roll controls, Token collection, Shiny selection, reload, host Shiny reversal and Token reversal retaining the original selected result. No new browser errors. `artifacts/v2-reward-picker.png` was visually reviewed; styled controls, compact selection and persistent action footer replace default buttons.
- Additional focused Shiny test passed after adding Legacy retrieval preservation. Browser normalization retains the cosmetic identity; collection rows identify Shiny Pokémon. Alternate sprite artwork is not introduced by this checkpoint.
- Fixed an initial-save regression found by the browser test: an empty game has no baseline state for snapshot comparison. The final browser run includes successful game creation.
- Changed JavaScript syntax checks and documentation audit passed. Earlier evidence remains retained; no Token recertification or Class expansion.

## Locked rulings and next boundary

- User ruling: Victory Road Shiny selection is limited to the player's current Active Roster. Battle Box and inactive Legacy History are excluded from selection. Enforce this in server validation and the player picker; this does not change an already-earned Shiny's persistence through Legacy.
- User ruling: if no eligible non-Shiny Pokémon exists in the current Active Roster, forfeit the cosmetic bonus, notify the player, and allow progression. Do not bank the unlock or grant replacement rewards. The server must determine eligibility before recording this outcome.
- V3 must add the source-owned post-roll response adapter before random production draws become available. This acceptance covers a supported saved Rebrand Token outcome, not every Gate reward or live random rollout.
