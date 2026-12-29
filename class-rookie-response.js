'use strict';
const {randomUUID}=require('node:crypto');
const priority=require('./referee-priority');
const rookie=require('./class-rookie-interference');
const controller=require('./token-control-controller');
const timing=require('./interaction-situation-lifecycle');
const kind='rookie-interference';
const magician=require('./perk-magician');
const trainerTokens=new Set(['embargo','infestation','cold-wave','rebrand']);
const pokemonTokens=new Set(['common-candy','rare-candy','clear-smog','rage-candy-bar','substitute','iron-ball-curse','toxic-curse','flame-curse','inverse-candy','knock-off-curse','devolve-token','imprison-curse','silencing-curse','haze-curse','arena-trap','steal-token','wicked-blow']);
const isResponse=r=>magician.isResponse(r)||r?.source==='class'&&[kind,'hot-potato'].includes(r.classAbility);
function confirmedReplacement(game,event,response){
  if(!isResponse(response)||response.serverResolution?.kind!==(magician.isResponse(response)?response.perkId:kind)||event.promptResolutions?.[response.promptStepId]?.status!=='resolved')return;
  const receipt=game.refereeResponseResolutionReceipts?.[response.serverResolution.requestId];
  const change=receipt?.resolution?.rookieReplacement;
  if(change&&receipt.identity===JSON.stringify([event.id,response.promptStepId,response.playerId])&&
    change.originalId===response.originalId&&change.replacementId===response.replacementId)return change;
}
function rewardPokemonChoices(game,e,saved){
  let choices=saved.choices;
  for(const response of e.responses||[]){
    const change=confirmedReplacement(game,e,response);
    if(!change)continue;
    choices=choices.map(c=>{
      if(c.pokemonId!==change.originalId)return c;
      const replacement={...c,pokemonId:change.replacementId};
      if(saved.sliceId==='forced-trade')replacement.ownerId=change.targetPlayerId;
      return replacement;
    });
  }
  return choices;
}
function pairedRoster(p){
  return p.dirtyTricks && (['dragons-presence','knock-off-curse','arena-trap','common-candy','clear-smog','steal-token','wicked-blow','devolve-token','haze-curse'].includes(p.tokenId) ||
    !!require('./token-control-effects').standardCurseDefinition(p.tokenId));
}
function targets(game,e,{hotPotato=false,magician=false}={}){
  const s=game.state,p=e.payload;
  const excludedLeaders=()=>magician?[]:rookie.leaders(s);
  if(e.sourceType==='class-activation'&&['catch-juggle','roster-juggle'].includes(p?.classAbility)){
    if(p.responsesAllowed===false)return [];
    try{return require('./class-juggle').redirectTargets(game,e);}catch{return [];}
  }
  if(!hotPotato&&e.sourceType==='class-activation'&&p?.classAbility==='vow-of-silence'){
    const fairy=require('./class-fairy-tale'),leaders=excludedLeaders();
    if(p.responsesAllowed===false||(leaders.length===1&&leaders[0]===e.actorPlayerId))return [];
    try{fairy.verify(game,e);}catch{return [];}
    return fairy.vowRoster(s,e.actorPlayerId).filter(m=>m.id!==p.targetPokemonId)
      .map(m=>({...m,owner:e.actorPlayerId,trainer:false}));
  }
  if(require('./class-seasonal').isRoot(e)){
    const first=excludedLeaders();
    if(p.responsesAllowed===false||(first.length===1&&first[0]===e.actorPlayerId))return [];
    try{return require('./class-seasonal').redirectTargets(game,e);}catch{return [];}
  }
  if(e.sourceType==='class-activation'&&p?.classAbility==='scientist-lab'||e.sourceType==='class-trigger'&&p?.classAbility==='encore-training'){
    const first=excludedLeaders();
    if(p.responsesAllowed===false||(first.length===1&&first[0]===e.actorPlayerId))return [];
    const training=p.classAbility==='scientist-lab'?require('./class-scientist-lab'):require('./class-encore-training');
    try{return training.redirectTargets(game,e);}catch{return [];}
  }
  if(e.sourceType==='class-activation'&&['mass-liberation','scrap-metal'].includes(p?.classAbility)){
    const release=require('./class-mass-liberation');
    if(p.responsesAllowed===false||p.massPaymentOwner)return [];
    let source;
    try{source=release.verify(game,e);}catch{return [];}
    const current=release.currentTargets(s,source.playerId,source.targets,source);
    const selected=new Set(source.targets.map(t=>t.pokemonId));
    const first=excludedLeaders();
    return release.redirectTargets(game,e)
      .filter(row=>!selected.has(row.pokemonId)&&(first.length!==1||first[0]!==row.trainerId))
      .flatMap(row=>current.filter(slot=>source.targets.filter(other=>
        other.pokemonId!==slot.pokemonId&&other.trainerId===row.trainerId).length<2)
        .map(slot=>({id:row.pokemonId,name:row.name,owner:row.trainerId,trainer:false,originalId:slot.pokemonId})));
  }
  if(e.sourceType==='class-activation'&&p?.classAbility==='fully-paralyzed'){
    const paralysis=require('./class-fully-paralyzed');
    let source;
    try{source=paralysis.verify(game,e);}catch{return [];}
    if(source.settlement||p.responsesAllowed===false)return [];
    const leaders=excludedLeaders();
    return source.plans.flatMap(plan=>{
      const selected=paralysis.pokemonIds(plan);
      if(!selected.length||(leaders.length===1&&leaders[0]===plan.targetId))return [];
      const pool=paralysis.candidates(s,plan.targetId,source.playerId).pokemon;
      return selected.filter(id=>pool.some(mon=>mon.id===id)).flatMap(originalId=>
        pool.filter(mon=>!selected.includes(mon.id))
          .map(mon=>({id:mon.id,name:mon.name,owner:plan.targetId,originalId,trainer:false})));
    });
  }
  if(e.sourceType==='victory-road-hostile'&&['total-embargo','loadout-reroll','perk-rebrand','rebrand'].includes(p.rewardCommitment?.sliceId)){
    const hostile=require('./victory-road-hostile-response');
    const {roll}=hostile.verify(game,e);
    const selected=hostile.targetChoices(game,e).map(choice=>choice.playerId);
    const excluded=new Set(p.rewardExcludedPlayerIds||[]);
    const slots=selected.filter(id=>!excluded.has(id));
    if(!slots.length)return [];
    const leaders=excludedLeaders();
    const loadout=require('./victory-road-loadout');
    const candidates=loadout.supported(roll)?loadout.candidates(s,loadout.single(roll)):
      (roll.sliceId==='rebrand'?require('./victory-road-rebrand'):require('./victory-road-total-embargo')).candidates(s,roll.playerId);
    return candidates.filter(trainer=>!selected.includes(trainer.playerId)&&!excluded.has(trainer.playerId)&&
      !(loadout.supported(roll)&&require('./token-control-effects').opposingPlayerEffectReason(s,roll.playerId,trainer.playerId))&&
      (leaders.length!==1||trainer.playerId!==leaders[0]))
      .flatMap(trainer=>{
        const target={id:trainer.playerId,owner:trainer.playerId,name:trainer.name,trainer:true};
        return selected.length===1?[target]:slots.map(originalId=>({...target,originalId}));
      });
  }
  if(require('./perk-owned-control').isRoot(e)){
    const control=require('./perk-owned-control');
    try{control.verify(game,e);}catch{return [];}
    const first=excludedLeaders();
    if(first.length===1&&first[0]===e.actorPlayerId)return [];
    return control.recipients(s,e.actorPlayerId).filter(m=>m.id!==p.targetPokemonId)
      .map(m=>({id:m.id,name:m.name,owner:m.trainerId,trainer:false}));
  }
  if(e.sourceType==='perk-activation'&&p?.responsesAllowed!==false&&
    (p?.perkId==='team-rocket'||require('./perk-development').isRoot(e))){
    const theft=p.perkId==='team-rocket';
    const perk=theft?require('./perk-team-rocket'):require('./perk-development');
    try{perk.verify(game,e);}catch{return [];}
    const first=excludedLeaders();
    const eligible=owner=>first.length!==1||first[0]!==owner;
    if(theft)return perk.candidates(s,e.actorPlayerId)
      .filter(mon=>mon.pokemonId!==p.targetPokemonId&&eligible(mon.trainerId))
      .map(mon=>({id:mon.pokemonId,owner:mon.trainerId,name:mon.name,trainer:false}));
    if(!eligible(e.actorPlayerId))return [];
    return s.pokemonRecords.filter(mon=>mon.trainerId===e.actorPlayerId&&mon.id!==p.targetPokemonId&&
      perk.recipient(s,mon.id,p.perkId,p.trait))
      .map(mon=>({id:mon.id,owner:mon.trainerId,name:mon.currentSpecies||mon.name,trainer:false}));
  }
  if(e.sourceType==='perk-activation'&&p?.tokenId==='clear-smog'){
    try{require('./perk-smog-stockpile').verify(game,e);}catch{return [];}
    const leaders=excludedLeaders();
    return require('./victory-road-smog').candidates(s,e.actorPlayerId)
      .filter(mon=>mon.pokemonId!==p.targetPokemonId&&(leaders.length!==1||leaders[0]!==mon.trainerId))
      .map(mon=>({id:mon.pokemonId,owner:mon.trainerId,name:mon.name,trainer:false}));
  }
  if(e.sourceType==='victory-road-hostile'&&['end-of-the-road','the-smog-thickens','wicked-blow','surging-strikes','no-escape','loan-shark','hostile-takeover','waiver-claim','forced-trade'].includes(p.rewardCommitment?.sliceId)){
    const hostile=require('./victory-road-hostile-response');
    const {roll,delayed,saved}=hostile.verify(game,e);
    if(delayed)return [];
    const trade=roll.sliceId==='forced-trade';
    if(trade&&p.rewardExcludedPokemonIds?.length)return [];
    const choices=hostile.targetChoices(game,e);
    const selected=choices.map(choice=>choice.pokemonId);
    const leaders=excludedLeaders();
    const downgrade=require('./victory-road-downgrade');
    const rewards={'end-of-the-road':require('./victory-road-end-road'),'the-smog-thickens':require('./victory-road-smog'),'no-escape':require('./victory-road-no-escape'),
      'loan-shark':require('./victory-road-loan-shark'),'hostile-takeover':require('./victory-road-takeover'),
      'waiver-claim':require('./victory-road-waiver')};
    const reward=rewards[roll.sliceId]||downgrade;
    const ownerOf=id=>s.pokemonRecords.find(mon=>mon.id===id)?.trainerId;
    function mayReplace(id,owner){
      if(trade||roll.sliceId==='loan-shark'||roll.sliceId==='hostile-takeover'){
        return !selected.some(other=>other!==id&&ownerOf(other)===owner);
      }
      if(ownerOf(id)===owner)return true;
      if(roll.sliceId==='surging-strikes')return selected.filter(target=>ownerOf(target)===owner).length<3;
      return roll.sliceId==='the-smog-thickens';
    }
    const excluded=new Set(p.rewardExcludedPokemonIds||[]);
    const slots=choices.filter(choice=>!excluded.has(choice.pokemonId)&&ownerOf(choice.pokemonId)&&
      (!choice.targetPlayerId||choice.targetPlayerId===ownerOf(choice.pokemonId))).map(choice=>choice.pokemonId);
    let candidates;
    if(trade){
      if(choices.some(c=>ownerOf(c.pokemonId)!==c.ownerId))return [];
      try{
        candidates=require('./victory-road-forced-trade').candidates(game,roll)
          .filter(mon=>saved.battleSource.pokemonIds.includes(mon.pokemonId));
      }catch{return [];}
    }else candidates=reward.candidates(s,roll.playerId,roll.sliceId);
    return candidates
      .filter(mon=>!selected.includes(mon.pokemonId)&&!excluded.has(mon.pokemonId)&&(leaders.length!==1||leaders[0]!==mon.trainerId))
      .flatMap(mon=>slots.filter(id=>mayReplace(id,mon.trainerId))
        .map(originalId=>({id:mon.pokemonId,owner:mon.trainerId,name:mon.name,trainer:false,originalId})));
  }
  const dragons=require('./class-dragons-presence');
  if(dragons.isRoot(e)){
    const selected=p.dirtyTricks?p.targetPokemonIds:[p.targetPokemonId];
    let leaders;
    try{dragons.verify(game,e);leaders=excludedLeaders();}catch{return [];}
    return s.players.filter(owner=>owner.id!==e.actorPlayerId&&(leaders.length!==1||leaders[0]!==owner.id))
      .flatMap(owner=>require('./token-declaration-legality').activeRosterRecords(s,owner.id)
        .filter(mon=>!selected.includes(mon.id)&&dragons.redirectBuffs(game,e,owner.id,mon.id).length)
        .map(mon=>({id:mon.id,owner:owner.id,name:mon.currentSpecies||mon.name,trainer:false})));
  }
  const bitter=require('./class-bitter-fragrance');
  if(bitter.isRoot(e)){
    let source,leaders;
    try{source=bitter.verify(game,e);leaders=excludedLeaders();}catch{return [];}
    const chosen=p.dirtyTricks?p.targetPokemonIds:[p.targetPokemonId];
    return source.targetIds.filter(id=>!chosen.includes(id)).map(id=>bitter.target(s,e.actorPlayerId,id))
      .filter(mon=>mon&&(leaders.length!==1||leaders[0]!==mon.trainerId))
      .map(mon=>({id:mon.id,owner:mon.trainerId,name:mon.currentSpecies||mon.name,trainer:false}));
  }
  if(p?.responsesAllowed===false||(p?.choiceKind==='spider-web'&&!p.dirtyTricks))return [];
  const fusion=require('./class-shard-fusion').isRoot(e);
  if(fusion){
    try{require('./class-shard-fusion').verify(game,e);}catch{return [];}
  }else if(e.sourceType!=='token-use'||p?.declarationStage!=='confirmed'||
    !s.tokenConsumptions?.some(r=>r.linkedEventId===e.id&&!r.linkedResponseId&&r.playerId===e.actorPlayerId&&r.tokenDefinitionId===p.tokenId&&r.id===p.consumptionRecordId))return [];
  if(p.tokenId==='wicked-blow'){
    let bound;
    try{bound=require('./wicked-blow-runtime').boundGame(game,e);}catch{return [];}
    const leaders=excludedLeaders();
    const definition=require('./token-effect-contract').definitionFor(p.tokenId);
    return require('./completed-battle-targets').eligibleRecords(s,bound.latestCompletedBattleTargets)
      .filter(mon=>!(pairedRoster(p)?p.targetPokemonIds:[p.targetPokemonId]).includes(mon.id)&&(leaders.length!==1||leaders[0]!==mon.trainerId)&&
        require('./class-rock-slide').redirect(game,e,mon)&&!require('./class-shard-fusion').protectedTarget(s,e.actorPlayerId,mon)&&
        require('./token-declaration-legality').validate(s,e,definition,{
          targetPokemonId:mon.id,targetPlayerId:mon.trainerId,targetText:mon.name
        },bound,{existingActivation:true}).ok)
      .map(mon=>({id:mon.id,owner:mon.trainerId,name:mon.currentSpecies||mon.name,trainer:false}));
  }
  if(p.tokenId==='revenge'){
    const leaders=excludedLeaders();
    if(leaders.length===1&&leaders[0]===p.targetPlayerId)return [];
    return require('./revenge-authority').replacements(game,e);
  }
  if(p.tokenId==='surging-strikes'){
    let context;try{context=require('./surging-strikes-runtime').context(game,e);}catch{return [];}
    const leaders=excludedLeaders();
    return require('./completed-battle-targets').eligibleRecords(s,context.bound.source)
      .filter(mon=>!context.bound.targetPokemonIds.includes(mon.id)&&(leaders.length!==1||leaders[0]!==mon.trainerId)&&
        require('./surging-strikes-plan').planTarget(context.game,mon,{preview:true}).ok)
      .map(mon=>({id:mon.id,owner:mon.trainerId,name:mon.currentSpecies||mon.name,trainer:false}));
  }
  const trainer=trainerTokens.has(p.tokenId);
  const foresight=p.tokenId==='foresight-curse'&&!p.mysticForesightInstanceId;
  if(!trainer&&!pokemonTokens.has(p.tokenId)&&!foresight)return [];
  if(trainer && p.dirtyTricks){
    if(p.targetPlayerIds?.length!==2||new Set(p.targetPlayerIds).size!==2)return [];
    const leaders=excludedLeaders();
    const source={...e,payload:{...p,declaringPlayerId:e.actorPlayerId}};
    const definition=require('./token-effect-contract').definitionFor(p.tokenId);
    return s.players.filter(t=>!p.targetPlayerIds.includes(t.id)&&!(leaders.length===1&&leaders[0]===t.id)&&
      require('./token-declaration-legality').validate(s,source,definition,{targetPlayerId:t.id,choiceKind:p.choiceKind},game,{existingActivation:true}).ok)
      .map(t=>({id:t.id,owner:t.id,name:t.name,trainer:true}));
  }
  const original=trainer?p.targetPlayerId:p.targetPokemonId;
  const haze=(hotPotato||magician)&&p.tokenId==='haze-curse';
  const paired=pairedRoster(p);
  if(paired?p.targetPokemonIds?.length!==(p.tokenId==='haze-curse'||p.choiceKind==='spider-web'?3:2):foresight? p.targetPokemonIds?.length!==(p.dirtyTricks?6:5) : haze?!(p.fundingPerk==='toxic-haze'?[1,2,3,4,5,6]:p.dirtyTricks?[3]:[1,2]).includes(p.targetPokemonIds?.length):!original||[p.targetPokemonIds,p.selectedRosterInstanceIds,p.targetPlayerIds].some(ids=>Array.isArray(ids)&&ids.length>1))return [];
  let leaders;try{leaders=hotPotato?[]:excludedLeaders();}catch{return [];}
  const excluded=leaders.length===1?leaders[0]:null;
  const rows=trainer?s.players.map(t=>({id:t.id,owner:t.id,name:t.name})):
    (s.pokemonRecords||[]).filter(m=>m.status==='Active'&&m.rosterType==='Active').map(m=>({id:m.id,owner:m.trainerId,name:m.currentSpecies||m.name}));
  if(magician&&(foresight||haze)){
    const ids=p.targetPokemonIds;
    const source={...e,payload:{...p,declaringPlayerId:e.actorPlayerId}};
    const definition=require('./token-effect-contract').definitionFor(p.tokenId);
    return ids.flatMap(originalId=>rows.filter(t=>{
      if(ids.includes(t.id))return false;
      const selected=ids.map(id=>id===originalId?t.id:id);
      const first=rows.find(row=>row.id===selected[0]);
      return first&&require('./token-declaration-legality').validate(s,source,definition,{
        targetPokemonIds:selected,targetPokemonId:first.id,targetPlayerId:first.owner,dirtyTricks:p.dirtyTricks
      },game,{existingActivation:true}).ok;
    }).map(t=>({...t,trainer:false,originalId})));
  }
  if(paired){
    const definition=require('./token-effect-contract').definitionFor(p.tokenId);
    const source={...e,payload:{...p,declaringPlayerId:e.actorPlayerId}};
    if(p.tokenId==='arena-trap'){
      return p.targetPokemonIds.flatMap(originalId=>rows.filter(t=>{
        if(p.targetPokemonIds.includes(t.id)||t.owner===excluded)return false;
        const ids=p.targetPokemonIds.map(id=>id===originalId?t.id:id);
        const first=s.pokemonRecords.find(m=>m.id===ids[0]);
        return first && require('./token-declaration-legality').validate(s,source,definition,{
          dirtyTricks:true,choiceKind:p.choiceKind,targetPokemonIds:ids,targetPokemonId:first.id,targetPlayerId:first.trainerId
        },game,{existingActivation:true}).ok;
      }).map(t=>({...t,trainer:false,originalId})));
    }
    if(definition.applicationScope==='globalSpecies'){
      const key=require('./pokemon-identity').pokemonRuleKey;
      const selected=p.targetPokemonIds.map(id=>s.pokemonRecords.find(mon=>mon.id===id));
      if(selected.some(mon=>!mon))return [];
      const species=new Set(selected.map(m=>key(m.name||m.currentSpecies)));
      return rows.filter(t=>!species.has(key(t.name))&&t.owner!==excluded &&
        require('./token-declaration-legality').validate(s,source,definition,{targetPokemonId:t.id,targetPlayerId:t.owner,targetPokemonIds:[t.id]},game,{existingActivation:true}).ok)
        .map(t=>({...t,trainer:false}));
    }
    return rows.filter(t=>{
      if(p.targetPokemonIds.includes(t.id)||t.owner===excluded)return false;
      const draft={targetPokemonId:t.id,targetPlayerId:t.owner,choiceKind:p.choiceKind,moveName:p.moveName};
      return require('./token-declaration-legality').validate(s,source,definition,draft,game,{existingActivation:true}).ok &&
        (p.tokenId!=='steal-token'||controller.validateDeclaration({...s},{...p,...draft,actorPlayerId:e.actorPlayerId,isVirtualActivation:true}).ok);
    }).map(t=>({...t,trainer:false}));
  }
  if(foresight||haze){
    const selected=p.targetPokemonIds;
    if(new Set(selected).size!==selected.length||selected.some(id=>!rows.some(t=>t.id===id)))return [];
    return rows.filter(t=>!selected.includes(t.id)&&t.owner!==excluded).map(t=>({...t,trainer:false}));
  }
  return rows.filter(t=>{
    if(t.id===original||t.owner===excluded)return false;
    const patch=targetPatch(p,t,trainer);
    const draft={...p,...patch};
    const definition=require('./token-effect-contract').definitionFor(p.tokenId);
    const source={...e,payload:{...p,declaringPlayerId:e.actorPlayerId}};
    return require('./token-declaration-legality').validate(s,source,definition,draft,game,{existingActivation:true}).ok&&
      (p.tokenId==='rebrand'||controller.validateDeclaration({...s},{...draft,actorPlayerId:e.actorPlayerId,isVirtualActivation:true}).ok);
  }).map(t=>({...t,trainer}));
}
function targetPatch(p,t,trainer){
  const patch={targetPlayerId:t.owner};
  if(!trainer)Object.assign(patch,{targetPokemonId:t.id,targetPokemonName:t.name,speciesName:t.name});
  for(const [key,id] of [['targetPlayerIds',t.owner],['targetPokemonIds',t.id],['selectedRosterInstanceIds',t.id]]){
    if(p[key]?.length===1)patch[key]=[id];
  }
  return patch;
}
function offer(game,event,playerId){
  const s=game.state;
  if(event?.status!=='open'||event.actorPlayerId===playerId||event.series!==s.series||Number(event.gym)!==Number(s.gym))return;
  const source=rookie.source(s,playerId);if(!source?.record)return;
  const step=priority.currentInteractionPromptStep(event);
  if(step.kind!=='event'||priority.ensureInteractionPromptPriority({...event,promptPriority:structuredClone(event.promptPriority||{})},step,s).currentPriorityPlayerId!==playerId)return;
  if(s.interactionEvents.some(e=>e.series===s.series&&Number(e.gym)===Number(s.gym)&&e.responses?.some(r=>isResponse(r)&&r.classAbility===kind&&r.playerId===playerId)))return;
  const options=targets(game,event);
  if(!options.length)return;
  return {...choices(s,event,step,playerId,options),classInstanceId:source.instanceId};
}
function choices(s,event,step,playerId,options){
  const slots=event.payload.dirtyTricks&&trainerTokens.has(event.payload.tokenId)?event.payload.targetPlayerIds:
    ((require('./class-bitter-fragrance').isRoot(event)||require('./class-dragons-presence').isRoot(event))&&event.payload.dirtyTricks)||
    event.sourceType==='token-use'&&(['foresight-curse','revenge','surging-strikes'].includes(event.payload.tokenId)||pairedRoster(event.payload))?event.payload.targetPokemonIds:[...new Set(options.map(t=>t.originalId).filter(Boolean))];
  const originals=slots.filter(id=>options.some(t=>!t.originalId||t.originalId===id)).map(id=>{
    if(options[0].trainer)return {id,name:s.players.find(player=>player.id===id)?.name||'Trainer',owner:id,trainer:true};
    const p=require('./team-rule-context').findPokemon(s,id);
    return {id,name:p?.currentSpecies||p?.name||'Pokémon',owner:p?.trainerId};
  });
  return {activityId:event.id,promptId:step.id,playerId,originals,options};
}
function declare(game,input,now){
  const hot=input.classAbility==='hot-potato';
  const perk=magician.supports(input.perkId);
  const ability=perk?input.perkId:hot?'hot-potato':kind;
  const label=perk?magician.labels[ability]:hot?'Hot Potato':'Rookie Interference';
  const fail=error=>({ok:false,error,status:409});
  if(typeof input.requestId!=='string'||!input.requestId.trim()||input.requestId.length>160||input.inventoryRecordId||input.paymentSource)return fail('Choose a Class response.');
  const identity=JSON.stringify([ability,input.activityId,input.playerId,input.promptId,input.replacementId,input.originalId||'']);
  const prior=game.refereeResponseReceipts?.[input.requestId];
  if(prior)return prior.identity===identity?{ok:true,game,duplicate:true,response:prior.response}:fail('Request ID already used.');
  if(input.expectedVersion!==game.version)return fail('Refresh the current prompt.');
  const next=structuredClone(game),s=next.state,e=s.interactionEvents.find(e=>e.id===input.activityId);
  const o=perk?magician.offer(next,e,input.playerId,ability):(hot?require('./class-hot-potato').offer:offer)(next,e,input.playerId);
  const t=o?.options.find(t=>t.id===input.replacementId&&(!t.originalId||t.originalId===input.originalId));
  if(!t||o.promptId!==input.promptId||(o.originals.length?!o.originals.some(m=>m.id===input.originalId):!!input.originalId))return fail('Choose an eligible different target during your response.');
  const id=ability+':'+randomUUID(),response={id,...(perk?{source:'perk',perkId:ability}:{source:'class',classAbility:ability,classInstanceId:o.classInstanceId}),type:'response',status:'recorded',tokenName:label,
    playerId:input.playerId,replacementId:t.id,originalId:input.originalId||(t.trainer?e.payload.targetPlayerId:e.payload.targetPokemonId),
    promptStepId:'response:'+id,respondingToPromptId:input.promptId,promptId:input.promptId,createsPrompt:true,resolutionMode:'automatic',
    eventOrder:1+Math.max(0,e.eventOrder||0,...e.responses.map(r=>r.eventOrder||0)),createdAt:now};
  try{const cost=require('./payday-costs').commit(next,{affectedPlayerId:e.actorPlayerId,payerId:input.playerId,paymentId:id,sourceEffectId:id},now);if(cost)response.paydayPaymentId=cost.id;}catch(error){return fail(error.message);}
  e.responses.push(response);(e.promptResolutions||={})[response.promptStepId]={promptId:response.promptStepId,status:'open'};
  const order=priority.ensureInteractionPromptPriority(e,priority.currentInteractionPromptStep(e),s);
  timing.syncActivity(e,{status:order.currentPriorityPlayerId?'awaitingResponse':'pending',actingPlayerId:order.currentPriorityPlayerId||'',requiredAction:order.currentPriorityPlayerId?'Respond or choose No Response.':'Resolve the current prompt.'},{now});
  const mirror=(next.activity||=[]).findIndex(row=>row.id===e.id);
  if(mirror<0)next.activity.push(structuredClone(e));else next.activity[mirror]=structuredClone(e);
  (next.refereeResponseReceipts||={})[input.requestId]={identity,response:structuredClone(response)};
  const entry={id:'declare:'+id,type:'interaction-response',action:perk?'perk':'class',category:perk?'perks':'classes',linkedEventId:e.id,responseId:id,playerIds:[input.playerId],undoable:true,timestamp:now,item:label+' chose '+t.name+'.'};
  (s.log||=[]).unshift(entry);
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(require('./referee-resolution-undo').capture(game,next,entry));
  if(t.blind)next.undoFoundation.decisions.at(-1).propRedirect=require('./class-prop-juggle').bind(s,t);
  next.version++;next.updatedAt=now;return {ok:true,game:next,response};
}
function verified(game,step){
  const r=Object.values(game.refereeResponseReceipts||{}).find(row=>row.response?.id===step.response?.id)?.response;
  const fields=['source','perkId','classAbility','classInstanceId','originalId','replacementId','playerId','respondingToPromptId'];
  let expected=r;
  if(r?.classAbility==='hot-potato'){
    // Keep the original declaration and its payment receipt intact.
    const d=game.undoFoundation?.decisions.find(row=>row.type==='undoActorTakeover'&&row.field==='hotPotato'&&
      row.status==='available'&&row.provenance.eventId===r.id);
    if(!require('node:util').isDeepStrictEqual(d?.provenance,step.response.actorCopy))
      throw Error('Restore the confirmed Hot Potato source.');
    if(d){
      const original=d.original.responses.find(row=>row.id===r.id);
      if(!original||fields.some(k=>r[k]!==original[k]))throw Error('Restore the original Hot Potato response.');
      expected=d.after.responses.find(row=>row.id===r.id);
    }
  }
  if(!isResponse(expected)||fields.some(k=>expected[k]!==step.response[k]))throw Error('The declared Rookie Interference choice changed.');
  if(magician.isResponse(r))return {record:{status:'perk-funded',tokenId:r.id},definition:{id:r.perkId,name:magician.labels[r.perkId]}};
  return {record:{status:'class-funded'},definition:{id:r.classAbility,name:r.tokenName}};
}
function redirect(game,e,response,resultData){
  if(response.classAbility==='hot-potato')return require('./class-hot-potato').redirect(game,e,response,resultData);
  const perk=magician.isResponse(response);
  const rows=perk?magician.replacements(game,e,response.playerId,response.perkId):targets(game,e);
  const t=rows.find(t=>t.id===response.replacementId&&(!t.originalId||t.originalId===response.originalId));
  if(perk&&t){
    const choice=choices(game.state,e,{},response.playerId,rows);
    const valid=choice.originals.length?choice.originals.some(o=>o.id===response.originalId):
      response.originalId===(t.trainer?e.payload.targetPlayerId:e.payload.targetPokemonId);
    if(!valid)return 'The original selection changed. The effect continues.';
    resultData.redirectedPlayerId=t.owner;
  }
  if(t?.originalId&&require('./class-mass-liberation').isRoot(e)){
    resultData.rookieReplacement={originalId:t.originalId,replacementId:t.id,targetPlayerId:t.owner};
    // The original target array remains the signed declaration for verification.
    if(e.payload.targetPokemonIds.length===1){
      Object.assign(e.payload,{targetPokemonId:t.id,targetPokemonName:t.name,targetPlayerId:t.owner});
      e.targetPlayerId=t.owner;
    }
    return 'Rookie Interference redirected '+e.payload.tokenName+' to '+t.name+'.';
  }
  if(t?.originalId&&e.payload.classAbility==='encore-training'){
    resultData.rookieReplacement={originalId:t.originalId,replacementId:t.id};
    return 'Rookie Interference redirected Encore Training to '+t.name+'.';
  }
  if(t?.originalId&&require('./class-scientist-lab').isRoot(e)){
    resultData.rookieReplacement={originalId:t.originalId,replacementId:t.id};
    return 'Rookie Interference changed the Fusion host to '+t.name+'.';
  }
  if(t?.originalId&&['seasonal','catch-juggle','roster-juggle','fully-paralyzed'].includes(e.payload.classAbility)){
    resultData.rookieReplacement={originalId:t.originalId,replacementId:t.id,targetPlayerId:t.owner};
    return 'Rookie Interference redirected '+e.payload.tokenName+' to '+t.name+'.';
  }
  if(t?.originalId&&e.sourceType==='victory-road-hostile'){
    resultData.rookieReplacement={originalId:t.originalId,replacementId:t.id};
    if(t.trainer){
      e.payload.targetPlayerIds=e.payload.targetPlayerIds.map(id=>id===t.originalId?t.id:id);
      return 'Rookie Interference redirected '+e.payload.tokenName+' to '+t.name+'.';
    }
    if(['no-escape','forced-trade'].includes(e.payload.rewardCommitment.sliceId))resultData.rookieReplacement.targetPlayerId=t.owner;
    if(e.payload.targetPokemonId===t.originalId)Object.assign(e.payload,targetPatch(e.payload,t,false));
    e.payload.targetPokemonIds=e.payload.targetPokemonIds.map(id=>id===t.originalId?t.id:id);
    return 'Rookie Interference redirected '+e.payload.tokenName+' to '+t.name+'.';
  }
  if(t?.trainer && e.payload.dirtyTricks && trainerTokens.has(e.payload.tokenId) && e.payload.targetPlayerIds.includes(response.originalId)){
    e.payload.targetPlayerIds=e.payload.targetPlayerIds.map(id=>id===response.originalId?t.id:id);
    e.targetPlayerId=e.payload.targetPlayerId=e.payload.targetPlayerIds[0];
    e.payload.targetPlayerName=game.state.players.find(player=>player.id===e.targetPlayerId)?.name||'';
    resultData.rookieReplacement={originalId:response.originalId,replacementId:t.id,targetPlayerId:t.owner};
    return 'Rookie Interference redirected one '+e.payload.tokenName+' target to '+t.name+'.';
  }
  const paired=pairedRoster(e.payload)||(perk&&e.payload.tokenId==='haze-curse')||(require('./class-bitter-fragrance').isRoot(e)&&e.payload.dirtyTricks);
  if(t&&(paired||['foresight-curse','revenge','surging-strikes'].includes(e.payload.tokenId))&&e.payload.targetPokemonIds.includes(response.originalId)){
    resultData.rookieReplacement={originalId:response.originalId,replacementId:t.id};
    if(require('./class-dragons-presence').isRoot(e))resultData.rookieReplacement.targetPlayerId=t.owner;
    const replace=ids=>ids.map(id=>id===response.originalId?t.id:id);
    e.payload.targetPokemonIds=replace(e.payload.targetPokemonIds);
    if(e.payload.selectedRosterInstanceIds?.length)e.payload.selectedRosterInstanceIds=replace(e.payload.selectedRosterInstanceIds);
    if(e.payload.affectedRosterInstanceIds?.length)e.payload.affectedRosterInstanceIds=replace(e.payload.affectedRosterInstanceIds);
    e.payload.targetPokemonId=e.payload.targetPokemonIds[0];
    if(paired)syncRosterOwners(game.state,e);
    else if(perk&&e.payload.tokenId==='foresight-curse'){
      const first=game.state.pokemonRecords.find(m=>m.id===e.payload.targetPokemonId);
      e.targetPlayerId=e.payload.targetPlayerId=first.trainerId;
    }
    return 'Rookie Interference redirected one '+e.payload.tokenName+' target to '+t.name+'.';
  }
  if(!t||response.originalId!==(t.trainer?e.payload.targetPlayerId:e.payload.targetPokemonId))return 'The chosen target is no longer eligible. The original effect continues.';
  if(require('./class-dragons-presence').isRoot(e)||e.payload.classAbility==='vow-of-silence')resultData.rookieReplacement={originalId:response.originalId,replacementId:t.id,targetPlayerId:t.owner};
  if(e.sourceType==='perk-activation'||(t.trainer&&e.sourceType==='victory-road-hostile'))resultData.rookieReplacement={originalId:response.originalId,replacementId:t.id};
  Object.assign(e.payload,targetPatch(e.payload,t,t.trainer));e.targetPlayerId=t.owner;
  return 'Rookie Interference redirected '+(e.payload.tokenName||e.title)+' to '+t.name+'.';
}
function syncRosterOwners(state,event){
  const roster=event.payload.targetPokemonIds.map(id=>state.pokemonRecords.find(p=>p.id===id));
  event.targetPlayerId=roster[0].trainerId;
  if(event.payload.selectedSpeciesNames)event.payload.selectedSpeciesNames=roster.map(p=>p.name||p.currentSpecies);
  const name=roster[0].name||roster[0].currentSpecies;
  const speciesId=String(name).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  Object.assign(event.payload,{targetPlayerIds:roster.map(p=>p.trainerId),targetPlayerId:event.targetPlayerId,
    targetPlayerName:state.players.find(p=>p.id===event.targetPlayerId)?.name||'',
    selectedRosterInstanceId:roster[0].id,selectedSpeciesId:speciesId,speciesId,targetPokemonName:name,speciesName:name});
}
module.exports={targets,choices,targetPatch,pairedRoster,syncRosterOwners,offer,declare,isResponse,verified,redirect,rewardPokemonChoices,confirmedReplacement};
