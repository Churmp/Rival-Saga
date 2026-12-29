'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-feed-flame'),fixture=require('./feed-flame-fixture');
const command=(g,extra={})=>({command:'feed-flame',playerId:'a',requestId:'claim',expectedVersion:g.version,levelPokemonId:'bug',movePokemonId:'ground',move:api.eggMoves(g.state,g.state.pokemonRecords.find(p=>p.id==='ground'))[0]?.name,...extra});
for(const secondary of [false,true])test('Feed The Flame reward, owner access, reload, retry and host inverse '+secondary,()=>{
 const g=fixture(secondary),before=structuredClone(g),c=command(g);
 assert.equal(api.execute(g,'host',c).status,403);const r=api.execute(g,'owner',c);assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(r.game));
 assert.equal(saved.state.pokemonRecords.find(p=>p.id==='bug').effectBuffs.at(-1).amount,1);
 assert.deepEqual(saved.state.pokemonRecords.find(p=>p.id==='ground').effectBuffs.at(-1).moveNames,[c.move]);
 assert.equal(saved.state.players[0].inventory.filter(i=>i.catalogId==='incinerate').length,1);
 assert.equal(api.view(saved,'a'),null);assert.equal(api.execute(saved,'owner',c).duplicate,true);
 const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);
 assert.deepEqual(saved.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(saved.state.players[0].inventory,[]);
 assert.equal(api.execute(saved,'owner',c).duplicate,true);assert.ok(api.view(saved,'a'));
});
test('egg choices reuse move legality and cannot grant arbitrary moves or unrelated Pokémon',()=>{
 const g=fixture(),v=api.view(g,'a');assert.ok(v.pokemon.find(p=>p.pokemonId==='bug').moves.some(m=>m.name==='Belly Drum'));
 for(const extra of [{move:'Steam Eruption'},{movePokemonId:'rival'},{levelPokemonId:'rival'},{move:[]},{expectedVersion:0}])assert.equal(api.execute(g,'owner',command(g,extra)).ok,false);
 const p=g.state.pokemonRecords.find(p=>p.id==='bug');p.name='Charizard';assert.ok(api.eggMoves(g.state,p).some(m=>m.name==='Belly Drum'),'Pre-evolution Egg Moves retained');
});
test('source suppression/loss, missing history and once-per-Gym use prevent rewards',()=>{
 for(const mutate of [g=>g.privateGameplayRecords=[],g=>g.state.players[0].trainerClass='Youngster',g=>g.state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}})]){
  const g=fixture(),c=command(g);mutate(g);assert.equal(api.execute(g,'owner',c).ok,false);
 }
 const g=fixture(),r=api.execute(g,'owner',command(g));assert.equal(api.execute(r.game,'owner',command(r.game,{requestId:'again'})).ok,false);
});
test('same recipient receives both grants; missing legal recipients still allow earned Tokens',()=>{
 const g=fixture(),r=api.execute(g,'owner',command(g,{movePokemonId:'bug',move:'Belly Drum'}));assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='bug').effectBuffs.length,2);
 const removed=fixture();removed.state.pokemonRecords.filter(p=>p.trainerId==='a').forEach(p=>p.status='Released');
 const claim=api.execute(removed,'owner',command(removed,{levelPokemonId:'',movePokemonId:'',move:''}));assert.equal(claim.ok,true,claim.error);assert.equal(claim.game.state.players[0].inventory.length,1);
});
test('reward development reaches the shared teambuilder and survives Class loss until undo',()=>{
 const g=fixture(),r=api.execute(g,'owner',command(g,{movePokemonId:'bug',move:'Belly Drum'}));assert.equal(r.ok,true,r.error);
 const rules=require('../server-team-rules').createValidationContext(r.game.state),p=r.game.state.pokemonRecords.find(p=>p.id==='bug');
 const locked=()=>require('../server-team-rules').buildLockedTeam(r.game.state,'a',{id:'reward-build',slots:[{pokemonRecordId:p.id,moves:['Belly Drum'],level:999}]},new Date().toISOString());
 assert.equal(locked().ok,true,locked().error);assert.equal(locked().team.lockedSlots[0].setSnapshot.level,101);
 assert.ok(rules.legalMoveOptionsForPokemon(p,r.game.state.players[0],{pokemonRecord:p}).some(m=>m.name==='Belly Drum'));
 r.game.state.players[0].trainerClass='Youngster';
 const after=require('../server-team-rules').createValidationContext(r.game.state);assert.equal(locked().team.lockedSlots[0].setSnapshot.level,101);
 assert.ok(after.legalMoveOptionsForPokemon(p,r.game.state.players[0],{pokemonRecord:p}).some(m=>m.name==='Belly Drum'));
});
test('snapshot and source correction guards; later Token use or development blocks undo',()=>{
 const g=fixture(),r=api.execute(g,'owner',command(g)),d=r.game.undoFoundation.decisions.at(-1);
 assert.match(api.snapshotConflict(g,r.game.state),/server command/);
 const forged=structuredClone(r.game.state);forged.pokemonRecords.find(p=>p.id==='bug').effectBuffs=[];assert.match(api.snapshotConflict(r.game,forged),/development/);
 const changed=structuredClone(r.game.state);changed.battleRecords=[];assert.match(api.snapshotConflict(r.game,changed),/Battle evidence/);
 const spent=structuredClone(r.game);spent.state.players[0].inventory=[];assert.ok(api.reason(spent,d));
 const trained=structuredClone(r.game);trained.state.pokemonRecords.find(p=>p.id==='ground').effectBuffs.push({id:'later'});assert.ok(api.reason(trained,d));
});
test('two Incinerate grants at five; no passive reward surcharge or hostile response',()=>{
 const g=fixture();const e=g.privateGameplayRecords.filter(r=>r.kind==='feed-flame-equipment');
 // The count is read from trusted battle provenance, never command reward amounts.
 const third={id:'c',name:'Third',inventory:[]};g.state.players.push(third);const ids=['c1','c2'];
 g.battlePreparationReceipts[0].broughtPokemonByPlayer.push({playerId:'c',pokemonIds:ids});
 for(const id of ids)g.privateGameplayRecords.push({...structuredClone(e[0]),id,pokemonId:id,playerId:'c'});
 const b=g.state.battleRecords[0];for(const side of [1,2])g.state.battleRecords.push({id:'vs-c-'+side,series:'Kanto',gym:3,player1Id:b['player'+side+'Id'],player2Id:'c',winnerId:'c',player1Pokemon:structuredClone(b['player'+side+'Pokemon']),player2Pokemon:ids.map(pokemonId=>({pokemonId}))});
 g.latestCompletedBattleTargets=require('../completed-battle-targets').completionCandidate(g,'Kanto',3).source;
 const r=api.execute(g,'owner',command(g));assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].inventory.length,2);assert.equal(r.game.state.players[0].balance,g.state.players[0].balance);assert.deepEqual(r.game.state.interactionEvents,g.state.interactionEvents);
});

test('Tax Collector charges Feed The Flame once for the Level and Egg Move and restores the use on undo',()=>{
 const tax=require('../perk-tax-collector'),g=fixture();g.state.players[1].perks=['Tax Collector'];tax.open(g.state);
 tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 const cmd=command(g),r=api.execute(g,'owner',cmd);assert.ok(r.ok,r.error);
 const saved=JSON.parse(JSON.stringify(r.game));assert.ok(api.execute(saved,'owner',cmd).duplicate);
 assert.deepEqual(tax.current(saved.state).charges.map(c=>c.effectName),['Feed The Flame']);
 assert.deepEqual(saved.state.players.map(p=>p.balance),[4250,5750]);
 assert.deepEqual(saved.state.pokemonRecords.filter(p=>p.effectBuffs?.some(b=>b.sourceName==='Feed The Flame')).map(p=>p.id).sort(),['bug','ground']);
 const corrected=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:saved.version},'later');
 assert.ok(corrected.ok,corrected.error);assert.deepEqual(corrected.game.state.players,g.state.players);assert.deepEqual(tax.current(corrected.game.state).charges,[]);
});
