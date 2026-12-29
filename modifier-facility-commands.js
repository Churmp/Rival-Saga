'use strict';
const authority = require('./room-authority');
const catalog = require('./modifier-catalog.json');
const {randomInt} = require('node:crypto');
const actionRules = require('./modifier-action-rules');
const batches = new Set(['M5.1', 'M5.2', 'M5.3', 'M5.4', 'M5.5', 'M6.1', 'M6.2', 'M6.3', 'M7.1', 'M7.2', 'M7.3', 'M7.4', 'M7.5', 'M9.1', 'M9.2', 'M9.3', 'M9.4', 'M9.5', 'M9.6', 'M9.7', 'M9.8', 'M9.9','M9.10','M9.11','M9.12']);
batches.add('M9.13');
const supported = new Set(catalog.entries.filter(row => batches.has(row.implementationBatch)).map(row => row.id));
supported.add('city-festival');
supported.add('mystery-adoption');
supported.add('type-bounty');
supported.add('type-draft');
supported.add('trail-closure');
supported.add('explorers-luck');
supported.add('discovery-bonus');
supported.add('route-festival');
supported.add('catch-release');
supported.add('total-amnesty');
supported.add('roster-audit');
supported.add('no-held-items');
supported.add('choice-embargo');
supported.add('open-equipment');
supported.add('berry-season');
supported.add('level-equalizer');
for(const id of ['gate-breach','gate-closure','gate-spotlight','detour','victory-road-festival','road-toll','equal-road','golden-road'])supported.add(id);
supported.add('type-specialization');
supported.add('open-preparation');
supported.add('hidden-information');
supported.add('public-inventory');
supported.add('open-leads');
supported.add('torment');
supported.add('identity-crisis');
supported.add('classless-gym');
supported.add('open-enrollment');
supported.add('double-major');
supported.add('short-match');
supported.add('ability-draft');
supported.add('move-draft');
supported.add('open-teamsheets');
for(const id of ['open-books','scouting-report','partial-preview'])supported.add(id);
supported.add('late-registration');
supported.add('long-match');
supported.add('free-agency');
supported.add('inventory-purge');
supported.add('trade-deadline');
supported.add('token-holiday');
supported.add('token-embargo');
supported.add('ceasefire');
const statusModifiers = new Set(['curse-purge','lingering-curses','roster-amnesty']);
for (const id of statusModifiers) supported.add(id);
supported.add('native-season');

