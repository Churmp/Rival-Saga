'use strict';

const {isDeepStrictEqual:equal}=require('node:util');
const history=require('./completed-battle-targets');
const classes=require('./class-ability-source');
const {soundMoves}=require('./class-encore-training');
const timing=require('./provisional-declaration-runtime');

// Match the reporting Trainer's credited knockouts to the opposite side's
// recorded faints. Only the trainer and host know which move caused each KO.
function context(game,playerId){
  const s=game.state,source=classes.forAbility(s,playerId,'guitarist.sound-ko-silence');
  if(!source?.record||timing.phaseFor(s)!=='battle-results'||require('./post-payout-boundary').currentResult(game)?.finalizedAt)return;
  const completed=history.completionCandidate(game,s.series,s.gym);
  if(!completed.ok||!equal(completed.source,game.latestCompletedBattleTargets))return;
  const battles=[];
  for(const b of s.battleRecords.filter(row=>completed.source.battleRecordIds.includes(row.id))){
    const side=b.player1Id===playerId?1:b.player2Id===playerId?2:0;
    if(!side)continue;
    const opposing=side===1?2:1;
    const attackers=b['player'+side+'Pokemon'].filter(p=>Number.isSafeInteger(p.kos)&&p.kos>0)
      .map(p=>({id:p.pokemonId,name:p.pokemonName,kos:p.kos}));
    const targets=b['player'+opposing+'Pokemon'].filter(p=>Number(p.deaths)>0)
      .map(p=>({id:p.pokemonId,name:p.pokemonName}));
    if(attackers.length&&targets.length)battles.push({id:b.id,opponentId:b['player'+opposing+'Id'],attackers,targets});
  }
  return {sourceId:history.sourceId(completed.source),instanceId:source.instanceId,moves:soundMoves(source),battles};
}

