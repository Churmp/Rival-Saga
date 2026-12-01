'use strict';
const equal=require('node:util').isDeepStrictEqual,authority=require('./room-authority'),rules=require('./server-team-rules'),roster=require('./team-rule-context'),life=require('./interaction-situation-lifecycle');
const key=s=>s.series+':G'+Number(s.gym);
const formats=(s,id)=>roster.partyFormats(s,id);
const open=(s,id)=>formats(s,id).includes('open-roster');
const eventId=s=>'format-teams:'+key(s);
function selectionState(state,ids){return {...state,phaseState:{...state.phaseState,[key(state)]:{...state.phaseState[key(state)],battlePhase:{...state.phaseState[key(state)].battlePhase,formatFinalPlayers:ids}}}};}
function fromSlots(slots){return {slots:slots.filter(s=>s.pokemonRecordId).map((s,i)=>({...s.setSnapshot,pokemonRecordId:s.pokemonRecordId,selectedBattleSpecies:s.selectedBattleSpecies,assignedBadgePoints:s.assignedBadgePoints,slotIndex:i}))};}
function latePoolLegal(state,playerId,team,now){
 const pool=team.lockedSlots.filter(s=>s.pokemonRecordId),vs=selectionState(state,[playerId]);
 function search(slots,start){if(slots.length===6)return rules.validateTeam(vs,playerId,fromSlots(slots),Date.parse(now)).valid;
  for(let i=start;i<=pool.length-(6-slots.length);i++)if(search([...slots,pool[i]],i+1))return true;return false;}
 return pool.length>=6&&pool.length<=8&&search([],0);
}
function readyForPreview(state,id){return open(state,id)||Boolean(state.battleTeams?.[key(state)]?.[id]?.locked&&state.battleTeams[key(state)][id].lockedSlots?.some(s=>s.pokemonRecordId));}
function begin(game,now){
 const state=game.state,k=key(state),rows=state.players.filter(p=>formats(state,p.id).some(f=>['late-registration','open-roster','free-agent'].includes(f)));
 if(!rows.length)return false;
 if(game.formatTeamLedger?.[k])throw Error('Format selections already started.');
 const participants=rows.map(p=>({playerId:p.id,kind:open(state,p.id)?'open-roster':formats(state,p.id).includes('late-registration')?'late-registration':'',freeAgent:formats(state,p.id).includes('free-agent')}));
 const record={gymId:k,stage:participants.some(p=>p.kind)?'selection':'free-agent',participants,choices:{},freeAgentDone:[],receipts:[],startedAt:now};
 game.formatTeamLedger={...game.formatTeamLedger,[k]:record};state.battleTeams||={};state.battleTeams[k]||={};
 const event={id:eventId(state),sourceType:'format-team-choice',actorPlayerId:rows[0].id,status:'open',series:state.series,gym:state.gym,phase:'battle',title:'Finalize your Party',message:'Choose privately, then reveal together.',payload:{responsesAllowed:false},createdAt:now};
 life.syncActivity(event,{status:'awaitingRequiredChoice',actingPlayerId:rows[0].id,requiredAction:'Finalize your Party.',blockingReason:'Complete Format choices before battling.'},{now});
 (state.interactionEvents||=[]).push(event);(game.activity||=[]).push(structuredClone(event));state.liveTable={...state.liveTable,currentPendingEventId:event.id};
 state.phaseState[k].battlePhase.formatSelectionPhase=record.stage;
 return true;
}
function finish(game,record,now){
 const state=game.state,k=key(state),event=state.interactionEvents.find(e=>e.id===eventId(state));
 record.stage='completed';record.completedAt=now;state.phaseState[k].battlePhase.formatSelectionPhase='completed';
 if(event){life.markResolved(event,{}, {now});game.activity=(game.activity||[]).map(e=>e.id===event.id?structuredClone(event):e);if(state.liveTable?.currentPendingEventId===event.id)state.liveTable.currentPendingEventId='';}
 // Capture final Party identities only, after every optional replacement.
 const receipt=game.battlePreparationReceipts.find(r=>r.gymId===k&&!r.sourceEffectId);
 if(!receipt)throw Error('The authoritative preview receipt is missing.');
 receipt.broughtPokemonByPlayer=require('./completed-battle-targets').capturePreview(state,k);
 const foresight=require('./foresight-private').extendPreview(game,now);if(!foresight.ok)throw Error(foresight.error);
 const revenge=require('./revenge-evidence').capture(game,now);if(!revenge.ok)throw Error(revenge.error);
 require('./revenge-equipment').capture(game,now);
}
function settle(game,record,now){
 const state=game.state,k=key(state);
 if(record.stage==='selection'&&record.participants.filter(p=>p.kind).every(p=>record.choices[p.playerId])){
  // Validate all private submissions again before publishing any one of them.
  const ids=record.participants.filter(p=>p.kind).map(p=>p.playerId),validationState=selectionState(state,ids);
  for(const id of ids){const result=rules.validateTeam(validationState,id,fromSlots(record.choices[id].lockedSlots),Date.parse(now));if(!result.valid)throw Error('A private Party changed legality. Its Trainer must revise it before the joint reveal.');}
  state.phaseState[k].battlePhase.formatFinalPlayers=ids;
  for(const id of ids){state.battleTeams[k][id]=record.choices[id];game.serverLockedTeams||={};game.serverLockedTeams[k]||=[];if(!game.serverLockedTeams[k].includes(id))game.serverLockedTeams[k].push(id);}
  rules.commitPreview(state,k,now);const reveals=require('./foresight-private').extendPreview(game,now);if(!reveals.ok)throw Error(reveals.error);record.stage='free-agent';state.phaseState[k].battlePhase.formatSelectionPhase='free-agent';
 }
 if(record.stage==='free-agent'&&record.participants.filter(p=>p.freeAgent).every(p=>record.freeAgentDone.includes(p.playerId)))finish(game,record,now);
}
// Fork only the mutable current-Gym boundary. History, undo archives, prior
// Gyms and unrelated private records retain their existing storage references.
function fork(game){
 const state=game.state,k=key(state);
 return {...game,state:{...state,players:state.players.map(p=>({...p})),pokemonRecords:(state.pokemonRecords||[]).map(p=>({...p})),
  actionServiceSessions:(state.actionServiceSessions||[]).map(s=>s.rental?structuredClone(s):s),
  battleTeams:{...state.battleTeams,[k]:structuredClone(state.battleTeams?.[k]||{})},phaseState:{...state.phaseState,[k]:structuredClone(state.phaseState[k])},
  interactionEvents:(state.interactionEvents||[]).map(e=>e.id===eventId(state)?structuredClone(e):e),liveTable:{...state.liveTable},log:[...(state.log||[])],battleRevealGrants:[...(state.battleRevealGrants||[])]},
  formatTeamLedger:{...game.formatTeamLedger,[k]:structuredClone(game.formatTeamLedger[k])},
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
 const fingerprint=JSON.stringify([c.command,c.playerId,c.buildId||'',c.pokemonIds||[]]);
 const prior=record.receipts.find(r=>r.userId===userId&&r.requestId===c.requestId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
 if(c.expectedVersion!==game.version||state.phaseState[k]?.currentPhase!=='battle'||state.phaseState[k]?.battlePhase?.substep!=='teamPreview')return fail('Refresh the current Team Preview.');
 if((state.interactionEvents||[]).some(e=>e.id!==eventId(state)&&life.isBlocking(e)))return fail('Finish the pending response first.');
 try{
  const next=fork(game),r=next.formatTeamLedger[k],s=next.state;let prepared;
  if(c.command==='format-party'){
   if(r.stage!=='selection'||!participant.kind)throw Error('Private Party selection has ended.');
   const vs=selectionState(s,r.participants.filter(p=>p.kind).map(p=>p.playerId));
   if(participant.kind==='late-registration'){
    const pool=s.battleTeams[k][c.playerId].lockedSlots.filter(s=>s.pokemonRecordId),ids=c.pokemonIds;
    if(!Array.isArray(ids)||ids.length!==6||new Set(ids).size!==6||ids.some(id=>!pool.some(p=>p.pokemonRecordId===id)))throw Error('Choose six distinct Pokémon from your locked preview pool.');
    // Keep the locked order and frozen sets; this is selection, not set editing.
    const slots=pool.filter(p=>ids.includes(p.pokemonRecordId));
    const valid=rules.validateTeam(vs,c.playerId,fromSlots(slots),Date.parse(now));if(!valid.valid)throw Error(valid.issues.filter(i=>i.severity==='error').map(i=>i.message).join(' '));
    prepared={...s.battleTeams[k][c.playerId],lockedSlots:slots.map((slot,i)=>({...slot,slotIndex:i})),selected:slots.map(p=>p.pokemonRecordId),badgeBoosts:slots.map(p=>p.assignedBadgePoints),selectedBattleSpecies:slots.map(p=>p.selectedBattleSpecies)};
   }else prepared=prepareBuild(vs,c.playerId,c.buildId,now);
   r.choices[c.playerId]=prepared;
  }else{
   if(r.stage!=='free-agent'||!participant.freeAgent||r.freeAgentDone.includes(c.playerId))throw Error('Free Agent has already finished or is not ready.');
   if(c.command==='format-free-agent'){
    prepared=prepareBuild(s,c.playerId,c.buildId,now);
    const old=s.battleTeams[k][c.playerId],a=old.lockedSlots.filter(p=>p.pokemonRecordId),b=prepared.lockedSlots.filter(p=>p.pokemonRecordId);
    if(a.length!==b.length||a.filter(p=>!b.some(q=>q.pokemonRecordId===p.pokemonRecordId)).length!==1||b.filter(p=>!a.some(q=>q.pokemonRecordId===p.pokemonRecordId)).length!==1)throw Error('Free Agent replaces exactly one Party member.');
    for(let i=0;i<a.length;i++)if(b.some(q=>q.pokemonRecordId===a[i].pokemonRecordId)&&!equal(fromSlots([a[i]]).slots[0],fromSlots([b[i]]).slots[0]))throw Error('Keep the other Party members, sets, order and Badge assignments unchanged.');
    s.battleTeams[k][c.playerId]=prepared;rules.commitPreview(s,k,now);
    const revealed=require('./foresight-private').extendPreview(next,now);if(!revealed.ok)throw Error(revealed.error);
   }
   r.freeAgentDone.push(c.playerId);
  }
  settle(next,r,now);
  if(r.stage!=='completed'){
   const pending=r.participants.find(p=>r.stage==='selection'?p.kind&&!r.choices[p.playerId]:p.freeAgent&&!r.freeAgentDone.includes(p.playerId));
   const event=s.interactionEvents.find(e=>e.id===eventId(s));if(pending&&event){event.actorPlayerId=pending.playerId;life.syncActivity(event,{status:'awaitingRequiredChoice',actingPlayerId:pending.playerId,requiredAction:'Finalize your Party.'},{now});next.activity=(next.activity||[]).map(e=>e.id===event.id?structuredClone(event):e);}
  }
  r.receipts.push({userId,requestId:c.requestId,fingerprint,at:now});
  next.version=game.version+1;next.updatedAt=now;
  (next.roomHistory||=[]).push({id:'format-party:'+c.requestId,type:c.command,actorUserId:userId,playerId:c.playerId,gymId:k,createdAt:now});
  return {ok:true,game:next};
 }catch(e){return fail(e.message);}
}
function prepareBuild(state,playerId,buildId,now){
 const build=state.teambuilder?.buildsByPlayerId?.[playerId]?.find(b=>b.id===buildId);
 if(!build||state.teambuilder.activeBuildByPlayerId[playerId]!==buildId||build.series!==state.series||Number(build.gym)!==Number(state.gym))throw Error('Use your active draft for this Gym.');
 if(build.slots.filter(s=>s.pokemonRecordId).length!==roster.teamSize(state,playerId))throw Error('Fill every required Party slot.');
 const valid=rules.validateTeam(state,playerId,build,Date.parse(now));if(!valid.valid)throw Error(valid.issues.filter(i=>i.severity==='error').map(i=>i.message).join(' '));
 const result=rules.buildLockedTeam(state,playerId,build,now);if(!result.ok)throw Error(result.error);return result.team;
}
function view(game,userId){
 const state=game.state,r=game.formatTeamLedger?.[key(state)],owned=authority.controlledTrainerIds(game,userId);if(!r)return null;
 return {stage:r.stage,trainers:r.participants.map(p=>({playerId:p.playerId,kind:p.kind,freeAgent:p.freeAgent,ready:Boolean(r.choices[p.playerId]),done:r.freeAgentDone.includes(p.playerId),canChoose:owned.includes(p.playerId),...(owned.includes(p.playerId)?{selected:r.choices[p.playerId]?.selected||[],pool:p.kind==='late-registration'?(state.battleTeams[key(state)][p.playerId]?.lockedSlots||[]).filter(s=>s.pokemonRecordId).map(s=>({id:s.pokemonRecordId,name:s.selectedBattleSpecies||s.pokemonName})):[]}: {})}))};
}
function snapshotConflict(game,next){
 for(const id of new Set([...Object.keys(game.state.phaseState||{}),...Object.keys(next.phaseState||{})]))for(const field of ['formatSelectionPhase','formatFinalPlayers'])if(!equal(game.state.phaseState?.[id]?.battlePhase?.[field],next.phaseState?.[id]?.battlePhase?.[field]))return 'Format choices require server commands.';
 const k=key(game.state),r=game.formatTeamLedger?.[k];if(!r)return '';
 if(r.stage!=='completed'&&next.interactionEvents?.find(e=>e.id===eventId(game.state))?.payload?.responsesAllowed!==false)return 'Format choices do not open response windows.';
 if(!equal(game.state.phaseState?.[k]?.battlePhase?.formatSelectionPhase,next.phaseState?.[k]?.battlePhase?.formatSelectionPhase)||!equal(game.state.phaseState?.[k]?.battlePhase?.formatFinalPlayers,next.phaseState?.[k]?.battlePhase?.formatFinalPlayers))return 'Format choices require server commands.';
 if(r.stage!=='completed'&&(key(next)!==k||next.phaseState?.[k]?.currentPhase!=='battle'||next.phaseState?.[k]?.battlePhase?.substep!=='teamPreview'||!life.isBlocking(next.interactionEvents?.find(e=>e.id===eventId(game.state)))||next.interactionEvents?.find(e=>e.id===eventId(game.state))?.sourceType!=='format-team-choice'||next.interactionEvents?.find(e=>e.id===eventId(game.state))?.actorPlayerId!==game.state.interactionEvents?.find(e=>e.id===eventId(game.state))?.actorPlayerId))return 'Finish Format choices before leaving Team Preview.';
 return '';
}
module.exports={latePoolLegal,open,readyForPreview,begin,execute,view,snapshotConflict,settle};
