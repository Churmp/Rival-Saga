'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const perks=require('../perk-commands'), draftCommands=require('../player-draft-commands'), teams=require('../player-team-commands');
const seal=require('../perk-showboat'), choices=require('../perk-battle-choices'), privacy=require('../private-draft-snapshots');
const now='2026-12-13T17:00:00Z',gym='Kanto:G1';
function fixture(){
  return {id:'showboat',version:1,members:[{userId:'host',role:'owner'}],state:{
    series:'Kanto',gym:1,currentPhase:'battle',players:[{id:'a',name:'Alex',siteUserId:'alex',perks:['Showboat'],badgePoints:0},{id:'b',name:'Blair',siteUserId:'blair'}],
    phaseState:{[gym]:{currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}}},interactionEvents:[],log:[],
    pokemonRecords:['one','two'].map(id=>({id,name:'Gible',currentSpecies:'Gible',trainerId:'a',rosterType:'Active',status:'Active'})),
    teambuilder:{activeBuildByPlayerId:{a:'draft'},buildsByPlayerId:{a:[{id:'draft',playerId:'a',series:'Kanto',gym:1,slots:[
      {pokemonRecordId:'one',moves:['Tackle'],nature:'Adamant',ability:'Sand Veil',evs:{atk:8},ivs:{spe:0}},
      {pokemonRecordId:'two',moves:['Sand Attack'],nature:'Jolly',ability:'Sand Veil'}]}]}}}};
}
const fields={Rain:'Drizzle',Sun:'Drought',Sand:'Sand Stream',Snow:'Snow Warning',
  'Electric Terrain':'Electric Surge','Psychic Terrain':'Psychic Surge','Grassy Terrain':'Grassy Surge','Misty Terrain':'Misty Surge'};
