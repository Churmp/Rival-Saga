'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const history=require('./completed-battle-targets');
const classes=require('./class-ability-source');
const timing=require('./provisional-declaration-runtime');
const effects=require('./token-control-effects');
const {currentResult}=require('./post-payout-boundary');
const sourceType='class-divine-favor';
const gymKey=s=>s.series+':G'+Number(s.gym);
const chosen=(g,id)=>g.sageBlessingChoices?.find(r=>r.gymKey===gymKey(g.state)&&r.playerId===id);

// Capture exact hits on the resolution receipt while status scope and exclusions
// are still available. The matching audit is removed by Referee correction.
function hits(before,after,event,resolution,{includeSelf=false}={}){
  if(resolution.result!=='resolved'||resolution.refunded||resolution.duplicateResolution||
    !before.players?.some(p=>p.id===event.actorPlayerId))return [];
  const payload=event.payload||{},data=resolution.resultData||{};
  const hits=new Set(data.affectedRosterInstanceIds||[]);
  const statuses=(after.lingeringStatuses||[]).filter(r=>resolution.statusIds?.includes(r.id)&&
    (effects.veteranBlocksEffect(r)||r.payload?.forcedTeamMember||r.type==='dragons-presence'));
  const options={state:after,series:after.series,gym:after.gym,seriesOrder:after.seriesOrder||[],keyForSpecies:require('./pokemon-identity').pokemonRuleKey};
  if(statuses.length)for(const p of before.pokemonRecords||[]){
    if(statuses.some(r=>effects.statusAffectsPokemon(r,p,options)))hits.add(p.id);
  }
  if(payload.tokenId==='surging-strikes'){
    for(const row of resolution.outcomes||[])if(row.result==='resolved')hits.add(row.pokemonId);
  }else if(payload.tokenId==='wicked-blow'){
    for(const op of after.effectOperations||[])if(op.sourceEffectId===event.id&&op.operationType==='rerollPokemon')hits.add(op.targetObjectId);
  }
  if(!resolution.appliedPokemonIds&&['clear-smog','common-candy','steal-token'].includes(payload.tokenId))hits.add(payload.targetPokemonId);
  if(payload.tokenId==='knock-off-curse'&&data.destroyedInventoryRecordId)hits.add(data.targetPokemonId);
  if(!hits.size)return [];
  return (before.pokemonRecords||[]).filter(p=>(includeSelf||p.trainerId!==event.actorPlayerId)&&hits.has(p.id)).map(p=>p.id);
}

function harmed(game,owner){
  const s=game.state,ids=new Set();
  for(const a of s.effectAuditRecords||[]){
    if(a.series!==s.series||Number(a.gym)!==Number(s.gym)||a.userPlayerId===owner||
      a.resolutionResult!=='resolved'||a.undoStatus==='undone'||!a.id?.startsWith('referee-resolution-audit:'))continue;
    const receipt=game.refereeResolutionReceipts?.[a.id.slice('referee-resolution-audit:'.length)];
    for(const id of receipt?.negativePokemonIds||[])ids.add(id);
  }
  // Rites bypass the Referee. Older saves may also have exact historical
  // statuses but no hit list. Never expand an old species to today's roster.
  for(const r of s.lingeringStatuses||[]){
    if(r.series!==s.series||Number(r.gym)!==Number(s.gym)||!r.actorPlayerId||r.actorPlayerId===owner||
      !s.players.some(p=>p.id===r.actorPlayerId)||!effects.veteranBlocksEffect(r)||
      ['canceled','negated','refunded','undone'].includes(r.status))continue;
    for(const id of r.affectedRosterInstanceIds||[])if(!r.excludedRosterInstanceIds?.includes(id))ids.add(id);
  }
  // Prop Juggle masks the party slots publicly. Read only its private undo
  // evidence and never add these identities to the public resolution.
  for(const d of game.undoFoundation?.decisions||[]){
    if(!d.propExchange||d.status!=='available'||d.series!==s.series||Number(d.gym)!==Number(s.gym)||d.playerId===owner)continue;
    for(const t of d.propExchange)if(t.trainerId===owner&&!equal(t.before,t.after))ids.add(t.pokemonId);
  }
  return ids;
}

