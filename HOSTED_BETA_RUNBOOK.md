> **Authority: IMPLEMENTATION STATUS** — operational deployment checklist, not gameplay rules.

# Rival Saga hosted private beta

## Release boundary

During portrait testing, hosted beta accounts can equip every Trainer Coin. This changes no career counters. Before ending the trial, remove the hosted target override in server.js and update the hosted test. A selected portrait that is still unearned will fall back to the standard avatar.

Development continues on `main`. Railway should deploy a separate `production` branch with autodeploy enabled only for that branch. Promote a verified main commit by fast-forwarding `production` to it; never force-push. Before promoting, finish active player decisions, take a volume backup and notify the group. A code rollback does not roll back the saves; restore data only deliberately from an independently retained backup when needed.

This is a trusted-group beta, not a public registration service or adversarial security certification. Each player uses a separate ordinary Saga account. The browser first asks for the shared beta credential (username `rival-saga`, random group password); use a different password for every individual Saga account. Do not publish the group credential or put it in Git. Anyone who receives it can reach the private site's account registration and spectator views. Rotate it in Railway if it leaks. Site-admin elevation is not automatic: game creators own their own rooms; no public route grants site-admin privileges.

## Back up a single campaign

1. Pause play and wait for every client to show Saved. The host opens **Games → Details → Room settings → Export Game**. Keep the downloaded .rivalsaga file private.
2. To recover, sign in as the exporting host on the same server. Choose **Import Game** under Room settings in a room you own and select the file. If the original was deleted, another room you host works. Existing member accounts are required. Transferring ownership of the original prevents the prior host from restoring its file.
3. Open the room marked **(Restored)** and verify seats, balances and current phase. Tell players which room to use. Importing the same file again opens the existing copy without rolling back subsequent edits. Export a new file for each recovery point. Copies do not earn Trainer Coin credit.

The file limit is 96 MiB. The first export creates campaign-archive.key in the persistent data directory. Protect that key and include it in encrypted off-server volume backups. Losing it makes existing downloads unreadable. Retain full volume backups for accounts, the key and other server data.

## Railway settings

1. Connect `Churmp/Rival-Saga`, choose the verified `production` branch, and use one service/one replica. Do not attach the same data volume to a second writer.
2. Set the Start Command to `npm start` and Healthcheck Path to `/api/health`. Use a supported Node LTS version, e.g. 22. The lockfile contains the runtime Showdown dependency; a production-only dependency installation is supported by the manifest.
3. Attach one persistent volume mounted at `/data`. Enable recurring volume backups and monitor capacity. The full volume includes `games/` and segmented `.parts` data, user/password hashes, login sessions, art overrides, ruleset patches and room chat. Do not copy only the top-level game JSON files.
4. Generate the Railway HTTPS domain. Set service variables:

   - `RIVAL_SAGA_HOSTED_BETA=1`
   - `RIVAL_SAGA_DATA_DIR=/data`
   - `RIVAL_SAGA_PUBLIC_ORIGIN=https://<actual Railway domain>` (or the Railway-provided domain variable)
   - `RIVAL_SAGA_BETA_PASSWORD=<unique random 24+ character secret>`

   Keep QA feature flags unset. The app reads Railway's injected `PORT` and validates the data directory against `RAILWAY_VOLUME_MOUNT_PATH` on startup. A missing/incorrect volume, missing HTTPS origin or missing beta secret must stop startup rather than fall back to local data or public access.
5. Start with a fresh empty volume, not local test accounts or existing development saves. Run the acceptance checklist below before inviting players to the real campaign.

## Acceptance checklist (pending actual hosted verification)

Development candidate validation (2026-12-30): verified GitHub main `847db429c4135345074e4bef689b0cb12c0b8452` using all 175 changed-file blob identities against the isolated archive base. With the scoped hosted-beta server, manifest/lockfile, and test overlays, 17 Node cases passed (hosted configuration, HTTP session/room/restart, room authority, player delivery and private team snapshots). A clean offline production-only dependency install succeeded on Windows. This is not yet a Linux/Railway deployment, security certification or cloud backup/recovery test.

- [ ] Verify clean deployment on Linux from the exact release commit and a production install.
- [ ] Health is reachable anonymously; shell, assets, API and event streams require the shared gate. Wrong credentials cannot open the league.
- [ ] Five separate accounts can register, log in, log out, reload and create/join one room; session cookies are Secure behind the proxy. Check non-host access, private sets and spectator delivery with separate browser sessions.
- [ ] Play one normal Gym through its final phase; verify each connection receives the same authoritative revision and reconnects after idle/restart; game API routes reject anonymous changes and disabled development tools.
- [ ] Save a disposable beta campaign, restart/redeploy and confirm accounts, room membership, state, balances, art and undo data persist; exercise a backup restore into a separate volume/environment. Never test restore against an active production game.
- [ ] Verify usage/billing cap or alert, log visibility, volume capacity and backup schedule; record the deployed SHA and last verified backup.

Routine production promotion requires a fresh main verification, the relevant regression runs and a deployment smoke. Restarting the local developer server is not required for a hosted deployment. Railway volume-backed releases can cause brief downtime; do not promote during a live session.
