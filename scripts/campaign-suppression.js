'use strict';

const assert=require('node:assert/strict');
const development=require('./campaign-development');
const {record,player,token}=require('./campaign-hostile-interactions').helpers;
const teams=require('../server-team-rules');

const alakazam='red-spare', kadabra='green-spare', gabite='blue-party-5';
function prepare(game){
  development.prepare(game);
  for(const [owner,id,name,tokenDefinitionId] of [
    ['silver','fog','Haze Curse','haze-curse'],
    ['green','reverse','Devolve','devolve-token'],
    ['blue','theft','Steal','steal-token'],
    ['gold','hit','Wicked Blow','wicked-blow'],
    ['silver','pair','Surging Strikes','surging-strikes'],
    ['green','erase','Clear Smog','clear-smog']
  ])player(game.state,owner).inventory.push({id,name,type:'TOKEN',tokenDefinitionId});
}

function access(s,id,move,ability){
  const p=record(s,id),owner=player(s,p.trainerId),rules=teams.createAccess(s);
  const options={pokemonRecord:p};
  return [rules.legalMoveOptionsForPokemon(p,owner,options).some(m=>m.name===move),
    rules.teambuilderAbilityOptionsForPokemon(p,options).includes(ability)];
}
const training=p=>p.effectBuffs.filter(b=>b.sourceName==='Battle Frontier'&&b.duration==='permanent');
const ceilings=(s,id)=>s.lingeringStatuses.filter(row=>row.type==='evolutionary-ceiling'&&row.targetPokemonId===id&&row.status==='active');

async function challenge(room){
  const {read,t,seat,switchBrowserSeat,evaluate}=room;
  const state=()=>read().state,mon=id=>record(state(),id);
  const ids=state().pokemonRecords.map(p=>p.id).sort();
  const original=training(mon(alakazam));
  const detail=async id=>{
    await switchBrowserSeat(seat(mon(id).trainerId),{page:'playerHub',panel:'sheet'});
    await evaluate('state.liveRefereeCollapsed=true;render();renderPokemonPanel(activePlayer())');
    await room.click('.pokemon-row[data-pokemon-id="'+id+'"]');
    return evaluate("document.querySelector('#pokemonActionMenu .collection-detail-info').innerText");
  };
  const cast=async(owner,item,id,pair)=>{
    t.diagnostic(item+' against '+mon(id).name+' owned by '+mon(id).trainerId);
    const result=await token(room,owner,item,{targetPokemonId:id,targetPlayerId:mon(id).trainerId,...(pair?{targetPokemonIds:[id,pair]}:{})});
    assert.equal(result.resolution,'resolved',result.resolutionReason||item);
    assert.deepEqual(state().pokemonRecords.map(p=>p.id).sort(),ids);
    return result;
  };
  await cast('silver','fog',alakazam,kadabra);
  assert.deepEqual(access(state(),alakazam,'Psystrike','Levitate'),[false,false]);
  assert.deepEqual(access(state(),kadabra,'Photon Geyser','Regenerator'),[false,false]);
  assert.deepEqual(training(mon(alakazam)),original);
  await cast('green','reverse',gabite);
  assert.equal(mon(gabite).name,'Gabite');
  assert.equal(mon(gabite).temporarySpeciesOverlay.speciesName,'Gible');
  assert.match(await detail(gabite),/Devolved to Gible/);
  await cast('blue','theft',alakazam);
  assert.equal(mon(alakazam).trainerId,'blue');
  assert.deepEqual(access(state(),alakazam,'Psystrike','Levitate'),[false,false]);
  const text=await detail(alakazam);
  assert.match(text,/Paused · .*Levitate/);
  assert.match(text,/Paused · .*Psystrike/);
  assert.ok(!text.includes(alakazam));
  await room.captureSheet();
  const first=await cast('gold','hit',alakazam);
  const limits=ceilings(state(),alakazam);
  assert.equal(limits.length,1);
  assert.equal(limits[0].sourceEffectId,first.id);
  assert.equal(mon(alakazam).trainerId,'blue');
  assert.deepEqual(training(mon(alakazam)),original);
  await cast('silver','pair',alakazam,kadabra);
  assert.deepEqual(ceilings(state(),alakazam).find(r=>r.id===limits[0].id),limits[0]);
  assert.equal(ceilings(state(),kadabra).length,0);
  assert.deepEqual(training(mon(alakazam)),original);
  const before=mon(alakazam),prior=ceilings(state(),alakazam);
  assert.match(await detail(alakazam),/Evolution limit · /);
  await cast('green','erase',alakazam);
  assert.deepEqual(ceilings(state(),alakazam),prior);
  assert.ok(training(mon(alakazam)).every(b=>b.status!=='active'));
  await switchBrowserSeat(seat('blue'));
  await evaluate('saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()');
  assert.deepEqual(await evaluate("state.pokemonRecords.map(p=>p.id).sort()"),ids);
  const decision=read().undoFoundation.decisions.findLast(d=>d.kind==='referee-resolution'||d.id.startsWith('referee-resolution-log:'));
  assert.equal(require('../referee-resolution-undo').reason(read(),decision),'');
  await switchBrowserSeat(room.seats[0]);
  await evaluate('sendUndoCommand("undo-referee-use",'+JSON.stringify(decision.id)+')');
  await switchBrowserSeat(seat('blue'));
  assert.deepEqual(training(mon(alakazam)),original);
  assert.equal(mon(alakazam).trainerId,'blue');
  assert.equal(mon(alakazam).name,before.name);
  assert.deepEqual(ceilings(state(),alakazam),prior);
  assert.deepEqual(access(state(),alakazam,'Psystrike','Levitate'),[true,true]);
  assert.deepEqual(await evaluate("state.pokemonRecords.map(p=>p.id).sort()"),ids);
}

async function play(room){
  await development.play(room);
  await challenge(room);
}
module.exports={...development,prepare,play};
