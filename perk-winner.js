'use strict';
const {randomUUID}=require('node:crypto');
const perks=require('./perk-runtime');
const effects=require('./token-control-effects');
const declaration=require('./perk-referee-declaration');
const payday=require('./payday-costs');
const boundary=require('./post-payout-boundary');
const tribute='champion-s-tribute',shadow='shadow-realm';
const labels={tribute:"Champion’s Tribute",ban:'Shadow Realm · Ban',unban:'Shadow Realm · Unban'};
const tokens={tribute,ban:'extra-ban-token',unban:'unban-token'};
const actions=g=>Object.values(g.winnerPerkDeclarations||{});
const isRoot=e=>e?.sourceType==='perk-activation'&&[tribute,shadow].includes(e.payload?.perkId);
const isTribute=e=>isRoot(e)&&e.payload.perkId===tribute;

// Freeze ownership and exact brought identities before payout changes any roster.
function capture(game,result,archive){
  const s=game.state,owners=[];
  for(const row of result.placements.filter(r=>r.rank===1)){
    for(const perkId of [tribute,shadow]){
      if(perks.has(s,row.playerId,perkId))owners.push({playerId:row.playerId,perkId});
    }
  }
  if(!owners.length)return;
  const brought=[];
  if(owners.some(r=>r.perkId===tribute)){
    for(const {id} of s.players){
      const ids=archive?.(s.series,s.gym,id)||perks.registeredPartyIds(s,s.series,s.gym,id)||[];
      for(const pokemonId of new Set(ids)){
        const p=s.pokemonRecords?.find(p=>p.id===pokemonId);
        if(p&&!p.rental&&p.trainerId===id)brought.push({trainerId:id,pokemonId});
      }
    }
  }
  return {owners,brought};
}
function payment(game){
  const result=boundary.currentResult(game);
  if(!result?.finalizedAt)return;
  return game.gymPayments?.payments?.find(p=>!p.reversal&&p.result?.id===result.id&&p.winnerPerks);
}
function remaining(game,paid){
  if(!paid)return [];
  const used=actions(game).filter(d=>d.resultId===paid.result.id);
  return paid.winnerPerks.owners.flatMap(({playerId,perkId})=>{
    const steps=perkId===tribute?['tribute']:['ban','unban'];
    const step=steps.find(step=>!used.some(d=>d.playerId===playerId&&d.step===step));
    return step?[{playerId,perkId,step,resultId:paid.result.id}]:[];
  });
}
function pending(game){
  return remaining(game,payment(game)).length?'Choose or pass on Gym winner rewards in Trainer Perks before Victory Road.':'';
}
function ready(game){
  return !boundary.requiredReason(game)&&require('./referee-control-timing')(game.state,'team-rocket').open;
}
const context=s=>({series:s.series,gym:s.gym,phase:'battle-results',seriesOrder:s.seriesOrder||[]});
const key=effects.defaultSpeciesKey;
function banChoices(s){
  if(effects.ceasefireReason(s,'ban'))return [];
  const opts=context(s);
  const banned=new Set([...effects.activeStatuses(s,opts,r=>r.type==='ban'),...effects.legacyBanChoices(s,opts)].map(r=>key(r.targetPokemonName||r.speciesId)));
  return require('./token-declaration-legality').activeRosterRecords(s).filter(p=>p.id&&p.name&&p.rosterType==='Active'&&
    s.pokemonRecords.filter(m=>m.id===p.id).length===1&&s.players.filter(t=>t.id===p.trainerId).length===1&&
    !banned.has(key(p.name))&&!effects.speciesHasUnbanProtection(s,p.name,opts)&&!effects.speciesHasBanPhaseProtection(s,p.name,opts))
    .map(p=>({pokemonId:p.id,name:p.name,trainerId:p.trainerId}));
}
function unbanChoices(s,excluded){
  const opts=context(s);
  return [...effects.activeStatuses(s,opts,r=>r.type==='ban'),...effects.legacyBanChoices(s,opts)]
    .filter(r=>r.id&&(r.targetPokemonName||r.speciesId)&&key(r.targetPokemonName||r.speciesId)!==key(excluded||''))
    .map(r=>({statusId:r.id,name:r.targetPokemonName||r.speciesId}));
}
function affected(s,step,target){
  return step==='ban'?payday.tokenTargets(s,tokens.ban,{targetText:target.name}):step==='tribute'?[target.trainerId]:[];
}
function choices(game,row,paid){
  const s=game.state,{playerId,step,perkId}=row;
  if(!perks.has(s,playerId,perkId))return [];
  const ban=actions(game).find(d=>d.resultId===row.resultId&&d.playerId===playerId&&d.step==='ban');
  const list=step==='tribute'?require('./perk-tribute').choices(s,playerId,paid.winnerPerks.brought):
    step==='ban'?banChoices(s):unbanChoices(s,ban?.speciesName);
  return list.map(t=>({...t,cost:payday.quote(s,{payerId:playerId,affectedPlayerIds:affected(s,step,t)}).reduce((a,r)=>a+r.amount,0)}));
}
function view(game,controlled){
  const paid=payment(game),rows=remaining(game,paid).filter(r=>controlled.includes(r.playerId));
  if(!rows.length||!ready(game))return [];
  return rows.map(r=>({...r,title:labels[r.step],choices:choices(game,r,paid)}));
}
function open(game,c,now){
  const s=game.state,{playerId,perkId,step,resultId,pass,targetPokemonId,recipientId,trait,selectedStatusId}=c;
  const paid=payment(game),row=remaining(game,paid).find(r=>r.playerId===playerId&&r.perkId===perkId&&r.step===step&&r.resultId===resultId);
  if(!row||!ready(game))throw Error('This Gym winner reward is unavailable.');
  const activityId='winner:'+randomUUID(),title=labels[step];
  const d={activityId,playerId,perkId,step,resultId,pass};
  (game.winnerPerkDeclarations||={})[activityId]=d;
  if(pass){
    if(targetPokemonId||recipientId||trait||selectedStatusId)throw Error('Pass without choosing a target.');
    const id='pass:'+activityId;
    (s.log||=[]).unshift({id,playerId,action:'perk',category:'perks',type:'winner-reward',item:'Passed on '+title+'.',timestamp:now,undoable:true});
    (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoWinnerReward',activityId,playerId,
      phaseState:structuredClone(s.phaseState),status:'available',series:s.series,gym:s.gym});
    return;
  }
  const choice=choices(game,row,paid).find(t=>step==='unban'?selectedStatusId&&t.statusId===selectedStatusId:targetPokemonId&&t.pokemonId===targetPokemonId);
  if(!choice||(step==='unban'?targetPokemonId:selectedStatusId)||
      (step==='tribute'?!choice.recipients.some(r=>r.id===recipientId&&r.moves.includes(trait)):recipientId||trait))
    throw Error('Choose an eligible Gym winner reward and legal targets.');
  const target=targetPokemonId?s.pokemonRecords.find(p=>p.id===targetPokemonId):null;
  const fee=payday.commit(game,{payerId:playerId,affectedPlayerIds:affected(s,step,choice),sourceEffectId:activityId,paymentId:activityId},now);
  Object.assign(d,{paymentId:fee?.id||'',targetPokemonId,targetPlayerId:target?.trainerId||'',speciesName:choice.name,selectedStatusId,recipientId,trait});
  const details=step==='tribute'?'release '+target.name+' and teach '+trait+' to '+s.pokemonRecords.find(p=>p.id===recipientId).name:
    step+' '+choice.name+' league-wide';
  const payload={perkId,step,speciesName:choice.name,targetText:choice.name,selectedStatusId,recipientId,trait};
  declaration.publishInSourceWindow(game,d,target,{title,tokenId:tokens[step],tokenName:step==='tribute'?title:step==='ban'?'Extra Ban':'Unban',
    payload,logType:'winner-reward',undoType:'undoWinnerReward',message:'Respond before '+title+' resolves to '+details+'.',
    summary:'Used '+title+' to '+details+'.'},now);
}
function verify(game,e){
  const p=e.payload,d=game.winnerPerkDeclarations?.[require('./referee-teleport').consumptionEventId(game,e)];
  if(!isRoot(e)||!d||d.pass||d.playerId!==e.actorPlayerId||d.perkId!==p.perkId||d.step!==p.step||tokens[d.step]!==p.tokenId||
    d.targetPlayerId!==(e.targetPlayerId||'')||d.targetPlayerId!==(p.targetPlayerId||'')||d.targetPokemonId!==(p.targetPokemonId||'')||
    d.selectedStatusId!==(p.selectedStatusId||'')||d.trait!==(p.trait||'')||d.recipientId!==(p.recipientId||'')||
    d.speciesName!==p.speciesName)throw Error('The Gym winner declaration changed.');
  return d;
}
function checkOrder(game,activityId){
  const d=game.winnerPerkDeclarations?.[activityId];
  if(d&&actions(game).filter(r=>r.resultId===d.resultId).at(-1)!==d)return 'Undo the later winner reward first.';
  return '';
}
function reason(game,decision){
  const d=game.winnerPerkDeclarations?.[decision.activityId];
  if(!d||payment(game)?.result.id!==d.resultId||require('./provisional-declaration-runtime').phaseStateRecord(game.state)?.flowState!=='gymPayout'||
    game.victoryRoad?.rolls?.some(r=>r.resultId===d.resultId))return 'Restore the winner reward window first.';
  const later=checkOrder(game,d.activityId);if(later)return later;
  if(!d.pass){
    const event=game.state.interactionEvents?.find(e=>e.id===d.activityId);
    if(event?.status!=='open'||event.responses?.length)return 'Undo later Referee choices first.';
    verify(game,event);
  }
  return d.paymentId?payday.undoReason(game,d.paymentId):'';
}
function reverse(game,decision){
  const why=reason(game,decision);if(why)throw Error(why);
  const d=game.winnerPerkDeclarations[decision.activityId];
  if(d.paymentId)Object.assign(game,payday.reverse(game,d.paymentId));
  if(!d.pass)declaration.remove(game,d.activityId);
  delete game.winnerPerkDeclarations[decision.activityId];
}
module.exports={capture,pending,checkOrder,view,open,isRoot,isTribute,verify,reason,reverse,banChoices,unbanChoices};
