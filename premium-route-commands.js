'use strict';
const {randomUUID,randomInt}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
const forms=require('./team-form-rules'),identity=require('./pokemon-identity');
function locate(state,id){
  const rows=(state.v2?.routeEncounterBySeriesId?.[state.series]?.routes||[]).flatMap(route=>(route.encounterResults||[]).filter(r=>r.resultId===id).map(result=>({route,result})));
  if(rows.length!==1)throw Error('The exact Route encounter is unavailable.');return rows[0];
}
function pool(state,playerId,tier){
  const map=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
  const choices=Object.values(map).filter(row=>forms.tierIndex(row.balanceTierLabel)===forms.tierIndex(tier)&&forms.tierIndex(tier)>=0
    &&!require('./pokemon-acquisition-rules').isBattleOnly(row.displayName)&&require('pokemon-showdown').Dex.species.get(identity.normalizePokemonApiName(row.displayName)).exists);
  return [...new Map(require('./random-acquisition-pool').filter(choices,state,playerId).map(row=>[identity.getPokemonIndexKey(row.displayName),{speciesId:identity.getPokemonIndexKey(row.displayName),displayName:row.displayName,types:require('pokemon-showdown').Dex.species.get(identity.normalizePokemonApiName(row.displayName)).types}])).values()];
}
function chargeRecord(state,playerId,sourceKind){
  return sourceKind==='secondary'?state.doubleMajor?.byPlayerId?.[playerId]:state.classStateByPlayerId?.[playerId];
}
function snapshot(game,resultId,playerId,sourceKind){
  const p=game.state.players.find(p=>p.id===playerId),owned=chargeRecord(game.state,playerId,sourceKind);
  return {result:structuredClone(locate(game.state,resultId).result),balance:p.balance,className:p.trainerClass,instanceId:p.trainerClassInstanceId,ownedInstanceId:owned?.instanceId,charges:owned?.premiumSelectionCharges};
}
// Shared by private review and declaration. No draw, replay mutation or pool
// generation until the owner actually confirms the purchase.
function checkEncounter(game,playerId,result,producer){
  const s=game.state,timing=require('./provisional-declaration-runtime'),phase=timing.phaseFor(s);
  if((phase!=='action'&&!require('./victory-road-migration').encounterSource(game,result.resultId))||
      timing.blockingActivity(s))throw Error('Finish the pending interaction during Action Phase first.');
  if(!producer||Number(producer.gym)!==Number(s.gym)||
      !['route-exploration','extra-encounter-token','migration-encounter','steel-spark','collector-wheel'].includes(producer.type)||
      result.playerId!==playerId||result.status!=='unresolved'||result.secondChance||result.encounterExpert||
      result.bugNet?.forced||result.luckyBreak?.pending||result.dejaVu||result.revisions.some(r=>r.reason==='master-ball-selection'))
    throw Error('Choose your current normally rolled Route encounter.');
  const actionId=producer.actionId||producer.operationId;
  const windows=(game.postRollWindows||[]).filter(w=>w.source?.kind==='route'&&w.source.actionId===actionId);
  if(windows.length>1||windows.some(w=>w.status!=='decision'||w.revision!==result.currentRevision))
    throw Error('Finish the pending Route roll response first.');
  return {phase,actionId,windows};
}
function purchase(game,playerId,result,source){
  if(!source?.record)throw Error('An active Rich Kid Class instance is required.');
  const charges=source.record.premiumSelectionCharges;
  if(!Number.isInteger(charges)||charges<1||charges>2||result.premiumSelection)
    throw Error('This encounter needs an unused Premium Selection charge.');
  const drawKey=Object.entries(game.routeDrawReplay||{}).find(([,v])=>v.opportunityId===result.opportunityId)?.[0];
  if(!drawKey)throw Error('This older encounter lacks retained draw history. Use a new Route encounter.');
  const revision=result.revisions.find(v=>v.revisionNumber===result.currentRevision);
  if(!revision)throw Error('Refresh the current Route roll.');
  const price=require('./modifier-economy').actionPrice(game.state,2000);
  const balance=game.state.players.find(p=>p.id===playerId)?.balance;
  if(!Number.isSafeInteger(balance)||balance<price.finalPrice)throw Error('Insufficient funds for Premium Selection.');
  return {drawKey,revision,price};
}
function producers(s){
  return [...(s.v2?.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(s.v2?.routeEffectOperationsBySeriesId?.[s.series]||[])];
}
function review(game,id,source){
  const s=game.state;
  const routes=s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[];
  const pending=routes.flatMap(route=>(route.encounterResults||[]).filter(r=>r.playerId===id&&r.status==='unresolved'&&
    (!r.premiumSelection||r.premiumSelection.status==='choosing')));
  let reason='Wait for a normal Route roll.';
  if(!pending.length)return {status:'waiting',reason};
  const actions=producers(s);
  // A paid choice remains outstanding even after spending the final charge.
  for(const result of pending.sort((a,b)=>Number(!!b.premiumSelection)-Number(!!a.premiumSelection))){
    const producer=actions.find(a=>a.resultId===result.resultId);
    if(!producer||Number(producer.gym)!==Number(s.gym))continue;
    try{
      const {actionId}=checkEncounter(game,id,result,producer);
      const row={status:'ready',routeActionId:actionId,routeResultId:result.resultId};
      if(result.premiumSelection)return {...row,reason:'Choose your replacement. The charge and fee are already paid.'};
      const {price}=purchase(game,id,result,source);
      return {...row,reason:'Review the current encounter before spending 1 charge and $'+price.finalPrice.toLocaleString('en-US')+'.'};
    }catch(error){
      reason=error.message;
      if(result.premiumSelection)break;
    }
  }
  return {status:'waiting',reason};
}
const commands=['premium-selection','premium-choose','premium-lucky','premium-keep'];
function compare(game,c,choice){
  const s=game.state,lucky=require('./perk-lucky-break');
  if(choice?.status!=='choosing')throw Error('Choose from a pending Premium Selection.');
  const {options,tier}=choice;
  if(c.command==='premium-lucky'){
    const index=options.findIndex(o=>o.speciesId===c.speciesId);
    if(index<0||choice.luckyBreak||!lucky.availableForPlayer(s,c.playerId))throw Error('Lucky Break is unavailable for this choice.');
    const ids=options.map(o=>o.speciesId);
    const candidates=pool(s,c.playerId,tier.label).filter(o=>!ids.includes(o.speciesId));
    if(!candidates.length)throw Error('No other eligible Pokémon remains at this tier. Lucky Break is still available.');
    // Retain one challenger for this offer, even if correction changes the selected slot.
    const key=JSON.stringify(['premium-selection',s.series,s.gym,c.playerId,choice.classInstanceId,tier.label,ids]);
    const replay=(game.luckyBreakReplay||={})[key];
    const reroll=replay?candidates.find(o=>o.speciesId===replay.id):candidates[randomInt(candidates.length)];
    if(!reroll)throw Error('Restore the original Premium Selection pool before replaying.');
    game.luckyBreakReplay[key]={id:reroll.speciesId};
    choice.luckyBreak={series:s.series,gym:Number(s.gym),pending:{index,reroll}};
    return 'Lucky Break · Compared one Premium Selection option.';
  }
  const pending=choice.luckyBreak?.pending;
  if(!pending)throw Error('No pending Premium Selection comparison.');
  const {index,reroll}=pending;
  if(c.speciesId===reroll.speciesId){
    const fresh=pool(s,c.playerId,tier.label).find(o=>o.speciesId===reroll.speciesId);
    if(!fresh)throw Error('The replacement is no longer eligible.');
    options[index]=fresh;
  }else if(options[index]?.speciesId!==c.speciesId)throw Error('Keep the original or its reroll.');
  delete choice.luckyBreak.pending;
  return 'Lucky Break · Kept one Premium Selection option.';
}
function execute(game,userId,c,now){
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId)return fail(401,'Sign in to use Premium Selection.');
  if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Trainer can choose Premium Selection.');
  if(!commands.includes(c.command)||Object.keys(c).some(k=>!['command','playerId','resultId','speciesId','requestId','expectedVersion','clientId'].includes(k))||![c.playerId,c.resultId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160)||(c.command!=='premium-selection'&&(typeof c.speciesId!=='string'||!c.speciesId||c.speciesId.length>160)))return fail(400,'Invalid Premium Selection command.');
  const fingerprint=JSON.stringify([c.command,c.playerId,c.resultId,c.speciesId||'']);
  const receipt=(game.premiumRouteReceipts||[]).find(r=>r.id===c.requestId&&r.userId===userId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game,outcome:receipt.outcome}:fail(409,'Request identity changed.');
  if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Refresh before using Premium Selection.');
  try{
    const s=game.state,{result}=locate(s,c.resultId),p=s.players.find(p=>p.id===c.playerId);
    const producer=producers(s).find(a=>a.resultId===result.resultId);
    const {phase,actionId}=checkEncounter(game,p.id,result,producer);
    const source=c.command==='premium-selection'?require('./class-ability-source').forNative(s,p.id,'rich-kid.premium-selection'):null;
    const sourceKind=c.command==='premium-selection'?source?.kind:result.premiumSelection?.sourceKind;
    const next=structuredClone(game),{route,result:r}=locate(next.state,c.resultId),owner=next.state.players.find(p=>p.id===c.playerId),id=randomUUID(),before=snapshot(game,c.resultId,c.playerId,sourceKind);
    const windows=(next.postRollWindows||[]).filter(w=>w.source?.kind==='route'&&w.source.actionId===actionId);
    let item,ledger;
    if(c.command==='premium-selection'){
      const {price,revision,drawKey}=purchase(game,p.id,result,source);
      const owned=chargeRecord(next.state,p.id,sourceKind);
      const tier=revision.battleTier?.label||forms.tierName(forms.tiers.findIndex(t=>t.toLowerCase().replaceAll(' ','-')===revision.battleTier?.id));
      const choices=pool(s,p.id,tier);if(!choices.length)throw Error('No legal Pokémon remain at the rolled tier.');
      const key=JSON.stringify([drawKey,source.instanceId,r.currentRevision,revision.speciesId]),signature=JSON.stringify(choices),saved=game.premiumSelectionReplay?.[key];
      if(saved&&saved.signature!==signature)throw Error('Restore the original eligible pool before replaying Premium Selection.');
      const options=saved?.options||(()=>{const remaining=[...choices],out=[];while(remaining.length&&out.length<8)out.push(remaining.splice(randomInt(remaining.length),1)[0]);return out;})();
      owner.balance-=price.finalPrice;owned.premiumSelectionCharges--;
      r.premiumSelection={status:'choosing',options:structuredClone(options),tier:{...structuredClone(revision.battleTier),label:tier},classInstanceId:source.instanceId,
        ...(sourceKind==='secondary'?{sourceKind}:{})};
      (next.premiumSelectionReplay||={})[key]={signature,options:structuredClone(options)};
      ledger={id,playerId:p.id,amount:-price.finalPrice,direction:'spend',sourceType:'premium-selection',sourceResultId:r.resultId,sourceLabel:'Premium Selection',series:s.series,gym:s.gym,phase,timestamp:now,balanceBefore:before.balance,balanceAfter:owner.balance,gymModifierIds:price.modifierIds,gymModifierAdjustment:price.modifierAdjustment};
      (next.state.moneyLedger||=[]).unshift(ledger);item='Premium Selection: spent 1 charge and revealed '+options.length+' choices';
    }else if(c.command!=='premium-choose'){
      item=compare(next,c,r.premiumSelection);
    }else{
      if(r.premiumSelection?.luckyBreak?.pending)throw Error('Finish Lucky Break before choosing a Pokémon.');
      const choice=r.premiumSelection,selected=choice?.options?.find(o=>o.speciesId===c.speciesId);
      if(choice?.status!=='choosing'||!selected)throw Error('Choose one of your saved Premium Selection Pokémon.');
      if(!pool(s,p.id,choice.tier.label||forms.tierName(forms.tiers.findIndex(t=>t.toLowerCase().replaceAll(' ','-')===choice.tier.id))).some(o=>o.speciesId===selected.speciesId))throw Error('The selected Pokémon is no longer eligible.');
      r.currentRevision++;r.revisions.push({...structuredClone(selected),revisionNumber:r.currentRevision,residentId:'premium-selection:'+selected.speciesId,permanentResident:false,battleTier:structuredClone(choice.tier),primaryType:selected.types[0],reason:'premium-selection',source:{kind:'premium-selection',playerId:p.id},premium:false,slotKind:'normal'});
      if(windows.length)windows[0].revision=r.currentRevision;
      choice.status='selected';choice.speciesId=selected.speciesId;item='Premium Selection: chose '+selected.displayName;
    }
    const outcome={actionId:producer.actionId||producer.operationId,routeNumber:route.routeNumber,resultId:r.resultId};
    (next.state.log||=[]).unshift({id,playerId:p.id,type:c.command,action:'class',category:'classes',item,series:s.series,gym:s.gym,phase,timestamp:now,undoable:true});
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoRoutePremium',playerId:p.id,resultId:r.resultId,status:'available',series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),before,after:snapshot(next,r.resultId,p.id,sourceKind),ledger,
      rollSourceId:actionId,expectedWindows:structuredClone(windows),
      ...(sourceKind==='secondary'?{sourceKind}:{})});
    (next.premiumRouteReceipts||=[]).push({id:c.requestId,userId,fingerprint,outcome});next.version++;next.updatedAt=now;return {ok:true,game:next,outcome};
  }catch(e){return fail(409,e.message);}
}
function reason(game,d){
  try{
    const refunded=require('./payday-costs').reverseDirect(game,d);
    if(d.rollSourceId){
      const windows=(game.postRollWindows||[]).filter(w=>w.source?.kind==='route'&&w.source.actionId===d.rollSourceId);
      if(!equal(windows,d.expectedWindows))return 'Undo later Route roll decisions first.';
    }
    if(!equal(snapshot(refunded,d.resultId,d.playerId,d.sourceKind),d.after)||
       (d.ledger&&!equal(refunded.state.moneyLedger?.find(row=>row.id===d.ledger.id),d.ledger)))return 'Undo later encounter, Class or balance changes first.';
    return '';
  }catch(e){return e.message;}
}
function reverse(game,d){
  Object.assign(game,require('./payday-costs').reverseDirect(game,d));
  const {result}=locate(game.state,d.resultId);
  Object.keys(result).forEach(key=>delete result[key]);Object.assign(result,structuredClone(d.before.result));
  for(const w of game.postRollWindows||[])if(d.rollSourceId&&w.source?.kind==='route'&&w.source.actionId===d.rollSourceId)w.revision=result.currentRevision;
  game.state.players.find(player=>player.id===d.playerId).balance=d.before.balance;
  if(d.ledger){
    chargeRecord(game.state,d.playerId,d.sourceKind).premiumSelectionCharges=d.before.charges;
    game.state.moneyLedger=game.state.moneyLedger.filter(row=>row.id!==d.ledger.id);
  }
}
module.exports={commands,execute,pool,review,reason,reverse};
