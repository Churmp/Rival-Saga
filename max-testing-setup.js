(function (root) {
  "use strict";

  const pokemonPool = [
    "Pikachu", "Charizard", "Blastoise", "Venusaur", "Gengar", "Dragonite", "Gyarados", "Snorlax",
    "Lucario", "Gardevoir", "Tyranitar", "Metagross", "Salamence", "Garchomp", "Rotom", "Scizor",
    "Mamoswine", "Togekiss", "Excadrill", "Hydreigon", "Aegislash", "Greninja", "Talonflame", "Sylveon",
    "Decidueye", "Incineroar", "Primarina", "Corviknight", "Dragapult", "Toxtricity", "Grimmsnarl", "Hatterene",
    "Rillaboom", "Cinderace", "Inteleon", "Ursaluna", "Basculegion", "Sneasler", "Meowscarada", "Skeledirge",
    "Quaquaval", "Garganacl", "Annihilape", "Kingambit", "Baxcalibur", "Gholdengo", "Clodsire", "Dondozo",
    "Arcanine", "Lapras", "Alakazam", "Machamp", "Nidoking", "Nidoqueen", "Crobat", "Ampharos",
    "Espeon", "Umbreon", "Breloom", "Milotic", "Flygon", "Walrein", "Weavile", "Magnezone",
    "Gliscor", "Volcarona", "Chandelure", "Haxorus", "Noivern", "Mimikyu", "Kommo-o", "Tinkaton"
  ];
  const itemNames = ["Leftovers", "Choice Band", "Choice Scarf", "Choice Specs", "Focus Sash", "Life Orb",
    "Assault Vest", "Rocky Helmet", "Heavy-Duty Boots", "Eviolite", "Expert Belt", "Sitrus Berry"];
  const tmNames = ["Protect", "Substitute", "Swords Dance", "Nasty Plot", "Calm Mind", "Dragon Dance", "U-turn",
    "Volt Switch", "Earthquake", "Ice Beam", "Thunderbolt", "Flamethrower", "Will-O-Wisp", "Stealth Rock", "Recover", "Roost"];

  function pokemonNames(playerIndex) {
    return Array.from({ length: 26 }, (_, index) => pokemonPool[(playerIndex * 26 + index) % pokemonPool.length]);
  }

  const api = { pokemonNames, itemNames: Object.freeze(itemNames), tmNames: Object.freeze(tmNames) };
  if (typeof module === "object" && module.exports) module.exports = { ...api, execute };
  else root.SagaMaxTestingSetup = api;

  function execute(game, user, command, now) {
    const fail = (status, error) => ({ status, error });
    if (require("./room-authority").ownerId(game) !== user.id) return fail(403, "Only the current room host can max test resources.");
    if (typeof command.requestId !== "string" || !command.requestId.trim() || command.requestId.length > 100) return fail(400, "A test setup request ID is required.");
    const previous = game.maxTestingReceipts?.find(row => row.userId === user.id && row.id === command.requestId);
    if (previous) return { duplicate: true, data: previous.data };
    if (command.expectedVersion !== game.version) return fail(409, "The room changed. Reload and try Max All Players For Testing again.");
    if (!game.state?.players?.length) return fail(409, "Open the room before applying the test setup.");

    const { randomUUID } = require("node:crypto");
    const { createRecord } = require("./roster-repair");
    const { itemShopData, tmShopData, utilityShopData } = require("./shop-data");
    const tokens = require("./token-effect-contract");
    const state = structuredClone(game.state), next = Object.defineProperties({}, Object.getOwnPropertyDescriptors(game));
    const source = "Max Testing Setup", rosterSource = "Testing / Max Setup";
    const phase = require("./provisional-declaration-runtime").phaseFor(state);
    const tokenOptions = new Map();
    for (const token of require("./token-shop-data")) {
      const canonical = tokens.inventoryDefinitionFor(token);
      tokenOptions.set(canonical?.id || token.id, { ...token, ...(canonical ? { canonicalDefinitionId: canonical.id } : {}) });
    }
    for (const token of tokens.list) {
      if (tokens.activationUsabilityFor(token).ok && !tokenOptions.has(token.id)) {
        tokenOptions.set(token.id, { id: token.id, canonicalDefinitionId: token.id, name: token.name, tokenType: token.timingCategory });
      }
    }
    for (const ticket of utilityShopData.filter(item => ["legacy", "game-corner"].includes(item.tokenType))) tokenOptions.set(ticket.id, ticket);
    const pools = [
      { options: [...tokenOptions.values()], quantity: 6, type: "TOKEN" },
      { options: itemNames.map(name => itemShopData.find(item => item.name === name)).filter(Boolean), quantity: 1, type: "ITEM" },
      { options: tmNames.map(name => tmShopData.find(item => item.name.toLowerCase() === name.toLowerCase())).filter(Boolean), quantity: 1, type: "TM" }
    ];
    const data = { trainers: state.players.length, pokemonAdded: 0, inventoryAdded: 0 };
    for (const [index, player] of state.players.entries()) {
      const previousBalance = Number(player.balance || 0);
      player.balance = Math.max(previousBalance, 999999);
      player.momentum = Math.max(Number(player.momentum || 0), 99);
      player.badgePoints = Math.max(Number(player.badgePoints || 0), 99);
      player.shopLevels ||= {};
      for (const key of ["items", "tms", "tokens"]) player.shopLevels[key] = Math.max(Number(player.shopLevels[key] || 0), 4);
      if (player.balance !== previousBalance) {
        (state.moneyLedger ||= []).unshift({ id: randomUUID(), playerId: player.id, direction: "gain",
          sourceType: "admin-max-testing-setup", sourceLabel: source, amount: player.balance - previousBalance,
          balanceBefore: previousBalance, balanceAfter: player.balance, series: state.series, gym: state.gym, phase, timestamp: now });
      }
      player.inventory ||= [];
      for (const { options, quantity, type } of pools) {
        for (const product of options) {
          const existing = player.inventory.filter(item => item.source === source && !item.consumed
            && (item.catalogId === product.id || (type === "TOKEN" && product.canonicalDefinitionId
              && tokens.inventoryDefinitionFor(item)?.id === product.canonicalDefinitionId))).length;
          for (let count = existing; count < quantity; count += 1) {
            player.inventory.push({ ...product, id: randomUUID(), catalogId: product.id, source,
              type: ["legacy", "game-corner"].includes(product.tokenType) ? "TICKET" : type,
              ...(type === "TM" ? { moveType: product.type } : {}), purchasedAt: now,
              originalPrice: Number(product.price || 0), price: Number(product.price || 0), discountPercent: 100 });
            data.inventoryAdded += 1;
          }
        }
      }
      const records = (state.pokemonRecords ||= []);
      for (const [slot, name] of pokemonNames(index).entries()) {
        const rosterType = slot < 20 ? "Active" : slot < 22 ? "Legacy" : "Released";
        const sampleExists = records.some(row => row.source === rosterSource && row.trainerId === player.id
          && row.rosterType === rosterType && (row.testingSetupSlot === slot ||
            (row.testingSetupSlot === undefined && (row.acquiredSpeciesName || row.baseSpecies || row.name) === name)));
        if (sampleExists) continue;
        const record = createRecord(state, player.id, name, now);
        if (!record) return fail(409, `The test preset could not find ${name} in the Pokémon catalog.`);
        record.source = rosterSource;
        record.testingSetupSlot = slot;
        record.rosterType = rosterType;
        if (rosterType === "Released") Object.assign(record, { status: "Released", rosterStatus: "released",
          releasedSeries: state.series, releasedGym: Number(state.gym), releasedAt: now, releaseReason: source });
        records.unshift(record);
        data.pokemonAdded += 1;
      }
    }
    require("./team-rule-context").syncOwnershipLists(state);
    (state.log ||= []).unshift({ id: randomUUID(), action: "admin", type: "admin-max-testing-setup", category: "admin",
      item: `Max testing setup applied to ${data.trainers} Trainers. Added ${data.pokemonAdded} Pokémon and ${data.inventoryAdded} inventory entries.`,
      player: user.displayName || "Room host", actorUserId: user.id, series: state.series, gym: state.gym, phase, timestamp: now });
    next.state = state;
    next.version = game.version + 1;
    next.updatedAt = now;
    next.maxTestingReceipts = [...(game.maxTestingReceipts || []), { id: command.requestId, userId: user.id, data }];
    return { game: next, data };
  }
})(globalThis);
