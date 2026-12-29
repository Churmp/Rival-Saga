'use strict';
module.exports=function fixture(){
  const g=require('./family-business-fixture').fixture(),s=g.state;
  s.battleRecords=[];
  Object.assign(s.players[0],{trainerClass:'Gambler',balance:6000,name:'Ace'});
  for(const id of ['c','d','e'])s.players.push({id,name:id.toUpperCase(),inventory:[],balance:0});
  const battles=[];
  for(const a of s.players)for(const b of s.players)if(a.id<b.id)battles.push({id:a.id+b.id,player1Id:a.id,player2Id:b.id,status:'Not Started',battleRecordId:'',order:battles.length+1});
  const key=s.series+':G'+s.gym;
  s.battleSchedules[key]={scheduleVersion:2,series:s.series,gym:s.gym,generatedBattles:battles,seedOrder:s.players.map(p=>p.id)};
  s.phaseState[key].battlePhase.teamPreviewRevealedAt='2026-12-12T12:00:00Z';
  s.battleTeams={[key]:Object.fromEntries(s.players.map(p=>[p.id,{gymId:key,playerId:p.id,locked:true,lockedSlots:[]}]))};
  return g;
};
