'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,input}=require('./actor-team-fixture');
const teams=require('../player-team-commands'),roles=require('../class-actor-roles'),copies=require('../class-actor-response');
const clone=v=>JSON.parse(JSON.stringify(v));
const now='2026-12-19T19:00:00Z';
const run=(g,c,user='alice')=>teams.execute(g,user,{requestId:'r'+g.version,expectedVersion:g.version,...c},now);
const ok=r=>{assert.ok(r.ok,r.error);return clone(r.game);};
function undo(g){
  const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
  return ok(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,expectedVersion:g.version,requestId:'reverse'+g.version},now));
}
function visible(g,kind){
  const s=g.state,p=s.players[0],mon=s.pokemonRecords[0];
  const moves=require('../server-team-rules').createAccess(s).moveOptionsForPokemon(mon,p);
  return kind==='old-friends'?moves.some(m=>m.name==='Thunder Shock'):moves.some(m=>m.sourceLabel.startsWith('Shared Technique'));
}
for(const [kind,ability] of [['old-friends','veteran.old-friends'],['shared-technique','snowboarder-skier.shared-technique']]){
  const c=input(kind,'ninja'),bad=kind==='old-friends'?{donorId:'aroma4'}:{pokemonIds:['aroma1','ninja2']};
  test(kind+' Role spends on commit, grants only the chosen access, respects suppression, and reverses',()=>{
    const g=fixture(kind);
    roles.replace(g.state,'ninja',ability,false,'casting:test');
    assert.equal(visible(g,kind),false);
    assert.equal(run(g,{...c,...bad}).ok,false);
    const saved=ok(run(g,c));
    assert.equal(saved.state.classStateByPlayerId.ninja.actorRoles.current.spent,true);
    assert.equal(visible(saved,kind),true);
    assert.equal(run(saved,c).ok,false);
    const suppressed=clone(saved);
    suppressed.state.modifierInstances=[{id:'off',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
    assert.equal(visible(suppressed,kind),false);
    const changed=clone(saved);
    roles.replace(changed.state,'ninja','professor.research-mentor',false,'steal:1');
    assert.equal(visible(changed,kind),false);
    if(kind==='old-friends'){
      saved.state.lingeringStatuses=[{id:'haze',type:'curse-haze',isCurse:true,status:'active',series:'Kanto',gym:3,targetPokemonId:'ninja0',applicationScope:'rosterInstance',payload:{negateBuffs:true}}];
      assert.equal(visible(saved,kind),true);
    }else{
      const edited=ok(run(saved,{...c,pokemonIds:['ninja2','ninja3']}));
      assert.deepEqual(undo(edited).state.sharedTechniqueSelections,saved.state.sharedTechniqueSelections);
      assert.equal(edited.state.classStateByPlayerId.ninja.actorRoles.current.declarationId,saved.state.sharedTechniqueSelections.ninja.id);
    }
    const reverted=undo(saved);
    assert.equal(visible(reverted,kind),false);
    assert.equal(reverted.state.classStateByPlayerId.ninja.actorRoles.current.spent,false);
  });
  test(kind+' Quick Change checks private materials, replay, live timing, and source undo',()=>{
    const g=fixture(kind);
    roles.replace(g.state,'ninja','professor.research-mentor',false,'casting:test');
    const original=ok(run(g,input(kind,'aroma'),'bob'));
    const [offer]=copies.offers(original,'ninja');
    assert.equal(offer?.abilityId,ability);
    assert.deepEqual(copies.offers(original,'aroma'),[]);
    const copy={...c,command:'actor-copy',mode:'quick',eventId:offer.eventId,requestId:'copy'};
    assert.equal(run(original,copy,'bob').status,403);
    assert.equal(run(original,{...copy,...bad}).ok,false);
    const locked=clone(original);
    locked.state.battleTeams={'Kanto:G3':{ninja:{locked:true}}};
    assert.equal(run(locked,copy).ok,false);
    const saved=ok(run(original,copy));
    assert.equal(visible(saved,kind),true);
    assert.equal(saved.state.classStateByPlayerId.ninja.actorRoles.current.id,'professor.research-mentor');
    assert.equal(run(saved,copy).duplicate,true);
    assert.equal(run(saved,{...copy,...bad}).ok,false);
    assert.equal(require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:offer.eventId,expectedVersion:saved.version,requestId:'early'},now).ok,false);
    const reversed=undo(saved);
    assert.equal(visible(reversed,kind),false);
    assert.equal(undo(reversed).undoFoundation.decisions[0].status,'undone');
  });
}
test('Shared Technique edits never reopen Quick Change and exact Ice donors cannot lock',()=>{
  const kind='shared-technique',g=fixture(kind),rules=require('../server-team-rules');
  const original=ok(run(g,input(kind,'aroma'),'bob'));
  const edited=ok(run(original,{...input(kind,'aroma'),pokemonIds:['aroma2','aroma3']},'bob'));
  assert.deepEqual(copies.offers(edited,'ninja'),[]);
  roles.replace(g.state,'ninja','snowboarder-skier.shared-technique',false,'casting:test');
  const saved=ok(run(g,input(kind,'ninja'))),s=saved.state;
  const moves=()=>rules.createAccess(s).moveOptionsForPokemon(s.pokemonRecords[0],s.players[0])
    .filter(m=>m.sourceLabel.startsWith('Shared Technique'));
  const tm=moves().find(m=>m.source==='tm-unowned');
  assert.ok(tm&&!tm.assignable);
  s.players[0].inventory.push({id:'tm',name:tm.name,moveName:tm.name,type:'TM'});
  assert.ok(moves().some(m=>m.name===tm.name&&m.inventoryRecordId==='tm'&&m.assignable));
  assert.ok(!rules.pokemonAvailableForLock(s,s.pokemonRecords[1],rules.ruleOptions(s)));
  const lock={command:'submit-team',playerId:'ninja',gymId:'Kanto:G3',buildId:'ninja-team'};
  s.teambuilder.buildsByPlayerId.ninja[0].slots[0].moves=['Amnesia'];
  const bad=clone(saved);
  bad.state.teambuilder.buildsByPlayerId.ninja[0].slots.push({pokemonRecordId:'ninja2',moves:[]});
  assert.match(run(bad,lock).error,/Shared Technique/);
  const locked=ok(run(saved,lock));
  assert.equal(run(locked,{...input(kind,'ninja'),pokemonIds:[]}).ok,false);
  s.phaseState['Kanto:G3'].currentPhase='battle-results';
  assert.equal(visible(saved,kind),false);
});
test('Old Friends limits follow the trainer and move history survives recopy during Actor tenure',()=>{
  const kind='old-friends',c=input(kind,'ninja'),g=fixture(kind);
  const recast=s=>{
    roles.replace(s,'ninja','professor.research-mentor',false,'casting:other');
    roles.replace(s,'ninja','veteran.old-friends',false,'casting:legacy');
  };
  recast(g.state);
  const saved=ok(run(g,c));
  recast(saved.state);
  assert.equal(run(saved,{...c,move:'Thunderbolt'}).ok,false);
  saved.state.gym=4;
  saved.state.phaseState['Kanto:G4']=saved.state.phaseState['Kanto:G3'];
  assert.equal(visible(saved,kind),false);
  assert.equal(run(saved,{...c,gymId:'Kanto:G4'}).ok,false);
  assert.ok(run(saved,{...c,gymId:'Kanto:G4',move:'Thunderbolt'}).ok);
});
