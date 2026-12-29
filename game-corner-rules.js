"use strict";

// Shared by browser visits and server-side game implementations. Catalog/effect
// readiness is deliberately supplied by the caller, never inferred from a name.
(function (root) {
  const prices = Object.freeze({ "token-roulette": 3000, "legendary-hunt": 3000, "alter-ego": 3000, "modifier-roulette": 1000 });
  const modifierWheel = Object.freeze([
    { id: "change", weight: 40 }, { id: "add", weight: 30 },
    { id: "remove", weight: 25 }, { id: "rigged", weight: 5 }
  ]);
  const alterEgoCards = Object.freeze([
    ...Array(4).fill("class-overlay"), ...Array(3).fill("perk-overlay"),
    "identity-draft", "double-life", ...Array(3).fill("bust")
  ]);
  function randomUnit(random) {
    const value = random();
    if (!Number.isFinite(value) || value < 0 || value >= 1) throw new Error("Invalid random draw.");
    return value;
  }
  function drawModifierOperation(activeCount, random = Math.random) {
    const roll = randomUnit(random);
    let threshold = 0;
    const selected = modifierWheel.find(entry => (threshold += entry.weight) > roll * 100).id;
    return { roll, selected, operation: activeCount === 0 && ["remove", "change"].includes(selected) ? "add" : selected };
  }
  function shuffleAlterEgo(random = Math.random) {
    const cards = [...alterEgoCards];
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(randomUnit(random) * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  }
  function drawPerkTier(random = Math.random) {
    const roll = randomUnit(random);
    return roll < 0.67 ? "Silver" : roll < 0.95 ? "Gold" : "Crystal";
  }
  function busy(session) {
    return Boolean(session?.pending || [session?.roulette, session?.hunt, session?.alterEgo, session?.modifierRoulette]
      .some(game => game?.status === "playing"));
  }
  function quote(session, gameId, balance) {
    if (!session || session.status !== "active" || busy(session)) return { error: "Finish the current game first." };
    if (!Object.hasOwn(prices, gameId)) return { error: "Unknown Game Corner game." };
    if ((session.playedGames || []).includes(gameId)) return { error: "Already played this visit." };
    if (!Number.isFinite(session.houseCredit) || session.houseCredit < 0 || !Number.isFinite(balance)) return { error: "Invalid Game Corner balance." };
    if(session.fullHouseJackpot)return {credit:0,paid:0};
    const credit = Math.min(prices[gameId], session.houseCredit);
    const paid = prices[gameId] - credit;
    return balance < paid ? { error: "You cannot afford this game." } : { credit, paid };
  }
  function lossCredit(session, gameId, eligibleUnplayedIds) {
    if (!(session.playedGames || []).includes(gameId)
      || (session.lossCreditGames || []).includes(gameId)
      || !eligibleUnplayedIds.some(id => Object.hasOwn(prices, id) && !(session.playedGames || []).includes(id))) return 0;
    (session.lossCreditGames ||= []).push(gameId);
    const credit=session.highRoller?1500:1000;
    session.houseCredit += credit;
    return credit;
  }
  const api = Object.freeze({ prices, modifierWheel, alterEgoCards, drawModifierOperation, shuffleAlterEgo, drawPerkTier, busy, quote, lossCredit });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RivalSagaGameCornerRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
