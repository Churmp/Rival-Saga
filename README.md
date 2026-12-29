# Rival Saga

Rival Saga is a local-first multiplayer league controller for running a competitive Pokemon tabletop campaign. The single-page client covers player sheets, rosters, shopping, encounters, Teambuilder legality, phase progression, Live Referee response windows, trades, and host testing tools. A lightweight Node server persists game snapshots and broadcasts shared-state revisions to connected clients.

## Run Locally

Use Node 18 or newer.

```powershell
npm.cmd run dev
```

Open `http://127.0.0.1:4173`. Runtime saves live under `data/games/` and should not be treated as source fixtures.

## Private remote playtest

One host runs Saga on Windows. Each invited tester uses Tailscale and a browser. Use this setup with trusted testers and a fresh league while gameplay is in development.

1. Install Tailscale on the host PC and each tester's device. Sign in individually. In the Tailscale admin console, configure access so shared testers can reach only TCP port 8443 on the host. Check for existing broad access grants because Tailscale rules are additive. Share the host machine with each tester through **Machines → Share**. [Machine sharing](https://tailscale.com/docs/features/sharing)
2. On the host, open an administrator PowerShell and run `tailscale serve --https=8443 http://127.0.0.1:4175`. Use an available Serve port if 8443 already serves another app and adjust the access rule accordingly. Follow any prompt to enable HTTPS. Keep this window open and copy the printed HTTPS address. [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve)
3. In a second PowerShell, open the Rival Saga project folder and run the following command. Replace the example URL and emails. Put the host's Tailscale login first, followed by each tester's Tailscale login, separated by spaces.

   ```powershell
   npm.cmd run playtest -- https://my-pc.example.ts.net:8443 host@example.com friend@example.com
   ```

4. Everyone opens the same private HTTPS link and creates their own Saga account. The host creates a fresh game in the lobby. The tester joins it, then the host assigns the tester a Trainer seat. Try an action, check that both browsers see the change, and refresh. Keep the PC awake during play.
5. Stop both commands with Ctrl+C. Restart them with the same settings, sign back in, and confirm the room, seat and action survived. Restart the playtest between code updates so browsers and server use the same revision.

Accounts and games persist under `%LOCALAPPDATA%\RivalSaga\private-playtest`. To back up a session, stop the server and copy that entire folder to private storage. To rehearse recovery, preserve the original folder under a new name, place a copy of the backup at the original path, restart, and reopen the league. The ordinary development server and disposable alpha fixture use their own directories.

If a tester sees the invitation error, check their exact Tailscale login in the launcher arguments and use a device signed in as that person. Open the HTTPS Serve address even on the host PC. To revoke access, stop the playtest, revoke the machine share, and relaunch with the remaining emails.

## Source Of Truth

- [Rulebook](RULEBOOK.md) is the entry point for canonical gameplay rules and source priority.
- [Alpha completion matrix](ALPHA_COMPLETION_MATRIX.md) is the single current alpha-readiness summary.
- [Timing and Phases](TIMING_AND_PHASES.md) defines approved phase names and broad timing boundaries.
- [Saga Token Rules](SAGA_TOKEN_RULES.md) governs Token timing and interaction semantics.
- [Live Referee Gameplay Controller](LIVE_REFEREE_GAMEPLAY_CONTROLLER.md) governs controller navigation, response priority, and prompt-chain behavior.
- [Implementation Status](IMPLEMENTATION_STATUS.md) reports verified behavior, gaps, and deferred work.
- [Architecture](ARCHITECTURE.md) records implementation structure; it does not create gameplay rules.

Historical audits and superseded architecture files remain in the repository for context. Their authority banners identify them as history rather than current rules.

## Disposable Alpha Fixture

Use the isolated five-account fixture for alpha acceptance work. It writes only to a temporary directory, uses port `4174` by default, and deletes itself after normal shutdown.

```powershell
npm.cmd run dev:alpha
```

All five printed fixture accounts use the local-only password `alpha`. Never use these credentials or fixture records as production data.

## Validation

```powershell
& 'C:\Program Files\nodejs\node.exe' --check app.js
& 'C:\Program Files\nodejs\node.exe' --check server.js
npm.cmd run audit:docs
npm.cmd run audit:token-contract
npm.cmd run test:token-sandbox
npm.cmd run test:alpha-fixture
```

`audit:token-contract` checks declaration parity and generated-matrix freshness. `test:token-sandbox` covers the isolated Token Scenario commit/discard infrastructure. These checks do not prove that every Token or gameplay rule is fully automated.

## Backend Model

The backend serves the app, stores one JSON snapshot per game, exposes `/api` routes, and broadcasts revisions through Server-Sent Events. Most gameplay still uses whole-state synchronization. Token Scenario Sandbox commit adds optimistic revision checks and idempotent session recovery, but it is not a general transactional gameplay API.
