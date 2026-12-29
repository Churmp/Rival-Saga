'use strict';
const {randomUUID,randomInt}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const authority=require('./room-authority.js');
const timing=require('./provisional-declaration-runtime.js');
const runtime=require('./temporary-action-runtime.js');
const draws=require('./temporary-offer-draws.js');
const dragon=require('./temporary-dragon-deals.js');
const vending=require('./temporary-vending-effects.js');
const keys=['players','pokemonRecords','pokemonLog','lingeringStatuses','temporaryActionGrants','temporaryDelayedRewards','moneyLedger','actionServiceSessions','temporaryVendingEffects','temporaryVendingFollowups','perkSystem'];
const snapshot=s=>require('./temporary-action-commands.js').snapshot(s,keys);
function execute(game,userId,c,now,deps={}) {
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId)return fail(401,'Sign in to visit.');
  const allowed=['command','playerId','grantId','sessionId','offerId','donorId','moveNames','abilityName','pokemonId','pokemonIds','locationId','inventoryId','tokenId','gamble','requestId','expectedVersion','clientId'];
  if(!['start','resolve'].includes(c.command) || Object.keys(c).some(k=>!allowed.includes(k))
    || ![c.playerId,c.grantId,c.requestId].every(v=>typeof v==='string' && v.length>0 && v.length<=200)
    || ['sessionId','offerId','donorId','abilityName','pokemonId','locationId','inventoryId','tokenId'].some(k=>c[k]!==undefined && (typeof c[k]!=='string' || c[k].length>200))
    || c.gamble!==undefined && typeof c.gamble!=='boolean'
    || c.pokemonIds!==undefined && (!Array.isArray(c.pokemonIds) || c.pokemonIds.length>2 || c.pokemonIds.some(v=>typeof v!=='string' || v.length>200))
    || c.moveNames!==undefined && (!Array.isArray(c.moveNames) || c.moveNames.length>3 || c.moveNames.some(v=>typeof v!=='string' || v.length>100)))return fail(400,'Invalid offer selection.');
  if(!authority.controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'You do not control this Trainer.');
  const fingerprint=JSON.stringify(allowed.filter(k=>!['expectedVersion','clientId','requestId'].includes(k)).map(k=>c[k]));
  const prior=game.temporaryOfferReceipts?.find(r=>r.id===c.requestId && r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game,outcome:prior.outcome}:fail(409,'Request ID already used.');
  if(!Number.isInteger(c.expectedVersion) || c.expectedVersion!==game.version)return fail(409,'Reload the current game before continuing.');
  const next=structuredClone(game),s=next.state,random=deps.random || (()=>randomInt(1000000)/1000000);
  try {
    const gym=timing.actionGymState(s),decision=timing.actionDecisionContext(s),accepted=timing.activeDestinationCommit(gym),player=s.players.find(p=>p.id===c.playerId);
    if(timing.phaseFor(s)!=='action')throw Error('This visit requires Action Phase.');
    const gymKey=`${s.series}:G${Number(s.gym)}`;
    if(next.serverLockedTeams?.[gymKey]?.includes(player.id) || s.battleTeams?.[gymKey]?.[player.id]?.locked)throw Error('Unlock your team before visiting.');
    let session,summary,releasedPokemonId,buffApplication,cost=0;
    const before=snapshot(s),beforeGym=structuredClone(gym);
    if(c.command==='start') {
      const choice=runtime.choices(s,player.id).find(g=>g.id===c.grantId && ['dragons-den','vending-machine'].includes(g.type) && g.status==='active');
      if(!choice)throw Error('This temporary destination is no longer available.');
      if(decision.operation || timing.blockingActivity(s) || (!(s.testingTools?.freeMode || s.testingTools?.ignoreTurnOrder) && decision.currentPlayerId!==player.id)
        || timing.actionUsed(gym,player.id,s)>=timing.actionAllowanceForLocation(s,player.id,choice.type))throw Error('This visit requires your available Action turn.');
      if(!accepted || accepted.status!==timing.DESTINATION_STATES.ACCEPTED || accepted.playerId!==player.id || accepted.locationId!==choice.type || accepted.serviceId!==choice.type+'-visit')throw Error('Reserve this destination first.');
      beforeGym.destinationCommit=null;
      Object.assign(accepted,{releasedAt:accepted.releasedAt || '',releaseReason:accepted.releaseReason || '',completedAt:accepted.completedAt || ''});
      let grant=s.temporaryActionGrants?.find(g=>g.id===choice.id);
      if(!grant){grant=runtime.grant(s,{id:choice.id,type:choice.type,playerId:player.id,sourceId:choice.id,startsAtGym:Number(s.gym),now});grant.demo=true;}
      const replayKey=JSON.stringify([grant.id,grant.completedVisits.length+1]);
      const isVending=choice.type==='vending-machine';
      const revealed=draws.reveal(next,replayKey,()=>isVending?vending.prepare(s,player.id,random):dragon.prepare(s,player.id,random,now));
      const actionVisitId=randomUUID(),operationId='action-operation-'+actionVisitId;
      session={id:randomUUID(),actionVisitId,playerId:player.id,series:s.series,gym:Number(s.gym),locationId:choice.type,locationName:runtime.catalogue[choice.type].label,grantId:grant.id,replayKey,
        status:'active',createdAt:now,serverOwned:true,pending:{type:isVending?'vending-offer':'dragon-deal'},purchases:[],results:[],...revealed};
      (s.actionServiceSessions ||= []).unshift(session);
      (gym.playerVisits[player.id] ||= []).push({id:actionVisitId,playerId:player.id,locationId:choice.type,locationName:session.locationName,serviceId:choice.type+'-visit',serviceLabel:'Visit '+session.locationName,actionCost:1,series:s.series,gym:Number(s.gym),phase:'action',createdAt:now,placeholder:false,actionOperationId:operationId,actionOperationStatus:'resolving'});
    timing.recordActionGrant(s,player.id,gym.playerVisits[player.id].at(-1),choice.type);
      (gym.actionOperations ||= []).push({id:operationId,visitId:actionVisitId,playerId:player.id,actionNumber:accepted.actionNumber,locationId:choice.type,locationName:session.locationName,serviceId:choice.type+'-visit',committed:true,committedAt:now,status:'resolving',linkedFeatureType:'action-service',linkedFeatureSessionId:session.id,linkedPendingSituationId:'',completedAt:'',completionReason:''});
      gym.activeActionOperationId=operationId;accepted.status=timing.DESTINATION_STATES.RESOLVING;accepted.operationId=operationId;
      summary=isVending?'Spent 1 Action at Vending Machine. Choose one of three revealed offers.':'Spent 1 Action at Dragon’s Den. '+revealed.pokemonName+' was selected. Choose one of the three revealed Deals.';
    } else {
      session=s.actionServiceSessions?.find(v=>v.id===c.sessionId && v.playerId===player.id && v.grantId===c.grantId && ['dragons-den','vending-machine'].includes(v.locationId) && v.status==='active' && v.series===s.series && Number(v.gym)===Number(s.gym));
      if(!session || !session.pending || decision.operation?.linkedFeatureSessionId!==session.id || decision.operation.playerId!==player.id)throw Error('Resume your active temporary visit.');
      const shelter=require('./temporary-action-shelter');
      if(session.locationId==='dragons-den'&&!deps.shelter&&shelter.locked(game,session.id))throw Error('Resolve or undo the existing Rescue Shelter choice first.');
      const result=deps.negated?{cost:deps.shelter.cost,summary:'Rescue Shelter prevented the donor release and Dragon Deal reward.'}:session.locationId==='vending-machine'?(session.pending.type==='vending-talent'?vending.resolveBonus(next,player,session,c,now):vending.apply(next,player,session,c,now,random)):dragon.resolve(next,player,session,c,now);const price=require('./modifier-economy').actionPrice(s,result.cost);cost=price.finalPrice;summary=result.summary;
      if(result.releasedPokemonId&&!deps.shelter){
        const offered=shelter.offer(game,session.locationId,userId,c,session.id,result,fingerprint,now);
        if(offered)return offered;
      }
      if(deps.negated&&player.balance<result.cost)throw Error('The Deal is no longer affordable.');
      releasedPokemonId=result.releasedPokemonId;
      if(result.buffedPokemonId)buffApplication={playerId:player.id,pokemonId:result.buffedPokemonId,effectName:result.effectName,applicationId:session.id};
      const balanceBefore=player.balance;player.balance-=cost;
      if(cost)(s.moneyLedger ||= []).unshift({id:randomUUID(),playerId:player.id,amount:-cost,direction:'spend',sourceType:'temporary-action',sourceLabel:session.locationName,balanceBefore,balanceAfter:player.balance,actionVisitId:session.actionVisitId,series:s.series,gym:s.gym,phase:'action',timestamp:now,gymModifierIds:price.modifierIds,gymModifierAdjustment:price.modifierAdjustment});
      session.results.push(summary);
      if(!result.pending) {
      next.temporaryActionClosureOutcomes ||= {};
      const closure=runtime.finish(s,session.grantId,session.actionVisitId,()=>{
        if(!Object.hasOwn(next.temporaryActionClosureOutcomes,session.replayKey))next.temporaryActionClosureOutcomes[session.replayKey]=random();
        return next.temporaryActionClosureOutcomes[session.replayKey];
      },now);
      session.pending=null;session.status='completed';session.completedAt=now;session.offerId=session.selectedOfferId || c.offerId;
      Object.assign(decision.operation,{status:'completed',completedAt:now,completionReason:session.locationName+' resolved'});
      gym.activeActionOperationId='';
      const visit=gym.playerVisits[player.id].find(v=>v.id===session.actionVisitId);visit.actionOperationStatus='completed';
      if(accepted){accepted.status=timing.DESTINATION_STATES.COMPLETED;accepted.completedAt=now;}
      gym.destinationCommit=null;
      summary+=' '+(closure.closed?'Access closed.':'Access remains open.');
      }
    }
    const id=randomUUID(),type='undoTemporaryOffer';
    (s.log ||= []).unshift({id,playerId:player.id,player:player.name,category:'action',type:c.command==='start'?'temporary-offer-start':'temporary-action-visit',actionVisitId:session.actionVisitId,actionServiceSessionId:session.id,series:s.series,gym:s.gym,phase:'action',timestamp:now,summary,undoable:true,undoData:{actionType:type,playerId:player.id}});
    const tax=buffApplication&&require('./perk-tax-collector').collect(next,[buffApplication],now);
    const vultureOffer=releasedPokemonId&&require('./perk-vulture').openForOwner(next,session.id,player.id,releasedPokemonId,now);
    (next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push({id,type,playerId:player.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',before,after:snapshot(s),beforeGym,afterGym:structuredClone(gym),...(vultureOffer?{vultureOffer}:{})});
    if (releasedPokemonId) {
      const donor = before.pokemonRecords.find(pokemon => pokemon.id === releasedPokemonId);
      require('./class-cold-storage').attach(next, next.undoFoundation.decisions.at(-1), [donor], now);
    }
    if(tax)next.undoFoundation.decisions.at(-1).taxCollector=tax;
    if(buffApplication)require('./trainer-coin-progress').captureCustomizationDecision(s,next.undoFoundation.decisions.at(-1),[buffApplication],now);
    const outcome={summary,cost,sessionId:session.id};
    (next.temporaryOfferReceipts ||= []).push({id:c.requestId,userId,fingerprint,outcome});
    next.version++;next.updatedAt=now;return {ok:true,game:next,outcome};
  } catch(error){return fail(409,error.message);}
}
function reason(game,d){
  const blocked = require('./class-cold-storage').sourceReason(game, d);
  if (blocked) return blocked;
  const opened=(d.after.actionServiceSessions||[]).find(v=>v.locationId==='dragons-den'&&v.status==='active'&&
    !(d.before.actionServiceSessions||[]).some(prior=>prior.id===v.id));
  if(opened&&require('./temporary-action-shelter').locked(game,opened.id))return 'Undo the Rescue Shelter declaration before the visit.';

  if(d.vultureOffer){try{require('./perk-vulture').withoutOffer(game,d.vultureOffer);}catch(error){return error.message;}}
  return require('./temporary-action-commands').matchesDecisionSnapshot(game.state,d) && equal(timing.actionGymState(game.state),d.afterGym)?'':'Undo later visit, Pokémon or resource changes first.';
}
function reverse(game,d){
  if (d.coldStorageAwards?.length) require('./class-cold-storage').reverseSource(game, d);
  if(d.vultureOffer)Object.assign(game,require('./perk-vulture').withoutOffer(game,d.vultureOffer));
  for(const key of keys){if(d.before[key]===null)delete game.state[key];else game.state[key]=structuredClone(d.before[key]);}
  const gym=timing.actionGymState(game.state);for(const key of Object.keys(gym))delete gym[key];Object.assign(gym,structuredClone(d.beforeGym));
}
module.exports={execute,reason,reverse};
