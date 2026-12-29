'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./class-elemental-fixture'),rules=require('../server-team-rules');
const palette=require('../class-full-palette'),gymId='Kanto:G3';

test('Owner submits a Painter-only type through Team Lock and the host reveals its private fee receipt',()=>{
  const game=fixture('Painter'),now='2026-12-13T12:00:00Z';
  game.state.teambuilder.buildsByPlayerId.a[0].slots[0].teraType='Fairy';
  const command={command:'submit-team',playerId:'a',gymId,buildId:'draft',expectedVersion:game.version,requestId:'palette-lock'};
  const teams=require('../player-team-commands');
  assert.equal(teams.execute(game,'outsider',command,now).ok,false);
  const lock=teams.execute(game,'alice',command,now);assert.ok(lock.ok,lock.error);
  const preview=require('../battle-preparation-commands').reveal(lock.game,{userId:'host'},
    {command:'reveal-preview',gymId,requestId:'preview',expectedVersion:lock.game.version},now);
  assert.ok(preview.ok,preview.error);
  assert.deepEqual(preview.game.battlePreparationReceipts.at(-1).fullPalette.a,{base:['mon0']});
});

test('Copied Painter uses Ranger permission first and obeys Tera Festival and Embargo',()=>{
  const {state}=fixture('Painter',2,true),owner=state.players[0];
  const slots=state.teambuilder.buildsByPlayerId.a[0].slots.map((row,slotIndex)=>({...row,slotIndex,teraType:'Ghost'}));
  state.actionServiceSessions=[{locationId:'ranger-base',series:'Kanto',gym:3,playerId:owner.id,permits:[{mechanic:'tera',status:'active'}]}];
  const access=()=>slots.map(slot=>rules.createPermissions(state).teambuilderSlotTeraAccess(owner,slot,{slots}).status);
  assert.deepEqual(access(),['class','full-palette']);
  const modifier={id:'tera-rule',modifierId:'tera-festival',gymKey:gymId,status:'active'};
  state.modifierInstances.push(modifier);
  assert.deepEqual(access(),['tera-festival','tera-festival']);
  modifier.modifierId='tera-embargo';
  assert.deepEqual(access(),['tera-embargo','tera-embargo']);
  assert.deepEqual(rules.createPermissions(state).teambuilderAvailableTeraTypes(owner,slots[0],{slots}),[]);
});

test('Final preview, confirmed swaps and selected Adaptive sets bill each Pokémon once',()=>{
  const game=fixture('Painter',2),state=game.state,player=state.players[0];
  const team={locked:true,lockedSlots:[{slotIndex:0,pokemonRecordId:'mon0',setSnapshot:{teraType:''},adaptiveSets:[{teraType:''},{teraType:'Ghost'}]},
    {slotIndex:1,pokemonRecordId:'mon1',setSnapshot:{teraType:'Fairy'}}]};
  state.battleTeams={[gymId]:{a:team}};
  const capture=palette.capture(state,player,team);
  assert.deepEqual(capture,{base:['mon1'],alternate:['mon0','mon1']});
  game.battlePreparationReceipts=[{gymId,broughtPokemonByPlayer:[],fullPalette:{a:{base:['old']}}},
    {gymId,broughtPokemonByPlayer:[],fullPalette:{a:capture}}];
  team.adaptiveSelections={battle1:{setIndex:0}};
  assert.equal(palette.chargeCount(game,gymId,'a'),1);
  team.adaptiveSelections.battle2={setIndex:1};
  assert.equal(palette.chargeCount(game,gymId,'a'),2);
  game.voltSwitchReceipts=[{gymId,playerId:'a',status:'confirmed',baseline:structuredClone(team),fullPalette:{base:['mon1','new']}}];
  assert.equal(palette.chargeCount(game,gymId,'a'),3);
});
