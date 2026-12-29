'use strict';
const effects=require('./token-control-effects');
const catalog=require('./token-effect-contract');
const {nextGym}=require('./victory-road-risk-settlement');
const {isDeepStrictEqual:equal}=require('node:util');
const kinds=['pokemon','item','tm','token'];

// This restriction requires a following Gym in the same Series.
function dueGym(state){
  return Number(state.gym)===9?null:nextGym(state,state);
}
function timing(due){
  return {series:due.series,gym:due.gym,status:'active',durationGyms:1};
}

function candidates(state,playerId,actorId){
  const player=state.players.find(p=>p.id===playerId);
  const result={pokemon:[],item:[],tm:[],token:[]};
  if(!player)return result;
  for(const p of require('./team-rule-context').activeRoster(state,playerId)){
    if(p.id&&state.pokemonRecords.filter(other=>other.id===p.id).length===1&&!effects.safeHavenProtects(state,p.id,actorId))
      result.pokemon.push({id:p.id,name:p.nickname||p.currentSpecies||p.name});
  }
  if(effects.opposingPlayerEffectReason(state,actorId,playerId))return result;
  const counts=new Map();
  for(const owner of state.players)for(const item of owner.inventory||[])counts.set(item.id,(counts.get(item.id)||0)+1);
  for(const item of player.inventory||[]){
    if(!item.id||counts.get(item.id)!==1||item.inventoryCategoryContainer||item.consumed||item.retired||
      ['destroyed','removed','consumed','expired'].includes(item.status)||!(Number(item.quantity??1)>0))continue;
    const kind=effects.inventoryResourceCategory(item).toLowerCase()||
      (/^tm-/i.test(item.catalogId||'')?'tm':(item.type==='TOKEN'||catalog.inventoryDefinitionFor(item))?'token':'');
    if(kind)result[kind].push({id:item.id,name:item.name||item.moveName||'Unknown resource',...(Number(item.quantity)>=2?{multiple:true}:{})});
  }
  return result;
}

function selection(game,ownerId,targetId,choice,context=require('./class-paralysis-bounty').context(game,ownerId,'engineer.fully-paralyzed'),extra){
  const win=context?.defeated.find(row=>row.playerId===targetId);
  if(!win)throw Error('Choose a Trainer you defeated this Gym.');
  const due=dueGym(game.state);
  if(!due)throw Error('Fully Paralyzed requires another Gym in this Series.');
  const pool=candidates(game.state,targetId,ownerId);
  if(!choice||typeof choice!=='object'||Array.isArray(choice)||Object.keys(choice).some(k=>!kinds.includes(k)))throw Error('Choose available resources.');
  const selected={};
  for(const kind of kinds){
    if(!pool[kind].length&&!choice[kind])continue;
    if(!pool[kind].some(entry=>entry.id===choice[kind]))throw Error('Choose one available '+kind+' from the defeated Trainer.');
    selected[kind]=choice[kind];
  }
  if(extra&&!canAdd(pool,selected,extra))throw Error('Choose a different eligible resource for Dirty Tricks.');
  return {ownerId,targetId,selected,...(extra?{extra}:{}),due,battleRecordId:win.battleRecordId,historicalBattleSourceId:context.sourceId,classInstanceId:context.source.instanceId};
}

function canAdd(pool,selected,{kind,id}){
  return kinds.includes(kind)&&pool[kind].some(row=>row.id===id&&(selected[kind]!==id||row.multiple));
}

// Keep a surviving extra copy independent of a missing original, including on a second delay.
function retained(plan,pool){
  const {extra,...base}=plan;
  const selected=Object.fromEntries(Object.entries(plan.selected).filter(([kind,id])=>pool[kind].some(row=>row.id===id)));
  return {...base,selected,...(extra&&canAdd(pool,selected,extra)?{extra}:{})};
}
function pokemonIds(plan){
  return [plan.selected.pokemon,plan.extra?.kind==='pokemon'&&plan.extra.id].filter(Boolean);
}

// The defensive resolver supplies only the surviving inventory targets here.
// Pokémon restrictions have their own protection and team-submission contract.
function resourceStatuses(plan,applicationId,survivingKinds){
  if(!applicationId||!Array.isArray(survivingKinds))throw Error('Missing resolved Fully Paralyzed application.');
  const rows=['item','tm','token'].filter(kind=>plan.selected[kind]).map(kind=>({kind,id:plan.selected[kind]}));
  if(plan.extra&&plan.extra.kind!=='pokemon')rows.push({...plan.extra,extra:true});
  return rows.filter(row=>survivingKinds.includes(row.kind)).map(({kind,id,extra})=>({
    id:'fully-paralyzed:'+applicationId+':'+kind+(extra?':extra':''),type:'fully-paralyzed-resource',name:'Fully Paralyzed',
    sourceType:'class',sourceEffectId:applicationId,actorPlayerId:plan.ownerId,targetPlayerId:plan.targetId,
    ...timing(plan.due),
    payload:{kind,resourceId:id,useSeries:plan.due.series,useGym:plan.due.gym}
  }));
}

