"use strict";
const {test} = require('node:test'), assert = require('node:assert/strict');
const authority = require('../arena-trap-authority.js');
const effects = require('../token-control-effects.js');
const rules = require('../server-team-rules.js');
const now = '2026-11-16T12:00:00Z';
const input = {actorPlayerId:'a',targetPlayerId:'b',targetPokemonId:'target',sourceEffectId:'root'};
function fixture(gym=1) {
 return {series:'Kanto',gym,players:[{id:'a',badgePoints:20,inventory:[]},{id:'b',badgePoints:20,inventory:[]}],
  phaseState:{[`Kanto:G${gym}`]:{currentPhase:'action'}},pokemonRecords:[
   {id:'target',trainerId:'b',name:'Gible',status:'Active',rosterType:'Active'},
   {id:'copy',trainerId:'b',name:'Gible',status:'Active',rosterType:'Active'}],lingeringStatuses:[],interactionEvents:[]};
}
test('shared opposing lock limit rejects Arena Trap from a different source without mutation',()=>{
 for(const token of ['arena-trap','victory-road-no-escape','class-team-lock']){
  const state=fixture();state.lingeringStatuses.push({id:'prior',type:token,status:'active',series:'Kanto',gym:1,
   actorPlayerId:'a',targetPlayerId:'b',targetPokemonId:'copy',applicationScope:'rosterInstance',payload:{mustBeBrought:true}});
  const before=structuredClone(state);
  assert.match(authority.eligibility(state,input,now).reason,/already has a team slot/);
  assert.equal(authority.resolve(state,input,now).ok,false);
  assert.equal(effects.resolveArenaTrap(state,input).result,'noEffect');assert.deepEqual(state,before);
 }
});
test('expired and self-imposed requirements do not consume the opposing lock allowance',()=>{
 for(const attributes of [{status:'expired'},{actorPlayerId:'b'}]){
  const state=fixture();state.lingeringStatuses.push({id:'prior',type:'class-team-lock',status:'active',series:'Kanto',gym:1,
   actorPlayerId:'a',targetPlayerId:'b',targetPokemonId:'copy',applicationScope:'rosterInstance',payload:{mustBeBrought:true},...attributes});
  assert.equal(effects.opposingTeamLockReason(state,'b','a'),'');assert.equal(authority.eligibility(state,input,now).ok,true);
 }
});
test('scheduled opposing locks reserve the shared allowance until expired',()=>{
 const state=fixture();state.lingeringStatuses.push({id:'scheduled',type:'future-lock',status:'active',series:'Kanto',gym:1,durationGyms:2,
  actorPlayerId:'a',targetPlayerId:'b',payload:{mustBeBrought:true,startsAfterGyms:1}});
 assert.match(effects.opposingTeamLockReason(state,'b','a'),/already has/);
 state.gym=3;assert.equal(effects.opposingTeamLockReason(state,'b','a'),'');
});
test('Arena foundation uses bundled tiers and inserts the exact target without mutating its input',()=>{
 const state=fixture();state.pokemonRecords[0].battleTier='Master Elite';
 const before=structuredClone(state),result=authority.resolve(state,input,now);assert.equal(result.ok,true,result.reason);assert.deepEqual(state,before);
 const tb=result.state.teambuilder,build=tb.buildsByPlayerId.b.find(b=>b.id===tb.activeBuildByPlayerId.b);
 assert.deepEqual(build.slots.filter(s=>s.pokemonRecordId).map(s=>s.pokemonRecordId),['target']);
 assert.deepEqual(result.state.battleTeams['Kanto:G1'].b.selected,['target']);
 assert.equal(result.resolution.status.payload.battleTierAtResolution,'LC');assert.equal(result.resolution.compensationRequired,false);
 assert.equal(effects.pokemonHasArenaTrap(result.state,result.state.pokemonRecords[0],{series:'Kanto',gym:1,phase:'action'}),true);
 const saved=JSON.parse(JSON.stringify(result.state));assert.equal(authority.resolve(saved,input,now).duplicate,true);
 assert.equal(authority.resolve(saved,{...input,targetPokemonId:'copy'},now).ok,false);
});
for(const [label,mutate] of [
 ['duplicate identity',s=>s.pokemonRecords.push({...s.pokemonRecords[0]})],
 ['self target',s=>s.pokemonRecords[0].trainerId='a'],
 ['changed owner',s=>{s.players.push({id:'c'});s.pokemonRecords[0].trainerId='c';}],
 ['released',s=>s.pokemonRecords[0].status='Released'],
 ['inactive Legacy',s=>s.pokemonRecords[0].rosterType='Legacy'],
 ['missing owner',s=>s.players.pop()],
 ['unknown tier',s=>s.pokemonRecords[0].name='Unknown Species'],
 ['locked snapshot',s=>s.battleTeams={'Kanto:G1':{b:{locked:true}}}],
 ['other pending effect',s=>s.interactionEvents=[{id:'other',status:'open'}]],
 ['duplicate owner',s=>s.players.push({...s.players[1]})]
])test('Arena rejects '+label+' atomically',()=>{
 const state=fixture();mutate(state);const before=structuredClone(state);
 assert.equal(authority.resolve(state,input,now).ok,false);assert.deepEqual(state,before);
});
for(const phase of ['teamLock','sabotage','teamPreview','rivalBattles'])test('Arena rejects Battle substep '+phase,()=>{
 const state=fixture();state.phaseState['Kanto:G1']={currentPhase:'battle',flowState:phase,battlePhase:{substep:phase}};
 assert.equal(authority.eligibility(state,input,now).ok,false);
});
test('Arena remains legal in Team Building and ignores only its own pending source',()=>{
 const state=fixture();state.phaseState['Kanto:G1']={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
 state.interactionEvents=[{id:'root',status:'open'}];assert.equal(authority.eligibility(state,input,now).ok,true);
});
test('Arena enforces one normal Trap per recipient per Gym, not merely per Pokemon',()=>{
 const first=authority.resolve(fixture(),input,now);assert.equal(first.ok,true,first.reason);
 assert.equal(authority.resolve(first.state,{...input,targetPokemonId:'copy',sourceEffectId:'second'},now).ok,false);
 first.state.lingeringStatuses[0].status='expired';
 assert.equal(authority.resolve(first.state,{...input,targetPokemonId:'copy',sourceEffectId:'second'},now).ok,false);
 first.state.gym=2;first.state.phaseState['Kanto:G2']={currentPhase:'action'};
 assert.equal(authority.resolve(first.state,{...input,targetPokemonId:'copy',sourceEffectId:'next'},now).ok,true);
});
test('Arena respects Ban/Restrict and existing Restrict immunity',()=>{
 const state=fixture(),options={series:'Kanto',gym:1,phase:'action',makeId:()=> 'restrict'};
 effects.resolveRestrict(state,{speciesName:'Gible',sourceEffectId:'r'},options);
 assert.equal(authority.eligibility(state,input,now).ok,false);
 effects.resolveRageCandyBar(state,{targetPokemonId:'target',actorPlayerId:'b',sourceEffectId:'rage'},{...options,makeId:()=> 'rage'});
 assert.equal(authority.eligibility(state,input,now).ok,true);
 effects.resolveExtraBan(state,{speciesName:'Gible',sourceEffectId:'ban'},{...options,makeId:()=> 'ban'});
 assert.equal(authority.eligibility(state,input,now).ok,false);
});
test('Arena computes Badge minimum from server rules, preserves assignments, and rejects insufficient budgets',()=>{
 const state=fixture();state.pokemonRecords[0].name='Garchomp';state.players[1].badgePoints=0;
 assert.equal(authority.eligibility(state,input,now).ok,false);
 state.players[1].badgePoints=20;const legal=authority.eligibility(state,input,now);assert.equal(legal.ok,true,legal.reason);assert.ok(legal.requiredBadgePoints>0);
 state.teambuilder={activeBuildByPlayerId:{b:'current'},buildsByPlayerId:{b:[{id:'current',playerId:'b',series:'Kanto',gym:1,slots:[{pokemonRecordId:'target',assignedBadgePoints:legal.requiredBadgePoints+1,moves:['Tackle']}]}]}};
 const result=authority.resolve(state,input,now);assert.equal(result.ok,true,result.reason);
 assert.equal(result.state.teambuilder.buildsByPlayerId.b[0].slots[0].assignedBadgePoints,legal.requiredBadgePoints+1);
});
test('Arena preserves historical drafts and never silently picks among ambiguous current drafts',()=>{
 const state=fixture();state.teambuilder={activeBuildByPlayerId:{b:'old'},buildsByPlayerId:{b:[{id:'old',playerId:'b',series:'Johto',gym:8,slots:[{pokemonRecordId:'copy',moves:['OLD_PRIVATE_MOVE']}]}]}};
 const before=structuredClone(state.teambuilder.buildsByPlayerId.b[0]);const result=authority.resolve(state,input,now);assert.equal(result.ok,true,result.reason);
 assert.deepEqual(result.state.teambuilder.buildsByPlayerId.b[0],before);assert.notEqual(result.state.teambuilder.activeBuildByPlayerId.b,'old');
 state.teambuilder.buildsByPlayerId.b.push(...['one','two'].map(id=>({id,playerId:'b',series:'Kanto',gym:1,slots:[]})));
 assert.equal(authority.resolve(state,input,now).ok,false);
});
test('Arena full-team overflow preserves all members and records owner repair; another copy cannot satisfy the lock',()=>{
 const state=fixture();const slots=Array.from({length:6},(_,i)=>({pokemonRecordId:'member-'+i,moves:['Tackle'],ability:'Sand Veil'}));
 state.pokemonRecords.push(...slots.map(s=>({id:s.pokemonRecordId,name:'Gible',trainerId:'b',status:'Active',rosterType:'Active'})));
 state.teambuilder={activeBuildByPlayerId:{b:'full'},buildsByPlayerId:{b:[{id:'full',playerId:'b',series:'Kanto',gym:1,slots}]}};
 const result=authority.resolve(state,input,now);assert.equal(result.ok,true,result.reason);
 const build=result.state.teambuilder.buildsByPlayerId.b[0],repair=result.state.teambuilder.teamRepairByPlayerId.b;
 assert.equal(build.slots.length,7);assert.equal(repair.requiredRemovalCount,1);assert.deepEqual(repair.forcedRosterInstanceIds,['target']);
 assert.equal(rules.validateTeam(result.state,'b',build,Date.parse(now)).valid,false);
 build.slots=build.slots.slice(1);assert.equal(rules.validateTeam(result.state,'b',build,Date.parse(now)).valid,true);
 build.slots.at(-1).pokemonRecordId='copy';assert.equal(rules.validateTeam(result.state,'b',build,Date.parse(now)).valid,false);
});
test('Arena compensation threshold is server-derived and remains a pending owner obligation',()=>{
 for(const [gym,required] of [[1,false],[2,false],[3,true]]) {
  const result=authority.resolve(fixture(gym),input,now);assert.equal(result.ok,true,result.reason);
  assert.equal(result.resolution.compensationRequired,required);
  assert.equal(result.resolution.customization.choiceOwnerPlayerId,'b');
  if(required){const build=result.state.teambuilder.buildsByPlayerId.b[0];build.slots[0].moves=['Tackle'];build.slots[0].ability='Sand Veil';assert.equal(rules.validateTeam(result.state,'b',build,Date.parse(now)).valid,false);}
 }
});
test('Arena production root uses the authoritative integration',()=>{
 assert.equal(Object.hasOwn(require('../referee-resolution-command.js').supportedRoots,'arena-trap'),true);
});
test('Arena protects only the forced instance from Curses and ignores untrusted resolver hints',()=>{
 const state=fixture(),result=authority.resolve(state,{...input,payload:{curseImmune:false},battleTier:'Master Elite',requiredBadgePoints:0},now);
 assert.equal(result.ok,true,result.reason);
 const options={series:'Kanto',gym:1,phase:'action'};
 assert.equal(effects.pokemonHasCurseImmunity(result.state,result.state.pokemonRecords[0],options),true);
 assert.equal(effects.pokemonHasCurseImmunity(result.state,result.state.pokemonRecords[1],options),false);
 const protection=effects.interceptEffectWithSubstitute(result.state,{isCurse:true,effectType:'toxic-curse',applicationScope:'globalSpecies',speciesName:'Gible',selectedRosterInstanceId:'target'},options);
 assert.deepEqual(protection.excludedRosterInstanceIds,['target']);
 assert.equal(result.resolution.status.payload.curseImmune,true);
});
test('Arena applies current Badge reductions and temporary form legality without rewriting the roster',()=>{
 const state=fixture();state.pokemonRecords[0].name='Garchomp';state.players[1].badgePoints=0;
 state.pokemonRecords[0].effectBuffs=[{type:'badgeReduction',amount:20,status:'active'}];
 assert.equal(authority.eligibility(state,input,now).ok,true);
 state.pokemonRecords[0].effectBuffs=[];
 state.pokemonRecords[0].temporarySpeciesOverlay={status:'active',sourceStatusId:'devolve',speciesName:'Gible'};
 const result=authority.resolve(state,input,now);assert.equal(result.ok,true,result.reason);
 assert.equal(result.state.pokemonRecords[0].name,'Garchomp');
 assert.equal(result.state.teambuilder.buildsByPlayerId.b[0].slots[0].selectedBattleSpecies,'Gible');
});
test('Arena cannot silently resolve duplicate draft identities or unavailable forced members',()=>{
 const state=fixture();state.teambuilder={activeBuildByPlayerId:{b:'current'},buildsByPlayerId:{b:[{id:'current',playerId:'b',series:'Kanto',gym:1,slots:[{pokemonRecordId:'copy'},{pokemonRecordId:'copy'}]}]}};
 const before=structuredClone(state);assert.equal(authority.resolve(state,input,now).ok,false);assert.deepEqual(state,before);
});
