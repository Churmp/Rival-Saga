'use strict';
const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
function fixture(){
 const state={series:'Kanto',gym:3,currentPhase:'battle-results',phaseState:{'Kanto:G3':{currentPhase:'battle-results',flowState:'victoryRoad'}},log:[],pokemonRecords:[],
  gymResults:[{id:'results',key:'Kanto:G3',series:'Kanto',gym:3,finalizedAt:'now',placements:[{playerId:'a',rank:4}]}],
  players:[{id:'a',name:'A',siteUserId:'actor',inventory:[],balance:0},{id:'b',name:'B',siteUserId:'rival',inventory:[],balance:0}],
  v2:{routeEncounterBySeriesId:{Kanto:engine.createV2RouteSeriesState({seriesId:'Kanto',seed:'before',pokemonCatalog:require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog})}}};
 return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor'},{userId:'rival'}],state,victoryRoad:{rolls:[{id:'roll',playerId:'a',series:'Kanto',gym:3,resultId:'results',placement:4,gateId:'chaos',sliceId:'migration',sliceAcceptedAt:'now',catalogRevision:require('../victory-road-catalog').revision,rewardStatus:'pending',stage:'reward-pending'}],entitlements:[{id:'roll',playerId:'a',series:'Kanto',gym:3,resultId:'results',placement:4,status:'started'}],events:[{rollId:'roll',type:'victory-road-slice-selected',sliceId:'migration'}]}};
}
module.exports=fixture;
