'use strict';
const assert=require('node:assert/strict');
const base=require('./campaign-interference');
const {actions,battle}=require('./campaign-chaos').helpers;
const {player,record,settle,token}=require('./campaign-hostile-interactions').helpers;
const gymId='Kanto:G3';
const party=(room,id)=>room.read().state.battleTeams[gymId][id].lockedSlots;
const seatFor=room=>id=>room.seats.find(p=>p.id===id);
const target=(targetPlayerId,targetPokemonId)=>({targetPlayerId,targetPokemonId});
const battlePage={page:'battlePhase',panel:null};

function prepare(game){
  base.prepare(game);
  for(const [owner,id,name,tokenDefinitionId] of [
    ['green','trap','Arena Trap','arena-trap'],['silver','silence','Silencing','silencing-curse'],
    ['gold','scout','Foresight Curse','foresight-curse'],['blue','swap','Parting Shot','parting-shot'],
    ['red','no-spare','Parting Shot','parting-shot']
  ])player(game.state,owner).inventory.push({id,name,tokenDefinitionId,type:'TOKEN'});
}

async function pressure(room){
  const {read,seat,post}=room;
  await token(room,'green','take-red',target('red','red-spare'));
  assert.equal(record(read().state,'red-spare').trainerId,'green');
  await token(room,'green','trap',target('blue','blue-bench'));
  const trap=read().state.lingeringStatuses.find(s=>s.type==='arena-trap');
  assert.equal(trap.targetPokemonId,'blue-bench');
  const body={command:'arena-trap-choice',requestId:'adapt',playerId:'blue',sourceStatusId:trap.id,kind:'ability',name:'Adaptability'};
  await post('player-teams',seat('red'),body,{status:403});
  await post('player-teams',seat('blue'),body);
  assert.ok((await post('player-teams',seat('blue'),body,{expectedVersion:0})).duplicate);
  assert.ok(record(read().state,'blue-bench').effectBuffs.some(b=>b.abilityName==='Adaptability'));
}

function arrange(slots,seat){
  if(seat.id==='blue')Object.assign(slots[1],{ability:'Adaptability',assignedBadgePoints:0});
  if(['blue','red'].includes(seat.id))slots[3].moves=['Tackle','Gust','Sand Attack'];
  return slots;
}

async function sabotage(room){
  room.seat=seatFor(room);
  const {read,switchBrowserSeat,seat,evaluate,waitUntil,pauseBrowser}=room;
  const ids=['blue-party-3','blue-spare','red-party-3','green-party-2','silver-party-4'];
  const confirm=room.declareBrowserToken;
  room.declareBrowserToken=async(...args)=>{
    await evaluate("window.confirm=message=>window.sanctuaryQuote=message.includes('Sanctuary')");
    const root=await confirm(...args);
    assert.equal(await evaluate('window.sanctuaryQuote'),true);
    room.expectSanctuaryQuote(root.id);
    if(require('../class-sage-sabotage').pending(read())){
      await switchBrowserSeat(seat('red'),battlePage);
      await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
      await waitUntil("!!document.querySelector('[data-blessing-recipient]')");
      await evaluate("for(const sel of ['[data-blessing-recipient]','[data-blessing-reward]']){const field=document.querySelector(sel);if(field){field.selectedIndex=1;field.dispatchEvent(new Event('change',{bubbles:true}));}}");
      await room.click('[data-blessing-confirm]');
      await waitUntil("!currentPrivateGameplayView()?.intercessionPending");
      assert.equal(require('../class-sage-sabotage').pending(read()),false);
    }
    return root;
  };
  await token(room,'gold','scout',{...target('blue',ids[0]),targetPokemonIds:ids});
  await token(room,'silver','silence',target('blue','blue-party-3'));
  const pending=()=>Object.values(read().state.teambuilder.setRepairByStatusId||{}).filter(r=>r.status==='required');
  assert.deepEqual(pending().map(r=>r.playerId).sort(),['blue','red']);
  for(const id of ['red','blue']){
    await switchBrowserSeat(seat(id),{page:'playerHub',panel:'teambuilder'});
    await evaluate("state.liveRefereeCollapsed=true;render()");
    await room.click('[data-teambuilder-select-slot="3"]');
    assert.equal(await evaluate("els.teambuilderSlots.querySelectorAll('[data-silencing-repair-move]').length"),3);
    await evaluate(`(()=>{const choices=els.teambuilderSlots.querySelectorAll('[data-silencing-repair-move]');
      choices[0].click();choices[1].click();els.teambuilderSlots.querySelector('[data-confirm-silencing-repair]').click()})()`);
    await waitUntil("!pendingTeamCommand && !els.teambuilderSlots.querySelector('[data-confirm-silencing-repair]')");
    assert.deepEqual(party(room,id)[3].setSnapshot.moves.filter(Boolean),['Tackle','Gust']);
    assert.ok(!pending().some(r=>r.playerId===id));
    await room.click('[data-teambuilder-confirm-revision]');
    await waitUntil("!pendingTeamCommand && !openBattleRevisionWindows({playerId:activePlayer().id}).length");
    await pauseBrowser();
  }
  assert.equal(pending().length,0);
  for (const id of ['gold','green','silver']) {
    await switchBrowserSeat(seat(id),{page:'playerHub',panel:'teambuilder'});
    await room.click('[data-teambuilder-confirm-revision]');
    await waitUntil("!pendingTeamCommand && !openBattleRevisionWindows({playerId:activePlayer().id}).length");
  }
  await switchBrowserSeat(room.seats[0],battlePage);
  await evaluate("(async()=>{openPhaseAdvanceConfirm();await confirmPhaseAdvance()})()");
  await waitUntil("currentPrivateGameplayView()?.martyrdom?.waiting");
  await switchBrowserSeat(seat('red'),battlePage);
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
  await room.click('[data-martyr-choice=pass]');
  await waitUntil("!currentPrivateGameplayView()?.martyrdom");
  await switchBrowserSeat(room.seats[0],battlePage);
  room.t.diagnostic('Two separate Pidgey owners repaired their locked sets after Silencing.');
}

