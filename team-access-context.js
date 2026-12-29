(function(root,factory) {
  const api=factory();
  if (typeof module === "object" && module.exports) module.exports=api;
  else root.SagaTeamAccessContext=api;
})(typeof globalThis !== "undefined" ? globalThis : this,function() {
  "use strict";
  // Historical name-only records belong to the retired Market. New grants mirror the explicit ID.
  const marketUnbanPerk = Object.freeze({
    id: "a-bigger-blacker-market-unban",
    name: "A Bigger Blacker Market",
    tier: "B",
    description: "During Team Building, unban any number of currently banned Pokémon you own for this Gym. At Gym End, choose one of them to keep its Unban permanently.",
    isConsumable: true,
    uses: 1
  });
  const PERK_DEFINITIONS = Object.freeze([
    {id:"market-watcher",name:"Market Watcher",tier:"C",description:"At Shop close, you may buy one ordinary TM, Item, or Token another trainer purchased this Shop Phase for $500 less than its current listed price. Normal eligibility and purchase limits apply.",isConsumable:false,uses:null},
    {id:"trade-school",name:"Trade School",tier:"C",description:"Once per Gym, when you receive a Pokémon in a voluntary trade, you may give it +2 permanent Levels. Passing closes that Pokémon’s opportunity.",isConsumable:false,uses:null},
    {id:"family-reunion",name:"Family Reunion",tier:"B",description:"When you retrieve a matching Legacy Pokémon from a Route encounter, keep it and take a free duplicate reroll. You may declare a new Beast Ball or Dream Ball before the replacement roll.",isConsumable:false,uses:null},
    {id:"perk-broker",name:"Perk Broker",tier:"B",description:"On each normal Perk offer, you may reroll one choice once into a new eligible Perk of the same tier.",isConsumable:false,uses:null},
    {id:"lobbyist",name:"Lobbyist",tier:"B",description:"Make one extra Ban during Ban List. Does not apply to Pandaemonium.",isConsumable:false,uses:null},
    {id:"scout-network",name:"Scout Network",tier:"B",description:"Your Ranger Base Battle Report may inspect two revealed Pokémon from each opponent.",isConsumable:false,uses:null},
    {id:"reserve-captain",name:"Reserve Captain",tier:"B",description:"With Reserve Registration, swap your Reserve twice per Gym, before two different Rival Battles.",isConsumable:false,uses:null},
    {id:"ace-slot",name:"Ace Slot",tier:"B",description:"The Pokémon in Battle Party Slot 1 requires one fewer Badge.",isConsumable:false,uses:null},
    {id:"rules-lawyer",name:"Rules Lawyer",tier:"C",description:"Once per Gym during Team Building, choose one Battle Party Pokémon to ignore one active Gym Modifier that restricts it. Party-wide requirements and all other legality rules still apply.",isConsumable:false,uses:null},
    {id:"adaptable",name:"Adaptable",tier:"C",description:"If at least 3 Gym Modifiers are active at Gym Opening, choose one Battle Party Pokémon during Team Building. It gains +2 temporary Levels for that Gym.",isConsumable:false,uses:null},
    {id:"field-specialist",name:"Field Specialist",tier:"B",description:"During Team Building, choose a weather or terrain and one Battle Party Pokémon. It receives the matching field-setting Ability for this Gym.",isConsumable:false,uses:null},
    {id:"career-counselor",name:"Career Counselor",tier:"B",description:"Whenever you would randomly obtain or permanently reroll into a Trainer Class, generate 2 eligible Classes instead of 1 and choose which one you obtain. Direct Class choices are unchanged.",isConsumable:false,uses:null},
    {id:"franchise-owner",name:"Franchise Owner",tier:"B",description:"Choose one normal Action location when you gain this Perk. Gain $500 for each Action another player spends there.",isConsumable:false,uses:null},
    {id:"vip-card",name:"VIP Card",tier:"A",description:"Permanently choose Ranger Base, Battle Frontier, Pokémon Center, Graveyard or Department Store. Spending an Action there grants its City Gate VIP upgrade for that visit.",isConsumable:false,uses:null},
    {id:"road-scholar",name:"Road Scholar",tier:"B",description:"Choose a Victory Road Gate when you gain this Perk. When your Gate spin lands there, choose one of two legal sub-spin results.",isConsumable:false,uses:null},
    {id:"equipment-manager",name:"Equipment Manager",tier:"C",description:"The Pokémon in Battle Party Slot 4 may submit 2 legal held Items. Choose one before each Rival Battle. Complete-set inspections reveal both Items.",isConsumable:false,uses:null},
    {id:"flex-slot",name:"Flex Slot",tier:"B",description:"The Pokémon occupying Battle Party Slot 5 may submit 2 complete legal sets. Before each Rival Battle, choose which submitted set it uses.",isConsumable:false,uses:null},
    {id:"showboat",name:"Showboat",tier:"C",description:"Once per Gym during Team Building, publicly reveal and lock one Battle Party Pokémon’s submitted set. It gains +2 temporary Levels for the Battle Phase.",isConsumable:false,uses:null},
    {id:"sixth-man",name:"Sixth Man",tier:"C",description:"During the Battle Phase, the Pokémon in Battle Party Slot 6 gains two temporary Levels.",isConsumable:false,uses:null},
    {id:"rental-scout",name:"Rental Scout",tier:"C",description:"At Gym Start, gain one private current-tier Ranger rental option. You may rent one Pokémon this Gym.",isConsumable:false,uses:null},
    {id:"full-service",name:"Full Service",tier:"C",description:"Each Pokémon Center visit includes one free Curse treatment and one free Restrict treatment for you or your Pokémon.",isConsumable:false,uses:null},
    {id:"grave-picker",name:"Grave Picker",tier:"C",description:"Each Graveyard Rite reveals four random negative effects. Choose one to resolve.",isConsumable:false,uses:null},
    {id:"undertaker",name:"Undertaker",tier:"B",description:"Gain one Graveyard Rite for every $5,000 of Destroy Value generated at the Graveyard.",isConsumable:false,uses:null},
    {id:"training-account",name:"Training Account",tier:"C",description:"Start each Battle Frontier visit with $3,500 Training Credit. You may split it across revealed Training Offers during that visit.",isConsumable:false,uses:null},
    {id:"clearance-hunter",name:"Clearance Hunter",tier:"C",description:"Department Store Clearance reveals 4 products instead of 3. You may still purchase only 1 Clearance product.",isConsumable:false,uses:null},
    {id:"quest-log",name:"Quest Log",tier:"C",description:"At the Bulletin Board, reveal 4 Quests and choose 3 to keep. Your normal free Quest reroll still applies afterward.",isConsumable:false,uses:null},
    {id:"house-player",name:"House Player",tier:"C",description:"Enter Game Corner with $3,000 House Credit instead of $2,000. Normal loss credit is unchanged.",isConsumable:false,uses:null},
    {
      "id": "wildcard",
      "name": "Wildcard",
      "tier": "A",
      "description": "During Team Building, choose one Battle Party slot. It receives two temporary Badges for legality this Gym.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "tera-specialist",
      "name": "Tera Specialist",
      "tier": "B",
      "description": "Each Gym, grant one Battle Party Pokémon access to one eligible Tera Type you do not own.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "grotto-regular",
      "name": "Route Regular",
      "tier": "C",
      "description": "Extra Route encounters cost $750 less for you.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "extra-action",
      "name": "Extra Action",
      "tier": "A",
      "description": "You may take one additional Action each Action Phase.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "tunnel-vision",
      "name": "Tunnel Vision",
      "tier": "B",
      "description": "Once per Gym, after spending your third Action at the same location, gain one Action usable only there, subject to the five-Action cap.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "mega-specialist",
      "name": "Mega Specialist",
      "tier": "B",
      "description": "Each Gym, grant one Battle Party Pokémon access to one eligible Mega Stone you do not own.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "threat-assessment",
      "name": "Threat Assessment",
      "tier": "C",
      "description": "During Team Preview, Choose One Pokemon On A Player's Team. That Pokemon's Set Is Publicly Revealed.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "master-class",
      "name": "Master Class",
      "tier": "A",
      "description": "Choose One Trainer Class Ability That Can Be Copied. This Perk Becomes That Ability.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "z-move-specialist",
      "name": "Z-Move Specialist",
      "tier": "B",
      "description": "Each Gym, grant one Battle Party Pokémon access to one eligible Z-Crystal you do not own.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "imposter",
      "name": "Imposter",
      "tier": "C",
      "description": "At The Start Of Each Gym, You May Reroll Your Trainer Class.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "sneak-peek",
      "name": "Sneak Peek",
      "tier": "A",
      "description": "During Team Preview, before Counter Team submissions, you may use eligible Curses from any available source. Purge is excluded.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "small-sponsor",
      "name": "Small Sponsor",
      "tier": "C",
      "description": "Once per Gym, sponsor one Battle Party Pokémon before one of your Rival Battles begins. Earn $500 per KO it records in that battle, up to $2,500.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "meta-maker",
      "name": "Meta Maker",
      "tier": "A",
      "description": "At Gym Start, choose two different species from two different rivals’ Active Rosters. Those species are Restricted league-wide for the next two Gyms.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "voodoo",
      "name": "Voodoo",
      "tier": "B",
      "description": "Once per Gym, declare a Curse without spending a Token. Each Curse may be chosen once per Series, even if countered. Purge is excluded.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "bench-warmer",
      "name": "Bench Warmer",
      "tier": "C",
      "description": "After the Battle Phase, give one benched Pokémon +2 Levels or two benched Pokémon +1 Level each.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "shadow-realm",
      "name": "Shadow Realm",
      "tier": "A",
      "description": "After You Win A Gym, You May Ban One Pokemon And Unban One Pokemon.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "champion-s-path",
      "name": "Champion's Path",
      "tier": "B",
      "description": "When You Roll Victory Road, Roll It Twice And Choose Your Result.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "minor-inconvenience",
      "name": "Minor Inconvenience",
      "tier": "C",
      "description": "Once Per Gym, Choose One Player. They Must Reveal A Pokemon They Will Submit During Teambuilding.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "team-rocket",
      "name": "Team Rocket",
      "tier": "A",
      "description": "After you win a Gym, choose one Pokémon on a rival’s Active Roster. Resolve Steal with its ordinary response window.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "sticky-hold",
      "name": "Sticky Hold",
      "tier": "B",
      "description": "Players Cannot Steal From You.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "close-game",
      "name": "Close Game",
      "tier": "C",
      "description": "Once per Gym, lose a Rival Battle 0-1 to gain $1,000 and +1 Momentum before payout.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "deja-vu",
      "name": "Déjà Vu",
      "tier": "C",
      "description": "On your free duplicate reroll, generate two eligible replacements and choose one. Exclude every species you currently own. If only one replacement is eligible, use it.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "route-cartographer",
      "name": "Route Cartographer",
      "tier": "C",
      "description": "After the free encounter of a paid Route Action resolves, privately reveal one random hidden resident on that Route.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "encounter-pro",
      "name": "Encounter Pro",
      "tier": "A",
      "description": "Once per Gym, you may choose a Route Action to gain one additional encounter opportunity without spending an Extra Encounter Token. Passing keeps the use available this Gym.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "iron-barbs",
      "name": "Iron Barbs",
      "tier": "B",
      "description": "Whenever another Trainer’s effect successfully affects you or a Pokémon you own, you may make that Trainer lose $1,000 to the bank. Once per activation, including beneficial effects. Iron Barbs cannot trigger itself.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "hype-sponsor",
      "name": "Hype Sponsor",
      "tier": "C",
      "description": "After the Battle Phase, gain $2,000 if you won a Rival Battle 6–0 this Gym.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "magician",
      "name": "Magician",
      "tier": "A",
      "description": "Once per Gym, respond to a targeted effect and change one chosen target to another legal corresponding target. Global all-player effects are excluded.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "heist",
      "name": "Heist",
      "tier": "B",
      "description": "Steal 500 From Each Player After Each Battle Phase.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "type-sponsor",
      "name": "Type Sponsor",
      "tier": "C",
      "description": "After the Battle Phase, gain $2,000 if at least three Pokémon you brought share a type.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "coaching",
      "name": "Coaching",
      "tier": "A",
      "description": "Twice per Gym, choose one Pokémon you own and permanently give it one Move Injection-legal move.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "herbalist",
      "name": "Herbalist",
      "tier": "B",
      "description": "You and your Active Roster Pokémon are immune to preventable Curses, including your own. Purge and global Move Deleter rules still apply.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "specialist-bonus",
      "name": "Specialist Bonus",
      "tier": "C",
      "description": "After the Battle Phase, each Pokémon you brought that shares a type with at least three others gains 1 Level.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "beast-in-a-dream",
      "name": "Beast In A Dream",
      "tier": "A",
      "description": "Once per Gym, declare a Beast Ball Move or Dream Ball Ability before rolling a pending Route encounter, without spending a Token. If the result is ineligible for your Apex choice, you may pay $1,000 to keep this use.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "badge-master",
      "name": "Badge Master",
      "tier": "B",
      "description": "Gain 1 Badge for the remainder of this Series each time your Series Rival Battle win total reaches another multiple of 3.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "underdog-story",
      "name": "Underdog Story",
      "tier": "C",
      "description": "Once per Gym, defeat a Trainer ranked above you at Battle Phase entry to gain $1,000 plus $500 per additional rank of separation, up to $3,000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "roid-rage",
      "name": "Roid Rage",
      "tier": "A",
      "description": "Once every 2 Gyms, give one Pokémon you own the Rage Candy Bar effect for 2 Gyms without spending a Token. Reuse extends the duration.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "bench-boss",
      "name": "Bench Boss",
      "tier": "B",
      "description": "Once Per Gym, After Team Preview, You May Swap One Pokemon On Your Team With One Pokemon On Your Bench.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "punching-up",
      "name": "Punching Up",
      "tier": "C",
      "description": "Once per Gym, gain 1 Badge for defeating a Trainer who began Team Building with more Badges than you.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "substitute-doll",
      "name": "Substitute Doll",
      "tier": "A",
      "description": "Once every 2 Gyms, protect one Pokémon you own from the first eligible negative effect that would affect it this Gym. The Doll is used before a regular Substitute.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "battle-pass",
      "name": "Battle Pass",
      "tier": "B",
      "description": "Earn an extra $650 per Rival Battle win and $350 per Rival Battle loss.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "beatdown",
      "name": "Beatdown",
      "tier": "C",
      "description": "Once per Gym, before your matchup begins, choose a rival who started Team Building with fewer Badges than you. Defeat that rival to gain 1 Badge.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "black-market",
      "name": "Black Market",
      "tier": "A",
      "description": "Once Per Gym Make A Purchase With A 50% Discount",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "pokerus",
      "name": "Pokerus",
      "tier": "B",
      "description": "After the Battle Phase, each Pokémon you brought gains one Level from Pokerus. These Levels stack across consecutive Gyms and are lost when you leave that Pokémon out.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "grudge-match",
      "name": "Grudge Match",
      "tier": "C",
      "description": "Publicly choose a scheduled opponent at the start of Team Building. At payout, gain $1,000 from the bank if they beat you. If you win, they lose $1,500 to the bank.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "reinforcements",
      "name": "Reinforcements",
      "tier": "A",
      "description": "Receive Reserve Registration for free each Gym.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "reroll",
      "name": "Reroll",
      "tier": "B",
      "description": "Every Gym You May Use Three Reroll Tokens Without Owning A Reroll Token.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "spotlight-battle",
      "name": "Spotlight Battle",
      "tier": "C",
      "description": "During Team Building, you may challenge a scheduled rival to a Spotlight Battle. They may accept or decline. The first acceptance reserves the only Spotlight Battle this Gym. After payout, the winner steals one eligible Pokémon from the loser’s Active Roster. A draw grants no Steal.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "elite-sponsor",
      "name": "Elite Sponsor",
      "tier": "A",
      "description": "At Gym Start, gain cash equal to the base Rival Battle win payout.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "foresight",
      "name": "Foresight",
      "tier": "B",
      "description": "At Gym Start, if you have fewer than three Foresight Curses, gain one Foresight Curse.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "weak-spot",
      "name": "Weak Spot",
      "tier": "B",
      "description": "During Team Preview, each opposing Pokémon above the current Natural Tier cap reveals its held Item and submitted Ability.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "final-gambit",
      "name": "Final Gambit",
      "tier": "A",
      "description": "Once per Gym before a Rival Battle, choose one available Pokémon on each side to sit out just that matchup. Both Trainers must keep at least one Pokémon. If your rival blocks the effect, both stay in.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "arena-trap",
      "name": "Arena Trap",
      "tier": "B",
      "description": "At Gym Start, if you have fewer than three Arena Trap Tokens, gain one Arena Trap Token.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "call-of-the-goated",
      "name": "Call Of The Goated",
      "tier": "C",
      "description": "Add Any Pokemon To Your Active Roster. If Another Player Uses A Negative Effect On That Pokemon, Remove That Pokemon From Your Roster And Remove This Perk. If This Perk Is Removed The Pokemon Is Also Removed.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "champion-s-tribute",
      "name": "Champion's Tribute",
      "tier": "A",
      "description": "After You Win A Gym, Release Another Player's Pokemon Brought To That Gym, Then Teach A Pokemon On Your Team Any Move Learned By That Pokemon.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "downgrade",
      "name": "Downgrade",
      "tier": "B",
      "description": "Once per Gym, after a negative effect lands on a Pokémon on your Active Roster, you may permanently exchange it for a random eligible fully evolved Pokémon exactly one Battle Tier lower. Commit before seeing the result. The replacement starts fresh.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "old-reliable",
      "name": "Old Reliable",
      "tier": "C",
      "description": "Bring the same Pokémon for three consecutive Gyms in one Series. Next Gym, it automatically negates the first eligible harmful effect on itself. Other targets remain affected.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "move-maniac",
      "name": "Move Maniac",
      "tier": "A",
      "description": "All Your Pokemon Have Complete Access To Their Entire Moveset.",
      "moveAccess": {
        "mode": "full-compatible-movepool",
        "scope": "all-pokemon"
      },
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "income-perk",
      "name": "Income Perk",
      "tier": "B",
      "description": "Double your normal Rival Battle win and loss cash payouts.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "fresh-blood",
      "name": "Fresh Blood",
      "tier": "C",
      "description": "Once per Gym during Team Building, publicly announce a Pokémon making its first Battle Phase appearance game-wide and one Move Injection-legal Move. Register both at Team Lock. The Move lasts for this Gym.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "competitive-battler",
      "name": "Competitive Battler",
      "tier": "A",
      "description": "Equip ordinary held Items without owning copies. Multiple Pokémon can use the same Item. Special permissions and restrictions still apply.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "pit-stop",
      "name": "Pit Stop",
      "tier": "B",
      "description": "Once per Gym after Team Preview or between Rival Battles, change the Moves on one submitted set before your next battle. All other fields stay unchanged.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "overextension",
      "name": "Overextension",
      "tier": "C",
      "description": "Once per Gym, gain an Immunity Token after the third opposing declaration that directly targets you or a Pokémon you own finishes. Beneficial and prevented effects count.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "limit-removal",
      "name": "Limit Removal",
      "tier": "A",
      "description": "Once per Gym, choose one Battle Party slot during Team Building. It may ignore the Natural Tier cap and its normal Badge requirement for this Gym.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "comeback-kid",
      "name": "Comeback Kid",
      "tier": "B",
      "description": "After losing at least 3 Rival Battles in one Gym, gain 1 Badge and 1 Momentum once for that Gym.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "rnjesus",
      "offerBanned": true,
      "name": "RNJesus",
      "tier": "C",
      "description": "Once Per Gym, If You Lose A Battle After One Of Your Pokemon Was KO'd By A Critical Hit (That Wouldn't Normally KO) Or Was Unable To Move At A Pivotal Moment, Gain 2500. Majority Rules. Don't Be Lame.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "bill",
      "name": "Bill",
      "tier": "A",
      "description": "Once per Gym, make one legal Legacy Transfer without spending a Legacy Ticket.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "emergency-exit",
      "name": "Emergency Exit",
      "tier": "B",
      "description": "Once per Gym, when an ongoing negative effect lands on one of your Active Roster Pokémon, you may shift it to another eligible Pokémon on that roster. If the new recipient blocks the effect, it stays off the original Pokémon.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "shop-plug",
      "offerBanned": true,
      "name": "Shop Plug",
      "tier": "C",
      "description": "Retired. Items are available to all Trainers.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "gimmick-guy",
      "name": "Gimmick Guy",
      "tier": "A",
      "description": "Spend one use during Team Building to grant one eligible Pokémon a Tera Type, Z-Crystal or Mega Stone permission for this Gym. You can spend multiple uses in one Gym.",
      "isConsumable": true,
      "uses": 3
    },
    {
      "id": "mr-beast",
      "name": "Mr. Beast",
      "tier": "B",
      "description": "At The Start Of Each Gym, If You Have Fewer Than 3 Beast Balls In Your Inventory, Gain 1 Beast Ball.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "tm-plug",
      "offerBanned": true,
      "name": "TM Plug",
      "tier": "C",
      "description": "Retired. TMs are available to all Trainers.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "the-greater-reset",
      "name": "The Greater Reset",
      "tier": "A",
      "description": "Apply Clear Smog once to every eligible Pokémon on all opposing Active Rosters. Remove permanent development that Clear Smog can clear, even under Haze.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "dreamer",
      "name": "Dreamer",
      "tier": "B",
      "description": "At The Start Of Each Gym, If You Have Fewer Than 3 Dream Balls In Your Inventory, Gain 1 Dream Ball.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "interest",
      "name": "Interest",
      "tier": "C",
      "description": "At The End Of The Battle Phase, If You Spent No Money This Gym, Gain 2000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "counter-team",
      "name": "Counter Team",
      "tier": "A",
      "description": "Submit Your Team During Team Preview. Sneak Peak Works Before Counter Team.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "blockade",
      "name": "Blockade",
      "tier": "B",
      "description": "At The Start Of Each Gym, If You Have Fewer Than 3 Embargo Tokens In Your Inventory, Gain 1 Embargo Token.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "low-tier-menace",
      "name": "Low Tier Menace",
      "tier": "C",
      "description": "During the Battle Phase, choose one Pokémon you brought. It gains one temporary Level per full Battle Tier below your Natural Tier cap.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "invisibility-cloak",
      "name": "Invisibility Cloak",
      "tier": "B",
      "description": "At Gym Start, if you have fewer than three Smokescreen Tokens, gain one Smokescreen Token.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "power-limiter",
      "name": "Power Limiter",
      "tier": "C",
      "description": "After the Battle Phase, choose one fielded species whose Natural Tier exceeded the Gym’s standard cap. Apply the normal species-wide Restrict.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "max-guard",
      "name": "Max Guard",
      "tier": "A",
      "description": "Safeguard is always active while you own this Perk.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "quick-guard",
      "name": "Quick Guard",
      "tier": "A",
      "description": "Once per Gym, when an eligible negative effect targets you or one of your Pokémon, you may resolve Immunity without spending an Immunity Token.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "budget-build",
      "name": "Budget Build",
      "tier": "C",
      "description": "After the Battle Phase, gain $3,000 if every Pokémon you brought was within your Natural Tier cap.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "shop-regular",
      "name": "Shop Regular",
      "tier": "C",
      "description": "Once per Gym, select one unit at the Department Store, in your Shop order or for Market Watcher. Save $1,500 or 15% of its listed price, whichever saves more. Only the largest eligible discount applies.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "matching-outfits",
      "name": "Matching Outfits",
      "tier": "C",
      "description": "After the Battle Phase, gain $2,000 if at least three Pokémon you brought held the same Item.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "badge-bandit",
      "name": "Badge Bandit",
      "tier": "B",
      "description": "Once per Gym after the Battle Phase, choose a Trainer you defeated. They lose one ordinary Badge for the rest of the Series, down to zero. Secret Badge and temporary Badge Grant points are protected.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "homegrown",
      "name": "Homegrown",
      "tier": "C",
      "description": "At The End Of The Battle Phase, If You Brought 3 Or More Pokemon That You Also Brought Last Gym, Those Pokemon Gain +1 Level. These Levels Are Lost If They Are Not Brought Next Gym.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "fan-favorite",
      "name": "Fan Favorite",
      "tier": "C",
      "description": "After the Battle Phase, gain $1,500 if you own at least one of the top five Pokémon on the Saga MVP leaderboard by total KOs.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "lucky-break",
      "name": "Lucky Break",
      "tier": "C",
      "description": "Once per Gym, immediately after a random result is generated for you, you may reroll that result once and choose either result. Passing saves your use. Cosmetic Shiny checks and sources that forbid outside rerolls or result manipulation are excluded.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "the-move-deleter",
      "name": "The Move Deleter",
      "tier": "C",
      "description": "Once per Gym during Team Building, use Move Deleter without spending a Token. Choose a Move to make illegal for everyone until Gym End.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "dark-magician",
      "name": "Dark Magician",
      "tier": "C",
      "description": "Once per Gym, before a targeted effect resolves, redirect one selected target to yourself or an eligible Pokémon you own.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "dark-sage",
      "name": "Dark Sage",
      "tier": "B",
      "description": "At The Start Of A Gym, Flip A Coin For Each Other Player And Call The Result. If You Call A Flip Correctly, Destroy An Item From That Player. The Item Tier Level You May Destroy Is Equal To The Number Of Correct Coin Flips Called. For Each Missed Call, Lose 1000. This May Cause Debt.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "tax-collector",
      "name": "Tax Collector",
      "tier": "C",
      "description": "At the start of each Gym, choose 1 rival. The first 2 times that player applies a permanent buff to one of their Pokémon during that Gym, they pay you $750 each time. This may cause debt.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "backup-save",
      "name": "Backup Save",
      "tier": "C",
      "description": "Once per Gym, when a Pokémon you own would be released by a recoverable release effect, move it into Legacy History instead. Unrecoverable releases still override this Perk.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "secret-badge",
      "name": "Secret Badge",
      "tier": "B",
      "description": "This Perk Acts As A Badge. Increase Your Badges By 1. Lose The Badge When You Lose This Perk.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "forced-retirement",
      "name": "Forced Retirement",
      "tier": "B",
      "description": "Once per Gym during Action Phase, pay $2,000 and nominate three eligible Pokémon on one rival’s Active Roster, or as many as possible. That rival chooses one to sit out this Gym.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "limit-testing",
      "name": "Limit Testing",
      "tier": "B",
      "description": "Once per Gym, field one owned over-cap Pokémon in Slot 1–6 without its normal Badge cost. That exact slot stays empty for one subsequent Gym per tier above your Natural Tier cap.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "family-business",
      "name": "Family Business",
      "tier": "B",
      "description": "At The Start Of Each Gym, If You Have Fewer Than 2 Legacy Tickets In Your Inventory, Gain 1 Legacy Ticket.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "legal-team",
      "offerBanned": true,
      "name": "Legal Team",
      "tier": "C",
      "description": "If You Brought No Pokemon To Battle Phase With Buffs Gain 1000",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "the-great-reset",
      "name": "Smog Stockpile",
      "tier": "B",
      "description": "Spend one use to resolve Clear Smog on one eligible Pokémon.",
      "isConsumable": true,
      "uses": 3
    },
    {
      "id": "vulture",
      "name": "Vulture",
      "tier": "C",
      "description": "Once per Gym, when another player's Pokémon is released by a recoverable release effect, you may pay $2,000 to add that Pokémon to your Active Roster. Unrecoverable releases cannot be intercepted.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "promotion",
      "name": "Promotion",
      "tier": "A",
      "description": "Choose One Trainer Class And Immediately Change To It.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "fresh-rotation",
      "name": "Fresh Rotation",
      "tier": "C",
      "description": "After the Battle Phase, gain $2,000 if you brought at least three Pokémon you did not bring last Gym.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "super-soldier",
      "offerBanned": true,
      "name": "Super Soldier",
      "tier": "B",
      "description": "Steal And Fuse One Pokemon From Another Player's Active Party Into One Pokemon In Your Active Party, Taking All Of Its Moves And Abilities.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "stubborn",
      "name": "Stubborn",
      "tier": "C",
      "description": "After the Battle Phase, gain $2,500 if you brought the same six Pokémon as last Gym.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "cool-move",
      "name": "Cool Move",
      "tier": "C",
      "description": "Permanently give one Pokémon a Move allowed by Move Injection.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "fair-play-bonus",
      "name": "Fair Play Bonus",
      "tier": "C",
      "description": "After the Battle Phase, gain $2,000 if none of your confirmed Token uses directed a Negative Effect against another Trainer this Gym. A later negation still counts. Standard species-wide Bans and Restricts are excluded.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "cool-ability",
      "name": "Cool Ability",
      "tier": "C",
      "description": "Permanently give one Pokémon an Ability allowed by Almost Any Ability.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "anti-carry",
      "name": "Anti-Carry",
      "tier": "A",
      "description": "At the end of Battle Phase, exclude your Pokémon and count KOs across this Gym’s Rival Battles. You may use Clear Smog on one Pokémon tied for or holding the lead if it earned at least one KO and has removable buffs.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "class-training",
      "offerBanned": true,
      "name": "Class Training",
      "tier": "B",
      "description": "Use One Of Your Trainer Class Abilities An Extra Time.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "insurance-fraud",
      "name": "Insurance Fraud",
      "tier": "C",
      "description": "Once per Gym, gain $3,000 when another Trainer's Negative Effect applies to you or something you own.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "middleman",
      "name": "Middleman",
      "tier": "C",
      "description": "Once Per Gym, When Two Other Players Make A Transaction, Gain 1000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "birthright",
      "name": "Birthright",
      "tier": "B",
      "description": "Use The Inheritance Effect. Must Be Declared Before Battle Phase Begins.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "broke-boy-bonus",
      "name": "Broke Boy Bonus",
      "tier": "C",
      "description": "At the start of Shop Phase, if you have less money than every other player, choose either $2,000 cash or $3,000 Shop Credit usable only during that Shop Phase. Unused Shop Credit expires.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "a-bigger-blacker-market",
      "offerBanned": true,
      "name": "A Bigger Blacker Market",
      "tier": "B",
      "description": "You May Release Up To 3 Pokemon. For Each Pokemon Released This Way, Pay 3000 And Unban 1 Pokemon.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "last-place-luck",
      "name": "Last Place Luck",
      "tier": "C",
      "description": "After Gym results, gain +1 Momentum before payout if your current Series rank is fourth or fifth.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "stabmons",
      "name": "STABMons",
      "tier": "C",
      "description": "During The Next Battle Phase, The Pokemon In Your First Two Team Slots May Run Any Amount Of Illegal STAB Moves.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "iron-wall",
      "name": "Iron Wall",
      "tier": "C",
      "description": "After the Battle Phase, each Pokémon on your Battle Party that recorded zero KOs this Gym gains 2 Levels.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "bluntmons",
      "name": "Bluntmons",
      "tier": "B",
      "description": "During The Next Battle Phase, All Other Players Cannot Bring STAB Moves On The Pokemon In Their First Two Team Slots.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "derek-magician",
      "name": "Derek Magician",
      "tier": "C",
      "description": "Once per Gym, you may use Teleport without owning a Teleport Token to delay an eligible Token effect that targets only other Trainers or their Pokémon.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "terminator",
      "name": "Terminator",
      "tier": "B",
      "description": "Spend one of three uses to destroy one Item or TM in any Trainer’s inventory, including your own or an equipped Item.",
      "isConsumable": true,
      "uses": 3
    },
    {
      "id": "wheel-shark",
      "offerBanned": true,
      "name": "Wheel Shark",
      "tier": "C",
      "description": "Once Per Gym, After A Player Uses A Game Corner Ticket, Gain 1000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "safari-guide",
      "offerBanned": true,
      "name": "Safari Guide",
      "tier": "C",
      "description": "At The Start Of Each Gym, If You Have Fewer Than 3 Safari GC Tickets In Your Inventory, Gain 1 Safari GC Ticket.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "token-freeze",
      "name": "Token Freeze",
      "tier": "C",
      "description": "Once per Gym, freeze one Token copy in another Trainer’s inventory. It cannot be used, even in response or after transfer, until Gym End.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "token-minimalist",
      "offerBanned": true,
      "name": "Token Minimalist",
      "tier": "C",
      "description": "At The End Of The Gym, If You Used No Tokens This Gym, Gain 1500.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "cursed-blessing",
      "name": "Cursed Blessing",
      "tier": "C",
      "description": "Once per Gym, gain $2,000 at Battle Payout if an opponent successfully Cursed a Pokémon you brought this Gym and you won a Rival Battle afterward.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "old-friends",
      "name": "Old Friends",
      "tier": "C",
      "description": "Spend one Legacy Ticket on Random Retrieval to reveal up to five eligible Battle Box Pokémon and choose one.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "storage-upgrade",
      "offerBanned": true,
      "name": "Storage Upgrade",
      "tier": "C",
      "description": "When You Visit The PC, You May Release 1 Additional Pokemon From Your Legacy List.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "magical-cups",
      "offerBanned": true,
      "name": "Magical Cups",
      "tier": "C",
      "description": "After Victory Road Wheels Are Rolled, You May Consume This Perk To Redistribute The Wheel Results To Different Players.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "pc-pass",
      "offerBanned": true,
      "name": "PC Pass",
      "tier": "C",
      "description": "Visit The PC Without Using An Action.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "instant-fusion",
      "name": "Instant Fusion",
      "tier": "C",
      "description": "During Team Submission, fuse two eligible Pokémon you own. Permanently consume the Donor and submit the Host. Reveal both at Preview, even under Hidden Information. Permanently release the Host at Gym End.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "graveyard-pass",
      "name": "Graveyard Pass",
      "tier": "C",
      "description": "Visit The Graveyard Without Using An Action.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "the-sell-mechanic",
      "name": "The Sell Mechanic",
      "tier": "C",
      "description": "During Shop Phase, sell any number of eligible TMs and Items for 75% of listed price without spending an Action or visiting Department Store.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "toxic-haze",
      "name": "Toxic Haze",
      "tier": "B",
      "description": "Once during Team Preview, choose one to six revealed Pokémon of different species. Apply Haze to every matching copy for two Gyms, including your own. This consumes the Perk.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "dragon-pass",
      "name": "Frontier Pass",
      "absorbedPerkIds": ["breeder-pass", "r-d-trial"],
      "tier": "C",
      "description": "Visit the Battle Frontier without spending an Action.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "ranger-pass",
      "name": "Ranger Pass",
      "tier": "C",
      "description": "Visit Ranger Base Without Using An Action.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "breeder-pass",
      "offerBanned": true,
      "name": "Breeder Pass",
      "tier": "C",
      "description": "Visit The Daycare Without Using An Action.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "r-d-trial",
      "offerBanned": true,
      "name": "R&D Trial",
      "tier": "C",
      "description": "Visit Silph Co R&D Without Using An Action.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "grotto-pass",
      "name": "Route Pass",
      "tier": "C",
      "description": "Visit a Route without spending an Action. The visit otherwise follows normal Route rules.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "team-medic",
      "name": "Team Medic",
      "tier": "C",
      "description": "Visit The Pokemon Center Without Using An Action.",
      "isConsumable": true,
      "uses": 3
    },
    marketUnbanPerk
  ]);
  const teambuilderMoveNameAliases = Object.freeze({
    accupressure: "Acupressure",
    octozooka: "Octazooka"
  });
  const teambuilderMoveAccessGrantModes = Object.freeze([
    "specific-moves",
    "compatible-movepool",
    "full-compatible-movepool",
    "entire-moveset",
    "all-moves",
    "any-move"
  ]);
  const teambuilderMoveAccessGrantSourceTypes = Object.freeze([
    "buff",
    "class",
    "item",
    "location",
    "manual",
    "perk",
    "pokemon",
    "token"
  ]);
  function create({formatAbilityPool=[],customizationLegality, tierForSpecies, getState, getData:teambuilderDataSource, identity, classification, tmShopData, ruleContext:teambuilderRuleContextForPokemon, grantIsActive:teambuilderMoveAccessGrantIsActive, accessRules, committedSpecies:pokemonCommittedSpecies}) {
    const {teambuilderDataKey, getPokemonIndexKey, slugify}=identity;
    const capitalize=value => String(value || "").charAt(0).toUpperCase()+String(value || "").slice(1);
    const activePerkAssignments=(playerId="") => (getState().perkSystem?.assignments || []).filter(assignment => assignment.status === "active" && (!playerId || assignment.playerId === playerId));
    const perkDefinitionById=id => PERK_DEFINITIONS.find(perk => slugify(perk.id || perk.name) === id) || null;
    const rivalSagaMoveClassificationData = classification;
    const tmShopByMoveKey = new Map();
    for (const item of tmShopData || []) {
      const key = teambuilderCanonicalMoveKey(item.name);
      if (!tmShopByMoveKey.has(key)) tmShopByMoveKey.set(key, item);
    }
    const rivalSagaExcludedMoveKeySet = new Set(
      [
        ...(rivalSagaMoveClassificationData.singlesExcludedMoves || []),
        ...(rivalSagaMoveClassificationData.removedMoves || [])
      ].map(teambuilderCanonicalMoveKey)
    );
    const rivalSagaNaturalizedRareTmByKey = new Map(
      (rivalSagaMoveClassificationData.naturalizedRareTmMoves || [])
        .map((entry) => [teambuilderCanonicalMoveKey(entry.name), entry])
        .filter(([key]) => Boolean(key))
    );

    function normalizeBuildMoveName(move) {
      return String(typeof move === "string" ? move : move?.name || "").trim();
    }

    function buildMoveKey(move) {
      return teambuilderDataKey(normalizeBuildMoveName(move));
    }

    function teambuilderPokemonKey(pokemonOrName) {
      const rawName = typeof pokemonOrName === "string" ? pokemonOrName : pokemonOrName?.name;
      return teambuilderDataKey(getPokemonIndexKey(rawName || "") || rawName || "");
    }

    function teambuilderPokemonData(pokemonOrName) {
      const data = teambuilderDataSource();
      return data.pokemon?.[teambuilderPokemonKey(pokemonOrName)] || null;
    }

    function teambuilderMoveData(move) {
      const data = teambuilderDataSource();
      const name = normalizeBuildMoveName(move);
      const key = teambuilderCanonicalMoveKey(name);
      const shopMove = teambuilderTmShopEntryForMove(name);
      return {
        ...(shopMove ? {
          name: shopMove.name,
          type: shopMove.type,
          category: shopMove.category,
          description: shopMove.description,
          source: "tm-shop"
        } : {}),
        ...(data.moves?.[key] || {}),
        name
      };
    }

    function teambuilderCanonicalMoveKey(moveName) {
      const rawKey = buildMoveKey(moveName);
      return buildMoveKey(teambuilderMoveNameAliases[rawKey] || moveName);
    }

    function rivalSagaMoveIsExcluded(moveName) {
      return rivalSagaExcludedMoveKeySet.has(teambuilderCanonicalMoveKey(moveName));
    }

    function rivalSagaNaturalizedRareTmEntry(moveName) {
      return rivalSagaNaturalizedRareTmByKey.get(teambuilderCanonicalMoveKey(moveName)) || null;
    }

    function rivalSagaMoveIsNaturalizedRareTm(moveName) {
      return Boolean(rivalSagaNaturalizedRareTmEntry(moveName));
    }

    function teambuilderCanonicalMoveName(moveName) {
      const rawName = normalizeBuildMoveName(moveName);
      const rawKey = buildMoveKey(rawName);
      const aliasName = teambuilderMoveNameAliases[rawKey] || rawName;
      const key = buildMoveKey(aliasName);
      const importedName = teambuilderDataSource().moves?.[key]?.name;
      const shopName = tmShopByMoveKey.get(key)?.name;
      return String(importedName || shopName || aliasName).trim();
    }

    function teambuilderTmShopEntryForMove(moveName) {
      const key = teambuilderCanonicalMoveKey(moveName);
      return key ? tmShopByMoveKey.get(key) || null : null;
    }

    function teambuilderKnownMoveName(moveName) {
      const key = teambuilderCanonicalMoveKey(moveName);
      if (!key) return false;
      return Boolean(teambuilderDataSource().moves?.[key] || teambuilderTmShopEntryForMove(moveName));
    }

    function inventoryEntryIsTm(item = {}) {
      if (String(item.type || "").toUpperCase() === "TM") return true;
      if (/^tm-/i.test(String(item.catalogId || ""))) return true;
      return /^tm-/i.test(String(item.id || ""))
        && Boolean(teambuilderTmShopEntryForMove(item.moveName || item.name));
    }

    function teambuilderMoveSourceKey(move) {
      const source = String(move?.source || "").toLowerCase();
      if (source === "natural") return "natural";
      if (source === "tm-owned") return "tm-owned";
      if (source === "tm-unowned") return "tm-unowned";
      if (source === "tm-compatible") return "tm-compatible";
      if (source === "class") return "class";
      if (source === "perk") return "perk";
      if (source === "location") return "location";
      if (source === "manual") return "manual";
      if (source.includes("level")) return "level-up";
      if (source.includes("tm")) return "tm";
      if (source.includes("buff")) return "buff";
      return source || "other";
    }

    function teambuilderMoveSourceLabel(moveOrSource) {
      if (moveOrSource && typeof moveOrSource === "object" && moveOrSource.sourceLabel) return moveOrSource.sourceLabel;
      const source = typeof moveOrSource === "string" ? moveOrSource : teambuilderMoveSourceKey(moveOrSource);
      return {
        all: "All",
        natural: "Natural",
        "level-up": "Level-Up",
        tm: "TM",
        "tm-owned": "Owned TM",
        "tm-unowned": "TM",
        "tm-compatible": "TM",
        buff: "Buff",
        class: "Class",
        perk: "Perk",
        location: "Location",
        manual: "Manual",
        other: "Other"
      }[source] || capitalize(source || "Move");
    }

    function teambuilderMoveNamesFromGrant(grant = {}) {
      return [
        ...(Array.isArray(grant.moveNames) ? grant.moveNames : []),
        ...(Array.isArray(grant.moves) ? grant.moves : []),
        grant.moveName,
        grant.move
      ].map((name) => teambuilderCanonicalMoveName(name)).filter(Boolean);
    }

    function normalizeTeambuilderMoveAccessGrant(grant = {}, defaults = {}) {
      if (!grant || typeof grant !== "object") return null;
      const modeValue = String(grant.mode || grant.grantMode || defaults.mode || "specific-moves").toLowerCase();
      const mode = teambuilderMoveAccessGrantModes.includes(modeValue) ? modeValue : "specific-moves";
      const sourceValue = String(grant.sourceType || defaults.sourceType || "manual").toLowerCase();
      const sourceType = teambuilderMoveAccessGrantSourceTypes.includes(sourceValue) ? sourceValue : "manual";
      const moveNames = [...new Set(teambuilderMoveNamesFromGrant(grant))];
      const sourceRefId = String(grant.sourceRefId || grant.notificationId || defaults.sourceRefId || "");
      const pokemonRecordId = String(grant.pokemonRecordId || grant.pokemonId || defaults.pokemonRecordId || "");
      const sourceName = String(grant.sourceName || grant.sourceLabel || defaults.sourceName || teambuilderMoveSourceLabel(sourceType));
      const idBasis = [sourceType, sourceRefId || sourceName, pokemonRecordId, moveNames.join("-")].filter(Boolean).join("-");
      return {
        ...grant,
        id: String(grant.id || defaults.id || `move-grant-${slugify(idBasis) || "manual"}`),
        playerId: String(grant.playerId || defaults.playerId || ""),
        sourceType,
        sourceName,
        sourceLabel: String(grant.sourceLabel || defaults.sourceLabel || sourceName),
        sourceRefType: String(grant.sourceRefType || defaults.sourceRefType || ""),
        sourceRefId,
        mode,
        moveNames,
        pokemonRecordId,
        speciesName: String(grant.speciesName || grant.pokemonName || defaults.speciesName || ""),
        duration: String(grant.duration || defaults.duration || "permanent"),
        series: String(grant.series || defaults.series || ""),
        gym: Number.isFinite(Number(grant.gym ?? defaults.gym)) ? Number(grant.gym ?? defaults.gym) : null,
        status: String(grant.status || defaults.status || "active").toLowerCase(),
        active: grant.active !== false,
        createdAt: String(grant.createdAt || defaults.createdAt || "")
      };
    }

    function normalizeTeambuilderMoveAccessGrantList(grants = [], defaults = {}) {
      const byId = new Map();
      (Array.isArray(grants) ? grants : []).forEach((grant) => {
        const normalized = normalizeTeambuilderMoveAccessGrant(grant, defaults);
        if (normalized?.id) byId.set(normalized.id, normalized);
      });
      return [...byId.values()];
    }

    function teambuilderStoredMoveAccessGrants(player) {
      const playerId = player?.id || "";
      return normalizeTeambuilderMoveAccessGrantList([
        ...(getState().pokemonRecords || []).filter((pokemon) => pokemon.trainerId === playerId)
          .flatMap((pokemon) => teambuilderRuleContextForPokemon(pokemon).effectBuffs.filter((effect) => effect.type === "moveGrant")),
        ...(Array.isArray(player?.moveAccessGrants) ? player.moveAccessGrants : []),
        ...(Array.isArray(getState().teambuilder?.moveAccessGrantsByPlayerId?.[playerId]) ? getState().teambuilder.moveAccessGrantsByPlayerId[playerId] : []),
        ...(Array.isArray(getState().perkSystem?.moveAccessGrantsByPlayerId?.[playerId]) ? getState().perkSystem.moveAccessGrantsByPlayerId[playerId] : []),
        ...(Array.isArray(getState().classStateByPlayerId?.[playerId]?.moveAccessGrants) ? getState().classStateByPlayerId[playerId].moveAccessGrants : [])
      ], { playerId }).filter(teambuilderMoveAccessGrantIsActive);
    }

    function teambuilderPerkMoveAccessGrants(player) {
      const ownedPerks = [
        ...(player?.perks || []),
        ...activePerkAssignments(player?.id).map((assignment) => assignment.perkName || assignment.perkId)
      ];
      return [...new Set(ownedPerks
        .map((perk) => typeof perk === "string" ? perk : perk?.name)
        .filter(Boolean))]
        .map((name) => perkDefinitionById(slugify(name)))
        .filter((definition) => definition?.moveAccess)
        .map((definition) => ({
          ...definition.moveAccess,
          id: `perk:${definition.id}`,
          sourceType: "perk",
          sourceName: definition.name,
          sourceLabel: definition.name
        }));
    }

    function teambuilderMoveAccessGrantsForPokemon(pokemon, player, pokemonRecord = pokemon) {
      const state=getState(),owner=state.players?.find(p=>p.id===player?.id);
      const effects=typeof module==='object'&&module.exports?require('./token-control-effects.js'):globalThis.rivalSagaControlTokenEffects;
      const classes=typeof module==='object'&&module.exports?require('./class-ability-source'):globalThis.SagaClassAbilitySource;
      const webSpinner=owner&&pokemonRecord?.trainerId===owner.id
        &&(teambuilderPokemonData(pokemon)?.types||[]).some(type=>type==='Bug'||type==='Ground')
        &&classes.forAbility(state,owner.id,'bug-catcher.web-spinner',effects);
      const liveWire=owner&&pokemonRecord?.trainerId===owner.id&&classes.forAbility(state,owner.id,'engineer.live-wire',effects);
      const coverage=owner&&pokemonRecord?.trainerId===owner.id&&classes.forAbility(state,owner.id,'parasol-lady.weather-ball-coverage',effects);
      const painter=owner&&pokemonRecord?.trainerId===owner.id&&classes.forAbility(state,owner.id,'painter.sketch-access',effects);
      return [
        ...(painter?[{id:`sketch-access:${painter.instanceId||owner.id}:${pokemonRecord.id}`,sourceType:'class',sourceName:'Sketch Access',sourceLabel:'Sketch Access',mode:'specific-moves',moveNames:['Sketch'],pokemonRecordId:pokemonRecord.id}]:[]),
        ...(coverage?[{id:`weather-ball-coverage:${coverage.instanceId||owner.id}:${pokemonRecord.id}`,sourceType:'class',sourceName:'Weather Ball Coverage',sourceLabel:'Weather Ball Coverage',mode:'specific-moves',moveNames:['Weather Ball'],pokemonRecordId:pokemonRecord.id}]:[]),
        ...(liveWire?[{id:`live-wire:${liveWire.instanceId||owner.id}:${pokemonRecord.id}`,sourceType:'class',sourceName:'Live Wire',sourceLabel:'Live Wire',mode:'specific-moves',moveNames:['Volt Switch'],pokemonRecordId:pokemonRecord.id}]:[]),
        ...(webSpinner?[{id:`web-spinner:${webSpinner.instanceId||owner.id}:${pokemonRecord.id}`,sourceType:'class',sourceName:'Web Spinner',sourceLabel:'Web Spinner',mode:'specific-moves',moveNames:['Sticky Web'],pokemonRecordId:pokemonRecord.id}]:[]),
        ...Object.values(state.oldFriendsSelections||{}).filter(grant=>grant.playerId===player.id&&teambuilderMoveAccessGrantIsActive(grant)),
        ...teambuilderPerkMoveAccessGrants(player),
        ...teambuilderStoredMoveAccessGrants(player)
      ].filter(grant=>grant.sourceName!=='Old Friends'||grant.sourceRefId===rosterRules.moveCopySource(state,owner?.id,'veteran.old-friends',grant,effects)?.instanceId).filter((grant) => teambuilderMoveGrantTargetsPokemon(grant, pokemon, pokemonRecord));
    }
    const teambuilderMoveGrantTargetsPokemon=(...args) => runtime.teambuilderMoveGrantTargetsPokemon(...args);
    const providers={normalizeBuildMoveName,buildMoveKey,teambuilderPokemonKey,teambuilderPokemonData,teambuilderMoveData,teambuilderCanonicalMoveKey,rivalSagaMoveIsExcluded,rivalSagaNaturalizedRareTmEntry,rivalSagaMoveIsNaturalizedRareTm,teambuilderCanonicalMoveName,teambuilderTmShopEntryForMove,teambuilderKnownMoveName,inventoryEntryIsTm,teambuilderMoveSourceKey,teambuilderMoveSourceLabel,teambuilderMoveNamesFromGrant,normalizeTeambuilderMoveAccessGrant,normalizeTeambuilderMoveAccessGrantList,teambuilderStoredMoveAccessGrants,teambuilderPerkMoveAccessGrants,teambuilderMoveAccessGrantsForPokemon,teambuilderRuleContextForPokemon,teambuilderDataSource,teambuilderDataKey,pokemonCommittedSpecies,teambuilderMoveAccessGrantSourceTypes};
    function activePartyFormats(player,options={}){
      if(!Number.isInteger(options.partySlotIndex)||options.partySlotIndex<0||options.partySlotIndex>1)return [];
      const state=getState(),order=state.seriesOrder||['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
      return (state.lingeringStatuses||[]).filter(s=>{
        if(s.type!=='victory-road-format'||s.status!=='active'||s.targetPlayerId!==player?.id)return false;
        if(s.sourceType==='perk-move-format'){
          const phase=state.phaseState?.[state.series+':G'+Number(state.gym)]?.currentPhase||state.currentPhase;
          const distance=(order.indexOf(state.series)-order.indexOf(s.series))*9+Number(state.gym)-Number(s.gym);
          return phase==='battle'&&distance===s.payload.startsAfterGyms;
        }
        if(s.sourceType==='format-replacement')return s.payload?.coveredSeries===state.series&&Number(s.payload?.coveredGym)===Number(state.gym);
        const from=order.indexOf(s.series),to=order.indexOf(state.series);
        return from>=0&&to>=0&&(to-from)*9+Number(state.gym)-Number(s.gym)===1;
      });
    }
    providers.formatTeamErrors=(build,playerId)=>{
      const state=getState(),player=state.players?.find(p=>p.id===playerId);
      const formats=activePartyFormats(player,{partySlotIndex:0}),issues=[];
      const half=permissionRules.activeModifier(state,'half-monotype');
      const cup=permissionRules.activeModifier(state,'monotype-cup');
      const monotype=half||formats.some(s=>s.format==='monotype');
      const formatTypeClause=formats.some(s=>s.format==='type-clause');
      const typeClause=permissionRules.activeModifier(state,'type-clause')||formatTypeClause;
      const slots=(build?.slots||[]).filter(s=>s.pokemonRecordId||s.databaseSpeciesName);
      if(permissionRules.activeModifier(state,'long-match')){
        const required=rosterRules.lineupSize(state,playerId);
        if(slots.length!==required)issues.push({slot:0,severity:'error',message:'Long Match requires exactly '+(required===8?'eight':required)+' Pokémon in the Battle Party.'});
      }
      if(permissionRules.activeModifier(state,'short-match')&&!rosterRules.awaitingLateParty(state,playerId)){
        const available=(typeof module==='object'&&module.exports?require('./limit-testing'):globalThis.SagaLimitTesting);
        const required=available.capacity(state,playerId,rosterRules.teamSize(state,playerId));
        if(slots.length!==required)issues.push({slot:0,severity:'error',message:`Short Match requires exactly ${required} Pokémon in this Battle Party.`});
      }
      if(!cup&&!monotype&&!typeClause)return issues;
      // Late Registration's preview pool is not the final six-member Party.
      if(rosterRules.awaitingLateParty(state,playerId)&&slots.length>6)return issues;
      const partyRoster=new Map(rosterRules.battleRoster(state,playerId).map(pokemon=>[pokemon.id,pokemon]));
      const typesFor=slot=>{
        const pokemon=partyRoster.get(slot?.pokemonRecordId);
        const name=slot?.selectedBattleSpecies||pokemon?.currentSpecies||pokemon?.name||slot?.databaseSpeciesName;
        if(!name)return [];
        return teambuilderPokemonData({...pokemon,name,currentSpecies:name})?.types||[];
      };
      if(cup){
        const required=rosterRules.teamSize(state,playerId),types=slots.map(typesFor);
        if(slots.length!==required||!types[0]?.some(type=>types.every(typing=>typing.includes(type))))
          issues.push({slot:0,severity:'error',message:`Monotype Cup: all ${required} Party members must share at least one Type.`});
      }
      if(monotype){
        // Monotype checks positions. Filtering blanks first would promote slot 4.
        const types=[0,1,2].map(i=>typesFor(build?.slots?.[i]));
        if(!types[0].some(type=>types[1].includes(type)&&types[2].includes(type)))issues.push({slot:0,severity:'error',message:`${half?'Half-Monotype':'Monotype'}: Party Slots 1–3 must share at least one Type.`});
      }
      if(typeClause){
        const used=new Set();
        for(const [index,slot] of slots.entries()){
          if(!formatTypeClause && state.battlePerkChoices){
            const choices=typeof module==='object'&&module.exports?require('./perk-battle-choices'):globalThis.SagaBattlePerkChoices;
            if(choices.ignoredModifier(state,playerId,slot.pokemonRecordId)==='type-clause')continue;
          }
          const types=typesFor(slot);
          if(!types.length)issues.push({slot:index,severity:'error',message:'Type Clause: this Pokémon’s Types could not be verified.'});
          for(const type of types){if(used.has(type))issues.push({slot:index,severity:'error',message:'Type Clause: '+type+' is already used by another Party Pokémon.'});used.add(type);}
        }
      }
      return issues;
    };
    function inheritanceSource(player,options) {
      if(activePartyFormats(player,options).some(s=>s.format==='inheritance'))return 'format';
      if(player&&Number.isInteger(options.partySlotIndex)&&options.partySlotIndex>=0&&
        permissionRules.activeModifier(getState(),'inheritance-exhibition'))return 'exhibition';
      return '';
    }
    providers.formatInheritanceCandidates=(pokemon,options={})=>{
      const state=getState(),record=options.pokemonRecord||pokemon,player=state.players?.find(p=>p.id===record?.trainerId);
      const source=inheritanceSource(player,options);
      if(!source||!record?.id||record.databaseCandidate)return [];
      if(source==='exhibition')return rosterRules.activeRoster(state,player.id).filter(p=>p.id!==record.id&&!p.unrecoverable&&
        !(state.rosterLoans||[]).some(loan=>loan.pokemonId===p.id&&loan.status==='active')&&teambuilderPokemonData(p));
      return (state.pokemonRecords||[]).filter(p=>p.id!==record.id&&p.trainerId===player.id&&p.status==='Active'&&p.rosterType==='Active'&&teambuilderPokemonData(p));
    };
    providers.formatInheritanceForPokemon=(pokemon,options={})=>{
      if(!options.inheritanceDonorId)return null;
      const donor=providers.formatInheritanceCandidates(pokemon,options).find(p=>p.id===options.inheritanceDonorId);
      if(!donor)return null;
      const player=getState().players.find(p=>p.id===donor.trainerId),species=teambuilderPokemonData(donor);
      const exhibition=inheritanceSource(player,options)==='exhibition';
      const rules=teambuilderRuleContextForPokemon(donor);
      const inherited=rules.effectBuffs.find(b=>b.type==='inheritance');
      const base=inherited?inherited.moveNames||[]:[...(species.levelUpMoves||[]),...(species.tmMoves||[])];
      const extras=runtime.moveOptionsForPokemon(donor,player,{pokemonRecord:donor}).filter(m=>m.assignable!==false).map(m=>m.name);
      const blocked=new Set(exhibition?[...rules.bannedMoveNames,...rules.blockedItemOrMoveNames].map(buildMoveKey):[]);
      const abilities=runtime.teambuilderAbilityOptionsForPokemon(donor,{pokemonRecord:donor,excludeAaaExhibition:true,
        excludeAbilityLicenses:exhibition});
      return {donorId:donor.id,donorSpecies:donor.currentSpecies||donor.name,
        moveNames:[...new Set([...base,...extras])].filter(n=>!rivalSagaMoveIsExcluded(n)&&!blocked.has(buildMoveKey(n))),
        abilityNames:exhibition?abilities.filter(name=>!customization.hardForbidden('ability',name)):abilities};
    };
    providers.formatInheritanceErrors=(build,playerId)=>{
      const state=getState(),player=state.players?.find(p=>p.id===playerId);
      const seen=new Set(),issues=[];
      let exhibitionUsed=false;
      const slots=build?.slots||[];
      if(!slots.some(slot=>slot.inheritanceDonorId))return issues;
      const partyRoster=new Map(rosterRules.battleRoster(state,playerId).map(pokemon=>[pokemon.id,pokemon]));
      for(const [index,slot] of slots.entries()){
        if(!slot.inheritanceDonorId)continue;
        const pokemon=partyRoster.get(slot.pokemonRecordId);
        const donor=pokemon&&providers.formatInheritanceCandidates(pokemon,{partySlotIndex:index}).find(p=>p.id===slot.inheritanceDonorId);
        const exhibition=inheritanceSource(player,{partySlotIndex:index})==='exhibition';
        if(!donor||(!exhibition&&seen.has(slot.inheritanceDonorId)))issues.push({slot:index,severity:'error',message:'Inheritance requires a different, currently owned roster donor for each eligible Party slot.'});
        if(exhibition&&exhibitionUsed)issues.push({slot:index,severity:'error',message:'Inheritance Exhibition allows one recipient per Trainer.'});
        exhibitionUsed ||= exhibition;
        if(!exhibition)seen.add(slot.inheritanceDonorId);
      }
      return issues;
    };
    function smashedAccess(pokemon,player,options){
      const record=options.pokemonRecord||pokemon;
      if(!Number.isInteger(options.partySlotIndex)||options.partySlotIndex<0||!record?.id||
        record.databaseCandidate||!player||record.trainerId!==player.id)return false;
      const state=getState(), phase=state.phaseState?.[state.series+':G'+state.gym]?.currentPhase||state.currentPhase;
      if(phase!=='battle')return false;
      const species=teambuilderPokemonData(pokemon);
      if(!species?.types?.includes('Rock'))return false;
      const classes=typeof module==='object'&&module.exports?require('./class-ability-source'):globalThis.SagaClassAbilitySource;
      if(!classes.forAbility(state,player.id,'ruin-maniac.smashed')?.record)return false;
      const forms=typeof module==='object'&&module.exports?require('./team-form-rules'):globalThis.SagaTeamFormRules;
      const rank=forms.tierIndex(tierForSpecies(typeof pokemon==='string'?pokemon:pokemon.name));
      return rank>=0&&rank<forms.tierIndex(forms.gymNaturalTier(state));
    }
    providers.formatAbilityOptionsForPokemon=(pokemon,options={})=>{
      const state=getState(),record=options.pokemonRecord||pokemon,player=state.players?.find(p=>p.id===record?.trainerId);
      const smashed=smashedAccess(pokemon,player,options)?['Reckless','Rock Head']:[];
      const exhibition=options.excludeAaaExhibition||!record?.id||record.databaseCandidate
        ? null : permissionRules.aaaExhibition(state,record.trainerId);
      if(!activePartyFormats(player,options).some(s=>s.format==='almost-any-ability') &&
         !(exhibition && (!exhibition.pokemonId||exhibition.pokemonId===record.id)))return smashed;
      return smashed.concat(formatAbilityPool.filter(name=>customizationLegality?.({kind:'ability',name,sourceType:'victory-road',state}).ok));
    };
    providers.formatMoveOptionsForPokemon=(pokemon,player,options={})=>{
      const active=activePartyFormats(player,options).filter(s=>['stabmons','alphabet-cup'].includes(s.format));
      const state=getState();
      const exhibitionSlot=options.partySlotIndex;
      const roster=typeof module==='object'&&module.exports?require('./team-rule-context'):globalThis.SagaTeamRuleContext;
      const canMoveEarlier=Number.isInteger(options.partyPoolSize)&&roster.awaitingLateParty(state,player?.id)
        ? Math.max(0,Math.min(8,options.partyPoolSize)-6) : 0;
      if(Number.isInteger(exhibitionSlot)&&exhibitionSlot>=0&&exhibitionSlot<2+canMoveEarlier){
        if(permissionRules.activeModifier(state,'stabmons-exhibition'))active.push({format:'stabmons',label:'STABMons Exhibition'});
        if(permissionRules.activeModifier(state,'alphabet-cup-exhibition'))active.push({format:'alphabet-cup',label:'Alphabet Cup Exhibition'});
      }
      const specialization=Number.isInteger(exhibitionSlot)&&exhibitionSlot>=0
        ? permissionRules.activeModifier(state,'type-specialization')?.parameters?.type : '';
      const research=exhibitionSlot===0 && (state.graduateResearchUses||[]).some(row=>
        row.earned && row.playerId===player?.id && roster.gymDistance(row.series,row.gym,state.series,state.gym,state.seriesOrder||[])===1 &&
        (row.series===state.series || ((state.seriesOrder||[]).includes(row.series) && (state.seriesOrder||[]).includes(state.series))));
      const painter=(typeof module==='object'&&module.exports?require('./class-ability-source'):globalThis.SagaClassAbilitySource).forAbility(state,player?.id,'painter.sketch-training');
      const record=options.pokemonRecord||pokemon;
      const order=state.seriesOrder?.length?state.seriesOrder:['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
      if(state.battlePerkChoices&&record?.trainerId===player?.id){
        const rules=typeof module==='object'&&module.exports?require('./perk-battle-choices'):globalThis.SagaBattlePerkChoices;
        const fresh=rules.freshChoice(state,player.id);
        if(fresh?.pokemonIds[0]===record.id)active.push({format:'fresh-blood',move:fresh.move,label:'Fresh Blood'});
      }
      const trained=record?.trainerId===player?.id && Object.values(painter?.record?.sketchTraining||{}).some(row=>
        row.earned && row.pokemonId===record.id && order.includes(row.series) && order.includes(state.series) &&
        roster.gymDistance(row.series,row.gym,state.series,state.gym,order)===1 &&
        state.phaseState?.[state.series+':G'+state.gym]?.flowState!=='endGym');
      const smashed=smashedAccess(pokemon,player,options)?[{...teambuilderMoveData('Head Smash'),name:'Head Smash',source:'class',sourceLabel:'Smashed',assignable:true}]:[];
      const technique=roster.smuggledAccess(state,player,record,options.heldSlot);
      if(!active.length&&!specialization&&!research&&!trained&&!technique)return smashed;
      const species=teambuilderPokemonData(pokemon),types=species?.types||[],first=String(species?.name||pokemon?.name||'').charAt(0).toLowerCase();
      const specializes=types.includes(specialization);
      if(!active.length&&!specializes&&!research&&!trained&&!technique)return smashed;
      let apex=false;
      if(research||trained||technique){
        const record=options.pokemonRecord||pokemon, name=record.currentSpecies||record.name;
        apex=['safari','safarielite','poke','pokeelite'].includes(customization.key(record.naturalTier||tierForSpecies(name)));
      }
      return smashed.concat(Object.values(teambuilderDataSource().moves||{}).flatMap(move=>{
        const effect=active.find(s=>s.format==='fresh-blood'?s.move===move.name:s.format==='stabmons'?types.includes(move.type):s.format==='alphabet-cup'&&first&&String(move.name).charAt(0).toLowerCase()===first);
        const label=effect?(effect.label||(effect.format==='stabmons'?'STABMons':'Alphabet Cup')):
          specializes&&move.type===specialization?'Type Specialization':
          research&&move.type===types[0]&&customization.allowed('move',move.name,apex,customizationLegality,state)?'Graduate Research':
          trained&&customization.allowed('move',move.name,apex,customizationLegality,state)?'Sketch Training':
          technique?.type===move.type&&(!technique.move||technique.move===move.name)&&
            customization.allowed('move',move.name,apex,customizationLegality,state)?'Smuggled Technique':'';
        return label&&!rivalSagaMoveIsExcluded(move.name)?[{...move,source:'buff',sourceLabel:label,assignable:true,
          ...(label==='Smuggled Technique'?{smuggledTechnique:{...technique,move:move.name}}:{}),
          ...(trained&&label==='Graduate Research'?{sketchTrainingAlternative:true}:{})}]:[];
      }));
    };
    providers.applyFormatMoveRestrictions=(moves,pokemon,player,options={})=>{
      const index=options.partySlotIndex;
      const exhibition=Number.isInteger(index)&&index>=0&&index<2&&permissionRules.appliesToPokemon(
        getState(),'bluntmons-exhibition',options.pokemonRecord||pokemon);
      if(!exhibition&&!activePartyFormats(player,options).some(s=>s.format==='bluntmons'))return moves;
      const types=teambuilderPokemonData(pokemon)?.types||[];
      const label=exhibition?'Bluntmons Exhibition':'Bluntmons';
      return moves.map(move=>types.includes(move.type)?{...move,assignable:false,unavailableReason:`${label} prevents moves matching this Pokémon’s Types in Party Slots 1–2.`}:move);
    };
    const permissionRules=typeof module==='object' && module.exports ? require('./team-permission-rules') : globalThis.SagaTeamPermissionRules;
    const rosterRules=typeof module==='object' && module.exports ? require('./team-rule-context') : globalThis.SagaTeamRuleContext;
    const customization=typeof module==='object' && module.exports ? require('./encounter-customization-rules') : globalThis.SagaEncounterCustomization;
    providers.customizationEmbargo=(kind,pokemon)=>permissionRules.appliesToPokemon(getState(),kind+'-embargo',pokemon);
    const availability=typeof module==='object'&&module.exports?require('./fully-paralyzed-access'):globalThis.SagaFullyParalyzedAccess;
    providers.tmCopyAvailable=(player,item)=>availability.availableQuantity(getState(),player.id,item)>0;
    providers.abilityLicensesForPlayer=playerId=>permissionRules.abilityLicenses(getState(),playerId);
    providers.sharedTechniqueDevelopment=(donor,recipient)=>{
      const state=getState(),name=recipient.currentSpecies||recipient.name;
      const apex=['safari','safarielite','poke','pokeelite'].includes(customization.key(recipient.naturalTier||tierForSpecies(name)));
      // Only the donor's own permanent development. Never recursively expand another shared pool.
      return teambuilderRuleContextForPokemon(donor).effectBuffs
        .filter(grant=>grant.type==='moveGrant' && grant.duration==='permanent' &&
          !['sharedmovepool','sharedtechnique'].includes(customization.key(grant.sourceType)) &&
          !['sharedmovepool','sharedtechnique'].includes(customization.key(grant.sourceName)) &&
          (grant.mode||grant.grantMode||'specific-moves')==='specific-moves' && teambuilderMoveGrantTargetsPokemon(grant,donor,donor))
        .flatMap(grant=>teambuilderMoveNamesFromGrant(grant))
        .map(normalizeBuildMoveName)
        .filter(move=>teambuilderKnownMoveName(move)&&customization.allowed('move',move,apex,customizationLegality,state))
        .map(move=>({...teambuilderMoveData(move),name:move,source:'class',assignable:true}));
    };
    providers.sharedTechniqueDonors=(pokemon,player)=>{
      const s=getState();
      if(!player || !pokemon?.id || pokemon.trainerId!==player.id || !s.sharedTechniqueSelections?.[player.id] ||
        !teambuilderPokemonData(pokemon)?.types?.includes('Ice'))return [];
      const ids=rosterRules.sharedTechniqueIds(s,player.id);
      if(!ids.length||ids.includes(pokemon.id))return [];
      return rosterRules.activeRoster(s,player.id).filter(p=>ids.includes(p.id)&&teambuilderPokemonData(p)?.types?.includes('Ice'));
    };
    providers.sharedMovepoolDonors=(pokemon,player)=>{
      const state=getState();
      if(!pokemon?.id||!player||pokemon.trainerId!==player.id||!teambuilderPokemonData(pokemon)?.types?.includes('Flying'))return [];
      const classes=typeof module==='object'&&module.exports?require('./class-ability-source'):globalThis.SagaClassAbilitySource;
      if(!classes.forNative(state,player.id,'birdkeeper.shared-movepool'))return [];
      return rosterRules.sharedMovepoolSlots(state,player.id).filter(donor=>donor&&donor.id!==pokemon.id);
    };
    const runtime=accessRules.create(providers);
    return {...providers, runtime};
  }
  return {create,perkDefinitions:PERK_DEFINITIONS,marketUnbanPerk,teambuilderMoveNameAliases,teambuilderMoveAccessGrantModes,teambuilderMoveAccessGrantSourceTypes};
});
