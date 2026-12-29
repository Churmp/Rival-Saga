'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const timing=require('./provisional-declaration-runtime');
const declarations=require('./perk-referee-declaration');
const effects=require('./token-control-effects');
const forms=require('./team-form-rules');
const identity=require('./pokemon-identity');
const payday=require('./payday-costs');
const ability='appraise-collection';
const names={'arena-trap':'Arena Trap','silencing-curse':'Silencing Curse','iron-ball-curse':'Iron Ball Curse','imprison-curse':'Imprison'};
const isRoot=e=>e?.sourceType==='class-activation'&&e.payload?.classAbility===ability;
const decisions=g=>g.undoFoundation?.decisions||[];
function legal(s,actor,p,id,now,sourceEffectId){
  if(require('./class-rookie-interference').reason(s,actor,p.trainerId)||
    effects.witnessTokenReason(s,id,actor,p.trainerId)||effects.ceasefirePokemonReason(s,id,actor,[p.id]))return false;
  if(id==='arena-trap')return require('./arena-trap-authority').eligibility(s,{actorPlayerId:actor,targetPlayerId:p.trainerId,targetPokemonId:p.id,sourceEffectId},now).ok;
  if(effects.safeHavenProtects(s,p.id,actor)||effects.ceasefireReason(s,'curse')||effects.opposingTeamLockReason(s,p.trainerId,actor))return false;
  return (id==='iron-ball-curse'?effects.forcedItemCurseTarget:effects.standardCurseTarget)(s,p).ok;
}
let cachedTiers;
function tierMap(s){
  const key=JSON.stringify(s.pokemonTierOverrides||{});
  if(cachedTiers?.key!==key){
    const map=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:s.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
    cachedTiers={key,map};
  }
  return cachedTiers.map;
}
function usedThisGym(game,id){
  const s=game.state;
  return decisions(game).some(d=>d.type==='undoAppraisal'&&d.status==='available'&&(d.playerId===id||d.takeover?.playerId===id)&&d.series===s.series&&Number(d.gym)===Number(s.gym));
}
function view(game,id,now=new Date().toISOString(),copySource){
  const s=game.state,source=copySource||require('./class-ability-source').forAbility(s,id,'collector.appraise-collection');
  if(!source?.instanceId||timing.phaseFor(s)!=='action'||usedThisGym(game,id))return;
  try{declarations.requireOrdinaryWindow(game,id);}catch{return;}
  const records=[],roster=new Map((s.pokemonRecords||[]).map(p=>[p.id,p]));
  let map;
  for(const row of require('./acquisition-history').classProgress(s,id,source)?.appraiseCandidates||[]){
    const p=roster.get(row.pokemonId);
    map||=tierMap(s);
    const name=forms.committedSpecies(p)||p.name;
    const tier=map[identity.getPokemonIndexKey(name)]?.balanceTierLabel;
    const value=forms.tierIndex(tier)+1;
    if(!value)continue;
    const mine=p.trainerId===id;
    const choices=mine?[]:Object.keys(names).filter(k=>legal(s,id,p,k,now)).map(k=>({id:k,name:names[k]}));
    const fee=mine?0:payday.quote(s,{payerId:id,affectedPlayerId:p.trainerId}).reduce((n,r)=>n+r.amount,0);
    records.push({id:p.id,owner:p.trainerId,name,tier,value,amount:require('./cash-income').quote(s,id,value*600).amount,choices,fee});
  }
  const closure=require('./modifier-action-rules').closureReason(s,'gamecorner')||
    (require('./temporary-vending-rules').locationBlocked(s,id,'gamecorner')?'Game Corner is unavailable this Gym.':'');
  return {playerId:id,sourceId:source.instanceId,records,closure};
}
function execute(game,userId,c,now=new Date().toISOString(),copySource){
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!userId||!require('./room-authority').gameplayTrainerIds(game,userId).includes(c.playerId))return fail('Only the Collector can appraise a Pokémon.',403);
  if(![c.requestId,c.playerId,c.sourceId,c.owner,c.pokemonId,c.choice].every(v=>typeof v==='string'&&v.trim()&&v.length<=160)||
    Object.keys(c).some(k=>!['command','requestId','expectedVersion','clientId','buildId','windowId','gymId','playerId','sourceId','owner','pokemonId','choice'].includes(k)))return fail('Choose one appraisal and an optional benefit.',400);
  const fingerprint=JSON.stringify([ability,c.playerId,c.sourceId,c.owner,c.pokemonId,c.choice]);
  const receipt=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===c.requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request identity changed.');
  const s=game.state,id=c.playerId;
  if(c.expectedVersion!==game.version||c.gymId&&c.gymId!==s.series+':G'+s.gym)return fail('Refresh the current Action Phase.');
  try{
    const offer=view(game,id,now,copySource),row=offer?.records.find(r=>r.id===c.pokemonId&&r.owner===c.owner);
    if(!row||offer.sourceId!==c.sourceId)return fail('Refresh the eligible Pokémon and their current owners.');
    const visit=c.choice==='gamecorner',hostile=c.choice!=='cash'&&!visit;
    if(visit&&(row.owner!==id||offer.closure)||hostile&&!row.choices.some(o=>o.id===c.choice))return fail('That follow-up is unavailable for this Pokémon.');
    const next=structuredClone(game),state=next.state,p=state.players.find(p=>p.id===id);
    const acquisition=state.rosterAcquisitions.findLast(r=>r.series===s.series&&r.gym===Number(s.gym)&&r.phase==='action'&&r.pokemonId===row.id&&r.playerId===row.owner);
    const key='appraisal:'+randomUUID(),activityId=hostile?key:'';
    const fee=hostile&&payday.commit(next,{payerId:id,affectedPlayerId:row.owner,paymentId:key,sourceEffectId:key},now);
    const money={...require('./cash-income').quote(state,id,row.value*600),id:key,playerId:id,balanceBefore:p.balance,balanceAfter:p.balance+row.amount,
      sourceType:ability,sourceLabel:'Appraise Collection',direction:'gain',series:s.series,gym:s.gym,phase:'action',timestamp:now};
    if(!Number.isSafeInteger(money.balanceBefore)||!Number.isSafeInteger(money.balanceAfter))return fail('Check the Collector balance first.');
    p.balance=money.balanceAfter;
    (state.moneyLedger||=[]).unshift(money);
    const d={type:'undoAppraisal',id:key,playerId:id,series:s.series,gym:s.gym,status:'available',activityId,choice:c.choice,
      pokemonId:row.id,owner:row.owner,sourceId:acquisition.decisionId,classInstanceId:c.sourceId,money:structuredClone(money),paydayId:fee?.id||''};
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
    (state.log||=[]).unshift({id:key,action:'class',category:'classes',type:ability,playerId:id,playerIds:[id],series:s.series,gym:s.gym,phase:'action',
      timestamp:now,undoable:true,item:'Appraise Collection · '+row.name+' · +$'+row.amount+(hostile?' · '+names[c.choice]:visit?' · Free Game Corner visit':'')});
    if(hostile){
      const target=state.pokemonRecords.find(p=>p.id===row.id);
      declarations.publish(next,{activityId,playerId:id},target,{title:'Appraise Collection · '+names[c.choice],tokenName:names[c.choice],
        tokenId:c.choice,sourceType:'class-activation',payload:{classAbility:ability},sourceOwnsUndo:true},now);
    }
    if(visit){
      require('./game-corner-visit').start(next,id,now,key);
      d.visitId=next.undoFoundation.decisions.at(-1).visitId;
    }
    (next.playerTeamReceipts||=[]).push({userId,requestId:c.requestId,fingerprint});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(e){return fail(e.message);}
}
function declaration(game,id){
  return decisions(game).find(d=>d.type==='undoAppraisal'&&d.status==='available'&&d.activityId===id);
}
// The Collector's completed income and any Payday payment stay on the parent.
// Recheck the one declared rival effect against Actor's own targeting rules.
function takeoverOffer(game,id,actor,event){
  const d=verify(game,event),s=game.state;
  if(d.takeover||d.actorPatch||d.quickChange||d.owner===id||usedThisGym(game,id)||
    d.activityId!==event.id||!names[d.choice]||timing.phaseFor(s)!=='action')return;
  const candidates=require('./acquisition-history').classProgress(s,id,actor)?.appraiseCandidates;
  if(!candidates?.some(row=>row.playerId===d.owner&&row.pokemonId===d.pokemonId))return;
  const target=s.pokemonRecords.find(p=>p.id===d.pokemonId);
  if(!legal(s,id,target,d.choice,new Date().toISOString(),event.id))return;
  return {owner:d.owner,pokemon:target.nickname||forms.committedSpecies(target)||target.name,effect:names[d.choice]};
}
function verify(game,event){
  const origin=require('./referee-teleport').consumptionEventId(game,event);
  const d=declaration(game,origin);
  const redirect=event.responses?.some(r=>game.refereeResponseResolutionReceipts?.[r.serverResolution?.requestId]?.resolution?.smokescreenReplacementTargetId===event.payload.targetPokemonId||
    require('./class-rookie-response').confirmedReplacement(game,event,r)?.replacementId===event.payload.targetPokemonId);
  if(!d||!isRoot(event)||(d.takeover||d).playerId!==event.actorPlayerId||d.choice!==event.payload.tokenId||
    !redirect&&(d.pokemonId!==event.payload.targetPokemonId||d.owner!==event.payload.targetPlayerId))throw Error('Restore the exact appraisal declaration.');
  return d;
}
function reason(game,d){
  const s=game.state;
  if(s.series!==d.series||s.gym!==d.gym||timing.phaseFor(s)!=='action')return 'Restore the appraisal Action Phase first.';
  if(d.takeover)return 'Undo Steal the Spotlight first.';
  if(d.visitId&&s.actionServiceSessions?.some(v=>v.id===d.visitId))return 'Undo the free Game Corner visit first.';
  if(d.activityId){
    const e=s.interactionEvents?.find(e=>e.id===d.activityId);
    if(e?.status!=='open'||e.responses.length)return 'Undo the appraisal resolution and responses first.';
  }
  const player=s.players.find(p=>p.id===d.playerId);
  if(!equal(s.moneyLedger?.find(m=>m.id===d.id),d.money)||player?.balance!==d.money.balanceAfter)return 'Undo later cash changes first.';
  return d.paydayId?payday.undoReason({...game,state:{...s,players:s.players.map(p=>p===player?{...p,balance:d.money.balanceBefore}:p)}},d.paydayId):'';
}
function reverse(game,d){
  const s=game.state;
  s.players.find(p=>p.id===d.playerId).balance=d.money.balanceBefore;
  s.moneyLedger=s.moneyLedger.filter(m=>m.id!==d.id);
  if(d.activityId)declarations.remove(game,d.activityId);
  if(d.paydayId){
    const reversed=payday.reverse(game,d.paydayId);
    game.state=reversed.state;
    game.paydayPaymentReceipts=reversed.paydayPaymentReceipts;
  }
}
module.exports={view,usedThisGym,execute,isRoot,verify,declaration,takeoverOffer,reason,reverse};
