'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const {Dex}=require('pokemon-showdown');
const identity=require('./pokemon-identity');
const classes=require('./class-ability-source');
const inlineFlockSources=new Set(['encounter','legacy-encounter','legendary-hunt','momentum-wheel','release-recovery','class-choice','discovery']);
const active=p=>p && !['Removed','Released'].includes(p.status) && (p.rosterType||'Active')==='Active' && !p.rental && !p.classLease;
const species=p=>identity.normalizePokemonApiName(p.currentSpecies||p.name);
function rewardKey(state,playerId,pokemonId,mechanic){
  return JSON.stringify([state.series,Number(state.gym),playerId,pokemonId,mechanic]);
}
function rewarded(state,playerId,pokemonId,mechanic){
  const key=rewardKey(state,playerId,pokemonId,mechanic);
  return (state.rosterAcquisitions||[]).some(row=>row.rewardKeys.includes(key));
}

function classProgress(state,playerId,appraisalCopy){
  const hiker=classes.forClass(state,playerId,'Hiker');
  const collector=appraisalCopy||classes.forClass(state,playerId,'Collector');
  if(!hiker&&!collector)return null;
  const rows=state.rosterAcquisitions||[];
  const owned=rows.filter(row=>row.playerId===playerId);
  const progress={playerId};
  if(hiker){
    const earned=owned.filter(row=>row.hikerInstance===hiker.instanceId);
    const {available}=require('./class-trail-counters');
    const counters=earned.reduce((sum,row)=>sum+available(row),0);
    progress.hikerInstance=hiker.instanceId;
    progress.trail={counters,stoneEvsEarned:50*counters,noveltyProgress:earned.filter(row=>row.novelty).length%2};
  }
  if(collector){
    progress.obtainedTypes=[...new Set(owned.flatMap(row=>row.types))].sort();
    const action=require('./provisional-declaration-runtime').phaseFor(state)==='action';
    const candidates=new Map(),owners=new Map(),players=new Set(state.players.map(p=>p.id).filter(Boolean));
    if(action)for(const p of state.pokemonRecords||[]){
      owners.set(p.id,!owners.has(p.id)&&active(p)&&players.has(p.trainerId)?p.trainerId:null);
    }
    if(action)for(const row of rows){
      if(row.pokemonId&&row.playerId&&owners.get(row.pokemonId)===row.playerId&&row.series===state.series&&row.gym===Number(state.gym)&&row.phase==='action'){
        candidates.set(JSON.stringify([row.playerId,row.pokemonId]),{playerId:row.playerId,pokemonId:row.pokemonId,species:row.species});
      }
    }
    progress.appraiseCandidates=[...candidates.values()];
  }
  return progress;
}
// Call only after a committed acquisition command, never on a snapshot, return or carryover.
function record(before,after,kind,decision,acquisitionOrder,continuation=false){
  if(!decision?.id||!continuation&&(decision.acquisitionBatch||before.undoFoundation?.decisions?.at(-1)?.id===decision.id))return;
  const s=after.state,old=new Map((before.state.pokemonRecords||[]).map(p=>[p.id,p]));
  const returned=new Set((s.rosterLoans||[]).filter(l=>l.status==='completed'&&l.returnResult==='returned'&&before.state.rosterLoans?.some(prev=>prev.id===l.id&&prev.status==='active')).map(l=>JSON.stringify([l.pokemonId,l.originalLenderId])));
  const acquired=(s.pokemonRecords||[]).filter(p=>active(p)&&(!active(old.get(p.id))||old.get(p.id).trainerId!==p.trainerId)&&!returned.has(JSON.stringify([p.id,p.trainerId])));
  if(!acquired.length)return;
  if(acquisitionOrder){
    const order=new Map(acquisitionOrder.map((id,index)=>[id,index]));
    acquired.sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity));
  }
  const history=[...(s.rosterAcquisitions||[])];
  const rows=[],payments=[];
  for(const pokemon of acquired){
    const playerId=pokemon.trainerId,pokemonId=pokemon.id;
    const name=!old.has(pokemon.id)&&pokemon.acquiredSpeciesName ? identity.normalizePokemonApiName(pokemon.acquiredSpeciesName) : species(pokemon),types=[...(Dex.species.get(name).types||[])];
    const row={decisionId:decision.id,playerId,pokemonId,species:name,types,kind,series:s.series,gym:Number(s.gym),
      phase:require('./provisional-declaration-runtime').phaseFor(s),rewardKeys:[]};
    if(types.includes('Steel')||types.includes('Fire')){
      const mechanic=classes.forAbility(s,playerId,'mechanic.steel-spark');
      if(mechanic){
        row.steelSparkEligible=true;
        if(!history.some(r=>r.steelSpark&&r.playerId===playerId&&r.series===row.series&&r.gym===row.gym)){
          const id=rewardKey(s,playerId,pokemonId,'steel-spark');
          row.steelSpark={id,classInstanceId:mechanic.instanceId};
          row.rewardKeys.push(id);
        }
      }
    }
    const routeOffer=kind==='encounter'||kind==='legacy-encounter';
    // These sources already collect the trainer's Flock choice with the acquisition.
    const generatedBonus=!old.has(pokemon.id)&&Boolean(pokemon.acquisitionMetadata?.triggerPokemonId);
    const bird=classes.forAbility(s,playerId,'birdkeeper.flock-bonus');
    const resumedTheft=kind==='release-recovery'&&decision.quickBallEffect?.targetId===pokemonId;
    if(bird&&types.includes('Flying')&&(!inlineFlockSources.has(kind)||generatedBonus||resumedTheft)&&kind!=='flock-followup'){
      row.flockBonus=bird.instanceId;
      row.logId=s.log?.[0]?.id;
      // These commands can mint a new roster ID when a host replays the source.
      // Retain the random draw on the original choice while tracking ownership by exact ID.
      if(pokemon.honeySource&&kind==='encounter-token'&&decision.fightingDrawSourceKey)row.flockReplayOrigin=decision.fightingDrawSourceKey;
      if(kind==='paint'&&pokemon.paintedCopy)row.flockReplayOrigin=['paint',pokemon.paintedCopy.sourcePokemonId];
      if(kind==='class-award'&&pokemon.acquisitionMetadata?.sourceEventId)row.flockReplayOrigin=['class-award',pokemon.acquisitionMetadata.sourceEventId,name];
      if(generatedBonus&&pokemon.acquisitionMetadata.rewardReplayId)row.flockReplayOrigin=['generated-award',pokemon.acquisitionMetadata.rewardReplayId];
    }
    const bug=classes.forAbility(s,playerId,'bug-catcher.web-harvest');
    if(bug&&types.some(t=>t==='Bug'||t==='Ground')&&(!routeOffer||generatedBonus)){
      row.webHarvest=bug.instanceId;row.logId=s.log?.[0]?.id;
    }
    const hiker=classes.forNative(s,playerId,'hiker.trail-experience');
    if(hiker){
      row.hikerInstance=hiker.instanceId;
      const credit=mechanic=>{
        const key=rewardKey(s,playerId,pokemonId,mechanic);
        if(history.some(r=>r.rewardKeys.includes(key)))return false;
        row.rewardKeys.push(key);return true;
      };
      let counters=Number(types.some(t=>t==='Rock'||t==='Ground')&&credit('trail-type'));
      const novel=![...old.values()].some(p=>active(p)&&p.trainerId!==playerId&&species(p)===name);
      if(novel&&credit('trail-novelty')){
        row.novelty=true;
        if(history.filter(r=>r.playerId===playerId&&r.hikerInstance===hiker.instanceId&&r.novelty).length%2===1)counters++;
      }
      row.trailCounters=counters;
      if(counters&&!classes.frozen(hiker,'hiker.field-work')){
        const p=s.players.find(p=>p.id===playerId),income=require('./cash-income').quote(s,playerId,250*counters);
        const balanceAfter=p.balance+income.amount;
        if(!Number.isSafeInteger(p.balance)||!Number.isSafeInteger(balanceAfter))throw Error('Invalid Field Work balance.');
        const payment={...income,id:JSON.stringify(['field-work',decision.id,pokemonId]),playerId,pokemonId,sourceType:'field-work',
          sourceLabel:'Field Work',direction:'gain',series:s.series,gym:row.gym,phase:row.phase,sourceEffectId:decision.id,
          timestamp:s.log?.find(l=>l.id===decision.id)?.timestamp||pokemon.log?.at(-1)?.timestamp||after.updatedAt,balanceBefore:p.balance,balanceAfter};
        s.players=s.players.map(existing=>existing===p?{...p,balance:balanceAfter}:existing);
        s.moneyLedger=[payment,...(s.moneyLedger||[])];payments.push(payment);
      }
    }
    rows.push(row);history.push(row);
  }
  // The generated bonus is distinct from the Pokémon whose acquisition triggered it.
  for(const pokemon of acquired){
    const m=pokemon.acquisitionMetadata;
    const row=!old.has(pokemon.id)&&m?.triggerPokemonId&&rows.find(r=>r.pokemonId===m.triggerPokemonId&&r.playerId===pokemon.trainerId);
    if(row)row.rewardKeys.push(rewardKey(s,row.playerId,row.pokemonId,m.ability));
  }
  s.rosterAcquisitions=history;
  if(decision.acquisitionBatch){
    decision.acquisitionBatch.rows.push(...rows);
    decision.acquisitionBatch.payments.push(...payments);
  }else decision.acquisitionBatch={rows,payments,hadHistory:Object.hasOwn(before.state,'rosterAcquisitions'),hadLedger:Object.hasOwn(before.state,'moneyLedger')};
}
function peel(game,d){
  const patch=d.acquisitionBatch;if(!patch)return game.state;
  if(patch.rows.some(row=>row.steelSpark&&game.state.v2?.routeEffectOperationsBySeriesId?.[row.series]?.some(op=>op.sparkId===row.steelSpark.id)))
    throw Error('Undo the Steel Spark encounter first.');
  if(game.webHarvestChoices?.some(c=>c.sourceId===d.id))throw Error('Undo the Web Harvest choice first.');
  if(game.flockAcquisitionChoices?.some(c=>c.sourceId===d.id))throw Error('Undo the Flock Bonus choice first.');
  const state={...game.state},all=state.rosterAcquisitions||[];
  if(!equal(all.filter(r=>r.decisionId===d.id),patch.rows))throw Error('Restore the acquisition history before undoing this decision.');
  const last=all.findLastIndex(r=>r.decisionId===d.id);
  for(const award of patch.rows.filter(row=>row.steelSpark)){
    const index=all.findIndex(row=>row.steelSpark?.id===award.steelSpark.id);
    if(all.slice(index+1).some(row=>row.decisionId!==d.id&&row.steelSparkEligible&&row.playerId===award.playerId&&
      row.series===award.series&&row.gym===award.gym))throw Error('Undo the later qualifying Steel Spark acquisition first.');
  }
  if(all.slice(last+1).some(r=>patch.rows.some(p=>p.pokemonId===r.pokemonId||p.novelty&&r.novelty&&p.playerId===r.playerId&&p.hikerInstance===r.hikerInstance)))
    throw Error('Undo the dependent acquisition first.');
  state.rosterAcquisitions=all.filter(r=>r.decisionId!==d.id);
  const promotionBlock=choiceRemovalReason(game,state.rosterAcquisitions,all);
  if(promotionBlock)throw Error(promotionBlock);
  if(!state.rosterAcquisitions.length&&!patch.hadHistory)delete state.rosterAcquisitions;
  for(const payment of [...patch.payments].reverse()){
    const player=state.players.find(p=>p.id===payment.playerId);
    if(player?.balance!==payment.balanceAfter||!equal(state.moneyLedger?.find(p=>p.id===payment.id),payment))throw Error('Undo later Field Work balance changes first.');
    state.players=state.players.map(p=>p===player?{...p,balance:payment.balanceBefore}:p);
    state.moneyLedger=state.moneyLedger.filter(p=>p.id!==payment.id);
  }
  if(!patch.hadLedger&&!state.moneyLedger?.length)delete state.moneyLedger;
  return state;
}
// Custom Event/Modifier inverses own mutable staged state, while ordinary
// commands assign the returned state directly.
function restore(game,decision){
  const state=peel(game,decision);
  for(const key of ['rosterAcquisitions','players','moneyLedger']){
    if(Object.hasOwn(state,key))game.state[key]=state[key];else delete game.state[key];
  }
}
// Snapshot-owned Class releases restore several grants together. A passed
// choice also has to be reopened before its acquisition can be withdrawn.
function choiceRemovalReason(game,previous,current){
  const promotionBlock=require('./class-collector-promotion').removalReason(game,previous,current);
  if(promotionBlock)return promotionBlock;
  for(const d of game.undoFoundation?.decisions||[]){
    if(d.type==='undoAppraisal'&&d.status==='available'&&(current||[]).some(r=>r.decisionId===d.sourceId)&&
      !(previous||[]).some(r=>r.decisionId===d.sourceId))return 'Undo Appraise Collection before its acquisition.';
  }
  const choices=[...(game.flockAcquisitionChoices||[]),...(game.webHarvestChoices||[])];
  if(!choices.length)return '';
  const retained=new Set((previous||[]).map(r=>r.decisionId));
  return (current||[]).some(r=>!retained.has(r.decisionId)&&choices.some(c=>c.sourceId===r.decisionId))?'Undo the acquisition reward choice first.':'';
}
module.exports={record,peel,restore,rewardKey,rewarded,classProgress,choiceRemovalReason};
