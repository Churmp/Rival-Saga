'use strict';

const classes=require('./class-ability-source');
const timing=require('./provisional-declaration-runtime');
const {currentResult}=require('./post-payout-boundary');
const research=require('./class-ruin-research');
const field='class:ruin-maniac.field-research',ancient='class:ruin-maniac.ancient-power';

const tmRewards=new Map([
  ['Mystic',{key:'class:mystic.psychic-tm',task:'psychic-tm'}],
  ['Ninja',{key:'class:ninja.toxic',automatic:true}],
  ['Ruin Maniac',{key:'class:ruin-maniac.rock-collection',task:'rock-tm'}],
  ['Guitarist',{key:'class:guitarist.sound-tm',task:'sound-normal-electric-tm'}]
]);

function tmUsage(game,id,source,reward){
  const s=game.state,receipt=source.record?.fixedGrantReceipt;
  // Inventory can outlive the Class. Only the matching acquisition counts.
  const used=source.kind==='primary'&&Boolean(s.classAcquisitions?.some(session=>
    session.targetPlayerId===id&&session.classInstanceId===source.instanceId&&
    session.series===s.series&&session.gym===Number(s.gym)&&
    (reward.automatic
      ? receipt?.classInstanceId===source.instanceId&&receipt.className===source.className&&
        receipt.sourceEventId===session.id&&receipt.inventoryIds?.length===1
      : session.requiredEffects?.some(t=>t.kind===reward.task&&t.status==='completed'&&t.productId))));
  return {playerId:id,kind:source.kind,key:reward.key,used};
}

function tmChoice(game,id,source,reward,usage){
  const {key,task}=reward,s=game.state;
  if(!classes.forNative(s,id,key.slice(6))?.record)
    return {key,status:'blocked',reason:source.record?'This ability is currently suppressed.':'Restore this Class before review.'};
  if(source.kind!=='primary')return {key,status:'waiting',reason:'Secondary access does not grant Class setup rewards.'};
  if(usage.some(r=>r.playerId===id&&r.key===key&&r.kind===source.kind&&r.used))
    return {key,status:'spent',reason:'Permanent TM received.'};
  if(reward.automatic)return {key,status:'waiting',reason:'Granted automatically when you obtain this Class.'};
  const session=s.classAcquisitions?.find(r=>!['completed','queued'].includes(r.status));
  if(session?.targetPlayerId===id&&session.classInstanceId===source.instanceId&&session.status==='awaiting-on-obtain'){
    const pending=require('./class-owner-choice-view').currentTask(game,session,[task]);
    if(!pending?.options?.length||session.series!==s.series||session.gym!==Number(s.gym)||
        session.phase!==timing.phaseFor(s)||game.rebrandOrigins[session.id].controllerPlayerId!==session.controllerPlayerId)
      return {key,status:'blocked',reason:'Restore the current Class choice before continuing.'};
    return {key,status:'decision',reason:'Choose one permanent TM in Live Referee.'};
  }
  return {key,status:'waiting',reason:'Available only when obtaining this Class.'};
}

// Only the active payment establishes use. Private selections and the
// current inventory cannot distinguish pending, spent and reversed awards.
function publicRows(game,id,source){
  const {className,kind}=source,reward=tmRewards.get(className);
  if(className==='Actor'){
    const gymId=require('./private-gameplay-delivery').gymKey(game.state);
    return [{playerId:id,kind,key:'class:actor.costume-change',used:require('./class-costume-change').fee(game,gymId,id)>0}];
  }
  if(!reward)return [];
  const tm=tmUsage(game,id,source,reward);
  if(className!=='Ruin Maniac')return [tm];
  const result=currentResult(game);
  const paid=result?.finalizedAt&&game.gymPayments?.payments?.find(p=>p.id===result.paymentId&&!p.reversal)?.ruinResearch;
  return [
    tm,
    {playerId:id,kind,key:field,used:Boolean(paid?.items?.some(r=>r.playerId===id))},
    {playerId:id,kind,key:ancient,used:Boolean(paid?.changes?.some(c=>c.add.some(b=>b.sourcePlayerId===id)))}
  ];
}

