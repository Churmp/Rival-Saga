'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util'),contract=require('./token-effect-contract.js'),effects=require('./token-control-effects.js'),timing=require('./provisional-declaration-runtime.js');
const collections=['tokenConsumptions','effectOperations','copiedTokenRelationships'];
function checkpoint(s){return {inventories:Object.fromEntries(s.players.map(p=>[p.id,structuredClone(p.inventory||[])])),...Object.fromEntries(collections.map(k=>[k,structuredClone(s[k]||[])]))};}
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to use inventory.');
 if(!require('./room-authority.js').gameplayTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Trainer account can use this inventory.');
 if(c.command!=='ditto'||Object.keys(c).some(k=>!['command','playerId','inventoryId','definitionId','requestId','expectedVersion','clientId'].includes(k))||![c.playerId,c.inventoryId,c.definitionId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160))return fail(400,'Invalid inventory command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.inventoryId,c.definitionId]),receipt=game.inventoryReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload before using inventory.');
 if(effects.tokenActivationBlocked(game.state,c.playerId))return fail(409,'Embargo prevents all Token use until Gym End.');
 const window=timing.ordinaryControlTimingStatus(game.state,{playerId:c.playerId,serverLockedTeams:game.serverLockedTeams});if(!window.open)return fail(409,window.reason);
 const owners=game.state.players.filter(p=>p.id===c.playerId),matches=game.state.players.flatMap(p=>(p.inventory||[]).filter(i=>i.id===c.inventoryId).map(item=>({owner:p,item})));
 if(owners.length!==1||matches.length!==1||matches[0].owner.id!==c.playerId)return fail(409,'Choose one exact owned Ditto Token.');
 if(matches[0].item.quantity!==undefined&&Number(matches[0].item.quantity)!==1)return fail(409,'Choose one individual Ditto Token.');
 const next=structuredClone(game),s=next.state,p=s.players.find(p=>p.id===c.playerId),index=(p.inventory||[]).findIndex(i=>i.id===c.inventoryId),item=p.inventory?.[index],definition=contract.definitionFor(c.definitionId);
 if(!item||contract.inventoryDefinitionFor(item)?.id!=='ditto-token'||item.reserved||item.consumed||item.status==='unavailable')return fail(409,'Choose an available owned Ditto Token.');
 const options={series:s.series,gym:Number(s.gym),phase:timing.phaseFor(s),seriesOrder:s.seriesOrder||['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'],now,makeId:prefix=>prefix+'-'+randomUUID(),definitionFor:contract.definitionFor};
 const availability=require('./token-inventory-runtime.js').itemAvailability(item,{...options,state:s,playerId:p.id});if(!availability.ok)return fail(409,availability.reason);
 if(!definition||definition.id==='ditto-token'||!contract.activationUsabilityFor(definition).ok)return fail(409,'Choose a canonical activatable non-Ditto Token.');
 const before=checkpoint(s),id=randomUUID(),consumption={id:randomUUID(),playerId:p.id,tokenId:item.id,tokenDefinitionId:'ditto-token',tokenName:item.name,quantity:1,consumedAt:now,linkedEventId:'',status:'consumed',refundStatus:'not-refunded',source:'ditto-transform',inventoryItem:structuredClone(item)};
 p.inventory.splice(index,1);(s.tokenConsumptions||=[]).unshift(consumption);
 options.isTokenCopyProtected=playerId=>effects.playerHasActiveSafeguard(s,playerId,'tokenCopy',options);
 effects.copyConsumedTokenForRelationships(s,consumption,options);
 const result=effects.createCanonicalTokenInventoryCopy(s,{ownerPlayerId:p.id,definition,sourceEffectId:id,sourceInventoryRecordId:item.id,sourcePlayerId:p.id,copySourceType:'ditto'},options);
 if(result.result!=='resolved')return fail(409,result.reason);
 if(require('./modifier-token-holiday').retainDirect(s,p.id,item.id,'ditto-token',id)){
  p.inventory.splice(index,0,item);
  consumption.status='holiday-retained';
 }
 // Transformation changes the definition, not the source Token's lifetime.
 for(const key of ['tokenRuntimeState','temporary','expiresAtSeries','expiresAtGym','expiresAtPhase']){
  if(Object.hasOwn(item,key))result.record[key]=structuredClone(item[key]);
 }
 // Existing copy helpers retain broad rollback snapshots. Keep undo only in private server storage.
 const oldIds=new Set(before.effectOperations.map(o=>o.id));for(const op of s.effectOperations||[])if(!oldIds.has(op.id))delete op.undoData;
 (s.log||=[]).unshift({id,playerId:p.id,player:p.name,action:'token',category:'tokens',type:'ditto-token-copy',item:p.name+"'s Ditto became "+definition.name,series:s.series,gym:s.gym,phase:options.phase,timestamp:now,undoable:true,undoData:{actionType:'undoInventoryConversion',playerId:p.id}});
 (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoInventoryConversion',playerId:p.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',before,after:checkpoint(s)});
 require('./opening-flow-commands').recordControl(next,c.playerId);
 (next.inventoryReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){return equal(checkpoint(game.state),d.after)?'':'Undo later inventory or Token-copy changes first.';}
function reverse(game,d){for(const p of game.state.players)p.inventory=structuredClone(d.before.inventories[p.id]||[]);for(const k of collections)game.state[k]=structuredClone(d.before[k]);}
module.exports = { execute: (...args) => require('./payday-costs.js').direct('inventory', execute, ...args),reason,reverse};
