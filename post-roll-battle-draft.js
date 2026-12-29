'use strict';
const equal=require('node:util').isDeepStrictEqual;
function read(game,ref,{allowTerminal=false}={}){
 const state=game.state,source=require('./team-rule-context').gymPartyModifier(state,ref?.modifierId);
 const record=game.battleDraftLedger?.[ref?.sourceId];
 if(ref?.kind!=='battle-draft'||source?.id!==ref.sourceId||!record?.offers?.[ref.playerId]?.length||!record.pools?.[ref.playerId]?.length)
  throw Error('The saved Gym draft is unavailable.');
 if(!allowTerminal&&record.sealed?.[ref.playerId])throw Error('This draft has already been accepted.');
 return {ownerPlayerId:ref.playerId,record,revision:record.revisions?.[ref.playerId]||1,
  identity:{sourceId:ref.sourceId,modifierId:ref.modifierId,playerId:ref.playerId,series:state.series,gym:Number(state.gym)}};
}
function drawBatch(names,draw=require('node:crypto').randomInt){
 const pool=[...names];
 return Array.from({length:Math.min(5,pool.length)},()=>pool.splice(draw(pool.length),1)[0]);
}
function replace(game,ref,value,{result,additional,draw}={}){
 const current=read(game,ref);
 if(!equal(value.identity,current.identity)||value.revision!==current.revision)throw Error('The draft changed.');
 const pool=[...current.record.pools[ref.playerId]],count=Math.min(5,pool.length);
 const offers=result||drawBatch(pool,draw);
 const valid=batch=>Array.isArray(batch)&&batch.length===count&&new Set(batch).size===count&&batch.every(name=>pool.includes(name));
 if(!valid(offers)||additional!==undefined&&!valid(additional))
  throw Error('The saved draft replacement is invalid.');
 const stamps={...current.record.luckyEligible};
 const stamp=require('./perk-lucky-break').offerEligibility(game.state,ref.playerId).luckyEligible;
 if(stamp)stamps[ref.playerId]=stamp;else delete stamps[ref.playerId];
 game.battleDraftLedger={...game.battleDraftLedger,[ref.sourceId]:{...current.record,...(current.record.luckyEligible||stamp?{luckyEligible:stamps}:{}),
  ...(additional&&stamp?{additionalLucky:{...current.record.additionalLucky,[ref.playerId]:[
    ...(current.record.additionalBatches?.[ref.playerId]||[]).map((_,i)=>current.record.additionalLucky?.[ref.playerId]?.[i]||null),stamp]}}:{}),
  ...(additional?{additionalBatches:{...current.record.additionalBatches,[ref.playerId]:[...(current.record.additionalBatches?.[ref.playerId]||[]),[...additional]]}}:{}),
  offers:{...current.record.offers,[ref.playerId]:[...offers]},revisions:{...current.record.revisions,[ref.playerId]:current.revision+1}}};
}
module.exports={drawBatch,read,replace,canReroll:(game,value,actorId)=>actorId===value.ownerPlayerId&&!value.record.sealed?.[actorId]};
