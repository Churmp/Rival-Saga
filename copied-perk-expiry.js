'use strict';
// The existing temporary-Perk assignment/mirror resolver owns expiration.
// Add the next-two-Gym End Shopping boundary and its ordinary lifecycle inverse.
function settle(game, previous, patch) {
  const s=game.state,timing=require('./provisional-declaration-runtime');
  if (!previous || previous.series!==s.series || Number(previous.gym)!==Number(s.gym)
    || timing.phaseFor(s)!=='shop' || timing.phaseStateRecord(previous)?.flowState==='endGym'
    || timing.phaseStateRecord(s)?.flowState!=='endGym') return;
  const rules=require('./temporary-vending-rules');
  const expiring=(s.perkSystem?.assignments || []).filter(a=>a.status==='active' && (a.dualCitizenship && rules.elapsed(s,a)>=2 || a.alterEgoOverlay && rules.elapsed(s,a)>=0));
  if (!expiring.length) return;
  const before={assignments:structuredClone(s.perkSystem.assignments),perks:s.players.map(p=>structuredClone(p.perks || []))};
  for (const a of expiring) a.status='expired';
  rules.applyDue(s);
  (patch.arena ||= []).push({path:['perkSystem','assignments'],entityId:'',before:before.assignments,after:structuredClone(s.perkSystem.assignments)});
  s.players.forEach((p,index)=>{
    if(!require('node:util').isDeepStrictEqual(before.perks[index],p.perks || []))patch.arena.push({path:['players',index,'perks'],entityId:p.id,before:before.perks[index],after:structuredClone(p.perks)});
  });
  patch.copiedPerkExpiries=expiring.map(a=>a.id);
}
module.exports={settle};
