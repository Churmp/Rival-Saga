"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const authority = require("./room-authority.js");
const timing = require("./provisional-declaration-runtime.js");
const lifecycle = require("./interaction-situation-lifecycle.js");
const engine = require("./versions/next-action-phase/implementation/route-encounter-engine.js");
const modifierInjection=require('./modifier-route-injection');
const modifierAcquisition=require('./modifier-route-acquisition');
const resolver = require("./versions/next-action-phase/implementation/route-action-resolver.js");
const fail = (status, error) => ({ ok: false, status, error });
let catalog;
function ensureRoutes(state) {
  state.v2 ||= {};
  state.v2.routeEncounterBySeriesId ||= {};
  if (!state.v2.routeEncounterBySeriesId[state.series]) {
    catalog ||= require("./versions/next-action-phase/implementation/route-pokemon-catalog.js").buildV2RoutePokemonCatalog().catalog;
    state.v2.routeEncounterBySeriesId[state.series] = engine.createV2RouteSeriesState({ seriesId: state.series, seed: randomUUID(), pokemonCatalog: catalog });
  }
  state.v2.routeEncounterBySeriesId[state.series]=require('./route-repel-context')(state,state.v2.routeEncounterBySeriesId[state.series]);
  return state.v2.routeEncounterBySeriesId[state.series];
}
function records(state) {
  return [...(state.v2?.actionPhaseBySeriesId?.[state.series]?.actions || []), ...(state.v2?.routeEffectOperationsBySeriesId?.[state.series] || [])];
}
function nextStartDecision(game, opportunityId) {
  return game.undoFoundation?.decisions?.find(d => d.type === "undoRouteStart" && d.opportunityId === opportunityId && d.status === "available");
}
function draw(state, opportunityId, now, game, candidateId) {
  const routes = ensureRoutes(state);
  const owned = (state.pokemonRecords || []).filter(row => !["Released", "Removed"].includes(row.status) && !["Released", "Removed"].includes(row.rosterType));
  const route = routes.routes.find(row => row.pendingEncounterOpportunities.some(op => op.opportunityId === opportunityId));
  const opportunity = route.pendingEncounterOpportunities.find(op => op.opportunityId === opportunityId);
  const ownedPokemon = require('./random-acquisition-pool').owned(state,opportunity.playerId);
  const source = records(state).find(row => row.opportunityId === opportunityId && ["route-exploration", "extra-encounter-token", "migration-encounter", "steel-spark", "collector-wheel"].includes(row.type));
  const ordinal = records(state).filter(row => row.type === "route-exploration" && !row.routePassParentId && row.playerId === opportunity.playerId && Number(row.gym) === Number(state.gym)).length;
  const key = JSON.stringify([state.series, state.gym, opportunity.playerId, route.routeId, source?.type,
    source?.wheel ? [source.wheel.origin,source.wheel.depth] : source?.type === "steel-spark" ? 'steel-spark' : source?.type === "migration-encounter" ? source.migrationRollId : source?.type === "extra-encounter-token" ? source.tokenInventoryId : ordinal, ...(opportunity.kind==='family-reunion' ? ['family-reunion',opportunity.source.familyReunion.origin,opportunity.source.familyReunion.path] : source?.routePassParentId ? [opportunity.kind==='encounter-pro'?'encounter-pro':'route-pass-second'] : [])]);
  const poolOptions = { routeId: route.routeId, opportunityId, playerId: opportunity.playerId, ownedPokemon };
  let pool = engine.getEligibleRouteResidents(routes, poolOptions);
  const family=opportunity.kind==='family-reunion';
  const familyPair=family && (Boolean(opportunity.familyReunionChoices) || require('./perk-runtime').has(state,opportunity.playerId,'deja-vu'));
  if(familyPair){
    const key=require('./random-acquisition-pool').key;
    pool=require('./perk-deja-vu').candidates(pool,new Set(ownedPokemon.map(key)),key);
  }
  const hazards = require("./infestation-runtime").active(state, opportunity.playerId).map(row => row.id);
  const explorerSource = ordinal === 1 && opportunity.kind === 'normal-route-action'
    && require('./modifier-action-rules').active(state).find(row => row.modifierId === 'explorers-luck');
  // A revealed choice keeps the rules that produced it if Roulette removes the source.
  const explorersLuck=Boolean(explorerSource||candidateId&&opportunity.explorerModifierId);
  const signatureFor = pool => JSON.stringify(familyPair ? {pool,hazards,dejaVu:true} : explorersLuck ? { pool, hazards, explorersLuck } : hazards.length ? { pool, hazards } : pool);
  const cache = game.routeDrawReplay ||= {};
  const replay = cache[key];
  if(replay&&(replay.chosenCatchResidentId||'')!==(opportunity.chosenCatch?.residentId||''))throw Error('Replay this saved encounter with its original Chosen Catch declaration.');
  // Earlier rooms retained revealed rolls using the old unowned-first pool.
  let legacyDuplicatePool = false;
  if (replay && !replay.duplicateSwitches) {
    const oldPool = engine.getEligibleRouteResidents(routes, { ...poolOptions, legacyDuplicatePool: true });
    if (signatureFor(oldPool) === replay.signature) {
      legacyDuplicatePool = true;
      pool = oldPool;
    }
  }
  const signature = signatureFor(pool);
  if (replay && replay.signature !== signature) throw new Error("This revealed encounter is saved. Restore its original eligible pool before replaying it.");
  const seed = replay?.seed || randomUUID();
  const declarations = (opportunity.encounterBalls || []).map(row => ({ kind: row.kind, name: row.name, ...(row.perkId?{perkId:row.perkId}:{}) })).sort((a, b) => a.kind.localeCompare(b.kind));
  if (replay?.declarations && !replay.allowBallChanges && !equal(replay.declarations, declarations)) throw new Error("This saved encounter requires its original Ball choices. The host can undo with approval to change them.");
  // Replaying an older reveal must retain its already determined second resident.
  const rollSecondHazard = replay ? replay.rollSecondHazard === true : true;
  cache[key] = { seed, signature, rollSecondHazard, duplicateSwitches: !legacyDuplicatePool, declarations, chosenCatchResidentId:opportunity.chosenCatch?.residentId||'', allowBallChanges: false, opportunityId };
  const startDecision = nextStartDecision(game, opportunityId);
  if (startDecision) startDecision.replayKey = key;
  const options = { opportunityId, ownedPokemon, seed, legacyDuplicatePool };
  let familyDraw;
  if(familyPair && !candidateId && pool.length){
    const reveal=require('./perk-deja-vu').rollPair(pool,(remaining,index)=>
      require('./infestation-runtime').draw(state,opportunity.playerId,remaining,seed+':family:'+index));
    if(reveal.options?.length===2){
      opportunity.familyReunionChoices=reveal.options;
      routes.revision++;
      return null;
    }
    familyDraw=reveal.hazard
      ? require('./infestation-route').lose(state,routes,route,opportunity,reveal.hazard,now)
      : engine.drawRouteEncounter(routes,{...options,residentId:reveal.options[0].residentId});
  }
  let rolled = familyDraw || (candidateId
    ? engine.drawRouteEncounter(routes, { ...options, residentId: candidateId })
    : (family||opportunity.source?.festivalModifierId||source?.wheel) && !pool.some(row => Number(row.encounterWeight ?? 1) > 0)
      ? engine.settleEmptyFestivalEncounter(routes, opportunityId)
      : require("./infestation-route").draw(state, routes, options, now));
  if (!candidateId && explorersLuck && rolled.result.status === 'unresolved') {
    const first=rolled.result.revisions[0].residentId;
    const remaining=pool.filter(row=>row.residentId!==first && Number(row.encounterWeight??1)>0);
    const second=rollSecondHazard && hazards.length && remaining.length
      ? require('./infestation-runtime').draw(state,opportunity.playerId,remaining,seed+':explorers-luck')
      : null;
    if(second?.kind==='infestation'){
      rolled=require('./infestation-route').lose(state,routes,route,opportunity,second,now);
    }else{
      const revealed=engine.revealExplorerCandidates(routes,{...options,explorerModifierId:explorerSource.id,secondResidentId:second?.id},first);
      if(revealed){
        state.v2.routeEncounterBySeriesId[state.series]=revealed;
        return null;
      }
    }
  }
  if(candidateId)rolled.result.fromCandidateChoice=true;
  if(family && candidateId)delete rolled.state.routes.find(r=>r.routeId===route.routeId).pendingEncounterOpportunities.find(o=>o.opportunityId===opportunityId).familyReunionChoices;
  require('./class-collector').bindRole(state,rolled.result);
  if(candidateId&&opportunity.encounterExpert)rolled.result.encounterExpert=structuredClone(opportunity.encounterExpert);
  state.v2.routeEncounterBySeriesId[state.series] = rolled.state;
  for (const record of records(state).filter(row => row.opportunityId === opportunityId)) {
    if (record.type === "temporary-injection") {
      Object.assign(record, { status: "consumed", consumedByResultId: rolled.result.resultId, updatedAt: now });
    } else {
      Object.assign(record, { resultId: rolled.result.resultId, status: rolled.result.status === "lost" ? "settled" : "encounter-rolled", settlementStatus: rolled.result.status === "lost" ? "settled" : "pending-acquisition" });
      (record.causalChain ||= {}).resultId = rolled.result.resultId;
    }
  }
  if (rolled.result.infestationStatusId) {
    require("./perk-route-cartographer").reveal(game,state,rolled.state.routes.find(r=>r.routeId===route.routeId),rolled.result);
    (state.log ||= []).unshift({ id: randomUUID(), action: "pokemon", category: "pokemon", type: "infestation-trigger",
      playerId: opportunity.playerId, item: "Infestation consumed the Route encounter.", timestamp: now, undoable: false,
      undoData: { actionType: "undoRouteStart", playerId: opportunity.playerId, opportunityId, selectionKind: "random-start" } });
  }
  return rolled.result;
}
function extraTokenAvailability(state,player,token){
  const key=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  if(!token||![token.canonicalId,token.canonicalDefinitionId,token.tokenDefinitionId,token.name,token.id]
    .some(value=>['extraencounter','extraencountertoken'].includes(key(value)))||
    token.reserved||token.consumed||token.status==='unavailable'||Number(token.quantity??1)<1||
    state.players.flatMap(p=>(p.inventory||[]).filter(r=>r.id===token.id)).length!==1)
    return {ok:false,reason:'The exact Extra Encounter Token is unavailable.'};
  return require('./token-inventory-runtime').itemAvailability(token,{state,playerId:player.id,series:state.series,
    gym:Number(state.gym),phase:'action',seriesOrder:state.seriesOrder||[]});
}
function exploration(state,player,routes){
  if (require('./temporary-vending-rules.js').locationBlocked(state, player.id, 'routes')) return fail(409, 'Routes are unavailable this Gym after Malfunctioning Upgrade.');
  const gym = timing.actionGymState(state), decision = timing.actionDecisionContext(state);
  if (decision.operation || routes.routes.some(route => route.pendingEncounterOpportunities.some(op => op.playerId === player.id && op.status === "pending")
    || route.encounterResults.some(result => result.playerId === player.id && result.status === "unresolved"))) return fail(409, "Finish the current encounter or visit before exploring again.");
  if (!gym?.turnOrderPlayerIds?.length) return fail(409, "Initialize the Action turn order before exploring.");
  if (!(state.testingTools?.freeMode || state.testingTools?.ignoreTurnOrder) && decision.currentPlayerId !== player.id) return fail(409, "It is another Trainer's Action turn.");
  if (timing.activeDestinationCommit(gym)) return fail(409, "Finish or release the committed destination first.");
  const allowance = timing.actionAllowanceForLocation(state, player.id,'routes');
  const modifierRules = require('./modifier-action-rules');
  const cost = modifierRules.routeCost(state,player.id);
  if (timing.actionUsed(gym, player.id, state) >= allowance) return fail(409, "This Trainer has no Actions remaining.");
  return {ok:true,allowance,modifierRules,cost};
}
// Read-only. The original claim has already initialized this Series' Routes.
function copyRoutes(state,id){
  const routes=state.v2?.routeEncounterBySeriesId?.[state.series],player=state.players.find(p=>p.id===id);
  if(!routes||!player||timing.phaseFor(state)!=='action')return;
  const check=exploration(state,player,routes);
  if(!check.ok)return;
  const closed=check.modifierRules.closedRoute(state);
  const numbers=routes.routes.map(r=>r.routeNumber).filter(n=>n!==closed);
  if(numbers.length)return {numbers,actionCost:check.cost.actionCost};
}
function execute(game, userId, command, now, flyMaterialIndex=0, copy) {
  if(command.command==='find-passage')return require('./class-sailor-passage').execute(game,userId,command,now);
  const dragon=require('./class-dragon-calling');
  if(command.command==='dragon-claim')return dragon.choose(game,userId,command,now);
  if(command.opportunityId&&game.dragonCallingVisits?.[command.opportunityId])return fail(409,'Choose one saved Dragon Calling option.');
  const fly=require('./class-birdkeeper-fly');
  if(['fly-claim','fly-reroll','fly-lucky','fly-keep'].includes(command.command))return fly.execute(game,userId,command,now,flyMaterialIndex);
  if(command.opportunityId&&fly.visit(game,command.opportunityId))return fail(409,'Resolve Fly using its revealed choices. Beast and Dream Balls cannot be used with Fly.');
  if(require('./class-family-visit').commands.includes(command.command))return require('./class-family-visit').choose(game,userId,command,now);
  if(require('./premium-route-commands').commands.includes(command.command))return require('./premium-route-commands').execute(game,userId,command,now);
  if(['bug-net','web-harvest','skip-web-harvest'].includes(command.command))return require('./bug-route-commands').execute(game,userId,command,now);
  const later=command.command==='later-loser'?command:null;
  if(later){
    if(command.tokenId!==undefined||!Array.isArray(command.releaseIds)||command.releaseIds.length!==2||
       !command.releaseIds.every(id=>typeof id==='string'&&id&&id.length<=200))return fail(400,'Choose two releases without a Token.');
    if(!authority.gameplayTrainerIds(game,userId).includes(command.playerId))return fail(403,'Only the Rival may pay for Later, Loser.');
    command={...command,command:'master-ball'};
    delete command.releaseIds;
  }
  const fusion=command.command==='fusion-master-ball';
  if(fusion){
    if(command.tokenId!==undefined)return fail(400,'Shard Fusion spends Shards.');
    command={...command,command:'master-ball'};
  }
  const chosenDraw=command.command==='chosen-catch-draw';
  if(chosenDraw)command={...command,command:'draw',chosenCatchId:command.residentId};
  if(chosenDraw)delete command.residentId;
  if (!userId) return fail(401, "Sign in to explore Routes.");
  if (!authority.gameplayTrainerIds(game, userId).includes(command.playerId)
    && !require('./pending-result-authority').hostCanConfirm(game,userId,'route',command.command)) return fail(403, "Only the Trainer may explore; the host may confirm an existing encounter.");
  const dream=command.command==='encounter-ball'&&command.perkId==='beast-in-a-dream';
  if(dream&&command.tokenId!==undefined)return fail(400,'Choose Beast In A Dream or an inventory Ball.');
  const allowed = new Set([...(dream?['perkId']:[]),"command", "playerId", "routeNumber", "opportunityId", "tokenId", "requestId", "expectedVersion", "clientId", ...(chosenDraw?['chosenCatchId']:[]), ...(command.command === "duplicate-preference" ? ["residentId", "enabled"] : command.command === "acquire" ? ["actionId", "legacyPokemonId", "recoverBallIds", "useChosenCatch", "useFlockBonus"] : command.command === "master-ball" ? ["residentId"] : command.command === "repel" ? ["battleTierId"] : command.command === "encounter-ball" ? ["kind", "name"] : [])]);
  const buyingInjection=command.command==='purchase-injection';
  if(buyingInjection){
    if(command.opportunityId!==undefined||command.tokenId!==undefined||!Number.isInteger(command.routeNumber)||
      !require('./class-sailor-voyage').headings.includes(command.primaryType))return fail(400,'Choose a numbered Route and a valid type.');
    allowed.add('primaryType');
  }
  if(['draw','master-ball'].includes(command.command))allowed.add('heading');
  if(command.heading!==undefined&&!authority.gameplayTrainerIds(game,userId).includes(command.playerId))return fail(403,'Only the Sailor can declare a Heading.');
  if(chosenDraw&&(typeof command.chosenCatchId!=='string'||!command.chosenCatchId||command.chosenCatchId.length>160))return fail(400,'Choose a resident.');
  if(command.command==='explore'){allowed.add('passId');allowed.add('familyVisit');allowed.add('excavate');allowed.add('useEncounterPro');}
  if(command.command==='explore'){allowed.add('flyMaterialIds');allowed.add('dragonType');}
  if(command.dragonType!==undefined&&(!['Dragon','Flying'].includes(command.dragonType)||command.excavate||command.familyVisit||command.flyMaterialIds||command.tokenId||command.opportunityId))
    return fail(400,'Choose one Dragon Calling type without another replacement.');
  if(command.flyMaterialIds!==undefined&&(!Array.isArray(command.flyMaterialIds)||command.flyMaterialIds.length!==2||
    !command.flyMaterialIds.every(id=>typeof id==='string'&&id.length&&id.length<=200)||command.excavate||command.familyVisit))return fail(400,'Choose two Fly materials for one Route replacement.');
  if(command.useEncounterPro!==undefined && typeof command.useEncounterPro!=='boolean')return fail(400,'Invalid Encounter Pro selection.');
  if(command.command==='duplicate-preference' && !authority.gameplayTrainerIds(game,userId).includes(command.playerId))return fail(403,'Only the Trainer can change this Route preference.');
  if(command.useEncounterPro && !authority.gameplayTrainerIds(game,userId).includes(command.playerId))return fail(403,'Only the Trainer can choose Encounter Pro.');
  if(command.excavate!==undefined&&(typeof command.excavate!=='boolean'))return fail(400,'Invalid Excavation selection.');
  if(command.excavate&&!authority.gameplayTrainerIds(game,userId).includes(command.playerId))return fail(403,'Only the Trainer may choose Excavation.');
  if(command.familyVisit!==undefined && typeof command.familyVisit!=='boolean')return fail(400,'Invalid Family Visit selection.');
  if(command.command==='choose-explorer') allowed.add('residentId');
  if(command.passId!==undefined && (typeof command.passId!=='string'||!command.passId||command.passId.length>160))return fail(400,'Invalid Route Pass selection.');
  if(command.useFlockBonus!==undefined&&typeof command.useFlockBonus!=='boolean')return fail(400,'Invalid Flock Bonus choice.');
  if(command.useFlockBonus&&!authority.gameplayTrainerIds(game,userId).includes(command.playerId))return fail(403,'Only the Trainer can choose Flock Bonus.');
  if(command.useChosenCatch!==undefined&&typeof command.useChosenCatch!=='boolean')return fail(400,'Invalid Chosen Catch choice.');
  if(command.useChosenCatch&&!authority.gameplayTrainerIds(game,userId).includes(command.playerId))return fail(403,'Only the Trainer can choose Chosen Catch.');
  if (Object.keys(command).some(key => !allowed.has(key)) || !["purchase-injection", "steel-spark", "explore", "draw", "choose-explorer", "extra-encounter", "purchase-extra", "master-ball", "repel", "encounter-ball", "acquire", "duplicate-preference"].includes(command.command)
    || (command.command === "duplicate-preference" && (typeof command.enabled !== "boolean" || typeof command.residentId !== "string" || !command.residentId || command.residentId.length > 160))
    || (command.command === "acquire" && (typeof command.actionId !== "string" || !command.actionId || command.actionId.length > 160))
    || (command.legacyPokemonId !== undefined && (typeof command.legacyPokemonId !== "string" || !command.legacyPokemonId || command.legacyPokemonId.length > 160))
    || ![command.playerId, command.requestId].every(value => typeof value === "string" && value.length > 0 && value.length <= 160)
    || (["explore", "extra-encounter", "repel", "duplicate-preference"].includes(command.command) && (!Number.isInteger(command.routeNumber) || command.routeNumber < 1 || command.routeNumber > 9))
    || (!dream && !fusion && !later && ["extra-encounter", "master-ball", "repel", "encounter-ball"].includes(command.command) && (typeof command.tokenId !== "string" || !command.tokenId || command.tokenId.length > 160))
    || (command.command === "encounter-ball" && (!["move", "ability"].includes(command.kind) || typeof command.name !== "string" || !command.name || command.name.length > 100))
    || (command.command === "repel" && (typeof command.battleTierId !== "string" || !/^[a-z]+(?:-elite)?$/.test(command.battleTierId) || command.battleTierId.length > 40))
    || (["master-ball","choose-explorer"].includes(command.command) && (typeof command.residentId !== "string" || !command.residentId || command.residentId.length > 160))
    || (["draw", "choose-explorer", "master-ball", "encounter-ball"].includes(command.command) && (typeof command.opportunityId !== "string" || !command.opportunityId || command.opportunityId.length > 160))) return fail(400, "Invalid Route Action command.");
  const fingerprint = JSON.stringify([command.command, command.playerId, command.routeNumber ?? null, command.opportunityId || "", ...(command.useEncounterPro?['encounter-pro']:[]), ...(command.passId?['route-pass',command.passId]:[]), ...(command.heading!==undefined?['heading',command.heading]:[]), ...(chosenDraw?['chosen-catch',command.chosenCatchId]:[]), ...(command.useChosenCatch?['acquire-chosen']:[]), ...(command.useFlockBonus?['flock-bonus']:[]),
    ...(command.command === 'choose-explorer' ? [command.residentId] : []),
    ...(command.command === "duplicate-preference" ? [command.residentId, command.enabled] : command.command === "acquire" ? [command.actionId, command.legacyPokemonId || "", command.recoverBallIds ?? null] : command.command === "extra-encounter" ? [command.tokenId] : command.command === "master-ball" ? [command.tokenId, command.residentId] : command.command === "repel" ? [command.tokenId, command.battleTierId] : command.command === "encounter-ball" ? [...(dream?[command.perkId,null]:[command.tokenId]), command.kind, command.name] : [])]);
  const requestFingerprint=fingerprint+(buyingInjection?'|injection:'+command.primaryType:'')+(later?"|later:"+JSON.stringify(later.releaseIds):"")+(fusion?'|fusion':'')+(command.excavate?'|excavate':'')+(command.familyVisit?'|family-visit':'')+(command.dragonType?'|dragon:'+command.dragonType:'')+(command.flyMaterialIds?'|fly'+JSON.stringify(command.flyMaterialIds):'');
  const receipt = game.routeActionReceipts?.find(row => row.id === command.requestId && row.userId === userId);
  if (receipt) return receipt.fingerprint === requestFingerprint ? { ok: true, duplicate: true, game, outcome: receipt.outcome } : fail(409, "Request ID already used.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before exploring.");
  if (timing.phaseFor(game.state) !== "action" && command.command!=="steel-spark" && !require('./victory-road-migration').allows(game,command)) return fail(409, "Routes are only available during the Action Phase or an authorized Migration encounter.");
  if ((game.state.interactionEvents || []).some(event => lifecycle.isBlocking(event))) return fail(409, "Resolve the pending gameplay situation first.");
  const next = structuredClone(game), state = next.state, player = state.players.find(row => row.id === command.playerId);
  if (!later&&["extra-encounter", "master-ball", "repel", "encounter-ball"].includes(command.command)
    && require("./token-control-effects.js").tokenActivationBlocked(state, command.playerId)) return fail(409, "Embargo prevents all Token use until Gym End.");
  let outcome, passUndo, excavation;
  const visitPayments=[];
  try {
      if(!dream&&!later&&!fusion&&['repel','master-ball','encounter-ball'].includes(command.command)){
        const copies=state.players.flatMap(owner=>(owner.inventory||[]).filter(token=>token.id===command.tokenId).map(token=>({owner,token})));
        const token=copies[0]?.token;
        if(copies.length!==1||copies[0].owner.id!==player.id||token.reserved||token.consumed||token.status==='unavailable'||(token.quantity!==undefined&&Number(token.quantity)<1))return fail(409,'The exact encounter Token is unavailable.');
        const availability=require('./token-inventory-runtime').itemAvailability(token,{state,playerId:player.id,series:state.series,gym:Number(state.gym),phase:timing.phaseFor(state),seriesOrder:state.seriesOrder||[]});
        if(!availability.ok)return fail(409,availability.reason);
      }
    if (['purchase-extra','extra-encounter'].includes(command.command) && require('./modifier-action-rules').conservationOrder(state)) {
      return fail(409, 'Conservation Order blocks Extra Encounter purchases and use this Gym.');
    }
    if(command.opportunityId){
      const actions=records(state), queued=actions.find(row=>row.opportunityId===command.opportunityId && row.routePassParentId);
      const parent=queued && actions.find(row=>row.routePassChildId===queued.actionId);
      if(parent && require('./class-collector-wheel').pending(state,parent.actionId))return fail(409,'Finish Collector Wheel first.');
      const rootId=parent?.actionId||actions.find(row=>row.wheel&&row.opportunityId===command.opportunityId)?.wheel.rootId;
      if(rootId){
        // A miss ends the Wheel chain, but its last catch may still have a purchase pending.
        const chain=new Set(actions.filter(row=>(row.actionId||row.operationId)===rootId||row.wheel?.rootId===rootId).map(row=>row.resultId));
        if(state.v2.routeEncounterBySeriesId?.[state.series]?.routes?.some(r=>r.encounterResults?.some(e=>chain.has(e.resultId)&&e.webHarvest?.status==='pending')))return fail(409,'Finish Web Harvest before the next encounter.');
      }
      if(queued && parent?.settlementStatus!=='settled')return fail(409,'Finish the first Route encounter before starting the next.');
    }
    let routes = command.command === "purchase-extra" ? null : ensureRoutes(state);
    if (["repel","duplicate-preference"].includes(command.command) &&
      routes.routes.find(route => route.routeNumber === command.routeNumber)?.pendingEncounterOpportunities.some(op =>
        op.status === "pending" && op.playerId === player.id && op.explorerCandidates?.length)) {
      return fail(409, "Choose your Explorer’s Luck candidate before changing this Route’s encounter pool.");
    }
    if (command.command === 'steel-spark') {
      outcome = require('./class-steel-spark').start(next,player,command.routeNumber,now);
    } else if (buyingInjection) {
      outcome=require('./route-paid-injection').apply(next,player,routes,command,now,exploration,extraTokenAvailability);
      for(const op of next.undoFoundation.decisions.at(-1).attached)
        require('./route-start-undo').extendDeclaration(game,next,op);
    } else if (command.command === "purchase-extra") {
      outcome = require("./route-purchase-command.js").apply(state, player, now);
      require("./undo-commands.js").capture(game, next);
    } else if (command.command === "duplicate-preference") {
      const ownedPokemon = require('./random-acquisition-pool').owned(state,player.id);
      const changed = engine.setRouteDuplicatePreference(routes, { playerId: player.id, routeNumber: command.routeNumber,
        knownResidentIds:require('./class-route-vision').known(state,routes.routes.find(r=>r.routeNumber===command.routeNumber),player.id),
        residentId: command.residentId, enabled: command.enabled, ownedPokemon, updatedAt: now });
      state.v2.routeEncounterBySeriesId[state.series] = changed.state;
      outcome = { routeNumber: command.routeNumber, preference: changed.preference };
    } else if (command.command === "acquire") {
      if(require('./victory-road-migration').operation(next,{actionId:command.actionId})) {
        for(const window of next.postRollWindows||[])if(window.source?.kind==='route'&&window.source.actionId===command.actionId&&window.status==='decision') {
          next.postRollWindows=require('./post-roll-window').accept(next,window.id,player.id).game.postRollWindows;
        }
      }
      const ballGrants=[],bonuses={};
      const fisherman=copy&&require('./class-actor-performances').pendingSource(game,copy,player.id,'fisherman.catch-and-release');
      outcome = require("./route-acquisition-command.js").apply(state, routes, player, command, now, next,ballGrants,undefined,fisherman,bonuses);
      require("./undo-commands.js").capture(game, next);
      const tax=require('./perk-tax-collector').collect(next,ballGrants,now);
      require('./class-copy-customization').capture(next,ballGrants,now);
      if(tax){
        const decision=next.undoFoundation?.decisions.at(-1);
        if(decision?.type!=='undoRouteAcquisition'||decision.id!==state.log[0].id)throw Error('Restore the Route acquisition history before settling Tax Collector.');
        decision.taxCollector=tax;
      }
      const acquired=next.undoFoundation?.decisions.at(-1);
      if(bonuses.offer&&(acquired?.type!=='undoRouteAcquisition'||acquired.id!==state.log[0].id))
        throw Error('Restore the original Route acquisition before its bonus.');
      if(acquired?.type==='undoRouteAcquisition'&&acquired.id===state.log[0].id&&!game.undoFoundation?.decisions.some(d=>d.id===acquired.id)){
        if(!command.legacyPokemonId) acquired.coinCaughtAt=now;
        require('./trainer-coin-progress').captureCustomizationDecision(state,acquired,ballGrants,now);
        require('./acquisition-history').record(game,next,command.legacyPokemonId?'legacy-encounter':'encounter',acquired);
        require('./class-collector-wheel').spin(next,acquired,outcome);
        require('./class-bonus-choice').attach(next,acquired,bonuses.offer,now);
      }
    } else if (command.command === "encounter-ball") {
      outcome = require("./route-ball-command.js").apply(state, routes, player, command, now);
      require("./undo-commands.js").capture(game, next);
      require("./route-start-undo.js").extendDeclaration(game, next, command.opportunityId);
    } else if (command.command === "repel") {
      outcome = require("./route-repel-command.js").apply(state, routes, player, command, now);
      require("./undo-commands.js").capture(game, next);
    } else if (command.command === "explore") {
      const check=exploration(state,player,routes);
      if(!check.ok)return check;
      const {allowance,modifierRules,cost}=check;
      if (command.passId) {
        const perks=require('./perk-runtime');
        if (!cost.actionCost) return fail(409,'Choose an available Route Pass for a paid Route visit.');
        const candidate=perks.selectRoutePass(state,player.id,command.passId);
        const passPayment=require('./payday-costs').commit(next,{payerId:player.id,sourceEffectId:JSON.stringify(['route-pass',player.id,command.requestId]),paymentId:JSON.stringify(['route-pass',userId,command.requestId])},now);
        if(passPayment)visitPayments.push(passPayment);
        passUndo=perks.spendVisitPass(state,player,candidate);
        cost.actionCost=0;
      }
      if (command.useEncounterPro) {
        if (!require('./perk-runtime').encounterProAvailable(state,player.id)) return fail(409,'Encounter Pro is unavailable this Gym.');
        const payment=require('./payday-costs').commit(next,{payerId:player.id,sourceEffectId:JSON.stringify(['encounter-pro',player.id,command.requestId]),paymentId:JSON.stringify(['encounter-pro',userId,command.requestId])},now);
        if(payment)visitPayments.push(payment);
      }
      const phase = resolver.ensureV2ActionPhase(state, state.series);
      const actionId = `v2-route-action-${randomUUID()}`, spendId = `v2-action-spend-${randomUUID()}`;
      const regionalVisitors=modifierAcquisition.regionalVisitors(next,routes.routes.find(row=>row.routeNumber===command.routeNumber)?.routeId);
      const personalResidents=modifierInjection.residents(state,player.id);
      const draftResidents=require('./modifier-type-draft').residents(next,player.id,routes.routes.find(row=>row.routeNumber===command.routeNumber),[...personalResidents,...regionalVisitors]);
      const created = engine.createRouteEncounterOpportunity(routes, { playerId: player.id, routeNumber: command.routeNumber, kind: "normal-route-action",regionalVisitors,injectedResidents:[...personalResidents,...draftResidents],
        source: { kind: "v2-route-action", actionId, spendId, actionType: "route-exploration" } });
      state.v2.routeEncounterBySeriesId[state.series] = routes = created.state;
      const opportunity = created.opportunity;
      const action = { actionId, type: "route-exploration", status: "committed", gym: Number(state.gym), settlementStatus: "pending-encounter", ...cost,
        playerId: player.id, seriesId: state.series, routeId: opportunity.routeId, routeNumber: opportunity.routeNumber, spendId, opportunityId: opportunity.opportunityId,
        resultId: "", acquisitionId: "", pokemonRecordId: "", causalChain: { actionId, spendId, opportunityId: opportunity.opportunityId, resultId: "", acquisitionId: "", pokemonRecordId: "" } };
      phase.actions.push(action);
      timing.recordActionGrant(state,player.id,action,'routes');
      phase.spends.push({ spendId, actionId, playerId: player.id, seriesId: state.series, amount: cost.actionCost, resource: "action", status: "spent", reversible: true,
        source: { kind: "v2-route-action", routeNumber: opportunity.routeNumber, routeId: opportunity.routeId } });
      const ledger = phase.playerActionLedger[player.id] ||= { available: allowance, spentActionIds: [] };
      ledger.available = allowance;
      if(cost.actionCost) ledger.spentActionIds.push(actionId);
      const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const hasToken = names => (player.inventory || []).some(token => [token.canonicalId, token.canonicalDefinitionId, token.tokenDefinitionId, token.name, token.id].some(value => names.includes(key(value))));
      const route = routes.routes.find(row => row.routeId === opportunity.routeId);
      const oldTrail=require('./class-old-trail').grant(next,phase.actions,action,route,now);
      const known = new Set(require('./class-route-vision').known(state,route,player.id));
      if(command.flyMaterialIds||command.dragonType||command.excavate)opportunity.independentPool=true;
      require('./class-sailor-voyage').bindRole(state,opportunity);
      const pause = require('./perk-runtime').beastInADream(state,player.id) || require('./class-sailor-voyage').offer(state,player.id,opportunity) || require('./fisherman-chosen-catch').options(state,route,player).length>0 || hasToken(["beastball", "beastballtoken", "dreamball", "dreamballtoken"])
        || ((hasToken(["masterball", "masterballtoken"]) || require('./class-later-loser').options(next,player.id).length>=2 || require('./class-ruin-shards').masterBallPayment(state,player.id)) && route.residents.some(row => known.has(row.residentId)));
      if(command.dragonType){
        const payment=require('./payday-costs').commit(next,{payerId:player.id,sourceEffectId:actionId,paymentId:'dragon-calling:'+actionId},now);
        if(payment)visitPayments.push(payment);
      }
      if(command.familyVisit)require('./class-family-visit').open(next,player.id,opportunity.opportunityId);
      if(command.excavate){
        excavation=require('./class-ruin-shards').excavate(next,player,action,opportunity,now);
      }else if (!pause && !command.familyVisit && !command.flyMaterialIds && !command.dragonType) draw(state, opportunity.opportunityId, now, next);
      const festival = cost.actionCost > 0 && modifierRules.routeFestival(state, command.routeNumber);
      const vending = require('./temporary-vending-rules.js');
      const bonusKinds=[];
      if (festival || vending.upgradeActive(state, player.id, 'routes')) {
        const cityGrant=vending.cityUpgrade(state,player.id,'routes');
        if(cityGrant)action.cityGrantId=cityGrant.id;
        bonusKinds.push(festival ? 'route-festival-encounter' : 'route-pass-encounter');
      }
      if(command.useEncounterPro)bonusKinds.push('encounter-pro');
      let previous=action;
      for(const kind of bonusKinds) {
        const childId = `v2-${kind}-${randomUUID()}`;
        const bonus = engine.createRouteEncounterOpportunity(state.v2.routeEncounterBySeriesId[state.series], {
          playerId: player.id, routeNumber: command.routeNumber, kind, regionalVisitors,
          injectedResidents:kind==='encounter-pro'?[...personalResidents,...draftResidents]:personalResidents,
          source: { kind, actionId: childId, parentActionId: actionId, ...(kind==='route-festival-encounter' ? { festivalModifierId: festival.id } : {}) }
        });
        state.v2.routeEncounterBySeriesId[state.series] = bonus.state;
        const child={...action,actionId:childId,routePassParentId:actionId,
          status:'committed',settlementStatus:'pending-encounter',opportunityId:bonus.opportunity.opportunityId,resultId:'',
          causalChain:{actionId:childId,spendId,opportunityId:bonus.opportunity.opportunityId,resultId:'',acquisitionId:'',pokemonRecordId:''}};
        delete child.routePassChildId;
        phase.actions.push(child);
        previous.routePassChildId=childId;
        previous=child;
      }
      if(command.useEncounterPro)action.encounterProUsed=true;
      outcome = { actionId, opportunityId: opportunity.opportunityId, resultId: action.resultId, routeNumber: action.routeNumber };
      if(excavation){
        if(excavation.batch)outcome.shardPending=true;
        else outcome.shardColors=excavation.colors;
        const child=phase.actions.find(row=>row.actionId===action.routePassChildId);
        if(child)Object.assign(outcome,{nextActionId:child.actionId,nextOpportunityId:child.opportunityId});
      }
      (state.log ||= []).unshift({ id: randomUUID(), action: "pokemon", category: "pokemon", type: "route-exploration", playerId: player.id, player: player.name,
        item: `Explored Route ${action.routeNumber}${command.passId?' · Route Pass (0 Actions)':cost.actionModifierId?' · Route Rush (0 Actions)':''}${excavation?.batch?' · Excavation · Shards pending':excavation?' · Excavation: '+excavation.colors.map(c=>c+' Shard').join(', '):''}${command.familyVisit?' · Family Visit':''}${command.useEncounterPro?' · Encounter Pro':''}`, series: state.series, gym: state.gym, phase: "action", timestamp: now, undoable: false });
      if(oldTrail){
        action.oldTrail=oldTrail;
        state.log[0].item+=' · Old Trail · '+oldTrail.residentIds.length+' public discoveries · Extra Encounter Token';
      }
    } else if (command.command === "extra-encounter") {
      if (require('./temporary-vending-rules.js').locationBlocked(state, player.id, 'routes')) return fail(409, 'Routes are unavailable this Gym after Malfunctioning Upgrade.');
      if (command.routeNumber > Number(state.gym)) return fail(409, "Extra Encounter cannot target a Route above current progression.");
      const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const matches = (token, names) => [token.canonicalId, token.canonicalDefinitionId, token.tokenDefinitionId, token.name, token.id].some(value => names.includes(key(value)));
      const token = (player.inventory || []).find(row => row.id === command.tokenId);
      const availability = extraTokenAvailability(state,player,token);
      if (!availability.ok) return fail(409, availability.reason);
      const ownedPokemon = require('./random-acquisition-pool').owned(state,player.id);
      const eligible = engine.getEligibleRouteResidents(routes, { routeNumber: command.routeNumber, playerId: player.id, ownedPokemon });
      const regionalVisitors=modifierAcquisition.regionalVisitors(next,routes.routes.find(row=>row.routeNumber===command.routeNumber)?.routeId);
      if (!eligible.some(row => Number(row.encounterWeight ?? 1) > 0) && !modifierInjection.residents(state,player.id).length && !regionalVisitors.length) return fail(409, "No eligible residents remain on this Route.");
      const operationId = `v2-extra-encounter-${randomUUID()}`;
      const created = engine.createRouteEncounterOpportunity(routes, { playerId: player.id, routeNumber: command.routeNumber, kind: "extra-encounter-token", currentProgressionRoute: Number(state.gym),regionalVisitors,injectedResidents:modifierInjection.residents(state,player.id),
        source: { kind: "extra-encounter-token", operationId, tokenInventoryId: token.id } });
      state.v2.routeEncounterBySeriesId[state.series] = created.state;
      const opportunity = created.opportunity;
      require('./class-sailor-voyage').bindRole(state,opportunity);
      const operation = { operationId, actionId: operationId, type: "extra-encounter-token", status: "committed", settlementStatus: "pending-encounter",
        gym: Number(state.gym), playerId: player.id, seriesId: state.series, routeId: opportunity.routeId, routeNumber: opportunity.routeNumber,
        opportunityId: opportunity.opportunityId, resultId: "", acquisitionId: "", pokemonRecordId: "", tokenInventoryId: token.id, consumedToken: structuredClone(token),
        causalChain: { operationId, tokenInventoryId: token.id, opportunityId: opportunity.opportunityId, resultId: "", acquisitionId: "", pokemonRecordId: "" } };
      state.v2.routeEffectOperationsBySeriesId ||= {};
      (state.v2.routeEffectOperationsBySeriesId[state.series] ||= []).push(operation);
      const decisionId = randomUUID();
      if (!require('./modifier-token-holiday').retainDirect(state,player.id,token.id,'extra-encounter-token',decisionId)) {
        player.inventory = player.inventory.filter(row => row.id !== token.id);
      }
      const selectedRoute=routes.routes.find(row=>row.routeId===opportunity.routeId);
      const fusionAvailable=(require('./class-ruin-shards').masterBallPayment(state,player.id)||require('./class-later-loser').options(next,player.id).length>=2)
        &&require('./class-route-vision').known(state,selectedRoute,player.id).length;
      if (!require("./class-sailor-voyage").offer(state,player.id,opportunity)&&!fusionAvailable&&!require("./perk-runtime").beastInADream(state,player.id)&&!player.inventory.some(row => matches(row, ["beastball", "beastballtoken", "dreamball", "dreamballtoken"]))) draw(state, opportunity.opportunityId, now, next);
      outcome = { actionId: operationId, opportunityId: opportunity.opportunityId, resultId: operation.resultId, routeNumber: operation.routeNumber };
      (state.log ||= []).unshift({ id: decisionId, action: "pokemon", category: "pokemon", type: "extra-encounter", playerId: player.id, player: player.name,
        item: `Used Extra Encounter on Route ${operation.routeNumber}`, series: state.series, gym: state.gym, phase: "action", timestamp: now, undoable: false });
    } else {
      const route = routes.routes.find(row => row.pendingEncounterOpportunities.some(op => op.opportunityId === command.opportunityId));
      const opportunity = route?.pendingEncounterOpportunities.find(op => op.opportunityId === command.opportunityId);
      const record = records(state).find(row => row.opportunityId === command.opportunityId && row.type !== "temporary-injection");
      if (!opportunity || opportunity.playerId !== player.id || !record || record.playerId !== player.id
        || (record.gym != null && Number(record.gym) !== Number(state.gym))) return fail(409, "Choose your current Route opportunity.");
      if (opportunity.status !== "pending") return fail(409, "This Route opportunity has already been drawn.");
      const visit=require('./class-family-visit').current(next,player.id);
      if(visit?.opportunityId===opportunity.opportunityId&&!visit.pokemonId)return fail(409,'Choose your Family Visit Pokémon before drawing the encounter.');
      const choosing = command.command === 'choose-explorer';
      if(opportunity.luckyBreak?.pending)return fail(409,'Finish Lucky Break first.');
      const revealed=opportunity.familyReunionChoices||opportunity.explorerCandidates;
      if (choosing && !revealed?.some(row => row.residentId === command.residentId)) return fail(409, "Choose one of the revealed Explorer’s Luck candidates.");
      if (!choosing && revealed?.length) return fail(409, "Choose your Explorer’s Luck candidate first.");
      if(route.routeNumber===routes.encounterContext?.closedRoute)return fail(409,"Trail Closure closes this Route for the Gym.");
      if(['draw','master-ball'].includes(command.command))require('./class-sailor-voyage').prepare(next,opportunity,command,record);
      if (command.command === "master-ball") {
        if (opportunity.encounterBalls?.length) return fail(409, "Beast Ball and Dream Ball require a random recipient; Master Ball cannot select this encounter.");
        const token = (player.inventory || []).find(row => row.id === command.tokenId);
        const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const fusionSource=fusion&&copy&&require('./class-actor-performances').pendingSource(game,copy,player.id,'ruin-maniac.shard-fusion');
        const shards=fusion&&require('./class-ruin-shards').masterBallPayment(state,player.id,fusionSource);
        if(fusion&&!shards)return fail(409,'Shard Fusion requires two Red and two Green Shards.');
        if (!later&&!fusion&&(!token || ![token.canonicalId, token.canonicalDefinitionId, token.tokenDefinitionId, token.name, token.id].some(value => ["masterball", "masterballtoken"].includes(key(value))))) return fail(409, "The exact Master Ball Token is unavailable.");
        const selected = engine.createMasterBallRouteResult(routes, { routeId: route.routeId, opportunityId: opportunity.opportunityId, playerId: player.id,
          knownResidentIds:require('./class-route-vision').known(state,route,player.id),
          residentId: command.residentId, source: later?{kind:"later-loser"}:fusion?{kind:"shard-fusion"}:{ kind: "master-ball-token", tokenInventoryId: token.id } });
        if(later){
          const pending=require('./class-later-loser').offer(game,userId,later,requestFingerprint,now,flyMaterialIndex);
          if(pending)return pending;
        }
        state.v2.routeEncounterBySeriesId[state.series] = selected.state;
        const decisionId = randomUUID();
        if(fusion)player.inventory=player.inventory.filter(i=>!shards.includes(i));
        else if (!later&&!require('./modifier-token-holiday').retainDirect(state,player.id,token.id,'master-ball-token',decisionId)) {
          player.inventory = player.inventory.filter(row => row.id !== token.id);
        }
        for (const source of records(state).filter(row => row.opportunityId === opportunity.opportunityId && row.type !== "temporary-injection")) {
          Object.assign(source, { resultId: selected.result.resultId, status: "encounter-rolled", settlementStatus: "pending-acquisition" });
          (source.causalChain ||= {}).resultId = selected.result.resultId;
        }
        const operationId = `v2-master-ball-${randomUUID()}`, resultId = selected.result.resultId;
        state.v2.routeEffectOperationsBySeriesId ||= {};
        (state.v2.routeEffectOperationsBySeriesId[state.series] ||= []).push({ operationId, actionId: operationId, type: "master-ball-token", status: "encounter-rolled",
          settlementStatus: "pending-acquisition", playerId: player.id, gym: Number(state.gym), seriesId: state.series, routeId: route.routeId, routeNumber: route.routeNumber,
          opportunityId: opportunity.opportunityId, resultId, acquisitionId: "", pokemonRecordId: "",
          ...(later?{laterLoser:true}:fusion?{shardFusionIds:shards.map(i=>i.id)}:{tokenInventoryId:token.id,consumedToken:structuredClone(token)}),
          causalChain: { operationId, ...(later||fusion?{}:{tokenInventoryId:token.id}), opportunityId: opportunity.opportunityId, resultId, acquisitionId: "", pokemonRecordId: "" } });
        outcome = { actionId: operationId, opportunityId: opportunity.opportunityId, resultId, routeNumber: route.routeNumber };
        (state.log ||= []).unshift({ id: decisionId, action: "pokemon", category: "pokemon", type: "master-ball", playerId: player.id, player: player.name,
          item: `Used ${later?"Later, Loser · 1 Infamy and two releases · ":fusion?"Shard Fusion · ":""}Master Ball on Route ${route.routeNumber}`, series: state.series, gym: state.gym, phase: "action", timestamp: now, undoable: false });
      } else {
        if(chosenDraw)require('./fisherman-chosen-catch').declare(state,route,opportunity,player,command.chosenCatchId);
        const result = draw(state, opportunity.opportunityId, now, next, choosing ? command.residentId : undefined);
        const undo = require("./route-start-undo.js");
        const separateBallDraw=result && !choosing && opportunity.encounterBalls?.length && nextStartDecision(next,opportunity.opportunityId) &&
          (opportunity.encounterBalls.some(d=>d.perkId==='beast-in-a-dream')||require('./perk-runtime').has(state,player.id,'family-reunion'));
        if(separateBallDraw || choosing&&(opportunity.luckyBreak||opportunity.encounterExpert||opportunity.familyReunionChoices)){
          const id=randomUUID();
          (state.log||=[]).unshift({id,playerId:player.id,action:'pokemon',category:'pokemon',type:separateBallDraw?'route-ball-draw':'expert-selection',
            item:separateBallDraw?'Revealed the encounter after the Ball declaration.':opportunity.familyReunionChoices?'Family Reunion · Chose a Déjà Vu replacement.':opportunity.luckyBreak?'Lucky Break · Chose an Explorer’s Luck candidate.':'Encounter Expert · Chose an Explorer’s Luck replacement.',timestamp:now,series:state.series,gym:state.gym,phase:'action',undoable:true,
            undoData:{actionType:'undoRouteStart',playerId:player.id,opportunityId:opportunity.opportunityId,selectionKind:separateBallDraw?'ball-draw':'expert-choice'}});
          require('./undo-commands').capture(game,next);
          if(next.undoFoundation?.decisions.at(-1)?.id!==id)throw Error('Restore the encounter history before choosing.');
        }else if (result) undo.extendDraw(game, next, opportunity.opportunityId);
        else undo.extendDeclaration(game, next, opportunity.opportunityId);
        outcome = { actionId: record.actionId || record.operationId, opportunityId: opportunity.opportunityId, resultId: result?.resultId || '', routeNumber: route.routeNumber };
        if((record.wheel || record.routePassParentId || record.type==='migration-encounter') && !nextStartDecision(next,opportunity.opportunityId)) {
          const empty = ['festival-empty','collector-empty','family-reunion-empty'].includes(result?.revisions[0]?.reason);
          const sourceName = opportunity.kind==='family-reunion' ? 'Family Reunion' : record.wheel ? 'Collector Wheel' : record.type==='migration-encounter' ? 'Migration' : opportunity.kind==='encounter-pro' ? 'Encounter Pro' : opportunity.source?.festivalModifierId ? 'Route Festival' : 'Route Pass';
          (state.log ||= []).unshift({id:randomUUID(),action:'pokemon',category:'pokemon',type:opportunity.kind,playerId:player.id,player:player.name,
            item:empty ? `No eligible ${sourceName} encounter remained on Route ${route.routeNumber}` : `Revealed ${sourceName} encounter on Route ${route.routeNumber}`,series:state.series,gym:state.gym,phase:'action',timestamp:now,undoable:true,
            undoData:{actionType:'undoRouteStart',playerId:player.id,opportunityId:opportunity.opportunityId,selectionKind:result?'random-start':'family-offer'}});
          require('./undo-commands.js').capture(game,next);
        }
      }
    }
    if (["steel-spark", "explore", "extra-encounter", "master-ball"].includes(command.command)) {
      const entry = state.log[0];
      entry.undoable = true;
      entry.undoData = { actionType: "undoRouteStart", playerId: player.id, opportunityId: outcome.opportunityId,
        ...(excavation?{selectionKind:"excavation",excavationColors:excavation.colors}:command.command === "master-ball" ? { selectionKind: "master-ball" } : outcome.resultId ? { selectionKind: "random-start" } : {}) };
      require("./undo-commands.js").capture(game, next);
    }
    const startDecision = nextStartDecision(next, outcome.opportunityId);
    if(later){
      // The visit and Master Ball selection share an opportunity but have distinct inverses.
      const selection=next.undoFoundation.decisions.find(d=>d.id===state.log[0].id&&d.selectionKind==='master-ball');
      require('./class-later-loser').charge(next,later,selection,now);
    }
    if(command.dragonType){
      dragon.start(next,command,outcome,startDecision,now,copy);
      if(!copy)require('./class-actor-roles').commit(game,next,player.id,'dragon-tamer.dragon-calling',startDecision);
    }
    if(command.flyMaterialIds){
      const pending=fly.offerShelter(game,userId,command,requestFingerprint,now,flyMaterialIndex,copy);
      if(pending){
        if(!copy)fly.commit(game,pending.game,player.id,pending.game.undoFoundation.decisions.at(-1));
        return pending;
      }
      fly.start(next,command,outcome,startDecision,now,copy);
      if(!copy)fly.commit(game,next,player.id,startDecision);
    }
    if(excavation&&!startDecision)throw Error('Restore the reversible Route before excavating.');
    if(excavation?.batch){
      // Keep the colors on the private Route decision only.
      delete state.log[0].undoData.excavationColors;
      require('./perk-lucky-shards').open(next,startDecision,[excavation.batch],now);
    }
    if(excavation||fusion&&!copy)require('./class-actor-roles').commit(game,next,player.id,
      excavation?'ruin-maniac.excavation':'ruin-maniac.shard-fusion',startDecision);
    if(command.familyVisit){
      if(!startDecision)throw Error('Family Visit requires a reversible Route Action.');
      startDecision.familyVisitKey=require('./class-family-visit').key(state,player.id);
    }
    if (passUndo) {
      if (!startDecision) throw Error('The Route Pass visit could not record its undo.');
      startDecision.routePassUndo=passUndo;
    }
    if(visitPayments.length){
      if(!startDecision)throw Error('The Route visit could not record its payment.');
      startDecision.visitPaymentIds=visitPayments.map(row=>row.id);
      for(const resource of startDecision.before.infestation?.resources||[]) {
        const paid=visitPayments.at(-1).after.find(row=>row.playerId===resource.id);
        if(paid)resource.balance=paid.balance;
      }
    }
    if(command.command==='explore' && startDecision){
      const visit=state.v2.actionPhaseBySeriesId[state.series].actions.find(a=>a.opportunityId===outcome.opportunityId);
      if(visit)require('./perk-franchise-owner').settle(state,startDecision,visit,now);
    }
    if (startDecision) {
      const replayEntry = Object.entries(next.routeDrawReplay || {}).find(([, row]) => row.opportunityId === outcome.opportunityId);
      if (replayEntry) startDecision.replayKey = replayEntry[0];
    }
  } catch (error) { return {...fail(409, error.message), ...(error.ballRecovery ? {ballRecovery:error.ballRecovery} : {})}; }
  (next.routeActionReceipts ||= []).push({ id: command.requestId, userId, fingerprint:requestFingerprint, outcome });
  next.version++; next.updatedAt = now;

    return { ok: true, game: next, outcome };
}

