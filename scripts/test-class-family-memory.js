'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const roster=require('../roster-commands'),memory=require('../class-family-memory');
const {fixture,designateForTax}=require('./family-memory-fixture');
const tax=require('../perk-tax-collector');
const command={command:'family-memory',playerId:'a',pokemonId:'legacy',recipientId:'out',requestId:'memory'};
for(const branch of ['release','claim','pass','substitute'])test('Family Memory '+branch+' uses the substituted identity, protects the release and supports host undo',()=>{
  let g=fixture(branch!=='release'),s=g.state;
  designateForTax(s);
  if(branch==='substitute')s.lingeringStatuses=[{id:'shield',type:'substitute-attached',targetPokemonId:'legacy',status:'active',series:s.series,gym:s.gym,payload:{blocksNextAffectingEffect:true}}];
  const before=structuredClone(s.pokemonRecords),now='2026-12-12T15:00:00Z';
  assert.deepEqual(memory.view(g,'a').recipientIds,['out']);
  assert.equal(roster.execute(g,'host',{...command,expectedVersion:g.version},now).status,403);
  assert.equal(roster.execute(g,'actor',{...command,recipientId:'other',expectedVersion:g.version},now).status,409);
  const run=(user,c)=>{const r=roster.execute(g,user,{...c,expectedVersion:g.version},now);assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));};
  run('actor',command);assert.equal(roster.execute(g,'actor',command,now).duplicate,true);
  if(branch!=='release'){
    assert.equal(g.state.pokemonRecords[1].rosterType,'Legacy');
    assert.deepEqual(tax.current(g.state).charges,[]);
    run('breeder',{command:'shelter-response',activityId:g.state.interactionEvents[0].id,playerId:'b',choice:branch==='pass'?'pass':'claim',requestId:'answer'});
  }
  const [recipient,donor]=g.state.pokemonRecords;
  assert.equal(donor.rosterType,branch==='claim'?'Daycare':'Released');assert.equal(recipient.name,'Gible');
  if(branch==='claim'){assert.equal(recipient.effectBuffs,undefined);assert.equal(donor.trainerId,'b');}
  else {assert.equal(recipient.effectBuffs[0].donorId,'legacy');assert.ok(recipient.effectBuffs[0].abilityNames.includes('Synchronize'));}
  assert.equal(memory.view(g,'a'),null);
  const charges=tax.current(g.state).charges;
  assert.equal(charges.length,branch==='claim'?0:1);
  if(charges.length)assert.equal(charges[0].applicationId,recipient.effectBuffs[0].id);
  assert.deepEqual(g.state.players.slice(0,2).map(p=>p.balance),branch==='claim'?[200,100]:[-550,850]);
  const undo=()=>{const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
    const r=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo'+d.id,expectedVersion:g.version},now);
    assert.ok(r.ok,r.error);g=r.game;};
  undo();if(branch!=='release')undo();
  assert.deepEqual(tax.current(g.state).charges,[]);
  assert.deepEqual(g.state.players.slice(0,2).map(p=>p.balance),[200,100]);
  assert.equal((g.state.moneyLedger||[]).filter(r=>r.sourceType==='tax-collector').length,0);
  assert.deepEqual(g.state.pokemonRecords,before);assert.deepEqual(memory.view(g,'a').recipientIds,['out']);
});


test('Family Memory keeps the donor and recipient intact when the tax cannot settle',()=>{
  const game=fixture();designateForTax(game.state);
  game.state.players[1].balance=Number.MAX_SAFE_INTEGER;
  const before=structuredClone(game),cmd={...command,expectedVersion:game.version};
  const failed=roster.execute(game,'actor',cmd,'now');
  assert.equal(failed.status,409);assert.match(failed.error,/balances/);assert.deepEqual(game,before);
  game.state.players[1].balance=0;
  const retry=roster.execute(game,'actor',cmd,'later');assert.ok(retry.ok,retry.error);
  assert.equal(tax.current(retry.game.state).charges.length,1);
});
test('Undoing a Shelter pass with a pending Family Memory payment restores the Shelter response',()=>{
  let game=fixture(true);designateForTax(game.state);
  const key=tax.key(game.state);
  Object.assign(require('./double-major-test-fixture')(game.state,'a','Ace Trainer'),{presence:1,presenceGymKey:key,lifetimeGyms:9});
  const run=(user,c)=>{const r=roster.execute(game,user,{...c,expectedVersion:game.version},'now');
    assert.ok(r.ok,r.error);game=JSON.parse(JSON.stringify(r.game));};
  run('actor',command);
  const shelter=game.state.liveTable.currentPendingEventId;
  run('breeder',{command:'shelter-response',activityId:shelter,playerId:'b',choice:'pass',requestId:'pass'});
  const event=tax.pending(game.state);
  assert.equal(event.payload.effectName,'Family Memory');assert.equal(game.state.liveTable.currentPendingEventId,event.id);
  const undo=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.at(-1).id,
    requestId:'undo-pass',expectedVersion:game.version},'later');
  assert.ok(undo.ok,undo.error);const s=undo.game.state;
  assert.equal(s.liveTable.currentPendingEventId,shelter);assert.equal(tax.pending(s),undefined);
  assert.deepEqual(tax.current(s).charges,[]);assert.equal(s.doubleMajor.byPlayerId.a.presence,1);
  assert.equal(s.pokemonRecords[0].effectBuffs,undefined);assert.equal(s.pokemonRecords[1].rosterType,'Legacy');
});
test('Family Memory replaces the original teambuilder access and opens recovery only after release',()=>{
  const game=fixture();
  game.state.players[1].trainerClass='Professor';
  game.state.pokemonRecords[0].effectBuffs=[{id:'earlier',type:'inheritance',status:'active',duration:'permanent',moveNames:['Splash'],abilityNames:['Damp']}];
  const result=roster.execute(game,'actor',{...command,expectedVersion:game.version},new Date().toISOString());
  assert.ok(result.ok,result.error);
  const g=result.game,s=g.state,p=s.pokemonRecords[0],access=require('../server-team-rules').createAccess(s);
  const abilities=access.teambuilderAbilityOptionsForPokemon(p,{pokemonRecord:p});
  assert.ok(abilities.includes('Synchronize'));assert.ok(!abilities.includes('Sand Veil')&&!abilities.includes('Damp'));
  const moves=access.legalMoveOptionsForPokemon(p,s.players[0],{pokemonRecord:p}).map(m=>m.name);
  assert.ok(moves.includes('Confusion'));assert.ok(!moves.includes('Splash'));
  assert.equal(p.effectBuffs[0].status,'replaced');
  const offer=s.interactionEvents.find(e=>e.sourceType==='vulture-choice');assert.deepEqual(offer.payload.releasedIds,['legacy']);
  const forged=structuredClone(s);forged.pokemonRecords[0].effectBuffs.pop();assert.match(roster.snapshotConflict(g,forged),/Family Memory/);
  const d=g.undoFoundation.decisions.at(-1);assert.equal(roster.reason(g,d),'');roster.reverse(g,d);
  assert.deepEqual(g.state.pokemonRecords,game.state.pokemonRecords);assert.equal(g.state.interactionEvents.some(e=>e.id===offer.id),false);
});
