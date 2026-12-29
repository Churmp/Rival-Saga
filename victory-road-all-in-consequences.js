'use strict';
const E=require('./token-control-effects'),equal=require('node:util').isDeepStrictEqual;
const curseNames=['Toxic Orb','Iron Ball','Flame Orb','Imprison','Silencing','Haze','Devolve','Inverse Candy'];
const fields=['players','pokemonRecords','lingeringStatuses','rosterLoans','moneyLedger','pokemonLog','effectOperations'];
const objects=['teambuilder','battleTeams','perkSystem','classStateByPlayerId'];
function copy(s){const out={...s};for(const k of [...fields,...objects])if(s[k]!==undefined)out[k]=['moneyLedger','pokemonLog','effectOperations'].includes(k)?[...s[k]]:structuredClone(s[k]);return out;}
function diff(before,after){const changes=[];for(const field of fields){const a=before[field]||[],b=after[field]||[];if(['moneyLedger','pokemonLog','effectOperations'].includes(field)){const added=field==='moneyLedger'?b.slice(0,b.length-a.length):b.slice(a.length);for(const row of added)changes.push({field,id:row.id,before:undefined,after:structuredClone(row)});continue;}for(const id of new Set([...a,...b].map(r=>r.id))){const old=a.find(r=>r.id===id),next=b.find(r=>r.id===id);if(!equal(old,next))changes.push({field,id,index:a.findIndex(r=>r.id===id),before:structuredClone(old),after:structuredClone(next)});}}for(const field of objects)if(!equal(before[field],after[field]))changes.push({field,whole:true,before:structuredClone(before[field]),after:structuredClone(after[field])});return {changes,absent:fields.filter(k=>before[k]===undefined)};}
function reason(s,p){return p.changes.some(c=>!equal(c.whole?s[c.field]:(s[c.field]||[]).find(r=>r.id===c.id),c.after))?'Reverse later All In consequences, transfers or spending first.':'';}
function reverse(s,p){const why=reason(s,p);if(why)throw Error(why);const out={...s};for(const c of [...p.changes].reverse()){if(c.whole){if(c.before===undefined)delete out[c.field];else out[c.field]=structuredClone(c.before);}else{const rows=[...(out[c.field]||[])],index=rows.findIndex(r=>r.id===c.id);if(c.before===undefined){if(index>=0)rows.splice(index,1);}else if(index>=0)rows[index]=structuredClone(c.before);else rows.splice(Math.max(0,c.index),0,structuredClone(c.before));out[c.field]=rows;}}for(const k of p.absent||[])if(!out[k]?.length)delete out[k];return out;}
function curse(s,record,name,now){
 const id=record.choice.pokemonId,p=s.pokemonRecords.find(p=>p.id===id),source='all-in-curse:'+record.rollId;
 const scoped={series:s.series,gym:s.gym,seriesOrder:s.seriesOrder,players:structuredClone(s.players),pokemonRecords:[structuredClone(p)],lingeringStatuses:structuredClone(s.lingeringStatuses||[]),effectOperations:[],log:[]};
 const trap=scoped.lingeringStatuses.find(e=>e.id==='all-in:'+record.rollId);if(trap)trap.payload.curseImmune=false;
 const options={series:s.series,gym:s.gym,seriesOrder:s.seriesOrder,phase:'battle-results',now,makeId:()=>require('node:crypto').randomUUID(),preEvolutionFor:require('./devolve-authority').preEvolutionFor};
 const tokenId={'Toxic Orb':'toxic-curse','Iron Ball':'iron-ball-curse','Flame Orb':'flame-curse','Imprison':'imprison-curse','Silencing':'silencing-curse','Inverse Candy':'inverse-candy'}[name];
 const input={tokenId,actorPlayerId:record.playerId,targetPokemonId:id,targetPokemonIds:[id],sourceEffectId:source,sourceTokenName:name};
 const interception=tokenId?E.interceptEffectWithSubstitute(scoped,{effectType:tokenId,isCurse:true,sourceEffectId:source,actorPlayerId:record.playerId,applicationScope:'rosterInstance',targetPokemonId:id,selectedRosterInstanceIds:[id],affectedRosterInstanceIds:[id]},options):null;
 const result=interception?.excludedRosterInstanceIds.includes(id)?{result:'noEffect'}:name==='Haze'?E.resolveHazeCurse(scoped,input,options):name==='Devolve'?E.resolveDevolveCurse(scoped,input,options):E.resolveStandardCurse(scoped,input,options);
 if(!['resolved','noEffect'].includes(result.result))throw Error(result.reason||'Incompatible Curse.');
 for(const e of scoped.lingeringStatuses.filter(e=>e.sourceEffectId===source)){e.sourceType='victory-road';e.targetPokemonId=id;e.applicationScope='rosterInstance';e.affectedRosterInstanceIds=[id];e.selectedRosterInstanceIds=[id];e.payload={...e.payload,allInBadContract:true};}
 return {pokemon:scoped.pokemonRecords[0],statuses:scoped.lingeringStatuses,operations:scoped.effectOperations};
}
function compatible(s,r){return curseNames.filter(name=>{try{curse(s,r,name,'compatibility');return true;}catch{return false;}});}
function recipients(s,r){return s.players.filter(p=>p.id!==r.playerId).map(p=>({playerId:p.id,name:p.name}));}
function apply(s,record,choices,now){
 // Built-in consequences do not offer/spend Presence; separate later harm still may.
 // Keep ordinary protections in the consequence resolvers, including Substitute.
 if(record.status!=='pending')throw Error('No pending All In consequence.');
 const before=s,next=copy(s),p=next.pokemonRecords.find(p=>p.id===record.choice.pokemonId),trap=next.lingeringStatuses.find(e=>e.id==='all-in:'+record.rollId);
 if(!p||p.trainerId!==record.playerId||p.status!=='Active'||p.rosterType!=='Active'||!trap)throw Error('Restore the committed All In Pokémon first.');
 const hostage=record.outcome==='hostage-situation';
 if(!Array.isArray(choices)||choices.length!==(hostage?1:0)||hostage&&(Object.keys(choices[0]||{}).join()!=='playerId'||!recipients(s,record).some(x=>x.playerId===choices[0].playerId)))throw Error('Choose an eligible Hostage recipient, or confirm without extra choices.');
 if(record.outcome==='sweetheart-deal')trap.payload.coveredGyms=2;
 if(record.outcome==='repo'){
  const backup=require('./perk-backup-save');
  if(backup.plan(next,[p.id]).saved.length)backup.archive(next,p,record.rollId,now);
  else{
   require('./temporary-action-transfers').clearDraftReferences(next,p);
   E.releaseExactRosterInstance(next,p.id,{sourceEffectId:record.rollId,reason:'All In: Repo',releasedAt:now});
   require('./team-rule-context').syncOwnershipLists(next,record.playerId);
  }
 }
 if(record.outcome==='signing-bonus'){
  const owner=next.players.find(p=>p.id===record.playerId),balance=owner.balance;if(!Number.isSafeInteger(balance)||!Number.isSafeInteger(balance+10000))throw Error('Invalid signing bonus balance.');const income=require('./cash-income').quote(next,owner.id,10000);owner.balance+=income.amount;
  (next.moneyLedger||=[]).unshift({...income,id:'all-in-bonus:'+record.rollId,playerId:owner.id,direction:'earn',sourceType:'victory-road',sourceEffectId:record.rollId,sourceLabel:'All In signing bonus',series:s.series,gym:s.gym,timestamp:now,balanceBefore:balance,balanceAfter:owner.balance});
 }
 if(record.outcome==='bad-contract'){
  if(!curseNames.includes(record.curseName))throw Error('Missing saved Bad Contract Curse.');trap.payload.curseImmune=false;const result=curse(next,record,record.curseName,now);next.pokemonRecords=next.pokemonRecords.map(x=>x.id===p.id?result.pokemon:x);next.lingeringStatuses=result.statuses;next.effectOperations=[...(next.effectOperations||[]),...result.operations];
 }
 if(hostage){
  
  const owner=next.players.find(t=>t.id===p.trainerId),receiver=choices[0].playerId;E.attachTransferredMoveGrants(next,p,owner,{makeId:()=>require('node:crypto').randomUUID()});require('./temporary-action-transfers').clearDraftReferences(next,p);p.trainerId=receiver;
  (next.rosterLoans||=[]).push({id:'hostage:'+record.rollId,pokemonId:p.id,originalLenderId:record.playerId,initialBorrowerId:receiver,sourceName:'Hostage Situation',sourceRewardId:record.rollId,sourceEffectId:record.rollId,awardSeries:trap.series,awardGym:trap.gym,status:'active',completedGymKeys:[],createdAt:now});
  for(const id of [record.playerId,receiver])require('./team-rule-context').syncOwnershipLists(next,id);
 }
 const entry={id:'all-in-consequence:'+record.rollId,pokemonId:p.id,trainerId:p.trainerId,action:'All In',notes:record.outcome,series:s.series,gym:s.gym,timestamp:now,sourceEffectId:record.rollId};
 (next.pokemonRecords.find(x=>x.id===p.id).log||=[]).push(entry);(next.pokemonLog||=[]).push(entry);
 return {state:next,patch:diff(before,next)};
}
module.exports={compatible,apply,reason,reverse,recipients,diff,copy};
