(function(root,factory){
  const server=typeof module==='object'&&module.exports;
  const api=factory(server?require('./shop-checkout'):root.SagaShopCheckout,
    server?require('./provisional-declaration-runtime'):root.rivalSagaProvisionalDeclarationRuntime,
    server?require('./perk-broke-boy-bonus'):root.SagaBrokeBoyBonus,
    server?require('./perk-sell-mechanic'):root.SagaSellMechanic,
    server?require('./payday-costs'):root.SagaPaydayCosts,
    server?require('./cash-income'):root.SagaCashIncome);
  if(server)module.exports=api;else root.SagaShopOrders=api;
})(globalThis,function(checkout,timing,bonus,selling,payday,cash){
  'use strict';
  const key=s=>s.series+':G'+Number(s.gym);
  const isOpen=s=>timing.phaseFor(s)==='shop'&&!['marketWatcher','endGym'].includes(timing.phaseStateRecord(s)?.flowState);
  const badge={id:'utility-badge-point',shopType:'items'};
  const isBadge=l=>l.id===badge.id&&['items','utility'].includes(l.shopType);
  function orders(game){
    return game.state&&game.pendingShopOrders?.gymKey===key(game.state)?game.pendingShopOrders.byPlayer:{};
  }
  function merge(lines,additional){
    const rows=lines.map(l=>({...l}));
    const saleIds=new Set(rows.filter(selling.isSale).map(l=>l.id));
    for(const line of additional){
      if(selling.isSale(line)){
        if(Object.keys(line).some(k=>!['shopType','id','quantity','assignmentId'].includes(k)&&!(line.shopType==='trail'&&k==='fullQuantity'))||
          (line.shopType!=='sale'?(!Number.isSafeInteger(line.quantity)||line.quantity<1):line.quantity!==1)||
          ![line.id,line.assignmentId].every(v=>typeof v==='string'&&v.length>0&&v.length<=200)||saleIds.has(line.id))
          throw Error('Select each owned inventory copy once.');
        rows.push({...line});saleIds.add(line.id);continue;
      }
      if(!line||Object.keys(line).some(k=>!['shopType','id','quantity','regularUnit','blackMarketUnit'].includes(k))||
        (line.blackMarketUnit!==undefined&&(!Number.isInteger(line.blackMarketUnit)||line.blackMarketUnit<1||line.blackMarketUnit>line.quantity||
          !checkout.blackMarketEligible(line.shopType,line.id)))||
        (line.regularUnit!==undefined&&(!Number.isInteger(line.regularUnit)||line.regularUnit<1||line.regularUnit>line.quantity))||
        !['items','tokens','tms','utility'].includes(line.shopType)||typeof line.id!=='string'||!line.id||line.id.length>160||
        !Number.isInteger(line.quantity)||line.quantity<1||line.quantity>99)throw Error('Choose a valid product and quantity.');
      const item=isBadge(line)?{...line,...badge}:line;
      const row=rows.find(r=>r.shopType===item.shopType&&r.id===item.id);
      if(row&&(item.regularUnit||item.blackMarketUnit))throw Error('Select the unit on a single order line.');
      if(row)row.quantity+=item.quantity;else rows.push({...item});
      if(row?.quantity>99||rows.length-saleIds.size>100)throw Error('An order may contain up to 100 products and 99 of each.');
    }
    return rows;
  }
  function quote(state,playerId,lines){
    const p=state.players.find(row=>row.id===playerId);
    const markets=lines.filter(l=>l.blackMarketUnit);
    if(markets.length>1)throw Error('Select only one unit for Black Market.');
    const [market]=markets;
    const blackMarketSelection=market?{shopType:market.shopType,id:market.id,unit:market.blackMarketUnit}:undefined;
    const chosen=lines.filter(l=>l.regularUnit);
    if(chosen.length>1)throw Error('Select only one unit for Shop Regular.');
    const selected=chosen[0];
    const regularSelection=selected?{shopType:selected.shopType,id:selected.id,unit:selected.regularUnit}:undefined;
    const sales=lines.filter(selling.isSale);
    if(new Set(sales.map(line=>line.id)).size!==sales.length)throw Error('Select each owned inventory copy once.');
    const saleGroups=['sale','salvage','trail'].map(kind=>sales.filter(line=>line.shopType===kind))
      .filter(group=>group.length).map(group=>selling.quote(state,p,group));
    const sale=saleGroups.length<2?(saleGroups[0]||null):{
      income:{amount:saleGroups.reduce((sum,g)=>sum+g.income.amount,0)},
      fee:saleGroups.reduce((sum,g)=>sum+g.fee,0),charges:saleGroups.flatMap(g=>g.charges)};
    const catalog=lines.filter(l=>!isBadge(l)&&!selling.isSale(l)).map(({shopType,id,quantity})=>({shopType,id,quantity}));
    const goods=catalog.length?checkout.quote(state,{playerId,lines:catalog,regularSelection,blackMarketSelection}):{lines:[],total:0,used:0};
    const badgeCount=lines.find(isBadge)?.quantity||0,prior=Number(p.badgePurchasesThisSeries||0);
    if(!Number.isSafeInteger(prior)||prior<0||!Number.isFinite(p.balance))throw Error('Invalid Shop account.');
    const badgePrices=Array.from({length:badgeCount},(_,i)=>4000+1000*(prior+i));
    let badgeDiscount;
    if(selected&&isBadge(selected)&&checkout.regularAvailable(state,playerId)){
      const index=regularSelection.unit-1,savings=checkout.regularSavings(badgePrices[index]);
      badgePrices[index]-=savings;badgeDiscount={...regularSelection,savings};
    }
    const badgeTotal=badgePrices.reduce((sum,n)=>sum+n,0);
    const rows=goods.lines.map(l=>({id:l.id,shopType:l.shopType,quantity:l.quantity,name:l.item.name,prices:l.prices.map(unit=>unit.price)}));
    if(badgeCount)rows.push({...badge,name:'Badge Point',quantity:badgeCount,prices:badgePrices});
    const total=goods.total+badgeTotal,charge=total-goods.used;
    return {rows,catalog,badgeCount,badgeTotal,badgePrices,total,credit:goods.used,charge,sale,saleGroups,
      balanceAfter:p.balance+(sale?sale.income.amount-sale.fee:0)-charge,
      blackMarketSelection,blackMarket:goods.blackMarket,regularSelection,shopRegular:badgeDiscount||goods.shopRegular,badgeDiscount};
  }
  function edit(game,playerId,lines,replace){
    if(!isOpen(game.state))throw Error('Shopping has closed.');
    if(!Array.isArray(lines)||lines.filter(l=>!selling.isSale(l)).length>100||(!lines.length&&!replace)||(!replace&&lines.some(selling.isSale)))throw Error('Invalid Shop order.');
    const byPlayer={...orders(game)},order=merge(replace?[]:byPlayer[playerId]||[],lines);
    const market=lines.find(l=>l.blackMarketUnit);
    if(market&&(!replace||!checkout.blackMarketAvailable(game.state,playerId))){
      if(!replace||!byPlayer[playerId]?.some(l=>l.id===market.id&&l.shopType===market.shopType&&l.blackMarketUnit===market.blackMarketUnit))
        throw Error('Black Market is unavailable for this order.');
      delete order.find(l=>l.blackMarketUnit).blackMarketUnit;
    }
    const selected=lines.find(l=>l.regularUnit);
    const keepsSelection=selected&&byPlayer[playerId]?.some(l=>l.id===selected.id&&l.shopType===selected.shopType&&l.regularUnit===selected.regularUnit);
    if(selected&&(!replace||(!keepsSelection&&!checkout.regularAvailable(game.state,playerId))))
      throw Error('Shop Regular is unavailable for this order.');
    quote(game.state,playerId,order);
    if(order.length)byPlayer[playerId]=order;else delete byPlayer[playerId];
    game.pendingShopOrders={gymKey:key(game.state),byPlayer};
    return order;
  }
  const account=p=>Object.fromEntries(['balance','inventory','badgePoints','badgePurchasesThisSeries','legacyTicketPurchasesThisSeries'].filter(k=>Object.hasOwn(p,k)).map(k=>[k,structuredClone(p[k])]));
  function settle(game,now,id){
    const s=game.state,byPlayer=orders(game);
    if(bonus.pending(s))throw Error('Resolve Broke Boy Bonus before ending Shopping.');
    if(!isOpen(s)||!Object.keys(byPlayer).length)throw Error('No open Shop orders to settle.');
    const ready=s.players.filter(p=>byPlayer[p.id]).map(p=>{
      try{
        const q=quote(s,p.id,byPlayer[p.id]);
        if(q.sale?.fee>0&&p.balance<q.sale.fee)throw Error('Payday requires $'+q.sale.fee.toLocaleString()+' before the sale.');
        return {p,q};
      }catch(e){throw Error((p.name||'Trainer')+' must edit their Shop order: '+e.message);}
    });
    if(ready.length!==Object.keys(byPlayer).length)throw Error('An order belongs to a missing trainer.');
    const paydayBalances=new Map();
    for(const {q} of ready)for(const charge of q.sale?.charges||[]){
      const p=s.players.find(p=>p.id===charge.playerId);
      const entry=paydayBalances.get(p.id)||{playerId:p.id,before:p.balance,income:0};
      entry.income+=cash.quote(s,p.id,charge.amount).amount;paydayBalances.set(p.id,entry);
    }
    for(const {p,q} of ready){
      const closingBalance=q.balanceAfter+(paydayBalances.get(p.id)?.income||0);
      if(q.charge>0&&closingBalance<0)throw Error((p.name||'Trainer')+' must edit their Shop order: short by $'+(-closingBalance).toLocaleString());
    }
    const phaseKey=key(s),phaseBefore=structuredClone(timing.phaseStateRecord(s)||null),accounts=[],ledgerIds=[],logIds=[];
    const sales=[],payments=[];
    const openingAccounts=new Map(ready.map(({p})=>[p.id,account(p)]));
    for(const {p,q} of ready)for(const group of q.saleGroups.filter(group=>group.fee)){
      const paymentId=id+(group.trail?':trail-payday:':group.salvage?':salvage-payday:':':payday:')+p.id;
      const payment=payday.commit(game,{payerId:p.id,sourceEffectId:id+(group.trail?':trail:':group.salvage?':salvage:':':sale:')+p.id,paymentId},now);
      payments.push(payment);
    }
    for(const {p,q} of ready){
      const before=openingAccounts.get(p.id);
      for(const group of q.saleGroups){
        const change=selling.commit(game,p,group,id,now);
        sales.push(change);ledgerIds.push(change.ledgerId);
        const logId=change.ledgerId+':log';logIds.push(logId);
        (s.log||=[]).unshift({id:logId,playerId:p.id,player:p.name,action:group.salvage?'class':'perk',category:'purchases',type:group.trail?'class-trailside-trading':group.salvage?'class-salvage-market':'sell-mechanic',
          item:'Sold '+group.items.map(item=>item.name).join(', ')+(group.counters?' · Trail Counters spent: '+group.counters:''),ledgerEntryId:change.ledgerId,
          series:s.series,gym:s.gym,phase:'shop',timestamp:now,undoable:false});
      }
      if(q.catalog.length){
        checkout.apply(game,{playerId:p.id,lines:q.catalog,regularSelection:q.regularSelection,blackMarketSelection:q.blackMarketSelection},now,false);
        const receipt=s.moneyLedger[0];receipt.breakdown.shopOrderSettlementId=id;ledgerIds.push(receipt.id);
        s.log[0].undoable=false;delete s.log[0].undoData;logIds.push(s.log[0].id);
      }
      if(q.badgeCount){
        const balanceBefore=p.balance;p.balance-=q.badgeTotal;p.badgePoints=Number(p.badgePoints||0)+q.badgeCount;
        p.badgePurchasesThisSeries=Number(p.badgePurchasesThisSeries||0)+q.badgeCount;
        const ledgerId=id+':badges:'+p.id;ledgerIds.push(ledgerId);
        (s.moneyLedger||=[]).unshift({id:ledgerId,playerId:p.id,series:s.series,gym:s.gym,phase:'shop',timestamp:now,
          amount:-q.badgeTotal,direction:'spend',sourceType:'badge-point-purchase',sourceLabel:'Badge Point purchase',balanceBefore,balanceAfter:p.balance,
          breakdown:{shopOrderSettlementId:id,quantity:q.badgeCount,prices:q.badgePrices,...(q.badgeDiscount?{shopRegular:q.badgeDiscount}:{})}});
      }
      accounts.push({playerId:p.id,before,after:account(p)});
    }
    s.phaseState||={};
    const phase=timing.phaseStateRecord(s)||(s.phaseState[phaseKey]={currentPhase:'shop'});
    phase.flowState='marketWatcher';phase.flowStateUpdatedAt=now;phase.shopOrderSettlementId=id;
    (phase.phaseHistory||=[]).push({series:s.series,gym:s.gym,phase:'shop',flowState:'marketWatcher',enteredAt:now,completedAt:null});
    const decision={id,type:'undoShopOrders',status:'available',series:s.series,gym:s.gym,phaseBefore,accounts,ledgerIds,logIds,orders:structuredClone(byPlayer)};
    if (phaseBefore?.flowState === "shopping") decision.phaseReturn = { from: "shopping", to: "marketWatcher", restoresOrders: true };
    if(sales.length)decision.sales=sales;
    if(payments.length){
      decision.salePaymentIds=payments.map(payment=>payment.id);
      decision.otherPayees=[...paydayBalances.values()].filter(row=>!openingAccounts.has(row.playerId))
        .map(({playerId,before,income})=>({playerId,before,after:before+income}));
    }
    (s.log||=[]).unshift({id,action:'purchase',category:'purchases',type:'shop-settlement',item:'Settled Shop orders',series:s.series,gym:s.gym,phase:'shop',timestamp:now,undoable:true,undoData:{actionType:'undoShopOrders'}});
    delete game.pendingShopOrders;
    return decision;
  }
  function reason(game,d){
    const s=game.state,phase=timing.phaseStateRecord(s);
    if(key(s)!==d.series+':G'+d.gym||phase?.flowState!=='marketWatcher'||phase.shopOrderSettlementId!==d.id)return 'Return to this Shop closing step first.';
    if(Object.keys(phase.marketWatcherPasses||{}).length||(s.moneyLedger||[]).some(r=>r.series===s.series&&r.gym===s.gym&&r.breakdown?.marketWatcherCopy&&!r.undone))return 'Undo Market Watcher decisions first.';
    if(d.accounts.some(a=>JSON.stringify(account(s.players.find(p=>p.id===a.playerId)||{}))!==JSON.stringify(a.after)))return 'Undo later Shop account changes first.';
    for(const sale of d.sales||[]){const reason=selling.undoReason(s,sale);if(reason)return reason;}
    if(d.otherPayees?.some(row=>s.players.find(p=>p.id===row.playerId)?.balance!==row.after))return 'Undo later Payday balance changes first.';
    for(const id of d.salePaymentIds||[]){
      const receipt=game.paydayPaymentReceipts?.find(r=>r.id===id&&r.status==='paid');
      if(!receipt||JSON.stringify((s.moneyLedger||[]).filter(r=>r.paydayPaymentId===id))!==JSON.stringify(receipt.ledger))return 'The sale’s Payday receipt has changed.';
    }
    return d.ledgerIds.every(id=>s.moneyLedger?.some(r=>r.id===id&&r.breakdown?.shopOrderSettlementId===d.id))?'':'The Shop receipts have changed.';
  }
  function reverse(game,d){
    const s=game.state;
    for(const a of d.accounts){
      const p=s.players.find(p=>p.id===a.playerId);
      for(const k of Object.keys(a.after))if(!Object.hasOwn(a.before,k))delete p[k];
      Object.assign(p,structuredClone(a.before));
    }
    for(const sale of d.sales||[])selling.reverse(s,sale);
    for(const row of d.otherPayees||[])s.players.find(p=>p.id===row.playerId).balance=row.before;
    for(const id of d.salePaymentIds||[])game.paydayPaymentReceipts.find(r=>r.id===id).status='reversed';
    s.moneyLedger=s.moneyLedger.filter(r=>!d.ledgerIds.includes(r.id)&&!d.salePaymentIds?.includes(r.paydayPaymentId));
    s.log=s.log.filter(r=>!d.logIds.includes(r.id));
    const phase=timing.phaseStateRecord(s);
    for(const k of ['flowState','flowStateUpdatedAt','shopOrderSettlementId','phaseHistory']){
      if(d.phaseBefore&&Object.hasOwn(d.phaseBefore,k))phase[k]=structuredClone(d.phaseBefore[k]);else delete phase[k];
    }
    // Settlement can create the first phase record. Leaving that empty shell
    // behind makes earlier trade snapshots look like a different phase.
    if(d.phaseBefore===null&&s.phaseState[key(s)]===phase&&phase.currentPhase==='shop'&&Object.keys(phase).length===1){
      delete s.phaseState[key(s)];
    }
    game.pendingShopOrders={gymKey:key(s),byPlayer:structuredClone(d.orders)};
  }
  return {orders,edit,quote,settle,reason,reverse,isOpen,badge};
});
