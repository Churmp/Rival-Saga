/* Keep navigation local. Confirmed choices use the existing server commands. */
(function () {
  const selected = { sheet: "collection", collection: "current", legacy: "battle-box", inventory: "items" };
  let sortMode = "mvp";
  const root = () => document.getElementById("sheetView");
  let inventoryContext;
  function filterInventory() {
    const field = document.getElementById("sheetInventorySearch");
    const tab = selected.inventory;
    const context = JSON.stringify([currentBackendGameId(),state.activePlayerId,tab]);
    const pane = document.getElementById("inventory-pane-"+tab);
    if (inventoryContext !== context) {
      inventoryContext = context;
      field.value = "";
      field.placeholder = {items:"Find an item", tms:"Find a TM", tokens:"Find a Token"}[tab];
      pane.parentElement.scrollTop = 0;
    }
    const query = field.value.trim().toLowerCase();
    let matches = 0;
    const rows = pane.querySelectorAll(".inventory-table-row");
    for (const row of rows) {
      row.hidden = !!query && !row.title.toLowerCase().includes(query);
      if (!row.hidden) matches++;
    }
    document.getElementById("sheetInventoryEmpty").hidden = !rows.length || matches > 0;
  }
  document.getElementById("sheetInventorySearch").addEventListener("input",()=>{
    closePokemonActionMenu();
    filterInventory();
    root().querySelector(".inventory-panes").scrollTop = 0;
  });
  function sync() {
    const sheet = root();
    if (!sheet) return;
    for (const group of Object.keys(selected)) {
      sheet.querySelectorAll(`[data-${group}-tab]`).forEach(button => {
        const active = button.dataset[`${group}Tab`] === selected[group];
        button.setAttribute("aria-selected", String(active));
        button.tabIndex = active ? 0 : -1;
      });
    }
    document.getElementById("collectionLegacyControls").hidden = selected.collection !== "legacy";
    const sorter = document.getElementById("collectionSort");
    if (sorter) { sorter.value = sortMode; sorter.disabled = selected.collection === "released"; sorter.title = sorter.disabled ? "Released Pokémon are shown newest release first" : "Sort Pokémon"; }
    const pool = selected.collection === "legacy" ? selected.legacy : selected.collection;
    sheet.querySelectorAll("[data-collection-pool]").forEach(section => { section.hidden = section.dataset.collectionPool !== pool; });
    document.getElementById("pokemonRows").setAttribute("aria-labelledby", selected.collection === "legacy"
      ? selected.legacy === "battle-box" ? "collection-tab-box" : "collection-tab-history"
      : `collection-tab-${selected.collection}`);
    for (const id of ["items", "tms", "tokens"]) document.getElementById(`inventory-pane-${id}`).hidden = selected.inventory !== id;
    filterInventory();
    const abilities = document.getElementById("sheetAbilities");
    if (abilities) {
      const show = selected.sheet === "abilities";
      document.getElementById("sheetCollection").hidden = show;
      abilities.hidden = !show;
      if (show) renderAbilities(abilities);
      else {
        if (gallery?.open) gallery.close();
        abilities.querySelector("[data-ability-receipt]").textContent="";
        const output = abilities.querySelector("[data-ability-results]");
        output.replaceChildren();
        delete output.signature;
      }
    }
  }
  function update(counts, capacity) {
    root().querySelectorAll("[data-collection-count]").forEach(node => { node.textContent = counts[node.dataset.collectionCount] || 0; });
    document.getElementById("collectionLegacySummary").textContent = `${counts["battle-box"]} / ${capacity ?? "—"} in Battle Box · Active Legacy pool. Retrieval and swaps are available through Legacy Access.`;
    sync();
  }
  document.addEventListener("click", event => {
    const button = event.target?.closest?.("#sheetView [role=tab]");
    if (!button) return;
    for (const group of Object.keys(selected)) if (button.dataset[`${group}Tab`]) selected[group] = button.dataset[`${group}Tab`];
    sync();
    if (button.dataset.sheetTab==="abilities" && button.getBoundingClientRect().top > innerHeight * .32) {
      button.parentElement.scrollIntoView({block:"start"});
    }
  });
  document.addEventListener("keydown", event => {
    const button = event.target?.closest?.("#sheetView [role=tab]");
    if (!button || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...button.parentElement.querySelectorAll("[role=tab]")];
    const index = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (tabs.indexOf(button) + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    tabs[index].click(); tabs[index].focus();
  });
  document.addEventListener("change", event => {
    if (event.target.id !== "collectionSort") return;
    sortMode = ["mvp","tier","name"].includes(event.target.value) ? event.target.value : "mvp";
    renderPokemonPanel(activePlayer());
  });
  // The catalogue supplies the rules. Only the viewer's current projection can
  // supply a personal status or open a decision.
  const filters = { timing: "all", availability: "all" };
  const labels = { owned:"Owned", ready:"Ready", decision:"Your choice", choose:"Select targets", waiting:"Waiting",
    passive:"Passive", blocked:"Unavailable", expired:"Expired", spent:"Used", empty:"No charges", reference:"Reference" };
  const timings = { perkGain:"Perk acquisition", banList:"Ban List", battlePhase:"Battle Phase", acquisition:"Class acquisition", trigger:"On trigger", gymStart:"Gym opening",preGym:"Pre-Gym Control", rivalBattles:"Before battle", action:"Action Phase", response:"When threatened", replacement:"During resolution", battle:"End of Battle Phase",
    teamBuild:"Team Building", teamLock:"Team Lock", teamPreview:"Team Preview", sabotage:"Sabotage", victoryRoad:"Victory Road", shopping:"Shopping", endGym:"Gym End" };
  // Only launcher selectors may be clicked. Inline pickers receive focus.
  // The original confirmations own costs, targeting, response priority and undo.
  const islandKey = "class:sailor.treasure-island";
  function islandGuide(row, playerId) {
    if (row?.key !== islandKey || row.status !== "waiting" || currentPhase() !== "action") return false;
    return currentPrivateGameplayView()?.treasureIslandOptions?.some(o=>o.playerId===playerId && !o.copied && !o.blocked && !o.options);
  }
  const manual = [
    { key:"class:actor.costume-change", name:"Costume Change", timing:["teamPreview","rivalBattles"], form:"[data-costume-panel]", battleReview:true,
      rule:"Before each Rival Battle, choose one prepared teammate to gain Illusion for that battle. Pay $1,000 per use at Gym payout." },
    ...(window.SagaTrackAAbilities?.entries||[]),
    ...(window.SagaTrackBAbilities?.entries||[]),
    ...(window.SagaTrackCAbilities?.entries||[]),
    { key:"class:ruin-maniac.ancient-power", name:"Ancient Power", timing:"battle", focus:"[data-ruin-level]",
      rule:"With two or more Rock or Water types, grant one of them a permanent Level. With three or more, also grant a legal TM Move to the same or another eligible Pokémon." },
    { key:"class:ninja.hazard-pay", name:"Hazard Pay", timing:"battle", focus:"[data-hazard-pay-status], [data-hazard-pay-submit=report]",
      rule:"Report opposing Pokémon your effects poisoned or badly poisoned ($300), paralyzed or put to sleep ($150). Count only the highest amount per Pokémon. The host confirms before Gym payment." },
    { key:"class:guitarist.sound-ko-silence", name:"Sound KO Silence", timing:"battle", focus:"[data-sound-attacker], [data-sound-remove]",
      rule:"Report each Pokémon knocked out by a Sound move. After host confirmation and protection, affected Pokémon are limited to two moves for the next Gym. Locked teams stay unchanged." },
    { key:"class:rich-kid.loan", name:"Loan", timing:["action","endGym"], form:"[data-loan-form]",
      rule:"Borrow $10,000 during Actions. Repay $11,000 in total before borrowing again. At Gym end, pay at least $3,000 or as much as you can, up to the balance owed." },
    { key:"class:rich-kid.secret-rental", name:"Secret Rental", timing:["teamBuild","teamLock","sabotage","teamPreview"], form:"[data-rental-form]",
      rule:"Privately choose a Pokémon from your Rental Stable before Team Lock. If you bring it to Preview, pay $1,000 times its tier number. LC costs $1,000 and LC Elite costs $2,000. You must be able to pay. Each rental is available once." },
    { key:"class:aroma-lady.berry-harvest", name:"Berry Harvest", timing:"battle", focus:"[data-aroma-berry]",
      rule:"Once per Gym, add one Berry you brought to Battle Phase to your inventory." },
    { key:"class:aroma-lady.shared-garden", name:"Shared Garden", timing:"battle", focus:"[data-aroma-garden]",
      rule:"For each rival who brought no Berries, give one Pokémon you brought 2 Levels. You can choose the same Pokémon more than once." },
    { key:"class:sailor.helping-hand", name:"Helping Hand", timing:"action", form:"[data-helping-owner]",
      rule:"During Actions, offer another Trainer one extra Action without spending yours. They accept in Live Referee and must use it this phase. You can help each rival once per Gym. The five-Action cap still applies." },
    { key:"class:sailor.treasure-island", name:"Treasure Island", timing:"action", form:"[data-island-owner]",
      routeChoice:true, rule:"Between Actions, destroy three different Plate types to discover Treasure Island for 0 Actions. Silk Scarf counts as Normal. Keep one of up to six Pokémon a tier higher with a permanent custom Move or Ability, plus $5,000 and a Treasure Cache. Repeat by paying again. Find a Passage is separate and can replace one voyage encounter per Gym with a random Pokémon of a chosen type." },
    { key:"class:guitarist.encore-training", name:"Encore Training", timing:"battle", focus:"[data-encore-recipient]",
      rule:"Before Gym payment, choose a Pokémon that used a Sound move. Permanently grant Punk Rock, an Ability ending in -ate or -ize, or a Sound move. Each Pokémon can learn two Sound moves this way." },
    { key:"class:ninja.toxic-cultivation", name:"Toxic Cultivation", timing:"battle", focus:"[data-cultivation-pokemon]",
      rule:"At Gym payment, each Poison or Grass type you brought gains 1 Level. With three or more, choose one to learn a legal Egg Move and gain a Toxic Orb Curse once per Gym." },
    { key:"class:veteran.old-friends", name:"Old Friends", timing:"teamBuild", form:"[data-old-friends]",
      rule:"Once per Gym during Team Building, pick a move known by a Pokémon on your Legacy Roster. One Pokémon on your battle team can use that move this Gym, even under Haze. You cannot pick that move again while you remain Veteran, even from a different Pokémon." },
    { key:"class:veteran.war-stories", name:"War Stories", timing:["acquisition","endGym"], form:"[data-war-stories-form]",
      rule:"When you become Veteran, you may replace any or all Battle Box members with Pokémon from Legacy up to your current capacity. At each Gym end, if you brought Best Friend to battle, you may move one other Pokémon you brought from your Active Roster to inactive Legacy. You earn one Legacy Ticket only if you do." },
    { key:"class:snowboarder-skier.shared-technique", name:"Shared Technique", timing:["teamBuild","teamLock","teamPreview"], form:"[data-technique-owner]",
      rule:"Choose two eligible Ice types, or one if only one qualifies. Donors sit out and share moves with your other Ice types for this Battle Phase. Edit before lock, including late Open Roster selection." },
    { key:"class:ranger.seasonal", name:"Seasonal", timing:["preGym","action","teamBuild","shopping"], form:"[data-seasonal]",
      rule:"Permanently change one of your Pokémon to a listed counterpart, or offer a change to another Trainer for their approval. Natural Adaptation rewards your first successful change on your own roster each Gym." },
    { key:"class:snowboarder-skier.stance-swap", name:"Stance Swap", timing:["preGym","action","teamBuild","shopping"], form:"[data-stance-swap]",
      rule:"Once per Gym, change stances. Switch to Snowboarder to collect $250 per Frost Counter from each marked rival, or to Skier to gain 1 Level per counter against a chosen rival. Then you may spend three counters on one rival to freeze an ability." },
    { key:"class:ruin-maniac.workshop", name:"Workshop", timing:"shopping", form:"[data-ruin-workshop]",
      rule:"Exchange three matching Shards for a permanent TM. Red gives a Physical move, Blue a Special move and Green a Status move." },
    { key:"class:scientist.fusion-lab", name:"Fusion Lab", timing:["preGym","action","teamBuild","shopping"], form:"[data-scientist-lab]",
      rule:"Once per Gym, pay $3,000 and no Action to add one of your Pokémon’s allowed moves and Abilities to another’s options. You permanently lose the donor only if the Fusion succeeds. If blocked, you still spend the money and the use." },
    { key:"class:aroma-lady.bitter-fragrance", name:"Bitter Fragrance", timing:"battle", open:id=>window.SagaBitterFragranceUI.open(id),
      rule:"Pay $1,000 to Restrict a Pokémon that brought a Berry to battle. If the effect resolves, that Pokémon cannot battle next Gym." },
    { key:"class:hiker.rock-slide", name:"Rock Slide", timing:"battle", focus:"[data-slide-owner] summary",
      rule:"Up to twice per Gym before payout, spend 3 Trail Counters to replace a Pokémon a rival brought with one two tiers below its current species. It keeps its permanent development. Each use takes 150 EVs out of your team’s shared pool." },
    { key:"class:ruin-maniac.shard-fusion", name:"Shard Fusion · Wicked Blow", timing:["preGym","action","teamBuild","shopping"], focus:"[data-fusion-target]",
      rule:"Spend 2 Blue and 2 Green Shards to replace one Active Roster Pokémon brought to the last Battle Phase with an unevolved Pokémon two tiers below its current species. It keeps permanent development and can follow a new evolution path." },
    { key:"class:plasma-grunt.mass-liberation", name:"Mass Liberation", timing:"action", selector:"[data-mass-open]",
      rule:"Once per Series, threaten up to two active Pokémon per rival. Their owners can pay $3,000 per Pokémon to keep them before protection and release." },
    { key:"class:mechanic.scrap-metal", name:"Scrap Metal", timing:"battle", selector:"[data-mass-open]",
      rule:"Choose a Steel type brought to battle. A successful release earns $3,000 and an Iron Ball Curse. Overload Loop can allow a second use." },
    { key:"class:ninja.venom-seal", name:"Venom Seal", timing:"teamBuild", selector:"[data-venom-seal-open]",
      rule:"Before anyone locks a team, choose one type. If the seal resolves, no Trainer can bring that type this Gym." },
    { key:"class:hex-maniac.ability-hex", name:"Ability Hex", timing:"sabotage", selector:"[data-hex-open]",
      rule:"Release three eligible Ghost or Bug Pokémon to curse one species with Truant, Slow Start or Stall. The releases stand even if the Curse is stopped." },
    { key:"class:juggler.catch-juggle", name:"Catch Juggle", timing:"action", selector:'[data-juggle-open="catch-juggle"]',
      rule:"Exchange two rivals’ Pokémon acquired during this Action Phase. Choose one from each Trainer." },
    { key:"class:juggler.roster-juggle", name:"Roster Juggle", timing:["preGym","action","teamBuild","shopping"], selector:'[data-juggle-open="roster-juggle"]',
      rule:"Pay $2,000 to exchange one eligible active Pokémon from each of two rivals during an open control window." },
    { key:"class:juggler.prop-juggle", name:"Prop Juggle", timing:"sabotage", selector:'[data-juggle-open="prop-juggle"]',
      rule:"Pay $3,000 to exchange held Items between two rivals’ occupied team slots. You choose blind. Items return after battle." }
  ];
  // These abilities resolve at their own timing windows. The sheet never starts a second activation.
  const classReferences = [
    ['aroma-lady.berry-market','teamLock',"Earn $300 for each Berry held on other Trainers' locked teams. Repeated Berries count separately."],
    ['aroma-lady.berry-access','teamBuild','Equip eligible Berries directly in Teambuilder without owning them. This permission adds no Items to your inventory.'],
    ['ninja.smoke-bomb','response','At response priority, buy and immediately use Smokescreen at half price to redirect an eligible single-target effect. Live Referee includes applicable Payday costs.'],
    ['hex-maniac.double-grave','teamPreview','After Preview, roll the Curse Wheel once per pair of Ghost or Bug types in your final party. Each Pokémon counts once. Collect the rewards before battle.'],
    ['hex-maniac.hexproof-breaker','trigger','Mark a Pokémon that escapes your Curse through protection, cleansing or a party swap. Recover the consumed Curse only if no affected party member remains for that Trainer.'],
    ['hex-maniac.cursed-mark','trigger','A successful eligible Curse also applies to your marked Pokémon while the Mark and its Class source remain active. The added target still gets normal protection checks.'],
    ['guitarist.screech','trigger','Twice per Gym, after you or a rival roll a wheel, you may replace the result. When Live Referee offers Screech, roll three alternatives and pick one for the original player.'],
    ['guitarist.improved-screech','trigger','Twice per Series, upgrade one of your Screech uses to keep two results. On a Route, the Trainer chooses between your two picks. On a normal Victory Road Gate spin, they roll a reward at both Gates.'],
    ['guitarist.win-recharge','battle','Winning the Gym restores one spent Screech use at payout. This does not replenish the Series allowance for Improved Screech.'],
    ['actor.role','trigger','A Role is an ability you borrow from another Class. An active Role gives one use. Confirming spends it even if someone blocks you. Passive and triggered Roles follow their usual conditions and limits. Copying again does not refresh spent uses.'],
    ['actor.casting-call','gymStart','At Gym start, choose one ability from the Role list, even from a Class nobody owns. You can use it at its usual time. If you replace a passive bonus, review whether you can keep it. You already have Costume Change, so it cannot be your Role.'],
    ['ruin-maniac.excavation','action','Select Excavate when exploring a Route to receive three Shards in place of the encounter.'],
    ['ruin-maniac.artifact-find','gymStart','At Gym opening, receive a random Item from the ordinary Item pool unless the trigger is negated.'],
    ['ruin-maniac.smashed','teamBuild','Rock types below the natural Gym tier can use Head Smash and either Reckless or Rock Head in Teambuilder for this Battle Phase.'],
    ['sage.indulgence','sabotage','Each Gym, each rival earns $500 the first time they legally use a negative Sabotage effect against another Trainer or their Pokémon. Check the final targets after redirects and extra targets. If any include you or your Pokémon, that rival earns nothing and can still earn $500 later. Hitting several rivals pays only once.'],
    ['sage.sanctuary','sabotage','During Sabotage, a rival must be able to pay you $1,000 to choose you or your Pokémon as targets. They pay once per effect, even if it hits several of your Pokémon. Species-wide Curses count matching Pokémon on your Active Roster, even those on the bench. If someone redirects an effect onto you, the original user pays even if it puts them in debt.'],
    ['sage.martyrdom','sabotage','If Sage is your primary Class, you may give it up at the end of Sabotage. Remove all negative effects created this Sabotage from other Trainers and their Pokémon. You take the Trainer effects and must assign each Pokémon effect to one of yours if possible. Defenses cannot block this transfer. Each Trainer pays you $2,000 per effect removed, even into debt. Two Curses cost $4,000. You cannot get a new primary Class through the end of the next Gym. You keep secondary Classes.'],
    ['sage.blessing','battle','At Gym payout, choose one of your own Pokémon that you brought to battle and that no rival harmed with a negative effect. Give it one permanent Blessing (maximum three). With Divine Favor, each adds 1 Level, the second also unlocks an Egg Move and the third an Ability. It keeps its Blessings if you lose Sage.'],
    ['sage.divine-favor','trigger','Each Blessing permanently adds 1 Level to the Pokémon that received it. At two Blessings, also choose a legal Egg Move for it to learn. At three, choose an AAA-approved Ability. These extra rewards are permanent and depend on the options available to that Pokémon.'],
    ['sage.intercession','sabotage','Once per Gym, when a Curse first targets another Trainer or their Pokémon during Sabotage, give one Pokémon you brought to battle a Blessing (maximum three). Even a Pokémon a rival already harmed can receive it. Divine Favor grants +1 Level and can add an Egg Move at two or an Ability at three. Later responses do not undo the Blessing. Purge does not trigger it.'],
    ['mystic.emergency-escape','response','At your response priority, buy and immediately use Immunity or Teleport for half its normal price. Live Referee shows eligible options and any extra Payday cost.'],
    ['mystic.psychic-payday','teamPreview','After Team Preview, automatically earn $500 for each Psychic type in your final Battle Party. Reserves do not count.'],
    ['mystic.foresight-preview','teamPreview','After Preview choices settle, use a Foresight Token in Live Referee. Each Trainer selects up to three sets from their locked party. Only you receive the report, subject to protections.'],
    ['mystic.shrine','action',"Spend one Shrine Use at Dragon's Den to unlock it for this Gym. Unlocking is free. Visiting costs one Action. Primary Mystic starts with two uses and a Gym win adds one."],
    ['plasma-grunt.liberation-tactics','gymStart','Automatically receive one Wicked Blow Token at Gym opening. Use it separately from your inventory.'],
    ['plasma-grunt.corrupt-payroll','teamPreview','After Team Preview, automatically earn $500 for each Dark or Poison type in your final Battle Party. A Pokémon with both types counts once.'],
    ['plasma-grunt.dirty-trick','response',"Twice per Gym, call heads or tails in Live Referee to negate another Trainer's eligible activation. A correct call cancels it without refunding costs. Each attempt spends a charge, even on a miss or if negated. Only one attempt per activation."],
    ['plasma-grunt.pokemon-center-shutdown','action','While this ability is active, the Pokémon Center is closed to everyone, including you. Suppression or Class loss lifts this closure if no other active source remains.']
  ].map(([id,timing,rule])=>({key:'class:'+id,name:window.SagaClassCopyRegistry[id].name,timing,rule,status:'reference'}));
  const pilots = [
    ...classReferences,
    ...manual,
    { key:"class:mystic.psychic-tm", name:"Psychic TM", timing:"acquisition",
      rule:"When you obtain Mystic, choose one Psychic-type TM to keep permanently." },
    { key:"class:ninja.toxic", name:"Toxic", timing:"acquisition",
      rule:"When you obtain Ninja, you automatically receive a permanent Toxic TM." },
    { key:"class:ruin-maniac.rock-collection", name:"Rock Collection", timing:"acquisition",
      rule:"When you obtain Ruin Maniac, choose one Rock-type TM to keep permanently." },
    { key:"class:guitarist.sound-tm", name:"Sound TM", timing:"acquisition",
      rule:"Choose one Sound, Normal or Electric TM to keep permanently. While you hold Guitarist, a Normal or Electric move chosen here also counts as Sound for Encore Training and Sound KO Silence." },
    { key:"class:ruin-maniac.field-research", name:"Field Research", timing:"battle",
      rule:"At Gym payment, gain one random Red, Blue or Green Shard for each Rock or Water type you brought. A Pokémon with both types counts once." },
    { key:"class:ace-trainer.untouchable", name:"Untouchable", timing:"replacement",
      rule:"Earn 1 Presence for every 2 wins last Gym, up to 2. If you or one of your Pokémon would suffer an eligible negative effect, you may spend 1 Presence instead. This works during Actions." },
    { key:"class:ace-trainer.elite-conditioning", name:"Elite Conditioning", timing:"battle",
      rule:"Each consecutive Gym you bring a species adds 50 to its total EV cap. Multiple copies count once. Missing a Gym resets that species’ streak. Losing Ace Trainer ends the bonus." },
    { key:"class:collector.appraise-collection", name:"Appraise Collection", timing:"action",
      rule:"Once per Action Phase, pick a Pokémon its current owner acquired this phase, including by trade or Legacy retrieval. Earn $600 times its tier value. If it is yours, you may visit Game Corner for free. If it belongs to a rival, you may target it with Arena Trap, Silencing, Iron Ball or Imprison." }
  ];
  let sheetContext = "";
  function canInspect(player, view) {
    return Boolean(view && currentProfileCanControlPlayer(player) &&
      (window.RivalSagaHostControls?.testSeatId?.() === player.id || window.SagaRoomAuthority.controlledTrainerIds({ members:activeSiteGame()?.members || [], state },
        siteShellState.authenticatedUserId).includes(player.id)));
  }
  function tokenEntries(player, statuses) {
    const catalog = activeTokenCatalog();
    return liveRefereeTokenInventoryGroups(player).flatMap(group => {
      const id = group.definition.id;
      const entry = catalog.find(row => row.id === id || row.legacyIds?.includes(id));
      if (group.definition.retired || defaultTokenShopData.some(t=>t.id===id && t.retired) || isDeprecatedTokenCatalogEntry(group.definition)) return [];
      const item = group.items[0] || group.unavailableItems[0]?.item;
      const quick = id === "quick-ball-token";
      const key = "token:" + (entry?.id || id);
      const status = statuses.get(key);
      return [{ key, name:quick ? "Quick Ball" : entry?.name || group.name,
        timing:quick ? "action" : "", status:status?.status || "reference", reason:status?.reason,
        count:group.totalCount, art:renderTokenVisual(item), value:entry?.price ?? inventoryListedValue(item),
        rule:SagaAbilityGuide.tokenRule(id) || entry?.description || entry?.rulesText || group.definition.rulesText || group.description }];
    }).sort((a,b)=>b.value-a.value || a.name.localeCompare(b.name));
  }
  let gallery, stableScroll, stableSlots;
  let stableContext = "";
  function stableFor(player) {
    const record = state.classStateByPlayerId?.[player.id];
    if (player.trainerClass==="Rich Kid" && record?.className==="Rich Kid" &&
        record.instanceId && record.instanceId===player.trainerClassInstanceId) return record;
  }
  function updateStablePages() {
    gallery.querySelector('[data-stable-page="-1"]').disabled = stableScroll.scrollLeft < 1;
    gallery.querySelector('[data-stable-page="1"]').disabled =
      stableScroll.scrollLeft + stableScroll.clientWidth >= stableScroll.scrollWidth - 1;
  }
  function mountStable() {
    gallery = document.getElementById("rentalGallery");
    stableScroll = gallery.querySelector(".stable-scroll");
    stableSlots = gallery.querySelector("ol");
    stableScroll.addEventListener("scroll",updateStablePages,{passive:true});
    window.addEventListener("resize",()=>{ if (gallery.open) updateStablePages(); });
    gallery.addEventListener("click",event=>{
      const direction = Number(event.target.closest("[data-stable-page]")?.dataset.stablePage);
      if (direction) stableScroll.scrollBy({left:direction*stableScroll.clientWidth});
    });
    gallery.addEventListener("close",()=>{
      if (gallery.open) return;
      stableSlots.replaceChildren();
      stableSlots.signature = stableContext = "";
      gallery.querySelector("[data-stable-owner]").textContent = "";
    });
  }
  function renderStable(player, opening=false) {
    if (!opening && !gallery?.open) return;
    if (!gallery) mountStable();
    const record = stableFor(player);
    const view = currentPrivateGameplayView();
    const personal = canInspect(player,view);
    const context = JSON.stringify([currentBackendGameId(),siteShellState.authenticatedUserId,
      backendSync.saveIdentityEpoch,player.id,record?.instanceId,personal]);
    if (!record || (!opening && context!==stableContext)) return gallery.close();
    stableContext = context;
    const picks = personal && view.rentalStables?.find(row=>
      row.playerId===player.id && row.classInstanceId===record.instanceId);
    const tiers = SagaTeamFormRules.tiers;
    const slots = tiers.map(tier=>{
      const revealed = record.rentalStable?.find(row=>row.tier===tier && row.used===true);
      const name = revealed?.name || picks?.entries?.find(row=>row.tier===tier)?.name;
      return {tier,name,used:Boolean(revealed)};
    });
    gallery.querySelector("[data-stable-owner]").textContent = player.name + (personal ? " · Your picks" : " · Rich Kid");
    gallery.querySelector("[data-stable-count]").textContent = slots.filter(row=>row.used).length+" / "+tiers.length+" revealed";
    const signature = JSON.stringify(slots);
    if (signature!==stableSlots.signature) {
      stableSlots.innerHTML = slots.map(({tier,name,used},i)=>`
        <li class="${used?'revealed':name?'personal':'concealed'}" style="--slot:${i}">
          <span class="stable-tier"><b>${i+1}</b> ${escapeHtml(tier)}</span>
          <span class="stable-medallion" aria-hidden="true">${name?renderPokemonSpriteContent({name}):'?'}</span>
          <strong>${name?escapeHtml(name):personal?'Unfilled':'Hidden'}</strong>
          <span class="stable-fee">$${formatMoney((i+1)*1000)}</span>
          ${used?'<small>Used</small>':''}
        </li>`).join("");
      stableSlots.signature = signature;
    }
    if (opening) {
      gallery.showModal();
      gallery.scrollTop = stableScroll.scrollLeft = 0;
    }
    updateStablePages();
  }
  function renderAbility(row, player) {
    const esc = escapeHtml;
    const meta = [...[row.timing].flat().map(t=>timings[t]),labels[row.status]].filter(Boolean);
    if (row.tier) meta.unshift(row.tier);
    if (row.legacy) meta.push("Excluded from new offers");
    if (row.remaining!=null) meta.push(row.remaining+(row.remaining===1?" use left":" uses left"));
    const guide = row.guide || (row.key.startsWith("class:") && SagaAbilityGuide.classGuide(row));
    const usedLabel = "Used this " + (row.usePeriod || "Gym");
    if (row.used && !row.maximumCharges && row.uses==null) meta.push(usedLabel);
    const badge = row.uses != null ? row.uses+" used this Gym" : row.count != null ? "×" + row.count : row.remainingCharges != null ?
      row.remainingCharges + (row.maximumCharges ? " / " + row.maximumCharges + " left" : " Presence") :
      row.used ? usedLabel : "";
    let body = row.detail?'<p class="ability-guidance">'+esc(row.detail)+'</p>':"";
    if (row.guide?.perkControls && row.status==="owned")
      body='<button class="ghost-button" type="button" data-perk-controls>Open Perk Rolls</button>';
    if (row.bonuses?.length) {
      const amounts = new Map(row.bonuses.map(b=>[b.pokemonId,b.amount]));
      const owned = sortPokemonLikePlayerSheet([...amounts.keys()].map(findPokemonRecord).filter(p=>p?.trainerId===player.id));
      const unit=row.key==='class:rocket-grunt.grunt-muscle'?'Levels':'EVs';
      const bonuses = owned.map(p=>'<li>'+esc(SagaTemporaryActionOptions.pokemonLabel(p,owned))+' <strong>+'+amounts.get(p.id)+' '+unit+'</strong></li>');
      if (bonuses.length) body = '<ul class="ability-bonuses">'+bonuses.join("")+'</ul>';
    }
    if (row.status === "decision") body = '<button class="buy-button" type="button" data-ability-referee>Open Live Referee</button>';
    if (islandGuide(row,player.id)) body = '<button type="button" class="ghost-button" data-class-picker="'+islandKey+'">How to discover Treasure Island</button>';
    if (row.status==="ready" && row.form) body = '<button type="button" class="buy-button" data-class-picker="'+esc(row.key)+'">Review '+esc(row.name)+'</button>';
    if (row.status==="ready" && (row.selector || row.focus || row.open || row.copyMode)) body = '<button type="button" class="buy-button" data-class-picker="'+esc(row.key)+'">Review in Live Referee</button>';
    if (row.key==="class:rival.dirty-tricks" && row.status==="ready") {
      body = manual.filter(entry=>row.modifierSources?.includes(entry.key)).map(entry=>
        '<button type="button" class="buy-button" data-class-picker="'+esc(entry.key)+'" data-modifier-source>Review '+esc(entry.name)+'</button>').join("");
    }
    if (row.status === "ready" && row.key === "class:collector.appraise-collection") {
      const offer = currentPrivateGameplayView()?.appraisals?.find(o=>o.playerId===player.id);
      if (offer?.records.length) body = '<details class="ability-picker"><summary>Choose Pokémon</summary><div data-appraise="'+esc(player.id)+'">'+appraisalPicker(offer,{})+'</div></details>';
    }
    if (row.status === "choose" && row.key === "token:quick-ball-token") {
      body = '<details class="ability-picker"><summary>Choose encounters</summary><div data-quick-picker></div></details>';
    }
    if (row.key==="class:rich-kid.rental-stable" && stableFor(player)) {
      const used = stableFor(player).rentalStable?.filter(r=>r.used===true).length || 0;
      body += `<button type="button" data-open-stable aria-haspopup="dialog" aria-controls="rentalGallery">
        View Rental Stable <span>${used} / ${SagaTeamFormRules.tiers.length} revealed</span></button>`;
    }
    body+=ClassScenes.preview(row);
    return '<article class="sheet-ability" data-ability-key="'+esc(row.key)+'" data-status="'+esc(row.status || "public")+'">'+
      '<header>'+(row.art || '')+'<h4>'+esc(row.name)+'</h4>'+(badge?'<strong>'+esc(badge)+'</strong>':'')+'</header>'+
      '<div class="ability-meta">'+meta.map(label=>'<span>'+esc(label)+'</span>').join("")+'</div>'+
      (guide?SagaAbilityGuide.line(guide):"")+'<p>'+esc(row.rule)+'</p>'+(row.reason && (row.status!=="passive" || row.showPassiveReason)?'<p class="ability-guidance">'+esc(row.reason)+'</p>':'')+
      body+'</article>';
  }
  document.addEventListener("click", event=>{
    const guide=event.target.closest?.("[data-ability-guide]");
    if (guide) SagaAbilityGuide.open(pilots,timings,guide.dataset.abilityGuide,activePlayer()?.trainerClass);
    if (!event.target.closest?.("#sheetAbilities [data-perk-controls]")) return;
    const player = activePlayer();
    if (!canInspect(player,currentPrivateGameplayView())) return;
    els.infoPerkPlayer.replaceChildren(new Option(player.name,player.id));
    openGlobalGameDestination("info");
    els.infoPerkPlayer.focus();
  });
  function renderAbilities(panel) {
    const player = activePlayer();
    renderStable(player);
    const view = currentPrivateGameplayView();
    const status = view?.effectStatus?.version===backendSync.version ? view?.effectStatus : null;
    const inspect = canInspect(player,view);
    const context = JSON.stringify([currentBackendGameId(),backendSync.saveIdentityEpoch,siteShellState.authenticatedUserId,player.id,inspect]);
    ClassScenes.gallery(player,inspect);
    if (context!==sheetContext) {
      filters.timing = filters.availability = "all";
      sheetContext = context;
    }
    const mine = inspect && status?.byPlayer.find(p=>p.playerId===player.id);
    const statuses = new Map((mine?.rows || []).map(r=>[r.key,r]));
    const sections = [];
    const secondary = SagaClassAbilitySource.sourcesForPlayer(state,player.id).find(source=>source.kind==="secondary")?.className;
    for (const [kind,name] of [["primary",player.trainerClass],["secondary",secondary]]) {
      if (!name) continue;
      const rows = pilots.filter(p=>window.SagaClassCopyRegistry[p.key.slice(6)]?.className===name).map(p=>{
        const usage = status?.usage.find(r=>r.playerId===player.id && r.kind===kind && r.key===p.key);
        const row = {status:"reference",...p,...usage,...statuses.get(p.key)};
        if (p.key==="class:mystic.shrine" && inspect) {
          const source=SagaClassAbilitySource.sourcesForPlayer(state,player.id).find(s=>s.kind===kind);
          if (source?.record) row.detail="Shrine Uses left · "+(source.record.shrineUses ?? (kind==="primary"?2:0));
        }
        return row;
      });
      if(rows.length)sections.push({label:kind==="primary"?"Trainer Class":"Secondary Class",name,rows});
    }
    if (inspect) {
      const master=SagaClassAbilitySource.master(state,player.id);
      if(master&&![player.trainerClass,secondary].includes(master.className)){
        const key='class:'+master.masterAbilityId,pilot=pilots.find(p=>p.key===key);
        if(pilot)sections.push({label:'Master Class',name:master.className,rows:[{status:'reference',...pilot,...statuses.get(key)}]});
      }
      const copied=pilots.filter(p=>statuses.get(p.key)?.actorRole);
      if(copied.length)sections.push({label:"Follow-up",name:"Actor",rows:copied.map(p=>({...p,...statuses.get(p.key)}))});
      for(const name of ["Rich Kid","Youngster","Professor","Breeder","Gambler","Winstrate Family","Dragon Tamer","Actor","Protagonist"]){
        const pending = manual.filter(p=>window.SagaClassCopyRegistry[p.key.slice(6)]?.className===name && statuses.has(p.key) &&
          !sections.some(section=>section.rows.some(row=>row.key===p.key)));
        if(pending.length)sections.push({label:"Follow-up",name,rows:pending.map(p=>({...p,...statuses.get(p.key)}))});
      }
      const owned = SagaAbilityGuide.owned(player);
      if (owned.length) sections.push({label:"Personal",name:"Perks",rows:owned,perks:true});
      const rows = tokenEntries(player,statuses);
      if(rows.length)sections.push({label:"Inventory",name:"Tokens",rows});
    }
    panel.querySelector("[data-ability-owner]").textContent = player.name + (inspect ? " · Personal view" : " · Public view");
    // Include the saved outcome when the last copy disappears from the ability list.
    const receipt=panel.querySelector("[data-ability-receipt]");
    const latest=inspect && currentPhase()==="action" && state.log?.find(entry=>!entry.undone &&
      entry.playerId===player.id && entry.series===state.series && Number(entry.gym)===Number(state.gym) &&
      entry.type==="encounter-token" && entry.encounterTokenCommand==="quick-ball");
    const text=latest?.item ? "Latest · "+latest.item : "";
    receipt.hidden=!text;
    if (receipt.textContent!==text) receipt.textContent=text;
    for (const group of panel.querySelectorAll("[data-filter-group]")) {
      const key = group.dataset.filterGroup;
      const options = key==="timing" ? {all:"All timings",...timings} :
        {all:"All statuses",available:"Available",owned:"My Perks",passive:"Passive",waiting:"Waiting",unavailable:"Unavailable",reference:"Reference"};
      if (key==="timing") group.previousElementSibling.textContent=options[filters.timing];
      group.hidden = key==="availability" && !inspect;
      if (!group.children.length) group.innerHTML = Object.entries(options).map(([id,name])=>
        '<button type="button" data-filter="'+id+'">'+name+'</button>').join("");
      for (const button of group.children) button.setAttribute("aria-pressed",String(filters[key]===button.dataset.filter));
    }
    const output = panel.querySelector("[data-ability-results]");
    const category = s=>["ready","decision","choose"].includes(s)?"available":["spent","expired","empty","blocked"].includes(s)?"unavailable":s;
    const html = sections.map(section=>{
      const visible = section.rows.filter(r=>(filters.timing==="all" || [r.timing].flat().includes(filters.timing)) &&
        (filters.availability==="all" || (filters.availability==="owned"?section.perks:filters.availability===category(r.status))));
      if(!visible.length)return "";
      return '<section class="ability-section"><div class="ability-heading"><p class="eyebrow">'+section.label+'</p><h3>'+
        escapeHtml(section.name)+'</h3>'+(section.perks?'<button type="button" class="guide-link" data-perk-controls>Open Perk Rolls</button>':"")+
        '</div><div class="ability-list">'+SagaAbilityGuide.renderSystems(visible,r=>renderAbility(r,player))+'</div></section>';
    }).join("");
    const empty = sections.length ? 'No abilities match these filters. <button type="button" class="ghost-button" data-clear-abilities>Clear filters</button>' :
      'No tracked abilities to show for this Trainer yet.';
    const content = html || '<p class="ability-empty" role="status">'+empty+'</p>';
    const signature = JSON.stringify([context,status?.version,content]);
    if(output.signature!==signature) {
      output.innerHTML=content;
      output.signature=signature;
    }
  }

  function quickPicker(panel, player, pick) {
    const esc = escapeHtml;
    const eligible = SagaRouteEncounterEligibility.eligible(state);
    const roster = id=>sortPokemonLikePlayerSheet(eligible.filter(p=>p.trainerId===id));
    const own = roster(player.id);
    const label=mon=>SagaTemporaryActionOptions.pokemonLabel(mon,state.pokemonRecords.filter(p=>p.trainerId===mon.trainerId));
    const rivals = state.players.filter(p=>p.id!==player.id && eligible.some(mon=>mon.trainerId===p.id));
    if(!own.length || !rivals.length) {
      panel.textContent = "Both Trainers need a Route encounter from this Action Phase.";
      return;
    }
    const choices = (key,title,rows,selected)=>'<h5>'+title+'</h5><div class="ability-grid">'+rows.map(r=>
      '<button class="ghost-button" type="button" data-quick-pick="'+key+'" value="'+esc(r.id)+'" aria-pressed="'+(selected===r.id)+'">'+
      esc(key==="owner"?r.name:label(r))+'</button>').join("")+'</div>';
    let html = choices("release","Your encounter to release",own,pick.release);
    const release = own.find(p=>p.id===pick.release);
    if(release)html+=choices("owner","Rival Trainer",rivals,pick.owner);
    const owner = rivals.find(p=>p.id===pick.owner);
    if(release && owner){
      const targets = roster(owner.id);
      html+=choices("target","Encounter to steal",targets,pick.target);
      const target = targets.find(p=>p.id===pick.target);
      if(target)html+='<p>Release '+esc(label(release))+' and attempt to steal '+esc(label(target))+' from '+esc(owner.name)+
        '. Protection can stop the theft. The release still counts.</p><button type="button" class="buy-button" data-confirm-quick>Release and use Quick Ball</button>';
    }
    panel.innerHTML=html;
    panel.pick=pick;
  }
  document.addEventListener("click",async event=>{
    const button = event.target.closest?.("#sheetAbilities button, #sheetAbilities summary");
    if (!button) return;
    const panel = button.closest("#sheetAbilities");
    if(button.dataset.filter || button.hasAttribute("data-clear-abilities")){
      if(button.dataset.filter)filters[button.parentElement.dataset.filterGroup]=button.dataset.filter;
      else filters.availability=filters.timing="all";
      renderAbilities(panel);
      const timings = panel.querySelector(".ability-timings");
      if(timings.contains(button) || !button.isConnected) {
        timings.open=false;
        timings.querySelector("summary").focus({preventScroll:true});
      }
      return;
    }
    const player = activePlayer();
    if(button.dataset.csGallery)return ClassScenes.gallery(player,canInspect(player,currentPrivateGameplayView()),button.dataset.csGallery);
    if (button.hasAttribute("data-open-stable")) return renderStable(player,true);
    if(!canInspect(player,currentPrivateGameplayView()))return;
    if(button.dataset.classPicker){
      await reviewClass(button.dataset.classPicker,player.id,button);
      return;
    }
    if(button.hasAttribute("data-ability-referee")){
      reviewDecision(button.closest("[data-ability-key]")?.dataset.abilityKey,player.id,button);
      return;
    }
    const picker = button.closest(".ability-picker")?.querySelector("[data-quick-picker]");
    if(!picker)return;
    const pick = picker.pick || {};
    if(button.hasAttribute("data-confirm-quick")){
      const item=SagaRouteEncounterEligibility.usableToken(state,player,"quick-ball-token");
      if(!item || !pick.target || !pick.release){
        picker.textContent="Quick Ball is unavailable. Review your inventory.";
        return;
      }
      const controls=picker.querySelectorAll("button");
      controls.forEach(b=>b.disabled=true);
      const label=button.textContent;
      button.textContent="Confirming Quick Ball…";
      try { await useRouteEncounterToken("quick-ball",item.id,pick.target,pick.release); }
      finally { button.textContent=label; controls.forEach(b=>b.disabled=false); }
      return;
    }
    const key=button.dataset.quickPick;
    if(key){
      if(key==="release")delete pick.owner;
      if(key!=="target")delete pick.target;
      pick[key]=button.value;
    }
    quickPicker(picker,player,pick);
    if(key)picker.querySelector('[data-quick-pick="'+key+'"][aria-pressed=true]')?.focus({preventScroll:true});
  });

  // Reading a reminder never opens a picker or creates an interaction.
  const appraisalKey = "class:collector.appraise-collection";
  const quickKey = "token:quick-ball-token";
  function personalRows(playerId) {
    const view = currentPrivateGameplayView();
    const status = view?.effectStatus;
    const player = state.players.find(p=>p.id===playerId);
    if (!player || !status || status.version!==backendSync.version || !canInspect(player,view)) return [];
    return status.byPlayer.find(entry=>entry.playerId===playerId)?.rows || [];
  }
  function decisionDetail(prompt) {
    const owner = prompt.currentActorPlayerId;
    const payload = prompt.pendingEvent?.payload;
    if (!owner || !payload || prompt.currentPriorityPlayerId || prompt.responsesAllowed) return "";
    const pending = payload.presencePending;
    if (prompt.type==="presence-choice" && pending?.playerId===owner && !pending.waiting && pending.kind!=="save-the-day") {
      const row = personalRows(owner).find(r=>r.key==="class:ace-trainer.untouchable" && r.status==="decision");
      if (row && row.remainingCharges===pending.count && pending.count>0) {
        const recipient = pending.presenceScope==="inventory" ? "your inventory" :
          pending.pokemonId || pending.pokemonIds || pending.presenceScope==="roster" ? "your Pokémon" : "your Trainer";
        return "Protect "+recipient+" or keep Presence for later. "+pending.count+" Presence left.";
      }
    }
    if (prompt.type==="insurance-choice" && !payload.backupSavePending) {
      const choice = payload.guardianPending || payload.insurancePending;
      const player = state.players.find(p=>p.id===owner);
      if (player && choice?.playerId===owner && !choice.waiting && choice.optional && choice.count>0 &&
          canInspect(player,currentPrivateGameplayView())) {
        if (payload.guardianPending && ['visit','remove-token','resolve-rite'].includes(payload.guardianResume?.command))
          return "Continue the Action without spending Guardian Angel.";
        const name = payload.guardianPending ? "Guardian Angel" : "Insurance Policy";
        return name+" · Protect up to "+choice.count+" or pass to keep your protection.";
      }
    }
    return "";
  }
  // Live status updates can arrive without the private picker payload. Only
  // fetch on an explicit review, and never install a different room revision.
  async function refreshChoices(view,playerId) {
    const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId;
    const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/player-view');
    if (!response.ok) return false;
    const data=await response.json(),choices=data.private;
    if (currentPrivateGameplayView()!==view || data.gameId!==gameId || data.viewer?.userId!==userId ||
        !data.viewer.controlledTrainerIds.includes(playerId) || data.version!==backendSync.version ||
        choices?.effectStatus?.version!==data.version) return false;
    acceptPrivateGameplayView({...view,classPickerVersion:data.version,effectStatus:choices.effectStatus,
      ...window.SagaTrackBAbilities?.refresh(choices),
      ...window.SagaTrackCAbilities?.refresh(choices),
      encounterExpert:choices.encounterExpert,typeCollector:choices.typeCollector,collectorPromotions:choices.collectorPromotions,
      blackbeltTrainingOptions:choices.blackbeltTrainingOptions,metamorphosisOptions:choices.metamorphosisOptions,
      beginnersGritOptions:choices.beginnersGritOptions,
      youngsterRewards:choices.youngsterRewards,starterTrialOptions:choices.starterTrialOptions,
      stickUps:choices.stickUps,
      ruinResearch:choices.ruinResearch,ninjaHazardPay:choices.ninjaHazardPay,soundKoReport:choices.soundKoReport,
      classLoanOptions:choices.classLoanOptions,secretRentalOptions:choices.secretRentalOptions,rentalStables:choices.rentalStables,
      helpingHandOptions:choices.helpingHandOptions,treasureIslandOptions:choices.treasureIslandOptions,sailorPassages:choices.sailorPassages,
      aromaRewardOptions:choices.aromaRewardOptions,encoreTraining:choices.encoreTraining,toxicCultivationOptions:choices.toxicCultivationOptions,
      oldFriendsOptions:choices.oldFriendsOptions,warStoriesOptions:choices.warStoriesOptions,sharedTechniqueOptions:choices.sharedTechniqueOptions,
      seasonalOptions:choices.seasonalOptions,stanceOptions:choices.stanceOptions,
      scientistLab:choices.scientistLab,ruinWorkshop:choices.ruinWorkshop,
      bitterFragranceOptions:choices.bitterFragranceOptions,rockSlide:choices.rockSlide,fusionWicked:choices.fusionWicked,
      massLiberation:choices.massLiberation,juggleOptions:choices.juggleOptions,
      abilityHex:choices.abilityHex,venomSealOptions:choices.venomSealOptions});
    return true;
  }
  function reviewDestination(entry,playerId) {
    // A Class form can be mounted on three pages. Only open this phase's
    // form for the current seat. No location or purchase command is issued.
    const phase=currentPhase();
    const preparation=phase==="start" && state.openingFlow?.stage==="pre-gym"
      && state.openingFlow.currentPlayerId===playerId && [entry.timing].flat().includes("preGym");
    if (phase==="action") return openActionAbility(entry,playerId);
    const rootId=preparation?"teambuilderView":{battle:"teambuilderView",shop:"shopView"}[phase];
    if (!rootId || (["shopping","endGym"].includes(entry.timing) && phase!=="shop")) return;
    openGlobalGameDestination("playerHub",phase==="shop"?"shop":"teambuilder");
    const form=document.getElementById(rootId)?.querySelector(entry.form);
    const details=form?.closest("details");
    if (!details || form.dataset.player!==playerId || state.activePlayerId!==playerId) return;
    details.open=true;
    const summary=details.querySelector("summary");
    summary.focus({preventScroll:true});
    summary.scrollIntoView({block:"start",behavior:"instant"});
    // The ribbon can wrap while a destination mounts. Correct a covered
    // heading on the first layout only, never during subsequent edits.
    requestAnimationFrame(()=>{
      if(document.activeElement===summary && summary.getBoundingClientRect().top <
          document.getElementById("gameClientHeader")?.getBoundingClientRect().bottom)
        summary.scrollIntoView({block:"start",behavior:"instant"});
    });
  }
  function openRefereeChoice(prompt,playerId,key) {
    selectLiveClassAbility(prompt,playerId,key);
    liveRefereeSetScreen("play");
    if (state.liveRefereeCollapsed) openGameShellAction("live-referee");
    else renderLiveRefereePanel();
  }
  function reviewDecision(key,playerId,button) {
    if (!personalRows(playerId).some(row=>row.key===key && row.status==="decision")) return;
    if (key==="class:bug-catcher.metamorphosis" || manual.some(item=>item.key===key&&(item.copyMode||item.decisionFocus)))
      return reviewClass(key,playerId,button,"decision");
    openRefereeChoice(getCurrentLivePrompt(),playerId,key);
  }
  document.addEventListener('click',async event=>{
    const button=event.target.closest?.('#classGallery[open] [data-cs-review]');
    if(!button)return;
    const player=activePlayer();
    if(!canInspect(player,currentPrivateGameplayView()))return;
    button.closest('dialog')?.close();
    await reviewClass(button.dataset.csReview,player.id,document.querySelector('#sheetAbilities [data-cs-gallery]')||button);
  });
  async function reviewClass(key,playerId,button,status="ready") {
    const entry = manual.find(item=>item.key===key);
    const view=currentPrivateGameplayView();
    if (key===islandKey && islandGuide(personalRows(playerId).find(row=>row.key===key),playerId)) status="waiting";
    if (!entry || !view || !personalRows(playerId).some(r=>r.key===key && r.status===status)) return;
    if (key==="class:ruin-maniac.workshop" && !pokemonBuildDataReady()) {
      // The Shop mounts the recipe form only after its move categories load.
      button.disabled=true;
      try { await ensurePokemonBuildDataLoaded({renderOnLoad:false}); }
      finally { button.disabled=false; }
      if (currentPrivateGameplayView()!==view || !button.isConnected) return;
      if (!pokemonBuildDataReady()) return alert("Workshop moves couldn't load. Please try again.");
    }
    if (view.classPickerVersion!==backendSync.version) {
      button.disabled=true;
      let refreshed=false;
      try { refreshed=await refreshChoices(view,playerId); }
      catch { /* The current choice must remain closed on a failed read. */ }
      finally { button.disabled=false; }
      if (!refreshed) {
        if (currentPrivateGameplayView()===view) alert("The choices changed or could not be loaded. Refresh the game and try again.");
        return;
      }
      if (!button.isConnected) return;
    }
    const prompt = getCurrentLivePrompt();
    const row=personalRows(playerId).find(r=>r.key===key);
    if (entry.copyMode || (entry.decisionFocus && status==="decision")) {
      if (row?.status!==status || (entry.copyMode&&!row.copyStep) || button.hasAttribute('data-modifier-source')) return;
      if (state.activePlayerId!==playerId) {
        if (!await switchActivePlayer(playerId)) return;
        render();
      }
      return window.SagaTrackCAbilities.reviewReferee(entry,playerId,row,()=>openRefereeChoice(getCurrentLivePrompt(),playerId,key));
    }
    if (button.hasAttribute('data-modifier-source') && !personalRows(playerId).some(r=>
        r.key==='class:rival.dirty-tricks'&&r.status==='ready'&&r.modifierSources?.includes(key))) return;
    // A stance follow-up already owns this prompt. Review may only focus that exact choice.
    const stanceReview = entry.focus && prompt.pendingEvent?.sourceType==='stance-choice' &&
      prompt.pendingEvent.actorPlayerId===playerId && currentPrivateGameplayView()?.stanceOptions?.some(option=>
        option.playerId===playerId && option.choiceId===prompt.pendingEvent.id &&
        key==='class:snowboarder-skier.'+option.ability);
    // A roll already in progress is the trigger for these private Referee controls.
    // Only focus an existing offer. Never start another Action or bypass response priority.
    const reviewRoll=entry.focus && entry.rollOffer?.(currentPrivateGameplayView(),playerId);
    const formatLock=key==='class:painter.sketch-training'&&prompt.pendingEvent?.sourceType==='format-team-choice'&&
      row?.formatChoiceId&&row.formatChoiceId===prompt.pendingEvent.id;
    if ((prompt.pendingEvent&&!stanceReview&&!formatLock) || prompt.responsesAllowed || prompt.currentPriorityPlayerId ||
        (prompt.turn?.resolving&&!stanceReview&&!reviewRoll&&!entry.reviewRoute&&!(entry.routeChoice&&row?.routeResultId)&&!(entry.page==='routes'&&row?.routeOpportunityId)&&
          !(entry.visitLocation&&row?.visitSessionId)) ||
        row?.status!==status || (status==="waiting" && !islandGuide(row,playerId))) {
      renderLiveRefereePanel();
      return;
    }
    if (state.activePlayerId!==playerId) {
      if (!await switchActivePlayer(playerId)) return;
      render();
    }
    if (entry.reviewDestination) return window.SagaTrackAAbilities.reviewDestination(playerId,entry);
    if (entry.reviewRoute || (entry.routeChoice&&row?.routeResultId)) return window.SagaTrackAAbilities.reviewRoute(playerId,personalRows(playerId).find(r=>r.key===key));
    if (entry.battleReview || entry.actionReview || entry.rosterReview || entry.visitLocation) return window.SagaTrackCAbilities.review(entry,playerId,row);
    if (entry.page) return window.SagaTrackBAbilities.review(entry,playerId,row);
    if (entry.form) return reviewDestination(entry,playerId);
    openRefereeChoice(prompt,playerId,key);
    if (status==="decision") return;
    // Another mandatory decision can have taken over the stage. Never skip it.
    const panel=document.getElementById("liveRefereePanel");
    if (entry.open) {
      if (!liveClassPrompt(prompt)) entry.open(playerId);
    } else if (entry.focus) {
      let control=panel?.querySelector(entry.focus);
      if(key==="class:birdkeeper.flock-bonus"){
        const offer=currentPrivateGameplayView()?.flockAcquisitionOffers?.find(o=>o.playerId===playerId);
        control=offer&&Array.from(panel?.querySelectorAll(entry.focus)||[]).find(button=>
          button.dataset.player===playerId && button.dataset.source===offer.sourceId &&
          button.dataset.pokemon===offer.pokemonId && button.dataset.acquisitionChoice==="take");
      }
      if (control && liveRefereeControlledPlayerId(prompt)===playerId) {
        control.focus({preventScroll:true});
        control.scrollIntoView({block:"nearest"});
      }
    } else {
      const launcher=panel?.querySelector(entry.selector);
      if(launcher?.getAttribute('aria-pressed')!=='true')launcher?.click();
    }
  }
  function reminders(prompt,live=false,classChoices) {
    if (!["action-turn","phase-control"].includes(prompt.type) || prompt.pendingEvent ||
        prompt.currentPriorityPlayerId || prompt.responsesAllowed) return [];
    if (!currentPrivateGameplayView()?.effectStatus?.byPlayer?.length) return [];
    const playerId = liveRefereeControlledPlayerId(prompt);
    const rows = personalRows(playerId);
    // Only external forms lack their own native Referee controls.
    const options = manual.filter(item=>!item.sheetOnly&&item.key!=='class:rival.dirty-tricks'&&(!live || (item.form && item.page !== 'training')) && (!classChoices || classChoices.includes(item.key)) &&
      rows.some(r=>r.key===item.key && (r.status==="ready" || (!classChoices && islandGuide(r,playerId)) || (classChoices && r.status==="decision")) &&
        (!prompt.turn?.resolving || (item.copyMode&&r.copyStep) || item.reviewRoute || (item.routeChoice&&r.routeResultId) || (item.focus&&item.rollOffer) || (item.page==='routes'&&r.routeOpportunityId) ||
          (item.visitLocation&&r.visitSessionId))))
      .map(item=>{
        let label=item.name;
        if (item.key===islandKey) {
          const row=rows.find(r=>r.key===islandKey);
          const offer=currentPrivateGameplayView().treasureIslandOptions?.find(o=>o.playerId===playerId);
          if (row?.routeResultId) label="Find a Passage";
          else if (offer?.options) label="Treasure Island · Choose Pokémon";
          else if (offer) {
            const count=new Set((offer.plates||[]).map(p=>p.type)).size;
            label+=count>=3 ? " · Ready" : " · "+count+"/3 types";
          }
        }
        return {key:item.key,label,required:item.requiredReward};
      });
    const action = !classChoices && !prompt.turn?.resolving && prompt.type==="action-turn" && prompt.phase==="action";
    if (action && rows.some(r=>r.key===appraisalKey && r.status==="ready") &&
        currentPrivateGameplayView().appraisals?.some(o=>o.playerId===playerId && o.records?.length))
      options.push({key:appraisalKey, label:"Appraise Collection"});
    if (action && rows.some(r=>r.key===quickKey && r.status==="choose"))
      options.push({key:quickKey, label:"Quick Ball"});
    return options.map(item=>({...item,playerId}));
  }
  function battleAbilityButtons(prompt,playerId) {
    const choices=playerAgendaTask(prompt).classChoices;
    const items=reminders(prompt,false,choices).filter(item=>item.playerId===playerId);
    const status=new Map(personalRows(playerId).map(row=>[row.key,row]));
    const rules=manual.filter(entry=>status.has(entry.key) && entry.rule).map(entry=>{
      const when=[entry.timing].flat().map(t=>timings[t]).filter(Boolean).join(' · ');
      const row=status.get(entry.key);
      return '<p><b>'+escapeHtml(entry.name)+'</b> · '+escapeHtml([when,labels[row.status]].filter(Boolean).join(' · '))+
        SagaAbilityGuide.line(SagaAbilityGuide.classGuide(entry))+escapeHtml(entry.rule)+'</p>';
    }).join('');
    return {buttons:reminderButtons(prompt,true,items).join(''),rules:rules?'<details><summary>Class timing and triggers</summary>'+rules+'</details>':''};
  }
  function requiredRewards(prompt) {
    return reminders(prompt).filter(item=>item.required);
  }
  function reminderButtons(prompt, live=false,items=reminders(prompt,live)) {
    const ordered=live ? [...items.filter(item=>item.required),...items.filter(item=>!item.required)] : items;
    return ordered.map(({key,label,playerId,required})=>{
      const attrs = 'data-review-ability="'+escapeHtml(key)+'" data-review-seat="'+escapeHtml(playerId)+'"';
      if (live) return liveRefereeChoiceButtonMarkup({
        label:(required?"Collect ":"")+label+" ›",variant:required?"primary":"ghost",
        note:key.startsWith("class:") && !required ? manual.find(entry=>entry.key===key)?.rule : "",
        attrs:attrs+' aria-label="Open '+escapeHtml(label)+' choices'+(required?' before advancing':'')+'"'
      });
      return '<button type="button" class="ghost-button" '+attrs+'>'+escapeHtml(label)+'<span aria-hidden="true">›</span></button>';
    });
  }
  function renderReminders(prompt, task) {
    const anchor = document.getElementById("agendaOpen")?.closest(".agenda-task");
    if (!anchor) return;
    let section = document.getElementById("agendaAbilities");
    const show = task.allowOptionalAbilities || ["actionPhase","teambuilder","battlePhase","shop"].includes(task.link);
    const items = show || task.classChoices ? reminders(prompt,false,task.classChoices) : [];
    if (!items.length) {
      section?.remove();
      return;
    }
    if (!section) {
      section = document.createElement("section");
      section.id = "agendaAbilities";
      section.setAttribute("aria-label","Ability choices");
      anchor.after(section);
    }
    const group=(title,rows)=>rows.length ? '<strong>'+title+'</strong>'+reminderButtons(prompt,false,rows).join("") : "";
    const html = task.classChoices ? group("Class choices",items) :
      group("Before advancing",items.filter(item=>item.required)) +
      group(prompt.phase==="action"?"Optional this Action Phase":"Optional now",items.filter(item=>!item.required));
    if (section.signature!==html) {
      section.innerHTML = html;
      section.signature = html;
    }
  }
  document.addEventListener("click", async event=>{
    const button = event.target.closest?.("#agendaAbilities [data-review-ability], #battleEffectChoices [data-review-ability], #liveRefereePanel [data-review-ability]");
    if (!button) return;
    const {reviewAbility:key,reviewSeat:playerId} = button.dataset;
    const prompt = getCurrentLivePrompt();
    const choices=button.closest("#agendaAbilities, #battleEffectChoices") && playerAgendaTask(prompt).classChoices;
    if (!reminders(prompt,false,choices).some(r=>r.key===key && r.playerId===playerId)) {
      renderLiveRefereePanel();
      return;
    }
    if (manual.some(item=>item.key===key)) {
      document.getElementById("phaseAgendaPanel").classList.add("hidden");
      document.getElementById("phaseAgendaToggle").setAttribute("aria-expanded","false");
      if (choices && personalRows(playerId).some(row=>row.key===key && row.status==="decision"))
        reviewDecision(key,playerId,button);
      else reviewClass(key,playerId,button);
      return;
    }
    if (state.activePlayerId!==playerId && !await switchActivePlayer(playerId)) return;
    openAbilityPicker(key);
  });

  // Inspecting a stack never selects a copy, claims priority or declares a Token.
  // Look up the owner's current choices only when the detail view is opened.
  function inventoryUse(player,item,definition) {
    if (isLegacyTicket(item)) return {hint:"Spend in Routes → Legacy Access."};
    if (isGameCornerToken(item)) return {hint:"Use at Game Corner."};
    if (item.type==="SHARD") return {hint:"Craft with Shards in Workshop."};
    if (!itemIsTokenLike(item)) {
      const blocked=item.copies.reduce((n,copy)=>n+Number(copy.quantity??1)-SagaFullyParalyzedAccess.availableQuantity(state,player.id,copy),0);
      if (blocked) return {hint:"Fully Paralyzed blocks "+blocked+" of "+item.count+" this Gym."};
      if (item.type==="TM") return {hint:"Choose this move in Team for an eligible Pokémon."};
      return {};
    }
    if (!currentProfileCanControlPlayer(player)) return {hint:"Only the controlling Trainer can review available plays."};
    if (!definition) return {hint:"No Live Referee action is listed for this Token."};
    const reasons=[];
    for (const copy of item.copies) {
      const availability=tokenInventoryRuntime.itemAvailability(copy,{...tokenInventoryRuntimeContext(),playerId:player.id});
      if (!availability.ok) reasons.push((tokenInventoryRuntime.frozen(state,copy)&&item.copies.length>1?'Copy '+(item.copies.indexOf(copy)+1)+' · ':'')+availability.reason);
      else if (copy.reserved) reasons.push("Reserved for another choice.");
      else if (copy.consumed || copy.status==="unavailable" || Number(copy.quantity??1)<1) reasons.push("Unavailable.");
    }
    const notes=[...new Set(reasons)].join(" ");
    if (reasons.length===item.copies.length) return {hint:notes};
    const use=tokenDestination(player,definition);
    return {...use, hint:[notes && reasons.length+" of "+item.copies.length+" copies unavailable. "+notes,use.hint].filter(Boolean).join(" ")};
  }

  function tokenDestination(player,definition) {
    const id=definition.id;
    if (controlTokenEffects.tokenEmbargoActive(state)) return {hint:"Token Embargo prevents consumable Token activation until End Shopping."};
    if (controlTokenEffects.playerHasEmbargo(state,player.id)) return {hint:"Embargo prevents Token use until Gym End."};
    if (id==="quick-ball-token") {
      const option=personalRows(player.id).find(row=>row.key===quickKey);
      if (option?.status==="choose") return {button:"Review encounters",review:()=>openAbilityPicker(quickKey),
        hint:"Review both encounters first. Confirming releases yours even if the theft is stopped."};
      return {hint:option?.reason || "Review Quick Ball in Routes during the Action Phase."};
    }
    if (id==="reroll-token" && pendingRerollTargets().length)
      return {button:"Review results",review:()=>openRerollTargetModal(player.id)};
    if (definition.family==="Encounter" && id!=="reroll-token")
      return {hint:"Use in Routes during the Action Phase."};
    const prompt=getCurrentLivePrompt();
    const access=liveRefereeControlAccess(prompt);
    if (access.controlledPlayerId!==player.id || !access.allowed)
      return {hint:"Wait until Live Referee gives you priority."};
    if (currentProvisionalDeclaration() || (!prompt.pendingEvent && activeArenaTrapCustomizationStatus()))
      return {hint:"Finish the current Live Referee decision first."};
    // Inspect saved revisions without initializing or reconciling battle state.
    const battle=provisionalDeclarationRuntime.phaseStateRecord(state)?.battlePhase;
    const {groups,blockedGroups}=getUsableEffectsForContext({
      playerId:player.id, definitionId:id,
      activeOperation:battle?.revisionOperations?.find(row=>row.status==="WAITING_FOR_REVISIONS") || null,
      pendingRevision:battle?.revisionWindows?.find(row=>row.status==="open") || null
    });
    if (!groups.length) return {hint:id==="reroll-token" ? "Use on an eligible pending result before accepting it." :
      blockedGroups[0]?.usability.reason || "This Token has no available play right now."};
    const group=groups[0];
    return {button:"Review in Live Referee",
      hint:prompt.pendingEvent ? "Review your response before confirming." : "Review opens the Token list. Choose the Token there to start.",
      review() {
        if (state.liveRefereeCollapsed) openGameShellAction("live-referee");
        liveRefereeSetScreen(prompt.pendingEvent ? "play" : "tokens");
        const choice=[...els.liveRefereePanel.querySelectorAll("[data-live-referee-effect-pick]")]
          .find(button=>button.dataset.liveRefereeEffectPick===group.name);
        if (choice) {
          choice.scrollIntoView({block:"nearest"});
          choice.focus({preventScroll:true});
        } else focusRefereeDecision();
      }};
  }

  function bindInventoryEntry(row,player,item,product,unit,name) {
    const definition=liveRefereeInventoryTokenContract(item);
    const tm=item.type==="TM";
    const kind=tm ? "TM" : definition?.family || (item.type==="SHARD" ? "Shard" : item.type==="TOKEN" ? "Token" : "Item");
    const description=definition?.rulesText || (item.type==="ITEM" && importedItemReference(item.name)?.description)
      || product?.description || item.description || staticShopChoiceDefinitionByName(item.name)?.note || "";
    const summary=[item.count+" owned",unit && unit+" each"].filter(Boolean).join(" · ");
    const warning=item.purgeCount ? item.purgeCount+" marked for Inventory Purge at Gym End." : "";
    row.classList.add("actionable-row");
    row.tabIndex=0;
    row.title=[name,kind,tm && product?.type,summary,warning,description].filter(Boolean).join("\n");
    row.setAttribute("role","button");
    row.setAttribute("aria-label",name+", "+summary+(warning?", "+warning:"")+", view details");
    row.setAttribute("aria-controls","pokemonActionMenu");
    row.setAttribute("aria-expanded","false");
    function inspect(event) {
      if (event.type==="keydown" && !["Enter"," "].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (player!==activePlayer() || !row.isConnected) return;
      closePokemonActionMenu();
      const menu=els.pokemonActionMenu;
      const use=inventoryUse(player,item,definition);
      const info=document.createElement("section");
      info.className="collection-detail-info";
      info.tabIndex=0;
      info.setAttribute("aria-label",name);
      const line=(tag,value)=>{
        const node=document.createElement(tag);
        node.textContent=value;
        info.append(node);
        return node;
      };
      line("small",kind+" · "+summary);
      line("strong",name);
      const stats=line("span","");
      const brief=definition && responseConsequences.get(definition.id);
      const rule=line("span",brief || description);
      if (brief && description && description!==brief) {
        const more=document.createElement("details");
        const title=document.createElement("summary");
        title.textContent="Full effect";
        more.append(title,description);
        info.append(more);
        more.addEventListener("toggle",()=>{ if (info.isConnected) positionCollectionMenu(row); });
      }
      if (warning) line("b",warning);
      const hint=line("span",use.hint || "");
      hint.className="inventory-guidance";
      menu.append(info);
      const button=(label,handle)=>{
        const action=document.createElement("button");
        action.type="button";
        action.textContent=label;
        action.addEventListener("click",e=>{ e.stopPropagation(); handle(); });
        menu.append(action);
        return action;
      };
      button("Close",()=>{
        closePokemonActionMenu();
        row.focus({preventScroll:true});
      });
      if (use.review) {
        const review=button(use.button,()=>{
          if (!row.isConnected || !review.isConnected || player!==activePlayer()) return;
          const latest=inventoryUse(player,item,definition);
          if (!latest.review || latest.button!==use.button) {
            hint.textContent=latest.hint || "This choice changed. Open the entry again.";
            review.disabled=true;
            info.focus({preventScroll:true});
            return;
          }
          closePokemonActionMenu();
          latest.review();
        });
        review.dataset.inventoryReview="";
      }
      row.setAttribute("aria-expanded","true");
      row.setAttribute("data-detail-open","");
      menu.classList.add("inventory-detail");
      menu.setAttribute("aria-label","Inventory details");
      showCollectionMenu(row,info,event);
      if (tm) {
        stats.textContent=product?.type || "";
        if (!description) rule.textContent="Loading move details…";
        ensurePokemonBuildDataLoaded({renderOnLoad:false}).then(()=>{
          if (!info.isConnected) return;
          const move=shopTmMoveData(product || {name:item.name,type:"Unknown"});
          stats.textContent=[move.type!=="Unknown" && move.type, move.category || product?.category,
            move.power && move.power+" BP", Number.isFinite(move.accuracy) && move.accuracy+"%", move.pp && move.pp+" PP"].filter(Boolean).join(" · ");
          rule.textContent=move.shortDesc || move.desc || move.effect || move.description || description || "Move details unavailable.";
          positionCollectionMenu(row);
        });
      }
    }
    row.addEventListener("click",inspect);
    row.addEventListener("keydown",inspect);
  }

  function openAbilityPicker(key) {
    const launcher = document.getElementById("liveRefereeLauncher");
    if (launcher.getAttribute("aria-expanded")==="true") launcher.click();
    document.getElementById("phaseAgendaPanel").classList.add("hidden");
    document.getElementById("phaseAgendaToggle").setAttribute("aria-expanded","false");
    selected.sheet = "abilities";
    filters.timing = filters.availability = "all";
    document.querySelector('[data-game-ribbon="sheet"]').click();
    sync();
    const picker = root().querySelector('[data-ability-key="'+key+'"] .ability-picker');
    const summary = picker?.querySelector("summary");
    if (!summary) return;
    if (!picker.open) summary.click();
    summary.focus({preventScroll:true});
    picker.closest("article").scrollIntoView({block:"start"});
  }

  function classPreview(id) {
    const row = pilots.find(p=>p.key==="class:"+id);
    if (!row) return "";
    return '<small>'+escapeHtml([row.timing].flat().map(t=>timings[t]).join(" · "))+'</small>'+
      SagaAbilityGuide.line(SagaAbilityGuide.classGuide(row))+'<p>'+escapeHtml(row.rule)+'</p>';
  }
  window.SagaPlayerSheet = { update, sync, classPreview, battleAbilityButtons, decisionDetail, reminders, reminderButtons, renderReminders, requiredRewards, bindInventoryEntry,
    get sortMode() { return sortMode; } };
})();
