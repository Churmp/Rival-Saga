"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const authority = require("./room-authority.js");
const engine = require("./versions/next-action-phase/implementation/route-encounter-engine.js");
const fail = (status, error) => ({ ok: false, status, error });

function execute(game, userId, command, now, copySource) {
  if (!userId) return fail(401, "Sign in to reroll an encounter.");
  if (!authority.gameplayTrainerIds(game, userId).includes(command.playerId)) return fail(403, "Only the Trainer's account can reroll this encounter.");
  const allowed = new Set(["command", "playerId", "actionId", "tokenId", "requestId", "expectedVersion", "clientId"]);
  const choosing=command.command==='deja-vu-choose';
  const lucky=['lucky-break','lucky-break-choose'].includes(command.command);
  if(lucky&&command.tokenId) return fail(400,'Lucky Break does not spend a Token.');
  const collector=command.command==='type-collector';
  const expert=command.command==='encounter-expert';
  const classRoll=expert||collector;
  if(classRoll&&(typeof command.expertKey!=='string'||command.expertKey.length!==64||command.tokenId))return fail(400,'Choose a current Class reroll.');
  if(classRoll)allowed.add('expertKey');
  if(choosing||lucky)allowed.add('residentId');
  if (Object.keys(command).some(key => !allowed.has(key)) || !["lucky-break","lucky-break-choose","duplicate-reroll", "deja-vu-choose", "token-reroll", "fisherman-reroll", "encounter-expert", "type-collector"].includes(command.command)
    || ![command.playerId, command.actionId, command.requestId].every(value => typeof value === "string" && value.length > 0 && value.length <= 160)
    || ((choosing||lucky) && (typeof command.residentId!=='string'||!command.residentId||command.residentId.length>180))
    || (command.command === "token-reroll" && typeof command.tokenId !== "string")) return fail(400, "Invalid Route reroll command.");
  const fingerprint = JSON.stringify([command.command, command.playerId, command.actionId, command.tokenId || "", ...(choosing||lucky?[command.residentId]:[]),...(classRoll?[command.expertKey]:[])]);
  const receipt = game.routeRollReceipts?.find(row => row.id === command.requestId && row.userId === userId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail(409, "Request ID already used.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before rerolling.");
  const duplicateReroll=choosing || command.command==='duplicate-reroll';
  const state = game.state, series = state.series;
  if (command.command === "token-reroll" && require("./token-control-effects.js").tokenActivationBlocked(state, command.playerId)) return fail(409, "Embargo prevents all Token use until Gym End.");
  if ((state.phaseState?.[`${series}:G${Number(state.gym)}`]?.currentPhase || state.currentPhase) !== "action" && !require('./victory-road-migration').allows(game,command)) return fail(409, "Routes are only available during the Action Phase or an authorized Migration encounter.");
  const record = [...(state.v2?.actionPhaseBySeriesId?.[series]?.actions || []), ...(state.v2?.routeEffectOperationsBySeriesId?.[series] || [])]
    .find(row => (row.actionId || row.operationId) === command.actionId);
  if (!record || record.playerId !== command.playerId || (record.gym != null && Number(record.gym) !== Number(state.gym))) return fail(409, "This Route encounter does not belong to this Trainer and Gym.");
  let offer,collectorUse;
  if(collector){
    try{collectorUse=require('./class-collector').verify(game,command,copySource);}
    catch(error){return fail(409,error.message);}
  }
  if(expert){
    try{
      const ranger=require('./class-encounter-expert');
      offer=ranger.verify(game,record,command,copySource);
      if(offer.kind!=='single')return ranger.replacePair(game,offer,userId,command,fingerprint,now);
    }catch(error){return fail(409,error.message);}
  }
  const routes = state.v2?.routeEncounterBySeriesId?.[series];
  const route = routes?.routes?.find(row => row.encounterResults?.some(result => result.resultId === record.resultId));
  const result = route?.encounterResults.find(row => row.resultId === record.resultId);
  if(lucky&&game.dragonCallingVisits?.[record.opportunityId])
    return fail(409,'Dragon Calling locks every option on reveal. Lucky Break cannot change them.');
  if(lucky&&!record.resultId){
    try{
      const next=require('./route-lucky-break').applyOffer(game,record,command,now);
      (next.routeRollReceipts||=[]).push({id:command.requestId,userId,fingerprint});
      next.version++;next.updatedAt=now;
      return {ok:true,game:next};
    }catch(error){return fail(409,error.message);}
  }
  if (!result || result.playerId !== command.playerId || result.status !== "unresolved") return fail(409, "Choose your unresolved Route encounter.");
  if(result.secondChance)return fail(409,'Finish Second Chance and acquire the chosen encounter.');
  if(result.encounterExpert&&!choosing)return fail(409,'Keep the Encounter Expert replacement.');
  if(result.luckyBreak?.pending&&command.command!=='lucky-break-choose')return fail(409,'Finish Lucky Break first.');
  if(!lucky&&Boolean(result.dejaVu)!==choosing)return fail(409,'Choose one of the pending Déjà Vu replacements.');
  if(result.bugNet?.forced)return fail(409,'The Bug Net replacement must be acquired.');
  if(result.premiumSelection)return fail(409,'Resolve Premium Selection before acquiring this encounter.');
  const player = state.players.find(row => row.id === command.playerId);
  if(command.command==='fisherman-reroll'){
    const revision=result.revisions.find(r=>r.revisionNumber===result.currentRevision);
    if(!(copySource||require('./class-ability-source').forAbility(state,player?.id,'fisherman.catch-and-release'))?.record
      ||!(revision?.types||[]).some(t=>['Water','Ice'].includes(t)))return fail(409,'Catch And Release requires an active Fisherman and a Water- or Ice-type encounter.');
  }
  const token = command.command === "token-reroll" ? command.tokenId===require('./perk-runtime').rerollKey
    ? {id:command.tokenId,tokenDefinitionId:'reroll-token'} : player?.inventory?.find(row => row.id === command.tokenId) : null;
  const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (command.command === "token-reroll" && (!token || ![token.canonicalId, token.canonicalDefinitionId, token.tokenDefinitionId, token.name, token.id].some(value => ["reroll", "rerolltoken"].includes(key(value))))) return fail(409, "The exact Reroll Token is unavailable.");
  if ((state.interactionEvents || []).some(require('./interaction-situation-lifecycle').isBlocking)) return fail(409, "Finish the pending interaction first.");
  if (token) {
    try {
      const next = require('./referee-route-reroll').declare(game, command, token, now);
      (next.routeRollReceipts ||= []).push({ id: command.requestId, userId, fingerprint, activityId: next.state.liveTable.currentPendingEventId });
      next.version++; next.updatedAt = now;
      return { ok: true, game: next };
    } catch (error) { return fail(409, error.message); }
  }
  const source = collector ? {kind:'type-collector',reason:'type-collector'} : expert ? {kind:'encounter-expert',reason:'encounter-expert'} : duplicateReroll ? {kind:'free-duplicate-reroll',reason:'personal-duplicate-reroll'} : { kind: 'fisherman-catch-and-release', reason: 'fisherman-catch-and-release', tokenInventoryId: '' };
  const replay = result.undoRerollReplay?.find(row => row.fromRevision === result.currentRevision);
  const ownedPokemon = require('./random-acquisition-pool').owned(state,command.playerId);
  const next = structuredClone(game), s = next.state;
  let replayKey;
  const remember=lucky||duplicateReroll||classRoll||command.command==='fisherman-reroll';
  if(remember){
    const visits=(state.v2?.actionPhaseBySeriesId?.[series]?.actions||[]).filter(a=>a.type==='route-exploration' && !a.routePassParentId && a.playerId===player.id && Number(a.gym)===Number(state.gym));
    const parent=state.v2?.actionPhaseBySeriesId?.[series]?.actions?.find(a=>a.opportunityId===result.opportunityId);
    const opportunity=route.pendingEncounterOpportunities?.find(o=>o.opportunityId===result.opportunityId);
    const origin=parent?visits.findIndex(a=>a.actionId===(parent.routePassParentId||parent.actionId)):record.wheel?[record.wheel.origin,record.wheel.depth]:record.tokenInventoryId||record.migrationRollId||record.sparkId||result.opportunityId;
    replayKey=JSON.stringify([series,state.gym,player.id,route.routeId,origin,opportunity?.kind,...(opportunity?.kind==='family-reunion'?[opportunity.source.familyReunion.origin,opportunity.source.familyReunion.path]:[]),result.currentRevision,result.revisions.at(-1)?.residentId]);
  }
  let retained=replay?.replacement || (remember && game.routeDuplicateReplay?.[replayKey]);
  const context=require('./route-repel-context')(state,routes);
  if(lucky){
    try{require('./route-lucky-break').apply(game,next,command,now,{route,result,record,context,ownedPokemon,replayKey});}
    catch(error){return fail(409,error.message);}
    (next.routeRollReceipts||=[]).push({id:command.requestId,userId,fingerprint});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }
  if(choosing || (duplicateReroll && require('./perk-runtime').has(state,player.id,'deja-vu'))){
    if(!engine.isPersonalDuplicateEncounterResult(routes,{resultId:result.resultId,ownedPokemon}))return fail(409,'Déjà Vu requires a personal duplicate.');
    const rule=require('./perk-deja-vu'),key=require('./random-acquisition-pool').key;
    const pool=rule.candidates(engine.getEligibleRouteResidents(context,{routeId:route.routeId,opportunityId:result.opportunityId,playerId:player.id,ownedPokemon}),new Set(ownedPokemon.map(key)),key);
    if(!pool.length)return fail(409,'No unowned replacement remains on this Route. You can keep the duplicate.');
    const hazards=require('./infestation-runtime');
    const saved=result.dejaVu || next.dejaVuReplay?.[replayKey];
    const reveal=Array.isArray(saved)?{options:saved}:saved || rule.rollPair(pool,
      residents=>hazards.draw(state,player.id,residents,randomUUID()));
    if(!choosing&&!result.encounterExpert)(next.dejaVuReplay||={})[replayKey]=reveal.hazard?reveal:reveal.options;
    if(reveal.hazard){
      retained={kind:'infestation',hazardId:reveal.hazard.id,theftCategory:reveal.hazard.category};
    }else{
      const options=reveal.options;
      if(!choosing && !options.every(o=>pool.some(r=>r.residentId===o.residentId)))return fail(409,'Restore the saved Déjà Vu replacement pool before continuing.');
      if(!choosing && options.length===2){
        const pending=s.v2.routeEncounterBySeriesId[series].routes.find(r=>r.routeId===route.routeId).encounterResults.find(r=>r.resultId===result.resultId);
        pending.dejaVu={options};
        const id=randomUUID();
        (s.log||=[]).unshift({id,playerId:player.id,action:'pokemon',category:'pokemon',type:'deja-vu-offer',item:'Déjà Vu offered two replacement encounters.',series,gym:s.gym,phase:'action',timestamp:now,undoable:true});
        (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoRouteDejaVu',playerId:player.id,resultId:result.resultId,routeId:route.routeId,series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',options,revision:result.currentRevision,luckyBreak:result.luckyBreak});
        (next.routeRollReceipts||=[]).push({id:command.requestId,userId,fingerprint});
        next.version++;next.updatedAt=now;
        return {ok:true,game:next};
      }
      retained=choosing?options.find(o=>o.residentId===command.residentId):options[0];
      if(!retained || !pool.some(r=>r.residentId===retained.residentId))return fail(409,'Choose an eligible saved Déjà Vu replacement.');
    }
  }
  let rolled;
  try {
    rolled = require('./infestation-route').reroll(s,context, { resultId: result.resultId, ownedPokemon, requireDuplicate: duplicateReroll,
      source, reason: source.reason, seed: randomUUID(), ...(retained ? (retained.kind === "infestation" ? {hazardReplay:retained} : { residentId: retained.residentId }) : {}) }, now,command.command==='fisherman-reroll'?copySource:undefined);
  } catch (error) { return fail(409, error.message); }
  if(choosing)delete rolled.result.dejaVu;
  if(expert)rolled.result.encounterExpert=offer.stamp;
  if(collector)rolled.result.typeCollector=collectorUse;
  if(rolled.result.status==='lost')require('./perk-route-cartographer').reveal(next,s,rolled.state.routes.find(r=>r.routeId===route.routeId),rolled.result);
  s.v2.routeEncounterBySeriesId[series] = rolled.state;
  if(remember)(next.routeDuplicateReplay||={})[replayKey]=structuredClone(rolled.result.revisions.at(-1));
  if (replay) rolled.result.undoRerollReplay = rolled.result.undoRerollReplay.filter(row => row.fromRevision !== result.currentRevision);
  const window = next.postRollWindows?.find(w => w.source.kind === 'route' && w.source.actionId === command.actionId);
  if (window) { window.revision = rolled.result.currentRevision; if(rolled.result.status === "lost")window.status="lost"; }
  rolled.result.lastRerollSource = { kind: source.kind, ...(choosing?{dejaVuChoice:true}:{}), playerId: player.id, tokenInventoryId: token?.id || "", createdAt: now };
  if (token) {
    s.players.find(row => row.id === player.id).inventory = player.inventory.filter(row => row.id !== token.id);
    const operationId = `v2-reroll-token-${randomUUID()}`;
    s.v2.routeEffectOperationsBySeriesId ||= {};
    (s.v2.routeEffectOperationsBySeriesId[series] ||= []).push({ operationId, type: "reroll-token", status: "resolved", playerId: player.id,
      seriesId: series, gym: s.gym, routeNumber: route.routeNumber, resultId: result.resultId, tokenInventoryId: token.id, consumedToken: structuredClone(token),
      causalChain: { operationId, tokenInventoryId: token.id, resultId: result.resultId, revisionNumber: rolled.result.currentRevision } });
  }
  (s.log ||= []).unshift({ id: randomUUID(), action: "pokemon", category: "pokemon", type: "route-reroll", ...(classRoll||command.command==="fisherman-reroll"?{effectActivation:command.command}:{}), playerId: player.id, player: player.name,
    item: `${collector ? "Type Collector" : expert ? "Encounter Expert" : duplicateReroll ? "Free duplicate reroll" : "Catch And Release"}: rerolled a Route ${route.routeNumber} encounter`, series, gym: s.gym, phase: "action", timestamp: now, undoable: true, undone: false,
    undoData: { actionType: "undoRouteReroll", playerId: player.id, routeId: route.routeId, resultId: result.resultId } });
  require("./undo-commands.js").capture(game, next);
  if((copySource||classRoll)&&next.undoFoundation?.decisions.at(-1)?.id!==s.log[0].id)return fail(409,'Restore the encounter history before rerolling.');
  if(offer?.roleOrigin)next.undoFoundation.decisions.at(-1).expertRole=offer.roleOrigin;
  (next.routeRollReceipts ||= []).push({ id: command.requestId, userId, fingerprint });
  next.version++; next.updatedAt = now;
  return { ok: true, game: next };
}

