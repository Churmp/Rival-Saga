'use strict';
const {randomUUID}=require('node:crypto');
const team=require('./team-rule-context');
const gym=s=>s.series+':G'+Number(s.gym);
const ability='sailor.smuggled-technique';

// Only the original, authoritative submission can trigger the performance.
// Neither the public log nor a saved draft is proof of a committed technique.
function record(game,id,logId,before){
  const s=game.state;
  if(!s.battleTeams[gym(s)][id].smuggledTechnique||active(before,id))return;
  const source=require('./class-ability-source').forAbility(before.state,id,ability);
  const receipt=game.playerTeamReceipts.at(-1);
  if(source?.roleId){
    // The private Team Lock receipt owns the spend. Do not disclose a technique
    // in the public submission log or give it a separate mid-battle undo.
    const declaration={id:'smuggled:'+logId};
    require('./class-actor-roles').commit(before,game,id,ability,declaration);
    receipt.smuggledRole=declaration;
  }else if(source?.record)receipt.smuggledOrigin={playerId:id,gymKey:gym(s),logId};
}
function origin(game,log){
  if(log?.type!=='battle-team'||log.undone)return;
  const s=game.state,key=gym(s),id=log.playerIds?.[0];
  const locked=s.battleTeams?.[key]?.[id];
  if(!id||!locked?.locked||!locked.smuggledTechnique||!game.serverLockedTeams?.[key]?.includes(id))return;
  const source=game.playerTeamReceipts?.findLast(r=>r.smuggledOrigin?.logId===log.id)?.smuggledOrigin;
  if(source?.playerId===id&&source.gymKey===key)return id;
}
function awaitingLock(game,id){
  const s=game.state,key=gym(s);
  const phase=s.phaseState?.[key];
  return phase?.currentPhase==='battle'&&['teamPreparation','teamSubmissionLock','teamLock'].includes(phase.battlePhase?.substep||'teamPreparation')
    &&!s.battleTeams?.[key]?.[id]?.locked&&!game.serverLockedTeams?.[key]?.includes(id)
    &&!require('./format-team-commands').open(s,id);
}
function active(game,id){
  if(!awaitingLock(game,id))return false;
  const d=game.undoFoundation?.decisions?.findLast(r=>r.type==='undoTeamPreparationCopy'&&r.playerId===id&&
    r.status==='available'&&r.quickChange?.gymKey===gym(game.state));
  return !!d&&!!require('./class-actor-performances').pendingSource(game,d.quickChange,id,ability);
}
function eligible(game,id){
  // Start a new copy only during Team Building. An accepted one also works
  // during the subsequent submission step until this owner's team locks.
  if(!require('./perk-battle-choices').teamBuilding(game.state,id)||!awaitingLock(game,id)||
    active(game,id)||require('./class-ability-source').forNative(game.state,id,ability)?.record)return false;
  const s=team.withSmuggledCopy(game.state,id),player=s.players.find(p=>p.id===id);
  const mon=team.battleRoster(s,id).find(p=>p.id);
  return !!mon&&player.inventory?.some(i=>i.id&&typeof i.name==='string'&&team.smuggledAccess(s,player,mon,
    {pokemonRecordId:mon.id,item:i.name,itemInventoryItemId:i.id}));
}
function commit(game,copy,now){
  const s=game.state,id=randomUUID(),playerId=copy.playerId;
  const d={id,type:'undoTeamPreparationCopy',status:'available',series:s.series,gym:s.gym,playerId,quickChange:copy};
  const log={id,action:'battle',category:'pokemon',type:'team-preparation',playerIds:[playerId],
    series:s.series,gym:s.gym,phase:'battle',timestamp:now,undoable:true,item:'Made a private Team Building choice.'};
  const store=game.undoFoundation||{decisions:[],requests:[],receipts:[]};
  return {ok:true,game:{...game,updatedAt:now,version:game.version+1,
    state:{...s,log:[log,...s.log]},undoFoundation:{...store,decisions:[...store.decisions,d]}}};
}
function reason(game,d){
  return gym(game.state)===d.quickChange.gymKey&&awaitingLock(game,d.playerId)?'':
    'This private choice can only be undone before Team Lock.';
}
function submissionState(game,id){
  return active(game,id)?team.withSmuggledCopy(game.state,id):game.state;
}
module.exports={record,origin,active,eligible,commit,reason,submissionState};
