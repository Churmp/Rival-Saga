'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const authority=require('./room-authority.js');
function execute(game,userId,c,now){
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId)return fail(401,'Sign in to use Legacy Access.');
  if(!c||typeof c!=='object'||Array.isArray(c))return fail(400,'Invalid Legacy command.');
  if(!authority.controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Trainer account can use Legacy Access.');
  if(!['initialize','start','random','direct','transfer','choose'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','requestId','expectedVersion','clientId','pokemonId','outgoingId'].includes(k))||![c.playerId,c.requestId].every(v=>typeof v==='string'&&v.trim()&&v.length<=160))return fail(400,'Invalid Legacy command.');
  if(['direct','transfer','choose'].includes(c.command)&&!(typeof c.pokemonId==='string'&&c.pokemonId.length&&c.pokemonId.length<=160))return fail(400,'A Pokémon identity is required.');
  if(c.command==='transfer'&&!(typeof c.outgoingId==='string'&&c.outgoingId.length&&c.outgoingId.length<=160))return fail(400,'An outgoing Battle Box identity is required.');
  const fingerprint=JSON.stringify([c.command,c.playerId,c.pokemonId||'',c.outgoingId||'']),prior=game.legacyReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
  if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload before entering Legacy Access.');
  const next=structuredClone(game);
  try{if(c.command==='initialize')require('./legacy-initialize.js').apply(next,c.playerId,now);else if(c.command==='start')require('./legacy-visit.js').start(next,c.playerId,now);else require('./legacy-services.js').apply(next,c,now);}catch(error){return fail(409,error.message);}
  (next.legacyReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function snapshotConflict(game,incoming){
  if(!game.state)return '';
  if(!equal(game.state.legacyBoxInitializations||{},incoming.legacyBoxInitializations||{}))return 'Battle Box initialization requires its server command.';
  const priorRecords=game.state.pokemonRecords||[],newRecords=incoming.pokemonRecords||[];
  const protectedIds=new Set([...priorRecords,...newRecords].filter(p=>p.legacyPool).map(p=>p.id));
  for(const d of game.undoFoundation?.decisions||[])if(d.type==='undoLegacyService')for(const p of d.after.pokemon)protectedIds.add(p.id);
  for(const id of protectedIds){
    const a=priorRecords.filter(p=>p.id===id),b=newRecords.filter(p=>p.id===id);
    if(a.length!==1||b.length!==1||['trainerId','rosterType','status','legacyPool'].some(k=>!equal(a[0][k],b[0][k])))return 'Legacy roster membership requires server commands.';
  }
  const old=game.state.actionServiceSessions||[],next=incoming.actionServiceSessions||[];
  const ids=new Set([...old,...next].filter(v=>v.locationId==='legacy-access').map(v=>v.id));
  for(const id of ids){
    const a=old.filter(v=>v.id===id),b=next.filter(v=>v.id===id);
    if(a.length!==1||b.length!==1||!equal(a[0],b[0]))return 'Legacy visits require server commands.';
    const linked=s=>{const g=Object.values(s.actionPhaseState?.selections||{}).find(g=>g.series===a[0].series&&Number(g.gym)===Number(a[0].gym));return {visit:g?.playerVisits?.[a[0].playerId]?.find(v=>v.id===a[0].actionVisitId),operation:g?.actionOperations?.find(o=>o.visitId===a[0].actionVisitId)};};
    if(!equal(linked(game.state),linked(incoming)))return 'Legacy Action records require server commands.';
  }
  return '';
}
module.exports={execute,snapshotConflict};