// Used after the ordinary response chain, when only the trainer's inventory
// portion remains. A missing copy is never replaced by another of the same name.
function resolveInventory(state,plan,applicationId,choices={},now=new Date().toISOString()){
  const {pokemon,...inventory}=plan.selected;
  return resolveSelected(state,{...plan,selected:inventory,extra:plan.extra?.kind==='pokemon'?undefined:plan.extra},applicationId,choices,now);
}

function resolveSelected(state,plan,applicationId,choices={},now=new Date().toISOString()){
  if(typeof applicationId!=='string'||!applicationId.trim())throw Error('A verified Fully Paralyzed source is required.');
  const previous=state.lingeringStatuses||[];
  if(previous.some(s=>isParalysisStatus(s)&&s.sourceEffectId===applicationId))
    throw Error('This Fully Paralyzed application already resolved.');
  const pool=candidates(state,plan.targetId,plan.ownerId);
  plan=retained(plan,pool);
  const resources=resourceStatuses(plan,applicationId,['item','tm','token']);
  const threats=[];
  for(const pokemonId of pokemonIds(plan))if(!effects.pokemonHasVeteranProtection(state,state.pokemonRecords.find(p=>p.id===pokemonId)))
    threats.push({trainerId:plan.targetId,pokemonId});
  if(resources.length)threats.push({trainerId:plan.targetId});
  if(!threats.length)return {state,patch:{statuses:[],presence:[]}};
  const working={...state,lingeringStatuses:structuredClone(previous)};
  const counter=require('./class-presence-counter');
  const before=counter.snapshots(state);
  const defense=require('./universal-defense').resolve(working,{
    effect:{effectType:'fully-paralyzed',sourceEffectId:applicationId,sourcePlayerId:plan.ownerId},
    threats,offerRosterPresence:true,choices:{guardian:choices.guardian,presence:choices.rosterPresence},
    options:{state:working,series:state.series,gym:state.gym,seriesOrder:state.seriesOrder,now}
  });
  if(defense.pending)return defense;
  const saved=choices.savedTrainerIds?.has(plan.targetId);
  if(defense.remaining.some(t=>!t.pokemonId)){
    let protectedIds;
    try{protectedIds=require('./class-presence-choice').protectPlayers(working,[plan.targetId],choices.presence);}
    catch(error){if(error.presencePending)return {kind:'presence',pending:error.presencePending};throw error;}
    if(!saved&&!protectedIds.length)working.lingeringStatuses.push(...resources);
  }
  for(const {pokemonId} of defense.remaining)if(!saved&&pokemonId)working.lingeringStatuses.push({
    id:'fully-paralyzed:'+applicationId+':pokemon'+(pokemonId===plan.selected.pokemon?'':':extra'),type:'fully-paralyzed-pokemon',name:'Fully Paralyzed',
    targetPokemonId:pokemonId,targetPlayerId:plan.targetId,actorPlayerId:plan.ownerId,sourceEffectId:applicationId,sourceType:'class',
    ...timing(plan.due)
  });
  const statuses=working.lingeringStatuses.flatMap(after=>{
    const original=previous.find(row=>row.id===after.id);
    return equal(original,after)?[]:[{id:after.id,before:structuredClone(original)||null,after:structuredClone(after)}];
  });
  return {state:working,patch:{statuses,presence:counter.patches(working,before),hadStatuses:Object.hasOwn(state,'lingeringStatuses')}};
}

function inventoryUndoReason(state,patch){
  const counter=require('./class-presence-counter');
  return patch.statuses.some(change=>!equal(state.lingeringStatuses?.find(row=>row.id===change.id),change.after))||
    patch.presence.some(row=>!counter.matches(state,row))?'Undo later protection or Fully Paralyzed changes first.':'';
}
function undoInventory(state,patch){
  const reason=inventoryUndoReason(state,patch);
  if(reason)throw Error(reason);
  const next={...state};
  if(patch.statuses.length){
    const changes=new Map(patch.statuses.map(row=>[row.id,row]));
    next.lingeringStatuses=state.lingeringStatuses.flatMap(row=>{
      const change=changes.get(row.id);
      return change?(change.before?[structuredClone(change.before)]:[]):[row];
    });
    if(!patch.hadStatuses&&!next.lingeringStatuses.length)delete next.lingeringStatuses;
  }
  for(const row of patch.presence)require('./class-presence-counter').restore(next,row);
  return next;
}

