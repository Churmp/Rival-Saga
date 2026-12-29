'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const rewards=require('../class-youngster-reward'),commands=require('../player-team-commands'),undo=require('../undo-commands');
const now='2026-12-14T20:00:00Z';
function fixture(){
  const g=require('./blackbelt-training-fixture').fixture(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Youngster';
  s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};s.currentPhase='shop';
  s.pokemonRecords[0].name='Regirock';s.pokemonRecords[1].naturalTier='Master';
  s.youngsterGymRewards={a:{sourceId:'battle1',gymId:'Kanto:G3',classInstanceId:'young',broughtIds:['bug','ground'],breakoutIds:['bug'],rivalMvps:[{playerId:'b',pokemonId:'rival',name:'Shuckle'}]}};
  return g;
}
function choose(g,fields,user='owner'){
  return commands.execute(g,user,{playerId:'a',sourceId:'battle1',expectedVersion:g.version,requestId:'reward1',...fields},now);
}
function revert(g){
  const d=g.undoFoundation.decisions.at(-1);
  const r=undo.execute(g,'host',{command:'undo',decisionId:d.id,expectedVersion:g.version,requestId:'undo1'},now);
  assert.ok(r.ok,r.error);return r.game;
}
test('Role Model grants legal species moves including unowned TMs; exact recipient, owner, retry, reload and undo',()=>{
  const g=fixture(),v=rewards.view(g,'a'),r=v.rivals[0],p=v.recipients.find(p=>p.id==='ground');
  assert.ok(r.moves.includes('Shell Smash'));assert.ok(!p.moves.includes('Shell Smash'));assert.ok(p.moves.includes('Rock Slide'));
  assert.equal(rewards.view(g,'b'),null);
  const c={command:'role-model',pokemonId:'ground',rivalId:'rival',moves:['Rock Slide','Toxic']};
  assert.equal(choose(g,c,'host').status,403);assert.equal(choose(g,{...c,pokemonId:'bench'}).status,409);
  assert.equal(choose(g,{...c,moves:['Shell Smash','Toxic']}).status,409);
  assert.equal(choose(g,{...c,expectedVersion:0}).status,409);
  const result=choose(g,c);assert.ok(result.ok,result.error);
  const loaded=JSON.parse(JSON.stringify(result.game));assert.equal(choose(loaded,c).duplicate,true);
  assert.deepEqual(loaded.state.pokemonRecords.find(p=>p.id==='ground').effectBuffs.at(-1).moveNames,c.moves);
  assert.equal(rewards.view(loaded,'a').rivals.length,0);assert.ok(rewards.view(revert(loaded),'a').rivals.length);
});
test('Breakout matches the secondary Class type, excludes occupied Classes, awards matching bag items and refunds the Series use on undo',()=>{
  const g=fixture();g.state.players[1].trainerClass='Ruin Maniac';
  const q=rewards.view(g,'a').qualifiers[0];assert.ok(q.classes.includes('Hiker'));assert.ok(!q.classes.includes('Ruin Maniac'));
  assert.deepEqual(q.items.map(i=>i.name).sort(),['Rock Tera Type','Rockium Z']);
  for(const choice of [{className:'Hiker'},...q.items.map(i=>({itemId:i.id}))]){
    const c={command:'breakout-performance',pokemonId:'bug',...choice};
    const result=choose(g,c);assert.ok(result.ok,result.error);const saved=JSON.parse(JSON.stringify(result.game));
    assert.equal(choose(saved,c).duplicate,true);assert.equal(rewards.view(saved,'a').qualifiers.length,0);
    if(choice.className)assert.equal(saved.state.players[0].trainerClass,'Hiker');else assert.equal(saved.state.players[0].inventory.at(-1).catalogId,choice.itemId);
    const restored=revert(saved);assert.equal(restored.state.players[0].trainerClass,'Youngster');assert.deepEqual(restored.state.players[0].inventory,[]);
    assert.equal(rewards.view(restored,'a').qualifiers.length,1);
  }
});
test('promotion into a Class with an acquisition choice resumes for its owner; host correction restores both layers',()=>{
  const g=fixture(),c={command:'breakout-performance',pokemonId:'bug',className:'Ruin Maniac'};
  const promoted=choose(g,c);assert.ok(promoted.ok,promoted.error);
  const h=JSON.parse(JSON.stringify(promoted.game)),session=h.state.classAcquisitions.at(-1);
  const task=session.requiredEffects.find(t=>t.status==='pending');
  const input={command:'choose-tm',playerId:'a',sessionId:session.id,productId:task.options[0].id,requestId:'tm',expectedVersion:h.version};
  const rebrand=require('../rebrand-acquisition');
  assert.equal(rebrand.execute(h,'host',input,now).ok,false);
  assert.equal(revert(h).state.players[0].trainerClass,'Youngster');
  const result=rebrand.execute(h,'owner',input,now);assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.state.players[0].inventory.length,1);
  const restored=rebrand.reverse(saved,saved.rebrandUndo.at(-1).id);
  const decision=restored.undoFoundation.decisions.find(d=>d.kind==='breakout-performance');
  const corrected=undo.execute(restored,'host',{command:'undo',decisionId:decision.id,expectedVersion:restored.version,requestId:'correct'},now);
  assert.ok(corrected.ok,corrected.error);assert.equal(corrected.game.state.players[0].trainerClass,'Youngster');
});
test('Role Model gates advancement, optional Breakout carries its allowance forward; a claimed bag reward stays spent until the next Series',()=>{
  const g=fixture(),s=g.state,c={command:'role-model',pokemonId:'ground',rivalId:'rival',moves:['Rock Slide','Toxic']};
  assert.match(rewards.snapshotConflict(g,{...s,gym:4}),/Role Model/);
  const role=choose(g,c).game;
  assert.equal(rewards.snapshotConflict(role,{...role.state,gym:4}),'');
  function nextGym(game,series,gym){
    const copy=structuredClone(game);copy.state.series=series;copy.state.gym=gym;
    const key=series+':G'+gym;copy.state.phaseState[key]={currentPhase:'shop',flowState:'endGym'};
    Object.assign(copy.state.youngsterGymRewards.a,{gymId:key,sourceId:key});return copy;
  }
  const later=nextGym(role,'Kanto',4);
  const q=rewards.view(later,'a').qualifiers[0];
  const claim=choose(later,{command:'breakout-performance',sourceId:'Kanto:G4',pokemonId:q.id,itemId:q.items[0].id,requestId:'new'});
  assert.ok(claim.ok,claim.error);
  assert.equal(rewards.view(nextGym(claim.game,'Kanto',5),'a').qualifiers.length,0);
  assert.equal(rewards.view(nextGym(claim.game,'Johto',1),'a').qualifiers.length,1);
});
