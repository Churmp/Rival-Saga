'use strict';
module.exports=function fixture(secondary=false){
  const g=require('./class-elemental-fixture')('Snowboarder Skier',3,secondary),s=g.state;
  ['Snorunt','Swinub','Spheal'].forEach((name,i)=>s.pokemonRecords[i].name=name);
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'mon3',name:'Spheal'},{...s.pokemonRecords[0],id:'mon4',name:'Gible'});
  s.teambuilder.buildsByPlayerId.a[0].slots=[{pokemonRecordId:'mon0',moves:['Amnesia'],assignedBadgePoints:0}];
  return g;
};
