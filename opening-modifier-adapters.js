'use strict';
// Server-only selection/activation bridge. Never accepts a client-supplied pool
// or treats an unfinished catalog entry as ineligible.
const resource=require('./modifier-resource-grant-commands');
const development=require('./modifier-development-commands');
const economy=require('./modifier-economy-commands');
const facility=require('./modifier-facility-commands');
const facilityIds=new Set(['city-festival','move-research-grant','ability-research-grant','frontier-vip','department-store-vip','center-subsidy','ranger-mobilization','casino-night','high-stakes','loyalty-program','city-pass','rescue-week','sellers-market','research-breakthrough','intensive-training','dark-moon']);
const partyClauseIds=new Set(['all-out-offense','technical-battle','no-recovery','priority-ban','protect-embargo','item-clause','no-held-items','choice-embargo','open-equipment','berry-season','level-equalizer','ability-clause','no-setup','tier-diversity','restricted-division','tier-showcase','natural-league','clean-sweep']);
const actionBenefitIds=new Set(['extended-hours','route-rush','free-exploration','public-transit','open-season','conservation-order','explorers-luck','route-survey','repel-grant']);
const closureIds=new Set(['maintenance-day','power-outage']);
const pricingIds=new Set(['transit-strike','express-service']);
const licenses=require('./team-permission-rules').abilityLicenseRules;
const gateTargetIds=['gate-breach','gate-closure','gate-spotlight','detour'];
const permissionIds=[...gateTargetIds,'ability-draft','move-draft','victory-road-festival','road-toll','equal-road','golden-road','open-format','tera-festival','tera-embargo','move-embargo','ability-embargo','power-creep','power-recession','prospect-showcase','restricted-list','battle-ready-week','stabmons-exhibition','alphabet-cup-exhibition','aaa-exhibition','inheritance-exhibition'];
permissionIds.push('public-inventory','open-teamsheets','open-leads','short-match');
permissionIds.push('torment','identity-crisis','classless-gym','open-enrollment','double-major');
const typePayoutIds=new Set(['type-tax','sponsored-types']);
const partyRollIds=['type-specialization','open-preparation','hidden-information','free-agency','open-books','scouting-report','partial-preview',...Object.keys(licenses),...typePayoutIds,...permissionIds];
const rosterMarketIds=new Set(['buyback-program','trading-season','discovery-bonus','catch-release','type-bounty','type-draft']);
const routeTargetIds=new Set(['route-festival','trail-closure']);
const parameterKeys=new Map([
  ...Object.entries(licenses).map(([id,rule])=>[id,rule.parameter]),
  ...[...typePayoutIds].map(id=>[id,'types']),
  ...[...closureIds].map(id=>[id,'closedLocationIds']),
  ...[...pricingIds].map(id=>[id,'locationId']),
  ...[...routeTargetIds].map(id=>[id,'routeNumber'])
]);
const liveRosterIds=['type-diversity','type-rivalry','type-lock','roster-audit','fresh-faces','old-reliables','monotype-cup','bluntmons-exhibition','half-monotype','type-clause','late-registration','long-match'];
parameterKeys.set('city-festival','bonusIds');
parameterKeys.set('type-rivalry','types');
parameterKeys.set('type-lock','types');
for(const id of gateTargetIds)parameterKeys.set(id,'gateId');
parameterKeys.set('type-specialization','type');
const statusIds=new Set(['total-amnesty','curse-purge','lingering-curses','roster-amnesty','token-holiday','token-embargo','inventory-purge','trade-deadline','ceasefire']);
const acquisitionIds=new Set(['migration-shift','loaner-program','new-arrivals','cross-regional-migration','type-injection','mystery-adoption','native-season']);
const facilityServices=new Set([...liveRosterIds,...facilityIds,...partyClauseIds,...partyRollIds,...actionBenefitIds,...closureIds,...pricingIds,...routeTargetIds,...rosterMarketIds,...acquisitionIds,...statusIds]);
const service=id=>id==='league-stimulus'?require('./gym-opening-commands').selectedService:resource.supported[id]?resource:development.supported.has(id)?development:economy.supported.has(id)?economy:facilityServices.has(id)?facility:null;
const selection=require('./modifier-selection');
const resourceProviders=Object.fromEntries(Object.keys(resource.supported).map(id=>[id,{
  inspect(context){
    if(!Array.isArray(context.playerIds)||!context.playerIds.length||context.playerIds.some(id=>typeof id!=='string'||!id)||new Set(context.playerIds).size!==context.playerIds.length)
      return {status:'unsupported',reason:'missing_trainer_context',owner:'M3.1'};
    if(id==='token-drop'&&!resource.tokenDropPool().length)return {status:'ineligible',reason:'empty_token_pool'};
    return {status:'eligible',legalParameters:[{}]};
  },
  activateRules(context){return {status:'supported',context,changes:[],setupPending:true};}
}]));
const developmentProviders=Object.fromEntries([...development.supported].map(id=>[id,{
  inspect(context){
    const seats=resourceProviders['encounter-grant'].inspect(context);if(seats.status!=='eligible')return seats;
    if(id==='tm-giveaway'&&!development.tmPool().length)return {status:'ineligible',reason:'empty_tm_pool'};
    if(id==='item-rental'&&development.itemPool().length<5)return {status:'ineligible',reason:'insufficient_rental_pool'};
    return {status:'eligible',legalParameters:[{}]};
  },
  activateRules(context){return {status:'supported',context,changes:[],setupPending:true};}
}]));
const simpleProviders=Object.fromEntries([...economy.supported,...partyClauseIds,...partyRollIds,...actionBenefitIds,...rosterMarketIds,...statusIds].map(id=>[id,{
  inspect(context,instances=[]){
    const seats=resourceProviders['encounter-grant'].inspect(context);
    if(seats.status!=='eligible')return seats;
    if(id==='open-preparation'){
      if(typeof context.openPreparationConflict!=='boolean')return {status:'unsupported',reason:'missing_party_structure',owner:'M10.1'};
      if(context.openPreparationConflict)return {status:'ineligible',reason:'party_structure_conflict'};
    }
    if(id==='prospect-showcase'||id==='restricted-list'){
      const available=id==='prospect-showcase'?(context.prospectAvailable??context.prospectShowcaseEligible):context.restrictedListAvailable;
      if(typeof available!=='boolean')return {status:'unsupported',reason:'missing_roster_eligibility',owner:id==='prospect-showcase'?'M9.7':'M9.9'};
      if(!available)return {status:'ineligible',reason:'no_eligible_roster_targets'};
    }
    if(licenses[id]){
      const rule=licenses[id];
      return {status:'eligible',legalParameters:Object.keys(rule.options).map(option=>({[rule.parameter]:option}))};
    }
    if(gateTargetIds.includes(id))return {status:'eligible',legalParameters:require('./victory-road-runtime').gateTargets(id,instances).map(gateId=>({gateId}))};
    if(id==='type-specialization')return {status:'eligible',legalParameters:require('./modifier-type-bounty').types.map(type=>({type}))};
    if(typePayoutIds.has(id)){
      const types=require('./modifier-type-bounty').types;
      return {status:'eligible',legalParameters:types.flatMap((first,i)=>types.slice(i+1).map(second=>({types:[first,second]})))};
    }
    if(id==='inventory-purge'&&seats.status==='eligible'){
      if(!context.openingConsumables)return {status:'unsupported',reason:'missing_opening_inventory',owner:'M8.2'};
      if(!Object.values(context.openingConsumables).some(ids=>ids.length))return {status:'ineligible',reason:'no_markable_tokens'};
    }
    if(id==='curse-purge'&&seats.status==='eligible'){
      if(typeof context.hasActiveCurse!=='boolean')return {status:'unsupported',reason:'missing_curse_context',owner:'M8.1'};
      if(!context.hasActiveCurse)return {status:'ineligible',reason:'no_active_curses'};
    }
    if(id!=='type-draft'||seats.status!=='eligible')return seats;
    if(context.playerIds.length>5)return {status:'ineligible',reason:'insufficient_draft_types'};
    return context.draftStandingsReady?seats:{status:'unsupported',reason:'missing_series_standings',owner:'M7.7'};
  },
  activateRules(context){return {status:'supported',context,changes:[],setupPending:true};}
}]));
const facilityProviders=Object.fromEntries([...facilityIds,...closureIds,...pricingIds,...routeTargetIds].map(id=>[id,{
  inspect(context,instances,definition){
    const seats=resourceProviders['encounter-grant'].inspect(context);if(seats.status!=='eligible')return seats;
    if(!context.series||!Array.isArray(context.facilityInstances))return {status:'unsupported',reason:'missing_facility_context',owner:definition.implementationBatch};
    const location=({'battle-frontier':'battle-tent','game-corner':'gamecorner'})[definition.facilityId]||definition.facilityId;
    const rows=[...context.facilityInstances,...instances.map(r=>({...r,status:r.status==='pending'||(r.status==='resolved'&&service(r.modifierId)===facility)?'active':r.status}))];
    const state={series:context.series,gym:context.gym,modifierInstances:rows};
    if(id==='city-festival')return {status:'eligible',legalParameters:require('./event-city-development').festivalOptions(state)};
    if(routeTargetIds.has(id)){
      if(!Array.isArray(context.routes))return {status:'unsupported',reason:'missing_route_context',owner:definition.implementationBatch};
      const active=require('./modifier-action-rules').active(state);
      return {status:'eligible',legalParameters:facility.routePool(context.routes,context.gym,active,id).map(r=>({routeNumber:r.routeNumber}))};
    }
    if(pricingIds.has(id))return {status:'eligible',legalParameters:facility.pricingPool(state).map(locationId=>({locationId}))};
    if(closureIds.has(id)){
      const pool=facility.closurePool(state);
      const tuples=id==='maintenance-day'?pool.map(location=>[location]):
        pool.flatMap((first,index)=>pool.slice(index+1).map(second=>[first,second]));
      return {status:'eligible',legalParameters:tuples.map(closedLocationIds=>({closedLocationIds}))};
    }
    if(require('./modifier-action-rules').closureReason(state,location))return {status:'ineligible',reason:'facility_closed'};
    return {status:'eligible',legalParameters:[{}]};
  },
  activateRules(context){return {status:'supported',context,changes:[],setupPending:true};}
}]));
const acquisitionProviders=Object.fromEntries([...acquisitionIds].map(id=>[id,{
  inspect(context){
    const seats=resourceProviders['encounter-grant'].inspect(context);if(seats.status!=='eligible')return seats;
    if(id==='migration-shift'||id==='native-season')return context.migrationAvailability||{status:'unsupported',reason:'missing_route_populations',owner:id==='native-season'?'M7.8':'M7.1'};
    if(id==='mystery-adoption'){
      if(typeof context.adoptionAvailable!=='boolean')return {status:'unsupported',reason:'missing_adoption_pool',owner:'M7.6'};
      return context.adoptionAvailable?seats:{status:'ineligible',reason:'empty_trainer_adoption_pool'};
    }
    if(id==='type-injection')return context.routePopulationsReady?{status:'eligible',legalParameters:[{}]}:{status:'unsupported',reason:'missing_route_populations',owner:'M7.3'};
    if(['new-arrivals','cross-regional-migration'].includes(id)){
      if(!context.routePopulationsReady)return {status:'unsupported',reason:'missing_route_populations',owner:'M7.4'};
      if(context.routeEncountersPending)return {status:'unsupported',reason:'pending_route_encounters',owner:'M7.4'};
      return {status:'eligible',legalParameters:[{}]};
    }
    if(!Number.isInteger(context.loanerCandidateCount))return {status:'unsupported',reason:'missing_loaner_pool',owner:'M7.2'};
    return context.loanerCandidateCount>=5?{status:'eligible',legalParameters:[{}]}:{status:'ineligible',reason:'insufficient_loaner_pool'};
  },
  activateRules(context){return {status:'supported',context,changes:[],setupPending:true};}
}]));
function rosterProviders(state,now,game){
  return Object.fromEntries(liveRosterIds.map(id=>[id,{
    inspect(context,instances,definition,savedParameters){
      const seats=resourceProviders['encounter-grant'].inspect(context);
      if(seats.status!=='eligible')return seats;
      const unavailable={status:'unsupported',reason:'missing_live_roster',owner:definition.implementationBatch};
      if(!state)return unavailable;
      const rows=state.modifierInstances||[];
      const pending=instances.filter(row=>row.status==='pending'&&!row.suppressed&&!rows.some(active=>active.id===row.instanceId&&active.status==='active'));
      if(id!=='roster-audit'&&pending.some(row=>['roster-audit','fresh-faces','old-reliables'].includes(row.modifierId)))
        return {...unavailable,reason:'pending_party_setup'};
      const live={...state,modifierInstances:[...rows,...pending.map(row=>({...row,id:row.instanceId,status:'active'}))]};
      if(id==='roster-audit'){
        const team=require('./server-team-rules');
        return live.players.some(player=>team.rosterAuditCandidates(live,player,now).length)?seats:{status:'ineligible',reason:'no_markable_pokemon'};
      }
      try{
        if(id==='monotype-cup'){
          const blocked=require('./modifier-party-types').firstTrainerWithoutLegalParty(live,id,now);
          return {status:'eligible',legalParameters:[{campaignRequired:Boolean(blocked)}]};
        }
        if(['bluntmons-exhibition','half-monotype','type-clause','late-registration','long-match'].includes(id)){
          if(id==='long-match'&&require('./open-preparation-authority').competingFormat(live))return {status:'ineligible',reason:'party_structure_conflict'};
          if(id==='late-registration'&&live.players.some(player=>require('./team-rule-context').partyFormats(live,player.id).includes('open-roster')))
            return {status:'ineligible',reason:'party_structure_conflict'};
          const blocked=require('./modifier-party-types').firstTrainerWithoutLegalParty(live,id,now);
          return blocked?{status:'ineligible',reason:id==='bluntmons-exhibition'?'no_legal_exhibition_party':'no_legal_party'}:seats;
        }
        if(id==='fresh-faces'||id==='old-reliables'){
          if(!game)return unavailable;
          require('./modifier-party-history').parameters({...game,state:live},id,now);
          return seats;
        }
        const targets=require('./modifier-party-types').legalTargets(live,id,savedParameters,{now});
        return {status:'eligible',legalParameters:targets.map(types=>types?{types}:{})};
      }catch(error){
        if(error.code==='no_legal_returning_party')return {status:'ineligible',reason:error.code};
        return {...unavailable,reason:'party_eligibility_unresolved',detail:error.message};
      }
    },
    activateRules(context,parameters){
      if(id==='monotype-cup')return {status:'supported',context,changes:[],campaign:parameters.campaignRequired?
        {active:true,remainingGyms:4,focusTypes:[]}:null};
      return {status:'supported',context,changes:[],setupPending:true};
    }
  }]));
}
function providersFor(state,timestamp,game){
  const activeEchoTargetIds=(state.modifierInstances||[]).filter(row=>row.gymKey===state.series+':G'+state.gym&&row.status==='active'&&!row.suppressed).map(row=>row.instanceId||row.id);
  const echo=require('./modifier-rule-echo').provider;
  return {...providers,...require('./opening-event-modifiers').providersFor(game || {state}),...rosterProviders(state,Date.parse(timestamp),game),'rule-echo':{...echo,
    inspect:(context,instances)=>echo.inspect({...context,activeEchoTargetIds},instances)}};
}
const jackpotProvider={
  inspect:resourceProviders['encounter-grant'].inspect,
  activateRules(context){return {status:'supported',context,changes:[]};}
};
const providers=Object.freeze({'rule-echo':require('./modifier-rule-echo').provider,'modifier-jackpot':jackpotProvider,'league-stimulus':resourceProviders['encounter-grant'],...rosterProviders(),...require('./opening-event-modifiers').providers,...resourceProviders,...developmentProviders,...simpleProviders,...facilityProviders,...acquisitionProviders});
function routeContext(state){
  const routes=state.v2?.routeEncounterBySeriesId?.[state.series]?.routes;
  return {
    routes:routes?.map(({routeNumber,routeId})=>({routeNumber,routeId}))??null,
    routePopulationsReady:!!routes?.length&&routes.every(route=>Array.isArray(route.residents)),
    routeEncountersPending:!!routes?.some(route=>(route.pendingEncounterOpportunities||[]).some(row=>row.status==='pending')
      ||(route.encounterResults||[]).some(row=>row.status==='unresolved')),
    migrationAvailability:require('./modifier-route-acquisition').migrationAvailability(state)
  };
}
function context(state){
  let draftStandingsReady=false;
  if(Number(state.gym)>=2&&state.players?.length){
    try{require('./pandaemonium-source').standings({...state,gym:Number(state.gym)-1});draftStandingsReady=true;}
    catch{/* Incomplete historical standings keep Type Draft pending integration for this opening. */}
  }
  return {series:state.series,gym:Number(state.gym),draftStandingsReady,playerIds:(state.players||[]).map(p=>p.id),
  prospectAvailable:require('./modifier-party-history').prospectShowcaseEligible(state),
  openPreparationConflict:require('./open-preparation-authority').competingFormat(state),
  restrictedListAvailable:require('./modifier-restricted-list').available(state),
  openingConsumables:require('./modifier-inventory-purge').eligibleTokenIds(state),
  hasActiveCurse:require('./modifier-status-commands').openingStatuses(state).some(row=>row.isCurse),
  ...routeContext(state),
  adoptionAvailable:require('./modifier-mystery-adoption').available(state),
  loanerCandidateCount:require('./modifier-route-acquisition').loanerCandidates(state).length,
  facilityInstances:(state.modifierInstances||[]).filter(r=>r.gymKey===`${state.series}:G${state.gym}`).map(r=>({modifierId:r.modifierId,gymKey:r.gymKey,status:r.status,suppressed:r.suppressed,parameters:structuredClone(r.parameters||{})})),eventRules:{}};}