function validate(ctx,rows){
  if(!ctx||!Array.isArray(rows)||rows.length>ctx.battles.reduce((n,b)=>n+b.targets.length,0))throw Error('Choose recorded knockouts from this Battle Phase.');
  const seen=new Set(),counts=new Map();
  const verified=rows.map(row=>{
    const battle=ctx.battles.find(b=>b.id===row?.battleId);
    const attacker=battle?.attackers.find(p=>p.id===row.attackerId);
    const target=battle?.targets.find(p=>p.id===row.targetId);
    if(!attacker||!target||!ctx.moves.includes(row.move))throw Error('Match the Sound move, attacker and fainted target to the same battle.');
    const hit=JSON.stringify([battle.id,target.id]),source=JSON.stringify([battle.id,attacker.id]);
    const count=(counts.get(source)||0)+1;
    if(seen.has(hit)||count>attacker.kos)throw Error('A reported knockout must have its own recorded faint and KO credit.');
    seen.add(hit);counts.set(source,count);
    return {battleId:battle.id,attackerId:attacker.id,move:row.move,targetId:target.id,targetPlayerId:battle.opponentId};
  });
  return {hits:verified,targetIds:[...new Set(verified.map(row=>row.targetId))]};
}
const authority=require('./room-authority');
const gymKey=s=>s.series+':G'+Number(s.gym);
const reports=game=>game.soundKoReports||[];
const current=(game,id)=>reports(game).find(r=>r.gymKey===gymKey(game.state)&&r.playerId===id);
function reportStatus(game,playerId){
  return current(game,playerId)?.status;
}
function view(game,userId){
  if(!userId||timing.phaseFor(game.state)!=='battle-results')return;
  const owned=authority.controlledTrainerIds(game,userId);
  const choices=owned.filter(id=>!current(game,id)).flatMap(playerId=>{
    const ctx=context(game,playerId);
    return ctx?.battles.length?[{playerId,battles:ctx.battles,moves:ctx.moves}]:[];
  });
  const review=reports(game).filter(r=>r.gymKey===gymKey(game.state)&&r.status==='pending'&&authority.ownerId(game)===userId);
  if(choices.length||review.length)return {choices,review};
}
function execute(game,userId,c,now=new Date().toISOString()){
  const fail=(error,status=409)=>({ok:false,status,error});
  const submit=c.choice==='report';
  if(!submit&&!['confirm','return'].includes(c.choice))return fail('Choose a report action.',400);
  if(!userId||(submit?!authority.controlledTrainerIds(game,userId).includes(c.playerId):authority.ownerId(game)!==userId))return fail('Only the Guitarist may submit and only the host may review this report.',403);
  if(typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail('Supply a request identity.',400);
  const request=['sound-ko-report',c.choice,c.playerId,c.reportId||'',c.hits||[]];
  const identity=JSON.stringify(request);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===c.requestId);
  if(prior){
    // The same report can arrive with its hit fields in a different JSON key order.
    let previous;
    try{previous=JSON.parse(prior.fingerprint);}catch{return fail('Request already used.');}
    return equal(previous,request)?{ok:true,duplicate:true,game}:fail('Request already used.');
  }
  if(c.expectedVersion!==game.version||timing.phaseFor(game.state)!=='battle-results'||timing.blockingActivity(game.state)||
    require('./post-payout-boundary').currentResult(game)?.finalizedAt)return fail('Refresh the current Battle Results before reporting.');
  const id='sound-ko:'+require('node:crypto').randomUUID(),before=current(game,c.playerId),key=gymKey(game.state);
  let after=null;
  if(submit){
    const ctx=context(game,c.playerId);
    if(before||!ctx?.battles.length)return fail('This Guitarist has no open knockout report.');
    let result;
    try{result=validate(ctx,c.hits);}catch(e){return fail(e.message);}
    const hits=result.hits.map(h=>{
      const b=ctx.battles.find(row=>row.id===h.battleId);
      return {...h,attackerName:b.attackers.find(p=>p.id===h.attackerId).name,targetName:b.targets.find(p=>p.id===h.targetId).name};
    });
    after={id,gymKey:key,playerId:c.playerId,sourceId:ctx.sourceId,instanceId:ctx.instanceId,hits,targetIds:result.targetIds,status:hits.length?'pending':'passed'};
  }else if(!before||before.status!=='pending'||c.reportId!==before.id)return fail('Choose the current pending report.');
  if(c.choice==='confirm'){
    const blocked=require('./token-control-effects').ceasefireReason(game.state,'curse');
    if(blocked)return fail(blocked);
    const ctx=context(game,c.playerId);
    if(!ctx||before.sourceId!==ctx.sourceId||before.instanceId!==ctx.instanceId)return fail('The reported battle or Guitarist changed.');
    try{validate(ctx,before.hits);}catch(error){return fail(error.message);}
    const next=structuredClone(game);
    after={...before,status:'confirmed',activityId:id};
    next.soundKoReports=reports(next).map(row=>row.id===before.id?after:row);
    require('./perk-referee-declaration').publishInSourceWindow(next,{activityId:id,playerId:c.playerId},null,{
      title:'Sound KO Silence',tokenName:'Sound KO Silence',tokenId:ability,sourceType:'class-trigger',payload:{classAbility:ability},
      logType:ability,undoType:'undoSoundKoReport',message:'Resolve protection for the confirmed Sound knockouts.',
      summary:'The host confirmed the Sound KO Silence report.'},now);
    Object.assign(next.undoFoundation.decisions.at(-1),{gymKey:key,before,after});
    (next.playerTeamReceipts||=[]).push({userId,requestId:c.requestId,fingerprint:identity});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }
  const decision={id,type:'undoSoundKoReport',status:'available',gymKey:key,series:game.state.series,gym:game.state.gym,playerId:c.playerId,before:before||null,after};
  const foundation=game.undoFoundation||{decisions:[],requests:[],receipts:[]};
  return {ok:true,game:{...game,state:{...game.state,log:[{id,type:'sound-ko-report',action:'class',category:'classes',undoable:true,
    timestamp:now,series:game.state.series,gym:game.state.gym,phase:'battle-results',playerId:c.playerId,playerIds:[c.playerId],
    item:submit?'Sound KO Silence report submitted.':'Sound KO Silence report returned for correction.'},...(game.state.log||[])]},
    version:game.version+1,updatedAt:now,soundKoReports:[...reports(game).filter(r=>r!==before),...(after?[after]:[])],
    playerTeamReceipts:[...(game.playerTeamReceipts||[]),{userId,requestId:c.requestId,fingerprint:identity}],
    undoFoundation:{...foundation,decisions:[...foundation.decisions,decision]}}};
}
function reason(game,d){
  if(d.after?.activityId){
    const event=game.state.interactionEvents?.find(e=>e.id===d.after.activityId);
    if(event?.status!=='open'||event.responses?.length||event.payload.guardianPending||event.payload.presencePending)return 'Undo the Sound KO responses and resolution first.';
  }
  return d.gymKey===gymKey(game.state)&&!require('./post-payout-boundary').currentResult(game)?.finalizedAt&&
    equal(current(game,d.playerId)||null,d.after)?'':'Undo later report or Gym payment decisions first.';
}
function reverse(game,d){
  if(d.after?.activityId)require('./perk-referee-declaration').remove(game,d.after.activityId);
  game.soundKoReports=reports(game).filter(r=>r!==current(game,d.playerId));
  if(d.before)game.soundKoReports.push(structuredClone(d.before));
}
const ability='sound-ko-silence';
const isTrigger=event=>event?.sourceType==='class-trigger'&&event.payload?.classAbility===ability;
function verify(game,event){
  const report=current(game,event.actorPlayerId);
  if(!isTrigger(event)||event.payload.tokenId!==ability||report?.status!=='confirmed'||report.activityId!==event.id)
    throw Error('The confirmed Sound KO report is unavailable.');
  return report;
}
function resolve(game,state,event,options){
  const report=verify(game,event),effects=require('./token-control-effects');
  // Already active when applied. Gym 9 Silence ends with the outgoing Series.
  const due=Number(state.gym)===9?null:require('./victory-road-risk-settlement').nextGym(state,state);
  const threats=[];
  for(const id of report.targetIds){
    const pokemon=state.pokemonRecords.find(p=>p.id===id);
    if(pokemon&&report.hits.some(h=>h.targetId===id&&h.targetPlayerId===pokemon.trainerId)&&effects.standardCurseTarget(state,pokemon).ok)
      threats.push({trainerId:pokemon.trainerId,pokemonId:id});
  }
  const defense=require('./universal-defense').resolve(state,{threats,offerRosterPresence:true,
    effect:{isCurse:true,effectType:'silencing-curse',sourceEffectId:event.id,sourcePlayerId:event.actorPlayerId},
    options:{...options,deferSubstitute:false},choices:{guardian:event.payload.guardianChoices,presence:event.payload.presenceChoices}});
  if(defense.pending)return {result:defense.kind+'Choice',[defense.kind+'Choice']:defense.pending,pending:defense.pending};
  const statusIds=[...defense.policyIds,...defense.consumedStatusIds];
  for(const {pokemonId,trainerId} of defense.remaining){
    const status=effects.createStatus(state,{id:'referee-status:'+event.id+':'+pokemonId,type:'curse-silencing',name:'Sound KO Silence',
      isCurse:true,category:'Curse',sourceType:'class',sourceTokenId:ability,actorPlayerId:event.actorPlayerId,targetPlayerId:trainerId,
      targetPokemonId:pokemonId,applicationScope:'rosterInstance',selectedRosterInstanceId:pokemonId,selectedRosterInstanceIds:[pokemonId],
      affectedRosterInstanceIds:[pokemonId],durationGyms:1,
      ...(due?{expiresAtSeries:due.series,expiresAtGym:due.gym,expiresAtPhase:'battle-results'}:{}),
      payload:{maxMoves:2}},options);
    status.sourceEffectId=event.id;
    statusIds.push(status.id);
  }
  return {result:'resolved',reason:'Sound KO Silence affected '+defense.remaining.length+' Pokémon.',statusIds,
    resultData:{affectedRosterInstanceIds:defense.remaining.map(row=>row.pokemonId)}};
}
module.exports={context,validate,view,reportStatus,execute,reason,reverse,isTrigger,verify,resolve};
