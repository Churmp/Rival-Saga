'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,gymId,now}=require('./team-reveal-fixture');
const choices=require('../perk-battle-choices'),commands=require('../perk-commands'),teams=require('../player-team-commands');
const rules=require('../server-team-rules');
const slots=g=>g.state.teambuilder.buildsByPlayerId.a[0].slots;
function setup(){
  const g=fixture();
  Object.assign(g.state.players[0],{perks:['Competitive Battler','Gimmick Guy'],badgePoints:12});
  for(const [i,name] of ['Venusaur','Pikachu'].entries()){
    Object.assign(g.state.pokemonRecords[i],{name,currentSpecies:name});
    Object.assign(slots(g)[i],{selectedBattleSpecies:name,assignedBadgePoints:i?2:6,ability:i?'Static':'Overgrow',moves:[i?'Thunder Shock':'Tackle']});
  }
  return g;
}
const lock=g=>teams.execute(g,'a',{command:'submit-team',playerId:'a',buildId:'draft-a',gymId,expectedVersion:g.version,requestId:'lock'},now);
function ok(r){assert.ok(r.ok,r.error);return JSON.parse(JSON.stringify(r.game));}
const grant=(g,family,access,i=0)=>({command:'choose-battle-perk',perkId:'gimmick-guy',playerId:'a',family,access,
  assignmentId:'legacy-perk:a:gimmick-guy',pokemonIds:[slots(g)[i].pokemonRecordId],slotIndex:i,requestId:'pick'+g.version,expectedVersion:g.version});
