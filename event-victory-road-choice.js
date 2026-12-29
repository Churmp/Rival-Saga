'use strict';
const runtime=require('./victory-road-runtime');
const authority=require('./room-authority');
function current(game){
  const s=game.state;
  return game.gymEventEngine?.procedures?.find(r=>r.eventId==='victory-road-choice'&&r.timing==='victory-road'&&r.series===s.series&&r.gym===s.gym&&r.status!=='cancelled-by-undo');
}
function currentView(game){
  const row=current(game),result=require('./post-payout-boundary').currentResult(game);
  if(!row||!result?.id)return null;
  const participants=game.state.players.filter(player=>{
    const id='victory-road:'+result.id+':'+player.id+':base';
    const entitlement=game.victoryRoad?.entitlements?.find(e=>e.id===id);
    if(['forfeited','cancelled'].includes(entitlement?.status))return false;
    // Older saves can already have a base Gate drawn before this Event gained a resolver.
    return !game.victoryRoad?.rolls?.some(r=>r.resultId===result.id&&r.playerId===player.id
      &&r.choiceEventId!==row.id&&(r.id===id||(!result.paymentId&&!r.source&&r.series===row.series&&Number(r.gym)===Number(row.gym))));
  }).map(p=>p.id);
  return {eventId:row.id,resultId:result.id,participants,choices:row.gateChoices||{}};
}
function project(game){
  const row=current(game),view=currentView(game);
  if(!view)return;
  const {participants,choices}=view,complete=participants.every(id=>choices[id]);
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(r=>r===row?{...r,status:complete?'completed':Object.keys(choices).length?'choosing':'scheduled'}:r)};
  game.state.victoryRoadChoice=view;
}
function execute(game,userId,c,now){
  const fail=(reason,status=409)=>({ok:false,status,reason});
  const row=current(game),q=runtime.qualification(game.state,c.playerId);
  const correction=c.command!=='choose-event-gate';
  if(!userId||!(correction?authority.ownerId(game)===userId:authority.gameplayTrainerIds(game,userId).includes(c.playerId)))return fail('This Gate decision belongs to its Trainer. Only the host may reopen it.',403);
  if(!row||!['choose-event-gate','reopen-event-gate','restart-event-gates'].includes(c.command)||typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail('Invalid Gate decision.');
  const receiptKey=JSON.stringify([userId,c.command,c.playerId,c.gateId||'']);
  const prior=row.choiceReceipts?.find(r=>r.id===c.requestId);
  if(prior)return prior.key===receiptKey?{ok:true,duplicate:true,game}:fail('Gate request identity changed.');
  const before=currentView(game);
  if(c.expectedVersion!==game.version||!q.ready||before?.eventId!==row.id||before.resultId!==q.resultId||require('./post-payout-boundary').entryReason(game))return fail('Open the current paid Victory Road window before choosing a Gate.');
  const choices={...row.gateChoices};
  if(correction){
    const ids=c.command==='restart-event-gates'?Object.keys(choices):[c.playerId];
    if(!ids.length||ids.some(id=>!choices[id]))return fail('No saved Gate choice to reopen.');
    if(game.victoryRoad.rolls.some(r=>r.choiceEventId===row.id&&ids.includes(r.playerId)))return fail('A started base reward depends on this Gate choice.');
    for(const id of ids)delete choices[id];
  }else{
    if(!before.participants.includes(c.playerId)||choices[c.playerId]||!runtime.gatePool(q.placement,game.state).some(g=>g.id===c.gateId))return fail('Choose one eligible Gate for an unclaimed base reward.');
    choices[c.playerId]=c.gateId;
  }
  const next={...game,state:{...game.state},gymEventEngine:{...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(r=>r===row?{...r,gateChoices:choices,choiceReceipts:[...(r.choiceReceipts||[]),{id:c.requestId,key:receiptKey}]}:r)}};
  project(next);
  next.state.log=[{id:'gate-choice:'+c.requestId,type:'gym-event',linkedEventId:row.id,playerId:c.playerId,item:correction?'Victory Road Gate choice reopened.':'Chose '+runtime.gateById(c.gateId).name+'.',timestamp:now},...(game.state.log||[])];
  return {ok:true,game:next};
}
module.exports={current,currentView,project,execute};
