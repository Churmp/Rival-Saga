'use strict';
const classes=require('./class-ability-source');
const effects=require('./token-control-effects');
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const development=require('./perk-party-levels');
const {phaseFor}=require('./provisional-declaration-runtime');

// Producers pass the exact development they just committed. Never discover a
// new opportunity by scanning a roster's existing customization history.
function capture(game,applications,now){
  const state=game.state;
  if(!applications.length)return;
  const painters=(state.players||[]).map(p=>({id:p.id,source:classes.forAbility(state,p.id,'painter.copy-the-customization')}))
    .filter(p=>p.source?.instanceId);
  if(!painters.length)return;
  const additions=[];
  for(const application of applications){
    const pokemon=state.pokemonRecords?.find(p=>p.id===application.pokemonId);
    if(!pokemon||application.playerId&&application.playerId!==pokemon.trainerId)continue;
    const buffs=(pokemon.effectBuffs||[]).filter(buff=>application.buff?buff.id===application.buff.id:
      buff.sourceEffectId===application.applicationId||buff.id===application.applicationId);
    for(const buff of buffs){
      if(buff.sourceType==='class-painter-copy'||!buff.id||buff.status&&buff.status!=='active'||effects.classifyBeneficialEffect(buff)!=='Permanent Buff')continue;
      const names=buff.type==='moveGrant'&&(!buff.mode||buff.mode==='specific-moves')?buff.moveNames:
        buff.type==='abilityGrant'?[buff.abilityName]:[];
      if(['tm workshop','day care','move tutor day','daycare tm'].includes(String(buff.sourceLabel||buff.sourceName).toLowerCase()))continue;
      for(const name of new Set(names||[]))for(const painter of painters){
        if(!name||painter.id===pokemon.trainerId)continue;
        const same=row=>row.buffId===buff.id&&row.originalId===pokemon.id&&row.name===name&&row.instanceId===painter.source.instanceId&&row.playerId===painter.id;
        if(game.painterCopyOffers?.some(same)||additions.some(same))continue;
        additions.push({id:randomUUID(),playerId:painter.id,instanceId:painter.source.instanceId,kind:buff.type==='moveGrant'?'move':'ability',
          name,originalId:pokemon.id,originalOwnerId:pokemon.trainerId,buffId:buff.id,series:state.series,gym:Number(state.gym),
          phase:phaseFor(state),createdAt:now,status:'pending'});
      }
    }
  }
  if(additions.length)game.painterCopyOffers=[...(game.painterCopyOffers||[]),...additions];
}
function captureChanges(game,changes,now){
  const applications=changes.flatMap(change=>change.rental?[]:change.add.filter(buff=>buff.type==='moveGrant'||buff.type==='abilityGrant')
    .map(buff=>({buff,pokemonId:change.pokemonId,playerId:buff.sourcePlayerId})));
  capture(game,applications,now);
}
function originalGrant(state,offer){
  const record=state.pokemonRecords?.find(p=>p.id===offer.originalId);
  return record?.effectBuffs?.find(b=>b.id===offer.buffId&&(!b.status||b.status==='active')&&
    (offer.kind==='move'?b.type==='moveGrant'&&b.moveNames?.includes(offer.name):b.type==='abilityGrant'&&b.abilityName===offer.name));
}
function sourceEligible(game,offer){
  const s=game.state;
  return offer.status==='pending'&&
    classes.forAbility(s,offer.playerId,'painter.copy-the-customization')?.instanceId===offer.instanceId&&Boolean(originalGrant(s,offer));
}
function packageCopyTargets(state,offer){
  if(originalGrant(state,offer)?.sourceType!=='type-package-training')return null;
  const policy=require('./encounter-customization-rules');
  const roster=require('./team-rule-context').activeRoster(state,offer.playerId);
  if(policy.allowed(offer.kind,offer.name,false,effects.customizationLegality,state))return roster.map(p=>p.id);
  if(!policy.allowed(offer.kind,offer.name,true,effects.customizationLegality,state))return [];
  const {battleTierForSpecies}=require('./server-team-rules').createValidationContext(state);
  return roster.filter(p=>['safari','safarielite','poke','pokeelite'].includes(
    policy.key(p.naturalTier||battleTierForSpecies(p.currentSpecies||p.name)))).map(p=>p.id);
}
function copyGrant(offer,pokemonId,id,now){
  const label='Copy the Customization';
  return {id:'buff:'+id,sourceType:'class-painter-copy',sourceName:label,sourceLabel:label,sourceEffectId:id,
    sourcePlayerId:offer.playerId,classInstanceId:offer.instanceId,pokemonRecordId:pokemonId,series:offer.series,gym:offer.gym,
    status:'active',duration:'permanent',clearable:true,createdAt:now,label:label+' · '+offer.name,
    ...(offer.kind==='move'?{type:'moveGrant',mode:'specific-moves',moveNames:[offer.name]}:{type:'abilityGrant',abilityName:offer.name})};
}
// The command layer owns seat authorization, recipient eligibility and offer
// timing. Apply the charge and permanent grant together on its staged game.
function purchase(game,offer,target,id,now){
  const state=game.state,player=state.players.find(p=>p.id===offer.playerId),balance=player?.balance;
  if(!Number.isSafeInteger(balance)||balance<2000)throw Error('Copy the Customization costs $2,000.');
  if(!target||target.trainerId!==player.id||!state.pokemonRecords.includes(target)||['Released','Removed'].includes(target.status))
    throw Error('Choose one of your owned Pokémon.');
  const eligible=packageCopyTargets(state,offer);
  if(eligible && !eligible.includes(target.id))throw Error('This Pokémon cannot receive that customization through Painter.');
  const buff=copyGrant(offer,target.id,id,now);
  const changes=[{pokemonId:target.id,hadBuffs:Array.isArray(target.effectBuffs),remove:[],add:[buff]}];
  const charge={id:'payment:'+id,playerId:player.id,amount:-2000,direction:'spend',sourceType:buff.sourceType,
    sourceLabel:buff.sourceName,sourceEffectId:id,series:state.series,gym:Number(state.gym),phase:phaseFor(state),
    balanceBefore:balance,balanceAfter:balance-2000,timestamp:now};
  game.state={...development.apply(state,changes),players:state.players.map(p=>p.id===player.id?{...p,balance:charge.balanceAfter}:p),
    moneyLedger:[charge,...(state.moneyLedger||[])]};
  return {changes,charge};
}
function refund(game,patch){
  const {changes,charge}=patch,state=game.state,player=state.players.find(p=>p.id===charge.playerId);
  if(player?.balance!==charge.balanceAfter||!equal(state.moneyLedger?.find(row=>row.id===charge.id),charge))
    throw Error('Undo later balance changes before refunding Copy the Customization.');
  const exact=changes.map(change=>{
    const pokemon=state.pokemonRecords.find(p=>p.id===change.pokemonId);
    return {...change,add:change.add.map(saved=>{
      const current=pokemon?.effectBuffs?.find(buff=>buff.id===saved.id);
      if(!equal(current,saved))throw Error('Restore the copied customization before refunding it.');
      return current;
    })};
  });
  game.state={...development.apply(state,exact,true),players:state.players.map(p=>p.id===player.id?{...p,balance:charge.balanceBefore}:p),
    moneyLedger:state.moneyLedger.filter(row=>row.id!==charge.id)};
}
function offers(game,id){
  return (game.painterCopyOffers||[]).filter(row=>row.playerId===id&&sourceEligible(game,row))
    .flatMap(row=>{
      const {id,playerId,name,kind}=row;
      const recipientIds=packageCopyTargets(game.state,row);
      if(recipientIds && !recipientIds.length)return [];
      return [{id,playerId,name,kind,...(recipientIds?{recipientIds}:{})}];
    });
}
function closeWindow(game,playerId,decisionId,{directUndo=false,modifierInstanceId}={}){
  if(!game.painterCopyOffers?.some(row=>row.playerId===playerId))return;
  const previous=game.painterCopyDecisions?.[playerId]||null;
  const undo=game.undoFoundation?.decisions?.at(-1);
  if(undo?.id===decisionId)undo.previousPainterDecision=previous;
  else if(directUndo)game.painterDirectUndo={...game.painterDirectUndo,[decisionId]:modifierInstanceId?{previous,modifierInstanceId,playerId}:previous};
  game.painterCopyDecisions={...game.painterCopyDecisions,[playerId]:decisionId};
  if(game.painterCopyOffers.some(row=>row.playerId===playerId&&row.status==='pending')){
    game.painterCopyOffers=game.painterCopyOffers.map(row=>row.playerId===playerId&&row.status==='pending'
      ? {...row,status:'expired',closedBy:decisionId} : row);
  }
}
// Ballots and exchanges correct their own private session history. Keep one
// entry per accepted choice so correction still matches after a save/reload.
function recordSessionChoice(game,session,playerId,requestId){
  const decisionId=JSON.stringify([session.id,requestId]);
  session.copyChoiceHistory=[...(session.copyChoiceHistory||[]),decisionId];
  closeWindow(game,playerId,decisionId,{directUndo:true});
}
function undoSessionChoice(game,session){
  const history=session.copyChoiceHistory;
  if(!history?.length)return;
  reopen(game,history.at(-1));
  session.copyChoiceHistory=history.slice(0,-1);
}
function reopen(game,id){
  if(game.painterCopyOffers?.some(row=>row.closedBy===id)){
    game.painterCopyOffers=game.painterCopyOffers.map(row=>{
      if(row.closedBy!==id)return row;
      const restored={...row,status:game.painterCopyDecisions?.[row.playerId]===id?'pending':'expired'};
      delete restored.closedBy;
      return restored;
    });
  }
  for(const [playerId,latest] of Object.entries(game.painterCopyDecisions||{}))if(latest===id){
    const decision=game.undoFoundation?.decisions?.findLast(row=>row.id===id);
    const direct=game.painterDirectUndo?.[id];
    const previous=decision?.previousPainterDecision||(direct&&typeof direct==='object'?direct.previous:direct)||null;
    game.painterCopyDecisions={...game.painterCopyDecisions,[playerId]:previous};
  }
  if(Object.hasOwn(game.painterDirectUndo||{},id)){
    game.painterDirectUndo={...game.painterDirectUndo};
    delete game.painterDirectUndo[id];
  }
}
function undoModifierChoices(game,instanceId,playerId){
  for(const [id,entry] of Object.entries(game.painterDirectUndo||{}).reverse()){
    if(entry?.modifierInstanceId===instanceId&&(!playerId||entry.playerId===playerId))reopen(game,id);
  }
}
function modifierDecision(game,body,instanceId){
  if(!instanceId||!body.playerId)return;
  if(body.command==='choose'){
    const id=JSON.stringify(['modifier-choice',instanceId,body.playerId,body.requestId]);
    closeWindow(game,body.playerId,id,{directUndo:true,modifierInstanceId:instanceId});
  }else if(body.command==='undo-choice'||body.command==='reopen'){
    undoModifierChoices(game,instanceId,body.playerId);
  }
}
function execute(game,userId,c,now){
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Choose for your own Trainer.',403);
  if(typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160||!['copy','decline'].includes(c.choice))return fail('Choose a copy offer.',400);
  const fingerprint=JSON.stringify([c.command,c.playerId,c.gymId,c.offerId,c.choice,c.pokemonId||'']);
  const receipt=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===c.requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request ID already used.');
  const offer=game.painterCopyOffers?.find(r=>r.id===c.offerId&&r.playerId===c.playerId);
  if(game.version!==c.expectedVersion||!offer||!sourceEligible(game,offer))return fail('Refresh the available Painter offers.');
  const next=structuredClone(game),id=randomUUID(),s=next.state;
  const decision={id,type:'undoPainterCopy',playerId:c.playerId,series:s.series,gym:s.gym,status:'available',offerId:offer.id};
  if(c.choice==='copy'){
    const target=require('./team-rule-context').activeRoster(s,c.playerId).find(p=>p.id===c.pokemonId);
    try{decision.patch=purchase(next,offer,target,id,now);}catch(error){return fail(error.message);}
    require('./perk-tax-collector').recordDevelopment(next,decision.patch.changes,decision,now);
    const applications=decision.patch.changes.flatMap(change=>change.add.map(buff=>({pokemonId:change.pokemonId,buff})));
    require('./trainer-coin-progress').captureCustomizationDecision(next.state,decision,applications,now);
  }
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(decision);
  closeWindow(next,c.playerId,id);
  next.painterCopyOffers.find(row=>row.id===offer.id).status=c.choice==='copy'?'purchased':'declined';
  (next.state.log||=[]).unshift({id,type:'painter-copy',action:'class',category:'classes',playerIds:[c.playerId],playerId:c.playerId,
    series:s.series,gym:s.gym,phase:phaseFor(s),timestamp:now,item:c.choice==='copy'?'Purchased Copy the Customization.':'Declined Copy the Customization.',undoable:true});
  (next.playerTeamReceipts||=[]).push({userId,requestId:c.requestId,fingerprint});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function reason(game,d){
  if(!game.painterCopyOffers?.some(r=>r.id===d.offerId&&r.closedBy===d.id))return 'Restore the Painter decision first.';
  try{if(d.patch)refund({...game},d.patch);}catch(error){return error.message;}
  return '';
}
function snapshotConflict(before,after){
  // Existing grants may be cleared by gameplay. Only a server command can issue
  // a new grant or rewrite an existing grant's recipient or contents.
  const existing=new Map();
  for(const record of before?.pokemonRecords||[])for(const buff of record.effectBuffs||[]){
    if(buff.sourceType==='class-painter-copy')existing.set(buff.id,{pokemonId:record.id,buff});
  }
  return (after?.pokemonRecords||[]).some(record=>(record.effectBuffs||[]).some(buff=>{
    if(buff.sourceType!=='class-painter-copy')return false;
    const original=existing.get(buff.id);
    return !original||original.pokemonId!==record.id||!equal(original.buff,buff);
  }));
}
module.exports={snapshotConflict,capture,captureChanges,sourceEligible,purchase,refund,offers,execute,closeWindow,reopen,recordSessionChoice,undoSessionChoice,modifierDecision,undoModifierChoices,reason};
