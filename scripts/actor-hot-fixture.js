'use strict';
function fixture(multi=true){
  const game=require('./hot-potato-fixture')(multi?'foresight-curse':'iron-ball-curse'),s=game.state;
  game.members=[{userId:'host',role:'owner'},...s.players.map(p=>({userId:p.id,role:'player'}))];
  for(const p of s.players){p.siteUserId=p.id;p.balance=10000;}
  const id=multi?'c':'b',actor=s.players.find(p=>p.id===id);
  Object.assign(actor,{trainerClass:'Actor',trainerClassInstanceId:'actor'});
  s.classStateByPlayerId[id]={instanceId:'actor',className:'Actor'};
  if(!multi)require('../class-actor-roles').replace(s,id,'juggler.hot-potato',false,'casting:test');
  else{
    for(const name of ['Eevee','Snorlax','Togepi','Sneasel'])s.pokemonRecords.push({id:name,name,trainerId:'c',status:'Active',rosterType:'Active'});
    const ids=['other-a','abra','other-b','Eevee','Snorlax'];
    Object.assign(s.interactionEvents[0].payload,{targetPokemonId:ids[0],targetPokemonIds:ids,selectedRosterInstanceIds:ids,targetPlayerId:'a'});
  }
  game.activity=structuredClone(s.interactionEvents);
  game.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root','spent-root','a']),confirmedAt:'now'}};
  return game;
}
function declare(game){
  const r=require('../referee-response-command').apply(game,{requestId:'original',activityId:'root',playerId:'b',classAbility:'hot-potato',
    promptId:'event:root',originalId:'abra',replacementId:'Togepi',expectedVersion:game.version},new Date().toISOString());
  if(!r.ok)throw Error(r.error);
  let next=r.game;
  for(let i=0;i<3;i++){
    const e=next.state.interactionEvents[0],promptId=r.response.promptStepId;
    const playerId=e.promptPriority[promptId].currentPriorityPlayerId;
    if(playerId==='c')return next;
    const pass=require('../referee-pass-command').apply(next,{requestId:'pass-'+i,activityId:'root',playerId,promptId,expectedVersion:next.version});
    if(!pass.ok)throw Error(pass.error);
    next=pass.game;
  }
  throw Error('Actor never had priority.');
}
module.exports={fixture,declare};
