'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const choices=require('./perk-battle-choices'),perks=require('./perk-runtime');
const effects=require('./token-control-effects'),payday=require('./payday-costs');
const referee=require('./perk-referee-declaration'),timing=require('./provisional-declaration-runtime');
const {key}=choices;
const challenges=s=>(s.spotlightChallenges||[]).filter(r=>r.gymId===key(s));
const accepted=s=>challenges(s).find(r=>r.status==='accepted');
const current=(s,r)=>!r.undone&&r.series===s.series&&Number(r.gym)===Number(s.gym);
const records=s=>(s.battleRecords||[]).filter(r=>current(s,r));
const hasPair=(r,a,b)=>a!==b&&[r.player1Id,r.player2Id].includes(a)&&[r.player1Id,r.player2Id].includes(b);
const used=(g,id,perkId)=>Object.values(g.battleFinishDeclarations||{}).some(r=>r.gymId===key(g.state)&&r.playerId===id&&r.perkId===perkId);
const phase=s=>s.phaseState?.[key(s)];
const inResults=s=>phase(s)?.currentPhase==='battle-results'&&phase(s)?.flowState==='gymPayout';
function scheduled(s,a,b){
  return s.battleSchedules?.[key(s)]?.generatedBattles?.some(r=>hasPair(r,a,b)&&!r.battleRecordId&&r.status==='Not Started')&&
    !perks.beatdownMatchStarted(s,a,b);
}
function invites(s,id){
  if(accepted(s)||!choices.teamBuilding(s,id)||!perks.has(s,id,'spotlight-battle')||
    challenges(s).some(r=>r.actor===id&&r.status==='pending'))return [];
  return s.players.filter(p=>scheduled(s,id,p.id)).map(p=>p.id);
}
function replies(s,id){
  if(accepted(s)||!choices.teamBuilding(s,id))return [];
  return challenges(s).filter(r=>r.status==='pending'&&r.rival===id&&scheduled(s,r.actor,id));
}
function spotlight(game,id){
  const s=game.state,match=accepted(s);
  if(!match||!inResults(s)||used(game,id,'spotlight-battle'))return [];
  const result=require('./post-payout-boundary').currentResult(game);
  if(!result?.finalizedAt||!result.id)return [];
  const battles=records(s).filter(b=>hasPair(b,match.actor,match.rival));
  if(battles.length!==1||battles[0].winnerId!==id||![match.actor,match.rival].includes(id))return [];
  const loser=id===match.actor?match.rival:match.actor;
  const cost=payday.quote(s,{payerId:id,affectedPlayerId:loser}).reduce((sum,row)=>sum+row.amount,0);
  if(cost>require('./cash-income').available(s.players.find(p=>p.id===id).balance))return [];
  return require('./perk-team-rocket').candidates(s,id).filter(p=>p.trainerId===loser);
}
function leaders(s,id){
  const totals=new Map(),owned=new Set((s.pokemonRecords||[]).filter(p=>p.trainerId===id).map(p=>p.id));
  for(const battle of records(s)){
    for(const side of ['player1','player2']){
      for(const row of battle[side+'Pokemon']||[]){
        if(!row?.pokemonId||owned.has(row.pokemonId)||!perks.recordedKoCount(row.kos))continue;
        totals.set(row.pokemonId,(totals.get(row.pokemonId)||0)+Number(row.kos));
      }
    }
  }
  const max=Math.max(0,...totals.values());
  if(!max)return [];
  // Rank first. A protected or unbuffed leader never promotes a runner-up.
  return require('./victory-road-smog').candidates(s,id).filter(p=>totals.get(p.pokemonId)===max&&
    !effects.witnessTokenReason(s,'clear-smog',id,p.trainerId)&&!require('./class-rookie-interference').reason(s,id,p.trainerId)&&
    effects.hasClearSmogTarget(s,s.pokemonRecords.find(r=>r.id===p.pokemonId))).map(p=>({...p,kos:max}));
}
function anti(game,id){
  const s=game.state;
  return inResults(s)&&!choices.paid(s)&&perks.has(s,id,'anti-carry')&&!used(game,id,'anti-carry')?leaders(s,id):[];
}
function view(game,controlled){
  const s=game.state,byPlayer={};
  for(const id of controlled){
    const challenge=invites(s,id),answer=replies(s,id),smog=anti(game,id),steal=spotlight(game,id);
    if(challenge.length||answer.length||smog.length||steal.length)byPlayer[id]={challenge,answer,smog,steal};
  }
  return byPlayer;
}
function execute(game,userId,command,c,now){
  const s=game.state,{playerId,action,gymId}=c;
  if(gymId!==key(s)||timing.blockingActivity(s,require('./interaction-situation-lifecycle').isBlocking))
    throw Error('Refresh the current Gym and finish pending responses first.');
  const next=structuredClone(game),state=next.state;
  const id=randomUUID(),name=pid=>s.players.find(p=>p.id===pid).name;
  const d={id,playerId,key:gymId,type:'undoBattleFinish',status:'available',action};
  let item;
  if(action==='challenge'){
    if(!invites(s,playerId).includes(c.targetPlayerId))throw Error('Choose one scheduled Spotlight opponent in Team Building.');
    (state.spotlightChallenges||=[]).push({id,gymId,actor:playerId,rival:c.targetPlayerId,status:'pending'});
    item=name(playerId)+' challenged '+name(c.targetPlayerId)+' to a Spotlight Battle.';
  }else if(action==='accept'||action==='decline'){
    const challenge=replies(s,playerId).find(r=>r.id===c.challengeId);
    if(!challenge)throw Error('This Spotlight invitation is no longer open.');
    d.challengeId=challenge.id;
    state.spotlightChallenges.find(r=>r.id===challenge.id).status=action==='accept'?'accepted':'declined';
    item=name(playerId)+(action==='accept'?' accepted ':' declined ')+name(challenge.actor)+'’s Spotlight Battle.';
  }else{
    const smog=action==='smog'||action==='pass';
    if(!smog&&action!=='steal')throw Error('Choose a Battle Perk action.');
    const options=smog?anti(game,playerId):spotlight(game,playerId);
    const target=options.find(p=>p.pokemonId===c.targetPokemonId);
    if(!options.length||(!target&&action!=='pass'))throw Error('Choose an eligible target for this Battle result.');
    const perkId=smog?'anti-carry':'spotlight-battle',title=smog?'Anti-Carry':'Spotlight Battle';
    const source={activityId:id,gymId,playerId,perkId,action,targetPokemonId:action==='pass'?'':target.pokemonId};
    (next.battleFinishDeclarations||={})[id]=source;
    if(action==='pass'){
      item=name(playerId)+' passed on Anti-Carry.';
    }else{
      if(!smog&&!require('./referee-control-timing')(s,'team-rocket').open)throw Error('Finish pending payout procedures before Spotlight Battle.');
      const payment=payday.commit(next,{payerId:playerId,affectedPlayerId:target.trainerId,sourceEffectId:id,paymentId:id},now);
      source.paymentId=payment?.id||'';
      referee.publishInSourceWindow(next,source,next.state.pokemonRecords.find(p=>p.id===target.pokemonId),
        {title,tokenId:smog?'clear-smog':'steal-token',tokenName:smog?'Clear Smog':'Steal',
          logType:perkId+'-declaration',undoType:d.type,payload:{perkId}},now);
    }
  }
  if(item){
    (state.log||=[]).unshift({id,item,playerId,action:'perk',type:'battle-perk-choice',category:'perks',series:s.series,gym:s.gym,
      timestamp:now,undoable:true,undoData:{actionType:d.type,playerId}});
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
  }
  (next.perkCommandReceipts||=[]).push({userId,requestId:command.requestId,selection:c,outcome:'chosen',createdAt:now});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next,outcome:'chosen'};
}
function verify(game,event){
  const origin=require('./referee-teleport').consumptionEventId(game,event);
  const source=game.battleFinishDeclarations?.[origin];
  if(!source||source.action==='pass'||source.playerId!==event.actorPlayerId||source.perkId!==event.payload.perkId||
    event.payload.tokenId!==(source.action==='steal'?'steal-token':'clear-smog'))throw Error('Unverified Battle Perk declaration.');
  return source;
}
function reason(game,d){
  const s=game.state;
  if(d.activityId||d.action==='pass'){
    const source=game.battleFinishDeclarations?.[d.activityId||d.id];
    if(!source||source.gymId!==key(s)||!inResults(s)||source.action!=='steal'&&choices.paid(s))return 'Reverse later payments or phase changes first.';
    if(d.activityId){
      const event=s.interactionEvents.find(e=>e.id===d.activityId);
      if(event?.status!=='open'||event.responses?.length)return 'Undo later Referee decisions first.';
    }
    return source.paymentId?payday.undoReason(game,source.paymentId):'';
  }
  const row=challenges(s).find(r=>r.id===(d.challengeId||d.id));
  if(!row||d.key!==key(s)||!choices.teamBuilding(s,row.actor)||
    row.status!==({challenge:'pending',accept:'accepted',decline:'declined'})[d.action]||
    d.action==='decline'&&challenges(s).findLast(r=>r.actor===row.actor)?.id!==row.id)
    return 'Reverse later Spotlight decisions or Team Lock first.';
  return '';
}
function reverse(game,d){
  const s=game.state;
  if(d.activityId||d.action==='pass'){
    const id=d.activityId||d.id,source=game.battleFinishDeclarations[id];
    if(source.paymentId)Object.assign(game,payday.reverse(game,source.paymentId));
    if(d.activityId)referee.remove(game,id);
    delete game.battleFinishDeclarations[id];
  }else if(d.challengeId)s.spotlightChallenges.find(r=>r.id===d.challengeId).status='pending';
  else s.spotlightChallenges=s.spotlightChallenges.filter(r=>r.id!==d.id);
}
function conflict(game,next){
  const s=game.state;
  if(!equal(s?.spotlightChallenges||[],next.spotlightChallenges||[]))return 'Use the Spotlight Battle commands.';
  if(!s||!Object.values(game.battleFinishDeclarations||{}).some(r=>r.gymId===key(s)))return '';
  const evidence=state=>(state.battleRecords||[]).filter(r=>current(s,r)).map(b=>[b.id,b.player1Id,b.player2Id,b.winnerId,
    ...['player1','player2'].map(side=>(b[side+'Pokemon']||[]).map(r=>[r.pokemonId,r.kos]))]);
  return equal(evidence(s),evidence(next))?'':'Undo the dependent Battle Perk before changing its results.';
}
module.exports={invites,replies,spotlight,leaders,anti,view,execute,verify,reason,reverse,conflict};
