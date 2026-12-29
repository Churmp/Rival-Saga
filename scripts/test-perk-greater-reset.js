'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../perk-commands'),control=require('../perk-inventory-control'),effects=require('../token-control-effects');
const priority=require('../referee-priority'),pass=require('../referee-pass-command');
const root=require('../referee-resolution-command'),undo=require('../undo-commands');
const reload=g=>JSON.parse(JSON.stringify(g));
const reset=require('../perk-greater-reset');
const now='2026-12-27T12:00:00Z';
const buff=id=>({id,type:'badgeReduction',amount:1,label:'Certification',clearable:true,status:'active'});
function fixture(){
  const players=['a','b','c'].map(id=>({id,name:id,siteUserId:id==='a'?'alex':id,perks:id==='a'?[reset.title]:[],inventory:[],balance:2000}));
  const pokemonRecords=['a1','b1','b2','c1'].map(id=>({id,trainerId:id[0],name:'Abra',status:'Active',rosterType:'Active',
    naturalTier:'Ultra',effectBuffs:[buff('cert-'+id)]}));
  return {version:1,members:[{userId:'alex',role:'owner'},{userId:'b'},{userId:'c'}],state:{
    series:'Kanto',gym:1,phaseState:{'Kanto:G1':{currentPhase:'action'}},players,pokemonRecords}};
}
function body(g){
  return {command:'declare-inventory-control',requestId:'open-'+g.version,expectedVersion:g.version,playerId:'a',perkId:reset.id};
}
function ok(r){assert.ok(r.ok,r.error);return r.game;}
function pending(g){return g.state.interactionEvents.find(e=>e.status==='open'&&e.sourceType==='perk-activation');}
function input(g){
  const event=pending(g),step=priority.currentInteractionPromptStep(event);
  return {activityId:event.id,promptId:step.id,playerId:step.actorPlayerId,requestId:'decision-'+g.version,expectedVersion:g.version};
}
function passes(g){
  for(let i=0;i<5;i++){
    const event=pending(g),step=priority.currentInteractionPromptStep(event),p=priority.ensureInteractionPromptPriority(event,step,g.state);
    if(p.complete)return g;
    g=ok(pass.apply(g,{...input(g),playerId:p.currentPriorityPlayerId}));
  }
  throw Error('Priority did not advance.');
}


