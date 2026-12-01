> **Authority: RELEASE ENGINEERING CHECKLIST**
> This document controls source-baseline preparation only. It does not create gameplay rules or certify gameplay completeness.

# Alpha release baseline

## Safe-source boundary

Include source code, tests, documentation, generated contract artifacts and intentional static assets. Exclude runtime saves, accounts, login sessions, browser profiles, recovery archives, logs, dependencies and caches.

The release checkout must never require `data/` from the development machine. Alpha fixtures use `RIVAL_SAGA_DATA_DIR` and a newly created disposable directory.

## Commit plan

The pre-baseline working tree contains several months of integrated work on top of `337e6fa`. Preserve that provenance with bounded path-oriented commits:

1. **Rules and architecture** — canonical rules, architecture, source snapshots and historical acceptance records.
2. **Gameplay runtime integration** — `app.js`, `server.js`, shared runtime modules, data contracts and UI code needed by all later subsystem modules.
3. **Subsystem implementations** — Action/Battle, Tokens/Referee, Classes/Perks, Modifiers/Events and Victory Road modules. Split further when dependencies permit.
4. **Automated verification** — fixtures, focused tests, audit/generation scripts and package commands.
5. **Static presentation assets** — intentional trainer UI art and styles, excluding browser output and generated evidence.
6. **Alpha baseline metadata** — current alpha matrix, fixture runner, release checks and final supersession banners.

Each commit records its validation scope. A commit is reviewable when `git show --stat` has a coherent purpose and no private/runtime content, even if the historical monolith requires an explicit integration commit.

## Historical status retention

Do not delete historical acceptance evidence merely because its “next” line is obsolete. Current status is resolved in this order:

1. ALPHA_COMPLETION_MATRIX.md for alpha readiness.
2. The newest dated entry at the top of IMPLEMENTATION_STATUS.md for recent implementation evidence.
3. The owning subsystem status file for retained test detail.
4. Older chronological prose as historical evidence only.

Documents whose original scope was a dated audit or plan should retain their date and receive a supersession notice when readers might otherwise mistake them for the current project queue.

## Clean-checkout acceptance

From a new clone at the baseline commit:

```powershell
npm.cmd ci
& 'C:\Program Files\nodejs\node.exe' --check app.js
& 'C:\Program Files\nodejs\node.exe' --check server.js
npm.cmd run audit:docs
npm.cmd run audit:token-contract
npm.cmd run test:token-sandbox
npm.cmd run test:alpha-fixture
```

Then start the disposable environment:

```powershell
npm.cmd run dev:alpha
```

The command must print its temporary data directory and test credentials, serve the app from an isolated port, and remove the fixture after normal shutdown. It must not read or mutate repository `data/`.

