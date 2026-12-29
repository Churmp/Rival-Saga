'use strict';

const {isDeepStrictEqual: equal}=require('node:util');
const selection=require('./modifier-selection');
const timing=require('./provisional-declaration-runtime');
const actionRules=require('./modifier-action-rules');
const economy=require('./modifier-economy-commands');
const tokenGrants=require('./modifier-resource-grant-commands');
const adoption=require('./modifier-mystery-adoption');
const statusModifiers=require('./modifier-status-commands');
const rouletteClasses=require('./modifier-roulette-classes');
const restrictedList=require('./modifier-restricted-list');
const classless=require('./modifier-classless');
const openingEventModifiers=new Set(require('./opening-event-modifiers').supported);
const rosterStatusFields=['lingeringStatuses','globalPokemonRules','pokemonRecords'];
const statusChanges=new Set(['roster-amnesty','curse-purge','lingering-curses']);
const actionAllowances=new Set(['extended-hours','public-transit']);
const visitPrices=new Set(['transit-strike','express-service']);
const facilityClosures=new Set(Object.keys(actionRules.closureNames));
const facilityVisitGrants={
  'center-subsidy':'pokemon-center','casino-night':'gamecorner',
  'department-store-vip':'department-store','ranger-mobilization':'ranger-base',
  'move-research-grant':'battle-tent','ability-research-grant':'battle-tent','frontier-vip':'battle-tent',
  'research-breakthrough':'battle-tent','intensive-training':'battle-tent'
};
const gateTargets=['gate-closure','gate-spotlight','detour','gate-breach'];
const victoryRoadModifiers=new Set([...gateTargets,'victory-road-festival','equal-road','golden-road','road-toll']);
const routeDependencies={'route-rush':'route-exploration','explorers-luck':'route-exploration','conservation-order':'extra-encounter-token'};
const targetedRoutes=new Set(['route-festival','trail-closure']);
const permanentRouteChanges=new Set(['new-arrivals','migration-shift']);
const regionalMigration='cross-regional-migration';
const seasonalMigration='native-season';
const routeAcquisition=require('./modifier-route-acquisition');
const rosterModifiers=new Set(['catch-release','type-bounty','discovery-bonus','buyback-program','trading-season']);
const returningPartyClauses=['fresh-faces','old-reliables'];
const battleDrafts=['ability-draft','move-draft'];
const retainedChoiceModifiers=new Set(['move-tutor-day','route-survey','repel-grant']);
const tierShifts=['power-creep','power-recession'];
const partyTypeCounts={'type-rivalry':2,'type-lock':9};
const battlePartyClauses=new Set(['no-recovery','priority-ban','protect-embargo','no-held-items','choice-embargo',
  'all-out-offense','technical-battle','item-clause','ability-clause','no-setup','tier-diversity',
  'open-equipment','berry-season','level-equalizer','type-specialization','weather-license','terrain-license',
  'restricted-division','tier-showcase','natural-league',...tierShifts,'tera-festival','tera-embargo','move-embargo','ability-embargo',
  'stabmons-exhibition','alphabet-cup-exhibition','aaa-exhibition','inheritance-exhibition','bluntmons-exhibition',
  'short-match','long-match','late-registration','free-agency','half-monotype','type-clause','type-diversity',...Object.keys(partyTypeCounts),...returningPartyClauses,...battleDrafts,
  'open-books','open-teamsheets','partial-preview','scouting-report','torment','hidden-information','open-leads','open-preparation',
  'badge-grant','tm-giveaway','move-tutor-day','item-rental','battle-ready-week','loaner-program',...statusChanges,
  'total-amnesty','roster-audit','open-format','monotype-cup','open-enrollment','double-major',
  'restricted-list','identity-crisis','classless-gym']);
const lockedPartyMessage='This Gym already has a locked Battle Party.';
const supported=new Set(['cost-of-living','sale-week','prize-money','hazard-pay','knockout-bonus','high-stakes',
  'type-tax','sponsored-types','clean-sweep','prospect-showcase','public-inventory','trade-deadline','token-holiday','token-embargo',
  'curse-bounty','curse-insurance','open-season','free-exploration','city-pass','loyalty-program','rescue-week','dark-moon','sellers-market',
  'inventory-purge','ceasefire','city-festival','type-draft','rule-echo',
  ...Object.keys(tokenGrants.supported),
  ...retainedChoiceModifiers,
  ...actionAllowances,...visitPrices,...facilityClosures,...Object.keys(facilityVisitGrants),...Object.keys(routeDependencies),
  regionalMigration,seasonalMigration,'type-injection','mystery-adoption','league-stimulus',...targetedRoutes,...permanentRouteChanges,...victoryRoadModifiers,...rosterModifiers,...battlePartyClauses]);
const currentKey=state=>`${state.series}:G${Number(state.gym)}`;
const sourceId=row=>row.id||row.instanceId;

function elapsedOpeningRule(modifierId){
  if(openingEventModifiers.has(modifierId))return 'event_evaluation_complete';
  if(modifierId==='modifier-jackpot')return 'opening_modifier_load_finalized';
  return '';
}

function requireRemainingOpeningEffect(modifierId){
  const elapsed=elapsedOpeningRule(modifierId);
  if(elapsed==='event_evaluation_complete')throw Error('This Gym’s Event evaluation has already closed.');
  if(elapsed==='opening_modifier_load_finalized')throw Error('This Gym’s opening Modifier Load has already been finalized.');
}

function opening(game,gymKey){
  const generation=game.openingFlowLedger?.generation;
  return generation?.gymKey===gymKey?generation:null;
}

function rows(game,gymKey){
  return {
    public:game.state.modifierInstances||[],
    ledger:game.modifierEffectLedger?.instances||[],
    opening:opening(game,gymKey)?.instances??null
  };
}

function writeRows(game,gymKey,updated){
  game.state.modifierInstances=updated.public;
  (game.modifierEffectLedger||={schemaVersion:1,receipts:[],events:[],instances:[]}).instances=updated.ledger;
  if(updated.opening)opening(game,gymKey).instances=updated.opening;
}

function paymentHistory(state){
  const ledger=(state.moneyLedger||[]).filter(row=>!row.undone);
  return {count:ledger.length,latest:ledger[0]??null};
}

function actionUse(state){
  const gym=timing.actionGymState(state);
  return Object.fromEntries(state.players.map(player=>[player.id,timing.actionUsed(gym,player.id,state)]));
}

function wouldInvalidateAction(state,patch){
  const without={...state,modifierInstances:patch.before.public};
  const usage=actionUse(state);
  const commit=timing.activeDestinationCommit(timing.actionGymState(state)??undefined);
  return state.players.some(({id})=>{
    const restored=timing.actionAllowance(without,id);
    if(restored>=timing.actionAllowance(state,id))return false;
    if(usage[id]>Math.max(restored,patch.actionUse[id]??0))return true;
    if(commit?.status!==timing.DESTINATION_STATES.ACCEPTED||commit.playerId!==id)return false;
    const quote=actionRules.visitCost(without,id,commit.locationId);
    return quote.actionCost>restored-usage[id];
  });
}

function visitHistory(state,locations){
  return Object.entries(timing.actionGymState(state)?.playerVisits||{}).sort(([a],[b])=>a.localeCompare(b))
    .flatMap(([playerId,visits])=>visits.filter(row=>locations.includes(row.locationId)&&!row.placeholder
      &&!row.undone&&!row.cancelled&&!['undone','canceled','cancelled'].includes(row.status))
      .map(row=>[playerId,row.id,row.locationId,row.actionCost,row.actionModifierId??null]));
}

function locationsChanged(row,game){
  if(tierShifts.includes(row.modifierId)){
    const savedPool=require('./ranger-visit').savedRentalPool(game,timing.actionGymState(game.state));
    return savedPool?[]:['ranger-base'];
  }
  if(facilityClosures.has(row.modifierId))return row.parameters?.closedLocationIds||[];
  const location=visitPrices.has(row.modifierId)?row.parameters?.locationId:facilityVisitGrants[row.modifierId];
  return location?[location]:[];
}

function wouldCloseAcceptedDestination(state,patch){
  const commit=timing.activeDestinationCommit(timing.actionGymState(state)??undefined);
  return commit?.status===timing.DESTINATION_STATES.ACCEPTED&&!actionRules.closureReason(state,commit.locationId)
    &&actionRules.closureReason({...state,modifierInstances:patch.before.public},commit.locationId);
}

