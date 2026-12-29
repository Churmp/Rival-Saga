(function(root){
  'use strict';
  const node=typeof module==='object'&&module.exports;
  const pair=result=>result.dejaVu?.options||result.familyReunionChoices||result.explorerCandidates;
  const originals=result=>pair(result)||[result.revisions.at(-1)];
  function available(state,result){
    if(!result||result.luckyBreak||result.bugNet?.forced||result.secondChance||result.premiumSelection||result.encounterExpert)return false;
    if(result.status==='pending'){
      if(pair(result)?.length!==2)return false;
    }else if(result.status!=='unresolved'||result.lastRerollSource?.dejaVuChoice||
      result.revisions.some(r=>r.reason==='master-ball-selection')||!result.revisions.at(-1)?.residentId||
      (result.fromCandidateChoice&&result.currentRevision===1&&!result.dejaVu))return false;
    return availableForPlayer(state,result.playerId);
  }
  function availableForPlayer(state,playerId){
    const perks=node?require('./perk-runtime'):root.SagaPerkRuntime;
    if(!perks.has(state,playerId,'lucky-break'))return false;
    if(state.luckyBreakWheelUses?.some(u=>u.playerId===playerId&&u.series===state.series&&u.gym===Number(state.gym)))return false;
    if(state.classAcquisitions?.some(s=>s.targetPlayerId===playerId&&s.series===state.series&&Number(s.gym)===Number(state.gym)&&
      s.rolls?.some(r=>['comparing','spent'].includes(r.luckyBreak?.stage))))return false;
    const routes=state.v2?.routeEncounterBySeriesId?.[state.series]?.routes||[];
    const thisGym=use=>use?.series===state.series&&use?.gym===Number(state.gym);
    const spent=r=>r.playerId===playerId&&(thisGym(r.luckyBreak)||thisGym(r.premiumSelection?.luckyBreak));
    if(state.perkSystem?.pendingRolls?.some(spent))return false;
    if(state.bulletinBoardSessions?.some(v=>v.playerId===playerId&&v.series===state.series&&
      Number(v.gym)===Number(state.gym)&&v.status!=='undone'&&v.luckyBreak))return false;
    if(state.actionServiceSessions?.some(v=>v.locationId==='graveyard'&&v.playerId===playerId&&
      v.series===state.series&&Number(v.gym)===Number(state.gym)&&v.status!=='undone'&&v.luckyRite))return false;
    if(state.actionServiceSessions?.some(v=>v.locationId==='legacy-access'&&v.playerId===playerId&&
      v.series===state.series&&Number(v.gym)===Number(state.gym)&&v.selection?.luckyBreak))return false;
    return !routes.some(route=>route.encounterResults?.some(spent)||route.pendingEncounterOpportunities?.some(spent));
  }
  const runtime=()=>node?require('./perk-runtime'):root.SagaPerkRuntime;
  const offerCommands=['lucky-offer','keep-offer-original','keep-offer-reroll'];
  function offerEligibility(state,playerId){
    return availableForPlayer(state,playerId)?{luckyEligible:{series:state.series,gym:Number(state.gym)}}:{};
  }
  function canCompareOffer(state,roll){
    return !roll.claimed&&!roll.luckyBreak&&roll.luckyEligible?.series===state.series&&
      roll.luckyEligible?.gym===Number(state.gym)&&availableForPlayer(state,roll.playerId);
  }
  // Only the owner receives the challenger. Keep both random samples across
  // correction so selecting another slot cannot fish for a different draw.
  function decideOffer(state,roll,command,perkId,eligible,prior,random){
    const index=roll.choices.findIndex(c=>c.perkId===perkId);
    if(command==='lucky-offer'){
      if(!canCompareOffer(state,roll))throw Error('Lucky Break is unavailable for this offer.');
      if(index<0)throw Error('Choose a Perk from this offer.');
      const required=runtime().requiredOfferTier(roll,index);
      const tierSample=prior?.tierSample??random();
      const tier=required||runtime().offerTier(tierSample);
      const matching=eligible.filter(c=>c.tier===tier);
      const pool=matching.length||required?matching:eligible;
      if(!pool.length)throw Error('No new eligible Perk remains. Lucky Break is still available.');
      const perkSample=prior?.perkSample??random();
      const reroll=pool[Math.floor(perkSample*pool.length)];
      roll.luckyBreak={...roll.luckyEligible,index,originalId:perkId,stage:'comparing'};
      return {state,outcome:'compared',luckyDraw:{tierSample,perkSample,reroll}};
    }
    const use=roll.luckyBreak;
    if(use?.stage!=='comparing'||use.originalId!==perkId||!prior?.reroll)throw Error('No matching Lucky Break comparison.');
    use.stage='spent';
    // Another trainer can acquire either candidate before the owner answers.
    // Never overwrite a refreshed slot or install an unavailable challenger.
    if(index!==use.index)return {state,outcome:'refreshed'};
    if(command==='keep-offer-reroll'){
      const required=runtime().requiredOfferTier(roll,index);
      const winner=eligible.find(c=>c.perkId===prior.reroll.perkId&&(!required||c.tier===required));
      if(!winner)return {state,outcome:'refreshed'};
      roll.choices[index]=winner;
      runtime().recordCrystalAppearance(state,roll);
    }
    return {state,outcome:'compared-kept'};
  }
  function candidates(result,residents,owned,key){
    const prior=originals(result);
    const pool=result.dejaVu||result.familyReunionChoices?(node?require('./perk-deja-vu'):root.SagaDejaVu).candidates(residents,owned,key):residents;
    return pool.filter(r=>Number(r.encounterWeight??1)>0&&!prior.some(o=>o.residentId===r.residentId));
  }
  function reveal(state,result,targetId,pool,draw){
    if(!available(state,result))throw Error('Lucky Break is unavailable for this encounter.');
    const original=originals(result).find(o=>o.residentId===targetId);
    if(!original)throw Error('Choose one of the current encounter results.');
    if(!pool.length)throw Error('No other eligible Pokémon remains for this roll. Lucky Break is still available.');
    const rolled=draw(pool);
    const use={series:state.series,gym:Number(state.gym)};
    if(rolled.kind==='infestation')return {use,hazard:rolled};
    const fresh=pool.find(r=>r.residentId===rolled.id);
    if(!fresh)throw Error('Restore the original Lucky Break pool before replaying.');
    const option=r=>({residentId:r.residentId,displayName:r.displayName});
    use.pending={original:option(original),reroll:option(fresh)};
    return {use};
  }
  // Choosing the comparison changes one slot. It never selects the final catch.
  function choose(result,chosenId,pool){
    const pending=result.luckyBreak?.pending;
    if(!pending)throw Error('There is no pending Lucky Break choice.');
    const {original,reroll}=pending;
    if(chosenId!==original.residentId&&chosenId!==reroll.residentId)throw Error('Choose the original or the Lucky Break reroll.');
    const replace=chosenId===reroll.residentId;
    if(replace&&!pool.some(r=>r.residentId===chosenId))throw Error('The replacement is no longer eligible.');
    const options=pair(result);
    if(options){
      const index=options.findIndex(r=>r.residentId===original.residentId);
      if(index<0)throw Error('Restore the original Déjà Vu options first.');
      if(replace)options[index]=reroll;
    }
    delete result.luckyBreak.pending;
    return replace&&!options;
  }
  function spendWheel(state,roll){
    if(!availableForPlayer(state,roll.playerId))throw Error('Lucky Break is unavailable.');
    const stamp={playerId:roll.playerId,rollId:roll.id,series:state.series,gym:Number(state.gym)};
    if(state.luckyBreakWheelUses?.length===0)stamp.restoreEmpty=true;
    return {...state,luckyBreakWheelUses:[...(state.luckyBreakWheelUses||[]),stamp]};
  }
  function restoreWheel(state,roll){
    const uses=state.luckyBreakWheelUses||[];
    const index=uses.findIndex(u=>u.rollId===roll.id&&u.playerId===roll.playerId&&u.series===state.series&&u.gym===Number(state.gym));
    if(index<0)throw Error('Restore the Lucky Break use before correcting this wheel.');
    // Referee corrections compare the exact pre-use state, including absent keys.
    const restored={...state,luckyBreakWheelUses:uses.filter((_,i)=>i!==index)};
    if(!restored.luckyBreakWheelUses.length&&!uses[index].restoreEmpty)delete restored.luckyBreakWheelUses;
    return restored;
  }
  const questCommands=['lucky-quest','keep-quest-original','keep-quest-reroll'];
  function offerQuests(state,session,quests){
    delete session.luckyQuestIds;
    if(availableForPlayer(state,session.playerId))session.luckyQuestIds=quests.map(q=>q.id);
  }
  function decideQuest(state,session,command,questId,draw){
    const index=session.quests.findIndex(q=>q.id===questId&&!q.completed&&!q.paid);
    if(index<0||session.confirmed||session.status!=='active'||session.series!==state.series||
      Number(session.gym)!==Number(state.gym))throw Error('Refresh this quest draft.');
    const pending=session.luckyBreak;
    if(command==='lucky-quest'){
      if(pending||!session.luckyQuestIds?.includes(questId)||!availableForPlayer(state,session.playerId))
        throw Error('Lucky Break needs a newly drawn quest and an unused charge.');
      const candidate=draw(session.quests.map(q=>q.title));
      if(!candidate?.id||session.quests.some(q=>q.title===candidate.title||q.id===candidate.id))
        throw Error('No distinct replacement quest is available.');
      delete session.luckyQuestIds;
      session.luckyBreak={stage:'comparing',questId};
      return 'Used Lucky Break on one Bulletin quest.';
    }
    if(!questCommands.includes(command)||pending?.stage!=='comparing'||pending.questId!==questId)
      throw Error('Finish the pending quest comparison.');
    if(command==='keep-quest-reroll'){
      const candidate=draw();
      if(!candidate?.id||session.quests.some(q=>q.title===candidate.title||q.id===candidate.id))
        throw Error('Restore the saved quest comparison.');
      session.quests[index]=structuredClone(candidate);
    }
    pending.stage='spent';
    return command==='keep-quest-reroll'?'Kept the replacement Bulletin quest.':'Kept the original Bulletin quest.';
  }
  const riteCommands=['lucky-rite','keep-rite-original','keep-rite-reroll'];
  function ritePool(rite){
    if(rite?.status==='choice')return rite.options;
    if(rite?.status==='targets'&&rite.choice?.family==='curse-ritual')return rite.curseOptions;
  }
  function decideRite(state,session,rite,command,index,draw){
    const options=ritePool(rite),pending=session.luckyRite;
    if(!options||!Number.isInteger(index)||!options[index]||session.pendingEffectId||session.status!=='active'||
      session.series!==state.series||Number(session.gym)!==Number(state.gym))throw Error('Choose a current Graveyard option.');
    const curse=options===rite.curseOptions;
    if(command==='lucky-rite'){
      if(pending||!rite.luckyEligible||!availableForPlayer(state,session.playerId))
        throw Error('Lucky Break is unavailable for this result.');
      const result=draw(true);
      if(!result||curse&&options.some(q=>q.id===result.id))throw Error('No legal replacement is available.');
      session.luckyRite={stage:'comparing',riteId:rite.id,index,curse};
      return 'Used Lucky Break on one '+(curse?'Curse':'Rite')+' option.';
    }
    if(!riteCommands.includes(command)||pending?.stage!=='comparing'||pending.riteId!==rite.id||
      pending.index!==index||pending.curse!==curse)throw Error('Finish the pending Graveyard comparison.');
    if(command==='keep-rite-reroll'){
      const result=draw(false);
      if(!result||curse&&options.some(q=>q.id===result.id))throw Error('Restore the saved comparison.');
      options[index]=structuredClone(result);
    }
    pending.stage='spent';
    return command==='keep-rite-reroll'?'Kept the replacement Graveyard option.':'Kept the original Graveyard option.';
  }
  const api={riteCommands,ritePool,decideRite,questCommands,offerQuests,decideQuest,offerCommands,offerEligibility,canCompareOffer,decideOffer,available,availableForPlayer,spendWheel,restoreWheel,pair,originals,candidates,reveal,choose};
  if(node)module.exports=api;else root.SagaLuckyBreak=api;
})(globalThis);
