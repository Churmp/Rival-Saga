'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util'),context=require('./team-rule-context.js');
function referenced(value,id,state){if(value?.series&&value?.gym&&(value.series!==state.series||Number(value.gym)!==Number(state.gym)))return false;if(!value||typeof value!=='object')return false;if(value.pokemonRecordId===id||value.rosterInstanceId===id)return true;return Object.values(value).some(child=>referenced(child,id,state));}
function execute(game,userId,c,now){
 if(c?.command==='repair-add')return require('./roster-repair.js').execute(game,userId,c,now);
 if(c?.command==='evolve')return require('./roster-evolution.js').execute(game,userId,c,now);
 const fail=(status,error)=>({ok:false,status,error});if(!userId)return fail(401,'Sign in to update your roster.');if(!require('./room-authority.js').controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Trainer account can release its Pokémon.');
 if(c.command!=='release'||Object.keys(c).some(k=>!['command','playerId','pokemonId','requestId','expectedVersion','clientId'].includes(k))||![c.playerId,c.pokemonId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160))return fail(400,'Invalid roster command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.pokemonId]),receipt=game.rosterReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload before changing your roster.');
 const next=structuredClone(game),s=next.state,pokemon=s.pokemonRecords?.find(p=>p.id===c.pokemonId&&p.trainerId===c.playerId);
 if(!pokemon||['Released','Removed'].includes(pokemon.status)||pokemon.rental||pokemon.reserved||pokemon.teamLocked||pokemon.breederStatus?.status||pokemon.dragonDenStatus?.status||pokemon.silphCoStatus?.status)return fail(409,'This Pokémon is unavailable for release.');
 const gymKey=require('./private-gameplay-delivery.js').gymKey(s);
 if([s.teambuilder,s.battleTeams?.[gymKey],next.serverLockedTeams?.[gymKey]].some(v=>referenced(v,pokemon.id,s)))return fail(409,'Remove this Pokémon from team selections before releasing it.');
 const before=structuredClone(pokemon),id=randomUUID(),phase=require('./provisional-declaration-runtime.js').phaseFor(s);
 Object.assign(pokemon,{status:'Released',rosterType:'Released',releasedSeries:s.series,releasedGym:Number(s.gym),releasedAt:now,releaseReason:'Roster release'});
 const entry={id:randomUUID(),pokemonId:pokemon.id,pokemonName:pokemon.name,trainerId:pokemon.trainerId,action:'Released',series:s.series,gym:Number(s.gym),notes:'Released from roster',timestamp:now};(pokemon.log||=[]).unshift(entry);(s.pokemonLog||=[]).unshift(entry);context.syncOwnershipLists(s,c.playerId);
 (s.log||=[]).unshift({id,playerId:c.playerId,player:s.players.find(p=>p.id===c.playerId).name,action:'pokemon',category:'pokemon',type:'roster-release',item:'Released '+pokemon.name,series:s.series,gym:s.gym,phase,timestamp:now,undoable:true,undoData:{actionType:'undoRosterRelease',playerId:c.playerId}});
 (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoRosterRelease',playerId:c.playerId,pokemonId:pokemon.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',before,after:structuredClone(pokemon),entry});
 (next.rosterReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){return !equal(game.state.pokemonRecords?.find(p=>p.id===d.pokemonId),d.after)||!equal(game.state.pokemonLog?.find(e=>e.id===d.entry.id),d.entry)?'Undo later changes to this Pokémon first.':'';}
function reverse(game,d){const s=game.state;s.pokemonRecords[s.pokemonRecords.findIndex(p=>p.id===d.pokemonId)]=structuredClone(d.before);s.pokemonLog=s.pokemonLog.filter(e=>e.id!==d.entry.id);context.syncOwnershipLists(s,d.playerId);}
// A shared browser save cannot create or reverse a roster release. Recovery
// commands and host undo change the authoritative record before the next save.
function snapshotConflict(game,incoming){
 if(!game.state)return '';
 const before=game.state?.pokemonRecords||[],after=incoming?.pokemonRecords||[];
 if(require('./room-authority.js').linked(game)&&game.state.players?.length&&after.some(p=>!before.some(old=>old.id===p.id)))return 'Adding Pokémon requires a server acquisition or host roster correction.';
 const released=p=>p?.status==='Released'&&p.releaseReason==='Roster release';
 const fields=['trainerId','status','rosterType','releasedSeries','releasedGym','releasedAt','releaseReason'];
 // Committed species changes are made by evolution/reveal commands, never
 // by a shared snapshot. Temporary battle overlays are a separate lifecycle.
 if(require('./room-authority.js').linked(game))for(const old of before){
  const matches=after.filter(p=>p.id===old.id);
  if(matches.length>1)return 'Duplicate Pokémon identities are not allowed.';
  if(!matches.length)return 'Removing Pokémon records requires an authorized server action or undo.';
  const next=matches[0],species=p=>String(p.currentSpecies||p.name||'');
  if(species(old)!==species(next)||String(next.name||next.currentSpecies||'')!==species(old))return 'Committed Pokémon species changes require server evolution commands.';
 }
 const ids=new Set([...before,...after].filter(released).map(p=>p.id));
 for(const id of ids){
  const old=before.filter(p=>p.id===id),next=after.filter(p=>p.id===id);
  if(old.length!==1||next.length!==1||fields.some(k=>!equal(old[0][k],next[0][k])))return 'Roster releases and recovery must use their server commands.';
 }
 return '';
}
module.exports={execute,reason,reverse,snapshotConflict,referenced};
