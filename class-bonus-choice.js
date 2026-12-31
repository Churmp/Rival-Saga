'use strict';
const {randomUUID}=require('node:crypto');
const lucky=require('./perk-lucky-break');
const rolls=require('./class-bonus-roll');
const history=require('./acquisition-history');
const fighting=require('./class-fighting-draw');
const flock=require('./class-flock-bonus');
const type='acquisition-bonus';
const pending=s=>s.interactionEvents?.find(e=>e.sourceType===type&&e.status==='open');
const step=(g,id)=>g.undoFoundation?.decisions?.findLast(d=>d.id===id&&d.status==='available')
  ||g.modifierEffectLedger?.instances?.find(r=>r.bonusRoot?.id===id&&r.status==='resolved')?.bonusRoot
  ||g.victoryRoad?.grants?.find(r=>r.id===id&&r.bonusEventId&&!r.reversedAt)
  ||g.gymEventEngine?.procedures?.find(row=>row.contest?.bonusRoot?.id===id)?.contest.bonusRoot
  ||g.gymEventEngine?.procedures?.find(row=>row.rosterEvent?.bonusRoot?.id===id)?.rosterEvent.bonusRoot
  ||require('./event-acquisition-market').bonusStep(g,id);

// A source may commit both bonuses. Always finish the mandatory draw before
// sampling the optional one, regardless of the Class that occupies slot one.
function start(game,pokemon,{sourceKey,sourceId,now,useFlockBonus,flockOnly=false,flockSourceKey=sourceKey}){
  if(pending(game.state)||require('./trade-fighting-draw').pending(game.state))throw Error('Finish the pending Pokémon bonus first.');
  const currentSpecies=require('./pokemon-acquisition-record').rewardSpecies(pokemon,now);
  pokemon={...pokemon,currentSpecies};
  const queue=[],awards=[];
  const origin={sourceKey,sourceId,now};
  if(!lucky.availableForPlayer(game.state,pokemon.trainerId)){
    const fightingDraw=!flockOnly&&fighting.award(game,pokemon,origin);
    const flockBonus=useFlockBonus&&flock.award(game,pokemon,{...origin,sourceKey:flockSourceKey});
    return {fightingDraw,flockBonus};
  }
  if(!flockOnly)rolls.enqueue(game.state,queue,pokemon,sourceKey,sourceId);
  if(useFlockBonus)rolls.enqueueFlock(game,queue,pokemon,flockSourceKey,sourceId);
  if(!queue.length)return {};
  const offer=rolls.advance(game,queue,now,awards);
  return {offer,fightingDraw:awards.find(p=>!p.useKey),flockBonus:awards.find(p=>p.useKey)};
}
function view(game,controlled){
  const event=pending(game.state);
  if(!event||!controlled.includes(event.actorPlayerId))return;
  const offer=step(game,event.payload.stepId)?.bonusOffer;
  if(offer)return {playerId:event.actorPlayerId,stepId:event.payload.stepId,name:offer.original.name,
    ...(offer.reroll?{reroll:offer.reroll.name}:{})};
}
function replaceEvent(game,id,event){
  game.state.interactionEvents=(game.state.interactionEvents||[]).filter(e=>e.id!==id);
  game.activity=(game.activity||[]).filter(e=>e.id!==id);
  if(event){
    game.state.interactionEvents.unshift(event);
    game.activity.unshift(structuredClone(event));
  }
}
function attach(game,d,offer,now,previous){
  if(!offer&&!previous)return;
  const s=game.state,actorPlayerId=offer?.trigger.playerId||'';
  const id=previous?.id||type+':'+d.id;
  const event={id,sourceType:type,title:offer?rolls.label(offer.trigger):previous.title,actorPlayerId,status:offer?'open':'resolved',
    series:s.series,gym:s.gym,createdAt:previous?.createdAt||now,updatedAt:now,...(!offer?{resolvedAt:now}:{}),
    responses:[],transactions:[],promptPriority:{},promptResolutions:{},
    payload:{serverRefereeOwned:true,responsesAllowed:false,transactionsAllowed:false,stepId:d.id,...(d.openingEvent?{openingEvent:d.openingEvent}:{})}};
  require('./interaction-situation-lifecycle').syncActivity(event,{status:offer?'awaitingChoice':'resolved',actingPlayerId:actorPlayerId,
    requiredAction:offer?'Choose a bonus Pokémon.':''},{now});
  if(offer)d.bonusOffer=offer;
  d.bonusEventId=id;
  if(previous)d.previousBonusEvent=previous;
  replaceEvent(game,id,event);
}
function execute(game,userId,c,now){
  const fail=(error,status=409)=>({ok:false,error,status});
  const {playerId,stepId,choice,requestId}=c;
  if(!userId||!require('./room-authority').gameplayTrainerIds(game,userId).includes(playerId))return fail('Only the recipient may decide this bonus.',403);
  if(![stepId,requestId].every(k=>typeof k==='string'&&k.trim()&&k.length<=400)||
    !['pass','compare','original','reroll'].includes(choice)||
    Object.keys(c).some(k=>!['command','playerId','stepId','choice','requestId','expectedVersion','clientId'].includes(k)))return fail('Invalid bonus choice.',400);
  const fingerprint=JSON.stringify([type,playerId,stepId,choice]);
  const prior=game.rosterReceipts?.find(r=>r.id===requestId&&r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request already used.');
  const event=pending(game.state),parent=step(game,stepId);
  if(game.version!==c.expectedVersion||!parent?.bonusOffer||event?.payload.stepId!==stepId||event.actorPlayerId!==playerId||
     event.series!==game.state.series||Number(event.gym)!==Number(game.state.gym))return fail('Refresh the current Pokémon bonus.');
  try{
    const next=structuredClone(game),s=next.state,id=randomUUID(),awards=[];
    const {offer,roll}=rolls.resolve(next,step(next,stepId).bonusOffer,choice,playerId,id,now,awards);
    const rootId=parent.bonusRootId||stepId;
    const d={id,type:'undoAcquisitionBonus',status:'available',playerId,series:s.series,gym:s.gym,
      phaseState:structuredClone(s.phaseState),bonusRootId:rootId,awards,...(roll?{roll}:{})};
    next.undoFoundation||={requests:[],receipts:[],decisions:[]};
    next.undoFoundation.decisions.push(d);
    attach(next,d,offer,now,structuredClone(event));
    const summary=roll?'Lucky Break · Compared one '+event.title+' result.':
      awards.map(({pokemon})=>{
        const meta=pokemon.acquisitionMetadata;
        const title=rolls.label({adoption:meta.modifierId==='mystery-adoption',contest:meta.sourceType==='rival-contest',juggle:meta.ability==='keep-one-in-the-air',
          specimen:meta.ability==='specimen-procurement',flock:meta.ability==='flock-bonus'});
        return title+' · Obtained '+pokemon.name+'.';
      }).join(' ');
    (s.log||=[]).unshift({id,type:'acquisition-bonus',playerId,action:'class',category:'classes',acquisitionSourceId:rootId,
      item:summary,series:s.series,gym:s.gym,timestamp:now,undoable:true,undoData:{actionType:d.type}});
    if(awards.length){
      // Match the acquisition feeds these sources normally write on immediate awards.
      if(['undoVulture','undoRebrandDecision','undoMomentumAcquisition','undoTemporaryAction','undoRefereeResolution','rosterEvent'].includes(step(next,rootId)?.type)){
        d.hadPokemonLog=Array.isArray(s.pokemonLog);
        d.entries=awards.flatMap(({pokemon:p})=>(p.log||[]).map(e=>({...e,id:e.id||randomUUID(),
          pokemonId:p.id,pokemonName:p.name,trainerId:p.trainerId})));
        s.pokemonLog=[...(s.pokemonLog||[]),...d.entries];
      }
      history.record(game,next,'acquisition-bonus',d);
      for(const {pokemon} of awards){
        const row=d.acquisitionBatch.rows.find(r=>r.pokemonId===pokemon.id);
        const meta=pokemon.acquisitionMetadata;
        if(meta.ability)row.rewardKeys.push(history.rewardKey(s,pokemon.trainerId,meta.triggerPokemonId,meta.ability));
      }
    }
    (next.rosterReceipts||=[]).push({id:requestId,userId,fingerprint});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(e){return fail(e.message);}
}
// A first browser save fills defaults on a sparse phase record. Never
// discard an actual flow transition or a completed entry from the comparison.
function hydratedPhase(state,d){
  const key=d.series+':G'+Number(d.gym);
  const before=d.phaseState?.[key],phase=state.phaseState?.[key];
  if(!before||!phase||phase.currentPhase!==before.currentPhase||phase.flowState!==before.flowState)return false;
  const normalized={...phase};
  const equal=require('node:util').isDeepStrictEqual;
  const defaults={series:d.series,gym:Number(d.gym),flowStateUpdatedAt:'',momentumDecayApplied:false,
    activeGameCornerTokenSessionId:'',gameCornerTokenDraft:null,
    battlePhase:{revisionWindows:[],revisionOperations:[]}};
  for(const [k,v] of Object.entries(defaults))if(!Object.hasOwn(before,k)&&equal(phase[k],v))delete normalized[k];
  const first=phase.phaseHistory?.[0];
  if(!before.phaseHistory&&phase.phaseHistory?.length===1&&!first.completedAt&&first.phase===before.currentPhase&&
    first.series===d.series&&Number(first.gym)===Number(d.gym))delete normalized.phaseHistory;
  const comparable=require('./referee-resolution-undo').comparablePhaseState;
  return equal(comparable({...state.phaseState,[key]:normalized}),comparable(d.phaseState));
}
function undoReason(game,d){
  const event=game.state.interactionEvents?.find(e=>e.id===d.bonusEventId);
  if(event?.payload.stepId!==d.id)return 'Undo later Pokémon bonus decisions first.';
  if(d.entries?.some(entry=>!game.state.pokemonLog?.some(row=>require('node:util').isDeepStrictEqual(row,entry))))
    return 'Restore the bonus Pokémon history first.';
  return '';
}
function reverse(game,d){
  const message=undoReason(game,d);if(message)throw Error(message);
  if(d.type==='undoAcquisitionBonus'&&d.roll)game.state=lucky.restoreWheel(game.state,d.roll);
  for(const award of [...(d.type==='undoAcquisitionBonus'?d.awards:[])].reverse()){
    if(award.useKey){
      require('./modifier-acquisition-rewards').reverse(game.state,award.payments);
      flock.reverse(game,award);
    }else fighting.reverse(game,award);
  }
  if(d.entries){
    game.state.pokemonLog=(game.state.pokemonLog||[]).filter(row=>!d.entries.some(e=>e.id===row.id&&e.pokemonId===row.pokemonId));
    if(!game.state.pokemonLog.length&&!d.hadPokemonLog)delete game.state.pokemonLog;
  }
  replaceEvent(game,d.bonusEventId,d.previousBonusEvent&&structuredClone(d.previousBonusEvent));
}
function reason(game,d){
  try{
    if(d.roll)lucky.restoreWheel(game.state,d.roll);
    if(!d.awards.length)return '';
    if(d.awards.length===1){
      const [patch]=d.awards;
      return (patch.useKey&&flock.reason(game,patch))||fighting.reason(game,patch);
    }
    // Check both payments in reverse order against a disposable roster.
    const {players,pokemonRecords,moneyLedger}=game.state;
    const copy={...game,state:{...game.state,...structuredClone({players,pokemonRecords,moneyLedger})},
      flockBonusUses:{...game.flockBonusUses}};
    reverse(copy,d);
    return '';
  }catch(e){return e.message;}
}
module.exports={hydratedPhase,type,pending,start,view,attach,execute,undoReason,reason,reverse};
