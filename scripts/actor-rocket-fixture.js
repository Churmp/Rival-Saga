'use strict';
const {room,send,done,settle,reload,gymId,vow}=require('./actor-silence-fixture');
const {visit}=require('./protagonist-performance-fixture');
const timing=require('../provisional-declaration-runtime');
const stick='rocket-grunt.stick-up',muscle='rocket-grunt.grunt-muscle';
function battle(){
  const g=room(vow,'role',{role:muscle}),s=g.state;
  s.phaseState[gymId].battlePhase={substep:'rivalBattles'};
  s.pokemonTierOverrides={gible:{balanceTier:'LC'},squirtle:{balanceTier:'LC Elite'},onix:{balanceTier:'Safari'}};
  s.battleTeams={[gymId]:{b:{locked:true,lockedSlots:['p1','p3'].map((pokemonRecordId,slotIndex)=>({
    slotIndex,pokemonRecordId,selectedBattleSpecies:slotIndex?'Squirtle':'Gible',setSnapshot:{moves:['Tackle'],level:100}
  }))}}};
  s.pokemonRecords.find(p=>p.id==='p3').name='Squirtle';
  g.serverLockedTeams={[gymId]:['b']};
  return g;
}
function actions({role=stick,paired=false,fee=false,noVisit=false}={}){
  const g=room(vow,'role',{role}),s=g.state;
  s.phase=s.currentPhase='action';
  s.phaseState[gymId]={currentPhase:'action',flowState:'action'};
  const action=timing.actionGymState(s,{create:true});
  action.turnOrderPlayerIds=['a','b','c'];
  Object.assign(s.players[0],{trainerClass:'Rocket Grunt',trainerClassInstanceId:'rocket'});
  s.classStateByPlayerId.a={className:'Rocket Grunt',instanceId:'rocket'};
  s.players[2].inventory.push({id:'item',type:'ITEM',name:'Leftovers'},{id:'copy',type:'ITEM',name:'Leftovers'},
    {id:'tm',type:'TM',name:'Master Ball'},{id:'excluded',type:'ITEM',name:'Master Ball'});
  if(paired){
    require('./double-major-test-fixture')(s,'a','Rival').infamy={current:3,max:5};
    s.players.push({id:'d',name:'Dawn',balance:10000,inventory:[{id:'second',type:'TM',name:'Ultra Ball'}]});
    action.turnOrderPlayerIds.push('d');
    visit(s,'d');
  }
  if(fee)require('../token-control-effects').resolvePayday(s,{actorPlayerId:'c',targetPlayerId:'c',sourceEffectId:'fee'});
  visit(s,'c');
  if(!noVisit)visit(s,'b');
  visit(s,'a');
  return g;
}
function pending(options={}){
  const g=actions(options);
  let p=done(send(g,'stick-up',{sourceId:'rocket',visitId:'graveyard-a',ownerId:'c',inventoryId:options.asset||'item',
    ...(options.paired?{dirtyTricks:true,secondOwnerId:'d',secondInventoryId:'second'}:{})}));
  for(let i=0;i<4;i++){
    const event=p.state.interactionEvents[0],activityId=event.id,promptId='event:'+activityId;
    const playerId=event.promptPriority[promptId].currentPriorityPlayerId;
    if(playerId==='b')break;
    p=done(require('../referee-pass-command').apply(p,{playerId,activityId,promptId,requestId:'start-'+i,expectedVersion:p.version}));
  }
  return p;
}
module.exports={actions,pending,battle,visit,stick,muscle,send,done,settle,reload,gymId};
