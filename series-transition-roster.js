"use strict";
const {randomInt}=require('node:crypto');
const {syncOwnershipLists}=require('./team-rule-context.js');
const regions=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
function candidates(state,playerId){
  return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&(p.rosterType||'Active')==='Active'&&!['Released','Removed'].includes(p.status)&&!p.rental&&!require('./roster-loans').active(state,p.id));
}
function validateChoices(state,choices){
  const players=state.players||[],ids=players.map(p=>p.id);
  if(!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!id))throw Error('Unique Trainer identities are required.');
  if(!choices||typeof choices!=='object'||Array.isArray(choices)||Object.keys(choices).some(id=>!ids.includes(id)))throw Error('Invalid carryover choices.');
  for(const id of ids){
    const selected=choices[id];
    if(!Array.isArray(selected)||selected.length>3||new Set(selected).size!==selected.length)throw Error('Every Trainer must confirm zero to three unique carryover choices.');
    const available=new Set(candidates(state,id).map(p=>p.id));
    if(selected.some(p=>typeof p!=='string'||!available.has(p)))throw Error('Carryover must use the Trainer’s current roster.');
  }
  const records=state.pokemonRecords||[],recordIds=records.map(p=>p.id);
  if(recordIds.some(id=>!id)||new Set(recordIds).size!==recordIds.length)throw Error('Unique Pokémon identities are required.');
}
// Pure roster boundary only. The command coordinator must first finish Results,
// final Shopping and timed-effect/facility cleanup, then atomically save this result.
// This does not advance phases, pay rewards or expire unclassified effects.
function apply(state,{nextSeries,choices,now},draw=randomInt){
  if(Number(state.gym)!==9)throw Error('Carryover is only available after Gym 9.');
  const order=state.seriesOrder?.length?[...state.seriesOrder]:[state.series];
  if(new Set(order).size!==order.length||order.some(s=>!regions.includes(s))||order.at(-1)!==state.series)throw Error('Resolve Series history before transition.');
  if(!regions.includes(nextSeries)||order.includes(nextSeries))throw Error('Choose an unplayed Series.');
  if(state.seriesRosterTransitions?.[state.series])throw Error('This Series roster transition is already committed.');
  validateChoices(state,choices);
  const next=structuredClone(state),capacity=8+3*order.length,selected=new Set(Object.values(choices).flat());
  const current=new Set();
  for(const player of state.players)for(const p of candidates(state,player.id))current.add(p.id);
  const archivedIds=[],preservedIds=[];
  for(const p of next.pokemonRecords||[]){
    if(!current.has(p.id))continue;
    if(p.reserved||p.teamLocked||p.breederStatus?.status||p.dragonDenStatus?.status||p.silphCoStatus?.status)throw Error('Resolve outstanding Pokémon commitments before transition.');
    if(selected.has(p.id)){
      p.rosterType='Legacy';p.rosterStatus='legacy';p.status='Active';p.legacyPool='inactive';preservedIds.push(p.id);
    }else{
      p.rosterType='Released';p.rosterStatus='released';p.status='Released';delete p.legacyPool;
      p.releasedSeries=state.series;p.releasedGym=9;p.releasedAt=now;p.releaseReason='Not selected for Series carryover';archivedIds.push(p.id);
    }
  }
  const boxes={};
  for(const player of next.players){
    const eligible=(next.pokemonRecords||[]).filter(p=>p.trainerId===player.id&&p.rosterType==='Legacy'&&!['Released','Removed'].includes(p.status)&&!p.rental);
    if(eligible.some(p=>p.reserved||p.teamLocked||p.breederStatus?.status||p.dragonDenStatus?.status||p.silphCoStatus?.status))throw Error('Resolve Legacy Pokémon commitments before shuffling.');
    const pool=[...eligible],picked=[];
    while(pool.length&&picked.length<capacity){const index=draw(pool.length);if(!Number.isInteger(index)||index<0||index>=pool.length)throw Error('Invalid shuffle draw.');picked.push(pool.splice(index,1)[0].id);}
    const set=new Set(picked);for(const p of eligible)p.legacyPool=set.has(p.id)?'battle-box':'inactive';
    boxes[player.id]=picked;
    (next.legacyBoxInitializations||={})[JSON.stringify([nextSeries,player.id])]={series:nextSeries,playerId:player.id,capacity,initializedAt:now,pokemonIds:picked,source:'series-transition'};
    syncOwnershipLists(next,player.id);
  }
  (next.seriesRosterTransitions||={})[state.series]={fromSeries:state.series,toSeries:nextSeries,completedAt:now,choices:structuredClone(choices),preservedIds,archivedIds,capacity,boxes};
  return next;
}
module.exports={candidates,validateChoices,apply};
