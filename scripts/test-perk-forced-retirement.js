'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../perk-commands'),roster=require('../team-rule-context');
const priority=require('../referee-priority'),pass=require('../referee-pass-command');
const root=require('../referee-resolution-command'),undo=require('../undo-commands');
const reload=g=>JSON.parse(JSON.stringify(g));
const retirement=require('../perk-forced-retirement');
const now='2026-12-27T12:00:00Z';
const buff=id=>({id,type:'badgeReduction',amount:1,label:'Certification',clearable:true,status:'active'});
function fixture(){
  const players=['a','b','c'].map(id=>({id,name:id,siteUserId:id==='a'?'alex':id,perks:id==='a'?[retirement.title]:[],inventory:[],badgePoints:15,balance:5000}));
  const pokemonRecords=['a1','b1','b2','b3','b4','c1'].map(id=>({id,trainerId:id[0],name:({b2:'Gible',b3:'Pikachu',b4:'Ralts'})[id]||'Abra',status:'Active',rosterType:'Active',
    naturalTier:'Ultra',effectBuffs:[buff('cert-'+id)]}));
  return {version:1,members:[{userId:'alex',role:'owner'},{userId:'b'},{userId:'c'}],state:{
    series:'Kanto',gym:1,phaseState:{'Kanto:G1':{currentPhase:'action'}},players,pokemonRecords}};
}
function body(g){
  return {command:'declare-retirement',requestId:'open-'+g.version,expectedVersion:g.version,playerId:'a',perkId:retirement.id,targetPlayerId:'b',pokemonIds:['b1','b2','b3']};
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
for(const quick of [true,false])test((quick?'Quick Guard':'Immunity')+' negates before the rival chooses, cost and use stay spent',()=>{
  let g=fixture();
  g.state.players[1].perks=['Quick Guard','Iron Barbs'];
  g.state.players[1].inventory=[{id:'guard',type:'TOKEN',name:'Immunity'}];
  g=declare(g);
  const c={...input(g),playerId:'b',...(quick?{paymentSource:'quick-guard'}:{inventoryRecordId:'guard'})};
  g=passes(ok(require('../referee-response-command').apply(g,c)));
  g=ok(require('../referee-response-resolution').apply(g,input(g)));
  assert.equal(g.state.interactionEvents[0].resolution,'negated');
  assert.ok(!g.state.interactionEvents.some(e=>e.status==='open'));
  assert.equal(g.state.players[0].balance,3000);
  assert.equal(retirement.available(g,'a'),false);
});
for(const angel of [false,true])test((angel?'Guardian Angel':'Presence')+' protects the chosen nominee only',()=>{
  let g=fixture(),s=g.state;
  if(angel){
    s.seriesOrder=['Previous','Kanto'];
    s.lingeringStatuses=[require('../guardian-angel').apply({...s,series:'Previous',gym:9},{id:'guardian',playerId:'b'},now).effect];
  }else{
    Object.assign(s.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
    s.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presenceGymKey:'Kanto:G1',presence:2}};
  }
  g=choose(stage(g));
  const e=pending(g);
  assert.deepEqual((e.payload.guardianPending||e.payload.presencePending).pokemonIds,['b2']);
  assert.ok(!e.payload.retirementPending);
  const cmd={playerId:'b',activityId:e.id,pokemonIds:['b2'],requestId:'defend',expectedVersion:g.version};
  g=ok(angel?require('../guardian-choice').execute(g,'b',cmd,now):require('../class-presence-choice').execute(g,'b',{...cmd,protect:true},now));
  assert.ok(!pending(g));
  assert.equal(roster.retired(g.state,'b2'),false);
  assert.equal(g.state.players[0].balance,3000);
});
test('Successful retirement triggers Iron Barbs and blocks locked teams, Counter Team and Parting Shot',()=>{
  let g=fixture();
  g.state.players[1].perks=['Iron Barbs'];
  g=choose(stage(g));
  assert.equal(g.state.interactionEvents.filter(e=>e.sourceType==='iron-barbs').length,1);
  const s=g.state;
  s.phaseState['Kanto:G1']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  s.phaseState['Kanto:G1'].battlePhase.counterTeamPlayers=['b'];
  assert.ok(roster.partyFormats(s,'b').includes('counter-team'));
  const draft={id:'build',playerId:'b',slots:[{pokemonRecordId:'b2',moves:['Tackle'],ability:'Sand Veil'}]};
  const result=require('../server-team-rules').validateTeam(s,'b',draft,Date.parse(now));
  assert.ok(result.issues.some(i=>i.message.includes('Forced Retirement')));
  const gymId='Kanto:G1';
  s.phaseState[gymId].battlePhase={substep:'teamPreview'};
  s.battleSchedules={[gymId]:{generatedBattles:[{id:'match',player1Id:'b',player2Id:'c',status:'Not Started'}]}};
  const lockedSlots=['b1','b2','b3','b4','b5','b6','b7'].map(pokemonRecordId=>({pokemonRecordId}));
  s.battleTeams={[gymId]:{b:{locked:true,reinforcementsReserve:true,lockedSlots}}};
  assert.match(require('../ranger-reserve-commands').execute(g,'b',{command:'prepare-reserve',requestId:'swap',gymId,
    playerId:'b',battleId:'match',reserveId:'b1',expectedVersion:g.version},now).error,/Forced Retirement/);
  s.battleTeams[gymId].b.lockedSlots=[];
  assert.ok(!roster.partingShotOptions(s,'b',require('../token-control-effects')).reserves.some(m=>m.id==='b2'));
});
test('A chosen linked nominee is removed only on a successful retirement, with credit and correction intact',()=>{
  for(const protectedTarget of [false,true]){
    const initial=fixture(),s=initial.state;
    s.players[1].perks=['Call Of The Goated','Iron Barbs','Emergency Exit','Downgrade'];
    s.perkSystem={assignments:[{id:'link',playerId:'b',perkId:'call-of-the-goated',status:'active',linkedPokemonId:'b2'}]};
    if(protectedTarget)require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'b2'},{series:'Kanto',gym:1,makeId:()=> 'shield'});
    const staged=stage(initial);
    assert.equal(staged.state.pokemonRecords[2].status,'Active');
    const done=choose(staged),after=done.state;
    assert.equal(after.pokemonRecords[2].status,protectedTarget?'Active':'Removed');
    assert.equal(after.perkSystem.assignments[0].status,protectedTarget?'active':'removed');
    assert.equal(after.interactionEvents.some(e=>e.sourceType==='iron-barbs'),!protectedTarget);
    assert.equal(after.interactionEvents.some(e=>e.sourceType==='emergency-exit'),false);
    const restored=reverse(done);
    assert.deepEqual(restored.state.perkSystem,s.perkSystem);
    assert.deepEqual(restored.state.pokemonRecords,s.pokemonRecords);
  }
});
function reverse(g){
  for(const d of [...g.undoFoundation.decisions].reverse())
    g=reload(ok(undo.execute(g,'alex',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},'undo')));
  return g;
}
function stage(g){
  g=passes(declare(g));
  const c=input(g);
  g=reload(ok(root.apply(g,c,now)));
  assert.equal(root.apply(g,c,now).ok,false);
  assert.ok(root.apply(g,input(g),now).duplicate);
  assert.deepEqual(pending(g).payload.retirementPending.pokemonIds,['b1','b2','b3']);
  return g;
}
function choose(g,key='b2'){
  const c={command:'choose-retirement',playerId:'b',activityId:pending(g).id,pokemonId:key,requestId:'answer',expectedVersion:g.version};
  assert.equal(commands.execute(g,'alex',c,now).ok,false);
  assert.equal(commands.execute(g,'b',{...c,pokemonId:'b4'},now).ok,false);
  g=reload(ok(commands.execute(g,'b',c,now)));
  assert.ok(commands.execute(g,'b',c,now).duplicate);
  return g;
}
test('One rival chooses after responses, Payday and cost persist once through reload and undo',()=>{
  let g=fixture();
  g.state.lingeringStatuses=[{id:'pay',type:'payday',status:'active',series:'Kanto',gym:1,targetPlayerId:'b'}];
  g.state.players[1].perks=['Overextension'];
  g=stage(g);
  assert.equal(pending(g).payload.overextension.length,1);
  assert.equal(g.state.players[0].balance,2000);
  assert.equal(g.state.players[1].balance,6000);
  assert.equal(roster.retired(g.state,'b2'),false);
  g=choose(g);
  assert.ok(roster.retired(g.state,'b2'));
  assert.equal(commands.execute(g,'alex',body(g),now).ok,false);
  assert.match(JSON.stringify(g.state.log),/Gible/);
  g=reverse(g);
  assert.deepEqual(g.state.players.map(p=>p.balance),[5000,5000,5000]);
  assert.equal(g.state.moneyLedger.length,0);
  assert.equal(roster.retired(g.state,'b2'),false);
  assert.ok(retirement.available(g,'a'));
});
test('A retired record follows trade and evolution, never leaving its roster, through Gym End',()=>{
  const g=choose(stage(fixture())),s=g.state,m=s.pokemonRecords[2];
  assert.equal(m.status,'Active');
  assert.equal(m.effectBuffs[0].status,'active');
  m.trainerId='a';m.name='Gabite';
  assert.ok(roster.activeRoster(s,'a').includes(m));
  const rules=require('../server-team-rules');
  assert.equal(rules.pokemonAvailableForLock(s,m,{}),false);
  s.phaseState['Kanto:G1']={currentPhase:'shop',flowState:'endGym'};
  require('../referee-lifecycle').settle(s,now);
  assert.equal(s.lingeringStatuses.find(r=>r.type===retirement.id).status,'expired');
  assert.ok(rules.pokemonAvailableForLock(s,m,{}));
});
for(const type of ['substitute-attached','substitute-doll','old-reliable'])test('Rival can select '+type+' with no reselection or Iron Barbs',()=>{
  let g=fixture();
  g.state.players[1].perks=['Iron Barbs'];
  g.state.lingeringStatuses=[{type,id:'shield',status:'active',targetPlayerId:'b',targetPokemonId:'b2',series:'Kanto',gym:1,payload:{blocksNextAffectingEffect:true}}];
  g=choose(stage(g));
  assert.equal(g.state.lingeringStatuses[0].status,'consumed');
  assert.ok(!g.state.interactionEvents.some(e=>e.status==='open'));
  assert.ok(!roster.retired(g.state,'b2'));
  assert.equal(g.state.players[0].balance,3000);
});
test('Reject invalid nominations, insufficient payment and removal of the last legal member',()=>{
  const g=fixture(),c=body(g);
  for(const pokemonIds of [['b1'],['b1','b2','b2'],['a1','b2','b3'],['b1','b2','c1']])
    assert.equal(commands.execute(g,'alex',{...c,pokemonIds},now).ok,false);
  assert.deepEqual(retirement.candidates(g.state,'c'),[]);
  g.state.players[0].balance=1999;
  assert.equal(commands.execute(g,'alex',c,now).ok,false);
  g.state.players[0].balance=2000;
  g.state.pokemonRecords=g.state.pokemonRecords.filter(m=>!['b3','b4'].includes(m.id));
  ok(commands.execute(g,'alex',{...c,pokemonIds:['b1','b2']},now));
});
