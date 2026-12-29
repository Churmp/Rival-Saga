(function(root){
  'use strict';
  const registry=typeof module==='object'?require('../class-copy-registry'):root.SagaClassCopyRegistry;
  const entries=[];
  function add(id,timing,rule,extra={}){
    entries.push({key:'class:'+id,name:registry[id].name,timing:timing.split(' '),rule,...extra});
  }
  add('rich-kid.rental-stable','acquisition','Choose one Pokémon from each tier for your Rental Stable. They stay separate from your roster.');
  add('rich-kid.premium-selection','action victoryRoad','After a normal Route roll, spend 1 charge and $2,000 before price adjustments. Choose from up to eight replacements of the exact same tier. Start with 2 charges and regain 1 per Gym win, up to 2.',
    {form:'[data-premium-result]',reviewRoute:true});
  add('rich-kid.daddys-money','gymStart','Gain $2,500 at Gym opening, subject to income modifiers.');
  add('rich-kid.compensation-payout','trigger','Gain $1,000 once per opposing effect that bans, steals, curses, restricts or rerolls your Pokémon or rolled encounter. Prevented effects do not pay.');
  add('ace-trainer.elite-recruit','acquisition','Unban one Pokémon, then recruit one exactly one tier above the current cap. Normal team eligibility still applies.');
  add('ace-trainer.momentum-mastery','battle','Each Momentum pays $750 instead of $500 at Gym payout. Momentum gain and decay stay the same.');
  add('ace-trainer.badge-case','acquisition battle','Gain two Badges when you obtain Ace Trainer and one more for each Gym win.');
  add('veteran.best-friend','acquisition endGym','Choose a Pokémon up to Great tier. Your Best Friend gains 50 EV capacity each Gym, caps at Level 105 and survives negative effects, including Purge. Losing Veteran removes its bonus EV capacity.');
  add('veteran.legacy-discount','shopping','Pay half price for Legacy Tickets. Each purchase still raises the next ticket’s base price.');
  add('fisherman.chosen-catch','action','Before drawing, name a known permanent Water or Ice resident. If you roll Water or Ice, you may take your pick instead. Premium residents count.',
    {form:'[data-v2-chosen-draw],[data-v2-chosen-acquire]',reviewRoute:true});
  add('fisherman.catch-and-release','action victoryRoad','You may immediately reroll a Water or Ice encounter. Accepting or rerolling a duplicate earns $500. Your Active Roster, Legacy and Battle Box count.',
    {form:'[data-v2-fisherman-reroll]',reviewRoute:true});
  add('fisherman.school-of-fish','teamLock','For every pair of Water or Ice Pokémon brought, gain an Extra Encounter Token, a Reroll Token and one permanent Level to assign among them. You can give multiple Levels to one Pokémon.');
  add('fisherman.cold-storage','trigger','Whenever one of your Water or Ice Pokémon is released from your Active Roster, protect one owned Token from theft and destruction through the end of the next Gym. You can still use it.');
  add('fisherman.drag-under','trigger','Release one Water or Ice Pokémon from your Active Roster to force a reroll of an eligible pending result, including your own. Normal Reroll Token restrictions apply.');
  add('bug-catcher.bug-net','action victoryRoad','Once per Gym, replace your pending encounter with a random Bug of its tier or lower. A rival must take the replacement, which must be a lower tier.',
    {form:'[data-bug-route-command="bug-net"]',reviewRoute:true});
  add('bug-catcher.web-harvest','trigger action victoryRoad','Once per Gym, after obtaining a Bug or Ground Pokémon, pay $2,000 before price adjustments for a Temporary Arena Trap. It expires at Gym End.',
    {form:'[data-bug-route-command="web-harvest"],[data-bug-route-command="skip-web-harvest"]',reviewRoute:true});
  add('bug-catcher.web-spinner','teamBuild','Your Bug and Ground Pokémon can learn Sticky Web while this ability is active.');
  add('bug-catcher.metamorphosis','battle','Once per Gym after battles, permanently transform one Bug Pokémon you brought into a Bug up to one tier above the Gym’s natural tier.');
  add('bug-catcher.spider-web','trigger','When declaring Arena Trap, choose Use Spider Web. Trap one Pokémon each from up to two Trainers, including yourself. They must bring it and it gains Curse protection. A trapped Bug or Ground Pokémon can receive a custom move or Ability for this battle. Its owner may release it after battle for an Extra Encounter Token.');
  add('ranger.ranger-authority','action','Once per Gym, visit Ranger Base for 0 Actions. Permits and services still cost their usual prices.',
    {form:'[data-modern-start="ranger-base"]',reviewDestination:true});
  add('ranger.natural-adaptation','trigger','Your first Seasonal change to your own Pokémon each Gym grants it 2 permanent Levels and one legal Egg Move when available.');
  add('ranger.encounter-expert','action victoryRoad','Once per Gym, reroll one encounter and keep its new result. If offered a pair, replace both and choose from the new pair.',
    {form:'[data-encounter-expert]',reviewRoute:true});
  add('ranger.field-experience','teamBuild teamLock','Each Pokémon on your Battle Phase team gains temporary Levels equal to the Gym number until battles end.');
  add('collector.collector-wheel','action victoryRoad trigger','After each Route acquisition, a 55% hit grants another full encounter on the same Route. Each independent opportunity starts its own chain. The wheel cannot be rerolled.',
    {form:'[data-v2-opportunity-draw],[data-explorer-opportunity],[data-v2-route-acquire],[data-deja-vu-choice],[data-premium-result]',reviewRoute:true});
  add('collector.type-collector','action victoryRoad','Once per Gym, reroll a Route encounter if the Pokémon shares a natural type with your roster.',
    {form:'[data-type-collector]',reviewRoute:true});
  add('collector.team-showcase','teamBuild teamLock','Every 10 eligible Pokémon on your Active Roster give your battle team 1 extra Level this Gym. Rentals and Class loans are excluded.');
  add('collector.complete-the-collection','trigger','Obtain Pokémon of all 18 types to unlock an optional promotion into another Class. Types still count after the Pokémon leave your roster.',
    {form:'#collectionProgress',reviewDestination:true});
  add('blackbelt.fighting-tm','acquisition','Gain one permanent Fighting-type TM when you obtain Blackbelt.');
  add('blackbelt.unshaken','trigger','Other Trainers cannot remove, change or transfer your Pokémon’s buffs. This also blocks Snatch while a new buff is pending.');
  add('blackbelt.fighting-draw','trigger','Each qualifying Fighting-type acquisition adds one random Fighting type at the Gym’s natural tier or below. The bonus Pokémon cannot trigger another draw.');
  add('blackbelt.priority-training','battle','Permanently teach a legal priority move to one Pokémon you brought, even outside its normal learnset.',
    {selector:'[data-blackbelt-kind="priority-training"]'});
  add('blackbelt.limit-break-training','battle','Choose an unrestricted Pokémon you brought. Restrict it through the next Gym to raise its EV cap by 252 until you lose Blackbelt. Both effects stay with that Pokémon.',
    {selector:'[data-blackbelt-kind="limit-break-training"]'});
  add('youngster.partner-pokemon','acquisition action','Choose any obtainable species as your Partner. It joins immediately. Normal team rules apply in battle. If it leaves, mark a replacement from your roster at the next Action opening.');
  add('youngster.partner-promise','response','Once per Gym, automatically prevent a rival from stealing or removing your Partner. This applies before Substitute. Unavoidable Purge still releases it.');
  add('youngster.rookie-interference','response','Your effects spare the sole Series leader and their Pokémon. Once per Gym, redirect another Trainer’s effect to a different legal target outside the leader’s team. Beneficial self-effects and global species Bans still work.');
  add('youngster.beginners-grit','trigger','For each battle you lose, give one Pokémon you brought to that battle 1 permanent Level.',
    {form:'[data-grit-pokemon]',reviewDestination:true,requiredReward:true});
  add('youngster.partner-bond','endGym','If you brought your Partner, collect 1 permanent Level. At 3 KOs it earns a second Level. At 6 KOs it also learns a legal Egg Move if available.',
    {form:'[data-trial-command="partner-bond"]',reviewDestination:true,requiredReward:true});
  add('youngster.role-model','endGym','Choose a rival’s Gym MVP and teach one Pokémon you brought two legal moves from that species’ learnset. No TM is needed. Normal Apex and Forbidden rules apply.',
    {form:'[data-youngster-field="rival"]',reviewDestination:true,requiredReward:true});
  add('youngster.breakout-performance','endGym','Once per Series, use a Pokémon you brought with at least 10 KOs this Gym. Promote into a Class matching either type or take a matching Z-Crystal or Tera Type.',
    {form:'[data-youngster-field="qualifier"]',reviewDestination:true,usePeriod:'Series'});
  add('rocket-grunt.stick-up','action','After visiting the same location as an earlier visitor, pay $2,000 to steal a TM or $3,000 for an Item. Master Ball Items are protected. Master Ball and Ultra Ball TMs are eligible. Payment stands if stopped.',
    {form:'[data-stick-up]',reviewDestination:true});
  add('rocket-grunt.team-rocket-supply','acquisition battle','Gain 2 temporary Steal Tokens on acquisition and 1 for each Gym win. Use them after Battle payout while you hold Rocket Grunt. Unused copies leave with the Class.',
    {selector:'button[data-live-referee-screen="declareEffects"]'});
  add('rocket-grunt.grunt-muscle','teamPreview rivalBattles','After final team changes, each Pokémon on your Battle team gains 3 Levels per tier below your cap until battle ends. Elite tiers count separately.');
  if(typeof module==='object'){module.exports=entries;return;}

  function reviewDestination(id,entry){
    if(id!==state.activePlayerId)return;
    if(entry.key==='class:rocket-grunt.stick-up'){
      if(!currentPrivateGameplayView()?.stickUps?.some(o=>o.playerId===id))return;
      openGlobalGameDestination('actionPhase');
      const picker=document.querySelector('#actionPhaseView [data-stick-up] [data-stick-pick="owner"]');
      if(picker?.offsetWidth&&state.activePlayerId===id){
        picker.focus({preventScroll:true});
        picker.scrollIntoView({block:'center',behavior:'instant'});
      }
      return;
    }
    if(entry.key.startsWith('class:youngster.')){
      const grit=entry.key==='class:youngster.beginners-grit';
      if(grit)openGlobalGameDestination('battlePhase');
      else openGlobalGameDestination('playerHub','shop');
      const button=Array.from(document.querySelectorAll(entry.form)).find(b=>b.offsetWidth&&
        (b.dataset.gritPlayer||b.dataset.trialOwner||b.closest('[data-youngster-panel]')?.dataset.owner)===id);
      if(button&&state.activePlayerId===id){
        button.focus({preventScroll:true});
        button.scrollIntoView({block:'center',behavior:'instant'});
      }
      return;
    }
    if(entry.key==='class:collector.complete-the-collection'){
      const offer=currentPrivateGameplayView()?.collectorPromotions?.find(o=>o.playerId===id);
      if(offer?.classes.length&&!document.getElementById('collectorPromotion')?.open)
        document.getElementById('collectionProgress')?.click();
      return;
    }
    if(entry.key!=='class:ranger.ranger-authority')return;
    v2SetSelectedActionDestination('ranger-base');
    openGlobalGameDestination('actionPhase');
    const board=document.getElementById('actionPhaseView');
    board.querySelector('[data-action-preview="ranger-base"]')?.click();
    const start=board.querySelector(entry.form);
    if(start?.offsetWidth&&state.activePlayerId===id){
      start.focus({preventScroll:true});
      start.scrollIntoView({block:'center',behavior:'instant'});
    }
  }

  function reviewRoute(id,row){
    if(id!==state.activePlayerId||!row?.routeActionId)return;
    const entry=row.key==='class:sailor.treasure-island'?{form:'[data-passage-result]'}:
      entries.find(e=>e.key===row.key&&e.reviewRoute);
    if(!entry)return;
    const phase=state.v2?.actionPhaseBySeriesId?.[state.series];
    const action=v2FindRouteActionOrOperation(phase||{actions:[]},state.series,row.routeActionId);
    if(!action||Number(action.gym)!==Number(state.gym))return;
    const beforeDraw=row.routeOpportunityId;
    const rival=row.key==='class:bug-catcher.bug-net'&&!row.own;
    const status=row.key==='class:bug-catcher.web-harvest'?'acquired':'unresolved';
    const route=state.v2?.routeEncounterBySeriesId?.[state.series]?.routes?.find(r=>beforeDraw
      ? action.opportunityId===beforeDraw&&r.pendingEncounterOpportunities?.some(o=>o.opportunityId===beforeDraw&&o.playerId===id&&o.status==='pending')
      : row.routeResultId&&action.resultId===row.routeResultId&&r.encounterResults?.some(result=>
        result.resultId===row.routeResultId&&(rival||result.playerId===id)&&result.status===status));
    if(!route)return;
    // Review a rival from our own Route controls. Never mount their result panel.
    if(legacyAccessVisible()&&!legacyAccessSession())legacyAccessView='';
    v2SetSelectedActionDestination('routes');
    Object.assign(v2RouteWorkspaceState(),{selectedActionId:!rival&&action.type==='extra-encounter-token'?'extra-encounter':'encounter',
      screen:beforeDraw||rival?'route-detail':'result',activeActionId:rival?'':row.routeActionId,
      activeOpportunityId:beforeDraw||'',selectedRouteNumber:route.routeNumber});
    if(!rival)state.routeUiState.activeRouteActionIdBySeriesId[state.series]=row.routeActionId;
    openGlobalGameDestination('actionPhase');
    const button=Array.from(document.getElementById('actionPhaseView').querySelectorAll(entry.form))
      .find(el=>el.offsetWidth&&[el.dataset.passageResult,el.dataset.premiumResult,el.dataset.bugResult,el.dataset.v2ChosenDraw,
        el.dataset.v2ChosenAcquire,el.dataset.v2FishermanReroll,el.dataset.encounterExpert,el.dataset.typeCollector,
        el.dataset.v2OpportunityDraw,el.dataset.explorerOpportunity,el.dataset.v2RouteAcquire,el.dataset.routeAction]
        .some(ref=>ref&&[row.routeResultId,beforeDraw,row.routeActionId].includes(ref)));
    if(!button||state.activePlayerId!==id)return;
    const heading=button.closest('.route-class-choice')?.querySelector('h3');
    if(heading)heading.tabIndex=-1;
    (heading||button).focus({preventScroll:true});
    (heading||button).scrollIntoView({block:'center',behavior:'instant'});
  }
  root.SagaTrackAAbilities={entries,reviewRoute,reviewDestination};
})(globalThis);