const send=(g,c,user='a')=>commands.execute(g,user,c,now);
const undo=(g,decisionId)=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId,requestId:'undo'+g.version,expectedVersion:g.version},now);
const setModifier=(g,modifierId)=>g.state.modifierInstances=[{id:'mod',gymKey:gymId,modifierId,status:'active'}];
test('Held item quantity limits Big Root across the party and releases copies on unequip',()=>{
  const g=setup(),player=g.state.players[0],party=slots(g);
  player.perks=[];
  const root={id:'root',type:'ITEM',name:'Big Root',quantity:1};
  player.inventory=[root];
  for(const slot of party)Object.assign(slot,{item:'Big Root',itemInventoryItemId:root.id});
  assert.match(lock(g).error,/No copies of Big Root left for slot 2/);
  assert.match(teams.execute(g,'a',{command:'ready-team',playerId:'a',buildId:'draft-a',gymId,expectedVersion:g.version,requestId:'ready'},now).error,/Big Root/);
  party[0].item='';
  ok(lock(g));
  root.quantity=0;
  assert.match(lock(g).error,/Big Root/);
  root.quantity=2;
  party[0].item='Big Root';
  const saved=ok(lock(g)).state;
  assert.deepEqual(saved.battleTeams[gymId].a.lockedSlots.slice(0,2).map(p=>p.setSnapshot.itemInventoryItemId),['root','root']);
  assert.equal(saved.players[0].inventory[0].quantity,2);
  setModifier(g,'item-clause');
  assert.match(lock(g).error,/Item Clause/);
});
test('Separate inventory records supply distinct held item copies even for old draft IDs',()=>{
  const g=setup(),player=g.state.players[0];
  player.perks=[];
  player.inventory=['left','right'].map(id=>({id,type:'ITEM',name:'Big Root'}));
  for(const slot of slots(g))Object.assign(slot,{item:'Big Root',itemInventoryItemId:'left'});
  const team=ok(lock(g)).state.battleTeams[gymId].a;
  assert.deepEqual(team.lockedSlots.slice(0,2).map(p=>p.setSnapshot.itemInventoryItemId),['left','right']);
  player.inventory.pop();
  player.perks=['Competitive Battler'];
  const bonus=ok(lock(g)).state.battleTeams[gymId].a;
  assert.deepEqual(bonus.lockedSlots.slice(0,2).map(p=>p.setSnapshot.itemInventoryItemId),['left','competitive-battler:big-root']);
});
test('Berry Season covers additional held berries and forced items do not reserve owned copies',()=>{
  const g=setup(),player=g.state.players[0];
  player.perks=[];
  player.inventory=[{id:'berry',type:'ITEM',name:'Oran Berry'}];
  for(const slot of slots(g))slot.item='Oran Berry';
  assert.match(lock(g).error,/No copies/);
  setModifier(g,'berry-season');
  const team=ok(lock(g)).state.battleTeams[gymId].a;
  assert.equal(team.lockedSlots[1].setSnapshot.itemInventoryItemId,'berry-season:oran-berry');
  g.state.modifierInstances=[];
  g.state.lingeringStatuses=[{id:'curse',type:'curse-iron-ball',series:'Kanto',gym:1,status:'active',targetPlayerId:'a',targetPokemonId:'a1',payload:{forcedItem:'Iron Ball'}}];
  player.inventory=[{id:'ball',type:'ITEM',name:'Iron Ball'}];
  for(const slot of slots(g))slot.item='Iron Ball';
  ok(lock(g));
});
test('Competitive Battler equips duplicate ordinary items without inventory and respects clauses, Knock Off and forced items',()=>{
  let g=setup();
  for(const slot of slots(g))slot.item='Leftovers';
  const ctx=rules.createValidationContext(g.state);
  const options=id=>ctx.legalHeldItemOptionsForPlayer(g.state.players[id]);
  assert.ok(!options(1).some(o=>o.name==='Leftovers'));
  assert.ok(!options(0).some(o=>o.name==='Venusaurite'||o.name==='Pikanium Z'));
  for(const id of ['item-clause','no-held-items']){
    setModifier(g,id);
    assert.equal(lock(g).ok,false,id);
  }
  g.state.modifierInstances=[];
  const curse={id:'curse',type:'curse-knock-off',series:'Kanto',gym:1,status:'active',targetPlayerId:'a',targetPokemonId:'a1',payload:{targetItemOrMoveName:'Leftovers'}};
  g.state.lingeringStatuses=[curse];
  assert.match(lock(g).error,/Knock Off/);
  g.state.lingeringStatuses=[];
  const locked=ok(lock(g)).state.battleTeams[gymId].a;
  assert.deepEqual(locked.lockedSlots.slice(0,2).map(p=>p.setSnapshot.itemInventoryItemId),['competitive-battler:leftovers','competitive-battler:leftovers']);
  g.state.lingeringStatuses=[{...curse,type:'curse-iron-ball',payload:{forcedItem:'Iron Ball'}}];
  g=ok(lock(g));
  assert.equal(g.state.battleTeams[gymId].a.lockedSlots[0].setSnapshot.item,'Iron Ball');
  assert.deepEqual(g.state.players[0].inventory,[]);
});
test('Gimmick Guy validates all three families, consumes exactly three uses, restores one on undo and keeps granted permissions through lock',()=>{
  let g=setup();
  const pick=(family,access,index)=>grant(g,family,access,index);
  slots(g)[0].teraType='Water';
  slots(g)[0].item='Venusaurite';
  slots(g)[1].item='Pikanium Z';
  assert.equal(lock(g).ok,false);
  for(const c of [pick('field-specialist','Misty Terrain'),pick('mega-specialist','Venusaurite',1),pick('z-move-specialist','Pikanium Z',0)])
    assert.equal(send(g,c).ok,false);
  const first=pick('tera-specialist','Water');
  assert.equal(send(g,first,'b').status,403);
  assert.equal(send(g,{...first,expectedVersion:0}).ok,false);
  const before=structuredClone(g),result=send(g,first);
  assert.deepEqual(g,before);
  g=ok(result);
  assert.ok(send(g,first).duplicate);
  assert.equal(send(g,pick('tera-specialist','Water')).ok,false);
  assert.equal(choices.gimmickPass(g.state,'a').usesRemaining,2);
  g=ok(send(g,pick('mega-specialist','Venusaurite')));
  g=ok(send(g,pick('z-move-specialist','Pikanium Z',1)));
  const decision=g.undoFoundation.decisions.at(-1);
  assert.equal(g.state.perkSystem.assignments[0].status,'consumed');
  assert.equal(send(g,pick('tera-specialist','Fire')).ok,false);
  assert.equal(undo(g,g.undoFoundation.decisions[0].id).ok,false);
  g=ok(undo(g,decision.id));
  assert.equal(choices.gimmickPass(g.state,'a').usesRemaining,1);
  assert.equal(lock(g).ok,false);
  g=ok(send(g,pick('z-move-specialist','Pikanium Z',1)));
  const rival=require('../private-draft-snapshots').project({state:g.state},g,'b').state;
  assert.deepEqual(rival.battlePerkChoices,{});
  g=ok(lock(g));
  const sets=g.state.battleTeams[gymId].a.lockedSlots.map(s=>s.setSnapshot);
  assert.equal(sets[0].teraType,'Water');
  assert.deepEqual(sets.slice(0,2).map(s=>s.itemInventoryItemId),['perk:gimmick-guy','perk:gimmick-guy']);
  assert.deepEqual(g.state.players[0].inventory,[]);
  assert.equal(undo(g,g.undoFoundation.decisions.at(-1).id).ok,false);
  g.state.phaseState[gymId].flowState='endGym';
  assert.equal(choices.gimmickGrants(g.state,'a').length,0);
  assert.equal(rules.validateTeam(g.state,'a',{slots:slots(g)}).valid,false);
});
test('Assigned Perks respect suppression, snapshot protection and the final use on an existing assignment',()=>{
  let g=setup();
  g.state.perkSystem={assignments:[
    {id:'access',playerId:'a',perkId:'competitive-battler',status:'active'},
    {id:'last',playerId:'a',perkId:'gimmick-guy',status:'active',usesRemaining:1}
  ]};
  const c={...grant(g,'tera-specialist','Fire'),assignmentId:'last'};
  g=ok(send(g,c));
  const forged=structuredClone(g.state);
  choices.gimmickGrants(forged,'a')[0].access='Water';
  assert.match(require('../perk-save-guard').snapshotConflict(g,forged),/Battle Perk/);
  slots(g)[0].teraType='Fire';
  slots(g)[0].item='Leftovers';
  slots(g)[0].itemInventoryItemId='competitive-battler:leftovers';
  assert.ok(lock(g).ok);
  g.state.lingeringStatuses=[{id:'cold',status:'active',type:'cold-wave-suppression',targetPlayerId:'a',series:'Kanto',gym:1,payload:{suppressedSystem:'perks'}}];
  assert.deepEqual(choices.gimmickGrants(g.state,'a'),[]);
  assert.equal(lock(g).ok,false);
  g.state.lingeringStatuses=[];
  g=ok(undo(g,g.undoFoundation.decisions.at(-1).id));
  assert.equal(choices.gimmickPass(g.state,'a').usesRemaining,1);
  assert.equal(choices.gimmickGrants(g.state,'a').length,0);
  assert.equal(g.state.perkSystem.assignments.length,2);
});
test('Gimmick Guy grants stay bound to the chosen Pokémon and respect embargoes and expiry',()=>{
  let g=setup();
  setModifier(g,'tera-embargo');
  assert.equal(send(g,grant(g,'tera-specialist','Grass')).ok,false);
  setModifier(g,'no-held-items');
  assert.equal(send(g,grant(g,'mega-specialist','Venusaurite')).ok,false);
  g.state.modifierInstances=[];
  g=ok(send(g,grant(g,'z-move-specialist','Normalium Z')));
  slots(g)[1].item='Normalium Z';
  assert.equal(lock(g).ok,false);
  slots(g)[1].item='';
  slots(g)[0].item='Normalium Z';
  assert.ok(lock(g).ok);
  g.state.gym=2;
  assert.equal(choices.gimmickGrants(g.state,'a').length,0);
});