function routeHistory(state,types=[],routes=[]){
  const actions=state.v2?.actionPhaseBySeriesId?.[state.series]?.actions||[];
  const effects=state.v2?.routeEffectOperationsBySeriesId?.[state.series]||[];
  const affects=row=>types.includes(row.type)||routes.some(([routeNumber,includeExtras])=>row.routeNumber===routeNumber
    &&(row.type==='route-exploration'||includeExtras&&row.type==='extra-encounter-token'));
  return [...actions,...effects].filter(row=>affects(row)&&Number(row.gym)===Number(state.gym)
    &&!row.undone&&!row.cancelled&&!['undone','canceled','cancelled'].includes(row.status))
    .map(row=>[row.actionId,row.playerId,row.type,row.actionCost??null,row.actionModifierId??null]);
}

function pendingOnRoute(state,routeNumber){
  return state.v2?.routeEncounterBySeriesId?.[state.series]?.routes?.some(route=>route.routeNumber===routeNumber
    &&route.pendingEncounterOpportunities?.some(opportunity=>opportunity.status==='pending'));
}

function tokenUseHistory(game){
  const {state}=game,gymKey=currentKey(state);
  const operations=state.v2?.routeEffectOperationsBySeriesId?.[state.series]||[];
  const liveDecision=row=>row.series===state.series&&Number(row.gym)===Number(state.gym)&&row.status==='available';
  return {
    provisional:timing.currentProvisional(state)?.id??null,
    retained:(state.tokenHolidayUses||[]).filter(row=>row.gymKey===gymKey).map(row=>row.decisionId),
    consumptions:(state.tokenConsumptions||[]).filter(row=>!row.isVirtualActivation&&['consumed','holiday-retained'].includes(row.status))
      .map(row=>[row.id,row.status]),
    route:operations.filter(row=>row.tokenInventoryId&&Number(row.gym)===Number(state.gym)&&!row.undone
      &&!['undone','canceled','cancelled'].includes(row.status)).map(row=>row.operationId),
    balls:(state.pokemonRecords||[]).filter(({routeEncounterMetadata:row})=>row?.seriesId===state.series
      &&Number(row.acquiredGym)===Number(state.gym)&&row.ballOutcomes?.some(outcome=>outcome.status==='granted')).map(row=>row.id),
    direct:(game.undoFoundation?.decisions||[]).filter(row=>liveDecision(row)&&(['undoEncounterToken','undoEncounterBall'].includes(row.type)
      ||row.type==='undoBulletinDraft'&&!equal(row.beforeInventory,row.afterInventory))).map(row=>row.id)
  };
}

function canRemoveGrantedItem(state,{playerId,item}){
  const owners=state.players.flatMap(player=>(player.inventory||[]).filter(row=>row.id===item.id).map(row=>[player.id,row]));
  if(!equal(owners,[[playerId,item]]))return false;
  if(timing.currentProvisional(state)?.payload?.exactInventoryRecordId===item.id)return false;
  if(state.tokenHolidayUses?.some(row=>row.tokenId===item.id))return false;
  const [collection,key]=item.type==='TM'?['tms','moveId']:['tokens','tokenRecordId'];
  return !(state.transactions||[]).some(row=>['pendingAcceptance','completed'].includes(row.status)
    &&[...(row[collection]||[]),...(row.requested?.[collection]||[])].some(resource=>resource[key]===item.id));
}

function explorerChoices(state){
  const routes=state.v2?.routeEncounterBySeriesId?.[state.series]?.routes||[];
  return routes.flatMap(route=>(route.pendingEncounterOpportunities||[]).filter(row=>row.explorerModifierId
    &&!['undone','canceled','cancelled'].includes(row.status))
    .map(row=>[row.opportunityId,row.explorerModifierId,row.explorerCandidates?.map(candidate=>candidate.residentId)||[]]));
}

function rosterEntries(state){
  return (state.pokemonRecords||[]).filter(row=>!row.rental&&!row.classLease)
    .map(row=>[row.id,row.trainerId,row.ownerId??null,row.status??null,row.rosterType??null,row.catchReleaseOffer?.acquisitionId??null])
    .sort(([a],[b])=>a.localeCompare(b));
}

function gateRollStarted(game){
  return (game.victoryRoad?.rolls||[]).some(row=>row.series===game.state.series&&Number(row.gym)===Number(game.state.gym));
}

function battlePartyLocked(game){
  const gymKey=currentKey(game.state);
  return Boolean(game.serverLockedTeams?.[gymKey]?.length)
    ||Object.values(game.state.battleTeams?.[gymKey]||{}).some(team=>team?.locked)
    ||Boolean(Object.keys(require('./open-preparation-authority').record(game)?.choices||{}).length);
}

function gymStartInventory(game,gymKey){
  const snapshot=game.facilityGymStart;
  return snapshot?.gymKey===gymKey&&Array.isArray(snapshot.inventory)?snapshot.inventory:null;
}

function gymStartOwnership(game,gymKey){
  const snapshot=game.facilityGymStart;
  const baseline=opening(game,gymKey)?.context?.openingOwnership??(snapshot?.gymKey===gymKey?snapshot.openingOwnership:null);
  return baseline&&game.state.players.every(player=>Array.isArray(baseline[player.id]))?baseline:null;
}

function gymStartConsumables(game,gymKey){
  const generation=opening(game,gymKey);
  const snapshot=game.facilityGymStart?.gymKey===gymKey?game.facilityGymStart:null;
  const pools=generation?.context?.openingConsumables??snapshot?.openingConsumables;
  const markedSince=generation?.context?.openingConsumables?generation.createdAt:snapshot?.capturedAt;
  if(!pools||!Number.isFinite(Date.parse(markedSince)))return null;
  const lists=Object.values(pools);
  if(!lists.every(ids=>Array.isArray(ids)&&ids.every(id=>typeof id==='string'&&id)))return null;
  const ids=lists.flat();
  return new Set(ids).size===ids.length?{pools,markedSince}:null;
}

function assessAddition(game,definition,session,providers,savedParameters){
  if(definition.id==='open-enrollment')return {status:'ineligible',reason:'gym_start_choice_closed'};
  if(definition.id==='type-draft'&&typeDraftRouteStarted(game.state))return {status:'ineligible',reason:'first_route_already_started'};
  const assessment=selection.assess(definition,session,providers,savedParameters);
  if(assessment.status!=='eligible')return assessment;
  if(definition.id==='identity-crisis'){
    if(game.state.identityCrisis||require('./victory-road-identity-crisis').reserved(game.state).length)
      return {status:'ineligible',reason:'temporary_primary_classes_active'};
    const participants=rouletteClasses.identityParticipants(game.state);
    if(!participants.length)return {status:'ineligible',reason:'no_unlocked_classes'};
    const awaitingChoice=(game.state.classAcquisitions||[]).filter(row=>row.status==='awaiting-on-obtain');
    if(participants.some(player=>awaitingChoice.some(row=>row.targetPlayerId===player.id&&row.classInstanceId===player.trainerClassInstanceId)))
      return {status:'ineligible',reason:'pending_primary_class_choice'};
    if(participants.some(player=>!player.trainerClassInstanceId||
      game.state.classStateByPlayerId?.[player.id]?.instanceId!==player.trainerClassInstanceId))
      return {status:'unsupported',reason:'missing_owned_class_history'};
    if(require('./rebrand-acquisition').unoccupiedClasses(game.state).length<participants.length)
      return {status:'ineligible',reason:'insufficient_unoccupied_classes'};
  }
  if(definition.id==='double-major'){
    if(Object.values(game.state.doubleMajor?.byPlayerId||{}).some(row=>!row.copiedAccess))
      return {status:'unsupported',reason:'unresolved_secondary_assignment'};
    if(require('./rebrand-acquisition').unoccupiedClasses(game.state).length<game.state.players.length)
      return {status:'ineligible',reason:'insufficient_unoccupied_classes'};
  }
  if(definition.id==='monotype-cup'&&assessment.legalParameters.every(option=>option.campaignRequired))
    return {status:'ineligible',reason:'monotype_campaign_requires_opening'};
  if(definition.id==='rule-echo'&&(!opening(game,session.gymKey)||game.openingFlowLedger.stage!=='complete'))
    return {status:'unsupported',reason:'missing_completed_opening'};
  if(definition.id==='league-stimulus'&&game.gymOpeningLedger?.instances?.some(row=>row.gymKey===session.gymKey
    &&row.modifierId===definition.id&&row.status==='resolved'))return {status:'ineligible',reason:'already_active_nonstackable'};
  if(definition.id==='discovery-bonus'&&!gymStartOwnership(game,session.gymKey))
    return {status:'unsupported',reason:'missing_gym_start_ownership'};
  if(definition.id==='type-bounty'){
    try{return {...assessment,legalParameters:require('./modifier-type-bounty').legalParameters(game)};}
    catch(error){return {status:'unsupported',reason:'campaign_focus_unavailable',error:error.message};}
  }
  return assessment;
}

