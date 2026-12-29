'use strict';
const now='2026-12-20T12:00:00Z';
function fixture(role=false){
  const g=require('./prop-juggle-fixture')(),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Actor';
  if(role)require('../class-actor-roles').replace(s,'aroma','juggler.prop-juggle',false,'casting:test');
  return g;
}
function send(g,fields,playerId='aroma',user=g.state.players.find(p=>p.id===playerId).siteUserId){
  return require('../player-team-commands').execute(g,user,{playerId,expectedVersion:g.version,requestId:'prop'+g.version,...fields},now);
}
function declare(g,player='ninja'){
  return send(g,{command:'juggle',ability:'prop-juggle',slotIds:['slot:'+(player==='ninja'?'aroma':'ninja')+':0','slot:third:0']},player);
}
function settle(g){
  const e=g.state.interactionEvents.at(-1),ready=require('./referee-response-fixture').passAll(g,e.id);
  const promptId=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents.at(-1)).id;
  return require('../referee-resolution-command').apply(ready,{activityId:e.id,promptId,playerId:e.actorPlayerId,requestId:'resolve'+g.version,expectedVersion:ready.version},now);
}
module.exports={fixture,declare,send,settle,now};
