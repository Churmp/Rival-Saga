'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util'),context=require('./team-rule-context.js');
function referenced(value,id,state){if(value?.series&&value?.gym&&(value.series!==state.series||Number(value.gym)!==Number(state.gym)))return false;if(!value||typeof value!=='object')return false;if(value.pokemonRecordId===id||value.rosterInstanceId===id)return true;return Object.values(value).some(child=>referenced(child,id,state));}
function execute(game,userId,c,now){
 if(c?.command==='acquisition-bonus')return require('./class-bonus-choice').execute(game,userId,c,now);
 if(c?.command==='contingency-protocol')return require('./class-contingency-protocol').execute(game,userId,c,now);
 if(['acquisition-harvest','acquisition-flock'].includes(c?.command))return require('./acquisition-reward-choices').execute(game,userId,c,now);
 if(c?.command==='shelter-response')return require('./class-shelter-release').respond(game,userId,c,now,commitRelease);
 if(c?.command==='shelter-tm')return require('./class-rescue-shelter').chooseTmCommand(game,userId,c,now);
 if(c?.command==='repair-add')return require('./roster-repair.js').execute(game,userId,c,now);
 if(c?.command==='evolve')return require('./roster-evolution.js').execute(game,userId,c,now);
 const fail=(status,error)=>({ok:false,status,error});if(!userId)return fail(401,'Sign in to update your roster.');if(!require('./room-authority.js').gameplayTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Trainer account can release its Pokémon.');
 if(!['buyback','catch-release','graduate-research','family-memory'].includes(c.command))return fail(400,'Invalid roster command.');
 return require('./class-actor-roles').execute(game,userId,c,now,commitRelease);
}
function releaseTarget(game,playerId,pokemonId){
 const s=game.state,matches=(s.pokemonRecords||[]).filter(p=>p.id===pokemonId);
 const pokemon=matches.length===1&&matches[0];
 if(pokemon?.fusionHistory?.instantGym===s.series+':G'+Number(s.gym))throw Error('The Instant Fusion Host is released automatically at Gym End.');
 require('./perk-goated').assertMovable(s,pokemonId);
 if(pokemon?.paintedCopy)throw Error('A Painted Pokémon cannot be released.');
 if(!pokemon||pokemon.trainerId!==playerId||['Released','Removed'].includes(pokemon.status)||pokemon.rental||pokemon.reserved||pokemon.teamLocked||pokemon.breederStatus?.status||pokemon.dragonDenStatus?.status||pokemon.silphCoStatus?.status)throw Error('This Pokémon is unavailable for release.');
 const gymKey=require('./private-gameplay-delivery.js').gymKey(s);
 if([s.teambuilder,s.battleTeams?.[gymKey],game.serverLockedTeams?.[gymKey]].some(v=>referenced(v,pokemon.id,s)))throw Error('Remove this Pokémon from team selections before releasing it.');
 return pokemon;
}
function forceRelease(game,userId,playerId,pokemonId,requestId,now){
 if(!userId||require('./room-authority').ownerId(game)!==userId)return {ok:false,status:403,error:'Only the room host can force a release.'};
 return commitRelease(game,userId,{command:'force-release',playerId,pokemonId,requestId,expectedVersion:game.version},now);
}
// Called only after the performance dispatcher revalidates the live offer.
// Keep the copy permission out of the client command and normal Role spending.
function copyRelease(game,userId,c,now,source){
 if(!source?.record||!['graduate-research','family-memory'].includes(c.command)||
    !require('./room-authority').gameplayTrainerIds(game,userId).includes(c.playerId))
   return {ok:false,status:403,error:'Only the assigned Trainer may copy a release.'};
 return commitRelease(game,userId,c,now,false,source);
}
function commitRelease(game,userId,c,now,resuming=false,copySource){
 const fail=(status,error)=>({ok:false,status,error});
 const memory=c.command==='family-memory';
 if(Object.keys(c).some(k=>!['command','playerId','pokemonId','requestId','expectedVersion','clientId',...(memory?['recipientId']:[])].includes(k))||![c.playerId,c.pokemonId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160))return fail(400,'Invalid roster command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.pokemonId,...(memory?[c.recipientId]:[])]),receipt=game.rosterReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload before changing your roster.');
 const next=structuredClone(game),s=next.state,forced=c.command==='force-release';
 let pokemon,memoryChoice,memoryPatch;
 try{if(memory){memoryChoice=require('./class-family-memory').validate(next,c.playerId,c.pokemonId,c.recipientId,resuming?.shelterSourceId,copySource);pokemon=s.pokemonRecords.find(p=>p.id===c.pokemonId);}else pokemon=releaseTarget(next,c.playerId,c.pokemonId);}catch(error){return fail(409,error.message);}
 const before=structuredClone(pokemon),id=randomUUID(),phase=require('./provisional-declaration-runtime.js').phaseFor(s);
 const research=c.command==='graduate-research';
 let cash=null,graduateUse=null;
 if(!forced){
  if(require('./provisional-declaration-runtime.js').blockingActivity(s)) return fail(409,'Finish the pending gameplay operation before releasing for cash.');
  try{const market=require('./modifier-roster-market');const releaseState=resuming?.shelterSourceId?require('./class-shelter-release').releaseContext(next,resuming.shelterSourceId):s;
   if(research)require('./class-graduate-research').validate(s,pokemon,resuming?.shelterSourceId,copySource);
   const terms=research||memory?null:market.releaseTerms(releaseState,pokemon,c.command);
   if(!resuming&&require('./class-shelter-release').open(next,c,pokemon,userId,fingerprint,now,memory?{recipientId:c.recipientId,substituteId:memoryChoice.substituteId}:undefined))return {ok:true,game:next};
   if(research)graduateUse=require('./class-graduate-research').record(s,pokemon,id,true);
   else if(memory)memoryPatch=require('./class-family-memory').grant(next,memoryChoice,id,c.recipientId,now);
   else cash=market.payRelease(s,pokemon,terms,now);}catch(error){return fail(409,error.message);}
 }
 Object.assign(pokemon,{status:'Released',rosterType:'Released',releasedSeries:s.series,releasedGym:Number(s.gym),releasedAt:now,releaseReason:forced?'Host forced release':'Roster release'});
 if(Object.hasOwn(pokemon,'rosterStatus'))pokemon.rosterStatus='released';
 if(cash||research||memory)pokemon.releasedByEffectId=id;
 const entry={id:randomUUID(),pokemonId:pokemon.id,pokemonName:pokemon.name,trainerId:pokemon.trainerId,action:'Released',series:s.series,gym:Number(s.gym),notes:forced?'Released by the room host':'Released from roster',timestamp:now};(pokemon.log||=[]).unshift(entry);(s.pokemonLog||=[]).unshift(entry);context.syncOwnershipLists(s,c.playerId);
 (s.log||=[]).unshift({id,playerId:c.playerId,player:s.players.find(p=>p.id===c.playerId).name,action:'pokemon',category:'pokemon',type:'roster-release',item:'Released '+pokemon.name+(cash?' · '+cash.sourceLabel+' $'+cash.amount:''),series:s.series,gym:s.gym,phase,timestamp:now,undoable:true,undoData:{actionType:'undoRosterRelease',playerId:c.playerId}});
 if(research)s.log[0].item='Graduate Research: released '+pokemon.name+' for next Gym’s first-slot move.';
 if(memory)s.log[0].item='Family Memory: released '+pokemon.name+' to pass its move and Ability access to '+s.pokemonRecords.find(p=>p.id===c.recipientId).name+'.';
 const vultureOffer=!forced && require('./perk-vulture').openForOwner(next,id,c.playerId,pokemon.id,now);
 (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoRosterRelease',playerId:c.playerId,pokemonId:pokemon.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',before,after:structuredClone(pokemon),entry,...(forced?{hostReleasePhase:phase||s.phase||'start'}:{}),...(cash?{cash}:{}),...(vultureOffer?{vultureOffer}:{}),...(c.command==='catch-release' && cash.acquisitionId===pokemon.routeEncounterMetadata?.acquisitionId ? {resultId:pokemon.routeEncounterMetadata.resultId} : {})});
 if(memoryPatch)next.undoFoundation.decisions.at(-1).memoryPatch=memoryPatch;
 if(graduateUse)next.undoFoundation.decisions.at(-1).graduateUse=graduateUse;
 if(!forced)require('./class-cold-storage').attach(next,next.undoFoundation.decisions.at(-1),[before],now);
 if(memoryPatch){
  try{
   const tax=require('./perk-tax-collector').collect(next,[{pokemonId:memoryPatch.recipientId,applicationId:memoryPatch.id,effectName:'Family Memory'}],now);
   if(tax)next.undoFoundation.decisions.at(-1).taxCollector=tax;
  }catch(error){return fail(409,error.message);}
 }
 (next.rosterReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function initializedReleasePhase(state,d){
 // Older rooms acquire their first phase history entry when the browser saves.
 if(!d.hostReleasePhase||Object.keys(d.phaseState||{}).length)return false;
 const phase=require('./provisional-declaration-runtime').phaseStateRecord(state);
 return phase?.currentPhase===d.hostReleasePhase && !phase.flowStateUpdatedAt &&
   phase.phaseHistory?.length===1 && phase.phaseHistory[0].phase===d.hostReleasePhase && !phase.phaseHistory[0].completedAt;
}
function reason(game,d){
 if(d.memoryPatch){const why=require('./class-family-memory').reason(game,d.memoryPatch);if(why)return why;}
 if(d.graduateUse && !equal(game.state.graduateResearchUses?.find(r=>r.id===d.id),d.graduateUse))return 'Restore the Graduate Research reward before undoing its release.';
 const storage=require('./class-cold-storage').sourceReason(game,d);if(storage)return storage;
 if(d.vultureOffer){
  try{require('./perk-vulture').withoutOffer(game,d.vultureOffer);}catch(error){return error.message;}
 }
 const s=game.state,pokemon=s.pokemonRecords?.find(p=>p.id===d.pokemonId);
 if(d.hostReleasePhase&&(require('./provisional-declaration-runtime').phaseFor(s)||s.phase||'start')!==d.hostReleasePhase)return 'The phase has advanced since this decision.';
 if(d.cash&&(s.players.find(p=>p.id===d.playerId)?.balance!==d.cash.balanceAfter||!equal(s.moneyLedger?.find(row=>row.id===d.cash.id),d.cash)))return 'Undo later release balance changes first.';
 // Browser hydration can add fields to older, sparse records. A forced release
 // reverses just its own writes and retains all of those additional fields.
 const same=pokemon && (d.hostReleasePhase ? Object.keys(d.after).every(k=>equal(pokemon[k],d.after[k])) : equal(pokemon,d.after));
 return same && equal(s.pokemonLog?.find(e=>e.id===d.entry.id),d.entry)?'':'Undo later changes to this Pokémon first.';
}
function reverse(game,d){
 if(d.memoryPatch)require('./class-family-memory').reverse(game,d.memoryPatch);
 if(d.graduateUse)game.state.graduateResearchUses=game.state.graduateResearchUses.filter(r=>r.id!==d.id);
 if(d.vultureOffer)Object.assign(game,require('./perk-vulture').withoutOffer(game,d.vultureOffer));
 const s=game.state,index=s.pokemonRecords.findIndex(p=>p.id===d.pokemonId);
 if(d.hostReleasePhase){
  const pokemon=s.pokemonRecords[index];
  for(const k of Object.keys(d.after)){
   if(equal(d.before[k],d.after[k]))continue;
   if(Object.hasOwn(d.before,k))pokemon[k]=structuredClone(d.before[k]);
   else delete pokemon[k];
  }
  if(!Object.hasOwn(d.after,'rosterStatus')&&pokemon.rosterStatus==='released'){
   pokemon.rosterStatus=(pokemon.rosterType||'Active').toLowerCase();
  }
 }else s.pokemonRecords[index]=structuredClone(d.before);
 s.pokemonLog=s.pokemonLog.filter(e=>e.id!==d.entry.id);
 if(d.cash){s.players.find(p=>p.id===d.playerId).balance=d.cash.balanceBefore;s.moneyLedger=s.moneyLedger.filter(row=>row.id!==d.cash.id);}
 context.syncOwnershipLists(s,d.playerId);
}
// A shared browser save cannot create or reverse a roster release. Recovery
// commands and host undo change the authoritative record before the next save.
function snapshotConflict(game,incoming){
 const grants=s=>(s?.pokemonRecords||[]).flatMap(p=>(p.effectBuffs||[]).filter(b=>b.sourceName==='Family Memory').map(b=>[p.id,b]));
 if(!equal(grants(game.state),grants(incoming)))return 'Family Memory inheritance requires its release command or host undo.';
 const researchConflict=require('./class-graduate-research').snapshotConflict(game.state,incoming);if(researchConflict)return researchConflict;
 const choiceConflict=require('./class-cold-storage').snapshotConflict(game,incoming);if(choiceConflict)return choiceConflict;
 const storageConflict=require('./class-cold-storage-protection').snapshotConflict(game,incoming);if(storageConflict)return storageConflict;
 if(!equal(game.state?.rosterAcquisitions||[],incoming.rosterAcquisitions||[]))return 'Acquisition history requires an authoritative roster command.';
 const fieldWork=s=>(s?.moneyLedger||[]).filter(row=>row.sourceType==='field-work');
 if(!equal(fieldWork(game.state),fieldWork(incoming)))return 'Field Work payments require an acquisition command.';
 if(!game.state)return '';
 const protocol=s=>(s.interactionEvents||[]).filter(e=>e.payload?.protocolPending||e.payload?.protocolPasses).map(e=>[e.id,e.payload.protocolPending,e.payload.protocolPasses]);
 if(!equal(protocol(game.state),protocol(incoming)))return 'Contingency Protocol choices require the Referee.';
 if(require('./class-rescue-shelter').snapshotConflict(game.state,incoming))return 'Rescue Shelter records require server commands.';
 const buybacks=s=>(s.moneyLedger||[]).filter(row=>row.sourceType==='modifier-buyback');
 if(!equal(buybacks(game.state),buybacks(incoming)))return 'Buyback payments require server commands.';
 const before=game.state?.pokemonRecords||[],after=incoming?.pokemonRecords||[];
 if(require('./room-authority.js').linked(game)&&game.state.players?.length&&after.some(p=>!before.some(old=>old.id===p.id)))return 'Adding Pokémon requires a server acquisition or host roster correction.';
 const released=p=>p?.status==='Released'&&(['Roster release','Host forced release','Ability Hex'].includes(p.releaseReason)||
   (typeof p.releaseReason==='string'&&p.releaseReason.endsWith(' Type Package')&&
    require('./class-type-package').hasPackage(p.releaseReason.slice(0,-' Type Package'.length))));
 const fields=['trainerId','status','rosterType','releasedSeries','releasedGym','releasedAt','releaseReason','releasedByEffectId'];
 // Committed species changes are made by evolution/reveal commands, never
 // by a shared snapshot. Temporary battle overlays are a separate lifecycle.
 const {acquisitionGym}=require('./modifier-party-history');
 if(require('./room-authority.js').linked(game))for(const old of before){
  const matches=after.filter(p=>p.id===old.id);
  if(matches.length>1)return 'Duplicate Pokémon identities are not allowed.';
  if(!matches.length)return 'Removing Pokémon records requires an authorized server action or undo.';
  if(!equal(old.catchReleaseOffer,matches[0].catchReleaseOffer))return 'Catch & Release offers require server acquisition commands.';
  const next=matches[0],species=p=>String(p.currentSpecies||p.name||'');
  if(old.status!=='Released'&&old.rosterType!=='Released'&&(next.status==='Released'||next.rosterType==='Released'))return 'Releasing a Pokémon requires an authorized server action.';
  if(species(old)!==species(next)||String(next.name||next.currentSpecies||'')!==species(old))return 'Committed Pokémon species changes require server evolution commands.';
  const lockFields=['seriesEvolutionLockSpeciesId','seriesEvolutionLockSpeciesName','seriesEvolutionLockSeriesId','seriesEvolutionLockCreatedAt'];
  if(lockFields.some(field=>String(old[field]||'')!==String(next[field]||'')) ||
    (old.seriesEvolutionLockSpeciesId && (old.seriesStartSpecies!==next.seriesStartSpecies || old.acquiredSpeciesName!==next.acquiredSpeciesName)))
    return 'Evolution paths require an authoritative acquisition or Series change.';
  if(!equal(acquisitionGym(old),acquisitionGym(next)))return 'Pokémon acquisition history requires a server command.';
 }
 const ids=new Set([...before,...after].filter(released).map(p=>p.id));
 for(const id of ids){
  const old=before.filter(p=>p.id===id),next=after.filter(p=>p.id===id);
  if(old.length!==1||next.length!==1||fields.some(k=>!equal(old[0][k],next[0][k])))return 'Roster releases and recovery must use their server commands.';
 }
 return '';
}
module.exports={execute,copyRelease,forceRelease,releaseTarget,initializedReleasePhase,reason,reverse:(game,d)=>{reverse(game,d);if(d.coldStorageAwards?.length)require('./class-cold-storage').reverseSource(game,d);},snapshotConflict,referenced};
