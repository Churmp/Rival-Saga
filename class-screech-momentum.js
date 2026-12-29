'use strict';

const wheel=require('./momentum-wheel');
const adapter=require('./post-roll-momentum');
const payday=require('./payday-costs');

const ref=momentumSpinId=>({kind:'momentum-wheel',momentumSpinId});
function offers(game,playerId,improved){
  if(!game.momentumWheel?.spins?.length)return [];
  const s=game.state;
  return adapter.choices(game).flatMap(({momentumSpinId,revision,trainer})=>{
    const {ownerPlayerId}=adapter.read(game,ref(momentumSpinId));
    if(ownerPlayerId!==playerId){
      const costs=payday.quote(s,{affectedPlayerId:ownerPlayerId,payerId:playerId});
      if(costs.length&&costs.reduce((sum,c)=>sum+c.amount,0)>Number(s.players.find(p=>p.id===playerId).balance||0))return [];
    }
    return [{playerId,momentumSpinId,revision,trainer,improved}];
  });
}
function describe(draw){
  const outcome=wheel.outcomeForDraw(draw);
  return {name:wheel.slices.find(s=>s.id===outcome).name,result:{draw}};
}
function draw(){
  return describe(require('./event-engine-commands').random());
}
function read(game,id,allowTerminal){
  return adapter.read(game,ref(id),{allowTerminal});
}
function capture(game,value,second,eventId,now){
  const {spin}=value;
  const after=game.momentumWheel.spins.find(row=>row.id===spin.id);
  const patch={before:structuredClone(spin),after:structuredClone(after)};
  if(second){
    const draw=second.result.draw;
    const extra={id:'momentum-wheel:'+eventId,bonusOf:spin.id,entitlementId:spin.entitlementId,
      resultId:spin.resultId,paymentId:spin.paymentId,playerId:spin.playerId,
      outcome:wheel.outcomeForDraw(draw),draw,spunAt:now};
    game.momentumWheel.spins.push(extra);
    patch.extra=structuredClone(extra);
  }
  return patch;
}
module.exports={ref,offers,describe,draw,read,capture};
