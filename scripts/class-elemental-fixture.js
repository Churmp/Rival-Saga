'use strict';
module.exports=function(name='Engineer',count=1,secondary=false){
 const names=name==='Engineer'?['Gible']:['Charmander','Machop','Torchic'].slice(0,count);if(!names.length)names.push('Gible');
 const s={series:'Kanto',gym:3,currentPhase:'battle',phase:'battle',players:[{id:'a',siteUserId:'alice',name:'Alice',trainerClass:secondary?'Sage':name,trainerClassInstanceId:'primary',inventory:[],badgePoints:20,balance:10000}],
  pokemonRecords:names.map((name,i)=>({id:'mon'+i,name,trainerId:'a',status:'Active',rosterType:'Active'})),log:[],interactionEvents:[],lingeringStatuses:[],transactions:[],
  phaseState:{'Kanto:G3':{currentPhase:'battle',battlePhase:{substep:'teamPreparation',revisionWindows:[],revisionOperations:[]}}},
  classStateByPlayerId:{a:{className:secondary?'Sage':name,instanceId:'primary'}},
  teambuilder:{activeBuildByPlayerId:{a:'draft'},buildsByPlayerId:{a:[{id:'draft',playerId:'a',series:'Kanto',gym:3,slots:names.map((name,i)=>({pokemonRecordId:'mon'+i,moves:name==='Gible'&&count?['Volt Switch']:[],assignedBadgePoints:0}))}]}}};
 if(secondary)require('./double-major-test-fixture')(s,'a',name);
 return {id:'elemental',version:1,members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'}],state:s};
};

// Linked rooms require a legal Ability and move on every occupied slot.
module.exports.readyParty=function(name,count){
 const {state}=module.exports(name,count);
 if(name==='Engineer'){
  const slot=state.teambuilder.buildsByPlayerId.a[0].slots[0];
  slot.ability='Sand Veil';
  if(!slot.moves.length)slot.moves=['Tackle'];
  return state;
 }
 const sets=[['Blaze','Scratch'],['Guts','Low Kick'],['Blaze','Scratch']];
 for(const [index,slot] of state.teambuilder.buildsByPlayerId.a[0].slots.entries()){
  const [ability,move]=sets[index];
  Object.assign(slot,{ability,moves:[move]});
 }
 return state;
};
