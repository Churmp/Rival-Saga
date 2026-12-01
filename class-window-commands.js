"use strict";
const equal=require('node:util').isDeepStrictEqual,authority=require('./room-authority'),lifecycle=require('./class-lifecycle');
const key=s=>`${s.series}:G${s.gym}`;
function publish(game){
 const w=game.classWindowLedger,entry=w.entries[w.cursor];
 game.state.classWindow={gymKey:w.gymKey,status:w.status,currentPlayerId:entry?.playerId||'',freeUsed:Boolean(entry?.freeSessionId),
   freeAvailable:[1,5].includes(Number(game.state.gym))&&!entry?.freeSessionId&&Boolean(entry)&&!require('./class-lock').reason(game.state,game.state.players.find(p=>p.id===entry.playerId)),
   position:w.cursor+1,total:w.entries.length};
}
function prepareSeat(game,now){
 const w=game.classWindowLedger,entry=w.entries[w.cursor];
 if(!entry){w.status='complete';publish(game);return game;}
 const status=lifecycle.inspect(game.state,entry.playerId);
 const kind=status.status==='unassigned'?'initial':status.status==='expiration-due'?'expiration':null;
 if(kind&&!entry.requiredSessionId){
   const opened=require('./rebrand-acquisition').openPreGymClass(game,entry.playerId,kind,now);game=opened.game;
   game.classWindowLedger.entries[game.classWindowLedger.cursor].requiredSessionId=opened.session.id;
 }
 publish(game);return game;
}
function execute(game,userId,body,now){
 const fail=(reason,status=409)=>({ok:false,status,reason});
 if(!userId)return fail('Sign in to prepare Classes.',401);
 if(!['start','keep','free'].includes(body.command)||typeof body.requestId!=='string'||!body.requestId||body.requestId.length>160)return fail('Invalid Class window command.',400);
 const fingerprint=JSON.stringify([body.command,body.gymKey,body.playerId||'']);
 const receipt=game.classWindowLedger?.receipts.find(r=>r.requestId===body.requestId);
 if(receipt)return receipt.userId===userId&&receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Class window request identity changed.');
 if(body.expectedVersion!==game.version||!Number.isInteger(body.expectedVersion))return fail('Refresh before continuing Class preparation.');
 if(body.gymKey!==key(game.state)||require('./provisional-declaration-runtime').phaseFor(game.state)!=='start')return fail('Class preparation requires the current pre-Gym window.');
 const opening=game.state.openingFlow;
 if(opening&&opening.gymKey===key(game.state)&&!['pre-gym','complete'].includes(opening.stage))return fail('Finish opening procedures before preparing Classes.');
 if((game.state.classAcquisitions||[]).some(s=>s.status!=='completed')||require('./provisional-declaration-runtime').blockingActivity(game.state,require('./interaction-situation-lifecycle').isBlocking))return fail('Finish the current Live Referee choice first.');
 try{
  let next=structuredClone(game),w=next.classWindowLedger;
  if(body.command==='start'){
   if(authority.ownerId(game)!==userId)return fail('Only the host can open Class preparation.',403);
   if(w&&(w.gymKey===body.gymKey||w.status!=='complete'))return fail('Resume the existing Class window.');
   const first=(game.state.seriesOrder||['Kanto'])[0];
   for(const p of game.state.players){const r=lifecycle.inspect(game.state,p.id);
    if(r.status==='recovery-required'||r.status==='unassigned'&&(game.state.series!==first||Number(game.state.gym)!==1))return fail(`${p.name||'Trainer'} needs verified Class history before this window can open.`);
   }
   const order=require('./opening-flow-commands').order(game.state);
   next.classWindowLedger={gymKey:body.gymKey,status:'active',cursor:0,entries:order.map(playerId=>({playerId})),receipts:w?.receipts||[]};
   next=prepareSeat(next,now);
  }else{
   if(!w||w.gymKey!==body.gymKey||w.status!=='active')return fail('No active Class preparation window.');
   const entry=w.entries[w.cursor];
   if(body.playerId!==entry.playerId||!authority.controlledTrainerIds(game,userId).includes(entry.playerId))return fail('Only the current Trainer can make this Class decision.',403);
   if(body.command==='free'){
    if(entry.freeSessionId)return fail('This Gym’s free Class reroll has already been used.');
    const opened=require('./rebrand-acquisition').openPreGymClass(next,entry.playerId,'free',now);next=opened.game;
    next.classWindowLedger.entries[w.cursor].freeSessionId=opened.session.id;publish(next);
   }else{
    if(lifecycle.inspect(next.state,entry.playerId).status!=='active')return fail('Resolve the required Class replacement first.');
    entry.done=true;w.cursor++;next=prepareSeat(next,now);
   }
  }
  next.classWindowLedger.receipts.push({requestId:body.requestId,userId,fingerprint});
  return {ok:true,game:next};
 }catch(error){return fail(error.message);}
}
function snapshotConflict(game,next){
 if(!equal(game.state?.classWindow,next.classWindow)||Object.hasOwn(next,'classWindowLedger'))return 'Class preparation is server-owned.';
 const w=game.classWindowLedger;
 if(w?.status==='active'&&(key(next)!==w.gymKey||!equal(next.phaseState,game.state.phaseState)||next.currentPhase!==game.state.currentPhase))return 'Finish Class preparation before beginning normal play.';
 return '';
}
function gymEntry(game,next,now){
 const w=game.classWindowLedger;
 if(!w||require('./provisional-declaration-runtime').phaseFor(game.state)!=='start'||require('./provisional-declaration-runtime').phaseFor(next)==='start')return next;
 if(w.gymKey!==key(game.state))throw Error('Prepare Classes for this Gym before beginning normal play.');
 if(w.status!=='complete')throw Error('Finish Class preparation before beginning normal play.');
 if(key(next)!==w.gymKey)throw Error('Class preparation cannot skip a Gym.');
 return {...next,classStateByPlayerId:lifecycle.beginGym(game.state,now).classStateByPlayerId};
}
module.exports={execute,snapshotConflict,gymEntry};
