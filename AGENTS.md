# Repository Guidelines

## Project Structure & Module Organization

Rival Saga is a single-page web app with a lightweight local Node backend.

- `index.html` defines the app shell and static markup.
- `app.js` contains most client-side gameplay, UI rendering, state migration, and backend sync logic.
- `server.js` serves the site, stores local game data, and exposes `/api` routes.
- `styles.css` contains global theme and component styling.
- `shop-data.js`, `pokemon-balance-tiers.js`, and `silph-data.js` are data modules loaded by the browser.
- `assets/` stores static images and UI assets.
- `data/` stores local backend saves such as `data/games/`; treat these as local runtime data, not source fixtures.
- `RULEBOOK.md` is the canonical gameplay-rules entry point; follow its source-priority order.
- `IMPLEMENTATION_STATUS.md` records verified behavior and known gaps without creating rules.
- `ARCHITECTURE.md` documents implementation direction and should be updated when systems change meaningfully.

## Build, Test, and Development Commands

Use Node 18+.

### Fresh GitHub main for automated testing in every chat

Before **every** automated test run, including multiplayer, focused regressions, browser tests, campaigns, Victory Road and retries, start from a fresh fetch of GitHub `Churmp/Rival-Saga` main. Use the isolated launcher from the project root. Report the fetched commit SHA with the result and identify any local test overlays. Keep the shared checkout, running game server and real saves untouched.

- Multiplayer synchronization — `npm.cmd test -- sync`
- Focused Node tests — `npm.cmd test -- files scripts/test-player-draft-routing.js` (add more test files or a final name pattern as needed).
- Named npm test suite — `npm.cmd test -- test:token-sandbox`. Use the wrapper for the test scripts listed below.
- Five-Trainer campaign example — `npm.cmd run playtest:latest -- campaign "\[C27\]"`
- Victory Road example — `npm.cmd run playtest:latest -- vr "Victory Road: qualification"`
- For a scenario in development, append one `--include=scripts/filename.js` per required local test or fixture, including its test registration. The launcher applies these after fetching. Resolve conflicts explicitly. Do not silently replace fetched gameplay with local changes.
- If Git transport is unavailable, use the connected GitHub tools to resolve main afresh for this run and prepare a separate temporary checkout of that exact revision. Verify the tree or the complete changed-file set and blob IDs against GitHub before testing. Run the matching Node tests there, with isolated test data and any declared test overlays. If the revision cannot be verified, report a blocked run. Never fall back to a stale checkout or count zero matching cases as a pass.

For unpublished implementation changes, verify fresh main first, then apply and identify the specific candidate changes in the isolated copy for development validation. Direct Node and test:* commands alone do not refresh Git. Syntax checks, documentation audits and the private human Tailscale launcher keep their existing workflow.

```powershell
npm.cmd run dev
```

Starts the local backend at `http://127.0.0.1:4173`.

```powershell
& 'C:\Program Files\nodejs\node.exe' --check app.js
& 'C:\Program Files\nodejs\node.exe' --check server.js
```

Runs JavaScript syntax checks. Use these before finishing changes that touch JS.

```powershell
npm.cmd run audit:docs
npm.cmd run audit:token-contract
npm.cmd run test:token-sandbox
```

The documentation audit checks local links and required authority banners. The Token contract audit checks catalog parity, declaration consistency, and generated-matrix freshness. The sandbox suite covers isolated scenario commit/discard infrastructure. These are focused automated checks, not proof of complete gameplay correctness. There is no build step.

## Coding Style & Naming Conventions

Use plain JavaScript, HTML, and CSS. Follow existing patterns before adding new abstractions.

- Use two-space indentation in JS object/HTML/CSS blocks where practical.
- Prefer descriptive helper names such as `renderSiteShell`, `normalizeState`, and `createCleanInitialState`.
- Keep UI state local where possible; shared gameplay state belongs in `state` and backend game snapshots.
- Do not hardcode theme colors in components; prefer existing CSS variables.
- When editing files manually, use small targeted patches.

## Visual Design Rules

Follow [Shared UI decisions](UI_DECISIONS.md) for trainer-first browsing, hidden internal IDs, scrolling, grid density and player-facing copy. Reuse shared components rather than re-deciding these conventions per destination.

Rival Saga should feel like a polished competitive Pokemon league control center, not a default admin dashboard.

- Favor layered, premium game-dashboard composition: depth, gradients, glow, iconography, texture, and occasional asymmetry.
- Give every major section clear hierarchy: title, key value, secondary info, and action.
- Vary emphasis: mix compact cards, wide panels, featured elements, and composed empty space.
- Use rounded corners, shadows, hover states, and theme-safe design tokens for spacing, radius, color, type, and elevation.
- Avoid flat gray rectangles, uniform card grids, border-only separation, large dead areas, and Bootstrap/SaaS-looking layouts.
- Before coding UI, briefly describe the intended visual composition.
- After coding UI, review against the avoid list and revise if it still feels blocky or generic.

