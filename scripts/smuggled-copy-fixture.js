'use strict';
const assert=require('node:assert/strict');
const {privateTeams,send,done,reload}=require('./protagonist-performance-fixture');
const {project}=require('../private-gameplay-delivery');
const teams=require('../player-team-commands'),gymId='Kanto:G3',now='2026-12-22T20:00:00Z';
const slot=(g,id='b')=>g.state.teambuilder.buildsByPlayerId[id][0].slots[0];
const submit=(g,id)=>send(g,'submit-team',{gymId,buildId:id},id);
const lock=(g,id)=>done(submit(g,id));
function draft(quick=false){
  const g=privateTeams('Sailor',quick);
  for(const p of g.state.players){
    const item=p.id==='a'?'Splash Plate':'Silk Scarf',itemInventoryItemId=p.id+'plate';
    p.inventory.push({id:itemInventoryItemId,type:'ITEM',name:item});
    Object.assign(slot(g,p.id),{item,itemInventoryItemId,moves:[p.id==='a'?'Surf':'Scratch']});
  }
  return g;
}
const ready=quick=>lock(draft(quick),'a');
const offer=g=>project(g,'bob').actorCopies.find(o=>o.abilityId==='sailor.smuggled-technique');
function command(g){
  const o=offer(g);assert.ok(o,'expected a private copy');
  return {command:'actor-copy',playerId:'b',mode:o.mode,eventId:o.eventId,performance:{choice:'enable'},
    expectedVersion:g.version,requestId:'copy-'+g.version};
}
const copy=(g,c=command(g),user='bob')=>teams.execute(g,user,c,now);
const activate=g=>done(copy(g));
function committed(quick){
  const g=activate(ready(quick));
  slot(g).moves=['Boomburst'];
  return lock(g,'b');
}
const decision=g=>g.undoFoundation.decisions.findLast(d=>d.type==='undoTeamPreparationCopy');
const undo=(g,user='host')=>require('../undo-commands').execute(g,user,{command:'undo',decisionId:decision(g).id,
  expectedVersion:g.version,requestId:'undo-'+g.version},now);
module.exports={draft,slot,submit,lock,ready,offer,command,copy,activate,committed,decision,undo,now,gymId,project,done,reload};
