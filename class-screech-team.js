'use strict';
// Team Building sources share Screech's declaration, response and private choice.
const equal=require('node:util').isDeepStrictEqual;
const format=require('./post-roll-format-replacement');
const drafts=require('./modifier-battle-drafts');
const runtime=require('./victory-road-runtime');
const isFormat=ref=>ref.kind==='format-replacement';
const label=ref=>isFormat(ref)?'Format replacement':ref.modifierId==='move-draft'?'Move Draft':'Ability Draft';
function read(game,ref){
  if(!isFormat(ref))return drafts.pendingReroll(game,ref);
  const value=format.read(game,ref);
  const window=game.postRollWindows?.find(w=>equal(w.source,ref));
  if(!window||window.status!=='decision'||window.revision!==value.revision)throw Error('Refresh the Format decision.');
  return value;
}
function offers(game,playerId,improved,blocked){
  const refs=blocked?(game.formatReplacementLedger?.records||[])
    .filter(r=>r.status==='review'&&!require('./referee-route-reroll').otherInteraction(game,null,r.id))
    .map(r=>({kind:'format-replacement',replacementId:r.id})):
    drafts.pendingRerollChoices(game).map(row=>({kind:'battle-draft',sourceId:row.draftSourceId,modifierId:row.draftModifierId,playerId:row.draftPlayerId}));
  const rows=[];
  for(const ref of refs){
    try{
      const {ownerPlayerId,revision}=read(game,ref);
      if(playerId!==ownerPlayerId){
        const costs=require('./payday-costs').quote(game.state,{affectedPlayerId:ownerPlayerId,payerId:playerId});
        if(costs.reduce((n,c)=>n+c.amount,0)>require('./cash-income').available(Number(game.state.players.find(p=>p.id===playerId).balance||0)))continue;
      }
      rows.push({playerId,teamRoll:ref,revision,improved,rewardName:label(ref),trainer:game.state.players.find(p=>p.id===ownerPlayerId).name});
    }catch{/* No declaration on a closed or stale review. */}
  }
  return rows;
}
function describe(ref,result){
  return {result,name:isFormat(ref)?runtime.gateById('format').slices.find(s=>s.id===result).name:result.join(', ')};
}
function draw(game,ref,value){
  return describe(ref,isFormat(ref)?format.drawResult(format.pool(game,value.record)):
    require('./post-roll-battle-draft').drawBatch(value.record.pools[ref.playerId]));
}
function original(ref,value,playerId){
  if(isFormat(ref))return describe(ref,value.record.draws.at(-1).result);
  const result=value.record.offers[ref.playerId];
  return playerId===ref.playerId?describe(ref,result):{name:'Private batch',result};
}
function capture(ref,before,after){
  if(isFormat(ref)){
    const id=ref.replacementId;
    const record=g=>structuredClone(g.formatReplacementLedger.records.find(r=>r.id===id));
    return {formatReplacement:{id,before:record(before),after:record(after)}};
  }
  const sourceId=ref.sourceId;
  return {battleDraft:{sourceId,before:structuredClone(before.battleDraftLedger[sourceId]),after:structuredClone(after.battleDraftLedger[sourceId])}};
}
module.exports={read,offers,draw,describe,original,capture,label,equal};
