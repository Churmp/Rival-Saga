'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const packages = require('../class-type-package');
const teams = require('../player-team-commands');
const rules = require('../server-team-rules');
const fixture = require('./class-elemental-fixture');
const now = '2026-12-14T12:00:00Z';
const command = {command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G3',requestId:'lock',expectedVersion:1};

function neutralTeraFixture(game,primary,secondary) {
  const [species,type]=[['Caterpie','Bug'],['Magikarp','Water'],['Rattata','Normal']].find(([,type])=>type!==primary&&type!==secondary);
  game.state.pokemonRecords[0].name=species;
  return type;
}
for (const [name, [primary, secondary]] of Object.entries(packages.packageTypes)) {
  test(name+' applies Tera access from available copies, Crown, Festival and Embargo at lock',()=>{
    const game=fixture(name,0),s=game.state,p=s.players[0],build=s.teambuilder.buildsByPlayerId.a[0],slot=build.slots[0];
    const nativeType=neutralTeraFixture(game,primary,secondary);
    const permissions=rules.createPermissions(s),paralysis=require('../class-fully-paralyzed');
    const primaryItem={id:'primary-type',type:'ITEM',name:primary+' Tera Type'};
    const secondaryItem={id:'secondary-type',type:'ITEM',name:'One Tera Type',teraType:secondary,quantity:2};
    const voucher={id:'voucher',type:'ITEM',name:'One Tera Type'};
    p.inventory.push(primaryItem,secondaryItem,voucher);
    for(const item of p.inventory){
      const plan={targetId:p.id,ownerId:'other',selected:{item:item.id},due:{series:s.series,gym:s.gym}};
      s.lingeringStatuses.push(...paralysis.resourceStatuses(plan,'freeze-'+item.id,['item']));
    }
    const status=()=>permissions.teambuilderSlotTeraAccess(p,slot,build).status;
    const available=()=>permissions.teambuilderAvailableTeraTypes(p,slot,build);
    function lock(){
      const result=teams.execute(game,'alice',command,now);
      assert.ok(result.ok,result.error);
      const saved=JSON.parse(JSON.stringify(result.game));
      assert.deepEqual(saved.state.players[0].inventory,p.inventory);
      assert.ok(teams.execute(saved,'alice',command,now).duplicate);
      return saved.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.teraType;
    }
    slot.teraType=primary;
    assert.equal(status(),'type-package');
    assert.equal(lock(),primary);
    slot.teraType=secondary;
    assert.equal(status(),'owned');
    assert.equal(lock(),secondary);
    secondaryItem.quantity=1;
    assert.deepEqual([...available()].sort(),[...new Set([primary,nativeType])].sort());
    assert.equal(teams.execute(game,'alice',command,now).ok,false);
    s.pokemonRecords[0].effectBuffs=[{id:'crown',type:'teraCrown',status:'active',duration:'permanent'}];
    assert.equal(status(),'tera-crown');
    assert.equal(lock(),secondary);
    s.pokemonRecords[0].effectBuffs[0].status='removed';
    const modifier={id:'festival',modifierId:'tera-festival',gymKey:'Kanto:G3',status:'active'};
    s.modifierInstances=[modifier];
    assert.equal(status(),'tera-festival');
    assert.equal(lock(),secondary);
    modifier.modifierId='tera-embargo';
    slot.teraType=primary;
    assert.deepEqual(available(),[]);
    assert.equal(lock(),'');
    modifier.status='expired';
    assert.equal(lock(),primary);
    for(const effect of s.lingeringStatuses)effect.status='expired';
    assert.equal(status(),'owned');
    slot.teraType=Object.values(packages.packageTypes).map(types=>types[0]).find(t=>t!==primary&&t!==secondary&&t!==nativeType);
    assert.equal(status(),'generic');
    assert.equal(lock(),slot.teraType);
  });
  test(name+' resolves owned and borrowed crystal records at lock',()=>{
    const game=fixture(name,0),s=game.state,player=s.players[0],slots=s.teambuilder.buildsByPlayerId.a[0].slots;
    const crystal=packages.crystalForType(primary);
    const borrowed=rules.createPermissions(s).legalHeldItemOptionsForPlayer(player).find(item=>item.name===crystal).id;
    Object.assign(slots[0],{item:crystal,itemInventoryItemId:borrowed});
    s.pokemonRecords.push({...s.pokemonRecords[0],id:'second'});
    slots.push({...slots[0],pokemonRecordId:'second'});
    function lockIds(){
      const result=teams.execute(game,'alice',command,now);
      assert.ok(result.ok,result.error);
      const saved=JSON.parse(JSON.stringify(result.game));
      assert.deepEqual(saved.state.players[0].inventory,player.inventory);
      assert.ok(teams.execute(saved,'alice',command,now).duplicate);
      return saved.state.battleTeams['Kanto:G3'].a.lockedSlots.filter(slot=>slot.pokemonRecordId).map(slot=>slot.setSnapshot.itemInventoryItemId);
    }
    assert.deepEqual(lockIds(),[borrowed,borrowed]);
    s.modifierInstances=[{id:'clause',modifierId:'item-clause',gymKey:'Kanto:G3',status:'active'}];
    assert.match(teams.execute(game,'alice',command,now).error,/Item Clause/i);
    s.modifierInstances=[];
    player.inventory.push(...['first-copy','second-copy'].map(id=>({id,type:'ITEM',name:crystal,quantity:1})));
    slots[1].itemInventoryItemId='second-copy';
    assert.deepEqual(lockIds(),['first-copy','second-copy']);
    s.lingeringStatuses=player.inventory.map(item=>({id:'freeze-'+item.id,type:'fully-paralyzed-resource',status:'active',
      targetPlayerId:'a',payload:{resourceId:item.id,useSeries:s.series,useGym:s.gym}}));
    const lastFreeze=s.lingeringStatuses.pop();
    slots[0].itemInventoryItemId='first-copy';
    assert.deepEqual(lockIds(),[borrowed,'second-copy']);
    slots[0].itemInventoryItemId='second-copy';
    assert.deepEqual(lockIds(),['second-copy',borrowed]);
    s.lingeringStatuses.push(lastFreeze);
    assert.deepEqual(lockIds(),[borrowed,borrowed]);
    require('../class-change').replace(s,'a','Sage',{sourceEventId:'class-loss',phase:'battle',now});
    assert.match(teams.execute(game,'alice',command,now).error,/Fully Paralyzed/);
    s.lingeringStatuses=[];
    slots[0].itemInventoryItemId=borrowed;
    assert.deepEqual(lockIds(),['first-copy','second-copy']);
    player.inventory=[];
    assert.equal(teams.execute(game,'alice',command,now).ok,false);
  });
  test(name + ' primary Tera and crystal survive Team Lock and reload', () => {
    const game = fixture(name, 0);
    const nativeType=neutralTeraFixture(game,primary,secondary);
    const state = game.state, player = state.players[0];
    const permissions = rules.createPermissions(state);
    const build = state.teambuilder.buildsByPlayerId.a[0], slot = build.slots[0];
    assert.deepEqual([...permissions.teambuilderAvailableTeraTypes(player, slot, build)].sort(), [primary,nativeType].sort());
    const [option] = permissions.legalHeldItemOptionsForPlayer(player);
    assert.equal(option.source, 'type-package');
    Object.assign(slot, {teraType:secondary,item:option.name});
    assert.equal(teams.execute(game, 'alice', command, now).ok,false);
    slot.teraType = primary;
    const result = teams.execute(game, 'alice', command, now);
    assert.equal(result.ok,true,result.error);
    const saved = JSON.parse(JSON.stringify(result.game));
    const set = saved.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot;
    assert.equal(set.teraType, primary);
    assert.equal(set.itemInventoryItemId, option.id);
    assert.equal(teams.execute(saved,'alice',command,now).duplicate,true);
    assert.ok(!saved.state.players[0].inventory.some(item => item.name === option.name));
    player.trainerClass = 'Sage';
    slot.teraType = '';
    assert.equal(teams.execute(game, 'alice', command, now).ok,false,'Class loss revokes crystal alone');
  });
}
test('copied package follows suppression and expiry', () => {
  const {state} = fixture('Fisherman', 0, true);
  const permissions = rules.createPermissions(state), player = state.players[0];
  const access = () => permissions.playerDirectTeraTypeAccess(player, 'Water').ok;
  assert.ok(access());
  state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class',suppressedClassInstanceId:state.doubleMajor.byPlayerId.a.instanceId}});
  assert.equal(access(), false);
  state.lingeringStatuses = [];
  assert.ok(access());
  state.modifierInstances[0].status = 'expired';
  assert.equal(access(), false);
});
test('after a copied package expires the picker and lock assign one Ranger permit to the same slot',()=>{
  const game=fixture('Fisherman',2,true),s=game.state,p=s.players[0],build=s.teambuilder.buildsByPlayerId.a[0];
  const [first,second]=build.slots;
  Object.assign(first,{teraType:'Water',slotIndex:0});
  Object.assign(second,{teraType:'Ice',slotIndex:0});
  s.actionServiceSessions=[{locationId:'ranger-base',playerId:p.id,series:s.series,gym:s.gym,permits:[{mechanic:'tera',status:'active'}]}];
  const ruleset=rules.createPermissions(s);
  const shows=slot=>ruleset.teambuilderAvailableTeraTypes(p,{...slot},build).includes(slot.teraType);
  assert.ok(shows(first)&&shows(second));
  assert.ok(teams.execute(game,'alice',command,now).ok);
  s.modifierInstances[0].status='expired';
  assert.deepEqual([first,second].map(shows),[true,false]);
  assert.deepEqual([first,second].map(slot=>ruleset.teambuilderSlotTeraAccess(p,{...slot},build).ok),[true,false]);
  assert.equal(teams.execute(game,'alice',command,now).ok,false);
  second.teraType='';
  const locked=teams.execute(game,'alice',command,now);
  assert.ok(locked.ok,locked.error);
  assert.deepEqual(locked.game.state.battleTeams['Kanto:G3'].a.lockedSlots.slice(0,2).map(row=>row.setSnapshot.teraType),['Water','']);
});

test('Wonder Guard donor and listed uses are independent for each Bug Catcher acquisition', () => {
  const materials = [{id:'shedinja', abilities:['Wonder Guard']}, {id:'diglett', abilities:['Arena Trap']}];
  const choices = (history, acquisition = 'bug-1') =>
    packages.abilityChoices('Bug Catcher', acquisition, history, materials)
      .filter(choice => choice.ability === 'Wonder Guard');
  const [listed, donor] = choices([]);
  assert.deepEqual(listed, {ability:'Wonder Guard', source:'listed'});
  assert.deepEqual(donor, {ability:'Wonder Guard', source:'donor', donorId:'shedinja'});
  const donorUse = {...donor, acquisitionId:'bug-1'};
  const listedUse = {...listed, acquisitionId:'bug-1'};
  assert.deepEqual(choices([donorUse]), [listed, donor]);
  assert.deepEqual(choices([listedUse]), [donor]);
  assert.deepEqual(choices([listedUse, donorUse]), [donor]);
  assert.deepEqual(choices([listedUse, donorUse], 'bug-2'), [listed, donor]);
});
