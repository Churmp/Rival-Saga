// Notion Chapter 12, reconciled 2026-11-21. See docs/sources/victory-road-v0.json.
// Token Gate is a bespoke persistent wheel, not an ordinary weighted slice pool.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.VictoryRoadCatalog = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const gates = [
  {
    "id": "training",
    "name": "Training Gate",
    "source": "https://www.notion.so/3cfee8471dea813b925aff04ee29eb7b",
    "weights": [
      18,
      14,
      11,
      8,
      6
    ],
    "slices": [
      {
        "id": "action-replay",
        "name": "Action Replay",
        "weights": [
          15,
          13,
          11,
          9,
          8
        ],
        "description": "resolve the standard Day Care/Breeder development package 3 times immediately."
      },
      {
        "id": "starter-pack",
        "name": "Starter Pack",
        "weights": [
          14,
          12,
          10,
          9,
          8
        ],
        "description": "gain 1 Badge, 1 Extra Encounter, and 2 Rerolls."
      },
      {
        "id": "lake-of-rage",
        "name": "Lake of Rage",
        "weights": [
          10,
          10,
          9,
          9,
          8
        ],
        "description": "gain 2 Rage Candy Bar effects."
      },
      {
        "id": "headstart",
        "name": "Headstart",
        "weights": [
          11,
          10,
          10,
          9,
          8
        ],
        "description": "+1 Action for the next 2 Gyms."
      },
      {
        "id": "battle-certification",
        "name": "Battle Certification",
        "weights": [
          10,
          10,
          10,
          9,
          8
        ],
        "description": "permanently reduce one Pokémon's Badge requirement by 1."
      },
      {
        "id": "ace-pass",
        "name": "Ace Pass",
        "weights": [
          4,
          6,
          8,
          10,
          12
        ],
        "description": "one Pokémon ignores its Badge requirement for 2 Gyms."
      },
      {
        "id": "fast-track",
        "name": "Fast Track",
        "weights": [
          3,
          5,
          7,
          9,
          11
        ],
        "description": "treat your personal Natural Battle Tier as 1 tier higher for the next Gym."
      },
      {
        "id": "candy-jar",
        "name": "Candy Jar",
        "weights": [
          10,
          10,
          9,
          8,
          7
        ],
        "description": "draw 10 Candies using the approved Candy Jar distribution."
      },
      {
        "id": "intensive-training",
        "name": "Intensive Training",
        "weights": [
          10,
          10,
          9,
          8,
          7
        ],
        "description": "one Pokémon gains +5 Levels and 2 legal TM moves."
      },
      {
        "id": "power-level",
        "name": "Power Level",
        "weights": [
          8,
          8,
          9,
          10,
          11
        ],
        "description": "choose a Fully Evolved Pokémon at least 2 Battle Tiers below the current Natural Battle Tier; it gains +4 Levels per full tier below, with no cap."
      },
      {
        "id": "rare-candy-xl",
        "name": "Rare Candy XL",
        "weights": [
          5,
          6,
          8,
          10,
          12
        ],
        "description": "one Pokémon immediately gains +10 Levels."
      }
    ]
  },
  {
    "id": "discovery",
    "name": "Discovery Gate",
    "source": "https://www.notion.so/3cfee8471dea819c8415ea12d396f1fd",
    "weights": [
      17,
      14,
      12,
      9,
      8
    ],
    "slices": [
      {
        "id": "route-explorer",
        "name": "Route Explorer",
        "weights": [
          15,
          13,
          11,
          9,
          8
        ],
        "description": "gain 3 Extra Encounter Tokens."
      },
      {
        "id": "survey-team",
        "name": "Survey Team",
        "weights": [
          13,
          12,
          10,
          9,
          8
        ],
        "description": "choose 1 Route and reveal all of its remaining hidden residents."
      },
      {
        "id": "uncharted-territory",
        "name": "Uncharted Territory",
        "weights": [
          14,
          12,
          11,
          10,
          8
        ],
        "description": "reveal 5 residents on 1 Route, then immediately encounter 1 of your choice."
      },
      {
        "id": "draft-pick",
        "name": "Draft Pick",
        "weights": [
          13,
          12,
          11,
          10,
          9
        ],
        "description": "generate 5 Pokémon 1 Battle Tier above current and choose 1."
      },
      {
        "id": "rare-sighting",
        "name": "Rare Sighting",
        "weights": [
          8,
          10,
          11,
          12,
          13
        ],
        "description": "generate 3 Pokémon 2 Battle Tiers above current and choose 1."
      },
      {
        "id": "lottery-pick",
        "name": "Lottery Pick",
        "weights": [
          5,
          6,
          8,
          10,
          12
        ],
        "description": "randomly obtain 1 Pokémon 3 Battle Tiers above current."
      },
      {
        "id": "missing-piece",
        "name": "Missing Piece",
        "weights": [
          2,
          4,
          7,
          10,
          13
        ],
        "description": "choose any eligible Pokémon 2 Battle Tiers above current."
      },
      {
        "id": "type-radar",
        "name": "Type Radar",
        "weights": [
          10,
          10,
          10,
          9,
          8
        ],
        "description": "choose a Type, reveal hidden matching Route residents, then add 1 matching resident to your roster."
      },
      {
        "id": "swarm",
        "name": "Swarm",
        "weights": [
          11,
          11,
          10,
          10,
          10
        ],
        "description": "reveal 6 random residents from 1 Route and choose 2 to encounter."
      },
      {
        "id": "deep-expedition",
        "name": "Deep Expedition",
        "weights": [
          9,
          10,
          11,
          11,
          11
        ],
        "description": "reveal an entire Route, then encounter 1 resident of your choice."
      }
    ]
  },
  {
    "id": "mastery",
    "name": "Mastery Gate",
    "source": "https://www.notion.so/3cfee8471dea81adb233eb103414d7be",
    "weights": [
      5,
      7,
      9,
      10,
      10
    ],
    "slices": [
      {
        "id": "move-injection",
        "name": "Move Injection",
        "weights": [
          5,
          7,
          9,
          11,
          13
        ],
        "description": "permanently teach 1 Pokémon any Move Injection-legal move."
      },
      {
        "id": "almost-any-ability",
        "name": "Almost Any Ability",
        "weights": [
          5,
          7,
          9,
          11,
          13
        ],
        "description": "permanently grant 1 Pokémon any allowed injected Ability."
      },
      {
        "id": "inheritance",
        "name": "Inheritance",
        "weights": [
          8,
          9,
          10,
          11,
          11
        ],
        "description": "release 1 Pokémon and give another Pokémon the donor's full move-and-Ability identity."
      },
      {
        "id": "experimentation",
        "name": "Experimentation",
        "weights": [
          15,
          14,
          12,
          10,
          8
        ],
        "description": "resolve a Silph Co. R&D customization roll for each of 3 Pokémon."
      },
      {
        "id": "move-draft",
        "name": "Move Draft",
        "weights": [
          15,
          14,
          12,
          10,
          9
        ],
        "description": "for up to 3 Pokémon, generate 8 injectable moves each and permanently choose 1 for each."
      },
      {
        "id": "ability-draft",
        "name": "Ability Draft",
        "weights": [
          14,
          12,
          11,
          10,
          8
        ],
        "description": "for up to 3 Pokémon, generate 4 allowed injected Abilities each and permanently choose 1 for each."
      },
      {
        "id": "stab-technique",
        "name": "STAB Technique",
        "weights": [
          15,
          13,
          11,
          10,
          9
        ],
        "description": "permanently teach 1 Pokémon any allowed move matching one of its Types."
      },
      {
        "id": "dna-splice",
        "name": "DNA Splice",
        "weights": [
          7,
          8,
          9,
          10,
          11
        ],
        "description": "release 1 Pokémon and permanently give another Pokémon 1 move and 1 Ability from that donor."
      },
      {
        "id": "tera-crown",
        "name": "Tera Crown",
        "weights": [
          13,
          12,
          11,
          9,
          8
        ],
        "description": "permanently give 1 Pokémon access to all Tera Types."
      },
      {
        "id": "masterpiece",
        "name": "Masterpiece",
        "weights": [
          3,
          4,
          6,
          8,
          10
        ],
        "description": "gain a free Move Injection or Almost Any Ability, or pay $5,000 to apply both to the same Pokémon."
      }
    ]
  },
  {
    "id": "token",
    "name": "Token Gate",
    "source": "https://www.notion.so/3cfee8471dea81809417d9f1f4efaf74",
    "weights": [
      15,
      12,
      10,
      8,
      6
    ],
    "slices": [
      {
        "id": "normal-token-combined",
        "name": "Normal Token — combined",
        "description": "gain the Token displayed on that space; displayed Tokens obey your placement's minimum-value floor."
      },
      {
        "id": "token-draft",
        "name": "Token Draft",
        "description": "reveal 6 eligible Tokens, choose 3."
      },
      {
        "id": "ditto-duo",
        "name": "Ditto Duo",
        "description": "gain 2 Ditto Tokens."
      },
      {
        "id": "token-contract",
        "name": "Token Contract",
        "description": "receive $15,000 of immediate-use Token Credit."
      },
      {
        "id": "double-draw",
        "name": "Double Spin",
        "description": "make 2 additional Token Gate spins."
      },
      {
        "id": "triple-draw",
        "name": "Triple Spin",
        "description": "make 3 additional Token Gate spins."
      },
      {
        "id": "token-vault",
        "name": "Token Vault",
        "description": "reveal 8 eligible Tokens, choose 4."
      }
    ],
    "selectionMode": "persistent-token-wheel",
    "roulette": {
      "spaces": 12,
      "normalSpaces": 6,
      "wildcardSpaces": 6,
      "loadCost": 2500,
      "maxLoads": 2,
      "minimumTokenValue": [
        5000,
        6000,
        7000,
        8000,
        9000
      ],
      "refill": "normal-token",
      "wildcards": [
        {
          "id": "double-draw",
          "name": "Double Spin",
          "weight": 30
        },
        {
          "id": "triple-draw",
          "name": "Triple Spin",
          "weight": 20
        },
        {
          "id": "token-draft",
          "name": "Token Draft",
          "weight": 15
        },
        {
          "id": "token-vault",
          "name": "Token Vault",
          "weight": 15
        },
        {
          "id": "ditto-duo",
          "name": "Ditto Duo",
          "weight": 10
        },
        {
          "id": "token-contract",
          "name": "Token Contract",
          "weight": 10
        }
      ]
    }
  },
  {
    "id": "city",
    "name": "City Gate",
    "source": "https://www.notion.so/3cfee8471dea817982cac39e7ce5ed55",
    "weights": [
      14,
      11,
      9,
      8,
      6
    ],
    "slices": [
      {
        "id": "black-market-access",
        "name": "Black Market Access",
        "weights": [
          5,
          5,
          5,
          4,
          4
        ],
        "description": "1 Gym, 1 visit: spend 1 Action for an Unban Token; optionally pay $5,000 for an immediate Unban without re-Ban protection."
      },
      {
        "id": "reassignment-office",
        "name": "Reassignment Office",
        "weights": [
          4,
          5,
          5,
          5,
          5
        ],
        "description": "redistribute eligible permanent buffs and certify an involved Pokémon."
      },
      {
        "id": "vending-machine",
        "name": "Vending Machine",
        "weights": [
          10,
          7,
          6,
          6,
          5
        ],
        "description": "spend 1 Action; reveal 3 distinct equally weighted offers from 12, choose 1 and resolve its stated tradeoffs. Up to 3 uses over 3 Gyms; no machine-wide closure roll."
      },
      {
        "id": "department-store-vip",
        "name": "Department Store VIP",
        "weights": [
          9,
          7,
          6,
          6,
          5
        ],
        "description": "expanded Clearance and premium selling privileges."
      },
      {
        "id": "battle-frontier-vip",
        "name": "Battle Frontier VIP",
        "weights": [
          9,
          7,
          6,
          6,
          5
        ],
        "description": "5 offers, guaranteed Rare, $5,000 Training Credit."
      },
      {
        "id": "route-pass",
        "name": "Route Pass",
        "weights": [
          8,
          7,
          6,
          5,
          4
        ],
        "description": "2 free encounters per Route Action."
      },
      {
        "id": "bulletin-board-insider",
        "name": "Bulletin Board Insider",
        "weights": [
          8,
          7,
          6,
          5,
          4
        ],
        "description": "reveal 6 Quests and choose 3."
      },
      {
        "id": "pok-mon-center-platinum",
        "name": "Pokémon Center Platinum",
        "weights": [
          8,
          7,
          6,
          5,
          4
        ],
        "description": "free Curse/Restrict treatment, $4,000 Restoration Credit, free Emergency Immunity."
      },
      {
        "id": "ranger-contract",
        "name": "Ranger Contract",
        "weights": [
          7,
          6,
          6,
          5,
          4
        ],
        "description": "stronger Battle Reports and 50% Ranger Field Service pricing."
      },
      {
        "id": "graveyard-license",
        "name": "Graveyard License",
        "weights": [
          6,
          6,
          6,
          5,
          5
        ],
        "description": "+25% Destroy Value and 4-choice Rites."
      },
      {
        "id": "high-roller",
        "name": "High Roller",
        "weights": [
          7,
          6,
          6,
          5,
          4
        ],
        "description": "$5,000 Game Corner House Credit and improved loss credit."
      },
      {
        "id": "sanctions-office",
        "name": "Sanctions Office",
        "weights": [
          0,
          3,
          5,
          7,
          8
        ],
        "description": "multi-target Restricts or a permanent Ban."
      },
      {
        "id": "repo-office",
        "name": "Repo Office",
        "weights": [
          0,
          3,
          5,
          6,
          8
        ],
        "description": "paid theft of Tokens, TMs, or Items."
      },
      {
        "id": "swap-meet",
        "name": "Swap Meet",
        "weights": [
          0,
          3,
          5,
          6,
          8
        ],
        "description": "forced active-roster Pokémon trade."
      },
      {
        "id": "fusion-lab",
        "name": "Fusion Lab",
        "weights": [
          4,
          5,
          6,
          6,
          8
        ],
        "description": "paid permanent Scientist-style Fusion."
      },
      {
        "id": "estate-office",
        "name": "Estate Office",
        "weights": [
          4,
          5,
          5,
          6,
          7
        ],
        "description": "paid permanent Inheritance."
      },
      {
        "id": "dragon-s-den",
        "name": "Dragon's Den",
        "weights": [
          4,
          5,
          5,
          7,
          8
        ],
        "description": "random recipient + forced choice among 3 elite Dragon Deals."
      },
      {
        "id": "headstart",
        "name": "Headstart",
        "weights": [
          7,
          6,
          5,
          5,
          4
        ],
        "description": "+1 Action for the next 2 Gyms; shared with Training Gate."
      }
    ]
  },
  {
    "id": "identity",
    "name": "Identity Gate",
    "source": "https://www.notion.so/3cfee8471dea8141887efe153622dbce",
    "weights": [
      8,
      9,
      9,
      8,
      7
    ],
    "slices": [
      {
        "id": "promotion",
        "name": "Promotion",
        "weights": [
          24,
          14,
          12,
          9,
          7
        ],
        "description": "permanently change to any eligible Trainer Class."
      },
      {
        "id": "classy",
        "name": "Classy",
        "weights": [
          0,
          14,
          12,
          10,
          8
        ],
        "description": "temporarily gain an eligible second Class ability for 4 Gyms without changing your actual Class."
      },
      {
        "id": "roll-a-perk",
        "name": "Roll a Perk",
        "weights": [
          24,
          14,
          12,
          9,
          7
        ],
        "description": "generate 1 normal three-choice Perk Offer."
      },
      {
        "id": "rebrand-token",
        "name": "Rebrand Token",
        "weights": [
          14,
          10,
          10,
          8,
          7
        ],
        "description": "gain 1 Rebrand Token."
      },
      {
        "id": "perk-ascension",
        "name": "Perk Ascension",
        "weights": [
          13,
          10,
          10,
          10,
          9
        ],
        "description": "upgrade 1 Silver Perk into a choice of Gold Perks, or 1 Gold Perk into a choice of Crystal Perks."
      },
      {
        "id": "perk-rebrand",
        "name": "Perk Rebrand",
        "weights": [
          10,
          10,
          10,
          10,
          10
        ],
        "description": "replace 1 active Perk owned by any player with a random eligible Perk of the same tier."
      },
      {
        "id": "loadout-reroll",
        "name": "Loadout Reroll",
        "weights": [
          10,
          10,
          10,
          10,
          10
        ],
        "description": "reroll all active Perks owned by 1 player while preserving their tier counts."
      },
      {
        "id": "dual-citizenship",
        "name": "Dual Citizenship",
        "weights": [
          0,
          8,
          10,
          12,
          13
        ],
        "description": "for 2 Gyms, copy another player's current Trainer Class and 1 active non-consumable Perk."
      },
      {
        "id": "class-shuffle",
        "name": "Class Shuffle",
        "weights": [
          0,
          4,
          7,
          10,
          14
        ],
        "description": "every player permanently rerolls their Trainer Class simultaneously."
      },
      {
        "id": "identity-crisis",
        "name": "Identity Crisis",
        "weights": [
          5,
          6,
          7,
          12,
          15
        ],
        "description": "every player uses a random temporary Trainer Class for 2 Gyms, then returns to their original Class."
      }
    ]
  },
  {
    "id": "sanctuary",
    "name": "Sanctuary Gate",
    "source": "https://www.notion.so/3cfee8471dea81288a29cded57533def",
    "weights": [
      14,
      11,
      9,
      8,
      7
    ],
    "slices": [
      {
        "id": "safe-haven",
        "name": "Safe Haven",
        "weights": [
          10,
          11,
          12,
          14,
          15
        ],
        "description": "protect 3 owned Pokémon from major opposing control effects for 2 Gyms."
      },
      {
        "id": "insurance-policy",
        "name": "Insurance Policy",
        "weights": [
          10,
          10,
          11,
          13,
          14
        ],
        "description": "Once per Gym for the next 3 Gyms, if a rival would force you to lose or release a Pokémon, you may spend that Gym's coverage instead. Works during Actions."
      },
      {
        "id": "guardian-angel",
        "name": "Guardian Angel",
        "weights": [
          10,
          10,
          11,
          13,
          14
        ],
        "description": "Once per Gym for the next 2 Gyms, you may respond to negate an eligible negative effect for yourself or one of your Pokémon. Cannot respond to Actions."
      },
      {
        "id": "protection-package",
        "name": "Protection Package",
        "weights": [
          15,
          14,
          13,
          12,
          11
        ],
        "description": "reveal 5 distinct Protection Tokens and choose 3."
      },
      {
        "id": "jailbreak",
        "name": "Jailbreak",
        "weights": [
          10,
          12,
          13,
          16,
          18
        ],
        "description": "escape current Restricts, Unban 2 Pokémon, and become immune to new Restricts for the next Gym."
      },
      {
        "id": "full-recovery",
        "name": "Full Recovery",
        "weights": [
          20,
          16,
          10,
          0,
          0
        ],
        "description": "clear all Curses, escape current Restricts, and restore every currently eligible released Pokémon."
      },
      {
        "id": "protective-custody",
        "name": "Protective Custody",
        "weights": [
          10,
          10,
          11,
          14,
          15
        ],
        "description": "heavily protect 1 owned Pokémon from opposing control effects for 3 Gyms."
      },
      {
        "id": "ceasefire",
        "name": "Ceasefire",
        "weights": [
          7,
          7,
          8,
          9,
          8
        ],
        "description": "gain $4,000 immediately and activate Ceasefire for the next Gym. Duplicate awards do not extend it."
      },
      {
        "id": "witness-protection",
        "name": "Witness Protection",
        "weights": [
          8,
          10,
          11,
          9,
          5
        ],
        "description": "for 2 Gyms, other players cannot target you as a player with negative effects."
      }
    ]
  },
  {
    "id": "control",
    "name": "Control Gate",
    "source": "https://www.notion.so/3cfee8471dea8161925ac0a4d14fd5b4",
    "weights": [
      0,
      5,
      8,
      10,
      10
    ],
    "slices": [
      {
        "id": "control-package",
        "name": "Control Package",
        "weights": [
          0,
          10,
          10,
          10,
          10
        ],
        "description": "gain 1 Ban Token and 1 Unban Token."
      },
      {
        "id": "restriction-order",
        "name": "Restriction Order",
        "weights": [
          0,
          14,
          12,
          10,
          9
        ],
        "description": "Restrict a number of Pokémon equal to your Gym Placement for 2 Gyms."
      },
      {
        "id": "the-smog-thickens",
        "name": "The Smog Thickens",
        "weights": [
          0,
          5,
          7,
          9,
          10
        ],
        "description": "permanently Clear Smog up to 3 Pokémon."
      },
      {
        "id": "wicked-blow",
        "name": "Wicked Blow",
        "weights": [
          0,
          3,
          5,
          8,
          10
        ],
        "description": "reroll 1 Pokémon owned by each rival 2 Battle Tiers downward."
      },
      {
        "id": "surging-strikes",
        "name": "Surging Strikes",
        "weights": [
          0,
          4,
          7,
          9,
          10
        ],
        "description": "reroll up to 6 Pokémon 1 Battle Tier downward, with a maximum of 3 targets per player."
      },
      {
        "id": "incinerate",
        "name": "Incinerate",
        "weights": [
          0,
          6,
          7,
          8,
          9
        ],
        "description": "destroy 2 eligible TMs or Items from every other player."
      },
      {
        "id": "loadout-reroll",
        "name": "Loadout Reroll",
        "weights": [
          0,
          12,
          10,
          8,
          7
        ],
        "description": "reroll every active Perk owned by 1 player while preserving tier counts."
      },
      {
        "id": "new-tricks",
        "name": "New Tricks",
        "weights": [
          0,
          8,
          9,
          10,
          10
        ],
        "description": "Restrict every Pokémon every rival brought to Battle Phase for 1 Gym."
      },
      {
        "id": "rebrand",
        "name": "Rebrand",
        "weights": [
          0,
          7,
          8,
          8,
          8
        ],
        "description": "permanently reroll the Trainer Classes of 2 other players."
      },
      {
        "id": "asset-seizure",
        "name": "Asset Seizure",
        "weights": [
          0,
          8,
          8,
          8,
          8
        ],
        "description": "destroy 2 Tokens owned by each other player."
      },
      {
        "id": "no-escape",
        "name": "No Escape",
        "weights": [
          0,
          13,
          9,
          6,
          5
        ],
        "description": "force 1 Pokémon owned by each other player into the next Battle Phase."
      },
      {
        "id": "total-embargo",
        "name": "Total Embargo",
        "weights": [
          0,
          10,
          8,
          6,
          4
        ],
        "description": "For the next Gym, one rival cannot use any Tokens or enter voluntary player-to-player transactions; forced transfers and system payments still resolve."
      }
    ]
  },
  {
    "id": "roster",
    "name": "Roster Gate",
    "source": "https://www.notion.so/3cfee8471dea819da9c2db0cd6026fa0",
    "weights": [
      0,
      4,
      7,
      10,
      12
    ],
    "slices": [
      {
        "id": "forced-trade",
        "name": "Forced Trade",
        "weights": [
          0,
          21,
          16,
          10,
          7
        ],
        "description": "permanently trade 2 chosen Battle Phase Pokémon owned by different players."
      },
      {
        "id": "end-of-the-road",
        "name": "End of the Road",
        "weights": [
          0,
          14,
          12,
          10,
          8
        ],
        "description": "release 1 Pokémon owned by each other player."
      },
      {
        "id": "new-tricks",
        "name": "New Tricks",
        "weights": [
          0,
          14,
          12,
          10,
          8
        ],
        "description": "Restrict every Pokémon every rival brought to Battle Phase for 1 Gym."
      },
      {
        "id": "hostile-takeover",
        "name": "Hostile Takeover",
        "weights": [
          0,
          0,
          6,
          14,
          17
        ],
        "description": "permanently take 2 Pokémon from other players, maximum 1 from any single player."
      },
      {
        "id": "loan-shark",
        "name": "Loan Shark",
        "weights": [
          0,
          15,
          12,
          10,
          8
        ],
        "description": "borrow 1 Pokémon from each of 2 rivals for the next 2 Gyms."
      },
      {
        "id": "musical-chairs",
        "name": "Musical Chairs",
        "weights": [
          0,
          20,
          16,
          10,
          7
        ],
        "description": "randomly redistribute 1 Pokémon from each player, then optionally swap any two results."
      },
      {
        "id": "roster-roulette",
        "name": "Roster Roulette",
        "weights": [
          0,
          0,
          6,
          14,
          17
        ],
        "description": "reshuffle all 30 Battle Phase Pokémon into five new groups of 6; choose your group first."
      },
      {
        "id": "waiver-claim",
        "name": "Waiver Claim",
        "weights": [
          0,
          5,
          8,
          13,
          17
        ],
        "description": "release 1 Pokémon from every rival, then keep 1 of the four released Pokémon."
      },
      {
        "id": "pandaemonium",
        "name": "Pandaemonium",
        "weights": [
          0,
          11,
          12,
          9,
          11
        ],
        "description": "Each Trainer Unbans one species, then Bans one in reverse Series order. Newly Unbanned species are safe for this event. Acquire one of them."
      }
    ]
  },
  {
    "id": "format",
    "name": "Format Gate",
    "source": "https://www.notion.so/3cfee8471dea8112917dc274707626b0",
    "weights": [
      9,
      8,
      8,
      7,
      7
    ],
    "slices": [
      {
        "id": "stabmons",
        "name": "STABMons",
        "weights": [
          7,
          9,
          11,
          12,
          12
        ],
        "description": "your Party Slots 1–2 gain STABMons move legality for the next Gym."
      },
      {
        "id": "bluntmons",
        "name": "Bluntmons",
        "weights": [
          17,
          15,
          12,
          9,
          6
        ],
        "description": "rivals' Party Slots 1–2 cannot use moves matching their own Types for the next Gym."
      },
      {
        "id": "alphabet-cup",
        "name": "Alphabet Cup",
        "weights": [
          7,
          9,
          11,
          12,
          12
        ],
        "description": "your Party Slots 1–2 gain Alphabet Cup move legality for the next Gym."
      },
      {
        "id": "almost-any-ability",
        "name": "Almost Any Ability",
        "weights": [
          5,
          7,
          9,
          12,
          14
        ],
        "description": "your Party Slots 1–2 may use approved AAA Abilities for the next Gym."
      },
      {
        "id": "inheritance",
        "name": "Inheritance",
        "weights": [
          5,
          7,
          9,
          11,
          12
        ],
        "description": "your Party Slots 1–2 may each inherit a different roster Pokémon's movepool and Ability access for the next Gym."
      },
      {
        "id": "monotype",
        "name": "Monotype",
        "weights": [
          4,
          6,
          8,
          11,
          13
        ],
        "description": "every rival's Party Slots 1–3 must share at least one Type for the next Gym."
      },
      {
        "id": "type-clause",
        "name": "Type Clause",
        "weights": [
          16,
          14,
          12,
          9,
          6
        ],
        "description": "every rival must build a 6-Pokémon team with no repeated Types for the next Gym."
      },
      {
        "id": "late-registration",
        "name": "Late Registration",
        "weights": [
          14,
          13,
          12,
          10,
          9
        ],
        "description": "lock 8 Pokémon, then choose the final 6 after Team Preview."
      },
      {
        "id": "open-roster",
        "name": "Open Roster",
        "weights": [
          5,
          7,
          9,
          11,
          13
        ],
        "description": "choose your 6-Pokémon Battle Party after seeing every rival's locked team."
      },
      {
        "id": "free-agent",
        "name": "Free Agent",
        "weights": [
          20,
          13,
          7,
          3,
          3
        ],
        "description": "after Team Preview, replace 1 Pokémon on your locked team with another eligible roster Pokémon."
      }
    ]
  },
  {
    "id": "risk",
    "name": "Risk Gate",
    "source": "https://www.notion.so/3cfee8471dea81a9863fef732216c46b",
    "weights": [
      0,
      5,
      8,
      9,
      11
    ],
    "slices": [
      {
        "id": "blood-price",
        "name": "Blood Price",
        "weights": [
          0,
          26,
          19,
          12,
          7
        ],
        "description": "permanently sacrifice 1 Pokémon so another can inherit 1 legal Move or Ability from it."
      },
      {
        "id": "devil-s-contract",
        "name": "Devil's Contract",
        "weights": [
          0,
          11,
          12,
          13,
          14
        ],
        "description": "give 1 Pokémon a Move Injection and Ability Injection, but its Curses cannot be removed for 3 Gyms."
      },
      {
        "id": "bounty-hunter",
        "name": "Bounty Hunter",
        "weights": [
          0,
          18,
          15,
          11,
          7
        ],
        "description": "mark a rival for the next Gym; beating them pays a Badge and bonus cash, while losing pays them."
      },
      {
        "id": "ironman-contract",
        "name": "Ironman Contract",
        "weights": [
          0,
          14,
          14,
          14,
          13
        ],
        "description": "give Party Slots 1–3 temporary Battle Certifications next Gym and make them permanent with a 2–2 or better record."
      },
      {
        "id": "mortgage-the-future",
        "name": "Mortgage the Future",
        "weights": [
          0,
          5,
          8,
          11,
          14
        ],
        "description": "choose any legal Victory Road result now, but forfeit your normal base Victory Road reward next Gym."
      },
      {
        "id": "all-in",
        "name": "All In",
        "weights": [
          0,
          9,
          10,
          12,
          13
        ],
        "description": "heavily buff 1 Pokémon and Arena Trap it for 4 Gyms, then spin a consequence wheel."
      },
      {
        "id": "tax-season",
        "name": "Tax Season",
        "weights": [
          0,
          0,
          4,
          8,
          12
        ],
        "description": "take 6 Pokémon from rivals, then each rival takes 1 of your pre-existing Pokémon."
      },
      {
        "id": "advance-payment",
        "name": "Advance Payment",
        "weights": [
          0,
          10,
          10,
          10,
          10
        ],
        "description": "gain $40,000 now, then receive 50% less cash from all sources for 4 Gyms."
      },
      {
        "id": "no-insurance",
        "name": "No Insurance",
        "weights": [
          0,
          7,
          8,
          9,
          10
        ],
        "description": "gain 1 Badge and a Move or Ability Injection, but lose access to Protection Tokens next Gym."
      }
    ]
  },
  {
    "id": "chaos",
    "name": "Chaos Gate",
    "source": "https://www.notion.so/3cfee8471dea8187b1a2ec5921088a83",
    "weights": [
      0,
      0,
      0,
      5,
      10
    ],
    "slices": [
      {
        "id": "pandaemonium",
        "name": "Pandaemonium",
        "weights": [
          0,
          0,
          0,
          13,
          10
        ],
        "description": "Each Trainer Unbans one species, then Bans one in reverse Series order. Newly Unbanned species are safe for this event. Acquire one of them."
      },
      {
        "id": "new-world-order",
        "name": "New World Order",
        "weights": [
          0,
          0,
          0,
          13,
          11
        ],
        "description": "take 20% of every other player's current cash."
      },
      {
        "id": "game-master",
        "name": "Game Master",
        "weights": [
          0,
          0,
          0,
          12,
          14
        ],
        "description": "Choose next Gym's Event from the eligible catalogue and enable 0–5 presented Modifiers. Gain temporary City access and +1 Action for the next 3 Gyms."
      },
      {
        "id": "roster-roulette",
        "name": "Roster Roulette",
        "weights": [
          0,
          0,
          0,
          8,
          15
        ],
        "description": "reshuffle all 30 Battle Phase Pokémon into five groups of 6 and choose your group first."
      },
      {
        "id": "class-shuffle",
        "name": "Class Shuffle",
        "weights": [
          0,
          0,
          0,
          12,
          11
        ],
        "description": "permanently reroll every player's Trainer Class, with the roller receiving an extra post-roll swap option."
      },
      {
        "id": "black-market-crash",
        "name": "Black Market Crash",
        "weights": [
          0,
          0,
          0,
          15,
          7
        ],
        "description": "redistribute contributed Tokens through a shared pool; the roller chooses first and gains a Ditto Token."
      },
      {
        "id": "perk-shuffle",
        "name": "Perk Shuffle",
        "weights": [
          0,
          0,
          0,
          14,
          8
        ],
        "description": "reroll everyone's active non-consumable Perks by tier; the roller chooses between 2 replacement loadouts."
      },
      {
        "id": "migration",
        "name": "Migration",
        "weights": [
          0,
          0,
          0,
          10,
          9
        ],
        "description": "regenerate every Route's resident population and gain immediate bonus encounters in the new ecosystem."
      },
      {
        "id": "the-great-reset",
        "name": "The Great Reset",
        "weights": [
          0,
          0,
          0,
          3,
          15
        ],
        "description": "choose a Level, Certification, or Pokémon-development reset to apply to every other player."
      }
    ]
  }
];
  function freeze(value) {
    Object.values(value).forEach(entry => { if (entry && typeof entry === "object") freeze(entry); });
    return Object.freeze(value);
  }
  return freeze({ revision: "notion-2026-11-21", shinyChance: 0.15, gates });
});
