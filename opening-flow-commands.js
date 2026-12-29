'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
const authority = require('./room-authority');
const timing = require('./provisional-declaration-runtime');
const modifiers = require('./modifier-selection');
const eventModifiers = require('./opening-event-modifiers');
const events = require('./event-pressure-engine');
const ballot=require('./event-ban-ballot');
const market=require('./event-acquisition-market');
const campaign=require('./monotype-campaign');
const identity=require('./event-identity');
const roster=require('./event-roster');
const contest=require('./event-rival-contest');
const city=require('./event-city-development');
const speciesPerks=require('./perk-species-restrict');
const stages = ['incoming', 'gym-start', 'modifiers', 'events', 'setup', 'pre-gym', 'complete'];
const fail = reason => ({ ok: false, status: 409, reason });
const key = state => `${state.series}:G${state.gym}`;
function legacyGymStartSettled(state,profile){
  return profile==='weighted'&&timing.phaseStateRecord(state)?.flowState==='gymStart';
}
function firstOpeningProcedure(game){
  const s=game.state;
  return game.gymEventEngine?.procedures.find(row=>row.series===s.series&&row.gym===s.gym&&row.timing==='gym-opening'&&!['completed','resolved','cancelled-by-undo'].includes(row.status));
}
function pendingReason(game, stage, smogCommand=false) {
  const s = game.state;
  if(require('./modifier-restricted-list').pending(game))return 'Complete Restricted List before advancing Gym Start.';
  if(require('./victory-road-game-master').pending(s).length)return 'Resolve the saved Game Master setup before normal opening generation.';
  if(s.classWindow?.gymKey===key(s)&&s.classWindow.status==='active')return 'Finish Class preparation first.';
  if (timing.blockingActivity(s, require('./interaction-situation-lifecycle').isBlocking)) return 'Resolve the current Live Referee interaction first.';
  if ((game.postRollWindows || []).some(row => ['decision','responding'].includes(row.status))) return 'Confirm the pending wheel result first.';
  if ((s.classAcquisitions || []).some(row => row.status !== 'completed')) return 'Confirm the pending Class result first.';
  if ((s.playerNotifications || []).some(row => ['daycare-tm-move','breeder-egg-move','dragons-den-reward'].includes(row.type) && row.status === 'pending')) return 'Complete the pending facility reward first.';
  if (stage === 'setup') {
    const procedure = firstOpeningProcedure(game);
    if (procedure&&!identity.supported(procedure.eventId)&&!roster.supported(procedure.eventId)&&!['draft-night','city-development','rival-contest'].includes(procedure.eventId)&&!ballot.supported(procedure)&&!require('./event-great-reset').supports(procedure)&&!(smogCommand&&procedure.eventId==='clear-smog')) return `Opening Event awaits its ${procedure.resolverBatch} resolver. It cannot be skipped.`;
    if (game.openingFlowLedger?.generation?.instances.some(row => row.status === 'pending')) return 'Complete the pending Modifier choices first.';
  }
  return '';
}
// Reserve the next seat on confirmation. Blocking activities keep both passes
// and further declarations closed until the response chain finishes.
function recordControl(game, playerId) {
  const view = game.state.openingFlow;
  if (view?.stage !== 'pre-gym') return;
  const flow = game.openingFlowLedger;
  if (flow?.stage !== 'pre-gym' || flow.gymKey !== key(game.state) || view.gymKey !== flow.gymKey ||
      view.currentPlayerId !== playerId || flow.order[flow.cursor] !== playerId) {
    throw Error('Wait for your pre-Gym Control turn.');
  }
  const cursor = (flow.cursor + 1) % flow.order.length;
  game.openingFlowLedger = { ...flow, cursor, consecutivePasses: 0 };
  game.state.openingFlow = { ...view, currentPlayerId: flow.order[cursor], consecutivePasses: 0 };
}
function order(state) {
  const players = state.players.map(p => p.id);
  if (state.gym === 1) return players;
  const previous = (state.gymResults || []).find(row => !row.undone && row.finalizedAt &&
    ((row.series === state.series && Number(row.gym) === state.gym - 1) || row.key === `${state.series}:G${state.gym - 1}`));
  const ids = previous?.placements?.slice().sort((a,b) => a.rank - b.rank).map(row => row.playerId);
  if (!ids || ids.length !== players.length || new Set(ids).size !== players.length || players.some(id => !ids.includes(id))) throw Error('Previous Gym placements are required for pre-Gym order.');
  return ids;
}
function execute(game, userId, body, { now, random } = {}) {
  if(['resolve-selected-modifier','undo-selected-modifier'].includes(body.command))return require('./opening-modifier-adapters').resolve(game,userId,
    {...body,command:body.command==='resolve-selected-modifier'?'apply':'undo'},{now,random});
  const host = authority.ownerId(game) === userId;
  if (!userId) return { ok: false, status: 401, reason: 'Sign in before continuing opening.' };
  const smog=require('./event-clear-smog'),smogCommand=smog.commands.includes(body.command);
  const correction=['smog-restart','smog-reopen'].includes(body.command);
  const ballotCommand=['ban-lock','ban-unban','ban-presence'].includes(body.command);
  const cityCorrection=['city-reopen','city-restart'].includes(body.command);
  const contestChoice=['contest-enter','contest-vote','contest-inject'].includes(body.command);
  const forecast=require('./class-open-forecast'),forecastCommand=forecast.commands.includes(body.command);
  if(forecast.luckyCommands.includes(body.command)&&Object.keys(body).some(k=>!['command','gymKey','instanceId','playerId','requestId','expectedVersion','clientId','profile'].includes(k)))
    return fail('Invalid Lucky Break choice.');
  if(body.command==='forecast-steal'&&!authority.controlledTrainerIds(game,userId).includes(body.playerId))
    return {ok:false,status:403,reason:'Only the assigned Actor can take control.'};
  const ownerChoice=(forecastCommand&&body.command!=='forecast-reopen')||['meta-maker-pick','reset-guardian','reset-presence','focus-pick','identity-guardian','identity-presence','identity-career','promotion-pick','cut-pick','roster-protect'].includes(body.command)||body.command==='draft-pick'||contestChoice||body.command==='city-vote'||ballotCommand||['smog-lock','smog-protect','smog-presence'].includes(body.command);
  if(ownerChoice&&!authority.gameplayTrainerIds(game,userId).includes(body.playerId))return {ok:false,status:403,reason:'Choose for your own Trainer.'};
  if (!host && body.command !== 'pass'&&!ownerChoice) return { ok: false, status: 403, reason: 'Only the host can advance or correct opening.' };
  if (![...forecast.commands,'meta-maker-pick','meta-maker-reopen','reset-guardian','reset-presence','jackpot-reopen','focus-pick','focus-reopen','identity-guardian','identity-presence','identity-restart','promotion-reopen','identity-career','promotion-pick','roster-restart','cut-undo','cut-pick','roster-protect','draft-undo','draft-restart','draft-pick','contest-reopen','contest-pay','contest-inject','contest-enter','contest-vote','contest-restart','city-vote','city-reopen','city-restart','start','advance','pass','reset-restart','ban-restart','ban-reopen','unban-reopen','ban-lock','ban-unban','ban-presence',...smog.commands].includes(body.command) || typeof body.requestId !== 'string' || !body.requestId.trim() || body.requestId.length > 160) return fail('Invalid opening command.');
  const existing = game.openingFlowLedger;
  const fingerprint = JSON.stringify([body.command,body.gymKey,...(body.auto===true?['auto']:[]),...(forecastCommand?[body.instanceId]:[]),...(body.command==='forecast-steal'?[body.eventId,body.followUp,body.retain,body.additional]:[]),body.profile || '',body.playerId || '',...(['identity-guardian','identity-presence'].includes(body.command)?[body.protect]:[]),...(contestChoice?[body.targetId,body.round,body.kind,body.selection]:[]),...(['reset-guardian','reset-presence','roster-protect'].includes(body.command)?[body.protectedIds]:[]),...(['focus-pick','identity-guardian','identity-presence','identity-career','promotion-pick','cut-pick','draft-pick','city-vote'].includes(body.command)?[body.targetId]:[]),...(smogCommand?[body.targetId,body.protectedIds]:[]),...(body.command==='meta-maker-pick'?[body.allocations]:[]),...(ballotCommand?[body.allocations,body.speciesKeys,body.protectedIds]:[])]);
  const receipt = existing?.receipts.find(r => r.requestId === body.requestId);
  if (receipt) return receipt.userId === userId && receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('Opening request identity changed.');
  if (!Number.isInteger(body.expectedVersion) || body.expectedVersion !== game.version) return fail('The game changed. Refresh before continuing opening.');
  if (body.gymKey !== key(game.state) || timing.phaseFor(game.state) !== 'start') return fail('Opening requires the current Gym Start.');
  let next = { ...game, state: { ...game.state } }, flow, eventSummary, openingTokenGrants;
  try {
    if (body.command === 'start') {
      const ordinary=!game.state.testingTools?.freeMode;
      if(ordinary && body.profile!=='weighted')return fail('Named opening profiles require Demo Mode.');
      if(ordinary){
        if(game.state.seriesChoiceRequired||require('./series-starter').pending(game.state))return fail('Finish Series setup before beginning Gym Start.');
        const reason=pendingReason(game,'incoming');
        if(reason)return fail(reason);
      }
      if (existing && (existing.gymKey === body.gymKey || existing.stage !== 'complete')) return fail('Resume the existing opening.');
      if (!['forecasts','prevented','weighted'].includes(body.profile)) return fail('Choose a named QA opening profile.');
      if (body.profile === 'prevented' && game.state.gym < 3) return fail('False Alarm is eligible from Gym 3.');
      if (!ordinary && game.gymEventEngine?.evaluations.some(row => row.gymKey === body.gymKey)) return fail('This Gym already has a separate Event evaluation.');
      if(ordinary && !next.state.v2?.routeEncounterBySeriesId?.[next.state.series]){
        const v2=next.state.v2;
        next.state.v2={...v2,routeEncounterBySeriesId:{...v2?.routeEncounterBySeriesId}};
        require('./route-action-commands').ensureRoutes(next.state);
      }
      const shelter=ordinary?require('./class-rescue-shelter').returnDue(next.state,now):null;
      if(shelter)next.state=shelter.state;
      const adapters=require('./opening-modifier-adapters');
      const inputs=body.profile==='weighted'?adapters.openingInputs(next.state,Date.parse(now)):
        {instances:(game.state.modifierInstances||[]).filter(r=>r.gymKey===body.gymKey),context:{gym:game.state.gym,eventRules:{}}};
      let carried=body.profile==='weighted'&&require('./modifier-rule-echo').carry(next.state,existing?.generation,inputs,adapters.providersFor(next.state,now,next),next);
      if(carried?.modifierId==='inventory-purge')carried.markedSince=now;
      let carriedRouteAdditions;
      if(carried?.modifierId==='cross-regional-migration'){
        carriedRouteAdditions=require('./modifier-route-acquisition').carryRegionalVisitors(next,carried);
        if(!carriedRouteAdditions)carried=null;
      }
      let carriedSeason;
      if(carried?.modifierId==='native-season'){
        carriedSeason=require('./modifier-route-acquisition').carrySeason(next,carried);
        if(carriedSeason){
          carried.parameters={seasonalCount:carriedSeason.replaced.length};
          inputs.context=adapters.openingInputs(next.state,Date.parse(now)).context;
        }else carried=null;
      }
      let carriedList;
      if(carried?.modifierId==='restricted-list'){
        carriedList=require('./modifier-restricted-list').carry(next,carried,now);
        if(carriedList){
          carried.parameters=carriedList.parameters;
          inputs.context=adapters.openingInputs(next.state,Date.parse(now)).context;
        }else carried=null;
      }
      let carriedStatusPatch;
      if(carried&&['lingering-curses','roster-amnesty'].includes(carried.modifierId)){
        const statusSource={...carried};
        next.state.lingeringStatuses=structuredClone(game.state.lingeringStatuses||[]);
        if(carried.modifierId==='roster-amnesty'){
          next.state.globalPokemonRules={...game.state.globalPokemonRules};
          next.state.pokemonRecords=(game.state.pokemonRecords||[]).map(row=>row.ruleStatus==='Restricted'?{...row}:row);
        }
        carried.parameters=require('./modifier-status-commands').apply(game.state,next.state,statusSource,now);
        carriedStatusPatch=statusSource.statusPatch;
        inputs.context=adapters.openingInputs(next.state,Date.parse(now)).context;
      }
      if(carried){
        inputs.instances.push(carried);
        inputs.instances.push(...require('./modifier-rule-echo').children(carried));
        const eventProvider=eventModifiers.providers[carried.modifierId];
        if(eventProvider)inputs.context=eventProvider.activateRules(inputs.context,carried.parameters).context;
      }
      // A legacy Gym Start transition already settled the recurring Perks, even if a Token has since been spent.
      const gymStartSettled=legacyGymStartSettled(game.state,body.profile);
      flow = { id: `opening-flow:${game.id}:${body.gymKey}`, gymKey: body.gymKey, stage: gymStartSettled?'gym-start':'incoming', profile: body.profile,
        summary:(shelter?.returned||[]).map(row=>({playerId:row.targetPlayerId,label:'Rescue Shelter return (+3 Levels)'})),
        order: order(game.state), cursor: 0, receipts: existing?.receipts || [], history: existing?.history || [],
        archives: [...(existing?.archives || []), ...(existing ? [{ id:existing.id,gymKey:existing.gymKey,profile:existing.profile,order:existing.order,generation:existing.generation,draws:existing.draws }] : [])],
        generation: modifiers.create({ id: `combined:${game.id}:${body.gymKey}`, gameId: game.id, series: game.state.series, gym: game.state.gym,
          ...inputs,now }), draws: [] };
      if(carried){
        const carriedInstances=[carried,...require('./modifier-rule-echo').children(carried)];
        next.state.modifierInstances=[...(next.state.modifierInstances||[]),...carriedInstances];
        const ledger=next.modifierEffectLedger||{schemaVersion:1,receipts:[],events:[],instances:[]};
        const privateInstances=structuredClone(carriedInstances);
        if(['identity-crisis','double-major'].includes(carried.modifierId)){
          const seedKey=carried.modifierId==='identity-crisis'?'identityCrisisSeed':'doubleMajorSeed';
          const previous=ledger.instances.find(row=>row.id===carried.carryoverOrigin&&row.gymKey===existing.gymKey&&row.modifierId===carried.modifierId);
          if(!previous?.[seedKey])throw Error('Restore the saved Class assignment seed before opening.');
          privateInstances[0][seedKey]=previous[seedKey];
        }
        if(carried.modifierId==='type-draft')privateInstances[0].injectionSeed=require('node:crypto').randomUUID();
        if(carriedRouteAdditions)privateInstances[0].routeAdditions=carriedRouteAdditions;
        if(carriedSeason)privateInstances[0].season=carriedSeason;
        if(carriedList)privateInstances[0]=carriedList;
        if(carriedStatusPatch)privateInstances[0].statusPatch=carriedStatusPatch;
        for(const instance of privateInstances)if(require('./modifier-battle-drafts').supported(instance.modifierId))require('./modifier-battle-drafts').carry(next,instance);
        for(const instance of privateInstances)if(['item-rental','move-tutor-day'].includes(instance.modifierId))instance.choices=[];
        for(const instance of privateInstances)if(instance.modifierId==='badge-grant')require('./modifier-development-commands').grantBadges(next.state,instance);
        for(const instance of privateInstances)if(instance.modifierId==='sellers-market')instance.startingInventory=
          game.facilityGymStart?.gymKey===body.gymKey?structuredClone(game.facilityGymStart.inventory):require('./modifier-facilities').startingInventory(game.state);
        next.modifierEffectLedger={...ledger,instances:[...ledger.instances,...privateInstances]};
        eventSummary='Rule Echo carried '+modifiers.catalog.entries.find(row=>row.id===carried.modifierId).name+' into this Gym.';
      }
    } else {
      if (!existing || existing.gymKey !== body.gymKey || existing.stage === 'complete') return fail('No pending opening.');
      flow = { ...existing, history: [...existing.history], receipts: [...existing.receipts] };
      const resumeSmog=body.command==='advance'&&flow.stage==='setup'&&firstOpeningProcedure(game)?.eventId==='clear-smog'&&!game.state.openingFlow?.clearSmog;
      const resetRestart=body.command==='reset-restart';
      const ballotRestart=['ban-restart','ban-reopen','unban-reopen'].includes(body.command);
      const correctingIdentity=['promotion-reopen','identity-restart'].includes(body.command);
      const ownChildren=correctingIdentity&&identity.correctable(game)?.id;
      let pendingGame=ownChildren?{...game,state:{...game.state,classAcquisitions:(game.state.classAcquisitions||[]).filter(s=>s.sourceEventId!==ownChildren),interactionEvents:(game.state.interactionEvents||[]).filter(e=>e.payload?.rebrandParentId!==ownChildren)}}:game;
      if(['roster-restart','cut-undo'].includes(body.command)){
        pendingGame=roster.withoutReleaseChoices(pendingGame,roster.correctable(game)?.rosterEvent);
      }
      if(['contest-reopen','contest-restart'].includes(body.command)){
        const prizes=contest.correctable(game)?.contest.prizes||{};
        const correcting=body.command==='contest-reopen'?[prizes[body.playerId]]:Object.values(prizes);
        const responses=new Set(correcting.flatMap(prize=>(prize?.grant?.taxCollector?.events||[]).filter(change=>!change.before).map(change=>change.after.id)));
        const root=contest.correctable(game)?.contest.bonusRoot;
        if(body.command==='contest-restart'&&root&&!require('./class-bonus-choice').undoReason(game,root))responses.add(root.bonusEventId);
        if(responses.size)pendingGame={...game,state:{...game.state,interactionEvents:(game.state.interactionEvents||[]).filter(e=>!responses.has(e.id))}};
      }
      if(['draft-undo','draft-restart'].includes(body.command)){
        pendingGame={...pendingGame,state:market.correctionState(pendingGame.state,market.correctable(game))};
      }
      const reason = pendingReason(pendingGame, correctingIdentity||['roster-restart','cut-undo','draft-undo','draft-restart','contest-reopen','contest-restart'].includes(body.command)||cityCorrection||correction||resetRestart||ballotRestart?'correction':flow.stage,smogCommand||resumeSmog); if (reason) return fail(reason);
      // Existing Ace sources receive this Gym's award before any opening Event runs.
      // Older saves already at setup use the same boundary before their next command.
      if(forecastCommand){
        const providers=require('./opening-modifier-adapters').providersFor(next.state,now,next);
        eventSummary=forecast.act(flow,next.state,body,providers,random,now,next);
      }else if(['meta-maker-pick','meta-maker-reopen'].includes(body.command)){
        if(flow.stage!=='gym-start')return fail('Meta Maker resolves during Gym-Start triggers.');
        if(require('./perk-lucky-find').pending(game))return fail('Choose the Gym Start Item before Meta Maker.');
        if(require('./perk-dark-sage').current(game))return fail('Finish Dark Sage before Meta Maker.');
        const trigger=flow.metaMaker||speciesPerks.opening(game.state);
        flow.metaMaker={...trigger,decisions:[...trigger.decisions]};
        if(body.command==='meta-maker-pick'){
          if(!body.playerId || body.playerId!==speciesPerks.pendingOwner(game.state,trigger))return fail('Wait for the current Meta Maker owner.');
          const decision=speciesPerks.confirmMetaMaker(next.state,body.playerId,body.allocations,'meta-maker:'+body.gymKey+':'+body.requestId,now);
          const compensation=require('./class-restriction-compensation').settle(game.state,next.state,
            {id:decision.id,actorPlayerId:body.playerId},decision.changes.map(row=>row.restriction),now);
          if(compensation)decision.compensation=compensation;
          flow.metaMaker.decisions.push(decision);
          eventSummary='Meta Maker scheduled '+decision.picks.map(p=>p.species).join(' and ')+' for '+speciesPerks.metaMakerWindow(next.state)+'.';
          if(compensation)eventSummary+=' '+compensation.summary;
        }else{
          const last=flow.metaMaker.decisions.at(-1);
          if(!last || last.playerId!==body.playerId)return fail('Correct the latest Meta Maker choice first.');
          const compensation=require('./class-restriction-compensation'),blocked=compensation.reason(next.state,last.compensation);
          if(blocked)return fail(blocked);
          for(const row of last.changes){const blocked=speciesPerks.undoReason(next.state,row);if(blocked)return fail(blocked);}
          compensation.reverse(next.state,last.compensation);
          for(const row of [...last.changes].reverse())speciesPerks.reverse(next.state,row);
          flow.metaMaker.decisions.pop();eventSummary='Reopened Meta Maker.';
        }
      }else if(['events','setup'].includes(flow.stage)&&require('./opening-class-presence').beforeEvents(next,now)){
        eventSummary='Choose opening Class protection before resolving Events.';
      }else if(body.command==='jackpot-reopen'){
        require('./modifier-jackpot').reopen(next.state,flow);
        eventSummary='Host reopened Modifier Jackpot.';
      }else if(body.command==='focus-pick'||body.command==='focus-reopen'){
        eventSummary=campaign.choose(flow,next.state,body);
      }else if(correctingIdentity||['identity-career','promotion-pick','identity-guardian','identity-presence'].includes(body.command)){
        const row=correctingIdentity?identity.correctable(game):firstOpeningProcedure(game);
        if(flow.stage!=='setup'||!identity.supported(row?.eventId))return fail('No current Class or Perk Event.');
        eventSummary=identity.act(next,row,body,now,random);
      }else if(['roster-restart','cut-undo','cut-pick','roster-protect'].includes(body.command)){
        const row=['roster-restart','cut-undo'].includes(body.command)?roster.correctable(game):firstOpeningProcedure(game);
        if(flow.stage!=='setup'||!roster.supported(row?.eventId))return fail('No available roster Event.');
        eventSummary=roster.act(next,row,body,now,random);
      }else if(['draft-undo','draft-restart','draft-pick'].includes(body.command)){
        const row=body.command==='draft-pick'?firstOpeningProcedure(game):market.correctable(game);
        if(flow.stage!=='setup'||row?.eventId!=='draft-night')return fail('No correctable Draft Night.');
        next.state=market.copyState(next.state);const updated=market.act(next,row,body,now,random);
        const bonus=updated.market.awards.at(-1)?.fightingDraw;
        eventSummary=body.command==='draft-pick'?'Draft Night pick: '+body.targetId+'.'+(bonus?' Fighting Draw: '+bonus.pokemon.name+'.':''):'Draft Night corrected.';
      }else if(contestChoice||['contest-pay','contest-reopen','contest-restart'].includes(body.command)){
        const row=['contest-reopen','contest-restart'].includes(body.command)?contest.correctable(game):firstOpeningProcedure(game);
        if(flow.stage!=='setup'||row?.eventId!=='rival-contest')return fail('No active Rival Contest.');
        eventSummary=contest.act(next,row,body,random,now);
      }else if(cityCorrection||body.command==='city-vote'){
        const row=cityCorrection?city.correctable(game):firstOpeningProcedure(game);
        if(flow.stage!=='setup'||row?.eventId!=='city-development')return fail('City Development voting is unavailable.');
        eventSummary=city.act(next,row,body,now,random);
      }else if(ballotRestart){
        const row=ballot.correctable(game);if(!row||flow.stage!=='setup')return fail('Reverse later opening work before restarting this ballot.');
        if(body.command!=='ban-restart'&&!body.playerId)return fail('Select a Trainer to reopen.');
        ballot.restart(next,row,body.command==='ban-restart'?null:body.playerId,body.command==='unban-reopen',now);
        eventSummary=body.command==='ban-restart'?'Ban sequence restarted.':'Ban sequence reopened.';
      }else if(ballotCommand){
        const row=firstOpeningProcedure(game);
        if(flow.stage!=='setup'||!ballot.supported(row))return fail('No active Gym Event ballot.');
        eventSummary=ballot.act(next,row,body,now,random);
      }else if(['reset-presence','reset-guardian'].includes(body.command)){
        const row=firstOpeningProcedure(next);
        if(flow.stage!=='setup'||row?.eventId!=='great-reset')return fail('No current Great Reset choice.');
        eventSummary=require('./event-great-reset').act(next,row,body,now,random);
      }else if(resetRestart){
        const reset=require('./event-great-reset'),row=reset.correctable(game);
        if(flow.stage!=='setup'||!row)return fail('Great Reset is unavailable for restart.');
        reset.restart(next,row);eventSummary='Great Reset restarted with its saved category.';
      }else if(correction){
        const row=smog.correctable(game);
        if(flow.stage!=='setup'||!row)return fail('Reverse later opening work before correcting Clear Smog.');
        if(body.command==='smog-reopen'&&!body.playerId)return fail('Select the Trainer whose choice should reopen.');
        eventSummary=smog.correct(next,row,body.command==='smog-reopen'?body.playerId:null);
      }else if(smogCommand){
        const procedure=firstOpeningProcedure(game);
        if(flow.stage!=='setup'||procedure?.eventId!=='clear-smog')return fail('No current Clear Smog choice.');
        eventSummary=smog.act(next,procedure,body,now);
      }else if(resumeSmog){
        eventSummary='Clear Smog choices opened.';
      }else if (flow.stage === 'pre-gym') {
        if (body.command !== 'pass' || body.playerId !== flow.order[flow.cursor]) return fail('Wait for the current Trainer’s pre-Gym decision.');
        if (!authority.gameplayTrainerIds(game,userId).includes(body.playerId)) return { ok:false,status:403,reason:'You do not control this Trainer.' };
        // Before ordered declarations existed, the cursor also counted passes.
        flow.consecutivePasses = (flow.consecutivePasses ?? flow.cursor) + 1;
        flow.cursor = (flow.cursor + 1) % flow.order.length;
        if (flow.consecutivePasses === flow.order.length) flow.stage = 'complete';
      } else {
        if (body.command !== 'advance') return fail('This stage does not accept Trainer passes.');
        if(flow.stage==='gym-start'&&require('./class-bully').pending(next.state))return fail('Choose a Bully opponent before advancing.');
        if(flow.stage==='gym-start'&&require('./perk-tax-collector').pendingOwner(next.state))return fail('Choose a Tax Collector rival before advancing.');
        if(require('./perk-lucky-find').pending(game))return fail('Choose the Gym Start Item before advancing.');
        if(flow.stage==='gym-start'&&require('./perk-dark-sage').current(game))return fail('Finish Dark Sage before advancing.');
        if(flow.stage==='gym-start' && speciesPerks.pendingOwner(next.state,flow.metaMaker||speciesPerks.opening(next.state)))return fail('Resolve the owner’s Meta Maker choice before advancing.');
        if(flow.stage==='gym-start'&&require('./perk-class-change').pending(game))return fail('Resolve Imposter or pass before advancing.');
        if (flow.stage==='incoming'&&!legacyGymStartSettled(game.state,flow.profile)) {
          const perks=require('./perk-runtime');
          const payments=perks.eliteSponsorPayments(next.state,now);
          perks.applyEliteSponsorPayments(next.state,payments);
          flow.summary=[...(flow.summary||[]),...payments.map(({playerId,amount})=>({playerId,label:'Elite Sponsor +$'+amount}))];
          const grants=require('./perk-runtime').gymStartInventoryGrants(next.state,require('./token-shop-data'),require('./token-effect-contract'));
          openingTokenGrants=grants;
          flow.summary.push(...grants.map(({playerId,item})=>({playerId,label:item.name||'Inventory reward'})));
          if (grants.length) next.state.players=next.state.players.map(player=>{
            const items=grants.filter(g=>g.playerId===player.id).map(g=>g.item);
            return items.length ? {...player,inventory:[...(player.inventory||[]),...items]} : player;
          });
        }
        if (flow.stage === 'modifiers' && flow.profile === 'weighted') {
          const master=(next.state.lingeringStatuses||[]).find(s=>s.type==='victory-road-game-master'&&s.status==='active'&&s.payload?.setup?.gymKey===flow.gymKey&&s.payload.setup.status==='completed');
          if(master){
            const adapters=require('./opening-modifier-adapters'),setup=master.payload.setup;
            if(!flow.gameMasterApplied){
              for(const offer of setup.modifierOffers.filter(o=>setup.modifierIds.includes(o.modifierId)))flow.generation=modifiers.selectSaved(flow.generation,{...offer,instanceId:master.id+':'+offer.modifierId,providers:adapters.providersFor(next.state,now,next),now});
              flow.gameMasterApplied=master.id;flow.gameMasterEventId=setup.eventId;
              flow.generation.status='complete';flow.generation.finalLoad=modifiers.modifierLoad(flow.generation.instances,flow.gymKey);
            }
          }else{
          if(campaign.choiceWindow(flow)&&!flow.generation.campaign.focusTypes?.length)return fail('Choose a Campaign Focus Type for every Trainer before continuing.');
          const adapters=require('./opening-modifier-adapters');
          const attempt=flow.generation.attempts.at(-1);
          if(flow.generation.status==='blocked'&&!attempt?.pool&&attempt?.evaluations?.at(-1)?.unsupported.some(row=>
            ['missing_route_populations','pending_route_encounters','missing_route_context'].includes(row.reason))){
            flow.generation={...flow.generation,context:{...flow.generation.context,...adapters.routeContext(next.state)}};
          }
          forecast.prepare(flow,next.state);
          const providers=adapters.providersFor(next.state,now,next);
          flow.generation=modifiers.step(flow.generation,{providers,random,now});
          if(forecast.advance(flow,next.state,providers))eventSummary='Choose a rolled Modifier for Open Forecast.';
          else require('./modifier-jackpot').settle(next.state,flow.generation,now);
          if(flow.generation.status==='blocked')eventSummary='Weighted Modifier generation is waiting for '+flow.generation.revisions.at(-1).detail+'.';
          if(flow.generation.status==='ready')eventSummary='Weighted Modifier selected. Continue the saturation check.';
          }
        } else if (flow.stage === 'modifiers') {
          // Explicit named QA sources, never a reduced natural selection pool.
          if (!game.gymOpeningLedger?.instances.some(row => row.gymKey === flow.gymKey)) {
            const grant = require('./gym-opening-commands');
            for (const command of ['stage','resolve']) {
              const result = grant.execute(next, { command, gymKey: flow.gymKey, requestId: `${flow.id}:${command}`, expectedVersion: game.version }, userId, now);
              if (!result.ok) throw Error(result.reason); next = result.game;
            }
          } else if (game.state.gymOpening?.status !== 'resolved') throw Error('Resolve the staged League Stimulus first.');
          const generation = structuredClone(flow.generation);
          generation.instances.push({ instanceId: `${flow.id}:league-stimulus`, modifierId: 'league-stimulus', gymKey: flow.gymKey, source: 'controlled-qa', status: 'resolved', contributesToLoad: true });
          flow.draws = [...flow.draws];
          const liveEventProviders = eventModifiers.providersFor(next);
          for (const id of [...eventModifiers.supported.filter(id => id !== 'false-alarm'), ...(flow.profile === 'prevented' ? ['false-alarm'] : [])]) {
            const definition = modifiers.catalog.entries.find(row => row.id === id);
            const result = modifiers.assess(definition, generation, liveEventProviders);
            if (result.status !== 'eligible') throw Error(`Modifier unavailable: ${id} (${result.reason}).`);
            let index = 0;
            if (result.legalParameters.length > 1) { const roll = random(); if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw Error('Invalid RNG.'); flow.draws.push({ modifierId:id,roll }); index = Math.floor(roll * result.legalParameters.length); }
            const parameters = result.legalParameters[index], applied = eventModifiers.providers[id].activateRules(generation.context, parameters);
            generation.context = applied.context;
            generation.instances.push({ instanceId:`${flow.id}:${id}`, modifierId:id, gymKey:flow.gymKey, series:game.state.series, gym:game.state.gym,
              source:'controlled-qa',activationOrder:generation.instances.length+1,parameters,status:'active',contributesToLoad:true,expiresAt:{series:game.state.series,gym:game.state.gym,boundary:'gym-end'} });
          }
          modifiers.validateInstances(generation.instances, flow.gymKey);
          generation.status = 'complete'; generation.finalLoad = modifiers.modifierLoad(generation.instances, flow.gymKey);
          flow.generation = generation;
        }
        if (flow.stage === 'events') {
          const previous = game.gymEventEngine;
          const begun = previous?.evaluations.some(row => row.gymKey === flow.gymKey)
            ? previous
            : events.begin(previous, { gameId:game.id,series:game.state.series,gym:game.state.gym,now,random });
          const ledger = events.evaluate(begun, { gymKey:flow.gymKey,now,random,eligibility:roster.eligibility(game),rules:flow.generation.context.eventRules,selectedEventId:flow.gameMasterEventId });
          next.gymEventEngine = ledger;
          if(ledger.evaluations.find(row=>row.gymKey===flow.gymKey)?.status!=='complete')eventSummary='Event evaluation is waiting for eligibility checks.';
        }
        if(flow.stage==='setup'&&firstOpeningProcedure(next)){
          const row=firstOpeningProcedure(next);
          if(identity.supported(row.eventId))eventSummary=identity.act(next,row,body,now,random);
          else if(roster.supported(row.eventId))eventSummary=roster.act(next,row,body,now,random);
          else if(row.eventId==='draft-night'){market.act(next,row,body,now,random);eventSummary='Draft Night opened.';}
          else eventSummary=row.eventId==='rival-contest'?contest.act(next,row,body,random):row.eventId==='city-development'?city.act(next,row,body,now,random):ballot.supported(row)?ballot.act(next,row,body,now,random):require('./event-great-reset').settle(next,row,now,random);
        }
        if(!eventSummary)flow.stage = stages[stages.indexOf(flow.stage)+1];
      }
    }
    flow.history = [...flow.history, { id:`opening-flow-log:${body.requestId}`,type:'opening-flow',timestamp:now,actorUserId:userId,stage:flow.stage,...(openingTokenGrants?.length ? {perkGrants:openingTokenGrants.map(({playerId,item})=>({playerId,perkId:item.sourceId,inventoryId:item.id}))} : {}),item:eventSummary||`Gym opening: ${flow.stage}.` }];
    if(flow.stage==='gym-start'&&!flow.metaMaker)flow.metaMaker=speciesPerks.opening(next.state);
    if(flow.stage==='gym-start'&&existing?.stage!=='gym-start'){
      if(require('./class-actor-roles').pending(next.state).length)return fail('Finish Casting Call before Gym Start triggers.');
      if(require('./class-supporting-cast').pending(next).length)return fail('Choose Supporting Cast before Gym Start triggers.');
      require('./class-liberation-tactics').settle(next,now);
      require('./perk-tax-collector').open(next.state);
      flow.imposterOwners=flow.order.filter(id=>require('./perk-runtime').has(next.state,id,'imposter'));
      require('./perk-dark-sage').open(next.state,flow);
    }
    flow.receipts = [...flow.receipts, { requestId:body.requestId,userId,fingerprint }];
    if (['pre-gym','complete'].includes(flow.stage)) flow.modifierLoad ??= openingLoad(flow,next.state);
    next.openingFlowLedger = flow;
    if(flow.profile==='weighted'&&!forecast.pending(flow))campaign.publish(next,flow.generation);
    next.state = { ...next.state, openingFlow: { id:flow.id,gymKey:flow.gymKey,stage:flow.stage,profile:flow.profile,
      ...(Number.isInteger(flow.modifierLoad)?{modifierLoad:flow.modifierLoad}:{}),
      summary:flow.summary||[],
      currentPlayerId:flow.stage==='pre-gym'?flow.order[flow.cursor]:null,
      ...(flow.stage==='pre-gym'?{consecutivePasses:flow.consecutivePasses??flow.cursor}:{}),
      openForecast:forecast.view(flow),
      ...(flow.stage==='gym-start'?{metaMakerPlayerId:speciesPerks.pendingOwner(next.state,flow.metaMaker),
        metaMakerCorrectable:flow.metaMaker.decisions.at(-1)?.playerId||''}:{}),
      jackpot:flow.generation.jackpot?{load:flow.generation.jackpot.load,paid:flow.generation.jackpot.entries.length>0}:null,
      campaignChoices:campaign.choiceWindow(flow)?{...flow.generation.campaign.focusChoices}:null,
      campaignFocusOptions:campaign.choiceWindow(flow)?Object.fromEntries(next.state.players.map(p=>[p.id,campaign.focusOptions(next.state,p.id)])):null,
      resetGuardian:flow.stage==='setup'&&firstOpeningProcedure(next)?.eventId==='great-reset'?firstOpeningProcedure(next).guardian:null,
      resetPresence:flow.stage==='setup'?firstOpeningProcedure(next)?.presence&&firstOpeningProcedure(next)?.eventId==='great-reset'?firstOpeningProcedure(next).presence:null:null,
      clearSmog:flow.stage==='setup'?smog.view(next.state,firstOpeningProcedure(next)):null,
      identityEvent:flow.stage==='setup'?identity.view(next,identity.correctable(next)):null,
      rosterEvent:flow.stage==='setup'?roster.view(roster.correctable(next)):null,
      draftNight:flow.stage==='setup'?market.view(market.correctable(next)):null,
      contestClaims:flow.stage==='setup'?Object.entries(contest.correctable(next)?.contest.prizes||{}).filter(([,p])=>p.grant).map(([id])=>id):[],
      canRestartContest:flow.stage==='setup'&&Boolean(contest.correctable(next)),
      contest:flow.stage==='setup'?contest.view(firstOpeningProcedure(next)):null,
      city:flow.stage==='setup'?city.view(city.correctable(next)):null,
      banBallot:flow.stage==='setup'?ballot.view(firstOpeningProcedure(next)):null,
      ballotCorrections:flow.stage==='setup'&&ballot.correctable(next)?{
        direct:!!ballot.correctable(next).ballot.direct,votes:Object.keys(ballot.correctable(next).ballot.ballots),unbans:Object.keys(ballot.correctable(next).ballot.consequences?.choices.choices||{})}:null,
      smogCorrection:flow.stage==='setup'?smog.correctable(next)?.picks.map(p=>p.playerId):undefined,
      canRestartReset:flow.stage==='setup'&&Boolean(require('./event-great-reset').correctable(next)),
      events:(next.gymEventEngine?.procedures || []).filter(row=>row.series===game.state.series && row.gym===game.state.gym).map(row=>({name:events.catalog.entries.find(e=>e.id===row.eventId)?.name,timing:row.timing,status:row.status})),
      selectionActions:forecast.pending(flow)?[]:require('./opening-modifier-adapters').selectionActions(flow.generation),
      teamDrafts:flow.generation.instances.filter(row=>['ability-draft','move-draft'].includes(row.modifierId)&&['natural','game-master'].includes(row.source)).map(row=>[row.instanceId,row.modifierId==='ability-draft'?'Ability Draft':'Move Draft']),
      longMatchId:flow.generation.instances.find(row=>row.modifierId==='long-match'&&['natural','game-master'].includes(row.source))?.instanceId,
      cityFestivalId:flow.generation.instances.find(row=>row.modifierId==='city-festival'&&['natural','game-master'].includes(row.source))?.instanceId,
      modifiers:flow.generation.instances.map(row=>({modifierId:row.modifierId,instanceId:row.instanceId,suppressed:!!row.suppressed,name:row.modifierId==='monotype-campaign'?'Monotype Campaign':modifiers.catalog.entries.find(d=>d.id===row.modifierId).name,
        detail:row.parameters?.eventId ? events.catalog.entries.find(e=>e.id===row.parameters.eventId)?.name : row.parameters?.family ? events.catalog.families[row.parameters.family]?.name : ''})) },
      log:[flow.history.at(-1),...(next.state.log||[])] };
    if (['pre-gym','complete'].includes(flow.stage)) {
      const currentPhase = flow.stage === 'complete' ? 'action' : 'start';
      next.state.currentPhase = currentPhase; next.state.phase = currentPhase;
      next.state.phaseState = { ...next.state.phaseState, [flow.gymKey]: { ...next.state.phaseState?.[flow.gymKey], currentPhase,flowState:flow.stage==='complete'?'action':'preGym' } };
      if(flow.stage==='pre-gym')require('./class-window-commands').completeIdleWindow(next);
      if(flow.stage==='complete'){
        const starterConflict = require('./series-starter').snapshotConflict(game, next.state);
        if (starterConflict) throw Error(starterConflict);
        next.state=require('./class-window-commands').gymEntry(game,next.state,now);
        require('./referee-lifecycle').actionEntry(next.state,now);
        require('./referee-teleport').actionEntry(next,now);
      }
    }
    if((ownerChoice&&!ballotCommand&&body.command!=='draft-pick')||body.command==='pass')require('./class-copy-customization').closeWindow(next,body.playerId,'opening:'+body.requestId);
    return { ok:true,game:next };
  } catch(error) { return fail(error.message); }
}
function normalGymStartGrants(before,next) {
  if (!before || key(next)!==key(before)) return null;
  const current=before.phaseState?.[key(before)], upcoming=next.phaseState?.[key(next)];
  if (current?.currentPhase!=='start' || current.flowState!=='preGym' || upcoming?.currentPhase!=='start' || upcoming.flowState!=='gymStart') return null;
  return require('./perk-runtime').gymStartInventoryGrants(before,require('./token-shop-data'),require('./token-effect-contract'));
}
// Opening setup may add an independent City Development Modifier after generation.
function openingLoad(flow,state) {
  const {instances,finalLoad}=flow.generation;
  const city=(state.modifierInstances||[]).filter(row=>row.source==='city-development' &&
    !instances.some(saved=>saved.instanceId===row.instanceId));
  return (finalLoad ?? modifiers.modifierLoad(instances,flow.gymKey)) + modifiers.modifierLoad(city,flow.gymKey);
}
function snapshotConflict(game, next, {trustedUndo=false}={}) {
  const before=game.state, grants=normalGymStartGrants(before,next);
  if (!trustedUndo && before && ((authority.linked(game) && !before.testingTools?.freeMode) ||
      (game.openingFlowLedger?.gymKey!==key(before) && before.players?.some(p=>require('./perk-runtime').has(before,p.id,'meta-maker')||require('./perk-runtime').has(before,p.id,'tax-collector')||require('./perk-runtime').has(before,p.id,'dark-sage'))))
      && !before.seriesChoiceRequired && timing.phaseFor(before) === 'start') {
    const entersGymStart = timing.phaseStateRecord(before)?.flowState !== 'gymStart' && timing.phaseStateRecord(next)?.flowState === 'gymStart';
    if (entersGymStart || key(before) !== key(next) || timing.phaseFor(next) !== 'start') {
      return 'Begin Gym Start through the weighted opening.';
    }
  }
  if (!trustedUndo && before) {
    const sponsorRows=s=>(s.moneyLedger||[]).filter(row=>row.sourceType==='elite-sponsor');
    const timestamp=next.phaseState?.[key(next)]?.phaseHistory?.at(-1)?.enteredAt;
    const expected=grants ? require('./perk-runtime').eliteSponsorPayments(before,timestamp) : [];
    if (!equal(sponsorRows(next),[...expected,...sponsorRows(before)]) || expected.some(row=>
        !timestamp || next.players?.find(p=>p.id===row.playerId)?.balance!==row.balanceAfter))
      return 'Elite Sponsor payments must match the Gym Start reward.';
  }
  if (grants) {
    for (const player of next.players || []) {
      const prior=before.players?.find(p=>p.id===player.id)?.inventory || [];
      for (const item of player.inventory || []) {
        if (item.sourceType==='perk' && Object.hasOwn(require('./perk-runtime').gymStartPerks,item.sourceId) && !prior.some(i=>i.id===item.id)
            && !grants.some(g=>g.playerId===player.id && g.item.id===item.id)) return 'Unexpected Gym Start Token grant.';
      }
    }
    for (const {playerId,item} of grants) {
      const matches=next.players?.find(p=>p.id===playerId)?.inventory?.filter(i=>i.id===item.id) || [];
      if (matches.length!==1 || Object.keys(item).some(k=>!equal(matches[0][k],item[k])))
        return 'Gym Start must include the earned Gym Start Token.';
    }
  }
  const jackpotRows=s=>(s?.moneyLedger||[]).filter(row=>row.sourceType==='modifier-jackpot');
  if(!equal(jackpotRows(before),jackpotRows(next)))return 'Modifier Jackpot payments require the Gym opening command.';
  const rosterConflict=roster.snapshotConflict(game,next);if(rosterConflict)return rosterConflict;
  if(!equal(game.state?.pokemonAuction,next.pokemonAuction))return 'Auction progression requires server commands.';
  const auctionMoney=s=>(s?.moneyLedger||[]).filter(r=>r.sourceType==='pokemon-auction');
  if(!equal(auctionMoney(game.state),auctionMoney(next)))return 'Auction payments require server commands.';
  const contestConflict=require('./event-contest-rewards').snapshotConflict(game.state,next);if(contestConflict)return contestConflict;
  const ballotConflict=ballot.snapshotConflict(game,next);if(ballotConflict)return ballotConflict;
  const smogConflict=require('./event-clear-smog').snapshotConflict(game,next);
  if(smogConflict)return smogConflict;
  const resetConflict=require('./event-great-reset').snapshotConflict(game,next);
  if(resetConflict)return resetConflict;
  if (!equal(game.state?.openingFlow,next.openingFlow) || Object.hasOwn(next,'openingFlowLedger')) return 'Opening progression is server-owned.';
  const flow = game.openingFlowLedger;
  if (!flow) return '';
  for (const log of flow.history) if (!equal((next.log||[]).find(row=>row.id===log.id),log)) return 'Opening history must be retained.';
  const phaseView=require('./referee-resolution-undo').comparablePhaseState;
  if (flow.stage !== 'complete' && (key(next)!==flow.gymKey || !equal(phaseView(next.phaseState),phaseView(game.state.phaseState)) || next.currentPhase!==game.state.currentPhase || next.phase!==game.state.phase)) return 'Finish all opening procedures and pre-Gym decisions first.';
  return '';
}
// Chain only host transitions. Each step retains its normal checks, log and receipt.
function progress(game,userId,body,options) {
  let result=execute(game,userId,body,options);
  if (!result.ok || result.duplicate || body.auto!==true || !['start','advance'].includes(body.command)
    || result.game.openingFlowLedger.profile!=='weighted') return result;
  let previous=game.state.openingFlow;
  for (let step=0;step<8;step++) {
    const view=result.game.state.openingFlow;
    if (['pre-gym','complete'].includes(view.stage) || view.openForecast || view.campaignChoices) break;
    if (view.stage==='events' && view.jackpot) break;
    const reveal=previous?.stage==='modifiers' && previous.gymKey===view.gymKey &&
      view.modifiers.length>(previous.modifiers?.length||0);
    const run=(command,extra={})=>execute(result.game,userId,{command,gymKey:view.gymKey,
      expectedVersion:result.game.version,requestId:require('node:crypto').randomUUID(),...extra},options);
    if (reveal) {
      for (const action of view.selectionActions.filter(row=>!row.applied)) {
        const applied=run('resolve-selected-modifier',{instanceId:action.instanceId});
        if (!applied.ok || applied.duplicate) break;
        result=applied;
      }
      break;
    }
    if (view.stage===previous?.stage && previous.gymKey===view.gymKey) break;
    if (view.stage==='setup' && view.events.length) break;
    previous=view;
    const advanced=run('advance');
    if (!advanced.ok || advanced.duplicate) break;
    result=advanced;
  }
  return result;
}

module.exports = { recordControl,openingLoad,progress,execute,normalGymStartGrants,snapshotConflict,pendingReason,order,stages };
