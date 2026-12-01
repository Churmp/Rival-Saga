'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const fields=p=>({balance:p.balance,badgePoints:p.badgePoints,badgePurchasesThisSeries:p.badgePurchasesThisSeries});
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to purchase.');
 if(!require('./room-authority.js').controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Trainer account can purchase.');
 if(!['badge','checkout'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','requestId','expectedVersion','clientId','lines','expectedTotal'].includes(k))||![c.playerId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160))return fail(400,'Invalid Shop command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.lines,c.expectedTotal]),receipt=game.shopReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(c.expectedVersion!==game.version||!Number.isInteger(c.expectedVersion))return fail(409,'Reload before purchasing.');
 if(c.command==='checkout'){const next=structuredClone(game);try{require('./shop-checkout.js').apply(next,c,now);}catch(error){return fail(409,error.message);} (next.shopReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};}
 if(require('./provisional-declaration-runtime.js').phaseFor(game.state)!=='shop')return fail(409,'Badge Points can only be purchased during Shop Phase.');
 const next=structuredClone(game),s=next.state,p=s.players.find(p=>p.id===c.playerId),count=Number(p.badgePurchasesThisSeries||0),points=Number(p.badgePoints||0),cost=4000+Math.max(0,count)*1000;
 if(!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(points)||!Number.isFinite(p.balance)||p.balance<cost)return fail(409,'Insufficient funds or invalid Badge account.');
 const before=fields(p);p.balance-=cost;p.badgePoints=points+1;p.badgePurchasesThisSeries=count+1;
 const ledger={id:randomUUID(),playerId:p.id,amount:-cost,direction:'spend',sourceType:'badge-point-purchase',sourceLabel:'Badge Point purchase',series:s.series,gym:s.gym,phase:'shop',timestamp:now,balanceBefore:before.balance,balanceAfter:p.balance};(s.moneyLedger||=[]).unshift(ledger);
 const id=randomUUID();(s.log||=[]).unshift({id,playerId:p.id,player:p.name,action:'badge-points',category:'player',type:'badge-point-purchase',item:p.name+' purchased 1 Badge Point for $'+cost,series:s.series,gym:s.gym,phase:'shop',timestamp:now,ledgerEntryId:ledger.id,moneyAmount:-cost,undoable:true,undoData:{actionType:'undoServerBadgePurchase',playerId:p.id}});
 (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoServerBadgePurchase',playerId:p.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',before,after:fields(p),ledger});
 (next.shopReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){return !equal(fields(game.state.players.find(p=>p.id===d.playerId)||{}),d.after)||!equal(game.state.moneyLedger?.find(l=>l.id===d.ledger.id),d.ledger)?'Undo later balance or Badge changes first.':'';}
function reverse(game,d){const p=game.state.players.find(p=>p.id===d.playerId);for(const k of Object.keys(d.after)){if(d.before[k]===undefined)delete p[k];else p[k]=d.before[k];}game.state.moneyLedger=game.state.moneyLedger.filter(l=>l.id!==d.ledger.id);}
module.exports={execute,reason,reverse};