function snapshotConflict(game, incoming) {
  if (!authority.linked(game) || !game.state) return "";
  const oldTrailTokens=s=>(s.players||[]).flatMap(p=>(p.inventory||[]).filter(i=>
    i.sourceType==='class-old-trail'||String(i.id).startsWith('class-old-trail:')).map(i=>[p.id,i]));
  if(!equal(oldTrailTokens(game.state),oldTrailTokens(incoming)))return 'Old Trail Tokens require server commands.';
  if ((incoming.series!==game.state.series || incoming.gym!==game.state.gym || timing.phaseFor(incoming)!==timing.phaseFor(game.state)) &&
      game.state.players.some(player=>require('./class-steel-spark').view(game,player.id,true)))return 'Finish Steel Spark before advancing the phase.';
  for(const [series,routes] of Object.entries(game.state.v2?.routeEncounterBySeriesId||{}))for(const route of routes.routes||[]){
    const proposed=incoming.v2?.routeEncounterBySeriesId?.[series]?.routes?.find(r=>r.routeId===route.routeId);
    const view=r=>(r?.pendingEncounterOpportunities||[]).filter(o=>o.chosenCatch).map(o=>[o.opportunityId,o.chosenCatch]);
    if(!equal(view(route),view(proposed)))return 'Chosen Catch declarations require server commands.';
    const voyages=r=>[(r?.pendingEncounterOpportunities||[]).filter(o=>o.voyageRole||o.voyage||o.independentPool)
      .map(o=>[o.opportunityId,o.playerId,o.kind,o.independentPool,o.voyageRole,o.voyage]),
      (r?.finalizedAcquisitions||[]).filter(a=>a.voyage).map(a=>[a.acquisitionId,a.voyage])];
    if(!equal(voyages(route),voyages(proposed)))return 'Life on the Seas requires server commands.';
  }
  if((incoming.series!==game.state.series||incoming.gym!==game.state.gym||timing.phaseFor(incoming)!==timing.phaseFor(game.state))&&
    game.state.v2?.routeEffectOperationsBySeriesId?.[game.state.series]?.some(o=>o.wheel&&o.gym===Number(game.state.gym)&&o.settlementStatus!=='settled'))
    return 'Finish Collector Wheel before advancing the phase.';
  if((incoming.series!==game.state.series || Number(incoming.gym)!==Number(game.state.gym) || timing.phaseFor(incoming)!==timing.phaseFor(game.state)) &&
      game.state.v2?.actionPhaseBySeriesId?.[game.state.series]?.actions?.some(a=>a.settlementStatus!=='settled' && a.familyReunion===true))
    return 'Finish the Family Reunion replacement before advancing the phase.';
  const dragonConflict=require('./class-dragon-calling').snapshotConflict(game,incoming);
  if(dragonConflict)return dragonConflict;
  const harvestLedger=s=>(s.moneyLedger||[]).filter(e=>e.sourceType==='web-harvest');
  if(!equal(harvestLedger(game.state),harvestLedger(incoming)))return 'Web Harvest payments require server commands.';
  const injections=s=>(s.moneyLedger||[]).filter(row=>row.sourceType==='route-paid-injection');
  if(!equal(injections(game.state),injections(incoming)))return 'Type Injection payments require server commands.';
  const purchases = state => (state.moneyLedger || []).filter(row => row.sourceType === "v2-extra-encounter-purchase");
  if (!equal(purchases(game.state), purchases(incoming))) return "Extra Encounter purchases must use the server command or host undo.";
  for (const player of incoming.players || []) {
    for (const token of player.inventory || []) {
      if (token.v2RouteMetadata?.kind !== "extra-encounter") continue;
      const prior = (game.state.players || []).flatMap(row => row.inventory || []).find(row => row.id === token.id);
      if (!prior || !equal(prior.v2RouteMetadata, token.v2RouteMetadata) || prior.purchaseId !== token.purchaseId) return "Extra Encounter purchase provenance is server-owned.";
    }
  }
  const oldPokemon = game.state.pokemonRecords || [];
  if (oldPokemon.some(pokemon => pokemon.routeEncounterMetadata
    && !(incoming.pokemonRecords || []).some(row => row.id === pokemon.id))) {
    return "Route acquisition records cannot be deleted by a browser save. Use an authorized roster action or host undo.";
  }
  for (const pokemon of incoming.pokemonRecords || []) {
    const previous = oldPokemon.find(row => row.id === pokemon.id);
    if ((pokemon.routeEncounterMetadata || previous?.routeEncounterMetadata) && (!previous
      || !equal(previous.routeEncounterMetadata, pokemon.routeEncounterMetadata) || !equal(previous.acquisitionMetadata, pokemon.acquisitionMetadata))) return "Route acquisition records must use the server command or host undo.";
  }
  const oldEffects = game.state.v2?.routeEffectOperationsBySeriesId || {}, newEffects = incoming.v2?.routeEffectOperationsBySeriesId || {};
  for (const series of new Set([...Object.keys(oldEffects), ...Object.keys(newEffects)])) {
    const scopedEffects = rows => (rows || []).filter(row => ["temporary-injection", "reveal-to-player", "reveal-to-table"].includes(row.type));
    if (!equal(scopedEffects(oldEffects[series]), scopedEffects(newEffects[series]))) return "Route knowledge and temporary effects require an authoritative effect grant.";
    if (!equal((oldEffects[series] || []).filter(row => row.type === "repel-token"), (newEffects[series] || []).filter(row => row.type === "repel-token"))) return "Repel must use the server command or host undo.";
    const previous = (oldEffects[series] || []).filter(row => ["extra-encounter-token", "master-ball-token", "migration-encounter", "steel-spark", "collector-wheel"].includes(row.type));
    const proposed = (newEffects[series] || []).filter(row => ["extra-encounter-token", "master-ball-token", "migration-encounter", "steel-spark", "collector-wheel"].includes(row.type));
    const fields = ["operationId", "actionId", "type", "migrationRollId", "wheel", "sparkId", "playerId", "seriesId", "gym", "routeId", "routeNumber", "opportunityId", "tokenInventoryId", "consumedToken", "shardFusionIds", "status", "settlementStatus", "acquisitionId", "pokemonRecordId"];
    if (previous.length !== proposed.length || previous.some(row => {
      const candidate = proposed.find(entry => entry.operationId === row.operationId);
      return !candidate || fields.some(key => !equal(row[key], candidate[key]));
    })) return "Extra Encounter and Master Ball must use the server command.";
    for (const operation of previous) {
      const candidateOperation = proposed.find(row => row.operationId === operation.operationId);
      if (operation.resultId !== candidateOperation.resultId) return "Encounter selection must use the server command.";
      const find = state => state.v2?.routeEncounterBySeriesId?.[series]?.routes?.find(row => row.routeId === operation.routeId)?.pendingEncounterOpportunities?.find(row => row.opportunityId === operation.opportunityId);
      const old = find(game.state), candidate = find(incoming);
      if (!old || !candidate || ["opportunityId", "playerId", "routeId", "routeNumber", "kind", "source"].some(key => !equal(old[key], candidate[key]))
        || ["status", "consumedByResultId"].some(key => !equal(old[key], candidate[key]))) return "Encounter selection must use the server command.";
    }
  }
  for (const [series, routes] of Object.entries(game.state.v2?.routeEncounterBySeriesId || {})) {
    const proposed = incoming.v2?.routeEncounterBySeriesId?.[series];
    if (!proposed || (routes.routes || []).length !== (proposed.routes || []).length) return "Saved Route populations cannot be replaced by a browser save.";
    if (!equal(routes.duplicatePreferencesByPlayerId || {}, proposed.duplicatePreferencesByPlayerId || {})) return "Route duplicate preferences must use the server command.";
    if (["opportunity", "result"].some(key => !Number.isSafeInteger(Number(proposed.counters?.[key] || 0))
      || Number(proposed.counters?.[key] || 0) < Number(routes.counters?.[key] || 0))) return "Route encounter counters cannot be rewound.";
    for (const route of routes.routes || []) {
      const candidate = proposed.routes.find(row => row.routeId === route.routeId);
      const explorerChoices = entry => (entry?.pendingEncounterOpportunities || []).filter(op => op.explorerCandidates)
        .map(op => [op.opportunityId, op.explorerCandidates,op.explorerModifierId,op.encounterExpert]);
      if (!equal(explorerChoices(route), explorerChoices(candidate))) return "Explorer’s Luck candidates are server-owned.";
      if (!equal(route.publicDiscoveryResidentIds || [], candidate?.publicDiscoveryResidentIds || [])
        || !equal(route.privateKnowledgeByPlayerId || {}, candidate?.privateKnowledgeByPlayerId || {})) return "Route knowledge must be granted by the server.";
      const temporary = entry => (entry?.pendingEncounterOpportunities || []).filter(op => op.temporaryResidents?.length)
        .map(op => ({ opportunityId: op.opportunityId, residents: op.temporaryResidents }));
      if (!equal(temporary(route), temporary(candidate))) return "Temporary Route residents require an authoritative effect grant.";
      if (!equal(route.finalizedAcquisitions || [], candidate?.finalizedAcquisitions || [])) return "Route acquisitions must use the server command or host undo.";
      for (const opportunity of candidate?.pendingEncounterOpportunities || []) {
        const prior = (route.pendingEncounterOpportunities || []).find(row => row.opportunityId === opportunity.opportunityId);
        if(!equal(prior?.luckyBreak,opportunity.luckyBreak))return 'Lucky Break choices are server-owned.';
        if (!equal(prior?.encounterBalls || [], opportunity.encounterBalls || [])) return "Encounter Ball choices must use the server command or host undo.";
      }
      if(route.pendingEncounterOpportunities?.some(prior=>prior.luckyBreak&&!candidate?.pendingEncounterOpportunities?.some(row=>row.opportunityId===prior.opportunityId)))return 'Lucky Break uses cannot be removed by a browser save.';
      if ((route.pendingEncounterOpportunities || []).some(prior => prior.encounterBalls?.length && !candidate?.pendingEncounterOpportunities?.some(row => row.opportunityId === prior.opportunityId))) return "Committed encounter Balls cannot be removed by a browser save.";
      if (!candidate || !equal(route.suppressions || [], candidate.suppressions || []) || !equal(route.undoRepelReplay, candidate.undoRepelReplay)) return "Repel suppressions and saved selections are server-owned.";
      const residents = entry => (entry.residents || []).map(row => {
        const premium = row.slotKind === "premium" || row.premium === true || (entry.premiumResidentIds || []).includes(row.residentId);
        return { ...row, slotKind: premium ? "premium" : "normal", premium, encounterWeight: Number(row.encounterWeight || (premium ? engine.DEFAULT_ROUTE_PREMIUM_ENCOUNTER_WEIGHT : 1)) };
      });
      if (!candidate || route.routeNumber !== candidate.routeNumber || !equal(residents(route), residents(candidate))
        || !equal(route.routeQuality, candidate.routeQuality) || !equal(route.generation, candidate.generation)) return "Saved Route populations cannot be replaced by a browser save.";
    }
  }
  const before = game.state.v2?.actionPhaseBySeriesId || {}, after = incoming.v2?.actionPhaseBySeriesId || {};
  const immutable = ["actionId", "type", "playerId", "seriesId", "gym", "routeId", "routeNumber", "spendId", "opportunityId", "resultId", "status", "settlementStatus", "acquisitionId", "pokemonRecordId", "routePassParentId", "routePassChildId", "familyReunion", "encounterProUsed", "cityGrantId", "actionCost", "actionModifierId", "tunnelVisionGrant", "tunnelVisionSpend", "coldFront"];
  for (const series of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const oldActions = before[series]?.actions || [], newActions = after[series]?.actions || [];
    if (oldActions.length !== newActions.length || oldActions.some(action => {
      const candidate = newActions.find(row => row.actionId === action.actionId);
      return !candidate || immutable.some(key => !equal(action[key], candidate[key]));
    }) || !equal(before[series]?.spends || [], after[series]?.spends || [])) return "Route Action spends must use the server command.";
    for (const action of oldActions) {
      const oldRoute = game.state.v2?.routeEncounterBySeriesId?.[series]?.routes?.find(row => row.routeId === action.routeId);
      const newRoute = incoming.v2?.routeEncounterBySeriesId?.[series]?.routes?.find(row => row.routeId === action.routeId);
      const oldOpportunity = oldRoute?.pendingEncounterOpportunities?.find(row => row.opportunityId === action.opportunityId);
      const newOpportunity = newRoute?.pendingEncounterOpportunities?.find(row => row.opportunityId === action.opportunityId);
      if (!oldOpportunity || !newOpportunity || ["opportunityId", "playerId", "routeId", "routeNumber", "kind", "source"].some(key => !equal(oldOpportunity[key], newOpportunity[key]))) return "Route opportunities must use the server command.";
      if (!equal(oldOpportunity.familyReunionChoices,newOpportunity.familyReunionChoices)) return 'Family Reunion choices are server-owned.';
      if (oldOpportunity.status !== newOpportunity.status || oldOpportunity.consumedByResultId !== newOpportunity.consumedByResultId) return "Route draws must use the server command.";
    }
  }
  return "";
}
// New Series populations are generated by the server; saved Series are never rerolled.
function initializeSnapshot(game, incoming) {
  if (!authority.linked(game) || !incoming?.series) return false;
  const existing = game.state?.v2?.routeEncounterBySeriesId || {};
  const supplied = incoming.v2?.routeEncounterBySeriesId || {};
  for (const series of Object.keys(supplied)) {
    if (!existing[series] && series !== incoming.series) throw new Error("Only the current Series can initialize Routes.");
  }
  if (existing[incoming.series]) return false;
  const proposed = supplied[incoming.series];
  if ((proposed?.routes || []).some(route => (route.pendingEncounterOpportunities || []).length || (route.encounterResults || []).length || (route.finalizedAcquisitions || []).length)
    || incoming.v2?.actionPhaseBySeriesId?.[incoming.series]?.actions?.length
    || incoming.v2?.routeEffectOperationsBySeriesId?.[incoming.series]?.length) throw new Error("Initialize Routes before submitting encounter activity.");
  incoming.v2 ||= {};
  incoming.v2.routeEncounterBySeriesId ||= {};
  delete incoming.v2.routeEncounterBySeriesId[incoming.series];
  ensureRoutes(incoming);
  return true;
}
function initializeMissing(game, now) {
  if (!authority.linked(game) || !game.state?.series || game.state.v2?.routeEncounterBySeriesId?.[game.state.series]) return false;
  ensureRoutes(game.state);
  game.version = Number(game.version || 0) + 1;
  game.updatedAt = now;
  return true;
}
module.exports = { execute: (...args) => require('./payday-costs.js').direct('routeAction', execute, ...args), snapshotConflict, initializeSnapshot, initializeMissing, ensureRoutes };
module.exports.copyRoutes=copyRoutes;
module.exports.executeCopy=(game,userId,c,now,copy)=>resumeRoute(game,userId,c,now,0,copy);
module.exports.resumeFly=resumeRoute;
function resumeRoute(game,userId,c,now,index,copy){
  // Provenance is supplied only by the performance resolver or a stored Shelter decision.
  return require('./payday-costs').direct('routeAction',(g,u,command,time)=>execute(g,u,command,time,index,copy),game,userId,c,now);
}
