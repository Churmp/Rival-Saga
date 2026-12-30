(function(root){
  'use strict';
  const registry=typeof module==='object'?require('../class-copy-registry'):root.SagaClassCopyRegistry;
  const entries=[];
  function add(id,timing,rule,page,selector){
    const key='class:'+id;
    const entry={key,name:registry[id].name,timing:timing.split(' '),rule};
    if(timing==='acquisition'||['firebreather.flame-act','birdkeeper.shared-movepool','mechanic.iron-ball-supply','mechanic.overload-loop',
      'snowboarder-skier.frost-counters','snowboarder-skier.cold-front','snowboarder-skier.powder-trail',
      'hiker.trail-experience','hiker.field-work','hiker.random-find','hiker.old-trail'].includes(id))entry.showPassiveReason=true;
    if(id==='dragon-tamer.dragon-trial')entry.requiredReward=true;
    if(page==='referee')entry.focus=selector;
    else if(page==='picker')entry.selector=selector;
    else if(page)Object.assign(entry,{page,form:selector});
    entries.push(entry);
  }
  add("firebreather.flame-act","teamLock","Lock one or two Fire or Fighting Pokémon to receive one Flame Orb Curse. Three or more earn three Curses. Each Pokémon counts once.");
  add("firebreather.will-o-wisp","acquisition","Gain Will-O-Wisp permanently when you obtain this Class.");
  add("firebreather.smoke-signal","sabotage","Once per Gym, regain your Flame Orb Curse if another Trainer’s protection prevents it. After the refund, you cannot use any more Curses during this Sabotage.");
  add("firebreather.feed-the-flame","battle","After battle, count holders of your cursed Flame Orbs. Earn a level at one, an Egg Move at two and Incinerate Tokens at three and five.","referee","[data-feed-field], [data-feed-confirm]");
  add("firebreather.burn-payout","battle","Report distinct species burned during battle. Each confirmed species earns $200.","referee","[data-burn-species]");
  add("engineer.thunder-wave","acquisition","Gain Thunder Wave permanently when you obtain this Class.");
  add("engineer.live-wire","teamBuild","Every party member can select Volt Switch while Live Wire is active.");
  add("engineer.current-transfer","teamBuild teamLock sabotage teamPreview","Move one eligible effect between owned Electric or Steel types. After lock, only nerfs can move. Contracts stay bound.","team","[data-current-transfer-panel]");
  add("engineer.volt-switch","rivalBattles","Once per Gym before your battle, replace a party member with a legal Electric or Steel type from your roster.","party","[data-swap-command=volt-switch]");
  add("engineer.paralysis-bounty","battle","Report each distinct opposing Pokémon you paralyzed. Earn $200 for each confirmed target.","referee","[data-bounty-pokemon]");
  add("engineer.fully-paralyzed","battle","Choose a Pokémon, Item, TM and Token from each defeated Trainer to disable during the Gym after resolution.","referee","[data-paralysis-resource]");
  add("birdkeeper.heavy-duty-boots","acquisition","Gain Heavy-Duty Boots when you obtain this Class.");
  add("birdkeeper.fly","action","On a Route, release two Flying types to reveal up to four residents. Take up to two. A third release rerolls the options.","routes","[data-fly-route]");
  add("birdkeeper.flock-bonus","trigger","Once per Gym, when you obtain a Flying type, you may add another random Flying type up to the Gym’s natural tier.","referee","[data-command=acquisition-flock]");
  add("birdkeeper.shared-movepool","teamBuild","Flying Pokémon share moves from your three most recently obtained Flying Pokémon. Reacquiring a donor moves it to the front. You must own any shared TM.");
  add("mechanic.iron-ball-supply","teamBuild","Gain one Iron Ball Curse at the start of Battle Phase.");
  add("mechanic.steel-spark","trigger","Your first Steel or Fire acquisition each Gym grants a free Route encounter. Finish the current reward first.","spark","#steelSparkOpen");
  add("mechanic.overload-loop","battle","If a Pokémon brought to battle had an Iron Ball Curse, you may use Scrap Metal again.");
  add("mechanic.salvage-market","shopping","During Shopping, add Items, TMs or Tokens to the sale order for half value.","sale","[data-shop-sale-kind=salvage]");
  add("snowboarder-skier.frost-counters","trigger","Each rival can hold up to three of your Frost Counters. Placing a counter causes no harm by itself.");
  add("snowboarder-skier.cold-front","action","In Snowboarder stance, sharing an Action location gives that rival one Frost Counter once per Gym, in either visit order.");
  add("snowboarder-skier.powder-trail","battle","At the end of Battle Phase in Skier stance, each rival you defeated this Gym gains one Frost Counter.");
  add("snowboarder-skier.cold-tax","action teamBuild shopping","After switching to Snowboarder, collect $250 per Frost Counter from each affected rival.","referee","[data-stance-action=cold-tax]");
  add("snowboarder-skier.downhill-target","action teamBuild shopping","After switching to Skier, choose a rival. Your team gains one level per remaining Frost Counter when battling them this Gym.","referee","[data-stance-action=downhill-target]");
  add("snowboarder-skier.permafrost","action teamBuild shopping","After resolving or skipping your stance effect, spend three Frost Counters on a rival to freeze one ability until their Class changes.","referee","[data-freeze-rival], [data-freeze-picker] [data-stance-action=skip]");
  add("dragon-tamer.dragon-calling","action","Once per Gym, pay $2,000 on a Route to choose from a separate Dragon or Flying encounter pool.","routes","[data-dragon-call],[data-dragon-pick]");
  add("dragon-tamer.badge-offering","teamBuild","Consume one Badge for three tiers of support on a Dragon slot. Lose the boost if the slot stops holding a Dragon. Forfeit Gym completion and battle Badge awards.","team","[data-badge-slot]");
  add("dragon-tamer.dragons-presence","teamBuild","Choose a rival’s exact Active Pokémon and one public Haze-eligible buff to suppress through battle.","team","[data-dragon-tamer]");
  add("dragon-tamer.dragon-trial","endGym","If at least two Dragons each scored four KOs, every qualifying Dragon gains three levels and a legal Egg Move of your choice.","shop","[data-trial-command=dragon-trial]");
  add("dragon-tamer.ancient-roar","teamLock sabotage teamPreview rivalBattles","Once per Gym, choose another legal replacement for a rival’s post-lock party swap. The outgoing Pokémon stays fixed.","party","[data-roar-pick]");
  add("fairy-tale-girl.vow-of-silence","teamBuild","Once per Gym, Silence one of your Active Pokémon for two Gyms, even if it stays on the bench.","team","#fairyTalePanel");
  add("fairy-tale-girl.silencing-aura","trigger","After an attached buff resolves, you may Silence its recipient. Transformation rewards and source-derived benefits do not trigger Aura.","team","#fairyTalePanel");
  add("fairy-tale-girl.fairy-tale-transformation","trigger","When an owned Pokémon becomes newly Silenced, choose a permanent Normal or Fairy Move and a legal Ability ending in -ate or -ize.","team","#fairyTalePanel");
  add("fairy-tale-girl.curtain-call","teamPreview","Parting Shot cleanses one eligible outgoing Curse before the swap. Silence then targets the actual incoming Pokémon.");
  add("hiker.random-find","gymStart","Gain a random Item at Gym opening.");
  add("hiker.old-trail","action","Your first Route Action each Gym reveals up to three undiscovered permanent residents to everyone and grants one Extra Encounter Token.");
  add("hiker.field-work","trigger","Earn $250 for every Trail Counter gained.");
  add("hiker.trail-experience","trigger","Earn a counter per Rock or Ground acquisition and per pair of novel acquisitions. Each counter adds 50 shared party EVs.");
  add("hiker.trailside-trading","shopping","Sell Items at half price. Spend a Trail Counter for full price and check your remaining EV allocation.","sale","[data-shop-sale-kind=trail]");
  add("parasol-lady.forecast-pairing","teamBuild","Spend $3,000 per temporary weather Move or Ability. Choose up to two different Pokémon per Gym.","team","[data-ft-panel=pair]");
  add("parasol-lady.forecast-transfer","endGym","Release both Pairing recipients and pay $5,000 to permanently teach one selection to another eligible Pokémon.","shop","[data-ft-panel=transfer]");
  add("parasol-lady.open-forecast","gymStart","Choose a rolled Modifier slot and compare it with a different roll of the same rarity. Keep either result.","referee","[data-opening-flow=forecast-roll],[data-opening-flow=forecast-keep],[data-opening-flow=forecast-lucky],[data-opening-flow=forecast-first]");
  add("parasol-lady.castform-forecast","battle","Choose one owned Castform to gain two levels per unique weather condition across your battles this Gym.","referee","[data-forecast-target]");
  add("parasol-lady.weather-ball-coverage","teamBuild","Every party member can select Weather Ball while Weather Ball Coverage is active.");
  add("parasol-lady.weather-institute","acquisition","Gain Rain Dance, Sunny Day, Sandstorm and Snowscape. Receive $2,000 for each already owned.");
  add("parasol-lady.forecast-partner","acquisition","Gain a Castform when you obtain this Class.");
  add("sailor.smuggled-technique","teamBuild","Equip a Plate or Silk Scarf to teach one matching Move this battle. Apex and Forbidden limits apply. The committed Item is consumed at Gym end unless canceled.","team","#teambuilderView section.teambuilder-inspector");
  add("sailor.maroon","sabotage","Release five Pokémon with five distinct chosen natural types. Matching Pokémon lose effective EVs for the Battle Phase unless protected.","picker","[data-maroon-open]");
  add("sailor.life-on-the-seas","action","On your first ordinary Route encounter, choose a Heading. A matching result earns its Plate or Silk Scarf for Normal.","routes","[data-voyage]");
  const packages=typeof module==='object'?require('../class-type-package'):root.SagaClassTypePackage;
  for(const id of Object.keys(registry).filter(id=>id.includes('.type-package-'))){
    const [primary,secondary]=packages.packageTypes[registry[id].className];
    add(id,'action',`Release two ${primary}- or ${secondary}-type Pokémon. Teach another Pokémon a permanent ${primary} Move or a listed or inherited Ability. Training costs $5,000 for ${primary} types and $7,500 otherwise. Each listed Ability is available once per Class acquisition. Inheritance preserves that use.`,'training','[data-package-training]');
  }
  if(typeof module==='object'){module.exports=entries;return;}

  // Only open navigation, never click a choice, confirmation or selected slot.
  function review(entry,id,row){
    if(id!==state.activePlayerId)return;
    const {page,form}=entry;
    if(page==='spark'){
      const offer=currentPrivateGameplayView()?.steelSpark?.find(o=>o.playerId===id);
      if(!offer||!['choose-route','encounter'].includes(offer.status))return;
      // Rebind the launcher to the refreshed private offer before opening the existing dialog.
      root.VictoryRoadMigrationUI.renderSteelSpark(activePlayer());
      document.querySelector(form)?.click();
      const dialog=document.querySelector('#steelSparkDialog[open]');
      if(dialog?.dataset.player!==id)return;
      const choice=dialog.querySelector('[data-migration-route], [data-migration-draw], [data-v2-route-acquire]');
      choice?.focus({preventScroll:true});
      choice?.scrollIntoView({block:'nearest'});
      return;
    }
    const pending=page==='routes'&&row?.routeOpportunityId;
    if(pending){
      const series=state.series,phase=state.v2?.actionPhaseBySeriesId?.[series];
      const action=v2FindRouteActionOrOperation(phase||{actions:[]},series,row.routeActionId);
      const {route,opportunity}=v2FindOpportunity(state.v2?.routeEncounterBySeriesId?.[series]||{},pending);
      if(!action||action.playerId!==id||Number(action.gym)!==Number(state.gym)||action.opportunityId!==pending||
          opportunity?.playerId!==id||opportunity.status!=='pending')return;
      if(legacyAccessVisible()&&!legacyAccessSession())legacyAccessView='';
      v2SetSelectedActionDestination('routes');
      Object.assign(v2RouteWorkspaceState(),{selectedActionId:action.type==='extra-encounter-token'?'extra-encounter':'encounter',
        screen:'route-detail',activeActionId:row.routeActionId,activeOpportunityId:pending,selectedRouteNumber:route.routeNumber});
      state.routeUiState.activeRouteActionIdBySeriesId[series]=row.routeActionId;
    }else if(page==='routes'){
      if(legacyAccessVisible()&&!legacyAccessSession())legacyAccessView='';
      v2SetSelectedActionDestination('routes');
      const workspace=v2RouteWorkspaceState();
      if(!workspace.activeOpportunityId)Object.assign(workspace,{screen:'route-list',selectedActionId:'encounter',
        selectedRouteNumber:workspace.selectedRouteNumber||1});
    }
    if(page==='training'){
      const offer=currentPrivateGameplayView()?.typePackageTraining?.find(o=>o.playerId===id&&o.className===registry[entry.key.slice(6)].className);
      if(!offer||getCurrentLivePrompt().pendingEvent||liveRefereeControlledPlayerId()!==id)return;
      openCurrentRefereeDecision();
      const panel=Array.from(document.querySelectorAll('#liveRefereePanel '+form)).find(el=>el.dataset.packageTraining===offer.acquisitionId&&el.dataset.trainingPlayer===id);
      if(!panel)return;
      const menu=panel.closest('.ref-inventory-class');
      if(menu)menu.open=true;
      panel.open=true;
      const summary=panel.querySelector('summary');
      summary?.focus({preventScroll:true});
      summary?.scrollIntoView({block:'center',behavior:'instant'});
      return;
    }
    const actions=page==='routes';
    if(entry.key==='class:sailor.smuggled-technique'){
      // Keep the selected party slot. Focusing a Move input directly would save a draft.
      const build=existingTeamBuildDraftForPlayer(id);
      const slot=build?.slots?.[selectedTeamBuildSlotIndex(id,build)];
      const pokemon=slot&&teambuilderPokemonForSlot(slot,id);
      const equipped=pokemon&&SagaTeamRuleContext.smuggledAccess(state,activePlayer(),pokemon,slot);
      setTeambuilderInspector(id,{mode:!pokemon?'pokemon':equipped?'moves':'item'});
    }
    if(actions)openGlobalGameDestination('actionPhase');
    else if(page==='team')openGlobalGameDestination('playerHub','teambuilder');
    else if(page==='party')openGlobalGameDestination('battlePhase');
    else if(page==='shop'||page==='sale')openGlobalGameDestination('playerHub','shop');
    if(id!==state.activePlayerId)return;
    // The Team Builder summary observer replaces Badge buttons during navigation.
    if(form==='[data-badge-slot]'){
      queueMicrotask(()=>{
        const slot=document.querySelector('#badgeOfferingPanel [data-badge-slot]');
        if(!slot?.offsetWidth||slot.dataset.badgeOwner!==id||state.activePlayerId!==id)return;
        slot.focus({preventScroll:true});
        slot.scrollIntoView({block:'center',behavior:'instant'});
      });
      return;
    }
    // Hidden Route previews retain layout width during their transition.
    const visible=el=>el.offsetWidth&&getComputedStyle(el).visibility==='visible'&&!el.closest('[aria-hidden="true"]');
    const shown=selector=>Array.from(document.querySelectorAll(selector)).find(visible);
    if(page==='sale')shown('#shopOrderToggle[aria-expanded="false"]')?.click();
    let target;
    if(pending){
      target=Array.from(document.getElementById('actionPhaseView').querySelectorAll(form)).find(el=>
        visible(el)&&([el.dataset.flyOp,el.dataset.dragonOp,el.dataset.voyage,el.dataset.familyOpportunity].includes(pending)||
          (entry.key==='class:rival.later-loser'&&v2RouteWorkspaceState().activeOpportunityId===pending)));
      if(!target)return;
    }else if(page==='routes'){
      target=shown(form)||shown('[data-v2-route-menu]');
    }else if(page==='party'){
      target=Array.from(document.querySelectorAll(form)).find(el=>el.dataset.legacyPlayer===id);
    }else target=shown(form)||document.querySelector(form);
    if(!target)return;
    const details=target.closest('details');
    if(details){details.open=true;target=details.querySelector('summary')||target;}
    if(!target.matches('button,input,summary'))target.tabIndex=-1;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'center',behavior:'instant'});
  }
  const fields=['burnPayout','paralysisBounty','castformForecast','feedFlameOptions','fullyParalyzedOpponents',
    'currentTransferOptions','voltSwitchOptions','ancientRoar','steelSpark','flyOptions','dragonCallingOptions',
    'sailorHeadings','badgeOfferingOptions','dragonsPresenceOptions','starterTrialOptions','fairyTale','maroon',
    'forecastPairingOptions','forecastTransferOptions','typePackageTraining','acquisitionProgress','flockAcquisitionOffers'];
  root.SagaTrackBAbilities={entries,review,refresh:choices=>Object.fromEntries(fields.map(k=>[k,choices[k]]))};
})(globalThis);