function removingBadgeGrant(game,gymKey,id){
  const grants=game.modifierEffectLedger?.instances.find(row=>row.id===id&&row.gymKey===gymKey)?.grants;
  if(!Array.isArray(grants)||grants.length!==game.state.players.length)return null;
  return game.state.players.every(player=>Number.isSafeInteger(player.badgePoints)&&player.badgePoints>=1
    &&grants.filter(grant=>grant?.playerId===player.id&&grant.amount===1).length===1)
    ?game.state.players.map(player=>({...player,badgePoints:player.badgePoints-1})):null;
}

function finiteActionCurses(state){
  return statusModifiers.openingStatuses(state,'action').filter(row=>row.isCurse
    &&Number.isSafeInteger(Number(row.durationGyms))&&Number(row.durationGyms)>0);
}

function temporaryChoiceRewards(game,source){
  const rental=source.modifierId==='item-rental';
  const [collection,field]=rental?['players','inventory']:['pokemonRecords','effectBuffs'];
  const choices=game.modifierEffectLedger.instances.find(row=>row.id===sourceId(source))?.choices||[];
  const rewards=choices.map(choice=>{
    const id=rental?choice.inventoryId:choice.buffId;
    const ownerId=rental?choice.playerId:choice.pokemonId;
    const owner=game.state[collection]?.find(row=>row.id===ownerId);
    const matches=(game.state[collection]||[]).flatMap(row=>(row[field]||[]).filter(item=>item.id===id));
    const index=owner?.[field]?.findIndex(item=>item.id===id)??-1;
    const item=owner?.[field]?.[index];
    if(matches.length!==1||!item||(rental?item.sourceId:item.sourceEffectId)!==sourceId(source))return null;
    return {collection,field,ownerId,index,item,...(rental?{}:{trainerId:owner.trainerId})};
  });
  return rewards.includes(null)||new Set(rewards.map(reward=>reward.item.id)).size!==rewards.length?null:rewards;
}

function withoutTemporaryRewards(state,rewards){
  for(const {collection,field,ownerId,item} of rewards){
    state[collection]=state[collection].map(row=>row.id===ownerId?{...row,[field]:row[field].filter(record=>record.id!==item.id)}:row);
  }
}

const temporaryChoiceModifiers=new Set(['item-rental','battle-ready-week']);

function sacrifices(state){
  return (state.actionServiceSessions||[]).filter(row=>row.locationId==='graveyard'&&row.series===state.series
    &&Number(row.gym)===Number(state.gym)&&row.sacrificeLocked&&!['undone','canceled','cancelled'].includes(row.status))
    .map(row=>[row.id,row.darkMoonId??null,row.sacrifices?.map(sacrifice=>sacrifice.id)||[]]);
}

function removeSeason(game,row){
  const season=game.modifierEffectLedger?.instances.find(saved=>saved.id===sourceId(row)&&saved.gymKey===row.gymKey)?.season;
  if(!season?.replaced?.length)throw Error('Restore the saved Native Season slots before removal.');
  if(seasonHasOpenEncounter(game.state,season))
    throw Error('Finish open Route encounters before removing Native Season.');
  const state={...game.state},slots={};
  routeAcquisition.swapSeason(state,season,true,slots);
  return {state,slots,season};
}

function seasonHasOpenEncounter(state,season){
  const affected=new Set(season.replaced.map(slot=>slot.routeId));
  const routes=state.v2?.routeEncounterBySeriesId?.[state.series]?.routes||[];
  return routes.some(route=>affected.has(route.routeId)&&(
    route.pendingEncounterOpportunities?.some(row=>row.status==='pending')
    ||route.encounterResults?.some(row=>row.status==='unresolved')));
}

function assessContext(game,now,removed,removedSeason,classState){
  const gymKey=currentKey(game.state),before=rows(game,gymKey);
  const instances=new Map((before.opening||[]).map(row=>[sourceId(row),row]));
  for(const row of before.public)if(row.gymKey===gymKey)instances.set(sourceId(row),row);
  const kept=[...instances.values()].filter(row=>!removed||sourceId(row)!==removed.id&&row.parentInstanceId!==removed.id);
  const base=removed?.modifierId===seasonalMigration?(removedSeason||removeSeason(game,removed)).state:
    classState||rouletteClasses.remove(game.state,removed);
  const state={...base,modifierInstances:[...before.public.filter(row=>row.gymKey!==gymKey),...kept]};
  if(removed?.modifierId==='badge-grant')state.players=removingBadgeGrant(game,gymKey,removed.id);
  if(temporaryChoiceModifiers.has(removed?.modifierId))withoutTemporaryRewards(state,temporaryChoiceRewards(game,removed));
  if(removed?.modifierId==='restricted-list')state.lingeringStatuses=restrictedList.remove(state,removed,now).statuses;
  const adapters=require('./opening-modifier-adapters');
  return {
    state,
    session:{gym:Number(state.gym),gymKey,instances:kept,context:{...adapters.context(state),
      openingConsumables:gymStartConsumables(game,gymKey)?.pools??null,
      hasActiveCurse:statusModifiers.openingStatuses(state,'action').some(row=>row.isCurse)},
      campaign:opening(game,gymKey)?.campaign||(kept.some(row=>row.modifierId==='monotype-campaign'&&row.status==='active'&&!row.suppressed)?{active:true}:null)},
    providers:adapters.providersFor(state,now,{...game,state})
  };
}

function rosterAuditPools(state,now){
  const teams=require('./server-team-rules');
  return state.players.map(player=>[player.id,teams.rosterAuditCandidates(state,player,Date.parse(now)).map(row=>row.id)]);
}

function customizationGrants(state){
  return (state.pokemonRecords||[]).flatMap(pokemon=>(pokemon.effectBuffs||[])
    .filter(row=>['moveGrant','abilityGrant'].includes(row.type)&&row.series===state.series&&Number(row.gym)===Number(state.gym))
    .map(row=>[pokemon.id,row.id,row.status]));
}

function draftHasDecision(game,id){
  return (game.state.gymBattleDraftAssignments||[]).some(row=>row.sourceId===id)
    ||(game.postRollWindows||[]).some(row=>row.source?.kind==='battle-draft'&&row.source.sourceId===id
      &&['decision','responding'].includes(row.status));
}

function loanerChosen(state,id){
  return Object.values(state.loanerAssignments||{}).some(row=>row.instanceId===id);
}

function typeDraftRouteStarted(state){
  const {firstRouteUsed}=require('./modifier-type-draft');
  return state.players.some(player=>firstRouteUsed(state,player.id));
}

function removalReason(game,row,now,removedSeason){
  if(row.modifierId===seasonalMigration&&!removedSeason){
    try{removeSeason(game,row);}catch{return 'seasonal_slots_unavailable';}
  }
  if(row.parentInstanceId||!supported.has(row.modifierId))return 'missing_action_removal';
  if(victoryRoadModifiers.has(row.modifierId)&&gateRollStarted(game))return 'gate_roll_already_started';
  if(battlePartyClauses.has(row.modifierId)&&battlePartyLocked(game))return 'team_already_locked';
  if(rouletteClasses.supported(row.modifierId)){
    try{rouletteClasses.remove(game.state,row);}catch{return 'missing_temporary_class_history';}
  }
  if(battleDrafts.includes(row.modifierId)&&draftHasDecision(game,sourceId(row)))return 'dependent_draft_decision';
  if(row.modifierId==='loaner-program'&&loanerChosen(game.state,sourceId(row)))return 'dependent_loaner_choice';
  if(row.modifierId==='rule-echo')return game.openingFlowLedger?.stage==='complete'&&opening(game,row.gymKey)?.instances.some(saved=>
    sourceId(saved)===sourceId(row)&&saved.modifierId==='rule-echo'&&saved.status==='active')?'':'missing_source_history';
  if(!(game.modifierEffectLedger?.instances||[]).some(saved=>saved.id===sourceId(row)&&saved.gymKey===row.gymKey
    &&saved.modifierId===row.modifierId&&saved.status==='active'))return 'missing_source_history';
  if(row.modifierId==='type-draft'&&(row.parameters?.picks?.length||typeDraftRouteStarted(game.state)))return 'dependent_type_draft_pick';
  if(row.modifierId==='city-festival'&&!['public','ledger'].every(container=>{
    const children=rows(game,row.gymKey)[container].filter(source=>source.parentInstanceId===sourceId(row)&&source.status==='active');
    return equal(children.map(source=>source.modifierId),row.parameters?.bonusIds);
  }))return 'missing_source_history';
  if(row.modifierId==='badge-grant'&&!removingBadgeGrant(game,row.gymKey,sourceId(row)))return 'invalid_badge_grant';
  if(temporaryChoiceModifiers.has(row.modifierId)&&!temporaryChoiceRewards(game,row))return 'missing_temporary_reward';
  if(row.modifierId==='total-amnesty'&&statusModifiers.auditDependsOnBanSuspension(game.state,
    game.state.modifierInstances.filter(instance=>sourceId(instance)!==sourceId(row)),now))return 'roster_audit_depends_on_amnesty';
  return '';
}

