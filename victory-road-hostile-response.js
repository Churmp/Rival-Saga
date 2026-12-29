'use strict';
const perkShuffle=require('./victory-road-perk-shuffle');
const greatReset=require('./victory-road-great-reset');

const equal = require('node:util').isDeepStrictEqual;
const key = require('./pokemon-identity').pokemonRuleKey;
const sourceType = 'victory-road-hostile';
const classShuffle=require('./victory-road-class-shuffle');
const cash=require('./victory-road-new-world-order');
const tax=require('./victory-road-tax-season');
const smog=require('./victory-road-smog');
const newTricks=require('./victory-road-new-tricks');
const chairs=require('./victory-road-chairs');
const waiver=require('./victory-road-waiver');
const roulette=require('./victory-road-roster-roulette');
const loanShark=require('./victory-road-loan-shark');
const takeover=require('./victory-road-takeover');
const endRoad=require('./victory-road-end-road');
const forcedTrade=require('./victory-road-forced-trade');
const noEscape=require('./victory-road-no-escape');
const bluntmons=require('./victory-road-bluntmons');
const replacement=require('./format-replacement-hostile');
const moveFormats=require('./perk-move-formats');
const rewardRoll=(game,id)=>moveFormats.source(game,id)||roadSource(game,id);
const roadSource=(game,id)=>(game.formatReplacementLedger?.records||[]).some(r=>r.id===id)?replacement.read(game,id):game.victoryRoad?.rolls.find(r=>r.id===id);
const embargo=require('./victory-road-total-embargo');
const rebrand=require('./victory-road-rebrand');
const loadout=require('./victory-road-loadout');
const trainerReward=roll=>greatReset.supported(roll)||perkShuffle.supported(roll)||classShuffle.supported(roll)||cash.supported(roll)||replacement.supported(roll)||bluntmons.supported(roll)||loadout.supported(roll)||embargo.supported(roll)||rebrand.supported(roll);
const trainerModule=roll=>greatReset.supported(roll)?greatReset:perkShuffle.supported(roll)?perkShuffle:classShuffle.supported(roll)?classShuffle:cash.supported(roll)?cash:replacement.supported(roll)?replacement:bluntmons.supported(roll)?bluntmons:loadout.supported(roll)?loadout:rebrand.supported(roll)?rebrand:embargo;
const downgrade=require('./victory-road-downgrade');
const incinerate=require('./victory-road-incinerate');
const seizure=require('./victory-road-asset-seizure');
const resourceReward=roll=>incinerate.supported(roll)||seizure.supported(roll);
const resourceModule=roll=>seizure.supported(roll)?seizure:incinerate;
const exactReward=roll=>tax.supported(roll)||waiver.supported(roll)||roulette.supported(roll)||chairs.supported(roll)||loanShark.supported(roll)||takeover.supported(roll)||endRoad.supported(roll)||forcedTrade.supported(roll)||noEscape.supported(roll)||newTricks.supported(roll)||smog.supported(roll)||downgrade.supported(roll);
const rewardName=roll=>greatReset.supported(roll)?'The Great Reset':perkShuffle.supported(roll)?'Perk Shuffle':classShuffle.supported(roll)?(roll.sliceId==='identity-crisis'?'Identity Crisis':'Class Shuffle'):cash.supported(roll)?'New World Order':tax.supported(roll)?'Tax Season':(replacement.supported(roll)||bluntmons.supported(roll))?require('./victory-road-runtime').gateById('format').slices.find(s=>s.id===roll.sliceId).name:waiver.supported(roll)?'Waiver Claim':roulette.supported(roll)?'Roster Roulette':chairs.supported(roll)?'Musical Chairs':loanShark.supported(roll)?'Loan Shark':takeover.supported(roll)?'Hostile Takeover':endRoad.supported(roll)?'End of the Road':forcedTrade.supported(roll)?'Forced Trade':loadout.single(roll)?'Perk Rebrand':loadout.supported(roll)?'Loadout Reroll':rebrand.supported(roll)?'Rebrand':bluntmons.supported(roll)?'Bluntmons':trainerReward(roll)?'Total Embargo':noEscape.supported(roll)?'No Escape':newTricks.supported(roll)?'New Tricks':resourceReward(roll)?(seizure.supported(roll)?'Asset Seizure':'Incinerate'):downgrade.supported(roll)?(roll.sliceId==='surging-strikes'?'Surging Strikes':'Wicked Blow'):smog.supported(roll)?'The Smog Thickens':'Restriction Order';

// Server-only source adapter. A reward is never represented by a fabricated
// Token consumption. The command that opens it must commit these exact choices
// in the private reward ledger in the same transaction as the public activity.
function selectedRoll(game, rollId) {
  const perk=moveFormats.source(game,rollId);
  if(perk){
    if(perk.rewardStatus!=='pending')throw Error('Bluntmons already resolved.');
    return perk;
  }
  if((game.formatReplacementLedger?.records||[]).some(r=>r.id===rollId)){const roll=replacement.read(game,rollId);if(roll.rewardStatus!=='pending')throw Error('The hostile replacement is already resolved.');return roll;}
  const rolls = (game.victoryRoad?.rolls || []).filter(r => r.id === rollId);
  if (rolls.length !== 1) throw Error('The saved hostile reward is missing or ambiguous.');
  const roll = rolls[0];
  const events = (game.victoryRoad.events || []).filter(e => e.rollId === rollId);
  if ((!greatReset.supported(roll) && !perkShuffle.supported(roll) && !classShuffle.supported(roll) && !cash.supported(roll) && !tax.supported(roll) && !bluntmons.supported(roll) && !loadout.supported(roll) && !newTricks.supported(roll) && !forcedTrade.supported(roll) && !endRoad.supported(roll) && !takeover.supported(roll) && !loanShark.supported(roll) && !chairs.supported(roll) && !roulette.supported(roll) && !waiver.supported(roll) && roll.gateId !== 'control') || !['the-great-reset','perk-shuffle','class-shuffle','identity-crisis','new-world-order','tax-season','restriction-order',smog.sliceId,'wicked-blow','surging-strikes','incinerate','asset-seizure','new-tricks','no-escape','total-embargo','rebrand','loadout-reroll','perk-rebrand','forced-trade','end-of-the-road','hostile-takeover','loan-shark','musical-chairs','roster-roulette','waiver-claim','bluntmons','monotype','type-clause'].includes(roll.sliceId)
    || !roll.sliceAcceptedAt || roll.rewardStatus !== 'pending'
    || !events.some(e => e.type === 'victory-road-slice-selected')
    || !events.some(e => e.type === 'victory-road-slice-selected' && e.sliceId === roll.sliceId
      || e.type === 'victory-road-rerolled' && e.stage === 'slice' && e.result === roll.sliceId)
    || !(game.victoryRoad.entitlements || []).some(e => e.id === rollId && e.playerId === roll.playerId && e.status === 'started')) {
    throw Error('This hostile reward has no accepted authoritative selection.');
  }
  return roll;
}

