'use strict';
const effects=require('./token-control-effects');
function execute(game,userId,input,now=new Date().toISOString(),continuing=false) {
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId)return fail(401,'Sign in to decide whether to keep your trapped Pokémon.');
  if(!require('./room-authority').controlledTrainerIds(game,userId).includes(input.playerId))return fail(403,'Only this Pokémon’s Trainer may decide.');
  if(input.command!=='spider-web-end'||!['keep','release'].includes(input.choice)
    ||typeof input.sourceStatusId!=='string'||!input.sourceStatusId||typeof input.requestId!=='string'||!input.requestId.trim()||input.requestId.length>160)return fail(400,'Choose Keep or Release for one exact Spider Web.');
  const fingerprint=JSON.stringify(['spider-web-end',input.playerId,input.sourceStatusId,input.choice]);
  const receipt=(game.arenaTrapChoiceReceipts||[]).find(r=>r.userId===userId&&r.requestId===input.requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'This request already belongs to another choice.');
  if(!Number.isInteger(input.expectedVersion)||input.expectedVersion!==game.version)return fail(409,'The game changed. Reload before choosing.');
  if(game.state.interactionEvents?.some(e=>['vulture-choice','rescue-shelter-choice','class-cold-storage'].includes(e.sourceType)&&e.status==='open'))return fail(409,'Finish the pending release recovery or Cold Storage choice first.');
  const matches=(game.state.lingeringStatuses||[]).filter(s=>s.id===input.sourceStatusId);
  if(matches.length!==1||!effects.pendingSpiderWebEndChoices(game.state,input.playerId).includes(matches[0]))return fail(409,'This end-of-Battle-Phase choice is no longer pending.');
  const status=matches[0],records=(game.state.pokemonRecords||[]).filter(p=>p.id===status.targetPokemonId);
  if(records.length!==1)return fail(409,'The trapped Pokémon identity needs repair.');
  if(!(game.state.interactionEvents||[]).some(e=>e.id===status.sourceEffectId&&e.status==='resolved'))return fail(409,'The resolved Spider Web source is unavailable.');
  const next=structuredClone(game),s=next.state,chosen=s.lingeringStatuses.find(row=>row.id===status.id);
  const tokenId=`spider-release:${status.id}`;
  if(input.choice==='release') {
    if(require('./perk-runtime').linkedAssignment(s,records[0].id))return fail(409,'Call Of The Goated prevents this release.');
    if(records[0].paintedCopy)return fail(409,'A Painted Pokémon cannot be released for an Extra Encounter Token.');
    if(s.players.some(p=>(p.inventory||[]).some(i=>i.id===tokenId)))return fail(409,'The release reward already exists.');
    if(!continuing&&require('./class-shelter-release').open(next,input,records[0],userId,fingerprint,now,{sourceStatusId:status.id,userId}))return {ok:true,game:next};
    effects.releaseExactRosterInstance(s,status.targetPokemonId,{sourceEffectId:tokenId,releasedAt:now,reason:'Roster release'});
    require('./team-rule-context').syncOwnershipLists(s,input.playerId);
    (s.players.find(p=>p.id===input.playerId).inventory||=[]).unshift({id:tokenId,canonicalId:'extra-encounter-token',tokenDefinitionId:'extra-encounter-token',name:'Extra Encounter Token',type:'TOKEN',tokenType:'encounter',tier:'Encounter',source:'Spider Web release',sourceStatusId:status.id,acquiredAt:now});
  }
  chosen.payload.endChoice={choice:input.choice,playerId:input.playerId,decidedAt:now,tokenId:input.choice==='release'?tokenId:''};
  const entry={id:`spider-end:${input.requestId}`,type:'spider-web-end',action:'pokemon',category:'pokemon',
    item:input.choice==='release'?`Released ${records[0].name} for an Extra Encounter Token.`:`Kept ${records[0].name} after Spider Web.`,
    playerIds:[input.playerId],linkedEventId:status.sourceEffectId,responseId:'spider-web-end',series:s.series,gym:s.gym,timestamp:now,undoable:true};
  (s.log||=[]).unshift(entry);
  const offer=input.choice==='release'&&require('./perk-vulture').openForOwner(next,tokenId,input.playerId,status.targetPokemonId,now);
  const coldSource={id:entry.id,playerId:input.playerId};
  if(input.choice==='release')require('./class-cold-storage').attach(next,coldSource,records,now);
  const decision=require('./referee-resolution-undo').capture(game,next,entry);
  if(coldSource.coldStorageAwards)decision.coldStorageAwards=coldSource.coldStorageAwards;
  if(offer)decision.vultureOffer=offer;
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(decision);
  if(!continuing)(next.arenaTrapChoiceReceipts||=[]).push({userId,requestId:input.requestId,fingerprint});next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function checkShelter(game,start){
  const source=start.boundary.source;
  if(!effects.pendingSpiderWebEndChoices(game.state,source.playerId).some(row=>row.id===start.continuation.sourceStatusId&&row.targetPokemonId===source.pokemonId)){
    throw Error('Restore the original Spider Web release choice first.');
  }
}
function resumeShelter(game,start,now){
  const {playerId}=start.boundary.source,{sourceStatusId,userId}=start.continuation;
  return execute(game,userId,{command:'spider-web-end',choice:'release',playerId,sourceStatusId,
    requestId:require('node:crypto').randomUUID(),expectedVersion:game.version},now,true);
}
module.exports={execute,checkShelter,resumeShelter};
