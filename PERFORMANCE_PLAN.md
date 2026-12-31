# Responsiveness implementation checkpoints

Performance optimization was parked after the user accepted current responsiveness and authorized returning to B5.3; reopened Dec 30 at the user's request for game-wide click responsiveness. The engineering latency target below remains aspirational, not certified. Preserve authoritative validation, exact-once resource changes, durable acknowledgements, private delivery, complete history and undo. Existing migration evidence is retained unless a change invalidates it.

## Guardrail checkpoint — complete

User accepted current play responsiveness and authorized resuming B5.3 after this bounded checkpoint. Preserve previous passing evidence. No new optimization or broad regression run was needed.

- Repeatable measurement: `npm run test:referee-performance -- data/games/beta8.json`. The source is read-only; browser Use, draft and confirmation and real Pass/save measurements run on isolated copies. Use `--help` for scope. Existing transport assertions guard against full-state Use fetches, oversized confirmation delivery, lost history/undo and failed journal reconstruction.
- Focused invariants: `npm run test:referee-performance-contracts` covers update matching, recovery journals, archive integrity and Pass/undo. Run when these shared contracts change, not on every unrelated Token edit.
- Retained native-history baseline: Use 682 ms; explicit draft 393 ms (includes queued work); confirmation 395 ms, with 379 ms in its request. Four cache writes total 13.4 ms. Pass resolver previously ~199 ms and incremental save ~58 ms are separately measured components, not end-to-end Pass latency. Evidence: artifacts/cache-journal-reload.log and earlier performance checkpoint records. No p95 acceptance claimed.
- New Token paths reuse small authoritative command updates where available, private rollback archives, and bounded cache updates. Avoid adding unconditional state fetches, history copies, repeated normalization or full cache writes to routine clicks. New migrations must preserve durable confirmation, authorization, exact-once consumption, reload/retry and dependency-aware undo.
- Check at integration milestones, changes to shared persistence/delivery/undo, materially larger saves, or reported slow clicks. Investigate a repeatable increase of both >25% and >100 ms against the same fixture/environment, or a new full-state round trip/oversized response. A single noisy timing sample is not a failure.
- Remaining server history traversal, broader response/resolution deltas and multi-seat delivery are backlog items. Reopen only for a demonstrated regression or explicitly scheduled performance work; do not block B5.3 on the 250 ms target.

## Global UI responsiveness - Dec 30

First client-only slice (1458e02d): reuse the currency formatter, theme palette and theme-choice nodes; refresh callbacks with current player records; render closed trainer menus only when opened; avoid unchanged option-label writes; coalesce ribbon layout frames; decode shared sprite images asynchronously; align app.js preload and script URLs to prevent duplicate downloads. No gameplay or transport authority changes. Syntax and documentation audits passed; live 4173 served the matching versioned preload and script. Fresh isolated regression and measured click latency remain pending: native Git fetch failed and the connected revision was not reconstructed. Next: measure page-specific and remote-change render costs before further shared synchronization changes.


Second slice (5c4695bb): TM compatibility sets and filter context are computed once per catalog render; roster sort skips unused history scopes and name-only statistics; the full render updates the agenda once in Live Referee; SSE refresh avoids reapplying an already fully hydrated same-version snapshot that arrived during the read. No server, authority or persistence-contract changes. Verified connected main 5ba13b53 (all 140 changed blobs reconciled to cached 0dfe79c9), with app/index candidate and TM counter test overlay: the five-seat trade/stale-response/reconnect browser case passed, and all three TM Shop cases passed in normal suite order (isolated compatibility-only run failed to load the build-data fixture before assertions). Two selected Pokemon built exactly two compatibility sets for 13 rendered cards. No claim of measured end-to-end latency or deliberate race-branch coverage. Refresh only.

Third slice (a6bc4176): Action choice grids use one ID map per enhancement and lazily share one ranked roster; the Action Phase rail reuses its existing turn calculation. Ordinary Team Builder PC cards retain DOM identity only with unchanged generated markup and matching room/account/Trainer/Gym identity; loaner, private and scouting paths remain fresh, and existing lock checks still run. Three browser cases passed on connected main e90a83cb (nine changed blobs verified against the prior isolated baseline) with app/index/browser-test overlays: zero sorts for ordinary options, one sort for two Pokemon pickers, preserved option selections and owners, retained/invalidated PC DOM, Graveyard lifecycle/undo, and multiplayer stale response/reconnect. No end-to-end latency acceptance claimed. Refresh only.

