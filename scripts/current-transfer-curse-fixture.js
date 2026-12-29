'use strict';
const effects=require('../token-control-effects');
function fixture(type='curse-flame-orb'){
 const spec=type==='curse-haze'?{statusName:'Haze',payload:{negateBuffs:true,preservesBadgeReductions:true,selectedSpeciesId:'pikachu'}}:Object.values(effects.STANDARD_CURSE_TYPES).find(r=>r.statusType===type);
 const g=require('./current-transfer-fixture')(),s=g.state;s.pokemonRecords[0].effectBuffs=[];
 s.pokemonRecords.push({id:'copy',name:'Pikachu',trainerId:'other',status:'Active',rosterType:'Active'});
 s.lingeringStatuses=[{id:'curse',type,isCurse:true,name:spec.statusName,status:'active',series:'Kanto',gym:2,sourceEffectId:'original-event',sourcePlayerId:'other',sourceTokenId:'original-token',createdAt:'original-time',applicationScope:'globalSpecies',targetPokemonName:'Pikachu',affectedRosterInstanceIds:['donor','copy'],excludedRosterInstanceIds:[],durationGyms:2,expiresAtSeries:'Kanto',expiresAtGym:4,expiresAtPhase:'battle',payload:structuredClone(spec.payload)}];return g;
}

module.exports=fixture;