async function preview(room){
  const {seat,read,switchBrowserSeat,evaluate,click,waitUntil,pauseBrowser}=room;
  const reports=()=>require('../foresight-private').project(read(),seat('gold').siteUserId)[0].targets;
  assert.equal(reports().length,4);
  await switchBrowserSeat(seat('red'),battlePage);
  assert.equal(await evaluate("getUsableEffectsForContext({playerId:'red',definitionId:'parting-shot'}).groups.length"),0);
  const before=read().version;
  await room.post('provisional-declarations',seat('red'),{declaringPlayerId:'red',inventoryRecordId:'no-spare',effectContractId:'parting-shot',claimKey:'no-spare',declarationId:'no-spare-claim',draftSelections:{}},{status:409});
  assert.equal(read().version,before);
  assert.ok(player(read().state,'red').inventory.some(row=>row.id==='no-spare'));
  await switchBrowserSeat(seat('blue'),battlePage);
  await evaluate("claimProvisionalEffect({playerId:'blue',inventoryRecordId:'swap',effectContractId:'parting-shot'})");
  await room.captureDisruption('picker');
  assert.equal(await evaluate("document.querySelector('[data-parting-choice=blue-bench]')?.disabled"),true);
  await click('[data-parting-choice=blue-party-3]');
  await click('[data-parting-choice=blue-spare]');
  await evaluate(`for(const [key,value] of Object.entries({selectedBattleSpecies:'Abra',ability:'Synchronize',move0:'Teleport'})){
    const input=document.querySelector('[data-parting-set="'+key+'"]');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}`);
  const root=await evaluate('confirmProvisionalDeclaration()');
  assert.ok(root?.payload?.serverRefereeOwned);
  await pauseBrowser();
  await settle(room,root.id);
  assert.equal(party(room,'blue')[3].pokemonRecordId,'blue-spare');
  await switchBrowserSeat(seat('blue'),battlePage);
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');render()");
  await click('[data-parting-reconfirm]');
  await waitUntil("!pendingTeamCommand");
  assert.equal(reports().length,5);
  assert.ok(reports().some(t=>t.pokemonRecordId==='blue-party-3'));
  assert.ok(reports().some(t=>t.pokemonRecordId==='blue-spare' && t.set.moves.includes('Teleport')));
  assert.deepEqual(require('../foresight-private').project(read(),seat('silver').siteUserId),[]);
  await switchBrowserSeat(room.seats[0],battlePage);
}

async function play(room){
  room.seat=seatFor(room);
  await room.evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  await pressure(room);
  await actions(room,{copyTheft:true});
  await battle(room,{...base.helpers,splash:true,arrange,preview});
}
module.exports={...base,marker:'five-trainer-disruption',prepare,play,sabotage,disruption:{pressure,arrange}};
