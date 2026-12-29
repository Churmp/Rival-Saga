'use strict';
function fixture(kind='meta',secondary=false){
  const gym=kind==='meta'?1:2,key='Kanto:G'+gym;
  const game={id:'restriction-compensation',version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{
    series:'Kanto',gym,currentPhase:kind==='meta'?'start':'battle-results',players:[],phaseState:{},pokemonRecords:[],
    classStateByPlayerId:{},battleRecords:[],gymResults:[],lingeringStatuses:[],interactionEvents:[],moneyLedger:[],log:[]}};
  const s=game.state;s.phaseState[key]={currentPhase:s.currentPhase,flowState:kind==='meta'?'gymStart':'gymPayout'};
  for(const id of ['a','b','c']){
    const trainerClass=id==='a'?'Sage':secondary&&id==='b'?'Sage':'Rich Kid',instanceId='class-'+id;
    s.players.push({id,name:id.toUpperCase(),siteUserId:id==='a'?'actor':'',balance:5000,inventory:[],trainerClass,trainerClassInstanceId:instanceId,perks:id==='a'?[kind==='meta'?'Meta Maker':'Power Limiter']:[]});
    s.classStateByPlayerId[id]={className:trainerClass,instanceId,obtainedSeries:'Kanto',obtainedGym:1,lifetimeGyms:9};
  }
  if(secondary)require('./double-major-test-fixture')(s,'b','Rich Kid');
  s.pokemonRecords=[['own','a','Pikachu'],['b-pika','b','Pikachu'],['b-pika2','b','Pikachu'],['b-gengar','b','Gengar'],['c-gengar','c','Gengar']]
    .map(([id,trainerId,name])=>({id,trainerId,name,currentSpecies:name,status:'Active',rosterType:'Active'}));
  if(kind==='power'){
    s.battleTeams={[key]:{b:{locked:true,lockedSlots:[{pokemonRecordId:'b-pika',selectedBattleSpecies:'Pikachu',setSnapshot:{}}]}}};
    s.battleRecords=[{id:'ab',series:'Kanto',gym,player1Id:'a',player2Id:'b',winnerId:'a',player1Pokemon:[],player2Pokemon:[{pokemonId:'b-pika',pokemonName:'Pikachu'}]}];
  }
  return game;
}
function prepareMeta(game){
  const api=require('../opening-flow-commands');
  for(const [command,extra] of [['start',{profile:'weighted'}],['advance',{}]]){
    const r=api.execute(game,'host',{command,gymKey:'Kanto:G1',requestId:command,expectedVersion:game.version,...extra},{now:'now',random:()=>.5});
    if(!r.ok)throw Error(r.error||r.reason);game=r.game;
    if(game.openingFlowLedger.stage==='gym-start')break;
  }
  return game;
}
function command(game,kind='meta',requestId='choose'){
  return {command:kind==='meta'?'meta-maker-pick':'choose-battle-perk',playerId:'a',requestId,expectedVersion:game.version,
    ...(kind==='meta'?{gymKey:'Kanto:G1',allocations:[{playerId:'b',species:'Pikachu'},{playerId:'c',species:'Gengar'}]}:{perkId:'power-limiter',species:'Pikachu',pokemonIds:[]})};
}
module.exports={fixture,prepareMeta,command};
