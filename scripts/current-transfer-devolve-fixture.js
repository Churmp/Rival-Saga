'use strict';
module.exports=function(){
 const g=require('./current-transfer-curse-fixture')(),s=g.state,curse=s.lingeringStatuses[0];
 s.pokemonRecords[0].name='Raichu';s.pokemonRecords[0].buffs=[];s.pokemonRecords[1].name='Magneton';s.pokemonRecords.find(p=>p.id==='copy').name='Raichu';
 Object.assign(curse,{type:'curse-devolve',name:'Devolve',targetPokemonName:'Raichu',gym:3,durationGyms:1,payload:{devolved:true,devolvedSpeciesName:'Pikachu',restorationSnapshots:['donor','copy'].map(id=>({rosterInstanceId:id,originalSpeciesName:'Raichu',originalName:'Raichu',originalTemporarySpeciesOverlay:null}))}});
 for(const id of ['donor','copy'])s.pokemonRecords.find(p=>p.id===id).temporarySpeciesOverlay={status:'active',sourceStatusId:'curse',speciesName:'Pikachu',originalSpeciesName:'Raichu',createdAt:'original-time'};
 return g;
};
