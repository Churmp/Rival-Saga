'use strict';
const assert=require('node:assert/strict');
const {passAll}=require('./referee-response-fixture');

module.exports = redirect;
module.exports.juggleDeclaration=function(ability){
  const game=require('./type-package-training-fixture')(true),s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Juggler';
  s.players[1].trainerClass=s.classStateByPlayerId.b.className='Youngster';
  s.players.push({id:'c',name:'Third',inventory:[]});
  s.pokemonRecords[0].trainerId=s.pokemonRecords[2].trainerId='b';
  s.pokemonRecords[1].trainerId=s.pokemonRecords[3].trainerId='c';
  for(const p of s.players)require('../team-rule-context').syncOwnershipLists(s,p.id);
  s.rosterAcquisitions=s.pokemonRecords.slice(0,3).map(p=>({playerId:p.trainerId,pokemonId:p.id,series:s.series,gym:s.gym,phase:'action',rewardKeys:[]}));
  const declared=require('../class-juggle').execute(game,'alice',{playerId:'a',ability,requestId:'juggle',expectedVersion:game.version,pokemonIds:['p0','p1']});
  assert.ok(declared.ok,declared.error);
  return declared.game;
};
module.exports.encoreDeclaration=function(otherSoundUsers=['n-2'],setup=()=>{}){
  const g=require('./class-d-payout-fixture').fixture(),s=g.state;
  s.players[0].siteUserId='owner';
  g.members=[{userId:'owner',role:'player'}];
  require('./double-major-test-fixture')(s,'ninja','Guitarist');
  Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  s.classStateByPlayerId.aroma={className:'Youngster',instanceId:'young'};
  for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='third'?9:1}];
  setup(g);
  const result=require('../class-encore-training').execute(g,'owner',{requestId:'encore',playerId:'ninja',expectedVersion:g.version,
    pokemonId:'n-1',rewardKind:'move',reward:'Boomburst',usedMove:'Growl',otherSoundUsers});
  assert.ok(result.ok,result.error);
  const event=result.game.state.interactionEvents[0];
  if(!event||event.promptPriority['event:'+event.id].currentPriorityPlayerId!=='ninja')return result.game;
  const pass=require('../referee-pass-command').apply(result.game,{activityId:event.id,promptId:'event:'+event.id,
    requestId:'pass',expectedVersion:result.game.version,playerId:'ninja'});
  assert.ok(pass.ok,pass.error);
  return pass.game;
};
module.exports.labDeclaration=function(){
  const game=require('./type-package-training-fixture')(true),s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Scientist';
  s.players[1].trainerClass=s.classStateByPlayerId.b.className='Youngster';
  s.pokemonRecords[3].fusionHistory={role:'host'};
  const declared=require('../class-scientist-lab').execute(game,'alice',{playerId:'a',requestId:'lab',expectedVersion:game.version,hostId:'p0',donorId:'p1'});
  assert.ok(declared.ok,declared.error);
  return declared.game;
};
module.exports.perkDeclaration=function(perkId){
  const theft=perkId==='team-rocket',phase=theft?'battle-results':'action';
  const g={version:1,members:[{userId:'alex',role:'owner'}],state:{
    series:'Kanto',gym:2,currentPhase:phase,phaseState:{'Kanto:G2':{currentPhase:phase,...(theft?{flowState:'gymPayout'}:{})}},
    gymResults:theft?[{id:'win',series:'Kanto',gym:2,finalizedAt:'now',placements:[{playerId:'a',rank:1},{playerId:'b',rank:2}]}]:[],
    players:['a','b','c'].map(id=>({id,name:id,siteUserId:id==='a'?'alex':id,balance:2000,inventory:[],
      perks:id==='a'?[theft?'Team Rocket':require('../perk-development-rules').names[perkId]]:[],
      seriesPerformance:[{label:'Kanto',sagaPoints:id==='c'?10:1}]})),
    classStateByPlayerId:{b:{className:'Youngster',instanceId:'young'}},
    pokemonRecords:['original','replacement','leader','ineligible'].map((id,i)=>({id,name:'Abra',status:'Active',rosterType:'Active',
      naturalTier:'Ultra',trainerId:i===2?'c':(i===3)!==theft?'b':'a'}))}};
  Object.assign(g.state.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  const opened=require('../perk-commands').execute(g,'alex',{playerId:'a',expectedVersion:1,requestId:'open',targetPokemonId:'original',
    ...(theft?{command:'declare-team-rocket'}:{command:'declare-development-perk',perkId,trait:perkId==='cool-ability'?'Levitate':'Ice Beam',
      assignmentId:perkId==='coaching'?'':'legacy-perk:a:'+perkId})},'now');
  assert.ok(opened.ok,opened.error);
  if(theft)return opened.game;
  const event=opened.game.state.interactionEvents[0];
  const passed=require('../referee-pass-command').apply(opened.game,{activityId:event.id,promptId:'event:'+event.id,
    playerId:'a',requestId:'pass',expectedVersion:opened.game.version});
  assert.ok(passed.ok,passed.error);
  return passed.game;
};
module.exports.wickedDeclaration=function(fusion){
  const g=fusion?require('./shard-fusion-fixture')('wicked'):require('./rookie-interference-fixture')();
  const s=g.state;
  s.pokemonRecords.push({id:'replacement',name:'Blastoise',currentSpecies:'Blastoise',trainerId:'c',status:'Active',rosterType:'Active'});
  if(fusion){
    g.latestCompletedBattleTargets.pokemonIds.push('replacement');
    const result=require('../class-shard-fusion').execute(g,'ninja',{command:'fusion-wicked',requestId:'wicked',pokemonId:'abra',playerId:'b',expectedVersion:g.version});
    assert.ok(result.ok,result.error);
    return result.game;
  }
  const event=s.interactionEvents[0],spent=s.tokenConsumptions[0];
  Object.assign(s.pokemonRecords[0],{name:'Charizard',currentSpecies:'Charizard'});
  Object.assign(event.payload,{tokenId:'wicked-blow',tokenName:'Wicked Blow'});
  Object.assign(spent,{tokenDefinitionId:'wicked-blow',tokenName:'Wicked Blow'});
  Object.assign(spent.inventoryItem,{tokenDefinitionId:'wicked-blow',name:'Wicked Blow'});
  g.latestCompletedBattleTargets={series:'Kanto',gym:1,previewRequestId:'prior',pokemonIds:['abra','replacement']};
  require('../wicked-blow-runtime').bind(g,event);
  return g;
};
module.exports.releaseDeclaration=function(scrap){
  const g=scrap?require('./scrap-metal-fixture')(require('./class-d-payout-fixture').fixture()):
    require('./mystic-shrine-fixture').action('rookie');
  g.state.players[0].siteUserId='owner';
  if(!scrap)require('./double-major-test-fixture')(g.state,'ninja','Plasma Grunt');
  const api=scrap?require('../class-scrap-metal'):require('../class-mass-liberation');
  const result=api.declare(g,'owner',{playerId:'ninja',requestId:'declare',expectedVersion:g.version,
    pokemonIds:scrap?['a-1']:['a-1','a-2']});
  assert.ok(result.ok,result.error);
  return result.game;
};

function redirect(game,originalId,replacementId,invalidIds=[],playerId='b'){
  const state=game.state,event=state.interactionEvents[0];
  Object.assign(state.players.find(p=>p.id===playerId),{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  (state.classStateByPlayerId||={})[playerId]={className:'Youngster',instanceId:'young'};
  if(event.sourceType!=='perk-activation'&&!['scientist-lab','encore-training'].includes(event.payload.classAbility))
    for(const p of state.players)p.seriesPerformance=[{label:state.series,sagaPoints:p.id===event.actorPlayerId?5:1}];
  const offer=require('../class-rookie-response').offer(game,event,playerId);
  assert.ok(offer);
  const command={activityId:event.id,promptId:offer.promptId,playerId,classAbility:'rookie-interference',
    originalId,replacementId,requestId:'replace',expectedVersion:game.version};
  const declare=require('../referee-response-command');
  for(const id of invalidIds)assert.equal(declare.apply(game,{...command,replacementId:id}).ok,false,id);
  const result=declare.apply(game,command);
  assert.ok(result.ok,result.error);
  assert.ok(declare.apply(result.game,command).duplicate);
  const pending=passAll(JSON.parse(JSON.stringify(result.game)));
  const changed=require('../referee-response-resolution').apply(pending,{...command,promptId:result.response.promptStepId,
    expectedVersion:pending.version,requestId:'redirect'});
  assert.ok(changed.ok,changed.error);
  const saved=JSON.parse(JSON.stringify(changed.game));
  assert.deepEqual(saved.state.interactionEvents[0].payload.rewardCommitment,event.payload.rewardCommitment);
  return saved;
}
