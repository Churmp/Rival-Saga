"use strict";

const { randomInt } = require("node:crypto");
const { itemShopData, tmShopData } = require("./shop-data");
const tokens = require("./token-shop-data");
const { rows } = require("./pokemon-balance-tiers");

// Each column of the deal has its own deck. All three are sampled without replacement.
const decks = [
  [
    ["Trail Scout", "Eevee", "Extra Encounter Token", "Quick Attack"],
    ["Second Wind", "Abra", "Teleport", "Charge Beam"],
    ["Lucky Break", "Meowth", "Reroll", "Payday", "Quick Claw"],
    ["Safe Passage", "Togepi", "Safeguard", "Air Slash"],
    ["Swarm Keeper", "Combee", "Honey", null, "Protective Pads"],
    ["Night Watch", "Hoothoot", "Repel", "Air Cutter", "Safety Goggles"],
    ["Escape Artist", "Zubat", "Parting Shot", "Thief", "Shed Shell"],
    ["Understudy", "Shuppet", "Substitute", "Astonish"],
    ["Pickpocket", "Poochyena", "Snatch", "Thief"],
    ["Smoke Screen", "Koffing", "Smokescreen", "Pain Split"],
    ["Fortune Teller", "Natu", "Reroll", "Future Sight", "Wide Lens"],
    ["Field Research", "Chinchou", "Extra Encounter Token", "Water Pulse", "Air Balloon"]
  ],
  [
    ["Prizefighter", "Riolu", null, "Power-Up Punch", "Punching Glove"],
    ["Wrecking Crew", "Machop", null, "Dynamic Punch", "Blunder Policy"],
    ["Deep Current", "Buizel", null, "Aqua Jet", "Muscle Band"],
    ["Heat Wave", "Growlithe", null, "Flame Charge", "Clear Amulet"],
    ["High Voltage", "Elekid", null, "Thunder Punch", "Punching Glove"],
    ["Rock Garden", "Geodude", null, "Rock Blast", "Loaded Dice"],
    ["Wind Rider", "Taillow", null, "Aerial Ace", "Metronome"],
    ["Sonic Boom", "Whismur", null, "Uproar", "Throat Spray"],
    ["Mind Games", "Ralts", null, "Future Sight", "Wise Glasses"],
    ["Seed Vault", "Shroomish", null, "Bullet Seed", "Loaded Dice"],
    ["Sandstorm", "Gible", null, "Stomping Tantrum", "Bright Powder"],
    ["Frostbite", "Swinub", null, "Icicle Spear", "Wide Lens"]
  ],
  [
    ["Dragon Nursery", "Dratini", null, null, "Eviolite"],
    ["Iron Curtain", "Aron", null, null, "Rocky Helmet"],
    ["Last Stand", "Magikarp", "Reroll", null, "Focus Sash"],
    ["Fast Track", "Ponyta", null, null, "Choice Scarf"],
    ["Glass Cannon", "Gastly", null, null, "Life Orb"],
    ["Long Haul", "Slowpoke", null, null, "Leftovers"],
    ["Heavy Hitter", "Larvitar", null, null, "Choice Band"],
    ["Star Power", "Staryu", null, null, "Choice Specs"],
    ["Storm Chaser", "Magnemite", "Reroll", null, "Assault Vest"],
    ["Mountain Trek", "Bagon", null, null, "Heavy-Duty Boots"],
    ["Counterplay", "Onix", "Safeguard", null, "Weakness Policy"],
    ["Treasure Hunter", "Cubone", "Extra Encounter Token", null, "Expert Belt"]
  ]
];

function build([name, pokemon, token, tm, item]) {
  if (!rows.some(row => row.displayName === pokemon && row.balanceTierLabel === "LC")) throw Error("Invalid kit species " + pokemon);
  const rewards = [];
  for (const [type, label, catalog] of [["TOKEN", token, tokens], ["TM", tm, tmShopData], ["ITEM", item, itemShopData]]) {
    if (!label) continue;
    const product = catalog.find(row => row.name === label && !row.retired && !row.cannotPurchase && !row.shopAction);
    if (!product?.price) throw Error("Missing kit reward " + label);
    rewards.push({ type, product });
  }
  const cost = 5000 + rewards.reduce((sum, row) => sum + row.product.price, 0);
  const cash = Math.max(3000, 15000 - cost);
  if (cash + cost > 17000 || cash % 50) throw Error("Invalid kit budget " + name);
  return { name, pokemon, cash, rewards };
}

function deal(playerIds, draw = randomInt) {
  const piles = decks.map(deck => deck.map(build));
  return playerIds.map(playerId => ({ playerId, offers: piles.map(pile => pile.splice(draw(pile.length), 1)[0]) }));
}

function preview({ name, pokemon, cash, rewards }) {
  return { name, pokemon, cash, contents: rewards.map(({ type, product }) =>
    type === "TM" ? "TM " + product.name : type === "TOKEN" && !product.name.endsWith("Token") ? product.name + " Token" : product.name) };
}

function grant(state, player, kit, sourceId, now) {
  const before = player.balance ?? 0;
  const after = before + kit.cash;
  if (!Number.isSafeInteger(before) || !Number.isSafeInteger(after)) throw Error("Invalid starting balance.");
  player.balance = after;
  (state.moneyLedger ||= []).unshift({ id: sourceId, playerId: player.id, direction: "gain", amount: kit.cash,
    sourceType: "starter-kit", sourceLabel: kit.name, balanceBefore: before, balanceAfter: after,
    series: state.series, gym: 1, timestamp: now });
  for (const { type, product } of kit.rewards) {
    (player.inventory ||= []).push({ ...structuredClone(product), id: sourceId + ":" + product.id,
      catalogId: product.id, type, sourceType: "starter-kit", sourceId, source: kit.name, acquiredAt: now });
  }
}

module.exports = { deal, preview, grant };
