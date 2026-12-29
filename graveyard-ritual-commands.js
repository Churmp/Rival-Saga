"use strict";
const { randomUUID } = require("node:crypto");
const authority = require("./room-authority.js");
const contract = require("./token-effect-contract.js");
function execute(game,userId,command,now) {
  const fail = error => ({ok:false,status:409,error});
  if (!userId) return {ok:false,status:401,error:"Sign in to resolve a Ritual."};
  if (!authority.controlledTrainerIds(game,userId).includes(command.playerId)) return {ok:false,status:403,error:"This Trainer is not assigned to your account."};
  if (![command.requestId,command.sessionId,command.riteId].every(x=>typeof x === "string" && x.length && x.length<=160)
      || !Array.isArray(command.choices) || command.choices.length>2 || command.choices.some(choice=>!choice || typeof choice.curseId!=='string')
      || JSON.stringify(command.choices).length>8192) return fail("Choose the required Curse Token rewards.");
  const fingerprint = JSON.stringify([command.playerId,command.sessionId,command.riteId,command.choices]);
  const receipt = (game.graveyardRitualReceipts || []).find(r=>r.userId===userId && r.requestId===command.requestId);
  if (receipt) return receipt.fingerprint===fingerprint ? {ok:true,duplicate:true,game} : fail("Request ID already used for another Ritual.");
  if (command.expectedVersion!==game.version) return fail("The game changed. Refresh before resolving.");
  const next = structuredClone(game), state=next.state, gymId=`${state.series}:G${Number(state.gym)}`;
  const session=(state.actionServiceSessions || []).find(s=>s.id===command.sessionId && s.playerId===command.playerId && s.locationId==='graveyard'
    && s.series===state.series && Number(s.gym)===Number(state.gym) && s.status==='active');
  const visits=state.actionPhaseState?.selections?.[`${state.series}-G${Number(state.gym)}`]?.playerVisits?.[command.playerId] || [];
  if(session?.luckyRite?.stage==='comparing')return fail('Finish Lucky Break first.');
  const rite=session?.rites?.find(r=>r.id===command.riteId);
  const legacy=(state.interactionEvents || []).find(event=>event.id===session?.pendingEffectId && event.sourceType==='graveyard'
    && event.payload?.riteId===rite?.id && event.payload?.choice?.family==='curse-ritual' && !event.payload.graveyardApplied);
  if (state.phaseState?.[gymId]?.currentPhase!=='action' || !session || !session.sacrificeLocked
      || !visits.some(v=>v.id===session.actionVisitId && v.locationId==='graveyard' && !v.undone && !v.cancelled)
      || !rite || !(rite.status==='targets' || (rite.status==='awaiting-resolution' && legacy)) || rite.choice?.family!=='curse-ritual'
      || (session.pendingEffectId && !legacy)) return fail("This Ritual is not awaiting a choice in an active Graveyard visit.");
  const required=rite.choice.tier===3?2:1;
  if (command.choices.length!==required || new Set(command.choices.map(c=>c.curseId)).size!==required
    || command.choices.some(c=>!rite.curseOptions?.some(o=>o.id===c.curseId))) return fail("Select the required distinct revealed Curses.");
  const owner=state.players.find(player=>player.id===session.playerId);
  const results=[];
  for (const choice of command.choices) {
    const definition=contract.list.find(d=>d.id===choice.curseId && d.family==='Curse');
    if (!definition) return fail("Unknown Curse reward.");
    const token={id:randomUUID(),name:definition.name,type:'TOKEN',tokenType:'curse',category:'Curses',tier:'Curses',
      definitionId:definition.id,sourceType:'graveyard-ritual',sourceSessionId:session.id,sourceRiteId:rite.id,acquiredAt:now};
    (owner.inventory ||= []).push(token);
    results.push({curseId:choice.curseId,inventoryItemId:token.id,result:'awarded',summary:'Received '+definition.name+' Token.'});
  }
  rite.status='resolved';rite.resolvedAt=now;rite.resolutions=results;rite.selections=structuredClone(command.choices);
  if (legacy) {legacy.status='resolved';legacy.resolution='resolved';legacy.resolvedAt=now;legacy.payload.graveyardApplied=true;session.pendingEffectId='';}
  session.results.push(...results.map(r=>`Curse Ritual: ${r.summary}`));
  (state.log ||= []).unshift({id:randomUUID(),timestamp:now,series:state.series,gym:state.gym,phase:'action',action:'graveyard',
    playerId:session.playerId,type:'graveyard-ritual',item:results.map(r=>r.summary).join(' '),undoable:false,actionServiceSessionId:session.id});
  (next.graveyardRitualReceipts ||= []).push({userId,requestId:command.requestId,fingerprint});
  require("./graveyard-ritual-undo.js").capture(game, next, state.log[0], rite.id);
  next.version+=1;next.updatedAt=now;
  next.graveyardRitualUndo={userId,playerId:command.playerId,riteId:rite.id,version:next.version,state:structuredClone(game.state),records:structuredClone(game.privateGameplayRecords || [])};
  return {ok:true,duplicate:false,game:next};
}
function undo(game,userId,command,now) {
  const saved=game.graveyardRitualUndo;
  if (!require("./undo-authority.js").canUndo(game,userId)) return {ok:false,status:403,error:'Only the room host can undo this Ritual.'};
  if (typeof command.requestId!=='string' || !command.requestId || command.requestId.length>160) return {ok:false,status:400,error:'An undo request ID is required.'};
  const fingerprint=JSON.stringify(['undo',command.playerId]);
  const receipt=(game.graveyardRitualReceipts || []).find(r=>r.userId===userId && r.requestId===command.requestId);
  if (receipt) return receipt.fingerprint===fingerprint ? {ok:true,duplicate:true,game} : {ok:false,status:409,error:'Request ID already used.'};
  if (!saved || saved.playerId!==command.playerId || saved.version!==game.version || command.expectedVersion!==game.version)
    return {ok:false,status:409,error:'Only the latest Ritual can be undone, before any later game change.'};
  const next=structuredClone(game);
  next.state=structuredClone(saved.state);next.privateGameplayRecords=structuredClone(saved.records);
  const retainedIds=new Set((next.state.log || []).map(entry=>entry.id));
  const reversed=(game.state.log || []).filter(entry=>!retainedIds.has(entry.id)).map(entry=>({...structuredClone(entry),undone:true,undoneBy:userId,undoneAt:now}));
  next.state.log=[{id:randomUUID(),timestamp:now,series:next.state.series,gym:next.state.gym,type:'undo-review',action:'undo-review',category:'other',
    actorUserId:userId,linkedDecisionId:reversed[0]?.id || '',item:'Host undid a Ritual reward',undoable:false},...reversed,...(next.state.log || [])];
  // A new resolution must get a new request identity after undo.
  next.graveyardRitualReceipts=(next.graveyardRitualReceipts || []).filter(r=>!JSON.parse(r.fingerprint).includes(saved.riteId));
  next.graveyardRitualReceipts.push({userId,requestId:command.requestId,fingerprint});
  for (const d of next.undoFoundation?.decisions || []) if (reversed.some(e => e.id === d.id)) d.status="undone";
  delete next.graveyardRitualUndo;next.version+=1;next.updatedAt=now;
  return {ok:true,duplicate:false,game:next};
}
module.exports={execute,undo};