Fourth slice (63ca9254): Battle history counts now use one pass over records rather than a filter per Gym; existing history links and disclosures remain mounted when counts change. Ordinary Battle Phase payout previews skip constructing the hidden Victory Road unless a previously mounted Road needs an access-scope refresh. Explicit Road refreshes remain available. Collapsed Live Referee uses private Type Package offer availability for the launcher instead of building an invisible form. Three browser cases passed on connected main efbee6eb (15 changed blobs reconciled to the prior verified baseline, then four further changed blobs verified) with app/index/browser-test overlays: real Road qualification, odds and reload, battle-history count/disclosure persistence, Fisherman training deep link, and multiplayer stale-response/reconnect. First two Road test runs exposed a browser-only payout fixture; corrected by seeding the isolated authoritative record before opening the Road. Published on later main with independent Shop cache-only index updates. No latency certification; refresh only.

Fifth slice (ad6d2a44): Victory Road retains its mounted wheel, presentation and private decision controls when qualification, actor/access scope, Gate choice, odds and relevant shell inputs match. Background reads coalesce and advance the accepted room version without rebuilding unchanged private claims; public league progress still updates. Explicit commands and changed authorization/choices retain fresh rendering. Referee target pickers share an owner roster index, retain scoped search text and restore focus/caret after the footer reparenting step. Verified on connected main e0f6b22a (15 changed blobs reconciled against prior verified tree, plus exact Road module blobs) with app/index/two Road modules/Token browser overlay: saved Gate controls and wheel survived a real unrelated Trainer balance/version update, Reroll response and reload completed, Road odds/reload and multiplayer stale-response/reconnect passed; Referee exact-target and multi-Trainer search passed on fresh same-main retry after moving focus restoration after footer layout. No server authority or persistence changes; no end-to-end latency certification. Refresh only.

## Acceptance targets

Proposed engineering budgets on the supported local setup, measured with a Beta8-sized isolated copy:

- Visible click/selection feedback within 100 ms; never show unconfirmed success.
- Routine command click-to-authoritative visible result: p95 at or below 250 ms across at least 30 samples per representative action. Record median, p95 and worst sample, cold and warm conditions separately.
- Routine commands do not require full-game downloads or rebuilds. Initial load, reconnection and stale-version recovery are separate measurements, not hidden exclusions from routine latency.
- Include Pass, declaration/confirmation, response, final resolution and one ordinary Action Phase purchase. Report multi-step chain completion separately.
- No acceptance based solely on compression ratio or tiny fixtures. Preserve authorization, private information, retries, crash/restart recovery, history and dependency-aware undo.

These are targets, not currently achieved guarantees. Network-hosted deployment needs separate measurements.

## P1 — Small authoritative command updates

First slice implemented: No Response returns a version-bound interaction/log update. Apply only against a clean matching client version and independent save baseline. Unexpected state changes, stale state or duplicate requests fall back to full reconciliation. Existing privacy projections still apply. No gameplay authority moves to the client.

Verified: browser confirms no full-state GET for the first Pass; automatic completion, Smokescreen, HTTP authorization/retries/undo and stale/dirty client fallback tests pass. This slice does not remove full server save encoding, synchronous browser cache encoding, full page rendering or other clients' refreshes. P1 overall remains open.

Live Referee Use transport checkpoint (2026-11-17): removed unconditional claim prefetch, negotiated compact declaration responses, eliminated duplicate client decoding and direct-encoded the privacy-filtered response. Large-history isolated claim-to-render ~951 ms remains above target. Next priority is small version-bound claim/draft/confirm results; preserve concurrent-change and read/write-settlement recovery.

Changed-record checkpoint (2026-11-17): claim/draft/confirm now negotiate version-bound changes; complete state is retained for recovery and privacy-scope changes. Native-history isolated samples: Use 786 ms, draft 628 ms, confirmation 2,152 ms. Claim/draft logical payloads ~3 KB; confirmation remains large because its new legacy rollback embeds previous events. Exact unchanged activity mirrors skip redundant deep copies. See latest implementation status for evidence and correction to the earlier synthetic-history benchmark. P1 latency acceptance remains open. Next: preserve declaration rollback by reference rather than copying history into each new event, then reduce remaining client normalization/cache work.

