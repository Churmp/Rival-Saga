"use strict";
const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const kinds = Object.freeze(["psychic-tm", "fighting-tm", "rock-tm", "sound-normal-electric-tm"]);
function options(kind) {
  if (!kinds.includes(kind)) return [];
  const moves = Object.values(require("./pokemon-build-data.js").moves);
  return require("./shop-data.js").tmShopData.flatMap(product => {
    const move = moves.find(row => key(row.name) === key(product.name));
    const type = key(move?.type || product.type);
    const legal = kind === "sound-normal-electric-tm"
      ? ["normal", "electric"].includes(type) || (move?.showdownFlags || []).includes("sound")
      : type === kind.split("-")[0];
    return legal ? [{ id: product.id, name: product.name, type: move?.type || product.type,
      description: product.description || move?.description || "", category: move?.category || "" }] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
}
module.exports = { kinds, options };
