(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaEncounterCustomization = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const apex = {
    ability: ["Moody", "Huge Power", "Pure Power", "Contrary", "Shadow Tag", "Arena Trap", "Hadron Engine", "Orichalcum Pulse", "Simple", "Water Bubble"],
    move: ["Fishious Rend", "Last Respects", "Double Iron Bash", "Quiver Dance", "Victory Dance", "Shell Smash", "Geomancy", "Fillet Away"]
  };
  function allowed(kind, name, apexEligible, genericLegality) {
    if (!["move", "ability"].includes(kind) || key(name) === "wonderguard") return false;
    if (apex[kind].some(value => key(value) === key(name))) return Boolean(apexEligible);
    if (kind === "move" && ["Shift Gear", "Rage Fist", "Population Bomb", "Shed Tail"].some(value => key(value) === key(name))) return true;
    return genericLegality({ kind, name, sourceType: "location" }).ok;
  }
  return Object.freeze({ key, allowed });
});