function context(game,playerId){
  const s=game.state,source=classes.forNative(s,playerId,'sage.blessing');
  if(!source||!s.battleTeams?.[gymKey(s)]?.[playerId]?.locked)return;
  const completed=history.completionCandidate(game,s.series,s.gym);
  if(!source.record||!completed.ok||!equal(completed.source,game.latestCompletedBattleTargets))
    throw Error('Restore the completed Sage Battle Party before choosing Blessing.');
  const brought=completed.partyByPlayer.find(r=>r.playerId===playerId)?.pokemonIds||[];
  return options(s,playerId,source,brought,harmed(game,playerId),history.sourceId(completed.source));
}
function eligible(p,playerId,brought,blocked){
  return p.trainerId===playerId&&brought.includes(p.id)&&!blocked?.has(p.id)&&!p.rental&&
    !['Released','Removed'].includes(p.status)&&p.sageBlessings!==3;
}
function options(s,playerId,source,brought,blocked,sourceId){
  const favor=!!classes.forNative(s,playerId,'sage.divine-favor');
  const pokemon=[];
  for(const p of s.pokemonRecords||[]){
    if(!eligible(p,playerId,brought,blocked))continue;
    const count=p.sageBlessings??0;
    if(!Number.isInteger(count)||count<0||count>3)throw Error('Restore the Blessing count before payment.');
    const kind=!favor||!count?'':count===1?'Egg Move':'Ability';
    const options=!kind?[]:count===1?require('./class-feed-flame').eggMoves(s,p).map(m=>m.name):
      require('./frontier-training-commands').options(s,p,{reward:'ability'})
        .filter(o=>effects.customizationLegality({kind:'ability',name:o.name,sourceType:'class'}).ok).map(o=>o.name);
    pokemon.push({id:p.id,name:p.nickname||p.currentSpecies||p.name,count,kind,options});
  }
  return {pokemon,favor,sourceId,instanceId:source.instanceId,sourceKind:source.kind};
}

function valid(c,row){
  const p=c?.pokemon.find(p=>p.id===row?.pokemonId);
  return p&&(p.options.length?p.options.includes(row.reward):row.reward==='');
}
function matches(c,row){
  return valid(c,row)&&row.instanceId===c.instanceId&&row.sourceId===c.sourceId&&row.favor===c.favor&&
    c.pokemon.some(p=>p.id===row.pokemonId&&p.count===row.count);
}
function view(game,playerId){
  if(timing.phaseFor(game.state)!=='battle-results'||currentResult(game)?.finalizedAt)return;
  try{
    const c=context(game,playerId);
    if(c?.pokemon.length&&!matches(c,chosen(game,playerId)))return {playerId,pokemon:c.pokemon,favor:c.favor};
  }catch(e){return {playerId,unavailable:e.message};}
}

function execute(game,userId,input,now=new Date().toISOString()){
  const fail=(error,status=409)=>({ok:false,status,error});
  const {requestId,playerId,pokemonId,reward}=input;
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Only the assigned Trainer may choose Blessing.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160||[pokemonId,reward].some(v=>typeof v!=='string'||v.length>160))return fail('Choose valid Blessing recipients.',400);
  const fingerprint=JSON.stringify([sourceType,playerId,pokemonId,reward]);
  const receipt=(game.playerTeamReceipts||[]).find(r=>r.userId===userId&&r.requestId===requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request belongs to another choice.');
  if(game.version!==input.expectedVersion||timing.phaseFor(game.state)!=='battle-results'||timing.blockingActivity(game.state)||currentResult(game)?.finalizedAt)return fail('Refresh Battle Results before choosing Blessing.');
  let c;
  try{c=context(game,playerId);}catch(e){return fail(e.message);}
  const before=chosen(game,playerId);
  if(!c||matches(c,before)||!valid(c,input))return fail('Choose a legal Divine Favor reward and eligible brought Pokémon.');
  const id=sourceType+':'+randomUUID(),key=gymKey(game.state);
  const after={id,playerId,gymKey:key,instanceId:c.instanceId,sourceId:c.sourceId,count:c.pokemon.find(p=>p.id===pokemonId).count,favor:c.favor,pokemonId,reward};
  const entry={id,playerId,playerIds:[playerId],type:sourceType,category:'classes',action:'class',series:game.state.series,gym:game.state.gym,phase:'battle-results',item:'Blessing recipient selected.',timestamp:now,undoable:true};
  const foundation=game.undoFoundation||{receipts:[],requests:[],decisions:[]};
  const decision={id,type:'undoSageBlessingChoice',playerId,status:'available',series:entry.series,gym:entry.gym,before:before||null,after};
  return {ok:true,game:{...game,state:{...game.state,log:[entry,...(game.state.log||[])]},version:game.version+1,updatedAt:now,
    sageBlessingChoices:[...(game.sageBlessingChoices||[]).filter(r=>r!==before),after],
    playerTeamReceipts:[...(game.playerTeamReceipts||[]),{userId,requestId,fingerprint}],
    undoFoundation:{...foundation,decisions:[...foundation.decisions,decision]}}};
}