function candidatePool(game,now,removed){
  const {session,providers,state}=assessContext(game,now,removed);
  const eligible=[],excluded=[],unresolved=[];
  const started=gateRollStarted(game);
  const locked=battlePartyLocked(game);
  for(const definition of selection.catalog.entries){
    const modifierId=definition.id;
    const elapsed=elapsedOpeningRule(modifierId);
    if(elapsed){
      excluded.push({modifierId,reason:elapsed});
      continue;
    }
    if(modifierId===removed?.modifierId){
      excluded.push({modifierId,reason:'same_modifier'});
      continue;
    }
    if(started&&victoryRoadModifiers.has(modifierId)){
      excluded.push({modifierId,reason:'gate_roll_already_started'});
      continue;
    }
    if(locked&&battlePartyClauses.has(modifierId)){
      excluded.push({modifierId,reason:'team_already_locked'});
      continue;
    }
    const result=assessAddition({...game,state},definition,session,providers);
    if(result.status==='ineligible')excluded.push({modifierId,reason:result.reason});
    else if(result.status==='unsupported'||!supported.has(modifierId))unresolved.push({modifierId,
      reason:result.status==='unsupported'?result.reason:'missing_action_activation'});
    else if((modifierId==='sellers-market'||modifierId==='city-festival'&&result.legalParameters.some(option=>option.bonusIds.includes('sellers-market')))
      &&!gymStartInventory(game,session.gymKey))
      unresolved.push({modifierId,reason:'missing_gym_start_inventory'});
    else if(modifierId==='trail-closure'&&result.legalParameters.some(option=>pendingOnRoute(game.state,option.routeNumber)))
      unresolved.push({modifierId,reason:'pending_encounter_on_eligible_route'});
    else eligible.push({modifierId,weight:definition.weight,legalParameters:result.legalParameters});
  }
  return {eligible,excluded,unresolved,ready:unresolved.length===0&&eligible.length>0};
}

function activeTargets(instances,gymKey){
  // Older opening saves label completed permanent Route changes as active.
  return instances.filter(row=>row.gymKey===gymKey&&row.status==='active'&&!row.parentInstanceId
    &&!permanentRouteChanges.has(row.modifierId)&&!elapsedOpeningRule(row.modifierId));
}

function preflight(game,now){
  const gymKey=currentKey(game.state);
  if(timing.phaseFor(game.state)!=='action')return {ready:false,reason:'action_phase_required'};
  const {session}=assessContext(game,now);
  const options=activeTargets(session.instances,gymKey);
  const add=candidatePool(game,now);
  const targets=options.map(row=>{
    const instanceId=sourceId(row);
    let reason=removalReason(game,row,now),replacementGame=game;
    if(!reason&&row.modifierId==='classless-gym'&&classless.deferred(game.state,instanceId).length){
      try{replacementGame=classless.previewRelease(game,{id:instanceId},now);}
      catch{reason='unresolved_deferred_class_acquisition';}
    }
    return {instanceId,modifierId:row.modifierId,reason,replacement:reason?null:candidatePool(replacementGame,now,{...row,id:instanceId})};
  });
  const ready=add.ready&&targets.every(target=>!target.reason&&target.replacement.ready);
  return {ready,gymKey,emptyGym:targets.length===0,add,targets};
}

function apply(game,operation,now){
  const source=(game.state.modifierInstances||[]).find(row=>row.id===operation.removeId&&row.gymKey===currentKey(game.state)
    &&row.modifierId==='classless-gym'&&row.status==='active');
  if(timing.phaseFor(game.state)!=='action'||!source||!classless.deferred(game.state,source.id).length)
    return applyMutation(game,operation,now);
  const staged=structuredClone(game),release={};
  const sources=staged.state.modifierInstances;
  staged.state.modifierInstances=sources.filter(row=>row.id!==source.id);
  const {pending}=classless.resume(staged,release,now,{modifierId:source.id,phase:'action'});
  staged.state.modifierInstances=sources;
  const undo=applyMutation(staged,operation,now);
  const activities=(game.activity||[]);
  undo.classlessRelease={fields:release.classlessResumption.map(change=>({
    key:change.key,before:Object.hasOwn(game.state,change.key)?{value:change.before}:{},after:{value:change.after}
  })),hadActivity:Object.hasOwn(game,'activity'),activity:pending.map(id=>{
    const index=activities.findIndex(row=>row.id===id);
    return {id,index,...(index>=0?{before:activities[index]}:{}),after:staged.activity.find(row=>row.id===id)};
  })};
  Object.assign(game,staged);
  return structuredClone(undo);
}

