'use strict';
const {randomUUID}=require('node:crypto');
const FORMAT='declaration-history-v1';
// Only server-resolved declarations use this representation. Legacy snapshots
// stay inline. The archive lives outside shared state and is never client input.
function archiveHistory(game,snapshot){
 if(!Array.isArray(snapshot.previousInteractionEvents))return snapshot;
 const id=randomUUID();
 (game.declarationRollbackArchives ||= {})[id]={format:FORMAT,events:snapshot.previousInteractionEvents};
 const {previousInteractionEvents,...rest}=snapshot;
 return {...rest,previousInteractionEventsRef:{format:FORMAT,id}};
}
function resolve(game,snapshot){
 const ref=snapshot?.previousInteractionEventsRef;
 if(!ref)return structuredClone(snapshot);
 const archive=ref.format===FORMAT && Object.hasOwn(game.declarationRollbackArchives || {},ref.id)
  ? game.declarationRollbackArchives[ref.id] : null;
 if(!archive || archive.format!==FORMAT || !Array.isArray(archive.events))throw Error('Declaration rollback history is missing or invalid.');
 const {previousInteractionEventsRef,...rest}=snapshot;
 return {...structuredClone(rest),previousInteractionEvents:structuredClone(archive.events)};
}
module.exports={archiveHistory,resolve,FORMAT};
