'use strict';
const {randomUUID}=require('node:crypto');
const timing=require('./provisional-declaration-runtime.js'),lifecycle=require('./interaction-situation-lifecycle.js');
function apply(game,c,now){
 const s=game.state,session=s.actionServiceSessions?.find(v=>v.locationId==='graveyard'&&v.playerId===c.playerId&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active'),operation=timing.actionDecisionContext(s).operation;
 if(timing.phaseFor(s)!=='action'||!session?.pendingEffectId||operation?.linkedFeatureSessionId!==session.id||operation.playerId!==c.playerId)throw Error('No pending Graveyard effect is available to recover.');
 const event=s.interactionEvents?.find(e=>e.id===session.pendingEffectId);
 if(!event||event.sourceType!=='graveyard'||event.actorPlayerId!==c.playerId||event.payload?.actionServiceSessionId!==session.id||event.payload.graveyardApplied||lifecycle.isTerminal(event))throw Error('The pending effect cannot be safely reopened.');
 const rite=session.rites?.find(r=>r.id===event.payload.riteId);
 if(event.payload.kind==='rite'){
  if(!rite||rite.status!=='awaiting-resolution'||!rite.choice)throw Error('The pending Rite no longer matches its saved choice.');
  rite.status='targets';
 }else if(event.payload.kind!=='token')throw Error('Unsupported pending Graveyard effect.');
 lifecycle.syncActivity(event,{status:lifecycle.STATUSES.WITHDRAWN,requiredAction:'',lastError:''});
 event.resolution='withdrawn';event.resolvedAt=now;event.payload.serverRecovered=true;event.payload.responsesAllowed=false;event.responseTypes=[];event.eligiblePlayerIds=[];
 session.pendingEffectId='';if(operation.linkedPendingSituationId===event.id)operation.linkedPendingSituationId='';
 (s.log||=[]).unshift({id:randomUUID(),playerId:c.playerId,action:'graveyard',category:'action',type:'graveyard-recovery',item:'Reopened the saved Graveyard selection for server validation. No effect or payment applied.',series:s.series,gym:s.gym,phase:'action',timestamp:now,actionServiceSessionId:session.id,undoable:false});
}
module.exports={apply};
