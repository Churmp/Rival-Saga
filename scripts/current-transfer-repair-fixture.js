'use strict';
module.exports=function(type='curse-haze',substep='teamPreview'){
 const g=require('./current-transfer-locked-fixture')('curse-haze',substep),s=g.state;
 if(type==='curse-devolve'){
  const source=require('./current-transfer-devolve-fixture')();s.pokemonRecords=source.state.pokemonRecords;s.lingeringStatuses=source.state.lingeringStatuses;
 }
 s.players[0].badgePoints=100;
 const slots=s.teambuilder.buildsByPlayerId.a[0].slots;
 for(const slot of slots){const p=s.pokemonRecords.find(p=>p.id===slot.pokemonRecordId);slot.selectedBattleSpecies=require('../team-form-rules').committedSpecies(p);if(type==='curse-devolve'&&p.id==='donor')slot.assignedBadgePoints=3;slot.moves=[p.id==='wrong'?'Tackle':'Thunder Shock'];}
 if(type==='curse-haze'){
  s.pokemonRecords.find(p=>p.id==='target').effectBuffs=[{id:'ev-grant',type:'evCapBonus',amount:252,totalOnly:true,duration:'permanent',status:'active'}];
  slots[1].evs={hp:252,atk:0,def:0,spa:252,spd:0,spe:252};
 }
 const team=s.battleTeams['Kanto:G3'].a;team.badgeBoosts=slots.map(s=>s.assignedBadgePoints);team.selectedBattleSpecies=slots.map(s=>s.selectedBattleSpecies);
 team.lockedSlots=slots.map(slot=>({pokemonRecordId:slot.pokemonRecordId,slotIndex:slot.slotIndex,selectedBattleSpecies:slot.selectedBattleSpecies,assignedBadgePoints:slot.assignedBadgePoints,setSnapshot:structuredClone(slot)}));
 return g;
};
