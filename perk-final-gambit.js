'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const choices=require('./perk-battle-choices'),effects=require('./token-control-effects');
const presence=require('./class-presence-counter'),guardian=require('./guardian-angel');
const payday=require('./payday-costs'),roster=require('./team-rule-context');
const visibility=require('./gameplay-visibility'),short=require('./short-match');
const active=(g,key=choices.key(g.state))=>(g.undoFoundation?.decisions||[]).filter(d=>
  d.type==='undoFinalGambit'&&d.key===key&&d.status==='available');
function rows(g,battleId,key){
  return active(g,key).filter(d=>d.battleId===battleId&&d.result!=='prevented');
}
function reduce(g,battleId,id,ids){
  let lineup=[...ids];
  for(const d of rows(g,battleId)){
    const omitted=d.exclusions[id];
    if(d.result!=='applied'||!lineup.includes(omitted)||lineup.length<2)return null;
    lineup=lineup.filter(p=>p!==omitted);
  }
  return lineup;
}
function pool(g,id,battleId,viewer){
  const s=g.state,key=choices.key(s),team=s.battleTeams?.[key]?.[id];
  if(!team?.locked||!g.serverLockedTeams?.[key]?.includes(id))return [];
  const slots=team.lockedSlots,ids=slots.map(r=>r.pokemonRecordId).filter(Boolean);
  const reserve=team.rangerReserve?.preparedBattles?.[battleId];
  if(ids.length>require('./limit-testing').capacity(s,id,6)&&roster.reserveRegistration(s,id)&&!reserve)return [];
  const selected=short.source(s)?short.record(g)?.choices?.[battleId]?.[id]:reserve?.pokemonIds||ids.slice(0,roster.lineupSize(s,id));
  if(!selected)return [];
  const available=reduce(g,battleId,id,selected);
  if(!available||available.length<2)return [];
  const visible=new Set(visibility.publicSlots(g,key,id).map(r=>r.pokemonRecordId));
  return slots.flatMap((slot,index)=>{
    const pid=slot.pokemonRecordId;
    if(!available.includes(pid)||!s.pokemonRecords.some(p=>p.id===pid&&p.trainerId===id))return [];
    const label=id===viewer||visible.has(pid)?slot.selectedBattleSpecies||slot.committedSpeciesAtLock||slot.pokemonName:'';
    return [{index,label:'Slot '+(index+1)+(label?' · '+label:'')}];
  });
}
function task(g,id){
  const s=g.state;
  if(!require('./perk-runtime').has(s,id,'final-gambit')||active(g).some(d=>d.playerId===id))return;
  const b=require('./pre-battle-party-swap').nextBattle(g,id);
  if(!b)return;
  const target=b.player1Id===id?b.player2Id:b.player1Id;
  if(effects.opposingPlayerEffectReason(s,id,target)||require('./class-rookie-interference').reason(s,id,target))return;
  const own=pool(g,id,b.id,id),rival=pool(g,target,b.id,id);
  if(own.length<2||rival.length<2)return;
  const swaps=require('./pre-battle-party-swap').pendingReplacements(g);
  const available=(playerId,options)=>options.filter(option=>!swaps.some(swap=>swap.owner===playerId&&
    swap.out===s.battleTeams[choices.key(s)][playerId].lockedSlots[option.index].pokemonRecordId));
  const mine=available(id,own),theirs=available(target,rival);
  if(mine.length&&theirs.length)return {command:'final-gambit',playerId:id,targetPlayerId:target,battleId:b.id,own:mine,rival:theirs};
}
function project(g,controlled){
  const gymId=choices.key(g.state),tasks=controlled.map(id=>task(g,id)).filter(Boolean);
  const battles=rowsForView(g),started={};
  for(const r of g.battlePreparationReceipts||[])if(r.gymId===gymId&&r.gambitCount&&r.lineups)started[r.battleId]=r.lineups;
  return tasks.length||battles.length||Object.keys(started).length?{finalGambit:{gymId,tasks,battles,started}}:{};
}
function rowsForView(g,key){
  return [...new Set(active(g,key).filter(d=>d.result!=='prevented').map(d=>d.battleId))];
}
function finish(s,d,protectedByOwner,now){
  if(!protectedByOwner){
    const id=d.exclusions[d.targetPlayerId];
    const before=(s.lingeringStatuses||[]).filter(r=>r.targetPokemonId===id&&r.status==='active').map(r=>structuredClone(r));
    const auto=effects.interceptEffectWithSubstitute(s,{effectType:'final-gambit',sourcePlayerId:d.playerId,sourceEffectId:d.id,
      applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:[id]},{series:s.series,gym:s.gym,phase:'battle',now});
    protectedByOwner=auto.excludedRosterInstanceIds.includes(id);
    d.defenses=before.filter(r=>auto.consumedStatusIds.includes(r.id)).map(r=>({before:r,after:structuredClone(s.lingeringStatuses.find(a=>a.id===r.id))}));
  }
  d.result=protectedByOwner?'prevented':'applied';
  if(!protectedByOwner)d.insurance=require('./insurance-fraud').award(s,s,{id:d.id,actorPlayerId:d.playerId,phase:'battle'},[d.targetPlayerId],now);
  const log=s.log.find(r=>r.id===d.id);
  log.item+=protectedByOwner?' Protection canceled both exclusions.':' Both selected Pokémon sit out this matchup.';
}
function execute(game,userId,command,c,now){
  const view=task(game,c.playerId);
  if(!view||view.battleId!==c.battleId||c.gymId!==choices.key(game.state)||c.targetPlayerId!==view.targetPlayerId||
    !view.own.some(r=>r.index===c.ownSlot)||!view.rival.some(r=>r.index===c.rivalSlot))throw Error('Choose two available slots for your next unstarted matchup.');
  const next=structuredClone(game),id=randomUUID(),target=c.targetPlayerId;
  const payment=payday.commit(next,{payerId:c.playerId,affectedPlayerId:target,sourceEffectId:id,paymentId:'payday:'+id},now);
  const s=next.state,teams=s.battleTeams[c.gymId];
  const d={id,type:'undoFinalGambit',key:c.gymId,battleId:c.battleId,playerId:c.playerId,targetPlayerId:target,status:'available',
    exclusions:{[c.playerId]:teams[c.playerId].lockedSlots[c.ownSlot].pokemonRecordId,[target]:teams[target].lockedSlots[c.rivalSlot].pokemonRecordId},
    paydayId:payment?.id||'',result:'pending'};
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
  const name=pid=>s.players.find(p=>p.id===pid).name;
  (s.log||=[]).unshift({id,playerId:c.playerId,series:s.series,gym:s.gym,phase:'battle',type:'battle-perk-choice',category:'perks',action:'perk',
    timestamp:now,undoable:true,item:name(c.playerId)+' used Final Gambit against '+name(target)+'.',undoData:{actionType:d.type,playerId:c.playerId}});
  const angel=guardian.available(s,target)[0],offer=presence.offer(s,target);
  if(angel||offer){
    d.eventId='gambit:'+id;
    const event={id:d.eventId,sourceType:'final-gambit',actorPlayerId:c.playerId,status:'open',title:'Final Gambit',series:s.series,gym:s.gym,updatedAt:now,
      message:'Prevent the exclusion of your slot '+(c.rivalSlot+1)+' to keep both lineups intact.',
      payload:{tokenName:'Final Gambit',decisionId:id,serverRefereeOwned:true,responsesAllowed:false,
        ...(angel?{guardianPending:{playerId:target,pokemonIds:[target],trainerTargetId:target,count:1,optional:true}}:{presencePending:{...offer,pokemonId:''}})}};
    (s.interactionEvents||=[]).push(event);s.liveTable={...s.liveTable,currentPendingEventId:event.id};
  }else finish(s,d,false,now);
  (next.perkCommandReceipts||=[]).push({userId,requestId:command.requestId,selection:c,outcome:'chosen',createdAt:now});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next,outcome:'chosen'};
}
function reason(g,d){
  const b=g.state.battleSchedules?.[d.key]?.generatedBattles?.find(r=>r.id===d.battleId);
  if(d.key!==choices.key(g.state)||g.state.phaseState?.[d.key]?.currentPhase!=='battle'||b?.status!=='Not Started'||b.battleRecordId||g.battlePreparationReceipts?.some(r=>r.gymId===d.key&&r.battleId===d.battleId)||
    active(g).filter(r=>r.battleId===d.battleId).at(-1)?.id!==d.id)return 'Undo the later matchup or Final Gambit first.';
  if(d.defenses?.some(p=>!equal(g.state.lingeringStatuses.find(r=>r.id===p.after.id),p.after)))return 'Undo later protection changes first.';
  return '';
}
module.exports={rowsForView,rows,reduce,task,project,execute,finish,reason};
