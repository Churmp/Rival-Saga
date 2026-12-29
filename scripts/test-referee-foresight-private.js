'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../foresight-private');
function fixture(){const gym='Kanto:G1';return {id:'f',members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'},{userId:'bob',role:'player'}],serverLockedTeams:{[gym]:['b']},state:{series:'Kanto',gym:1,players:[{id:'a',siteUserId:'alice'},{id:'b',siteUserId:'bob'}],phaseState:{[gym]:{currentPhase:'battle',battlePhase:{substep:'teamPreview'}}},battleTeams:{[gym]:{b:{locked:true,revisionNumber:2,lockedSlots:[{pokemonRecordId:'p0',selectedBattleSpecies:'Abra',setSnapshot:{level:50,ability:'Synchronize',item:'Leftovers',nature:'Timid',teraType:'Psychic',moves:['Protect'],evs:{hp:4,spe:252},ivs:{atk:0},internalSecret:'never deliver'}},{pokemonRecordId:'other-copy',selectedBattleSpecies:'Abra',setSnapshot:{ability:'NOT SELECTED'}}]}}}}};}
function marker(){return {type:'private-foresight-marker',status:'active',sourceEffectId:'effect',sourcePlayerId:'a',authorizedPlayerId:'a',series:'Kanto',gym:1,selectedRosterInstanceIds:['p0','p1','p2','p3','p4']};}
function authorize(game){const m=marker();game.privateGameplayRecords.push({...m,kind:'foresight-marker'});game.state.interactionEvents=[{id:'effect',actorPlayerId:'a',series:'Kanto',gym:1,resolution:'resolved',payload:{tokenId:'foresight-curse',consumptionRecordId:'spent',targetPokemonIds:m.selectedRosterInstanceIds}}];game.refereeDeclarationReceipts={effect:{identity:JSON.stringify(['effect','spent','a'])}};game.refereeResolutionReceipts={r:{identity:JSON.stringify(['effect','event:effect','a']),resolution:{result:'resolved'}}};}
test('Dirty Tricks delivers the sixth selected set privately after reload and honors exact protection',()=>{
 for(const protectedTarget of [true,false]){
  const game=fixture();
  game.privateGameplayRecords=[];
  authorize(game);
  const m=game.privateGameplayRecords[0];
  m.selectedRosterInstanceIds.push('other-copy');
  assert.equal(api.capture(game,m,'now').ok,false);
  m.dirtyTricks=true;
  game.state.interactionEvents[0].payload.dirtyTricks=true;
  if(protectedTarget)m.excludedRosterInstanceIds=['other-copy'];
  const result=api.settlePreview(game,'now');
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(game));
  assert.equal(api.project(saved,'alice')[0].targets.length,protectedTarget?1:2);
  assert.deepEqual(api.project(saved,'host'),[]);
  assert.deepEqual(api.project(saved,'bob'),[]);
 }
});
test('captures only exact brought targets and complete submitted data without mutating its source',()=>{
 const game=fixture(),before=structuredClone(game),result=api.capture(game,marker(),'now');assert.equal(result.ok,true,result.error);assert.deepEqual(game,before);
 assert.equal(result.record.targets.length,1);const set=result.record.targets[0].set;assert.equal(set.nature,'Timid');assert.equal(set.teraType,'Psychic');assert.equal(set.ivs.atk,0);assert.deepEqual(set.moves,['Protect']);assert.equal(set.internalSecret,undefined);
 game.privateGameplayRecords=[result.record];game.state.battleTeams['Kanto:G1'].b.lockedSlots[0].setSnapshot.ability='changed';
 const replay=api.capture(JSON.parse(JSON.stringify(game)),marker(),'later');assert.equal(replay.duplicate,true);assert.equal(replay.record.targets[0].set.ability,'Synchronize');
 assert.equal(api.capture(game,{...marker(),selectedRosterInstanceIds:['p4','p3','p2','p1','p0']},'now').ok,false);
});
test('only the recipient account sees the reveal; hosts, owners of targets and anonymous viewers do not',()=>{
 const game=fixture();game.privateGameplayRecords=[api.capture(game,marker(),'now').record];authorize(game);
 assert.equal(api.project(game,'alice').length,1);for(const viewer of ['host','bob',''])assert.deepEqual(api.project(game,viewer),[]);
 const view=api.project(game,'alice');view[0].targets[0].set.moves.push('changed');assert.deepEqual(api.project(game,'alice')[0].targets[0].set.moves,['Protect']);
 game.state.interactionEvents[0].resolution='canceledRefunded';assert.deepEqual(api.project(game,'alice'),[]);game.state.interactionEvents[0].resolution='resolved';
 game.privateGameplayRecords[0].revokedAt='undo';assert.deepEqual(api.project(game,'alice'),[]);
});
test('pre-preview, stale Gym, forged marker and missing trusted locks fail closed',()=>{
 for(const mutate of [g=>g.state.phaseState['Kanto:G1'].battlePhase.substep='sabotage',g=>g.state.gym=2,g=>g.serverLockedTeams={},g=>delete g.state.battleTeams['Kanto:G1'].b.lockedSlots[0].setSnapshot]){
  const game=fixture();mutate(game);const before=structuredClone(game);assert.equal(api.capture(game,marker(),'now').ok,false);assert.deepEqual(game,before);
 }
 for(const m of [{...marker(),authorizedPlayerId:'b'},{...marker(),selectedRosterInstanceIds:['p0','p0','p1','p2','p3']}])assert.equal(api.capture(fixture(),m,'now').ok,false);
 const game=fixture();game.privateGameplayRecords=[api.capture(game,marker(),'now').record];authorize(game);game.state.gym=2;assert.deepEqual(api.project(game,'alice'),[]);
});
test('unbrought selections create an empty immutable reveal, never same-species substitutes',()=>{
 const game=fixture();game.state.battleTeams['Kanto:G1'].b.lockedSlots.shift();const result=api.capture(game,marker(),'now');assert.equal(result.ok,true);assert.deepEqual(result.record.targets,[]);
});

test('protected exact targets are omitted and protection identity survives replay',()=>{
 const game=fixture(),m={...marker(),excludedRosterInstanceIds:['p0']};
 const result=api.capture(game,m,'now');assert.equal(result.ok,true);assert.deepEqual(result.record.targets,[]);
 game.privateGameplayRecords=[result.record];assert.equal(api.capture(game,m,'later').duplicate,true);
 assert.equal(api.capture(game,marker(),'later').ok,false);
 assert.equal(api.capture(fixture(),{...marker(),excludedRosterInstanceIds:['foreign']},'now').ok,false);
});

test('Battle completion hides Foresight even when the old preview substep is retained',()=>{const game=fixture();game.privateGameplayRecords=[api.capture(game,marker(),'now').record];authorize(game);game.state.phaseState['Kanto:G1'].currentPhase='shop';assert.deepEqual(api.project(game,'alice'),[]);assert.equal(game.privateGameplayRecords.length,2);});

test('Parting Shot extends Foresight for newly brought exact targets without replacing earlier reveals',()=>{
 const game=fixture();game.privateGameplayRecords=[api.capture(game,marker(),'first').record];authorize(game);
 const previous=structuredClone(game.privateGameplayRecords[0].targets[0]);
 game.state.battleTeams['Kanto:G1'].b.lockedSlots=[{pokemonRecordId:'p1',selectedBattleSpecies:'Gible',setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}];
 assert.equal(api.extendPreview(game,'swap').ok,true);assert.equal(game.privateGameplayRecords[0].targets.length,2);assert.deepEqual(game.privateGameplayRecords[0].targets[0],previous);
 const saved=JSON.parse(JSON.stringify(game));assert.equal(api.extendPreview(saved,'retry').count,0);assert.deepEqual(saved,game);
});