function applyMutation(game,{removeId,addModifierId,parameters={},instanceId,grantSelections,routeSeed,rentalPool,markedByPlayerId,markedTokenIds,loanerPool,classSeed,presenceChoices,careerSelections},now){
  const {state}=game,gymKey=currentKey(state);
  if(timing.phaseFor(state)!=='action')throw Error('Gym Modifier Roulette requires the Action Phase.');
  if(!removeId&&!addModifierId)throw Error('Choose a Gym Modifier to add or remove.');
  const before=rows(game,gymKey);
  const savedTarget=removeId&&[...before.public,...(before.opening||[])].find(row=>row.gymKey===gymKey&&sourceId(row)===removeId);
  requireRemainingOpeningEffect(savedTarget?.modifierId);
  requireRemainingOpeningEffect(addModifierId);
  const current=activeTargets(before.public,gymKey);
  const removed=removeId?(current.find(row=>row.id===removeId)
    ||(savedTarget?.modifierId==='rule-echo'&&savedTarget.status==='active'?{...savedTarget,id:removeId}:null)):null;
  const removedSeason=removed?.modifierId===seasonalMigration?removeSeason(game,removed):null;
  if(removeId){
    const reason=removed?removalReason(game,removed,now,removedSeason):'missing_action_removal';
    if(reason==='missing_action_removal')
      throw Error('This active Gym Modifier needs its own removal lifecycle.');
    if(reason==='missing_source_history')
      throw Error('Restore the current Gym Modifier history before removing it.');
    if(reason==='gate_roll_already_started')
      throw Error('This Gym’s Victory Road results have already been drawn.');
    if(reason==='team_already_locked')throw Error(lockedPartyMessage);
    if(reason==='missing_temporary_class_history')throw Error('Restore the saved temporary Class assignments before removal.');
    if(reason==='dependent_draft_decision')throw Error('Resolve the draft Reroll or undo its assignment before removing this Gym draft.');
    if(reason==='dependent_loaner_choice')throw Error('Undo Trainer Loaner choices before removing Loaner Program.');
    if(reason==='dependent_type_draft_pick')throw Error('Undo Type Draft picks and first Route Actions before removing Type Draft.');
    if(reason==='invalid_badge_grant')throw Error('Restore the saved temporary Badge Points before removing Badge Grant.');
    if(reason==='missing_temporary_reward')throw Error('Restore the exact temporary rewards before removing this Gym Modifier.');
    if(reason==='roster_audit_depends_on_amnesty')throw Error('Undo Roster Audit before restoring the Ban List.');
  }

  let added;
  let routeState, privateEffect, adoptionState, adoptionGame, echoTarget;
  if(removedSeason)routeState=removedSeason.state.v2.routeEncounterBySeriesId[state.series];
  let stimulusPayments;
  let classState=rouletteClasses.remove(state,removed);
  let grantedItems;
  let statusState;
  const listRemoval=removed?.modifierId==='restricted-list'?restrictedList.remove(state,removed,now):null;
  const removedRewards=temporaryChoiceModifiers.has(removed?.modifierId)?temporaryChoiceRewards(game,removed):[];
  let badgePlayers=removed?.modifierId==='badge-grant'?removingBadgeGrant(game,gymKey,removed.id):null;
  if(addModifierId){
    if(!supported.has(addModifierId))throw Error('This Gym Modifier needs its own Action Phase activation lifecycle.');
    if(victoryRoadModifiers.has(addModifierId)&&gateRollStarted(game))throw Error('This Gym’s Victory Road results have already been drawn.');
    if(battlePartyClauses.has(addModifierId)&&battlePartyLocked(game))throw Error(lockedPartyMessage);
    if(typeof instanceId!=='string'||!instanceId||[...before.public,...before.ledger,...(before.opening||[])]
      .some(row=>row.id===instanceId||row.instanceId===instanceId))throw Error('Gym Modifier Roulette requires a new saved source ID.');
    const definition=selection.catalog.entries.find(row=>row.id===addModifierId);
    const {session,providers,state:replacementState}=assessContext(game,now,removed,removedSeason,classState);
    const typeCount=partyTypeCounts[addModifierId];
    let comparableParameters=parameters;
    if(addModifierId==='type-draft'){
      const types=parameters?.types;
      if(!Array.isArray(types)||Object.keys(parameters).length!==1||types.length!==5||new Set(types).size!==5
        ||!types.every(type=>require('./modifier-type-bounty').types.includes(type)))
        throw Error('Restore the five different saved Type Draft types.');
      if(typeof routeSeed!=='string'||!routeSeed.trim())throw Error('Restore the private Type Draft Route draw.');
      comparableParameters={};
    }
    if(typeCount){
      const types=parameters?.types;
      const legalTypes=require('./modifier-type-bounty').types;
      if(!Array.isArray(types)||Object.keys(parameters).length!==1||types.length!==typeCount||new Set(types).size!==typeCount
        ||!types.every(type=>legalTypes.includes(type)))
        throw Error('The saved Modifier parameters are no longer eligible.');
      comparableParameters={types:[...types].sort()};
    }
    // The draw can enumerate Type Lock's options. Activation only needs the saved roll.
    const assessment=assessAddition({...game,state:replacementState},definition,session,providers,typeCount?parameters:undefined);
    if(assessment.reason==='gym_start_choice_closed')throw Error('Open Enrollment choices closed at Gym Start.');
    if(assessment.reason==='first_route_already_started')throw Error('Type Draft requires each Trainer’s first Route Action to be available.');
    if(assessment.reason==='pending_primary_class_choice')throw Error('Finish the pending Class reward choice before activating Identity Crisis.');
    if(assessment.reason==='monotype_campaign_requires_opening')throw Error('Every Trainer needs a legal Monotype Cup Party. A Campaign starts during Gym opening.');
    if(assessment.reason==='missing_completed_opening')throw Error('Restore the completed current Gym opening before activating Rule Echo.');
    if(assessment.reason==='missing_gym_start_ownership')throw Error('Restore the saved Gym Start ownership before activating Discovery Bonus.');
    if(assessment.reason==='missing_opening_inventory')throw Error('Restore the saved Gym Start Tokens before activating Inventory Purge.');
    if(assessment.error)throw Error(assessment.error);
    if(assessment.status!=='eligible')throw Error(`${definition.name} is not eligible for this Gym.`);
    if(removed?.modifierId===addModifierId)throw Error('Choose a different Modifier for a replacement.');
    if(!assessment.legalParameters.some(option=>equal(typeCount?{types:[...option.types].sort()}:option,comparableParameters)))
      throw Error('The saved Modifier parameters are no longer eligible.');
    if(addModifierId==='rule-echo')echoTarget=session.instances.find(row=>sourceId(row)===parameters.targetInstanceId);
    if(addModifierId==='trail-closure'&&pendingOnRoute(state,parameters.routeNumber))
      throw Error('Resolve the pending encounter before closing this Route.');
    const activationOrder=before.public.filter(row=>row.gymKey===gymKey)
      .reduce((max,row)=>Math.max(max,Number(row.activationOrder||0)),0)+1;
    let effectParameters=parameters,markedSince;
    if(addModifierId==='discovery-bonus')effectParameters={openingOwnership:gymStartOwnership(game,gymKey)};
    if(addModifierId==='loaner-program'){
      const tier=require('./team-form-rules').gymNaturalTier(replacementState);
      const legalNames=new Set(require('./modifier-route-acquisition').loanerCandidates(replacementState).map(row=>row.displayName));
      if(!Array.isArray(loanerPool)||loanerPool.length!==5||new Set(loanerPool.map(row=>row?.id)).size!==5
        ||new Set(loanerPool.map(row=>row?.name)).size!==5
        ||loanerPool.some(row=>typeof row?.id!=='string'||!row.id||row.tier!==tier||!legalNames.has(row.name)))
        throw Error('Restore the five saved natural-tier Loaner offers.');
      effectParameters={pool:loanerPool.map(({id,name,tier})=>({id,name,tier}))};
    }
    if(addModifierId==='inventory-purge'){
      const baseline=gymStartConsumables(game,gymKey);
      const pools=Object.values(baseline.pools);
      const quota=pools.reduce((total,pool)=>total+Math.min(2,pool.length),0);
      if(!Array.isArray(markedTokenIds)||markedTokenIds.length!==quota||new Set(markedTokenIds).size!==quota
        ||pools.some(pool=>pool.filter(id=>markedTokenIds.includes(id)).length!==Math.min(2,pool.length)))
        throw Error('Restore the exact legal Inventory Purge marks for each opening Trainer.');
      effectParameters={markedTokenIds};
      markedSince=baseline.markedSince;
    }
    if(returningPartyClauses.includes(addModifierId))effectParameters=require('./modifier-party-history').previousParty(game);
    if(addModifierId==='roster-audit'){
      const pools=rosterAuditPools(replacementState,now);
      if(!markedByPlayerId||Object.keys(markedByPlayerId).length!==pools.length||pools.some(([playerId,pool])=>{
        const marks=markedByPlayerId[playerId];
        return !Array.isArray(marks)||marks.length!==Math.min(3,pool.length)||new Set(marks).size!==marks.length
          ||marks.some(id=>!pool.includes(id));
      }))throw Error('Restore the exact legal Roster Audit marks for each Trainer.');
      effectParameters={markedByPlayerId};
    }
    added={id:instanceId,instanceId,modifierId:addModifierId,gymKey,series:state.series,gym:state.gym,
      source:'modifier-roulette',status:'active',activationOrder,contributesToLoad:true,createdAt:now,
      awardedPlayerIds:[],awards:[],...(Object.keys(effectParameters).length?{parameters:structuredClone(effectParameters)}:{}),
      ...(markedSince?{markedSince}:{})};
    if(addModifierId==='double-major'){
      classState=rouletteClasses.draw(replacementState,added,classSeed,now,careerSelections);
      privateEffect={doubleMajorSeed:classSeed};
    }
    if(addModifierId==='classless-gym'||addModifierId==='identity-crisis'){
      classState=rouletteClasses.activate(replacementState,added,classSeed,presenceChoices,now,careerSelections);
      if(addModifierId==='identity-crisis')privateEffect={identityCrisisSeed:classSeed};
    }
    if(addModifierId==='restricted-list'){
      const ballot={};
      added.parameters=restrictedList.start(replacementState,ballot);
      privateEffect={participantIds:ballot.participantIds,ballots:ballot.ballots};
    }
    if(addModifierId==='type-draft'){
      const draft={};
      require('./modifier-type-draft').stage(replacementState,draft,{parameters:{types:[...parameters.types]},injectionSeed:routeSeed});
      added.parameters=draft.parameters;
      privateEffect={injectionSeed:draft.injectionSeed};
    }
    if(Object.hasOwn(tokenGrants.supported,addModifierId)||addModifierId==='tm-giveaway'){
      const randomGrant=['token-drop','tm-giveaway'].includes(addModifierId);
      const saved=randomGrant?grantSelections:[];
      if(!Array.isArray(saved)||randomGrant&&(saved.length!==state.players.length
        ||state.players.some(player=>saved.filter(row=>row?.playerId===player.id).length!==1)))
        throw Error(`Restore the saved ${definition.name} result for every Trainer.`);
      const inventoryState={players:state.players.map(player=>({...player,inventory:[...(player.inventory||[])]}))};
      const grant=addModifierId==='tm-giveaway'?require('./modifier-development-commands').grantTms:tokenGrants.grantTokens;
      added.grants=grant(inventoryState,added,now,{saved,random:()=>NaN});
      added.status='resolved';added.resolvedAt=now;
      grantedItems=inventoryState.players.map((player,index)=>({playerId:player.id,item:player.inventory.at(-1),
        hadInventory:Object.hasOwn(state.players[index],'inventory')}));
    }
    if(addModifierId==='badge-grant'){
      const badgeState={players:state.players};
      require('./modifier-development-commands').grantBadges(badgeState,added);
      badgePlayers=badgeState.players;
    }
    if(addModifierId==='league-stimulus'){
      const grants=require('./gym-opening-commands').stimulusGrants(replacementState);
      stimulusPayments=grants.map(({playerId,before,after,...income})=>({...income,id:JSON.stringify([instanceId,playerId]),playerId,
        balanceBefore:before,balanceAfter:after,sourceType:'league-stimulus',sourceLabel:'League Stimulus',modifierInstanceId:instanceId,
        direction:'gain',series:state.series,gym:state.gym,phase:'action',timestamp:now}));
      privateEffect={grants};
      added.status='resolved';added.resolvedAt=now;
    }
    if(addModifierId==='mystery-adoption'){
      if(!Array.isArray(grantSelections)||grantSelections.length!==state.players.length)
        throw Error('Restore the saved Mystery Adoption species for every Trainer.');
      const names=new Map(grantSelections.map(row=>[row?.playerId,row?.name]));
      if(!state.players.every(player=>typeof names.get(player.id)==='string'&&names.get(player.id).length))
        throw Error('Restore the saved Mystery Adoption species for every Trainer.');
      adoptionState=adoption.stage(replacementState);
      adoptionGame={...game,state:adoptionState};
      const record={...added};
      adoption.apply(adoptionState,record,null,null,now,names,adoptionGame);
      privateEffect={adoptions:record.adoptions,acquisitionBatch:record.acquisitionBatch,
        ...(record.bonusRoot?{bonusRoot:record.bonusRoot}:{})};
      added.status='resolved';added.resolvedAt=now;
    }
    if(addModifierId===regionalMigration){
      if(typeof routeSeed!=='string'||!routeSeed.trim())throw Error('Restore the private Route draw before applying this Modifier.');
      privateEffect={routeAdditions:routeAcquisition.routeAdditions(replacementState,added,{seed:routeSeed})};
    }else if(permanentRouteChanges.has(addModifierId)||addModifierId===seasonalMigration){
      if(typeof routeSeed!=='string'||!routeSeed.trim())throw Error('Restore the private Route draw before applying this Modifier.');
      const acquisition=require('./modifier-route-acquisition');
      const populations=replacementState.v2.routeEncounterBySeriesId;
      routeState=structuredClone(populations[state.series]);
      const staged={...replacementState,v2:{...replacementState.v2,routeEncounterBySeriesId:{...populations,[state.series]:routeState}}};
      if(addModifierId===seasonalMigration){
        privateEffect={season:acquisition.migrate(staged,{seed:routeSeed},instanceId)};
        added.parameters={seasonalCount:privateEffect.season.replaced.length};
      }else if(addModifierId==='migration-shift'){
        const migration=acquisition.migrate(staged,{seed:routeSeed});
        privateEffect={migration:{...migration,afterRevision:routeState.revision}};
        added.parameters={replacedCount:migration.replaced.length};
      }else{
        privateEffect={routeAdditions:acquisition.routeAdditions(staged,added,{seed:routeSeed})};
      }
      if(permanentRouteChanges.has(addModifierId)){added.status='resolved';added.resolvedAt=now;}
    }
    if(retainedChoiceModifiers.has(addModifierId)){
      added.choices=[];
      added.usedPlayerIds=[...new Set(before.ledger.filter(row=>row.gymKey===gymKey&&row.modifierId===addModifierId
        &&row.status==='canceled'&&row.canceledBy==='modifier-roulette').flatMap(row=>(row.choices||[]).map(choice=>choice.playerId)))];
    }
    if(addModifierId==='move-tutor-day')added.parameters={opportunities:1};
    if(temporaryChoiceModifiers.has(addModifierId))added.choices=[];
    if(statusChanges.has(addModifierId)){
      const base=listRemoval?{...state,lingeringStatuses:listRemoval.statuses}:state;
      statusState={...base};
      for(const field of rosterStatusFields)if(base[field]){
        statusState[field]=Array.isArray(base[field])?base[field].map(row=>({...row})):{...base[field]};
      }
      const priorExtensions=addModifierId==='lingering-curses'?before.ledger.filter(row=>row.gymKey===gymKey
        &&row.modifierId===addModifierId&&row.status==='canceled'&&row.canceledBy==='modifier-roulette').map(sourceId):[];
      added.parameters=statusModifiers.apply(base,statusState,added,now,'action',priorExtensions);
      added.statusPatch=added.statusPatch.map(({path,before,after})=>({path,
        ...(before===undefined?{}:{before}),...(after===undefined?{}:{after})}));
      if(addModifierId==='curse-purge'){added.status='resolved';added.resolvedAt=now;}
    }
    if(addModifierId==='item-rental'){
      const catalog=require('./modifier-development-commands').itemPool();
      if(!Array.isArray(rentalPool)||rentalPool.length!==5||new Set(rentalPool.map(row=>row?.id)).size!==5
        ||rentalPool.some(row=>!Number.isFinite(row?.roll)||row.roll<0||row.roll>=1||!catalog.some(item=>item.id===row.id)))
        throw Error('Restore the five saved Item Rental offers.');
      added.parameters={pool:rentalPool.map(({id,roll})=>{
        const {name,tier}=catalog.find(row=>row.id===id);
        return {id,name,tier,roll};
      })};
    }
  }

  const cancel=list=>list.map(row=>removeId&&((row.id??row.instanceId)===removeId||row.parentInstanceId===removeId)
    ?{...row,status:'canceled',canceledAt:now,canceledBy:'modifier-roulette'}:row);
  const updated={public:cancel(before.public),ledger:cancel(before.ledger),opening:before.opening?cancel(before.opening):null};
  if(echoTarget&&!updated.opening.some(row=>sourceId(row)===sourceId(echoTarget)))
    updated.opening.push({...structuredClone(echoTarget),instanceId:sourceId(echoTarget)});
  const newChildren=require('./modifier-rule-echo').children(added);
  if(newChildren.some(child=>[...before.public,...before.ledger,...(before.opening||[])].some(row=>sourceId(row)===child.id)))
    throw Error('Gym Modifier Roulette requires new saved Festival bonus IDs.');
  const removedChildren=removed?before.public.filter(row=>row.parentInstanceId===removeId&&row.status==='active'):[];
  for(const source of added?[added,...newChildren]:[]){
    const project=Array.isArray(source.choices)?require('./modifier-development-commands').publicInstance
      :source.parameters||source.parentInstanceId?require('./modifier-facility-commands').publicInstance:economy.publicInstance;
    updated.public.push(project(source));
    if(source.modifierId==='sellers-market'){
      const inventory=gymStartInventory(game,gymKey);
      if(!inventory)throw Error('Restore the saved Gym Start inventory before activating Seller’s Market.');
      updated.ledger.push({...source,startingInventory:structuredClone(inventory)});
    }else updated.ledger.push(source===added&&privateEffect?{...source,...privateEffect}:source);
    if(updated.opening)updated.opening.push(structuredClone(source));
  }
  const affectedSources=[removed,added,...removedChildren,...newChildren].filter(Boolean);
  const affectedLocations=[...new Set(affectedSources.flatMap(row=>locationsChanged(row,game)))];
  const affectedRouteTypes=[...new Set([removed,added].flatMap(row=>[regionalMigration,seasonalMigration].includes(row?.modifierId)
    ?['route-exploration','extra-encounter-token']:[routeDependencies[row?.modifierId]]).filter(Boolean))];
  const affectedRoutes=[removed,added].filter(row=>targetedRoutes.has(row?.modifierId))
    .map(row=>[row.parameters?.routeNumber,row.modifierId==='trail-closure']);
  const stimulusLedger=stimulusPayments&&[...stimulusPayments,...(state.moneyLedger||[])];
  const patch={gymKey,before:structuredClone(before),after:structuredClone(updated),
    payments:structuredClone(paymentHistory(stimulusLedger?{moneyLedger:stimulusLedger}:adoptionState||state)),
    ...(addModifierId==='open-format'?{customizationGrants:customizationGrants(state)}:{}),
    ...(removed?.modifierId==='roster-audit'&&removed.parameters?.markedByPlayerId
      ?{restoredAuditMarks:structuredClone(removed.parameters.markedByPlayerId)}:{}),
    ...(removed?.modifierId==='monotype-cup'?{restoresMonotypeCup:true}:{}),
    ...(listRemoval?.changes.length?{restrictedRemoval:structuredClone(listRemoval.changes)}:{}),
    ...(addModifierId==='classless-gym'?{classlessSourceId:added.id}:{}),
    ...(stimulusPayments?{stimulusPayments:structuredClone(stimulusPayments),hadMoneyLedger:Object.hasOwn(state,'moneyLedger')}:{}),
    ...(adoptionState?{adoptionId:added.id,rosterFields:state.players.map(player=>({id:player.id,hadNames:Object.hasOwn(player,'pokemon'),
      hadIds:Object.hasOwn(player,'pokemonIds')})),hadRoster:Object.hasOwn(state,'pokemonRecords')}:{}),
    ...(permanentRouteChanges.has(addModifierId)?{routeChangeId:added.id}:{}),
    ...(addModifierId==='type-injection'?{injectionSourceId:added.id}:{}),
    ...(battleDrafts.includes(addModifierId)?{battleDraftSourceId:added.id}:{}),
    ...([removed,added].some(row=>row?.modifierId==='type-draft')?{checksTypeDraftRoutes:true}:{}),
    ...(addModifierId==='loaner-program'?{loanerSourceId:added.id}:{}),
    ...(grantedItems?{grantedItems:structuredClone(grantedItems)}:{}),
    ...(removedRewards.length?{removedRewards:structuredClone(removedRewards)}:{}),
    ...(statusState?{statusSourceId:added.id}:{}),
    ...(removed?.modifierId==='lingering-curses'?{finiteCurseIds:finiteActionCurses(state).map(row=>row.id)}:{}),
    ...(removed?.modifierId==='roster-amnesty'?{restrictionKeys:statusModifiers.restrictionKeys(state)}:{}),
    ...(badgePlayers?{badgeChanges:badgePlayers.map((player,index)=>({playerId:player.id,after:player.badgePoints,
      before:state.players[index].badgePoints,hadBadges:Object.hasOwn(state.players[index],'badgePoints')}))}:{}),
    ...(affectedLocations.length?{affectedLocations,visits:visitHistory(state,affectedLocations)}:{}),
    ...(affectedRouteTypes.length||affectedRoutes.length?{affectedRouteTypes,affectedRoutes,
      routeActions:routeHistory(state,affectedRouteTypes,affectedRoutes)}:{}),
    ...([removed,added].some(row=>row?.modifierId==='explorers-luck')?{explorerChoices:explorerChoices(state)}:{}),
    ...([removed,added].some(row=>rosterModifiers.has(row?.modifierId))?{rosterEntries:rosterEntries(adoptionState||state)}:{}),
    ...([removed,added].some(row=>victoryRoadModifiers.has(row?.modifierId))?{affectsVictoryRoad:true}:{}),
    ...([removed,added].some(row=>battlePartyClauses.has(row?.modifierId))?{affectsBattleParty:true}:{}),
    ...([removed,added].some(row=>['token-holiday','token-embargo'].includes(row?.modifierId))?{tokenUses:tokenUseHistory(game)}:{}),
    ...(affectedSources.some(row=>row.modifierId==='dark-moon')?{graveyardSacrifices:sacrifices(state)}:{}),
    ...([removed,added].some(row=>actionAllowances.has(row?.modifierId))?{actionUse:actionUse(state)}:{}),
    ...([removed,added].some(row=>facilityClosures.has(row?.modifierId))?{affectsFacilityClosures:true}:{}),
    hadPublic:Object.hasOwn(state,'modifierInstances'),hadLedger:Object.hasOwn(game,'modifierEffectLedger')};
  if(classState!==state)patch.classes=rouletteClasses.patch(state,classState);
  writeRows(game,gymKey,updated);
  if(listRemoval?.changes.length)state.lingeringStatuses=listRemoval.statuses;
  if(statusState)for(const field of rosterStatusFields)if(Object.hasOwn(statusState,field))state[field]=statusState[field];
  if(routeState)state.v2.routeEncounterBySeriesId[state.series]=routeState;
  if(badgePlayers)state.players=badgePlayers;
  withoutTemporaryRewards(state,removedRewards);
  if(stimulusPayments){
    state.moneyLedger=stimulusLedger;
    for(const payment of stimulusPayments)state.players.find(p=>p.id===payment.playerId).balance=payment.balanceAfter;
  }
  if(adoptionState){
    adoption.commit(state,adoptionState);
    if(adoptionGame.fightingDrawReplay)game.fightingDrawReplay=adoptionGame.fightingDrawReplay;
    if(privateEffect.bonusRoot){
      state.interactionEvents=adoptionState.interactionEvents;
      game.activity=adoptionGame.activity;
    }
  }
  for(const grant of grantedItems||[])(state.players.find(player=>player.id===grant.playerId).inventory||=[]).push(grant.item);
  if(grantedItems&&require('./perk-lucky-modifier').queue(game,added,now))patch.luckyGrantSource=added.id;
  if(patch.classes){
    rouletteClasses.write(state,patch.classes,'after');
    patch.classes.context=rouletteClasses.context(game);
  }
  if(removedSeason||addModifierId===seasonalMigration){
    const side=removedSeason?'prior':'seasonal',season=removedSeason?.season??privateEffect.season;
    patch.nativeSeason={id:removedSeason?removeId:added.id,side,known:routeAcquisition.knownSeasonSlots(state,season,side),
      ...(removedSeason?{slots:removedSeason.slots}:{})};
  }
  return patch;
}

