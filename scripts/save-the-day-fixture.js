'use strict';
const F=require('./referee-response-fixture'),root=require('../referee-resolution-command'),choice=require('../class-presence-choice');
const now='2026-12-21T21:00:00Z';
function protagonist(s,id,count=3,credited=[]){
  const p=s.players.find(p=>p.id===id);
  Object.assign(p,{trainerClass:'Protagonist',trainerClassInstanceId:'pro-'+id});
  (s.classStateByPlayerId||={})[id]={className:'Protagonist',instanceId:'pro-'+id,
    fame:{gymKey:'Kanto:G1',current:count,max:5,credited,risingStar:false}};
}
function fixture(token='common-candy',saver='c'){
  const g=F.undeclaredFixture(),s=g.state,e=s.interactionEvents[0];
  g.members=[{userId:'host',role:'owner'}];
  for(const p of s.players){
    p.siteUserId='user-'+p.id;p.balance=5000;p.badgePoints=10;
    g.members.push({userId:p.siteUserId,role:'player'});
  }
  protagonist(s,saver);
  e.targetPlayerId='b';
  Object.assign(e.payload,{tokenId:token,tokenName:token,targetPokemonId:'abra',targetPlayerId:'b',speciesName:'Abra'});
  s.tokenConsumptions[0].tokenDefinitionId=token;s.tokenConsumptions[0].inventoryItem.tokenDefinitionId=token;
  return g;
}
function start(g){
  const ready=F.passAll(g);
  return root.apply(ready,{requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version},now);
}
function input(g,recipientId='b',playerId='c'){
  return {kind:'save-the-day',activityId:'root',playerId,recipientId,requestId:'save-'+playerId,expectedVersion:g.version};
}
module.exports={start,input,fixture,protagonist,choice,now};
