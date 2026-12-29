'use strict';
const equal=require('node:util').isDeepStrictEqual;
const active=(s,id)=>(s.rosterLoans||[]).some(l=>l.pokemonId===id&&l.status==='active');
function completedKeys(s,l){
 const order=s.seriesOrder||[s.series],start=order.indexOf(l.awardSeries);
 if(start<0)throw Error('Loan award Series is missing from authoritative history.');
 return [...new Set((s.gymResults||[]).filter(r=>r.finalizedAt&&!r.undone).map(r=>{
   const match=String(r.key||'').match(/^(.*):G(\d+)$/);return {series:r.series||match?.[1],gym:Number(r.gym||match?.[2])};
 }).filter(r=>order.indexOf(r.series)>=start&&r.gym>=1&&r.gym<=9&&(order.indexOf(r.series)>start||r.gym>l.awardGym))
 .sort((a,b)=>order.indexOf(a.series)-order.indexOf(b.series)||a.gym-b.gym).map(r=>r.series+':G'+r.gym))].slice(0,2);
}
function at(s,path){for(const k of path)s=Array.isArray(s)?s.find(r=>r.id===k):s?.[k];return s;}
function put(s,path,v){
 const [k,...rest]=path;
 if(Array.isArray(s)){const out=[...s],i=out.findIndex(r=>r.id===k);if(i<0){if(!rest.length&&v!==undefined)out.push(structuredClone(v));return out;}if(!rest.length&&v===undefined)out.splice(i,1);else out[i]=rest.length?put(out[i],rest,v):structuredClone(v);return out;}
 const out={...s};if(rest.length)out[k]=put(out[k],rest,v);else if(v===undefined)delete out[k];else out[k]=structuredClone(v);return out;
}
function settle(original,now){
 if(!(original.rosterLoans||[]).some(l=>l.status==='active'))return {state:original,patch:{changes:[]}};
 const state={...original},loanPokemonIds=new Set(original.rosterLoans.filter(l=>l.status==='active').map(l=>l.pokemonId));
 for(const k of ['rosterLoans','players','teambuilder','battleTeams','perkSystem','classStateByPlayerId'])if(original[k]!==undefined)state[k]=structuredClone(original[k]);
 state.pokemonRecords=(original.pokemonRecords||[]).map(p=>loanPokemonIds.has(p.id)?structuredClone(p):p);
 state.pokemonLog=[...(original.pokemonLog||[])];state.effectOperations=[...(original.effectOperations||[])];
 const effects=require('./token-control-effects');
 for(const loan of state.rosterLoans.filter(l=>l.status==='active')){
   loan.completedGymKeys=completedKeys(state,loan);loan.completedGymCount=loan.completedGymKeys.length;
   if(loan.completedGymKeys.length<2)continue;
   const rows=(state.pokemonRecords||[]).filter(p=>p.id===loan.pokemonId),owners=state.players.filter(p=>p.id===loan.originalLenderId);
   if(rows.length>1||owners.length!==1)throw Error('Loan return requires unique Pokémon and original lender identities.');
   const p=rows[0];loan.status='completed';loan.completedAt=now;loan.returnResult='unavailable';loan.finalHolderId=p?.trainerId||'';
   if(!p||p.status!=='Active'||p.rosterType!=='Active')continue;
   const old=state.players.filter(t=>t.id===p.trainerId);if(old.length!==1)throw Error('Loan holder is missing or ambiguous.');
   if(p.trainerId!==loan.originalLenderId){
     effects.attachTransferredMoveGrants(state,p,old[0],{makeId:()=>require('node:crypto').randomUUID()});
     require('./temporary-action-transfers').clearDraftReferences(state,p);
     effects.setRosterHolder(p,loan.originalLenderId);
     state.effectOperations.push({id:'loan-return:'+loan.id,sourceEffectId:loan.sourceEffectId,operationType:'transferPokemonOwnership',targetObjectId:p.id,fromPlayerId:old[0].id,toPlayerId:p.trainerId});
     for(const id of [old[0].id,p.trainerId])require('./team-rule-context').syncOwnershipLists(state,id);
   }
   loan.returnResult='returned';loan.finalHolderId=p.trainerId;
   const entry={id:'loan-return:'+loan.id,pokemonId:p.id,pokemonName:p.name,trainerId:p.trainerId,action:(loan.sourceName||'Loan Shark')+' return',series:state.series,gym:Number(state.gym),timestamp:now,sourceEffectId:loan.sourceEffectId};
   (p.log||=[]).push(entry);state.pokemonLog.push(entry);
 }
 const paths=[];
 for(const r of state.rosterLoans)paths.push(['rosterLoans',r.id]);
 for(const id of loanPokemonIds)paths.push(['pokemonRecords',id]);
 // Only new history entries belong to this payment; never scan prior history quadratically.
 for(const k of ['effectOperations','pokemonLog'])for(const r of state[k].slice((original[k]||[]).length))paths.push([k,r.id]);
 for(const p of state.players)for(const k of ['pokemon','pokemonIds','moveAccessGrants'])paths.push(['players',p.id,k]);
 for(const k of ['teambuilder','battleTeams','perkSystem','classStateByPlayerId'])paths.push([k]);
 const changes=paths.filter(p=>!equal(at(original,p),at(state,p))).map(path=>({path,before:structuredClone(at(original,path)),after:structuredClone(at(state,path))}));
 return {state,patch:{changes}};
}
function reason(s,patch){return (patch?.changes||[]).some(c=>!equal(at(s,c.path),c.after))?'Reverse later changes to loaned Pokémon or loan returns before correcting these Battle Results.':'';}
function reverse(s,patch){
 for(const c of [...(patch?.changes||[])].reverse()){
   // Older compact saves stored missing rows as null. Return history is
   // append-only and these keyed collections never contain null records.
   const addedHistory=c.path.length===2&&['effectOperations','pokemonLog'].includes(c.path[0])&&c.before===null;
   s=put(s,c.path,addedHistory?undefined:c.before);
 }
 return s;
}
module.exports={active,settle,reason,reverse};