function isParalysisStatus(row){return row.type==='fully-paralyzed-resource'||row.type==='fully-paralyzed-pokemon';}
function verify(game,event){
  const source=game.fullyParalyzedDeclarations?.[event.id];
  if(event.sourceType!=='class-activation'||event.payload.classAbility!=='fully-paralyzed'||
    event.payload.tokenId!=='fully-paralyzed'||!source||source.activityId!==event.id||
    source.playerId!==event.actorPlayerId||source.series!==event.series||source.gym!==Number(event.gym)||
    Boolean(event.payload.dirtyTricks)!==Boolean(source.infamy||source.dirtyTricks))
    throw Error('The Fully Paralyzed declaration could not be verified.');
  if(event.payload.teleportReturn || source.originalActivityId){
    if(!source.originalActivityId || !event.payload.teleportReturn ||
      require('./referee-teleport').consumptionEventId(game,event)!==source.originalActivityId)
      throw Error('The delayed Fully Paralyzed declaration could not be verified.');
  }
  return source;
}

// The verified Teleport record identifies the previous declaration, including
// a previous return. A second delay can never regain an already skipped copy.
function prepareReturn(game,record,activityId){
  const source=game.fullyParalyzedDeclarations?.[record.parentEffect.id];
  if(!source || (source.originalActivityId || source.activityId)!==record.consumptionEventId)
    throw Error('Missing original Fully Paralyzed selections.');
  const state=game.state,due=dueGym(state);
  if(!due)return {ok:false,reason:'There is no following Gym for Fully Paralyzed.'};
  const plans=source.plans.map(plan=>{
    const pool=candidates(state,plan.targetId,plan.ownerId);
    return {...retained(plan,pool),due};
  });
  if(!plans.some(p=>p.extra||Object.keys(p.selected).length))return {ok:false,reason:'None of the originally selected resources remain eligible.'};
  return {ok:true,source:{activityId,originalActivityId:record.consumptionEventId,playerId:source.playerId,
    series:state.series,gym:Number(state.gym),plans,...(source.infamy||source.dirtyTricks?{dirtyTricks:true}:{})}};
}

function resolveDeclaration(game,state,event,now,savedTrainerIds){
  const answers=Object.entries(event.payload.scopedPresenceChoices||{});
  const choicesFor=scope=>Object.fromEntries(answers.filter(([,row])=>row[scope]).map(([id,row])=>[id,row[scope]]));
  const result=require('./class-fully-paralyzed-command').settle({...game,state},event.id,{
    savedTrainerIds,guardian:event.payload.guardianChoices,rosterPresence:choicesFor('roster'),presence:choicesFor('inventory')
  },now);
  if(result.kind==='guardian')return {result:'guardianChoice',guardianChoice:result.pending};
  if(result.kind==='presence'){
    const pending=result.pending;
    return {result:'presenceChoice',pending:{...pending,presenceScope:pending.pokemonIds?'roster':'inventory',
      initialCount:require('./class-presence-counter').offer(state,pending.playerId).count}};
  }
  if(state===game.state)game.fullyParalyzedDeclarations=result.game.fullyParalyzedDeclarations;
  Object.assign(state,result.game.state);
  const patches=result.game.fullyParalyzedDeclarations[event.id].settlement.patches;
  const affectedPlayerIds=patches.flatMap(p=>p.statuses.filter(row=>isParalysisStatus(row.after)).map(row=>row.after.targetPlayerId));
  return {result:'resolved',reason:'Fully Paralyzed resolved for the selected resources.',affectedPlayerIds:[...new Set(affectedPlayerIds)],statusIds:patches.flatMap(p=>p.statuses.map(row=>row.id))};
}
function snapshotConflict(previous,incoming){
  const statuses=s=>(s.lingeringStatuses||[]).filter(isParalysisStatus);
  return equal(statuses(previous),statuses(incoming))?'':'Fully Paralyzed restrictions require authoritative resolution or undo.';
}
module.exports={dueGym,candidates,selection,pokemonIds,resourceStatuses,resolveInventory,resolveSelected,inventoryUndoReason,undoInventory,snapshotConflict,verify,prepareReturn,resolveDeclaration};
