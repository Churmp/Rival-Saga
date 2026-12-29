'use strict';
const {randomUUID}=require('node:crypto');
const changes=require('./victory-road-all-in-consequences');
const classes=require('./class-ability-source');
const bonuses=require('./class-bonus-choice');
const used=(s,id)=>(s.moneyLedger||[]).some(r=>r.sourceType==='web-harvest'&&!r.undone&&r.playerId===id&&r.series===s.series&&Number(r.gym)===Number(s.gym));
function purchase(state,owner,sourceId,id,phase,now){
  const price=require('./modifier-economy').actionPrice(state,2000),cost=price.finalPrice,before=owner.balance;
  if(!Number.isSafeInteger(before)||before<cost)throw Error('Insufficient funds for Web Harvest.');
  const token=require('./token-inventory-runtime').temporaryCopy({id:'web-harvest:'+id,name:'Arena Trap',type:'TOKEN',canonicalId:'arena-trap',tokenDefinitionId:'arena-trap'},
    {id:'web-harvest-token:'+id,ownerPlayerId:owner.id,series:state.series,gym:state.gym,phase,sourceDefinitionId:'arena-trap',sourceActivationId:id,createdAt:now});
  Object.assign(token,{source:'Web Harvest',temporary:true,expiresAtSeries:state.series,expiresAtGym:state.gym});
  (owner.inventory||=[]).push(token);owner.balance-=cost;
  (state.moneyLedger||=[]).unshift({id,playerId:owner.id,amount:-cost,direction:'spend',sourceType:'web-harvest',sourceResultId:sourceId,gymModifierIds:price.modifierIds,gymModifierAdjustment:price.modifierAdjustment,sourceLabel:'Web Harvest',series:state.series,gym:state.gym,phase,timestamp:now,balanceBefore:before,balanceAfter:owner.balance});
}
function offers(game,playerId,flock=false,copySource){
  const s=game.state,source=copySource||classes.forAbility(s,playerId,flock?'birdkeeper.flock-bonus':'bug-catcher.web-harvest');
  if(bonuses.pending(s)||require('./trade-fighting-draw').pending(s))return [];
  const field=flock?'flockBonus':'webHarvest',choices=flock?game.flockAcquisitionChoices:game.webHarvestChoices;
  if(!source||(flock?!require('./class-flock-bonus').available(game,playerId):used(s,playerId)))return [];
  const phase=require('./provisional-declaration-runtime').phaseFor(s);
  const log=s.log||[];
  return (s.rosterAcquisitions||[]).filter(row=>{
    if(row.playerId!==playerId||row.series!==s.series||row.gym!==Number(s.gym)||row.phase!==phase)return false;
    if(copySource){
      // A non-Bug Catcher has no native prompt. Require the actual recent acquisition,
      // its still-live decision and the types recorded when the Pokémon joined.
      if(flock||!row.types?.some(t=>t==='Bug'||t==='Ground')||
         !game.undoFoundation?.decisions.some(d=>d.id===row.decisionId&&d.status==='available')||
         !s.pokemonRecords.some(p=>p.id===row.pokemonId&&p.trainerId===playerId))return false;
      const inline=s.v2?.routeEncounterBySeriesId?.[s.series]?.routes?.some(route=>route.encounterResults?.some(r=>
        r.playerId===playerId&&r.webHarvest?.acquisitionLogId===row.decisionId&&r.webHarvest.status!=='pending'));
      if(inline)return false;
    }else if(!Object.hasOwn(row,field)||row[field]!==source.instanceId)return false;
    if((choices||[]).some(c=>c.sourceId===row.decisionId&&c.playerId===playerId&&(!flock||!c.pokemonId||c.pokemonId===row.pokemonId)))return false;
    const logId=row.logId||(copySource&&row.decisionId);
    const index=logId?log.findIndex(e=>e.id===logId&&!e.undone):log.length;
    return index>=0&&!log.slice(0,index).some(e=>e.playerId===playerId&&e.undoable&&!e.undone&&
      !(e.fightingDrawTradeId&&e.fightingDrawTradeId===log[index]?.transactionId)&&
      !(e.acquisitionSourceId===row.decisionId&&['flock-bonus-choice','web-harvest-choice','acquisition-bonus'].includes(e.type)));
  }).map(r=>({command:flock?'acquisition-flock':'acquisition-harvest',playerId,sourceId:r.decisionId,pokemonId:r.pokemonId,
    name:s.pokemonRecords.find(p=>p.id===r.pokemonId)?.name||r.species,...(flock?{}:{price:require('./modifier-economy').actionPrice(s,2000).finalPrice})}));
}
function execute(game,userId,c,now,copySource){
  const fail=(status,error)=>({ok:false,status,error});
  const flock=c.command==='acquisition-flock',label=flock?'Flock Bonus':'Web Harvest';
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the acquiring trainer may choose '+label+'.');
  if(!['take','pass'].includes(c.choice)||![c.requestId,c.sourceId,c.pokemonId].every(v=>typeof v==='string'&&v.length&&v.length<=400)||Object.keys(c).some(k=>!['command','playerId','sourceId','pokemonId','requestId','expectedVersion','clientId','choice'].includes(k)))return fail(400,'Invalid '+label+' choice.');
  const fingerprint=JSON.stringify([c.command,c.playerId,c.sourceId,c.pokemonId,c.choice]),prior=(game.rosterReceipts||[]).find(r=>r.userId===userId&&r.id===c.requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'This request belongs to a different choice.');
  if(c.expectedVersion!==game.version||!offers(game,c.playerId,flock,copySource).some(r=>r.sourceId===c.sourceId&&r.pokemonId===c.pokemonId))return fail(409,'Refresh the current '+label+' choice.');
  const next=structuredClone(game),s=next.state,id=randomUUID(),phase=require('./provisional-declaration-runtime').phaseFor(s);
  let bonus,offer;
  if(c.choice==='take'){
    try{
      if(flock){
        const p=s.pokemonRecords.find(row=>row.id===c.pokemonId&&row.trainerId===c.playerId);
        if(!p)throw Error('Restore the acquired Pokémon before taking Flock Bonus.');
        const occurrences=s.rosterAcquisitions.filter(row=>row.playerId===c.playerId&&row.pokemonId===p.id).length;
        const trigger=s.rosterAcquisitions.find(row=>row.decisionId===c.sourceId&&row.playerId===c.playerId&&row.pokemonId===p.id);
        ({flockBonus:bonus,offer}=bonuses.start(next,p,{sourceId:id,
          sourceKey:['acquisition',trigger.flockReplayOrigin||p.id,occurrences],now,useFlockBonus:true,flockOnly:true}));
      }else purchase(s,s.players.find(p=>p.id===c.playerId),c.sourceId,id,phase,now);
    }catch(error){return fail(409,error.message);}
  }
  const choices=flock?'flockAcquisitionChoices':'webHarvestChoices';
  (next[choices]||=[]).push({id,sourceId:c.sourceId,playerId:c.playerId,pokemonId:c.pokemonId});
  const decision={id,type:flock?'undoAcquisitionFlock':'undoAcquisitionHarvest',playerId:c.playerId,status:'available',series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),patch:changes.diff(game.state,s),...(bonus?{bonus}:{})};
  bonuses.attach(next,decision,offer,now);
  const parent=next.undoFoundation?.decisions?.find(d=>d.id===c.sourceId);
  if(parent?.type==='undoRouteAcquisition'||parent?.bonusRootId)decision.bonusRootId=parent.bonusRootId||parent.id;
  if(['undoRouteFly','undoRouteDragonCalling'].includes(parent?.type)||parent?.flyOpportunityId)decision.flyOpportunityId=parent.flyOpportunityId||parent.opportunityId;
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(decision);
  (s.log||=[]).unshift({id,playerId:c.playerId,action:'class',category:'classes',acquisitionSourceId:c.sourceId,type:flock?'flock-bonus-choice':'web-harvest-choice',item:c.choice==='pass'?'Passed '+label:offer?'Flock Bonus · Rolled a Flying Pokémon.':bonus?'Flock Bonus: obtained '+bonus.pokemon.name:'Web Harvest: purchased Temporary Arena Trap',series:s.series,gym:s.gym,phase,timestamp:now,undoable:true});
  if(bonus)require('./acquisition-history').record(game,next,'flock-followup',decision);
  (next.rosterReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){
  if(d.bonus){const blocked=require('./class-flock-bonus').reason(game,d.bonus);if(blocked)return blocked;}
  return changes.reason(game.state,d.patch)?'Undo later acquisition reward changes first.':'';
}
function reverse(game,d){
  game.state=changes.reverse(game.state,d.patch);
  if(d.bonus)delete game.flockBonusUses[d.bonus.useKey];
  const choices=d.type==='undoAcquisitionFlock'?'flockAcquisitionChoices':'webHarvestChoices';
  game[choices]=game[choices].filter(c=>c.id!==d.id);
}
module.exports={purchase,offers,used,execute,reason,reverse};
