"use strict";
(function (root) {
  const spread = Object.freeze([
    Object.freeze({ shift: 0, weight: 70 }), Object.freeze({ shift: -1, weight: 10 }),
    Object.freeze({ shift: 1, weight: 10 }), Object.freeze({ shift: -2, weight: 5 }),
    Object.freeze({ shift: 2, weight: 5 })
  ]);
  function clampCurve(route) { return Math.max(1, Math.min(9, Number(route))); }
  function residentCurve(routeNumber, effectiveRoute, rng) {
    if (routeNumber <= 2) return routeNumber;
    const roll = rng();
    if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw new Error("Invalid Route tier-spread roll.");
    let cumulative = 0;
    const choice = spread.find(entry => (cumulative += entry.weight) > roll * 100);
    return clampCurve(effectiveRoute + choice.shift);
  }
  const api = Object.freeze({ version: "routes-2026-10-03", featuredPoolShare: 0.65, universalPoolShare: 0.35,
    targetResidentCount: 24, spread, clampCurve, residentCurve });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RivalSagaRouteGenerationRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
