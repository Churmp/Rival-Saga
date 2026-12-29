'use strict';
module.exports=function fixture(token='iron-ball-curse'){
  const g=require('./rookie-interference-fixture')(),s=g.state,e=s.interactionEvents[0],r=s.tokenConsumptions[0];
  s.players[1].trainerClass=s.classStateByPlayerId.b.className='Juggler';
  s.phase=s.currentPhase=e.phase='battle';
  s.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};
  const name=require('../token-effect-contract').definitionFor(token).name;
  Object.assign(e.payload,{tokenId:token,tokenName:name});
  Object.assign(r,{tokenDefinitionId:token,tokenName:name});
  Object.assign(r.inventoryItem,{tokenDefinitionId:token,name});
  e.title=name;e.targetPlayerId='b';
  g.activity=[structuredClone(e)];
  return g;
};
