'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util'),shop=require('./shop-data.js'),choices=require('./shop-choice-data.js').staticShopChoiceDefinitions,timing=require('./provisional-declaration-runtime.js');
const slug=v=>String(v).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const catalogs={items:[...shop.itemShopData,...shop.trainerResourceItemShopData],tms:shop.tmShopData,tokens:require('./token-shop-data.js'),utility:shop.utilityShopData};
function product(type,id){const list=catalogs[type];if(!list)return null;let p=list.find(p=>p.id===id);if(p)return choices[p.name]?null:p;for(const base of list){const name=choices[base.name]?.options.find(name=>base.id+'--'+slug(name)===id);if(name)return {...base,id,name};}return null;}
const fields=p=>({balance:p.balance,inventory:structuredClone(p.inventory||[]),legacyTicketPurchasesThisSeries:Number(p.legacyTicketPurchasesThisSeries||0)});
function apply(game,c,now){
 const s=game.state,p=s.players.find(p=>p.id===c.playerId),phase=timing.phaseFor(s);
 if(!Array.isArray(c.lines)||!c.lines.length||c.lines.length>100||c.lines.some(l=>!l||Object.keys(l).some(k=>!['id','shopType','quantity'].includes(k))||typeof l.id!=='string'||l.id.length>160||!Number.isInteger(l.quantity)||l.quantity<1||l.quantity>99))throw Error('Invalid cart.');
 const before=fields(p);let legacy=before.legacyTicketPurchasesThisSeries,total=0;
 const lines=c.lines.map(l=>{const item=product(l.shopType,l.id);if(!item||item.cannotPurchase||item.shopAction)throw Error('Unavailable catalog product.');
 const op=timing.actionDecisionContext(s).operation;
 if(phase!=='shop'&&!(phase==='action'&&!item.shopPhaseOnly&&['items','tms'].includes(l.shopType)&&op?.playerId===p.id&&op.locationId==='department-store'))throw Error('This purchase is not available in the current phase.');
 const level=Number.isFinite(Number(item.level))?Number(item.level)-1:({'Safari Zone':0,'Level 1':0,'1 Badge':0,Pokeball:1,'Level 2':1,'2 Badges':1,'Great Ball':2,'Level 3':2,'3 Badges':2,'Ultra Ball':3,'Level 4':3,'4 Badges':3,'Master Ball':4,'Level 5':4,'5 Badges':4}[item.tier]||0);
 if(l.shopType==='tms'&&level>Math.max(0,p.shopLevels?.tms||0))throw Error('This TM is not unlocked.');
 const prices=[];for(let i=0;i<l.quantity;i++){const price=item.name==='Legacy Ticket'?4000+1000*legacy++:Number(item.price||0);if(!Number.isSafeInteger(price)||price<0)throw Error('Invalid catalog price.');prices.push(price);total+=price;}
 return {...l,item,prices};});
 if(c.expectedTotal!==undefined&&c.expectedTotal!==total)throw Error('Shop prices changed. Rebuild the cart before purchasing.');
 const credits=phase==='shop'?(p.inventory||[]).filter(i=>i.type==='SHOP_CREDIT'&&i.series===s.series&&Number(i.gym)===Number(s.gym)):[];
 const available=credits.reduce((sum,i)=>sum+Math.max(0,Number(i.amount||0)),0),used=Math.min(total,available);
 if(!Number.isFinite(available)||!Number.isFinite(p.balance)||p.balance<total-used)throw Error('Insufficient funds.');
 let remaining=used;for(const credit of credits){const amount=Math.min(remaining,Math.max(0,Number(credit.amount||0)));credit.amount-=amount;remaining-=amount;}
 p.balance-=total-used;p.legacyTicketPurchasesThisSeries=legacy;const purchaseId=randomUUID();
 for(const l of lines)for(const price of l.prices){const i=l.item,type=l.shopType==='tms'?'TM':l.shopType==='tokens'?(['game-corner','legacy'].includes(i.tokenType)?'TICKET':'TOKEN'):(i.type||'ITEM');(p.inventory||=[]).unshift({purchaseId,id:randomUUID(),catalogId:i.id,name:i.name,type,moveType:l.shopType==='tms'?i.type:undefined,tokenType:i.tokenType,tier:i.tier,price,originalPrice:i.price,discountPercent:0,description:i.description||'',purchasedAt:now});}
 const ledger={id:randomUUID(),playerId:p.id,amount:-(total-used),direction:'spend',sourceType:'shop-purchase',sourceLabel:'Shop checkout',series:s.series,gym:s.gym,phase,timestamp:now,balanceBefore:before.balance,balanceAfter:p.balance,breakdown:{purchaseId,total,shopCredit:used}};(s.moneyLedger||=[]).unshift(ledger);
 const id=randomUUID();(s.log||=[]).unshift({id,playerId:p.id,player:p.name,action:'purchase',category:'purchases',type:'cart',item:lines.map(l=>l.quantity+'x '+l.item.name).join(', '),series:s.series,gym:s.gym,phase,timestamp:now,price:total,ledgerEntryId:ledger.id,undoable:true,undoData:{actionType:'undoServerShopPurchase',playerId:p.id}});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoServerShopPurchase',playerId:p.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',before,after:fields(p),ledger});
}
function reason(game,d){return !equal(fields(game.state.players.find(p=>p.id===d.playerId)||{}),d.after)||!equal(game.state.moneyLedger?.find(l=>l.id===d.ledger.id),d.ledger)?'Undo later balance or inventory changes first.':'';}
function reverse(game,d){Object.assign(game.state.players.find(p=>p.id===d.playerId),structuredClone(d.before));game.state.moneyLedger=game.state.moneyLedger.filter(l=>l.id!==d.ledger.id);}
module.exports={apply,reason,reverse,product};
