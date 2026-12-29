'use strict';
const perks=require('./perk-runtime'),equal=require('node:util').isDeepStrictEqual;
function otherOwners(s,playerId,perkId){
  return s.players.filter(p=>p.id!==playerId && perks.sources(s,p.id,perkId).length).map(p=>p.id);
}
function spend(game,player,location,passId,cost,visitId,now){
  if(!passId)return {};
  const s=game.state,pass=perks.selectFacilityPass(s,player.id,location,passId,cost.actionCost);
  const original=s.perkSystem?.assignments?.find(a=>a.id===passId);
  const before=original ? structuredClone(original) : null;
  const payment=require('./payday-costs').commit(game,{payerId:player.id,sourceEffectId:visitId,paymentId:'payday:'+visitId},now);
  const change=perks.spendVisitPass(s,player,pass);
  cost.actionCost=0;
  return {facilityPass:{...change,before,otherOwners:otherOwners(s,player.id,pass.perkId)},...(payment?{directPaydayPaymentIds:[payment.id]}:{})};
}
function reason(s,d){
  const pass=d.facilityPass;if(!pass)return '';
  const rows=s.perkSystem?.assignments?.filter(a=>a.id===pass.after.id)||[];
  if(rows.length!==1 || !equal(rows[0],pass.after) || !equal(s.players.find(p=>p.id===d.playerId)?.perks||[],pass.afterNames))return 'Undo later changes to this Trainer’s pass first.';
  if(pass.after.status==='consumed' && otherOwners(s,d.playerId,pass.after.perkId).some(id=>!pass.otherOwners.includes(id)))return 'Resolve later ownership of this pass before undo.';
  return '';
}
function reverse(s,d){
  const pass=d.facilityPass;if(!pass)return;
  const rows=s.perkSystem.assignments,index=rows.findIndex(a=>a.id===pass.after.id);
  if(pass.before)rows[index]=structuredClone(pass.before);else rows.splice(index,1);
  s.players.find(p=>p.id===d.playerId).perks=structuredClone(pass.beforeNames);
}
module.exports={spend,reason,reverse};