Remaining: extend the proven update contract to responses, resolution and action commands without per-mechanic ad hoc synchronization. Preserve exact privacy scope and explicit fallback. Track the version of applied state separately from mere acknowledgements where needed.

Confirmation archive checkpoint (2026-11-17): supported server-root confirmations now keep complete historical rollback rows in a private durable archive and send a reference plus the other existing rollback fields. Native-history confirmation sample fell from 2,152 ms to 552 ms; logical response ~20.15 MB to ~42 KB. Recovery/undo, privacy, retry and interrupted-commit checks pass. Existing snapshots remain readable; no archive pruning. The previous declaration rollback bottleneck is reduced, but initial capture, history scans and browser normalization/cache still prevent latency acceptance. B5.3 remains paused.

## P2 — Durable storage without rewriting old history

Storage-write checkpoint implemented and verified (2026-11-17): large games use immutable content-addressed chunks and atomic manifests. Full history/undo preserved; Beta8 migrated with a rollback backup and full equality. Actual Pass save preparation/write ~1,211 → 530 ms, but its resolver/undo capture remains ~1,176 ms; live full-state reads remain ~1.1 seconds. This is not latency acceptance.

Pass cloning/undo checkpoint (2026-11-17): actual large-copy Pass resolver/capture reduced from ~1,176 to ~199 ms, with a compact new undo record and full legacy compatibility. Save step ~351 ms remains above the complete-interaction budget by itself. Other resolvers and full-state reconstruction are unchanged.

Deferred-loading checkpoint (2026-11-17): same-file/same-manifest untouched section references bypass reconstruction and comparison. Actual isolated Pass save ~58 ms; live warm state requests ~692–728 ms versus ~1,152–1,161 ms immediately before deployment. Full-state delivery and most other command handlers remain above budget. Full server/integrity/undo/browser checks passed; end-to-end acceptance remains open.

Remaining P2 priority: eliminate repeated whole-history cloning, undo capture and unchanged-record comparisons; separate immutable historical data from frequently updated state behind the existing storage boundary. Select a bounded durable transaction/journal design before changing persistence. Acknowledge only after durable commit; checkpoint outside routine command work. Do not solve latency by deleting history, trusting client changes, or deferring an acknowledged write unsafely.

Acceptance: ordinary command writes scale with changed data, not total accumulated history. Existing saves migrate with full logical equality and rollback backup. Verify restart, interrupted commit, duplicate delivery and old/new undo. Avoid broad resolver rewrites; document any required exceptions.

## P3 — Incremental browser and multi-seat synchronization

Browser recovery journal slice (2026-11-17): accepted claim/draft/confirm deltas synchronously update a bounded local journal over a full lossless cache base. Exact reload reconstruction, interrupted writes, identity isolation and full-checkpoint fallback verified. Native-history cache processing fell from 364 to 13.4 ms over four writes. Latest confirmation sample 395 ms, including 379 ms in the request; Use remains 682 ms. Next priority is measured server history traversal/reconstruction. Normalization measured only ~5 ms and is unchanged. Overall latency and multi-seat incremental delivery acceptance remain open.

Apply authoritative changes to affected views and a durable recovery cache without rebuilding unchanged history. Share the update contract with other seats; stale/gapped delivery triggers controlled recovery. Preserve local unsaved drafts and account/game isolation. No optimistic resource mutation or private cross-seat cache reuse.

Acceptance: targeted render counts and network assertions; refresh/reconnect restores exactly the committed result; no repeated updates or stale rollback.

## P4 — Measured acceptance

On 2026-12-15, three signed-in Opera visits to Splash over Tailscale measured the Pokédex route and the first Live Ref opening. The two startup Pokédex renders took 2.56–2.60 s combined with all 1,199 cards mounted. Rendering an initial 42 cards, appending on scroll and building detailed references on demand reduced those renders to 214–224 ms combined. Using the same two-animation-frame readiness check before and after, median room opening fell from 3,998 to 695 ms and first Live Ref opening from 496 to 33 ms. A separate Chromium check reached all 1,199 unique cards, searched beyond the first batch and verified detail-dialog focus restoration.

Run the representative large-save latency scenarios and affected reliability suites. Record all budgets, failures and remaining slow paths. Resume feature migration only when routine interactions meet the agreed responsiveness requirement; implementation completion alone is insufficient.
