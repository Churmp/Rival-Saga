'use strict';
const {done,fixture,send}=require('./protagonist-performance-fixture');
const {now}=require('./save-the-day-fixture');
const gymId='Kanto:G3';
const pair='parasol-lady.forecast-pairing',transfer='parasol-lady.forecast-transfer';

function actor(ability=pair){
  const g=require('./class-elemental-fixture')('Actor',3);
  g.state.players[0].balance=15000;
  const phase=g.state.phaseState[gymId];
  g.state.currentPhase=g.state.phase='start';
  g.state.phaseState[gymId]={currentPhase:'start',flowState:'preGym'};
  const cast=done(send(g,'casting-call',{gymId,abilityId:ability}));
  cast.state.currentPhase=cast.state.phase='battle';
  cast.state.phaseState[gymId]=phase;
  return cast;
}
function buy(g,id,mon,ability=false){
  const {instanceId}=require('../class-forecast-pairing').view(g,id);
  return done(send(g,'forecast-pairing',{gymId,instanceId,pokemonId:mon,
    ...(ability?{kind:'ability',name:'Drizzle'}:{kind:'move',name:'Rain Dance'})},id));
}
function end(g){
  g.state.phase=g.state.currentPhase='shop';
  g.state.phaseState[gymId]={currentPhase:'shop',flowState:'endGym'};
  return g;
}
function withBreeder(g){
  const s=g.state;
  s.players.push({id:'rescue',name:'Breeder',siteUserId:'shelter',trainerClass:'Breeder',trainerClassInstanceId:'breeder',inventory:[]});
  s.classStateByPlayerId.rescue={instanceId:'breeder',className:'Breeder'};
  g.members.push({userId:'shelter',role:'player'});
  return g;
}
function ready(){
  let g=actor(transfer);
  require('./double-major-test-fixture')(g.state,'a','Parasol Lady');
  g=buy(buy(g,'a','mon0'),'a','mon1',true);
  return end(g);
}
function immediate(mode='quick',shelter=false){
  let g=fixture('Parasol Lady','battle',mode==='quick');
  const s=g.state;
  for(const p of s.players)p.balance=15000;
  const roster=require('./class-elemental-fixture')('Parasol Lady',3).state.pokemonRecords;
  s.pokemonRecords=[...roster,...roster.map(p=>({...p,id:'my-'+p.id,trainerId:'b'}))];
  s.teambuilder={buildsByPlayerId:{a:[],b:[]}};
  if(mode==='quick')require('../class-actor-roles').replace(s,'b','professor.research-mentor',false,'casting:original');
  require('./double-major-test-fixture')(s,'b','Parasol Lady');
  for(const p of s.players)require('../team-rule-context').syncOwnershipLists(s,p.id);
  for(const id of ['a','b']){
    const prefix=id==='a'?'':'my-';
    g=buy(buy(g,id,prefix+'mon0'),id,prefix+'mon1',true);
  }
  end(g);
  if(shelter)withBreeder(g);
  const offer=require('../class-forecast-pairing').transferOptions(g,'a');
  return done(send(g,'forecast-transfer',{gymId,instanceId:offer.instanceId,selectionId:offer.legalIds[0],pokemonId:'mon2'}));
}
module.exports={actor,buy,ready,withBreeder,immediate,pair,transfer,gymId,now};