function openingInputs(state,now=Date.now()){
  const gymKey=state.series+':G'+state.gym;
  const instances=(state.modifierInstances||[]).filter(r=>r.gymKey===gymKey&&r.status!=='undone');
  const active=instances.filter(r=>['active','resolved','pending'].includes(r.status)&&!r.suppressed);
  const eventProviders=require('./opening-event-modifiers').providers;
  let initial=context(state);
  initial.openingOwnership=require('./modifier-acquisition-rewards').openingOwnership(state);
  for(const row of active){
    const provider=eventProviders[row.modifierId];
    if(provider)initial=provider.activateRules(initial,row.parameters||{}).context;
  }
  const campaign=active.find(r=>r.modifierId==='monotype-campaign');
  if(!campaign&&!active.some(row=>row.modifierId==='monotype-cup')){
    const carried=require('./monotype-campaign').carry(state,instances,now);
    if(carried)return {instances:[...instances,carried.instance],context:initial,campaign:carried.campaign};
  }
  return {instances,context:initial,campaign:campaign?{...structuredClone(campaign.parameters||{}),active:true}:null};
}
function selectionActions(generation){
  return generation.instances.filter(row=>['natural','game-master'].includes(row.source)
    && ['pending','resolved'].includes(row.status) && service(row.modifierId)).map(row=>({
      instanceId:row.instanceId,name:selection.catalog.entries.find(entry=>entry.id===row.modifierId).name,
      applied:row.status==='resolved'
    }));
}
function resolve(game,userId,body,options={}){
  const instance=game.openingFlowLedger?.generation?.instances?.find(i=>i.instanceId===body.instanceId);
  if(!instance||!service(instance.modifierId))return {ok:false,status:409,reason:'No supported saved opening selection.'};
  const result=service(instance.modifierId).execute(game,userId,{command:body.command,modifierId:instance.modifierId,gymKey:instance.gymKey,requestId:body.requestId,expectedVersion:body.expectedVersion},
    {...options,selectedInstanceId:instance.instanceId});
  if(result.ok&&!result.duplicate&&result.game?.state.openingFlow){
    const next=result.game;
    next.state.openingFlow={...next.state.openingFlow,selectionActions:selectionActions(next.openingFlowLedger.generation)};
  }
  return result;
}
function validate(game,id,command){
  if(require('./class-open-forecast').pending(game.openingFlowLedger))throw Error('Finish Open Forecast before resolving Modifiers.');
  const flow=game.openingFlowLedger,generation=flow?.generation;
  const instance=generation?.instances?.find(i=>i.instanceId===id);
  const expectedKey=parameterKeys.get(instance?.modifierId),keys=Object.keys(instance?.parameters||{});
  if(!instance||!service(instance.modifierId)||flow.gymKey!==`${game.state.series}:G${game.state.gym}`||instance.gymKey!==flow.gymKey
    ||!['modifiers','setup'].includes(flow.stage)||!['natural','game-master'].includes(instance.source)
    ||instance.status!==(command==='undo'?'resolved':'pending')
    ||(expectedKey?keys.length!==1||keys[0]!==expectedKey:keys.length!==0))
    throw Error('Resolve a current saved resource Modifier selection.');
  selection.validateInstances(generation.instances,flow.gymKey);
  return instance;
}
module.exports={providersFor,providers,context,routeContext,openingInputs,selectionActions,resolve,validate};
