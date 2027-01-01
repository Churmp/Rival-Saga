'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../player-team-commands'),rental=require('../secret-rental-commands'),preview=require('../battle-preparation-commands'),undo=require('../undo-commands');
const now='2026-12-02T12:00:00Z';let seq=0;
const {fixture}=require('./secret-rental-fixture');
test('Secondary Rich Kid has no Rental Stable without an on-obtain grant',()=>{
 const g=fixture();g.state.players[0].trainerClass='Sage';require('./double-major-test-fixture')(g.state,'a','Rich Kid');
 const before=structuredClone(g);assert.deepEqual(rental.view(g,'a').options,[]);assert.deepEqual(g,before);
});
function cmd(g,more){return {playerId:'a',requestId:'r'+(++seq),expectedVersion:g.version,gymId:'Kanto:G1',...more};}
function choose(g=fixture()){const r=api.execute(g,'alice',cmd(g,{command:'secret-rental',choice:'choose',speciesId:'gible'}),now);assert.equal(r.ok,true,r.error);return r.game;}
const row=g=>g.state.secretRentals['Kanto:G1:a'];
function lock(g){g.state.teambuilder.buildsByPlayerId.a[0].slots=[{pokemonRecordId:row(g).pokemon.id,moves:['Tackle'],ability:'Sand Veil',assignedBadgePoints:0}];const r=api.execute(g,'alice',cmd(g,{command:'submit-team',buildId:'draft'}),now);assert.equal(r.ok,true,r.error);return r.game;}
function reveal(g){return preview.reveal(g,{userId:'host'},cmd(g,{command:'reveal-preview'}),now);}
test('Rental Stable hides acquisition history and nested copies until paid Preview, including on save and reload',()=>{
  const snapshots=require('../private-draft-snapshots');
  const g=fixture(),s=g.state,stable=s.classStateByPlayerId.a.rentalStable;
  stable.push({tier:'Master Elite',classInstanceId:'rich',used:false,speciesId:'miraidon',name:'Miraidon'});
  s.classAcquisitions=[{id:'setup',targetPlayerId:'a',status:'completed',requiredEffects:[
    {kind:'rental-stable',status:'completed',selections:stable.map(({tier,name,speciesId})=>({tier,name,speciesId}))}
  ]}];
  s.log.push({id:'copy',undoData:structuredClone({previousClassStateByPlayerId:s.classStateByPlayerId,previousSessions:s.classAcquisitions})});
  s.classChangeRecords=[{id:'old',previousClassState:structuredClone(s.classStateByPlayerId.a)}];
  s.pokemonRecords=[];
  const vacant=structuredClone(g);
  vacant.members=[];
  delete vacant.state.players[0].siteUserId;
  assert.doesNotMatch(JSON.stringify(snapshots.project(vacant.state,vacant,'')),/gible|miraidon/i);
  const prepared=choose(g),locked=lock(prepared);
  for(const stage of [g,prepared,locked]){
    for(const viewer of ['host','rival','']){
      const view=snapshots.project(stage.state,stage,viewer);
      assert.doesNotMatch(JSON.stringify(view),/gible|miraidon/i);
      const restored=snapshots.restore(stage,JSON.parse(JSON.stringify(view)),viewer);
      assert.equal(restored.ok,true,restored.error);
      for(const key of ['classStateByPlayerId','classAcquisitions','classChangeRecords','log'])
        assert.deepEqual(restored.state[key],stage.state[key]);
      assert.deepEqual(snapshots.project({stateUpdate:{values:stage.state}},stage,viewer).stateUpdate.values,view);
      view.classStateByPlayerId.a.rentalStable[1].used=true;
      assert.equal(snapshots.restore(stage,view,viewer).ok,false);
      view.classStateByPlayerId.a.rentalStable[1].used=false;
      view.classAcquisitions[0].requiredEffects[0].selections[0].name='Forged';
      assert.equal(snapshots.restore(stage,view,viewer).ok,false);
    }
  }
  const paid=reveal(locked);
  assert.equal(paid.ok,true,paid.error);
  const reload=JSON.parse(JSON.stringify(paid.game));
  for(const gym of [1,2]){
    reload.state.gym=gym;
    const view=snapshots.project(reload.state,reload,'host');
    assert.deepEqual(view.classStateByPlayerId.a.rentalStable,[{tier:'LC',used:true,name:'Gible'},{tier:'Master Elite',used:false}]);
    assert.doesNotMatch(JSON.stringify(view),/miraidon|Sand Veil/i);
    assert.deepEqual(snapshots.restore(reload,view,'host').state.classStateByPlayerId,reload.state.classStateByPlayerId);
  }
});
test('Secret Rental uses all twelve tier prices and private temporary roster without payment until Preview',()=>{require('../team-form-rules').tiers.forEach((t,i)=>assert.equal(rental.price(t),1000*(i+1)));let g=choose();assert.equal(g.state.players[0].balance,12000);assert.equal(require('../team-rule-context').battleRoster(g.state,'a').length,2);assert.equal(g.state.pokemonRecords.length,1);const hidden=require('../private-draft-snapshots').project(g.state,g,'host');assert.deepEqual(hidden.secretRentals,{});const restored=require('../private-draft-snapshots').restore(g,hidden,'host');assert.equal(restored.ok,true);assert.deepEqual(restored.state.secretRentals,g.state.secretRentals);g=lock(g);assert.doesNotMatch(JSON.stringify(require('../player-delivery').project(g,'host')),/Sand Veil|secret-rental:/);const r=reveal(g);assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));assert.equal(row(g).paid,true);assert.equal(g.state.players[0].balance,11000);assert.equal(g.state.classStateByPlayerId.a.rentalStable[0].used,true);assert.equal(g.state.pokemonRecords.length,1);require('../server-team-rules').commitPreview(g.state,'Kanto:G1',now);assert.equal(g.state.players[0].balance,11000);g.state.gym=2;assert.equal(require('../team-rule-context').rentals(g.state).length,0);});
test('Secret Rental refuses impersonation, suppression, spent stable, wrong instance and phase atomically',()=>{const base=fixture();assert.equal(api.execute(base,'host',cmd(base,{command:'secret-rental',choice:'choose',speciesId:'gible'}),now).status,403);for(const edit of [g=>g.state.classStateByPlayerId.a.rentalStable[0].used=true,g=>g.state.classStateByPlayerId.a.instanceId='wrong',g=>g.state.phaseState['Kanto:G1'].currentPhase='action',g=>g.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:1,targetPlayerId:'a',payload:{suppressedSystem:'class'}}]]){const g=fixture();edit(g);const before=structuredClone(g);assert.equal(api.execute(g,'alice',cmd(g,{command:'secret-rental',choice:'choose',speciesId:'gible'}),now).ok,false);assert.deepEqual(g,before);}});
test('Secret Rental selection is retry-safe, host undoable and protected against shared save changes',()=>{const g=fixture(),c=cmd(g,{command:'secret-rental',choice:'choose',speciesId:'gible'}),r=api.execute(g,'alice',c,now);assert.equal(r.ok,true,r.error);const n=JSON.parse(JSON.stringify(r.game));assert.equal(api.execute(n,'alice',c,now).duplicate,true);const forged=structuredClone(n.state);forged.secretRentals={};assert.match(api.snapshotConflict(n,forged),/Secret Rentals/);const d=n.undoFoundation.decisions[0],reversed=undo.execute(n,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:n.version},now);assert.equal(reversed.ok,true,reversed.error);assert.deepEqual(reversed.game.state.secretRentals,{});assert.equal(rental.reason(lock(n),d).length>0,true);});
test('unaffordable locked rental blocks Preview atomically and permits only its owner scoped replacement',()=>{let g=lock(choose());g.state.players[0].balance=999;const before=structuredClone(g),failed=reveal(g);assert.equal(failed.ok,false);assert.deepEqual(g,before);let r=api.execute(g,'alice',cmd(g,{command:'secret-rental',choice:'repair'}),now);assert.equal(r.ok,true,r.error);g=r.game;const window=g.state.phaseState['Kanto:G1'].battlePhase.revisionWindows[0],build=g.state.teambuilder.buildsByPlayerId.a[0];build.slots[0].pokemonRecordId='owned';assert.deepEqual(require('../player-revision-scope').draftErrors(g.state,'a',build),[]);r=api.execute(g,'alice',cmd(g,{command:'confirm-revision',buildId:'draft',windowId:window.id}),now);assert.equal(r.ok,true,r.error);g=r.game;r=reveal(g);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,999);assert.equal(r.game.state.classStateByPlayerId.a.rentalStable[0].used,false);});


