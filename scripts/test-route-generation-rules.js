"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const rules = require("../route-generation-rules.js");
test("per-resident spread exactly follows 70/10/10/5/5 independently of Quality", () => {
  const counts = {};
  for (let index = 0; index < 100; index++) {
    const curve = rules.residentCurve(6, 5, () => (index + .5) / 100);
    counts[curve] = (counts[curve] || 0) + 1;
  }
  assert.deepEqual(counts, { 3: 5, 4: 10, 5: 70, 6: 10, 7: 5 });
});
test("early Routes skip spread entirely and edges clamp to 1–9", () => {
  for (const route of [1, 2]) assert.equal(rules.residentCurve(route, 9, () => { throw new Error("Early Routes must not roll spread"); }), route);
  assert.equal(rules.residentCurve(3, 1, () => .91), 1);
  assert.equal(rules.residentCurve(9, 9, () => .99), 9);
  assert.equal(rules.clampCurve(-1), 1);
});
