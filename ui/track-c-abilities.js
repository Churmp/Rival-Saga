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
  add('professor.starter-trial','endGym shopping','Bring at least two different starters to battle. At Gym end, each starter that scored at least 5 KOs earns 2 Levels and a legal Egg Move if available. A starter that earns this reward can later be released for Graduate Research.',{page:'shop',form:'[data-trial-command="starter-trial"]',requiredReward:true});
  add('professor.graduate-research','action','Once per Gym during Actions, release a starter that earned its Starter Trial reward. Next Gym, the Pokémon in your first team slot can use one extra legal move of its own primary type. The move expires at the end of that Gym.',{form:'#pokemonRows [data-pokemon-id]',rosterReview:true});
  add('professor.research-mentor','trigger','Earn a Perk choice every 6 Saga Points from your last awarded threshold.');

  add('breeder.rescue-shelter','response gymStart','Once per Gym, when a rival tries to release a Pokémon you can rescue, take it into Day Care. They lose the release reward and cannot pick another target. It joins your roster next Gym with Day Care training. Choose its TM when it returns.',{focus:'[data-shelter-tm]',decisionFocus:'[data-shelter-response="claim"]'});
  add('breeder.daycare-pairing','action','Choose a second Pokémon for Day Care at Battle Frontier. Pay once to train the pair.',
    {visitLocation:'battle-tent',form:'[data-frontier-offer="day-care"] [name=breederPartner]:checked'});
  add('breeder.tm-discount','shopping','Save 50% on your first TM in Shops. Only the highest discount applies.');
  add('breeder.selective-breeding','action','Battle Frontier always offers Day Care. Once per Gym, choose one trainee to keep its 3 Levels and replace the usual TM reward with a legal move or an approved Ability. Even if you train two Pokémon, only one gets this upgrade.',
    {visitLocation:'battle-tent',form:'[data-frontier-offer="day-care"] [name=breederKind]:checked'});

  add('winstrate-family.family-archive','acquisition','Choose from eligible inactive Legacy Pokémon for your Battle Box, then retrieve from the Box for your Active Roster.');
  add('winstrate-family.family-visit','action','At Route confirmation, request a choice of up to three random Battle Box Pokémon. Retrieve one without spending a Ticket or another Action.',{page:'routes',form:'[data-family-visit-pick]'});
  add('winstrate-family.legacy-substitute','rivalBattles','Once per Gym, prepare a temporary substitution from your Battle Box or inactive Legacy. The host confirms it before battle.',{form:'[data-swap-command="legacy-substitute"]',battleReview:true});
  add('winstrate-family.family-memory','battle','After bringing a Legacy substitute into battle, you may give it up to let a teammate use its moves and Abilities. Review the recipient before confirming the sacrifice.',{form:'#familyMemoryChoices',battleReview:true});
  add('winstrate-family.family-business','rivalBattles','Challenge one loss per Gym with a random team against the opponent’s survivors. An unused draw grows to at most three Pokémon.',{form:'[data-family-player]',battleReview:true});

  add('painter.artists-toolkit','acquisition','When you become Painter, gain 3 Move Deleters and one each of Restrict, Haze, Extra Ban, Clear Smog, Arena Trap, Dream Ball and Beast Ball. You cannot lose or change Painter until the end of the next Gym.');
  add('painter.class-smeargle','acquisition','You get a Smeargle while you have Painter. After battle it gains 1 permanent Level for each move or Ability you brought that the Pokémon using it would not normally have. Two such moves on one Pokémon count twice.');
  add('painter.paint','action','Once per Gym, spend 1 Action to copy a rival’s Active Roster Pokémon and one of their Tokens. They keep both originals. Your copies are temporary. The Pokémon leaves at payout.',{form:'[data-paint-open]',actionReview:true});
  add('painter.copy-the-customization','trigger','When a rival permanently teaches a custom move or Ability to one of their Pokémon, pay $2,000 to teach the same thing permanently to one of yours. Decide before your next choice.',{focus:'[data-painter-copy]'});
  add('painter.sketch-access','teamBuild','While you are Painter, your Pokémon can equip Sketch in a regular move slot. Bring one with Sketch to prepare a special move for next Gym. Losing Painter removes this access and any pending or active Sketch Training.');
  add('painter.sketch-training','teamLock','At Team Lock, privately choose one Pokémon you brought with Sketch. It need not use Sketch in battle. Next Gym, it can use one allowed move outside its usual movepool in a normal slot. You must keep Painter. The move lasts only that Gym.',
    {page:'team',form:'[data-sketch-carrier]'});
  add('painter.full-palette','teamBuild battle','Pick a legal Tera Type you cannot otherwise use. Pay $500 at battle payout for each Pokémon you brought with this access, even if it never Terastallized. Natural types are already free.');

  add('scientist.fusion','trigger','Pick a Pokémon to keep (the host) and one to give up (the donor). The host keeps its own moves and Abilities and gains the donor’s allowed options. You permanently lose the donor. Its Levels, stats and types do not transfer.');
  add('scientist.specimen-procurement','trigger','Creating a new Fusion grants a random Safari or Safari Elite Pokémon. Acquiring an existing Fusion does not qualify.');
  add('scientist.field-research','battle','At battle payout, earn $500 for each different Fusion you brought. Bringing the same Fusion to several matchups still pays only $500.');
  add('scientist.contingency-protocol','response','Sacrifice a non-Fusion to protect a threatened Fusion. Use up to twice per Gym, once per Fusion for the same effect.',{decisionFocus:'[data-protocol-release]:not([data-copy-mode])'});
  add('scientist.experimental-stability','response','While you have Scientist, Haze cannot suppress your Fusions’ upgrades and Clear Smog cannot erase them.');

  add('gambler.bet-slip','teamPreview rivalBattles','After Team Preview, predict the winner of every Rival Battle you are not in. Bet $500 per matchup. Each correct pick pays $1,000, a profit of $500. A wrong pick loses the stake.',{form:'[data-bet-slip]',battleReview:true});
  add('gambler.hedge','teamPreview rivalBattles','Once per Gym, before a matchup starts, change your prediction for that battle on your locked Bet Slip. Your other picks stay the same.',{form:'[data-bet-slip] [data-hedge]',battleReview:true,sheetOnly:true});
  add('gambler.hot-streak','rivalBattles','Instead of collecting a correct pick’s $1,000 payout, stake it on a later prediction. A win doubles the stake. Cash out or risk it again. A miss loses the whole streak. You can run only one streak at a time. Regular bets still pay separately.',{form:'[data-bet-slip] [data-claim][data-target]',battleReview:true,sheetOnly:true});
  add('gambler.parlay','teamPreview rivalBattles battle','When you submit your Bet Slip, link three predictions. Get all three right to choose one of three random Pokémon at payout. They can be up to two tiers above the current Battle Tier.',{form:'[data-bet-slip] [data-parlay-claim], [data-bet-slip] [data-parlay-choice]',battleReview:true,requiredReward:true});
  add('gambler.full-house-jackpot','battle action','Predict every matchup correctly to play for free on your next Game Corner visit.');
  add('gambler.casino-regular','action','Once per Action Phase, enter Game Corner for free. During that visit, you can reroll one result if the game offers the option. Decide before accepting the result.',
    {visitLocation:'gamecorner',form:'[data-corner-casino="casino-keep"]'});
  add('gambler.house-odds','trigger shopping','Gain 5 Reroll Tokens when you become Gambler. Buy more for half price in Shops. When Live Referee offers a reroll, you can spend one on your own roll or a rival’s.',{focus:'[data-odds-open]',rollOffer:(view,id)=>view?.houseOdds?.some(o=>o.playerId===id&&o.rolls?.length)});

  add('juggler.juggle','trigger','Swap two rivals’ Pokémon or held Items. You cannot include yourself. Catch Juggle swaps new arrivals, Roster Juggle swaps Active Roster Pokémon and Prop Juggle swaps held Items. Pokémon keep their development and attached effects.');
  add('juggler.keep-one-in-the-air','trigger','Once per Gym, after your first successful swap of two Pokémon, gain a random Pokémon from the higher of their two tiers. Swapping held Items does not count.');
  add('juggler.hot-potato','sabotage','Once per Gym during Sabotage, when an effect targets one of your Pokémon, send it to a different Pokémon the effect can legally target.',{decisionFocus:'[data-hot-open],[data-hot-original],[data-hot-owner],[data-hot-pick]'});
  add('juggler.street-performance','battle','At battle payout, steal $500 from each different Trainer affected by your Juggler abilities this Gym. Affecting the same Trainer twice still counts once.');

  add('rival.infamy','trigger battle','Start at 0 Infamy with a cap of 5. Gain 1 the first time each Gym a negative effect of yours hits a rival or their Pokémon. Each rival can give you only 1 this way per Gym. At payout, lose 1 for each Rival Battle you lost.');
  add('rival.notorious','trigger','Once per Gym, gaining Infamy at the cap raises the cap by 1.');
  add('rival.bad-reputation','teamLock','At Team Lock, every Pokémon on your battle team gets 1 temporary Level per 2 Infamy. For example, 5 Infamy gives each Pokémon +2 Levels for this Battle Phase.');
  add('rival.dirty-tricks','trigger','Spend 2 Infamy when you choose a target for a negative effect. Add one more target of the same kind, such as a second Pokémon. Pay any extra costs. You cannot add targets to an effect that picks them automatically.');
  add('rival.trash-talk','sabotage','Spend 1 Infamy when you use Silencing Curse. The affected species stays limited to two moves until the Curse is removed, even after its usual two Gyms.');
  add('rival.later-loser','action','Once per Gym before rolling a Route encounter, spend 1 Infamy and release two of your Pokémon at the current Natural Battle Tier or higher. Choose a known permanent resident on that Route instead of rolling. You need no Master Ball.',{page:'routes',form:'[data-v2-route-effects-toggle]'});
  add('rival.bully','gymStart','At Gym start, choose one rival. Their effects cannot affect you or your Pokémon this Gym. If you beat them, gain 1 Infamy at payout after subtracting Infamy for your losses.');

  add('protagonist.fame','trigger battle','Start with 0 Fame and a cap of 5. Earn 1 Fame when your positive effect helps another Trainer or their Pokémon, or when you complete a Transaction with them. Each Trainer can give you only 1 Fame per Gym, even if you do both. At payout, lose 1 Fame for each Rival Battle you lost.');
  add('protagonist.rising-star','trigger','The first time each Gym you earn Fame while already at your limit, raise the limit by 1 and keep that Fame. For example, 5/5 becomes 6/6. Any further Fame above the limit that Gym is lost.');
  add('protagonist.star-power','teamLock','At Team Lock, every Pokémon on your battle team gains 1 temporary Level for every 2 Fame you have. For example, 5 Fame gives each Pokémon +2 Levels. Later Fame changes leave that bonus unchanged. It expires at the end of the Battle Phase.');
  add('protagonist.shared-reward','trigger','Once per Gym during Control, pick another Trainer and a Token priced at $10,000 or less that you can both receive. You each get one copy. In a Series, you can pick each Token only once and each Trainer at most twice.',{selector:'[data-share-step="open"]'});
  add('protagonist.plot-twist','teamPreview','Once per Gym during Team Preview revisions, change the moves, Ability or held Item of one Pokémon you submitted. You can change all three using options you currently have. Keep the same Pokémon, slot, Level, EVs, IVs and Nature.',{form:'[data-plot-player]',battleReview:true});
  add('protagonist.second-chance','action','Once per Gym per other Trainer, offer a Transaction after their encounter roll is final but before they take the Pokémon. If they accept, draw a different result from the same source. They choose one of the two to keep. A declined offer costs no use. Infestation ends the encounter on either roll.',{focus:'[data-chance-offer]',rollOffer:(view,id)=>view?.secondChance?.offers?.some(o=>o.playerId===id)});
  add('protagonist.fan-favorite','trigger','Earn $1,000 the first time each Gym another Trainer’s positive effect helps you or your Pokémon. A Transaction counts only if it also gives you that benefit. The reward is once per Gym across all Trainers.');
  add('protagonist.save-the-day','response','Spend 2 Fame to protect one affected Trainer, including yourself, and all their Pokémon from the pending negative effect. Everyone else remains affected. Saving another Trainer can earn you 1 Fame if they have not given you Fame this Gym. You cannot stop an effect that forbids prevention.',{decisionFocus:'[data-save-day]'});
  add('protagonist.supporting-cast','gymStart trigger','Pick another Trainer at Gym start. Once this Gym, right after they use a listed Class ability, you can use it too. You make your own choices and pay your own costs. For example, if they take a Loan, you can borrow $10,000 yourself and owe $11,000. You can’t copy passive bonuses or an ability they copied.',{copyMode:'support'});
  add('actor.quick-change','trigger','Once per Gym, right after another Trainer uses a Class ability that Live Referee offers you, you can use it too. They keep their result. You choose your own targets and pay your own costs. You cannot copy a passive or a copy.',{copyMode:'quick'});
  add('actor.steal-the-spotlight','response','Start with 2 Spotlight. Winning a Gym restores 1, up to 2. Spend 1 to take over a rival’s pending Class ability. They get no refund. You make the remaining choices and pay any costs still due. Then choose a different ability from that Class as a Role if one is available.',{copyMode:'steal'});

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
    const panel=target.closest('[data-battle-focus-panel]');
    if(panel)selectBattleFocus(document.getElementById('battleDecisionDesk'),panel.dataset.battleFocusPanel);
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
