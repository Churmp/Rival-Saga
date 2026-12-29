'use strict';

const assert=require('node:assert/strict');
const interference=require('./campaign-interference');
const {actions,battle}=require('./campaign-chaos').helpers;
const {record,player,token}=require('./campaign-hostile-interactions').helpers;
const training={
  red:['red-spare','Levitate','Psystrike','Surf'],
  green:['green-spare','Regenerator','Photon Geyser','Earthquake'],
  gold:['gold-party-5','Drizzle','Dragon Darts','Ice Beam'],
  blue:['blue-party-5','Water Absorb','Dragon Energy','Thunderbolt'],
  silver:['silver-party-5','Flash Fire','Core Enforcer','Surf']
};
const offers=['ability-injection','stab-injection','move-trial'];

function prepare(game){
  interference.prepare(game);
  // Green brings three saved Badge Points into Gym 3. Battle Ready covers the fourth tier step.
  player(game.state,'green').badgePoints=3;
  game.frontierReplay=Object.fromEntries(Object.keys(training).map(id=>[JSON.stringify(['Kanto',3,id,2]),offers.slice()]));
  player(game.state,'red').inventory.push({id:'return-steal',name:'Steal',type:'TOKEN',tokenDefinitionId:'steal-token'});
  record(game.state,'red-spare').chosenSpriteKey='abra';
}

async function frontier(room,playerId){
  const {post,read,seat}=room;
  const [pokemonId,...traits]=training[playerId];
  const session=()=>read().state.actionServiceSessions.find(v=>v.locationId==='battle-tent'&&v.status==='active'&&v.playerId===playerId);
  const call=(command,extra={},suffix='')=>post('frontier',seat(playerId),{
    playerId,command,requestId:['train',playerId,command,suffix].join('-'),...extra
  });
  await call('enter',{pokemonId});
  assert.deepEqual(session().offers,offers);
  for(const [i,offerId] of offers.entries()){
    await call('purchase',{offerId,useCredit:true,category:''},offerId);
    const options=session().pending.choices[0].options;
    const choiceIndex=options.findIndex(o=>o.name===traits[i]);
    assert.ok(choiceIndex>=0,playerId+' missing '+traits[i]);
    await call('resolve',{choiceIndex},offerId);
    if(playerId==='red')assert.ok((await call('resolve',{choiceIndex},offerId)).duplicate);
  }
  const buffs=record(read().state,pokemonId).effectBuffs.filter(b=>b.sourceName==='Battle Frontier');
  assert.deepEqual(buffs.map(b=>[b.type,b.duration]),[
    ['badgeReduction','gym'],['abilityGrant','permanent'],['moveGrant','permanent'],['moveGrant','gym']
  ]);
}

async function evolve(room,owner,id,species){
  const {switchBrowserSeat,seat,click,evaluate,waitUntil,read,post}=room;
  await switchBrowserSeat(seat(owner),{page:'playerHub',panel:'sheet'});
  await evaluate("window.confirm=()=>true;renderPokemonPanel(activePlayer())");
  await click('.pokemon-row[data-pokemon-id="'+id+'"]');
  await click('#pokemonActionMenu [data-action=evolve]');
  await waitUntil('!!document.querySelector(".evolution-option")');
  const label=await evaluate("document.querySelector('.evolution-option').textContent");
  assert.ok(label.includes(species),label);
  assert.ok(await evaluate("!!document.querySelector('.evolution-option small')?.textContent && document.querySelector('#manualEvolution').hidden"));
  await click('.evolution-option[data-name="'+species+'"]');
  await waitUntil('findPokemonRecord("'+id+'").name==="'+species+'"');
  await room.pauseBrowser();
  const game=read();
  const mon=record(game.state,id);
  assert.equal(mon.currentSpecies,species);
  assert.equal(mon.trainerId,owner);
  assert.equal(mon.effectBuffs.filter(b=>b.sourceName==='Battle Frontier').length,4);
  assert.notEqual(mon.chosenSpriteKey,'abra');
  const requestId=game.rosterReceipts.find(r=>r.fingerprint===JSON.stringify(['evolve',owner,id,species])).id;
  assert.ok((await post('roster',seat(owner),{command:'evolve',playerId:owner,pokemonId:id,targetSpecies:species,requestId},{expectedVersion:0})).duplicate);
}