function commitment(game, rollId, choices, activityId, now, dirtyTricks=false) {
  const roll = selectedRoll(game, rollId);
  if (roll.hostileResponse && !tax.supported(roll)) throw Error('This reward already has a committed response window.');
  if(tax.supported(roll)){
    if(roll.riskMode!=='reward')throw Error('Choose Tax Season first.');
    const progress=roll.taxSeason;
    let selected,actorPlayerId=roll.playerId;
    if(progress){
      actorPlayerId=progress.rivalIds[progress.index];
      const legal=tax.retaliationCandidates(game.state,progress,actorPlayerId);
      if(!actorPlayerId||!Array.isArray(choices)||choices.length!==Math.min(1,legal.length)||choices.some(c=>Object.keys(c||{}).join()!=='pokemonId'||!legal.some(p=>p.pokemonId===c.pokemonId)))throw Error('Choose one eligible original Pokémon.');
      selected=choices.map(c=>({pokemonId:c.pokemonId}));
    }else selected=tax.choices(game.state,roll.playerId,choices);
    return {activityId,rollId,playerId:roll.playerId,actorPlayerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),choices:selected,committedAt:now};
  }
  if(trainerReward(roll))return {activityId,rollId,playerId:roll.playerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),
    choices:roll.perkFormat?moveFormats.targets(game.state,roll.playerId).map(({playerId})=>({playerId})):dirtyTricks?require('./victory-road-dirty-tricks').trainerChoices(game.state,roll,choices,trainerModule(roll)):
      trainerModule(roll).choices(game.state,roll.playerId,choices,loadout.single(roll)),committedAt:now};
  if(roulette.supported(roll)){if(choices?.length)throw Error('Roster Roulette uses the completed Battle participants.');return {activityId,rollId,playerId:roll.playerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),...roulette.source(game,roll),committedAt:now};}
  if(waiver.supported(roll))return {activityId,rollId,playerId:roll.playerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),choices:waiver.choices(game.state,roll.playerId,choices,dirtyTricks),committedAt:now};
  if(chairs.supported(roll))return {activityId,rollId,playerId:roll.playerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),choices:chairs.choices(game.state,choices),committedAt:now};
  if(loanShark.supported(roll))return {activityId,rollId,playerId:roll.playerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),choices:loanShark.choices(game.state,roll.playerId,choices,dirtyTricks),committedAt:now};
  if(takeover.supported(roll))return {activityId,rollId,playerId:roll.playerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),choices:takeover.choices(game.state,roll.playerId,choices,dirtyTricks),committedAt:now};
  if(endRoad.supported(roll))return {activityId,rollId,playerId:roll.playerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),choices:endRoad.choices(game.state,roll.playerId,choices,dirtyTricks),committedAt:now};
  if(noEscape.supported(roll))return {activityId,rollId,playerId:roll.playerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),choices:noEscape.choices(game.state,roll.playerId,choices),committedAt:now};
  if(forcedTrade.supported(roll)){const battleSource=forcedTrade.source(game,roll);return {activityId,rollId,playerId:roll.playerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),choices:forcedTrade.choices(game,roll,choices),battleSource,historicalBattleSourceId:require('./completed-battle-targets').sourceId(battleSource),committedAt:now};}
  if(newTricks.supported(roll)){
    if(choices?.length)throw Error('New Tricks targets are determined by the completed Battle.');
    const bound=newTricks.source(game,roll);
    return {activityId,rollId,playerId:roll.playerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),choices:bound.targets.map(t=>({pokemonId:t.pokemonId})),battleSource:bound.battleSource,historicalBattleSourceId:bound.historicalBattleSourceId,committedAt:now};
  }
  if(resourceReward(roll))return {activityId,rollId,playerId:roll.playerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),
    choices:dirtyTricks?require('./victory-road-dirty-tricks').resourceChoices(game.state,roll,choices,resourceModule(roll)):
      resourceModule(roll).choices(game.state,roll.playerId,choices),committedAt:now};
  if(exactReward(roll))return {activityId,rollId,playerId:roll.playerId,sliceId:roll.sliceId,series:game.state.series,gym:Number(game.state.gym),
    choices:downgrade.supported(roll)?downgrade.choices(game.state,roll.playerId,choices,roll.sliceId):smog.choices(game.state,roll.playerId,choices,dirtyTricks),committedAt:now};
  const legal = require('./victory-road-restriction-order').candidates(game.state);
  const count = Math.min(roll.placement+Number(dirtyTricks), legal.length);
  if (!activityId || !Array.isArray(choices) || choices.length !== count
    || choices.some(c => !c || Object.keys(c).length !== 1 || typeof c.speciesName !== 'string')
    || new Set(choices.map(c => key(c.speciesName))).size !== count
    || choices.some(c => !legal.some(p => p.speciesKey === key(c.speciesName)))) {
    throw Error('Choose the required number of different eligible species.');
  }
  return { activityId, rollId, playerId: roll.playerId, sliceId: roll.sliceId,
    series: game.state.series, gym: Number(game.state.gym),
    choices: choices.map(c => ({speciesName: legal.find(p => p.speciesKey === key(c.speciesName)).name})),
    committedAt: now };
}

function verify(game, activity) {
  if (activity?.sourceType !== sourceType) throw Error('This is not a hostile Victory Road reward.');
  if(activity.payload?.delayedSmogReturn){
    const record=(game.state.delayedEffects||[]).find(r=>r.id===activity.payload.delayedSmogReturn);
    const roll=rewardRoll(game,record?.rewardRollId);
    if(!record||!['restriction-order','the-great-reset','perk-shuffle','class-shuffle','identity-crisis','new-world-order',smog.sliceId,'wicked-blow','surging-strikes','incinerate','asset-seizure','new-tricks','no-escape','total-embargo','rebrand','loadout-reroll','perk-rebrand','forced-trade','end-of-the-road','hostile-takeover','loan-shark','musical-chairs','roster-roulette','waiver-claim','bluntmons','monotype','type-clause'].includes(record.rewardSliceId)||record.status!=='awaitingReturnResolution'||record.returnInteractionEventId!==activity.id
      ||!require('./referee-teleport').verifiedRecord(game,record)||!(roll.sliceId==='restriction-order'||trainerReward(roll)||exactReward(roll)||resourceReward(roll))||roll.rewardStatus!=='completed'
      ||activity.actorPlayerId!==roll.playerId||activity.payload.responsesAllowed!==false
      ||!(trainerReward(roll)?activity.payload.targetPlayerId===record.targetPlayerId:resourceReward(roll)?equal(activity.payload.resourceSelections,record.resourceSelections):equal(activity.payload.targetPokemonIds,record.pokemonIds)))throw Error('The delayed Smog reward lineage could not be verified.');
    return {roll,saved:{choices:trainerReward(roll)?(record.resetSelections||record.classShuffleSelections||record.cashSelections||record.perkSelections||[{playerId:record.targetPlayerId}]):(forcedTrade.supported(roll)||chairs.supported(roll)||roulette.supported(roll)||waiver.supported(roll))?record.tradeSelections:noEscape.supported(roll)?record.noEscapeTargets:resourceReward(roll)?record.resourceSelections:record.pokemonIds.map(pokemonId=>({pokemonId}))},definition:{id:'victory-road:'+roll.sliceId,name:rewardName(roll)},delayed:record};
  }
  const roll = selectedRoll(game, activity.payload?.rewardRollId);
  const saved = roll.hostileResponse;
  if (!saved || saved.activityId !== activity.id || saved.rollId !== roll.id
    || saved.playerId !== roll.playerId || saved.sliceId !== roll.sliceId
    || activity.actorPlayerId !== (tax.supported(roll)?saved.actorPlayerId:roll.playerId) || activity.series !== saved.series
    || Number(activity.gym) !== saved.gym || !equal(activity.payload.rewardCommitment, saved)
    || activity.payload.declarationStage !== 'confirmed' || activity.payload.responsesAllowed !== true) {
    throw Error('The hostile reward target commitment could not be verified.');
  }
  return { roll, saved, definition: {id: 'victory-road:'+roll.sliceId, name: rewardName(roll)} };
}

function targetChoices(game,activity){
  const {roll,saved,delayed}=verify(game,activity);
  const theftReward=loanShark.supported(roll)||takeover.supported(roll);
  const rookiePokemonReward=endRoad.supported(roll)||smog.supported(roll)||downgrade.supported(roll)||theftReward||waiver.supported(roll)||forcedTrade.supported(roll);
  if(!delayed&&(rookiePokemonReward||noEscape.supported(roll))&&saved.choices.length>1){
    const choices=require('./class-rookie-response').rewardPokemonChoices(game,activity,saved);
    if(choices!==saved.choices)return choices;
  }
  if(delayed||greatReset.supported(roll)||perkShuffle.supported(roll)||classShuffle.supported(roll)||cash.supported(roll))return saved.choices;
  if(trainerReward(roll)){
    if(saved.choices.length!==1){
      if(!rebrand.supported(roll)&&!saved.dirtyTricks)return saved.choices;
      let choices=saved.choices;
      for(const response of activity.responses||[]){
        const change=require('./class-rookie-response').confirmedReplacement(game,activity,response);
        if(change)choices=choices.map(row=>row.playerId===change.originalId?{playerId:change.replacementId}:row);
      }
      return choices;
    }
    const id=activity.payload.targetPlayerId;
    if(id===saved.choices[0].playerId)return saved.choices;
    const proof=(activity.responses||[]).some(r=>r.serverResolution?.kind==='smokescreen'&&activity.promptResolutions?.[r.promptStepId]?.status==='resolved'&&game.refereeResponseResolutionReceipts?.[r.serverResolution.requestId]?.resolution?.smokescreenResult?.targetPatch?.targetPlayerId===id);
    const rookieProof=(embargo.supported(roll)||rebrand.supported(roll)||loadout.supported(roll))&&(activity.responses||[]).some(response=>
      require('./class-rookie-response').confirmedReplacement(game,activity,response)?.replacementId===id);
    if(!proof&&!rookieProof)throw Error('The redirected Trainer has no authoritative response result.');
    if(loadout.single(roll)){const choice=activity.payload.perkRedirectChoice;return [{playerId:id,...(choice?.playerId===id?{perkKey:choice.perkKey}:{})}];}
    return [{playerId:id}];
  }
  if(roulette.supported(roll)||newTricks.supported(roll)||!exactReward(roll)||saved.choices.length!==1)return saved.choices;
  const id=activity.payload.targetPokemonId;
  if(id===saved.choices[0].pokemonId)return saved.choices;
  if(noEscape.supported(roll)){
    for(const response of activity.responses||[]){
      const change=require('./class-rookie-response').confirmedReplacement(game,activity,response);
      if(change?.replacementId===id&&change.targetPlayerId)return [{pokemonId:id,targetPlayerId:change.targetPlayerId}];
    }
  }
  const redirected=(activity.responses||[]).some(response=>response.serverResolution?.kind==='smokescreen'
    &&activity.promptResolutions?.[response.promptStepId]?.status==='resolved'
    &&game.refereeResponseResolutionReceipts?.[response.serverResolution.requestId]?.resolution?.smokescreenResult?.targetPatch?.targetPokemonId===id);
  const rookieRedirect=rookiePokemonReward&&(activity.responses||[]).some(response=>
    require('./class-rookie-response').confirmedReplacement(game,activity,response)?.replacementId===id);
  if(!redirected&&!rookieRedirect)throw Error('The redirected reward target has no authoritative response result.');
  return [noEscape.supported(roll)?{pokemonId:id,targetPlayerId:game.state.pokemonRecords.find(p=>p.id===id)?.trainerId}:{pokemonId:id}];
}

