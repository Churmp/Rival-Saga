> **Authority: IMPLEMENTATION AUDIT**
> Observed behavior and migration work, not gameplay rules.

# Route shared-state audit — October 6, 2026

Disposable-server HTTP probes authenticate a seated player, load the projected snapshot, alter it, and submit the current version to `PUT /api/games/:id/state`.

| Probe | Result | Consequence |
| --- | --- | --- |
| Increase own balance | HTTP 200 — open | Extra Encounter purchase trusts the persisted balance. |
| Add an ordinary Master Ball inventory entry without provenance | HTTP 200 — open | Commands trust persisted Token records; purchased Extra Encounter provenance guards do not cover ordinary Tokens. |
| Change own Pokémon name/current species | HTTP 200 — open | Owned-species filtering and duplicate eligibility trust the roster. |
| Increase another trainer's balance | HTTP 403 — blocked | Ownership protection works for this probe. |
| Delete an acquired Route Pokémon | HTTP 409 — fixed here | The old metadata guard inspected only submitted records, missing deletion. |
| Strip Route acquisition metadata | HTTP 409 — blocked | Existing protection remains active. |

Run `node scripts/audit-route-shared-state.js`. It uses disposable saves and stops its temporary server. Exit 1 means reproduced authority gaps; exit 2 means an audit error. It is separate from regression tests so accepted exploits are not treated as desired behavior.

## Save paths and dependencies

`server.js:authorizeGameStateSave` constrains normal saves by ownership rather than legal gameplay transitions. Hosts have broader snapshot permissions. Subsequent Route guards protect encounters, spends, knowledge, acquisition metadata and replay, but not every input commands consume.

The state PUT is the full-snapshot replacement path. Token scenario commits use the same path and validators; a commit label is not authority. Game creation makes an empty record; initial setup also uses state PUT and will need an explicit setup boundary during migration. Scoped Route commands commit their own validated outcomes.

Client dependencies include `applyPlayerMoneyChange`, Department Store purchase/sale, cart purchases, inventory transfers, Token effects and legacy undo. They mutate shared fields before `saveState`. Freezing balance/inventory/roster wholesale would reject legitimate actions. Client ledger rows, activity logs and purchase labels cannot prove a transaction is legal.

## Next work

1. Enumerate economy producers/consumers, migrate legal transactions to server commands with exact inventory IDs, server pricing, version/retry handling and undo; then reject snapshot writes to balances, inventories and ledgers. Keep setup and host corrections explicit and audited.
2. Migrate roster acquisition/release/transfer/development affecting Route eligibility; protect identity, ownership, status and species. Preserve independent team-building edits through private commands.
3. Re-run adversarial probes until rejected, then legitimate transaction and Route browser QA, including host snapshots, sandbox commits, reload and undo.

The deletion fix requires an authorized roster action or host undo to remove a Route record. It does not secure status or species changes through older flows. Other roster fields, grants, inventory transfers and host privileges have not all been adversarially tested. This is a targeted audit, not comprehensive security certification.

Trainer classes and perks remain deferred and are not base Routes completion criteria.

## October 16 follow-up

The isolated audit now resets its temporary save between probes and checks both player and host requests. All three assigned-Trainer mutations remain accepted for both roles; a seated player cannot edit the rival balance, while the host can. See the [bounded writer map](ACTION_SHARED_STATE_WRITERS.md) for required migrations. No production save restriction was introduced by this audit change.
