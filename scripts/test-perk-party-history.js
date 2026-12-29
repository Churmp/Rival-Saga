'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,gymId,now}=require('./team-reveal-fixture');
const choices=require('../perk-battle-choices'),commands=require('../perk-commands'),teams=require('../player-team-commands');
const slots=g=>g.state.teambuilder.buildsByPlayerId.a[0].slots;
function setup(){
  const g=fixture();
  Object.assign(g.state.players[0],{perks:['Fresh Blood'],badgePoints:12});
  for(const [i,name] of ['Venusaur','Pikachu'].entries()){
    Object.assign(g.state.pokemonRecords[i],{name,currentSpecies:name});
    Object.assign(slots(g)[i],{selectedBattleSpecies:name,assignedBadgePoints:i?2:6,ability:i?'Static':'Overgrow',moves:[i?'Thunder Shock':'Tackle']});
  }
  return g;
}
const lock=g=>teams.execute(g,'a',{command:'submit-team',playerId:'a',buildId:'draft-a',gymId,expectedVersion:g.version,requestId:'lock'},now);
function ok(r){assert.ok(r.ok,r.error||r.reason);return JSON.parse(JSON.stringify(r.game));}
const command=g=>({command:'choose-battle-perk',perkId:'fresh-blood',playerId:'a',access:'Ice Beam',
  pokemonIds:['a1'],slotIndex:0,requestId:'pick'+g.version,expectedVersion:g.version});
