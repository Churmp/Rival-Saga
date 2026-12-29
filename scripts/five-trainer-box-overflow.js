'use strict';
const assert=require('node:assert/strict');
const timing=require('../provisional-declaration-runtime');
const roster=require('../legacy-roster');
const ids=records=>records.map(p=>p.id).sort();

function prepare(s){
 const choices=s.seriesCarryoverChoices.Kanto;
 s.seriesCarryoverChoices.Kanto={};
 // The five pools entering Johto contain 16, 11, 10, 12 and 18 Pokémon.
 const species=['Abra','Bellsprout','Caterpie','Diglett','Dratini','Eevee','Gastly','Geodude',
  'Growlithe','Horsea','Jigglypuff','Krabby','Machop','Magikarp','Meowth'];
 for(const [n,player] of s.players.entries()){
  const kept=choices[player.id].pokemonIds;
  kept.length=[3,2,0,1,3][n];
  const total=[16,11,10,12,18][n]+kept.length;
  for(const [i,name] of species.slice(0,total-6).entries()){
   const id=player.id+'-extra-'+i;
   s.pokemonRecords.push({id,trainerId:player.id,name,currentSpecies:name,status:'Active',level:5,
    ...(i<3?{rosterType:'Legacy',legacyPool:i?'inactive':'battle-box'}:{rosterType:'Active'}),
    effectBuffs:[{id:id+'-bonus',type:'levelBonus',amount:2,duration:'permanent',status:'active'}]});
  }
 }
 require('../team-rule-context').syncOwnershipLists(s);
 return choices;
}

async function confirm({choices,post,click,evaluate,waitUntil,seats}){
 const [host,...rivals]=seats;
 const input=p=>({command:'confirm-carryover',playerId:p.id,pokemonIds:choices[p.id].pokemonIds,requestId:'carry-'+p.id});
 await post('series-transition',input(rivals[0]),403);
 await evaluate("state.activePage='playerHub';state.activeView='shop';render()");
 for(const id of choices[host.id].pokemonIds)await click('input[name=series-carryover][value="'+id+'"]');
 await click('[data-confirm-carryover]');
 await waitUntil('!carryoverBusy && !!state.seriesCarryoverChoices.Kanto.gold');
 for(const p of rivals)await post('series-transition',input(p),200,undefined,p);
}

