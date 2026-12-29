'use strict';
const perks=require('./perk-runtime');
const id=perks.goatedId,title='Call Of The Goated';
const team=require('./team-rule-context');
const links=s=>(s.perkSystem?.assignments||[]).filter(a=>a.perkId===id&&a.linkedPokemonId&&perks.activeAssignment(s,a));
function assertMovable(s,pokemonId){
  if(perks.linkedAssignment(s,pokemonId))throw Error('Call Of The Goated prevents voluntary transfer, release or donor use.');
}
function remove(s,link,sourceId,now){
  const matches=(s.pokemonRecords||[]).filter(p=>p.id===link.linkedPokemonId);
  if(matches.length!==1)throw Error('Restore the exact Pokémon linked to Call Of The Goated.');
  // Roster awards and reward shuffles can share their untouched input records.
  const p=structuredClone(matches[0]);
  const former=p.trainerId;
  Object.assign(p,{status:'Removed',rosterType:'Removed',rosterStatus:'removed',unrecoverable:true,
    removedByEffectId:sourceId,removedAt:now,removalReason:title});
  (p.log||=[]).unshift({action:'Removed',series:s.series,gym:s.gym,timestamp:now,notes:title+' ended. This Pokémon cannot be recovered.'});
  // Equipment stays in inventory. Detach only the live draft, retaining
  // locked submissions, previous Gyms and the original numbered positions.
  const key=s.series+':G'+Number(s.gym),owner=link.playerId;
  const builds=s.teambuilder?.buildsByPlayerId?.[owner];
  if(builds?.length){
    const rows=builds.map(build=>{
      if(build.series&&build.series!==s.series||build.gym&&Number(build.gym)!==Number(s.gym)||!build.slots)return build;
      return {...build,slots:build.slots.map(slot=>slot&&(slot.pokemonRecordId===p.id||slot.rosterInstanceId===p.id)?{pokemonRecordId:''}:slot)};
    });
    s.teambuilder={...s.teambuilder,buildsByPlayerId:{...s.teambuilder.buildsByPlayerId,[owner]:rows}};
  }
  const draft=s.battleTeams?.[key]?.[owner];
  if(!draft?.locked&&draft?.selected?.includes(p.id)){
    const updated={...draft,selected:draft.selected.map(id=>id===p.id?'':id)};
    if(draft.badgeBoosts)updated.badgeBoosts=draft.badgeBoosts.map((n,i)=>draft.selected[i]===p.id?0:n);
    s.battleTeams={...s.battleTeams,[key]:{...s.battleTeams[key],[owner]:updated}};
  }
  s.pokemonRecords=s.pokemonRecords.map(m=>m.id===p.id?p:m);
  s.players=s.players.map(t=>{
    if(t.id!==former&&t.id!==link.playerId)return t;
    const player={...t};
    if(t.id===link.playerId&&!perks.sources(s,t.id,id).length)player.perks=(t.perks||[]).filter(row=>
      perks.identityKey(typeof row==='string'?row:row.perkId||row.perkName||row.name)!==perks.identityKey(id));
    return player;
  });
  for(const owner of new Set([former,link.playerId]))team.syncOwnershipLists(s,owner);
  return p;
}
function end(s,link,sourceId,now){
  s.perkSystem={...s.perkSystem,assignments:s.perkSystem.assignments.map(a=>a===link?
    {...a,status:'removed',removedAt:now,removedByEffectId:sourceId}:a)};
  return remove(s,link,sourceId,now);
}
function lost(before,s,sourceId,now){
  const removed=[];
  for(const link of links(before)){
    if(!links(s).some(a=>a.id===link.id&&a.linkedPokemonId===link.linkedPokemonId&&a.playerId===link.playerId))
      removed.push(remove(s,link,sourceId,now));
  }
  return removed;
}
function grant(s,assignment,name,now){
  if(!assignment?.id||assignment.perkId!==id||assignment.linkedPokemonId||!perks.activeAssignment(s,assignment)||
    s.perkSystem.assignments.filter(a=>a.id===assignment.id).length!==1||
    typeof name!=='string'||!perks.obtainableRows().some(r=>r.displayName===name))throw Error('Choose an obtainable Pokémon for '+title+'.');
  const player=s.players.find(t=>t.id===assignment.playerId);
  const acquisitionId='perk-goated:'+assignment.id;
  const pokemon=require('./class-acquisition-pokemon').award(s,player,{name,acquisitionId,sourceEventId:assignment.id,
    ability:id,label:title,now});
  pokemon.acquisitionMetadata={acquisitionId,sourceType:'perk',perkId:id,assignmentId:assignment.id};
  pokemon.log[0].notes='Obtained '+name+' with '+title+'.';
  assignment.linkedPokemonId=pokemon.id;
  assignment.goatedSpecies=name;
  s.pokemonRecords=[...(s.pokemonRecords||[]),pokemon];
  team.syncOwnershipLists(s,player.id);
  require('./insurance-fraud').applyRosterEntry(s,pokemon,now);
  const curse=s.lingeringStatuses?.find(r=>pokemon.appliedRosterCurseIds?.includes(r.id)&&
    r.actorPlayerId!==player.id&&s.players.some(t=>t.id===r.actorPlayerId));
  return curse?end(s,assignment,curse.sourceEffectId,now):pokemon;
}
// Call only after the source has applied its protections, with exact hit
// evidence. Ownership is measured before theft or forced movement.
function applied(before,s,actor,sourceId,hits,now){
  const removed=[];
  if(!before.players.some(t=>t.id===actor))return removed;
  for(const link of links(s)){
    if(link.playerId===actor)continue;
    const old=before.pokemonRecords?.find(p=>p.id===link.linkedPokemonId&&p.trainerId===link.playerId);
    const current=s.pokemonRecords?.find(p=>p.id===link.linkedPokemonId);
    if(!old||!current||old.status==='Removed')continue;
    const moved=current.trainerId!==old.trainerId||current.rosterType!==old.rosterType&&['Released','Removed','Legacy'].includes(current.rosterType);
    if(moved||hits.includes(old.id))removed.push(end(s,link,sourceId,now));
  }
  return removed;
}
function settle(before,s,event,result,now){
  if(result.result!=='resolved'||result.refunded||result.duplicateResolution||!links(s).length)return [];
  const token=event.payload.tokenId;
  if(['ban-token','restrict-token','extra-ban-token','unban-token','knock-off-curse','incinerate'].includes(token))return [];
  const hits=require('./class-sage-blessing').hits(before,s,event,result,{includeSelf:true});
  if(['clear-smog','common-candy','steal-token','wicked-blow'].includes(token))hits.push(...(result.appliedPokemonIds||[]));
  const removed=applied(before,s,event.actorPlayerId,event.id,hits,now);
  if(removed.length)result.reason+=' '+title+' ended for '+removed.map(p=>p.name).join(', ')+'.';
  return removed;
}
module.exports={id,title,grant,lost,settle,applied,assertMovable,links};
