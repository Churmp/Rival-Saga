'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {preview,provisional,choice,prepare,curtain,settle,send,done,gymId,transformation}=require('./actor-curtain-fixture');
const roles=require('../class-actor-roles'),api=require('../class-curtain-call');
const project=require('../private-gameplay-delivery').project;
const stateOf=g=>g.state.classStateByPlayerId.b;
const child=g=>g.state.interactionEvents.find(e=>e.payload?.classAbility==='curtain-call');
const slot=g=>g.state.battleTeams[gymId].b.lockedSlots[0].pokemonRecordId;
const undo=(g,d)=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version});
const confirm=g=>send(g,'reconfirm-parting-shot',{activityId:'root'},'b');
test('Curtain Call is a private Passive with no independent copying or companion Class',()=>{
  const g=preview(),entry=require('../class-copy-registry')[curtain];
  assert.equal(entry.copyMode,'PASSIVE');
  assert.equal(entry.performable,false);
  assert.equal(require('../class-ability-source').forClass(g.state,'b','Fairy Tale Girl'),undefined);
  assert.deepEqual(project(g,'alice').curtainCall,[]);
  const rows=v=>v.byPlayer.flatMap(p=>p.rows.filter(r=>r.key==='class:'+curtain));
  for(const mode of ['current','stored','paid','absent']){
    const room=preview(mode);
    const owner=rows(project(room,'bob').effectStatus);
    assert.deepEqual(owner.map(r=>r.status),mode==='absent'?[]:['passive']);
    assert.deepEqual(rows(require('../effect-delivery').project(room,'bob')),owner);
    assert.deepEqual(rows(project(room,'alice').effectStatus),[]);
  }
  const [offer]=project(g,'bob').curtainCall;
  assert.ok(offer.actorRole);
  assert.deepEqual(offer.slots[0].curses.map(c=>c.id),['first','second']);
  assert.equal(JSON.stringify(offer).includes('Sand Veil'),false);
});
test('Stealing Vow can add Curtain Call without replacing the current Role or paying twice',()=>{
  const {room,vow}=require('./actor-silence-fixture');
  const g=room(vow,'steal',{role:transformation});
  const [offer]=require('../class-actor-response').offers(g,'b');
  assert.ok(offer.followUps.includes(curtain));
  const taken=done(send(g,'actor-copy',{eventId:offer.eventId,mode:'steal',targetPokemonId:'p1',
    followUp:curtain,additional:true},'b'));
  const d=taken.undoFoundation.decisions.at(-1);
  const {spotlight,actorRoles}=stateOf(taken);
  assert.equal(spotlight,1);
  assert.equal(actorRoles.current.id,transformation);
  assert.deepEqual(actorRoles.stored.map(r=>[r.id,r.kind,r.paidBy]),[[curtain,'spotlight',d.id]]);
  assert.deepEqual(stateOf(done(undo(taken,d))),stateOf(g));
  const saved=settle(taken);
  saved.state.battleTeams=preview().state.battleTeams;
  saved.state.phaseState[gymId].battlePhase.substep='teamPreview';
  const choice=api.selection(saved.state,{playerId:'b',outgoingPokemonId:'p1'});
  assert.equal(choice.curtain.roleOrigin,d.id);
});
test('Only the owner chooses an eligible Curse and identical preparation retries are harmless',()=>{
  const g=provisional(),run=(user,fields={})=>require('../player-team-commands').execute(g,user,
    {command:'prepare-parting-shot',playerId:'b',...choice,requestId:'prepare',expectedVersion:g.version,...fields},new Date().toISOString());
  assert.equal(run('alice').status,403);
  for(const curseId of [undefined,'other'])assert.equal(run('bob',{curseId}).ok,false);
  assert.equal(run('bob',{expectedVersion:0}).ok,false);
  const version=g.version;
  Object.assign(g,done(run('bob')));
  assert.equal(run('bob',{expectedVersion:version}).duplicate,true);
  assert.equal(run('bob',{curseId:'first'}).ok,false);
  assert.equal(g.privateGameplayRecords.filter(r=>r.kind==='parting-shot-preparation').length,1);
});
for(const mode of ['current','stored','paid'])for(const shield of [false,true])test('Curtain Call '+mode+' · Substitute '+shield+' · separate protection and ordered correction',()=>{
  const g=prepare(provisional(mode,shield)),swapped=settle(g),parent=swapped.undoFoundation.decisions.at(-1);
  assert.equal(parent.curtain.roleId,curtain);
  assert.ok(parent.curtain.roleOrigin);
  assert.equal(child(swapped).payload.targetPokemonId,'p3');
  assert.equal(confirm(swapped).ok,false);
  const saved=settle(swapped);
  assert.equal(slot(saved),'p3');
  assert.deepEqual(saved.state.lingeringStatuses.slice(0,2).map(r=>r.status),['active','cleansed']);
  assert.equal(saved.state.lingeringStatuses.filter(r=>r.sourceEffectId===child(saved).id).length,shield?0:1);
  if(shield)assert.equal(saved.state.lingeringStatuses.find(r=>r.id==='shield').status,'consumed');
  assert.equal(!!require('../class-fairy-tale').view(saved,'b')?.key,!shield&&mode!=='current');
  assert.deepEqual(stateOf(saved),stateOf(g));
  assert.equal(undo(saved,parent).ok,false);
  assert.ok(confirm(saved).ok);
  let back=saved;
  for(const d of saved.undoFoundation.decisions.slice(g.undoFoundation.decisions.length).reverse())back=done(undo(back,d));
  assert.equal(slot(back),'p1');
  assert.equal(child(back),undefined);
  assert.deepEqual(back.state.lingeringStatuses,g.state.lingeringStatuses);
  assert.deepEqual(stateOf(back),stateOf(g));
});
test('Stored Curtain Call expires, does not stack and never survives Class loss or suppression',()=>{
  const g=preview('stored'),s=g.state;
  const stored=stateOf(g).actorRoles.stored[0];
  stored.gym=2;
  assert.ok(api.view(g,'b'));
  stored.gym=1;
  assert.equal(api.view(g,'b'),undefined);
  roles.replace(s,'b',curtain,false,'new');
  roles.replace(s,'b',curtain,false,'paid',true);
  assert.equal(project(g,'bob').curtainCall.length,1);
  s.modifierInstances=[{id:'off',modifierId:'classless-gym',gymKey:gymId,status:'active'}];
  assert.equal(api.view(g,'b'),undefined);
  s.modifierInstances=[];
  s.players[1].trainerClass='';
  assert.equal(api.view(g,'b'),undefined);
});
test('Losing or gaining the Passive after preparation cannot apply half a swap upgrade',()=>{
  for(const mode of ['absent','current']){
    const g=prepare(provisional(mode),mode==='absent'?{curseId:undefined}:{});
    roles.replace(g.state,'b',mode==='absent'?curtain:transformation,false,'change');
    const saved=settle(g);
    assert.equal(slot(saved),'p3');
    assert.equal(child(saved),undefined);
    assert.equal(saved.state.lingeringStatuses[1].status,'active');
  }
});
test('Ancient Roar moves the copied Silence to the actual incoming Pokémon',()=>{
  const g=provisional('stored'),s=g.state;
  Object.assign(s.players[0],{trainerClass:'Dragon Tamer',trainerClassInstanceId:'dragon'});
  s.classStateByPlayerId.a={className:'Dragon Tamer',instanceId:'dragon'};
  s.pokemonRecords.push({trainerId:'b',id:'other',name:'Pichu',status:'Active',rosterType:'Active'});
  const ready=require('./referee-response-fixture').passAll(prepare(g));
  const selected=done(send(ready,'ancient-roar',{swapId:'root',incomingPokemonId:'other'}));
  const revised=done(send(selected,'ancient-roar',{swapId:'root',incomingPokemonId:'other',
    incomingSet:{selectedBattleSpecies:'Pichu',ability:'Static',moves:['Thunder Shock']}},'b'));
  const saved=settle(settle(revised));
  assert.equal(slot(saved),'other');
  assert.equal(child(saved).payload.targetPokemonId,'other');
  assert.deepEqual(saved.state.lingeringStatuses.at(-1).affectedRosterInstanceIds,['other']);
});
test('No legal cleanse still swaps and opens a separate Silence under Devil’s Contract',()=>{
  const g=provisional('stored');
  g.state.lingeringStatuses.push({id:'contract',type:'devil-s-contract',targetPokemonId:'p1',status:'active',series:'Kanto',gym:2});
  assert.deepEqual(api.view(g,'b').slots[0].curses,[]);
  const saved=settle(settle(prepare(g,{curseId:undefined})));
  assert.equal(saved.state.lingeringStatuses[1].status,'active');
  assert.ok(child(saved));
});
