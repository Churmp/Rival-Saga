'use strict';
const assert=require('node:assert/strict');
const {fixture,reload}=require('./protagonist-performance-fixture');
const opening=require('../opening-flow-commands'),forecast=require('../class-open-forecast');
const selection=require('../modifier-selection'),adapters=require('../opening-modifier-adapters');
const {providers}=adapters,now='2026-12-22T18:00:00Z',gymKey='Kanto:G3';
const noRoll=()=>{throw Error('Unexpected roll');};
function request(g,command,playerId,instanceId){
  return {command,requestId:'forecast-'+g.version,gymKey,expectedVersion:g.version,instanceId,playerId};
}
function step(g,command,playerId,instanceId,random=noRoll){
  const user=playerId?g.state.players.find(p=>p.id===playerId).siteUserId:'host';
  const input=request(g,command,playerId,instanceId),before=structuredClone(g);
  const result=opening.execute(g,user,input,{now,random});
  assert.deepEqual(g,before);
  assert.ok(result.ok,result.reason);
  const next=reload(result.game);
  next.version=g.version+1;
  assert.equal(opening.execute(next,user,input,{now,random:noRoll}).duplicate,true);
  return next;
}
function rolled(quick,setup){
  const game=fixture('Parasol Lady','start',quick),s=game.state;
  s.phaseState[gymKey]={currentPhase:'start',flowState:'gymStart'};
  s.modifierInstances=[];
  setup?.(game);
  const generation=selection.create({id:'opening',gameId:game.id,series:s.series,gym:s.gym,context:adapters.context(s),now});
  const flow=game.openingFlowLedger={id:'opening',order:s.players.map(p=>p.id),profile:'weighted',stage:'modifiers',gymKey,generation,history:[],receipts:[]};
  forecast.prepare(flow,s);
  for(const modifierId of ['event-surge','token-drop']){
    const def=selection.catalog.entries.find(d=>d.id===modifierId);
    const parameters=selection.assess(def,flow.generation,providers).legalParameters[0];
    const index=flow.generation.instances.length;
    flow.generation=selection.selectSaved(flow.generation,{modifierId,parameters,instanceId:'slot'+index,providers,now});
    flow.generation.instances[index].source='natural';
  }
  const g=step(game,'advance',null,null,()=>0.99);
  return step(g,'forecast-roll','a','slot0',()=>0.4);
}
const ready=quick=>step(rolled(quick),'forecast-keep','a','slot0');
module.exports={now,request,step,rolled,ready};

const native=require('../class-screech-route'),actors=require('../class-actor-response');
const {send,done,settle}=require('./protagonist-performance-fixture');
const offers=g=>actors.offers(g,g.state.players[2].id).filter(o=>o.abilityId==='guitarist.screech');
function players(game,quick){
  const s=game.state,p=s.players[2],target=s.players.find(p=>p.trainerClass==='Guitarist');
  p.siteUserId='other';
  game.members=[{userId:'host',role:'owner'},...s.players.map(p=>({userId:p.siteUserId,role:'player'}))];
  if(quick){
    p.trainerClass='Actor';
    p.trainerClassInstanceId='copy-actor';
    s.classStateByPlayerId[p.id]={className:'Actor',instanceId:p.trainerClassInstanceId,spotlight:2};
  }else{
    require('./save-the-day-fixture').protagonist(s,p.id);
    (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.unshift({
      id:'support',type:'undoSupportingCast',status:'available',playerId:p.id,targetPlayerId:target.id,
      instanceId:p.trainerClassInstanceId,series:s.series,gym:s.gym});
  }
  return game;
}
function pick(g,playerId,indices){
  const row=native.view(g,playerId)[0];
  return done(send(g,row.owner?'route-screech-owner':'route-screech-select',{...row,indices},playerId));
}
function screech(type='routeFixture',quick=false,improved=false,setup){
  const base=typeof type==='string'?require('./screech-fixture')[type]('test',{},['owner','guitarist','other']):type;
  let g=players(base,quick);
  setup?.(g);
  const singer=g.state.players.find(p=>p.trainerClass==='Guitarist').id;
  const row=native.view(g,singer)[0];
  assert.ok(row,'expected eligible native roll');
  g=done(send(g,improved?'route-improved-screech':'route-screech',row,singer));
  assert.deepEqual(offers(g),[]);
  g=settle(g);
  assert.deepEqual(offers(g),[]);
  g=pick(g,singer,improved?[0,2]:[1]);
  if(improved&&native.view(g,'ninja')[0]?.owner){
    assert.deepEqual(offers(g),[]);
    g=pick(g,'ninja',[2]);
  }
  return g;
}
Object.assign(module.exports,{offers,pick,screech,players});

function rebrandStep(g,command,playerId,indices=[]){
  const session=g.state.classAcquisitions[0];
  return done(send(g,command,{sessionId:session.id,revision:session.rolls.length,indices,
    eventId:session.screechUses?.at(-1)?.eventId},playerId,require('../rebrand-acquisition')));
}
function rebrand(quick){
  let g=players(require('./screech-fixture').fixture('screech-class'),quick);
  g=settle(rebrandStep(g,quick?'screech':'improved-screech','aroma'));
  assert.deepEqual(offers(g),[]);
  g=rebrandStep(g,'screech-select','aroma',quick?[2]:[0,2]);
  if(!quick){
    assert.deepEqual(offers(g),[]);
    g=rebrandStep(g,'screech-owner','ninja',[0]);
  }
  return g;
}
Object.assign(module.exports,{rebrandStep,rebrand});
