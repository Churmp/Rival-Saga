(function (root, factory) {
  const api = factory(() => typeof module === "object" && module.exports ? require("./move-classification-data") : root.rivalSagaMoveClassification);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaEncounterCustomization = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (classification) {
  "use strict";
  const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const apex = {
    ability: ["Moody", "Huge Power", "Pure Power", "Contrary", "Shadow Tag", "Arena Trap", "Hadron Engine", "Orichalcum Pulse", "Simple", "Water Bubble"],
    move: ["Fishious Rend", "Last Respects", "Double Iron Bash", "Quiver Dance", "Victory Dance", "Shell Smash", "Geomancy", "Fillet Away"]
  };
  function active(state,id) {
    return (state?.modifierInstances || []).some(row=>row.modifierId===id && row.status==='active' && !row.suppressed &&
      row.gymKey===`${state.series}:G${Number(state.gym)}`);
  }
  const embargoed=(state,kind)=>active(state,`${kind}-embargo`);
  let forbiddenMoves;
  function hardForbidden(kind,name) {
    if(kind==='ability')return key(name)==='wonderguard';
    if(kind!=='move')return false;
    const data=classification();
    if(!data)return false;
    forbiddenMoves ||= new Set([...(data.singlesExcludedMoves || []),...(data.removedMoves || [])].map(key));
    return forbiddenMoves.has(key(name));
  }
  function allowed(kind, name, apexEligible, genericLegality, state) {
    if (!["move", "ability"].includes(kind) || hardForbidden(kind,name)) return false;
    if (apex[kind].some(value => key(value) === key(name))) return Boolean(apexEligible) || active(state,'open-format');
    if (kind === "move" && ["Shift Gear", "Rage Fist", "Population Bomb", "Shed Tail"].some(value => key(value) === key(name))) return true;
    return genericLegality({ kind, name, sourceType: "location" }).ok;
  }
  return Object.freeze({ key, active, embargoed, hardForbidden, allowed });
});
