"use strict";
function belongs(pokemon,playerId,instanceId){
  return Boolean(instanceId&&pokemon.classLease?.className==='Painter'&&pokemon.classLease.playerId===playerId
    &&pokemon.classLease.instanceId===instanceId&&pokemon.acquisitionMetadata?.ability==='class-smeargle'
    &&pokemon.acquisitionMetadata.classInstanceId===instanceId);
}
function expire(state,playerId,instanceId,now){
  const changes=[],owners=new Set();
  const records=state.pokemonRecords||[];
  for(const pokemon of records){
    if(!belongs(pokemon,playerId,instanceId)||pokemon.classLease.status==='expired')continue;
    if(records.filter(p=>p.id===pokemon.id).length!==1)throw Error('Class Pokémon identity is ambiguous.');
    const after={...pokemon,status:'Removed',rosterType:'Removed',classLease:{...pokemon.classLease,status:'expired',expiredAt:now}};
    changes.push({before:pokemon,after});owners.add(pokemon.trainerId);
  }
  if(changes.length){
    const replacements=new Map(changes.map(c=>[c.before.id,c.after]));
    state.pokemonRecords=records.map(p=>replacements.get(p.id)||p);
    for(const id of owners)require('./team-rule-context').syncOwnershipLists(state,id);
  }
  return changes.map(c=>c.after.id);
}
function snapshotConflict(before,after){
  const equal=require('node:util').isDeepStrictEqual;
  const ids=new Set([...(before.pokemonRecords||[]),...(after.pokemonRecords||[])].filter(p=>p.classLease?.className==='Painter').map(p=>p.id));
  for(const id of ids){
    const old=(before.pokemonRecords||[]).filter(p=>p.id===id),next=(after.pokemonRecords||[]).filter(p=>p.id===id);
    if(old.length!==1||next.length!==1||['classLease','acquisitionMetadata','status','rosterType','trainerId'].some(k=>!equal(old[0][k],next[0][k])))return 'Class-only Pokémon require authoritative roster or Class commands.';
  }
  return '';
}
module.exports={belongs,expire,snapshotConflict};
