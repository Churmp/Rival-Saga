'use strict';

function read(game,{momentumSpinId},{allowTerminal=false}={}) {
  const wheel=require('./momentum-wheel');
  const spins=game.momentumWheel?.spins?.filter(s=>s.id===momentumSpinId);
  if (spins?.length!==1 || spins[0].completedAt || spins[0].choices)
    throw Error('Choose an unclaimed Momentum Wheel spin.');
  const spin=spins[0], ownerPlayerId=spin.playerId;
  if(require('./momentum-lucky-break').pending(spin))throw Error('Finish Lucky Break before changing this Momentum result.');
  const {result,entitlement}=wheel.currentEntitlement(game,ownerPlayerId);
  // The open Referee chain itself blocks new reward commands during resolution.
  const blocked=allowTerminal?wheel.timingReason(game,entitlement):wheel.reason(game,entitlement);
  const parent=spin.bonusOf&&game.momentumWheel.spins.find(row=>row.id===spin.bonusOf);
  const validSpin=spin.bonusOf?parent?.completedAt&&parent.entitlementId===spin.entitlementId&&
    parent.playerId===ownerPlayerId&&parent.paymentId===spin.paymentId&&parent.resultId===spin.resultId:
    spin.id==='momentum-wheel:'+entitlement?.id;
  if (blocked || !validSpin || spin.entitlementId!==entitlement.id ||
      spin.resultId!==result.id || spin.paymentId!==result.paymentId)
    throw Error('This spin no longer matches the current Gym payout.');
  return {ownerPlayerId,spin,revision:spin.rerollRevision??1,
    identity:{kind:'momentum-wheel',momentumSpinId,ownerPlayerId,resultId:result.id,paymentId:result.paymentId}};
}

function choices(game,excludeOwner) {
  const rows=[];
  for (const spin of game.momentumWheel?.spins||[]) {
    if (spin.completedAt || spin.choices || spin.playerId===excludeOwner) continue;
    const ref={momentumSpinId:spin.id};
    const pending=game.postRollWindows?.find(w=>w.source?.momentumSpinId===spin.id);
    if (pending && pending.status!=='decision') continue;
    try {
      const {revision}=read(game,ref);
      const trainer=game.state.players.find(p=>p.id===spin.playerId);
      if (trainer) rows.push({...ref,revision,trainer:trainer.name||'Trainer'});
    } catch { /* Historical entitlements are not eligible. */ }
  }
  return rows;
}

function replace(game,ref,value,{result}={}) {
  const draw=result ? result.draw : require('./event-engine-commands').random();
  const outcome=require('./momentum-wheel').outcomeForDraw(draw);
  game.momentumWheel={...game.momentumWheel,spins:game.momentumWheel.spins.map(spin=>
    spin.id===ref.momentumSpinId?{...spin,draw,outcome,rerollRevision:value.revision+1}:spin)};
}

module.exports={read,choices,replace,canReroll:(_game,value,actorId)=>value.ownerPlayerId===actorId};
