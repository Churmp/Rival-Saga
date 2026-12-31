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
  ability("actor.quick-change","Choice","Review the eligible performances in Live Referee when offered.");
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
  ability("gambler.house-odds","Choice","Use the reroll option in Live Referee while the result is pending.");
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
  perk("magician dark-magician quick-guard derek-magician","response","Response","Select this response in Live Referee before the effect resolves.");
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
  controls("the-great-reset",control,"Select a Smog Stockpile target and declare.");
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
    "threat-assessment":"Once per Gym at Team Preview, pick one revealed opposing Pokémon, including a Reserve. Everyone can inspect its full submitted set and any alternate sets through Gym end. The opponent’s choice for each battle stays private. Hidden Information skips this opportunity.",
    "master-class":"Choose one eligible ability from any Class, even one nobody is playing. Keep your own Class and use the ability while you own this Perk. Its usual timing, costs and limits apply. You get no Class starting rewards or extra uses of an ability you already have.",
    imposter:"You may reroll your Trainer Class at the start of each Gym.",
    "shadow-realm":"After winning a Gym, you may Ban one Pokémon and Unban one Pokémon.",
    "champion-s-path":"On each normal Victory Road spin, privately compare two complete results and keep one Gate with its reward. Both results can match. You cannot mix them or double any bonus spins.",
    "minor-inconvenience":"Once per Gym, require one Trainer to reveal a Pokémon they will submit.",
    "sticky-hold":"Other Trainers cannot Steal from you.",
    heist:"After each Battle Payout, automatically steal up to $500 from each rival. Theft protections apply separately. A rival with $200 can lose only $200. You receive only what you steal.",
    "bench-boss":"Once per Gym after Preview and Format swaps, before the first Rival Battle, replace one submitted Pokémon with one from your Active Roster outside the party. Keep required team members, respect Badge limits and leave the other sets unchanged.",
    "black-market":"Once per Gym, take 50% off one Item, TM or Token in Shops, the Department Store or Market Watcher. Discounts cannot stack on that copy. You spend the use only if checkout succeeds with this discount. Services, rentals, Legacy Tickets, Perks and private trades are excluded.",
    reroll:"Use up to three free Rerolls per Gym without spending Reroll Tokens.",
    "call-of-the-goated":"Add any obtainable Pokémon to your Active Roster regardless of tier. Normal battle restrictions still apply. You cannot trade it away, release it, put it in Legacy or use it as a donor. If a rival’s negative effect gets through its defenses, permanently lose both the Pokémon and this Perk. Losing the Perk also removes the Pokémon.",
    "champion-s-tribute":"After winning a Gym, choose a Pokémon a rival brought and still has on their Active Roster. Pick a move from its permanent movepool that you can legally teach to one of your Active Roster Pokémon. Attempt to release the rival’s Pokémon. Yours permanently learns the move only if the release succeeds.",
    "move-maniac":"Your Pokémon have access to their full movepools.",
    "mr-beast":"Gain one Beast Ball if you have fewer than three.",
    dreamer:"Gain one Dream Ball if you have fewer than three.",
    blockade:"Gain one Embargo Token if you have fewer than three.",
    interest:"Earn $2,000 if you spent no money this Gym.",
    "counter-team":"Delay team submission until Team Preview. Sneak Peek resolves first.",
    homegrown:"Bring at least three returning Pokémon from last Gym. Each gains one Level and loses these Levels if it misses the next Gym.",
    "dark-sage":"At Gym start, call one coin flip per rival before seeing any results. Each miss costs $1,000, even into debt. For each correct call, destroy one Item or TM from that rival. Its level must equal your total correct calls. For example, two correct calls let you destroy a Level 2 Item or TM from each of those two rivals. Skip rivals with no match.",
    "secret-badge":"Gain one Badge until you lose this Perk.",
    "family-business":"Gain one Legacy Ticket if you have fewer than two.",
    promotion:"Immediately change to the Trainer Class you choose.",
    middleman:"Once per Gym, earn $1,000 when two other Trainers make a transaction.",
    birthright:"Once during Actions, choose two Pokémon on your Active Roster. Release one to replace the other’s Move and Ability access with the released Pokémon’s, overwriting any previous Inheritance. This costs no Action or cash. If blocked, you keep both Pokémon unchanged but still spend the Perk.",
    "roid-rage":"Give one of your Pokémon +3 Levels, +252 EV capacity and immunity to Restrict for two Gyms. Use this immediately or save it. After use, wait two Gyms, even across Series. A Gym 2 use is ready again in Gym 4. Repeating the effect extends its duration without increasing the bonuses.",
    stabmons:"Your first two slots may use normally illegal STAB moves for the next Battle Phase.",
    bluntmons:"Rivals cannot bring STAB moves in their first two slots for the next Battle Phase.",
    "graveyard-pass":"Visit the Graveyard without spending an Action.",
    "ranger-pass":"Visit Ranger Base without spending an Action.",
    "team-medic":"Visit the Pokémon Center without spending an Action.",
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
  system("hiker","Trail Counters","trail-experience field-work trailside-trading");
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
    const dialog = document.createElement("dialog");
    dialog.className = "ability-guide";
    dialog.setAttribute("aria-labelledby","guide-title");
    dialog.innerHTML = `
      <header><div><p>Player handbook</p><h2 id="guide-title">Ability guide</h2></div>
        <button type="button" data-close-guide aria-label="Close ability guide">×</button>
      </header>
      <div class="guide-tools">
        <div role="group" aria-label="Browse">
          <button type="button" data-book="classes">Classes</button>
          <button type="button" data-book="perks">Perks</button>
        </div>
        <input type="search" aria-label="Search guide" placeholder="Search by name or effect">
        <select aria-label="Filter by Class or tier"></select>
      </div>
      <output></output><div class="guide-results" tabindex="0" role="region" aria-label="Ability guide results"></div>`;
    const query = dialog.querySelector("input"), filter = dialog.querySelector("select");
    const results = dialog.querySelector(".guide-results");
    const normalize = s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f’']/g,"");
    let book;
    function render() {
      const needle = normalize(query.value.trim());
      const rows = book==="perks" ? library : entries;
      const groups = new Map();
      let count = 0;
      for (const row of rows) {
        if (filter.value && row.group!==filter.value) continue;
        const when = row.timing.map(t=>timings[t]).filter(Boolean);
        const meta = [...when,row.stock,row.legacy?"Excluded from new offers":""].filter(Boolean).join(" · ");
        if (needle && !normalize([row.name,row.group,row.mode,row.how,row.rule,systems.get(row.key)?.group.title,meta].join(" ")).includes(needle)) continue;
        if (!groups.has(row.group)) groups.set(row.group,[]);
        groups.get(row.group).push({key:row.key,html:'<article><h4>'+esc(row.name)+'</h4><small>'+esc(meta)+'</small>'+
          line(row)+'<p>'+esc(row.rule)+'</p></article>'});
        count++;
      }
      dialog.querySelector("output").textContent = count+" of "+rows.length+(book==="perks"?" Perks":" Class abilities");
      results.innerHTML = Array.from(filter.options).filter(o=>groups.has(o.value)).map(o=>
        '<section><h3>'+esc(o.value)+'</h3>'+renderSystems(groups.get(o.value),row=>row.html)+'</section>').join("") ||
        '<p>No matches. <button type="button" data-clear-guide>Clear search and filters</button></p>';
      results.scrollTop = 0;
    }
    function select(next) {
      book = dialog.dataset.book = next;
      for (const button of dialog.querySelectorAll("button[data-book]")) button.setAttribute("aria-pressed",String(button.dataset.book===book));
      const names = [...new Set(entries.map(r=>r.group))].sort();
      if (names.includes(firstClass)) names.unshift(...names.splice(names.indexOf(firstClass),1));
      const isPerk = book==="perks";
      filter.replaceChildren(new Option(isPerk?"All tiers":"All Classes",""),
        ...(isPerk?["Crystal","Gold","Silver"]:names).map(n=>new Option(n,n)));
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
    select(tab==="perks"?"perks":"classes");
    document.body.append(dialog);
    dialog.showModal();
  }
  return {renderSystems,classGuide,perkGuide,line,offer,shuffle,owned,open};
})();