const definitions = new Map(catalog.entries.map(row => [row.id, row]));
const facilityLocation = id => ({'battle-frontier':'battle-tent','game-corner':'gamecorner'}[id] || id);
function closurePool(state){
  const reserved=new Set();
  for(const row of actionRules.active(state)){
    reserved.add(facilityLocation(definitions.get(row.modifierId)?.facilityId));
    if(Object.hasOwn(actionRules.pricingNames,row.modifierId))reserved.add(row.parameters?.locationId);
  }
  return Object.keys(actionRules.locations).filter(id=>!reserved.has(id)&&!actionRules.closureReason(state,id));
}
function routePool(routes,gym,instances,modifierId){
  const other=modifierId==='route-festival'?'trail-closure':'route-festival';
  const reservations=instances.filter(row=>row.modifierId===other&&!row.suppressed);
  return routes.filter(r=>Number.isInteger(r.routeNumber)&&r.routeNumber>=1&&r.routeNumber<=gym
    &&!reservations.some(row=>row.parameters?.routeNumber===r.routeNumber||(r.routeId&&row.parameters?.routeId===r.routeId)));
}
function pricingPool(state){
  const assigned=new Set(actionRules.active(state).filter(row=>Object.hasOwn(actionRules.pricingNames,row.modifierId)).map(row=>row.parameters?.locationId));
  return Object.keys(actionRules.locations).filter(id=>!assigned.has(id)&&!actionRules.closureReason(state,id));
}
const key = state => `${state.series}:G${state.gym}`;
const phase = state => state.phaseState?.[key(state)]?.currentPhase || state.currentPhase;
const fail = (reason, status = 409) => ({ ok: false, reason, status });
function publicInstance(instance) {
  return { id: instance.id, instanceId: instance.id, modifierId: instance.modifierId, gymKey: instance.gymKey, source: instance.source,
    status: instance.status, activationOrder: instance.activationOrder, contributesToLoad: instance.contributesToLoad!==false,
    ...(instance.parentInstanceId?{parentInstanceId:instance.parentInstanceId}:{}),
    ...(instance.parameters ? { parameters: structuredClone(instance.parameters) } : {}) };
}
function execute(game,userId,body,options){
  const result=resolveCommand(game,userId,body,options);
  if(result.ok&&!result.duplicate&&['choose','undo-choice','reopen'].includes(body.command)&&
     !require('./modifier-battle-drafts').supported(body.modifierId)){
    // These resolvers append the exact instance to the private Modifier ledger.
    const event=result.game.modifierEffectLedger.events.at(-1);
    require('./class-copy-customization').modifierDecision(result.game,body,event.instanceId);
  }
  return result;
}
function resolveCommand(game, userId, body, { now, draw = randomInt, selectedInstanceId } = {}) {
  if(['identity-crisis','double-major'].includes(body.modifierId)&&['choose-career','reopen-career'].includes(body.command)){
    if(body.rouletteId)return require('./modifier-roulette-commands').chooseCareer(game,userId,body,now);
    return require('./temporary-career-counselor').execute(game,userId,body,now);
  }
  if(body.modifierId==='open-enrollment'&&['choose','undo-choice'].includes(body.command))
    return require('./modifier-open-enrollment').execute(game,userId,body,now);
  if(['ability-draft','move-draft'].includes(body.modifierId)&&['draw','choose','undo-choice','reroll',...require('./perk-lucky-team').commands].includes(body.command))
    return require('./modifier-battle-drafts').execute(game,userId,body,now,draw);
  if(['ability-draft','move-draft'].includes(body.modifierId)){
    if(body.command==='apply'&&actionRules.active(game.state).some(row=>row.modifierId===body.modifierId.replace('-draft','-embargo')))
      return fail('The matching Embargo suppresses this draft.');
  }
  if(body.modifierId==='battle-ready-week'&&['choose','undo-choice'].includes(body.command))return require('./modifier-battle-ready').execute(game,userId,body,now);
  if(body.modifierId==='restricted-list'&&['choose','reopen'].includes(body.command))return require('./modifier-restricted-list').execute(game,userId,body,now);
  if (['route-survey','repel-grant'].includes(body.modifierId) && ['choose','undo-choice'].includes(body.command)) return require('./modifier-route-choices').execute(game,userId,body,{now});
  if(body.modifierId==='type-draft' && ['choose','undo-choice'].includes(body.command))return require('./modifier-type-draft').choice(game,userId,body,{now});
  const acquisition = require('./modifier-route-acquisition');
  if (body.modifierId === 'loaner-program' && ['choose','undo-choice'].includes(body.command)) return acquisition.choice(game,userId,body,{now});
  if (body.modifierId === 'type-injection' && ['choose','undo-choice'].includes(body.command)) return require('./modifier-route-injection').execute(game,userId,body,{now});
  if (!userId || authority.ownerId(game) !== userId) return fail('Only the host can manage controlled Gym Modifiers.', userId ? 403 : 401);
  if (!['apply','undo'].includes(body.command) || !supported.has(body.modifierId) || typeof body.requestId !== 'string'
    || !body.requestId.trim() || body.requestId.length > 160) return fail('Invalid Gym Modifier command.', 400);
  const state = game.state, ledger = game.modifierEffectLedger || { schemaVersion: 1, instances: [], receipts: [], events: [] };
  const fingerprint = JSON.stringify([body.command, body.gymKey, body.modifierId,...(selectedInstanceId?[selectedInstanceId]:[])]), prior = ledger.receipts.find(row => row.requestId === body.requestId);
  if (prior) return prior.userId === userId && prior.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('This request ID belongs to another command.');
  let selected;
  if(selectedInstanceId){try{selected=require('./opening-modifier-adapters').validate(game,selectedInstanceId,body.command);}catch(error){return fail(error.message);}}
  if(selected&&(selected.modifierId!==body.modifierId||selected.gymKey!==body.gymKey))return fail('Selected Modifier identity changed.');
  if (!selected&&!state?.testingTools?.freeMode) return fail('Named Gym Modifier setup is available only in Demo Mode. Natural generation remains disabled.');
  if (!Number.isInteger(body.expectedVersion) || body.expectedVersion !== game.version) return fail('The game changed. Refresh before continuing.');
  if (body.gymKey !== key(state)) return fail('This Gym Modifier belongs to another Gym.');
  const definition = definitions.get(body.modifierId);
  if (!definition) return fail('This facility Modifier is unavailable.');
  if (Number(state.gym) < Number(definition.earliestGym || 1) || Number(state.gym) > Number(definition.latestGym || 9)) return fail(`${definition.name} is not eligible at this Gym.`);
  if (phase(state) !== 'start') return fail('Stage Gym Modifiers during the current Gym opening.');
  const priorInstance = ledger.instances.find(row => row.gymKey === body.gymKey && row.modifierId === body.modifierId && row.status !== 'undone');
  if(body.command==='undo'&&body.modifierId==='classless-gym'&&priorInstance&&require('./modifier-classless').deferred(state,priorInstance.id).length)
    return fail('Undo the Class acquisitions that depend on Classless Gym first.');
  if(body.modifierId==='open-leads'&&body.command==='undo'&&require('./open-leads').record(game))return fail('Open Leads cannot be undone after lead selection begins.');
  if(body.modifierId==='short-match'&&body.command==='undo'&&require('./short-match').record(game))return fail('Short Match cannot be undone after lineup selection begins.');
  if(body.command==='apply'&&['partial-preview','open-books','open-teamsheets'].includes(body.modifierId)){
    const {modifier}=require('./team-preview-modifiers');
    const suppressors=body.modifierId==='partial-preview'?['hidden-information','open-preparation']:body.modifierId==='open-books'?['hidden-information','no-held-items']:['hidden-information'];
    if(suppressors.some(id=>modifier(state,id)))return fail(`${definition.name} has no eligible disclosure under the current Gym Modifiers.`);
  }
  if(body.modifierId==='open-preparation'){
    const preparation=require('./open-preparation-authority');
    if(body.command==='apply'&&preparation.competingFormat(state))return fail('Open Preparation conflicts with an existing Late Registration or Open Roster choice.');
    if(body.command==='undo'&&Object.keys(preparation.record(game)?.choices||{}).length)return fail('Open Preparation cannot be undone after a Trainer has Party Locked.');
  }
  if(selected&&priorInstance&&priorInstance.id!==selected.instanceId)return fail('A different source already activated this Modifier.');
  if(body.command==='undo'&&body.modifierId==='restricted-list'&&!selected&&['natural','game-master'].includes(priorInstance?.source)){
    return fail('Use the opening command to undo this Restricted List selection.');
  }
  if(selected&&body.command==='undo'){
    if(selected.modifierId==='token-holiday'&&state.tokenHolidayUses?.some(row=>row.gymKey===selected.gymKey))
      return fail('Undo the retained Token use before reversing Token Holiday.');
    if(selected.modifierId==='explorers-luck'&&state.v2?.routeEncounterBySeriesId?.[state.series]?.routes?.some(r=>
      r.pendingEncounterOpportunities?.some(o=>o.explorerModifierId===selected.instanceId&&!['undone','cancelled','canceled'].includes(o.status))))
      return fail('Undo the Explorer’s Luck encounter before reversing its Modifier.');
    if(selected.modifierId==='catch-release'&&state.pokemonRecords?.some(p=>p.catchReleaseOffer?.modifierId===selected.instanceId))
      return fail('Undo acquisitions offered Catch & Release first.');
    if(selected.modifierId==='route-festival'&&state.v2?.routeEncounterBySeriesId?.[state.series]?.routes?.some(r=>
      r.pendingEncounterOpportunities?.some(o=>o.source?.festivalModifierId===selected.instanceId&&!['undone','cancelled','canceled'].includes(o.status))))
      return fail('Undo the Route Festival exploration first.');
    if(['buyback-program','trading-season'].includes(selected.modifierId)&&state.moneyLedger?.some(row=>!row.undone&&row.modifierInstanceId===selected.instanceId))
      return fail('Undo the roster transaction that used this Modifier first.');
    const timing=require('./provisional-declaration-runtime');
    if(selected.modifierId==='route-rush'&&timing.currentRouteActions(state).some(r=>r.actionModifierId===selected.instanceId))
      return fail('Undo the free Route Action first.');
    if(selected.modifierId==='free-exploration'&&state.moneyLedger?.some(r=>!r.undone&&r.freeExplorationId===selected.instanceId))
      return fail('Undo the free Extra Encounter purchase first.');
    if(['extended-hours','public-transit'].includes(selected.modifierId)){
      const without={...state,modifierInstances:state.modifierInstances.filter(r=>r.id!==selected.instanceId)};
      const gym=timing.actionGymState(state);
      if(state.players.some(p=>timing.actionAllowance(without,p.id)<timing.actionAllowance(state,p.id)
        &&timing.actionUsed(gym,p.id,state)>timing.actionAllowance(without,p.id)))return fail('Undo the extra Action spent this Gym first.');
    }
  }
  if(selected&&body.command==='undo'&&Object.hasOwn(actionRules.pricingNames,selected.modifierId)){
    const visits=state.actionPhaseState?.selections?.[`${state.series}-G${state.gym}`]?.playerVisits||{};
    if(Object.values(visits).some(rows=>rows.some(r=>r.actionModifierId===selected.instanceId&&!r.undone&&!r.cancelled&&!['undone','cancelled','canceled'].includes(r.status))))
      return fail('Undo visits that used this Action cost first.');
  }
  if(selected&&body.command==='undo'&&require('./modifier-facilities').bonusUsed(state,new Set([selected.instanceId])))return fail('Undo facility purchases or visits that used this Modifier first.');
  if (body.command === 'apply' && priorInstance) return fail(`${definition.name} already exists for this Gym.`);
  if(body.command==='undo'&&priorInstance?.parentInstanceId)return fail('Undo City Festival to reopen its facility bonuses.');
  if(!selected&&priorInstance?.modifierId==='city-festival'&&priorInstance.source!=='controlled-qa')return fail('Reopen the saved City Festival selection.');
  if (body.command === 'undo' && priorInstance?.source === 'city-development') return fail('Restart City Development to undo this bonus.');
  if (body.command === 'undo' && priorInstance?.status !== (['mystery-adoption','curse-purge'].includes(body.modifierId)?'resolved':'active')) return fail(`${definition.name} has no instance to undo.`);
  if (body.command === 'undo' && body.modifierId==='loaner-program' && Object.values(state.loanerAssignments||{}).some(row=>row.instanceId===priorInstance.id)) return fail('Undo Trainer Loaner choices first.');
  if (body.command === 'undo' && body.modifierId==='type-injection' && Object.values(state.personalRouteInjections||{}).some(row=>row.instanceId===priorInstance.id)) return fail('Undo Trainer Type Injection choices first.');
  if (body.command==='undo' && priorInstance.choices?.length) return fail('Undo Trainer choices first.');
  if(body.command==='undo' && ['type-bounty','discovery-bonus','catch-release'].includes(body.modifierId) && state.moneyLedger?.some(row=>row.modifierInstanceId===priorInstance.id && !row.undone)) return fail('Undo the paid acquisitions before reversing this acquisition Modifier.');
  let parameters;
  if (body.command === 'apply') {
    const active = actionRules.active(state);
    if(['identity-crisis','open-enrollment','double-major'].includes(definition.id)&&active.some(row=>row.modifierId==='classless-gym'&&!row.suppressed))
      return fail(`Classless Gym suppresses ${definition.name}.`);
    if (definition.id === 'ceasefire' && require('./token-control-effects').ceasefireActive(state)) return fail('Ceasefire already exists for this Gym.');
    if (definition.id === 'token-holiday' && active.some(row => row.modifierId === 'token-embargo')) return fail('Token Embargo suppresses Token Holiday this Gym.');
    const conflict = active.find(row => definition.hardConflictIds.includes(row.modifierId));
    if (conflict) return fail(`${definition.name} cannot coexist with ${definitions.get(conflict.modifierId).name}.`);
    const closure = actionRules.closureReason(state, facilityLocation(definition.facilityId));
    if (closure) return fail(closure);
    const previous = ledger.instances.find(row => row.gymKey === body.gymKey && row.modifierId === definition.id);
    if (definition.id==='discovery-bonus') {
      const source=selected?ledger.instances.find(row=>row.id===selected.instanceId):previous;
      parameters={openingOwnership:source?.parameters?.openingOwnership
        ||(selected&&game.openingFlowLedger.generation.context?.openingOwnership)
        ||require('./modifier-acquisition-rewards').openingOwnership(state)};
    }
    if (definition.id==='type-bounty') {
      const saved=selected?ledger.instances.find(r=>r.id===selected.instanceId)?.parameters:previous?.parameters;
      try { parameters=selected&&saved?structuredClone(saved):require('./modifier-type-bounty').parameters(game,saved,draw); }
      catch(error){return fail(error.message);}
    }
    if (['type-diversity','type-rivalry','type-lock'].includes(definition.id)) {
      try { parameters=require('./modifier-party-types').parameters(state,definition.id,selected?.parameters??previous?.parameters,draw,{now:Date.parse(now)}); }
      catch(error){return fail(error.message);}
    }
    if (['prospect-showcase','fresh-faces','old-reliables'].includes(definition.id)) {
      try { parameters=require('./modifier-party-history').parameters(game,definition.id,Date.parse(now)); }
      catch(error){return fail(error.message);}
    }
    if (['bluntmons-exhibition','half-monotype','type-clause','late-registration','long-match'].includes(definition.id)) {
      if(definition.id==='long-match'&&require('./open-preparation-authority').competingFormat(state))return fail('Long Match requires an eight-Pokémon final Party for every Trainer.');
      if(definition.id==='late-registration'&&(state.players||[]).some(player=>require('./team-rule-context').partyFormats(state,player.id).includes('open-roster')))
        return fail('Late Registration conflicts with an existing Open Roster choice.');
      try {
        const blocked=require('./modifier-party-types').firstTrainerWithoutLegalParty(state,definition.id,Date.parse(now));
        if(blocked)return fail(definition.id==='late-registration'
          ?`Late Registration needs a legal eight-Pokémon pool for ${blocked.name || 'every Trainer'}.`
          :`${definition.name} needs a legal Party for ${blocked.name || 'every Trainer'}.`);
      } catch(error) { return fail(error.message); }
    }
    if (Object.hasOwn(actionRules.closureNames, definition.id)) {
      const pool = closurePool(state);
      const count = definition.id === 'power-outage' ? 2 : 1;
      if (pool.length < count) return fail(`${definition.name} needs ${count} eligible open locations.`);
      const saved = selected?selected.parameters?.closedLocationIds:previous?.parameters?.closedLocationIds;
      if(selected&&(!Array.isArray(saved)||saved.length!==count||new Set(saved).size!==count||!saved.every(id=>pool.includes(id))))
        return fail('Restore the selected closure locations before applying this Modifier.');
      const closedLocationIds = saved?.length === count && saved.every(id => pool.includes(id))
        ? [...saved] : Array.from({length: count}, () => pool.splice(draw(pool.length), 1)[0]);
      parameters = {closedLocationIds};
    } else if (Object.hasOwn(actionRules.pricingNames, definition.id)) {
      const pool = pricingPool(state);
      if (!pool.length) return fail(`${definition.name} needs an eligible open location.`);
      const saved = selected?selected.parameters?.locationId:previous?.parameters?.locationId;
      if(selected&&!pool.includes(saved))return fail('Restore the selected visit location before applying this Modifier.');
      parameters = {locationId:pool.includes(saved)?saved:pool[draw(pool.length)]};
    }
  }
  const next = structuredClone(game), nextLedger = next.modifierEffectLedger || { schemaVersion: 1, instances: [], receipts: [], events: [] };
  let instance = body.command === 'apply' ? { id: selected?.instanceId||`modifier:${body.gymKey}:${body.modifierId}`, instanceId: selected?.instanceId||`modifier:${body.gymKey}:${body.modifierId}`,
    modifierId: body.modifierId, gymKey: body.gymKey, series: state.series, gym: state.gym, source: selected?.source||'controlled-qa', status: 'active',
    activationOrder: selected?.activationOrder||(state.modifierInstances || []).length + 1, contributesToLoad: true, rulesVersion: '2026-12-01', createdAt: now }
    : { ...structuredClone(priorInstance), status: 'undone', undoneAt: now };
  try {
    const prior = ledger.instances.find(row=>row.gymKey===body.gymKey&&row.modifierId===body.modifierId);
    if(body.command==='apply'&&body.modifierId==='identity-crisis')require('./modifier-identity-crisis').stage(instance,prior);
    if(body.command==='apply'&&body.modifierId==='double-major')require('./modifier-double-major').stage(instance,prior);
    if(body.modifierId==='city-festival'){
      const replay=ledger.instances.find(row=>row.id===instance.id);
      const options=require('./event-city-development').festivalOptions(state);
      if(body.command==='apply'){
        const saved=selected?.parameters||replay?.parameters;
        parameters=saved?options.find(option=>JSON.stringify(option.bonusIds)===JSON.stringify(saved.bonusIds)):options.length?options[draw(options.length)]:null;
        if(!parameters)throw Error('Restore the eligible City Festival facilities before activation.');
        for(const [i,modifierId] of parameters.bonusIds.entries()){
          const id=instance.id+':'+modifierId,child={...instance,id,instanceId:id,modifierId,source:'city-festival',parentInstanceId:instance.id,
            activationOrder:instance.activationOrder+i+1,contributesToLoad:false};
          if(modifierId==='sellers-market')child.startingInventory=structuredClone(replay?.festivalInventory??(game.facilityGymStart?.gymKey===instance.gymKey?
            game.facilityGymStart.inventory:require('./modifier-facilities').startingInventory(state)));
          if(child.startingInventory)instance.festivalInventory=child.startingInventory;
          nextLedger.instances.push(child);
          (next.state.modifierInstances||=[]).push(publicInstance(child));
        }
      }else{
        const ids=new Set(nextLedger.instances.filter(row=>row.parentInstanceId===instance.id).map(row=>row.id));
        if(require('./modifier-facilities').bonusUsed(state,ids))
          throw Error('Undo visits or purchases that used the Festival bonuses first.');
        nextLedger.instances=nextLedger.instances.filter(row=>!ids.has(row.id));
        next.state.modifierInstances=next.state.modifierInstances.filter(row=>!ids.has(row.id));
      }
    }
    if(body.modifierId==='restricted-list'){
      const restricted=require('./modifier-restricted-list');
      if(body.command==='apply')parameters=restricted.start(next.state,instance);
      else restricted.reverseOpening(next.state,priorInstance);
    }
    const license=require('./team-permission-rules').abilityLicenseRules[body.modifierId];
    if (body.command==='apply' && license) {
      const pool=Object.keys(license.options);
      const option=selected?selected.parameters[license.parameter]:prior?.parameters?.[license.parameter] || pool[draw(pool.length)];
      if(!pool.includes(option))throw Error('Restore the saved '+definition.name+' roll before activation.');
      parameters={[license.parameter]:option};
    }
    if(body.command==='apply' && ['gate-breach','gate-closure','gate-spotlight','detour'].includes(body.modifierId)){
      const pool=require('./victory-road-runtime').gateTargets(body.modifierId,actionRules.active(state));
      if(!pool.length)throw Error('No eligible Victory Road Gate remains.');
      const gateId=selected?selected.parameters.gateId:prior?.parameters?.gateId||pool[draw(pool.length)];
      if(!pool.includes(gateId))throw Error('Restore the selected Victory Road Gate before activation.');
      parameters={gateId};
    }
    if(body.command==='apply' && body.modifierId==='type-specialization'){
      const pool=require('./modifier-type-bounty').types;
      const type=selected?selected.parameters.type:prior?.parameters?.type||pool[draw(pool.length)];
      if(!pool.includes(type))throw Error('Restore the selected specialization type before activation.');
      parameters={type};
    }
    if (body.command==='apply' && ['type-tax','sponsored-types'].includes(body.modifierId)) {
      const pool=[...require('./modifier-type-bounty').types];
      if(selected){
        const pair=selected.parameters.types;
        if(!Array.isArray(pair)||pair.length!==2||new Set(pair).size!==2||!pair.every(type=>pool.includes(type)))throw Error('Restore the two saved types before activation.');
        parameters={types:[...pair]};
      }else parameters={types:prior?.parameters?.types || [pool.splice(draw(pool.length),1)[0],pool[draw(pool.length)]]};
    }
    if (body.command==='undo' && body.modifierId==='total-amnesty') {
      const remaining=state.modifierInstances.filter(row=>row.id!==priorInstance.id);
      if(require('./modifier-status-commands').auditDependsOnBanSuspension(state,remaining,now))
        throw Error('Undo Roster Audit before restoring the Ban List.');
    }
    if (statusModifiers.has(body.modifierId)) {
      const statuses = require('./modifier-status-commands');
      if (body.command === 'apply') {
        parameters = statuses.apply(state,next.state,instance,now);
        if (body.modifierId === 'curse-purge') instance.status = 'resolved';
      } else next.state = statuses.reverse(next.state,priorInstance);
    }
    if (body.command === 'apply' && body.modifierId === 'inventory-purge'){
      const original=selected?ledger.instances.find(row=>row.id===selected.instanceId):prior;
      parameters=require('./modifier-inventory-purge').stage(state,original,draw,selected?game.openingFlowLedger.generation.context?.openingConsumables:undefined);
      if(selected)instance.markedSince=game.openingFlowLedger.generation.createdAt;
    }
    if (body.command === 'apply' && body.modifierId === 'roster-audit') {
      const team = require('./server-team-rules');
      const markedByPlayerId = Object.fromEntries(state.players.map(player => {
        const pool = team.rosterAuditCandidates(state,player,Date.parse(now)).map(row=>row.id);
        const source = selected ? ledger.instances.find(row=>row.id===selected.instanceId) : prior;
        const saved = source?.parameters?.markedByPlayerId?.[player.id];
        if (saved && !saved.every(id=>pool.includes(id))) throw Error('Restore the saved Roster Audit Pokémon before replaying.');
        const marks = saved || Array.from({length:Math.min(3,pool.length)},()=>pool.splice(draw(pool.length),1)[0]);
        return [player.id,marks];
      }));
      if (!Object.values(markedByPlayerId).some(ids=>ids.length)) throw Error('Roster Audit needs an eligible Pokémon to mark.');
      parameters = { markedByPlayerId };
    }
    if(body.modifierId==='native-season'){
      if(body.command==='apply'){
        const saved=selected?ledger.instances.find(r=>r.id===selected.instanceId)?.season:prior?.season;
        instance.season=acquisition.migrate(next.state,saved,instance.id);
        if(selected&&saved&&!require('node:util').isDeepStrictEqual(saved.replaced,instance.season.replaced))
          throw Error('Restore the original seasonal Route slots before replaying Native Season.');
        parameters={seasonalCount:instance.season.replaced.length};
      }else acquisition.swapSeason(next.state,priorInstance.season,true);
    }
    if (body.command === 'apply' && ['trail-closure','route-festival'].includes(body.modifierId)) {
      const routes = state.v2?.routeEncounterBySeriesId?.[state.series]?.routes || [];
      const pool = routePool(routes,Number(state.gym),actionRules.active(state),body.modifierId);
      if (!pool.length) throw Error('No open progression Route is eligible for '+definition.name+'.');
      const saved = selected?selected.parameters.routeNumber:prior?.parameters?.routeNumber;
      if ((selected||saved)&&!pool.some(route => route.routeNumber === saved)) throw Error('Restore the saved '+definition.name+' Route before replaying.');
      parameters = { routeNumber: saved || pool[draw(pool.length)].routeNumber };
    }
    if(body.modifierId==='type-draft'){
      if(body.command==='apply')require('./modifier-type-draft').stage(state,instance,selected?ledger.instances.find(r=>r.id===selected.instanceId):prior,draw);
      else if(priorInstance.parameters.picks.length)throw Error('Undo the draft picks first.');
    }
    if(body.modifierId==='mystery-adoption'){
      const adoption=require('./modifier-mystery-adoption');
      if(body.command==='apply'){
        adoption.apply(next.state,instance,selected?ledger.instances.find(r=>r.id===selected.instanceId):prior,draw,now,undefined,next);
        instance.status='resolved';
        instance.resolvedAt=now;
      }else adoption.reverse(next.state,priorInstance,next);
    }
    const replaySource=selected?ledger.instances.find(row=>row.id===selected.instanceId):prior;
    if(replaySource?.routeChoiceReplay) instance.routeChoiceReplay=structuredClone(replaySource.routeChoiceReplay);
    if(replaySource?.injectionReplay) instance.injectionReplay=structuredClone(replaySource.injectionReplay);
    if(body.modifierId==='migration-shift'){
      if(body.command==='apply'){
        instance.migration=acquisition.migrate(next.state,prior?.migration);
        parameters={replacedCount:instance.migration.replaced.length};
      }else acquisition.reverseMigration(next.state,priorInstance.migration);
    }
    if(body.command==='apply'&&body.modifierId==='loaner-program'){
      parameters={pool:prior?.parameters?.pool||acquisition.loanerPool(state,draw)};
    }
    if(['new-arrivals','cross-regional-migration'].includes(body.modifierId)){
      if(body.command==='apply')instance.routeAdditions=acquisition.routeAdditions(next.state,instance,prior?.routeAdditions);
      else acquisition.reverseRouteAdditions(next.state,priorInstance);
    }
  } catch(error) { return fail(error.message); }
  if (body.command === 'apply' && body.modifierId === 'sellers-market') {
    const retained=selected&&ledger.instances.find(row=>row.id===selected.instanceId&&row.status==='undone');
    instance.startingInventory = retained?.startingInventory ? structuredClone(retained.startingInventory) : game.facilityGymStart?.gymKey === body.gymKey ? structuredClone(game.facilityGymStart.inventory)
      : require('./modifier-facilities').startingInventory(state);
  }
  if (parameters) instance.parameters = parameters;
  const event = { id: `modifier-audit:${body.requestId}`, type: 'gym-modifier', command: body.command, instanceId: instance.id,
    modifierId: instance.modifierId, actorUserId: userId, timestamp: now,
    item: body.command === 'undo' ? `Host undid ${definition.name}.` : parameters?.closedLocationIds
      ? `${definition.name} closed ${parameters.closedLocationIds.map(id => actionRules.locations[id]).join(' and ')}.`
      : parameters?.locationId ? `${definition.name} applies at ${actionRules.locations[parameters.locationId]}.` : `${definition.name} activated.` };
  const fightingDraws=body.command==='apply'?(instance.adoptions||[]).filter(row=>row.fightingDraw):[];
  if(fightingDraws.length)event.item+=' Fighting Draw: '+fightingDraws.map(row=>row.fightingDraw.pokemon.name).join(', ')+'.';
  next.state.modifierInstances = [...(next.state.modifierInstances || []).filter(row => row.id !== instance.id), publicInstance(instance)];
  if(selected){next.openingFlowLedger.generation.instances.find(row=>row.instanceId===selected.instanceId).status=body.command==='undo'?'pending':'resolved';if(body.command==='undo')next.state.modifierInstances=next.state.modifierInstances.filter(row=>row.id!==instance.id);}
  next.state.log = [event, ...(next.state.log || [])];
  next.modifierEffectLedger = { ...nextLedger, instances: [...nextLedger.instances.filter(row => row.id !== instance.id), instance],
    receipts: [...nextLedger.receipts, { requestId: body.requestId, userId, fingerprint }], events: [...nextLedger.events, event] };
  return { ok: true, game: next };
}
module.exports = { execute, supported, publicInstance, closurePool, pricingPool, routePool };