async function verify({s,choices,incoming,saved,read,post,click,play,evaluate,waitUntil,reloadProduction}){
 const transition=incoming.seriesRosterTransitions.Kanto;
 assert.equal(transition.capacity,11);
 assert.deepEqual(saved.seriesRosterTransitions.Kanto,transition);
 assert.deepEqual(saved.legacyBoxInitializations,incoming.legacyBoxInitializations);
 for(const p of s.players){
  const pool=s.pokemonRecords.filter(m=>m.trainerId===p.id&&!choices[p.id].pokemonIds.includes(m.id));
  const box=roster.records(saved,p.id,'battle-box'),inactive=roster.records(saved,p.id,'inactive');
  assert.deepEqual(ids([...box,...inactive]),ids(pool));
  assert.equal(box.length,Math.min(11,pool.length));
  assert.deepEqual(ids(box),[...transition.boxes[p.id]].sort());
  const init=saved.legacyBoxInitializations[JSON.stringify(['Johto',p.id])];
  assert.equal(init.capacity,11);
  assert.deepEqual(init.pokemonIds,transition.boxes[p.id]);
  for(const m of [...box,...inactive])assert.deepEqual(m.effectBuffs,pool.find(old=>old.id===m.id).effectBuffs);
 }
 const playerId=timing.actionDecisionContext(saved).currentPlayerId;
 const actor=s.players.find(p=>p.id===playerId);
 assert.notEqual(actor.id,s.players[0].id,'Exercise the non-host save path');
 await play(actor.siteUserId);
 await evaluate('switchActivePlayer('+JSON.stringify(playerId)+')');
 await evaluate("state.activePage='actionPhase';v2SetSelectedActionDestination('routes');render()");
 await click('.action-nav [data-legacy-open]');
 await waitUntil("document.querySelectorAll('.legacy-box-member').length===11");
 await post('legacy',{command:'initialize',playerId,requestId:'no-reshuffle'},409,undefined,actor);
 await click('[data-legacy-command=start]');
 await waitUntil("!legacyAccessBusy && !!document.getElementById('legacyIncomingPokemon')");
 const box=ids(roster.records(saved,playerId,'battle-box')),inactive=ids(roster.records(saved,playerId,'inactive'));
 const fields=await evaluate("['legacyIncomingPokemon','legacyOutgoingPokemon','legacyDirectPokemon'].map(id=>Array.from(document.getElementById(id).options,o=>o.value).sort())");
 assert.deepEqual(fields,[inactive,box,box]);
 const pokemonId=inactive.at(-1),outgoingId=box.at(-1);
 const transfer={command:'transfer',playerId,pokemonId,outgoingId};
 await post('legacy',{...transfer,requestId:'wrong-seat'},403,undefined,s.players.find(p=>p!==actor));
 await post('legacy',{...transfer,outgoingId:pokemonId,requestId:'wrong-pool'},409,undefined,actor);
 await evaluate('document.getElementById("legacyIncomingPokemon").value='+JSON.stringify(pokemonId)+';document.getElementById("legacyOutgoingPokemon").value='+JSON.stringify(outgoingId));
 await click('[data-legacy-command=transfer]:not([data-use-bill])');
 await waitUntil("!legacyAccessBusy&&state.pokemonRecords.find(p=>p.id==="+JSON.stringify(pokemonId)+").legacyPool==='battle-box'");
 const after=read();
 assert.equal(await evaluate('backendStateSaveIsDirty()'),false);
 assert.deepEqual(await evaluate(`(()=>{
   const gym=structuredClone(ensureActionPhaseGymState());
   const commit=gym.destinationCommit;
   const operation=gym.actionOperations.find(op=>op.id===commit.operationId);
   const visit=gym.playerVisits[commit.playerId].find(v=>v.id===operation.visitId);
   const matched=staleActionDestinationCommit(gym);
   visit.undone=true;
   const undone=staleActionDestinationCommit(gym);
   gym.actionOperations=[];
   return [commit.status,matched,undone,staleActionDestinationCommit(gym)];
 })()`),['completed',false,true,true]);
 assert.ok(await post('legacy',{...transfer,requestId:after.legacyReceipts.at(-1).id},200,0,actor));
 await reloadProduction(saved.marker);
 const moved=read().state;
 assert.deepEqual(ids(roster.records(moved,playerId,'battle-box')),[...box.slice(0,-1),pokemonId].sort());
 assert.deepEqual(ids(roster.records(moved,playerId,'inactive')),[...inactive.slice(0,-1),outgoingId].sort());
 assert.deepEqual(moved.seriesRosterTransitions.Kanto,transition);
 assert.equal(timing.actionUsed(timing.actionGymState(moved),playerId,moved),1);
 const inventory=state=>state.players.find(p=>p.id===playerId).inventory;
 assert.deepEqual(inventory(moved),inventory(saved).filter(item=>item.type!=='TICKET'));
 for(const type of ['undoLegacyService','undoLegacyVisit']){
  const decision=read().undoFoundation.decisions.filter(d=>d.status==='available').at(-1);
  assert.equal(decision.type,type);
  await post('undo',{command:'undo',decisionId:decision.id,requestId:'correct-'+type});
 }
 const restored=read().state;
 assert.deepEqual(inventory(restored),inventory(saved));
 assert.equal(timing.actionUsed(timing.actionGymState(restored),playerId,restored),0);
 assert.deepEqual(ids(roster.records(restored,playerId,'battle-box')),box);
 assert.deepEqual(ids(roster.records(restored,playerId,'inactive')),inactive);
 await reloadProduction(saved.marker);
 assert.deepEqual(await evaluate("legacyAccessRecords('battle-box').map(p=>p.id).sort()"),box);
 assert.deepEqual(await evaluate("legacyAccessRecords('inactive').map(p=>p.id).sort()"),inactive);
}
module.exports={prepare,confirm,verify};
