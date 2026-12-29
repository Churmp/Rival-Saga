'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const market = require('../perk-market-unban');
const legality = require('../victory-road-jailbreak');

test('Market commands bind the owner, consume the redesign once and persist the Gym End choice',()=>{
  const commands=require('../perk-commands'),guard=require('../perk-save-guard');
  const id=require('../team-access-context').marketUnbanPerk.id;
  const game={version:1,members:[{userId:'alice',role:'player'},{userId:'host',role:'owner'}],state:{series:'Kanto',gym:1,
    players:[{id:'a',siteUserId:'alice',perks:[{perkId:id}]}],phaseState:{'Kanto:G1':{currentPhase:'battle',flowState:'teamPreparation'}},
    perkSystem:{assignments:[{id:'grant',perkId:id,playerId:'a',status:'active',usesRemaining:1}]},
    pokemonRecords:[{name:'Abra',trainerId:'a'},{name:'Eevee',trainerId:'a'}],globalPokemonRules:{abra:{name:'Abra',status:'Banned'},eevee:{name:'Eevee',status:'Banned'}}}};
  const input={command:'activate-market-unban',playerId:'a',assignmentId:'grant',speciesKeys:['abra','eevee'],expectedVersion:1,requestId:'use'};
  assert.equal(commands.execute(game,'stranger',input,'now').status,403);
  const result=commands.execute(game,'alice',input,'now');assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.state.perkSystem.assignments[0].usesRemaining,0);
  assert.ok(commands.execute(saved,'alice',input,'later').duplicate);
  assert.ok(guard.snapshotConflict(saved,{...saved.state,gym:2}));
  const keep={...input,command:'keep-market-unban',keepKey:'abra',expectedVersion:2,requestId:'keep'};
  assert.equal(commands.execute(saved,'alice',keep,'early').status,409);
  saved.state.phaseState['Kanto:G1']={currentPhase:'shop',flowState:'endGym'};
  const end=commands.execute(saved,'alice',keep,'end');assert.ok(end.ok,end.error);
  assert.ok(commands.execute(end.game,'alice',keep,'retry').duplicate);
  assert.equal(end.game.state.perkSystem.marketUnbans[0].kept,'abra');
  const undo=require('../undo-commands');
  const persisted=JSON.parse(JSON.stringify(end.game));
  const [activation,settlement]=persisted.undoFoundation.decisions;
  const reverse={command:'undo',decisionId:settlement.id,expectedVersion:persisted.version,requestId:'undo-keep'};
  assert.equal(persisted.state.globalPokemonRules.eevee.status,'Banned');
  assert.equal(undo.execute(persisted,'alice',reverse,'later').status,403);
  const dependent=structuredClone(persisted);
  legality.unban(dependent.state,['Eevee'],'independent','later');
  assert.equal(undo.execute(dependent,'host',reverse,'later').status,409);
  persisted.state.globalPokemonRules.gengar={name:'Gengar',status:'Restricted'};
  const reopened=undo.execute(persisted,'host',reverse,'later');
  assert.ok(reopened.ok,reopened.error);
  assert.equal(reopened.game.state.globalPokemonRules.eevee.status,'Unbanned');
  assert.equal(reopened.game.state.perkSystem.marketUnbans[0].kept,undefined);
  assert.ok(undo.execute(reopened.game,'host',reverse,'retry').duplicate);
  reopened.game.state.phaseState=structuredClone(game.state.phaseState);
  const restored=undo.execute(reopened.game,'host',{...reverse,decisionId:activation.id,requestId:'undo-use',expectedVersion:reopened.game.version},'later');
  assert.ok(restored.ok,restored.error);
  assert.deepEqual(restored.game.state.perkSystem.assignments,game.state.perkSystem.assignments);
  assert.deepEqual(restored.game.state.players,game.state.players);
  assert.deepEqual(restored.game.state.globalPokemonRules,{...game.state.globalPokemonRules,gengar:{name:'Gengar',status:'Restricted'}});
});

test('Market uses owned species for selection and league-wide Unbans for activation and Gym End', () => {
  const state = {series:'Kanto',gym:3,players:[{id:'alex',badgePoints:1},{id:'blair',badgePoints:2}],
    pokemonRecords:['Gengar','Abra','Eevee','Pikachu'].map((name,i)=>({id:String(i),trainerId:'alex',name})),
    globalPokemonRules:{gengar:{name:'Gengar',status:'Banned'},abra:{name:'Abra',status:'Banned'},
      eevee:{name:'Eevee',status:'Re-banned'},snorlax:{name:'Snorlax',status:'Banned'}},
    lingeringStatuses:[{id:'ban',type:'ban',status:'active',targetPokemonName:'Pikachu',series:'Kanto',gym:3},
      {id:'restrict',type:'restrict',status:'active',targetPokemonName:'Gengar',series:'Kanto',gym:3}]};
  state.pokemonRecords.push({id:'rival',trainerId:'blair',name:'Gengar'});
  assert.throws(()=>market.apply(state,'alex',['snorlax'],'market','start'),/you own/);
  assert.throws(()=>market.apply(state,'alex',['gengar','gengar'],'market','start'),/different/);
  const granted=market.apply(state,'alex',['gengar','abra','eevee','pikachu'],'market','start');
  assert.deepEqual(legality.bannedSpecies(granted.state).map(r=>r.speciesKey),['snorlax']);
  assert.equal(granted.state.globalPokemonRules.gengar.durationGyms,undefined);
  assert.deepEqual(granted.state.players,state.players);
  assert.deepEqual(granted.state.pokemonRecords,state.pokemonRecords);
  const saved=JSON.parse(JSON.stringify(granted));
  // Another effect re-bans Abra, then independently Unbans it in this Gym.
  saved.state.globalPokemonRules.abra.status='Banned';
  legality.unban(saved.state,['Abra'],'other','later','Independent effect');
  assert.throws(()=>market.settle(saved.state,saved.decision,'snorlax','end'),/Market selection/);
  const end=market.settle(saved.state,saved.decision,'gengar','end');
  assert.deepEqual(legality.bannedSpecies(end).map(r=>r.speciesKey),['eevee','pikachu','snorlax']);
  assert.equal(end.globalPokemonRules.gengar.status,'Unbanned');
  assert.equal(end.globalPokemonRules.abra.status,'Unbanned');
  assert.deepEqual(end.lingeringStatuses,state.lingeringStatuses);
  assert.deepEqual(end.players,state.players);
  assert.equal(state.globalPokemonRules.gengar.status,'Banned');
});
