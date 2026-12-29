'use strict';
const perks=require('./perk-runtime');
const equal=require('node:util').isDeepStrictEqual;

// Sources supply only recoverable releases that survived their own prevention rules.
function plan(state,pokemonIds,choices={}){
  if(!pokemonIds.length)return {saved:[]};
  const groups=new Map();
  for(const id of new Set(pokemonIds)){
    const p=state.pokemonRecords.find(r=>r.id===id);
    if(!p || p.rental || perks.linkedAssignment(state,id))continue;
    if(!groups.has(p.trainerId))groups.set(p.trainerId,[]);
    groups.get(p.trainerId).push(id);
  }
  const saved=[];
  for(const [playerId,ids] of groups){
    if(!perks.backupSaveAvailable(state,playerId))continue;
    if(ids.length===1){saved.push(ids[0]);continue;}
    const selected=choices[playerId];
    if(!ids.includes(selected))return {pending:{playerId,pokemonIds:ids,count:1}};
    saved.push(selected);
  }
  return {saved};
}
function archive(state,pokemon,sourceId,now){
  require('./temporary-action-transfers').clearDraftReferences(state,pokemon);
  Object.assign(pokemon,{status:'Active',rosterType:'Legacy',rosterStatus:'legacy',legacyPool:'inactive'});
  const op={id:'backup-save:'+JSON.stringify([state.series,state.gym,pokemon.trainerId]),operationType:'backupSave',
    targetObjectId:pokemon.id,targetPlayerId:pokemon.trainerId,sourceEffectId:sourceId,series:state.series,gym:Number(state.gym),timestamp:now};
  state.effectOperations=[...(state.effectOperations||[]),op];
  require('./team-rule-context').syncOwnershipLists(state,pokemon.trainerId);
}
function execute(game,userId,input,now){
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId)return fail(401,'Sign in to choose your Pokémon.');
  if(!require('./room-authority').gameplayTrainerIds(game,userId).includes(input.playerId))return fail(403,'Only the Pokémon’s trainer can choose.');
  if(![input.activityId,input.playerId,input.requestId].every(id=>typeof id==='string'&&id.length&&id.length<=200)||
    !Array.isArray(input.pokemonIds)||input.pokemonIds.length!==1||typeof input.pokemonIds[0]!=='string')return fail(400,'Choose one Pokémon for Legacy History.');
  const fingerprint=JSON.stringify([userId,input.activityId,input.playerId,input.pokemonIds[0]]);
  const prior=game.backupSaveChoiceReceipts?.find(r=>r.id===input.requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'This request already belongs to another choice.');
  if(!Number.isInteger(input.expectedVersion)||input.expectedVersion!==game.version)return fail(409,'Refresh the current Backup Save choice.');
  const event=game.state.interactionEvents?.find(e=>e.id===input.activityId),pending=event?.payload?.backupSavePending;
  if(event?.status!=='open'||pending?.playerId!==input.playerId||!pending.pokemonIds.includes(input.pokemonIds[0]))return fail(409,'Choose one of your threatened Pokémon.');
  const result=require('./referee-resolution-command').apply(game,{activityId:event.id,promptId:'event:'+event.id,
    playerId:event.actorPlayerId,requestId:'backup-save:'+input.requestId,expectedVersion:game.version},now,{[input.playerId]:input.pokemonIds[0]});
  if(!result.ok)return result;
  if(require('./class-mass-liberation').isRoot(event)){
    if(result.resolution?.result==='backupSaveChoice' && result.resolution.pending.playerId!==input.playerId){
      const staged=result.game.state.interactionEvents.find(e=>e.id===event.id);
      (staged.payload.massBackupChoices||={})[input.playerId]=input.pokemonIds[0];
    }else if(!result.resolution?.resultData?.backupSavedPokemonIds?.includes(input.pokemonIds[0])){
      return fail(409,'The eligible releases changed. Review the choice.');
    }
  }else if(!equal(result.resolution?.resultData?.backupSavedPokemonIds,[input.pokemonIds[0]]))return fail(409,'The eligible releases changed. Review the choice.');
  result.game.backupSaveChoiceReceipts=[...(game.backupSaveChoiceReceipts||[]),{id:input.requestId,fingerprint}];
  return result;
}
module.exports={plan,archive,execute};
