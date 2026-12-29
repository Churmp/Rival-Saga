'use strict';
// Free Agency can publish several locked parties together. Record only the
// changed leaves of this preview transaction, outside public game state.
const {isDeepStrictEqual:equal}=require('node:util');
const {randomUUID}=require('node:crypto');
const at=(g,path)=>path.reduce((v,k)=>v?.[k],g);
function collect(changes,path,a,b){
  if(a===b)return;
  if(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){
    if(!Array.isArray(a)||a.length===b.length){
      for(const k of new Set([...Object.keys(a),...Object.keys(b)]))
        collect(changes,[...path,k],a[k],b[k]);
      return;
    }
  }
  changes.push({path,before:a,after:b});
}
function capture(game,next,c,stage,now){
  const s=next.state,gymId=s.series+':G'+Number(s.gym);
  const ledger=next.formatTeamLedger[gymId];
  const record=stage?ledger.roarPending[c.playerId]:game.formatTeamLedger[gymId].roarPending?.[c.playerId];
  // Include later confirmations in a joint reveal so the controller's
  // decision is never corrected underneath a published party.
  if(!record&&!ledger.roarRevisions?.length)return;
  const id=randomUUID();
  (ledger.roarRevisions||=[]).push(id);
  const changes=[];
  for(const key of ['state','activity','privateGameplayRecords','partialPreviewLedger','battlePreparationReceipts','serverLockedTeams','paydayPaymentReceipts','playerTeamReceipts']){
    if(key==='state'){
      for(const field of Object.keys(s)){
        if(field!=='log')collect(changes,[key,field],game.state[field],s[field]);
      }
    }else collect(changes,[key],game[key],next[key]);
  }
  const before=game.formatTeamLedger[gymId];
  for(const k of Object.keys(ledger)){
    if(k!=='receipts')collect(changes,['formatTeamLedger',gymId,k],before[k],ledger[k]);
  }
  const d={id,type:'undoRoarFormat',playerId:c.playerId,series:s.series,gym:s.gym,gymId,stage,
    swapId:record?.id,changes:JSON.parse(JSON.stringify(changes)),status:'available'};
  const store=game.undoFoundation||{decisions:[],receipts:[],requests:[]};
  next.undoFoundation={...store,decisions:[...store.decisions,d]};
  s.log.unshift({id,playerId:c.playerId,playerIds:[c.playerId],series:s.series,gym:s.gym,category:'classes',
    phase:'battle',action:'class',type:'ancient-roar',timestamp:now,undoable:true,
    item:before.stage==='bench-boss'?(stage?'Bench Boss · awaiting Ancient Roar':'Confirmed Bench Boss choice.'):
      stage?'Free Agent · awaiting Ancient Roar':'Confirmed Free Agent choice.'});
}
function reason(game,d){
  const s=game.state;
  if(s.series!==d.series||Number(s.gym)!==Number(d.gym)||s.phaseState?.[d.gymId]?.battlePhase?.substep!=='teamPreview'||
     game.formatTeamLedger?.[d.gymId]?.roarRevisions?.at(-1)!==d.id||
     require('./open-leads').record(game)||require('./short-match').record(game))
    return 'Undo later Team Preview decisions first.';
  if(d.stage&&require('./class-ancient-roar').actions(game,d.swapId).length)return 'Undo the Ancient Roar decision first.';
  for(const {path,after} of d.changes){
    const value=at(game,path);
    if(!equal(value,after)&&!(value&&typeof value==='object'&&equal(JSON.parse(JSON.stringify(value)),after)))
      return 'A later change depends on this Free Agent choice.';
  }
  return '';
}
function reverse(game,d){
  for(const {path,before} of d.changes){
    const parent=at(game,path.slice(0,-1)),key=path.at(-1);
    if(before===undefined)delete parent[key];
    else parent[key]=structuredClone(before);
  }
}
module.exports={capture,reason,reverse};
