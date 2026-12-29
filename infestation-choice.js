"use strict";
const authority = require("./room-authority");
const runtime = require("./infestation-runtime");
const equal = require("node:util").isDeepStrictEqual;
function selected(game, id) {
  const rows = (game.state.lingeringStatuses || []).filter(row => row.id === id && row.type === "infestation");
  if (rows.length !== 1) throw Error("The Infestation choice is missing or duplicated.");
  return rows[0];
}
function snapshot(game, id) {
  const status = selected(game, id);
  return { status: structuredClone(status),
    event: structuredClone((game.state.interactionEvents || []).find(row => row.id === `infestation-choice:${id}`)),
    resources: game.state.players.filter(row => [status.actorPlayerId,status.targetPlayerId].includes(row.id))
      .map(row => ({id:row.id,inventory:structuredClone(row.inventory || [])})) };
}
function execute(game, userId, input, now = new Date().toISOString()) {
  const fail = (status,error) => ({ok:false,status,error});
  if (!userId) return fail(401,"Sign in to choose the stolen resource.");
  if (!authority.gameplayTrainerIds(game,userId).includes(input.playerId)) return fail(403,"Only the assigned Trainer can choose.");
  const keys = ["playerId","sourceStatusId","resultId","resourceId","requestId","expectedVersion","clientId"];
  if (Object.keys(input).some(key => !keys.includes(key)) || ![input.playerId,input.sourceStatusId,input.resultId,input.requestId]
    .every(value => typeof value === "string" && value.length > 0 && value.length <= 200)
    || (input.resourceId !== undefined && (typeof input.resourceId !== "string" || input.resourceId.length > 200))) return fail(400,"Invalid Infestation choice.");
  const fingerprint = JSON.stringify([input.playerId,input.sourceStatusId,input.resultId,input.resourceId || ""]);
  const receipt = (game.infestationChoiceReceipts || []).find(row => row.userId === userId && row.id === input.requestId);
  if (receipt) return receipt.fingerprint === fingerprint ? {ok:true,duplicate:true,game} : fail(409,"This request belongs to another choice.");
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion !== game.version) return fail(409,"The game changed. Review the current choice.");
  try {
    const status = selected(game,input.sourceStatusId), id = `infestation-choice:${status.id}`;
    const events = (game.state.interactionEvents || []).filter(row => row.id === id);
    if (events.length !== 1 || events[0].status !== "open" || status.trigger?.status !== "pending"
      || events[0].actorPlayerId !== input.playerId || status.actorPlayerId !== input.playerId
      || status.trigger.resultId !== input.resultId || events[0].payload?.resultId !== input.resultId) throw Error("This pending theft is not assigned to this Trainer.");
    const before = snapshot(game,status.id);
    const next = {...game,state:{...game.state,
      players:game.state.players.map(row => before.resources.some(owner => owner.id === row.id) ? {...row,inventory:[...(row.inventory || [])]} : row),
      lingeringStatuses:game.state.lingeringStatuses.map(row => row.id === status.id ? structuredClone(row) : row),
      interactionEvents:game.state.interactionEvents.map(row => row.id === id ? structuredClone(row) : row),
      liveTable:{...game.state.liveTable},log:[...(game.state.log || [])]},
      infestationChoiceReceipts:[...(game.infestationChoiceReceipts || [])],
      undoFoundation:{...(game.undoFoundation || {}),decisions:[...(game.undoFoundation?.decisions || [])],
        requests:[...(game.undoFoundation?.requests || [])],receipts:[...(game.undoFoundation?.receipts || [])]}};
    runtime.settle(next.state,{statusId:status.id,resultId:input.resultId,playerId:input.playerId,resourceId:input.resourceId},now);
    const event = next.state.interactionEvents.find(row => row.id === id);
    event.status="resolved"; event.updatedAt=now;
    require("./interaction-situation-lifecycle").syncActivity(event,{status:"resolved",mutationState:"completed",actingPlayerId:""},{now});
    if(next.state.liveTable.currentPendingEventId===id)next.state.liveTable.currentPendingEventId="";
    const decisionId=`infestation-choice-undo:${input.requestId}`;
    next.undoFoundation.decisions.push({id:decisionId,type:"undoInfestationChoice",status:"available",playerId:input.playerId,
      series:game.state.series,gym:game.state.gym,phaseState:structuredClone(game.state.phaseState),sourceStatusId:status.id,
      before,after:snapshot(next,status.id)});
    next.state.log.unshift({id:decisionId,type:"infestation-choice",action:"token",category:"tokens",playerId:input.playerId,
      item:"Infestation theft resolved.",timestamp:now,undoable:true});
    next.infestationChoiceReceipts.push({id:input.requestId,userId,fingerprint});
    next.version=game.version+1;next.updatedAt=now;
    return {ok:true,game:next};
  } catch(error) {return fail(409,error.message);}
}
function reason(game,decision) {
  const paymentId=decision.after.status.trigger?.insurancePaymentId;
  if(paymentId && paymentId!==decision.before.status.trigger?.insurancePaymentId){
    const row=game.state.moneyLedger?.find(r=>r.id===paymentId);
    if(!row||game.state.players.find(p=>p.id===row.playerId)?.balance!==row.balanceAfter)return "Undo later Insurance Fraud balance changes first.";
  }
  try {return equal(snapshot(game,decision.sourceStatusId),decision.after) ? "" : "Undo later Infestation or inventory changes first.";}
  catch(error){return error.message;}
}
function reverse(game,decision) {
  const saved=decision.before;
  const paymentId=decision.after.status.trigger?.insurancePaymentId;
  if(paymentId && paymentId!==decision.before.status.trigger?.insurancePaymentId){
    const payment=game.state.moneyLedger.find(row=>row.id===paymentId);
    game.state.players.find(p=>p.id===payment.playerId).balance=payment.balanceBefore;
    game.state.moneyLedger=game.state.moneyLedger.filter(row=>row.id!==paymentId);
  }
  game.state.lingeringStatuses=game.state.lingeringStatuses.map(row=>row.id===decision.sourceStatusId?structuredClone(saved.status):row);
  game.state.interactionEvents=game.state.interactionEvents.map(row=>row.id===saved.event.id?structuredClone(saved.event):row);
  for(const owner of saved.resources)game.state.players.find(row=>row.id===owner.id).inventory=structuredClone(owner.inventory);
  (game.state.liveTable ||= {}).currentPendingEventId=saved.event.id;
}
function snapshotConflict(game,incoming) {
  const rows=state=>(state.interactionEvents||[]).filter(row=>row.sourceType==="infestation-choice");
  return !equal(rows(game.state),rows(incoming)) ? "Infestation choices are server-owned." : "";
}
module.exports={execute,reason,reverse,snapshotConflict};
