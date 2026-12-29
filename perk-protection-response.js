'use strict';

const priority=require('./referee-priority');
const control=require('./token-control-effects');
const payday=require('./payday-costs');
const payments=[
  {sourceType:'derek-magician',label:'Derek Magician',tokenId:'teleport'},
  {sourceType:'quick-guard',label:'Quick Guard',tokenId:'immunity'}
];
const payment=id=>payments.find(row=>row.sourceType===id);

// Ordinary Token Teleport delays the complete Root. Victory Road's personal
// portions are rewards rather than Token declarations and stay with that adapter.
function recipients(state,p){
  if(['token-freeze','terminator'].includes(p.tokenId))return [p.targetPlayerId];
  const contract=require('./token-effect-contract').definitionFor(p.tokenId);
  if(!contract||['table','manual'].includes(contract.targetType)||contract.applicationScope==='tableWide')return [];
  const ids=p.targetPokemonIds?.length?p.targetPokemonIds:p.targetPokemonId?[p.targetPokemonId]:[];
  if(contract.targetScope==='rosterInstance'&&!ids.length)return [];
  const owners=ids.map(id=>state.pokemonRecords?.find(m=>m.id===id)?.trainerId);
  if(owners.some(id=>!id))return [];
  const affected=payday.tokenTargets(state,p.tokenId,p)||[];
  if(contract.targetScope==='species'||contract.targetType==='resource')return affected.filter(Boolean);
  const targets=owners.length||affected.length?[...owners,...affected]:
    p.targetPlayerIds?.length?p.targetPlayerIds:[p.targetPlayerId];
  return targets.every(id=>id&&state.players.some(player=>player.id===id))?[...new Set(targets)]:[];
}
function threatened(game,e,id){
  const s=game.state,p=e.payload;
  if(e.sourceType==='victory-road-hostile'){
    try{return require('./victory-road-hostile-response').ownTargets(game,e,id).length>0;}catch{return false;}
  }
  const scope=require('./effect-protection-matrix').tokenScope(e);
  const token=p.tokenId;
  const contract=require('./token-effect-contract').definitionFor(token);
  const curse=contract?.family==='Curse'||token==='ability-hex-curse';
  const owned=(s.pokemonRecords||[]).filter(m=>m.trainerId===id&&control.activeRosterEligibility(s,m).ok);
  if(!scope&&!curse&&!['restrict-token','extra-ban-token','mass-liberation','parting-shot'].includes(token))return false;
  if(curse&&token==='purge-curse')return false;
  if(curse&&owned.length&&owned.every(m=>control.herbalistProtects(s,m)))return false;
  if(token==='forced-retirement')return id===e.targetPlayerId;
  if(token==='the-greater-reset')return require('./perk-greater-reset').targets(s,e.actorPlayerId).some(m=>m.trainerId===id);
  if(token==='incinerate')return p.resourceSelections?.some(t=>t.playerId===id);
  if(scope==='player'||scope==='players'||token==='parting-shot')
    return (p.targetPlayerIds?.length?p.targetPlayerIds:[p.targetPlayerId||e.targetPlayerId]).includes(id);
  const selected=p.targetPokemonIds?.length?p.targetPokemonIds:[p.targetPokemonId];
  if(contract?.applicationScope==='globalSpecies'||token==='ability-hex-curse'){
    const key=control.defaultSpeciesKey;
    const species=new Set((s.pokemonRecords||[]).filter(m=>selected.includes(m.id)).map(m=>key(m.name||m.currentSpecies)));
    if(contract?.targetScope==='species'){
      for(const name of [p.speciesName||p.targetText,p.additionalSpecies].filter(Boolean))species.add(key(name));
    }
    return owned.some(m=>species.has(key(m.name||m.currentSpecies))&&!p.excludedRosterInstanceIds?.includes(m.id));
  }
  return owned.some(m=>selected.includes(m.id)&&!p.excludedRosterInstanceIds?.includes(m.id));
}
function offer(game,e,step,playerId,purchase){
  const {sourceType,tokenId}=purchase;
  const s=game.state,p=e?.payload;
  if(e?.status!=='open'||p?.declarationStage!=='confirmed'||!p.responsesAllowed||
    e.series!==s.series||Number(e.gym)!==Number(s.gym)||step.kind!=='event'||
    !require('./perk-runtime').has(s,playerId,sourceType)||
    s.interactionEvents.some(event=>event.series===s.series&&Number(event.gym)===Number(s.gym)&&
      event.responses?.some(r=>r.source==='perk'&&r.perkId===sourceType&&r.playerId===playerId)))return;
  const resolver=require('./referee-response-resolution');
  const definition=require('./token-notion-catalog').entries.find(row=>row.id===tokenId);
  if(control.tokenActivationBlocked(s,playerId)||control.protectionTokenUseReason(s,playerId,definition)||
    resolver.protectionTargetReason(e,step,tokenId))return;
  if(e.sourceType==='token-use'){
    try{resolver.consumedRecord(s,e,step,game);}catch{return;}
  }else if(!require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,e.id))return;
  if(sourceType==='derek-magician'){
    if(e.sourceType!=='token-use')return;
    const targets=recipients(s,p);
    if(!targets.length||targets.includes(playerId))return;
  }else if(!threatened(game,e,playerId))return;
  const fee=payday.quote(s,{payerId:playerId,affectedPlayerId:step.actorPlayerId}).reduce((n,r)=>n+r.amount,0);
  return {activityId:e.id,promptId:step.id,playerId,paymentSource:sourceType,fee,affordable:!fee||fee<=Number(s.players.find(p=>p.id===playerId)?.balance||0)};
}
function view(game,controlled){
  const rows=[];
  for(const e of game.state.interactionEvents||[]){
    if(e.status!=='open'||!controlled.some(id=>payments.some(p=>require('./perk-runtime').has(game.state,id,p.sourceType))))continue;
    const copy={...e,promptPriority:structuredClone(e.promptPriority||{}),promptResolutions:{...e.promptResolutions}};
    const step=priority.currentInteractionPromptStep(copy);
    const id=priority.ensureInteractionPromptPriority(copy,step,game.state).currentPriorityPlayerId;
    if(!controlled.includes(id))continue;
    for(const purchase of payments){
      const row=offer(game,e,step,id,purchase);
      if(row)rows.push(row);
    }
  }
  return rows;
}
function verified(game,e,step){
  const r=step.response;
  const {sourceType,tokenId,label}=payment(r.paymentSource);
  const definition=require('./token-notion-catalog').entries.find(row=>row.id===tokenId);
  const receipt=game.refereeResponseReceipts?.[r.id.slice('referee-response:'.length)];
  const expected=JSON.stringify([e.id,r.respondingToPromptId,r.playerId,{paymentSource:sourceType}]);
  if(receipt?.identity!==expected||receipt.response?.id!==r.id||r.playerId!==step.actorPlayerId||
    r.source!=='perk'||r.perkId!==sourceType||r.tokenName!==definition.name||
    r.tokenId!==r.id||r.consumptionRecordId||r.tokenConsumptionIds?.length!==0)
    throw Error('Restore the confirmed '+label+' declaration.');
  return {record:{id:r.id,tokenId:r.id,status:'perk-funded'},definition};
}
module.exports={payment,view,offer,verified};
