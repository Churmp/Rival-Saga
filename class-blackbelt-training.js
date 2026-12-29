'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const history=require('./completed-battle-targets'),classes=require('./class-ability-source');
const teams=require('./team-rule-context'),effects=require('./token-control-effects'),identity=require('./pokemon-identity');
const kinds=['priority-training','limit-break-training'];
const label=kind=>kind==='priority-training'?'Priority Training':'Limit Break Training';
const uses=s=>s.blackbeltTrainingUses||[];
const current=(s,r,id,kind)=>r.playerId===id&&r.kind===kind&&r.series===s.series&&Number(r.gym)===Number(s.gym);

function context(game,playerId,kind,copy){
  const s=game.state,source=copy||classes.forAbility(s,playerId,'blackbelt.'+kind);
  if(!source?.record||require('./provisional-declaration-runtime').phaseFor(s)!=='battle-results')return null;
  const completed=history.completionCandidate(game,s.series,s.gym);
  if(!completed.ok||!equal(completed.source,game.latestCompletedBattleTargets))return null;
  const brought=new Set((s.battleRecords||[]).filter(b=>completed.source.battleRecordIds.includes(b.id))
    .flatMap(b=>[1,2].flatMap(side=>b[`player${side}Id`]===playerId?(b[`player${side}Pokemon`]||[]).map(p=>p.pokemonId):[])));
  const records=[...(s.pokemonRecords||[]),...teams.rentals(s)];
  const pokemon=teams.battleRoster(s,playerId).filter(p=>brought.has(p.id)&&records.filter(q=>q.id===p.id).length===1);
  return {source,pokemon,sourceId:history.sourceId(completed.source)};
}
function priorityMoves(s,pokemon){
  const data=require('./pokemon-build-data').moves;
  return require('./frontier-training-commands').options(s,pokemon,{id:'move-injection',reward:'move'})
    .filter(m=>Number(data[identity.teambuilderDataKey(m.name)]?.priority)>0)
    .map(m=>({name:m.name,type:data[identity.teambuilderDataKey(m.name)]?.type||'',description:data[identity.teambuilderDataKey(m.name)]?.shortDesc||''}))
    .sort((a,b)=>a.name.localeCompare(b.name));
}
function limitReason(s,p){
  const options={series:s.series,gym:Number(s.gym),phase:'battle-results',seriesOrder:s.seriesOrder};
  if(effects.rosterAmnestyReason(s))return 'Roster Amnesty prevents the required Restrict.';
  const rule=teams.globalRule(s,p.currentSpecies||p.name,identity,s.seriesOrder||[]);
  if(rule?.status==='Restricted'||p.ruleStatus==='Restricted'||effects.battleLegality(s,p,p.currentSpecies||p.name,options).restricted)return 'This Pokémon is already Restricted.';
  if(effects.pokemonHasRestrictImmunity(s,p,options))return 'This Pokémon cannot pay the required Restrict.';
  return '';
}
function view(game,playerId){
  const s=game.state,available=kinds.filter(kind=>classes.forAbility(s,playerId,'blackbelt.'+kind));
  const c=available.length&&context(game,playerId,available[0]);if(!c||!c.pokemon.length)return null;
  const abilities=available.filter(kind=>!uses(s).some(r=>current(s,r,playerId,kind))).map(kind=>({kind,name:label(kind),
    pokemon:c.pokemon.map(p=>({pokemonId:p.id,...(kind==='priority-training'?{moves:priorityMoves(s,p)}:{blocked:limitReason(s,p)})}))}));
  return abilities.length?{playerId,sourceId:c.sourceId,abilities,paydayCost:require('./payday-costs').quote(s,{payerId:playerId}).reduce((n,r)=>n+r.amount,0)}:null;
}
function checkpoint(s,id,pokemonId){return structuredClone({pokemon:pokemonId?teams.findPokemon(s,pokemonId):null,
  statuses:(s.lingeringStatuses||[]).filter(r=>r.sourceEffectId===id),use:uses(s).find(r=>r.id===id)||null});}
