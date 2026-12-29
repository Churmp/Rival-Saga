"use strict";
// Current audited native Type Vision packages; no ownership or durable discovery mutation.
const packages=require('./class-type-package');
function residentIds(state,route,playerId){
 const types=new Set(packages.active(state,playerId).flatMap(rule=>[rule.primary,rule.secondary]));
 if(!types.size)return [];
 return (route?.residents||[]).filter(r=>r.permanent!==false&&(r.types||[]).some(type=>types.has(type))).map(r=>r.residentId);
}
function known(state,route,playerId){return [...new Set([...(route?.publicDiscoveryResidentIds||[]),...(route?.privateKnowledgeByPlayerId?.[playerId]||[]),...residentIds(state,route,playerId)])];}
module.exports={residentIds,known,hasPackage:packages.hasPackage,packageTypes:packages.packageTypes};
