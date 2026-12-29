const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

function startPlaytest([address, host, ...testers]) {
  if (!address || !host) throw new Error("Usage: npm run playtest -- <Tailscale HTTPS URL> <host login email> [tester login emails...]");
  const url = new URL(address);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".ts.net") || url.pathname !== "/" ||
      url.username || url.password || url.search || url.hash) {
    throw new Error("Use the private HTTPS origin printed by Tailscale Serve.");
  }
  const logins = [host, ...testers].map(login => login.trim().toLowerCase());
  if (logins.some(login => !/^[^\s@,]+@[^\s@,]+$/.test(login))) throw new Error("Enter each tester's Tailscale login email as a separate argument.");
  const invited = new Set(logins);
  const dataDirectory = path.join(process.env.LOCALAPPDATA || os.homedir(), "RivalSaga", "private-playtest");
  fs.mkdirSync(dataDirectory, { recursive: true });
  process.env.RIVAL_SAGA_DATA_DIR = dataDirectory;
  const { handleRequest } = require("../server");
  const playtest = http.createServer((req, res) => {
    const login = String(req.headers["tailscale-user-login"] || "").toLowerCase();
    if (!invited.has(login)) {
      res.writeHead(403, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
      return res.end("Open the private Tailscale link using an invited Tailscale account.");
    }
    req.playtest = { origin: url.origin, isHost: login === logins[0] };
    return handleRequest(req, res);
  });
  // Serve supplies the identity header. Only the trusted local proxy may connect.
  playtest.listen(Number(process.env.RIVAL_SAGA_PLAYTEST_PORT || 4175), "127.0.0.1", () => {
    console.log(`Playtest listening on loopback port ${playtest.address().port}. Open ${url.origin} through Tailscale Serve.`);
    console.log(`Playtest saves: ${dataDirectory}`);
  });
}

try {
  startPlaytest(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