function execute(game,userId,c,now=new Date().toISOString(),copy){
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!userId)return fail('Sign in before choosing training.',401);
  if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only this Trainer may choose their training.',403);
  if(c.command!=='blackbelt-training'||!kinds.includes(c.kind)||!['train','skip'].includes(c.choice)||typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail('Choose training or skip this ability for the Gym.',400);
  const fingerprint=JSON.stringify([c.playerId,c.kind,c.choice,c.pokemonId||'',c.move||'']);
  const prior=(game.blackbeltTrainingReceipts||[]).find(r=>r.userId===userId&&r.requestId===c.requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request belongs to another training choice.');
  if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail('Refresh before choosing training.');
  const ctx=context(game,c.playerId,c.kind,copy);
  if(!ctx||uses(game.state).some(r=>current(game.state,r,c.playerId,c.kind)))return fail('This training is not available for the current completed Battle Phase.');
  if(require('./provisional-declaration-runtime').blockingActivity(game.state))return fail('Finish the pending interaction first.');
  const original=ctx.pokemon.find(p=>p.id===c.pokemonId);let move;
  if(c.choice==='train'){
    if(!original)return fail('Choose an owned Pokémon brought to this Battle Phase.');
    if(c.kind==='priority-training'){
      move=priorityMoves(game.state,original).find(m=>m.name===c.move)?.name;
      if(!move)return fail('Choose a legal priority move.');
    }else {const blocked=limitReason(game.state,original);if(blocked)return fail(blocked);}
  }
  const id='blackbelt-training:'+randomUUID(),pokemonId=c.choice==='train'?original.id:'';
  const next={...game,state:{...game.state,players:(game.state.players||[]).map(p=>({...p})),
    pokemonRecords:(game.state.pokemonRecords||[]).map(p=>p.id===pokemonId?structuredClone(p):p),
    lingeringStatuses:[...(game.state.lingeringStatuses||[])],blackbeltTrainingUses:[...uses(game.state)],log:[...(game.state.log||[])]},
    undoFoundation:{...(game.undoFoundation||{requests:[],receipts:[]}),decisions:[...(game.undoFoundation?.decisions||[])]},
    blackbeltTrainingReceipts:[...(game.blackbeltTrainingReceipts||[])]};
  let s=next.state;const before=checkpoint(s,id,pokemonId),changes=[];let payment;
  try{
    if(pokemonId){
      payment=require('./payday-costs').commit(next,{payerId:c.playerId,paymentId:'payday:'+id,sourceEffectId:id},now);
      const p=teams.findPokemon(s,pokemonId),rental=!s.pokemonRecords.some(p=>p.id===pokemonId);
      if(c.kind==='limit-break-training'){
        const restriction=effects.createInstanceRestriction(rental?{...s,pokemonRecords:[...s.pokemonRecords,p]}:s,{id:'restrict:'+id,name:'Limit Break Training',sourceType:'class',sourceEffectId:id,
          actorPlayerId:c.playerId,targetPlayerId:c.playerId,targetPokemonId:p.id,targetPokemonName:p.name,selectedRosterInstanceIds:[p.id],
          duration:'Through next Gym',durationGyms:2,payload:{voluntaryTrainingCost:true}},
          {series:s.series,gym:Number(s.gym),phase:'battle-results',seriesOrder:s.seriesOrder,now});
        if(restriction.result!=='resolved')throw Error(restriction.reason);
        restriction.status.persistsAcrossSeries=true;
      }
      const grant={id:'buff:'+id,sourceType:'blackbelt-training',sourceName:label(c.kind),sourceEffectId:id,
        sourcePlayerId:c.playerId,pokemonRecordId:p.id,classInstanceId:ctx.source.instanceId,classSourceKind:ctx.source.kind,
        duration:'permanent',status:'active',clearable:true,series:s.series,gym:Number(s.gym),createdAt:now,
        ...(move?{type:'moveGrant',mode:'specific-moves',moveNames:[move],sourceLabel:label(c.kind),label:`Priority Training: ${move}`}:
          {type:'evCapBonus',amount:252,label:'Limit Break Training +252 EV capacity',requiresClass:ctx.source.className})};
      changes.push({pokemonId,rental,add:[grant],remove:[],hadBuffs:Object.hasOwn(p,'effectBuffs')});
      s=next.state=require('./perk-party-levels').apply(s,changes);
    }
  }catch(error){return fail(error.message);}
  s.blackbeltTrainingUses.push({id,playerId:c.playerId,kind:c.kind,choice:c.choice,pokemonId,move:move||'',series:s.series,gym:Number(s.gym),
    classInstanceId:ctx.source.instanceId,classSourceKind:ctx.source.kind,historicalBattleSourceId:ctx.sourceId,decidedAt:now});
  s.log.unshift({id,type:'blackbelt-training',action:'class',category:'classes',playerId:c.playerId,playerIds:[c.playerId],series:s.series,gym:s.gym,phase:'battle-results',timestamp:now,undoable:true,
    item:pokemonId?`${original.name} · ${label(c.kind)}: ${move||'+252 EV capacity; Restricted through next Gym'}.`:`Skipped ${label(c.kind)} for this Gym.`});
  next.undoFoundation.decisions.push({id,type:'undoBlackbeltTraining',playerId:c.playerId,pokemonId,series:s.series,gym:Number(s.gym),status:'available',
    historicalBattleSourceId:ctx.sourceId,before,after:checkpoint(s,id,pokemonId),paydayPaymentId:payment?.id||''});
  require('./trainer-coin-progress').captureCustomizationChanges(s,next.undoFoundation.decisions.at(-1),changes,now);
  try{require('./perk-tax-collector').recordDevelopment(next,changes,next.undoFoundation.decisions.at(-1),now);
    require('./class-copy-customization').captureChanges(next,changes,now);}
  catch(error){return fail(error.message);}
  next.blackbeltTrainingReceipts.push({userId,requestId:c.requestId,fingerprint});next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function reason(game,d){
  const s=game.state;
  if(s.series!==d.series||Number(s.gym)!==d.gym||require('./provisional-declaration-runtime').phaseFor(s)!=='battle-results'
    ||history.sourceId(game.latestCompletedBattleTargets)!==d.historicalBattleSourceId||!equal(checkpoint(s,d.id,d.pokemonId),d.after))return 'Undo later changes to this Pokémon or Battle Phase before correcting training.';
  return d.paydayPaymentId?require('./payday-costs').undoReason(game,d.paydayPaymentId):'';
}
function reverse(game,d){
  let s=game.state;
  if(d.pokemonId){
    const p=teams.findPokemon(s,d.pokemonId);
    s=game.state=require('./perk-party-levels').apply(s,[{pokemonId:d.pokemonId,rental:!s.pokemonRecords.some(p=>p.id===d.pokemonId),
      add:structuredClone(d.before.pokemon.effectBuffs||[]),remove:(p.effectBuffs||[]).map((buff,index)=>({buff,index}))}]);
    if(!Object.hasOwn(d.before.pokemon,'effectBuffs'))delete teams.findPokemon(s,d.pokemonId).effectBuffs;
  }
  s.lingeringStatuses=(s.lingeringStatuses||[]).filter(r=>r.sourceEffectId!==d.id).concat(structuredClone(d.before.statuses));
  s.blackbeltTrainingUses=uses(s).filter(r=>r.id!==d.id);
  if(d.paydayPaymentId){const r=require('./payday-costs').reverse(game,d.paydayPaymentId);s.players=r.state.players;s.moneyLedger=r.state.moneyLedger;game.paydayPaymentReceipts=r.paydayPaymentReceipts;}
}
function snapshotConflict(game,incoming){
  const previous=game.state||{};
  if(!equal(uses(previous),uses(incoming)))return 'Blackbelt training decisions require their server command.';
  const grants=s=>[...(s.pokemonRecords||[]),...teams.rentals(s)].flatMap(p=>(p.effectBuffs||[]).filter(b=>b.sourceType==='blackbelt-training').map(b=>[p.id,b]));
  const statuses=s=>(s.lingeringStatuses||[]).filter(r=>r.payload?.voluntaryTrainingCost);
  if(!equal(grants(previous),grants(incoming))||!equal(statuses(previous),statuses(incoming)))return 'Blackbelt development requires authoritative training, effect resolution or host undo.';
  return '';
}
module.exports={context,view,execute,reason,reverse,snapshotConflict,priorityMoves,limitReason};
