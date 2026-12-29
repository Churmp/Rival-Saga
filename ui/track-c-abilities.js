(function(root){
  'use strict';
  const registry=typeof module==='object'?require('../class-copy-registry'):root.SagaClassCopyRegistry;
  const entries=[];
  // Only public reference text and review destinations. Native commands own every choice.
  function add(id,timing,rule,review={}){
    entries.push({key:'class:'+id,name:registry[id].name,timing:timing.split(' '),rule,showPassiveReason:true,...review});
  }
  add('professor.starter-research','acquisition','Receive a random Grass, Fire and Water starter in their base forms. Each starts with one extra level.');
  add('professor.sent-to-the-professor','trigger','Claim an eligible released Pokémon. Its former Trainer can pay you $1,000 to prevent the claim.',{decisionFocus:'[data-recovery-command="professor"]'});
  add('professor.starter-trial','endGym shopping','Bring at least two different starters. Qualifying starters earn 2 levels and a legal Egg Move if available.',{page:'shop',form:'[data-trial-command="starter-trial"]',requiredReward:true});
  add('professor.graduate-research','action','Release a Starter Trial graduate from your roster. Next Gym, your first team slot can learn an extra legal move of the graduate’s primary type.',{form:'#pokemonRows [data-pokemon-id]',rosterReview:true});
  add('professor.research-mentor','trigger','Earn a Perk choice every 6 Saga Points from your last awarded threshold.');

  add('breeder.rescue-shelter','response gymStart','Intercept an eligible release and send the Pokémon to Daycare. This cancels the release benefit without allowing a new target. Choose a TM when it returns.',{focus:'[data-shelter-tm]',decisionFocus:'[data-shelter-response="claim"]'});
  add('breeder.daycare-pairing','action','Choose a second Pokémon for Day Care at Battle Frontier. Pay once to train the pair.',
    {visitLocation:'battle-tent',form:'[data-frontier-offer="day-care"] [name=breederPartner]:checked'});
  add('breeder.tm-discount','shopping','Save 50% on your first TM in Shops. Only the highest discount applies.');
  add('breeder.selective-breeding','action','Day Care always appears at Battle Frontier. Once per Gym, enhance one training reward.',
    {visitLocation:'battle-tent',form:'[data-frontier-offer="day-care"] [name=breederKind]:checked'});

  add('winstrate-family.family-archive','acquisition','Choose from eligible inactive Legacy Pokémon for your Battle Box, then retrieve from the Box for your Active Roster.');
  add('winstrate-family.family-visit','action','At Route confirmation, request a choice of up to three random Battle Box Pokémon. Retrieve one without spending a Ticket or another Action.',{page:'routes',form:'[data-family-visit-pick]'});
  add('winstrate-family.legacy-substitute','rivalBattles','Once per Gym, prepare a temporary substitution from your Battle Box or inactive Legacy. The host confirms it before battle.',{form:'[data-swap-command="legacy-substitute"]',battleReview:true});
  add('winstrate-family.family-memory','battle','Sacrifice your Legacy substitute for move and Ability access on an eligible teammate.',{form:'#familyMemoryChoices',battleReview:true});
  add('winstrate-family.family-business','rivalBattles','Challenge one loss per Gym with a random team against the opponent’s survivors. An unused draw grows to at most three Pokémon.',{form:'[data-family-player]',battleReview:true});

  add('painter.artists-toolkit','acquisition','Receive a permanent collection of Tokens when you become a Painter.');
  add('painter.class-smeargle','acquisition','Receive a Smeargle that stays in play while you keep Painter.');
  add('painter.paint','action','Spend 1 Action to copy a rival’s Pokémon and an eligible Token. The Pokémon copy is purged at payout.',{form:'[data-paint-open]',actionReview:true});
  add('painter.copy-the-customization','trigger','Pay $2,000 to copy an eligible move or Ability onto your Pokémon before your next decision.',{focus:'[data-painter-copy]'});
  add('painter.sketch-access','teamBuild','Use Sketch on an eligible set in Team Builder.');
  add('painter.sketch-training','teamLock','Privately choose one Pokémon carrying Sketch at Team Lock. Bring it with Sketch and keep Painter to give it one extra Move option next Gym.',
    {page:'team',form:'[data-sketch-carrier]'});
  add('painter.full-palette','teamBuild battle','Choose a Tera type with Painter access. Each Pokémon using this permission costs $500 at payout.');

  add('scientist.fusion','trigger','Fusion combines a host and donor. Use Fusion Lab to choose the pair and review the cost.');
  add('scientist.specimen-procurement','trigger','Creating a new Fusion grants a random Safari or Safari Elite Pokémon. Acquiring an existing Fusion does not qualify.');
  add('scientist.field-research','battle','Earn $500 per distinct qualifying Fusion brought to battle.');
  add('scientist.contingency-protocol','response','Sacrifice a non-Fusion to protect a threatened Fusion. Use up to twice per Gym, once per Fusion for the same effect.',{decisionFocus:'[data-protocol-release]:not([data-copy-mode])'});
  add('scientist.experimental-stability','response','Protect your Fusions from eligible effects that would clear their development.');

  add('gambler.bet-slip','teamPreview rivalBattles','Predict the other Trainers’ battles for $500 per matchup. A correct prediction pays $1,000.',{form:'[data-bet-slip]',battleReview:true});
  add('gambler.hedge','teamPreview rivalBattles','Change one prediction on your locked Bet Slip before that matchup starts.',{form:'[data-bet-slip] [data-hedge]',battleReview:true,sheetOnly:true});
  add('gambler.hot-streak','rivalBattles','Stake a winning prediction on another unstarted battle to double the stake on a win.',{form:'[data-bet-slip] [data-claim][data-target]',battleReview:true,sheetOnly:true});
  add('gambler.parlay','teamPreview rivalBattles battle','Link three predictions on your Bet Slip. Get all three right to choose a Pokémon at payout.',{form:'[data-bet-slip] [data-parlay-claim], [data-bet-slip] [data-parlay-choice]',battleReview:true,requiredReward:true});
  add('gambler.full-house-jackpot','battle action','Predict every matchup correctly to play for free on your next Game Corner visit.');
  add('gambler.casino-regular','action','Review an eligible Game Corner result and choose whether to keep it or reroll.',
    {visitLocation:'gamecorner',form:'[data-corner-casino="casino-keep"]'});
  add('gambler.house-odds','trigger shopping','Get 50% off Reroll Tokens in Shops. Use a Reroll Token on an eligible pending roll in the Live Referee.',{focus:'[data-odds-open]',rollOffer:(view,id)=>view?.houseOdds?.some(o=>o.playerId===id&&o.rolls?.length)});

  add('juggler.juggle','trigger','Choose Catch Juggle for encounters, Roster Juggle for owned Pokémon or Prop Juggle for held Items.');
  add('juggler.keep-one-in-the-air','trigger','Your first successful Catch or Roster Juggle each Gym grants a bonus Pokémon. Prop Juggle does not count.');
  add('juggler.hot-potato','sabotage','Redirect an eligible incoming effect to another legal target during Sabotage.',{decisionFocus:'[data-hot-open],[data-hot-original],[data-hot-owner],[data-hot-pick]'});
  add('juggler.street-performance','battle','Collect $500 from each eligible Trainer affected by a successful exchange or redirection after payout.');

  add('rival.infamy','trigger battle','Gain 1 Infamy per different Trainer affected by your eligible negative effects each Gym. Lose 1 per battle loss.');
  add('rival.notorious','trigger','Once per Gym, gaining Infamy at the cap raises the cap by 1.');
  add('rival.bad-reputation','teamLock','Your locked team gains 1 battle level per 2 Infamy at Team Lock.');
  add('rival.dirty-tricks','trigger','Spend 2 Infamy once during a targeted negative effect to add one legal target of the same kind. Pay any additional target costs. Automatic targets are excluded.');
  add('rival.trash-talk','sabotage','Spend 1 Infamy when declaring Silencing Curse to make it last until removed.');
  add('rival.later-loser','action','Spend 1 Infamy and release two eligible Pokémon to catch a known permanent Route resident.',{page:'routes',form:'[data-v2-route-effects-toggle]'});
  add('rival.bully','gymStart','Choose a Trainer at Gym opening to block their eligible effects against you this Gym.');

  add('protagonist.fame','trigger battle','Gain 1 Fame per different Trainer you help or trade with each Gym. Lose 1 per battle loss.');
  add('protagonist.rising-star','trigger','Once per Gym, gaining Fame at the cap raises the cap by 1.');
  add('protagonist.star-power','teamLock','Your locked team gains 1 battle level per 2 Fame at Team Lock.');
  add('protagonist.shared-reward','trigger','Once per Gym, give yourself and another Trainer the same eligible Token worth up to $10,000. Each Token can be shared once per Series and each Trainer twice.',{selector:'[data-share-step="open"]'});
  add('protagonist.plot-twist','teamPreview','Revise one eligible set during Team Preview, once per Gym.',{form:'[data-plot-player]',battleReview:true});
  add('protagonist.second-chance','action','Offer another Trainer a new encounter draw that excludes the original. They choose which result to keep unless Infestation takes the encounter.',{focus:'[data-chance-offer]',rollOffer:(view,id)=>view?.secondChance?.offers?.some(o=>o.playerId===id)});
  add('protagonist.fan-favorite','trigger','Earn $1,000 the first time another Trainer gives you a qualifying benefit each Gym.');
  add('protagonist.save-the-day','response','Spend 2 Fame to protect another Trainer from an eligible negative effect.',{decisionFocus:'[data-save-day]'});
  add('protagonist.supporting-cast','gymStart trigger','Choose another Trainer at Gym opening. Once this Gym, copy an eligible performance after it succeeds, paying your own costs.',{copyMode:'support'});
  add('actor.quick-change','trigger','Once per Gym, copy an eligible performance after it succeeds. Choose your own targets and pay your own costs.',{copyMode:'quick'});
  add('actor.steal-the-spotlight','response','Spend 1 Spotlight to take control of an eligible pending activation. Keep committed modifiers and pay any remaining costs.',{copyMode:'steal'});

  if(typeof module==='object'){module.exports=entries;return;}
  // Only focus a control rendered by the native Referee for this seat.
  // A response may belong to someone other than the current turn owner.
  function reviewReferee(entry,id,row,open){
    const view=currentPrivateGameplayView(),mode=entry.copyMode;
    const forecast=state.openingFlow?.openForecast;
    const panel=document.getElementById('liveRefereePanel');
    let find;
    if(entry.decisionFocus){
      const prompt=getCurrentLivePrompt();
      if(!prompt.pendingEvent||state.activePlayerId!==id)return;
      if(entry.key==='class:juggler.hot-potato'&&(!view.hotPotatoOptions?.some(o=>o.playerId===id&&
          o.activityId===prompt.pendingEvent.id&&o.promptId===prompt.currentPromptStep?.id)||prompt.currentPriorityPlayerId!==id))return;
      find=()=>panel.querySelector(entry.decisionFocus);
    }else if(row.copyStep==='trainer'&&view.supportingCastChoices?.includes(id)){
      find=()=>Array.from(panel.querySelectorAll('[data-support-owner]')).find(el=>el.dataset.supportOwner===id);
    }else if(row.copyStep==='screech'){
      find=()=>Array.from(panel.querySelectorAll('[data-route-screech="route-screech-select"],[data-rebrand-command="screech-select"]'))
        .find(el=>el.dataset.screechPlayer===id);
    }else if(row.copyStep==='redirect'&&view.dragonRedirect?.playerId===id&&view.dragonRedirect.activityId===state.liveTable?.currentPendingEventId){
      find=()=>panel.querySelector('[data-dragon-redirect]');
    }else if(row.copyStep==='protocol'&&getCurrentLivePrompt().pendingEvent?.payload?.protocolPending?.playerId===id){
      find=()=>panel.querySelector('[data-protocol-release][data-copy-mode="'+mode+'"]');
    }else if(row.copyStep==='offer'){
      const offer=[...(view.forecastTakeovers||[]),...(view.actorCopies||[])].find(o=>o.playerId===id&&o.mode===mode);
      if(!offer)return;
      find=()=>Array.from(panel.querySelectorAll('[data-actor-panel]')).find(el=>
        el.dataset.owner===id&&el.dataset.mode===mode&&el.dataset.event===offer.eventId)?.querySelector('h3');
    }else if(['forecast','roll'].includes(row.copyStep)&&forecast?.playerId===id){
      const cmd=row.copyStep==='forecast'?'keep':mode+'-roll';
      find=()=>panel.querySelector(forecast.awaitingLock?'[data-opening-flow=forecast-lucky],[data-opening-flow=forecast-first]':'[data-opening-flow="forecast-'+cmd+'"]');
    }else{
      const selector={fly:':is([data-fly-pick],[data-fly-command="keep"])',calling:'[data-dragon-pick]',island:'[data-island-claim]'}[row.copyStep];
      if(!selector||state.activePlayerId!==id||state.liveTable?.currentPendingEventId)return;
      find=()=>panel.querySelector('[data-copy-route] '+selector);
    }
    if(!panel)return;
    if(state.liveRefereeCollapsed||!find()?.offsetWidth)open();
    const target=find();
    if(!target)return;
    if(target.matches('h3'))target.tabIndex=-1;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest'});
  }
  function review(entry,id,row){
    if(entry.visitLocation){
      const visit=modernActionSession(entry.visitLocation,id),op=currentActionOperation();
      if(state.activePlayerId!==id||currentPhase()!=='action'||!visit?.id||row?.visitSessionId!==visit.id||
          op?.playerId!==id||op.linkedFeatureSessionId!==visit.id||op.visitId!==visit.actionVisitId)return;
      const reward=entry.visitLocation==='battle-tent'&&visit.pending?.offerId==='day-care';
      const control=()=>reward?document.querySelector('[data-frontier-reward-group]')?.querySelector('summary,[data-frontier-option]'):
        document.querySelector(entry.form);
      // A reminder on the current visit must not wipe unsubmitted selections.
      if(state.activePage==='actionPhase'&&control()?.offsetWidth){
        if(!state.liveRefereeCollapsed){
          state.liveRefereeCollapsed=true;
          renderLiveRefereePanel();
        }
      }else{
        v2SetSelectedActionDestination(entry.visitLocation);
        openGlobalGameDestination('actionPhase');
      }
      const version=backendSync.version,epoch=backendSync.saveIdentityEpoch;
      function focusChoice(){
        if(state.activePage!=='actionPhase'||state.activePlayerId!==id||version!==backendSync.version||
            epoch!==backendSync.saveIdentityEpoch||modernActionSession(entry.visitLocation,id)?.id!==visit.id)return;
        const target=control();
        target?.focus({preventScroll:true});
        (target?.closest('fieldset')||target)?.scrollIntoView({block:'nearest'});
      }
      // On reload the initial render can be replaced when move data arrives.
      if(!pokemonBuildDataReady())return ensurePokemonBuildDataLoaded().then(()=>{
        if(document.activeElement===document.body)focusChoice();
      });
      focusChoice();
      return;
    }
    if(entry.rosterReview){
      openGlobalGameDestination('playerHub','sheet');
      if(state.activePlayerId!==id)return;
      document.getElementById('sheet-tab-collection').click();
      document.getElementById('collection-tab-current').click();
      const graduates=currentPrivateGameplayView()?.graduateResearchCandidates||[];
      const row=Array.from(document.querySelectorAll(entry.form)).find(el=>graduates.includes(el.dataset.pokemonId));
      row?.focus({preventScroll:true});
      row?.scrollIntoView({block:'center'});
      return;
    }
    openGlobalGameDestination(entry.actionReview?'actionPhase':'battlePhase');
    if(state.activePlayerId!==id)return;
    const target=Array.from(document.querySelectorAll(entry.form)).find(el=>
      (el.dataset.legacyPlayer||el.dataset.familyPlayer||el.dataset.plotPlayer||id)===id);
    if(!target)return;
    const details=target.closest('details');
    if(details)details.open=true;
    const focus=details?.querySelector('summary')||target;
    if(!focus.matches('summary,button,input'))focus.tabIndex=-1;
    focus.focus({preventScroll:true});
    focus.scrollIntoView({block:'nearest'});
  }
  const fields=['actorCopies','supportingCastChoices','forecastTakeovers','flyOptions','dragonCallingOptions','dragonRedirect','routeScreech','hotPotatoOptions',
    'betSlipOptions','painterCopyOffersForOwner','houseOdds','plotTwists','sharedRewards','sketchTrainingCorrections','openPreparation',
    'secondChance','legacySubstituteOptions','familyBusinessOptions','familyMemoryOptions','graduateResearchCandidates','laterLoser','familyVisitOptions'];
  root.SagaTrackCAbilities={entries,review,reviewReferee,refresh:choices=>Object.fromEntries(fields.map(key=>[key,choices[key]]))};
})(globalThis);