function reverse(game,patch){
  if(!patch.classlessRelease)return reverseMutation(game,patch);
  const staged=structuredClone(game);
  reverseMutation(staged,patch);
  const {fields,activity,hadActivity}=patch.classlessRelease;
  const history=fields.find(c=>c.key==='rosterAcquisitions');
  if(history){const blocked=require('./acquisition-history').choiceRemovalReason(game,history.before.value,history.after.value);if(blocked)throw Error(blocked);}
  if(activity.some(change=>!equal(staged.activity?.find(row=>row.id===change.id),change.after))
    ||fields.some(change=>!equal(staged.state[change.key],change.after.value)))
    throw Error('Undo later Class acquisitions or reward uses before restoring Classless Gym.');
  for(const {key,before} of fields){
    if(Object.hasOwn(before,'value'))staged.state[key]=structuredClone(before.value);
    else delete staged.state[key];
  }
  if(activity.length){
    staged.activity=(staged.activity||[]).filter(row=>!activity.some(change=>change.id===row.id));
    for(const change of activity.filter(row=>row.index>=0).sort((a,b)=>a.index-b.index))
      staged.activity.splice(change.index,0,structuredClone(change.before));
    if(!hadActivity&&!staged.activity.length)delete staged.activity;
  }
  Object.assign(game,staged);
}

