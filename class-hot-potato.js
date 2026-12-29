'use strict';
const priority=require('./referee-priority');
const timing=require('./provisional-declaration-runtime');
const kind='hot-potato';

function replacements(game,event,playerId){
  const s=game.state,p=event.payload;
  if(require('./class-prop-juggle').isProp(event))return require('./class-prop-juggle').redirects(game,event,playerId);
  if(event.sourceType!=='token-use'||p.responsesAllowed===false||p.tokenId==='purge-curse'||
    timing.phaseFor(s)!=='battle'||timing.phaseStateRecord(s)?.battlePhase?.substep!=='sabotage')return [];
  const multi=(p.tokenId==='foresight-curse'&&!p.mysticForesightInstanceId)||p.tokenId==='haze-curse'||require('./class-rookie-response').pairedRoster(p);
  const ids=multi?p.targetPokemonIds:[p.targetPokemonId];
  const owned=s.pokemonRecords?.filter(m=>m.trainerId===playerId&&ids?.includes(m.id))||[];
  if(!owned.length||(!multi&&p.targetPlayerId&&p.targetPlayerId!==playerId))return [];
  const options=require('./class-rookie-response').targets(game,event,{hotPotato:true}).filter(t=>!t.trainer&&!ids.includes(t.id));
  if(!multi)return options;
  return owned.flatMap(m=>options.filter(t=>{
    if(p.tokenId!=='haze-curse')return true;
    const other=s.pokemonRecords.find(row=>row.id!==m.id&&ids.includes(row.id));
    const key=require('./token-control-effects').defaultSpeciesKey;
    return !other||key(other.name||other.currentSpecies)!==key(t.name);
  }).map(t=>({...t,originalId:m.id})));
}
function offer(game,event,playerId,takeoverSource){
  const s=game.state;
  if(event?.status!=='open'||event.series!==s.series||Number(event.gym)!==Number(s.gym))return;
  const source=takeoverSource||require('./class-ability-source').forAbility(s,playerId,'juggler.hot-potato');
  if(!source||s.interactionEvents.some(e=>e.series===s.series&&Number(e.gym)===Number(s.gym)&&
    e.responses?.some(r=>r.source==='class'&&r.classAbility===kind&&[r.playerId,r.actorCopy?.originalPlayerId].includes(playerId))))return;
  const step=priority.currentInteractionPromptStep(event);
  if(takeoverSource){
    const r=step.response;
    if(step.kind!=='response'||r?.classAbility!==kind||r.actorCopy||r.playerId===playerId||r.serverResolution)return;
    try{require('./class-rookie-response').verified(game,step);}catch{return;}
  }else if(step.kind!=='event')return;
  if(priority.ensureInteractionPromptPriority({...event,promptPriority:structuredClone(event.promptPriority||{})},step,s).currentPriorityPlayerId!==playerId)return;
  const options=replacements(game,event,playerId);
  if(!options.length)return;
  if(options[0].blind)return {activityId:event.id,promptId:step.id,playerId,classInstanceId:source.instanceId,options,
    name:options[0].originalName,originals:[{id:options[0].originalId,name:options[0].originalName}]};
  const mon=s.pokemonRecords.find(p=>p.id===event.payload.targetPokemonId);
  const originals=s.pokemonRecords.filter(m=>options.some(t=>t.originalId===m.id)).map(m=>({id:m.id,name:m.currentSpecies||m.name}));
  return {activityId:event.id,promptId:step.id,playerId,classInstanceId:source.instanceId,originals,name:originals.length?'your Pokémon':mon.currentSpecies||mon.name,options};
}
function redirect(game,event,response,data){
  const target=replacements(game,event,response.playerId).find(t=>t.id===response.replacementId&&(t.originalId||event.payload.targetPokemonId)===response.originalId);
  if(!target)return 'Hot Potato could not redirect the effect. The original target remains.';
  if(target.blind){
    const saved=game.undoFoundation.decisions.find(d=>d.id==='declare:'+response.id&&d.status==='available')?.propRedirect;
    if(!require('node:util').isDeepStrictEqual(saved,require('./class-prop-juggle').bind(game.state,target)))return 'The replacement slot changed. The original target remains.';
    data.propSlotId=target.id;
    data.hotPotatoRecipientId=target.owner;
    return 'Hot Potato redirected Prop Juggle to '+target.ownerName+' · '+target.name+'.';
  }
  if(target.originalId){
    for(const field of ['targetPokemonIds','selectedRosterInstanceIds','affectedRosterInstanceIds']){
      if(event.payload[field])event.payload[field]=event.payload[field].map(id=>id===target.originalId?target.id:id);
    }
    event.payload.targetPokemonId=event.payload.targetPokemonIds[0];
    require('./class-rookie-response').syncRosterOwners(game.state,event);
  }else{
    Object.assign(event.payload,require('./class-rookie-response').targetPatch(event.payload,target,false));
    event.targetPlayerId=target.owner;
  }
  data.hotPotatoRecipientId=target.owner;
  return 'Hot Potato redirected '+event.payload.tokenName+' to '+target.name+'.';
}
module.exports={offer,redirect};
