const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { FIXTURE_PASSWORD, FIXTURE_USERS, createFixture } = require("./alpha-fixture.js");

const requestedPort = Number(process.env.PORT || 4174);
const parent = fs.mkdtempSync(path.join(os.tmpdir(), "rival-saga-alpha-run-"));
const dataDirectory = createFixture(path.join(parent, "data"));
process.env.RIVAL_SAGA_DATA_DIR = dataDirectory;

const { server } = require("../server.js");
let closing = false;

function removeFixture() {
  fs.rmSync(parent, { recursive: true, force: true });
}

function close(exitCode = 0) {
  if (closing) return;
  closing = true;
  const finish = () => {
    removeFixture();
    process.exit(exitCode);
  };
  if (server.listening) server.close(finish);
  else finish();
  setTimeout(finish, 3000).unref();
}

process.on("SIGINT", () => close(0));
process.on("SIGTERM", () => close(0));
process.on("exit", removeFixture);
process.on("uncaughtException", (error) => {
  console.error(error);
  close(1);
});
process.on("unhandledRejection", (error) => {
  console.error(error);
  close(1);
});

server.listen(requestedPort, "127.0.0.1", () => {
  const address = server.address();
  console.log(`Disposable Rival Saga alpha fixture: http://127.0.0.1:${address.port}`);
  console.log(`Isolated data directory: ${dataDirectory}`);
  console.log(`Password for all fixture accounts: ${FIXTURE_PASSWORD}`);
  console.log(`Accounts: ${FIXTURE_USERS.map((user) => user.id).join(", ")}`);
  console.log("Press Ctrl+C to stop the server and delete the fixture.");
});

