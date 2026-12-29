'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const roar=require('../class-ancient-roar'),run=require('../player-team-commands').execute;
const now='2026-12-20T18:00:00Z',gymId='Kanto:G1';
const reload=g=>JSON.parse(JSON.stringify(g));
const initial={selectedBattleSpecies:'Magnemite',ability:'Magnet Pull',moves:['Tackle']};
const replacement={selectedBattleSpecies:'Pichu',ability:'Static',moves:['Thunder Shock']};
const input={playerId:'a',outgoingPokemonId:'out',incomingPokemonId:'in'};
function fixture(){
  const mon=(id,name)=>({id,name,trainerId:'a',status:'Active',rosterType:'Active'});
  return {version:1,members:[{role:'owner',userId:'host'}],serverLockedTeams:{[gymId]:['a']},state:{
    series:'Kanto',gym:1,log:[],players:[{id:'a',siteUserId:'alice',trainerClass:'Engineer',trainerClassInstanceId:'eng',badgePoints:2},
      {id:'b',siteUserId:'bob',trainerClass:'Dragon Tamer',trainerClassInstanceId:'drag'}],
    classStateByPlayerId:{a:{className:'Engineer',instanceId:'eng'},b:{className:'Dragon Tamer',instanceId:'drag'}},
    pokemonRecords:[mon('out','Gible'),mon('in','Magnemite'),mon('new','Pichu'),mon('other','Pidgey'),mon('high','Metagross')],
    phaseState:{[gymId]:{currentPhase:'battle',battlePhase:{substep:'rivalBattles'}}},
    battleSchedules:{[gymId]:{generatedBattles:[{id:'m',player1Id:'a',player2Id:'b',status:'Not Started'}]}},
    battleTeams:{[gymId]:{a:{locked:true,lockedSlots:[{pokemonRecordId:'out',selectedBattleSpecies:'Gible',assignedBadgePoints:1,
      setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}]}}}}};
}
function ok(r){assert.ok(r.ok,r.error);return reload(r.game);}
function declare(g,command='volt-switch'){
  return ok(run(g,'alice',{...input,command,battleId:'m',gymId,requestId:'declare',expectedVersion:g.version,incomingSet:initial},now));
}
const pick=(g,id,extra={})=>({command:'ancient-roar',swapId:id,requestId:'pick',playerId:'b',incomingPokemonId:'new',expectedVersion:g.version,...extra});
const prepare=(g,id)=>ok(run(g,'alice',pick(g,id,{playerId:'a',incomingSet:replacement,requestId:'prepare'}),now));
const confirm=(g,id,command='volt-switch')=>run(g,'host',{command:'confirm-'+command,battleId:'m',gymId,playerId:'a',declarationId:id,requestId:'confirm',expectedVersion:g.version},now);
function undo(g,d=g.undoFoundation.decisions.findLast(r=>r.status==='available')){
  return require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,expectedVersion:g.version,requestId:'undo'+g.version},now);
}
test('Volt Switch keeps the outgoing slot, private set and host confirmation. Undo restores every choice',()=>{
  let g=fixture();
  assert.deepEqual(roar.view(g,'bob'),[]);
  g=declare(g);
  const id=g.voltSwitchReceipts[0].id;
  const start=require('../battle-preparation-commands').reveal(g,{userId:'host'},{command:'start-battle',battleId:'m',gymId,expectedVersion:g.version,requestId:'early'},now);
  assert.match(start.error,/Ancient Roar/);
  const skipped=reload(g.state);
  skipped.battleSchedules[gymId].generatedBattles[0].status='Completed';
  assert.match(require('../player-team-commands').snapshotConflict(g,skipped),/Ancient Roar/);
  assert.equal(confirm(g,id).ok,false);
  assert.deepEqual(roar.view(g,'host'),[]);
  const [row]=require('../private-gameplay-delivery').project(g,'bob').ancientRoar;
  assert.deepEqual(row,{swapId:id,name:'Volt Switch',owner:'a',playerId:'b',options:[{id:'new',name:'Pichu'}]});
  const c=pick(g,id);
  assert.equal(run(g,'host',c,now).status,403);
  for(const incomingPokemonId of ['other','in','high','out','fake'])
    assert.equal(run(g,'bob',{...c,incomingPokemonId},now).ok,false);
  g=ok(run(g,'bob',c,now));
  assert.ok(run(g,'bob',c,now).duplicate);
  assert.equal(run(g,'bob',{...c,requestId:'second'},now).ok,false);
  assert.equal(confirm(g,id).ok,false);
  assert.equal(undo(g,g.undoFoundation.decisions[0]).ok,false);
  assert.equal(run(g,'alice',pick(g,id,{playerId:'a',incomingSet:initial,requestId:'wrong'}),now).ok,false);
  g=prepare(g,id);
  g=ok(confirm(g,id));
  const slot=g.state.battleTeams[gymId].a.lockedSlots[0];
  assert.equal(slot.pokemonRecordId,'new');
  assert.equal(slot.assignedBadgePoints,1);
  assert.equal(g.voltSwitchReceipts[0].incomingId,'new');
  assert.equal(roar.blocksBattle(g,'m'),false);
  g=ok(undo(g));
  assert.equal(g.state.battleTeams[gymId].a.lockedSlots[0].pokemonRecordId,'out');
  g=ok(undo(g));
  assert.equal(roar.view(g,'alice')[0].prepareId,'new');
  g=ok(undo(g));
  assert.equal(roar.view(g,'bob').length,1);
  g=ok(undo(g));
  assert.deepEqual(roar.view(g,'bob'),[]);
});
test('No alternative, designated Reserve and a passed swap do not consume Ancient Roar',()=>{
  const base=fixture();
  base.state.battleTeams[gymId].a.rangerReserve={reserveId:'new'};
  assert.deepEqual(roar.view(base,'bob'),[]);
  base.state.pokemonRecords.find(p=>p.id==='new').status='Released';
  const g=declare(base);
  assert.deepEqual(roar.view(g,'bob'),[]);
  assert.ok(confirm(g,g.voltSwitchReceipts[0].id).ok);
  const p=declare(fixture()),id=p.voltSwitchReceipts[0].id;
  const passed=ok(run(p,'bob',pick(p,id,{pass:true,incomingPokemonId:''}),now));
  assert.equal(ok(confirm(passed,id)).voltSwitchReceipts[0].incomingId,'in');
});
for(const joint of [false,true])test((joint?'Free Agency':'Free Agent')+' holds the original slot for the owner and rejects a different selection',()=>{
  const {preview,command}=require('./format-team-test-fixture');
  let g=preview();
  for(const p of ['a','b','c'])g=ok(run(g,p,command(g,p,'format-party',p==='a'?{pokemonIds:['a0','a1','a2','a3','a4','a5']}:{}),now));
  const s=g.state;
  if(joint){
    const ledger=g.formatTeamLedger['Kanto:G2'];
    ledger.freeAgencyChoices={};
    ledger.participants.find(p=>p.playerId==='c').freeAgent=true;
  }
  Object.assign(s.players[0],{trainerClass:'Dragon Tamer',trainerClassInstanceId:'drag'});
  s.classStateByPlayerId={...s.classStateByPlayerId,a:{instanceId:'drag',className:'Dragon Tamer'}};
  s.teambuilder.buildsByPlayerId.b[0].slots[5].pokemonRecordId='b6';
  const submit=()=>run(g,'b',command(g,'b','format-free-agent'),now);
  g=ok(submit());
  const row=roar.view(g,'a')[0];
  assert.deepEqual(row.options.map(o=>o.id),['b7']);
  assert.equal(submit().ok,false);
  assert.equal(run(g,'b',command(g,'b','format-keep-party'),now).ok,false);
  g=ok(run(g,'a',pick(g,row.swapId,{playerId:'a',incomingPokemonId:'b7'}),now));
  assert.equal(submit().ok,false);
  assert.equal(require('../format-team-commands').view(g,'host').trainers.find(p=>p.playerId==='b').roar,undefined);
  g.state.teambuilder.buildsByPlayerId.b[0].slots[5].pokemonRecordId='b7';
  g=ok(submit());
  if(joint){
    assert.equal(g.state.battleTeams['Kanto:G2'].b.lockedSlots[5].pokemonRecordId,'b5');
    assert.equal(g.formatTeamLedger['Kanto:G2'].stage,'free-agent');
    g=ok(run(g,'c',command(g,'c','format-keep-party'),now));
  }
  assert.equal(g.state.battleTeams['Kanto:G2'].b.lockedSlots[5].pokemonRecordId,'b7');
  assert.equal(g.formatTeamLedger['Kanto:G2'].stage,'completed');
  if(joint)g=ok(undo(g));
  g=ok(undo(g));
  assert.equal(g.state.battleTeams['Kanto:G2'].b.lockedSlots[5].pokemonRecordId,'b5');
  assert.equal(g.formatTeamLedger['Kanto:G2'].stage,'free-agent');
  g=ok(undo(g));
  assert.equal(roar.view(g,'a')[0].swapId,row.swapId);
  g=ok(undo(g));
  assert.deepEqual(roar.view(g,'a'),[]);
});
test('Legacy Substitute uses the original Battle Box and inactive pools without retrieving the replacement',()=>{
  const base=fixture(),s=base.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Winstrate Family';
  for(const [i,pool] of [[1,'inactive'],[2,'battle-box']])Object.assign(s.pokemonRecords[i],{rosterType:'Legacy',legacyPool:pool});
  let g=declare(base,'legacy-substitute');
  const id=g.legacySubstituteReceipts[0].id;
  assert.deepEqual(roar.view(g,'bob')[0].options.map(p=>p.id),['new']);
  g=prepare(ok(run(g,'bob',pick(g,id),now)),id);
  const changed=reload(g);
  changed.state.pokemonRecords[2].status='Released';
  assert.equal(confirm(changed,id,'legacy-substitute').ok,false);
  g=ok(confirm(g,id,'legacy-substitute'));
  assert.equal(g.legacySubstituteReceipts[0].incomingId,'new');
  assert.deepEqual(g.state.pokemonRecords,s.pokemonRecords);
  assert.equal(ok(undo(g)).legacySubstituteReceipts[0].incomingId,'in');
});
test('A forced source fixes the outgoing identity and alone supplies the replacement pool',t=>{
  const g=fixture(),source=require('../pre-battle-party-swap');
  const forced={id:'forced',owner:'a',name:'Forced swap fixture',out:'out',original:'in',
    candidates:()=>[{id:'in'},{id:'new'}],
    prepare(game,c,set,time){
      assert.equal(c.outgoingPokemonId,'out');
      return require('../class-volt-switch').prepareSlot(game,c,set,time);
    }};
  t.mock.method(source,'pendingReplacements',()=>[forced]);
  assert.deepEqual(roar.view(g,'bob')[0].options.map(p=>p.id),['new']);
  assert.equal(run(g,'bob',pick(g,'forced',{incomingPokemonId:'other'}),now).ok,false);
  const selected=ok(run(g,'bob',pick(g,'forced'),now));
  const ready=prepare(selected,'forced');
  assert.equal(roar.gate(ready,'forced',now).selected,'new');
  assert.deepEqual(ready.state.battleTeams,g.state.battleTeams);
  assert.equal(roar.view(ok(undo(ok(undo(ready)))),'bob').length,1);
  forced.candidates=()=>[{id:'in'}];
  assert.deepEqual(roar.view(g,'bob'),[]);
  forced.candidates=()=>[{id:'in'},{id:'new'}];
  g.serverLockedTeams[gymId]=[];
  assert.deepEqual(roar.view(g,'bob'),[]);
});
for(const actorPlayerId of ['c',null])test('Ancient Roar follows seat order after '+(actorPlayerId?'swap activator':'system target')+' and first use settles',t=>{
  const g=fixture(),s=g.state;
  for(const id of ['c','d']){
    s.players.push({id,siteUserId:id,trainerClass:'Dragon Tamer',trainerClassInstanceId:id});
    s.classStateByPlayerId[id]={instanceId:id,className:'Dragon Tamer'};
  }
  s.gymResults=[{series:'Kanto',gym:0,placements:[{playerId:'c',rank:1}]}];
  const source=require('../pre-battle-party-swap');
  const swap={actorPlayerId,id:'swap',owner:'a',name:'Swap',out:'out',original:'in',candidates:()=>[{id:'new'}],
    prepare:require('../class-volt-switch').prepareSlot};
  t.mock.method(source,'pendingReplacements',()=>[swap]);
  const [first,second,last]=actorPlayerId?['d','b','c']:['b','c','d'];
  const user=id=>id==='b'?'bob':id;
  const choose=(game,id,pass=false)=>run(game,user(id),pick(game,'swap',{playerId:id,incomingPokemonId:pass?'':'new',pass}),now);
  assert.equal(choose(g,second).ok,false);
  const passed=ok(choose(g,first,true));
  const used=ok(choose(passed,second));
  assert.equal(choose(used,last).ok,false);
  assert.equal(roar.view(ok(undo(used)),user(second)).length,1);
  swap.id='another';
  assert.equal(roar.view(used,user(first)).length,1);
});
function parting(){
  const g=require('./referee-response-fixture').undeclaredFixture(),base=fixture(),s=g.state;
  Object.assign(g,{serverLockedTeams:base.serverLockedTeams,members:base.members});
  Object.assign(s,{battleTeams:base.state.battleTeams,pokemonRecords:base.state.pokemonRecords,
    phaseState:base.state.phaseState,classStateByPlayerId:base.state.classStateByPlayerId});
  s.phaseState[gymId].battlePhase.substep='teamPreview';
  for(const player of base.state.players)Object.assign(s.players.find(p=>p.id===player.id),player);
  const e=s.interactionEvents[0],spent=s.tokenConsumptions[0];
  Object.assign(e.payload,{tokenId:'parting-shot',effectContractId:'parting-shot',tokenName:'Parting Shot',targetPokemonIds:['out','in']});
  Object.assign(spent,{tokenDefinitionId:'parting-shot',tokenName:'Parting Shot'});
  Object.assign(spent.inventoryItem,{tokenDefinitionId:'parting-shot',name:'Parting Shot'});
  g.refereeDeclarationReceipts={root:{identity:JSON.stringify([e.id,spent.id,'a'])}};
  g.privateGameplayRecords=[{kind:'parting-shot-preparation',sourceEffectId:e.id,recipientPlayerId:'a',gymId,input,
    incomingSet:initial,baseTeam:structuredClone(s.battleTeams[gymId].a)}];
  return g;
}
const resolve=g=>require('../referee-resolution-command').apply(g,{requestId:'swap',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version},now);
test('The same Gym allowance spans independent swap sources. Passing preserves it and undo restores it',()=>{
  const fresh=declare(fixture()),id=fresh.voltSwitchReceipts[0].id;
  for(const pass of [false,true]){
    const decided=ok(run(fresh,'bob',pick(fresh,id,pass?{pass:true,incomingPokemonId:''}:{}),now));
    const next=require('./referee-response-fixture').passAll(parting());
    next.undoFoundation.decisions.push(reload(decided.undoFoundation.decisions.at(-1)));
    assert.equal(roar.view(next,'bob').length,pass?1:0);
    next.undoFoundation.decisions.at(-1).status='undone';
    assert.equal(roar.view(next,'bob').length,1);
  }
});
test('Started battles, unassigned users, stale choices and suppressed Classes cannot take control',()=>{
  const g=declare(fixture()),id=g.voltSwitchReceipts[0].id,c=pick(g,id);
  assert.equal(run(g,'',c,now).ok,false);
  assert.equal(run(g,'bob',{...c,expectedVersion:0},now).ok,false);
  const started=reload(g);
  started.state.battleSchedules[gymId].generatedBattles[0].status='Started';
  assert.equal(run(started,'bob',c,now).ok,false);
  require('../class-permafrost').freeze(g.state,{playerId:'a',instanceId:'ice',targetId:'b',targetInstanceId:'drag',
    abilityId:'dragon-tamer.ancient-roar'},'freeze');
  assert.equal(run(g,'bob',c,now).ok,false);
  assert.ok(confirm(g,id).ok);
});
test('Curtain Call follows Ancient Roar to the final incoming party member',()=>{
  let g=parting();
  require('./double-major-test-fixture')(g.state,'a','Fairy Tale Girl');
  g=require('./referee-response-fixture').passAll(g);
  g=prepare(ok(run(g,'bob',pick(g,'root'),now)),'root');
  g=ok(resolve(g));
  const child=g.state.interactionEvents.find(e=>e.payload?.classAbility==='curtain-call');
  assert.equal(child.payload.targetPokemonId,'new');
  assert.match(run(g,'alice',{command:'reconfirm-parting-shot',playerId:'a',activityId:'root',expectedVersion:g.version,requestId:'ack'},now).error,/Curtain Call/);
  g=require('./referee-response-fixture').passAll(reload(g),child.id);
  const done=ok(require('../referee-resolution-command').apply(g,{requestId:'silence',activityId:child.id,promptId:'event:'+child.id,playerId:'a',expectedVersion:g.version},now));
  assert.deepEqual(done.state.lingeringStatuses.find(s=>s.type==='curse-silencing').affectedRosterInstanceIds,['new']);
  assert.ok(require('../class-fairy-tale').view(done,'a').key);
});
test('Parting Shot waits for priority, revises the preview, requires reconfirmation and restores the original on undo',()=>{
  let g=parting();
  assert.deepEqual(roar.view(g,'bob'),[]);
  g=require('./referee-response-fixture').passAll(g);
  assert.match(resolve(g).error,/Ancient Roar/);
  assert.ok(roar.view(g,'bob')[0].options.some(p=>p.id==='other'));
  const lastPass=g.undoFoundation.decisions.at(-1);
  g=ok(run(g,'bob',pick(g,'root'),now));
  assert.match(undo(g,lastPass).error,/Ancient Roar/);
  g=prepare(g,'root');
  g=ok(resolve(g));
  const w=g.state.phaseState[gymId].battlePhase.revisionWindows.at(-1);
  assert.deepEqual(w.expectedPokemonIds,['new']);
  assert.equal(w.status,'open');
  assert.ok(require('../referee-parting-shot').resolve(g,g.state.interactionEvents[0],now).duplicateResolution);
  assert.ok(g.state.battleRevealGrants.some(r=>r.rosterInstanceId==='new'));
  assert.ok(run(g,'alice',{command:'reconfirm-parting-shot',playerId:'a',activityId:'root',expectedVersion:g.version,requestId:'ack'},now).ok);
  g=ok(undo(g));
  assert.equal(g.state.battleTeams[gymId].a.lockedSlots[0].pokemonRecordId,'out');
  g=ok(undo(g));
  g=ok(undo(g));
  assert.equal(roar.view(g,'bob').length,1);
});