function costumeStatus(game,id){
  const key='class:actor.costume-change',s=game.state;
  if(!classes.forAbility(s,id,'actor.costume-change')?.record)
    return {key,status:'blocked',reason:'Costume Change is unavailable while Actor is suppressed.'};
  const costume=require('./class-costume-change');
  const gymId=require('./private-gameplay-delivery').gymKey(s);
  const battle=costume.nextBattle(game,id,gymId);
  if(!battle)return {key,status:'waiting',reason:'Review before your next Rival Battle.'};
  if(s.battleTeams?.[gymId]?.[id]?.costumeChanges?.[battle.id])
    return {key,status:'spent',reason:'Illusion selected for this battle. You can withdraw it before battle starts.'};
  return costume.options(game,id)?{key,status:'ready',reason:'Choose one teammate for your next battle. Pay $1,000 at Gym payout.'}:
    {key,status:'waiting',reason:'Prepare your lineup before choosing Illusion.'};
}

function ownerRows(game,id,offers,usage){
  const rows=[];
  const master=classes.master(game.state,id);
  if(master&&!classes.forClass(game.state,id,master.className)){
    const ability=master.masterAbilityId,key='class:'+ability;
    if(ability==='actor.costume-change')rows.push(costumeStatus(game,id));
    if(ability==='sailor.treasure-island')rows.push({key,...require('./class-sailor-island').guidance(game,id,offers)});
    if(master.className==='Ruin Maniac')rows.push(...researchRows(game,id,master,offers,usage).filter(row=>row.key===key));
  }
  for(const source of classes.sourcesForPlayer(game.state,id)){
    const reward=tmRewards.get(source.className);
    if(reward)rows.push(tmChoice(game,id,source,reward,usage));
    if(source.className==='Actor'&&classes.forAbility(game.state,id,'sailor.helping-hand')?.roleId){
      const gift=offers?offers.helpingHandOptions?.find(o=>o.playerId===id):require('./class-sailor').helpingHand(game,id);
      const ready=gift?.targets.some(t=>!t.reason);
      rows.push({key:'class:sailor.helping-hand',actorRole:true,status:ready?'ready':'waiting',
        reason:ready?'Sending one offer spends this Role. The recipient must accept to gain the Action.':
          gift?'No eligible recipient right now.':'Review during the Action Phase.'});
    }
    if(source.className==='Actor'){
      rows.push(costumeStatus(game,id));
      const island=require('./class-sailor-island');
      if(classes.forAbility(game.state,id,'sailor.treasure-island')?.roleId||island.pending(game,id)?.actorPatch){
        rows.push({key:'class:sailor.treasure-island',actorRole:true,...island.guidance(game,id,offers)});
      }
    }
    if(source.className==='Ruin Maniac')rows.push(...researchRows(game,id,source,offers,usage));
  }
  return rows;
}

function researchRows(game,id,source,offers,usage){
  const result=currentResult(game);
  let info;
  return [field,ancient].map(key=>{
    const row=(status,reason)=>({key,status,reason});
    if(source.masterAbilityId!==key.slice(6)&&!classes.forNative(game.state,id,key.slice(6))?.record)
      return row('blocked',source.record?'This ability is currently suppressed.':'Restore this Class before review.');
    if(result?.finalizedAt){
      const used=usage.some(r=>r.playerId===id&&r.kind===source.kind&&r.key===key&&r.used);
      return used?row('spent','Awarded at Gym payment.'):row('waiting','Gym payment is complete.');
    }
    if(timing.phaseFor(game.state)!=='battle-results')return row('waiting','Check Battle Results after the battles finish.');
    if(timing.blockingActivity(game.state))return row('waiting','Finish the current interaction first.');
    if(!info){
      const offer=offers?.ruinResearch?.find(r=>r.playerId===id);
      info=offer?{offer,shards:offer.shards}:research.review(game,id);
    }
    if(!info||info.offer?.unavailable)return row('blocked','Restore the completed Battle Party before reviewing rewards.');
    if(key===field)return row('waiting',info.shards?
      'Gym payment automatically awards '+info.shards+(info.shards===1?' Shard.':' Shards.'):'No qualifying Pokémon this Gym.');
    if(info.saved)return row('waiting','Recipients saved. Ancient Power applies at Gym payment.');
    if(!info.offer)return row('waiting','No eligible recipient choice this Gym.');
    return row('ready',info.offer.pokemon.some(p=>p.moves.length)?
      'Choose recipients for the Level and TM Move. You can choose the same Pokémon twice.':
      'Choose one eligible Pokémon to gain a Level.');
  });
}

module.exports={publicRows,ownerRows,costumeStatus,tmChoice,tmUsage};
