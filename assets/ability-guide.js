// Instructions describe where to play. Only the existing pickers decide availability.
window.SagaAbilityGuide = (() => {
  "use strict";
  const modes = {
    Automatic:"passive", Choice:"choice-required", Response:"response-available",
    Manual:"charges", Access:"team-locked", Legacy:"legacy"
  };
  const classes = new Map(), perks = new Map();
  function register(table, ids, mode, how, timing) {
    for (const id of ids.split(" ")) table.set(id,{mode,how,timing});
  }
  const ability = (ids,mode,how) => register(classes,ids,mode,how);
  ability("ninja.smoke-bomb mystic.emergency-escape plasma-grunt.dirty-trick youngster.rookie-interference protagonist.save-the-day scientist.contingency-protocol juggler.hot-potato actor.steal-the-spotlight","Response","Choose this response in Live Referee when priority reaches you.");
  ability("guitarist.screech guitarist.improved-screech fisherman.drag-under","Response","Intervene in Live Referee before the pending roll is kept.");
  ability("ace-trainer.untouchable","Response","Spend Presence at the protection prompt before the effect lands.");
  ability("breeder.rescue-shelter professor.sent-to-the-professor","Response","Answer the release prompt in Live Referee.");
  ability("actor.role","Access","Follow the copied ability’s own activation instructions.");
  ability("actor.casting-call rival.bully","Choice","Make your opening choice in Live Referee.");
  ability("protagonist.supporting-cast","Choice","Live Referee lists what you can copy under each Trainer. When prompted, copy now or pass to save your use.");
  ability("protagonist.second-chance","Choice","In Live Referee, offer another draw before the Trainer takes their encounter.");
  ability("actor.quick-change","Choice","Check Live Referee just after another Trainer uses a Class ability.");
  ability("hex-maniac.double-grave","Choice","Collect your Curse Wheel results after Preview.");
  ability("sage.martyrdom","Choice","Review the effects you would take before confirming in Live Referee.");
  ability("sage.intercession","Choice","Choose your Pokémon in Live Referee before Curse responses.");
  ability("sage.blessing bug-catcher.metamorphosis","Choice","Choose from the Pokémon offered at payout in Live Referee.");
  ability("mystic.foresight-preview","Manual","Open Live Referee → Tokens after Preview and choose Foresight.");
  ability("mystic.shrine","Manual","Open Dragon’s Den in Actions and choose Shrine to unlock it.");
  ability("ruin-maniac.excavation","Manual","Choose Excavate on a Route before rolling.");
  ability("rich-kid.rental-stable ace-trainer.elite-recruit veteran.best-friend youngster.partner-pokemon winstrate-family.family-archive mystic.psychic-tm ruin-maniac.rock-collection guitarist.sound-tm","Choice","Complete the selection when you obtain the Class.");
  ability("aroma-lady.berry-access ruin-maniac.smashed bug-catcher.web-spinner engineer.live-wire birdkeeper.shared-movepool parasol-lady.weather-ball-coverage painter.sketch-access painter.full-palette","Access","Select the unlocked option on an eligible set in Team Builder.");
  ability("fisherman.school-of-fish","Choice","Assign the earned Levels when your party locks.");
  ability("fisherman.cold-storage","Choice","Choose the Token to protect at the release prompt.");
  ability("bug-catcher.spider-web","Manual","Open Arena Trap in Live Referee and select Use Spider Web.");
  ability("rocket-grunt.team-rocket-supply","Automatic","Collect the Tokens automatically. Declare Steal separately in Live Referee.");
  ability("rival.trash-talk","Manual","Select the Infamy upgrade when declaring Silencing Curse.");
  ability("rival.dirty-tricks","Manual","Select the extra target before confirming a qualifying declaration.");
  ability("scientist.fusion","Manual","Open Fusion Lab from Player → Abilities during open control.");
  ability("juggler.juggle","Manual","Choose the matching Juggle in Live Referee → Class Abilities.");
  ability("collector.appraise-collection","Manual","Open Player → Abilities and choose Pokémon under Appraise Collection.");
  ability("collector.complete-the-collection","Choice","Open Collection progress and review the promotion once all types qualify.");
  ability("collector.collector-wheel","Automatic","Finish a Route acquisition. Resolve any bonus encounter on that Route.");
  ability("ranger.ranger-authority","Manual","Select the free visit at Ranger Base before entering.");
  ability("youngster.beginners-grit","Choice","Open Battle and assign the reward after a loss.");
  ability("youngster.partner-bond youngster.role-model youngster.breakout-performance","Choice","Open Shops at Gym End to review your Youngster rewards.");
  ability("fisherman.chosen-catch winstrate-family.family-visit sailor.life-on-the-seas","Choice","Set your choice on the Route before the encounter roll.");
  ability("sailor.treasure-island","Manual","Between Actions, open Player → Abilities → Treasure Island and select your Plates.");
  ability("gambler.hedge gambler.hot-streak","Manual","Open your Bet Slip from Player → Abilities before the matchup starts.");
  ability("snowboarder-skier.cold-tax snowboarder-skier.downhill-target snowboarder-skier.permafrost","Choice","Follow the Live Referee prompts after Stance Swap.");
  ability("gambler.house-odds","Choice","Choose a pending roll in Live Referee before the result is kept.");
  ability("ranger.seasonal scientist.fusion-lab snowboarder-skier.stance-swap","Manual","Open Player → Abilities during open control and select Review.");
  ability("veteran.war-stories","Choice","Rebuild in Live Referee on acquisition. Review retirement in Player → Abilities at Gym end.");
  ability("rich-kid.secret-rental veteran.old-friends snowboarder-skier.shared-technique","Manual","Open Player → Abilities to review the choice for your battle team.");
  ability("ruin-maniac.workshop","Manual","Open Workshop in Shops and choose your Shards.");
  ability("professor.graduate-research","Manual","Review the eligible graduate from your roster during Actions.");
  ability("birdkeeper.flock-bonus painter.copy-the-customization","Choice","Review the follow-up in Live Referee before the opportunity closes.");
  ability("scientist.experimental-stability","Automatic","Protection applies when an eligible effect reaches your Fusion.");
  ability("hex-maniac.hexproof-breaker","Automatic","Checked when a Pokémon escapes your Curse.");
  ability("hex-maniac.cursed-mark","Automatic","Resolve a qualifying Curse while your Mark is active.");
  ability("sage.indulgence","Automatic","Checked when a rival declares a negative Sabotage effect.");
  ability("sage.sanctuary","Automatic","The payment check runs when you or your Pokémon become a target.");
  ability("sage.divine-favor","Automatic","Grant a Blessing to advance the recipient’s bonuses.");
  ability("plasma-grunt.pokemon-center-shutdown","Automatic","The closure lasts while this ability is active.");
  ability("rich-kid.compensation-payout","Automatic","Checked after a rival’s effect succeeds.");
  ability("ace-trainer.badge-case","Automatic","Obtain Ace Trainer or win a Gym with the Class.");
  ability("ranger.natural-adaptation","Automatic","Use Seasonal on your own Pokémon.");
  ability("ranger.field-experience collector.team-showcase","Automatic","Prepare your party in Team Builder. The bonus is calculated for you.");
  ability("blackbelt.unshaken","Automatic","Protection is checked when a rival tries to affect your buffs.");
  ability("blackbelt.fighting-draw","Automatic","Obtain an eligible Fighting type.");
  ability("rocket-grunt.grunt-muscle","Automatic","The bonus is calculated after final party changes.");
  ability("firebreather.smoke-signal","Automatic","Checked if a rival blocks your Flame Orb Curse.");
  ability("mechanic.iron-ball-supply","Automatic","Granted on entry to the Battle Phase.");
  ability("snowboarder-skier.frost-counters","Automatic","Use Cold Front or Powder Trail to build counters.");
  ability("snowboarder-skier.cold-front","Automatic","Visit the same location as a rival in Snowboarder stance.");
  ability("fairy-tale-girl.curtain-call","Automatic","Resolve a Parting Shot swap.");
  ability("hiker.old-trail","Automatic","Spend your first Route Action of the Gym.");
  ability("hiker.field-work","Automatic","Earn a Trail Counter.");
  ability("hiker.trail-experience","Automatic","Obtain qualifying Pokémon to build Trail Counters.");
  ability("professor.research-mentor","Automatic","Gain Saga Points to reach your next Perk threshold.");
  ability("scientist.specimen-procurement","Automatic","Complete a new Fusion in Fusion Lab.");
  ability("gambler.full-house-jackpot","Automatic","Complete a perfect Bet Slip, then enter Game Corner.");
  ability("juggler.keep-one-in-the-air","Automatic","Resolve Catch Juggle or Roster Juggle successfully.");
  ability("rival.infamy","Automatic","Resolve negative effects against different rivals.");
  ability("rival.notorious","Automatic","Earn Infamy while already at the cap.");
  ability("protagonist.fame","Automatic","Help or trade with different Trainers.");
  ability("protagonist.rising-star","Automatic","Earn Fame while already at the cap.");
  ability("protagonist.fan-favorite","Automatic","Receive a qualifying benefit from another Trainer.");
  ability("breeder.daycare-pairing breeder.selective-breeding","Choice","Open Day Care at Battle Frontier and choose your training recipients.");
  ability("gambler.casino-regular","Choice","Review the Game Corner result before keeping it.");
  ability("sailor.smuggled-technique","Manual","In Team Builder, equip the Item first, then open Moves on that slot.");
  ability("winstrate-family.family-memory","Manual","Review Family Memory in Battle after bringing in your Legacy substitute.");
  ability("winstrate-family.legacy-substitute","Manual","Open Battle before your matchup and review Legacy Substitute.");
  ability("winstrate-family.family-business","Manual","Review Family Business in Battle after a loss.");
  ability("fairy-tale-girl.silencing-aura","Choice","Check Team Builder immediately after a qualifying buff resolves.");
  ability("fairy-tale-girl.fairy-tale-transformation","Choice","Select your permanent grant in Team Builder when Silence lands.");
  const destinations = {
    training:"Open Live Referee → Class Abilities and select Training.",
    team:"Open Player → Abilities and review the choice in Team Builder.",
    party:"Open Player → Abilities and review the battle choice before play continues.",
    routes:"Open Routes during Actions and select this option on an eligible Route.",
    spark:"Open the free encounter from Player → Abilities.",
    sale:"Open the sale order in Shops and select eligible products.",
    shop:"Review the reward in Shops at Gym End."
  };
  function classGuide(row) {
    const match = classes.get(row.key.slice(6));
    if (match) return match;
    if (row.page) return {mode:"Manual",how:destinations[row.page]};
    if (row.reviewRoute) return {mode:"Choice",how:"Review the encounter result before continuing on the Route."};
    if (row.battleReview) return {mode:"Manual",how:"Open Player → Abilities and review the choice in Battle."};
    if (row.form) return {mode:"Manual",how:"Open Player → Abilities and select Review during your turn."};
    if (row.selector || row.open || row.focus) return {mode:"Manual",how:"Open Live Referee and choose " + row.name + " when available."};
    return {mode:"Automatic",how:({
      acquisition:"Granted when you obtain the Class.", gymStart:"Applies as the Gym opens.",
      teamLock:"Lock your party to trigger the check.", battle:"Checked when battle results settle.",
      shopping:"Applied to qualifying purchases in Shops.", response:"Protection applies before the effect resolves.",
      teamPreview:"Checked after final party changes."
    })[row.timing]};
  }

  const perk = (ids,timing,mode,how) => register(perks,ids,mode,how,timing.split(" "));
  const controls = (ids,timing,how) => {
    perk(ids,timing,"Manual","Live Referee → Perks · " + how);
    for (const id of ids.split(" ")) perks.get(id).perkControls=true;
  };
  const referee = (ids,timing,how) => perk(ids,timing,"Manual","Live Referee → Perks · " + how);
  const auto = (ids,timing,how) => perk(ids,timing,"Automatic",how);
  const choose = (ids,timing,how) => perk(ids,timing,"Choice",how);
  choose("market-watcher","shopping","Choose a qualifying purchase at Shop close.");
  choose("trade-school","trigger","Accept the training offer after a voluntary trade.");
  choose("family-reunion","action","Retrieve your matching Legacy Pokémon at the duplicate prompt.");
  choose("perk-broker","trigger","Select a choice to reroll before accepting a normal Perk offer.");
  perk("lobbyist","banList","Manual","Use the extra selection on Ban List during standard bans.");
  choose("scout-network","action","Visit Ranger Base and choose Battle Report.");
  choose("reserve-captain","rivalBattles","Choose a registered Reserve swap before a matchup.");
  auto("ace-slot sixth-man","teamBuild","Place a Pokémon in the specified party slot.");
  perk("rules-lawyer adaptable field-specialist showboat wildcard tera-specialist mega-specialist z-move-specialist fresh-blood limit-removal gimmick-guy limit-testing","teamBuild","Manual","Select the eligible slot or Pokémon in Team Builder before locking.");
  perk("move-maniac competitive-battler","teamBuild","Access","Select the unlocked option on the set in Team Builder.");
  choose("career-counselor","acquisition","Pick from the two Classes shown for a random Class result.");
  choose("franchise-owner vip-card road-scholar master-class call-of-the-goated","perkGain","Choose when claiming the Perk. Finish any missing setup in Live Referee → Perks.");
  choose("equipment-manager flex-slot","teamBuild rivalBattles","Prepare both options in Team Builder. Select one before each matchup.");
  auto("rental-scout","gymStart action","Check your private rental option at Ranger Base.");
  choose("full-service","action","Visit the Pokémon Center and select an eligible treatment.");
  choose("grave-picker","action","Start a Graveyard Rite and select one revealed effect.");
  auto("undertaker","action","Destroy eligible assets at the Graveyard.");
  choose("training-account","action","Apply Training Credit to an offer at Battle Frontier.");
  auto("clearance-hunter","action","Open Clearance at the Department Store.");
  choose("quest-log","action","Visit the Bulletin Board and select your Quests.");
  auto("house-player","action","Enter Game Corner to receive the credit.");
  auto("grotto-regular","action","Buy an extra encounter on a Route.");
  auto("extra-action tunnel-vision","action","Spend Actions normally. The allowance updates automatically.");
  choose("threat-assessment bench-boss","teamPreview","Follow the Team Preview prompt before play continues.");
  choose("counter-team","teamBuild teamPreview","Choose Counter Team during Team Building, then submit at Preview.");
  choose("minor-inconvenience","teamBuild","Choose a rival at the Team Building reveal prompt.");
  choose("imposter meta-maker dark-sage tax-collector","gymStart","Make your selection in the Gym opening prompt.");
  referee("sneak-peek toxic-haze","teamPreview","Choose the Curse and review its targets before Preview ends.");
  controls("small-sponsor beatdown","rivalBattles","Select your matchup before it starts.");
  referee("voodoo","sabotage","Select a Curse you have not chosen this Series.");
  controls("bench-warmer power-limiter badge-bandit anti-carry","battle","Review eligible targets after the last battle.");
  controls("shadow-realm team-rocket champion-s-tribute","battle","Choose your winner reward at Gym payout.");
  choose("champion-s-path","victoryRoad","Spin the Victory Road wheel and compare both results.");
  auto("sticky-hold herbalist max-guard old-reliable","response","Protection is checked when an effect reaches you or your team.");
  auto("close-game hype-sponsor heist type-sponsor specialist-bonus badge-master underdog-story punching-up battle-pass pokerus income-perk comeback-kid interest budget-build matching-outfits homegrown fan-favorite fresh-rotation stubborn fair-play-bonus last-place-luck iron-wall cursed-blessing","battle","Record your battle results. Rewards are checked at settlement.");
  choose("deja-vu","action victoryRoad","Take the free duplicate reroll and choose a replacement.");
  auto("route-cartographer","action","Resolve the free encounter on a paid Route visit.");
  choose("encounter-pro","action","Choose the bonus encounter on an eligible Route Action.");
  perk("magician dark-magician quick-guard derek-magician","response","Response","Respond in Live Referee before the effect takes hold.");
  perk("iron-barbs downgrade emergency-exit","response","Response","Answer the follow-up prompt after the effect lands.");
  perk("backup-save vulture","response","Response","Answer the release prompt before the Pokémon leaves play.");
  const control = "preGym action teamBuild shopping";
  referee("coaching cool-move cool-ability",control,"Choose a recipient, then select a legal grant.");
  choose("beast-in-a-dream","action victoryRoad","Declare a Move or Ability before rolling the encounter.");
  referee("roid-rage substitute-doll",control,"Select one of your eligible Pokémon and confirm.");
  choose("black-market shop-regular","action shopping","Select the discount on an eligible unit before checkout.");
  controls("grudge-match spotlight-battle","teamBuild","Select a scheduled rival during Team Building.");
  auto("reinforcements elite-sponsor foresight arena-trap mr-beast dreamer blockade invisibility-cloak family-business","gymStart","Granted at Gym opening if eligible.");
  choose("reroll","trigger","Select Free Reroll while a result is still pending.");
  auto("weak-spot","teamPreview","Check opposing sets at Team Preview.");
  choose("final-gambit pit-stop","rivalBattles","Use the pre-battle choice before the matchup begins.");
  auto("overextension insurance-fraud","trigger","Checked as opposing effects resolve.");
  choose("bill","trigger","Choose a free transfer when making an eligible Legacy Transfer.");
  referee("the-greater-reset",control,"Confirm the reset for all opposing Active Rosters.");
  controls("low-tier-menace","battlePhase","Choose a registered Pokémon during Battle Phase.");
  choose("lucky-break","trigger","Request a reroll before accepting a random result.");
  referee("the-move-deleter","teamBuild","Select the Move to prohibit before Team Building ends.");
  auto("secret-badge","perkGain","Counts toward Badge access while owned.");
  controls("forced-retirement","action","Choose a rival, then nominate their eligible Pokémon.");
  controls("the-great-reset",control,"Choose the Pokémon whose upgrades you want to clear.");
  referee("promotion",control,"Select your new Class and confirm the change.");
  auto("middleman","trigger","Checked when two other Trainers complete a transaction.");
  controls("birthright","action","Select a donor and recipient before confirming the release.");
  choose("broke-boy-bonus","shopping","Choose your reward when Shops open.");
  controls("stabmons bluntmons","action shopping","Activate before the Battle Phase you want to affect.");
  referee("terminator token-freeze",control,"Choose a Trainer, then select the exact inventory copy.");
  choose("old-friends","trigger","Choose Random Retrieval in Legacy Access and spend a ticket.");
  perk("instant-fusion","teamBuild","Manual","Choose the Host and Donor during Team Submission.");
  choose("graveyard-pass dragon-pass ranger-pass grotto-pass team-medic","action","Select the visit pass at the destination before spending an Action.");
  choose("breeder-pass r-d-trial","action","Use the legacy pass when entering Battle Frontier.");
  choose("the-sell-mechanic","shopping","Open the sale order in Shops and add products to sell.");
  controls("a-bigger-blacker-market-unban","teamBuild endGym","Select banned species, then choose one permanent Unban at Gym End.");
  // Older offers use title-case copy or refer to former destinations.
  const effects = {
    "vip-card":"Pick one location permanently. Spend an Action there to upgrade that visit. Benefits include $5,000 training credit at Battle Frontier, $4,000 restoration credit at Pokémon Center, five Clearance offers at Department Store, boosted sacrifice values at Graveyard or discounted services at Ranger Base. Free visits do not trigger this Perk.",
    "foresight":"At Gym start, gain a Foresight Curse if you have fewer than three. Use it to pick five Pokémon and privately inspect the submitted sets of those brought to battle.",
    "arena-trap":"At Gym start, gain an Arena Trap Token if you have fewer than three. Before Team Lock, it can force a rival to bring a Pokémon you pick. That Pokémon cannot be Cursed.",
    "invisibility-cloak":"At Gym start, gain a Smokescreen Token if you have fewer than three. Use it when you or one of your Pokémon are the only target. A random Trainer may take the effect instead.",
    "overextension":"Count effects other Trainers aim directly at you or your Pokémon, even helpful ones or ones you block. After the third each Gym, gain one Immunity Token. Use it to cancel a pending effect.",
    "reserve-captain":"If you registered a seventh Pokémon as your Reserve, you can swap it into your team twice this Gym instead of once. Make each swap before a different Rival Battle.",
    "extra-action":"Gain one additional Action each Gym. Normally that gives you four. All bonuses together can bring you to five.",
    "training-account":"Get $3,500 of credit instead of the usual $2,500 each time you visit Battle Frontier. You can split it among training offers on that visit.",
    "market-watcher":"When Shops close, choose one ordinary Item, TM or Token another Trainer bought this Shopping Phase. Buy your own copy for $500 below the listed price. The other Trainer keeps theirs. Normal limits still apply.",
    "dragon-pass":"Enter Battle Frontier without spending an Action. Choose one Pokémon to need one fewer Badge this Gym, then review the training offers. Training fees still apply.",
    "grotto-pass":"Enter a Route without spending an Action. Take the usual encounter. You still pay for any extras you choose.",

    "team-rocket":"After winning a Gym, try to take one Pokémon from a rival’s Active Roster permanently. You spend no Steal Token. Rivals can respond before it joins you.",
    "max-guard":"While you own this Perk, nobody can steal, destroy or copy your money, Tokens, Items or TMs. You also block Snatch, Taunt, Payday and Embargo.",
    "quick-guard":"Once per Gym, cancel a preventable negative effect targeting you or your Pokémon before it resolves. This works like Immunity and costs no Token.",
    "derek-magician":"Once per Gym, delay a Token that targets only other Trainers or their Pokémon. It returns in the same phase next Gym with its original targets checked again. You spend no Teleport Token.",
    "power-limiter":"After battle, pick a species that competed above this Gym’s usual tier cap. For two Gyms, no Trainer may bring that species unless they have a way around Restrict.",
    "limit-testing":"Once per Gym, use a slot from 1 to 6 for one of your Pokémon above the tier cap without paying its Badge cost. That slot must stay empty for one future Gym per tier over the cap. Two tiers over means losing that slot for the next two Gyms.",
    "the-great-reset":"Spend one use to permanently clear one Pokémon’s removable upgrades, including bonus Levels, Badge reductions and added moves or Abilities. Temporary suppression by Haze does not protect them.",
    "the-greater-reset":"Permanently clear removable upgrades from every Pokémon on every rival’s Active Roster, even under Haze. This includes bonus Levels, Badge reductions and added moves or Abilities. Your roster is safe.",
    "toxic-haze":"Spend this Perk during Team Preview. Pick up to six revealed Pokémon of different species. Suppress upgrades on every copy of those species for two Gyms, including your own. Badge reductions still work.",
    "anti-carry":"After battle, count this Gym’s KOs by all opposing Pokémon. Pick a leader with at least one KO and permanently clear its removable upgrades. If several tie, choose one of them with upgrades to remove.",
    "old-friends":"Spend one Legacy Ticket on Random Retrieval. Choose one Pokémon from up to five Battle Box options instead of the usual three. It joins your Active Roster.",
    "bill":"Once per Gym, swap one inactive Legacy Pokémon into your Battle Box for free. The outgoing Pokémon moves into inactive Legacy. This saves one Ticket and does not put either Pokémon on your Active Roster.",
    "reinforcements":"Each Gym, you may submit seven Pokémon for free. Pick six before your first Rival Battle. Once before a matchup, swap the seventh into your team. The Pokémon it replaces becomes your Reserve.",
    "cool-move":"Choose a Pokémon and permanently teach it one move from the options shown. You can teach a move outside its usual movepool if the training rules allow it.",
    "cool-ability":"Choose one Pokémon and permanently add one Ability from the approved list. It can use that Ability even if its species would not normally have it.",
    "coaching":"Twice per Gym, choose a Pokémon you own and permanently teach it a move from the options shown, even outside its usual movepool.",
    "beast-in-a-dream":"Once per Gym before rolling a Route encounter, pick a move or an Ability for the Pokémon you catch. Spend no Ball. If your final catch cannot take your Apex choice, pay $1,000 to save the use or give up the use. Either way you keep the catch without that upgrade.",
    "instant-fusion":"During Team Submission, permanently consume one Pokémon so another can use its allowed moves and Abilities alongside its own. Bring the survivor and reveal both identities at Preview, even under Hidden Information. At Gym end you permanently lose the survivor too, even if you swapped it out.",
    "tera-specialist":"Each Gym, choose one team member and give it access to one allowed Tera Type you do not own. Its own natural types are already free.",
    "franchise-owner":"When you gain this Perk, choose a standard Action location. Earn $500 for each Action a rival spends there. Free visits do not pay. Choosing Routes covers numbered Routes, excluding Legacy Access.",
    "tunnel-vision":"Once per Gym, spend three Actions at the same location to earn one more Action there. If you have already received five Actions this Gym, you cannot earn another.",
    "magician":"Once per Gym before a targeted effect resolves, change one Trainer target to a different legal Trainer or one Pokémon target to a different legal Pokémon. Effects that hit everyone cannot be redirected.",

    "threat-assessment":"Once per Gym at Team Preview, pick one revealed opposing Pokémon, including a Reserve. Everyone can inspect its full submitted set and any alternate sets through Gym end. The opponent’s choice for each battle stays private. Hidden Information skips this opportunity.",
    "master-class":"Choose one eligible ability from any Class, even one nobody is playing. Keep your own Class and use the ability while you own this Perk. Its usual timing, costs and limits apply. You get no Class starting rewards or extra uses of an ability you already have.",
    "imposter":"At Gym start, you may permanently change your primary Class for free. Roll from unoccupied Classes other than your own. If you gain this Perk mid-Gym, wait until next Gym.",
    "shadow-realm":"After a Gym win, you may Ban one species, Unban a different species, or do both in that order. Spend no Tokens. The species you Unban cannot be Banned again for six Gyms.",
    "champion-s-path":"On each normal Victory Road spin, privately compare two complete results and keep one Gate with its reward. Both results can match. You cannot mix them or double any bonus spins.",
    "minor-inconvenience":"Once per Gym before locking your team, choose one rival. They must show one Pokémon they will bring before Team Building ends, even if their team is already locked.",
    "sticky-hold":"Other Trainers cannot Steal from you.",
    heist:"After each Battle Payout, automatically steal up to $500 from each rival. Theft protections apply separately. A rival with $200 can lose only $200. You receive only what you steal.",
    "bench-boss":"Once per Gym after Preview and Format swaps, before the first Rival Battle, replace one submitted Pokémon with one from your Active Roster outside the party. Keep required team members, respect Badge limits and leave the other sets unchanged.",
    "black-market":"Once per Gym, take 50% off one Item, TM or Token in Shops, the Department Store or Market Watcher. Discounts cannot stack on that copy. You spend the use only if checkout succeeds with this discount. Services, rentals, Legacy Tickets, Perks and private trades are excluded.",
    "reroll":"Three times per Gym, replace a pending result wherever a Reroll Token is allowed. Spend no Token. You give up the original result if the reroll succeeds. A blocked attempt still costs a use.",
    "call-of-the-goated":"Add any obtainable Pokémon to your Active Roster regardless of tier. Normal battle restrictions still apply. You cannot trade it away, release it, put it in Legacy or use it as a donor. If a rival’s negative effect gets through its defenses, permanently lose both the Pokémon and this Perk. Losing the Perk also removes the Pokémon.",
    "champion-s-tribute":"After winning a Gym, choose a Pokémon a rival brought and still has on their Active Roster. Pick a move from its permanent movepool that you can legally teach to one of your Active Roster Pokémon. Attempt to release the rival’s Pokémon. Yours permanently learns the move only if the release succeeds.",
    "move-maniac":"Your Pokémon have access to their full movepools.",
    "mr-beast":"At Gym start, gain one Beast Ball if you have fewer than three. Use it before a random Route roll to teach a move to the Pokémon you catch.",
    "dreamer":"At Gym start, gain one Dream Ball if you have fewer than three. Use it before a random Route roll to give your catch an Ability.",
    "blockade":"At Gym start, gain one Embargo Token if you have fewer than three. It stops a Trainer from using Tokens or trading voluntarily until Gym end.",
    interest:"Earn $2,000 if you spent no money this Gym.",
    "counter-team":"Spend one of two uses before Team Lock to submit your team privately after seeing Team Preview. Your team skips Sabotage. Rivals with Sneak Peek act before you submit.",
    "homegrown":"Bring at least three Pokémon you also brought last Gym. Each returning Pokémon gains 1 Level. A Pokémon loses its accumulated Homegrown Levels if it misses the next Gym.",
    "dark-sage":"At Gym start, call one coin flip per rival before seeing any results. Each miss costs $1,000, even into debt. For each correct call, destroy one Item or TM from that rival. Its level must equal your total correct calls. For example, two correct calls let you destroy a Level 2 Item or TM from each of those two rivals. Skip rivals with no match.",
    "secret-badge":"Gain one Badge until you lose this Perk.",
    "family-business":"At Gym start, gain one Legacy Ticket if you have fewer than two. Use Tickets in Legacy Access to retrieve Pokémon or change your Battle Box.",
    promotion:"Immediately change to the Trainer Class you choose.",
    middleman:"Once per Gym, earn $1,000 when two other Trainers make a transaction.",
    birthright:"Once during Actions, choose two Pokémon on your Active Roster. Release one to replace the other’s Move and Ability access with the released Pokémon’s, overwriting any previous Inheritance. This costs no Action or cash. If blocked, you keep both Pokémon unchanged but still spend the Perk.",
    "roid-rage":"Give one of your Pokémon +3 Levels, +252 EV capacity and immunity to Restrict for two Gyms. Use this immediately or save it. After use, wait two Gyms, even across Series. A Gym 2 use is ready again in Gym 4. Repeating the effect extends its duration without increasing the bonuses.",
    "stabmons":"For the next Battle Phase, Pokémon in slots 1 and 2 may use moves matching their own types even if they normally cannot learn them.",
    "bluntmons":"For the next Battle Phase, rivals cannot give Pokémon in slots 1 and 2 moves that match those Pokémon’s own types.",
    "graveyard-pass":"Enter the Graveyard without spending an Action. You must still sacrifice Pokémon to earn Rites. You cannot recover them.",
    "ranger-pass":"Enter Ranger Base without spending an Action. Permits, Reserve Registration and rentals still cost money.",
    "team-medic":"Visit the Pokémon Center without spending an Action. Your first Curse or Restrict removal is free. Paid treatments still cost money.",
    "breeder-pass":"Visit Battle Frontier without spending an Action.",
    "r-d-trial":"Visit Battle Frontier without spending an Action.",
    rnjesus:"Legacy rule requiring a majority vote on a pivotal missed move or critical KO in a loss. The award was $2,500 once per Gym.",
    "legal-team":"Earn $1,000 for bringing no buffed Pokémon.",
    "super-soldier":"Steal a rival’s active Pokémon and fuse its Moves and Abilities into one of yours.",
    "class-training":"Use one of your Class abilities one extra time.",
    "a-bigger-blacker-market":"Release up to three Pokémon. Pay $3,000 per release to Unban one species each.",
    "wheel-shark":"Once per Gym, earn $1,000 when a Trainer uses a Game Corner Ticket.",
    "safari-guide":"Gain one Safari GC Ticket at Gym opening if you have fewer than three.",
    "token-minimalist":"Earn $1,500 at Gym End for using no Tokens.",
    "storage-upgrade":"Release one additional Legacy Pokémon on a PC visit.",
    "magical-cups":"Redistribute Victory Road wheel results among Trainers after rolling.",
    "pc-pass":"Visit the PC without spending an Action."
  };
  function perkGuide(def) {
    const guide = perks.get(def.id) || {mode:"Legacy",how:"Reference only. Excluded from new offers.",timing:[]};
    return {...guide,rule:effects[def.id] || def.description};
  }
  function line(guide) {
    return '<span class="ability-instruction"><img loading="lazy" width="32" height="32" alt="" src="assets/status-emblems/'+
      modes[guide.mode]+'.png"><span><b>'+guide.mode+'</b> '+escapeHtml(guide.how)+'</span></span>';
  }
  function offer(choice) {
    const guide = perkGuide({id:choice.perkId,description:choice.description});
    return line(guide)+'<small>'+escapeHtml(guide.rule)+'</small>';
  }
  function shuffle(row) {
    // Saved loadouts expose public names and descriptions, without assignment IDs.
    const def = PERK_DEFINITIONS.find(d=>d.name===row.name && d.tier===row.tier && d.description===row.description);
    const guide = def && perkGuide(def);
    return (guide ? line(guide) : "")+'<span class="perk-shuffle-description">'+escapeHtml(guide?.rule || row.description || "")+'</span>';
  }
  function owned(player) {
    const runtime = window.SagaPerkRuntime;
    const ids = new Set();
    for (const entry of [...(player.perks || []),...(state.perkSystem?.assignments || []).filter(a=>a.playerId===player.id)]) {
      ids.add(runtime.identityKey(typeof entry==="string" ? entry : entry?.perkId || entry?.perkName || entry?.name));
    }
    if (!ids.size) return [];
    return PERK_DEFINITIONS.filter(d=>ids.has(runtime.identityKey(d.id)) && runtime.sources(state,player.id,d.id).length)
      .map(d=>{
        const guide = perkGuide(d);
        const blocked = !runtime.has(state,player.id,d.id);
        const grants = d.isConsumable && state.perkSystem?.assignments?.filter(a=>a.playerId===player.id && a.perkId===d.id && runtime.activeAssignment(state,a));
        const remaining = grants?.length && grants.every(a=>Number.isInteger(a.usesRemaining)) ?
          grants.reduce((total,a)=>total+a.usesRemaining,0) : null;
        return {remaining,key:"perk:"+d.id,name:d.name,guide,rule:guide.rule,timing:guide.timing,
          status:blocked?"blocked":remaining===0?"spent":guide.mode==="Automatic"?"passive":guide.mode==="Legacy"?"reference":"owned",
          reason:blocked?"Perks are currently suppressed.":"",
          tier:perkTierShortLabel(d.tier),legacy:d.offerBanned};
      });
  }
  // Reading order only. Never reorder the activation and response pickers.
  const systems = new Map();
  function system(owner, title, abilities) {
    const group = {title, order:systems.size};
    abilities.split(" ").forEach((id,index)=>systems.set("class:"+owner+"."+id,{group,index}));
  }
  system("sage","Blessings","blessing intercession divine-favor");
  system("sage","Sabotage and sacrifice","indulgence sanctuary martyrdom");
  system("protagonist","Fame","fame rising-star star-power save-the-day");
  system("protagonist","Shared benefits","shared-reward second-chance fan-favorite");
  system("protagonist","Supporting Cast and Plot Twist","supporting-cast plot-twist");
  system("veteran","Best Friend","best-friend war-stories");
  system("veteran","Legacy access","old-friends legacy-discount");
  system("rival","Infamy","infamy notorious bad-reputation dirty-tricks trash-talk later-loser");
  system("youngster","Your Partner","partner-pokemon partner-promise partner-bond");
  system("youngster","Battle rewards","beginners-grit role-model breakout-performance");
  system("scientist","Fusion","fusion fusion-lab specimen-procurement field-research experimental-stability contingency-protocol");
  system("gambler","Bet Slip","bet-slip hedge hot-streak parlay full-house-jackpot");
  system("gambler","Rerolls","casino-regular house-odds");
  system("guitarist","Screech","screech improved-screech win-recharge");
  system("guitarist","Sound moves","sound-tm encore-training sound-ko-silence");
  system("hiker","Trail Counters","trail-experience field-work rock-slide trailside-trading");
  system("snowboarder-skier","Frost Counters and stances","frost-counters cold-front powder-trail stance-swap cold-tax downhill-target permafrost");
  system("professor","Starter research","starter-research starter-trial graduate-research");
  system("parasol-lady","Castform","forecast-partner castform-forecast");
  system("parasol-lady","Weather training","weather-institute weather-ball-coverage forecast-pairing forecast-transfer");
  system("actor","Roles and performances","casting-call role quick-change steal-the-spotlight");
  system("juggler","Juggling","juggle catch-juggle roster-juggle keep-one-in-the-air prop-juggle hot-potato street-performance");
  system("firebreather","Flame Orb Curses","flame-act smoke-signal feed-the-flame");
  system("mechanic","Iron Ball Curses","iron-ball-supply scrap-metal overload-loop");
  system("fairy-tale-girl","Silence","vow-of-silence silencing-aura curtain-call fairy-tale-transformation");
  system("hex-maniac","Curses and marks","double-grave ability-hex hexproof-breaker cursed-mark");
  system("sailor","Voyages and Plates","life-on-the-seas smuggled-technique treasure-island");
  system("rich-kid","Rentals","rental-stable secret-rental");
  system("ruin-maniac","Shards","excavation field-research workshop shard-fusion");
  system("winstrate-family","Battle Box","family-archive family-visit legacy-substitute family-memory");
  system("breeder","Day Care","daycare-pairing selective-breeding");
  system("ranger","Seasonal changes","seasonal natural-adaptation");
  system("engineer","Paralysis","thunder-wave paralysis-bounty fully-paralyzed");
  system("aroma-lady","Berries","berry-access berry-market berry-harvest shared-garden bitter-fragrance");
  system("fisherman","Water and Ice encounters","chosen-catch catch-and-release school-of-fish");
  system("fisherman","Releasing Pokémon","drag-under cold-storage");
  system("blackbelt","Training","priority-training limit-break-training unshaken");
  system("rocket-grunt","Theft","stick-up team-rocket-supply");
  system("birdkeeper","Flying Pokémon","fly flock-bonus shared-movepool");
  system("painter","Sketch","class-smeargle sketch-access sketch-training");
  system("bug-catcher","Webs","web-spinner spider-web web-harvest");
  system("ninja","Poison and status rewards","toxic venom-seal hazard-pay toxic-cultivation");

  function renderSystems(rows,renderRow) {
    const groups = new Map(), other = [];
    for (const row of rows) {
      const link = systems.get(row.key);
      if (!link) { other.push(row); continue; }
      if (!groups.has(link.group)) groups.set(link.group,[]);
      groups.get(link.group)[link.index] = row;
    }
    const cards = list=>list.map(renderRow).join("");
    if (!groups.size) return cards(other);
    const heading = title=>'<div class="ability-system"><strong>'+escapeHtml(title)+'</strong>'+
      (title==="Blessings" ? '<span>Permanent totals for each Pokémon</span><ol><li><b>1 Blessing</b> +1 Level</li><li><b>2 Blessings</b> +2 Levels and an Egg Move</li><li><b>3 Blessings</b> +3 Levels, the Egg Move and an Ability</li></ol>' : '')+'</div>';
    return [...groups.keys()].sort((a,b)=>a.order-b.order).map(group=>
      heading(group.title)+cards(groups.get(group))).join("")+
      (other.length ? heading("Other abilities")+cards(other) : "");
  }

  // Public handbook text. Never query inventory, pending prompts or destination grants here.
  const tokenRules = [
    ["class-change","Class Change","Control","Spin the Class wheel for yourself. You take the new Class and resolve its starting choices."],
    ["rebrand","Rebrand","Control","Choose a rival. You control their Class wheel and any allowed rerolls. They take the result and resolve its starting choices."],
    ["cold-wave","Cold Wave","Control","Pick a Trainer and switch off either their Class abilities or their Perks until Gym end. They keep what they own and rewards already earned."],
    ["embargo","Embargo","Control","Until Gym end, one Trainer cannot use Tokens or make voluntary trades. They still owe forced payments and transfers."],
    ["taunt","Taunt","Control","Choose a rival and a Token they can use during Control. They must use it after Taunt resolves, but they make all the choices. You cannot force a response Token."],
    ["infestation","Infestation","Control","Hide a hazard in a rival’s Route pools until they hit it. They lose that encounter. Roll to steal $3,000 (even into debt), an Item or a Token. An empty category pays nothing."],
    ["restrict-token","Restrict","Control","Stop every Trainer from bringing the chosen species to battle for two Gyms. Unban cannot lift this restriction."],
    ["arena-trap","Arena Trap","Control","Before Team Lock, force a rival to bring one legal Active Roster Pokémon this Gym. It stays locked and cannot be Cursed. Opponents can force only one team slot per Trainer."],
    ["clear-smog","Clear Smog","Control","Permanently strip one Pokémon of removable upgrades, including bonus Levels, Badge reductions and added moves or Abilities. This also clears upgrades temporarily hidden by Haze."],
    ["surging-strikes","Surging Strikes","Control","Pick two different Active Roster Pokémon brought to the last Battle Phase. Replace each with an unevolved Pokémon one tier below its current species. Stop at LC. Follow each rolled path this Series. Both keep their development. A fully evolved or single-stage target cannot evolve above its old tier this Series."],
    ["wicked-blow","Wicked Blow","Control","Pick one Active Roster Pokémon brought to the last Battle Phase. Replace it with an unevolved Pokémon two tiers below its current species. Stop at LC. Follow the rolled path this Series. It keeps its development. A fully evolved or single-stage target cannot evolve above its old tier this Series."],
    ["extra-ban-token","Extra Ban","Control","Ban a species for everyone until someone removes the Ban."],
    ["unban-token","Unban","Control","Remove one species Ban and prevent another Ban on it for six Gyms. Restrict still applies."],
    ["incinerate","Incinerate","Control","Destroy one Item or TM you choose from each rival. Master Ball Items are protected."],
    ["steal-token","Steal","Control","Permanently take one Pokémon from a rival’s Active Roster. The same Pokémon joins you with its development intact."],
    ["ditto-token","Ditto","Control","Turn Ditto into another available Token. The new Token stays in your inventory until you use it. Game Corner tickets are excluded."],
    ["move-deleter","Move Deleter","Control","Choose a move. Nobody may use it for the rest of this Gym. Anyone who submitted it can repair the affected set."],
    ["rare-candy","Rare Candy","Candy","Give one Pokémon one extra Level."],
    ["common-candy","Common Candy","Candy","Lower one Pokémon’s Level by one."],
    ["rage-candy-bar","Rage Candy Bar","Candy","For two Gyms, one of your Pokémon gains 3 Levels, 252 extra EV capacity and immunity to Restrict. Using it again extends the duration without doubling the bonuses."],
    ["payday","Payday","Protection","Until Gym end, a rival must pay you $1,000 per active Payday to use a negative effect against you. Rivals with Safeguard pay nothing."],
    ["safeguard","Safeguard","Protection","Until Gym end, protect your cash, Tokens, Items and TMs against theft, destruction and copying. Also block Snatch, Taunt, Payday and Embargo against you."],
    ["substitute","Substitute","Protection","Give one of your Pokémon a shield that stays until it blocks a qualifying effect. If that Pokémon is chosen for a Ban, cancel the entire Ban and protect the species for that phase. Purge still works."],
    ["follow-me","Snatch","Control","Redirect a new Pokémon upgrade meant for another Trainer before it lands. If several players use Snatch, only the last successful Snatch determines who gets it. Existing upgrades stay put."],
    ["immunity","Immunity","Protection","Cancel a pending effect before it resolves. If it targets a whole species, cancel it for everyone. Effects that forbid prevention, such as Purge, still happen."],
    ["teleport","Teleport","Protection","Delay the pending effect until the same phase next Gym. Its original targets are checked again then."],
    ["smokescreen","Smokescreen","Protection","When an effect targets only you or one of your Pokémon, roll a random Trainer to redirect it. Keep the original target if the roll picks you or there is no legal replacement."],
    ["counterspell","Counterspell","Protection","Recover your Token after it is negated. Wait one Gym before using it again. The canceled effect stays canceled."],
    ["seven-tools","Brick Break","Protection","Cancel a pending Protection response and get a copy of that Token. Use the copy this Gym or lose it."],
    ["parting-shot","Parting Shot","Protection","During Team Preview, swap one locked team member for an eligible Pokémon from your Active Roster. Reveal the newcomer and confirm the revised team."],
    ["revenge","Revenge","Protection","After battle, choose a rival who Cursed a Pokémon you brought this Gym. Release two Pokémon they brought and destroy their held Items."],
    ["toxic-curse","Toxic Orb","Curses","For two Gyms, every affected copy of the chosen species must hold a Toxic Orb."],
    ["iron-ball-curse","Iron Ball","Curses","For two Gyms, every affected copy of the chosen species must hold an Iron Ball."],
    ["flame-curse","Flame Orb","Curses","For two Gyms, every affected copy of the chosen species must hold a Flame Orb."],
    ["silencing-curse","Silencing","Curses","For two Gyms, each Pokémon of the chosen species can bring only two moves."],
    ["imprison-curse","Imprison","Curses","For two Gyms, the chosen species must use a neutral Nature and no EVs or IVs. Saved training is preserved."],
    ["haze-curse","Haze","Curses","Choose up to two species. Suppress their buffs for two Gyms. Badge reductions still work. Unlike Clear Smog, Haze leaves permanent upgrades intact."],
    ["inverse-candy","Inverse Candy","Candy","Reverse Level bonuses and penalties on a species for two Gyms. A +3 bonus becomes −3. The base Level stays the same. New changes also reverse until the Curse ends."],
    ["foresight-curse","Foresight","Curses","Choose five individual Pokémon across any Trainers. Privately see the complete submitted set of each one brought to battle."],
    ["knock-off-curse","Knock Off","Curses","Choose one Pokémon and guess its held Item or a move taught by TM. A correct guess removes the matching resource. A miss still spends the Token. Master Ball Items are protected."],
    ["devolve-token","Devolve","Curses","Send the target back one evolution stage for one Gym. Its Trainer can adjust the set to fit that form."],
    ["purge-curse","Purge","Curses","After Rival Battles, permanently release every Pokémon brought to battle, including yours. Nobody can respond or recover them. Veteran’s Best Friend survives. Substitute does not help."],
    ["extra-encounter-token","Extra Encounter","Encounters","Take another encounter on a legal Route without spending another Action."],
    ["reroll-token","Reroll","Encounters","Replace a pending random result, such as an encounter, Class roll or Victory Road spin. You give up the first result. Game Corner normally excludes outside rerolls."],
    ["repel-token","Repel","Encounters","Choose a Battle Tier. Temporarily exclude five random residents of that tier on this Route. This does not reveal or permanently remove them."],
    ["quick-ball-token","Quick Ball","Encounters","Release one of your Route encounters from this Action Phase to steal a rival’s encounter from the same phase. You still lose yours if they block the theft."],
    ["honey-token","Honey","Encounters","Copy a rival’s Route encounter from this Action Phase. Your copy starts at its base stage without extra development and follows the encounter’s evolution path this Series. The rival keeps theirs."],
    ["beast-ball-token","Beast Ball","Encounters","Before a random Route roll, name a move to teach your catch permanently. It must be legal for the final Pokémon. If Apex rules block it, you can pay $1,000 to recover the Ball when accepting the encounter."],
    ["dream-ball-token","Dream Ball","Encounters","Before a random Route roll, choose a permanent Ability for your catch. It must be legal for the final Pokémon. If Apex rules block it, you can pay $1,000 to recover the Ball when accepting the encounter."],
    ["master-ball-token","Master Ball","Encounters","Instead of rolling, spend your pending encounter to take an eligible resident you have already discovered on this Route."]
  ];
  const tokenById = new Map(tokenRules.map(([id,,,rule])=>[id,rule]));
  const destinationRules = [
    ["route-encounter","Routes","Choose a numbered Route and confirm to spend an Action. Roll for a Pokémon. A newly discovered permanent resident becomes public. Decide on rerolls or a duplicate before taking your catch. To customize it, choose Beast Ball or Dream Ball before rolling."],
    ["battle-frontier","Battle Frontier","Choose one Pokémon first. It needs one fewer Badge this Gym. Then reveal three training offers and put $2,500 of credit toward one. All Pokémon training this visit goes to your original choice. Day Care and Silph Co. can appear here."],
    ["pokemon-center","Pokémon Center","Remove one Curse or Restrict for free per visit. Pay for additional care or restore a recently released Pokémon. Graveyard sacrifices cannot be restored. Check the cost before confirming a treatment."],
    ["ranger-base","Ranger Base","Buy temporary battle permissions or rent a Pokémon. For $3,000, register a Reserve once per Gym. Submit seven Pokémon, choose six before your first battle and swap the seventh into your team once before a matchup."],
    ["department-store","Department Store","Sell one Item or TM for 75% of list price. Save 25% on ordinary purchases, up to $5,000 per visit. Separately, pick one of three final-sale Clearance offers at half price (save up to $3,000). Token Counter takes 25% off, up to $3,000 per Token."],
    ["bulletin-board","Bulletin Board","Visit once per Action Phase. Get three Quests and reroll one for free. Complete them for cash before Shopping ends this Gym. A purchase in Shops can still count toward a spending Quest."],
    ["graveyard","Graveyard","Permanently sacrifice Pokémon. Their combined Destroy Value lets you destroy Tokens and earns one Rite per $6,000. Each Rite offers three effects. Choose one. For example, $13,000 earns two Rites. You cannot recover sacrificed Pokémon."],
    ["game-corner","Game Corner","Start with $2,000 House Credit. Play each game once per visit, except Legendary Hunt, which is once per Gym. A complete loss adds $1,000 toward another unplayed game. Unused credit expires when you leave."],
    ["legacy","Legacy Access","Switch the Routes tile to Legacy for free. Enter to spend an Action. For one Legacy Ticket, pick from up to three random Battle Box Pokémon or swap an inactive Legacy Pokémon into the Box. For two Tickets, retrieve a specific Box member. Retrieved Pokémon join your Active Roster with their development."],
    ["black-market","Black Market Access","Collect one Unban Token. You may also pay $5,000 to remove a Ban immediately without using the Token. Only the Token protects against a new Ban for six Gyms. This visit closes access."],
    ["reassignment-office","Reassignment Office","Move at least one permanent upgrade between Pokémon you own. You cannot split, duplicate or move a bound upgrade. One Pokémon involved permanently needs one fewer Badge."],
    ["vending-machine","Vending Machine","Reveal three offers. Read the odds and costs, then pick one and discard the others. If none is possible, the machine draws three you can use."],
    ["sanctions-office","Sanctions Office","Restrict two species for free, or pay $2,000 to select one Pokémon per rival and Restrict those species. Restrict lasts two Gyms. For $4,000, Ban one species instead until someone removes the Ban."],
    ["repo-office","Repo Office","Pay 25% of list price to steal a rival’s Item, TM or Token. Tokens worth more than $10,000 are excluded. A stolen Token keeps its cooldown and previous uses."],
    ["swap-meet","Swap Meet","Pay $4,000 to permanently exchange one Pokémon from your Active Roster with one from a rival’s. Both keep their development and restrictions. If protection stops the swap, you still spend the fee and visit."],
    ["fusion-lab","Fusion Lab","Pay $5,000 and permanently consume one Pokémon. The other keeps its own moves and Abilities and gains the donor’s allowed options. Levels and stats do not transfer. Neither Pokémon can fuse again."],
    ["estate-office","Estate Office","Pay $2,000 and release a donor. Another Pokémon replaces its Move and Ability options with the donor’s, including added options. It keeps its own identity and other development. Haze suspends the inheritance. Clear Smog erases it."],
    ["dragons-den","Dragon’s Den","The Den picks one of your Pokémon at random. Compare three Deals and choose one for that Pokémon. Check the price and whether you must release a donor before you commit."]
  ];
  function tokenPage([id,name,group,rule]) {
    const responses = ["follow-me","immunity","teleport","smokescreen","counterspell","seven-tools"];
    let mode="Manual",how="Open Live Referee → Tokens during an open Control window.";
    if (responses.includes(id)) {
      mode="Response";
      how="Respond in Live Referee before the pending effect finishes.";
    } else if (id==="parting-shot") how="Open Live Referee during Team Preview.";
    else if (id==="revenge") how="Open Live Referee after the Battle Phase.";
    else if (id==="reroll-token") how="Choose Reroll before keeping a result.";
    else if (group==="Encounters") how="Open Route Effects during Actions.";
    else if (id==="purge-curse") how="Open Live Referee during Sabotage only.";
    else if (group==="Curses" || id==="inverse-candy") how="Use Live Referee during Control or Sabotage.";
    else if (id==="arena-trap") how="Declare in Live Referee before Team Lock.";
    const art=id==="seven-tools"?"brick-break":id==="move-deleter"?"move-deleter-curse":id;
    return {name,group,rule,mode,how,timing:[],image:"assets/tokens/"+art+(id==="infestation"?".webp":".png")};
  }
  function actionPage([id,name,rule]) {
    const temporary=window.SagaTemporaryActions.catalogue[id];
    const group=temporary?"Temporary destinations":id==="legacy"?"Legacy":"Standard destinations";
    const scene=temporary || id==="legacy" ? "" : "assets/action-phase/"+id+"-plate.webp";
    const stock=temporary ? "1 Action · Up to "+temporary.maxVisits+(temporary.maxVisits===1?" visit":" visits")+" in "+temporary.duration+(temporary.duration===1?" Gym":" Gyms") : "1 Action per visit";
    const how=temporary ? (temporary.unstable?"Requires access. It may close after your first visit (33%) or second (50%).":"Requires access. Check the expiry in Actions.") :
      id==="legacy"?"Use the cycle button on Routes.":"Open Actions and select "+name+".";
    return {name,rule,group,stock,how,timing:[],mode:"Manual",image:scene};
  }

  function open(pilots,timings,tab,firstClass) {
    if (document.querySelector("dialog.ability-guide")) return;
    const esc = escapeHtml;
    const entries = pilots.map(row=>({
      ...classGuide(row), key:row.key, name:row.name,rule:row.rule,timing:[row.timing].flat(),
      group:window.SagaClassCopyRegistry[row.key.slice(6)].className
    }));
    const library = perkDefinitions().map(d=>({
      ...perkGuide(d), name:d.name,group:perkTierShortLabel(d.tier),legacy:d.offerBanned,
      stock:d.isConsumable?perkAvailabilityLabel(d):""
    }));
    const chapters = {
      classes:{title:"Classes",label:"Class abilities",filter:"All Classes",rows:entries},
      perks:{title:"Perks",label:"Perks",filter:"All tiers",rows:library},
      tokens:{title:"Tokens",label:"Tokens",filter:"All families",rows:tokenRules.map(tokenPage)},
      actions:{title:"Actions",label:"destinations",filter:"All destinations",rows:destinationRules.map(actionPage)}
    };
    const dialog = document.createElement("dialog");
    dialog.className = "ability-guide";
    dialog.setAttribute("aria-labelledby","guide-title");
    dialog.innerHTML = `
      <header><div><p>Rival Saga</p><h2 id="guide-title">Player handbook</h2></div>
        <button type="button" data-close-guide aria-label="Close handbook">×</button>
      </header>
      <div class="guide-tools">
        <div role="group" aria-label="Browse">
          <button type="button" data-book="classes">Classes</button>
          <button type="button" data-book="perks">Perks</button>
          <button type="button" data-book="tokens">Tokens</button>
          <button type="button" data-book="actions">Actions</button>
        </div>
        <input type="search" aria-label="Search guide" placeholder="Search by name or effect">
        <select aria-label="Filter by Class or tier"></select>
      </div>
      <div class="guide-status"><output></output><span></span></div><div class="guide-results" tabindex="0" role="region" aria-label="Handbook results"></div>`;
    const query = dialog.querySelector("input"), filter = dialog.querySelector("select");
    const results = dialog.querySelector(".guide-results");
    const normalize = s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f’']/g,"");
    let book;
    function render() {
      const needle = normalize(query.value.trim());
      const {rows,label} = chapters[book];
      const groups = new Map();
      let count = 0;
      for (const row of rows) {
        if (filter.value && row.group!==filter.value) continue;
        const when = row.timing.map(t=>timings[t]).filter(Boolean);
        const meta = [...when,row.stock,row.legacy?"Excluded from new offers":""].filter(Boolean).join(" · ");
        if (needle && !normalize([row.name,row.group,row.mode,row.how,row.rule,systems.get(row.key)?.group.title,meta].join(" ")).includes(needle)) continue;
        if (!groups.has(row.group)) groups.set(row.group,[]);
        groups.get(row.group).push({key:row.key,html:'<article>'+
          (row.image?'<img class="guide-art" loading="lazy" alt="" src="'+esc(row.image)+'">':'')+'<h4>'+esc(row.name)+'</h4><small>'+esc(meta)+'</small>'+
          line(row)+'<p>'+esc(row.rule)+'</p></article>'});
        count++;
      }
      dialog.querySelector("output").textContent = count+" of "+rows.length+" "+label;
      results.innerHTML = Array.from(filter.options).filter(o=>groups.has(o.value)).map(o=>
        '<section><h3>'+esc(o.value)+'</h3>'+renderSystems(groups.get(o.value),row=>row.html)+'</section>').join("") ||
        '<p>No matches. <button type="button" data-clear-guide>Clear search and filters</button></p>';
      results.scrollTop = 0;
    }
    function select(next) {
      book = dialog.dataset.book = next;
      for (const button of dialog.querySelectorAll("button[data-book]")) button.setAttribute("aria-pressed",String(button.dataset.book===book));
      const chapter=chapters[book];
      const names=[...new Set(chapter.rows.map(r=>r.group))];
      if(book==="classes"){
        names.sort();
        if(names.includes(firstClass))names.unshift(...names.splice(names.indexOf(firstClass),1));
      }
      if(book==="perks")names.splice(0,names.length,"Crystal","Gold","Silver");
      filter.replaceChildren(new Option(chapter.filter,""),...names.map(n=>new Option(n,n)));
      filter.setAttribute("aria-label","Filter "+chapter.title);
      query.placeholder="Search "+chapter.title.toLowerCase()+" or effects";
      dialog.querySelector(".guide-status span").textContent=({
        actions:"Start with 3 Actions per Gym. Use them all. You can revisit most locations. Bonuses can raise your total to 5. Previews are free.",
        tokens:"Use Control Tokens during Gym preparation, Actions, Team Building or Shopping. Live Referee shows when you can act."
      })[book]||"";
      query.value="";
      render();
    }
    dialog.onclick = event=>{
      const target=event.target;
      if (target.hasAttribute("data-close-guide")) dialog.close();
      if (target.matches("button[data-book]")) select(target.dataset.book);
      if (target.hasAttribute("data-clear-guide")) { query.value=filter.value=""; render(); query.focus(); }
    };
    dialog.onclose = ()=>dialog.remove();
    query.oninput = filter.onchange = render;
    select(Object.hasOwn(chapters,tab)?tab:"classes");
    document.body.append(dialog);
    dialog.showModal();
  }
  return {tokenRule:id=>tokenById.get(id),renderSystems,classGuide,perkGuide,line,offer,shuffle,owned,open};
})();
