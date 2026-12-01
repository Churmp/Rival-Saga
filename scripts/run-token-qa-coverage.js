"use strict";

const { spawnSync } = require("node:child_process");
const { buildReport, checkFreshness, printSummary } = require("./generate-token-qa-coverage.js");

const testFiles = [
  "scripts/test-background-load-race.js",
  "scripts/test-referee-ordered-undo.js",
  "scripts/test-referee-class-change.js",
  "scripts/test-legacy-wheel-cleanup.js",
  "scripts/test-infestation-runtime.js",
  "scripts/test-infestation-route.js",
  "scripts/test-infestation-reroll.js",
  "scripts/test-referee-infestation.js",
  "scripts/test-inventory-commands.js",
  "scripts/test-route-encounter-commands.js",
  "scripts/test-route-roll-commands.js",
  "scripts/test-token-reward-retirement.js",
  "scripts/test-game-corner-commands.js",
  "scripts/test-department-store-commands.js",
  "scripts/test-shop-commands.js",
  "scripts/test-post-roll-window.js",
  "scripts/test-post-roll-rebrand.js",
  "scripts/test-reroll-legacy-exclusion.js",
  "scripts/test-route-action-commands.js",
  "scripts/test-route-action-server.js",
  "scripts/test-route-private-runtime.js",
  "scripts/test-route-undo.js",
  "scripts/test-referee-foresight-resolution.js",
  "scripts/test-referee-foresight-private.js",
  "scripts/test-referee-foresight-report-ui.js",
  "scripts/test-referee-parting-shot.js",
  "scripts/test-battle-preparation-commands.js",
  "scripts/test-battle-report-commands.js",
  "scripts/test-battle-phase-authority.js",
  "scripts/test-private-team-snapshots.js",
  "scripts/test-referee-purge.js",
  "scripts/test-referee-revenge.js",
  "scripts/test-referee-revenge-evidence.js",
  "scripts/test-referee-arena-trap-foundation.js",
  "scripts/test-referee-arena-trap-owner.js",
  "scripts/test-referee-arena-trap.js",
  "scripts/test-private-draft-snapshots.js",
  "scripts/test-server-team-rules.js",
  "scripts/test-team-build-validation.js",
  "scripts/test-referee-b3-integration.js",
  "scripts/test-referee-toxic-orb.js",
  "scripts/test-referee-imprison.js",
  "scripts/test-referee-silencing.js",
  "scripts/test-referee-haze.js",
  "scripts/test-referee-devolve.js",
  "scripts/test-referee-inverse-candy.js",
  "scripts/test-referee-knock-off.js",
  "scripts/test-haze-target-count.js",
  "scripts/test-referee-clear-smog.js",
  "scripts/test-referee-steal.js",
  "scripts/test-referee-wicked-blow.js",
  "scripts/test-referee-surging-strikes.js",
  "scripts/test-completed-battle-targets.js",
  "scripts/test-wicked-blow-plan.js",
  "scripts/test-wicked-blow-choice.js",
  "scripts/test-surging-strikes-plan.js",
  "scripts/test-surging-strikes-runtime.js",
  "scripts/test-pokemon-form-identity.js",
  "scripts/test-acquisition-battle-forms.js",
  "scripts/test-embargo-transaction-guard.js",
  "scripts/test-transaction-commands.js",
  "scripts/test-payday-costs.js",
  "scripts/test-payday-responses.js",
  "scripts/test-referee-payday.js",
  "scripts/test-referee-taunt.js",
  "scripts/test-referee-incinerate.js",
  "scripts/test-referee-lifecycle.js",
  "scripts/test-referee-legacy-authority.js",
  "scripts/test-referee-move-deleter.js",
  "scripts/test-referee-rare-candy.js",
  "scripts/test-referee-response-resolution.js",
  "scripts/test-referee-safeguard.js",
  "scripts/test-referee-snatch.js",
  "scripts/test-referee-smokescreen.js",
  "scripts/test-referee-trainer-restrictions.js",
  "scripts/test-referee-species-resolution.js",
  "scripts/test-referee-substitute.js",
  "scripts/test-referee-teleport.js",
  "scripts/test-control-token-foundation.js",
  "scripts/test-token-controller-integration.js",
  "scripts/test-token-completion-slice.js",
  "scripts/test-token-lifecycle-slice.js",
  "scripts/test-token-result-summary.js",
  "scripts/test-standard-curse-tokens.js",
  "scripts/test-settled-token-rulings.js",
  "scripts/test-settled-effect-batch.js",
  "scripts/test-token-inventory-runtime.js",
  "scripts/test-provisional-declaration-runtime.js",
  "scripts/test-provisional-declaration-server.js",
  "scripts/test-token-sandbox.js",
  "scripts/test-token-browser.js"
];

const result = spawnSync(process.execPath, ["--test", ...testFiles], {
  cwd: process.cwd(),
  stdio: "inherit"
});

if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);

try {
  const { report } = buildReport();
  checkFreshness(report);
  console.log("");
  printSummary();
  console.log("TOKEN_QA_COVERAGE.md is fresh; all referenced test IDs exist.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