async function afterTraining(room){
  const {read,post,seat}=room;
  await evolve(room,'red','red-spare','Kadabra');
  const target={targetPlayerId:'red',targetPokemonId:'red-spare'};
  await token(room,'red','red-sub',target);
  await token(room,'green','take-red',target,{responses:[
    {playerId:'red',inventoryRecordId:'red-shield'},{playerId:'green',inventoryRecordId:'green-shield'}
  ]});
  assert.equal(record(read().state,'red-spare').trainerId,'red');
  await token(room,'green','take-again',target);
  assert.equal(record(read().state,'red-spare').trainerId,'green');
  const stale={command:'evolve',playerId:'red',pokemonId:'red-spare',targetSpecies:'Alakazam',requestId:'old-owner'};
  await post('roster',seat('red'),stale,{status:409});
  await post('roster',seat('red'),{...stale,playerId:'green'},{status:403});
  await evolve(room,'green','red-spare','Alakazam');
  await token(room,'red','return-steal',{targetPlayerId:'green',targetPokemonId:'green-spare'});
  await evolve(room,'red','green-spare','Kadabra');
  await room.switchBrowserSeat(seat('blue'),{page:'playerHub',panel:'sheet'});
  await room.evaluate('renderPokemonPanel(activePlayer())');
  await room.click('.pokemon-row[data-pokemon-id="blue-party-5"]');
  await room.click('#pokemonActionMenu [data-action=evolve]');
  assert.match(await room.evaluate("els.evolutionPrompt.textContent"),/Gible.*slot 6/);
  await room.pauseBrowser();
  const draft=read().state.teambuilder.buildsByPlayerId.blue[0];
  draft.slots[5]={};
  await post('player-drafts',seat('blue'),{command:'save-draft',playerId:'blue',draft,requestId:'remove-gible'});
  await evolve(room,'blue','blue-party-5','Gabite');
  room.t.diagnostic('Five Frontier visits, 15 choices, four evolutions and two successful thefts. Old-owner and forged evolution rejected.');
}

function arrange(slots,seat,state){
  const [id,ability,move,trial]=training[seat.id==='red'?'green':seat.id==='green'?'red':seat.id];
  assert.equal(record(state,id).trainerId,seat.id);
  slots[5]={...slots[5],pokemonRecordId:id,ability,moves:[move,trial],assignedBadgePoints:id==='red-spare'?3:0};
  return slots;
}

async function preview({seats,read,post,seat}){
  const state=read().state;
  for(const p of seats){
    const expected=arrange([],p,state)[5];
    const slot=state.battleTeams['Kanto:G3'][p.id].lockedSlots[5];
    assert.equal(slot.pokemonRecordId,expected.pokemonRecordId);
    assert.equal(slot.setSnapshot.ability,expected.ability);
    assert.deepEqual(slot.setSnapshot.moves.filter(Boolean),expected.moves);
  }
  await post('roster',seat('blue'),{command:'evolve',playerId:'blue',pokemonId:'blue-party-5',targetSpecies:'Garchomp',requestId:'after-lock'},{status:409});
}

