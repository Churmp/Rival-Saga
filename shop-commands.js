'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const fields=p=>({balance:p.balance,badgePoints:p.badgePoints,badgePurchasesThisSeries:p.badgePurchasesThisSeries});
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to purchase.');
 if(c.command==='settle-orders'){
   if(!require('./undo-authority').canUndo(game,userId))return fail(403,'Only the host can end Shopping.');
 }else if(!require('./room-authority.js').gameplayTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Trainer account can purchase.');
 const rewardChoice={'broke-boy-cash':'cash','broke-boy-credit':'credit'};
 const reward=Object.hasOwn(rewardChoice,c.command);
 if((!reward&&!['badge','checkout','market-watcher-pass','edit-order','settle-orders'].includes(c.command))||Object.keys(c).some(k=>!['command','playerId','requestId','expectedVersion','clientId','lines','expectedTotal','marketWatcherSourceId','expectedOrder','useShopRegular','useBlackMarket'].includes(k))||![c.playerId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160))return fail(400,'Invalid Shop command.');
 if(reward&&(c.lines!==undefined||c.expectedTotal!==undefined))return fail(400,'A Broke Boy Bonus choice does not take an order.');
 if(c.marketWatcherSourceId!==undefined && (c.command!=='checkout'||typeof c.marketWatcherSourceId!=='string'||!c.marketWatcherSourceId||c.marketWatcherSourceId.length>160))return fail(400,'Invalid Market Watcher source.');
 if(c.useBlackMarket!==undefined&&(c.useBlackMarket!==true||!c.marketWatcherSourceId))return fail(400,'Select Black Market on one Market Watcher product.');
 if(c.useShopRegular!==undefined&&(c.useShopRegular!==true||!c.marketWatcherSourceId))return fail(400,'Select Shop Regular on one Market Watcher product.');
 if(c.expectedOrder!==undefined&&c.command!=='edit-order')return fail(400,'Invalid Shop order precondition.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.lines,c.expectedTotal,...(c.marketWatcherSourceId?[c.marketWatcherSourceId]:[]),...(c.useShopRegular?[true]:[]),...(c.useBlackMarket?["black-market"]:[]),...(c.expectedOrder!==undefined?[c.expectedOrder]:[])]),receipt=game.shopReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(c.expectedVersion!==game.version||!Number.isInteger(c.expectedVersion))return fail(409,'Reload before purchasing.');
 const timing=require('./provisional-declaration-runtime'),phase=timing.phaseStateRecord(game.state);
 const orders=require('./shop-orders');
 if(reward){
   const next=structuredClone(game);
   try{
     const decision=require('./perk-broke-boy-bonus').choose(next.state,c.playerId,rewardChoice[c.command],randomUUID(),now);
     (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(decision);
   }catch(error){return fail(409,error.message);}
   (next.shopReceipts||=[]).push({id:c.requestId,userId,fingerprint});
   next.version++;next.updatedAt=now;return {ok:true,game:next};
 }
 if(c.command==='settle-orders'||c.command==='edit-order'||(orders.isOpen(game.state)&&!c.marketWatcherSourceId&&['badge','checkout'].includes(c.command))){
   const next={...game};
   try{
     if(c.command==='settle-orders'){
       if(c.lines!==undefined||c.expectedTotal!==undefined)throw Error('Invalid settlement request.');
       next.state=structuredClone(game.state);
       const decision=orders.settle(next,now,randomUUID());
       const undo=game.undoFoundation||{receipts:[],requests:[],decisions:[]};
       next.undoFoundation={...undo,decisions:[...undo.decisions,decision]};
     }else{
       const existing=orders.orders(game)[c.playerId]||[];
       if(c.command==='edit-order'&&!equal(c.expectedOrder,existing))throw Error('Your order changed. Reload before editing.');
       const lines=c.command==='badge'?[{...orders.badge,quantity:1}]:c.lines;
       if(c.expectedTotal!==undefined && (c.command!=='checkout'||require('./shop-checkout').quote(game.state,c).total!==c.expectedTotal))
         throw Error('Shop prices changed. Review your order.');
       orders.edit(next,c.playerId,lines,c.command==='edit-order');
     }
   }catch(e){return fail(409,e.message);}
   next.shopReceipts=[...(game.shopReceipts||[]),{id:c.requestId,userId,fingerprint}];next.version++;next.updatedAt=now;return {ok:true,game:next};
 }
 if(c.command==='market-watcher-pass'){
   if(c.lines!==undefined||c.expectedTotal!==undefined)return fail(400,'A pass does not take a cart.');
   if(timing.phaseFor(game.state)!=='shop'||phase?.flowState!=='marketWatcher'||!require('./perk-runtime').marketWatcherOffers(game.state,c.playerId).length)
     return fail(409,'No Market Watcher decision is open.');
   const next=structuredClone(game),s=next.state,id=randomUUID();
   (timing.phaseStateRecord(s).marketWatcherPasses||={})[c.playerId]=id;
   (s.log||=[]).unshift({id,playerId:c.playerId,action:'perk',category:'purchases',type:'market-watcher-pass',item:'Passed on Market Watcher',series:s.series,gym:s.gym,phase:'shop',timestamp:now,undoable:true,undoData:{actionType:'undoMarketWatcherPass',playerId:c.playerId}});
   (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoMarketWatcherPass',playerId:c.playerId,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available'});
   (next.shopReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
 }
 if(c.command==='checkout'){const next=structuredClone(game);try{const checkout=require('./shop-checkout');
   if(c.useShopRegular&&!checkout.regularAvailable(next.state,c.playerId))throw Error('Shop Regular is unavailable.');
   const line=c.lines?.[0],selection={id:line?.id,shopType:line?.shopType,unit:1};
   if(c.useBlackMarket&&(!checkout.blackMarketAvailable(next.state,c.playerId)||!checkout.blackMarketEligible(selection.shopType,selection.id)))
     throw Error('Black Market is unavailable for this purchase.');
   checkout.apply(next,{...c,...(c.useShopRegular?{regularSelection:selection}:{}),...(c.useBlackMarket?{blackMarketSelection:selection}:{})},now);}catch(error){return fail(409,error.message);} (next.shopReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};}
 return fail(409,'Badge Points can only be ordered during open Shopping.');
}
function reason(game,d){return !equal(fields(game.state.players.find(p=>p.id===d.playerId)||{}),d.after)||!equal(game.state.moneyLedger?.find(l=>l.id===d.ledger.id),d.ledger)?'Undo later balance or Badge changes first.':'';}
function reverse(game,d){const p=game.state.players.find(p=>p.id===d.playerId);for(const k of Object.keys(d.after)){if(d.before[k]===undefined)delete p[k];else p[k]=d.before[k];}game.state.moneyLedger=game.state.moneyLedger.filter(l=>l.id!==d.ledger.id);}
module.exports={execute,reason,reverse};