// Roll history and acquisition settlement change only through authoritative commands.
function snapshotConflict(game, incoming) {
  if (!authority.linked(game)) return "";
  const premiumLedger = state => (state?.moneyLedger || []).filter(row => row.sourceType === 'premium-selection');
  if (!equal(premiumLedger(game.state), premiumLedger(incoming))) return 'Premium Selection payments require server commands or host undo.';
  for (const [series, routes] of Object.entries(game.state?.v2?.routeEncounterBySeriesId || {})) {
    for (const route of routes.routes || []) for (const result of route.encounterResults || []) {
      const candidate = incoming.v2?.routeEncounterBySeriesId?.[series]?.routes?.find(row => row.routeId === route.routeId)?.encounterResults?.find(row => row.resultId === result.resultId);
      if (!candidate || ["playerId", "routeId", "routeNumber", "opportunityId", "currentRevision", "revisions", "undoRerollReplay", "lastRerollSource", "selectionVisibility", "status", "finalizedAcquisitionId", "bugNet", "bugNetUses", "webHarvest", "premiumSelection", "dejaVu", "luckyBreak", "fromCandidateChoice", "encounterExpert", "typeCollector", "typeCollectorRole", "secondChance"].some(key => !equal(result[key], candidate[key]))) return "Route roll history is server-owned. Refresh and use the Route controls.";
    }
  }
  return "";
}
module.exports = { execute, snapshotConflict };
