'use strict';
function fixture(mode){
 const game=require('./smoke-bomb-fixture')(),s=game.state,p=s.players[1];
 p.trainerClass=s.classStateByPlayerId.b.className='Ruin Maniac';
 p.inventory=(mode==='negate'?['Red','Blue','Red','Blue']:['Green','Blue','Green','Blue']).map((color,i)=>({id:'shard'+i,name:color+' Shard',color,type:'SHARD'}));
 if(mode==='wicked'){
  s.interactionEvents=[];s.tokenConsumptions=[];game.activity=[];game.refereeDeclarationReceipts={};s.liveTable={};s.currentPhase='shop';s.phaseState={['Kanto:G'+s.gym]:{currentPhase:'shop',flowState:'shopping'}};
  Object.assign(s.pokemonRecords[0],{name:'Charizard',currentSpecies:'Charizard',trainerId:'a'});
  game.latestCompletedBattleTargets={series:'Kanto',gym:1,previewRequestId:'battle',pokemonIds:['abra']};
 }
 return game;
}
module.exports=fixture;
