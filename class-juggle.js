'use strict';
const {randomUUID,randomInt}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const classes=require('./class-ability-source');
const declarations=require('./perk-referee-declaration');
const payday=require('./payday-costs');
const timing=require('./provisional-declaration-runtime');
const prop=require('./class-prop-juggle');
const titles={'prop-juggle':'Prop Juggle','catch-juggle':'Catch Juggle','roster-juggle':'Roster Juggle'};
const isRoot=e=>e?.sourceType==='class-activation' && Object.hasOwn(titles,e.payload?.classAbility);
const sameGym=(s,d)=>s.series===d.series && Number(s.gym)===Number(d.gym);

function candidates(game,s,id,ability,acquisitionGym=s){
  if(require('./token-control-effects').ceasefireReason(s,'forced-trade'))return [];
  const key=s.series+':G'+Number(s.gym);
  const acquired=ability==='catch-juggle'?(s.rosterAcquisitions||[]).filter(r=>sameGym(acquisitionGym,r)&&r.phase==='action'):null;
  const leased=new Set(s.pokemonRecords.filter(p=>p.classLease).map(p=>p.id));
  return require('./temporary-action-options').swapOptions(s,id,false).filter(p=>
    !leased.has(p.id) && !require('./class-rookie-interference').reason(s,id,p.ownerId) &&
    (!acquired||acquired.some(r=>r.playerId===p.ownerId&&r.pokemonId===p.id)) &&
    (timing.phaseFor(s)==='shop'||(!s.battleTeams?.[key]?.[p.ownerId]?.locked&&!game.serverLockedTeams?.[key]?.includes(p.ownerId))));
}
function used(game,playerId,ability){
  if(ability==='prop-juggle')return prop.used(game,playerId);
  return !!game.undoFoundation?.decisions?.some(d=>d.type==='undoJuggle'&&d.status==='available'&&sameGym(game.state,d)&&
    d.ability===ability&&[d.playerId,d.takeover?.playerId].includes(playerId));
}
function options(game,playerId,copyAbility,committed=false){
  const s=game.state,player=s.players.find(p=>p.id===playerId);
  if(copyAbility==='prop-juggle'||(!copyAbility&&prop.windowOpen(s)))return prop.options(game,playerId,!!copyAbility,committed);
  const abilities=Object.keys(titles).filter(a=>a!=='prop-juggle').filter(a=>copyAbility?a===copyAbility:classes.forAbility(s,playerId,'juggler.'+a));
  if(!player||!abilities.length)return [];
  try{declarations.requireOrdinaryWindow(game,playerId);}catch{return [];}
  const fee=committed?0:payday.quote(s,{payerId:playerId}).reduce((sum,p)=>sum+p.amount,0);
  return abilities.flatMap(ability=>{
    if(ability==='catch-juggle'&&timing.phaseFor(s)!=='action')return [];
    if(used(game,playerId,ability))return [];
    const cost=!committed&&ability==='roster-juggle'?2000:0;
    if(!Number.isFinite(player.balance)||player.balance<cost+fee)return [];
    const roster=candidates(game,s,playerId,ability);
    return new Set(roster.map(p=>p.ownerId)).size<2?[]:[{playerId,ability,title:titles[ability],roster,cost,fee}];
  });
}
function pair(choice,pokemonIds){
  if(!Array.isArray(pokemonIds)||pokemonIds.length!==2)return;
  const picks=pokemonIds.map(id=>choice.roster.find(p=>p.id===id));
  if(picks.some(p=>!p)||picks[0].ownerId===picks[1].ownerId)return;
  const targets=picks.map(p=>({trainerId:p.ownerId,pokemonId:p.id}));
  const targetText=picks.map(p=>p.ownerName+'’s '+p.name).join(' and ');
  return {targets,payload:{classAbility:choice.ability,targetPokemonIds:[...pokemonIds],targetPlayerIds:picks.map(p=>p.ownerId),targetText},
    message:'Respond before exchanging '+targetText+'.'};
}
function execute(game,userId,c,now=new Date().toISOString(),copySource){
  const {playerId,ability,requestId}=c;
  const blind=ability==='prop-juggle',pokemonIds=blind?c.slotIds:c.pokemonIds;
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Choose your own Trainer.',403);
  if(!Array.isArray(pokemonIds)||pokemonIds.length!==2||![requestId,...pokemonIds,ability].every(v=>typeof v==='string'&&v.trim()&&v.length<=160))return fail('Choose two Pokémon.',400);
  const fingerprint=JSON.stringify(['juggle',playerId,ability,pokemonIds,game.state.series,game.state.gym]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request identity changed.');
  if(c.expectedVersion!==game.version)return fail('Refresh the rosters before confirming.');
  const choice=options(game,playerId,copySource?ability:null).find(o=>o.ability===ability);
  if(!choice)return fail('That Juggle is unavailable.');
  const selection=blind?prop.pair(game.state,choice,pokemonIds):pair(choice,pokemonIds);
  if(!selection)return fail('Choose Pokémon from two different rivals.');
  const next=structuredClone(game),s=next.state,player=s.players.find(p=>p.id===playerId);
  const activityId=ability+':'+randomUUID(),title=choice.title;
  const {targets,payload,message}=selection;
  try{
    const payment=payday.commit(next,{affectedPlayerIds:targets.map(t=>t.trainerId),payerId:playerId,paymentId:activityId,sourceEffectId:activityId},now);
    let ledger=null;
    if(choice.cost){
      if(player.balance<choice.cost)return fail('Insufficient funds for '+title+'.');
      ledger={id:activityId,playerId,amount:-choice.cost,direction:'spend',sourceType:'juggle',sourceLabel:title,
        balanceBefore:player.balance,balanceAfter:player.balance-choice.cost,series:s.series,gym:s.gym,phase:timing.phaseFor(s),timestamp:now};
      player.balance=ledger.balanceAfter;
      (s.moneyLedger||=[]).unshift(ledger);
    }
    const sage=blind?require('./class-sage').commit(s,playerId,activityId,{owners:payload.targetPlayerIds,negative:true},c.sanctuaryIds,now):{};
    if(sage.error)return {...fail(sage.error),sanctuaryQuote:sage.sanctuaryQuote};
    (blind?declarations.publishInSourceWindow:declarations.publish)(next,{activityId,playerId},null,{title,tokenName:title,tokenId:ability,sourceType:'class-activation',
      payload,message,logType:ability,undoType:'undoJuggle',
      summary:title+' · '+payload.targetText+(ledger?' · $'+choice.cost.toLocaleString('en-US'):'')+(sage.summary?' · '+sage.summary:'')},now);
    Object.assign(next.undoFoundation.decisions.at(-1),{ability,targets,ledger,paydayId:payment?.id||'',...(sage.rows?{sageRows:sage.rows}:{})});
  }catch(error){return fail(error.message);}
  (next.playerTeamReceipts||=[]).push({requestId,userId,fingerprint});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function declaration(game,id){
  return game.undoFoundation?.decisions.find(r=>r.type==='undoJuggle'&&r.activityId===id&&r.status==='available');
}
// Only the effective trainer and pair move. Payment and declaration undo stay with the original decision.
function effective(d){
  return d?.takeover?{...d,playerId:d.takeover.playerId,targets:d.takeover.targets}:d;
}
function verify(game,event){
  const id=require('./referee-teleport').consumptionEventId(game,event);
  const d=effective(declaration(game,id));
  if(!d||!isRoot(event)||(!event.payload.teleportReturn&&!sameGym(event,d))||event.actorPlayerId!==d.playerId||
    event.payload.classAbility!==d.ability||event.payload.tokenId!==d.ability||
    !(prop.isProp(event)?equal(event.payload.targetSlotIds,d.targets.map(t=>t.slotId))&&!event.payload.targetPokemonIds&&!event.payload.targetPokemonId:equal(event.payload.targetPokemonIds,d.targets.map(t=>t.pokemonId)))||!equal(event.payload.targetPlayerIds,d.targets.map(t=>t.trainerId))||
    !equal(game.state.moneyLedger?.find(r=>r.id===id)||null,d.ledger))throw Error('Restore the original Juggle declaration.');
  return d;
}
function currentPair(game,event){
  const d=verify(game,event);
  let targets=d.targets;
  for(const response of event.responses||[]){
    const change=require('./class-rookie-response').confirmedReplacement(game,event,response);
    if(change)targets=targets.map(t=>t.pokemonId===change.originalId?
      {trainerId:change.targetPlayerId,pokemonId:change.replacementId}:t);
  }
  return {...d,targets};
}
function redirectTargets(game,event){
  const d=currentPair(game,event),roster=candidates(game,game.state,d.playerId,d.ability,d);
  if(!d.targets.every(t=>roster.some(p=>p.ownerId===t.trainerId&&p.id===t.pokemonId)))return [];
  const first=require('./class-rookie-interference').leaders(game.state);
  return roster.filter(p=>!d.targets.some(t=>t.pokemonId===p.id)&&(first.length!==1||first[0]!==p.ownerId))
    .flatMap(p=>d.targets.filter((t,i)=>d.targets[1-i].trainerId!==p.ownerId)
      .map(t=>({id:p.id,name:p.name,originalId:t.pokemonId,owner:p.ownerId,trainer:false})));
}
function returnPreview(game,record){
  if(prop.isProp(record.parentEffect))return prop.returnPreview(game,record);
  const d=effective(declaration(game,record.consumptionEventId));
  // The acquisition window belongs to the confirmed declaration, even after Teleport.
  const roster=d&&candidates(game,game.state,d.playerId,'roster-juggle');
  return {ok:Boolean(d&&d.targets.every(t=>roster.some(p=>p.ownerId===t.trainerId&&p.id===t.pokemonId))),reason:'The original Juggle pair is no longer eligible.'};
}
function resolve(game,s,event,now){
  if(prop.isProp(event))return prop.resolve(game,s,event,now);
  const d=currentPair(game,event),roster=candidates(game,s,d.playerId,event.payload.teleportReturn?'roster-juggle':d.ability);
  if(!d.targets.every(t=>roster.some(p=>p.ownerId===t.trainerId&&p.id===t.pokemonId)))
    return {result:'noEffect',reason:'The original pair is no longer eligible.',statusIds:[]};
  const defended=require('./universal-defense').resolve(s,{threats:structuredClone(d.targets),
    effect:{effectType:'forced-trade',sourcePlayerId:d.playerId,sourceEffectId:event.id},
    insuranceEligible:true,offerRosterPresence:true,options:{now,series:s.series,gym:s.gym,phase:event.phase},
    choices:{insurance:event.payload.insuranceChoices,guardian:event.payload.guardianChoices,presence:event.payload.presenceChoices}});
  if(defended.pending)return {result:defended.kind+'Choice',[defended.kind+'Choice']:defended.pending};
  const statusIds=[...defended.policyIds,...defended.consumedStatusIds];
  if(defended.remaining.length!==2)return {result:'negated',reason:'Protection stopped the exchange. Both Pokémon stayed with their Trainers.',statusIds};
  const pair=d.targets.map(t=>s.pokemonRecords.find(p=>p.id===t.pokemonId));
  pair.forEach((p,i)=>{
    if(timing.phaseFor(s)!=='shop')require('./temporary-action-transfers').clearDraftReferences(s,p);
    p.trainerId=d.targets[1-i].trainerId;
    const entry={id:randomUUID(),pokemonId:p.id,pokemonName:p.name,trainerId:p.trainerId,action:titles[d.ability],
      series:s.series,gym:Number(s.gym),timestamp:now,notes:'Exchanged from '+s.players.find(r=>r.id===d.targets[i].trainerId).name+'.'};
    (p.log||=[]).push(entry);(s.pokemonLog||=[]).push(entry);
  });
  for(const p of pair)require('./team-rule-context').syncOwnershipLists(s,p.trainerId);
  const names=d.targets.map(t=>roster.find(p=>p.id===t.pokemonId)).map(p=>p.ownerName+'’s '+p.name);
  return {result:'resolved',reason:'Exchanged '+names.join(' and ')+'.',statusIds,
    resultData:{affectedRosterInstanceIds:pair.map(p=>p.id),affectedPlayerIds:pair.map(p=>p.trainerId)}};
}
function keepPool(s,id,tier){
  return require('./class-typed-acquisition-pool').tierPool(s,id,12).filter(p=>require('./team-form-rules').tierIndex(p.tier)===tier);
}
function award(game,event,resolution,now,draws,queue){
  const s=game.state,id=event.actorPlayerId;
  const pair=resolution.resultData.affectedRosterInstanceIds.map(id=>s.pokemonRecords.find(p=>p.id===id));
  event.payload.juggleRecipientIds=resolution.resultData.affectedPlayerIds.slice();
  function draw(p,key){
    if(require('./class-bonus-roll').enqueue(s,queue,p,key,event.id+':'+p.id))return;
    const bonus=require('./class-fighting-draw').award(game,p,{sourceKey:key,sourceId:event.id+':'+p.id,now});
    if(bonus){draws.push(bonus);resolution.reason+=' Fighting Draw awarded '+bonus.pokemon.name+'.';}
  }
  for(const p of pair){
    require('./modifier-acquisition-rewards').awardRosterEntry(s,s.players.find(r=>r.id===p.trainerId),p,event.id+':'+p.id,now);
    draw(p,JSON.stringify([event.payload.classAbility,id,p.id]));
  }
  const source=classes.forAbility(s,id,'juggler.keep-one-in-the-air');
  if(!source||s.interactionEvents.some(e=>sameGym(s,e)&&e.actorPlayerId===id&&(e.payload?.juggleAwardId||e.payload?.juggleAwardEarned)&&e.status==='resolved'))return;
  const forms=require('./team-form-rules'),identity=require('./pokemon-identity');
  const map=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:s.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
  const tier=Math.max(...pair.map(p=>forms.tierIndex(map[identity.getPokemonIndexKey(p.currentSpecies||p.name)]?.balanceTierLabel||p.naturalTier)));
  const pool=keepPool(s,id,tier);
  if(require('./perk-lucky-break').availableForPlayer(s,id)&&(pool.length>1||queue.some(t=>t.playerId===id))){
    event.payload.juggleAwardEarned=true;
    queue.push({juggle:true,tier,playerId:id,source,sourceKey:['juggle',tier],sourceId:event.id});
    return;
  }
  const bonus=require('./class-typed-acquisition-award').award(game,{trainerId:id},{source,sourceKey:['juggle',tier],sourceId:event.id,now,
    random:()=>randomInt(0x100000000)/0x100000000,ability:'keep-one-in-the-air',label:'Keep One in the Air',pool,replayKey:'juggleReplay'});
  event.payload.juggleAwardId=bonus.pokemon.id;
  resolution.reason+=' Keep One in the Air awarded '+bonus.pokemon.name+'.';
  draw(bonus.pokemon,'keep-one-in-the-air');
}
function reason(game,d){
  const e=game.state.interactionEvents?.find(r=>r.id===d.activityId);
  if(e?.status!=='open'||e.responses?.length||timing.phaseFor(game.state)!==e.phase)return 'Undo later responses and settlement first.';
  try{verify(game,e);}catch(error){return error.message;}
  if(d.sageRows){
    const sage=require('./class-sage'),blocked=sage.reason(game.state,d.sageRows);
    if(blocked)return blocked;
    game={...game,state:{...game.state,players:game.state.players.map(p=>({...p}))}};
    sage.reverse(game.state,d.sageRows);
  }
  if(d.ledger&&game.state.players.find(p=>p.id===d.playerId).balance!==d.ledger.balanceAfter)return 'Undo later spending first.';
  const players=game.state.players.map(p=>d.ledger&&p.id===d.playerId?{...p,balance:d.ledger.balanceBefore}:p);
  return d.paydayId?payday.undoReason({...game,state:{...game.state,players}},d.paydayId):'';
}
function reverse(game,d){
  require('./class-sage').reverse(game.state,d.sageRows);
  if(d.ledger){
    game.state.players.find(p=>p.id===d.playerId).balance=d.ledger.balanceBefore;
    game.state.moneyLedger=game.state.moneyLedger.filter(row=>row.id!==d.activityId);
  }
  if(d.paydayId){
    const restored=payday.reverse(game,d.paydayId);
    game.state=restored.state;
    game.paydayPaymentReceipts=restored.paydayPaymentReceipts;
  }
  declarations.remove(game,d.activityId);
}
function snapshotConflict(game,incoming){
  const costs=s=>(s.moneyLedger||[]).filter(r=>r.sourceType==='juggle');
  if(!equal(costs(game.state),costs(incoming)))return 'Juggle payments require a server command.';
  if(game.state.interactionEvents?.some(e=>prop.isProp(e)&&e.status==='open')&&!prop.windowOpen(incoming))return 'Resolve Prop Juggle before leaving Sabotage.';
  if(game.state.interactionEvents?.some(e=>isRoot(e)&&e.status==='open')&&
    (!sameGym(game.state,incoming)||timing.phaseFor(game.state)!==timing.phaseFor(incoming)))return 'Resolve Juggle before leaving this window.';
}
module.exports={used,isRoot,options,pair,declaration,effective,execute,verify,returnPreview,resolve,award,keepPool,reason,reverse,snapshotConflict,redirectTargets};
