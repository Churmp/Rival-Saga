"use strict";

const { randomInt } = require("node:crypto");
const { itemShopData, tmShopData } = require("./shop-data");
const tokens = require("./token-shop-data");
const { rows } = require("./pokemon-balance-tiers");

// Each column of the deal has its own deck. All three are sampled without replacement.
// Budget, name, partner, Token, TM, held item. Less flexible combinations
// get more spending room. These playtest budgets never change shop values.
const decks = [
  [
    [15000, "Trail Scout", "Eevee", "Extra Encounter Token", "Quick Attack"],
    [15500, "Second Wind", "Abra", "Teleport", "Charge Beam"],
    [16000, "Lucky Break", "Meowth", "Reroll", "Payday", "Covert Cloak"],
    [16000, "Safe Passage", "Togepi", "Safeguard", "Air Slash"],
    [17000, "Swarm Keeper", "Combee", "Honey", "Tailwind"],
    [17000, "Night Watch", "Hoothoot", "Extra Encounter Token", "Roost"],
    [16000, "Escape Artist", "Zubat", "Parting Shot", "Tailwind", "Clear Amulet"],
    [17000, "Understudy", "Shuppet", "Reroll", "Shadow Claw", "Scope Lens"],
    [17000, "Pickpocket", "Poochyena", "Extra Encounter Token", "Crunch", "Muscle Band"],
    [16000, "Smoke Screen", "Koffing", "Smokescreen", "Pain Split"],
    [16000, "Fortune Teller", "Natu", "Reroll", "Roost", "Covert Cloak"],
    [15500, "Field Research", "Chinchou", "Extra Encounter Token", "Water Pulse", "Air Balloon"],
    [17000, "Dream Catcher", "Munna", "Dream Ball Token"],
    [16000, "Trickster", "Zorua", "Counterspell", "Fake Tears"],
    [17000, "Web Weaver", "Joltik", "Infestation", "Shock Wave"],
    [17000, "Cold Snap", "Snom", "Extra Encounter Token", "Ice Beam"],
    [16000, "Buried Ambush", "Sandile", "Arena Trap", null, "Clear Amulet"],
    [16000, "Night Light", "Litwick", "Flame Curse", "Fire Spin"],
    [15000, "Time Traveler", "Dreepy", "Foresight Curse", "Breaking Swipe", "Clear Amulet"],
    [16000, "Spore Patrol", "Foongus", "Toxic Curse", "Clear Smog", "Black Sludge"],
    [17000, "Sweet Tooth", "Milcery", "Safeguard", "Draining Kiss", "Big Root"],
    [16000, "Mirror Match", "Inkay", "Inverse Candy", null, "Mirror Herb"],
    [16000, "Storm Warning", "Wattrel", "Haze Curse", "Rain Dance", "Air Balloon"],
    [17000, "Locksmith", "Klink", "Reroll", "Smart Strike", "Eviolite"]
  ],
  [
    [15000, "Prizefighter", "Riolu", null, "Power-Up Punch", "Punching Glove"],
    [15500, "Wrecking Crew", "Machop", null, "Drain Punch", "Punching Glove"],
    [15500, "Deep Current", "Buizel", null, "Aqua Jet", "Muscle Band"],
    [15000, "Heat Wave", "Growlithe", null, "Flame Charge", "Clear Amulet"],
    [15500, "High Voltage", "Elekid", null, "Thunder Punch", "Punching Glove"],
    [17000, "Rock Garden", "Geodude", null, "Rock Blast", "Loaded Dice"],
    [16000, "Wind Rider", "Taillow", null, "Facade", "Clear Amulet"],
    [17000, "Sonic Boom", "Whismur", null, "Hyper Voice", "Throat Spray"],
    [15500, "Mind Games", "Ralts", null, "Future Sight", "Wise Glasses"],
    [17000, "Seed Vault", "Shroomish", null, "Bullet Seed", "Loaded Dice"],
    [15000, "Sandstorm", "Gible", null, "Stomping Tantrum", "Clear Amulet"],
    [15500, "Frostbite", "Swinub", null, "Icicle Crash", "Wide Lens"],
    [15000, "Dragon Barrage", "Axew", null, "Dragon Claw", "Clear Amulet"],
    [16000, "After Hours", "Phantump", null, "Leech Seed", "Big Root"],
    [15000, "Rocket Fist", "Timburr", null, "Drain Punch", "Punching Glove"],
    [16000, "Reef Diver", "Finizen", null, "Liquidation", "Muscle Band"],
    [15500, "Backwards Clock", "Solosis", null, "Trick Room", "Room Service"],
    [16000, "Moonlit Bakery", "Fidough", null, "Dazzling Gleam", "Wise Glasses"],
    [15000, "Stunt Pilot", "Archen", null, "Dual Wingbeat", "Wide Lens"],
    [16000, "Steel Foundry", "Tinkatink", null, "Play Rough", "Air Balloon"],
    [15000, "Blizzard Pass", "Frigibax", null, "Icicle Crash", "Clear Amulet"],
    [15500, "Solar Flare", "Charcadet", null, "Heat Wave", "Wise Glasses"],
    [16000, "Stone Mason", "Nacli", null, "Iron Defense", "Eviolite"],
    [15500, "Ancient Jaw", "Tyrunt", null, "Crunch", "Muscle Band"]
  ],
  [
    [15000, "Dragon Nursery", "Dratini", null, null, "Eviolite"],
    [15500, "Iron Curtain", "Aron", null, null, "Rocky Helmet"],
    [17000, "Last Stand", "Magikarp", "Reroll", null, "Focus Sash"],
    [16000, "Fast Track", "Ponyta", null, null, "Choice Scarf"],
    [15000, "Glass Cannon", "Gastly", null, null, "Life Orb"],
    [15500, "Long Haul", "Slowpoke", null, null, "Leftovers"],
    [15000, "Heavy Hitter", "Larvitar", null, null, "Choice Band"],
    [15000, "Star Power", "Staryu", null, null, "Choice Specs"],
    [15500, "Storm Chaser", "Magnemite", "Reroll", null, "Assault Vest"],
    [15000, "Mountain Trek", "Bagon", null, null, "Heavy-Duty Boots"],
    [15500, "Counterplay", "Onix", "Reroll", null, "Weakness Policy"],
    [15500, "Treasure Hunter", "Cubone", "Extra Encounter Token", null, "Thick Club"],
    [15000, "Iron Hedge", "Ferroseed", null, null, "Rocky Helmet"],
    [15000, "Knight Errant", "Honedge", "Reroll", null, "Weakness Policy"],
    [16000, "Silver Screen", "Impidimp", null, "Light Screen", "Light Clay"],
    [16000, "Quick Draw", "Clauncher", null, null, "Choice Scarf"],
    [15000, "Royal Guard", "Pawniard", null, null, "Assault Vest"],
    [17000, "Home Stretch", "Wimpod", "Extra Encounter Token", null, "Heavy-Duty Boots"],
    [15500, "Silk Road", "Larvesta", null, null, "Heavy-Duty Boots"],
    [15000, "Dragon Hoard", "Goomy", "Extra Encounter Token", null, "Eviolite"],
    [16000, "Lucky Seven", "Minccino", "Reroll", null, "Loaded Dice"],
    [16000, "Ghost Ship", "Frillish", "Teleport", null, "Covert Cloak"],
    [16000, "Wild Card", "Rockruff", "Reroll", null, "Focus Sash"],
    [17000, "Gold Rush", "Gimmighoul", "Reroll", null, "Covert Cloak"]
  ]
];

function build([budget, name, pokemon, token, tm, item]) {
  if (!rows.some(row => row.displayName === pokemon && row.balanceTierLabel === "LC")) throw Error("Invalid kit species " + pokemon);
  const rewards = [];
  for (const [type, label, catalog] of [["TOKEN", token, tokens], ["TM", tm, tmShopData], ["ITEM", item, itemShopData]]) {
    if (!label) continue;
    const product = catalog.find(row => row.name === label && !row.retired && !row.cannotPurchase && !row.shopAction);
    if (!product?.price) throw Error("Missing kit reward " + label);
    rewards.push({ type, product });
  }
  const cost = 5000 + rewards.reduce((sum, row) => sum + row.product.price, 0);
  const cash = budget - cost;
  if (![15000, 15500, 16000, 17000].includes(budget) || cash < 3000 || cash % 50) throw Error("Invalid kit budget " + name);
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
