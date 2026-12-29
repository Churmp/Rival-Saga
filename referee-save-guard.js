"use strict";
const { isDeepStrictEqual: equal } = require("node:util");

function managedIds(game) {
  const ids = new Set([...Object.values(game.refereePassReceipts || {}), ...Object.values(game.refereeResolutionReceipts || {}),
    ...Object.values(game.refereeResponseResolutionReceipts || {}), ...Object.values(game.refereeResponseReceipts || {}), ...Object.values(game.refereeDeclarationReceipts || {})]
    .map(receipt => JSON.parse(receipt.identity)[0]));
  for(const row of game.rosterReceipts||[])if(row.screech){ids.add(row.screech.id);ids.add(row.screech.id+':choice');}
  for(const d of game.undoFoundation?.decisions||[])if(['undoDragonsPresence','undoStickUp','undoSharedReward','undoAppraisal','undoSeasonal','undoStance','undoScientistLab','undoRuinWorkshop','undoFusionWicked','undoRockSlide'].includes(d.type)&&d.activityId)ids.add(d.activityId);
  for(const row of game.soundKoReports||[])if(row.activityId)ids.add(row.activityId);
  for(const row of game.encoreTrainingUses||[])if(row.trigger)ids.add(row.id);
  for(const id of Object.keys(game.liberationTacticsTriggers||{}))ids.add(id);
  for(const id of Object.keys(game.massLiberationDeclarations || {}))ids.add(id);
  for(const id of Object.keys(game.winnerPerkDeclarations||{}))ids.add(id);
  for(const id of Object.keys(game.birthrightDeclarations||{}))ids.add(id);
  for(const d of Object.values(game.classPerkDeclarations||{}))if(!d.pass)ids.add(d.activityId);
  for(const id of Object.keys(game.developmentPerkDeclarations || {}))ids.add(id);
  for(const row of Object.values(game.moveFormatDeclarations||{}))if(row.perkId==='bluntmons')ids.add(row.activityId);
  for(const id of Object.keys(game.ownedControlDeclarations||{}))ids.add(id);
  for(const id of Object.keys(game.stockpileDeclarations || {}))ids.add(id);
  for(const row of Object.values(game.battleFinishDeclarations||{}))if(row.action!=='pass')ids.add(row.activityId);
  for(const id of Object.keys(game.teamRocketDeclarations || {}))ids.add(id);
  for (const record of game.state?.delayedEffects || []) if (require("./referee-teleport.js").verifiedRecord(game, record) && record.returnInteractionEventId) ids.add(record.returnInteractionEventId);
  for (const receipt of Object.values(game.refereeResolutionReceipts || {})) if (receipt.resolution?.forcedDeclarationId) {
    ids.add(receipt.resolution.forcedDeclarationId);
    for(const id of receipt.resolution.forcedDeclarationIds||[])ids.add(id);
  }
  for (const id of Object.keys(game.rebrandOrigins || {})) ids.add(id);
  for(const event of game.state?.interactionEvents||[])if(['guardian-choice','tax-collector','iron-barbs','emergency-exit','youngster-partner-replacement','class-cold-storage'].includes(event.sourceType))ids.add(event.id);
  for (const roll of game.victoryRoad?.rolls || []) if (roll.hostileResponse?.activityId) ids.add(roll.hostileResponse.activityId);
  for(const session of Object.values(game.pandaemoniumBallots||{}))ids.add(session.id);
  for(const session of Object.values(game.blackMarketExchanges||{}))ids.add(session.id);
  for(const decision of game.undoFoundation?.decisions||[])if(decision.type==='undoEncounterToken'&&decision.presenceEventId)ids.add(decision.presenceEventId);
  for(const decision of game.undoFoundation?.decisions||[])if(decision.quickBallEffect?.presenceEventId)ids.add(decision.quickBallEffect.presenceEventId);
  for(const event of game.state?.interactionEvents||[])if(['stance-choice','modifier-roulette-presence'].includes(event.sourceType))ids.add(event.id);
  for(const modifier of game.state?.modifierInstances||[])if(['inventory-purge','trade-deadline'].includes(modifier.modifierId))ids.add(modifier.modifierId+'-presence:'+modifier.id);
  for(const modifier of game.state?.modifierInstances||[])if(['identity-crisis','classless-gym'].includes(modifier.modifierId))ids.add('opening-class-presence:'+modifier.id);
  return ids;
}
function ownsActivity(game, id) { return managedIds(game).has(id); }
function protectedView(game, state) {
  const ids = managedIds(game);
  const canonical = (game.state?.interactionEvents || []).filter(entry => ids.has(entry.id));
  const tokens = new Set([
    ...Object.values(game.refereeResolutionReceipts || {}).flatMap(receipt => receipt.resolution?.protectedInventoryIds || []),
    ...canonical.map(entry => entry.payload?.consumedTokenId),
    ...canonical.flatMap(entry=>(entry.payload?.overextension||[]).map(row=>row.tokenId)),
    ...canonical.flatMap(entry=>entry.status==='open'&&require('./class-stick-up').isRoot(entry)
      ? [entry.payload.inventoryRecordId,...(entry.payload.resourceSelections||[]).map(row=>row.resourceId)] : []),
    ...canonical.flatMap(entry=>entry.payload?.tokenId==='taunt' && entry.payload.dirtyTricks
      ? (entry.payload.resourceSelections||[]).map(pair=>pair.resourceId) : []),
    ...(game.state?.tokenConsumptions || []).filter(entry => ids.has(entry.linkedEventId)).map(entry => entry.tokenId),
    ...canonical.flatMap(entry => (entry.responses || []).flatMap(response => [response.temporaryCopyTokenId, response.restoredTokenId]))
  ].filter(Boolean));
  const statusIds = new Set(Object.values(game.refereeResolutionReceipts || {}).flatMap(receipt => [
    ...(receipt.resolution?.statusIds || []), ...(receipt.resolution?.protectedStatusIds || [])
  ]));
  const ruleKeys = new Set(Object.entries(game.state?.globalPokemonRules || {}).filter(([, rule]) => statusIds.has(rule.sourceStatusId)).map(([key]) => key));
  const rows = (key, predicate) => (state[key] || []).filter(predicate).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return {
    newWorldOrder: (()=>{const ownerIds=new Set((game.state.moneyLedger||[]).filter(m=>m.sourceLabel==='New World Order').map(m=>m.playerId));return {balances:(state.players||[]).filter(p=>ownerIds.has(p.id)).map(p=>({id:p.id,balance:p.balance})),ledger:rows('moneyLedger',m=>m.sourceLabel==='New World Order')};})(),
    pandaemonium: Object.values(game.pandaemoniumBallots||{}).filter(s=>s.consequences).map(s=>({id:s.id,legality:require('./pandaemonium-consequences').legalityView(state,s.consequences.keys),pokemon:(state.pokemonRecords||[]).filter(p=>p.id===s.consequences.pokemonPatch?.pokemon.id),history:rows('banlistHistory',h=>h.sourceEffectId===s.id)})),
    rosterLoans:state.rosterLoans||[],
    scientistFusionPayments:rows('moneyLedger',row=>row.sourceType==='scientist-lab'),
    dirtyTrickRefunds:rows('moneyLedger',row=>row.sourceType==='dirty-trick'),
    massPayments:rows('moneyLedger',row=>['Mass Liberation','Scrap Metal'].includes(row.sourceLabel)),
    purge: require('./referee-purge').protectedView(state),
    revenge: (()=>{const released=new Set(Object.values(game.refereeResolutionReceipts||{}).flatMap(r=>r.resolution?.resultData?.releasedPokemonIds||[]));return (state.pokemonRecords||[]).filter(p=>released.has(p.id)).map(p=>({id:p.id,trainerId:p.trainerId,status:p.status,rosterType:p.rosterType,releasedByEffectId:p.releasedByEffectId,releaseReason:p.releaseReason}));})(),
    clearSmog: require("./clear-smog-authority.js").view(game.state, state, ids),
    steals: require("./steal-authority.js").view(game.state, state, ids),
    wickedBlow: require("./wicked-blow-authority.js").view(game.state, state, ids),
    pending: ids.has(state.liveTable?.currentPendingEventId) ? state.liveTable.currentPendingEventId : "",
    timing: canonical.some(entry => entry.status === "open")
      ? { series: state.series, gym: state.gym, phaseState: state.phaseState, currentPhase: state.currentPhase } : null,
    activities: rows("interactionEvents", entry => ids.has(entry.id)),
    revisions: Object.entries(state.phaseState || {}).flatMap(([key, phase]) => (phase.battlePhase?.revisionWindows || [])
      .filter(window => ids.has(window.sourceEffectId)).map(window => ({ key, window }))),
    delayed: rows("delayedEffects", entry => ids.has(entry.parentEffect?.id) || entry.serverManaged),
    statuses: rows("lingeringStatuses", entry => statusIds.has(entry.id) || ids.has(entry.sourceEffectId)),
    rules: Object.fromEntries(Object.entries(state.globalPokemonRules || {}).filter(([key, rule]) => ruleKeys.has(key) || statusIds.has(rule.sourceStatusId))),
    history: rows("banlistHistory", entry => statusIds.has(entry.sourceStatusId)),
    consumptions: rows("tokenConsumptions", entry => ids.has(entry.linkedEventId)),
    activations: rows("tokenActivations", entry => ids.has(entry.eventId)),
    audit: rows("effectAuditRecords", entry => ids.has(entry.effectId)),
    operations: rows("effectOperations", entry => ids.has(entry.sourceEffectId)),
    pokemonBuffs: (state.pokemonRecords || []).flatMap(pokemon => (pokemon.effectBuffs || [])
      .filter(buff => ids.has(buff.sourceEventId) || ids.has(buff.sourceEffectId) || statusIds.has(buff.sourceStatusId))
      .map(buff => ({ pokemonId: pokemon.id, trainerId: pokemon.trainerId, buff })))
      .sort((a, b) => JSON.stringify([a.pokemonId, a.buff.id]).localeCompare(JSON.stringify([b.pokemonId, b.buff.id]))),
    log: rows("log", entry => ids.has(entry.linkedEventId)),
    inventories: (state.players || []).flatMap(player => (player.inventory || []).filter(item => tokens.has(item.id)).map(item => ({ playerId: player.id, item })))
  };
}
// A new phase entry can age a linked trade out of the browser's undo window.
// Replay retention with canonical Referee rows. Other rows contribute only
// their ordering and eligibility, never their nested rollback data.
function matchesLogExpiry(expected, actual, incoming) {
  if (expected.length !== actual.length || !actual.length) return false;
  const protectedRows = new Map();
  for (const [i, row] of actual.entries()) {
    const prior = expected[i];
    if (!prior.id || prior.id !== row.id) return false;
    if (!equal(prior, row) && !(prior.undoable && !prior.undone && prior.undoData && row.undoExpired)) return false;
    protectedRows.set(row, structuredClone(prior));
  }
  const log = incoming.log.map(row => protectedRows.get(row) || {
    eventOrder:row.eventOrder, timestamp:row.timestamp, undoable:row.undoable, undone:row.undone,
    undoData:row.undoData && typeof row.undoData === 'object' && !Array.isArray(row.undoData) ? {} : undefined
  });
  require('./save-compaction').compactUndoSnapshots({log});
  return equal([...protectedRows.values()], actual);
}
function snapshotConflict(game, incoming) {
  const exit=s=>{
    const events=(s?.interactionEvents||[]).filter(e=>e.sourceType==='emergency-exit');
    const shields=new Set(events.flatMap(e=>e.payload?.consumedStatusIds||[]));
    return [events.map(e=>e.id).sort(),(s?.lingeringStatuses||[]).filter(r=>r.emergencyExitId||shields.has(r.id))];
  };
  if(!equal(exit(game.state),exit(incoming)))return 'Emergency Exit requires a Referee decision or undo.';
  const barbs=s=>[(s?.interactionEvents||[]).filter(e=>e.sourceType==='iron-barbs').map(e=>e.id).sort(),
    (s?.moneyLedger||[]).filter(m=>m.sourceType==='iron-barbs')];
  if(!equal(barbs(game.state),barbs(incoming)))return 'Iron Barbs requires a Referee decision or undo.';
  const progress=s=>(s?.interactionEvents||[]).filter(e=>e.payload?.overextension)
    .map(e=>[e.id,e.series,e.gym,e.status,e.payload.overextension]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
  if(!equal(progress(game.state),progress(incoming)))return 'Overextension progress requires a confirmed declaration or undo.';
  const shared=require('./class-shared-reward').snapshotConflict(game,incoming);if(shared)return shared;
  if((incoming.interactionEvents||[]).some(e=>e.payload?.classAbility==='rock-slide'&&
    !game.state?.interactionEvents?.some(old=>old.id===e.id&&old.payload?.classAbility==='rock-slide')))
    return 'Rock Slide declarations require the server Class command.';
  const transformations=s=>(s?.pokemonRecords||[]).flatMap(p=>(p.effectBuffs||[])
    .filter(b=>b?.sourceType==='fairy-tale-transformation').map(b=>[p.id,b])).sort((a,b)=>String(a[1].id).localeCompare(String(b[1].id)));
  if(!equal(transformations(game.state),transformations(incoming)))return 'Fairy Tale Transformation grants require an authoritative command.';
  const routeScreech=e=>e.sourceType==='route-screech-choice'||e.payload?.classAbility==='screech'&&(e.payload?.teamRoll||e.payload?.graveSpinId||e.payload?.momentumSpinId||e.payload?.routeActionId||e.payload?.victoryRoadRollId);
  if((incoming.interactionEvents||[]).some(e=>routeScreech(e)&&!game.state?.interactionEvents?.some(old=>old.id===e.id&&routeScreech(old))))
    return 'Screech declarations and choices require server commands.';
  const stickConflict=require('./class-stick-up').snapshotConflict(game.state,incoming);if(stickConflict)return stickConflict;
  const appraisalRows=s=>(s?.moneyLedger||[]).filter(row=>row.sourceType==='appraise-collection');
  if(!equal(appraisalRows(game.state),appraisalRows(incoming)))return 'Appraise Collection payments require a Class or undo command.';
  const taxRows=s=>(s?.moneyLedger||[]).filter(row=>row.sourceType==='cold-tax');
  if(!equal(taxRows(game.state),taxRows(incoming)))return 'Cold Tax payments require authoritative resolution.';
  const insuranceRows=state=>(state?.moneyLedger||[]).filter(row=>row.sourceType==='insurance-fraud');
  if(!equal(insuranceRows(game.state),insuranceRows(incoming)))return 'Insurance Fraud payments require authoritative effect resolution.';
  const compensationConflict=require('./class-compensation').snapshotConflict(game,incoming);if(compensationConflict)return compensationConflict;
  for(const s of Object.values(game.blackMarketExchanges||{})){
    const ids=new Set([...Object.values(s.contributions).flat().map(i=>i.id),s.bonusId].filter(Boolean));
    const view=state=>state.players.flatMap(p=>(p.inventory||[]).filter(i=>ids.has(i.id)).map(item=>({playerId:p.id,item}))).sort((a,b)=>a.item.id.localeCompare(b.item.id));
    if(!equal(view(game.state),view(incoming)))return 'Exchange Tokens must change through authoritative commands.';
  }
  if(!equal(game.state?.rosterLoans||[],incoming.rosterLoans||[]))return 'Loan Shark provenance and returns require authoritative commands.';
  if((incoming.effectOperations||[]).some(op=>['revengePostPayout','purgePostPayout'].includes(op.operationType)&&!(game.state.effectOperations||[]).some(old=>equal(old,op))))return 'Revenge and Purge must resolve through authoritative server handling.';
  if (!managedIds(game).size) {
    const triggeredPurge=(game.gymEventEngine?.procedures||[]).some(row=>row.eventId==='the-purge'&&row.status==='completed');
    if(triggeredPurge){
      const purge=require('./referee-purge');
      if(!equal(purge.protectedView(game.state),purge.protectedView(incoming)))return 'The Purge’s releases require authoritative server handling.';
    }
    return "";
  }
  const phase = require("./provisional-declaration-runtime.js").phaseFor(game.state);
  const nextPhase = require("./provisional-declaration-runtime.js").phaseFor(incoming);
  if ((game.state.delayedEffects || []).some(record => record.serverManaged && record.status === "pending"
    && record.dueAt?.series === game.state.series && Number(record.dueAt.gym) === Number(game.state.gym) && record.dueAt.phase === phase)
    && (incoming.series !== game.state.series || Number(incoming.gym) !== Number(game.state.gym) || nextPhase !== phase))
    return "A delayed declaration is due. Refresh and finish its return before advancing.";
  const expected = protectedView(game, game.state), actual = protectedView(game, incoming);
  if (!equal(expected.log, actual.log) && matchesLogExpiry(expected.log, actual.log, incoming)) {
    actual.log = expected.log;
  }
  return equal(expected, actual) ? ""
    : "Server-managed Referee progress must change through Referee or undo commands. Refresh before saving.";
}
module.exports = { ownsActivity, snapshotConflict };
