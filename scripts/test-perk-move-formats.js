'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {resolve,respond}=require('./bluntmons-response-fixture');
const perks=require('../perk-commands'),teams=require('../server-team-rules');
const now='2026-12-28T15:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function setup(){
  const players=['a','b','c'].map(id=>({id,name:id,siteUserId:id,balance:5000,perks:id==='a'?['Bluntmons']:['STABMons'],inventory:[]}));
  return {id:'move-formats',members:[{userId:'host',role:'owner'},...players.map(p=>({userId:p.id,role:'player'}))],version:1,
    state:{series:'Kanto',gym:1,players,seriesOrder:['Kanto','Johto'],currentPhase:'action',phaseState:{'Kanto:G1':{currentPhase:'action',flowState:'action'}},
      pokemonRecords:players.map(p=>({id:p.id+'1',name:'Pikachu',trainerId:p.id,status:'Active',rosterType:'Active'})),
      lingeringStatuses:[],log:[],interactionEvents:[],transactions:[],delayedEffects:[]}};
}
function phase(g,current,flow=current){
  const s=g.state;
  s.currentPhase=current;
  s.phaseState[s.series+':G'+s.gym]={currentPhase:current,flowState:flow,...(current==='battle'?{battlePhase:{substep:'teamPreparation'}}:{})};
  return g;
}
const command=(g,id='a',perkId=id==='a'?'bluntmons':'stabmons')=>({command:'declare-move-format',perkId,playerId:id,assignmentId:'legacy-perk:'+id+':'+perkId,
  gymId:g.state.series+':G'+g.state.gym,expectedVersion:g.version,requestId:'declare'+g.version});
