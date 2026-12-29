'use strict';

const {randomInt,randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const {Dex}=require('pokemon-showdown');
const history=require('./completed-battle-targets');
const teams=require('./team-rule-context');
const classes=require('./class-ability-source');
const timing=require('./provisional-declaration-runtime');
const {currentResult}=require('./post-payout-boundary');
const sourceType='class-ruin-research';
const gymKey=s=>s.series+':G'+Number(s.gym);
const chosen=(g,id)=>(g.ruinResearchChoices||[]).find(r=>r.gymKey===gymKey(g.state)&&r.playerId===id);

function context(game,playerId){
  const s=game.state,research=classes.forAbility(s,playerId,'ruin-maniac.field-research');
  const ancient=classes.forAbility(s,playerId,'ruin-maniac.ancient-power'),source=research||ancient;
  if(!source)return null;
  const completed=history.completionCandidate(game,s.series,s.gym);
  if(!source.record||!completed.ok||!equal(completed.source,game.latestCompletedBattleTargets))
    throw Error('Restore the Ruin Maniac Class and completed Battle Party before settling research.');
  const team=s.battleTeams?.[gymKey(s)]?.[playerId];
  const ids=completed.partyByPlayer.find(r=>r.playerId===playerId)?.pokemonIds;
  if(!team?.locked||!ids)throw Error('Restore the locked Ruin Maniac Battle Party.');
  const swaps=require('./pre-battle-party-swap').confirmedSwaps(game,gymKey(s)).filter(r=>r.playerId===playerId);
  const typed=ids.filter(id=>{
    const locked=swaps.find(r=>r.outgoingId===id)?.baseline||team;
    const slots=locked.lockedSlots.filter(r=>r.pokemonRecordId===id);
    const name=slots.length===1&&require('./perk-runtime').lockedBattleSpecies(slots[0]);
    const species=name&&Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(name));
    if(!species?.exists)throw Error('Restore the exact brought Battle forms before settling research.');
    return species.types.some(t=>t==='Rock'||t==='Water');
  });
  const roster=teams.battleRoster(s,playerId),player=s.players.find(p=>p.id===playerId);
  const access=ancient&&typed.length>=3&&require('./server-team-rules').createAccess(s);
  const pokemon=roster.filter(p=>typed.includes(p.id)).map(p=>{
    const natural=new Set(access?access.levelUpMoveOptionsForPokemon(p).map(m=>m.name):[]);
    const moves=access?access.tmMoveOptionsForPokemon(p,player,{includeUnavailable:true}).map(m=>m.name).filter(m=>!natural.has(m)):[];
    return {id:p.id,name:p.nickname||p.currentSpecies||p.name,moves};
  });
  return {typed,pokemon:ancient?pokemon:[],shards:research?typed.length:0,sourceId:history.sourceId(completed.source),instanceId:source.instanceId,sourceKind:source.kind};
}

function valid(c,choice){
  if(!choice||!c.pokemon.some(p=>p.id===choice.levelId))return false;
  return c.pokemon.some(p=>p.moves.length)
    ? c.pokemon.some(p=>p.id===choice.moveId&&p.moves.includes(choice.move))
    : !choice.moveId&&!choice.move;
}

function matches(c,row){
  return row?.instanceId===c.instanceId&&row.sourceId===c.sourceId&&equal(row.typed,c.typed)&&valid(c,row);
}

// Private read only. A saved allocation and an automatic Shard award both
// have no picker, but need different guidance until payment.
function review(game,playerId){
  if(timing.phaseFor(game.state)!=='battle-results'||currentResult(game)?.finalizedAt)return;
  try{
    const c=context(game,playerId);
    if(!c)return;
    const eligible=c.typed.length>=2&&c.pokemon.length>0;
    const saved=eligible&&matches(c,chosen(game,playerId));
    const offer=eligible&&!saved?{playerId,pokemon:c.pokemon,shards:c.shards}:undefined;
    return {shards:c.shards,saved,offer};
  }catch(e){return {offer:{playerId,unavailable:e.message}};}
}

function view(game,playerId){
  return review(game,playerId)?.offer;
}

function execute(game,userId,input,now=new Date().toISOString()){
  const fail=(error,status=409)=>({ok:false,status,error});
  const {requestId,playerId,levelId,moveId,move}=input;
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Only the assigned Trainer may choose Ancient Power.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160||[levelId,moveId,move].some(v=>typeof v!=='string'||v.length>160))return fail('Choose valid Ancient Power recipients.',400);
  const fingerprint=JSON.stringify([sourceType,playerId,levelId,moveId,move]);
  const receipt=(game.playerTeamReceipts||[]).find(r=>r.userId===userId&&r.requestId===requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request belongs to another choice.');
  if(game.version!==input.expectedVersion||timing.phaseFor(game.state)!=='battle-results'||timing.blockingActivity(game.state)||currentResult(game)?.finalizedAt)return fail('Refresh Battle Results before choosing Ancient Power.');
  let c;
  try{c=context(game,playerId);}catch(e){return fail(e.message);}
  const before=chosen(game,playerId);
  if(!c||c.typed.length<2||matches(c,before)||!valid(c,input))return fail('Choose the Level and legal TM Move for eligible brought Pokémon.');
  const id=sourceType+':'+randomUUID(),key=gymKey(game.state);
  const after={id,playerId,gymKey:key,instanceId:c.instanceId,sourceId:c.sourceId,typed:c.typed,levelId,moveId,move};
  const entry={id,playerId,playerIds:[playerId],type:sourceType,category:'classes',action:'class',series:game.state.series,gym:game.state.gym,phase:'battle-results',item:'Ancient Power recipients selected.',timestamp:now,undoable:true};
  const foundation=game.undoFoundation||{receipts:[],requests:[],decisions:[]};
  const decision={id,type:'undoRuinResearchChoice',playerId,status:'available',series:entry.series,gym:entry.gym,before:before||null,after};
  return {ok:true,game:{...game,state:{...game.state,log:[entry,...(game.state.log||[])]},version:game.version+1,updatedAt:now,
    ruinResearchChoices:[...(game.ruinResearchChoices||[]).filter(r=>r!==before),after],
    playerTeamReceipts:[...(game.playerTeamReceipts||[]),{userId,requestId,fingerprint}],
    undoFoundation:{...foundation,decisions:[...foundation.decisions,decision]}}};
}