function declare(g){
  const c=body(g);
  g=reload(ok(commands.execute(g,'alex',c,'now')));
  assert.ok(commands.execute(g,'alex',c,'again').duplicate);
  return g;
}
function resolve(g){
  g=passes(g);
  const c=input(g);
  g=reload(ok(root.apply(g,c,now)));
  assert.ok(root.apply(g,c,'again').duplicate);
  return g;
}
test('Guardian Angel then Presence protect separate Pokémon before automatic shields',()=>{
  let g=fixture(),s=g.state;
  Object.assign(s.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  s.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presenceGymKey:'Kanto:G1',presence:2}};
  s.seriesOrder=['Previous','Kanto'];
  s.lingeringStatuses=[require('../guardian-angel').apply({...s,series:'Previous',gym:9},{id:'guardian',playerId:'b'},now).effect,
    {id:'doll',type:'substitute-doll',targetPokemonId:'b2',targetPlayerId:'b',status:'active',series:s.series,gym:1}];
  g=passes(declare(g));
  const activityId=pending(g).id;
  g=ok(root.apply(g,input(g),now));
  assert.deepEqual(pending(g).payload.guardianPending.pokemonIds,['b1','b2']);
  g=reload(ok(require('../guardian-choice').execute(g,'b',{playerId:'b',activityId,pokemonIds:['b1'],requestId:'guardian',expectedVersion:g.version},now)));
  assert.deepEqual(pending(g).payload.presencePending.pokemonIds,['b2']);
  g=ok(require('../class-presence-choice').execute(g,'b',{playerId:'b',activityId,pokemonIds:['b2'],protect:true,requestId:'presence',expectedVersion:g.version},now));
  assert.deepEqual(statuses(g),['active','active','active','removed']);
  assert.equal(g.state.lingeringStatuses.find(r=>r.id==='doll').status,'active');
});
test('Haze cannot hide permanent development, temporary and protected benefits survive',()=>{
  let g=fixture(),s=g.state;
  s.pokemonRecords[1].effectBuffs.push({...buff('temp'),temporary:true},{...buff('safe'),clearable:false});
  s.pokemonRecords[2].effectBuffs=[];
  s.players[1].moveAccessGrants=[{id:'grant',pokemonRecordId:'b2',moveName:'Recover',status:'active',active:true}];
  s.lingeringStatuses=[{id:'haze',type:'curse-haze',status:'active',targetPokemonId:'b1',targetPlayerId:'b',series:s.series,gym:1}];
  g=resolve(declare(g));
  assert.deepEqual(g.state.pokemonRecords[1].effectBuffs.map(b=>b.status),['removed','active','active']);
  assert.equal(g.state.players[1].moveAccessGrants[0].active,false);
  assert.equal(g.state.lingeringStatuses[0].status,'active');
});
test('Only landed removals offer Downgrade and Iron Barbs once per affected Trainer',()=>{
  let g=fixture();
  g.state.players[1].perks=['Iron Barbs','Emergency Exit','Downgrade'];
  g.state.players[2].perks=['Iron Barbs'];
  g.state.pokemonRecords[1].name='Garchomp';
  g.state.lingeringStatuses=[{type:'substitute-doll',id:'doll',targetPokemonId:'c1',targetPlayerId:'c',series:'Kanto',gym:1,status:'active'}];
  g=resolve(declare(g));
  const events=g.state.interactionEvents.filter(e=>e.status==='open');
  assert.deepEqual(events.filter(e=>e.sourceType==='iron-barbs').map(e=>e.actorPlayerId),['b']);
  assert.deepEqual(events.filter(e=>e.sourceType==='emergency-exit').map(e=>e.title),['Downgrade']);
});
test('Cleared development opens only a required locked set repair',()=>{
  let g=fixture(),s=g.state;
  const key='Kanto:G1',slot={pokemonRecordId:'b1',moves:['Tackle'],ability:'Sand Veil',level:103,
    evs:{hp:252,atk:252,spe:252},ivs:{atk:31},assignedBadgePoints:0};
  Object.assign(s.pokemonRecords[1],{name:'Gible',effectBuffs:[{id:'ev',type:'evCapBonus',amount:252,status:'active'},
    {id:'level',type:'levelBonus',amount:3,status:'active'}]});
  s.players[1].badgePoints=0;
  s.phaseState[key]={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
  s.teambuilder={activeBuildByPlayerId:{b:'draft'},buildsByPlayerId:{b:[{id:'draft',playerId:'b',series:'Kanto',gym:1,slots:[slot]}]}};
  s.battleTeams={[key]:{b:{locked:true,lockedSlots:[{slotIndex:0,pokemonRecordId:'b1',setSnapshot:reload(slot)}]}}};
  g=resolve(declare(g));
  const windows=g.state.phaseState[key].battlePhase.revisionWindows;
  assert.deepEqual(windows.map(w=>w.affectedPokemonRecordId),['b1']);
  assert.equal(windows[0].allowedScope.teamMembership,false);
  assert.equal(windows[0].allowedScope.badgeAssignments,false);
  assert.equal(g.state.battleTeams[key].b.lockedSlots[0].setSnapshot.level,100);
  const draft=g.state.teambuilder.buildsByPlayerId.b[0].slots[0];
  draft.evs.spe=4;
  const command={command:'confirm-revision',playerId:'b',buildId:'draft',gymId:key,windowId:windows[0].id,requestId:'repair',expectedVersion:g.version};
  const repaired=ok(require('../player-team-commands').execute(g,'b',command,now));
  assert.equal(repaired.state.phaseState[key].battlePhase.revisionWindows[0].status,'confirmed');
});
function reverse(g){
  for(const d of [...g.undoFoundation.decisions].reverse())
    g=reload(ok(undo.execute(g,'alex',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},'undo')));
  return g;
}
const statuses=g=>g.state.pokemonRecords.map(p=>p.effectBuffs[0].status);
test('One global declaration clears opposing Active copies only, charges once per Trainer and undoes',()=>{
  let g=fixture(),s=g.state;
  s.players[1].perks=['Max Guard','Herbalist','Overextension'];
  s.pokemonRecords.push({...reload(s.pokemonRecords[1]),id:'reserve',rosterType:'Reserve'});
  s.lingeringStatuses=['b','c'].map(id=>({id:'cost-'+id,type:'payday',status:'active',targetPlayerId:id,series:'Kanto',gym:1}));
  const view=control.view(g,['a'])[0];
  assert.equal(view.cost,2000);
  assert.equal(view.targets,undefined);
  s.players[0].balance=1999;
  assert.equal(commands.execute(g,'alex',body(g)).ok,false);
  s.players[0].balance=2000;
  g=declare(g);
  assert.equal(g.state.interactionEvents.length,1);
  assert.equal(pending(g).payload.overextension,undefined);
  assert.deepEqual(g.state.players.map(p=>p.balance),[0,3000,3000]);
  assert.deepEqual(g.state.players[0].perks,[]);
  assert.deepEqual(g.state.players[0].inventory,[]);
  g=resolve(g);
  assert.deepEqual(statuses(g),['active','removed','removed','removed','active']);
  g=reverse(g);
  assert.deepEqual(g.state.players.map(p=>p.balance),[2000,2000,2000]);
  assert.deepEqual(g.state.players[0].perks,[reset.title]);
  assert.deepEqual(statuses(g),Array(5).fill('active'));
});
test('No private target list or spend without valid opposing development, timing and ownership',()=>{
  const g=fixture(),s=g.state;
  assert.equal(commands.execute(g,'b',body(g)).ok,false);
  assert.equal(commands.execute(g,'alex',{...body(g),targetPlayerId:'b'}).ok,false);
  s.phaseState['Kanto:G1'].currentPhase='sabotage';
  assert.equal(commands.execute(g,'alex',body(g)).ok,false);
  s.phaseState['Kanto:G1'].currentPhase='action';
  for(const m of s.pokemonRecords.slice(1))m.effectBuffs=[];
  assert.equal(control.view(g,['a'])[0].eligible,false);
  assert.equal(commands.execute(g,'alex',body(g)).ok,false);
  assert.deepEqual(s.players[0].perks,[reset.title]);
});
for(const type of ['substitute-doll','old-reliable','substitute-attached'])test(type+' protects only one exact copy',()=>{
  let g=fixture();
  g.state.lingeringStatuses=[{type,payload:{blocksNextAffectingEffect:true},id:'shield',targetPokemonId:'b1',targetPlayerId:'b',series:'Kanto',gym:1,status:'active'}];
  g=resolve(declare(g));
  assert.deepEqual(statuses(g),['active','active','removed','removed']);
  assert.equal(g.state.lingeringStatuses[0].status,'consumed');
});
for(const quick of [true,false])test((quick?'Quick Guard':'Immunity')+' negates the entire declaration without a refund',()=>{
  let g=fixture();
  g.state.players[1].perks=['Quick Guard','Magician','Dark Magician','Derek Magician'];
  g.state.players[1].inventory=[{id:'guard',name:'Immunity',type:'TOKEN'}];
  g=declare(g);
  for(const id of ['magician','dark-magician'])assert.ok(!require('../perk-magician').offer(g,pending(g),'b',id));
  const c={...input(g),playerId:'b',...(quick?{paymentSource:'quick-guard'}:{inventoryRecordId:'guard'})};
  assert.equal(require('../perk-protection-response').view(g,['b']).some(o=>o.paymentSource==='derek-magician'),false);
  g=passes(ok(require('../referee-response-command').apply(g,c)));
  g=ok(require('../referee-response-resolution').apply(g,input(g)));
  assert.equal(g.state.interactionEvents[0].resolution,'negated');
  assert.deepEqual(statuses(g),Array(4).fill('active'));
  assert.deepEqual(g.state.players[0].perks,[]);
});
