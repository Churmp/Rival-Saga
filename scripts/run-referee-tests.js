"use strict";
// Small profiles over the existing Node runner; no new testing framework.
const fs = require("node:fs"), path = require("node:path"), { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const commands = fs.readdirSync(__dirname).filter(name => /^test-referee-.*\.js$/.test(name)).sort().map(name => `scripts/${name}`);
commands.push("scripts/test-acquisition-battle-forms.js");
commands.push("scripts/test-wicked-blow-choice.js");
commands.push("scripts/test-surging-strikes-plan.js");
commands.push("scripts/test-surging-strikes-runtime.js");
const profiles = {
  commands: [...commands, "scripts/test-completed-battle-targets.js", "scripts/test-pokemon-form-identity.js", "scripts/test-wicked-blow-plan.js", "scripts/test-embargo-transaction-guard.js", "scripts/test-transaction-commands.js", "scripts/test-payday-costs.js", "scripts/test-payday-responses.js"],
  transport: ["scripts/test-snatch-client-transport.js", "scripts/test-snatch-live-planner.js", "scripts/test-provisional-declaration-runtime.js", "scripts/test-provisional-declaration-server.js"],
  browser: ["scripts/test-token-browser.js"]
};
const args = process.argv.slice(2), profile = args.find(arg => !arg.startsWith("--")) || "commands";
if (!Object.hasOwn(profiles, profile) || args.some(arg => arg.startsWith("--") && arg !== "--list")) {
  console.error("Usage: node scripts/run-referee-tests.js [commands|transport|browser] [--list]");
  process.exitCode = 1;
} else {
  const files = profiles[profile];
  for (const file of files) if (!fs.existsSync(path.join(root, file))) throw new Error(`Missing profile file: ${file}`);
  const flags = profile === "browser" ? ["--test-name-pattern=REF-"] : [];
  if (args.includes("--list")) console.log(JSON.stringify({ profile, flags, files }, null, 2));
  else {
    const result = spawnSync(process.execPath, ["--test", ...flags, ...files], { cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    if (result.error) throw result.error;
    if (result.status !== 0) process.stdout.write((result.stdout || "") + (result.stderr || ""));
    else console.log(`${profile}: passed (${files.length} files).\n${(result.stdout || "").split(/\r?\n/).filter(line => /^(ℹ|#) (tests|pass|fail|skipped|duration_ms)\b/.test(line)).join("\n")}`);
    process.exitCode = result.status ?? 1;
  }
}
