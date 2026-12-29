'use strict';
module.exports=function(secondary=false){
 const g=require('./class-elemental-fixture')('Engineer',1,secondary),s=g.state;
 s.pokemonRecords=[{id:'donor',name:'Pikachu',trainerId:'a',rosterType:'Active',status:'Active',buffs:['+2 Levels'],effectBuffs:[{id:'gain',type:'levelBonus',amount:2,label:'+2 Levels',duration:'permanent',status:'active',sourceEffectId:'original',sourcePlayerId:'rival',sourceName:'Rare Candy',createdAt:'original-time'}]},
  {id:'target',name:'Magnemite',trainerId:'a',rosterType:'Active',status:'Active',effectBuffs:[]},
  {id:'wrong',name:'Gible',trainerId:'a',rosterType:'Active',status:'Active'}];
 s.teambuilder={buildsByPlayerId:{a:[]}};return g;
};
