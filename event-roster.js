'use strict';
const history=require('./completed-battle-targets');
const chairs=require('./victory-road-chairs');
const cold=require('./class-cold-storage');
const reversible=require('./victory-road-all-in-consequences');
const equal=require('node:util').isDeepStrictEqual;
const supported=id=>['final-cut','roster-roulette'].includes(id);
function eligibility(game){
  return game.latestCompletedBattleTargets?.pokemonIds?.length ? {} : Object.fromEntries(['final-cut','roster-roulette'].map(id=>[id,{status:'ineligible',reason:'no_completed_battle_party'}]));
}
function shuffle(items,random){
  const result=[...items];
  for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}
  return result;
}
function start(game,row,random){
  if(!game.latestCompletedBattleTargets)throw Error('A completed Battle Party is required.');
  const state=game.state,cut=row.eventId==='final-cut';
  const historical=new Set(history.eligibleRecords(state,game.latestCompletedBattleTargets).map(p=>p.id));
  const legal=chairs.candidates(state).filter(p=>historical.has(p.pokemonId));
  const selected=state.players.flatMap(player=>{
    const owned=legal.filter(p=>p.trainerId===player.id);
    return cut?shuffle(owned,random).slice(0,2):owned;
  }).map(p=>({pokemonId:p.pokemonId,ownerId:p.trainerId,name:p.name}));
  return {source:history.sourceId(game.latestCompletedBattleTargets),selected,order:cut?require('./event-acquisition-market').order(state,false,random):[],
    shuffled:cut?[]:shuffle(selected.map(p=>p.pokemonId),random),choices:[],insurance:{},guardian:{}};
}
function prepare(game,row,s,now){
  const legal=chairs.candidates(game.state);
  if(s.selected.some(c=>!legal.some(p=>p.pokemonId===c.pokemonId&&p.trainerId===c.ownerId)))throw Error('Restore the saved Party participants before continuing.');
  const plan=require('./victory-road-roster-roulette').prepare(game,{id:row.id,playerId:row.id},s.selected,now,{
    insuranceChoices:s.insurance,guardianChoices:s.guardian,presenceChoices:s.presence||{},draw:()=>0});
  if(plan.pending){s.pending={...plan.pending,kind:plan.kind};return;}
  delete s.pending;
  s.plan={participants:plan.participants,excluded:plan.excluded,presenceChanges:plan.presenceChanges,protectionChanges:plan.protectionChanges};
}
function settle(game,row,s,now){
  const cut=row.eventId==='final-cut',plan=s.plan,participants=plan.participants;
  const contributing=new Set(participants.map(p=>p.pokemonId));
  const shuffled=s.shuffled.filter(id=>contributing.has(id));
  const allocation=cut?s.choices:participants.map((p,i)=>({playerId:p.ownerId,pokemonId:shuffled[i]}));
  const before=game.state,label=cut?'Final Cut':'Roster Roulette';
  const {state}=chairs.commitAllocation(game,{id:row.id},participants,now,{label,chairsPlan:{...plan,allocation}});
  const threatened=cut?participants.filter(p=>!allocation.some(a=>a.pokemonId===p.pokemonId)):[];
  const backup=require('./perk-backup-save');
  const selection=backup.plan(state,threatened.map(p=>p.pokemonId),s.backupChoices);
  if(selection.pending){s.pending={...selection.pending,kind:'backupSave'};return;}
  const released=threatened.filter(p=>!selection.saved.includes(p.pokemonId));
  for(const id of selection.saved)backup.archive(state,state.pokemonRecords.find(p=>p.id===id),row.id,now);
  for(const {pokemonId,ownerId} of released){
    const pokemon=state.pokemonRecords.find(p=>p.id===pokemonId);
    require('./temporary-action-transfers').clearDraftReferences(state,pokemon);
    require('./token-control-effects').releaseExactRosterInstance(state,pokemonId,{sourceEffectId:row.id,reason:label,releasedAt:now});
    const entry={id:require('node:crypto').randomUUID(),action:label,pokemonId,pokemonName:pokemon.name,trainerId:ownerId,sourceEffectId:row.id,series:state.series,gym:state.gym,timestamp:now};
    (pokemon.log||=[]).push(entry);state.pokemonLog.push(entry);
    state.effectOperations.push({id:require('node:crypto').randomUUID(),sourceEffectId:row.id,operationType:'releasePokemon',targetObjectId:pokemonId,targetPlayerId:ownerId});
    require('./team-rule-context').syncOwnershipLists(state,ownerId);
  }
  s.result={allocation,released:released.map(p=>p.pokemonId)};
  if(selection.saved.length)s.result.saved=selection.saved;
  if(cut){
    for(const pick of allocation){
      const owner=participants.find(p=>p.pokemonId===pick.pokemonId)?.ownerId;
      if(owner!==pick.playerId && state.pokemonRecords.find(p=>p.id===pick.pokemonId)?.trainerId===pick.playerId){
        require('./insurance-fraud').award(before,state,{id:row.id,actorPlayerId:pick.playerId,phase:'start'},[owner],now);
      }
    }
  }
  // Only completed acquisitions count. Retained owners and unclaimed releases do not.
  const staged={...game,state},fightingDraws=[],queue=[],rolls=require('./class-bonus-roll');
  for(const pick of allocation){
    const previous=before.pokemonRecords.find(p=>p.id===pick.pokemonId),pokemon=state.pokemonRecords.find(p=>p.id===pick.pokemonId);
    if(!previous||!pokemon||previous.trainerId===pokemon.trainerId)continue;
    const sourceKey=JSON.stringify(['roster-event',row.id,pokemon.id]),sourceId=row.id+':'+pokemon.id;
    if(rolls.enqueue(state,queue,pokemon,sourceKey,sourceId))continue;
    const bonus=require('./class-fighting-draw').award(staged,pokemon,{sourceKey,sourceId,now});
    if(bonus)fightingDraws.push(bonus);
  }
  const choice=queue.length&&rolls.start(staged,queue,now,fightingDraws);
  for(const bonus of fightingDraws){
    state.pokemonLog.push(...bonus.pokemon.log.map(entry=>({...entry,id:entry.id||require('node:crypto').randomUUID(),
      pokemonId:bonus.pokemon.id,pokemonName:bonus.pokemon.name,trainerId:bonus.pokemon.trainerId})));
  }
  if(fightingDraws.length)s.fightingDraws=fightingDraws;
  if(fightingDraws.length||choice)game.fightingDrawReplay=staged.fightingDrawReplay;
  s.inverse=reversible.diff(before,state);game.state=state;
  s.id=row.id;
  require('./acquisition-history').record({state:before},game,row.eventId,s);
  if(cut){
    const offer=require('./perk-vulture').open(game,row,s.result.released,now);
    if(offer)s.vultureOffer=offer;
    const source={id:row.id,...cold.attachReleased(game,before,row.id,s.result.released,now)};
    if(source.coldStorageAwards?.length)s.coldStorageSource=source;
  }
  if(choice){
    s.bonusRoot={id:require('node:crypto').randomUUID(),type:'rosterEvent',openingEvent:row.eventId};
    require('./class-bonus-choice').attach(game,s.bonusRoot,choice,now);
  }
}
function withoutReleaseChoices(game,s){
  let next=s?.vultureOffer?require('./perk-vulture').withoutOffer(game,s.vultureOffer):game;
  if(s?.bonusRoot){
    next={...next,state:{...next.state}};
    require('./class-bonus-choice').reverse(next,s.bonusRoot);
  }
  if(s?.coldStorageSource){
    const blocked=cold.sourceReason(next,s.coldStorageSource);
    if(blocked)throw Error(blocked);
    next={...next,state:{...next.state}};
    cold.reverseSource(next,s.coldStorageSource);
  }
  return next;
}
function act(game,row,body,now,random){
  let s=structuredClone(row.rosterEvent);
  const cut=row.eventId==='final-cut';
  if(!s)s=start(game,row,random);
  if(body.command==='roster-restart'||body.command==='cut-undo'){
    delete s.backupChoices;
    if(s.pending?.kind==='backupSave')delete s.pending;
    if(s.inverse){
      if(s.acquisitionBatch){game.state=require('./acquisition-history').peel(game,s);delete s.acquisitionBatch;}
      for(const bonus of s.fightingDraws||[]){const reason=require('./class-fighting-draw').reason(game,bonus,{payments:false});if(reason)throw Error(reason);}
      if(reversible.reason(game.state,s.inverse))throw Error('Reverse later roster changes before correcting this Event.');
      Object.assign(game,withoutReleaseChoices(game,s));delete s.vultureOffer;delete s.coldStorageSource;delete s.bonusRoot;
      game.state=reversible.reverse(game.state,s.inverse);delete s.inverse;delete s.result;delete s.fightingDraws;
    }
    if(body.command==='cut-undo'){
      if(!cut||!s.choices.length)throw Error('No Final Cut pick to reopen.');
      s.choices.pop();
    }else{
      s.choices=[];s.insurance={};s.guardian={};s.presence={};delete s.pending;delete s.plan;
    }
  }else{
    if(s.result)throw Error('This Event is complete.');
    if(body.command==='roster-protect'){
      const p=s.pending,ids=body.protectedIds;
      if(!p||p.playerId!==body.playerId||!Array.isArray(ids)||(p.kind==='presence'||p.optional?ids.length>p.count:ids.length!==p.count)||new Set(ids).size!==ids.length||ids.some(id=>!p.pokemonIds.includes(id)))throw Error('Choose the required protected Pokémon.');
      if(p.kind==='presence'){
        if(!require('./class-presence-counter').pendingSource(game.state,p))throw Error('The Presence source changed. Refresh the choice.');
        const {kind,...target}=p;(s.presence||={})[p.playerId]={target,protect:ids.length>0,pokemonIds:ids};
      }else if(p.kind==='backupSave'){
        (s.backupChoices||={})[p.playerId]=ids[0];delete s.pending;
      }else s[p.kind][p.playerId]=ids;
    }else if(body.command==='cut-pick'){
      if(!cut||!s.plan||s.order[s.choices.length]!==body.playerId||!s.plan.participants.some(p=>p.pokemonId===body.targetId)||s.choices.some(c=>c.pokemonId===body.targetId))throw Error('Choose an available endangered Pokémon on your turn.');
      s.choices.push({playerId:body.playerId,pokemonId:body.targetId});
    }else if(body.command!=='advance'||s.pending||s.plan)throw Error('Finish the current roster decision.');
    if(!s.plan)prepare(game,row,s,now);
    if(s.plan&&(!cut||s.choices.length===Math.min(s.plan.participants.length,s.order.length)))settle(game,row,s,now);
  }
  const updated={...row,rosterEvent:s,status:s.result?'completed':'choosing'};
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(r=>r.id===row.id?updated:r)};
  return (cut?'Final Cut':'Roster Roulette')+(s.result?' resolved.'+(s.fightingDraws?.length?' Fighting Draw: '+s.fightingDraws.map(b=>b.pokemon.name).join(', ')+'.':''):body.command==='cut-pick'?' pick locked.':body.command==='roster-restart'?' restarted.':' awaits its next decision.');
}
function correctable(game,eventId){
  const rows=(game.gymEventEngine?.procedures||[]).filter(r=>r.series===game.state.series&&r.gym===game.state.gym&&r.timing==='gym-opening');
  return rows.findLast((r,i)=>r.rosterEvent&&(!eventId||r.eventId===eventId)&&rows.slice(i+1).every(p=>['scheduled','cancelled-by-undo'].includes(p.status)));
}
function view(row){
  const s=row?.rosterEvent;
  return s?{eventId:row.eventId,pending:s.pending,ready:!s.plan&&!s.pending,turn:s.order[s.choices.length],choices:s.choices,
    participants:s.plan?.participants||[],result:s.result}:null;
}
function snapshotConflict(game,next){
  if(game.openingFlowLedger?.stage!=='setup')return '';
  const row=correctable(game);
  if(!row)return '';
  const ids=new Set(row.rosterEvent.selected.map(c=>c.pokemonId));
  const records=s=>(s.pokemonRecords||[]).filter(p=>ids.has(p.id));
  if(!equal(records(game.state),records(next)))return 'Correct these Party records through the Gym Event.';
  return '';
}
module.exports={supported,eligibility,act,correctable,view,snapshotConflict,withoutReleaseChoices};