function ownTargets(game, activity, playerId) {
  const {saved,roll} = verify(game, activity);
  if(classShuffle.supported(roll)&&activity.payload.chairsDelayed)return [];
  if(((chairs.supported(roll)||roulette.supported(roll)||waiver.supported(roll))&&activity.payload.chairsDelayed)||(forcedTrade.supported(roll)&&activity.payload.rewardExcludedPokemonIds?.length))return [];
  if(trainerReward(roll))return !activity.payload.rewardExcludedPlayerIds?.includes(playerId)&&targetChoices(game,activity).some(t=>t.playerId===playerId)?[playerId]:[];
  if(resourceReward(roll))return activity.payload.rewardExcludedPlayerIds?.includes(playerId)?[]:saved.choices.filter(c=>c.playerId===playerId&&resourceModule(roll).candidates(game.state,roll.playerId).some(r=>r.playerId===playerId&&r.resourceId===c.resourceId)).map(c=>c.resourceId);
  const species = new Set(saved.choices.map(c => key(c.speciesName)));
  const exact=exactReward(roll)?new Set(targetChoices(game,activity).map(c=>c.pokemonId)):null;
  const excluded = new Set(activity.payload.rewardExcludedPokemonIds || []);
  return (game.state.pokemonRecords || []).filter(p => p.trainerId === playerId
    && p.status === 'Active' && p.rosterType === 'Active' && !excluded.has(p.id)
    && (exact?exact.has(p.id):species.has(key(p.currentSpecies || p.name)))).map(p => p.id);
}

function immunity(game, activity, playerId) {
  const ids = ownTargets(game, activity, playerId);
  if (!ids.length) throw Error('Immunity requires your own affected targets.');
  if(trainerReward(verify(game,activity).roll)||resourceReward(verify(game,activity).roll)){
    activity.payload.rewardExcludedPlayerIds=[...new Set([...(activity.payload.rewardExcludedPlayerIds||[]),playerId])];
    return {protectedResourceIds:ids,protectedPlayerId:playerId,protectedRewardId:activity.payload.rewardRollId};
  }
  activity.payload.rewardExcludedPokemonIds = [...new Set([...(activity.payload.rewardExcludedPokemonIds || []), ...ids])];
  return { protectedPokemonIds: ids, protectedRewardId: activity.payload.rewardRollId };
}

function delay(game,activity,step,consumption,now) {
  const timingReason=require('./token-control-effects').teleportRewardTimingReason(activity);if(timingReason)throw Error(timingReason);
  const {roll}=verify(game,activity);
  const ids=ownTargets(game,activity,step.actorPlayerId);
  if(!ids.length)throw Error('Teleport requires your own affected targets.');
  const id='referee-delay:'+step.response.id,state=game.state;
  if((state.delayedEffects||[]).some(r=>r.id===id))throw Error('This response already has a delayed portion.');
  const phase=require('./provisional-declaration-runtime').phaseFor(state);
  const record={id,type:'teleport',rewardPortion:true,serverManaged:true,status:'pending',
    parentEffect:{id:activity.id},rewardRollId:activity.payload.rewardRollId,rewardSliceId:roll.sliceId,pokemonIds:ids,
    sourceResponseId:step.response.id,sourcePlayerId:step.actorPlayerId,teleportConsumptionRecordId:consumption.id,
    declarationPhaseAnchor:{series:state.series,gym:Number(state.gym),phase},
    dueAt:{series:Number(state.gym)===9?'':state.series,gym:Number(state.gym)===9?1:Number(state.gym)+1,phase},
    nextSeriesAfter:Number(state.gym)===9?state.series:'',persistsAcrossSeries:true,createdAt:now};
  if(trainerReward(roll)){record.targetPlayerId=step.actorPlayerId;record.pokemonIds=[];activity.payload.rewardExcludedPlayerIds=[...new Set([...(activity.payload.rewardExcludedPlayerIds||[]),step.actorPlayerId])];}
  if(chairs.supported(roll)||roulette.supported(roll)||waiver.supported(roll)){record.chairsExcludedPokemonIds=[...(activity.payload.rewardExcludedPokemonIds||[])];record.tradeSelections=targetChoices(game,activity);record.pokemonIds=record.tradeSelections.map(t=>t.pokemonId);activity.payload.rewardExcludedPokemonIds=[...record.pokemonIds];activity.payload.chairsDelayed=true;}
  if(forcedTrade.supported(roll)){record.tradeSelections=targetChoices(game,activity);record.pokemonIds=record.tradeSelections.map(t=>t.pokemonId);activity.payload.rewardExcludedPokemonIds=[...record.pokemonIds];}
  if(classShuffle.supported(roll)){record.classShuffleSelections=targetChoices(game,activity);record.shuffleExcludedPlayerIds=(activity.payload.rewardExcludedPlayerIds||[]).filter(id=>id!==step.actorPlayerId);activity.payload.rewardExcludedPlayerIds=record.classShuffleSelections.map(c=>c.playerId);activity.payload.chairsDelayed=true;}
  if(greatReset.supported(roll))record.resetSelections=targetChoices(game,activity).filter(t=>t.playerId===step.actorPlayerId);
  if(cash.supported(roll))record.cashSelections=targetChoices(game,activity).filter(t=>t.playerId===step.actorPlayerId);
  if(loadout.single(roll))record.perkSelections=targetChoices(game,activity).filter(t=>t.playerId===step.actorPlayerId);
  if(noEscape.supported(roll))record.noEscapeTargets=targetChoices(game,activity).filter(t=>ids.includes(t.pokemonId));
  if(resourceReward(roll)){
    record.resourceSelections=verify(game,activity).saved.choices.filter(c=>c.playerId===step.actorPlayerId&&ids.includes(c.resourceId));
    record.pokemonIds=[];
    activity.payload.rewardExcludedPlayerIds=[...new Set([...(activity.payload.rewardExcludedPlayerIds||[]),step.actorPlayerId])];
  }
  state.delayedEffects=[...(state.delayedEffects||[]),record];
  activity.payload.rewardExcludedPokemonIds=[...new Set([...(activity.payload.rewardExcludedPokemonIds||[]),...(resourceReward(roll)?[]:ids)])];
  return record;
}