const send=(g,c=command(g),user='a')=>commands.execute(g,user,c,now);
const undo=(g,decisionId)=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId,requestId:'undo'+g.version,expectedVersion:g.version},now);
test('Old Reliable rolls across consecutive registrations, resets on transfers, gaps and Series changes',()=>{
  const s=setup().state;
  s.players[0].perks=['Old Reliable'];
  const qualifying=()=>require('../perk-party-history').reliableParty(s,'a');
  s.battleTeams={};
  for(let i=1;i<=4;i++){
    s.gym=i;
    s.battleTeams['Kanto:G'+i]={a:{locked:true,lockedSlots:[{pokemonRecordId:'a1',name:i<3?'Bulbasaur':'Venusaur'},{pokemonRecordId:'a2'}]}};
    assert.deepEqual(qualifying(),i<3?[]:['a1','a2']);
  }
  s.rosterAcquisitions=[{series:s.series,gym:3,playerId:'b',pokemonId:'a1'},{series:s.series,gym:4,playerId:'a',pokemonId:'a1'}];
  assert.deepEqual(qualifying(),['a2']);
  delete s.battleTeams['Kanto:G3'];
  assert.deepEqual(qualifying(),[]);
  assert.deepEqual(require('../perk-party-history').reliableParty(s,'a',()=>['a1','a2']),['a2']);
  s.series='Johto';s.gym=1;
  assert.deepEqual(qualifying(),[]);
});
function streak(){
  const s=setup().state;
  s.players[0].perks=['Old Reliable'];
  s.gym=3;s.currentPhase='shop';
  s.battleTeams=Object.fromEntries([1,2,3].map(n=>['Kanto:G'+n,{a:{locked:true,lockedSlots:[{pokemonRecordId:'a1'},{pokemonRecordId:'a2'}]}}]));
  const award=require('../perk-party-history').award;
  assert.equal(award(s,null,'p',now).length,2);
  assert.equal(award(s,null,'p',now).length,0);
  return s;
}
test('Old Reliable survives prior Gym End and beneficial effects, spends once and expires unused',()=>{
  const s=streak(),effects=require('../token-control-effects'),lifecycle=require('../referee-lifecycle');
  const [one,two]=s.lingeringStatuses;
  const hit=(effectType,extra={})=>effects.interceptEffectWithSubstitute(s,{effectType,applicationScope:'selectedRosterInstances',
    selectedRosterInstanceIds:['a1'],sourceEffectId:'event',sourcePlayerId:'b',...extra},{series:s.series,gym:s.gym,now});
  s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};
  lifecycle.settle(s,now);
  assert.equal(one.status,'active');
  assert.deepEqual(hit('restrict').consumedStatusIds,[]);
  s.gym=4;s.currentPhase='action';
  s.phaseState['Kanto:G4']={currentPhase:'action',flowState:'action'};
  lifecycle.settle(s,now);
  assert.deepEqual(hit('rare-candy').consumedStatusIds,[]);
  assert.deepEqual(hit('purge-curse',{isCurse:true}).consumedStatusIds,[]);
  assert.deepEqual(hit('restrict',{excludedRosterInstanceIds:['a1']}).consumedStatusIds,[]);
  assert.deepEqual(hit('common-candy').consumedStatusIds,[one.id]);
  assert.deepEqual(hit('common-candy').excludedRosterInstanceIds,[]);
  s.phaseState['Kanto:G4']={currentPhase:'shop',flowState:'endGym'};
  const patch=lifecycle.settle(s,now);
  assert.equal(two.status,'expired');
  assert.equal(patch.statuses.find(r=>r.id===two.id).before.status,'active');
});
test('Cursed Blessing requires an actual opponent hit on a registered record before the win',()=>{
  const s=streak();
  s.players[0].perks=['Cursed Blessing'];
  const win={player1Id:'a',player2Id:'b',winnerId:'a',series:s.series,gym:3,createdAt:'2026-12-28T12:00:00Z'};
  const curse={series:s.series,gym:3,isCurse:true,actorPlayerId:'b',targetPlayerId:'a',targetPokemonId:'a1',status:'cleansed',createdAt:'2026-12-28T11:00:00Z'};
  const awards=(change={},result=win)=>{
    s.lingeringStatuses=[{...curse,...change}];
    return require('../perk-runtime').gymResultPerks(s,'a',[result]).awards;
  };
  assert.equal(awards()[0].amount,2000);
  for(const change of [{actorPlayerId:'a'},{actorPlayerId:''},{gym:2},{targetPokemonId:'other'},{excludedRosterInstanceIds:['a1']},
    {status:'negated'},{appliedRoster:[{id:'a1',playerId:'b'}]},{createdAt:win.createdAt},{createdAt:'2026-12-28T13:00:00Z'}])
    assert.deepEqual(awards(change),[]);
  assert.deepEqual(awards({},{...win,winnerId:'b'}),[]);
});
test('Fresh Blood announces only the exact Pokémon and Move, commits both through Team Lock and expires',()=>{
  let g=setup(),c=command(g);
  assert.equal(send(g,c,'b').ok,false);
  assert.equal(send(g,{...c,access:'Not a Move'}).ok,false);
  g.state.modifierInstances=[{id:'hidden',gymKey:gymId,modifierId:'hidden-information',status:'active'}];
  g=ok(send(g,c));
  assert.ok(send(g,c).duplicate);
  assert.equal(send(g).ok,false);
  const rival=require('../private-draft-snapshots').project({state:g.state},g,'b').state;
  assert.equal(choices.freshChoice(rival,'a').move,'Ice Beam');
  assert.match(rival.log[0].item,/Venusaur with Ice Beam/);
  assert.ok(!rival.teambuilder?.buildsByPlayerId?.a);
  const snapshots=require('../private-draft-snapshots');
  assert.ok(snapshots.restore(g,rival,'b').ok);
  choices.freshChoice(rival,'a').move='Earthquake';
  assert.equal(snapshots.restore(g,rival,'b').ok,false);
  const decision=g.undoFoundation.decisions.at(-1).id;
  assert.ok(!choices.freshChoice(ok(undo(g,decision)).state,'a'));
  assert.match(lock(g).error,/Fresh Blood/);
  const omitted=structuredClone(g);
  slots(omitted).shift();
  assert.match(lock(omitted).error,/Fresh Blood/);
  slots(g)[0].moves=['Ice Beam'];
  g=ok(lock(g));
  assert.equal(undo(g,decision).ok,false);
  assert.deepEqual(g.state.battleTeams[gymId].a.lockedSlots[0].setSnapshot.moves,['Ice Beam']);
  g.state.gym++;
  assert.ok(!choices.freshChoice(g.state,'a'));
});
test('Fresh Blood checks prior Reserve registration across owners and Series without conflating species',()=>{
  const g=setup();
  const previous={locked:true,lockedSlots:[{pokemonRecordId:'a1',name:'Bulbasaur'}],rangerReserve:{reserveId:'a1'}};
  g.state.battleTeams={'Previous:G9':{b:previous}};
  assert.match(send(g).error,/previous Battle/);
  previous.lockedSlots=[{pokemonRecordId:'another',name:'Venusaur'}];
  ok(send(g));
});
