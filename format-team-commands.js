'use strict';
const equal=require('node:util').isDeepStrictEqual,authority=require('./room-authority'),rules=require('./server-team-rules'),roster=require('./team-rule-context'),life=require('./interaction-situation-lifecycle');
const key=s=>s.series+':G'+Number(s.gym);
const formats=(s,id)=>roster.partyFormats(s,id);
const open=roster.delayedLock;
const eventId=s=>'format-teams:'+key(s);
function selectionState(state,ids){return {...state,phaseState:{...state.phaseState,[key(state)]:{...state.phaseState[key(state)],battlePhase:{...state.phaseState[key(state)].battlePhase,formatFinalPlayers:ids}}}};}
const testing=require('./limit-testing');
function fromSlots(slots){return {slots:slots.map((s,i)=>({...s.setSnapshot,pokemonRecordId:s.pokemonRecordId,selectedBattleSpecies:s.selectedBattleSpecies,assignedBadgePoints:s.assignedBadgePoints,slotIndex:i}))};}
function finalSlots(state,playerId,team,ids){
 const selected=team.lockedSlots.filter(s=>s.pokemonRecordId && ids.includes(s.pokemonRecordId));
 if(!testing.active(state,playerId).length && !require('./perk-battle-choices').choice(state,playerId,'limit-testing'))return selected.map((s,slotIndex)=>({...s,slotIndex}));
 const blocked=new Set(testing.active(state,playerId).map(row=>row.slotIndex));
 const extra=selected.filter(s=>team.lockedSlots.indexOf(s)>=6);
 return Array.from({length:6},(_,slotIndex)=>{
   const slot=team.lockedSlots[slotIndex];
   const member=!blocked.has(slotIndex) && (selected.includes(slot)?slot:extra.shift());
   return member?{...member,slotIndex}:{slotIndex,pokemonRecordId:'',setSnapshot:{},assignedBadgePoints:0,selectedBattleSpecies:''};
 });
}
function latePoolSizeError(state,playerId,count){
 if(!formats(state,playerId).includes('late-registration'))return '';
 const gymLate=roster.gymPartyModifier(state,'late-registration');
 const minimum=testing.capacity(state,playerId,6),maximum=minimum+2;
 if(gymLate?count===maximum:count>=minimum&&count<=maximum)return '';
 const size=gymLate?'exactly '+(maximum===8?'eight':maximum):minimum+' to '+maximum;
 return 'Late Registration requires '+size+' Pokémon within the Badge budget.';
}
function latePoolLegal(state,playerId,team,now){
 const pool=team.lockedSlots.filter(s=>s.pokemonRecordId),vs=selectionState(state,[playerId]);
 const count=testing.capacity(state,playerId,6);
 function search(slots,start){if(slots.length===count)return rules.validateTeam(vs,playerId,fromSlots(finalSlots(state,playerId,team,slots.map(s=>s.pokemonRecordId))),Date.parse(now)).valid;
  for(let i=start;i<=pool.length-(count-slots.length);i++)if(search([...slots,pool[i]],i+1))return true;return false;}
 return !latePoolSizeError(state,playerId,pool.length)&&search([],0);
}
function readyForPreview(state,id){return open(state,id)||Boolean(state.battleTeams?.[key(state)]?.[id]?.locked&&state.battleTeams[key(state)][id].lockedSlots?.some(s=>s.pokemonRecordId));}
function selecting(p,stage){
 return stage==='counter-team'?p.counter:stage==='selection'&&p.kind&&!p.counter;
}
function pendingParticipant(r){
 return r.participants.find(p=>r.stage==='bench-boss'?p.benchBoss&&!r.benchDone.includes(p.playerId):
  r.stage==='free-agent'?p.freeAgent&&!r.freeAgentDone.includes(p.playerId):selecting(p,r.stage)&&!r.choices[p.playerId]);
}
function begin(game,now){
 const state=game.state,k=key(state),bench=id=>require("./perk-runtime").has(state,id,"bench-boss"),rows=state.players.filter(p=>bench(p.id)||formats(state,p.id).some(f=>['late-registration','open-roster','counter-team','free-agent'].includes(f)));
 if(!rows.length)return false;
 if(game.formatTeamLedger?.[k])throw Error('Format selections already started.');
 const participants=rows.map(p=>({playerId:p.id,counter:formats(state,p.id).includes('counter-team'),benchBoss:bench(p.id),kind:open(state,p.id)?'open-roster':formats(state,p.id).includes('late-registration')?'late-registration':'',freeAgent:formats(state,p.id).includes('free-agent')}));
 const jointAgency=Boolean(roster.gymPartyModifier(state,'free-agency'));
 const record={gymId:k,stage:participants.some(p=>selecting(p,'selection'))?'selection':participants.some(p=>p.counter)?'counter-team':participants.some(p=>p.freeAgent)?'free-agent':'bench-boss',participants,benchDone:[],choices:{},freeAgentDone:[],
  ...(jointAgency?{freeAgencyChoices:{}}:{}),receipts:[],startedAt:now};
 game.formatTeamLedger={...game.formatTeamLedger,[k]:record};state.battleTeams||={};state.battleTeams[k]||={};
 const first=pendingParticipant(record).playerId;
 const event={id:eventId(state),sourceType:'format-team-choice',actorPlayerId:first,status:'open',series:state.series,gym:state.gym,phase:'battle',title:'Finalize your Party',message:'Choose privately, then reveal together.',payload:{responsesAllowed:false},createdAt:now};
 life.syncActivity(event,{status:'awaitingRequiredChoice',actingPlayerId:first,requiredAction:'Finalize your Party.',blockingReason:'Complete Format choices before battling.'},{now});
 (state.interactionEvents||=[]).push(event);(game.activity||=[]).push(structuredClone(event));state.liveTable={...state.liveTable,currentPendingEventId:event.id};
 state.phaseState[k].battlePhase.formatSelectionPhase=record.stage;
 require('./perk-preview-curse').beforeCounter(game,record,event.id);
 return true;
}
function finish(game,record,now){
 const state=game.state,k=key(state),event=state.interactionEvents.find(e=>e.id===eventId(state));
 record.stage='completed';record.completedAt=now;state.phaseState[k].battlePhase.formatSelectionPhase='completed';
 if(event){life.markResolved(event,{}, {now});game.activity=(game.activity||[]).map(e=>e.id===event.id?structuredClone(event):e);if(state.liveTable?.currentPendingEventId===event.id)state.liveTable.currentPendingEventId='';}
 // Capture final Party identities only, after every optional replacement.
 const receipt=game.battlePreparationReceipts.find(r=>r.gymId===k&&!r.sourceEffectId);
 if(!receipt)throw Error('The authoritative preview receipt is missing.');
 for(const [id,team] of Object.entries(state.battleTeams[k]))testing.commit(state,id,team);
 Object.assign(receipt,require('./completed-battle-targets').capturePreviewReceipt(state,k));
 const foresight=require('./foresight-private').extendPreview(game,now);if(!foresight.ok)throw Error(foresight.error);
 const revenge=require('./revenge-evidence').capture(game,now);if(!revenge.ok)throw Error(revenge.error);
 require('./revenge-equipment').capture(game,now);
 require('./class-feed-flame-evidence').capture(game,now);
 for(const participant of record.participants)require('./class-school-of-fish').grant(game,participant.playerId,now,true);
}
function settle(game,record,now){
 const state=game.state,k=key(state);
 if(['selection','counter-team'].includes(record.stage)&&!pendingParticipant(record)){
  const counter=record.stage==='counter-team';
  // Validate all private submissions again before publishing any one of them.
  const ids=record.participants.filter(p=>selecting(p,record.stage)).map(p=>p.playerId);
  const finalIds=[...(state.phaseState[k].battlePhase.formatFinalPlayers||[]),...ids],validationState=selectionState(state,finalIds);
  for(const id of ids){const result=rules.validateTeam(validationState,id,fromSlots(record.choices[id].lockedSlots),Date.parse(now));if(!result.valid)throw Error('A private Party changed legality. Its Trainer must revise it before the joint reveal.');}
  state.phaseState[k].battlePhase.formatFinalPlayers=finalIds;
  for(const id of ids)require('./class-rival-infamy').lock(state,id,record.choices[id],state.battleTeams[k][id]);
  for(const id of ids)require('./class-protagonist-fame').lock(state,id,record.choices[id],state.battleTeams[k][id]);
  for(const id of ids)testing.commit(state,id,record.choices[id]);
  for(const id of ids){state.battleTeams[k][id]=record.choices[id];game.serverLockedTeams||={};game.serverLockedTeams[k]||=[];if(!game.serverLockedTeams[k].includes(id))game.serverLockedTeams[k].push(id);}
  // Open Roster's first real lock is delayed; rewards do not reopen Sabotage.
  for(const participant of record.participants.filter(p=>p.kind==='open-roster'&&ids.includes(p.playerId)))require('./class-flame-act').grant(game,participant.playerId,now);
  require('./team-preview-modifiers').captureScouting(game);
  rules.commitPreview(state,k,now,game,null,{previewItems:counter,onlyPlayers:ids});const reveals=require('./foresight-private').extendPreview(game,now);if(!reveals.ok)throw Error(reveals.error);record.stage=state.phaseState[k].battlePhase.formatSelectionPhase=!counter&&record.participants.some(p=>p.counter)?'counter-team':'free-agent';
 }
 if(record.stage==='free-agent'&&record.participants.filter(p=>p.freeAgent).every(p=>record.freeAgentDone.includes(p.playerId))){
  for(const [id,party] of Object.entries(record.freeAgencyChoices||{})){
   if(!rules.validateTeam(state,id,fromSlots(party.lockedSlots),Date.parse(now)).valid)
    throw Error('A private replacement changed legality. Its Trainer must update their choice before the joint reveal.');
   state.battleTeams[k][id]=party;
  }
  if(Object.keys(record.freeAgencyChoices||{}).length)rules.commitPreview(state,k,now,game);
  if(!record.participants.some(p=>p.benchBoss))return finish(game,record,now);
  record.stage=state.phaseState[k].battlePhase.formatSelectionPhase='bench-boss';
 }
 if(record.stage==='bench-boss'&&!pendingParticipant(record)){
  finish(game,record,now);
 }
}
// Fork only the mutable current-Gym boundary. History, undo archives, prior
// Gyms and unrelated private records retain their existing storage references.
function fork(game){
 const state=game.state,k=key(state);
 return {...game,state:{...state,players:state.players.map(p=>({...p,inventory:[...(p.inventory||[])]})),pokemonRecords:(state.pokemonRecords||[]).map(p=>({...p})),
  secretRentals:structuredClone(state.secretRentals||{}),classStateByPlayerId:structuredClone(state.classStateByPlayerId||{}),moneyLedger:[...(state.moneyLedger||[])],
  actionServiceSessions:(state.actionServiceSessions||[]).map(s=>s.rental?structuredClone(s):s),
  battleTeams:{...state.battleTeams,[k]:structuredClone(state.battleTeams?.[k]||{})},phaseState:{...state.phaseState,[k]:structuredClone(state.phaseState[k])},
  interactionEvents:(state.interactionEvents||[]).map(e=>e.id===eventId(state)?structuredClone(e):e),liveTable:{...state.liveTable},log:[...(state.log||[])],battleRevealGrants:[...(state.battleRevealGrants||[])]},
  playerTeamReceipts:[...(game.playerTeamReceipts||[])],paydayPaymentReceipts:[...(game.paydayPaymentReceipts||[])],formatTeamLedger:{...game.formatTeamLedger,[k]:structuredClone(game.formatTeamLedger[k])},
  serverLockedTeams:{...game.serverLockedTeams,[k]:[...(game.serverLockedTeams?.[k]||[])]},
  battlePreparationReceipts:(game.battlePreparationReceipts||[]).map(r=>r.gymId===k?structuredClone(r):r),
  privateGameplayRecords:(game.privateGameplayRecords||[]).map(r=>['foresight-submitted-sets','revenge-equipment'].includes(r.kind)&&r.gymId===k?structuredClone(r):r),
  activity:[...(game.activity||[])],roomHistory:[...(game.roomHistory||[])]};
}
function execute(game,userId,c,now){
 const fail=(error,status=409)=>({ok:false,status,error});
 if(!userId)return fail('Sign in to choose your Party.',401);
 if(!authority.controlledTrainerIds(game,userId).includes(c.playerId))return fail('This Trainer is not assigned to your account.',403);
 if(!['format-party','format-free-agent','format-keep-party'].includes(c.command)||typeof c.requestId!=='string'||!c.requestId||c.requestId.length>160)return fail('Invalid Format choice.',400);
 const state=game.state,k=key(state),record=game.formatTeamLedger?.[k],participant=record?.participants.find(p=>p.playerId===c.playerId);
 if(!participant)return fail('No Format choice is available.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.buildId||'',c.pokemonIds||[],...(c.hiddenIds?[c.hiddenIds]:[])]);
 const prior=record.receipts.find(r=>r.userId===userId&&r.requestId===c.requestId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
 if(c.expectedVersion!==game.version||state.phaseState[k]?.currentPhase!=='battle'||state.phaseState[k]?.battlePhase?.substep!=='teamPreview')return fail('Refresh the current Team Preview.');
 if(record.stage==='preview-curses'||state.phaseState[k].battlePhase.revisionWindows?.some(w=>w.status==='open'))return fail('Finish Preview Curses and repairs before submitting a Party.');
 if((state.interactionEvents||[]).some(e=>e.id!==eventId(state)&&life.isBlocking(e)))return fail('Finish the pending response first.');
 try{
  const next=fork(game),r=next.formatTeamLedger[k],s=next.state;let prepared;
  if(c.command==='format-party'){
   if(!selecting(participant,r.stage)||participant.counter&&r.choices[c.playerId])throw Error('Private Party selection has ended.');
   const vs=selectionState(s,r.participants.filter(p=>p.kind).map(p=>p.playerId));
   if(participant.kind==='late-registration'){
    const pool=s.battleTeams[k][c.playerId].lockedSlots.filter(s=>s.pokemonRecordId),ids=c.pokemonIds;
    const count=testing.capacity(s,c.playerId,6);
    if(!Array.isArray(ids)||ids.length!==count||new Set(ids).size!==count||ids.some(id=>!pool.some(p=>p.pokemonRecordId===id)))throw Error('Choose '+count+' distinct Pokémon from your locked preview pool.');
    // Keep the locked order and frozen sets; this is selection, not set editing.
    const slots=finalSlots(s,c.playerId,s.battleTeams[k][c.playerId],ids);
    const valid=rules.validateTeam(vs,c.playerId,fromSlots(slots),Date.parse(now));if(!valid.valid)throw Error(valid.issues.filter(i=>i.severity==='error').map(i=>i.message).join(' '));
    prepared={...s.battleTeams[k][c.playerId],lockedSlots:slots.map((slot,i)=>({...slot,slotIndex:i})),selected:slots.map(p=>p.pokemonRecordId),badgeBoosts:slots.map(p=>p.assignedBadgePoints),selectedBattleSpecies:slots.map(p=>p.selectedBattleSpecies)};
   }else {
    prepared=prepareBuild(vs,c.playerId,c.buildId,now);
    if(participant.counter){
     const error=require('./open-preparation-authority').teamLockError(game,c.playerId,fromSlots(prepared.lockedSlots));
     if(error)throw Error(error);
    }
    const revealError=require('./perk-team-reveals').lockError(game,c.playerId,prepared);
    if(revealError)throw Error(revealError);
    const trainingError=require('./class-sketch-training').lockError(s,c.playerId,prepared);
    if(trainingError)throw Error(trainingError);
   }
   if(participant.counter&&require('./team-preview-modifiers').partialSource(s)){
    const preview=require('./team-preview-modifiers'),ids=c.hiddenIds??[];
    if(!preview.validChoice(prepared.lockedSlots,ids)||!preview.canHide(game,c.playerId,ids))throw Error('Hide up to two eligible members.');
    const saved=game.partialPreviewLedger?.[k],sourceId=preview.partialSource(s).id;
    next.partialPreviewLedger={...game.partialPreviewLedger,[k]:{sourceId,receipts:saved?.receipts||[],choices:{...saved?.choices,[c.playerId]:ids}}};
   }
   r.choices[c.playerId]=prepared;
  }else{
   const bench=r.stage==='bench-boss',joint=!bench&&r.freeAgencyChoices;
   const done=bench?r.benchDone:r.freeAgentDone;
   const saved=joint?.[c.playerId];
   const repair=saved&&!rules.validateTeam(s,c.playerId,fromSlots(saved.lockedSlots),Date.parse(now)).valid;
   const eligible=bench?participant.benchBoss:r.stage==='free-agent'&&participant.freeAgent;
   if(!eligible||done.includes(c.playerId)&&!repair)throw Error('This swap has already finished or is not ready.');
   const roar=require('./class-ancient-roar'),pending=r.roarPending?.[c.playerId];
   if(pending&&c.command!=='format-free-agent')throw Error('Finish the pending swap first.');
   if(c.command==='format-free-agent'){
    const old=s.battleTeams[k][c.playerId],a=old.lockedSlots.filter(p=>p.pokemonRecordId);
    prepared=prepareBuild(s,c.playerId,c.buildId,now,bench?a.length:undefined);
    const b=prepared.lockedSlots.filter(p=>p.pokemonRecordId);
    if(a.length!==b.length||a.filter(p=>!b.some(q=>q.pokemonRecordId===p.pokemonRecordId)).length!==1||b.filter(p=>!a.some(q=>q.pokemonRecordId===p.pokemonRecordId)).length!==1)throw Error((bench?'Bench Boss':'Free Agent')+' replaces exactly one Party member.');
    for(let i=0;i<a.length;i++)if(b.some(q=>q.pokemonRecordId===a[i].pokemonRecordId)&&!equal(fromSlots([a[i]]).slots[0],fromSlots([b[i]]).slots[0]))throw Error('Keep the other Party members, sets, order and Badge assignments unchanged.');
    const out=a.find(p=>!b.some(q=>q.pokemonRecordId===p.pokemonRecordId)).pokemonRecordId;
    const slot=b.find(p=>!a.some(q=>q.pokemonRecordId===p.pokemonRecordId));
    const index=prepared.lockedSlots.indexOf(slot);
    if(bench){
     if(!roster.activeRoster(s,c.playerId).some(p=>p.id===slot.pokemonRecordId))throw Error('Choose a replacement from your Active Roster.');
     if(old.lockedSlots[index]?.pokemonRecordId!==out||old.lockedSlots.some((p,i)=>i!==index&&p.pokemonRecordId!==prepared.lockedSlots[i]?.pokemonRecordId))throw Error('Replace the outgoing member in its original slot.');
     const error=require('./perk-team-reveals').lockError(game,c.playerId,prepared)||require('./class-sketch-training').lockError(s,c.playerId,prepared);
     if(error)throw Error(error);
     prepared.lockedSlots=prepared.lockedSlots.map((member,i)=>i===index?member:old.lockedSlots[i]);
     if(old.adaptiveConfiguration&&old.adaptiveConfiguration.pokemonRecordId!==out)prepared.adaptiveConfiguration=old.adaptiveConfiguration;
    }
    if(pending){
      const gate=roar.gate(game,pending.id,now);
      if(gate.error)throw Error(gate.error);
      if(pending.out!==out||index!==pending.index||slot.pokemonRecordId!==(gate.selected||pending.original)||
        Number(slot.assignedBadgePoints||0)!==pending.badges)throw Error('Keep the outgoing slot and Badges. Prepare the selected replacement.');
      delete r.roarPending[c.playerId];
    }else if(roar.stageFormat(next,r,c.playerId,out,slot,index,now)){
      require('./ancient-roar-format-undo').capture(game,next,c,true,now);
      r.receipts.push({userId,requestId:c.requestId,fingerprint,at:now});
      next.version++;next.updatedAt=now;
      return {ok:true,game:next};
    }
    require('./class-hexproof-breaker').recordFormatSwap(next,r,c.playerId,out);
    if(joint){
     prepared.lockedSlots=prepared.lockedSlots.map((slot,index)=>slot.pokemonRecordId===old.lockedSlots[index]?.pokemonRecordId?old.lockedSlots[index]:slot);
     const configuration=old.adaptiveConfiguration;
     if(configuration&&prepared.lockedSlots.some(slot=>slot.pokemonRecordId===configuration.pokemonRecordId))prepared.adaptiveConfiguration=configuration;
     r.freeAgencyChoices[c.playerId]=prepared;
    }else{
     for(const [index,slot] of prepared.lockedSlots.entries()){
      const previous=old.lockedSlots[index];
      if(previous?.pokemonRecordId===slot.pokemonRecordId&&Object.hasOwn(previous,'previewHeldItem'))slot.previewHeldItem=previous.previewHeldItem;
      if(previous?.pokemonRecordId===slot.pokemonRecordId&&previous.previewSheet)slot.previewSheet=previous.previewSheet;
     }
     const hidden=require('./team-preview-modifiers').partialChoices(game,k)[c.playerId];
     if(bench&&hidden?.includes(out)){
      const ledger=structuredClone(game.partialPreviewLedger[k]);
      ledger.choices[c.playerId]=hidden.map(id=>id===out?slot.pokemonRecordId:id);
      next.partialPreviewLedger={...game.partialPreviewLedger,[k]:ledger};
     }
     s.battleTeams[k][c.playerId]=prepared;rules.commitPreview(s,k,now,next,null,{onlyPlayers:[c.playerId]});
     const revealed=require('./foresight-private').extendPreview(next,now);if(!revealed.ok)throw Error(revealed.error);
    }
   }else if(joint){
    delete r.freeAgencyChoices[c.playerId];
    if(r.hexproofSwaps)delete r.hexproofSwaps[c.playerId];
   }
   if(!done.includes(c.playerId))done.push(c.playerId);
   if(bench)s.log.unshift({id:'bench-boss:'+k+':'+c.playerId,playerId:c.playerId,player:s.players.find(p=>p.id===c.playerId).name,
    series:s.series,gym:s.gym,timestamp:now,type:'battle-perk',category:'perks',action:'perk',item:c.command==='format-free-agent'?'Bench Boss · Confirmed one swap.':'Passed on Bench Boss.',undoable:false});
  }
  settle(next,r,now);
  if(r.stage!=='completed'){
   const pending=pendingParticipant(r);
   const event=s.interactionEvents.find(e=>e.id===eventId(s));if(pending&&event){event.actorPlayerId=pending.playerId;life.syncActivity(event,{status:'awaitingRequiredChoice',actingPlayerId:pending.playerId,requiredAction:'Finalize your Party.'},{now});next.activity=(next.activity||[]).map(e=>e.id===event.id?structuredClone(event):e);}
  }
  require('./perk-preview-curse').beforeCounter(next,r,eventId(s));
  require('./ancient-roar-format-undo').capture(game,next,c,false,now);
  r.receipts.push({userId,requestId:c.requestId,fingerprint,at:now});
  next.version=game.version+1;next.updatedAt=now;
  (next.roomHistory||=[]).push({id:'format-party:'+c.requestId,type:c.command,actorUserId:userId,playerId:c.playerId,gymId:k,createdAt:now});
  return {ok:true,game:next};
 }catch(e){return fail(e.message);}
}
function prepareBuild(state,playerId,buildId,now,count=testing.capacity(state,playerId,roster.teamSize(state,playerId))){
 const build=state.teambuilder?.buildsByPlayerId?.[playerId]?.find(b=>b.id===buildId);
 if(!build||state.teambuilder.activeBuildByPlayerId[playerId]!==buildId||build.series!==state.series||Number(build.gym)!==Number(state.gym))throw Error('Use your active draft for this Gym.');
 const showboat=require('./perk-showboat').draftError(state,playerId,build,true);
 if(showboat)throw Error(showboat);
 if(build.slots.filter(s=>s.pokemonRecordId).length!==count)throw Error('Fill every available Party slot.');
 const submission=rules.applySlotPerkCosts(state,playerId,build,Date.parse(now));
 const valid=rules.validateTeam(state,playerId,submission,Date.parse(now));if(!valid.valid)throw Error(valid.issues.filter(i=>i.severity==='error').map(i=>i.message).join(' '));
 const result=rules.buildLockedTeam(state,playerId,submission,now);if(!result.ok)throw Error(result.error);return result.team;
}
function view(game,userId){
 const state=game.state,r=game.formatTeamLedger?.[key(state)],owned=authority.controlledTrainerIds(game,userId);if(!r||r.stage==='preview-curses')return null;
 return {stage:r.stage,jointAgency:r.stage==='free-agent'&&Boolean(r.freeAgencyChoices),partial:r.stage==='counter-team'&&Boolean(require('./team-preview-modifiers').partialSource(state)),trainers:r.participants.map(p=>{
  const own=owned.includes(p.playerId),choice=r.stage==='free-agent'&&own&&r.freeAgencyChoices?.[p.playerId];
  const repair=choice&&!rules.validateTeam(state,p.playerId,fromSlots(choice.lockedSlots)).valid;
  const pending=own&&r.roarPending?.[p.playerId];
  const gate=pending&&require('./class-ancient-roar').gate(game,pending.id,new Date().toISOString());
  return {playerId:p.playerId,kind:p.kind,eligible:Boolean(selecting(p,r.stage)),freeAgent:r.stage==='bench-boss'?p.benchBoss:p.freeAgent,ready:Boolean(r.choices[p.playerId]),
   ...(pending?{roar:gate.error?{waiting:true}:{incoming:gate.selected||pending.original,slot:pending.index+1}}:{}),
   done:(r.stage==='bench-boss'?r.benchDone:r.freeAgentDone).includes(p.playerId)&&!repair,canChoose:own,...(own?{selected:(r.choices[p.playerId]?.selected||[]).filter(Boolean),
    pool:p.kind==='late-registration'?(state.battleTeams[key(state)][p.playerId]?.lockedSlots||[]).filter(s=>s.pokemonRecordId)
     .map(s=>({id:s.pokemonRecordId,name:s.selectedBattleSpecies||s.pokemonName})):[]}: {})};
 })};
}
function mayEditFreeAgent(game,playerId,now=Date.now()){
 const record=game.formatTeamLedger?.[key(game.state)];
 if(record?.stage==='bench-boss')return record.participants.some(p=>p.playerId===playerId&&p.benchBoss)&&!record.benchDone.includes(playerId);
 if(record?.stage!=='free-agent'||!record.participants.some(player=>player.playerId===playerId&&player.freeAgent))return false;
 if(!record.freeAgentDone.includes(playerId))return true;
 const pending=record.freeAgencyChoices?.[playerId];
 return Boolean(pending&&!rules.validateTeam(game.state,playerId,fromSlots(pending.lockedSlots),now).valid);
}
function snapshotConflict(game,next){
 if(Object.hasOwn(next,'formatTeamLedger'))return 'Format choices require server commands.';
 for(const id of new Set([...Object.keys(game.state?.phaseState||{}),...Object.keys(next.phaseState||{})]))for(const field of ['formatSelectionPhase','formatFinalPlayers','counterTeamPlayers','previewCurseOwners','previewCursePassed','previewCursesClosed'])if(!equal(game.state?.phaseState?.[id]?.battlePhase?.[field],next.phaseState?.[id]?.battlePhase?.[field]))return 'Format choices require server commands.';
 if(!game.state)return '';
 const k=key(game.state),r=game.formatTeamLedger?.[k];if(!r)return '';
 if(r.stage==='preview-curses')return key(next)===k&&next.phaseState?.[k]?.currentPhase==='battle'&&next.phaseState[k].battlePhase?.substep==='teamPreview'?'':'Finish Preview Curses before advancing.';
 if(r.stage!=='completed'&&next.interactionEvents?.find(e=>e.id===eventId(game.state))?.payload?.responsesAllowed!==false)return 'Format choices do not open response windows.';
 if(!equal(game.state.phaseState?.[k]?.battlePhase?.formatSelectionPhase,next.phaseState?.[k]?.battlePhase?.formatSelectionPhase)||!equal(game.state.phaseState?.[k]?.battlePhase?.formatFinalPlayers,next.phaseState?.[k]?.battlePhase?.formatFinalPlayers))return 'Format choices require server commands.';
 if(r.stage!=='completed'&&(key(next)!==k||next.phaseState?.[k]?.currentPhase!=='battle'||next.phaseState?.[k]?.battlePhase?.substep!=='teamPreview'||!life.isBlocking(next.interactionEvents?.find(e=>e.id===eventId(game.state)))||next.interactionEvents?.find(e=>e.id===eventId(game.state))?.sourceType!=='format-team-choice'||next.interactionEvents?.find(e=>e.id===eventId(game.state))?.actorPlayerId!==game.state.interactionEvents?.find(e=>e.id===eventId(game.state))?.actorPlayerId))return 'Finish Format choices before leaving Team Preview.';
 return '';
}
module.exports={latePoolSizeError,latePoolLegal,open,readyForPreview,begin,execute,view,mayEditFreeAgent,snapshotConflict,settle};