const teamRules=require('../server-team-rules');
function fieldOptions(state,index=0){
  const pokemon=state.pokemonRecords[index];
  return teamRules.createValidationContext(state).teambuilderAbilityOptionsForPokemon(pokemon,{pokemonRecord:pokemon});
}
const grant={command:'choose-battle-perk',playerId:'a',perkId:'field-specialist',pokemonIds:['one'],slotIndex:0,requestId:'field',expectedVersion:1};
for(const [access,ability] of Object.entries(fields))test('Field Specialist · '+access+' grants '+ability+' to the exact recipient through Team Lock',()=>{
  const game=fixture();
  game.state.players[0].perks=['Field Specialist'];
  const command={...grant,access};
  const first=perks.execute(game,'alex',command,now);
  assert.ok(first.ok,first.error);
  const saved=JSON.parse(JSON.stringify(first.game));
  assert.equal(perks.execute(saved,'alex',command,now).duplicate,true);
  assert.ok(fieldOptions(saved.state).includes(ability));
  assert.ok(!fieldOptions(saved.state,1).includes(ability));
  assert.equal(choices.choice(privacy.project(saved.state,saved,'blair'),'a',grant.perkId),undefined);
  assert.equal(saved.state.pokemonRecords[0].effectBuffs,undefined);
  const build=structuredClone(seal.draft(saved.state,'a'));
  build.slots[0].ability=ability;
  build.slots.reverse();
  const edit=save(saved,build,'equip');
  assert.ok(edit.ok,edit.error);
  const lock=teams.execute(edit.game,'alex',{command:'submit-team',playerId:'a',gymId:gym,buildId:'draft',expectedVersion:edit.game.version,requestId:'lock'},now);
  assert.ok(lock.ok,lock.error);
  const state=lock.game.state;
  assert.equal(state.battleTeams[gym].a.lockedSlots[1].setSnapshot.ability,ability);
  assert.ok(choices.undoReason(state,saved.undoFoundation.decisions[0]));
  state.gym++;
  assert.ok(!fieldOptions(state).includes(ability));
});
test('Field Specialist rejects forged picks, repeat grants and stale saves, and reverses without disturbing natural access',()=>{
  const game=fixture(),command={...grant,access:'Rain'};
  assert.equal(perks.execute(game,'alex',command,now).ok,false);
  game.state.players[0].perks=['Field Specialist'];
  assert.equal(perks.execute(game,'blair',command,now).status,403);
  for(const patch of [{access:'Drizzle'},{access:'Flood'},{slotIndex:1},{pokemonIds:['one','two']}]){
    assert.equal(perks.execute(game,'alex',{...command,...patch},now).ok,false);
  }
  const saved=perks.execute(game,'alex',command,now).game;
  assert.equal(perks.execute(saved,'alex',{...command,expectedVersion:saved.version,requestId:'again'},now).ok,false);
  const forged=structuredClone(saved.state);
  choices.choice(forged,'a',grant.perkId).access='Sun';
  assert.ok(require('../perk-save-guard').snapshotConflict(saved,forged));
  const decision=saved.undoFoundation.decisions[0];
  const undo=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:decision.id,expectedVersion:saved.version,requestId:'undo'},now);
  assert.ok(undo.ok,undo.error);
  assert.ok(!fieldOptions(undo.game.state).includes('Drizzle'));
  assert.ok(fieldOptions(undo.game.state).includes('Sand Veil'));
  game.state.phaseState[gym].battlePhase.substep='sabotage';
  assert.equal(perks.execute(game,'alex',command,now).ok,false);
});
const activate={command:'choose-battle-perk',playerId:'a',perkId:'showboat',pokemonIds:['one'],slotIndex:0,requestId:'reveal',expectedVersion:1};
const save=(g,build,requestId)=>draftCommands.save(g,'alex',{command:'save-draft',playerId:'a',draft:build,requestId,expectedVersion:g.version},now);
const adapt={...activate,perkId:'adaptable',requestId:'adapt'};
function adaptableGame(load=3){
  const game=fixture();
  game.state.players[0].perks=['Adaptable'];
  game.state.openingFlow={gymKey:gym,stage:'complete',modifierLoad:load};
  return game;
}
test('a Silver Adaptable claim gives the owner one Team Building choice after a qualifying opening',()=>{
  const game=adaptableGame();
  game.state.players[0].perks=[];
  const catalog=require('../team-access-context').perkDefinitions,perk=catalog.find(d=>d.id==='adaptable');
  assert.equal(perk.tier,'C');
  const engine=require('../perk-acquisition').createEngine([perk,...catalog.filter(d=>d!==perk)],()=>0);
  const offer=engine.rewardOffer(game.state,'a','reward',now);
  assert.ok(offer.roll.choices.some(c=>c.perkId===perk.id));
  const claim=engine.transact(offer.state,{command:'claim',playerId:'a',rollId:offer.roll.rollId,perkId:perk.id},now);
  const restored=JSON.parse(JSON.stringify(claim.state));
  assert.ok(choices.options(restored,'a',perk.id));
  assert.equal(choices.options(restored,'b',perk.id),null);
});
test('Adaptable follows one exact Pokémon through a slot swap, reload, Team Lock and Gym expiry',()=>{
  const game=adaptableGame();
  const first=perks.execute(game,'alex',adapt,now);
  assert.ok(first.ok,first.error);
  const saved=JSON.parse(JSON.stringify(first.game)),s=saved.state;
  assert.equal(perks.execute(saved,'alex',adapt,now).duplicate,true);
  assert.equal(perks.execute(saved,'alex',{...adapt,slotIndex:1},now).status,409);
  assert.equal(perks.execute(saved,'alex',{...adapt,slotIndex:1,pokemonIds:['two'],expectedVersion:saved.version,requestId:'again'},now).ok,false);
  assert.equal(choices.choice(privacy.project(s,saved,'blair'),'a','adaptable'),undefined);
  assert.equal(s.log.filter(row=>row.item.includes('Adaptable')).length,1);
  assert.deepEqual(s.pokemonRecords,game.state.pokemonRecords);
  const forged=structuredClone(s);
  choices.choice(forged,'a','adaptable').pokemonIds=['two'];
  assert.ok(require('../perk-save-guard').snapshotConflict(saved,forged));
  const build=structuredClone(seal.draft(s,'a'));
  build.slots.reverse();
  const edit=save(saved,build,'swap');
  assert.ok(edit.ok,edit.error);
  const lock=teams.execute(edit.game,'alex',{command:'submit-team',playerId:'a',gymId:gym,buildId:'draft',expectedVersion:edit.game.version,requestId:'lock'},now);
  assert.ok(lock.ok,lock.error);
  const state=lock.game.state,slots=state.battleTeams[gym].a.lockedSlots;
  assert.equal(slots[1].pokemonRecordId,'one');
  assert.equal(slots[1].setSnapshot.level,slots[0].setSnapshot.level+2);
  assert.ok(choices.undoReason(state,saved.undoFoundation.decisions[0]));
  const level=()=>teamRules.draftNormalizer(teamRules.createValidationContext(state)).teambuilderEffectiveLevelForPokemon(state.pokemonRecords[0],1);
  state.phaseState[gym].currentPhase='shop';
  assert.equal(level(),slots[1].setSnapshot.level);
  state.gym++;
  assert.equal(level(),slots[0].setSnapshot.level);
  assert.equal(choices.choice(state,'a','adaptable'),undefined);
});
test('Adaptable rejects invalid openings, wrong seats, stale draft picks and closed windows, then supports host correction',()=>{
  const game=adaptableGame(4);
  assert.equal(perks.execute(game,'blair',adapt,now).status,403);
  for(const modify of [
    s=>s.openingFlow.modifierLoad=2,s=>s.openingFlow.gymKey='Kanto:G2',s=>s.openingFlow.stage='setup',
    s=>{delete s.openingFlow;s.phaseState[gym].localOpeningModifierLoad=5;},
    s=>s.players[0].perks=[],s=>s.pokemonRecords[0].trainerId='b',s=>seal.draft(s,'a').gym=2,
    s=>s.phaseState[gym].currentPhase='action',s=>s.phaseState[gym].battlePhase.substep='sabotage',
    s=>s.battleTeams={[gym]:{a:{locked:true}}}
  ]){
    const copy=structuredClone(game);modify(copy.state);
    assert.equal(perks.execute(copy,'alex',adapt,now).ok,false,String(modify));
  }
  for(const patch of [{slotIndex:1},{slotIndex:'0'},{pokemonIds:['one','two']},{targetPlayerId:'b'}])
    assert.equal(perks.execute(game,'alex',{...adapt,...patch},now).ok,false);
  const saved=perks.execute(game,'alex',adapt,now).game;
  const undo=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions[0].id,expectedVersion:saved.version,requestId:'undo'},now);
  assert.ok(undo.ok,undo.error);
  assert.equal(choices.choice(undo.game.state,'a','adaptable'),undefined);
  assert.ok(perks.execute(undo.game,'alex',{...adapt,slotIndex:1,pokemonIds:['two'],requestId:'correct',expectedVersion:undo.game.version},now).ok);
});
function lawyerGame(modifierId){
  const game=fixture();
  game.state.players[0].perks=['Rules Lawyer'];
  game.state.modifierInstances=[{id:'law',modifierId,gymKey:gym,status:'active'},
    {id:'income',modifierId:'prize-money',gymKey:gym,status:'active'}];
  return game;
}
const exempt={...activate,perkId:'rules-lawyer',requestId:'exempt',access:'law'};
const restrictions={
  'all-out-offense':{},'technical-battle':{moves:['Blast Burn']},'no-recovery':{moves:['Recover']},
  'priority-ban':{moves:['Protect']},'protect-embargo':{moves:['Protect']},'no-setup':{moves:['Belly Drum']},
  'item-clause':{item:'Leftovers'},'ability-clause':{ability:'Static'},'choice-embargo':{item:'Choice Band'},
  'no-held-items':{item:'Leftovers'},'type-lock':{}
};
for(const [id,set] of Object.entries(restrictions))test('Rules Lawyer · '+id+' applies to every other Pokémon',()=>{
  const game=lawyerGame(id),validation=require('../team-build-validation');
  if(id==='type-lock')game.state.modifierInstances[0].parameters={types:['Fire','Water','Psychic','Bug','Poison','Fighting','Rock','Steel','Grass']};
  const check=state=>validation.partyModifierIssues(validation.activePartyClauses(state),
    ['one','two','third'].map((pokemonRecordId,index)=>({slot:{...set,pokemonRecordId},index,name:'Gible'})),
    name=>({category:name==='Blast Burn'?'Special':'Status',power:150,priority:name==='Protect'?4:0}),{state,playerId:'a',speciesTypes:()=>['Dragon']});
  const clause=['item-clause','ability-clause'].includes(id);
  assert.deepEqual(check(game.state).map(i=>i.slot),clause?[1,2]:[0,1,2]);
  const picked=perks.execute(game,'alex',exempt,now);
  assert.ok(picked.ok,picked.error);
  const state=picked.game.state;
  assert.deepEqual(check(state).map(i=>i.slot),clause?[2]:[1,2]);
  assert.ok(!validation.activePartyClauses(state,'a','one').has(id));
  assert.ok(validation.activePartyClauses(state,'b','one').has(id));
  state.modifierInstances[0].id='replacement';
  assert.deepEqual(check(state),check(game.state));
});
const lockLawyer=g=>teams.execute(g,'alex',{command:'submit-team',playerId:'a',gymId:gym,buildId:'draft',expectedVersion:g.version,requestId:'lock'},now);
test('a Silver Rules Lawyer claim cannot waive a collective minimum, even with a separate individual exemption',()=>{
  const game=lawyerGame('tier-diversity');
  const s=game.state;
  s.players[0].perks=[];
  s.players[0].badgePoints=8;
  const catalog=require('../team-access-context').perkDefinitions,perk=catalog.find(d=>d.id==='rules-lawyer');
  assert.equal(perk.tier,'C');
  const engine=require('../perk-acquisition').createEngine([perk,...catalog.filter(d=>d!==perk)],()=>0);
  const offer=engine.rewardOffer(s,'a','reward',now);
  assert.ok(offer.roll.choices.some(c=>c.perkId===perk.id));
  game.state=JSON.parse(JSON.stringify(engine.transact(offer.state,{command:'claim',playerId:'a',rollId:offer.roll.rollId,perkId:perk.id},now).state));
  assert.equal(choices.options(game.state,'a',perk.id),null);
  for(const modifierId of ['tier-diversity','tier-showcase','type-diversity','type-rivalry','old-reliables','roster-audit',
    'monotype-cup','half-monotype','long-match','short-match','late-registration','power-recession','torment','level-equalizer']){
    const copy=structuredClone(game);
    copy.state.modifierInstances[0].modifierId=modifierId;
    assert.equal(choices.options(copy.state,'a',perk.id),null,modifierId);
    assert.equal(perks.execute(copy,'alex',exempt,now).ok,false,modifierId);
    assert.equal(choices.choice(copy.state,'a',perk.id),undefined);
  }
  game.state.modifierInstances.push({id:'individual',modifierId:'ability-clause',gymKey:gym,status:'active'});
  assert.deepEqual(choices.options(game.state,'a',perk.id).modifiers.map(m=>m.id),['individual']);
  assert.equal(perks.execute(game,'alex',exempt,now).ok,false);
  const picked=perks.execute(game,'alex',{...exempt,access:'individual'},now);
  assert.ok(picked.ok,picked.error);
  const saved=JSON.parse(JSON.stringify(picked.game)),state=saved.state;
  const add=(name,ability,move,badges)=>{
    state.pokemonRecords.push({id:name,name,currentSpecies:name,trainerId:'a',rosterType:'Active',status:'Active'});
    seal.draft(state,'a').slots.push({pokemonRecordId:name,ability,moves:[move],assignedBadgePoints:badges});
  };
  add('Pikachu','Static','Thunder Shock',2);
  const invalid=lockLawyer(saved);
  assert.match(invalid.error,/Tier Diversity.*Party has 2/);
  assert.equal(state.battleTeams?.[gym]?.a?.locked,undefined);
  add('Gengar','Cursed Body','Lick',6);
  const valid=lockLawyer(saved);
  assert.ok(valid.ok,valid.error);
});
for(const kind of ['move','ability'])test('Rules Lawyer lifts only the selected '+kind+' Embargo, retaining independent access checks',()=>{
  const game=lawyerGame(kind+'-embargo'),s=game.state;
  const ability=kind==='ability';
  s.modifierInstances.push({id:'other',modifierId:ability?'move-embargo':'ability-embargo',gymKey:gym,status:'active'});
  for(const p of s.pokemonRecords)p.effectBuffs=[
    {type:'moveGrant',mode:'specific-moves',moveNames:['Thunderbolt'],sourceName:'Beast Ball',duration:'permanent',pokemonRecordId:p.id},
    {type:'abilityGrant',abilityName:'Drizzle',sourceName:'Dream Ball',duration:'permanent',pokemonRecordId:p.id}];
  const selection=ability?{ability:'Drizzle'}:{moves:['Thunderbolt']};
  Object.assign(seal.draft(s,'a').slots[0],selection);
  assert.match(lockLawyer(game).error,/Embargo/);
  const result=perks.execute(game,'alex',exempt,now);
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game)),state=saved.state;
  const locked=lockLawyer(saved);
  assert.ok(locked.ok,locked.error);
  const set=locked.game.state.battleTeams[gym].a.lockedSlots[0].setSnapshot;
  assert.equal(ability?set.ability:set.moves[0],ability?'Drizzle':'Thunderbolt');
  assert.deepEqual(state.pokemonRecords,s.pokemonRecords);
  const slots=seal.draft(state,'a').slots;
  Object.assign(slots[1],selection);
  assert.match(lockLawyer(saved).error,/Embargo/);
  slots[1]=structuredClone(seal.draft(s,'a').slots[1]);
  Object.assign(slots[0],ability?{moves:['Thunderbolt']}:{ability:'Drizzle'});
  assert.match(lockLawyer(saved).error,ability?/Move Embargo/:/Ability Embargo/);
});
test('Rules Lawyer exempts Bluntmons Exhibition without disabling an independent Victory Road format',()=>{
  const game=lawyerGame('bluntmons-exhibition');
  const state=game.state;
  Object.assign(state.pokemonRecords[0],{name:'Pichu',currentSpecies:'Pichu'});
  Object.assign(seal.draft(state,'a').slots[0],{moves:['Thunder Shock'],ability:'Static'});
  assert.match(lockLawyer(game).error,/Thunder Shock/);
  const picked=perks.execute(game,'alex',exempt,now);
  assert.ok(picked.ok,picked.error);
  const partial=lockLawyer(picked.game);
  assert.match(partial.error,/Sand Attack/);
  assert.doesNotMatch(partial.error,/Thunder Shock/);
  seal.draft(picked.game.state,'a').slots[1].moves=['Tackle'];
  const locked=lockLawyer(picked.game);
  assert.ok(locked.ok,locked.error);
  picked.game.state.lingeringStatuses=[{type:'victory-road-format',sourceType:'format-replacement',format:'bluntmons',targetPlayerId:'a',status:'active',payload:{coveredSeries:'Kanto',coveredGym:1}}];
  assert.match(lockLawyer(picked.game).error,/Thunder Shock/);
});
test('Rules Lawyer ignores the exact Restricted List application at Team Lock, preserving the status, other restrictions and undo',()=>{
  const game=lawyerGame('restricted-list'),s=game.state,effects=require('../token-control-effects');
  const restrict=(state,sourceEffectId,targetPokemonId)=>effects.createInstanceRestriction(state,{
    sourceType:'gym-modifier',sourceEffectId,id:sourceEffectId+':'+targetPokemonId,actorPlayerId:'b',targetPlayerId:'a',
    selectedRosterInstanceIds:[targetPokemonId],targetPokemonId,targetPokemonName:'Gible',applicationScope:'rosterInstance',
    duration:'Current Gym',durationGyms:1,payload:{restrictedList:true}},teamRules.ruleOptions(state));
  restrict(s,'law','one');
  assert.match(lockLawyer(game).error,/restricted/);
  const picked=perks.execute(game,'alex',exempt,now);
  assert.ok(picked.ok,picked.error);
  const saved=JSON.parse(JSON.stringify(picked.game));
  const locked=lockLawyer(saved);
  assert.ok(locked.ok,locked.error);
  assert.deepEqual(locked.game.state.lingeringStatuses,s.lingeringStatuses);
  for(const [source,id] of [['law','two'],['other','one']]){
    const copy=structuredClone(saved);restrict(copy.state,source,id);
    assert.match(lockLawyer(copy).error,/restricted/);
  }
  const undo=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions[0].id,expectedVersion:saved.version,requestId:'undo'},now);
  assert.ok(undo.ok,undo.error);
  assert.match(lockLawyer(undo.game).error,/restricted/);
});
test('Rules Lawyer preserves a weather license assignment and its one-holder limit under Ability Embargo',()=>{
  const game=lawyerGame('ability-embargo');
  game.state.modifierInstances.push({id:'rain',modifierId:'weather-license',gymKey:gym,status:'active',parameters:{weather:'Rain'}});
  seal.draft(game.state,'a').slots[0].ability='Drizzle';
  const pick=perks.execute(game,'alex',exempt,now);
  assert.ok(pick.ok,pick.error);
  const locked=lockLawyer(pick.game);
  assert.ok(locked.ok,locked.error);
  assert.equal(locked.game.state.battleTeams[gym].a.weatherLicensePokemonId,'one');
  seal.draft(pick.game.state,'a').slots[1].ability='Drizzle';
  assert.match(lockLawyer(pick.game).error,/Ability Embargo/);
});
test('Rules Lawyer keeps overlapping Move prohibitions and the ordinary Item permission check',()=>{
  const game=lawyerGame('priority-ban'),validation=require('../team-build-validation');
  game.state.modifierInstances.push({id:'shield',modifierId:'protect-embargo',gymKey:gym,status:'active'});
  const state=perks.execute(game,'alex',exempt,now).game.state;
  const local=validation.activePartyClauses(state,'a','one');
  assert.equal(validation.moveRestriction(local,{priority:4},'Protect'),'Protect Embargo');
  const items=lawyerGame('no-held-items');
  items.state.modifierInstances.push({id:'open',modifierId:'open-equipment',gymKey:gym,status:'active'});
  const equipped=perks.execute(items,'alex',exempt,now).game.state;
  const context=teamRules.createValidationContext(equipped),player=equipped.players[0],build=seal.draft(equipped,'a');
  const granted=slot=>context.legalHeldItemOptionsForPlayer(player,slot).find(i=>i.source==='open-equipment');
  const item=granted(build.slots[0]);
  assert.ok(item);assert.equal(granted(build.slots[1]),undefined);
  Object.assign(build.slots[0],{item:item.name,itemInventoryItemId:item.id});
  assert.ok(teamRules.validateTeam(equipped,'a',build).valid);
  const imported=structuredClone(build);
  delete imported.slots[0].itemInventoryItemId;
  const locked=teamRules.buildLockedTeam(equipped,'a',imported,now);
  assert.ok(locked.ok,locked.error);
  assert.equal(locked.team.lockedSlots[0].setSnapshot.itemInventoryItemId,item.id);
  equipped.modifierInstances.pop();
  assert.ok(!teamRules.validateTeam(equipped,'a',build).valid);
});
test('Rules Lawyer only lifts Natural League for its recipient and preserves Badge requirements',()=>{
  const game=lawyerGame('natural-league'),s=game.state;
  s.players[0].badgePoints=4;
  for(const p of s.pokemonRecords)Object.assign(p,{name:'Pikachu',currentSpecies:'Pikachu'});
  for(const slot of seal.draft(s,'a').slots)Object.assign(slot,{moves:['Thunder Shock'],ability:'Static',assignedBadgePoints:2});
  const picked=perks.execute(game,'alex',exempt,now);
  assert.ok(picked.ok,picked.error);
  const state=picked.game.state,build=seal.draft(state,'a');
  const issues=()=>teamRules.validateTeam(state,'a',build).issues.filter(i=>i.severity==='error');
  const violations=issues().filter(i=>i.message.includes('Natural League'));
  assert.ok(violations.length && violations.every(i=>i.slot===1),JSON.stringify(issues()));
  build.slots.pop();
  assert.deepEqual(issues(),[]);
  build.slots[0].assignedBadgePoints=0;
  assert.ok(issues().some(i=>i.message.includes('Badge')));
});
test('Rules Lawyer leaves independent Victory Road Type Clause enforcement in place',()=>{
  const game=lawyerGame('type-clause');
  const errors=s=>teamRules.validateTeam(s,'a',seal.draft(s,'a')).issues.filter(i=>i.message.includes('Type Clause'));
  assert.ok(errors(game.state).length);
  const picked=perks.execute(game,'alex',exempt,now);
  assert.ok(picked.ok,picked.error);
  const s=picked.game.state;
  assert.deepEqual(errors(s),[]);
  s.lingeringStatuses=[{type:'victory-road-format',sourceType:'format-replacement',format:'type-clause',targetPlayerId:'a',status:'active',payload:{coveredSeries:'Kanto',coveredGym:1}}];
  assert.ok(errors(s).length);
});
for(const id of ['fresh-faces','restricted-division'])test('Rules Lawyer excludes exactly one member from '+id,()=>{
  const game=lawyerGame(id),validation=require('../team-build-validation');
  const slots=['one','two','three','four'].map((pokemonRecordId,index)=>({index,name:'Pikachu',slot:{pokemonRecordId},pokemon:{id:pokemonRecordId}}));
  game.state.modifierInstances[0].parameters={previousGymKey:'prior'};
  game.state.battleTeams={prior:{a:{locked:true,lockedSlots:slots.map(x=>x.slot)}}};
  const check=(state,n)=>validation.partyModifierIssues(validation.activePartyClauses(state),slots.slice(0,n),null,
    {state,playerId:'a',battleTierForSpecies:()=>1,naturalTierForPlayer:()=>0,tierIndex:n=>n});
  assert.equal(check(game.state,3).length,1);
  const picked=perks.execute(game,'alex',exempt,now);
  assert.ok(picked.ok,picked.error);
  assert.deepEqual(check(picked.game.state,3),[]);
  assert.equal(check(picked.game.state,4).length,1);
});
test('Rules Lawyer keeps independent restrictions, binds to the saved instance and checks Team Lock after reload',()=>{
  const game=lawyerGame('ability-clause');
  const lock=g=>teams.execute(g,'alex',{command:'submit-team',playerId:'a',gymId:gym,buildId:'draft',expectedVersion:g.version,requestId:'lock'},now);
  assert.match(lock(game).error,/Ability Clause/);
  assert.equal(perks.execute(game,'blair',exempt,now).status,403);
  for(const access of ['income','missing','ability-clause',null])assert.equal(perks.execute(game,'alex',{...exempt,access},now).ok,false);
  for(const patch of [{suppressed:true},{status:'expired'},{gymKey:'Kanto:G2'}]){
    const stale=structuredClone(game);Object.assign(stale.state.modifierInstances[0],patch);
    assert.equal(perks.execute(stale,'alex',exempt,now).ok,false);
  }
  const first=perks.execute(game,'alex',exempt,now);
  assert.ok(first.ok,first.error);
  const saved=JSON.parse(JSON.stringify(first.game));
  assert.equal(perks.execute(saved,'alex',exempt,now).duplicate,true);
  assert.equal(perks.execute(saved,'alex',{...exempt,access:'other'},now).status,409);
  assert.equal(perks.execute(saved,'alex',{...exempt,expectedVersion:saved.version,requestId:'again'},now).ok,false);
  assert.equal(choices.choice(privacy.project(saved.state,saved,'blair'),'a','rules-lawyer'),undefined);
  const other=structuredClone(saved);
  other.state.modifierInstances.push({id:'another',modifierId:'all-out-offense',gymKey:gym,status:'active'});
  assert.match(lock(other).error,/All-Out Offense/);
  const decision=saved.undoFoundation.decisions[0];
  const undone=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:decision.id,expectedVersion:saved.version,requestId:'undo'},now);
  assert.ok(undone.ok,undone.error);assert.match(lock(undone.game).error,/Ability Clause/);
  const locked=lock(saved);assert.ok(locked.ok,locked.error);
  assert.ok(choices.undoReason(locked.game.state,decision));
  saved.state.gym++;
  assert.equal(choices.ignoredModifier(saved.state,'a','one'),'');
});
test('host-generated teams preserve a disclosed Field Specialist set and its temporary Levels',()=>{
  const game=fixture();
  game.state.players[0].perks.push('Field Specialist');
  const field=perks.execute(game,'alex',{...grant,access:'Sun'},now);
  assert.ok(field.ok,field.error);
  const build=structuredClone(seal.draft(field.game.state,'a'));
  build.slots[0].ability='Drought';
  build.slots[1].moves=[];
  const edited=save(field.game,build,'equip');
  const shown=perks.execute(edited.game,'alex',{...activate,expectedVersion:edited.game.version},now);
  assert.ok(shown.ok,shown.error);
  const view=privacy.project(shown.game.state,shown.game,'blair');
  assert.equal(seal.current(view,'a').revealed.ability,'Drought');
  assert.equal(choices.choice(view,'a','field-specialist'),undefined);
  const ready=teams.execute(shown.game,'host',{command:'build-missing',gymId:gym,requestId:'build',expectedVersion:shown.game.version},now);
  assert.ok(ready.ok,ready.error);
  const generated=seal.draft(ready.game.state,'a');
  assert.notEqual(generated.id,build.id);
  const target=generated.slots.find(slot=>slot.pokemonRecordId==='one');
  assert.deepEqual(seal.sheet(target),seal.current(view,'a').revealed);
  const lock=teams.execute(ready.game,'alex',{command:'submit-team',playerId:'a',gymId:gym,buildId:generated.id,requestId:'lock',expectedVersion:ready.game.version},now);
  assert.ok(lock.ok,lock.error);
  const slots=lock.game.state.battleTeams[gym].a.lockedSlots;
  const exact=slots.find(slot=>slot.pokemonRecordId==='one').setSnapshot;
  assert.equal(exact.ability,'Drought');
  assert.equal(exact.level,slots.find(slot=>slot.pokemonRecordId==='two').setSnapshot.level+2);
});
test('a Gold Field Specialist claim supplies the next Team Building choice and renews in a later Gym',()=>{
  const game=fixture();
  const catalog=require('../team-access-context').perkDefinitions;
  const field=catalog.find(d=>d.id==='field-specialist');
  assert.equal(field.tier,'B');
  const rolls=[0.75,0]; // Gold tier, first eligible Perk.
  const engine=require('../perk-acquisition').createEngine([field,...catalog.filter(d=>d!==field)],()=>rolls.shift()??0);
  const offer=engine.rewardOffer(game.state,'a','reward',now);
  assert.ok(offer.roll.choices.some(c=>c.perkId===field.id));
  const result=engine.transact(offer.state,{command:'claim',playerId:'a',rollId:offer.roll.rollId,perkId:field.id},now);
  game.state=JSON.parse(JSON.stringify(result.state));
  const picked=perks.execute(game,'alex',{...grant,access:'Sand'},now);
  assert.ok(picked.ok,picked.error);
  const next=picked.game;
  next.state.gym=2;
  next.state.phaseState['Kanto:G2']=structuredClone(next.state.phaseState[gym]);
  seal.draft(next.state,'a').gym=2;
  assert.ok(!fieldOptions(next.state).includes('Sand Stream'));
  const second=perks.execute(next,'alex',{...grant,access:'Snow',expectedVersion:next.version,requestId:'next'},now);
  assert.ok(second.ok,second.error);
  assert.ok(fieldOptions(second.game.state).includes('Snow Warning'));
});
test('Field Specialist still uses the Gym’s Ability restrictions',()=>{
  const game=fixture();game.state.players[0].perks=['Field Specialist'];
  const picked=perks.execute(game,'alex',{...grant,access:'Rain'},now).game;
  picked.state.modifierInstances=[{modifierId:'ability-embargo',gymKey:gym,status:'active'}];
  assert.ok(!fieldOptions(picked.state).includes('Drizzle'));
  assert.ok(fieldOptions(picked.state).includes('Sand Veil'));
  picked.state.modifierInstances[0].suppressed=true;
  assert.ok(fieldOptions(picked.state).includes('Drizzle'));
});
function loadoutGame(flex=false,paired=false){
  const game=fixture(),s=game.state,build=seal.draft(s,'a');
  if(flex){
    s.players[0].perks.push('Flex Slot');
    build.slots[4]=build.slots[0];build.slots[0]={};build.slots[2]={};build.slots[3]={};
    build.flexSlot={pokemonRecordId:'one',alternateBuildId:'second'};
  }
  if(!flex || paired){
    s.actionServiceSessions=[{id:'ranger',actionVisitId:'visit',playerId:'a',locationId:'ranger-base',series:'Kanto',gym:1,status:'completed',adaptiveLoadout:{}}];
    s.actionPhaseState={selections:{'Kanto-G1':{playerVisits:{a:[{id:'visit',locationId:'ranger-base'}]}}}};
    build.adaptiveLoadout={pokemonRecordId:paired?'two':'one',alternateBuildId:'second'};
  }
  s.teambuilder.buildsByPlayerId.a.push({id:'second',playerId:'a',series:'Kanto',gym:1,slots:[
    {pokemonRecordId:'one',moves:['Sand Attack'],nature:'Careful',ability:'Sand Veil',evs:{def:8},ivs:{atk:0}},
    {pokemonRecordId:'two',moves:['Tackle'],nature:'Timid',ability:'Sand Veil'}]});
  return game;
}
const lockTeam=g=>teams.execute(g,'alex',{command:'submit-team',playerId:'a',gymId:gym,buildId:'draft',expectedVersion:g.version,requestId:'lock'},now);
for(const flex of [false,true])test('Showboat keeps two '+(flex?'Flex Slot':'Adaptive Loadout')+' sets public, immutable and selectable per battle',()=>{
  const original=loadoutGame(flex),command={...activate,slotIndex:flex?4:0};
  const result=perks.execute(original,'alex',command,now);assert.ok(result.ok,result.error);
  const g=JSON.parse(JSON.stringify(result.game)),row=seal.current(g.state,'a');
  assert.equal(perks.execute(g,'alex',command,now).duplicate,true);
  assert.match(g.state.log[0].item,/Set 1.*Adamant.*Set 2.*Careful/);
  const publicState=privacy.project(g.state,g,'blair'),view=seal.current(publicState,'a');
  assert.deepEqual(seal.revealedSets(view),seal.revealedSets(row));
  assert.doesNotMatch(JSON.stringify(publicState),/Jolly|Timid|alternateBuildId|alternateConfigured/);
  assert.ok(privacy.restore(g,publicState,'blair').ok);
  view.alternateRevealed.ivs.atk=31;assert.equal(privacy.restore(g,publicState,'blair').ok,false);
  const [primary,other]=g.state.teambuilder.buildsByPlayerId.a;
  for(const [field,value] of Object.entries({item:'Iron Ball',moves:['Tackle'],ability:'Rough Skin',nature:'Jolly',teraType:'Fire',evs:{atk:4},ivs:{atk:31}})){
    const forged=structuredClone(g.state),alt=forged.teambuilder.buildsByPlayerId.a[1];
    alt.slots[0][field]=value;
    assert.match(save(g,alt,'edit-'+field).error,/Showboat/);
    assert.match(require('../perk-save-guard').snapshotConflict(g,forged),/Showboat/);
  }
  assert.match(save(g,{...primary,[row.source]:undefined},'unlink').error,/Showboat/);
  assert.match(save(g,{...other,slots:[]},'remove').error,/Showboat/);
  const otherActive=save(g,other,'switch');assert.ok(otherActive.ok,otherActive.error);
  const edit=structuredClone(primary);edit.slots[1].nature='Bold';
  const back=save(otherActive.game,edit,'teammate');assert.ok(back.ok,back.error);
  const undo=require('../undo-commands').execute(back.game,'host',{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:back.game.version},now);
  assert.ok(undo.ok,undo.error);assert.equal(seal.current(undo.game.state,'a'),undefined);
  assert.ok(save(undo.game,{...other,slots:[]},'after-undo').ok);
  const locked=lockTeam(back.game);assert.ok(locked.ok,locked.error);
  let game=locked.game;
  const team=game.state.battleTeams[gym].a,member=team.lockedSlots.find(slot=>slot.pokemonRecordId==='one');
  if(flex)assert.equal(team.lockedSlots[4].pokemonRecordId,'one');
  assert.deepEqual(member.adaptiveSets.map(set=>set.nature),['Adamant','Careful']);
  assert.ok(member.adaptiveSets.every(set=>set.level===team.lockedSlots.find(slot=>slot.pokemonRecordId==='two').setSnapshot.level+2));
  game.state.phaseState[gym].battlePhase.substep='teamPreview';
  game.state.battleSchedules={[gym]:{generatedBattles:[1,2].map(i=>({id:'battle'+i,player1Id:'a',player2Id:'b',status:'Not Started'}))}};
  for(const i of [1,2]){
    const cmd={command:'choose-adaptive-set',playerId:'a',gymId:gym,battleId:'battle'+i,setIndex:i%2,expectedVersion:game.version,requestId:'choice'+i};
    const chosen=teams.execute(game,'alex',cmd,now);assert.ok(chosen.ok,chosen.error);
    game=JSON.parse(JSON.stringify(chosen.game));assert.ok(teams.execute(game,'alex',cmd,now).duplicate);
    assert.equal(game.state.battleTeams[gym].a.adaptiveSelections[cmd.battleId].setIndex,i%2);
    const visible=require('../private-team-snapshots').publicTeam(game.state.battleTeams[gym].a,game,gym,'a');
    assert.equal(visible.adaptiveSelections,undefined);
    game.state.battleSchedules[gym].generatedBattles[i-1].battleRecordId='record'+i;
  }
});
test('Showboat keeps its original disclosure and bonus when a Curse forces both sets to change',()=>{
  const revealed=perks.execute(loadoutGame(),'alex',activate,now).game;
  require('../token-control-effects').resolveStandardCurse(revealed.state,{tokenId:'iron-ball-curse',targetPokemonId:'one',
    sourceEffectId:'forced-item',actorPlayerId:'b'},{series:'Kanto',gym:1,phase:'battle',makeId:()=>'iron'});
  const result=lockTeam(revealed);assert.ok(result.ok,result.error);
  const state=result.game.state,slots=state.battleTeams[gym].a.lockedSlots;
  assert.deepEqual(seal.revealedSets(seal.current(state,'a')).map(s=>s.item),['','']);
  assert.ok(slots[0].adaptiveSets.every(s=>s.item==='Iron Ball' && s.level===slots[1].setSnapshot.level+2));
  assert.match(choices.undoReason(state,revealed.undoFoundation.decisions.at(-1)),/Reverse/);
});
test('Showboat rejects invalid, incomplete or unearned second sets before spending its use',()=>{
  for(const mutate of [s=>s.actionServiceSessions=[],s=>s.teambuilder.buildsByPlayerId.a[1].gym=2,
    (s,b)=>b.slots[0].moves=[],(s,b)=>b.slots[0].moves=['Fake Move'],(s,b)=>b.slots[0].assignedBadgePoints=1,
    (s,b)=>b.slots[0].selectedBattleSpecies='Garchomp',(s,b)=>b.slots[0].pokemonRecordId='two']){
    const game=loadoutGame();mutate(game.state,game.state.teambuilder.buildsByPlayerId.a[1]);
    const before=structuredClone(game);
    assert.equal(perks.execute(game,'alex',activate,now).ok,false);assert.deepEqual(game,before);
  }
  const game=fixture(),result=perks.execute(game,'alex',activate,now);
  const build=structuredClone(seal.draft(result.game.state,'a'));
  build.adaptiveLoadout={pokemonRecordId:'one',alternateBuildId:'other'};
  assert.match(save(result.game,build,'after-reveal').error,/Showboat/);
});
function equipmentGame(adaptive=true){
  const game=loadoutGame(),s=game.state,build=seal.draft(s,'a');
  const p=s.players[0];
  p.perks.push('Equipment Manager');
  p.inventory=[{id:'private-left',name:'Leftovers',type:'ITEM',quantity:1},{id:'private-scarf',name:'Choice Scarf',type:'ITEM',quantity:1}];
  build.slots[3]={...build.slots[0],item:'Leftovers',itemInventoryItemId:'private-left'};
  build.slots[0]={};build.slots[2]={};
  build.equipmentManager={pokemonRecordId:'one',item:'Choice Scarf',itemInventoryItemId:'private-scarf'};
  if(!adaptive)delete build.adaptiveLoadout;
  return game;
}
test('Equipment Manager and Adaptive Loadout allow all four independent set and Item choices, with private retry and public Showboat',()=>{
  const game=equipmentGame(),cmd={...activate,slotIndex:3};
  const first=perks.execute(game,'alex',cmd,now);assert.ok(first.ok,first.error);
  const saved=JSON.parse(JSON.stringify(first.game)),view=seal.current(privacy.project(saved.state,saved,'blair'),'a');
  assert.deepEqual(view.revealedItems,['Leftovers','Choice Scarf']);
  assert.doesNotMatch(JSON.stringify(view),/private-|alternateBuildId/);
  assert.match(saved.state.log[0].item,/Leftovers.*Choice Scarf/);
  assert.match(save(saved,{...seal.draft(saved.state,'a'),equipmentManager:undefined},'drop').error,/Showboat/);
  const lock=lockTeam(saved);assert.ok(lock.ok,lock.error);
  let g=lock.game;
  const member=g.state.battleTeams[gym].a.lockedSlots[3];
  const report=require('../private-gameplay-delivery').inspectedSets(member);
  assert.equal(report.sets.length,2);
  for(const set of report.sets)assert.deepEqual(set.items,view.revealedItems);
  assert.doesNotMatch(JSON.stringify(report),/private-/);
  g.state.phaseState[gym].battlePhase.substep='teamPreview';
  const pairs=[[1,0],[0,1],[0,0],[1,1]];
  g.state.battleSchedules={[gym]:{generatedBattles:pairs.map((_,i)=>({id:'r'+i,player1Id:'a',player2Id:'b',status:'Not Started'}))}};
  for(const [i,[setIndex,itemIndex]] of pairs.entries()){
    const request={command:'choose-adaptive-set',playerId:'a',gymId:gym,battleId:'r'+i,setIndex,itemIndex,expectedVersion:g.version,requestId:'e'+i};
    assert.equal(teams.execute(g,'blair',request,now).status,403);
    assert.equal(teams.execute(g,'alex',{...request,itemIndex:undefined},now).ok,false);
    const result=teams.execute(g,'alex',request,now);assert.ok(result.ok,result.error);
    g=JSON.parse(JSON.stringify(result.game));assert.ok(teams.execute(g,'alex',request,now).duplicate);
    assert.equal(teams.execute(g,'alex',{...request,itemIndex:1-itemIndex},now).status,409);
    const choice=g.state.battleTeams[gym].a.adaptiveSelections[request.battleId];
    const selected=require('../team-loadouts').selectedSet(member,choice);
    assert.equal(selected.nature,['Adamant','Careful'][setIndex]);
    assert.equal(selected.item,view.revealedItems[itemIndex]);
    assert.equal(selected.itemInventoryItemId,['private-left','private-scarf'][itemIndex]);
    const visible=require('../private-team-snapshots').publicTeam(g.state.battleTeams[gym].a,g,gym,'a');
    assert.doesNotMatch(JSON.stringify(visible),/itemIndex|private-|setIndex|Choice Scarf/);
    g.state.battleSchedules[gym].generatedBattles[i].battleRecordId='done'+i;
  }
});
test('Equipment Manager alone uses Slot 4 and rejects forged, unavailable or illegal second Items before lock',()=>{
  assert.equal(require('../team-access-context').perkDefinitions.find(p=>p.id==='equipment-manager').tier,'C');
  for(const mutate of [s=>s.players[0].perks=[],s=>s.players[0].inventory.pop(),(s,b)=>b.equipmentManager.itemInventoryItemId='bad',
    (s,b)=>b.slots.reverse(),(s,b)=>b.equipmentManager.pokemonRecordId='two',
    s=>s.modifierInstances=[{modifierId:'choice-embargo',gymKey:gym,status:'active'}]]){
    const game=equipmentGame();mutate(game.state,seal.draft(game.state,'a'));
    const before=structuredClone(game);assert.equal(lockTeam(game).ok,false);
    assert.equal(perks.execute(game,'alex',{...activate,slotIndex:3},now).ok,false,String(mutate));assert.deepEqual(game,before);
  }
  const lock=lockTeam(equipmentGame(false));assert.ok(lock.ok,lock.error);
  const g=lock.game;
  g.state.phaseState[gym].battlePhase.substep='teamPreview';
  g.state.battleSchedules={[gym]:{generatedBattles:[{id:'r',player1Id:'a',player2Id:'b',status:'Not Started'}]}};
  const cmd={command:'choose-adaptive-set',playerId:'a',gymId:gym,battleId:'r',itemIndex:1,expectedVersion:g.version,requestId:'pick'};
  assert.equal(teams.execute(g,'alex',{...cmd,setIndex:1},now).ok,false);
  const result=teams.execute(g,'alex',cmd,now);assert.ok(result.ok,result.error);
  const team=result.game.state.battleTeams[gym].a;
  assert.equal(require('../team-loadouts').selectedSet(team.lockedSlots[3],team.adaptiveSelections.r).item,'Choice Scarf');
});
test('Equipment Manager rejects an Item Clause conflict unique to the combination with the Flex Slot alternate',()=>{
  const game=equipmentGame(),s=game.state,b=seal.draft(s,'a');
  s.players[0].perks.push('Flex Slot');
  s.modifierInstances=[{modifierId:'item-clause',gymKey:gym,status:'active'}];
  b.slots[4]=b.slots[1];b.slots[1]={};
  b.flexSlot={pokemonRecordId:'two',alternateBuildId:'second'};
  Object.assign(s.teambuilder.buildsByPlayerId.a[1].slots[1],{item:'Choice Scarf',itemInventoryItemId:'private-scarf'});
  const variants=require('../team-loadouts').variants(s,'a',b);
  assert.equal(variants.length,7);
  const before=structuredClone(game),bad=lockTeam(game);
  assert.equal(bad.ok,false);assert.match(bad.error,/Item Clause/);assert.deepEqual(game,before);
  delete b.flexSlot;
  const ok=lockTeam(game);assert.ok(ok.ok,ok.error);
});
test('Flex Slot uses exact Slot 5 and can pair with an independent Ranger selection',()=>{
  assert.equal(require('../team-access-context').perkDefinitions.find(p=>p.id==='flex-slot').tier,'B');
  for(const mutate of [s=>s.players[0].perks=[],(s,b)=>b.slots.reverse(),(s,b)=>b.flexSlot.pokemonRecordId='two']){
    const bad=loadoutGame(true);mutate(bad.state,seal.draft(bad.state,'a'));assert.equal(lockTeam(bad).ok,false);
  }
  const result=lockTeam(loadoutGame(true,true));assert.ok(result.ok,result.error);
  const g=result.game;
  g.state.phaseState[gym].battlePhase.substep='teamPreview';
  g.state.battleSchedules={[gym]:{generatedBattles:[{id:'pair',player1Id:'a',player2Id:'b',status:'Not Started'}]}};
  const cmd={command:'choose-adaptive-set',playerId:'a',gymId:gym,battleId:'pair',setIndex:0,expectedVersion:g.version,requestId:'paired'};
  assert.equal(teams.execute(g,'alex',cmd,now).ok,false);
  const chosen=teams.execute(g,'alex',{...cmd,flexSetIndex:1},now);assert.ok(chosen.ok,chosen.error);
  assert.deepEqual(chosen.game.state.battleTeams[gym].a.adaptiveSelections.pair,{setIndex:0,flexSetIndex:1,chosenAt:now});
  assert.equal(teams.execute(chosen.game,'alex',{...cmd,flexSetIndex:0},now).status,409);
});
test('Showboat authorizes the disclosure once, protects the selected set and leaves its teammate private and editable',()=>{
  const original=fixture();
  assert.equal(perks.execute(original,'blair',activate,now).status,403);
  assert.equal(perks.execute(original,'alex',{...activate,pokemonIds:['two']},now).ok,false);
  const result=perks.execute(original,'alex',activate,now);assert.ok(result.ok,result.error);
  const g=JSON.parse(JSON.stringify(result.game)),row=seal.current(g.state,'a');
  assert.equal(perks.execute(g,'alex',activate,now).duplicate,true);
  assert.equal(perks.execute(g,'alex',{...activate,expectedVersion:g.version,requestId:'again'},now).ok,false);
  const rival=privacy.project(g.state,g,'blair'),view=seal.current(rival,'a');
  assert.deepEqual(view.revealed,row.revealed);assert.equal(view.configured,undefined);
  assert.doesNotMatch(JSON.stringify(rival),/Sand Attack|Jolly/);
  assert.ok(privacy.restore(g,rival,'blair').ok);
  view.revealed.nature='Modest';assert.equal(privacy.restore(g,rival,'blair').ok,false);
  for(const [field,value] of Object.entries({item:'Light Ball',moves:['Sand Attack'],ability:'Rough Skin',nature:'Jolly',teraType:'Fire',evs:{atk:4},ivs:{spe:31}})){
    const build=structuredClone(seal.draft(g.state,'a'));build.slots[0][field]=value;
    assert.match(save(g,build,field).error,/Showboat/);
    const forged=structuredClone(g.state);forged.teambuilder.buildsByPlayerId.a=[build];
    assert.match(require('../perk-save-guard').snapshotConflict(g,forged),/Showboat/);
  }
  const build=structuredClone(seal.draft(g.state,'a'));build.slots.reverse();build.slots[0].nature='Hardy';
  const edited=save(g,build,'teammate');assert.ok(edited.ok,edited.error);
  const d=g.undoFoundation.decisions.at(-1);assert.equal(choices.undoReason(edited.game.state,d),'');
  const undo=require('../undo-commands').execute(edited.game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:edited.game.version},now);
  assert.ok(undo.ok,undo.error);assert.equal(seal.current(undo.game.state,'a'),undefined);
  assert.equal(seal.draft(undo.game.state,'a').slots[0].nature,'Hardy');
});
test('forced alterations preserve the reveal and the exact recipient’s battle Levels at Team Lock',()=>{
  const result=perks.execute(fixture(),'alex',activate,now);assert.ok(result.ok,result.error);
  const g=result.game;
  require('../token-control-effects').resolveStandardCurse(g.state,{tokenId:'iron-ball-curse',targetPokemonId:'one',sourceEffectId:'forced-item',actorPlayerId:'b'},{series:'Kanto',gym:1,phase:'battle',makeId:()=>'iron'});
  const submit={command:'submit-team',playerId:'a',gymId:gym,buildId:'draft',expectedVersion:g.version,requestId:'lock'};
  const locked=teams.execute(g,'alex',submit,now);assert.ok(locked.ok,locked.error);
  const s=locked.game.state,slots=s.battleTeams[gym].a.lockedSlots;
  assert.equal(slots[0].setSnapshot.item,'Iron Ball');assert.equal(seal.current(s,'a').revealed.item,'');
  assert.equal(slots[0].setSnapshot.level,slots[1].setSnapshot.level+2);
  assert.match(choices.undoReason(s,g.undoFoundation.decisions.at(-1)),/Reverse/);
  const build=structuredClone(seal.draft(s,'a'));
  const phase=s.phaseState[gym].battlePhase;
  phase.substep='sabotage';
  phase.revisionWindows=[{id:'remove-move',status:'open',phase:'sabotage',operationId:'op',revisionType:'sabotageSetRevision',affectedPlayerId:'a',affectedPokemonRecordId:'one',
    requiredChange:{movesOnly:true,removeMoveName:'Tackle'},scopeBaseline:{teamPokemonRecordIds:['one','two'],badgeAssignments:[0,0],
      unrelatedSlots:build.slots.map(slot=>({pokemonRecordId:slot.pokemonRecordId,snapshot:structuredClone(slot)}))}}];
  build.slots[0].moves=['Sand Attack'];
  const repaired=save(locked.game,build,'repair');assert.ok(repaired.ok,repaired.error);
  assert.equal(seal.current(repaired.game.state,'a').id,seal.current(s,'a').id);
  build.slots[0].nature='Hardy';assert.equal(save(locked.game,build,'unrelated').ok,false);
  s.phaseState[gym].currentPhase='shop';
  const calc=require('../server-team-rules').draftNormalizer(require('../server-team-rules').createValidationContext(s));
  assert.equal(calc.teambuilderEffectiveLevelForPokemon(s.pokemonRecords[0],0),slots[1].setSnapshot.level);
  s.gym++;assert.equal(seal.current(s,'a'),undefined);
});
