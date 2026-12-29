'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {trial,fairy,dragons,end,silence,resolve,done,reload}=require('./actor-trigger-fixture');
const project=require('../private-gameplay-delivery').project;
const team=require('../player-team-commands').execute;
const undo=require('../undo-commands').execute;
const boundary=require('../referee-boundary-undo');
const transform=require('../class-fairy-tale');
const now='2026-12-22T10:00:00Z';
const role=(g,id)=>g.state.classStateByPlayerId[id].actorRoles.current;
const last=g=>g.undoFoundation.decisions.findLast(r=>r.status==='available');
const correct=(g,d=last(g))=>undo(g,'host',{command:'undo',decisionId:d.id,expectedVersion:g.version,requestId:'undo'+g.version},now);
const options=g=>project(g,'owner').starterTrialOptions;
const choices=g=>project(g,'owner').fairyTale;
const replace=(g,id,abilityId)=>require('../class-actor-roles').replace(g.state,id,abilityId,false,'replacement');
const suppress=g=>g.state.modifierInstances=[{id:'off',modifierId:'classless-gym',gymKey:'Kanto:G'+g.state.gym,status:'active'}];
function claim(g,offer=options(g)[0]){
  return {command:'dragon-trial',playerId:'ninja',pokemonId:offer.pokemonId,move:offer.moves[0]?.name||'',
    expectedVersion:g.version,requestId:'pick'+g.version};
}
function grant(g){
  return {command:'fairy-tale-transformation',playerId:'b',key:choices(g)[0].key,move:'Moonblast',ability:'Levitate',
    expectedVersion:g.version,requestId:'grant'+g.version};
}
function verifyCommand(g,c){
  assert.equal(team(g,'other',c,now).status,403);
  assert.equal(team(g,'host',c,now).status,403);
  assert.equal(team(g,'owner',{...c,expectedVersion:g.version-1},now).ok,false);
  const next=done(team(g,'owner',c,now));
  assert.ok(team(next,'owner',c,now).duplicate);
  assert.equal(team(next,'owner',{...c,move:'changed'},now).ok,false);
  assert.equal(team(next,'owner',{...c,requestId:'more',expectedVersion:next.version},now).ok,false);
  assert.equal(undo(next,'owner',{command:'undo',decisionId:last(next).id,expectedVersion:next.version,requestId:'unauthorized'},now).ok,false);
  return next;
}
function permanent(g,id,abilityId,pokemonId,count){
  const p=g.state.pokemonRecords.find(p=>p.id===pokemonId);
  assert.equal(p.effectBuffs.length,count);
  for(const b of p.effectBuffs){
    assert.equal(b.duration,'permanent');
    assert.equal(b.roleId,abilityId);
    assert.equal(b.roleOrigin,role(g,id).origin);
    assert.equal(b.classInstanceId,'actor');
  }
  assert.equal(role(g,id).spent,false);
  assert.equal(g.state.classStateByPlayerId[id].spotlight,2);
  assert.match(g.state.log[0].item,/Actor/);
  assert.deepEqual(project(g,'owner').actorCopies,[]);
}
for(const [id,ability,make] of [['ninja',trial,()=>end(dragons())],['b',fairy,()=>resolve(silence())]])
test('Only the owner sees the pending Role follow-up in full and compact guidance · '+ability,()=>{
  const g=make(),key='class:'+ability;
  const rows=v=>v.byPlayer.flatMap(p=>p.rows.filter(r=>r.actorRole));
  const compact=(game,user)=>require('../effect-delivery').project(game,user);
  const expected=rows(project(g,'owner').effectStatus);
  assert.equal(expected.length,1);
  assert.equal(expected[0].key,key);
  assert.equal(expected[0].status,'ready');
  assert.deepEqual(rows(compact(g,'owner')),expected);
  for(const user of ['other','host']){
    assert.deepEqual(rows(project(g,user).effectStatus),[]);
    assert.deepEqual(rows(compact(g,user)),[]);
  }
  assert.ok(!compact(g,'owner').usage.some(r=>r.playerId===id&&r.key===key));
  const roleBefore=role(g,id);
  let next=g;
  for(let i=0;i<(ability===trial?3:1);i++)
    next=done(team(next,'owner',ability===trial?claim(next):grant(next),now));
  assert.deepEqual(role(next,id),roleBefore);
  assert.deepEqual(rows(compact(next,'owner')),[]);
  assert.deepEqual(rows(compact(done(correct(next)),'owner')),expected);
});
test('Actor earns each qualifying Dragon once at Gym End, with private Egg Moves and ordered boundary correction',()=>{
  const original=dragons(),patch={};
  assert.deepEqual(options(original),[]);
  const g=end(reload(original),patch);
  const d=boundary.capture(original,g,{id:'end',type:'gameflow-advance'},patch);
  require('../class-dragon-trial').settle(g,original.state,patch,now);
  assert.equal(patch.log.length,3);
  assert.deepEqual(options(g).map(r=>[r.pokemonId,r.levels,!!r.moves.length]),[['n-1',3,true],['n-2',3,true],['n-3',3,false]]);
  assert.deepEqual(project(g,'other').starterTrialOptions,[]);
  assert.deepEqual(project(g,'host').starterTrialOptions,[]);
  assert.equal(team(g,'owner',{...claim(g),move:''},now).ok,false);
  assert.equal(team(g,'owner',{...claim(g),pokemonId:'n-3'},now).ok,false);
  assert.match(require('../class-starter-trial').snapshotConflict(g.state,{...g.state,gym:4},'dragon-trial'),/pending/);
  const first=verifyCommand(g,claim(g));
  permanent(first,'ninja',trial,'n-1',2);
  assert.equal(first.state.pokemonRecords[0].effectBuffs[0].amount,3);
  assert.deepEqual(first.state.pokemonRecords[0].effectBuffs[1].moveNames,[claim(g).move]);
  assert.ok(boundary.reason(first,d));
  const second=verifyCommand(first,claim(first)),all=verifyCommand(second,claim(second));
  permanent(all,'ninja',trial,'n-3',1);
  assert.deepEqual(options(all),[]);
  const restored=done(correct(done(correct(done(correct(all))))));
  assert.deepEqual(options(restored),options(g));
  assert.equal(boundary.reason(restored,d),'');
  boundary.reverse(restored,d,now);
  assert.equal(restored.state.pokemonRecords.some(p=>p.dragonTrials?.length),false);
});
test('Trial uses only verified individual locked results and an active Role at Gym End',()=>{
  const short=dragons();
  short.state.battleRecords[0].player1Pokemon[0].kos=20;
  for(const i of [1,2])short.state.battleRecords[0].player1Pokemon[i].kos=1;
  assert.deepEqual(options(end(short)),[]);
  const invalid=dragons();invalid.latestCompletedBattleTargets.battleRecordIds=[];
  assert.throws(()=>end(invalid),/verified/);
  const suppressed=dragons();suppress(suppressed);
  assert.deepEqual(options(end(suppressed)),[]);
  const late=dragons();replace(late,'ninja',fairy);end(late);replace(late,'ninja',trial);
  assert.deepEqual(options(end(late)),[]);
  const switched=dragons();
  switched.state.battleTeams['Kanto:G3'].ninja.lockedSlots[0].selectedBattleSpecies='Charmander';
  assert.deepEqual(options(end(switched)).map(o=>o.pokemonId),['n-2','n-3']);
});
test('Earned Trial rewards retain their source after Role replacement, without another trigger',()=>{
  const g=end(dragons()),origin=role(g,'ninja').origin;
  replace(g,'ninja',fairy);
  const next=verifyCommand(g,claim(g));
  assert.equal(next.state.pokemonRecords[0].effectBuffs[0].roleOrigin,origin);
  assert.equal(role(next,'ninja').id,fairy);
  assert.equal(options(next).length,2);
  assert.deepEqual(choices(next),[]);
});
test('Each newly Silenced copy receives its own permanent pair. Correct the grants before the Curse',()=>{
  const g=resolve(silence({second:true})),original=last(g);
  assert.equal(original.fairyApplications.length,2);
  assert.deepEqual(project(g,'other').fairyTale,[]);
  assert.deepEqual(project(g,'host').fairyTale,[]);
  const c=grant(g),offer=choices(g)[0];
  for(const a of ['Intimidate','Synchronize','Levitate'])assert.ok(offer.abilities.includes(a));
  for(const invalid of [{ability:'Wonder Guard'},{move:'Flamethrower'},{key:'unknown'}])
    assert.equal(team(g,'owner',{...c,...invalid},now).ok,false);
  const first=verifyCommand(g,c);
  permanent(first,'b',fairy,'gible0',2);
  assert.notEqual(choices(first)[0].key,c.key);
  assert.equal(first.state.pokemonRecords[1].effectBuffs,undefined);
  const final=verifyCommand(first,{...grant(first),ability:'Intimidate'});
  permanent(final,'b',fairy,'gible1',2);
  assert.deepEqual(choices(final),[]);
  assert.equal(transform.auraTriggers(g.state,final.state,last(final).changes).length,0);
  assert.match(correct(final,original).error,/Transformation/);
  const restored=done(correct(done(correct(final))));
  assert.deepEqual(choices(restored),choices(g));
  const clean=done(correct(restored));
  assert.deepEqual(choices(clean),[]);
  assert.equal(clean.state.lingeringStatuses.length,0);
});
test('No Transformation for a Substitute, suppressed Actor, late copy or replaced Class instance',()=>{
  const saved=resolve(silence({shield:true}));
  assert.deepEqual(choices(saved),[]);
  assert.equal(saved.state.lingeringStatuses.find(r=>r.type==='substitute-attached').status,'consumed');
  const clean=done(correct(saved));
  assert.equal(clean.state.lingeringStatuses.find(r=>r.type==='substitute-attached').status,'active');
  const suppressed=silence();suppress(suppressed);
  const result=resolve(suppressed);result.state.modifierInstances=[];
  assert.deepEqual(choices(result),[]);
  const missed=silence();replace(missed,'b',trial);
  const late=resolve(missed);replace(late,'b',fairy);
  assert.deepEqual(choices(late),[]);
  const pending=resolve(silence()),c=grant(pending);
  pending.state.players[1].trainerClassInstanceId=pending.state.classStateByPlayerId.b.instanceId='different';
  assert.deepEqual(choices(pending),[]);
  assert.equal(team(pending,'owner',c,now).ok,false);
});
test('Only a fresh Silence transition triggers, even when several effects arrive together',()=>{
  const before=silence(),after=resolve(reload(before)),s=after.state;
  const first=s.lingeringStatuses[0];
  const extra=reload(s);extra.lingeringStatuses.push({...first,id:'extra'});
  const d={};transform.capture(s,{state:extra},d,['extra']);
  assert.equal(d.fairyApplications,undefined);
  transform.capture(before.state,{state:extra},d,[first.id,'extra']);
  assert.equal(d.fairyApplications.length,1);
  const cleared=reload(s);cleared.lingeringStatuses=[];
  transform.capture(cleared,{state:extra},d,['extra']);
  assert.equal(d.fairyApplications.length,1);
  assert.equal(d.fairyApplications[0].statusId,'extra');
});
test('Transformation grants remain usable after the Role, Class and Silence end',()=>{
  const g=resolve(silence()),saved=verifyCommand(g,grant(g));
  replace(saved,'b',trial);
  const s=saved.state;
  delete s.classStateByPlayerId.b;
  s.players[1].trainerClass='';
  s.gym=3;s.phaseState['Kanto:G3']={currentPhase:'action'};
  require('../referee-lifecycle').settle(s,now);
  const access=require('../server-team-rules').createAccess(s);
  const pokemonRecord=s.pokemonRecords[0],owner=s.players[1];
  assert.ok(access.legalMoveOptionsForPokemon(pokemonRecord,owner,{pokemonRecord}).some(m=>m.name==='Moonblast'));
  assert.ok(require('../team-build-validation').hasAbilityOption(access.teambuilderAbilityOptionsForPokemon(pokemonRecord,{pokemonRecord}),'Levitate'));
});
