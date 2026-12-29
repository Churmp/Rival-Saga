"use strict";
const equal=require('node:util').isDeepStrictEqual,authority=require('./room-authority'),lifecycle=require('./class-lifecycle');
const key=s=>`${s.series}:G${s.gym}`;
function canReroll(state,entry){
 return Boolean(entry && !entry.requiredSessionId && !entry.freeSessionId && [1,5].includes(Number(state.gym))
   && !require('./class-lock').reason(state,state.players.find(p=>p.id===entry.playerId)));
}
function skipIdle(state,w){
 while(w.cursor<w.entries.length){
   const entry=w.entries[w.cursor],status=lifecycle.inspect(state,entry.playerId).status;
   if(status!=='martyrdom-locked' && (status!=='active'||canReroll(state,entry)))break;
   entry.done=true;
   w.cursor++;
 }
}
// Older saves may already be midway through an all-Keep window. Never
// start a wheel or invent a decision receipt while loading a game.
function completeIdleWindow(game){
 const s=game.state,flow=s?.openingFlow,w=game.classWindowLedger;
 if(flow?.stage!=='pre-gym'||flow.gymKey!==key(s)||!s.players?.length||
    (s.classAcquisitions||[]).some(row=>row.status!=='completed'))return;
 const current=w?.gymKey===flow.gymKey;
 if(current?w.status!=='active':w&&w.status!=='complete')return;
 const candidate=current?{...w,entries:w.entries.map(row=>({...row}))}:
   {gymKey:flow.gymKey,cursor:0,entries:s.players.map(p=>({playerId:p.id})),receipts:w?.receipts||[]};
 skipIdle(s,candidate);
 if(candidate.cursor!==candidate.entries.length)return;
 candidate.status='complete';
 game.classWindowLedger=candidate;
 publish(game);
}
function publish(game){
 const w=game.classWindowLedger,entry=w.entries[w.cursor];
 game.state.classWindow={gymKey:w.gymKey,status:w.status,currentPlayerId:entry?.playerId||'',freeUsed:Boolean(entry?.freeSessionId),
   freeAvailable:[1,5].includes(Number(game.state.gym))&&!entry?.freeSessionId&&Boolean(entry)&&!require('./class-lock').reason(game.state,game.state.players.find(p=>p.id===entry.playerId)),
   position:w.cursor+1,total:w.entries.length};
}
function prepareSeat(game,now){
 const w=game.classWindowLedger;
 skipIdle(game.state,w);
 const entry=w.entries[w.cursor];
 if(!entry){w.status='complete';publish(game);return game;}
 const status=lifecycle.inspect(game.state,entry.playerId);
 const kind=status.status==='martyrdom-return'?'return':status.status==='unassigned'?'initial':status.status==='expiration-due'?'expiration':null;
 if(kind&&!entry.requiredSessionId){
   const opened=require('./rebrand-acquisition').openPreGymClass(game,entry.playerId,kind,now);game=opened.game;
   game.classWindowLedger.entries[game.classWindowLedger.cursor].requiredSessionId=opened.session.id;
 }
 publish(game);return game;
}
function finishWheel(game,session,now){
 const w=game.classWindowLedger,entry=w?.entries[w.cursor];
 if(session.status!=='completed'||w?.status!=='active'||!entry||
    ![entry.requiredSessionId,entry.freeSessionId].includes(session.id)||
    game.state.classAcquisitions.some(row=>row.status!=='completed'))return false;
 const prepared=prepareSeat(game,now);
 if(prepared!==game)Object.assign(game,prepared);
 return true;
}
function execute(game,userId,body,now){
 const fail=(reason,status=409)=>({ok:false,status,reason});
 if(!userId)return fail('Sign in to prepare Classes.',401);
 if(!['start','keep','free','recover'].includes(body.command)||typeof body.requestId!=='string'||!body.requestId||body.requestId.length>160)return fail('Invalid Class window command.',400);
 const delegated=body.hostDecision===true;
 if(delegated&&(authority.ownerId(game)!==userId||!['keep','free'].includes(body.command)))return fail('Only the current host can record this Class decision.',403);
 const fingerprint=JSON.stringify([body.command,body.gymKey,body.playerId||'',...(delegated?[true]:[]),...(body.command==='recover'?[body.className,body.obtainedSeries,body.obtainedGym,body.obtainedPhase,body.note]:[])]);
 const receipt=game.classHistoryRecoveryReceipts?.find(r=>r.requestId===body.requestId)||game.classWindowLedger?.receipts.find(r=>r.requestId===body.requestId);
 if(receipt)return receipt.userId===userId&&receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Class window request identity changed.');
 if(body.expectedVersion!==game.version||!Number.isInteger(body.expectedVersion))return fail('Refresh before continuing Class preparation.');
 if(body.gymKey!==key(game.state)||require('./provisional-declaration-runtime').phaseFor(game.state)!=='start')return fail('Class preparation requires the current pre-Gym window.');
 const opening=game.state.openingFlow;
 if(opening&&opening.gymKey===key(game.state)&&!['pre-gym','complete'].includes(opening.stage))return fail('Finish opening procedures before preparing Classes.');
 if((game.state.classAcquisitions||[]).some(s=>s.status!=='completed')||require('./provisional-declaration-runtime').blockingActivity(game.state,require('./interaction-situation-lifecycle').isBlocking))return fail('Finish the current Live Referee choice first.');
 try{
  let next=structuredClone(game),w=next.classWindowLedger;
  if(body.command==='recover'){
   if(authority.ownerId(game)!==userId)return fail('Only the host can recover Class history.',403);
   require('./class-history-manual').recover(next,userId,body,now);
   (next.classHistoryRecoveryReceipts||=[]).push({requestId:body.requestId,userId,fingerprint});
   return {ok:true,game:next};
  }
  if(body.command==='start'){
   if(authority.ownerId(game)!==userId)return fail('Only the host can open Class preparation.',403);
   if(w&&(w.gymKey===body.gymKey||w.status!=='complete'))return fail('Resume the existing Class window.');
   const recovery=require('./class-history-recovery').recover(next,now);next.state=recovery.state;
   const first=(game.state.seriesOrder||['Kanto'])[0];
   for(const p of next.state.players){const r=lifecycle.inspect(next.state,p.id);
    if(r.status==='recovery-required'||r.status==='unassigned'&&(game.state.series!==first||Number(game.state.gym)!==1))return fail(`${p.name||'Trainer'} needs verified Class history before this window can open.`);
   }
   const order=require('./opening-flow-commands').order(game.state).filter(id=>lifecycle.inspect(next.state,id).status!=='martyrdom-locked');
   next.classWindowLedger={gymKey:body.gymKey,status:'active',cursor:0,entries:order.map(playerId=>({playerId})),receipts:w?.receipts||[]};
   next=prepareSeat(next,now);
  }else{
   if(!w||w.gymKey!==body.gymKey||w.status!=='active')return fail('No active Class preparation window.');
   const entry=w.entries[w.cursor];
   if(body.playerId!==entry.playerId||!delegated&&!authority.gameplayTrainerIds(game,userId).includes(entry.playerId))return fail('Only the current Trainer can make this Class decision.',403);
   if(body.command==='free'){
    if(entry.requiredSessionId)return fail('Use the free reroll before locking in the required Class.');
    if(entry.freeSessionId)return fail('This Gym’s free Class reroll has already been used.');
    const opened=require('./rebrand-acquisition').openPreGymClass(next,entry.playerId,'free',now);next=opened.game;
    next.classWindowLedger.entries[w.cursor].freeSessionId=opened.session.id;publish(next);
   }else{
    if(lifecycle.inspect(next.state,entry.playerId).status!=='active')return fail('Resolve the required Class replacement first.');
    entry.done=true;w.cursor++;next=prepareSeat(next,now);
   }
  }
  next.classWindowLedger.receipts.push({requestId:body.requestId,userId,fingerprint});
  if(body.command!=='start'){
    require('./class-window-undo').capture(game,next,body.command,body.playerId,now);
    if(delegated){const entry=next.state.log.find(row=>row.id===next.undoFoundation.decisions.at(-1).id);if(entry)Object.assign(entry,{actorUserId:userId,hostDecision:true,item:`Host ${body.command==='keep'?'kept the Class':'used the free Class reroll'} for ${next.state.players.find(p=>p.id===body.playerId).name}.`});}
    require('./class-copy-customization').closeWindow(next,body.playerId,next.undoFoundation.decisions.at(-1).id);
  }
  return {ok:true,game:next};
 }catch(error){return fail(error.message);}
}
function snapshotConflict(game,next){
 const supplyConflict=require('./class-iron-ball-supply').conflict(game.state,next);
 if(supplyConflict)return supplyConflict;
 if(!equal(game.state?.classWindow,next.classWindow)||Object.hasOwn(next,'classWindowLedger'))return 'Class preparation is server-owned.';
 const promise=require('./class-partner-promise');
 if (!equal(promise.uses(game.state),promise.uses(next))) return 'Partner Promise uses require server resolution.';
 const type = require('./class-partner-replacement').sourceType;
 const events = state => (state?.interactionEvents || []).filter(e => e.sourceType === type);
 for (const id of new Set([...Object.keys(game.state?.classStateByPlayerId || {}), ...Object.keys(next.classStateByPlayerId || {})])) {
   const saved = game.state?.classStateByPlayerId?.[id], incoming = next.classStateByPlayerId?.[id];
   if (saved?.partnerPokemonId !== incoming?.partnerPokemonId || saved?.departedPartnerPokemonId !== incoming?.departedPartnerPokemonId) return 'Partner marks are server-owned.';
 }
 const originals = events(game.state);
 if (!equal(originals,events(next))) return 'Partner choices are server-owned.';
 if (originals.some(e=>e.status==='open') && (key(next)!==key(game.state) || require('./provisional-declaration-runtime').phaseFor(next)!=='action')) return 'Finish the Partner choice before advancing.';
 const w=game.classWindowLedger;
 if(w?.status==='active'&&(key(next)!==w.gymKey||!equal(next.phaseState,game.state.phaseState)||next.currentPhase!==game.state.currentPhase))return 'Finish Class preparation before beginning normal play.';
 return '';
}
function prepareGymEntry(game,next,now){
 const w=game.classWindowLedger;
 if(!game.state||require('./provisional-declaration-runtime').phaseFor(game.state)!=='start'||require('./provisional-declaration-runtime').phaseFor(next)==='start')return next;
 const identity=require('./modifier-identity-crisis');
 const enrollment=require('./modifier-open-enrollment');
 const doubleMajor=require('./modifier-double-major');
 if(!w&&game.state.players.some(p=>require('./class-lock').martyrdom(game.state,p.id)))throw Error('Prepare Classes after Martyrdom before beginning normal play.');
 if(!w){if(identity.active(game.state)||enrollment.active(game.state)||doubleMajor.active(game.state))throw Error('Finish Class preparation before temporary Classes are assigned.');return next;}
 if(w.gymKey!==key(game.state))throw Error('Prepare Classes for this Gym before beginning normal play.');
 if(w.status!=='complete')throw Error('Finish Class preparation before beginning normal play.');
 if(key(next)!==w.gymKey)throw Error('Class preparation cannot skip a Gym.');
 if(game.state.players.some(player=>!['active','martyrdom-locked'].includes(lifecycle.inspect(game.state,player.id).status)))throw Error('Resolve Class assignment, expiration or history recovery before beginning the Gym.');
 const opening=require('./opening-class-presence').prepare(game,now);
 if(opening!==game){game=opening;next={...next,classStateByPlayerId:game.state.classStateByPlayerId,openingClassPresenceExemptions:game.state.openingClassPresenceExemptions,log:[...(game.state.log||[]).filter(row=>!(next.log||[]).some(old=>old.id===row.id)),...(next.log||[])]};}
 const prepared=require('./temporary-career-counselor').enter(game,next,now);
 const aged={...prepared.state,classStateByPlayerId:lifecycle.beginGym(prepared.previous,now).classStateByPlayerId};
 const income=require('./class-rich-kid-lifecycle').beginGym(prepared.previous,aged,now);
 return require('./class-ace-presence').beginGym(prepared.previous,income,now);
}
function initializeActionOrder(state) {
  const timing = require('./provisional-declaration-runtime');
  if (!state?.players?.length || timing.phaseFor(state) !== 'action') return;
  const gym = timing.actionGymState(state, {create:true});
  if (gym.turnOrderPlayerIds?.length) return;
  const series = require('./gym-payment-calculation').regions.indexOf(state.series);
  gym.turnOrderPlayerIds = timing.placementOrder(state.players, series);
}
function gymEntry(game,next,now){
 const prepared = prepareGymEntry(game,next,now);
 const {phaseFor} = require('./provisional-declaration-runtime');
 if (game.state && phaseFor(game.state)==='start' && phaseFor(prepared)==='action') {
   const result = require('./class-partner-replacement').stage(prepared,now);
   const key = result.series+'-G'+Number(result.gym);
   const previous = result.actionPhaseState;
   const selections = {...previous?.selections};
   if (selections[key]) selections[key]={...selections[key]};
   const entered = {...result,actionPhaseState:{seriesTrackers:{},...previous,selections}};
   initializeActionOrder(entered);
   return entered;
 }
 return require('./class-iron-ball-supply').enter(game.state,prepared,now);
}
module.exports={completeIdleWindow,finishWheel,execute,snapshotConflict,gymEntry,initializeActionOrder};
