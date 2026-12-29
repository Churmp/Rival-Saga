'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const rules=require('./class-ability-hex');
const classes=require('./class-ability-source');
const roster=require('./team-rule-context');
const effects=require('./token-control-effects');
const timing=require('./provisional-declaration-runtime');
const declarations=require('./perk-referee-declaration');
const sage=require('./class-sage-sabotage');
const sanctuary=require('./class-sage');
const shelter=require('./class-shelter-release');
const {pokemonRuleKey:key}=require('./pokemon-identity');
const dex=new Map(Object.values(require('./pokemon-build-data').pokemon).map(p=>[key(p.displayName),p]));
const ability='ability-hex',abilityId='hex-maniac.ability-hex',tokenId='ability-hex-curse';
const isRoot=e=>e?.sourceType==='class-activation'&&e.payload?.classAbility===ability;
const history=g=>g.undoFoundation?.decisions||[];
const declaration=(g,id)=>history(g).find(d=>d.type==='undoAbilityHex'&&d.activityId===id&&d.status==='available');
function spent(game,id){
  return history(game).some(d=>d.status==='available'&&sage.key(d)===sage.key(game.state)&&
    ((d.hexUse||d.type==='undoAbilityHex')&&d.playerId===id||d.type==='undoAbilityHex'&&d.takeover?.playerId===id));
}
function material(game,id,pid){
  const p=require('./roster-commands').releaseTarget(game,id,pid);
  const types=dex.get(key(p.currentSpecies||p.name))?.types||[];
  if(!effects.activeRosterEligibility(game.state,p).ok||p.classLease||!(types.includes('Ghost')||types.includes('Bug')))
    throw Error('Choose three different active Ghost or Bug Pokémon eligible for Release.');
  return p;
}
function offer(game,id,copy=false,takeover=false){
  const s=game.state;
  if(!sage.sabotage(s)||spent(game,id)||(!copy&&!classes.forAbility(s,id,abilityId))||
    !takeover&&(sage.pending(game)||game.martyrdomWindow||timing.blockingActivity(s,require('./interaction-situation-lifecycle').isBlocking)))return;
  const materials=takeover?[]:roster.activeRoster(s,id).flatMap(p=>{
    try{material(game,id,p.id);}catch{return [];}
    return [{id:p.id,name:p.nickname||p.currentSpecies||p.name}];
  });
  if(takeover||materials.length>=3)return {playerId:id,materials,abilities:rules.abilities,takeover};
}
function selection(c){
  const species=typeof c.speciesName==='string'&&dex.get(key(c.speciesName));
  if(!species||!rules.abilities.includes(c.forcedAbility))throw Error('Choose a Pokémon species and an Ability.');
  return {speciesName:species.displayName,forcedAbility:c.forcedAbility};
}
const message=pick=>'Respond to Ability Hex · '+pick.speciesName+' · '+pick.forcedAbility;
function execute(game,userId,c,now=new Date().toISOString(),copy){
  const {playerId,requestId,materialIds}=c;
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Choose your own Trainer.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160||!Array.isArray(materialIds)||materialIds.length!==3||
    new Set(materialIds).size!==3||materialIds.some(id=>typeof id!=='string'||!id))return fail('Choose exactly three different Pokémon.',400);
  const fingerprint=JSON.stringify([ability,playerId,materialIds,c.speciesName,c.forcedAbility]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('This request has already been used.');
  if(c.expectedVersion!==game.version||!offer(game,playerId,!!copy))return fail('Refresh the Sabotage choices before declaring Ability Hex.');
  try{
    const pick=selection(c);
    for(const id of materialIds)material(game,playerId,id);
    const next=structuredClone(game);
    const source=copy||classes.forAbility(game.state,playerId,abilityId);
    const cost={id:ability+':'+randomUUID(),playerId,instanceId:source.instanceId,materialIds:[...materialIds],pick,rescued:[]};
    const quote=sanctuary.quote(next.state,playerId,targets(next.state,playerId,pick),c.sanctuaryIds);
    if(quote.error)return {...fail(quote.error),sanctuaryQuote:quote.sanctuaryQuote};
    if(quote.fees)cost.sanctuaryIds=quote.fees.map(p=>p.id);
    proceed(next,cost,0,userId,now);
    const first=history(next)[history(game).length];
    first.hexUse=true;
    (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
    next.version=game.version+1;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(e){return fail(e.message);}
}
// Route each fixed material through the existing voluntary-release window.
// A successful claim cancels the Curse, never the remaining Release costs.
function proceed(game,cost,index,userId,now){
  const {id,playerId,materialIds,pick,rescued}=cost,s=game.state;
  if(!sage.sabotage(s))throw Error('Return to the original Sabotage before settling the Release.');
  for(let i=index;i<3;i++){
    const mon=material(game,playerId,materialIds[i]);
    if(shelter.open(game,{command:ability,requestId:randomUUID()},mon,userId,id,now,
      {hex:structuredClone(cost),nextMaterial:i+1,userId}))return;
  }
  const donors=materialIds.filter(pid=>!rescued.includes(pid)).map(pid=>material(game,playerId,pid));
  const paid=releaseMaterials(s,cost,donors,'Ability Hex',now);
  const names=donors.map(p=>p.nickname||p.currentSpecies||p.name).join(', ');
  const summary='Ability Hex · '+pick.speciesName+' · '+pick.forcedAbility+' · Released '+(names||'none');
  if(donors.length===3){
    const selection=targets(s,playerId,pick);
    const payment=sanctuary.commit(s,playerId,id,selection,cost.sanctuaryIds,now);
    if(payment.error)throw Error(payment.error);
    if(payment.rows)cost.sageRows=payment.rows;
    declarations.publishInSourceWindow(game,{activityId:id,playerId},null,{title:'Ability Hex',tokenId,tokenName:'Ability Hex',
      sourceType:'class-activation',logType:ability,undoType:'undoAbilityHex',summary:payment.summary?summary+' · '+payment.summary:summary,message:message(pick),
      payload:{classAbility:ability,...pick,...(cost.quick?{actorCopy:cost.quick}:{})}},now);
    const e=s.interactionEvents.find(e=>e.id===id);
    sage.declare(game,e,{id:tokenId,family:'Curse'},selection.owners);
  }else{
    const entry={id:'declare:'+id,playerIds:[playerId],action:'class',category:'classes',type:ability,
      item:summary+' · Rescue Shelter interrupted the Curse. Gym use spent.',undoable:true,timestamp:now};
    (s.log||=[]).unshift(entry);
    (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id:entry.id,type:'undoAbilityHex',
      status:'available',series:s.series,gym:s.gym,playerId,activityId:id});
  }
  attachMaterials(game,cost,paid,now);
}
function releaseMaterials(s,cost,donors,label,now){
  const owner=s.players.find(p=>p.id===cost.playerId);
  const before=structuredClone(donors),owned=ownership(owner);
  for(const p of donors){
    effects.releaseExactRosterInstance(s,p.id,{sourceEffectId:cost.id,releasedAt:now,reason:label});
    if(Object.hasOwn(p,'rosterStatus'))p.rosterStatus='released';
  }
  roster.syncOwnershipLists(s,cost.playerId);
  return {before,owned,ownedAfter:ownership(owner),after:structuredClone(donors)};
}
function attachMaterials(game,cost,paid,now){
  const {id,playerId}=cost,{before,after:donors}=paid;
  const d=history(game).at(-1);
  Object.assign(d,{cost,...paid});
  if(donors.length){
    d.vultureOffer=require('./perk-vulture').open(game,{id,playerId,backupSaveOwnerId:playerId},donors.map(p=>p.id),now);
    require('./class-cold-storage').attach(game,d,before,now);
  }
}
function ownership(owner){
  return Object.fromEntries(['pokemon','pokemonIds'].filter(k=>Object.hasOwn(owner,k)).map(k=>[k,structuredClone(owner[k])]));
}
function matching(s,pick){
  return s.players.flatMap(p=>roster.activeRoster(s,p.id)).filter(p=>key(p.name||p.currentSpecies)===key(pick.speciesName)&&effects.activeRosterEligibility(s,p).ok);
}
function targets(s,user,pick){
  const owners=matching(s,pick).map(p=>p.trainerId);
  return {owners,negative:owners.some(id=>id!==user)};
}
function verify(game,event){
  const d=declaration(game,require('./referee-teleport').consumptionEventId(game,event));
  const pick=d?.takeover?.pick||d?.cost.pick;
  if(!d||!isRoot(event)||event.payload.tokenId!==tokenId||d.after.length!==3||d.cost.rescued.length||
    (d.takeover||d).playerId!==event.actorPlayerId||event.payload.speciesName!==pick.speciesName||
    event.payload.forcedAbility!==pick.forcedAbility||event.payload.consumptionRecordId)
    throw Error('Restore the original Ability Hex declaration and its three Releases.');
  return d;
}
function reason(game,d){
  if(!sage.sabotage(game.state)||sage.key(d)!==sage.key(game.state))return 'Return to the original Sabotage first.';
  const event=game.state.interactionEvents.find(e=>e.id===d.activityId);
  if(d.takeover||d.after.length===d.cost.materialIds.length&&(event?.status!=='open'||event.responses?.length)||
      game.sageIntercessions?.some(r=>r.sourceId===d.activityId&&r.choiceId))return 'Undo later responses and choices first.';
  const payment=sanctuary.reason(game.state,d.cost.sageRows);if(payment)return payment;
  if(d.coldStorageAwards?.length){
    const why=require('./class-cold-storage').sourceReason(game,d);if(why)return why;
  }
  if(d.vultureOffer)try{require('./perk-vulture').withoutOffer(game,d.vultureOffer);}catch(e){return e.message;}
  const owner=game.state.players.find(p=>p.id===d.playerId);
  if(!owner||!equal(ownership(owner),d.ownedAfter))return 'Undo later roster changes before restoring the Release cost.';
  if(d.after.some(p=>!equal(game.state.pokemonRecords.find(r=>r.id===p.id),p)))return 'Undo recovery or later changes to the released Pokémon first.';
  return '';
}
function reverse(game,d){
  if(d.coldStorageAwards?.length)require('./class-cold-storage').reverseSource(game,d);
  if(d.vultureOffer)Object.assign(game,require('./perk-vulture').withoutOffer(game,d.vultureOffer));
  sanctuary.reverse(game.state,d.cost.sageRows);
  declarations.remove(game,d.activityId);
  if(game.sageIntercessions)game.sageIntercessions=game.sageIntercessions.filter(r=>r.sourceId!==d.activityId);
  const s=game.state,owner=s.players.find(p=>p.id===d.playerId);
  for(const p of d.before)s.pokemonRecords[s.pokemonRecords.findIndex(r=>r.id===p.id)]=structuredClone(p);
  for(const k of ['pokemon','pokemonIds'])delete owner[k];
  Object.assign(owner,structuredClone(d.owned));
}
module.exports={spent,isRoot,offer,selection,message,material,execute,proceed,declaration,matching,targets,verify,reason,reverse,tokenId,abilityId,releaseMaterials,attachMaterials};
