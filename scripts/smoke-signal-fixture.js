'use strict';
const assert=require('node:assert/strict');
function fixture(secondary=false){
 const g=require('./referee-response-fixture').undeclaredFixture(),s=g.state,e=s.interactionEvents[0],spent=s.tokenConsumptions[0];
 s.currentPhase='battle';s.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};e.phase='battle';
 Object.assign(s.players[0],{trainerClass:secondary?'Sage':'Firebreather',trainerClassInstanceId:'fire',siteUserId:'alice'});
 Object.assign(s.players[1],{siteUserId:'bob'});g.members=[{userId:'host',role:'owner'},{userId:'alice',role:'player'},{userId:'bob',role:'player'}];
 s.classStateByPlayerId={a:{className:s.players[0].trainerClass,instanceId:'fire'}};
 if(secondary)require('./double-major-test-fixture')(s,'a','Firebreather');
 Object.assign(e.payload,{tokenId:'flame-curse',tokenName:'Flame Orb',targetPokemonId:'abra',targetPlayerId:'b'});
 Object.assign(spent,{tokenDefinitionId:'flame-curse',tokenName:'Flame Orb'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'flame-curse',name:'Flame Orb'});
 return g;
}
function protect(g,id='abra'){
 const p=g.state.pokemonRecords.find(p=>p.id===id);
 g.state.lingeringStatuses.push({id:'protect:'+id,type:'substitute-attached',status:'active',targetPokemonId:id,targetPlayerId:p.trainerId,series:'Kanto',gym:1,payload:{blocksNextAffectingEffect:true}});
 return g;
}
function resolve(g){g=require('./referee-response-fixture').passAll(structuredClone(g));const e=g.state.interactionEvents[0],step=require('../referee-priority').currentInteractionPromptStep(e);
 const c={requestId:'resolve:'+g.version,activityId:e.id,promptId:step.id,playerId:step.actorPlayerId,expectedVersion:g.version};
 const r=require(step.kind==='event'?'../referee-resolution-command':'../referee-response-resolution').apply(g,c,'2026-12-12T23:00:00Z');assert.equal(r.ok,true,r.error);return r.game;
}
function respond(g,playerId,tokenId){
 const priority=require('../referee-priority');
 for(let i=0;i<10;i++){
  const e=g.state.interactionEvents[0],step=priority.currentInteractionPromptStep(e),turn=priority.ensureInteractionPromptPriority(e,step,g.state);
  if(turn.currentPriorityPlayerId===playerId){
   const id='response:'+g.version+':'+tokenId;g.state.players.find(p=>p.id===playerId).inventory.push({id,type:'TOKEN',tokenDefinitionId:tokenId,name:require('../token-notion-catalog').entries.find(e=>e.id===tokenId).name});
   const r=require('../referee-response-command').apply(g,{requestId:id,activityId:e.id,promptId:step.id,playerId,inventoryRecordId:id,expectedVersion:g.version});assert.equal(r.ok,true,r.error);return r.game;
  }
  const r=require('../referee-pass-command').apply(g,{requestId:'pass:'+g.version,activityId:e.id,promptId:step.id,playerId:turn.currentPriorityPlayerId,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;
 }
 throw Error('Response priority unavailable');
}
module.exports={fixture,protect,resolve,respond};
