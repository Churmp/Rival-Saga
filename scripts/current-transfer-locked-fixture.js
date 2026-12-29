'use strict';
module.exports=function(type='curse-flame-orb',substep='sabotage'){
 const g=structuredClone(require('./current-transfer-curse-fixture')(type)),s=g.state,k='Kanto:G3';s.phaseState[k].battlePhase.substep=substep;s.pokemonRecords[0].buffs=[];
 const slots=s.pokemonRecords.filter(p=>p.trainerId==='a').map((p,i)=>({pokemonRecordId:p.id,slotIndex:i,assignedBadgePoints:0,selectedBattleSpecies:p.name,ability:p.name==='Pikachu'?'Static':p.name==='Magnemite'?'Sturdy':'Sand Veil',level:100,item:'',itemInventoryItemId:'',moves:p.name==='Gible'?['Tackle']:['Thunder Shock','Tackle','Thunder Wave','Protect'],nature:'Timid',evs:{hp:4,atk:0,def:0,spa:252,spd:0,spe:252},ivs:{hp:31,atk:31,def:31,spa:31,spd:31,spe:31}}));
 s.teambuilder={activeBuildByPlayerId:{a:'draft'},buildsByPlayerId:{a:[{id:'draft',playerId:'a',series:'Kanto',gym:3,slots:structuredClone(slots)}]}};
 s.battleTeams={[k]:{a:{locked:true,selected:slots.map(r=>r.pokemonRecordId),revisionNumber:1,sourceBuildId:'draft',lockedSlots:slots.map(r=>({pokemonRecordId:r.pokemonRecordId,slotIndex:r.slotIndex,selectedBattleSpecies:r.selectedBattleSpecies,assignedBadgePoints:0,setSnapshot:structuredClone(r)}))}}};g.serverLockedTeams={[k]:['a']};
 require('../referee-curse-sets').apply(s,['curse']);if(type==='curse-silencing')require('../silencing-repair-commands').open(s,['curse'],'before');return g;
};
