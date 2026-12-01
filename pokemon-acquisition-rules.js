(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaPokemonAcquisitionRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  const forms = new Set(["zacian-c", "zacian-crowned", "zacian-crowned-sword",
    "zamazenta-c", "zamazenta-crowned", "zamazenta-crowned-shield",
    "darmanitan-zen", "darmanitan-galar-zen", "meloetta-pirouette",
    "aegislash-blade", "wishiwashi-school", "palafin-hero", "mimikyu-busted",
    "eiscue-noice", "morpeko-hangry", "zygarde-complete", "greninja-ash", "eternatus-eternamax"]);
  function isBattleOnly(name) {
    const key = String(name || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return /(?:^|-)(?:mega|primal|gmax|gigantamax)(?:-|$)/.test(key) || forms.has(key);
  }
  function assertObtainable(...names) {
    if (names.some(isBattleOnly)) throw new Error("Battle-only forms cannot be acquired as roster Pokémon.");
  }
  return Object.freeze({ isBattleOnly, assertObtainable });
});
