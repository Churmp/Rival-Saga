"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

test("Cinematic notices and decisions are accessible, safe and non-native", () => {
  const chrome = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
  ].find(file => fs.existsSync(file));
  assert.ok(chrome, "Expected Chromium for the shared dialog browser test");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rival-dialog-"));
  try {
    const js = pathToFileURL(path.resolve(__dirname, "../assets/cinematic-dialog.js")).href;
    const css = pathToFileURL(path.resolve(__dirname, "../assets/cinematic-dialog.css")).href;
    const fixture = path.join(dir, "fixture.html");
    fs.writeFileSync(fixture, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${css}"><button id="origin">Origin</button><script src="${js}"></script><script>
      (async () => {
        function check(ok, message) { if (!ok) throw Error(message); }
        const wait = () => new Promise(resolve => setTimeout(resolve, 0));
        const dialog = () => document.querySelector('.saga-cinematic-dialog[open]');
        document.getElementById('origin').focus();
        alert('Items can be purchased during Shop Phase.');
        alert('Items can be purchased during Shop Phase.');
        check(document.querySelectorAll('.saga-notice').length === 1, 'Duplicate notice');
        check(document.querySelector('.saga-notice').textContent.includes('Shop Phase'), 'Missing warning text');
        check(!dialog(), 'Warning blocked the page');
        document.querySelector('.saga-notice-dismiss').click();
        check(!document.querySelector('.saga-notice'), 'Notice not dismissed');
        let value = SagaDialog.confirm('Release <b>example</b>?');
        check(dialog().querySelector('.saga-dialog-message').textContent.includes('<b>'), 'Message escaped incorrectly');
        check(!dialog().querySelector('b'), 'Message interpreted as markup');
        check(document.activeElement.classList.contains('saga-dialog-cancel'), 'Cancel should have initial focus');
        dialog().querySelector('.saga-dialog-cancel').click();
        check(await value === false, 'Cancel returned true');
        value = SagaDialog.confirm('Confirm payment?');
        dialog().querySelector('.saga-dialog-accept').click();
        check(await value === true, 'Accept returned false');
        value = SagaDialog.prompt('Enter name', 'Original');
        const input = dialog().querySelector('input');
        check(input.value === 'Original', 'Prompt initial value missing');
        input.value = '';
        dialog().querySelector('.saga-dialog-accept').click();
        check(await value === '', 'Empty string should be distinguishable from cancel');
        value = SagaDialog.prompt('Enter a new name');
        dialog().dispatchEvent(new Event('cancel', { cancelable: true }));
        check(await value === null, 'Escape did not return null');
        let context = 'room-a';
        SagaDialog.setContextReader(() => context);
        value = SagaDialog.confirm('Pay now?');
        context = 'room-b';
        dialog().querySelector('.saga-dialog-accept').click();
        check(await value === false, 'Stale confirmation was accepted');
        const a = SagaDialog.confirm('First'), b = SagaDialog.confirm('Second');
        check(document.querySelectorAll('.saga-cinematic-dialog[open]').length === 1, 'Multiple open decisions');
        dialog().querySelector('.saga-dialog-accept').click();
        check(await a, 'First queued decision failed');
        await wait();
        check(dialog().textContent.includes('Second'), 'Second decision did not open');
        dialog().querySelector('.saga-dialog-cancel').click();
        check(await b === false, 'Second queued cancel failed');
        check(!dialog(), 'Dialog remained open');
        document.body.dataset.result = 'pass';
      })().catch(error => { document.body.dataset.result = 'fail'; document.body.dataset.error = error.message; });
      </script>`);
    const result = spawnSync(chrome, ["--headless=new", "--disable-gpu", "--disable-gpu-sandbox", "--no-sandbox", "--disable-background-networking", "--no-first-run", "--no-default-browser-check",
      "--window-size=390,844", "--virtual-time-budget=2500", "--dump-dom", "--user-data-dir=" + path.join(dir, "profile"),
      pathToFileURL(fixture).href], { encoding: "utf8", timeout: 25000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 });
    assert.equal(result.status, 0, result.error?.message || result.stderr);
    assert.match(result.stdout, /data-result="pass"/, result.stdout);
  } finally {
    assert.equal(path.dirname(path.resolve(dir)), path.resolve(os.tmpdir()));
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