## Testing Guidelines

Tests use Node's built-in `node:test` runner. Validate changes in proportion to risk by:

- running `node --check` on changed JS files,
- running the relevant focused audits and Node test scripts,
- starting the backend with `npm.cmd run dev`,
- testing in the browser at `http://127.0.0.1:4173`,
- checking the browser console for errors.

For gameplay changes, verify undo, logging, ledger/state persistence, and backend reload behavior when relevant.

Contract declarations, resolver names, and passing infrastructure tests are not enough to label an effect complete. Record runtime truth in `IMPLEMENTATION_STATUS.md` and require an effect-specific end-to-end test before using `verifiedComplete`.

## Bounded Development Workflow

### Shared live client and GitHub main

- All development chats use the same shared checkout on `main` and the client at `http://127.0.0.1:4173/`. Before editing, fetch `origin/main`, check status and [Shared coordination](COORDINATION.md), then fast-forward if safe. Preserve concurrent edits. Never discard another chat's changes to make a pull succeed.
- After each coherent, verified project change, commit the relevant files or hunks and push to `origin/main`. Fetch again and confirm the published commit is present. If main advanced, integrate the incoming changes safely and verify the affected paths before retrying. Never force-push. Report any remaining divergence.
- Keep runtime saves, accounts, credentials, dependencies and local test artifacts out of Git. After backend changes, coordinate a restart of the shared server when live saves are idle, check health and verify the served client. Report if a restart or browser refresh is still needed. Keep the isolated automated playtests and private Tailscale workflow separate.

### Checkpoints

- Read [Shared coordination](COORDINATION.md) at the start of a work batch and recheck it before editing shared files. Record your scope when work overlaps another track. Update your own row at handoff with verification, remaining dependencies and any required server restart. Keep detailed evidence in the owning plan or status file.
- Start with the current batch and acceptance checklist in [Token migration plan](TOKEN_MIGRATION_PLAN.md), not the full chronological work history. Reuse this batch/checklist approach for other systems.
- Complete a mechanic or closely related family through implementation and its agreed verification. Do not stop after every helper or additional test; stop at meaningful checkpoints, blockers, or required user decisions.
- Run changed-case tests during edits, relevant integration tests at batch completion, and broader regression when shared infrastructure changes or a major milestone is reached.
- Do not rerun unchanged successful tests or audits without a stated reason. Run documentation audits for documentation changes and contract audits for catalog/contract/matrix changes or final acceptance.
- Preserve authorization, resource integrity, persistence/reload, retry and undo coverage. Shared guarantees may be referenced, but each effect still needs its own end-to-end evidence.
- Keep current status, evidence, dependencies and the next action concise. Update a batch record rather than appending a progress essay for every small test. Prior results are invalidated by relevant code, rule, fixture or environment changes, not merely by a new chat turn.
- Escalate testing for shared authority, normalization, private delivery, lifecycle or undo changes. New speculative combinations go to a backlog unless they expose a current-rule violation, data/security risk or an agreed acceptance failure.

## Commit & Pull Request Guidelines

No project-specific commit convention is documented. Use concise imperative commit messages, for example:

- `Fix lobby game card pagination`
- `Add site admin lobby delete action`

Pull requests should include a short summary, changed systems, validation performed, screenshots for UI changes, and any known data migration or backend restart notes.

## Agent-Specific Instructions

Before implementing a new Class, Perk, Event or reward mechanic, look for existing behavior by function, not just effect name. Consult ARCHITECTURE.md for reusable resolution, owner-choice, protection, lifecycle and undo boundaries. Reuse compatible contracts while keeping each source's gameplay rules explicit; similar behavior does not imply identical timing, scope or exceptions. Do not broaden a bounded checkpoint into a speculative shared-system refactor.

Do not overwrite user/runtime data in `data/` unless the task explicitly involves backend save cleanup. Keep scope tight: avoid unrelated rewrites of Battle Phase, Shop, themes, or game rules while fixing focused bugs.

## Performance guardrails

Use [Performance plan](PERFORMANCE_PLAN.md) for the retained baseline and milestone checks. Prefer small authoritative updates and reuse existing rollback/cache contracts; do not add unconditional full-state requests or history copies to routine interactions. Preserve durable saves, private delivery and undo. Run performance measurements at relevant integration milestones or demonstrated regressions, not after every unrelated change. Current responsiveness is user-accepted for continuing B5.3; the lower engineering target is not a feature-work gate.

## Current checkpoint cadence

Complete two closely related bounded checkpoints together when practical, preserving each acceptance checklist and prior evidence. Default multi-target shortfalls to as many legal targets as possible under RULEBOOK.md; do not repeatedly ask the same shortfall question. Ask only for genuinely distinct unresolved rules.
