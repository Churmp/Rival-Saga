'use strict';
const {cast}=require('./actor-weather-fixture');
const {room,open}=require('./actor-collector-fixture');
const {encounterCopy,send,done}=require('./protagonist-performance-fixture');
const ability='ranger.encounter-expert',roll=require('../route-roll-commands');
const route=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
const result=g=>route(g).encounterResults.find(r=>r.playerId==='b');
const opportunity=g=>route(g).pendingEncounterOpportunities.find(o=>o.playerId==='b');
const choices=g=>opportunity(g).explorerCandidates||result(g).dejaVu?.options||[result(g).revisions.at(-1)];
const option=g=>require('../class-encounter-expert').offers(g,'b')[0];
function staged(kind='single'){
  if(kind==='quick')return encounterCopy('explorer',true);
  let g=room(null);
  g.state.players[0].trainerClass=g.state.classStateByPlayerId.a.className='Actor';
  if(kind==='explorer')g.state.modifierInstances=[{id:'luck',gymKey:'Kanto:G3',status:'active',modifierId:'explorers-luck'}];
  g=open(cast(g,ability,'b'));
  if(kind==='deja'){
    g.state.players[1].perks=['Déjà Vu'];
    g.state.pokemonRecords[0].name=result(g).revisions[0].displayName;
    g=done(send(g,'duplicate-reroll',{actionId:option(g).actionId},'b',roll));
  }
  return g;
}
module.exports={staged,choices,opportunity,result,option,ability,roll};
