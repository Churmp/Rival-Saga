'use strict';
const luckyTeam=require('./perk-lucky-team');
const {randomInt} = require('node:crypto');
const authority = require('./room-authority');
const timing = require('./provisional-declaration-runtime');
const roster = require('./team-rule-context');
const training = require('./frontier-training-commands');
const {key: nameKey,embargoed} = require('./encounter-customization-rules');
const buildData = require('./pokemon-build-data');
const {teambuilderDataKey} = require('./pokemon-identity');
const rules = require('./server-team-rules');

const definitions = {'ability-draft':{kind:'ability',label:'Ability Draft'},'move-draft':{kind:'move',label:'Move Draft'}};
const supported = id => Object.hasOwn(definitions,id);
const gymKey = state => `${state.series}:G${Number(state.gym)}`;
const validId = value => typeof value === 'string' && value.trim() && value.length <= 200;
const fail = (reason,status=409) => ({ok:false,reason,status});
const canonicalOption = (kind,name) => buildData[kind==='ability'?'abilities':'moves'][teambuilderDataKey(name)]?.name || '';

function available(game,playerId) {
  const state=game.state;
  const gym = gymKey(state), step = state.phaseState?.[gym]?.battlePhase?.substep;
  const format=game.formatTeamLedger?.[gym];
  const finalOpenRosterChoice=step==='teamPreview' && ['selection','counter-team'].includes(format?.stage) &&
    format.participants.some(row=>row.playerId===playerId&&row.kind==='open-roster'&&!!row.counter===(format.stage==='counter-team')) && !format.choices[playerId];
  return timing.phaseFor(state) === 'battle' && ([undefined,'teamPreparation','teamLock','teamSubmissionLock'].includes(step)||finalOpenRosterChoice) &&
    !state.battleTeams?.[gym]?.[playerId]?.locked;
}

// A Class can force the owner's pending draw without accessing its offers.
function pendingReroll(game,ref) {
  if (!supported(ref.modifierId) || !available(game,ref.playerId) || embargoed(game.state,definitions[ref.modifierId].kind))
    throw Error('This Gym draft is unavailable for a reroll.');
  const value=require('./post-roll-battle-draft').read(game,ref);
  const window=game.postRollWindows?.find(w=>w.source.kind==='battle-draft' && w.source.sourceId===ref.sourceId && w.ownerPlayerId===ref.playerId);
  if (window && (window.status!=='decision'||window.revision!==value.revision)) throw Error('This draft already has a pending or completed decision.');
  return value;
}
function pendingRerollChoices(game) {
  const choices=[];
  for(const modifierId of Object.keys(definitions)){
    const source=roster.gymPartyModifier(game.state,modifierId);
    if (!source || !game.battleDraftLedger?.[source.id]) continue;
    for (const player of game.state.players) {
      if (!game.battleDraftLedger[source.id].offers?.[player.id]?.length) continue;
      try {
        const value=pendingReroll(game,{kind:'battle-draft',sourceId:source.id,modifierId,playerId:player.id});
        choices.push({draftSourceId:source.id,draftModifierId:modifierId,draftPlayerId:player.id,
          revision:value.revision,trainer:player.name||'Trainer'});
      } catch { /* Closed and suppressed drafts have no decision to publish. */ }
    }
  }
  return choices;
}

function candidates(state,playerId,kind) {
  const options=rules.ruleOptions(state);
  return roster.activeRoster(state,playerId).filter(pokemon=>!pokemon.rental&&!pokemon.reserved&&!pokemon.silphCoStatus?.status&&
    !pokemon.unrecoverable&&rules.pokemonAvailableForLock(state,pokemon,options)).map(pokemon=>{
    const entries=training.options(state,pokemon,{id:'silph-rd',reward:'silph'});
    const pool=(kind==='ability'?entries.abilities:entries.moves).map(row=>canonicalOption(kind,row.name)).filter(Boolean);
    return {pokemonId:pokemon.id,name:pokemon.currentSpecies||pokemon.name,pool};
  });
}

