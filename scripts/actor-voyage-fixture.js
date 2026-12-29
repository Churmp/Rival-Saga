'use strict';
const {cast,gymId}=require('./actor-weather-fixture');
const {fixture,done,reload,send}=require('./protagonist-performance-fixture');
const api=require('../route-action-commands');
const sea='sailor.life-on-the-seas',island='sailor.treasure-island';
const now='2026-12-22T23:05:00Z';
function room(role=sea){
  const g=fixture('Actor','action',true),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.b.className='Scientist';
  s.players.pop();
  s.phaseState[gymId]={currentPhase:'action',flowState:'action'};
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
  const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  const routes=engine.createV2RouteSeriesState({pokemonCatalog:catalog,seriesId:s.series});
  routes.routes[0].residents=routes.routes[0].residents.filter(p=>p.types.includes('Normal'));
  s.v2={routeEncounterBySeriesId:{Kanto:routes}};
  s.players[0].inventory=[{id:'extra',name:'Extra Encounter Token',type:'TOKEN',tokenDefinitionId:'extra-encounter-token'}];
  if(role===island)s.players[0].inventory.push(...['Silk Scarf','Splash Plate','Flame Plate','Sky Plate','Pixie Plate','Flame Plate'].map((name,i)=>({name,id:'p'+i,type:'ITEM'})));
  return cast(g,role);
}
const route=(g,command,fields={},user='alice')=>api.execute(g,user,{command,playerId:'a',requestId:'route-'+g.version,expectedVersion:g.version,...fields},now);
const step=(...args)=>done(route(...args));
const explore=(g,extra=false)=>extra?step(g,'extra-encounter',{routeNumber:1,tokenId:'extra'}):step(g,'explore',{routeNumber:1});
const op=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities.at(-1);
const result=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults.at(-1);
const draw=(g,heading='Normal')=>step(g,'draw',{opportunityId:op(g).opportunityId,heading});
const acquire=g=>step(g,'acquire',{actionId:op(g).source.actionId||op(g).source.operationId});
const discover=(g,plateIds=['p0','p1','p2'])=>send(g,'island-discover',{instanceId:'primary',gymId,plateIds});
function claim(g,id='a'){
  const {instanceId,islandId,options}=require('../class-sailor-island').view(g,id);
  return send(g,'island-claim',{instanceId,gymId,islandId,speciesId:options[0].id},id);
}
function passage(){
  const g=draw(explore(room()));
  require('../class-actor-roles').replace(g.state,'a',island,false,'spotlight:followup');
  return g;
}
module.exports={passage,room,sea,island,now,gymId,done,reload,send,route,step,explore,op,result,draw,acquire,discover,claim};
