'use strict';
const {protagonist,now}=require('./save-the-day-fixture');
const {done}=require('./protagonist-performance-fixture');
const teams=require('../player-team-commands');
const assert=require('node:assert/strict');
function fixture(mode,name){
  let g=name==='Mystic'?require('./emergency-escape-fixture')():require('./smoke-bomb-fixture')();
  const s=g.state;
  Object.assign(s.players[1],{trainerClass:name,trainerClassInstanceId:'source'});
  s.classStateByPlayerId.b={className:name,instanceId:'source'};
  s.pokemonRecords.push({id:'mine',name:'Eevee',trainerId:'c',status:'Active',rosterType:'Active'});
  if(mode==='quick'){
    Object.assign(s.players[2],{trainerClass:'Actor',trainerClassInstanceId:'actor'});
    s.classStateByPlayerId.c={className:'Actor',instanceId:'actor',spotlight:2};
  }else{
    protagonist(s,'c');
    // Choose the actual response owner at Gym Start before importing the open root.
    const start={...g,state:{...s,currentPhase:'start',phase:'start',liveTable:{},interactionEvents:[],
      phaseState:{'Kanto:G1':{currentPhase:'start',flowState:'preGym'}}},activity:[]};
    g=done(teams.execute(start,'third',{command:'supporting-cast',gymId:'Kanto:G1',playerId:'c',targetPlayerId:'b',
      expectedVersion:start.version,requestId:'choose'},now));
    g.state={...s,log:g.state.log};
    g.activity=structuredClone(s.interactionEvents);
    assert.equal(require('../class-supporting-cast').choice(g,'c').targetPlayerId,'b');
  }
  return g;
}

function resolveThreat(g){
  return require('../referee-resolution-command').apply(g,{activityId:'root',playerId:'a',promptId:'event:root',
    requestId:'resolve-'+g.version,expectedVersion:g.version},now);
}
function release(g,id='b',choice='release',copyMode){
  const c={command:'contingency-protocol',activityId:'root',playerId:id,choice,fusionId:id==='b'?'abra':'mine',
    pokemonId:id+'donor',copyMode,requestId:'sac-'+g.version,expectedVersion:g.version};
  return require('../roster-commands').execute(g,g.state.players.find(p=>p.id===id).siteUserId,c,now);
}
function sharedThreat(mode,first='release',breeder=false){
  const g=fixture(mode,'Scientist'),s=g.state;
  if(breeder){
    Object.assign(s.players[0],{trainerClass:'Breeder',trainerClassInstanceId:'breed'});
    s.classStateByPlayerId.a={className:'Breeder',instanceId:'breed'};
  }
  const root=require('./referee-response-fixture').undeclaredFixture();
  s.interactionEvents=root.state.interactionEvents;
  g.activity=root.activity;
  s.tokenConsumptions=root.state.tokenConsumptions;
  for(const p of s.pokemonRecords.filter(p=>['abra','mine'].includes(p.id))){
    p.name='Abra';p.fusionHistory={role:'host'};
    s.pokemonRecords.push({id:p.trainerId+'donor',name:'Ditto',trainerId:p.trainerId,status:'Active',rosterType:'Active'});
  }
  const ready=require('./referee-response-fixture').passAll(g);
  const offered=done(resolveThreat(ready));
  assert.equal(offered.state.interactionEvents[0].payload.protocolPending?.playerId,'b');
  return done(release(offered,'b',first));
}
module.exports={fixture,sharedThreat,resolveThreat,release};
