(function(root,factory) {
  const api=factory();
  if (typeof module === "object" && module.exports) module.exports=api;
  else root.SagaTeamAccessContext=api;
})(typeof globalThis !== "undefined" ? globalThis : this,function() {
  "use strict";
  const PERK_DEFINITIONS = Object.freeze([
    {id:"clearance-hunter",name:"Clearance Hunter",tier:"C",description:"Department Store Clearance reveals 4 products instead of 3. You may still purchase only 1 Clearance product.",isConsumable:false,uses:null},
    {id:"quest-log",name:"Quest Log",tier:"C",description:"At the Bulletin Board, reveal 4 Quests and choose 3 to keep. Your normal free Quest reroll still applies afterward.",isConsumable:false,uses:null},
    {id:"house-player",name:"House Player",tier:"C",description:"Enter Game Corner with $3,000 House Credit instead of $2,000. Normal loss credit is unchanged.",isConsumable:false,uses:null},
    {
      "id": "wildcard",
      "name": "Wildcard",
      "tier": "A",
      "description": "During Team Submission, You May Add 1 Temporary Pokemon You Do Not Own. Its Battle Tier May Be Up To 2 Tier Steps Above The Current Battle Tier Cap. It Expires At The End Of The Battle Phase.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "tera-specialist",
      "name": "Tera Specialist",
      "tier": "B",
      "description": "You May Assign One Tera Type To One Pokemon On Your Battle Phase Team Without Owning That Tera Type.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "grotto-regular",
      "name": "Grotto Regular",
      "tier": "C",
      "description": "Hidden Grotto Encounters Cost 750 Less For You.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "extra-action",
      "name": "Extra Action",
      "tier": "A",
      "description": "During The Action Phase, You May Take One Extra Action.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "mega-specialist",
      "name": "Mega Specialist",
      "tier": "B",
      "description": "You May Equip One Pokemon On Your Battle Phase Team With One Mega Stone Without Owning That Mega Stone",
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
      "description": "You May Assign One Z-Move To One Pokemon On Your Battle Phase Team Without Owning That Z-Move.",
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
      "description": "You May Use Curses During Team Preview.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "small-sponsor",
      "name": "Small Sponsor",
      "tier": "C",
      "description": "Gain 500 At The End Of The Battle Phase.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "meta-maker",
      "name": "Meta Maker",
      "tier": "A",
      "description": "Once Per Gym, Choose Two Pokemon Owned By Other Players. Those Pokemon Are Restricted For The Next Two Gyms. Cannot Restrict 2 From The Same Player On Use.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "voodoo",
      "name": "Voodoo",
      "tier": "B",
      "description": "You May Use One Curse Without Owning It. Each Specific Curse Can Only Be Chosen Once Per Series. You Cannot Choose Purge.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "bench-warmer",
      "name": "Bench Warmer",
      "tier": "C",
      "description": "At The End Of Each Battle Phase, Choose One Pokemon You Did Not Bring. That Pokemon Gains +1 Level.",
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
      "description": "After You Win A Gym, Steal Another Player's Pokemon",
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
      "description": "Once Per Gym, If You Lose A Battle By 1 Pokemon, Gain 1500.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "encounter-pro",
      "name": "Encounter Pro",
      "tier": "A",
      "description": "Once Per Action Phase Get A Free Hidden Grotto Encounter.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "iron-barbs",
      "name": "Iron Barbs",
      "tier": "B",
      "description": "When A Player Uses An Effect That Effects You, You May Make Them Lose 1000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "hype-sponsor",
      "name": "Hype Sponsor",
      "tier": "C",
      "description": "At The End Of The Battle Phase, If You 6-0'd A Player, Gain 2000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "magician",
      "name": "Magician",
      "tier": "A",
      "description": "Once Per Gym, You May Change The Target Of Any Effect. This Does Not Work On Global Effects.",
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
      "description": "At The End Of The Battle Phase, If You Brought 3 Pokemon That Share A Type, Gain 2000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "coaching",
      "name": "Coaching",
      "tier": "A",
      "description": "Twice Per Battle Phase, You May Change Any Parts Of One Pokemon's Moveset. This Change Is Permanent.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "herbalist",
      "name": "Herbalist",
      "tier": "B",
      "description": "You Are Immune To Curses.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "specialist-bonus",
      "name": "Specialist Bonus",
      "tier": "C",
      "description": "At The End Of The Battle Phase, If You Brought 4 Pokemon That Share A Type, All Of Them Gain A Level.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "beast-in-a-dream",
      "name": "Beast In A Dream",
      "tier": "A",
      "description": "Once Per Gym, After You Roll An Encounter, You May Apply A Beast Ball Or Dream Ball Effect To That Encounter Without Owning That Token.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "badge-master",
      "name": "Badge Master",
      "tier": "B",
      "description": "Every Time You Win 3 Battles, Gain 1 Badge. (Counts Series Win Record)",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "underdog-story",
      "name": "Underdog Story",
      "tier": "C",
      "description": "Once Per Gym, If You Beat A Player Ranked Above You, Gain 1500.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "roid-rage",
      "name": "Roid Rage",
      "tier": "A",
      "description": "Once Per 2 Gyms, You May Give One Pokemon A Rage Candy Bar",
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
      "description": "Once Per Gym, If You Beat A Player With More Badges Than You, Gain 1 Badge.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "substitute-doll",
      "name": "Substitute Doll",
      "tier": "A",
      "description": "Once Per 2 Gyms Equip A Pokemon With A Substitute Token.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "battle-pass",
      "name": "Battle Pass",
      "tier": "B",
      "description": "Earn 650 More Every Time You Win A Battle And 350 More Every Time You Lose.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "beatdown",
      "name": "Beatdown",
      "tier": "C",
      "description": "Once Per Gym Choose A Player WIth Less Badges Than You. If You Beat Them In Battle Gain A Gym Badge.",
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
      "description": "After The Battle Phase Ends, All Pokemon In Your Party Gain 50 Extra EVs. This Stacks After Every Battle Phase, But Pokemon Who Aren't Brought To The Gym Have Their Extra EVs Reset.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "grudge-match",
      "name": "Grudge Match",
      "tier": "C",
      "description": "Choose One Player At The Start Of The Battle Phase. If They Beat You, Gain 1000. If You Beat Them, They Lose 1500.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "reinforcements",
      "name": "Reinforcements",
      "tier": "A",
      "description": "You May Bring 7 Pokemon To Team Preview. Bring Any 6 To Any Battle.",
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
      "description": "You May Challenge Players To Spotlight Battles At The Start Of The Battle Phase (TEAMBUILDING). Other Players Can Accept Or Deny Challenges. Only 1 Spotlight Battle May Happen Per Gym. The Player That Wins This Battle Steals A Pokemon From The Other Player.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "elite-sponsor",
      "name": "Elite Sponsor",
      "tier": "A",
      "description": "At The Start Of Every Gym, Gain Money Equal To One Win Salary.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "foresight",
      "name": "Foresight",
      "tier": "B",
      "description": "At The Start Of Each Gym, If You Have Fewer Than 3 Foresights In Your Inventory, Gain 1 Foresight Token.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "weak-spot",
      "name": "Weak Spot",
      "tier": "C",
      "description": "Pokemon Above The Battle Tier Cap Have Their Items Revealed During Team Preview.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "final-gambit",
      "name": "Final Gambit",
      "tier": "A",
      "description": "Once Per Gym, Before One Of Your Battles Begins, Choose One Pokemon You Brought And One Pokemon Your Opponent Brought. Neither Pokemon Can Be Used In That Battle.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "arena-trap",
      "name": "Arena Trap",
      "tier": "B",
      "description": "At The Start Of Each Gym, If You Have Fewer Than 3 Arena Trap s In Your Inventory, Gain 1 Arena Trap.",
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
      "description": "Once Per Gym When A Pokemon On Your Team Is Hit With A Negative Effect, You May Exchange It For A Fully Evolved Pokemon From One Tier Lower Than Its Current Tier.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "old-reliable",
      "name": "Old Reliable",
      "tier": "C",
      "description": "If You Bring A Pokemon To The Battle Phase For 3 Consecutive Gyms, Protect It With A Substitute Token.",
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
      "description": "Your Salary Scales Twice The Amount.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "fresh-blood",
      "name": "Fresh Blood",
      "tier": "C",
      "description": "Once Per Gym, A Pokemon You Are Bringing To The Battle Phase For The First Time (Game-Wide) Can Use Any Move. You Must Announce The Pokemon + Move During Teambuilding.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "competitive-battler",
      "name": "Competitive Battler",
      "tier": "A",
      "description": "All Your Pokemon May Hold Any Item.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "pit-stop",
      "name": "Pit Stop",
      "tier": "B",
      "description": "Once Per Gym, You May Change One Pokemon's Moveset.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "overextension",
      "name": "Overextension",
      "tier": "C",
      "description": "Once Per Gym If Players Target You Or A Pokemon You Own Three Times, Gain An Immunity Token.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "limit-removal",
      "name": "Limit Removal",
      "tier": "A",
      "description": "One Pokemon You Bring To Battle May Ignore The Current Battle Tier Cap.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "comeback-kid",
      "name": "Comeback Kid",
      "tier": "B",
      "description": "After You Lose 3 Battles In One Gym, Gain 1 Badge And 1 Momentum.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "rnjesus",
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
      "description": "Freely Move Pokemon Between Active And Legacy.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "emergency-exit",
      "name": "Emergency Exit",
      "tier": "B",
      "description": "Once Per Gym, When A Pokemon On Your Team Is Hit With A Negative Effect, You May Move That Effect To Another Pokemon On Your Team.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "shop-plug",
      "name": "Shop Plug",
      "tier": "C",
      "description": "Your Shop Level Is Always Treated As Max Level.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "gimmick-guy",
      "name": "Gimmick Guy",
      "tier": "A",
      "description": "Choose Any Mega Stone, Z-Move, Or Tera Type And Add It To Your Bag.",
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
      "name": "TM Plug",
      "tier": "C",
      "description": "Your TM Level Is Always Treated As Max Level.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "the-greater-reset",
      "name": "The Greater Reset",
      "tier": "A",
      "description": "Use A Global Clear Smog Effect On Every Player Except Yourself.",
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
      "description": "During The Battle Phase, One Pokemon You Brought Gains +1 Level For Each Tier It Is Below The Current Battle Tier Cap.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "invisibility-cloak",
      "name": "Invisibility Cloak",
      "tier": "B",
      "description": "At The Start Of Each Gym, If You Have Fewer Than 3 Smokescreen Tokens In Your Inventory, Gain 1 Smokescreen Token.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "power-limiter",
      "name": "Power Limiter",
      "tier": "C",
      "description": "When The Battle Phase Ends, You May Restrict One Pokemon That Was Above The Current Battle Tier Cap.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "max-guard",
      "name": "Max Guard",
      "tier": "B",
      "description": "Safeguard Is Always Active.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "budget-build",
      "name": "Budget Build",
      "tier": "C",
      "description": "At The End Of The Battle Phase, If You Brought No Pokemon Above The Current Battle Tier Cap, Gain 3000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "shop-regular",
      "name": "Shop Regular",
      "tier": "B",
      "description": "Once Per Gym, Reduce One Purchase By 1500 Or 15%",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "matching-outfits",
      "name": "Matching Outfits",
      "tier": "C",
      "description": "At The End Of The Battle Phase, If 3 Pokemon You Brought Held The Same Item, Gain 2000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "badge-bandit",
      "name": "Badge Bandit",
      "tier": "B",
      "description": "Once Per Gym Choose A Player You Beat In The Battle Phase, Remove A Badge From Their Inventory.",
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
      "description": "If You Own A Pokemon Top 5 In The MVP Leaderboard, Gain 1500 At The End Of The Battle Phase.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "lucky-break",
      "name": "Lucky Break",
      "tier": "B",
      "description": "Once Per Gym, After You Roll A Random Result, You May Move The Result Up Or Down By 1.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "the-move-deleter",
      "name": "The Move Deleter",
      "tier": "C",
      "description": "Once Per Gym Use A Move Deleter Curse During Teambuilding.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "dark-magician",
      "name": "Dark Magician",
      "tier": "B",
      "description": "Once Per Gym Make Yourself The Target Of An Effect.",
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
      "description": "When A Player Would Buff A Pokemon On Their Team; Make Them Pay 750. This May Cause Debt.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "backup-save",
      "name": "Backup Save",
      "tier": "B",
      "description": "Once Per Gym, When One Of Your Pokemon Would Be Released, You May Put It Into Your Legacy Box Instead.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "secret-badge",
      "name": "Secret Badge",
      "tier": "C",
      "description": "This Perk Acts As A Badge. Increase Your Badges By 1. Lose The Badge When You Lose This Perk.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "forced-retirement",
      "name": "Forced Retirement",
      "tier": "B",
      "description": "Once Per Gym, When You Visit The PC, You May Spend 2000, Then; Choose 3 Pokemon On A Rival's Team. That Rival Chooses 1 Of Those Pokemon To Put Into Their Legacy Box Without You Spending Legacy Tickets.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "limit-testing",
      "name": "Limit Testing",
      "tier": "C",
      "description": "Once Per Gym, You May Bring A Pokemon You Own Above The Current Tier Cap To Battle Phase. For Every Tier That Pokemon Is Above The Current Battle Tier, A Team Slot Is Restricted For That Many Gyms After This One. Using This Ability Again With A Slot Restricted Will Restrict Another Slot, Not Extend The Other Restriction.",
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
      "name": "Legal Team",
      "tier": "C",
      "description": "If You Brought No Pokemon To Battle Phase With Buffs Gain 1000",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "the-great-reset",
      "name": "The Great Reset",
      "tier": "B",
      "description": "Use A Clear Smog Effect.",
      "isConsumable": true,
      "uses": 3
    },
    {
      "id": "vulture",
      "name": "Vulture",
      "tier": "C",
      "description": "Once Per Gym, If Another Player Releases A Pokemon, You May Pay 2000 To Add That Pokemon To Your Roster.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "promotion",
      "name": "Promotion",
      "tier": "B",
      "description": "Choose One Trainer Class And Immediately Change To It.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "fresh-rotation",
      "name": "Fresh Rotation",
      "tier": "C",
      "description": "At The End Of The Battle Phase, If You Brought 3 Pokemon You Did Not Bring Last Gym, Gain 2000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "super-soldier",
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
      "description": "At The End Of The Battle Phase, If You Brought The Same 6 Pokemon As Last Gym, Gain 2500.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "cool-move",
      "name": "Cool Move",
      "tier": "B",
      "description": "Give One Pokemon Any Move.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "fair-play-bonus",
      "name": "Fair Play Bonus",
      "tier": "C",
      "description": "At The End Of The Battle Phase, If You Used No Tokens This Gym, Gain 1500.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "cool-ability",
      "name": "Cool Ability",
      "tier": "B",
      "description": "Give One Pokemon Almost Any Ability.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "anti-carry",
      "name": "Anti-Carry",
      "tier": "C",
      "description": "When The Battle Phase Ends, If The Pokemon With The Most Kills This Gym Besides Your Own Has Buffs, You May Clear Smog That Pokemon.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "class-training",
      "name": "Class Training",
      "tier": "B",
      "description": "Use One Of Your Trainer Class Abilities An Extra Time.",
      "isConsumable": true,
      "uses": 2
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
      "description": "At The End Of The Battle Phase, If You Have Less Money Than Every Other Player, Gain 2000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "a-bigger-blacker-market",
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
      "description": "If You Are In Last Place Either Overall Or In The Current Series, Gain A Momentum (Not Two)",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "stabmons",
      "name": "STABMons",
      "tier": "B",
      "description": "During The Next Battle Phase, The Pokemon In Your First Two Team Slots May Run Any Amount Of Illegal STAB Moves.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "iron-wall",
      "name": "Iron Wall",
      "tier": "C",
      "description": "At The End Of The Battle Phase, Your Party Pokemon With 0 Kills Gain +2 Levels.",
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
      "description": "Once Per Gym Use A Teleport Token Without Owning One, But They Can Only Be Used On Other Players.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "terminator",
      "name": "Terminator",
      "tier": "B",
      "description": "Destroy Any Item",
      "isConsumable": true,
      "uses": 3
    },
    {
      "id": "wheel-shark",
      "name": "Wheel Shark",
      "tier": "C",
      "description": "Once Per Gym, After A Player Uses A Game Corner Ticket, Gain 1000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "safari-guide",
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
      "description": "Once Per Gym, Choose One Token In Another Player's Inventory. That Token Cannot Be Used This Gym.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "token-minimalist",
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
      "description": "Once Per Gym, If A Pokemon You Own Is Hit By A Curse And You Still Win A Battlw Gain 2000.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "old-friends",
      "name": "Old Friends",
      "tier": "C",
      "description": "When You Use 1 Legacy Ticket At The PC, Roll 5 Random Pokemon From Your Legacy List Instead Of 3. Choose 1 To Add To Your Party.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "storage-upgrade",
      "name": "Storage Upgrade",
      "tier": "C",
      "description": "When You Visit The PC, You May Release 1 Additional Pokemon From Your Legacy List.",
      "isConsumable": false,
      "uses": null
    },
    {
      "id": "magical-cups",
      "name": "Magical Cups",
      "tier": "C",
      "description": "After Victory Road Wheels Are Rolled, You May Consume This Perk To Redistribute The Wheel Results To Different Players.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "pc-pass",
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
      "description": "Secretly Fuse Two Pokemon. During Team Preview, Reveal Your Fusion And Consume This Perk. At The End Of The Gym, Your Fusion Is Released And Unrecoverable.",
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
      "description": "During The Shop Phase You May Use This. You May Sell Any Amount Of Items For Half Price.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "toxic-haze",
      "name": "Toxic Haze",
      "tier": "C",
      "description": "During Team Preview, Haze Up To 6 Pokemon.",
      "isConsumable": true,
      "uses": 1
    },
    {
      "id": "dragon-pass",
      "name": "Dragon Pass",
      "tier": "C",
      "description": "Visit Dragon's Den Without Using An Action.",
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
      "name": "Breeder Pass",
      "tier": "C",
      "description": "Visit The Daycare Without Using An Action.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "r-d-trial",
      "name": "R&D Trial",
      "tier": "C",
      "description": "Visit Silph Co R&D Without Using An Action.",
      "isConsumable": true,
      "uses": 2
    },
    {
      "id": "grotto-pass",
      "name": "Grotto Pass",
      "tier": "C",
      "description": "Visit The Hidden Grotto Without Using An Action.",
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
    }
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
  function create({formatAbilityPool=[],customizationLegality, getState, getData:teambuilderDataSource, identity, classification, tmShopData, ruleContext:teambuilderRuleContextForPokemon, grantIsActive:teambuilderMoveAccessGrantIsActive, accessRules, committedSpecies:pokemonCommittedSpecies}) {
    const {teambuilderDataKey, getPokemonIndexKey, slugify}=identity;
    const capitalize=value => String(value || "").charAt(0).toUpperCase()+String(value || "").slice(1);
    const activePerkAssignments=(playerId="") => (getState().perkSystem?.assignments || []).filter(assignment => assignment.status === "active" && (!playerId || assignment.playerId === playerId));
    const perkDefinitionById=id => PERK_DEFINITIONS.find(perk => slugify(perk.id || perk.name) === id) || null;
    const rivalSagaMoveClassificationData = classification;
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
      const shopName = typeof tmShopData === "undefined"
        ? ""
        : (tmShopData || []).find((item) => teambuilderCanonicalMoveKey(item.name) === key)?.name;
      return String(importedName || shopName || aliasName).trim();
    }

    function teambuilderTmShopEntryForMove(moveName) {
      const key = teambuilderCanonicalMoveKey(moveName);
      if (!key || typeof tmShopData === "undefined") return null;
      return (tmShopData || []).find((item) => teambuilderCanonicalMoveKey(item.name) === key) || null;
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
      return [
        ...teambuilderPerkMoveAccessGrants(player),
        ...teambuilderStoredMoveAccessGrants(player)
      ].filter((grant) => teambuilderMoveGrantTargetsPokemon(grant, pokemon, pokemonRecord));
    }
    const teambuilderMoveGrantTargetsPokemon=(...args) => runtime.teambuilderMoveGrantTargetsPokemon(...args);
    const providers={normalizeBuildMoveName,buildMoveKey,teambuilderPokemonKey,teambuilderPokemonData,teambuilderMoveData,teambuilderCanonicalMoveKey,rivalSagaMoveIsExcluded,rivalSagaNaturalizedRareTmEntry,rivalSagaMoveIsNaturalizedRareTm,teambuilderCanonicalMoveName,teambuilderTmShopEntryForMove,teambuilderKnownMoveName,inventoryEntryIsTm,teambuilderMoveSourceKey,teambuilderMoveSourceLabel,teambuilderMoveNamesFromGrant,normalizeTeambuilderMoveAccessGrant,normalizeTeambuilderMoveAccessGrantList,teambuilderStoredMoveAccessGrants,teambuilderPerkMoveAccessGrants,teambuilderMoveAccessGrantsForPokemon,teambuilderRuleContextForPokemon,teambuilderDataSource,teambuilderDataKey,pokemonCommittedSpecies,teambuilderMoveAccessGrantSourceTypes};
    function activePartyFormats(player,options={}){
      if(!Number.isInteger(options.partySlotIndex)||options.partySlotIndex<0||options.partySlotIndex>1)return [];
      const state=getState(),order=state.seriesOrder||['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
      return (state.lingeringStatuses||[]).filter(s=>{
        if(s.type!=='victory-road-format'||s.status!=='active'||s.targetPlayerId!==player?.id)return false;
        if(s.sourceType==='format-replacement')return s.payload?.coveredSeries===state.series&&Number(s.payload?.coveredGym)===Number(state.gym);
        const from=order.indexOf(s.series),to=order.indexOf(state.series);
        return from>=0&&to>=0&&(to-from)*9+Number(state.gym)-Number(s.gym)===1;
      });
    }
    providers.formatTeamErrors=(build,playerId)=>{
      const state=getState(),player=state.players?.find(p=>p.id===playerId);
      const formats=activePartyFormats(player,{partySlotIndex:0}),issues=[];
      if(!formats.some(s=>['monotype','type-clause'].includes(s.format)))return issues;
      const slots=build?.slots||[];
      // Late Registration's preview pool is not the final six-member Party.
      if(formats.some(s=>s.format==='late-registration')&&!state.phaseState?.[state.series+':G'+Number(state.gym)]?.battlePhase?.formatFinalPlayers?.includes(playerId)&&slots.filter(s=>s.pokemonRecordId).length>6)return issues;
      const typesFor=slot=>{
        const pokemon=state.pokemonRecords?.find(p=>p.id===slot?.pokemonRecordId&&p.trainerId===playerId);
        if(!pokemon)return [];
        const name=slot.selectedBattleSpecies||pokemon.currentSpecies||pokemon.name;
        return teambuilderPokemonData({...pokemon,name,currentSpecies:name})?.types||[];
      };
      if(formats.some(s=>s.format==='monotype')){
        const types=[0,1,2].map(i=>typesFor(slots[i]));
        if(!types[0].some(type=>types[1].includes(type)&&types[2].includes(type)))issues.push({slot:0,severity:'error',message:'Monotype: Party Slots 1–3 must share at least one Type.'});
      }
      if(formats.some(s=>s.format==='type-clause')){
        const used=new Set();
        for(const [index,slot] of slots.entries()){
          if(!slot.pokemonRecordId)continue;
          const types=typesFor(slot);
          if(!types.length)issues.push({slot:index,severity:'error',message:'Type Clause: this Pokémon’s Types could not be verified.'});
          for(const type of types){if(used.has(type))issues.push({slot:index,severity:'error',message:'Type Clause: '+type+' is already used by another Party Pokémon.'});used.add(type);}
        }
      }
      return issues;
    };
    providers.formatInheritanceCandidates=(pokemon,options={})=>{
      const state=getState(),record=options.pokemonRecord||pokemon,player=state.players?.find(p=>p.id===record?.trainerId);
      if(!activePartyFormats(player,options).some(s=>s.format==='inheritance'))return [];
      return (state.pokemonRecords||[]).filter(p=>p.id!==record.id&&p.trainerId===player.id&&p.status==='Active'&&p.rosterType==='Active'&&teambuilderPokemonData(p));
    };
    providers.formatInheritanceForPokemon=(pokemon,options={})=>{
      if(!options.inheritanceDonorId)return null;
      const donor=providers.formatInheritanceCandidates(pokemon,options).find(p=>p.id===options.inheritanceDonorId);
      if(!donor)return null;
      const player=getState().players.find(p=>p.id===donor.trainerId),species=teambuilderPokemonData(donor);
      const inherited=teambuilderRuleContextForPokemon(donor).effectBuffs.find(b=>b.type==='inheritance');
      const base=inherited?inherited.moveNames||[]:[...(species.levelUpMoves||[]),...(species.tmMoves||[])];
      const extras=runtime.moveOptionsForPokemon(donor,player,{pokemonRecord:donor}).filter(m=>m.assignable!==false).map(m=>m.name);
      return {donorId:donor.id,donorSpecies:donor.currentSpecies||donor.name,moveNames:[...new Set([...base,...extras])].filter(n=>!rivalSagaMoveIsExcluded(n)),abilityNames:runtime.teambuilderAbilityOptionsForPokemon(donor,{pokemonRecord:donor})};
    };
    providers.formatInheritanceErrors=(build,playerId)=>{
      const seen=new Set(),issues=[];
      for(const [index,slot] of (build?.slots||[]).entries()){
        if(!slot.inheritanceDonorId)continue;
        const pokemon=getState().pokemonRecords?.find(p=>p.id===slot.pokemonRecordId&&p.trainerId===playerId);
        const donor=pokemon&&providers.formatInheritanceCandidates(pokemon,{partySlotIndex:index}).find(p=>p.id===slot.inheritanceDonorId);
        if(!donor||seen.has(slot.inheritanceDonorId))issues.push({slot:index,severity:'error',message:'Inheritance requires a different, currently owned roster donor for each eligible Party slot.'});
        seen.add(slot.inheritanceDonorId);
      }
      return issues;
    };
    providers.formatAbilityOptionsForPokemon=(pokemon,options={})=>{
      const record=options.pokemonRecord||pokemon,player=getState().players?.find(p=>p.id===record?.trainerId);
      if(!activePartyFormats(player,options).some(s=>s.format==='almost-any-ability'))return [];
      return formatAbilityPool.filter(name=>customizationLegality?.({kind:'ability',name,sourceType:'victory-road'}).ok);
    };
    providers.formatMoveOptionsForPokemon=(pokemon,player,options={})=>{
      const active=activePartyFormats(player,options).filter(s=>['stabmons','alphabet-cup'].includes(s.format));
      if(!active.length)return [];
      const species=teambuilderPokemonData(pokemon),types=species?.types||[],first=String(species?.name||pokemon?.name||'').charAt(0).toLowerCase();
      return Object.values(teambuilderDataSource().moves||{}).flatMap(move=>{
        const effect=active.find(s=>s.format==='stabmons'?types.includes(move.type):s.format==='alphabet-cup'&&first&&String(move.name).charAt(0).toLowerCase()===first);
        return effect&&!rivalSagaMoveIsExcluded(move.name)?[{...move,source:'buff',sourceLabel:effect.format==='stabmons'?'STABMons':'Alphabet Cup',assignable:true}]:[];
      });
    };
    providers.applyFormatMoveRestrictions=(moves,pokemon,player,options={})=>{
      if(!activePartyFormats(player,options).some(s=>s.format==='bluntmons'))return moves;
      const types=teambuilderPokemonData(pokemon)?.types||[];
      return moves.map(move=>types.includes(move.type)?{...move,assignable:false,unavailableReason:'Bluntmons prevents moves matching this Pokémon’s Types in Party Slots 1–2.'}:move);
    };
    const runtime=accessRules.create(providers);
    return {...providers, runtime};
  }
  return {create,perkDefinitions:PERK_DEFINITIONS,teambuilderMoveNameAliases,teambuilderMoveAccessGrantModes,teambuilderMoveAccessGrantSourceTypes};
});
