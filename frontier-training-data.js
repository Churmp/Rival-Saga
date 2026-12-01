const frontierTrainingOffers = Object.freeze([
  { id: "day-care", name: "Day Care", price: 2500, targets: 1, reward: "tm", levels: 3 },
  { id: "group-training", name: "Group Training", price: 2500, targets: 1, levels: 3 },
  { id: "tm-workshop", name: "TM Workshop", price: 2500, targets: 1, reward: "tm" },
  { id: "silph", name: "Silph Co. R&D", price: 3000, targets: 1, reward: "silph" },
  { id: "move-research", name: "Move Research", price: 3500, targets: 1, reward: "move", researchChoices: 5 },
  { id: "ability-research", name: "Ability Research", price: 3500, targets: 1, reward: "ability", researchChoices: 4 },
  { id: "move-trial", name: "Move Trial", price: 4000, targets: 1, reward: "move", temporary: true },
  { id: "ability-trial", name: "Ability Trial", price: 4000, targets: 1, reward: "ability", temporary: true },
  { id: "badge-training", name: "Badge Training", price: 4000, targets: 0, badge: true },
  { id: "stab-injection", name: "STAB Injection", price: 4500, targets: 1, reward: "stab" },
  { id: "certification", name: "Battle Certification", price: 5000, targets: 1, effect: "badgeReduction", rare: true },
  { id: "ability-injection", name: "Ability Injection", price: 6000, targets: 1, reward: "ability", rare: true },
  { id: "move-injection", name: "Move Injection", price: 6000, targets: 1, reward: "move", rare: true },
  { id: "tera-crown", name: "Tera Crown", price: 5000, targets: 1, effect: "teraCrown", rare: true }
]);
if (typeof module !== "undefined" && module.exports) module.exports = frontierTrainingOffers;