function settle(game,state,paymentId,now){
  const changes=[],items=[],batches=[];
  for(const player of state.players){
    const c=context(game,player.id);
    if(!c?.typed.length)continue;
    const pick=chosen(game,player.id);
    if(c.typed.length>=2&&c.pokemon.length){
      if(!matches(c,pick))throw Error('Choose Ancient Power before finalizing Gym payment.');
      for(const id of new Set([pick.levelId,pick.moveId].filter(Boolean))){
        const p=teams.battleRoster(state,player.id).find(row=>row.id===id);
        if(!p)throw Error('Restore the selected Ancient Power recipient before payment.');
        const base={sourceType,sourceName:'Ancient Power',sourceLabel:'Ancient Power',sourceEffectId:paymentId,sourcePlayerId:player.id,
          pokemonRecordId:id,classInstanceId:c.instanceId,classSourceKind:c.sourceKind,status:'active',duration:'permanent',clearable:true,series:state.series,gym:state.gym,createdAt:now};
        const prefix='ancient-power:'+paymentId+':'+id,add=[];
        if(id===pick.levelId)add.push({...base,id:prefix+':level',type:'levelBonus',amount:1,label:'Ancient Power +1 Level'});
        if(id===pick.moveId)add.push({...base,id:prefix+':move',type:'moveGrant',mode:'specific-moves',moveNames:[pick.move],label:'Ancient Power: '+pick.move});
        changes.push({pokemonId:id,rental:!state.pokemonRecords.some(r=>r.id===id),hadBuffs:Array.isArray(p.effectBuffs),add,remove:[]});
      }
    }
    // Keep each previously revealed color through a payment correction.
    const previous=(game.gymPayments?.payments||[]).filter(p=>p.gymKey===gymKey(state)).flatMap(p=>p.ruinResearch?.items||[]);
    const pending=c.shards&&require('./perk-lucky-break').availableForPlayer(state,player.id);
    const batch={playerId:player.id,items:[]};
    for(const pokemonId of c.shards?c.typed:[]){
      const prior=previous.find(r=>r.playerId===player.id&&r.pokemonId===pokemonId);
      const color=prior?.color||['Red','Blue','Green'][randomInt(3)];
      const item={id:'field-research:'+paymentId+':'+player.id+':'+pokemonId,name:color+' Shard',type:'SHARD',color,sourceType,sourceId:paymentId};
      if(pending)batch.items.push(item);
      else (player.inventory||=[]).push(item);
      items.push({playerId:player.id,pokemonId,color,item});
    }
    if(batch.items.length)batches.push(batch);
  }
  return {state:require('./perk-party-levels').apply(state,changes),changes,items,batches};
}

function reason(game,d){
  return equal(chosen(game,d.playerId),d.after)&&timing.phaseFor(game.state)==='battle-results'&&!currentResult(game)?.finalizedAt?'':'Undo Gym payment or later Ancient Power choices first.';
}
function reverse(game,d){
  game.ruinResearchChoices=game.ruinResearchChoices.filter(r=>r.id!==d.id);
  if(d.before)game.ruinResearchChoices.push(structuredClone(d.before));
}
function snapshotConflict(game,state){
  const buffs=s=>[...(s.pokemonRecords||[]),...teams.rentals(s)].flatMap(p=>(p.effectBuffs||[]).filter(b=>b.sourceType===sourceType).map(b=>[p.id,b]));
  const shards=s=>(s.players||[]).flatMap(p=>(p.inventory||[]).filter(i=>i.sourceType===sourceType||String(i.id).startsWith('field-research:')).map(i=>[p.id,i]));
  if(Object.hasOwn(state,'ruinResearchChoices')||!equal(buffs(game.state),buffs(state))||!equal(shards(game.state),shards(state)))
    return 'Field Research and Ancient Power require their authoritative commands.';
}
function reverseDevelopment(state,patch){
  const changes=patch.changes.map(change=>({...change,add:change.add.map(buff=>{
    const record=teams.findPokemon(state,change.pokemonId);
    const current=record?.effectBuffs?.find(b=>b.id===buff.id);
    if(record?.trainerId!==buff.sourcePlayerId||!equal(current,buff))throw Error('Restore the exact Ancient Power reward before correcting payment.');
    return current;
  })}));
  return require('./perk-party-levels').apply(state,changes,true);
}
module.exports={view,review,execute,settle,reason,reverse,reverseDevelopment,snapshotConflict};
