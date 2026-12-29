'use strict';
const classes=require('./class-ability-source');
const timing=require('./provisional-declaration-runtime');
const cash=require('./cash-income');
const equal=require('node:util').isDeepStrictEqual;

function sabotage(s){
  return timing.phaseFor(s)==='battle'&&timing.phaseStateRecord(s)?.battlePhase?.substep==='sabotage';
}
// Only verified selections count. Global Purge has no chosen target and never pays a toll.
function token(s,user,id,validated){
  if(!sabotage(s))return;
  const draft=validated.draft;
  if(require('./token-effect-contract').definitionFor(id)?.applicationScope==='globalSpecies'){
    const active=s.pokemonRecords.filter(p=>require('./token-control-effects').activeRosterEligibility(s,p).ok);
    const owners=require('./payday-costs').tokenTargets({pokemonRecords:active},id,
      {...draft,targetPokemonId:validated.targetPokemon?.id||draft.targetPokemonId});
    return {owners,negative:owners.some(owner=>owner!==user)};
  }
  const ids=draft.dirtyTricks||['haze-curse','foresight-curse'].includes(id)?draft.targetPokemonIds:
    id==='purge-curse'?[]:[validated.targetPokemon?.id||draft.targetPokemonId];
  const owners=(ids||[]).map(pid=>s.pokemonRecords?.find(p=>p.id===pid)?.trainerId).filter(Boolean);
  const negative=require('./perk-runtime').directsNegativeEffect(s,id,user,{...draft,targetPlayerId:validated.targetPlayer?.id});
  return {owners,negative};
}
// Reserve only an affordable voluntary cost. The recipient is credited when targeting closes.
function quote(s,user,selection,consent){
  if(!selection||!sabotage(s))return {};
  const payer=s.players.find(p=>p.id===user);
  const fees=s.players.filter(p=>p.id!==user&&selection.owners.includes(p.id)&&classes.forAbility(s,p.id,'sage.sanctuary'));
  if(!fees.length)return {};
  if(!Number.isSafeInteger(payer?.balance)||cash.available(payer.balance)<fees.length*1000)
    return {error:'Insufficient funds for Sanctuary. Choose another legal target or cancel.'};
  const ids=fees.map(p=>p.id);
  if(!equal(consent,ids))return {error:'Sanctuary requires payment. Choose another legal target or cancel.',
    sanctuaryQuote:{ids,message:'Reserve '+fees.map(p=>'$1,000 for '+p.name).join(' and ')+' for Sanctuary? Cancel to change targets.'}};
  return {fees};
}
function commit(s,user,source,selection,consent,now){
  const result=quote(s,user,selection,consent);
  if(!result.fees)return result;
  const {fees}=result,payer=s.players.find(p=>p.id===user);
  const rows=fees.map((p,i)=>{
    const debit=cash.payment(payer.balance,1000,cash.activationCost);
    payer.balance=debit.balanceAfter;
    return {...debit,id:'sage:'+source+':reserve:'+i,playerId:user,sageId:p.id,linkedEventId:source,
      sourceType:'sage-sanctuary',sourceLabel:'Sanctuary reservation',stage:'reserved',direction:'spend',
      series:s.series,gym:Number(s.gym),phase:'battle',timestamp:now};
  });
  (s.moneyLedger||=[]).unshift(...rows);
  return {rows,summary:'Sanctuary · reserved $'+(fees.length*1000).toLocaleString('en-US')};
}