// A delayed portion resumes resolution, not declaration. Its exact recipients
// receive their own fresh timer; the original species status is never extended.
function settleDelayed(game,record,patch,now,returnEvent=null) {
  if(['the-great-reset','perk-shuffle','class-shuffle','identity-crisis','new-world-order',smog.sliceId,'wicked-blow','surging-strikes','incinerate','asset-seizure','new-tricks','no-escape','total-embargo','rebrand','loadout-reroll','perk-rebrand','forced-trade','end-of-the-road','hostile-takeover','loan-shark','musical-chairs','roster-roulette','waiver-claim','bluntmons','monotype','type-clause'].includes(record.rewardSliceId))return openSmogReturn(game,record,patch,now);
  const before={...game,state:{...game.state}};
  const state={...game.state,classStateByPlayerId:structuredClone(game.state.classStateByPlayerId||{})};
  const keys=['lingeringStatuses','delayedEffects','log'];
  for(const key of keys)before.state[key]=structuredClone(state[key]||[]);
  state.lingeringStatuses=structuredClone(state.lingeringStatuses||[]);
  state.delayedEffects=structuredClone(state.delayedEffects||[]);
  const effects=require('./token-control-effects');
  const options={series:state.series,gym:state.gym,phase:record.dueAt.phase,seriesOrder:state.seriesOrder||[state.series],now};
  const restored=[];
  for(const status of state.lingeringStatuses.filter(s=>s.sourceEffectId===record.rewardRollId&&s.payload?.restrictionOrder&&!s.payload?.teleportPortion&&effects.statusIsActive(s,options))) {
    for(const pokemonId of record.pokemonIds) {
      const p=state.pokemonRecords.find(p=>p.id===pokemonId&&p.status==='Active'&&p.rosterType==='Active');
      if(effects.rosterAmnestyReason(state)||!p||key(p.currentSpecies||p.name)!==key(status.targetPokemonName)||!status.excludedRosterInstanceIds.includes(pokemonId))continue;
      const scope={effectType:'restrict',sourceEffectId:record.rewardRollId,actorPlayerId:status.actorPlayerId,
        selectedTargetType:'pokemon',applicationScope:'rosterInstance',targetPokemonId:pokemonId,targetPlayerId:p.trainerId,
        speciesName:status.targetPokemonName,targetPokemonName:status.targetPokemonName};
      const protection=effects.interceptEffectWithSubstitute(state,scope,{...options,deferSubstitute:true});
      if((protection.excludedRosterInstanceIds||[]).includes(pokemonId))continue;
      effects.createStatus(state,{id:record.id+':restrict:'+pokemonId,type:'restrict',name:'Restricted',
        sourceType:'victory-road',sourceEffectId:record.rewardRollId,actorPlayerId:status.actorPlayerId,
        targetPlayerId:p.trainerId,targetPokemonId:pokemonId,targetPokemonName:status.targetPokemonName,
        selectedTargetType:'pokemon',applicationScope:'rosterInstance',affectedEntityType:'pokemon',
        selectedRosterInstanceIds:[pokemonId],affectedRosterInstanceIds:[pokemonId],excludedRosterInstanceIds:[],
        duration:'2 phase-anchored Gyms',durationGyms:2,expiresAtPhase:record.dueAt.phase,
        payload:{restrictionOrder:true,teleportPortion:record.id,startsAfterGyms:0,phaseAnchored:true,preventsBattleTeamSubmission:true},
        note:'Restriction Order: delayed portion, two Gyms from return'},options).persistsAcrossSeries=true;
      restored.push(pokemonId);
    }
  }
  const saving=require('./victory-road-save-the-day').defense(game,returnEvent,now);
  let protectedIds;
  try{protectedIds=require('./effect-protection-runtime').protectReward(state,'restriction-order',restored,saving.choices);}
  catch(error){
    if(!error.presencePending)throw error;
    if(!returnEvent){openSmogReturn(game,record,patch,now);returnEvent=game.state.interactionEvents.find(e=>e.id==='vr-smog-return:'+record.id);}
    returnEvent.payload.presencePending=error.presencePending;
    require('./interaction-situation-lifecycle').syncActivity(returnEvent,{status:'awaitingChoice',actingPlayerId:error.presencePending.playerId,requiredAction:error.presencePending.kind==='save-the-day'?'Choose a Trainer to protect or pass.':'Choose the Pokémon Untouchable will protect.'},{now});
    game.activity=(game.activity||[]).map(e=>e.id===returnEvent.id?structuredClone(returnEvent):e);
    for(const field of patch.fields||[])if(field.key==='interactionEvents')field.after=structuredClone(game.state.interactionEvents);
    return {pending:error.presencePending};
  }
  if(restored.length){
    protectedIds=effects.interceptEffectWithSubstitute(state,{effectType:'restrict',sourceEffectId:record.rewardRollId,applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:restored,excludedRosterInstanceIds:protectedIds},options).excludedRosterInstanceIds;
  }
  state.lingeringStatuses=state.lingeringStatuses.filter(s=>!(s.payload?.teleportPortion===record.id&&protectedIds.includes(s.targetPokemonId)));
  for(let i=restored.length-1;i>=0;i--)if(protectedIds.includes(restored[i]))restored.splice(i,1);
  if(returnEvent){
    const completed=structuredClone(returnEvent);delete completed.payload.presencePending;delete completed.payload.saveTheDayChoices;completed.status='resolved';completed.resolvedAt=now;
    require('./interaction-situation-lifecycle').syncActivity(completed,{status:'resolved'},{now});
    state.interactionEvents=state.interactionEvents.map(e=>e.id===completed.id?completed:e);
    if(state.liveTable?.currentPendingEventId===completed.id)state.liveTable={...state.liveTable,currentPendingEventId:''};
    game.activity=(game.activity||[]).map(e=>e.id===completed.id?structuredClone(completed):e);
  }
  game.state=state;
  Object.assign(state.delayedEffects.find(r=>r.id===record.id),{status:'resolved',resolvedAt:now,result:restored.length?'resolved':'noEffect'});
  const saveSummary=saving.settle(state);
  const log={id:'vr-hostile-return:'+record.id,linkedEventId:returnEvent?.id||record.parentEffect.id,playerIds:[record.sourcePlayerId],
    type:'teleport-return',action:'reward',title:'Delayed reward resolved',item:'The delayed portion of Restriction Order resolved.',timestamp:now,undoable:true};
  if(saveSummary)log.item+=' '+saveSummary;
  state.log=[log,...(state.log||[])];
  const payout=require('./class-compensation'),resolution={result:restored.length?'resolved':'noEffect',reason:log.item};
  const recipients=restored.map(id=>before.state.pokemonRecords.find(p=>p.id===id)?.trainerId).filter(Boolean);
  // sourcePlayerId on a delayed record is the Teleport responder.
  const actorPlayerId=rewardRoll(game,record.rewardRollId).playerId;
  const awards=payout.settleRecipients(before,game,{id:record.parentEffect.id,actorPlayerId},recipients,resolution,now);
  const gain=require('./class-rival-infamy').gain(before.state,state,actorPlayerId,recipients);
  if(gain){
    resolution.reason+=gain.summary;
    if(gain.kind==='primary')(patch.fields||=[]).push({key:'classStateByPlayerId',before:before.state.classStateByPlayerId,after:state.classStateByPlayerId});
  }
  log.item=resolution.reason;
  if(awards.length){patch.cash||=[];patch.cash.push(...state.moneyLedger.filter(r=>r.sourceType==='class-compensation'&&r.sourceEffectId===record.parentEffect.id&&!before.state.moneyLedger?.some(old=>old.id===r.id)));patch.fields||=[];patch.fields.push({key:'classCompensationPayouts',before:structuredClone(before.state.classCompensationPayouts??null),after:structuredClone(state.classCompensationPayouts)});}
  const decision=require('./referee-resolution-undo').capture(before,game,log);
  saving.reopen(decision);
  decision.restrictionOrderUndoIds=state.lingeringStatuses.filter(s=>s.payload?.restrictionOrder&&!equal(s,before.state.lingeringStatuses.find(b=>b.id===s.id))).map(s=>s.id);
  game.undoFoundation={...game.undoFoundation,decisions:[...(game.undoFoundation?.decisions||[]),decision]};
  patch.log.push(structuredClone(log));patch.fields||=[];
  patch.fields.push({key:'delayedEffects',before:before.state.delayedEffects,after:structuredClone(state.delayedEffects)});
  patch.statuses||=[];
  for(const status of state.lingeringStatuses){const old=before.state.lingeringStatuses.find(s=>s.id===status.id);if(!equal(old,status))patch.statuses.push({id:status.id,before:old||null,after:structuredClone(status)});}
  return {resolution};
}

function openSmogReturn(game,record,patch,now){
  const state=game.state,id='vr-smog-return:'+record.id;
  if((state.interactionEvents||[]).some(e=>e.id===id))throw Error('This delayed Smog return already exists.');
  const roll=rewardRoll(game,record.rewardRollId);
  if(!(roll.sliceId==='restriction-order'||trainerReward(roll)||exactReward(roll)||resourceReward(roll))||roll.rewardStatus!=='completed')throw Error('Complete the original reward before returning its delayed portion.');
  const keys=['interactionEvents','delayedEffects','liveTable'];
  const before=Object.fromEntries(keys.map(k=>[k,structuredClone(state[k]??null)]));
  const event={id,sourceType,actorPlayerId:roll.playerId,title:rewardName(roll)+' — delayed portion',message:'Resolve the delayed portion.',
    status:'open',series:state.series,gym:Number(state.gym),phase:record.dueAt.phase,eventOrder:0,responseTypes:[],
    createdAt:now,updatedAt:now,responses:[],promptResolutions:{},eligiblePlayerIds:[],
    payload:{rewardRollId:roll.id,delayedSmogReturn:record.id,declarationStage:'confirmed',responsesAllowed:false,
      serverRefereeOwned:true,tokenId:greatReset.supported(roll)?'clear-smog':(perkShuffle.supported(roll)||classShuffle.supported(roll))?'rebrand':cash.supported(roll)?'new-world-order':replacement.supported(roll)?roll.sliceId:bluntmons.supported(roll)?roll.sliceId:trainerReward(roll)?((rebrand.supported(roll)||loadout.supported(roll))?'rebrand':'embargo'):noEscape.supported(roll)?'arena-trap':newTricks.supported(roll)?'restrict-token':resourceReward(roll)?roll.sliceId:downgrade.supported(roll)?roll.sliceId:'clear-smog',targetPlayerId:record.targetPlayerId,resourceSelections:record.resourceSelections,targetPokemonIds:[...(record.pokemonIds||[])],effectApplication:'automatic'}};
  if(classShuffle.supported(roll))event.payload.rewardExcludedPlayerIds=record.shuffleExcludedPlayerIds||[];
  if(chairs.supported(roll)||roulette.supported(roll)||waiver.supported(roll))event.payload.rewardExcludedPokemonIds=record.chairsExcludedPokemonIds||[];
  require('./interaction-situation-lifecycle').syncActivity(event,{status:'pending',actingPlayerId:roll.playerId,requiredAction:'Resolve the delayed portion.',blockingReason:'Finish the delayed Victory Road reward.'},{now});
  state.interactionEvents=[...(state.interactionEvents||[]),event];
  state.liveTable={...state.liveTable,currentPendingEventId:id};
  state.delayedEffects=state.delayedEffects.map(r=>r.id===record.id?{...r,status:'awaitingReturnResolution',returnInteractionEventId:id,returnOpenedAt:now}:r);
  game.activity=[...(game.activity||[]),structuredClone(event)];
  patch.fields||=[];for(const k of keys)patch.fields.push({key:k,before:before[k],after:structuredClone(state[k])});
}