function reverseMutation(game,patch){
  if(patch.classes)rouletteClasses.verify(game,patch.classes);
  if(patch.classlessSourceId&&classless.deferred(game.state,patch.classlessSourceId).length)
    throw Error('Undo later Class acquisitions before correcting Classless Gym.');
  if(patch.injectionSourceId&&Object.values(game.state.personalRouteInjections||{}).some(choice=>choice.instanceId===patch.injectionSourceId))
    throw Error('Undo later Type Injection choices before correcting this Gym Modifier change.');
  if(currentKey(game.state)!==patch.gymKey||timing.phaseFor(game.state)!=='action'
    ||!equal(rows(game,patch.gymKey),patch.after)||!equal(paymentHistory(game.state),patch.payments))
    throw Error('Undo later Modifier or payment decisions before correcting this Gym Modifier change.');
  if(patch.affectedLocations&&!equal(visitHistory(game.state,patch.affectedLocations),patch.visits))
    throw Error('Undo later visits to the affected locations before correcting this Gym Modifier change.');
  if(patch.affectsFacilityClosures&&wouldCloseAcceptedDestination(game.state,patch))
    throw Error('Release the later reservation before restoring its facility closure.');
  if(patch.routeActions&&!equal(routeHistory(game.state,patch.affectedRouteTypes,patch.affectedRoutes),patch.routeActions))
    throw Error('Undo later Route decisions before correcting this Gym Modifier change.');
  if(patch.explorerChoices&&!equal(explorerChoices(game.state),patch.explorerChoices))
    throw Error('Undo later Explorer’s Luck choices before correcting this Gym Modifier change.');
  if(patch.rosterEntries&&!equal(rosterEntries(game.state),patch.rosterEntries))
    throw Error('Undo later acquisitions or roster transactions before correcting this Gym Modifier change.');
  if(patch.affectsVictoryRoad&&gateRollStarted(game))
    throw Error('This Gym’s Victory Road results have already been drawn.');
  if(patch.affectsBattleParty&&battlePartyLocked(game))throw Error(lockedPartyMessage);
  if(patch.customizationGrants&&!equal(customizationGrants(game.state),patch.customizationGrants))
    throw Error('Undo later Move or Ability grants before correcting Open Format.');
  if(patch.restoredAuditMarks&&rosterAuditPools({...game.state,modifierInstances:patch.before.public},new Date().toISOString())
    .some(([playerId,pool])=>patch.restoredAuditMarks[playerId]?.some(id=>!pool.includes(id))))
    throw Error('Restore the marked Pokémon before correcting Roster Audit.');
  if(patch.restoresMonotypeCup&&require('./modifier-party-types').firstTrainerWithoutLegalParty(
    {...game.state,modifierInstances:patch.before.public},'monotype-cup',Date.now()))
    throw Error('Restore a legal Monotype Cup Party for every Trainer before correcting the removal.');
  if(patch.battleDraftSourceId&&draftHasDecision(game,patch.battleDraftSourceId))
    throw Error('Resolve the draft Reroll or undo its assignment before correcting this Gym draft.');
  if(patch.checksTypeDraftRoutes&&typeDraftRouteStarted(game.state))
    throw Error('Undo later first Route Actions before correcting Type Draft.');
  if(patch.loanerSourceId&&loanerChosen(game.state,patch.loanerSourceId))
    throw Error('Undo Trainer Loaner choices before correcting Loaner Program.');
  if(patch.tokenUses&&!equal(tokenUseHistory(game),patch.tokenUses))
    throw Error('Undo later Token uses before correcting this Gym Modifier change.');
  if(patch.graveyardSacrifices&&!equal(sacrifices(game.state),patch.graveyardSacrifices))
    throw Error('Undo later Graveyard sacrifices before correcting this Gym Modifier change.');
  if(patch.actionUse&&wouldInvalidateAction(game.state,patch))
    throw Error('Undo or release the Action that used this Modifier’s allowance before correcting it.');
  if(patch.luckyGrantSource)require('./perk-lucky-modifier').restore(game,patch.luckyGrantSource);
  if(patch.grantedItems?.some(grant=>!canRemoveGrantedItem(game.state,grant))){
    const resources=patch.grantedItems[0].item.type==='TM'?'TMs':'Tokens';
    throw Error(`Undo later uses or transfers of the granted ${resources} before correcting this Gym Modifier change.`);
  }
  if(patch.badgeChanges?.some(change=>game.state.players.find(player=>player.id===change.playerId)?.badgePoints!==change.after))
    throw Error('Undo later Badge Point changes before correcting Badge Grant.');
  if(patch.stimulusPayments?.some(payment=>game.state.players.find(p=>p.id===payment.playerId)?.balance!==payment.balanceAfter
      ||!equal(game.state.moneyLedger?.find(row=>row.id===payment.id),payment)))throw Error('Restore the League Stimulus payments before correcting this change.');
  if(patch.removedRewards?.some(({collection,field,ownerId,item,trainerId})=>!game.state[collection]?.some(row=>row.id===ownerId
    &&(collection!=='pokemonRecords'||row.trainerId===trainerId))
    ||game.state[collection].some(row=>row[field]?.some(record=>record.id===item.id))))
    throw Error('Restore the original owners and reward identities before correcting this Gym Modifier change.');
  if(patch.restrictionKeys&&statusModifiers.restrictionKeys(game.state).some(key=>!patch.restrictionKeys.includes(key)))
    throw Error('Undo later Restricts before restoring Roster Amnesty.');
  if(patch.finiteCurseIds&&finiteActionCurses(game.state).some(row=>!patch.finiteCurseIds.includes(row.id)))
    throw Error('Undo later Curses before restoring Lingering Curses.');
  const statusSourceId=patch.statusSourceId??patch.rosterAmnestySource;
  let restoredStatuses=statusSourceId?statusModifiers.reverse(game.state,
    game.modifierEffectLedger.instances.find(row=>row.id===statusSourceId)):null;
  if(patch.restrictedRemoval)restoredStatuses={...restoredStatuses,lingeringStatuses:restrictedList.restoreRemoval(
    {...game.state,...restoredStatuses},patch.restrictedRemoval)};
  let seasonState;
  if(patch.nativeSeason){
    const {id,side,known}=patch.nativeSeason;
    const season=game.modifierEffectLedger.instances.find(row=>row.id===id).season;
    if(seasonHasOpenEncounter(game.state,season)
      ||routeAcquisition.knownSeasonSlots(game.state,season,side).some(residentId=>!known.includes(residentId)))
      throw Error('Undo later Route discoveries or encounters before correcting Native Season.');
    seasonState={...game.state};
    if(patch.routeChangeId){
      const {v2,series}=seasonState,populations=v2.routeEncounterBySeriesId;
      seasonState.v2={...v2,routeEncounterBySeriesId:{...populations,[series]:structuredClone(populations[series])}};
    }
  }
  if(patch.routeChangeId){
    const source=game.modifierEffectLedger.instances.find(row=>row.id===patch.routeChangeId);
    if(source.modifierId==='migration-shift')routeAcquisition.reverseMigration(seasonState||game.state,source.migration);
    else routeAcquisition.reverseRouteAdditions(seasonState||game.state,source);
  }
  if(seasonState){
    const {id,side,slots}=patch.nativeSeason;
    const season=game.modifierEffectLedger.instances.find(row=>row.id===id).season;
    routeAcquisition.swapSeason(seasonState,season,side==='seasonal',slots);
  }
  if(patch.adoptionId){
    const staged=adoption.stage(game.state);
    const instance=game.modifierEffectLedger.instances.find(row=>row.id===patch.adoptionId);
    const adoptionGame={...game,state:staged};
    adoption.reverse(staged,instance,adoptionGame);
    for(const fields of patch.rosterFields){
      const player=staged.players.find(row=>row.id===fields.id);
      if(!fields.hadNames&&!player.pokemon.length)delete player.pokemon;
      if(!fields.hadIds&&!player.pokemonIds.length)delete player.pokemonIds;
    }
    adoption.commit(game.state,staged);
    if(instance.bonusRoot){
      game.state.interactionEvents=staged.interactionEvents;
      game.activity=adoptionGame.activity;
    }
    if(!patch.hadRoster&&!game.state.pokemonRecords.length)delete game.state.pokemonRecords;
  }
  if(seasonState)game.state.v2=seasonState.v2;
  writeRows(game,patch.gymKey,structuredClone(patch.before));
  if(patch.classes)rouletteClasses.write(game.state,patch.classes,'before');
  if(patch.stimulusPayments){
    const ids=new Set(patch.stimulusPayments.map(row=>row.id));
    game.state.moneyLedger=game.state.moneyLedger.filter(row=>!ids.has(row.id));
    if(!patch.hadMoneyLedger&&!game.state.moneyLedger.length)delete game.state.moneyLedger;
    for(const payment of patch.stimulusPayments)game.state.players.find(p=>p.id===payment.playerId).balance=payment.balanceBefore;
  }
  if(restoredStatuses)for(const field of rosterStatusFields)if(Object.hasOwn(restoredStatuses,field))game.state[field]=restoredStatuses[field];
  for(const {collection,field,ownerId,index,item} of patch.removedRewards||[]){
    const owner=game.state[collection].find(row=>row.id===ownerId);
    (owner[field]||=[]).splice(index,0,structuredClone(item));
  }
  for(const change of patch.badgeChanges||[]){
    const player=game.state.players.find(row=>row.id===change.playerId);
    if(change.hadBadges)player.badgePoints=change.before;
    else delete player.badgePoints;
  }
  for(const grant of patch.grantedItems||[]){
    const owner=game.state.players.find(player=>player.id===grant.playerId);
    owner.inventory=owner.inventory.filter(item=>item.id!==grant.item.id);
    if(!owner.inventory.length&&!grant.hadInventory)delete owner.inventory;
  }
  if(!patch.hadPublic)delete game.state.modifierInstances;
  if(!patch.hadLedger&&!game.modifierEffectLedger.receipts.length&&!game.modifierEffectLedger.events.length)delete game.modifierEffectLedger;
}

function drawContext(game,now,removeId){
  const target=removeId&&game.state.modifierInstances?.find(row=>row.id===removeId);
  const staged=target?.modifierId==='classless-gym'&&classless.deferred(game.state,removeId).length?
    classless.previewRelease(game,target,now):game;
  const {state,session}=assessContext(staged,now,target);
  return {state,openingConsumables:session.context.openingConsumables};
}

function undoRestoredIds(state,next,decision){
  const patch=decision?.type==='undoModifierRoulette'?decision.effectPatch:null;
  if(!patch||!equal(state?.modifierInstances||[],patch.after.public)||!equal(next.modifierInstances||[],patch.before.public))
    return [];
  const before=new Map(patch.before.public.map(row=>[row.id,row]));
  return patch.after.public.filter(row=>!equal(row,before.get(row.id))).map(row=>row.id);
}

module.exports={apply,reverse,preflight,drawContext,rosterAuditPools,undoRestoredIds};