function settle(game,state,paymentId,now){
  const changes=[],rewards=[];
  for(const player of state.players){
    const c=context(game,player.id);
    if(!c?.pokemon.length)continue;
    const pick=chosen(game,player.id);
    if(!matches(c,pick))throw Error('Choose Blessing before finalizing Gym payment.');
    grant(state,player,c,pick,paymentId,now,changes,rewards);
  }
  return {state:apply(state,{changes,rewards}),changes,rewards};
}
function grant(state,player,c,pick,paymentId,now,changes,rewards){
  const p=state.pokemonRecords.find(r=>r.id===pick.pokemonId&&r.trainerId===player.id&&!['Released','Removed'].includes(r.status));
  if(!p||(p.sageBlessings??0)!==pick.count)throw Error('Restore the selected Blessing recipient before payment.');
  const count=pick.count+1;
  rewards.push({pokemonId:p.id,playerId:player.id,count,previous:p.sageBlessings??null,reward:pick.reward,favor:c.favor,choiceId:pick.id});
  if(!c.favor)return;
  const base={sourceType,sourceName:'Divine Favor',sourceLabel:'Divine Favor',sourceEffectId:paymentId,sourcePlayerId:player.id,
    pokemonRecordId:p.id,classInstanceId:c.instanceId,classSourceKind:c.sourceKind,status:'active',duration:'permanent',clearable:true,series:state.series,gym:state.gym,createdAt:now};
  const prefix='divine-favor:'+paymentId+':'+p.id;
  const add=[{...base,id:prefix+':level',type:'levelBonus',amount:1,label:'Divine Favor +1 Level'}];
  if(pick.reward)add.push({...base,id:prefix+':reward',label:'Divine Favor · '+pick.reward,...(count===2?
    {type:'moveGrant',mode:'specific-moves',moveNames:[pick.reward]}:{type:'abilityGrant',abilityName:pick.reward})});
  changes.push({pokemonId:p.id,hadBuffs:Array.isArray(p.effectBuffs),add,remove:[]});
}
function apply(state,patch,reverse=false){
  if(!patch.rewards.length)return state;
  const next=require('./perk-party-levels').apply(state,patch.changes,reverse);
  const pokemonRecords=[...next.pokemonRecords];
  for(const r of patch.rewards){
    const index=pokemonRecords.findIndex(p=>p.id===r.pokemonId&&p.trainerId===r.playerId);
    if(index<0||reverse&&pokemonRecords[index].sageBlessings!==r.count)throw Error('Restore the exact Blessing recipient before correcting payment.');
    const p=pokemonRecords[index]={...pokemonRecords[index]};
    if(reverse&&r.previous===null)delete p.sageBlessings;
    else p.sageBlessings=reverse?r.previous:r.count;
  }
  return {...next,pokemonRecords};
}
function reverseDevelopment(state,patch){return apply(state,patch,true);}
function reason(game,d){
  return equal(chosen(game,d.playerId),d.after)&&timing.phaseFor(game.state)==='battle-results'&&!currentResult(game)?.finalizedAt?'':'Undo Gym payment or later Blessing choices first.';
}
function reverse(game,d){
  game.sageBlessingChoices=game.sageBlessingChoices.filter(r=>r.id!==d.id);
  if(d.before)game.sageBlessingChoices.push(structuredClone(d.before));
}
function snapshotConflict(game,state){
  const protectedRows=s=>(s.pokemonRecords||[]).flatMap(p=>{
    const buffs=(p.effectBuffs||[]).filter(b=>b.sourceType===sourceType);
    return Object.hasOwn(p,'sageBlessings')||buffs.length?[[p.id,p.sageBlessings,buffs]]:[];
  });
  if(Object.hasOwn(state,'sageBlessingChoices')||!equal(protectedRows(game.state),protectedRows(state)))
    return 'Blessing and Divine Favor require their authoritative commands.';
}
module.exports={eligible,options,valid,grant,apply,hits,harmed,view,execute,settle,reason,reverse,reverseDevelopment,snapshotConflict};
