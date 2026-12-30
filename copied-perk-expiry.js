'use strict';
// The existing temporary-Perk assignment/mirror resolver owns expiration.
// Add the next-two-Gym End Shopping boundary and its ordinary lifecycle inverse.
function settle(game, previous, patch, now=new Date().toISOString()) {
  const s=game.state,timing=require('./provisional-declaration-runtime');
  if (!previous || previous.series!==s.series || Number(previous.gym)!==Number(s.gym)
    || timing.phaseFor(s)!=='shop' || timing.phaseStateRecord(previous)?.flowState==='endGym'
    || timing.phaseStateRecord(s)?.flowState!=='endGym') return;
  const rules=require('./temporary-vending-rules');
  const expiring=(s.perkSystem?.assignments || []).filter(a=>a.status==='active' && (a.dualCitizenship && rules.elapsed(s,a)>=2 || a.alterEgoOverlay && rules.elapsed(s,a)>=0));
  if (!expiring.length) return;
  const linked=expiring.filter(a=>a.alterEgoOverlay&&a.linkedPokemonId);
  const before={assignments:structuredClone(s.perkSystem.assignments),players:structuredClone(s.players),
    ...(linked.length?{pokemonRecords:structuredClone(s.pokemonRecords),teambuilder:structuredClone(s.teambuilder),battleTeams:structuredClone(s.battleTeams)}:{})};
  for (const a of expiring) a.status='expired';
  if(linked.length){
    const source={...previous,perkSystem:{...previous.perkSystem,assignments:previous.perkSystem.assignments.filter(a=>linked.some(row=>row.id===a.id))}};
    require('./perk-goated').lost(source,s,'alter-ego-expiry:'+s.series+':'+s.gym,now);
  }
  rules.applyDue(s);
  (patch.arena ||= []).push({path:['perkSystem','assignments'],entityId:'',before:before.assignments,after:structuredClone(s.perkSystem.assignments)});
  const equal=require('node:util').isDeepStrictEqual;
  for(const key of ['players',...(linked.length?['pokemonRecords']:[])])s[key].forEach((record,index)=>{
    const old=before[key][index];
    for(const field of Object.keys({...old,...record}))if(!equal(old[field],record[field]))patch.arena.push({path:[key,index,field],entityId:record.id,before:structuredClone(old[field]??null),after:structuredClone(record[field])});
  });
  if(linked.length)for(const key of ['teambuilder','battleTeams'])if(!equal(before[key],s[key]))patch.arena.push({path:[key],entityId:'',before:structuredClone(before[key]??null),after:structuredClone(s[key])});
  patch.copiedPerkExpiries=expiring.map(a=>a.id);
}
module.exports={settle};
