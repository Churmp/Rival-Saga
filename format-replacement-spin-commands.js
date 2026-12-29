'use strict';
const luckyTeam=require('./perk-lucky-team');
const authority=require('./room-authority'),source=require('./post-roll-format-replacement'),windows=require('./post-roll-window');
// An extra landing is already fixed. Give it a separate collection and
// response identity without granting another spin or copying the rollback patch.
function acceptAdditional(game,original,result,now,userId){
  const id='format-extra:'+require('node:crypto').randomUUID();
  const {sourceRollId,playerId,placement,coveredSeries,coveredGym,weightedCandidates}=original;
  const record={id,additionalOf:original.id,sourceRollId,playerId,placement,coveredSeries,coveredGym,
    weightedCandidates,createdAt:now,status:'review',draws:[{result,at:now}]};
  const pending=require('./format-replacement-commands').pendingEvent(record,now);
  const next={...game,state:{...game.state,interactionEvents:[...game.state.interactionEvents,pending]},
    activity:[...(game.activity||[]),structuredClone(pending)],
    formatReplacementLedger:{...game.formatReplacementLedger,records:[...game.formatReplacementLedger.records,record]}};
  const opened=windows.open(next,{kind:'format-replacement',replacementId:id});
  const accepted=windows.accept(opened.game,opened.window.id,playerId).game;
  Object.assign(record,{status:'accepted',acceptedSliceId:result,acceptedAt:now,acceptedBy:userId});
  return accepted;
}
function execute(game,userId,c,now){
  const fail=(reason,status=409)=>({ok:false,status,reason});
  if(!userId)return fail('Sign in to resolve this replacement.',401);
  if(!c||!['draw-format-spin','reroll-format-spin','accept-format-spin',...luckyTeam.commands].includes(c.command)||Object.keys(c).some(k=>!['command','replacementId','requestId','expectedVersion','clientId',...(luckyTeam.commands.includes(c.command)?['batchIndex']:[]),...(c.command==='reroll-format-spin'?['tokenId']:[])].includes(k))
    ||![c.replacementId,c.requestId].every(s=>typeof s==='string'&&s.length>0&&s.length<=300)||!Number.isFinite(Date.parse(now)))return fail('Invalid replacement spin command.',400);
  const rows=(game.formatReplacementLedger?.records||[]).filter(r=>r.id===c.replacementId);if(rows.length!==1)return fail('The replacement is missing or ambiguous.');
  const record=rows[0],owner=authority.controlledTrainerIds(game,userId).includes(record.playerId),host=authority.ownerId(game)===userId;
  if(!owner&&!(host&&c.command==='accept-format-spin'))return fail('Only the recipient may roll; the host may confirm a saved result.',403);
  const identity=JSON.stringify([c.command,c.replacementId,c.tokenId||'',...(c.batchIndex!==undefined?[c.batchIndex]:[])]);
  const receipt=(game.formatReplacementLedger.spinReceipts||[]).find(r=>r.requestId===c.requestId);
  if(receipt)return receipt.userId===userId&&receipt.identity===identity?{ok:true,duplicate:true,game}:fail('The replacement request identity changed.');
  if(c.expectedVersion!==game.version)return fail('The game changed. Refresh the replacement.');
  try{
    source.context(game,record.id);
    if((game.state.interactionEvents||[]).some(e=>e.id!==record.id&&require('./interaction-situation-lifecycle').isBlocking(e)))throw Error('Finish the pending response chain first.');
    const ref={kind:'format-replacement',replacementId:record.id};let next;
    if(luckyTeam.commands.includes(c.command)){
      next=luckyTeam.decide(game,ref,c.batchIndex??0,c.command,now);
      next.version=game.version+1;next.updatedAt=now;
      next.formatReplacementLedger={...next.formatReplacementLedger,spinReceipts:[...(next.formatReplacementLedger.spinReceipts||[]),{requestId:c.requestId,userId,identity,at:now}]};
      return {ok:true,game:next};
    }
    if(luckyTeam.pending(game,ref))throw Error('Finish Lucky Break before changing the Format.');
    if(c.command==='draw-format-spin')next=windows.open(source.draw(game,record.id,{now}),ref).game;
    else if(c.command==='reroll-format-spin'){
      const tokens=c.tokenId===require('./perk-runtime').rerollKey?[{id:c.tokenId}]:(game.state.players.find(p=>p.id===record.playerId)?.inventory||[]).filter(t=>t.id===c.tokenId);
      if(tokens.length!==1)throw Error('Choose an available Reroll Token you own.');
      next=require('./referee-route-reroll').declare(game,{playerId:record.playerId,formatReplacementId:record.id},tokens[0],now);
    }else{
      const value=source.read(game,ref),opened=windows.open(game,ref);
      next=windows.accept(opened.game,opened.window.id,record.playerId).game;
      const accepted={...value.record,status:'accepted',acceptedSliceId:value.record.draws.at(-1).result,acceptedAt:now,acceptedBy:userId};
      next.formatReplacementLedger={...next.formatReplacementLedger,records:next.formatReplacementLedger.records.map(r=>r.id===record.id?accepted:r)};
      for(const result of accepted.additionalFormats||[])next=acceptAdditional(next,accepted,result,now,userId);
    }
    const log={id:'format-spin:'+c.requestId,type:'format-replacement',playerId:record.playerId,replacementId:record.id,timestamp:now,title:c.command==='draw-format-spin'?'Replacement Format drawn':c.command==='accept-format-spin'?'Replacement Format confirmed':'Replacement Reroll declared',undoable:false};
    next={...next,state:{...next.state,log:[log,...(next.state.log||[])]},version:game.version+1,updatedAt:now,
      formatReplacementLedger:{...next.formatReplacementLedger,spinReceipts:[...(next.formatReplacementLedger.spinReceipts||[]),{requestId:c.requestId,userId,identity,at:now}]}};
    return {ok:true,game:next};
  }catch(error){return fail(error.message);}
}
module.exports={execute};