function execute(game,userId,body,now,draw=randomInt) {
  if(!userId)return fail('Sign in to use your draft.',401);
  const {playerId,modifierId,command,requestId,pokemonId,optionId}=body;
  if(!authority.controlledTrainerIds(game,userId).includes(playerId))return fail('This Trainer is not assigned to your account.',403);
  if(!supported(modifierId)||!['draw','choose','undo-choice','reroll',...luckyTeam.commands].includes(command)||!validId(requestId)||
    command==='choose'&&((pokemonId!=null&&pokemonId!==''&&!validId(pokemonId))||!validId(optionId)))return fail('Invalid draft choice.',400);
  const state=game.state,gym=gymKey(state),modifier=roster.gymPartyModifier(state,modifierId);
  const {kind}=definitions[modifierId];
  if(!modifier?.id||body.gymKey!==gym)return fail('This Gym draft is unavailable.');
  const ledger=game.battleDraftLedger||{},record=ledger[modifier.id]||{offers:{},receipts:[]};
  const batch=body.batchIndex===undefined?0:body.batchIndex;
  const extras=record.additionalBatches?.[playerId]||[];
  if(!Number.isInteger(batch)||batch<0||batch>extras.length||batch&&['draw','reroll'].includes(command))return fail('Choose an available draft batch.',400);
  const fingerprint=JSON.stringify([playerId,command,pokemonId||'',optionId||'',body.tokenId||'',...(batch?[batch]:[])]);
  const prior=record.receipts.find(row=>row.userId===userId&&row.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
  if(embargoed(state,kind))return fail('The matching Embargo suppresses this draft.');
  if(body.expectedVersion!==game.version||!available(game,playerId))return fail('Use this draft during Team Building before locking your team.');
  const ref={kind:'battle-draft',sourceId:modifier.id,modifierId,playerId};
  if(luckyTeam.commands.includes(command)){
    if(Object.keys(body).some(k=>!['playerId','modifierId','gymKey','command','expectedVersion','clientId','requestId','batchIndex'].includes(k)))return fail('Select only the pending batch.',400);
    if((state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))return fail('Finish pending responses first.');
    try{
      const next=luckyTeam.decide(game,ref,batch,command,now,draw),saved=next.battleDraftLedger[modifier.id];
      next.battleDraftLedger={...next.battleDraftLedger,[modifier.id]:{...saved,receipts:[...saved.receipts,{userId,requestId,fingerprint}]}};
      return {ok:true,game:next};
    }catch(error){return fail(error.message);}
  }
  if(luckyTeam.pending(game,ref))return fail('Finish Lucky Break before changing your draft.');
  if(command==='reroll'){
    const token=body.tokenId===require('./perk-runtime').rerollKey?{id:body.tokenId,tokenDefinitionId:'reroll-token'}:
      state.players.find(p=>p.id===playerId)?.inventory?.find(t=>t.id===body.tokenId);
    if(!token||require('./token-effect-contract').inventoryDefinitionFor(token)?.id!=='reroll-token')return fail('Choose an owned Reroll Token.');
    try{
      const next=require('./referee-route-reroll').declare(game,{playerId,battleDraft:ref},token,now);
      const saved=next.battleDraftLedger[modifier.id];
      next.battleDraftLedger={...next.battleDraftLedger,[modifier.id]:{...saved,receipts:[...saved.receipts,{userId,requestId,fingerprint}]}};
      require('./class-copy-customization').closeWindow(next,playerId,next.state.log[0].id);
      return {ok:true,game:next};
    }catch(error){return fail(error.message);}
  }
  if((state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))return fail('Finish pending responses before changing your draft.');
  const assignments=state.gymBattleDraftAssignments||[],assignment=assignments.find(row=>row.sourceId===modifier.id&&row.playerId===playerId&&(row.batchIndex||0)===batch);
  const offer=batch?extras[batch-1]:record.offers[playerId];
  let offers=record.offers,nextAssignments=assignments,pools=record.pools||{},sealed=record.sealed||{};
  if(command==='draw'){
    if(offer)return fail('Your five options have already been drawn.');
    const pool=[...new Map(candidates(state,playerId,kind).flatMap(row=>row.pool).map(name=>[nameKey(name),name])).values()];
    if(!pool.length)return fail('There are no eligible draft options for your current roster.');
    pools={...pools,[playerId]:[...pool]};
    offers={...offers,[playerId]:require('./post-roll-battle-draft').drawBatch(pool,draw)};
  }else{
    if(command==='undo-choice'&&!assignment)return fail('There is no draft assignment to clear.');
    const option=command==='choose'?canonicalOption(kind,optionId):'';
    if(command==='choose'&&(!option||!offer?.some(name=>canonicalOption(kind,name)===option)||pokemonId&&!candidates(state,playerId,kind)
      .some(row=>row.pokemonId===pokemonId&&row.pool.includes(option))))return fail('Choose one saved option and an eligible Pokémon from your roster.');
    nextAssignments=assignments.filter(row=>row!==assignment);
    if(command==='choose'){
      nextAssignments.push({sourceId:modifier.id,modifierId,playerId,pokemonId:pokemonId||'',option,...(extras.length?{batchIndex:batch,batchCount:extras.length+1}:{})});
      sealed={...sealed,[playerId]:true};
    }
  }
  const stamp=command==='draw'&&require('./perk-lucky-break').offerEligibility(state,playerId).luckyEligible;
  const updated={...record,offers,pools,sealed,...(stamp?{luckyEligible:{...record.luckyEligible,[playerId]:stamp}}:{}),receipts:[...record.receipts,{userId,requestId,fingerprint}]};
  const action={draw:'drew offers',choose:'saved a choice','undo-choice':'reopened a choice'}[command];
  const entry={id:`battle-draft:${modifier.id}:${playerId}:${requestId}`,type:'gym-modifier',action:'battle',category:'battle',
    modifierId,playerId,actorUserId:userId,series:state.series,gym:state.gym,phase:'battle',timestamp:now,item:definitions[modifierId].label+(extras.length?' · Batch '+(batch+1):'')+' · '+action};
  let next={...game,state:{...state,gymBattleDraftAssignments:nextAssignments,log:[entry,...(state.log||[])]},battleDraftLedger:{...ledger,[modifier.id]:updated}};
  if(command==='choose'){
    const window=next.postRollWindows?.find(w=>w.source?.kind==='battle-draft'&&w.source.sourceId===modifier.id&&w.ownerPlayerId===playerId);
    if(window){try{next=require('./post-roll-window').accept(next,window.id,playerId).game;}catch(error){return fail(error.message);}}
  }
  const copy=require('./class-copy-customization');
  if(command==='draw')copy.closeWindow(next,playerId,entry.id);
  else copy.modifierDecision(next,body,modifier.id);
  return {ok:true,game:next};
}

function carry(game,source){
  const previous=game.battleDraftLedger?.[source.carryoverOrigin];
  if(!previous)return;
  const players=new Set(game.state.players.map(player=>player.id));
  const keep=rows=>Object.fromEntries(Object.entries(rows||{}).filter(([id])=>players.has(id)).map(([id,value])=>[id,structuredClone(value)]));
  game.battleDraftLedger={...game.battleDraftLedger,[source.id]:{
    offers:keep(previous.offers),...(previous.additionalBatches?{additionalBatches:keep(previous.additionalBatches)}:{}),pools:keep(previous.pools),sealed:{},receipts:[]
  }};
}

function project(game,userId) {
  const state=game.state;
  if(!state)return {offers:[],assignments:[]};
  const controlled=new Set(authority.controlledTrainerIds(game,userId));
  const active=Object.keys(definitions).filter(id=>!embargoed(state,definitions[id].kind)).map(id=>roster.gymPartyModifier(state,id)).filter(Boolean);
  const assignments=(state.gymBattleDraftAssignments||[]).filter(row=>controlled.has(row.playerId)&&active.some(source=>source.id===row.sourceId));
  if(timing.phaseFor(state)!=='battle')return {offers:[],assignments};
  const offers=active.flatMap(source=>[...controlled].filter(playerId=>available(game,playerId)).flatMap(playerId=>{
    const record=game.battleDraftLedger?.[source.id];
    const batches=[record?.offers[playerId]||[],...(record?.additionalBatches?.[playerId]||[])];
    const {kind,label}=definitions[source.modifierId];
    const eligible=record?.offers[playerId]?.length?candidates(state,playerId,kind):[];
    return batches.map((batch,batchIndex)=>{
      const choices=batch.map(name=>canonicalOption(kind,name)).filter(Boolean);
      const targets=choices.length?eligible.map(({pokemonId,name,pool})=>({pokemonId,name,options:choices.filter(option=>pool.includes(option))})).filter(row=>row.options.length):[];
      const lucky=choices.length&&record.pools?.[playerId]?.length&&!(state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking)
        ?luckyTeam.view(game,{kind:'battle-draft',sourceId:source.id,modifierId:source.modifierId,playerId},record,batchIndex):null;
      const canReroll=Boolean(!lucky?.challenger&&!lucky?.waiting&&!batchIndex&&choices.length&&record?.pools?.[playerId]?.length&&!record.sealed?.[playerId]&&
        !(state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking)&&!require('./token-control-effects').tokenActivationBlocked(state,playerId));
      const rerollTokens=canReroll?require('./referee-route-reroll').sources(state,playerId):[];
      return {playerId,modifierId:source.modifierId,...(batches.length>1?{batchIndex}:{}),
        label:batches.length>1?label+' · Batch '+(batchIndex+1)+' of '+batches.length:label,
        ...(lucky?{lucky}:{}),choices,targets,canReroll,rerollTokens,assignment:assignments.find(row=>row.playerId===playerId&&row.sourceId===source.id&&(row.batchIndex||0)===batchIndex)};
    });
  }));
  return {offers,assignments};
}

function lockError(state,playerId){
  for(const [id,{kind,label}] of Object.entries(definitions)){
    const source=roster.gymPartyModifier(state,id);
    const picks=(state.gymBattleDraftAssignments||[]).filter(row=>row.sourceId===source?.id&&row.playerId===playerId&&row.option);
    if(source&&!embargoed(state,kind)&&picks.length<(picks[0]?.batchCount||1)
      &&candidates(state,playerId,kind).some(row=>row.pool.length))return 'Save your '+label+' choice before locking your Party.';
  }
  return '';
}
function restore(game,state){
  if(Object.hasOwn(state,'gymBattleDraftAssignments')||Object.hasOwn(state,'battleDraftLedger'))return fail('Use the Gym draft command to change assignments.');
  if(game.state?.gymBattleDraftAssignments)state.gymBattleDraftAssignments=game.state.gymBattleDraftAssignments;
  return {ok:true};
}

module.exports={supported,pendingReroll,pendingRerollChoices,execute,project,restore,lockError,carry};
