'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const pairing=require('./class-forecast-pairing');
const roster=require('./team-rule-context');
const timing=require('./provisional-declaration-runtime');
const type='forecast-transfer',sourceName='Forecast Transfer';

function validate(game,c,resuming=false){
  const s=game.state;
  const source=c.copy&&require('./class-actor-performances').pendingSource(game,c.copy,c.playerId,'parasol-lady.forecast-transfer');
  if(c.copy&&!source)throw Error('Restore the original Forecast Transfer copy source.');
  const offer=pairing.transferOptions(game,c.playerId,resuming,source,resuming?c.roleDeclarationId:undefined);
  if(!offer||offer.instanceId!==c.instanceId||c.gymId!==s.series+':G'+Number(s.gym)||
    !offer.recipientIds.includes(c.pokemonId)||!offer.legalIds.includes(c.selectionId)||
    !equal(offer.selections.map(r=>r.id),c.pairIds))
    throw Error('Forecast Transfer needs both original recipients, a different eligible recipient and $5,000 at Gym end.');
  return offer;
}

function proceed(game,c,index,userId,fingerprint,now){
  const offer=validate(game,c,index>0),s=game.state;
  const donors=offer.selections.map(r=>roster.findPokemon(s,r.pokemonId));
  for(let i=index;i<donors.length;i++){
    if(require('./class-shelter-release').open(game,c,donors[i],userId,fingerprint,now,
      {forecast:c,nextMaterial:i+1,userId,fingerprint}))return;
  }
  const selected=offer.selections.find(r=>r.id===c.selectionId);
  const player=s.players.find(p=>p.id===c.playerId),target=roster.findPokemon(s,c.pokemonId);
  const id=type+':'+randomUUID(),before=structuredClone(donors);
  const buff={id,sourceType:type,sourceEffectId:id,sourceName,sourceLabel:sourceName,sourcePlayerId:player.id,
    pokemonRecordId:target.id,classInstanceId:c.instanceId,selectionId:selected.id,duration:'permanent',status:'active',
    clearable:true,createdAt:now,series:s.series,gym:s.gym,label:sourceName+' · '+selected.name,
    ...(selected.kind==='move'?{type:'moveGrant',mode:'specific-moves',moveNames:[selected.name]}:
      {type:'abilityGrant',abilityName:selected.name})};
  const hadBuffs=Array.isArray(target.effectBuffs);
  const ledger={id,playerId:player.id,amount:-offer.price,balanceBefore:player.balance,balanceAfter:player.balance-offer.price,
    direction:'spend',sourceType:type,sourceLabel:sourceName,series:s.series,gym:s.gym,phase:s.currentPhase,timestamp:now};
  player.balance=ledger.balanceAfter;
  (s.moneyLedger||=[]).unshift(ledger);
  for(const donor of donors){
    require('./token-control-effects').releaseExactRosterInstance(s,donor.id,{sourceEffectId:id,releasedAt:now,reason:sourceName});
    if(Object.hasOwn(donor,'rosterStatus'))donor.rosterStatus='released';
  }
  roster.syncOwnershipLists(s,player.id);
  (target.effectBuffs||=[]).push(buff);
  const d={id,type:'undoForecastTransfer',status:'available',series:s.series,gym:s.gym,playerId:player.id,
    before,after:structuredClone(donors),recipientId:target.id,hadBuffs,buff:structuredClone(buff),ledger,
    ...(c.copy?{forecastCopy:c.copy}:c.roleDeclarationId?{roleOrigin:c.roleDeclarationId}:{})};
  (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
  require('./trainer-coin-progress').captureCustomizationDecision(s,d,[{pokemonId:target.id,buff}],now);
  (s.log||=[]).unshift({id,type,action:'class',category:'classes',playerId:player.id,series:s.series,gym:s.gym,
    phase:s.currentPhase,timestamp:now,undoable:true,item:'Forecast Transfer released '+before.map(p=>p.name).join(' and ')+
      ' and permanently taught '+target.name+' '+selected.name+' for $5,000.'});
  d.taxCollector=require('./perk-tax-collector').collect(game,[{pokemonId:target.id,applicationId:id,effectName:sourceName}],now);
  require('./class-copy-customization').capture(game,[{pokemonId:target.id,buff}],now);
  d.vultureOffer=require('./perk-vulture').open(game,{id,playerId:player.id,backupSaveOwnerId:player.id},before.map(p=>p.id),now);
  require('./class-cold-storage').attach(game,d,before,now);
}
function execute(game,userId,input,now=new Date().toISOString(),copy){
  const fail=(error,status=409)=>({ok:false,status,error});
  const {command,playerId,requestId,gymId,instanceId,pokemonId,selectionId}=input;
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Only the owner can use Forecast Transfer.',403);
  const c={command,playerId,requestId,gymId,instanceId,pokemonId,selectionId};
  if(command!==type||Object.values(c).some(v=>typeof v!=='string'||!v.trim()||v.length>160))return fail('Invalid Forecast Transfer request.',400);
  const fingerprint=JSON.stringify(c);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request already used.');
  if(input.expectedVersion!==game.version)return fail('Refresh before transferring.');
  try{
    if(copy)c.copy=copy;
    c.pairIds=pairing.choices(game.state,playerId).map(r=>r.id);
    validate(game,c);
    const next=structuredClone(game);
    (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
    proceed(next,c,0,userId,fingerprint,now);
    next.version=game.version+1;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(error){return fail(error.message);}
}
function reason(game,d){
  const s=game.state;
  if(s.series!==d.series||Number(s.gym)!==Number(d.gym)||timing.phaseStateRecord(s)?.flowState!=='endGym')return 'Restore the original Gym end first.';
  if(game.painterCopyOffers?.some(o=>o.buffId===d.id&&o.status==='purchased'))return 'Undo the Painter copy first.';
  const target=roster.findPokemon(s,d.recipientId);
  if(!equal(s.moneyLedger?.find(r=>r.id===d.id),d.ledger)||s.players.find(p=>p.id===d.playerId)?.balance!==d.ledger.balanceAfter)
    return 'Undo later spending first.';
  if(target?.trainerId!==d.playerId||!equal(target.effectBuffs?.find(b=>b.id===d.id),d.buff)||
    d.after.some(p=>!equal(roster.findPokemon(s,p.id),p)))return 'Restore the transferred grant and released Pokémon first.';
  try{require('./perk-vulture').withoutOffer(game,d.vultureOffer);}catch(error){return error.message;}
  return require('./class-cold-storage').sourceReason(game,d);
}
// The same two-material training snapshot restores the grant, both exact donors and payment.
module.exports={validate,proceed,execute,reason,reverse:(game,d)=>require('./type-package-training').reverse(game,d)};