// The last response can finalize targeting even when it negates the root. Use the
// actual surviving redirect receipts, never a proposed replacement or a protection outcome.
function settle(game,e,now,markedOwners=[],targetState=game.state){
  const s=game.state,p=e.payload;
  if(!sabotage(s)||e.phase!=='battle'||p.teleportReturn||e.resolution==='canceledRefunded')return '';
  const prop=require('./class-prop-juggle'),blind=prop.isProp(e);
  const hex=require('./ability-hex-command');
  const aura=e.sourceType==='class-activation'&&p.classAbility==='silencing-aura';
  if(!aura&&!blind&&!hex.isRoot(e)&&(e.sourceType!=='token-use'||!require('./token-effect-contract').definitionFor(p.tokenId)?.timingPermissions?.sabotageCurseWindow))return '';
  // A redirect settles before the Curse. Wait for any automatic Mark targets
  // before deciding Indulgence, even when a defense later saves the recipient.
  if(!blind&&e.status==='open'&&classes.forNative(s,e.actorPlayerId,'hex-maniac.cursed-mark')&&
    require('./class-hexproof-breaker').activeMarks(s,e.actorPlayerId).length)return '';
  const related=sageRows(s).filter(row=>row.linkedEventId===e.id);
  // Also recognize already settled declarations from pre-December 20 saves.
  if(related.some(r=>r.stage!=='reserved'))return '';
  const payer=s.players.find(t=>t.id===e.actorPlayerId);
  // A Role grants one ability. A retained Sanctuary can coexist with a current Indulgence.
  const others=s.players.filter(t=>t.id!==e.actorPlayerId);
  const benefactors=others.filter(t=>classes.forAbility(s,t.id,'sage.indulgence'));
  const sanctuaries=others.filter(t=>classes.forAbility(s,t.id,'sage.sanctuary'));
  if(!benefactors.length&&!sanctuaries.length&&!related.length)return '';
  const final=blind?{owners:prop.current(game,e).map(t=>t.trainerId),negative:true}:
    aura?{owners:[p.targetPlayerId],negative:p.targetPlayerId!==e.actorPlayerId}:
    hex.isRoot(e)?hex.targets(targetState,e.actorPlayerId,p):
    token(targetState,e.actorPlayerId,p.tokenId,{draft:p,targetPlayer:targetState.players.find(t=>t.id===p.targetPlayerId)});
  const direct=new Set(final.owners);
  final.owners.push(...markedOwners);
  if(p.tokenId!=='foresight-curse'&&markedOwners.some(id=>id!==payer.id))final.negative=true;
  const recipients=sanctuaries.filter(t=>final.owners.includes(t.id));
  const rows=[],messages=[];
  function post(player,sage,label,change){
    const before=player.balance,after=before+change.amount;
    if(!Number.isSafeInteger(before)||!Number.isSafeInteger(after))throw Error('Restore valid Sage payment balances.');
    player.balance=after;
    rows.push({...change,id:'sage:'+e.id+':final:'+rows.length,playerId:player.id,sageId:sage.id,linkedEventId:e.id,
      sourceType:label==='Indulgence'?'sage-indulgence':'sage-sanctuary',sourceLabel:label,stage:'settled',
      direction:change.amount<0?'spend':'gain',balanceBefore:before,balanceAfter:after,
      series:s.series,gym:Number(s.gym),phase:'battle',timestamp:now});
  }
  for(const hold of related){
    if(recipients.some(t=>t.id===hold.sageId))continue;
    post(s.players.find(t=>t.id===hold.playerId),{id:hold.sageId},'Sanctuary refund',{amount:-hold.amount});
    messages.push('Sanctuary reservation returned');
  }
  for(const sage of recipients){
    const held=related.some(r=>r.sageId===sage.id);
    const markOnly=!direct.has(sage.id);
    if(markOnly&&sageRows(s).some(r=>r.cursedMarkPayment&&r.sageId===sage.id&&r.series===s.series&&Number(r.gym)===Number(s.gym)))continue;
    if(!held)post(payer,sage,'Sanctuary',{...cash.payment(payer.balance,1000,cash.forcedPayment),
      ...(markOnly?{cursedMarkPayment:true}:{})});
    post(sage,sage,'Sanctuary',{...cash.quote(s,sage.id,1000),paymentType:held?cash.activationCost:cash.forcedPayment});
    messages.push((markOnly?'Sanctuary (Cursed Mark) · ':'Sanctuary · ')+payer.name+' paid '+sage.name+' $1,000'+(held?'':' (Forced Payment)'));
  }
  // Each effect user has one allowance across all sources. Targeting an Indulgence
  // holder excludes the use even when that holder has no Sanctuary to collect.
  const [benefactor]=benefactors;
  const excluded=benefactor&&others.some(t=>final.owners.includes(t.id)&&
    (benefactors.includes(t)||classes.forClass(s,t.id,'Sage')));
  if(benefactor&&final.negative&&!excluded&&
    !(s.moneyLedger||[]).some(r=>r.sourceType==='sage-indulgence'&&r.playerId===payer.id&&r.series===s.series&&Number(r.gym)===Number(s.gym))){
    const reward=cash.quote(s,payer.id,500);
    post(payer,benefactor,'Indulgence',reward);
    messages.push('Indulgence · '+payer.name+' +$'+reward.amount);
  }
  if(rows.length)(s.moneyLedger||=[]).unshift(...rows);
  return messages.length?' '+messages.join(' · ')+'.':'';
}
const sageRows=s=>(s.moneyLedger||[]).filter(r=>['sage-indulgence','sage-sanctuary'].includes(r.sourceType));
function snapshotConflict(game,incoming){
  if(!equal(sageRows(game.state),sageRows(incoming)))return 'Sage payments require the original declaration or its undo.';
}
function reason(s,rows){
  if(!rows?.length)return '';
  const after=new Map(rows.map(r=>[r.playerId,r.balanceAfter]));
  if(!equal(sageRows(s).filter(r=>r.linkedEventId===rows[0].linkedEventId),rows)||
    [...after].some(([id,balance])=>s.players.find(p=>p.id===id)?.balance!==balance))
    return 'Undo later changes to Sage payments and affected balances first.';
  return '';
}
function reverse(s,rows){
  if(!rows?.length)return;
  for(const r of [...rows].reverse())s.players.find(p=>p.id===r.playerId).balance=r.balanceBefore;
  s.moneyLedger=s.moneyLedger.filter(r=>!rows.some(row=>row.id===r.id));
}
module.exports={token,quote,commit,settle,reason,reverse,snapshotConflict};
