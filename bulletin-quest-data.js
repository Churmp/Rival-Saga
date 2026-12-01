const bulletinQuestRewards = Object.freeze({
  easy: 2000,
  medium: 3000,
  hard: 4000,
  master: 5000
});

// Current official pool: Notion 4.7 Bulletin Board, synced 2026-09-24.
const bulletinQuestBank = Object.freeze({
  "easy": [
    [
      "Help Me",
      "Sacrifice 1 Pokémon at the Graveyard."
    ],
    [
      "Participant",
      "Win 1 Rival Battle."
    ],
    [
      "Sabotage",
      "Use a Negative Effect on another player."
    ],
    [
      "Voice Acting",
      "Choose 1 Pokémon you own and imitate what it would sound like. Crowd approval is required. You may not reuse the same imitation for this Quest later in the Saga."
    ],
    [
      "Research Assistant",
      "After accepting this Quest, visit 2 other different Action Locations this Gym."
    ],
    [
      "Close A Deal",
      "Complete a trade or transaction with another player."
    ],
    [
      "Artist",
      "Draw 1 Pokémon you own in MS Paint in 30 seconds."
    ],
    [
      "Scout Report",
      "Before Team Preview, name 1 Pokémon you believe an opponent brought. Complete this Quest if the guess is correct."
    ],
    [
      "Ragebait",
      "Make another player mad. Crowd approval is required."
    ],
    [
      "Who's That Pokémon?",
      "Correctly identify 5 random Pokémon in 30 seconds using the approved Ultra Mode guessing format."
    ],
    [
      "First Come, First Served",
      "Resolve 2 Encounters this Gym without rerolling either one."
    ],
    [
      "New Power",
      "Bring a Pokémon obtained this Gym to Battle Phase."
    ],
    [
      "Payback",
      "After one of your Pokémon is KO'd, have the next Pokémon you send out score a KO before it leaves the field."
    ],
    [
      "Full Arsenal",
      "Use all 4 moves on the same Pokémon during one Rival Battle."
    ],
    [
      "Set Them Up",
      "Inflict a major Status Condition with one Pokémon, then KO that affected Pokémon with a different Pokémon."
    ],
    [
      "Bookie",
      "Once this Gym, before a Rival Battle between 2 other players begins, predict the winner. Complete this Quest if the prediction is correct."
    ],
    [
      "Opening Read",
      "Before each of your Rival Battles, you may predict your opponent's lead Pokémon. Complete this Quest if any prediction is correct."
    ],
    [
      "Power Up",
      "Use a move that raises one or more of your Pokémon's stats, then score a KO with that Pokémon before it leaves the field."
    ],
    [
      "First Blood",
      "Score the first KO in any Rival Battle you play."
    ],
    [
      "Buff Up",
      "Apply a new Buff to one of your Pokémon this Gym."
    ]
  ],
  "medium": [
    [
      "Beat The House",
      "Win 1 Game Corner game this Gym."
    ],
    [
      "Bounty Hunter",
      "At Team Preview, declare 1 opponent as your target, then defeat that player this Gym."
    ],
    [
      "Perfect Prep",
      "Bring a Battle Phase team with no repeated Types across its Pokémon."
    ],
    [
      "Contender",
      "Win 2 Rival Battles."
    ],
    [
      "Overtime",
      "Activate 5 different Effects this Gym."
    ],
    [
      "Specialist",
      "Win a Rival Battle with at least 2 Pokémon on your team that share a Type."
    ],
    [
      "Guts & Glory",
      "Before a Rival Battle begins, declare your lead Pokémon, then win that battle."
    ],
    [
      "Taboo",
      "During Sabotage, place a Curse on an opponent's Pokémon. Complete this Quest if that Pokémon is revealed at Team Preview."
    ],
    [
      "Mixed Attacker",
      "Win a Rival Battle after the same Pokémon has used both a Physical damaging move and a Special damaging move in that battle."
    ],
    [
      "Regional Scout",
      "Obtain Pokémon from 2 different Routes this Gym."
    ],
    [
      "Status Student",
      "Inflict 2 different major Status Conditions this Gym."
    ],
    [
      "Fresh Blood",
      "Win a Rival Battle with at least 2 Pokémon obtained this Gym on your team."
    ],
    [
      "Lead With It",
      "Win a Rival Battle in which your lead Pokémon scores a KO before leaving the field."
    ],
    [
      "Training Pays Off",
      "Purchase a Battle Frontier Training Offer for a Pokémon, then win a Rival Battle with that Pokémon on your team."
    ],
    [
      "Regional Pride",
      "Win a Rival Battle with at least 3 Pokémon introduced in the current region on your team."
    ],
    [
      "Called Shot",
      "At Team Preview, name 1 of your Pokémon and 1 revealed opposing Pokémon. Complete this Quest if your chosen Pokémon KOs the chosen target."
    ],
    [
      "Rental Victory",
      "Rent a Pokémon from Ranger Base and win a Rival Battle with that Pokémon on your team."
    ],
    [
      "Full Rotation",
      "Win a Rival Battle after all 6 of your Pokémon have entered the field."
    ],
    [
      "Field Control",
      "Win a Rival Battle after your entry hazards have damaged at least 3 different opposing Pokémon."
    ],
    [
      "Hit List",
      "Target 2 different opponents with Negative Effects this Gym."
    ]
  ],
  "hard": [
    [
      "Upcoming Rival",
      "Win 3 Rival Battles."
    ],
    [
      "Clean Sweep",
      "Win a Rival Battle 6–0."
    ],
    [
      "Hard Read",
      "Before any eligible Wheel spin, you may predict its exact result. You may predict every eligible spin and reroll. Complete this Quest when one prediction is correct."
    ],
    [
      "Purist",
      "Win a Rival Battle using only Pokémon with natural Abilities and level-up moves."
    ],
    [
      "Gym Leader Apprentice",
      "Win a Rival Battle with at least 3 Pokémon on your team that share a Type."
    ],
    [
      "Master Baiter",
      "Make 2 different players mad. Crowd approval is required."
    ],
    [
      "Locked-In",
      "Reveal your full Battle Phase team before Team Submission, then win 2 Rival Battles."
    ],
    [
      "The Anchor",
      "Win a Rival Battle with exactly 1 Pokémon remaining."
    ],
    [
      "Road Warrior",
      "Bring at least 3 Pokémon obtained this Gym and win 2 Rival Battles with them on your Battle Phase team."
    ],
    [
      "No Repeats",
      "Bring a Battle Phase team with no repeated Types across its Pokémon and win 2 Rival Battles."
    ],
    [
      "Challenge Mode",
      "Bring only 5 Pokémon to Battle Phase and win a Rival Battle."
    ],
    [
      "Ferocity",
      "Win a Rival Battle in 10 turns or fewer."
    ],
    [
      "Grudge Match",
      "Resolve a Graveyard Rite against another player, then defeat that player this Gym."
    ],
    [
      "High Roller",
      "Win 2 different Game Corner games during the same visit."
    ],
    [
      "Bare Knuckle",
      "Win a Rival Battle while none of the Pokémon you brought hold Items."
    ],
    [
      "Everybody Eats",
      "Have all 6 Pokémon on your Battle Phase team score at least 1 KO this Gym."
    ],
    [
      "Four Leads",
      "Use 4 different lead Pokémon across your 4 Rival Battles and win at least 2 of those battles."
    ],
    [
      "Neutral Ground",
      "Win a Rival Battle without dealing super-effective damage."
    ],
    [
      "Most Wanted",
      "Using Battle Report, mark 1 Pokémon from each opponent. KO at least 3 of the 4 marked Pokémon in their respective Rival Battles."
    ],
    [
      "Ace In The Hole",
      "Have 1 Pokémon score at least 3 KOs in a Rival Battle you win."
    ]
  ],
  "master": [
    [
      "Be The Best",
      "Win all 4 Rival Battles this Gym."
    ],
    [
      "MVP Award",
      "Have the same Pokémon score at least 10 KOs this Gym."
    ],
    [
      "Monotype Master",
      "Win a Rival Battle with at least 4 Pokémon on your team that share a Type."
    ],
    [
      "Raw Talent",
      "Complete the rest of the Gym without using your own Effects, including Tokens, Trainer Class abilities, Perks, or other player-controlled Effects."
    ],
    [
      "Reverse Sweep",
      "In one Rival Battle, after you are reduced to your final 1 or 2 Pokémon, have 1 Pokémon score at least 3 consecutive KOs and win the battle."
    ],
    [
      "Status Master",
      "Inflict Sleep, Paralysis, Poison, and Burn this Gym."
    ],
    [
      "Bluntmons",
      "Win a Rival Battle without using a STAB move."
    ],
    [
      "Bully",
      "Target all 4 opponents with Negative Effects this Gym."
    ],
    [
      "Blitzkrieg",
      "Win 2 Rival Battles in 10 turns or fewer each."
    ],
    [
      "One-Mon Army",
      "Have the same Pokémon score all 6 KOs in a Rival Battle you win."
    ],
    [
      "No Mercy",
      "Win a Rival Battle 6–0 in 10 turns or fewer."
    ],
    [
      "Short-Handed",
      "Bring only 5 Pokémon to Battle Phase and win 2 Rival Battles."
    ],
    [
      "Flawless",
      "Win 2 Rival Battles while losing no more than 2 Pokémon total across those wins."
    ],
    [
      "Franchise Player",
      "Have the same Pokémon score at least 1 KO in all 4 Rival Battles this Gym."
    ],
    [
      "Hot Streak",
      "Win 3 different Game Corner games during the same visit."
    ],
    [
      "Bare Knuckle Champion",
      "Win 2 Rival Battles while none of the Pokémon you brought hold Items."
    ],
    [
      "All Gas",
      "Win 2 Rival Battles without using any Status-category move in those wins. Damaging moves with secondary status effects remain legal."
    ],
    [
      "No Passengers",
      "Have every Pokémon on your Battle Phase team score at least 2 KOs this Gym."
    ],
    [
      "Spectrum Sweep",
      "Win a Rival Battle while scoring its 6 KOs with damaging moves of 6 different Types."
    ],
    [
      "Wild Hunch",
      "Before each Encounter roll, predict 1 Type. You may make a new prediction before every new Encounter and every legal Encounter reroll. Complete this Quest if the encountered Pokémon has the predicted Type; either Type counts for a dual-type Pokémon."
    ]
  ]
});


if(typeof module==='object'&&module.exports)module.exports={bulletinQuestRewards,bulletinQuestBank};