function open(game, rollId, choices, activityId, now, dirtyTricks=false) {
  const saved = commitment(game, rollId, choices, activityId, now, dirtyTricks);
  if(dirtyTricks)saved.dirtyTricks=true;
  const roll = rewardRoll(game,rollId);
  if(tax.supported(roll))roll.taxSeason||=tax.begin(game.state,roll.playerId);
  roll.hostileResponse = saved;
  const event = {id: activityId, sourceType, actorPlayerId: saved.actorPlayerId||roll.playerId, title: rewardName(roll),
    message: greatReset.supported(roll)?'Respond before the chosen permanent development is reset.':perkShuffle.supported(roll)?'Respond before active non-consumable Perks are replaced.':classShuffle.supported(roll)?'Respond before Classes are shuffled.':cash.supported(roll)?'Respond before cash is transferred.':tax.supported(roll)?'Respond before these Pokémon change owners.':replacement.supported(roll)?'Respond before this Format applies to your team this Gym.':(chairs.supported(roll)||roulette.supported(roll)||waiver.supported(roll))?'Respond before the selected Pokémon are redistributed.':loanShark.supported(roll)?'Respond before the selected Pokémon are borrowed.':takeover.supported(roll)?'Respond before the selected Pokémon change owners.':endRoad.supported(roll)?'Respond before the selected Pokémon are released.':forcedTrade.supported(roll)?'Respond before these Pokémon are permanently exchanged.':loadout.supported(roll)?'Respond before the selected Trainer’s Perks are rerolled.':rebrand.supported(roll)?'Respond before the selected Classes are rerolled.':bluntmons.supported(roll)?'Respond before '+rewardName(roll)+' applies next Gym.':trainerReward(roll)?'Respond before Total Embargo is scheduled for the next Gym.':noEscape.supported(roll)?'Respond before the selected Pokémon are required for the next Battle.':newTricks.supported(roll)?'Respond before the brought Pokémon are Restricted next Gym.':resourceReward(roll)?'Respond before the selected resources are destroyed.':downgrade.supported(roll)?'Respond before the selected Pokémon are rerolled.':smog.supported(roll)?'Respond before permanent development is removed.':'Respond before the selected species are Restricted.', status:'open',
    series:saved.series,gym:saved.gym,phase:require('./provisional-declaration-runtime').phaseFor(game.state),
    createdAt:now,updatedAt:now,eventOrder:0,responseTypes:[],eligiblePlayerIds:game.state.players.map(p=>p.id),responses:[],promptResolutions:{},
    payload:{rewardRollId:rollId,rewardCommitment:structuredClone(saved),declarationStage:'confirmed',responsesAllowed:true,effectApplication:'automatic',serverRefereeOwned:true}};
  if(trainerReward(roll))Object.assign(event.payload,{tokenId:greatReset.supported(roll)?'clear-smog':(perkShuffle.supported(roll)||classShuffle.supported(roll))?'rebrand':cash.supported(roll)?'new-world-order':replacement.supported(roll)?roll.sliceId:bluntmons.supported(roll)?roll.sliceId:(rebrand.supported(roll)||loadout.supported(roll))?'rebrand':'embargo',tokenName:rewardName(roll),targetType:'player',targetPlayerIds:saved.choices.map(t=>t.playerId),targetPlayerId:saved.choices.length===1?saved.choices[0].playerId:''});
  if(resourceReward(roll))Object.assign(event.payload,{tokenId:roll.sliceId,tokenName:rewardName(roll),resourceSelections:structuredClone(saved.choices),targetType:'player'});
  if(exactReward(roll))Object.assign(event.payload,{tokenId:tax.supported(roll)?'steal-token':waiver.supported(roll)?'waiver-claim':roulette.supported(roll)?'roster-roulette':chairs.supported(roll)?'musical-chairs':loanShark.supported(roll)?'steal-token':takeover.supported(roll)?'steal-token':endRoad.supported(roll)?'end-of-the-road':forcedTrade.supported(roll)?'forced-trade':noEscape.supported(roll)?'arena-trap':newTricks.supported(roll)?'restrict-token':downgrade.supported(roll)?roll.sliceId:'clear-smog',tokenName:rewardName(roll),targetPokemonIds:saved.choices.map(c=>c.pokemonId),
    targetPokemonId:saved.choices.length===1?saved.choices[0].pokemonId:'',targetType:'pokemon',targetScope:'rosterInstance'});
  if(newTricks.supported(roll)||forcedTrade.supported(roll))event.payload.historicalBattleSourceId=saved.historicalBattleSourceId;
  if(roll.perkFormat){
    event.payload.perkId='bluntmons';
    event.message='Respond before Bluntmons restricts matching-type Moves in the first two party slots.';
  }
  const priority=require('./referee-priority');
  const current=priority.ensureInteractionPromptPriority(event,priority.currentInteractionPromptStep(event),game.state);
  require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingResponse',actingPlayerId:current.currentPriorityPlayerId||'',
    requiredAction:'Respond or choose No Response.',blockingReason:roll.perkFormat?'Resolve Bluntmons before continuing.':'Finish '+rewardName(roll)+' before continuing '+(roll.formatReplacementId?'Team Building.':'Victory Road.'),resumesAfter:roll.perkFormat?'Return to the current phase.':roll.formatReplacementId?'Return to Team Building.':'Return to Victory Road.'},{now});
  game.state.interactionEvents=[...(game.state.interactionEvents||[]),event];
  game.state.liveTable={...(game.state.liveTable||{}),currentPendingEventId:activityId};
  game.activity=[...(game.activity||[]),structuredClone(event)];
  return event;
}

