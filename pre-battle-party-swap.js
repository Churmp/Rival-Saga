'use strict';

function nextBattle(game, playerId) {
  const state=game.state, gymId=state.series+':G'+Number(state.gym), phase=state.phaseState?.[gymId];
  if(phase?.currentPhase!=='battle' || !['teamPreview','rivalBattles'].includes(phase.battlePhase?.substep)
    || !game.serverLockedTeams?.[gymId]?.includes(playerId) || !state.battleTeams?.[gymId]?.[playerId]?.locked) return null;
  const battle=state.battleSchedules?.[gymId]?.generatedBattles?.find(b=>!b.battleRecordId&&[b.player1Id,b.player2Id].includes(playerId));
  if(!battle || battle.status!=='Not Started' || phase.battlePhase.blindBattleStarts?.some(r=>r.battleId===battle.id)
    || (!phase.battlePhase.teamPreviewRevealedAt&&!phase.battlePhase.blindPreviewOpenedAt&&phase.battlePhase.substep==='teamPreview')
    || game.battlePreparationReceipts?.some(r=>r.gymId===gymId&&r.battleId===battle.id&&r.lineups)
    || (game.formatTeamLedger?.[gymId]&&game.formatTeamLedger[gymId].stage!=='completed')
    || phase.battlePhase.revisionWindows?.some(r=>r.status==='open'&&r.affectedPlayerId===playerId)
    || require('./provisional-declaration-runtime').blockingActivity(state))return null;
  return battle;
}
function confirmedSwaps(game,gymId){
  return [...(game.legacySubstituteReceipts||[]),...(game.voltSwitchReceipts||[])]
    .filter(row=>row.gymId===gymId&&row.status==='confirmed')
    .sort((a,b)=>(a.confirmedVersion||0)-(b.confirmedVersion||0));
}
function capturedSwapIds(game,preview){
  if(!preview.sourceEffectId)return [];
  if(Array.isArray(preview.capturedSwaps))return preview.capturedSwaps;
  // Older Parting Shot snapshots can be dated by the server undo ledger.
  const decisions=game.undoFoundation?.decisions||[];
  const revision=decisions.findIndex(d=>d.activityId===preview.sourceEffectId&&d.type==='undoRefereeResolution'&&d.status!=='undone'
    &&d.partingShotPrivate?.some(c=>c.key==='battlePreparationReceipts'));
  if(revision<0)return [];
  return decisions.slice(0,revision).filter(d=>d.confirm&&d.status!=='undone'&&['undoVoltSwitch','undoLegacySubstitute'].includes(d.type)
    &&d.series+':G'+Number(d.gym)===preview.gymId).map(d=>d.receiptId);
}
// A source may force the outgoing choice or let its owner choose. It supplies
// the pending receipt and validates its own incoming pool in both cases.
function pendingReplacements(game){
  const key=game.state.series+':G'+Number(game.state.gym),result=[];
  for(const [records,path,name] of [['voltSwitchReceipts','./class-volt-switch','Volt Switch'],
    ['legacySubstituteReceipts','./class-legacy-substitute-command','Legacy Substitute']]){
    for(const r of game[records]||[]){
      if(r.gymId!==key||r.status!=='pending')continue;
      const adapter=require(path);
      if(adapter.windowFor(game,r.playerId)?.id!==r.battleId||
        !require('node:util').isDeepStrictEqual(game.state.battleTeams[key][r.playerId],r.baseline))continue;
      result.push({id:r.id,owner:r.playerId,out:r.outgoingId,original:r.incomingId,name,
        candidates:adapter.candidates,prepare:adapter.prepareSlot});
    }
  }
  return result;
}
module.exports={nextBattle,confirmedSwaps,capturedSwapIds,pendingReplacements};