async function checkAccess(room){
  const state=room.read().state;
  const access=require('../server-team-rules').createAccess(state);
  const ids=Object.values(training).map(row=>row[0]);
  const expected=Object.values(training).map(([id,ability,move])=>[id,ability,move]);
  let moved=0;
  for(const [id,ability,move,trial] of Object.values(training)){
    const p=record(state,id);
    const owner=player(state,p.trainerId);
    assert.deepEqual(p.effectBuffs.filter(b=>b.sourceName==='Battle Frontier').map(b=>[b.type,b.status]),[
      ['badgeReduction','expired'],['abilityGrant','active'],['moveGrant','active'],['moveGrant','expired']
    ]);
    const locked=Object.entries(state.battleTeams['Kanto:G3']).find(([,team])=>team.lockedSlots.some(s=>s.pokemonRecordId===id));
    assert.ok(locked);
    if(locked[0]!==p.trainerId)moved++;
    const names=access.legalMoveOptionsForPokemon(p,owner,{pokemonRecord:p}).map(m=>m.name);
    assert.ok(names.includes(move),id+' missing '+move);
    assert.ok(!names.includes(trial),id+' retained '+trial);
    assert.ok(access.teambuilderAbilityOptionsForPokemon(p,{pokemonRecord:p}).includes(ability),id+' missing '+ability);
  }
  assert.ok(moved>0);
  await room.switchBrowserSeat(room.seat(record(state,'red-spare').trainerId),{page:'playerHub',panel:'sheet'});
  const actual=await room.evaluate(`(async()=>{
    await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    return ${JSON.stringify(ids)}.map(id=>{
      const p=findPokemonRecord(id),owner=state.players.find(row=>row.id===p.trainerId);
      const moves=legalMoveOptionsForPokemon(p,owner,{pokemonRecord:p}).map(m=>m.name);
      const abilities=teambuilderAbilityOptionsForPokemon(p,{pokemonRecord:p});
      const [,ability,move,trial]=${JSON.stringify(Object.values(training))}.find(row=>row[0]===id);
      return [id,abilities.includes(ability)&&ability,moves.includes(move)&&!moves.includes(trial)&&move];
    });
  })()`);
  assert.deepEqual(actual,expected);
  room.t.diagnostic(moved+' trainees changed hands in Roulette. All five retained permanent training and lost trial moves on both server and browser.');
}

async function throughBattle(room,options={}){
  const {seats,evaluate}=room;
  room.seat=id=>seats.find(p=>p.id===id);
  await evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  await actions(room,{copyTheft:true,frontier,afterTraining});
  await battle(room,{splash:true,...interference.helpers,arrange,preview,...options});
}

async function play(room){
  const {seats,read,evaluate}=room;
  await throughBattle(room);
  const state=read().state;
  assert.equal(player(state,'red').trainerClass,'Mystic');
  assert.equal(state.identityCrisis.originals.red.trainerClass,'Sage');
  const result=await token(room,'gold','blockade',{targetPlayerId:'red'},{defender:'red'});
  assert.equal(result.resolution,'negated');
  const used=read().state.tokenConsumptions.find(r=>r.linkedEventId===result.id&&r.purchaseSource);
  assert.equal(used.classInstanceId,state.classStateByPlayerId.red.instanceId);
  await checkAccess(room);
  const id='blue-party-5',before=record(read().state,id),owner=before.trainerId;
  assert.notEqual(owner,'blue');
  await evolve(room,owner,id,'Garchomp');
  const game=read();
  assert.deepEqual(record(game.state,id).effectBuffs,before.effectBuffs);
  const decision=game.undoFoundation.decisions.findLast(d=>d.type==='undoRosterEvolution'&&d.pokemonId===id);
  assert.equal(decision.playerId,owner);
  await room.switchBrowserSeat(seats[0]);
  await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
  await room.switchBrowserSeat(room.seat(owner),{page:'playerHub',panel:'sheet'});
  assert.equal(await evaluate("findPokemonRecord('blue-party-5').name"),'Gabite');
  const restored=record(read().state,id);
  assert.equal(restored.trainerId,owner);
  assert.deepEqual(restored.effectBuffs,before.effectBuffs);
  assert.deepEqual(restored.evolutionHistory,before.evolutionHistory);
  room.t.diagnostic('Temporary Mystic negated Blockade. '+owner+' evolved the transferred Gabite and host undo preserved its training, history and owner.');
}

// Reuse C10's deterministic Event, Modifier and Class draws.
module.exports={...interference,prepare,play,throughBattle};
