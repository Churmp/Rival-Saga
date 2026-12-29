'use strict';
const assert=require('node:assert/strict');
const {protagonist,now}=require('./save-the-day-fixture');
const {passAll}=require('./referee-response-fixture');
const reload=g=>JSON.parse(JSON.stringify(g));
const done=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const open=g=>g.state.interactionEvents.find(e=>e.status==='open');
function resolve(g){
  const e=open(g),ready=passAll(g,e.id);
  return done(require('../referee-resolution-command').apply(ready,{activityId:e.id,promptId:'event:'+e.id,
    playerId:e.actorPlayerId,requestId:'resolve-'+e.id,expectedVersion:ready.version},now));
}
function reward(gate='chaos',rank=4,slice='new-world-order',choices=[],setup=()=>{}){
  const g=require('./pandaemonium-test-fixture').fixture(gate,rank,slice);
  g.state.players.forEach((p,i)=>p.balance=[1000,10115,5000][i]);
  g.state.seriesOrder=['Kanto'];
  setup(g.state,g);
  return done(require('../victory-road-rewards').execute(g,'a',{command:'claim',playerId:'a',
    rollId:g.victoryRoad.rolls[0].id,choices,expectedVersion:g.version,requestId:'claim'},now));
}
function restrict(){
  return reward('control',2,'restriction-order',[{speciesName:'Abra'},{speciesName:'Mew'}],s=>{
    for(const trainerId of ['b','c'])for(const name of ['Abra','Mew'])
      s.pokemonRecords.push({id:trainerId+name,trainerId,name,status:'Active',rosterType:'Active'});
  });
}
function teleport(g){
  g.state.players.find(p=>p.id==='b').inventory.push({id:'reply',name:'Teleport',type:'TOKEN',tokenDefinitionId:'teleport'});
  const priority=require('../referee-priority'),activityId=open(g).id;
  for(let i=0;i<8;i++){
    const e=open(g),step=priority.currentInteractionPromptStep(e),p=priority.ensureInteractionPromptPriority(e,step,g.state);
    const args={activityId,promptId:step.id,playerId:p.currentPriorityPlayerId,expectedVersion:g.version};
    if(args.playerId==='b'){
      g=passAll(done(require('../referee-response-command').apply(g,{...args,inventoryRecordId:'reply',requestId:'teleport'},now)));
      const promptId=priority.currentInteractionPromptStep(open(g)).id;
      return done(require('../referee-response-resolution').apply(g,{...args,promptId,requestId:'response',expectedVersion:g.version},now));
    }
    g=done(require('../referee-pass-command').apply(g,{...args,requestId:'pass-'+g.version},now));
  }
  throw Error('Missing response priority.');
}
function delayed(g,setup=()=>{}){
  g=resolve(teleport(g));
  g.state.gym=2;
  g.state.phaseState={'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}};
  protagonist(g.state,'c');
  setup(g.state);
  require('../referee-teleport').settle(g,{log:[]},now);
  return reload(g);
}
module.exports={reward,resolve,restrict,delayed,teleport};
