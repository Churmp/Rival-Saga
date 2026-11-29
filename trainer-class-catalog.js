// Player-facing summaries from the August 18, 2026 V2 Trainer Class compendium.
// Only explicit runtime integrations execute rules from this catalog.
const TRAINER_CLASS_CATALOG = [
  {
    name: "Fisherman",
    types: ["Water", "Ice"],
    routeChosenCatch: true,
    routeReroll: { id: "catch-and-release", name: "Catch And Release", types: ["Water", "Ice"], duplicateReward: 500 },
    abilities: [
      ["Type Package --- Water / Ice", "Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the $5,000 recipient discount.…"],
      ["Tackle Box", "When you gain this class, gain 3 of each Rod type."],
      ["Chosen Catch", "Before resolving a Route encounter, choose 1 known Water- or Ice-type permanent resident on that Route. If your encounter rolls a Pokémon naturally matching Water or Ice, you may acquire the chosen resident instead."],
      ["Catch And Release", "When you encounter a Water- or Ice-type Pokémon, you may immediately reroll that encounter. When you catch or reroll a duplicate Water- or Ice-type Pokémon, gain $500."],
      ["School Of Fish", "For every 2 Water- or Ice-type Pokémon you brought, gain 1 Extra Encounter Token and 1 Reroll Token, then choose 1 Water- or Ice-type Pokémon you brought; it permanently gains 1 Level."],
      ["Drag Under", "When any player rolls a wheel, you may release 1 Water- or Ice-type Pokémon from your roster. That player must reroll that wheel."],
      ["Cold Storage", "Whenever you release a Water- or Ice-type Pokémon, choose 1 Token you own. That Token cannot be stolen or destroyed until the End of the Next Gym. You may still use it normally."]
    ]
  },
  {
    name: "Aroma Lady",
    types: ["Grass", "Fairy"],
    battlePayout: { opponentBerryReward: 300 },
    abilities: [
      ["Type Package --- Grass / Fairy", "Shared Grass / Fairy Type Package. Includes Type Vision: privately know permanent Route residents whose natural typing matches either class type, even if not publicly discovered."],
      ["Berry Access", "All legal Berries are available to you without needing to own that Berry."],
      ["Berry Harvest", "Once per Gym at End of Battle Phase, if you brought a Berry, choose 1 Berry you brought and add it to your inventory."],
      ["Berry Market", "At End of Battle Phase, gain $300 for every Berry brought to Battle Phase by another player. Each Berry counts separately."],
      ["Shared Garden", "At End of Battle Phase, for each other player who brought 0 Berries, choose 1 Pokémon you brought to Battle Phase. That Pokémon gains 2 levels. The same Pokémon may be chosen more than once."],
      ["Bitter Fragrance", "At End of Battle Phase, pay $1,000 and choose one Pokémon that brought a Berry to Battle Phase. Restrict that Pokémon for 1 Gym."]
    ]
  },
  {
    name: "Firebreather",
    types: ["Fire", "Fighting"],
    acquisitionGrant: { tms: ["Will-O-Wisp"] },
    abilities: [
      ["Type Package --- Fire / Fighting", "Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the $5,000 recipient discount.…"],
      ["Will-O-Wisp", "When you gain this class, obtain Will-O-Wisp permanently."],
      ["Flame Act", "At Team Lock, if you brought at least 1 Fire- or Fighting-type Pokémon, gain 1 Flame Orb Curse. If you brought at least 3, gain 3 Flame Orb Curses instead."],
      ["Feed The Flame", "At the End of the Battle Phase, count the Pokémon brought holding Flame Orb because of your Flame Orb Curses. Rewards are cumulative: 1 grants +1 Level to a Fire/Fighting Pokémon you brought; 2 grants an Egg Move; 3 grants an Incinerate Token; 5 grants an additional Incinerate Token."],
      ["Burn Payout", "At End of Battle Phase, gain the burn payout once for each unique Pokémon species burned during the Battle Phase. Deduplicate by species across all players and games: four Meganium count once; Meganium and Bayleef count twice."],
      ["Smoke Signal", "Once per Gym, when another player protects a Pokémon from your Flame Orb Curse, regain that Flame Orb Curse. You cannot use another Curse during that Sabotage, and cannot use the regained Flame Orb Curse on that protected Pokémon during that Sabotage."]
    ]
  },
  {
    name: "Electrician",
    types: ["Electric", "Steel"],
    acquisitionGrant: { tms: ["Thunder Wave"] },
    abilities: [
      ["Type Package --- Electric / Steel", "Uses the shared Electric package with Steel secondary."],
      ["Thunder Wave", "When you obtain this class, permanently obtain Thunder Wave."],
      ["Live Wire", "All Pokémon in your party may learn Volt Switch."],
      ["Current Transfer", "Your Electric- and Steel-type Pokémon may transfer buffs and nerfs between each other. During Team Building, transfer buffs or nerfs. After Team Lock, only nerfs may be transferred, including during Sabotage and Team Preview. Curses count as nerfs."],
      ["Paralysis Bounty", "At End of Battle Phase, gain $200 for each unique opposing Pokémon you paralyzed during the Battle Phase."],
      ["Fully Paralyzed", "At End of Battle Phase, for each player you defeated this Gym, choose 1 Pokémon, 1 Item, 1 TM, and 1 Token. That player cannot use the chosen resources during the next Gym."],
      ["Volt Switch", "Before one of your battles begins, permanently swap 1 Pokémon in your party for 1 Electric- or Steel-type Pokémon in your roster."]
    ]
  },
  {
    name: "Ninja",
    types: ["Poison", "Grass"],
    acquisitionGrant: { tms: ["Toxic"] },
    abilities: [
      ["Type Package --- Poison / Grass", "Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the $5,000 recipient discount.…"],
      ["Toxic", "When you gain this class, obtain Toxic permanently."],
      ["Hazard Pay", "At the end of the Battle Phase, gain $300 for each unique opposing Pokémon that became poisoned or badly poisoned because of your effects this Gym, and $150 for each unique opposing Pokémon that became paralyzed or asleep because of your effects.…"],
      ["Toxic Cultivation", "At the end of the Battle Phase, each Poison-type or Grass-type Pokémon you brought to Battle Phase gains +1 level.…"],
      ["Venom Seal", "Once per Gym during Team Building, choose 1 type. No players can bring Pokémon of that type to Battle Phase. A dual-type Pokémon cannot be brought if either of its types matches the sealed type."],
      ["Smoke Bomb", "At any time, you may pay half the normal price of a Smokescreen Token to immediately purchase and use a Smokescreen Token.…"]
    ]
  },
  {
    name: "Youngster",
    types: [],
    abilities: [
      ["Partner Pokémon", "When you gain this class, choose any Pokémon you can legally add to your Active Roster. Add it to your Active Roster and make it your Partner Pokémon. If your Partner leaves your roster, choose a new Partner at the start of the next Action Phase."],
      ["Beginner's Grit", "Whenever you lose a battle, choose 1 Pokémon you brought to that battle. That Pokémon gains +1 level. There is no use limit."],
      ["Partner Bond", "At the end of each Gym, if your Partner Pokémon was brought to Battle Phase, it gains +1 level. If it scored 3 or more KOs that Gym, it gains +1 additional level. If it scored 6 or more KOs, it learns 1 legal Egg Move."],
      ["Partner Promise", "Once per Gym, when another player's effect would release, steal, or forcibly remove your Partner Pokémon from your roster, prevent that effect. Costs are not refunded."],
      ["Role Model", "At the end of each Gym, choose another player's Gym MVP. Then choose 1 Pokémon you brought to Battle Phase this Gym. That Pokémon permanently learns 2 moves that the chosen Gym MVP can legally learn."],
      ["Rookie Interference", "While you have this class, the highest-ranked player in the current Series and their Pokémon are unaffected by your effects.…"],
      ["Breakout Performance", "At the end of each Gym, if 1 Pokémon on your Battle Phase team scored 10 or more KOs, you may trigger Breakout Performance.…"]
    ]
  },
  {
    name: "Mystic",
    types: ["Psychic", "Dragon"],
    preBattleReward: { name: "Psychic Payday", type: "Psychic", amountPerPokemon: 500 },
    abilities: [
      ["Type Package --- Psychic / Dragon", "Shared Psychic / Dragon Type Package. Includes Type Vision: privately know permanent Route residents whose natural typing matches either class type, even if not publicly discovered."],
      ["Psychic TM", "When you obtain this class, choose and permanently obtain any Psychic-type TM."],
      ["Emergency Escape", "At any legal time, immediately buy an Immunity or Teleport Token for 50% off and use it."],
      ["Foresight Preview", "You may use Foresight Tokens during Team Preview. When you do, every player chooses 3 sets from their team and reveals them only to you."],
      ["Psychic Payday", "Gain $500 for each Psychic-type Pokémon you bring to Battle Phase."],
      ["Shrine", "Spend a Shrine use at the Battle Tent to add Shrine Training: choose Psychic or Dragon, pay the normal Dragon's Den price, and permanently give one eligible Pokémon both 1 chosen legal move and 1 chosen AAA-approved Ability."]
    ]
  },
  {
    name: "Hex Maniac",
    types: ["Ghost", "Bug"],
    abilities: [
      ["Type Package --- Ghost / Bug", "Uses the shared Ghost package with Bug secondary."],
      ["Double Grave", "After Team Preview and all team alterations are complete, gain 1 Curse Wheel roll for every 2 Ghost- or Bug-type Pokémon on the final Battle Phase team. A Pokémon counts once even if both types."],
      ["Hexproof Breaker", "After another player prevents or becomes unaffected by one of your Curses, or after a locked-team swap removes a Pokémon from one of your Curse applications, resolve that prevention/swap first.…"],
      ["Cursed Mark", "For the current Gym and next 2 Gyms, every Curse you successfully resolve also affects each legally targetable Pokémon carrying your Cursed Mark. Marks expire after duration or immediately when you lose Hex Maniac."],
      ["Ability Hex", "During Sabotage, choose one Pokémon on a locked Battle Phase team and overwrite its ability with Truant, Slow Start, or Stall for the Battle Phase. The Pokémon must use the overwritten ability. Ability Hex counts as a Curse."]
    ]
  },
  {
    name: "Bug Catcher",
    types: ["Bug", "Ground"],
    abilities: [
      ["Type Package --- Bug / Ground", "Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the $5,000 recipient discount.…"],
      ["Bug Net", "Once per Gym when any player has a pending encounter, use Bug Net to replace it. On yourself: 1 random Bug from the current Battle Tier or lower. On an opponent: 1 random Bug from a tier lower than current; they must take it. No opponent use if no lower tier exists."],
      ["Spider Web", "While you have this class, when you use an Arena Trap Token, you may turn it into Spider Web. Choose up to 2 different players; you may choose yourself as one.…"],
      ["Web Spinner", "While you have this class, your Bug-type and Ground-type Pokémon may learn Sticky Web."],
      ["Web Harvest", "Once per Gym, immediately after you catch a Bug- or Ground-type Pokémon, you may pay $2,000 to gain 1 Temporary Arena Trap. It expires at the End of the Gym."],
      ["Metamorphosis", "Once per Gym, at the End of the Battle Phase, choose 1 Bug-type Pokémon you brought. Permanently transform it into any Bug-type Pokémon from the next Battle Tier or below."]
    ]
  },
  {
    name: "Birdkeeper",
    types: ["Flying", "Normal"],
    acquisitionGrant: { item: "Heavy-Duty Boots" },
    abilities: [
      ["Type Package --- Flying / Normal", "Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the $5,000 recipient discount.…"],
      ["Heavy-Duty Boots", "When you obtain this class, obtain 1 Heavy-Duty Boots permanently."],
      ["Flock Bonus", "Once per Gym, whenever you obtain a Flying-type Pokémon, you may immediately add another random Flying-type Pokémon to your roster."],
      ["Fly", "When taking a Route Encounter Action, you may Fly instead: release 2 Flying-type Pokémon, choose any Route, reveal 4 encounter options, and acquire up to 2. You may release 1 additional Flying-type Pokémon to reroll all 4 options once."],
      ["Shared Movepool", "Your Flying types have access to moves from the last 3 Flying types you caught. If one of those last 3 Flying types is removed from the roster, access is lost until a new Flying type is caught.…"]
    ]
  },
  {
    name: "Blackbelt",
    types: ["Fighting", "Dark"],
    abilities: [
      ["Type Package --- Fighting / Dark", "Uses the shared Fighting package with Dark secondary."],
      ["Fighting TM", "When you obtain this class, permanently obtain 1 Fighting-type TM."],
      ["Unshaken", "Your Pokémon's buffs cannot be changed or removed by other players."],
      ["Fighting Draw", "Whenever you obtain a Fighting-type Pokémon, immediately add another random Fighting-type Pokémon to your roster."],
      ["Priority Training", "At End of Battle Phase, choose 1 Pokémon you brought and permanently teach it any priority move."],
      ["Limit Break Training", "At End of Battle Phase, choose 1 Pokémon you brought. Restrict it, then increase its EV Cap by 252. The EV-cap increase remains until you lose Blackbelt."]
    ]
  },
  {
    name: "Mechanic",
    types: ["Steel", "Fire"],
    routeAcquisitionReward: { id: "steel-spark", name: "Steel Spark", types: ["Steel", "Fire"] },
    abilities: [
      ["Type Package --- Steel / Fire", "Shared Steel / Fire Type Package. Includes Type Vision: privately know permanent Route residents whose natural typing matches either class type, even if not publicly discovered."],
      ["Full Shop Access", "Your Item and TM Shops are completely unlocked."],
      ["Salvage Market", "During Shop Phase, you may sell Items, TMs, and Tokens for 50% of their value."],
      ["Iron Ball Supply", "At Start of Battle Phase, gain 1 Iron Ball Curse."],
      ["Steel Spark", "Once per Gym, when you obtain a Steel- or Fire-type Pokémon, immediately gain 1 free Route encounter opportunity. This does not spend an Action."],
      ["Scrap Metal", "At End of Battle Phase, choose any Steel-type Pokémon a player brought. Release it. Then gain $3,000 and 1 Iron Ball Curse."],
      ["Overload Loop", "If a Pokémon with an Iron Ball Curse was brought to Battle Phase, you may use Scrap Metal again."]
    ]
  },
  {
    name: "Snowboarder Skier",
    types: ["Ice", "Ghost"],
    abilities: [
      ["Type Package --- Ice / Ghost", "Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the $5,000 recipient discount.…"],
      ["Frost Counters", "Frost Counters are player statuses applied by your Snowboarder / Skier abilities. A player can have a maximum of 3 Frost Counters from you.…"],
      ["Stance Swap", "Once per Gym, during any legal control-effect window, you may activate Stance Swap. It cannot be activated as a response.…"],
      ["Shared Technique", "During Team Building, choose 2 Ice-type Pokémon from your roster. Those Pokémon cannot be brought to Battle Phase. Your Ice-type Pokémon brought to Battle Phase may learn any moves known by those 2 chosen Pokémon for this Battle Phase.…"],
      ["Cold Front", "While in Snowboarder Stance, during the Action Phase, the first time each Gym you visit the same location as another player, apply 1 Frost Counter to that player."],
      ["Powder Trail", "While in Skier Stance, at the end of the Battle Phase, apply 1 Frost Counter to each player you defeated this Gym."],
      ["Cold Tax", "After you switch into Snowboarder Stance, you may trigger Cold Tax. Each player pays you $250 for each Frost Counter they have from you."],
      ["Downhill Target", "After you switch into Skier Stance, you may trigger Downhill Target. Choose 1 player with at least 1 Frost Counter from you.…"],
      ["Permafrost", "After you switch stances, after the new stance trigger resolves or is skipped, you may trigger Permafrost. Remove 3 Frost Counters from 1 player. Choose 1 Trainer Class ability that player controls. That ability is Frozen until that player changes classes. A Frozen ability cannot be used and has no effect. This effect ignores Trainer Class abilities."]
    ]
  },
  {
    name: "Dragon Tamer",
    types: ["Dragon", "Flying"],
    abilities: [
      ["Type Package --- Dragon / Flying", "Shared Dragon / Flying Type Package. Includes Type Vision: privately know permanent Route residents whose natural typing matches either class type, even if not publicly discovered. Listed Dragon ability pool remains Pressure, Rough Skin, Dragon's Maw, Neuroforce, Mega Launcher, Mold Breaker."],
      ["Dragon Calling", "Once per Gym when taking a Route Encounter Action, pay $2,000 and use Dragon Calling instead of the normal encounter. Choose Dragon or Flying, generate 4 random Pokémon of that type from up to 2 Battle Tiers above current, and choose 1 to acquire."],
      ["Dragon Trial", "At the end of each Gym, if 2 different Dragon-type Pokémon you brought to Battle Phase each scored 4 or more KOs, both Pokémon gain +3 levels and 1 legal Egg Move."],
      ["Badge Offering", "Once per Gym, consume a Gym Badge on a party slot containing a Dragon-type Pokémon. That Gym Badge has x3 effect. The boosted slot must contain a Dragon-type Pokémon during Battle Phase or the boost is lost.…"],
      ["Dragon's Presence", "Once per Gym during Team Building, choose 1 opposing Pokémon being prepared for Battle Phase. Haze 1 non-natural buff from that Pokémon for this Battle Phase only."],
      ["Ancient Roar", "Once per Gym, when another player's Pokémon would be swapped for a different Pokémon after Team Lock, you choose which eligible Pokémon on their locked team is swapped in. Ancient Roar does not create a swap; it only controls an existing forced swap."]
    ]
  },
  {
    name: "Fairy Tale Girl",
    types: ["Fairy", "Psychic"],
    abilities: [
      ["Type Package --- Fairy / Psychic", "Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the $5,000 recipient discount.…"],
      ["Silencing Aura", "When a Pokémon gains a buff, you may apply Silencing Curse to that Pokémon. The buff resolves first; Silence is a follow-up effect, not prevention. If Silence resolves, the affected player revises that Pokémon to 2 legal move slots."],
      ["Vow of Silence", "During Team Building, apply Silencing Curse to one Pokémon you own. Current alpha duration text is 2 Gyms; final player-facing copy still needs confirmation."],
      ["Fairy Tale Transformation", "When a Pokémon you own becomes Silenced, immediately give that Pokémon 1 Normal- or Fairy-type move and 1 ability ending in -ate or -ize. Current timing design treats the grants as temporary while the Pokémon remains Silenced unless final text says otherwise."],
      ["Curtain Call", "When you use a Parting Shot Token or equivalent Parting Shot-style effect, cleanse the relevant Curse, then you may swap a Pokémon on your team for a Pokémon in your roster and Silence the swapped-in Pokémon."]
    ]
  },
  {
    name: "Plasma Grunt",
    types: ["Dark", "Poison"],
    abilities: [
      ["Type Package --- Dark / Poison", "Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the $5,000 recipient discount.…"],
      ["Liberation Tactics", "At Start-of-Gym Resolution, gain 1 Wicked Blow Token."],
      ["Corrupt Payroll", "After Team Preview is complete and teams move into actual battles, gain $500 for each Dark-type or Poison-type Pokémon on your locked Battle Phase team. A Dark/Poison Pokémon counts twice."],
      ["Dirty Trick", "Once per Gym, when another player uses an activated effect or resolves a triggered effect, call heads or tails and flip a coin.…"],
      ["Pokémon Center Shutdown", "While you have this class, the Pokémon Center is closed. Players cannot use it."],
      ["Mass Liberation", "Once per series during the Action Phase, choose up to 2 Pokémon from each other player's active roster. Each chosen Pokémon's owner may pay you $3,000 per chosen Pokémon to prevent its release.…"]
    ]
  },
  {
    name: "Hiker",
    types: ["Ground", "Rock"],
    oldTrailDiscoveries: 3,
    abilities: [
      ["Type Package --- Ground / Rock", "Shared Ground / Rock Type Package. Includes Type Vision: privately know permanent Route residents whose natural typing matches either class type, even if not publicly discovered."],
      ["Random Find", "At the beginning of every Gym, obtain 1 random Item."],
      ["Old Trail", "The first time each Gym you take a Route Encounter Action, choose a Route, reveal 3 random undiscovered permanent residents there as normal public discoveries, resolve your normal encounter on that Route, and gain 1 Extra Encounter Token."],
      ["Trail Experience", "Whenever you obtain a Rock- or Ground-type Pokémon, gain 1 Trail Counter. Whenever you catch 2 Pokémon that were not in any other player's Active Roster when caught, gain 1 additional Trail Counter. Each Trail Counter adds 50 EVs to your Stone EV Pool; spending one permanently reduces the pool by 50 EVs."],
      ["Field Work", "Whenever you gain a Trail Counter, gain $250."],
      ["Trailside Trading", "During the Shop Phase, you may sell Items you own for half their purchase price. Spend 1 Trail Counter while selling an Item to sell it for its full purchase price instead."],
      ["Rock Slide", "At the End of the Battle Phase, you may spend 3 Trail Counters to use Wicked Blow on 1 Pokémon another player brought to that Battle Phase."]
    ]
  },
  {
    name: "Parasol Lady",
    types: [],
    acquisitionGrant: { tms: ["Rain Dance", "Sunny Day", "Sandstorm", "Snowscape"], duplicateTmReward: 2000 },
    abilities: [
      ["Weather Institute", "Permanently obtain Rain Dance, Sunny Day, Sandstorm, and Snowscape; gain $2,000 for each already owned."],
      ["Weather Ball Coverage", "All Pokémon in your party may learn Weather Ball."],
      ["Open Forecast", "After all Gym Modifiers are rolled, choose 1 rolled modifier slot. Roll 1 additional modifier from that slot's same rarity pool, then choose whether the slot keeps its original modifier or uses the new one. The slot's rarity and total modifier count do not change."],
      ["Forecast Partner", "Gain Castform."],
      ["Castform Forecast", "Castform gains 2 levels for each unique weather condition set during Battle Phase."],
      ["Forecast Pairing", "During Team Building, choose up to 2 configured weather-related moves or abilities for $3,000 each. Orichalcum Pulse and Mega Sol are blocked entries. The Forecast Pool is a configured whitelist."],
      ["Forecast Transfer", "At End of Gym, if you used 2 Forecast Pairing selections, release both recipients and pay $5,000 to permanently transfer one selected move or ability to a different Pokémon."]
    ]
  },
  {
    name: "Rocket Grunt",
    types: [],
    abilities: [
      ["Stick-Up", "During Action Phase, when you visit the same location as another player, pay $2,000 to steal 1 TM they own or $3,000 to steal 1 Item they own. Master Ball Items cannot be stolen; Master Ball and Ultra Ball TMs remain legal targets."],
      ["Team Rocket Supply", "When you obtain this class, gain 2 Temporary Steal Tokens. They count mechanically as Steal Tokens and use normal Steal Token rules/counterplay, but may only be used at End of Battle Phase while you still hold Rocket Grunt.…"],
      ["Grunt Muscle", "After Team Preview and all team alterations are complete, each Pokémon on your final Battle Phase team gains 3 temporary levels for every individual Battle Tier step it is below the current Battle Tier cap. Elite tiers count as individual steps."]
    ]
  },
  {
    name: "Sailor",
    types: [],
    abilities: [
      ["Life on the Seas", "On your first Route Encounter each Gym, you may choose a Heading and receive a free standard Type Injection. If the Pokémon you finally acquire naturally matches the Heading, gain that Type Plate and keep sailing on your next Route Encounter; miss and the voyage ends for the Gym."],
      ["Treasure Island", "Once per Gym, Find a Passage can replace a Sailor Route result with 1 random current-tier-or-lower Pokémon of a chosen type. While holding 3 different Type Plates, you may destroy them to Discover Treasure Island for a six-Pokémon above-tier customized choice, $5,000, and a random Treasure Cache."],
      ["Smuggled Technique", "Spend a Type Plate to smuggle one illegal same-type move into Battle Phase."],
      ["Helping Hand", "Sell each other player one extra Action per Action Phase."],
      ["Maroon", "Sacrifice five Pokémon to erase EVs from five chosen types for everyone, including yourself."]
    ]
  },
  {
    name: "Professor",
    types: [],
    abilities: [
      ["Starter Research", "When you gain this class, randomly receive 1 Grass starter, 1 Fire starter, and 1 Water starter. Each gains +1 Level."],
      ["Sent To The Professor", "Whenever another player releases a Pokémon, add that Pokémon to your roster. The releasing player may pay you $1,000 to prevent this and release it normally. This applies even when the Pokémon is released as a cost, unless that release is explicitly marked unrecoverable."],
      ["Starter Trial", "At the end of each Gym, if you brought 2 or more starter Pokémon to Battle Phase, check each starter on your Battle Phase team. Each starter that scored 5 or more KOs gains +2 Levels and 1 legal Egg Move."],
      ["Research Mentor", "While you currently hold Professor, roll for a perk every 6 Saga Points instead of every 8. If you lose Professor, return to the normal perk schedule."],
      ["Graduate Research", "Once per Gym during the Action Phase, release 1 starter Pokémon that has completed a Starter Trial. During the next Gym, the Pokémon in your first team slot may learn 1 move of its own primary type.…"]
    ]
  },
  {
    name: "Ace Trainer",
    types: [],
    acquisitionGrant: { badges: 2 },
    battlePayout: { momentumRate: 750, gymWinBadges: 1 },
    abilities: [
      ["Elite Recruit", "When you obtain this class, Unban 1 Pokémon. Then choose 1 Pokémon from exactly one Battle Tier above the current Battle Tier cap and add it to your roster. Normal Battle Tier legality still applies."],
      ["Untouchable", "At Start of Gym, gain 1 Presence for every 2 battles won during the previous Gym, max 2. When you or one of your Pokémon would be affected by a negative effect, spend 1 Presence to prevent that effect against that player or Pokémon.…"],
      ["Momentum Mastery", "Your Momentum payout is $750 per Momentum instead of $500."],
      ["Badge Case", "When you obtain this class, gain 2 Gym Badges. Whenever you win a Gym, gain 1 Gym Badge."],
      ["Elite Conditioning", "At End of Battle Phase, each Pokémon you brought to Battle Phase gains 50 additional EVs."]
    ]
  },
  {
    name: "Rich Kid",
    types: [],
    gymStartReward: { name: "Daddy's Money", amount: 2500 },
    abilities: [
      ["Rental Stable", "When you obtain this class, select 1 Pokémon from every Tier and add the selected Pokémon to your Rental Stable."],
      ["Secret Rental", "Once per Gym, secretly bring 1 Rental Pokémon to Battle Phase. During Team Preview, pay $1,000 multiplied by that Rental Pokémon's Tier value. A rental can only be used once."],
      ["Premium Selection", "After rolling a normal Route encounter, spend 1 charge and $2,000 to generate 8 random Pokémon from that result's exact Battle Tier and choose 1 to acquire instead. Start with 2 charges; a Gym win restores 1, max 2."],
      ["Daddy's Money", "At the start of every Gym, gain $2,500."],
      ["Compensation Payout", "If a Pokémon you own or an encounter you rolled is banned, stolen, cursed, restricted, or rerolled by another player, immediately gain $1,000."],
      ["Loan", "During the Action Phase, you may take a $10,000 loan. You cannot take another loan while unpaid debt remains. Repay $11,000 total to clear the loan.…"]
    ]
  },
  {
    name: "Collector",
    types: [],
    collectorWheelHitChance: 0.55,
    teamShowcasePartySize: 10,
    ownedTypeRouteReroll: { id: "type-collector", name: "Type Collector" },
    abilities: [
      ["Collector Wheel", "Each independent Route opportunity starts its own chain, including Extra Encounter Tokens and independent free opportunities. After each acquisition, spin for a 55% chance at another full encounter on the same Route. A miss ends the chain. Collector Wheel spins cannot be rerolled."],
      ["Team Showcase", "For every 10 Pokémon in your party, your team gains +1 level for this Gym."],
      ["Appraise Collection", "Before the Action Phase ends, choose 1 Pokémon caught during the current Action Phase by any player. Gain $600 multiplied by that Pokémon's tier value.…"],
      ["Complete The Collection", "When you have caught a Pokémon of every type, you may Promote into another class."],
      ["Type Collector", "Once per Gym, when your Route encounter rolls a Pokémon whose natural type is represented among Pokémon you own, you may reroll that encounter."]
    ]
  },
  {
    name: "Veteran",
    types: [],
    abilities: [
      ["Best Friend", "Gain an untouchable signature partner that steadily develops."],
      ["Old Friends", "Borrow one Legacy move for your current Battle Phase team."],
      ["Legacy Discount", "Buy Legacy Tickets for half price."],
      ["War Stories", "When you obtain Veteran, completely rebuild your Battle Box from eligible Legacy Pokémon up to its current maximum. After each Gym where Best Friend battled, you may retire 1 other active teammate you brought to Legacy and gain 1 Legacy Ticket."]
    ]
  },
  {
    name: "Gambler",
    types: [],
    abilities: [
      ["Bet Slip", "Bet $500 on every battle you are watching; correct picks pay $1,000."],
      ["Hot Streak", "Parlay a correct payout onto later predictions and keep doubling until you cash out or miss."],
      ["Parlay", "Call three winners correctly to earn a premium Pokémon choice."],
      ["Hedge", "Change one prediction immediately before that battle starts."],
      ["House Odds", "Start with rerolls, buy them cheaply, and use them on anyone's rolls."],
      ["Casino Regular", "Once per Action Phase, visit Game Corner without spending an Action. Once during that visit, reroll 1 eligible Game Corner result; the specific game defines whether its result is eligible, and resolved choices cannot be rewound."],
      ["Full House Jackpot", "If every Bet Slip prediction you made is correct, your next Game Corner visit comps the base entry cost of every game once. Upgrades still cost normally and all game restrictions remain."]
    ]
  },
  {
    name: "Ranger",
    types: [],
    abilities: [
      ["Ranger Authority", "Use Ranger Base once per Gym without spending an Action."],
      ["Seasonal", "Freely adapt your own forms and sell permanent form changes to other players."],
      ["Natural Adaptation", "Your first self-form change each Gym permanently develops that Pokémon."],
      ["Encounter Expert", "Once per Gym, reroll every Pokémon result generated by one encounter and keep the new results."],
      ["Field Experience", "Your entire submitted team gains Levels equal to the current Gym number."]
    ]
  },
  {
    name: "Breeder",
    types: [],
    abilities: [
      ["Selective Breeding", "Battle Tent Day Care is always available to you as an extra Training Offer. Once per Gym when using it, choose 1 trained Pokémon; instead of its normal TM reward, it permanently gains any legal Move or 1 AAA-approved Ability, while still gaining +3 Levels."],
      ["Daycare Pairing", "Whenever you use Battle Tent Day Care, you may train a second Pokémon even if the offer normally trains only one. Both receive normal Day Care training; Selective Breeding may enhance only one."],
      ["Rescue Shelter", "Rescue another player's would-be release and adopt it next Gym."],
      ["TM Discount", "Buy your first TM each Gym for half price."]
    ]
  },
  {
    name: "Juggler",
    types: [],
    abilities: [
      ["Juggle", "Your abilities exchange equivalent game pieces between two other players."],
      ["Catch Juggle", "Swap two Pokémon that different players caught this Action Phase."],
      ["Roster Juggle", "Pay $2,000 to exchange active-roster Pokémon between two players."],
      ["Prop Juggle", "Temporarily exchange two opponents' submitted held Items."],
      ["Keep One in the Air", "A Pokémon Juggle earns you a random Pokémon from the stronger exchanged tier."],
      ["Hot Potato", "Redirect one Sabotage effect away from your Pokémon."],
      ["Street Performance", "Collect $500 from every player you affected with Juggler abilities."]
    ]
  },
  {
    name: "Rival",
    types: [],
    abilities: [
      ["Infamy", "Annoy each opponent once per Gym to gain Infamy, but lose it when you lose battles."],
      ["Bully", "Pick one player to ignore completely and gain Infamy for beating them."],
      ["Notorious", "Dominating at maximum Infamy permanently expands your reputation."],
      ["Bad Reputation", "Lock in teamwide Levels equal to half your Infamy."],
      ["Dirty Tricks", "Spend 2 Infamy to add 1 additional legal target to a negative effect."],
      ["Trash Talk", "When you use a Silencing Curse, you may spend 1 Infamy to make its Silence permanent."],
      ["Later, Loser", "Trade 1 Infamy and two current-Natural-Tier-or-higher Pokémon for a Master Ball effect on a pending Route encounter."]
    ]
  },
  {
    name: "Protagonist",
    types: [],
    abilities: [
      ["Fame", "Help or transact with each opponent once to gain Fame, but lose Fame when you lose battles."],
      ["Rising Star", "Keep growing your maximum Fame when the whole table already knows you."],
      ["Star Power", "Lock in teamwide Levels equal to half your Fame."],
      ["Save the Day", "Spend 2 Fame to remove one entire player and their Pokémon from a negative effect."],
      ["Second Chance", "Once per Gym for each opponent, after their encounter result is finalized but before acquisition, offer Second Chance as a Transaction. If accepted, generate one additional result from the same encounter source/rules and let them choose the original or new result."],
      ["Shared Reward", "Create the same valuable Token for yourself and another player."],
      ["Supporting Cast", "Choose a co-star and copy one eligible ability they perform."],
      ["Plot Twist", "After seeing teams, legally rewrite one of your Pokémon's submitted sets."],
      ["Fan Favorite", "Earn $1,000 the first time another player helps you each Gym."]
    ]
  },
  {
    name: "Guitarist",
    types: ["Normal", "Electric"],
    abilities: [
      ["Type Package --- Normal / Electric", "Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the $5,000 recipient discount.…"],
      ["Sound TM", "When you gain this class, choose 1 Sound Move TM, 1 Normal-type Move TM, or 1 Electric-type Move TM. If a Normal- or Electric-type move is chosen, it counts as a Sound move only for Guitarist abilities while you hold this class."],
      ["Encore Training", "After Battle Phase, choose 1 Pokémon in your party that used a Sound move during Battle Phase. Permanently give it Punk Rock, any ability ending in -ate or -ize, or 1 Sound move. A Pokémon can learn a maximum of 2 Sound moves through Encore Training."],
      ["Sound KO Silence", "Every Pokémon knocked out by one of your Sound moves during Battle Phase is affected by Silencing Curse for 1 Gym."],
      ["Screech", "Twice per Gym, after you roll a wheel or after an opponent rolls a wheel, you may reroll that wheel 3 times and choose 1 result to replace the original result."],
      ["Improved Screech", "Twice per series, when using Screech, you may improve it. After rerolling the wheel 3 times, choose 2 results instead of 1; both chosen results replace the original result."],
      ["Win Recharge", "After winning a Gym, restore 1 Screech use."]
    ]
  },
  {
    name: "Painter",
    types: [],
    abilities: [
      ["Artist’s Toolkit", "Gain a large control and encounter toolkit when Painter is obtained, then remain locked into Painter through the End of the next Gym."],
      ["Sketch Training", "Privately bring one Pokémon with Sketch; during the next Gym it may use any legal move in one move slot while Painter is retained."],
      ["Class Smeargle", "Gain a class-only Smeargle that permanently Levels up for every illegal move or Ability you bring to Battle Phase."],
      ["Copy the Customization", "Pay $2,000 to permanently copy another player’s newly granted custom move or Ability onto one of your Pokémon."],
      ["Paint", "Once per Gym, spend an Action to create temporary copies of another player’s active-roster Pokémon and one Token they own."],
      ["Full Palette", "Select any legal Tera Type in Team Builder; each otherwise-illegal Tera Type brought costs $500 after Battle Phase."]
    ]
  },
  {
    name: "Scientist",
    types: [],
    abilities: [
      ["Fusion", "A Fusion combines a host's battle identity with a released donor's move and Ability access."],
      ["Fusion Lab", "Pay $3,000 and sacrifice one Pokémon to permanently fuse its access into another."],
      ["Specimen Procurement", "Each new Fusion immediately awards 1 random Pokémon from the combined Safari + Safari Elite pool."],
      ["Field Research", "Earn $500 per Fusion brought to Battle Phase."],
      ["Contingency Protocol", "Sacrifice a normal Pokémon to protect a Fusion, twice per Gym."],
      ["Experimental Stability", "Fusions ignore Haze and Clear Smog while Scientist is active."]
    ]
  },
  {
    name: "Winstrate Family",
    types: [],
    abilities: [
      ["Family Archive", "When you obtain Winstrate Family, move 3 Pokémon from Legacy into your Battle Box, then move 3 Pokémon from your Battle Box into your active party."],
      ["Family Visit", "Once per Gym when taking a Route Encounter Action, you may also make a free Legacy Encounter: reveal 3 random Battle Box Pokémon and choose 1 to retrieve."],
      ["Family Business", "After a loss, call a rematch with temporary current-tier family members."],
      ["Legacy Substitute", "Bring one Legacy Pokémon back for the rest of the Gym."],
      ["Family Memory", "Release the returning Legacy Pokémon so a current teammate inherits its battle identity."]
    ]
  },
  {
    name: "Actor",
    types: [],
    abilities: [
      ["Role", "Keep one copied Trainer Class ability as your current Role."],
      ["Casting Call", "Choose your Role at the Start of each Gym."],
      ["Quick Change", "Copy and immediately perform another player's eligible ability."],
      ["Steal the Spotlight", "Take over someone's ability, then steal a different Role from their class."],
      ["Costume Change", "Give a Pokémon Illusion for one battle and pay afterward."]
    ]
  },
  {
    name: "Ruin Maniac",
    types: ["Rock", "Water"],
    excavationShardCount: 3,
    abilities: [
      ["Type Package --- Rock / Water", "Use the shared type package. Primary type controls Z-Crystal/Tera access, move training, the listed ability pool, and the $5,000 recipient discount."],
      ["Rock Collection", "When you obtain Ruin Maniac, permanently obtain any 1 Rock-type TM."],
      ["Artifact Find", "At the Start of each Gym, gain 1 random Item."],
      ["Excavation", "Once per Gym when taking a Route Encounter Action, you may Excavate instead of the normal encounter to gain 3 random Shards. Each Shard is independently Red, Blue, or Green."],
      ["Field Research", "At the End of the Battle Phase, gain 1 random Shard for each Rock- or Water-type Pokémon you brought."],
      ["Ancient Power", "At 2 brought Rock/Water Pokémon, permanently give 1 brought Rock/Water Pokémon +1 Level. At 3, permanently give 1 brought Rock/Water Pokémon access to 1 TM Move available to it. Rewards are cumulative."],
      ["Smashed", "Rock-type Pokémon below the current Battle Tier that you brought may use Head Smash and either Reckless or Rock Head during that Battle Phase."],
      ["Workshop", "During the Shop Phase, spend 3 matching Shards to obtain any legal TM in that category: Red for Physical, Blue for Special, or Green for Status."],
      ["Shard Fusion", "Spend mixed Shard recipes to immediately use Negate, Master Ball, or Wicked Blow. The replicated effect is used immediately and is not added to your bag."]
    ]
  },
  {
    name: "Sage",
    types: [],
    abilities: [
      ["Indulgence", "Pay other players $500 the first time they sabotage someone other than you."],
      ["Sanctuary", "Opponents must pay you $1,000 to sabotage you."],
      ["Martyrdom", "Take the whole table's Sabotage onto yourself, get paid, and lose the class."],
      ["Blessing", "Reward one untouched Battle Phase Pokémon with a Blessing."],
      ["Divine Favor", "Blessings permanently grant Levels, then an Egg Move, then an approved Ability."],
      ["Intercession", "The first Curse aimed at someone else gives one of your Pokémon a Blessing."]
    ]
  }
];