function ok(r){assert.ok(r.ok,r.error||r.reason);return reload(r.game);}
const activate=(g,id)=>ok(perks.execute(g,id||'a',command(g,id),now));
const undo=g=>ok(require('../undo-commands').execute(g,'host',{command:'undo',expectedVersion:g.version,requestId:'undo'+g.version,decisionId:g.undoFoundation.decisions.at(-1).id},now));
const move=(g,owner,index,name)=>teams.createAccess(g.state).moveOptionsForPokemon(g.state.pokemonRecords.find(p=>p.trainerId===owner),g.state.players.find(p=>p.id===owner),{partySlotIndex:index}).find(m=>m.name===name)?.assignable;
test('STABMons uses the current occupants and both natural types, expires, and supports declaration undo',()=>{
  let g=setup(),c=command(g,'b');
  assert.equal(perks.execute(g,'a',c,now).ok,false);
  g=activate(g,'b');
  assert.ok(perks.execute(g,'b',c,now).duplicate);
  assert.equal(perks.execute(g,'b',command(g,'b'),now).ok,false);
  const reversed=undo(reload(g));
  assert.deepEqual(reversed.state.players[1].perks,['STABMons']);
  assert.equal(reversed.state.lingeringStatuses.length,0);
  phase(g,'battle','teamBuild');
  assert.equal(perks.execute(g,'a',command(g),now).ok,false);
  for(const index of [0,1])assert.ok(move(g,'b',index,'Thunder Cage'));
  assert.ok(!move(g,'b',2,'Thunder Cage'));
  assert.ok(!move(g,'a',0,'Thunder Cage'));
  Object.assign(g.state.pokemonRecords[1],{id:'replacement',name:'Charizard'});
  assert.ok(move(g,'b',0,'Fire Lash'));
  assert.ok(move(g,'b',0,'Aeroblast'));
  assert.ok(!move(g,'b',0,'Thunder Cage'));
  g.state.gym++;
  phase(g,'battle');
  assert.ok(!move(g,'b',0,'Fire Lash'));
});
test('Bluntmons overrides STABMons for rivals only, with resolution and declaration correction',()=>{
  let g=activate(setup(),'b');
  g=activate(g);
  const forged=reload(g.state);
  forged.interactionEvents[0].payload.targetPlayerIds=[];
  assert.ok(require('../referee-save-guard').snapshotConflict(g,forged));
  const resolved=reload(resolve(g));
  assert.equal(resolved.victoryRoad,undefined);
  const reopened=undo(reload(resolved));
  assert.equal(reopened.state.interactionEvents[0].status,'open');
  phase(resolved,'battle');
  assert.equal(move(resolved,'a',0,'Thunderbolt'),true);
  assert.equal(move(resolved,'b',0,'Thunder Cage'),false);
  assert.equal(move(resolved,'c',1,'Thunderbolt'),false);
  assert.equal(move(resolved,'c',2,'Thunderbolt'),true);
  const canceled=undo(activate(setup()));
  assert.equal(canceled.state.interactionEvents.length,0);
  assert.deepEqual(canceled.state.players[0].perks,['Bluntmons']);
});
function lock(g,moves){
  phase(g,'battle','teamBuild');
  g.state.players[1].badgePoints=12;
  g.state.teambuilder={buildsByPlayerId:{b:[{id:'draft',playerId:'b',series:'Kanto',gym:1,
    slots:[{pokemonRecordId:'b1',ability:'Static',moves,assignedBadgePoints:2}]}]},activeBuildByPlayerId:{b:'draft'}};
  return require('../player-team-commands').execute(g,'b',{command:'submit-team',playerId:'b',buildId:'draft',
    gymId:'Kanto:G1',expectedVersion:g.version,requestId:'lock'},now);
}
test('Team Lock accepts granted Moves and enforces explicit restrictions and Bluntmons',()=>{
  const g=activate(setup(),'b');
  ok(lock(reload(g),['Thunder Cage','Thunderbolt','Electro Drift','Bolt Strike']));
  const excess=lock(reload(g),['Thunder Cage','Thunderbolt','Electro Drift','Bolt Strike','Thunder']);
  assert.equal(excess.ok,false);
  const banned=reload(g);
  banned.state.lingeringStatuses.push({id:'curse',type:'curse-knock-off',series:'Kanto',gym:1,status:'active',
    targetPlayerId:'b',targetPokemonId:'b1',payload:{targetItemOrMoveName:'Thunder Cage'}});
  assert.equal(lock(banned,['Thunder Cage']).ok,false);
  assert.equal(lock(resolve(activate(g)),['Thunderbolt']).ok,false);
});
test('The selected form supplies both types before Tera',()=>{
  const g=phase(activate(setup(),'b'),'battle','teamBuild'),s=g.state;
  const record=Object.assign(s.pokemonRecords[1],{name:'Rotom',currentSpecies:'Rotom'});
  const selected={...record,name:'Rotom-Wash',currentSpecies:'Rotom-Wash',teraType:'Fire'};
  const options={pokemonRecord:record,partySlotIndex:0,teraType:'Fire'};
  const map=game=>teams.createAccess(game.state).moveOptionsForPokemon(selected,s.players[1],options);
  const rows=map(g);
  for(const name of ['Thunder Cage','Water Spout'])assert.ok(rows.find(m=>m.name===name)?.assignable,name);
  for(const name of ['Fire Lash','Spectral Thief'])assert.ok(!rows.find(m=>m.name===name)?.assignable,name);
  phase(g,'action');
  const denied=map(phase(resolve(activate(g)),'battle','teamBuild'));
  assert.equal(denied.find(m=>m.name==='Hydro Pump')?.assignable,false);
});
test('Shopping covers only the following Battle across series',()=>{
  const g=setup();
  g.state.gym=9;
  phase(g,'shop','shopping');
  const next=activate(g,'b');
  phase(next,'battle');
  assert.ok(!move(next,'b',0,'Thunder Cage'));
  next.state.series='Johto';next.state.gym=1;
  phase(next,'battle');
  assert.ok(move(next,'b',0,'Thunder Cage'));
});
test('Witness Protection excludes a rival and Payday charges the remaining target once',()=>{
  const g=setup(),s=g.state;
  s.seriesOrder=['Johto','Kanto'];
  s.lingeringStatuses.push({id:'w',type:'victory-road-witness-protection',status:'active',targetPlayerId:'b',series:'Johto',gym:9,payload:{startsAfterGyms:1}},
    {type:'payday',id:'pay',status:'active',targetPlayerId:'c',series:'Kanto',gym:1});
  const declared=activate(g);
  assert.deepEqual(declared.state.interactionEvents[0].payload.targetPlayerIds,['c']);
  assert.ok(declared.state.players[0].balance<5000);
  assert.equal(undo(reload(declared)).state.players[0].balance,5000);
  s.players[0].balance=0;
  assert.equal(perks.execute(g,'a',command(g),now).ok,false);
});
test('Presence can exclude just the responding rival',()=>{
  const g=activate(setup());
  Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
  const staged=resolve(g,'presence'),event=staged.state.interactionEvents.find(e=>e.payload.presencePending);
  const result=ok(require('../class-presence-choice').execute(reload(staged),'b',{playerId:'b',activityId:event.id,
    protect:true,requestId:'presence',expectedVersion:staged.version}));
  assert.deepEqual(result.state.lingeringStatuses.map(s=>s.targetPlayerId),['c']);
  assert.equal(result.state.classStateByPlayerId.b.presence,1);
});
test('personal Immunity protects only one Trainer',()=>{
  const g=phase(resolve(respond(activate(setup()),'Immunity')),'battle');
  assert.ok(move(g,'b',0,'Thunderbolt'));
  assert.equal(move(g,'c',0,'Thunderbolt'),false);
});
test('Teleport delays only one Trainer and cannot open a second response window',()=>{
  let g=resolve(respond(activate(setup()),'Teleport'));
  phase(g,'battle');
  assert.ok(move(g,'b',0,'Thunderbolt'));
  assert.equal(move(g,'c',0,'Thunderbolt'),false);
  g.state.gym=2;phase(g,'action');
  require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},now);
  assert.equal(g.state.interactionEvents.at(-1).payload.responsesAllowed,false);
  g=phase(resolve(g,'return'),'battle');
  assert.equal(move(g,'b',0,'Thunderbolt'),false);
  assert.ok(move(g,'c',0,'Thunderbolt'));
});
