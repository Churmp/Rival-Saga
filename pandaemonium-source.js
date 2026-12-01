'use strict';
const equal=require('node:util').isDeepStrictEqual,engine=require('./pandaemonium-ballot'),authority=require('./room-authority');
const supported=r=>['roster','chaos'].includes(r?.gateId)&&r.sliceId==='pandaemonium';
function standings(state){
 const result=(state.gymResults||[]).filter(r=>r.key===state.series+':G'+Number(state.gym)&&r.finalizedAt&&!r.undone);if(result.length!==1)throw Error('Finalize this Gym before starting the ballot.');
 const battles=(state.battleRecords||[]).filter(b=>b.series===state.series&&Number(b.gym)<=Number(state.gym)&&!b.undone);
 const rows=state.players.map(p=>{const entries=(p.seriesPerformance||[]).filter(e=>e?.label===state.series);if(entries.length!==1||!Number.isFinite(entries[0].sagaPoints))throw Error('Current Series scores are unavailable.');return {playerId:p.id,points:entries[0].sagaPoints,wins:battles.filter(b=>b.winnerId===p.id).length,differential:battles.reduce((n,b)=>n+(b.player1Id===p.id?Number(b.player1Differential||0):b.player2Id===p.id?Number(b.player2Differential||0):0),0)};});
 const split=(group,score)=>{const out=[];for(const r of [...group].sort((a,b)=>score(b)-score(a))){if(out.length&&score(out.at(-1)[0])===score(r))out.at(-1).push(r);else out.push([r]);}return out;};
 function groups(group,step=0){if(group.length<2||step>4)return [group];const ids=new Set(group.map(r=>r.playerId)),mini=battles.filter(b=>ids.has(b.player1Id)&&ids.has(b.player2Id));const score=step===0?r=>r.points:step===1?r=>r.wins:step===2?r=>mini.filter(b=>b.winnerId===r.playerId).length:step===3?r=>mini.reduce((n,b)=>n+(b.player1Id===r.playerId?Number(b.player1Differential||0):b.player2Id===r.playerId?Number(b.player2Differential||0):0),0):r=>r.differential;return split(group,score).flatMap(g=>groups(g,step+1));}
 let occupied=0;return groups(rows).flatMap(g=>{const placement=occupied+1;occupied+=g.length;return g.map(r=>({...r,placement}));});
}
function pool(state){
 const effects=require('./token-control-effects'),key=require('./pokemon-identity').pokemonRuleKey;
 if(effects.ceasefireReason(state,'ban'))return [];
 const banned=new Set(require('./victory-road-jailbreak').bannedSpecies(state).map(p=>p.speciesKey)),options={state,series:state.series,gym:Number(state.gym),seriesOrder:state.seriesOrder};
 return [...new Map(require('./pokemon-balance-tiers').rows.filter(p=>!require('./pokemon-acquisition-rules').isBattleOnly(p.displayName)&&require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(p.displayName)).exists).map(p=>[key(p.displayName),{speciesKey:key(p.displayName),name:p.displayName}])).values()].filter(p=>!banned.has(p.speciesKey)&&!effects.speciesHasUnbanProtection(state,p.name,options)&&!effects.speciesHasBanPhaseProtection(state,p.name,options)).sort((a,b)=>a.name.localeCompare(b.name));
}
function verify(game,rollId){
 require('./post-roll-victory-road').read(game,{kind:'victory-road',rollId,stage:'slice'});
 const rolls=(game.victoryRoad?.rolls||[]).filter(r=>r.id===rollId),r=rolls[0];
 if(rolls.length!==1||!supported(r)||!r.sliceAcceptedAt||r.rewardStatus!=='pending'||r.series!==game.state.series||Number(r.gym)!==Number(game.state.gym)||!game.victoryRoad.entitlements?.some(e=>e.id===r.id&&e.playerId===r.playerId&&e.status==='started')||!game.victoryRoad.events?.some(e=>e.rollId===r.id&&(e.type==='victory-road-slice-selected'&&e.sliceId===r.sliceId||e.type==='victory-road-rerolled'&&e.stage==='slice'&&e.result===r.sliceId)))throw Error('No accepted authoritative Pandaemonium reward exists.');return r;
}
function eventFor(session,state,now){const phase=session.consequences?.phase,waiting=phase==='unbans'?session.participants.filter(p=>!Object.hasOwn(session.consequences.choices.choices,p.playerId)).map(p=>p.playerId):phase==='acquisition'?[session.rollerId]:phase==='completed'?[]:session.stage==='others'?session.participants.filter(p=>p.playerId!==session.rollerId&&!Object.hasOwn(session.ballots,p.playerId)).map(p=>p.playerId):session.stage==='roller'||session.stage==='resolved'?[session.rollerId]:[];return {id:session.id,sourceType:'pandaemonium-ballot',actorPlayerId:session.rollerId,series:session.series,gym:session.gym,status:phase==='completed'?'resolved':'open',title:'Pandaemonium',message:phase==='completed'?'Pandaemonium complete.':phase==='unbans'?'Choose species to Unban.':phase==='acquisition'?'Choose your Pokémon.':session.stage==='resolved'?'Ballot complete. Apply the results.':'Assign your Ban Points.',createdAt:session.createdAt||now,updatedAt:now,requiredPlayerIds:waiting,responses:[],payload:{serverRefereeOwned:true,procedureId:session.id,responsesAllowed:false,ballotSessionId:session.id,ballotStage:phase||session.stage,waitingPlayerIds:waiting,participantPlayerIds:session.participants.map(p=>p.playerId)}};}
function execute(game,userId,c,now=new Date().toISOString()){
 const fail=(reason,status=409)=>({ok:false,reason,status});if(!userId)return fail('Sign in to use the ballot.',401);
 try{
  if(c.command==='start'){
   if(Object.keys(c).some(k=>!['command','rollId','requestId','expectedVersion','clientId'].includes(k))||typeof c.requestId!=='string'||!c.requestId||c.requestId.length>200)throw Error('Invalid ballot start.');
   const roll=verify(game,c.rollId);if(!authority.controlledTrainerIds(game,userId).includes(roll.playerId))return fail('Only the reward recipient may begin this ballot.',403);
   const id='pandaemonium:'+roll.id,prior=game.pandaemoniumBallots?.[id];if(prior)return {ok:true,duplicate:true,game,sessionId:id};
   if(c.expectedVersion!==game.version)throw Error('Refresh before beginning the ballot.');
   if(require('./post-payout-boundary').pendingReason(game)||require('./provisional-declaration-runtime').blockingActivity(game.state))throw Error('Finish the pending operation first.');
   const ranking=standings(game.state),session=engine.create({id,rollId:roll.id,rollerId:roll.playerId,participants:ranking,eligibleSpecies:pool(game.state)});session.sourceRanking=ranking;session.series=game.state.series;session.gym=Number(game.state.gym);session.createdAt=now;
   const event=eventFor(session,game.state,now);return {ok:true,sessionId:id,game:{...game,pandaemoniumBallots:{...game.pandaemoniumBallots,[id]:session},state:{...game.state,interactionEvents:[...(game.state.interactionEvents||[]),event]},version:game.version+1,updatedAt:now}};
  }
  const session=game.pandaemoniumBallots?.[c.sessionId];if(!session)throw Error('Ballot unavailable.');
  if(['apply-ballot','choose-unbans','acquire','undo-consequences'].includes(c.command))return consequenceCommand(game,userId,c,session,now);
  verify(game,session.rollId);
  if(!equal(standings(game.state),session.sourceRanking))throw Error('Series standings changed; correct the source before continuing this ballot.');
  const {clientId,...input}=c,result=engine.execute(game,userId,input,{now});if(!result.ok||result.duplicate)return result;
  const updated=result.game.pandaemoniumBallots[c.sessionId],event=eventFor(updated,game.state,now);result.game.state={...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===session.id?event:e)};return result;
 }catch(e){return fail(e.message);}
}
function consequenceCommand(game,userId,c,session,now){
 const undo=c.command==='undo-consequences',allowed=['command','sessionId','requestId','expectedVersion','clientId',...(c.command==='choose-unbans'?['playerId','speciesKeys']:c.command==='acquire'?['speciesKey']:[])];
 if(Object.keys(c).some(k=>!allowed.includes(k))||typeof c.requestId!=='string'||!c.requestId||c.requestId.length>200)throw Error('Invalid Pandaemonium command.');
 if(undo?authority.ownerId(game)!==userId:!authority.controlledTrainerIds(game,userId).includes(c.command==='choose-unbans'?c.playerId:session.rollerId))return {ok:false,status:403,reason:'You cannot make this Pandaemonium decision.'};
 const fingerprint=JSON.stringify([userId,c.command,c.playerId,c.speciesKeys,c.speciesKey]),receipt=session.consequenceReceipts?.[c.requestId];
 if(receipt){if(receipt!==fingerprint)throw Error('Request identity changed.');return {ok:true,duplicate:true,game,sessionId:session.id};}
 if(c.expectedVersion!==game.version)throw Error('Refresh before continuing Pandaemonium.');
 const roll=game.victoryRoad?.rolls.find(r=>r.id===session.rollId);
 if(!undo)verify(game,session.rollId);
 else if(!roll||roll.series!==game.state.series||Number(roll.gym)!==Number(game.state.gym))throw Error('Return to the original Gym before correcting Pandaemonium.');
 if(!equal(standings(game.state),session.sourceRanking))throw Error('Correct changed standings before continuing.');
 const api=require('./pandaemonium-consequences');
 const result=c.command==='apply-ballot'?api.begin(game,session,now,pool(game.state)):c.command==='choose-unbans'?api.choose(game,session,c.playerId,c.speciesKeys,now):c.command==='acquire'?api.acquire(game,session,c.speciesKey,now):api.undo(game,session);
 const nextSession={...result.session,consequenceReceipts:{...session.consequenceReceipts,[c.requestId]:fingerprint}},event=eventFor(nextSession,result.state,now);
 const completed=nextSession.consequences?.phase==='completed';
 let ledger=game.victoryRoad;
 if(completed||undo){ledger={...ledger,rolls:ledger.rolls.map(r=>r.id!==session.rollId?r:{...r,rewardStatus:completed?'completed':'pending',stage:completed&&(!r.shiny||r.shinyStatus==='completed')?'completed':'reward-pending'}),events:[...ledger.events,{id:c.requestId,requestId:c.requestId,type:completed?'pandaemonium-completed':'pandaemonium-corrected',rollId:session.rollId,playerId:session.rollerId,createdAt:now}]};}
 const logEntry={id:`${session.id}:${c.requestId}`,type:'victory-road-reward',playerId:session.rollerId,actorUserId:userId,linkedEventId:session.id,rollId:session.rollId,timestamp:now,item:undo?'Pandaemonium consequences reversed.':completed?'Pandaemonium completed.':c.command==='apply-ballot'?'Pandaemonium ballot Bans applied.':nextSession.consequences?.phase==='acquisition'?'Pandaemonium Unbans completed.':'Pandaemonium Unban choice locked.'};
 return {ok:true,sessionId:session.id,game:{...game,victoryRoad:ledger,pandaemoniumBallots:{...game.pandaemoniumBallots,[session.id]:nextSession},state:{...result.state,log:[logEntry,...(result.state.log||[])],interactionEvents:result.state.interactionEvents.map(e=>e.id===session.id?event:e)},version:game.version+1,updatedAt:now}};
}
function view(game,userId,id){
 const base=engine.view(game,userId,id),session=game.pandaemoniumBallots?.[id],c=session?.consequences;
 if(!base||!c)return base;
 const owned=authority.controlledTrainerIds(game,userId);
 return {...base,consequences:{phase:c.phase,pool:c.phase==='unbans'?c.choices.pool:c.unbannedSpecies||[],requiredCount:c.choices.requiredCount,lockedPlayerIds:Object.keys(c.choices.choices),ownChoices:Object.fromEntries(Object.entries(c.choices.choices).filter(([id])=>owned.includes(id)))}};
}
module.exports={supported,standings,pool,verify,execute,view};
