'use strict';
const {fixture,send,done,encounterCopy}=require('./protagonist-performance-fixture');
const api=require('../route-action-commands'),wheel=require('../class-collector-wheel');
const type='collector.type-collector',chain='collector.collector-wheel';
function room(ability=type){
  const g=fixture('Collector','action',true),s=g.state;
  s.v2=require('./premium-route-fixture')().state.v2;
  const r=s.v2.routeEncounterBySeriesId.Kanto.routes[0];
  r.suppressions=[];
  r.residents=['Squirtle','Poliwag','Seel','Krabby','Horsea','Magikarp'].map(name=>({
    displayName:name,speciesId:name.toLowerCase(),residentId:name,types:['Water'],primaryType:'Water',
    permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:r.routeId
  }));
  s.pokemonRecords=[{id:'bmon',trainerId:'b',name:'Psyduck',rosterType:'Active',status:'Active'}];
  require('../team-rule-context').syncOwnershipLists(s,'b');
  require('../provisional-declaration-runtime').actionGymState(s).turnOrderPlayerIds=['b','a','c'];
  if(ability)require('../class-actor-roles').replace(s,'b',ability,false,'casting:collector');
  return g;
}
const action=(g,c,fields)=>send(g,c,fields,'b',api);
const open=g=>done(action(g,'explore',{routeNumber:1}));
const root=g=>g.state.v2.actionPhaseBySeriesId.Kanto.actions[0];
const acquire=(g,actionId=root(g).actionId)=>action(g,'acquire',{actionId});
function browser(mode){
  if(mode==='quick')return encounterCopy('collector',true);
  if(mode==='wheel-start'){
    const g=room(chain);
    g.collectorWheelReplay=browser('wheel').collectorWheelReplay;
    return g;
  }
  const g=open(room(mode==='wheel'?chain:type));
  if(mode==='wheel'){
    const key=wheel.origin(g.state,root(g));
    g.collectorWheelReplay={[JSON.stringify([key,1])]:true,[JSON.stringify([key,2])]:false};
  }
  return g;
}
const appraise='collector.appraise-collection',showcase='collector.team-showcase';
function appraisalRoom(mode='cash'){
  const {cast}=require('./actor-weather-fixture');
  let g=fixture('Collector','action',true);
  const s=g.state;
  s.pokemonRecords=s.players.map(p=>({id:p.id+'mon',trainerId:p.id,name:'Pikachu',status:'Active',rosterType:'Active'}));
  s.rosterAcquisitions=s.pokemonRecords.map(p=>({playerId:p.trainerId,pokemonId:p.id,decisionId:'get-'+p.id,
    types:['Electric'],species:'pikachu',series:s.series,gym:s.gym,phase:'action',rewardKeys:[]}));
  for(const p of s.players)require('../team-rule-context').syncOwnershipLists(s,p.id);
  g=cast(g,mode==='quick'||mode==='steal'?type:appraise,'b');
  if(mode==='quick'||mode==='steal')return done(send(g,'appraise-collection',{sourceId:'primary',owner:'c',pokemonId:'cmon',
    choice:mode==='quick'?'cash':'silencing-curse'}));
  if(mode==='shield')require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'amon'},
    {series:'Kanto',gym:3,makeId:()=>'shield'});
  return g;
}
function showcaseRoom(count=20){
  const g=require('./actor-weather-fixture').cast(require('./class-elemental-fixture')('Actor'),showcase);
  for(let i=1;i<count;i++)g.state.pokemonRecords.push({id:'member'+i,trainerId:'a',name:'Pikachu',status:'Active',rosterType:'Active'});
  Object.assign(g.state.teambuilder.buildsByPlayerId.a[0].slots[0],{moves:['Scratch'],ability:'Blaze'});
  require('../team-rule-context').syncOwnershipLists(g.state,'a');
  return g;
}
module.exports={room,open,root,action,acquire,browser,type,chain,appraise,showcase,appraisalRoom,showcaseRoom};