function apply(game,input,now=new Date().toISOString(),{waiverPokemonId}={}) {
  const fail=error=>({ok:false,status:409,error});
  const identity=JSON.stringify([input.activityId,input.promptId,input.playerId]);
  const receipt=game.refereeResolutionReceipts?.[input.requestId];
  if(receipt)return receipt.identity===identity?{ok:true,duplicate:true,game,resolution:receipt.resolution}:fail('Resolution request identity changed.');
  if(!input.requestId||!Number.isInteger(input.expectedVersion)||input.expectedVersion!==game.version)return fail('Refresh before resolving this reward.');
  const original=game.state.interactionEvents?.find(e=>e.id===input.activityId);
  try {
    const {roll,saved,delayed}=verify(game,original);
    if(original.payload.taxPending)throw Error('Choose the next retaliation before resolving another theft.');
    if(original.status!=='open'||original.actorPlayerId!==input.playerId||original.series!==game.state.series||Number(original.gym)!==Number(game.state.gym))throw Error('This reward is not awaiting this Trainer in this Gym.');
    const event=structuredClone(original),priority=require('./referee-priority');
    const step=priority.currentInteractionPromptStep(event);
    if(step.kind!=='event'||step.id!==input.promptId||!priority.ensureInteractionPromptPriority(event,step,game.state).complete)throw Error('Finish all eligible responses first.');
    for(const response of event.responses||[]) {
      if(response.type==='pass')continue;
      const proof=game.refereeResponseResolutionReceipts?.[response.serverResolution?.requestId];
      if(proof&&proof.identity===JSON.stringify([event.id,response.promptStepId,response.playerId])
        &&proof.resolution?.result===event.promptResolutions?.[response.promptStepId]?.status)continue;
      const status=event.promptResolutions?.[response.promptStepId];
      const counter=event.responses.find(r=>r.promptStepId===status?.resolvedByPromptId);
      const counterProof=game.refereeResponseResolutionReceipts?.[counter?.serverResolution?.requestId];
      if(status?.status!=='negated'||!counterProof||counterProof.identity!==JSON.stringify([event.id,counter.promptStepId,counter.playerId])
        ||counterProof.resolution?.negatedResponseId!==response.id||counterProof.resolution.result!=='resolved'
        ||event.promptResolutions[counter.promptStepId]?.status!=='resolved')throw Error('A response has no authoritative resolution.');
    }
    if(delayed&&roll.sliceId==='restriction-order'){
      const next={...game,state:{...game.state},activity:[...(game.activity||[])]};
      const result=settleDelayed(next,delayed,{log:[]},now,event);
      if(result?.pending)return stageProtectionChoice(game,event,{kind:'presence',pending:result.pending},now);
      const {resolution}=result;
      next.version=game.version+1;next.updatedAt=now;
      next.refereeResolutionReceipts={...game.refereeResolutionReceipts,[input.requestId]:{identity,resolution}};
      return {ok:true,game:next,resolution};
    }
    const saving=require('./victory-road-save-the-day').defense(game,event,now,forcedTrade.supported(roll));
    const selected=targetChoices(game,event);
    if(loadout.single(roll)&&selected.some(t=>!t.perkKey&&!event.payload.rewardExcludedPlayerIds?.includes(t.playerId))){
      const target=selected[0],options=loadout.candidates(game.state,true).find(p=>p.playerId===target.playerId)?.perks||[];
      if(options.length){
        event.payload.perkRedirectPending={playerId:roll.playerId,targetPlayerId:target.playerId,rollId:roll.id,perks:options};
        require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingChoice',actingPlayerId:roll.playerId,requiredAction:'Choose a Perk on the redirected Trainer.'},{now});
        return {ok:true,game:{...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===event.id?event:e)},activity:(game.activity||[]).map(e=>e.id===event.id?structuredClone(event):e),version:game.version+1,updatedAt:now},resolution:{result:'perkChoice'}};
      }
    }
    delete event.payload.perkRedirectPending;
    if(waiver.supported(roll)){
      if(waiverPokemonId)event.payload.waiverPokemonId=waiverPokemonId;
      else delete event.payload.waiverPokemonId;
      if(!event.payload.waiverPlan){
        const plan=waiver.prepare(game,roll,targetChoices(game,event),now,{guardianChoices:event.payload.guardianChoices,insuranceChoices:event.payload.insuranceChoices,presenceChoices:saving.choices,excludedPokemonIds:event.payload.rewardExcludedPokemonIds||[],sourceId:event.id});
        if(plan.pending)return stageProtectionChoice(game,event,plan,now);
        event.payload.waiverPlan=plan;clearProtectionPrompts(event);
      }
      if(event.payload.waiverPlan.released.length&&!event.payload.waiverPokemonId){
        event.payload.waiverPending={playerId:roll.playerId,rollId:roll.id};
        require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingChoice',actingPlayerId:roll.playerId,requiredAction:'Choose one released Pokémon to claim.'},{now});
        return {ok:true,game:{...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===event.id?event:e)},activity:(game.activity||[]).map(e=>e.id===event.id?structuredClone(event):e),version:game.version+1,updatedAt:now},resolution:{result:'waiverChoice'}};
      }
      delete event.payload.waiverPending;
    }
    if(roulette.supported(roll)){
      const plan=event.payload.roulettePlan||roulette.prepare(game,roll,targetChoices(game,event),now,{presenceChoices:saving.choices,excludedPokemonIds:event.payload.rewardExcludedPokemonIds||[],insuranceChoices:event.payload.insuranceChoices||{},guardianChoices:event.payload.guardianChoices||{},sourceId:event.id});
      if(plan.pending)return stageProtectionChoice(game,event,plan,now);
      event.payload.roulettePlan=plan;clearProtectionPrompts(event);
      if(plan.quotas.some(q=>q.playerId===roll.playerId)&&!event.payload.rouletteGroup){
        event.payload.roulettePending={playerId:roll.playerId,rollId:roll.id};
        require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingChoice',actingPlayerId:roll.playerId,requiredAction:'Choose your group.'},{now});
        return {ok:true,game:{...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===event.id?event:e)},activity:(game.activity||[]).map(e=>e.id===event.id?structuredClone(event):e),version:game.version+1,updatedAt:now},resolution:{result:'rouletteChoice'}};
      }
      delete event.payload.roulettePending;
    }
    let perkShufflePlan;
    if(perkShuffle.supported(roll)){
      const key=event.id+':perk-shuffle';
      // A cached roll can outlive an undone defense. Only a pending owner
      // choice has already locked in its participants and their protections.
      const committed=event.payload.perkShufflePending||!event.payload.saveTheDayChoices&&event.payload.presencePending?.kind!=='save-the-day';
      perkShufflePlan=(committed&&game.victoryRoadLoadoutResults?.[key])||perkShuffle.prepare(game,roll,targetChoices(game,event),now,{guardianChoices:event.payload.guardianChoices||{},presenceChoices:saving.choices,excludedPlayerIds:event.payload.rewardExcludedPlayerIds||[],sourceId:event.id});
      if(perkShufflePlan.pending)return stageProtectionChoice(game,event,perkShufflePlan,now);
      clearProtectionPrompts(event);
      if(perkShufflePlan.replay.alternatives.length&&event.payload.perkShuffleChoice===undefined){
        event.payload.perkShufflePending={playerId:roll.playerId,rollId:roll.id,alternatives:perkShuffle.alternatives(perkShufflePlan)};
        require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingChoice',actingPlayerId:roll.playerId,requiredAction:'Choose one replacement loadout.'},{now});
        return {ok:true,game:{...game,victoryRoadLoadoutResults:{...game.victoryRoadLoadoutResults,[key]:perkShufflePlan},state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===event.id?event:e)},activity:(game.activity||[]).map(e=>e.id===event.id?structuredClone(event):e),version:game.version+1,updatedAt:now},resolution:{result:'perkShuffleChoice'}};
      }
      delete event.payload.perkShufflePending;
    }
    if(chairs.supported(roll)||classShuffle.supported(roll)){
      if(event.payload.chairsPending?.career)throw Error('Wait for the Career Counselor choice.');
      if(!event.payload.chairsPlan){
        const plan=(classShuffle.supported(roll)?classShuffle:chairs).prepare(game,roll,targetChoices(game,event),now,{insuranceChoices:event.payload.insuranceChoices,guardianChoices:event.payload.guardianChoices||{},presenceChoices:saving.choices,excludedPokemonIds:event.payload.rewardExcludedPokemonIds||[],excludedPlayerIds:event.payload.rewardExcludedPlayerIds||[],sourceId:event.id});
        if(plan.pending)return stageProtectionChoice(game,event,{kind:'presence',...plan},now);
        clearProtectionPrompts(event);
        if(classShuffle.supported(roll)){
          const pending=classShuffle.stageCounselor(game,event,roll,plan,now);
          if(pending)return pending;
        }
        event.payload.chairsPlan=plan;
      }
      if((classShuffle.supported(roll)?event.payload.chairsPlan.allocation.length>0:event.payload.chairsPlan.participants.length>1)&&!event.payload.chairsSwap){
        event.payload.chairsPending={playerId:roll.playerId,rollId:roll.id};
        require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingChoice',actingPlayerId:roll.playerId,requiredAction:'Keep the allocation or swap two results.'},{now});
        return {ok:true,game:{...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===event.id?event:e)},activity:(game.activity||[]).map(e=>e.id===event.id?structuredClone(event):e),version:game.version+1,updatedAt:now},resolution:{result:'chairsChoice'}};
      }
      delete event.payload.chairsPending;
    }
    const development=(tax.supported(roll)?tax:waiver.supported(roll)?waiver:roulette.supported(roll)?roulette:chairs.supported(roll)?chairs:loanShark.supported(roll)?loanShark:takeover.supported(roll)?takeover:endRoad.supported(roll)?endRoad:forcedTrade.supported(roll)?forcedTrade:trainerReward(roll)?trainerModule(roll):noEscape.supported(roll)?noEscape:newTricks.supported(roll)?newTricks:resourceReward(roll)?resourceModule(roll):downgrade.supported(roll)?downgrade:smog.supported(roll)?smog:require('./victory-road-restriction-order')).apply(saving.beforeAllocation(),roll,targetChoices(game,event),now,
      {...saving.settings,perkShufflePlan,perkShuffleChoice:event.payload.perkShuffleChoice,insuranceChoices:event.payload.insuranceChoices||{},waiverPlan:event.payload.waiverPlan,waiverPokemonId:event.payload.waiverPokemonId,roulettePlan:event.payload.roulettePlan,rouletteGroup:event.payload.rouletteGroup,chairsPlan:event.payload.chairsPlan,chairsSwap:event.payload.chairsSwap||[],confirmed:true,delayed:Boolean(delayed),excludedPlayerIds:event.payload.rewardExcludedPlayerIds||[],excludedPokemonIds:event.payload.rewardExcludedPokemonIds||[],guardianChoices:event.payload.guardianChoices||{},sourceId:event.id});
    if(tax.supported(roll)){delete event.payload.insurancePending;delete event.payload.guardianPending;}
    if(development.pending){
      clearProtectionPrompts(event);
      if(development.pending.kind==='save-the-day')return stageProtectionChoice(game,event,development,now);
      const kind=development.kind||'guardian';
      event.payload[kind+'Pending']=development.pending;
      require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingChoice',actingPlayerId:development.pending.playerId,requiredAction:kind==='presence'&&!development.pending.pokemonIds&&!development.pending.pokemonId?'Choose whether Untouchable will protect your Trainer.':'Choose the Pokémon '+(kind==='presence'?'Untouchable':kind==='insurance'?'Insurance Policy':'Guardian Angel')+' will protect.'},{now});
      return {ok:true,game:{...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===event.id?event:e)},
        activity:(game.activity||[]).map(e=>e.id===event.id?structuredClone(event):e),version:game.version+1,updatedAt:now},resolution:{result:kind+'Choice',[kind+'Choice']:development.pending}};
    }
    delete event.payload.guardianPending;delete event.payload.insurancePending;delete event.payload.presencePending;
    const saveSummary=saving.settle(development.state);
    delete event.payload.saveTheDayChoices;
    const finished={...roll,rewardStatus:'completed',stage:!roll.shiny||roll.shinyStatus==='completed'?'completed':roll.stage};
    const grant={id:'vr-hostile-grant:'+event.id,rollId:roll.id,playerId:roll.playerId,items:[],trainingPatch:development.patch,
      choices:structuredClone(saved.choices),hostileActivityId:event.id,at:now};
    if(!roll.perkFormat&&(replacement.supported(roll)?game.formatReplacementLedger.records.find(r=>r.id===roll.id).hostileGrants||[]:game.victoryRoad.grants||[]).some(g=>g.id===grant.id&&!g.reversedAt))throw Error('This hostile reward already resolved.');
    event.promptResolutions[step.id]={promptId:step.id,status:'resolved',outcome:'completed',resolvedAt:now,resolvedByPromptId:'',canceledByPromptId:''};
    Object.assign(event.payload,{mutationState:'completed',resolutionResult:'resolved'});
    event.resolution='resolved';event.resolvedAt=now;
    require('./interaction-situation-lifecycle').markResolved(event,{}, {now});
    if(tax.supported(roll)){tax.advance(development.state,finished,event,now,selected);if(event.payload.taxPending)finished.stage=roll.stage;}
    const log={id:'vr-hostile-resolution:'+input.requestId,linkedEventId:event.id,playerIds:[roll.playerId],
      action:'reward',type:'interaction-prompt-resolution',title:rewardName(roll)+' resolved',item:(greatReset.supported(roll)||perkShuffle.supported(roll)||classShuffle.supported(roll)||cash.supported(roll)||tax.supported(roll)||waiver.supported(roll)||roulette.supported(roll)||chairs.supported(roll)||loanShark.supported(roll)||takeover.supported(roll)||endRoad.supported(roll)||forcedTrade.supported(roll))?development.summary:loadout.single(roll)?'Perk Rebrand replaced the selected active Perk.':loadout.supported(roll)?'Loadout Reroll replaced the selected Trainer’s active Perks.':rebrand.supported(roll)?'Resolve the remaining Class wheels.':bluntmons.supported(roll)?rewardName(roll)+' scheduled for the remaining rivals next Gym.':trainerReward(roll)?'Total Embargo scheduled for the next Gym.':noEscape.supported(roll)?'No Escape scheduled for the next Battle.':newTricks.supported(roll)?'New Tricks scheduled for the remaining exact brought Pokémon.':resourceReward(roll)?rewardName(roll)+' resolved against its remaining selected resources.':downgrade.supported(roll)?rewardName(roll)+' resolved against its remaining legal targets.':smog.supported(roll)?'The Smog Thickens resolved against its remaining legal targets.':'Restrictions scheduled after responses.',timestamp:now,undoable:true};
    if(roll.perkFormat){
      log.action='perk';
      log.item='Bluntmons resolved for the next Battle Phase.';
    }
    if(saveSummary)log.item+=' '+saveSummary;
    const resolution={result:'resolved',reason:log.item};
    if(resourceReward(roll))resolution.protectedInventoryIds=(development.patch.assetSeizure||development.patch.incinerate).destroyedResourceIds;
    const next={...game,state:{...development.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===event.id?event:e),
      liveTable:{...game.state.liveTable,currentPendingEventId:event.payload.taxPending?event.id:game.state.liveTable?.currentPendingEventId===event.id?'':game.state.liveTable?.currentPendingEventId},log:[log,...(game.state.log||[])]},
      activity:(game.activity||[]).map(e=>e.id===event.id?structuredClone(event):e),
      victoryRoad:roll.perkFormat?game.victoryRoad:{...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===roll.id?finished:r),grants:[...(game.victoryRoad.grants||[]),grant]},
      refereeResolutionReceipts:{...game.refereeResolutionReceipts,[input.requestId]:{identity,resolution}},
      undoFoundation:{...game.undoFoundation,decisions:[...(game.undoFoundation?.decisions||[])],requests:game.undoFoundation?.requests||[],receipts:game.undoFoundation?.receipts||[]},version:game.version+1,updatedAt:now};
    const fightingDraws=[],bonusQueue=[],rolls=require('./class-bonus-roll');
    let bonusOffer;
    if(loanShark.supported(roll)||forcedTrade.supported(roll)||takeover.supported(roll)||waiver.supported(roll)||roulette.supported(roll)||chairs.supported(roll)){
      // All protections and ownership changes settle first. A pending Waiver
      // allocation or an unclaimed release must never produce an acquisition.
      const acquiredIds=loanShark.supported(roll)?development.patch.loanShark.transferredPokemonIds:chairs.supported(roll)?development.patch.chairs.allocation.map(c=>c.pokemonId):roulette.supported(roll)?development.patch.roulette.allocation.map(c=>c.pokemonId):forcedTrade.supported(roll)?targetChoices(game,event).map(c=>c.pokemonId):takeover.supported(roll)
        ?development.patch.takeover.transferredPokemonIds:[development.patch.waiver.claimedPokemonId].filter(Boolean);
      for(const id of new Set(acquiredIds)){
        const previous=game.state.pokemonRecords.find(p=>p.id===id),pokemon=next.state.pokemonRecords.find(p=>p.id===id);
        if(!previous||!pokemon||previous.trainerId===pokemon.trainerId)continue;
        const sourceKey=JSON.stringify([roll.sliceId,roll.id,pokemon.id]),sourceId=event.id+':'+pokemon.id;
        if(rolls.enqueue(next.state,bonusQueue,pokemon,sourceKey,sourceId))continue;
        const bonus=require('./class-fighting-draw').award(next,pokemon,{sourceKey,sourceId,now});
        if(bonus){
          fightingDraws.push(bonus);
          next.state.pokemonLog=[...(next.state.pokemonLog||[]),...bonus.pokemon.log.map(entry=>({...entry,id:entry.id||require('node:crypto').randomUUID(),pokemonId:bonus.pokemon.id,pokemonName:bonus.pokemon.name,trainerId:bonus.pokemon.trainerId}))];
        }
      }
      if(bonusQueue.length)bonusOffer=rolls.start(next,bonusQueue,now,fightingDraws);
      if(fightingDraws.length){log.item+=' Fighting Draw: '+fightingDraws.map(b=>b.pokemon.name).join(', ')+'.';resolution.reason=log.item;}
    }
    if(replacement.supported(roll)){
      next.victoryRoad=game.victoryRoad;
      next.formatReplacementLedger={...game.formatReplacementLedger,records:game.formatReplacementLedger.records.map(r=>r.id===roll.id?{...r,status:'completed',hostileSource:finished,hostileGrants:[...(r.hostileGrants||[]),grant]}:r)};
      log.item=rewardName(roll)+' applies to the remaining recipients for this Gym.';
      resolution.reason=log.item;
    }
    // Collect actual owners after protections, independently of their Perks.
    const affected=new Set();
    if(embargo.supported(roll))for(const status of development.patch.restrictionOrder.after){
      if(status.payload?.totalEmbargo&&status.sourceEffectId===event.id)affected.add(status.targetPlayerId);
    }
    function settleLoss(before,after,source,owners,time){
      for(const owner of owners)affected.add(owner);
      require('./insurance-fraud').award(before,after,source,owners,time);
    }
    if(resourceReward(roll)){
      const loss=development.patch.assetSeizure||development.patch.incinerate;
      settleLoss(game.state,next.state,{id:delayed?.parentEffect?.id||event.id,
        actorPlayerId:roll.playerId,phase:event.phase},loss.affectedPlayerIds||[],now);
    }
    if(cash.supported(roll)){
      const owners=development.patch.newWorldOrder.transfers.map(transfer=>transfer.playerId);
      settleLoss(game.state,next.state,{...event,id:delayed?.parentEffect?.id||event.id},owners,now);
    }
    if(rebrand.supported(roll)&&development.targets.length)require('./rebrand-acquisition').openVictoryRoad(next,event,development.targets,now);
    if(development.shuffleSessions){
      classShuffle.attach(next,event,development,now);
      const owners=development.shuffleSessions.filter(session=>session.previousClass).map(session=>session.targetPlayerId);
      settleLoss(game.state,next.state,{...event,id:delayed?.parentEffect?.id||event.id},owners,now);
    }
    if(roll.sliceId==='identity-crisis'){
      const scheduled=next.state.victoryRoadIdentityCrisis.find(row=>row.sourceId===event.id);
      settleLoss(game.state,next.state,{...event,id:delayed?.parentEffect?.id||event.id},scheduled.allocation.map(row=>row.playerId),now);
    }
    if(development.privateLoadouts)next.victoryRoadLoadoutResults=development.privateLoadouts;
    if(noEscape.supported(roll)){
      const locks=development.patch.restrictionOrder.after.filter(status=>status.payload?.noEscape&&status.sourceEffectId===event.id);
      settleLoss(game.state,next.state,{...event,id:delayed?.parentEffect?.id||event.id},
        locks.map(status=>status.targetPlayerId),now);
    }
    if(loadout.supported(roll)||perkShuffle.supported(roll)){
      const replaced=(next.state.perkSystem?.assignments||[]).filter(assignment=>
        assignment.status==='replaced'&&assignment.replacementSourceId===event.id);
      settleLoss(game.state,next.state,{...event,id:delayed?.parentEffect?.id||event.id},
        replaced.map(assignment=>assignment.playerId),now);
    }
    if(development.privateRolls)next.victoryRoadDowngradeRolls=development.privateRolls;
    if(delayed)next.state.delayedEffects=game.state.delayedEffects.map(r=>r.id===delayed.id?{...r,status:'resolved',resolvedAt:now,result:'resolved'}:r);
    const theft=takeover.supported(roll)||loanShark.supported(roll)||tax.supported(roll);
    if(theft||forcedTrade.supported(roll)||roulette.supported(roll)||chairs.supported(roll)||waiver.supported(roll)||endRoad.supported(roll)){
      const records=new Map((next.state.pokemonRecords||[]).map(p=>[p.id,p]));
      const victims=(game.state.pokemonRecords||[]).filter(p=>{
        const after=records.get(p.id);
        return !p.rental&&!['Released','Removed'].includes(p.status)&&after
          &&(after.trainerId!==p.trainerId||after.status==='Released');
      }).map(p=>p.trainerId);
      const source={...event,id:delayed?.parentEffect?.id||event.id};
      if(theft){
        require('./class-compensation').settleRecipients(game,next,source,victims,resolution,now);
        log.item=resolution.reason;
      }
      settleLoss(game.state,next.state,source,victims,now);
    }
    if(downgrade.supported(roll)){
      const payout=require('./class-compensation');
      const owners=payout.rerollRecipients(game.state,next.state,event.id);
      const source={...event,id:delayed?.parentEffect?.id||event.id};
      payout.settleRecipients(game,next,source,owners,resolution,now);
      log.item=resolution.reason;
      settleLoss(game.state,next.state,source,owners,now);
    }
    if(smog.supported(roll)||greatReset.supported(roll)){
      const changed=new Set(development.patch.smog.outcomes
        .filter(outcome=>outcome.result==='resolved'||outcome.removedCount>0)
        .map(outcome=>outcome.pokemonId));
      const owners=(game.state.pokemonRecords||[]).filter(p=>changed.has(p.id)).map(p=>p.trainerId);
      settleLoss(game.state,next.state,{...event,id:delayed?.parentEffect?.id||event.id},owners,now);
    }
    if(replacement.supported(roll)){
      const owners=development.patch.restrictionOrder.after.filter(status=>status.sourceType==='format-replacement'
        &&status.sourceEffectId===event.id&&status.status==='active').map(status=>status.targetPlayerId);
      settleLoss(game.state,next.state,{...event,id:delayed?.parentEffect?.id||event.id},owners,now);
    }
    if(newTricks.supported(roll)||roll.sliceId==='restriction-order'){
      // These restrictions commit now but begin next Gym. Match committed scope,
      // not current-Gym legality, and retain each protection exclusion.
      const effects=require('./token-control-effects');
      const statuses=(development.patch.restrictionOrder?.after||[]).filter(s=>['restrict','instance-restrict'].includes(s.type));
      const victims=(game.state.pokemonRecords||[]).filter(p=>!p.rental&&!['Released','Removed'].includes(p.status)&&statuses.some(s=>{
        const scope=effects.canonicalScopeRecord(s);
        if(scope.excludedRosterInstanceIds.includes(p.id)||s.fullRecoveryExemptPlayerIds?.includes(p.trainerId))return false;
        // Use the exact copies recorded at commitment. Matching the species again
        // would also pay owners of inactive Legacy and Battle Box copies.
        return scope.affectedRosterInstanceIds.includes(p.id)||(!scope.affectedRosterInstanceIds.length&&s.targetPokemonId===p.id);
      })).map(p=>p.trainerId);
      for(const owner of victims)affected.add(owner);
      require('./class-compensation').settleRecipients(game,next,{...event,id:delayed?.parentEffect?.id||event.id},victims,resolution,now);log.item=resolution.reason;
      if(delayed&&newTricks.supported(roll)){
        const insurance=require('./insurance-fraud');
        const owners=statuses.filter(s=>s.payload?.newTricks&&s.sourceEffectId===event.id)
          .map(s=>insurance.restrictedOwner(next.state,s,event.phase));
        insurance.award(game.state,next.state,{...event,id:delayed.parentEffect.id},owners,now);
      }
    }
    if(require('./perk-goated').links(next.state).length){
      const hits=(development.patch.smog?.outcomes||[]).filter(o=>o.result==='resolved'||o.removedCount>0).map(o=>o.pokemonId);
      for(const outcome of development.patch.downgrade?.outcomes||[])hits.push(outcome.pokemonId);
      const removed=require('./perk-goated').applied(game.state,next.state,roll.playerId,delayed?.parentEffect?.id||event.id,hits,now);
      if(removed.length){
        resolution.reason+=' Call Of The Goated ended for '+removed.map(p=>p.name).join(', ')+'.';
        log.item=resolution.reason;
      }
    }
    if(affected.size){
      const gain=require('./class-rival-infamy').gain(game.state,next.state,roll.playerId,affected);
      if(gain){resolution.reason+=gain.summary;log.item=resolution.reason;}
    }
    if(endRoad.supported(roll))require('./perk-vulture').open(next,event,development.patch.endRoad?.releasedPokemonIds,now);
    if(waiver.supported(roll)){
      const {releasedPokemonIds,claimedPokemonId}=development.patch.waiver;
      require('./perk-vulture').open(next,event,releasedPokemonIds.filter(id=>id!==claimedPokemonId),now);
    }
    const releasedIds = development.patch.endRoad?.releasedPokemonIds || development.patch.waiver?.releasedPokemonIds;
    const releaseAwards = require('./class-cold-storage').attachReleased(next, game.state, log.id, releasedIds, now, development.releasedRecords);
    const decision=require('./referee-resolution-undo').capture(game,next,log);
    saving.reopen(decision);
    Object.assign(decision, releaseAwards);
    if(fightingDraws.length)decision.fightingDraws=fightingDraws;
    if(replacement.supported(roll))decision.formatReplacementHostile={id:roll.id,before:structuredClone(game.formatReplacementLedger.records.find(r=>r.id===roll.id)),after:structuredClone(next.formatReplacementLedger.records.find(r=>r.id===roll.id))};
    else if(!roll.perkFormat)decision.hostileReward={rollId:roll.id,before:structuredClone(roll),after:structuredClone(finished),grant:structuredClone(grant)};
    decision.restrictionOrderUndoIds=development.patch.restrictionOrder?.ids||[];
    next.undoFoundation.decisions.push(decision);
    if(bonusOffer)require('./class-bonus-choice').attach(next,decision,bonusOffer,now);
    require('./acquisition-history').record(game,next,loanShark.supported(roll)?'loan-receipt':'victory-road-transfer',decision);
    return {ok:true,game:next,resolution};
  }catch(error){
    if(error.guardianPending)return stageProtectionChoice(game,structuredClone(original),{kind:'guardian',pending:error.guardianPending},now);
    return fail(error.message);
  }
}

module.exports = {sourceType, rewardName, commitment, verify, targetChoices, ownTargets, immunity, delay, settleDelayed, open, apply:require('./class-contingency-protocol').withWindow(apply)};

function clearProtectionPrompts(event){
 for(const kind of ['presence','guardian','insurance'])delete event.payload[kind+'Pending'];
}
function stageProtectionChoice(game,event,plan,now){
 clearProtectionPrompts(event);
 const kind=plan.kind||'guardian';event.payload[kind+'Pending']=plan.pending;
 require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingChoice',actingPlayerId:plan.pending.playerId,requiredAction:plan.pending.kind==='save-the-day'?'Choose a Trainer to protect or pass.':'Choose whether to protect the threatened target.'},{now});
 return {ok:true,game:{...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===event.id?event:e)},activity:(game.activity||[]).map(e=>e.id===event.id?structuredClone(event):e),version:game.version+1,updatedAt:now},resolution:{result:kind+'Choice'}};
}