test('Secret Rental charges its own cost only while unrelated Payday is active',()=>{let g=require('./payday-test-helper').attach(fixture());g=lock(choose(g));g.state.pokemonRecords.push({id:'payee-mon',trainerId:'payee',name:'Gible'});g.state.battleTeams['Kanto:G1'].payee={locked:true,lockedSlots:[{pokemonRecordId:'payee-mon',selectedBattleSpecies:'Gible',assignedBadgePoints:0,setSnapshot:{ability:'Sand Veil'}}]};g.state.phaseState['Kanto:G1'].battlePhase.substep='sabotage';const old=structuredClone(g);g.state.players[0].balance=999;assert.equal(reveal(g).ok,false);g=old;const r=reveal(g);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,4000);assert.equal(r.game.paydayPaymentReceipts?.length||0,0);require('../server-team-rules').commitPreview(r.game.state,'Kanto:G1',now,r.game);assert.equal(r.game.state.players[0].balance,4000);});
test('rental replacement rejects unrelated changes and guards the captured repair window',()=>{let g=lock(choose());g.state.players[0].balance=0;let r=api.execute(g,'alice',cmd(g,{command:'secret-rental',choice:'repair'}),now);assert.equal(r.ok,true,r.error);g=r.game;const incoming=structuredClone(g.state);incoming.phaseState['Kanto:G1'].battlePhase.revisionWindows[0].scopeBaseline.slots=[];assert.match(api.snapshotConflict(g,incoming),/replacement windows/);const b=g.state.teambuilder.buildsByPlayerId.a[0];b.slots[0].pokemonRecordId='owned';b.slots.push({pokemonRecordId:'forged'});assert.ok(require('../player-revision-scope').draftErrors(g.state,'a',b).length);});
