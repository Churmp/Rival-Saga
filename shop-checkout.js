(function(root,factory){
 const server=typeof module==='object'&&module.exports;
 const api=factory(server,root);
 if(server)module.exports=api;else root.SagaShopCheckout=api;
})(globalThis,function(server,root){
'use strict';
const cash=server?require('./cash-income'):root.SagaCashIncome;
const shop=server?require('./shop-data'):root.rivalSagaShopData;
const choices=(server?require('./shop-choice-data'):root.rivalSagaShopChoiceData).staticShopChoiceDefinitions;
const timing=server?require('./provisional-declaration-runtime'):root.rivalSagaProvisionalDeclarationRuntime;
const momentum=server?require('./momentum-entitlements'):root.SagaMomentumEntitlements;
const perks=server?require('./perk-runtime'):root.SagaPerkRuntime;
const brokeBoy=server?require('./perk-broke-boy-bonus'):root.SagaBrokeBoyBonus;
const breeder=server?require('./class-breeder-discount'):root.SagaClassBreederDiscount;
const equal=server?require('node:util').isDeepStrictEqual:null;
const randomUUID=()=>server?require('node:crypto').randomUUID():root.crypto.randomUUID();
const slug=v=>String(v).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const catalogs={items:[...shop.itemShopData,...shop.trainerResourceItemShopData],tms:shop.tmShopData,tokens:server?require('./token-shop-data.js'):defaultTokenShopData,utility:shop.utilityShopData};
function product(type,id){const list=catalogs[type];if(!list)return null;let p=list.find(p=>p.id===id);if(p)return choices[p.name]?null:p;for(const base of list){const name=choices[base.name]?.options.find(name=>base.id+'--'+slug(name)===id);if(name)return {...base,id,name};}return null;}
const fields=p=>({balance:p.balance,inventory:structuredClone(p.inventory||[]),legacyTicketPurchasesThisSeries:Number(p.legacyTicketPurchasesThisSeries||0)});
function regularAvailable(state,playerId){
 return perks.has(state,playerId,'shop-regular')&&!(state.moneyLedger||[]).some(row=>row.playerId===playerId&&
   row.series===state.series&&Number(row.gym)===Number(state.gym)&&!row.undone&&row.breakdown?.shopRegular);
}
function blackMarketAvailable(state,playerId){
 return perks.has(state,playerId,'black-market')&&!(state.moneyLedger||[]).some(row=>row.playerId===playerId&&
   row.series===state.series&&Number(row.gym)===Number(state.gym)&&!row.undone&&row.breakdown?.blackMarket);
}
function blackMarketEligible(type,id){
 const item=product(type,id);
 return !!item&&!item.cannotPurchase&&!item.shopAction&&item.price>0&&momentum.eligible(type,item);
}
function blackMarketSavings(price){return Math.floor(price/2);}
function withBlackMarket(price,current,selected){
 const amount=selected?blackMarketSavings(price):0;
 return amount>current.amount?{amount,source:'black-market'}:current;
}
function houseOddsSavings(state,playerId,shopType,item){
 if(shopType!=='tokens'||item.id!=='reroll-token')return 0;
 const classes=server?require('./class-ability-source'):root.SagaClassAbilitySource;
 return classes.forNative(state,playerId,'gambler.house-odds')?Math.floor(item.price/2):0;
}
function regularSavings(price){return Math.min(price,Math.max(1500,Math.floor(price*3/20)));}
function withRegularDiscount(price,current,selected){
 const amount=selected?regularSavings(price):0;
 return amount>current.amount?{amount,source:'shop-regular'}:current;
}
function departmentPrice(state,base,productId,selected,blackMarket=false){
 const choice=withBlackMarket(base.listedPrice,withRegularDiscount(base.listedPrice,{amount:base.rawDiscount??base.discount,source:'department-store'},selected),blackMarket);
 const limited=choice.source!=='department-store';
 const settled=cash.purchasePrice(base.listedPrice,choice.amount);
 const adjusted=(server?require('./modifier-action-rules'):root.SagaModifierActionRules).actionPrice(state,settled.finalPrice);
 return {...base,discount:settled.discount,finalPrice:adjusted.finalPrice,modifierBasePrice:adjusted.listedPrice,
   modifierAdjustment:adjusted.modifierAdjustment,modifierIds:adjusted.modifierIds,
   ...(base.remainingAllowance===undefined?{}:{remainingAllowance:base.remainingAllowance+base.discount-(limited?0:settled.discount)}),
   ...(limited?{[choice.source==='black-market'?'blackMarket':'shopRegular']:{id:productId,unit:1,savings:settled.discount,
     ...(choice.source==='black-market'?{listedPrice:base.listedPrice,paid:adjusted.finalPrice}:{})}}:{})};
}
function quote(s,c){
 const p=s.players.find(p=>p.id===c.playerId),phase=timing.phaseFor(s);
 if(!Array.isArray(c.lines)||!c.lines.length||c.lines.length>100||c.lines.some(l=>!l||Object.keys(l).some(k=>!['id','shopType','quantity'].includes(k))||typeof l.id!=='string'||l.id.length>160||!Number.isInteger(l.quantity)||l.quantity<1||l.quantity>99))throw Error('Invalid cart.');
 let legacy=Number(p.legacyTicketPurchasesThisSeries||0),total=0,firesaleSavings=0;
 const flow=timing.phaseStateRecord(s)?.flowState;
 const closing=phase==='shop'&&flow==='marketWatcher';
 const shopping=phase==='shop'&&!closing&&flow!=='endGym';
 const follow=c.marketWatcherSourceId;
 if(phase==='shop'&&!shopping&&!follow)throw Error('Ordinary shopping has closed.');
 const firesale=momentum.firesale(s,p.id,shopping||closing);
 if(follow){
   const source=closing && perks.marketWatcherOffers(s,p.id).find(row=>row.id===follow);
   const [line]=c.lines;
   if(!source || c.lines.length!==1 || line.quantity!==1 ||
     !source.breakdown.marketWatcherOffer.products.some(product=>product.id===line.id&&product.shopType===line.shopType))
     throw Error('Choose one eligible product from the original Market Watcher offer.');
 }
 let marketWatcher,shopRegular,blackMarket,breederTm;
 const market=c.blackMarketSelection;
 const applyMarket=market&&blackMarketEligible(market.shopType,market.id)&&blackMarketAvailable(s,p.id);
 let breederPending=breeder.available(s,p.id);
 const lines=c.lines.map(l=>{const item=product(l.shopType,l.id);if(!item||item.cannotPurchase||item.shopAction)throw Error('Unavailable catalog product.');
 const op=timing.actionDecisionContext(s).operation;
 if(phase!=='shop'&&!(phase==='action'&&!item.shopPhaseOnly&&['items','tms'].includes(l.shopType)&&op?.playerId===p.id&&op.locationId==='department-store'))throw Error('This purchase is not available in the current phase.');
 const eligible=momentum.eligible(l.shopType,item),prices=[];
 const houseOdds=houseOddsSavings(s,p.id,l.shopType,item);
 for(let i=0;i<l.quantity;i++){
   const price=item.name==='Legacy Ticket'?(server?require('./class-veteran-runtime'):root.SagaVeteranRuntime).ticketPrice(s,{...p,legacyTicketPurchasesThisSeries:legacy++},0,server?require('./token-control-effects'):root.rivalSagaControlTokenEffects):Number(item.price||0);
   if(!Number.isSafeInteger(price)||price<0)throw Error('Invalid catalog price.');
   let discount=momentum.purchaseDiscount(price,eligible?firesale.remaining-firesaleSavings:0,eligible&&!!follow);
   if(houseOdds>discount.amount)discount={amount:houseOdds,source:'house-odds'};
   const selected=c.regularSelection;
   if(breederPending&&l.shopType==='tms'){
     discount=breeder.withDiscount(price,discount,true);
     breederTm={catalogId:l.id,unit:i+1,savings:discount.source==='breeder'?discount.amount:0};
     breederPending=false;
   }
   if(selected?.id===l.id&&selected.shopType===l.shopType&&selected.unit===i+1&&regularAvailable(s,p.id))
     discount=withRegularDiscount(price,discount,true);
   if(discount.source==='shop-regular'&&breederTm?.catalogId===l.id&&breederTm.unit===i+1)breederTm.savings=0;
   if(applyMarket&&!blackMarket&&market.id===l.id&&market.shopType===l.shopType&&market.unit===i+1){
     discount=withBlackMarket(price,discount,true);
     if(discount.source==='black-market')blackMarket={...market,listedPrice:price,savings:discount.amount,paid:price-discount.amount};
   }
   const settled=cash.purchasePrice(price,discount.amount);
   discount={...discount,amount:settled.discount};
   if(breederTm?.catalogId===l.id&&breederTm.unit===i+1)breederTm.savings=discount.source==='breeder'?discount.amount:0;
   if(blackMarket?.id===l.id&&blackMarket.shopType===l.shopType&&blackMarket.unit===i+1){blackMarket.savings=discount.amount;blackMarket.paid=settled.finalPrice;}
   if(discount.source==='shop-regular')shopRegular={...selected,savings:discount.amount};
   if(discount.source==='firesale')firesaleSavings+=discount.amount;
   if(discount.source==='market-watcher')marketWatcher={sourceLedgerId:follow,savings:discount.amount};
   total+=settled.finalPrice;prices.push({price:settled.finalPrice,savings:discount.amount});
 }
 return {...l,item,prices};});
 if(c.expectedTotal!==undefined&&c.expectedTotal!==total)throw Error('Shop prices changed. Rebuild the cart before purchasing.');
 const credits=shopping&&!follow?(p.inventory||[]).filter(i=>i.type==='SHOP_CREDIT'&&i.series===s.series&&Number(i.gym)===Number(s.gym)):[];
 const available=credits.reduce((sum,i)=>sum+Math.max(0,Number(i.amount||0)),0);
 const bonusCredit=shopping&&!follow?Math.min(brokeBoy.credit(s,p.id),Math.max(0,total-available)):0;
 const used=Math.min(total,available)+bonusCredit;
 if(!Number.isFinite(available)||!Number.isFinite(p.balance))throw Error('Invalid Shop balance.');
 return {lines,total,used,bonusCredit,credits,legacy,shopping,phase,follow,marketWatcher,firesale,firesaleSavings,shopRegular,blackMarket,breederTm};
}
function apply(game,c,now,recordUndo=true){
 const s=game.state,p=s.players.find(row=>row.id===c.playerId);
 const {lines,total,used,bonusCredit,credits,legacy,shopping,phase,follow,marketWatcher,firesale,firesaleSavings,shopRegular,blackMarket,breederTm}=quote(s,c);
 const before=recordUndo?fields(p):{balance:p.balance};
 if(Math.max(0,p.balance)<total-used)throw Error('Insufficient funds.');
 let remaining=used-bonusCredit;for(const credit of credits){if(!remaining)break;const amount=Math.min(remaining,Math.max(0,Number(credit.amount||0)));credit.amount-=amount;remaining-=amount;}
 p.balance-=total-used;p.legacyTicketPurchasesThisSeries=legacy;const purchaseId=randomUUID();
 for(const l of lines)for(const {price,savings} of l.prices){const i=l.item,type=l.shopType==='tms'?'TM':l.shopType==='tokens'?(['game-corner','legacy'].includes(i.tokenType)?'TICKET':'TOKEN'):(i.type||'ITEM');(p.inventory||=[]).unshift({purchaseId,id:randomUUID(),catalogId:i.id,name:i.name,type,moveType:l.shopType==='tms'?i.type:undefined,tokenType:i.tokenType,tier:i.tier,price,originalPrice:i.price,discountPercent:savings?Math.round(savings*100/(price+savings)):0,description:i.description||'',purchasedAt:now});}
 const products=lines.filter(l=>momentum.eligible(l.shopType,l.item)).map(l=>({shopType:l.shopType,id:l.id,name:l.item.name}));
 const ledger={id:randomUUID(),playerId:p.id,amount:-(total-used),direction:'spend',sourceType:'shop-purchase',sourceLabel:'Shop checkout',series:s.series,gym:s.gym,phase,timestamp:now,balanceBefore:before.balance,balanceAfter:p.balance,
   breakdown:{purchaseId,total,shopCredit:used,...(shopping&&products.length?{marketWatcherOffer:{products}}:{}),...(follow?{marketWatcherCopy:{sourceLedgerId:follow}}:{}),...(marketWatcher?{marketWatcher}:{}),...(firesaleSavings?{firesale:{entitlementIds:firesale.entitlementIds,savings:firesaleSavings}}:{})}};(s.moneyLedger||=[]).unshift(ledger);
 if(bonusCredit)ledger.breakdown.brokeBoyCredit=bonusCredit;
 if(shopRegular)ledger.breakdown.shopRegular=shopRegular;
 if(blackMarket)ledger.breakdown.blackMarket=blackMarket;
 if(breederTm)ledger.breakdown.breederTm=breederTm;
 const id=randomUUID();(s.log||=[]).unshift({id,playerId:p.id,player:p.name,action:'purchase',category:'purchases',type:'cart',item:lines.map(l=>l.quantity+'x '+l.item.name).join(', '),series:s.series,gym:s.gym,phase,timestamp:now,price:total,ledgerEntryId:ledger.id,undoable:true,undoData:{actionType:'undoServerShopPurchase',playerId:p.id}});
 if(recordUndo)(game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoServerShopPurchase',playerId:p.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',before,after:fields(p),ledger});
}
function reason(game,d){
 if(game.state.moneyLedger?.some(row=>!row.undone&&(row.breakdown?.marketWatcherCopy||row.breakdown?.marketWatcher)?.sourceLedgerId===d.ledger.id))return 'Undo the Market Watcher purchase first.';
 return !equal(fields(game.state.players.find(p=>p.id===d.playerId)||{}),d.after)||!equal(game.state.moneyLedger?.find(l=>l.id===d.ledger.id),d.ledger)?'Undo later balance or inventory changes first.':'';
}
function reverse(game,d){Object.assign(game.state.players.find(p=>p.id===d.playerId),structuredClone(d.before));game.state.moneyLedger=game.state.moneyLedger.filter(l=>l.id!==d.ledger.id);}
function snapshotConflict(game,next,undoDecision){
 if(require('./room-authority').linked(game)){
   const state=game.state,key=state.series+':G'+Number(state.gym);
   const offers=s=>Object.fromEntries(Object.entries(s.phaseState||{}).filter(([,phase])=>phase?.brokeBoyBonus).map(([k,phase])=>[k,phase.brokeBoyBonus]));
   const expected=offers(state);
   const current=timing.phaseStateRecord(state);
   if(!undoDecision&&!expected[key]&&state.series===next.series&&Number(state.gym)===Number(next.gym)&&timing.phaseFor(state)!=='shop'&&timing.phaseFor(next)==='shop'&&
      !current?.phaseHistory?.some(row=>row.phase==='shop')){
     const owner=brokeBoy.opening(state);
     if(owner){
       if(['marketWatcher','endGym'].includes(timing.phaseStateRecord(next)?.flowState))return 'Resolve Broke Boy Bonus during open Shopping first.';
       expected[key]=owner;
     }
   }
   if(undoDecision?.type==='undoBrokeBoyBonus'&&expected[key]?.id===undoDecision.id)expected[key]={playerId:undoDecision.playerId};
   if(undoDecision?.type==='undoRefereeBoundary'&&undoDecision.opensBrokeBoyBonus&&expected[key]&&!expected[key].choice)delete expected[key];
   if(!equal(expected,offers(next)))return 'Broke Boy Bonus requires its Shop opening and owner choice.';
   const payments=s=>(s.moneyLedger||[]).filter(row=>row.sourceType==='perk-broke-boy-bonus');
   if(!equal(payments(state).filter(row=>!(undoDecision?.type==='undoBrokeBoyBonus'&&row.id===undoDecision.id)),payments(next)))return 'Broke Boy Bonus payments require a Shop command.';
 }
 const markers=s=>Object.entries(s?.phaseState||{}).filter(([,phase])=>phase?.shopOrderSettlementId).map(([gym,phase])=>[gym,phase.shopOrderSettlementId]);
 const before=markers(game.state).filter(([,id])=>!(undoDecision?.type==='undoShopOrders'&&id===undoDecision.id));
 if(!equal(before,markers(next)))return 'End Shopping must settle orders through the Shop command.';
 const passes=state=>Object.entries(state?.phaseState||{}).flatMap(([key,phase])=>Object.entries(phase.marketWatcherPasses||{}).map(([owner,id])=>[key,owner,id]));
 const priorPasses=passes(game.state).filter(([,owner,id])=>!(undoDecision?.type==='undoMarketWatcherPass'&&undoDecision.id===id&&undoDecision.playerId===owner));
 if(!equal(priorPasses,passes(next)))return 'Market Watcher passes require a Shop command.';
 const allowed=['undoServerShopPurchase','undoDepartmentTransaction'].includes(undoDecision?.type)?undoDecision.ledger?.id:null;
 const groupUndo=undoDecision?.type==='undoShopOrders'?undoDecision.ledgerIds:[];
 const rows=state=>(state?.moneyLedger||[]).filter(row=>(row.breakdown?.breederTm||row.breakdown?.shopRegular||row.breakdown?.blackMarket||row.breakdown?.shopOrderSettlementId||row.breakdown?.firesale||row.breakdown?.marketWatcher||row.breakdown?.marketWatcherCopy||row.breakdown?.marketWatcherOffer)&&row.id!==allowed&&!groupUndo.includes(row.id));
 return equal(rows(game.state),rows(next))?'':'Market Watcher and Firesale receipts require authoritative Shop commands.';
}
return {quote,apply,reason,reverse,product,snapshotConflict,houseOddsSavings,regularAvailable,regularSavings,withRegularDiscount,departmentPrice,blackMarketAvailable,blackMarketEligible,blackMarketSavings,withBlackMarket};
});
