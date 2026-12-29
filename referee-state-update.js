(function(){
'use strict';
const arrayKeys=new Set(['classCompensationPayouts','interactionEvents','players','log','tokenConsumptions','transactions','tokenActivations','lingeringStatuses','effectAuditRecords','effectOperations','moneyLedger']);
const safeKey=key=>!['__proto__','constructor','prototype'].includes(key);
function ids(rows){if(!Array.isArray(rows)||rows.some(row=>!row||typeof row.id!=='string'||!row.id))return null;const keys=rows.map(row=>row.id);return new Set(keys).size===keys.length?keys:null;}
function create(before,after,project,{unchanged=()=>false}={}){
 const equal=require('node:util').isDeepStrictEqual,oldFragment={},newFragment={},arrays={};
 // Route projections depend on the current roster; use full reconciliation when
 // that dependency changes, even if the route source itself did not change.
 if(!unchanged(before,after,'pokemonRecords')&&!equal(before.pokemonRecords,after.pokemonRecords))return null;
 for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
  if(!safeKey(key)||unchanged(before,after,key)||equal(before[key],after[key]))continue;
  const oldIds=arrayKeys.has(key)?ids(before[key]):null,newIds=arrayKeys.has(key)?ids(after[key]):null;
  if(oldIds&&newIds){
   const oldById=new Map(before[key].map(row=>[row.id,row]));
   newFragment[key]=after[key].filter(row=>!equal(oldById.get(row.id),row));
   oldFragment[key]=before[key].filter(row=>newFragment[key].some(next=>next.id===row.id));
   arrays[key]={before:oldIds,after:newIds};
  }else{
   if(Object.hasOwn(before,key))oldFragment[key]=before[key];
   if(Object.hasOwn(after,key))newFragment[key]=after[key];
  }
 }
 const oldPublic=project(oldFragment),nextPublic=project(newFragment);
 for(const key of Object.keys(arrays))if(!Object.hasOwn(nextPublic,key))delete arrays[key];
 return {format:'referee-state-update-v1',values:nextPublic,remove:Object.keys(oldPublic).filter(key=>!Object.hasOwn(nextPublic,key)),arrays};
}
function apply(state,update){
 if(!state||update?.format!=='referee-state-update-v1'||!update.values||!Array.isArray(update.remove)||!update.arrays)return null;
 const next={...state};
 for(const key of [...Object.keys(update.values),...update.remove,...Object.keys(update.arrays)])if(!safeKey(key))return null;
 for(const [key,value] of Object.entries(update.values)){
  const plan=update.arrays[key];
  if(!plan){next[key]=structuredClone(value);continue;}
  const currentIds=ids(state[key]),changedIds=ids(value);
  if(!arrayKeys.has(key)||!currentIds||!changedIds||!Array.isArray(plan.before)||!Array.isArray(plan.after)
   ||currentIds.length!==plan.before.length||currentIds.some((id,i)=>id!==plan.before[i])
   ||plan.after.some(id=>typeof id!=='string'||!id)||new Set(plan.after).size!==plan.after.length)return null;
  const byId=new Map(state[key].map(row=>[row.id,row]));
  for(const row of value){if(!plan.after.includes(row.id))return null;byId.set(row.id,structuredClone(row));}
  if(plan.after.some(id=>!byId.has(id)))return null;
  next[key]=plan.after.map(id=>byId.get(id));
 }
 for(const key of Object.keys(update.arrays))if(!Object.hasOwn(update.values,key))return null;
 for(const key of update.remove){if(Object.hasOwn(update.values,key))return null;delete next[key];}
 return next;
}
if(typeof module==='object'&&module.exports)module.exports={create,apply};else globalThis.SagaRefereeStateUpdate={apply};
})();
