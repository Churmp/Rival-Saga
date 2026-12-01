'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
function capture(before,after,log,riteId) {
 const session=after.state.actionServiceSessions.find(s=>s.id===log.actionServiceSessionId);
 const prior=before.state.actionServiceSessions.find(s=>s.id===session.id);
 const rite=session.rites.find(r=>r.id===riteId);
 const tokens=after.state.players.find(p=>p.id===session.playerId).inventory.filter(t=>rite.resolutions.some(r=>r.inventoryItemId===t.id));
 const eventId=prior.pendingEffectId;
 const d={id:log.id,type:'undoGraveyardRitual',playerId:session.playerId,sessionId:session.id,riteId,
  series:after.state.series,gym:after.state.gym,phaseState:structuredClone(after.state.phaseState),status:'available',
  beforeSession:structuredClone(prior),afterSession:structuredClone(session),tokens:structuredClone(tokens)};
 if(eventId) {d.beforeEvent=structuredClone(before.state.interactionEvents.find(e=>e.id===eventId));d.afterEvent=structuredClone(after.state.interactionEvents.find(e=>e.id===eventId));}
 (after.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
 log.undoable=true;log.undoData={actionType:d.type,playerId:d.playerId};
}
function reason(game,d) {
 if(!equal(game.state.actionServiceSessions?.find(s=>s.id===d.sessionId),d.afterSession))return 'Undo later Graveyard decisions first.';
 const inventory=game.state.players.find(p=>p.id===d.playerId)?.inventory||[];
 if(d.tokens.some(t=>!equal(inventory.find(i=>i.id===t.id),t)))return 'A rewarded Curse Token has changed or been used. Undo that decision first.';
 if(d.afterEvent&&!equal(game.state.interactionEvents?.find(e=>e.id===d.afterEvent.id),d.afterEvent))return 'The Ritual event has changed.';
 return '';
}
function reverse(game,d) {
 const s=game.state,p=s.players.find(p=>p.id===d.playerId);
 p.inventory=p.inventory.filter(t=>!d.tokens.some(i=>i.id===t.id));
 s.actionServiceSessions[s.actionServiceSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);
 if(d.beforeEvent)s.interactionEvents[s.interactionEvents.findIndex(e=>e.id===d.beforeEvent.id)]=structuredClone(d.beforeEvent);
 if(game.graveyardRitualUndo?.riteId===d.riteId)delete game.graveyardRitualUndo;
}
// Reconstruct older reward checkpoints only from retained server snapshots.
// Viewing history never writes to the saved game.
function recover(game) {
 const missing=(game.state.log||[]).filter(e=>e.type==='graveyard-ritual'&&!e.undone&&!game.undoFoundation?.decisions?.some(d=>d.id===e.id));
 if(!missing.length)return game;
 const next=structuredClone(game),ds=next.undoFoundation?.decisions;
 if(!ds)return game;
 for(const log of missing.slice().reverse()) {
  const index=ds.findIndex(d=>d.type==='undoGraveyardRiteChoice'&&d.sessionId===log.actionServiceSessionId&&d.status==='available'
   &&d.afterSession?.rites.some(r=>r.status==='targets'&&r.choice?.family==='curse-ritual')
   &&(next.state.log.find(e=>e.id===d.id)?.timestamp||'')<=log.timestamp
   &&!ds.some(x=>x.type==='undoGraveyardRitual'&&x.sessionId===d.sessionId&&x.beforeSession&&equal(x.beforeSession,d.afterSession)));
  if(index<0)continue;
  const choice=ds[index],prior=choice.afterSession;
  const following=ds.slice(index+1).find(d=>d.sessionId===choice.sessionId&&d.beforeSession);
  const after=following?.beforeSession||next.state.actionServiceSessions.find(s=>s.id===choice.sessionId);
  const rite=after?.rites.find(r=>prior.rites.find(p=>p.id===r.id)?.status==='targets'&&r.status==='resolved'&&r.choice?.family==='curse-ritual');
  if(!rite||prior.pendingEffectId||!rite.resolutions?.length||rite.resolvedAt!==log.timestamp||rite.resolutions.map(r=>r.summary).join(' ')!==log.item)continue;
  const expected=structuredClone(prior),r=expected.rites.find(r=>r.id===rite.id);
  Object.assign(r,structuredClone(rite));
  expected.results.push(...rite.resolutions.map(r=>'Curse Ritual: '+r.summary));
  if(!equal(expected,after))continue;
  const inventory=next.state.players.find(p=>p.id===choice.playerId)?.inventory||[];
  const tokens=rite.resolutions.map(r=>inventory.find(t=>t.id===r.inventoryItemId));
  if(tokens.some(t=>!t||t.sourceSessionId!==choice.sessionId||t.sourceRiteId!==rite.id))continue;
  ds.splice(index+1,0,{id:log.id,type:'undoGraveyardRitual',playerId:choice.playerId,sessionId:choice.sessionId,riteId:rite.id,
   series:choice.series,gym:choice.gym,phaseState:structuredClone(choice.phaseState),status:'available',
   beforeSession:structuredClone(prior),afterSession:structuredClone(after),tokens:structuredClone(tokens)});
 }
 return next;
}
module.exports={capture,reason,reverse,recover};
