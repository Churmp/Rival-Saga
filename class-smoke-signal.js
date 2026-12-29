'use strict';
const equal=require('node:util').isDeepStrictEqual;
// Internal final-outcome adapter. Callers own the cloned transaction and the
// existing Referee inverse; never call this while previewing a declaration.
function settle(game,activity,{protectedPokemonIds=[],protectingPlayerId='',now}={}){
  const s=game.state,actorId=activity.actorPlayerId;
  if(activity.payload?.tokenId!=='flame-curse'||activity.sourceType!=='token-use'
    ||require('./class-smoke-signal-runtime').currentUse(s,actorId))return null;
  const source=require('./class-ability-source').forAbility(s,actorId,'firebreather.smoke-signal');if(!source?.record)return null;
  const targets=[...new Set(protectedPokemonIds)].filter(id=>{
    const rows=(s.pokemonRecords||[]).filter(p=>p.id===id);
    return rows.length===1&&(protectingPlayerId?protectingPlayerId!==actorId:rows[0].trainerId!==actorId);
  });
  if(!targets.length)return null;
  const consumed=(s.tokenConsumptions||[]).filter(r=>r.id===activity.payload.consumptionRecordId);
  const record=consumed[0];
  if(consumed.length!==1||record.playerId!==actorId||record.tokenId!==activity.payload.consumedTokenId
    ||record.inventoryItem?.id!==record.tokenId||require('./referee-snatch').canonicalDefinitionId(record.tokenDefinitionId)!=='flame-orb'
    ||!['consumed','restored-cooldown','holiday-retained'].includes(record.status))throw Error('Smoke Signal requires the exact consumed Flame Orb Curse.');
  const player=s.players.find(p=>p.id===actorId),matches=s.players.flatMap(p=>(p.inventory||[]).filter(i=>i.id===record.tokenId).map(item=>({playerId:p.id,item})));
  if(!player||matches.length>1||matches.some(m=>m.playerId!==actorId))throw Error('Restore the original Flame Orb Curse ownership before resolving Smoke Signal.');
  if(matches.length){
    if(record.status==='restored-cooldown'){
      if(!require('./referee-response-resolution').verifiedRestoration(game,activity,record)||matches[0].item.tokenRuntimeState?.kind!=='cooldown')throw Error('The Counterspell restoration must remain intact.');
    }else if(record.status!=='holiday-retained')throw Error('Smoke Signal found an unverified duplicate Token.');
  }else{
    if(record.status!=='consumed')throw Error('The previously restored Flame Orb Curse is missing.');
    if(!record.isVirtualActivation)(player.inventory||=[]).push(structuredClone(record.inventoryItem));
  }
  const row={id:'smoke-signal:'+activity.id,playerId:actorId,series:s.series,gym:Number(s.gym),sourceEffectId:activity.id,
    tokenId:record.tokenId,protectedPokemonIds:targets,classInstanceId:source.instanceId,classSourceKind:source.kind,createdAt:now};
  (s.smokeSignalUses||=[]).push(row);
  return {useId:row.id,tokenId:record.tokenId,protectedPokemonIds:targets,
    message:record.isVirtualActivation?'Smoke Signal prevents further Curses during this Sabotage.':'Smoke Signal returned the Flame Orb Curse. No more Curses may be used during this Sabotage.'+(record.status==='restored-cooldown'?' Its Counterspell cooldown remains.':'')};
}
function snapshotConflict(before,after){
  return equal(before?.smokeSignalUses||[],after?.smokeSignalUses||[])?'':'Smoke Signal refunds and restrictions require authoritative effect resolution or host undo.';
}
module.exports={settle,snapshotConflict};
