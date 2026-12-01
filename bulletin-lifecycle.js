'use strict';
const seriesOrder=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
function distance(state,session){
 const order=Array.isArray(state.seriesOrder)&&state.seriesOrder.length?state.seriesOrder:seriesOrder;
 const start=order.indexOf(session.series),end=order.indexOf(state.series),from=Number(session.gym),to=Number(state.gym);
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||from>9||to<1||to>9)return null;
 if(session.series===state.series)return to-from;
 if(start<0||end<0)return null;
 return (end-start)*9+to-from;
}
function freeVisitSource(state,playerId){return (state.bulletinBoardSessions||[]).find(v=>v.playerId===playerId&&v.status!=='undone'&&v.completedAll&&v.freeNextGymVisit&&!v.freeVisitUsedBy&&distance(state,v)===1)||null;}
function expirePastQuests(state,now){
 let changed=false;
 for(const session of state.bulletinBoardSessions||[]){
  const elapsed=distance(state,session);if(elapsed===null||elapsed<=0||session.status==='undone')continue;
  for(const quest of session.quests||[]){if((quest.status||'active')!=='active'||quest.completed||quest.paid)continue;quest.status='expired';quest.expiredAt=now;changed=true;}
  if(session.status==='active'){session.status='expired';session.expiredAt=now;changed=true;}
 }
 return changed;
}
module.exports={distance,freeVisitSource,expirePastQuests};
