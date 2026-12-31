(function(root,factory){
  const server=typeof module==='object'&&module.exports;
  const api=factory(server?require('./perk-runtime'):root.SagaPerkRuntime,
    server?require('./action-phase-balance'):root.rivalSagaActionPhaseBalance,
    server?require('./shop-data'):root.rivalSagaShopData,
    server?require('./cash-income'):root.SagaCashIncome,
    server?require('./payday-costs'):root.SagaPaydayCosts,
    server?require('./shop-checkout'):root.SagaShopCheckout,
    server?require('./class-ability-source'):root.SagaClassAbilitySource,
    server?require('./token-shop-data'):defaultTokenShopData,
    server?require('./fully-paralyzed-access'):root.SagaFullyParalyzedAccess,
    server?require('./token-value'):root.SagaTokenValue);
  if(server)module.exports=api;else root.SagaSellMechanic=api;
})(globalThis,function(perks,pricing,shop,cash,payday,checkout,classes,tokens,paralysis,tokenValue){
  'use strict';
  const isSale=line=>['sale','salvage','trail'].includes(line?.shopType);
  function trailSource(state,playerId){
    const source=classes.forNative(state,playerId,'hiker.trailside-trading');
    if(!source?.instanceId)return;
    const progress=typeof module==='object'&&module.exports?
      require('./acquisition-history').classProgress(state,playerId):
      globalThis.currentPrivateGameplayView?.()?.acquisitionProgress?.find(r=>r.playerId===playerId);
    if(progress?.hikerInstance===source.instanceId)return {id:source.instanceId,counters:progress.trail.counters};
  }
  function salvageSource(state,playerId){return classes.forAbility(state,playerId,'mechanic.salvage-market')?.instanceId;}
  function products(player,salvage=false,state,trail=false){
    const result=new Map(),seen=new Set();
    for(const entry of player.inventory||[]){
      if(seen.has(entry.id)){result.delete(entry.id);continue;}
      seen.add(entry.id);
      if(!pricing.resaleEligible(entry))continue;
      const available=salvage?paralysis.availableQuantity(state,player.id,entry):1;
      if(!Number.isSafeInteger(available)||available<1)continue;
      const type=String(entry.type||'').toUpperCase(),tm=type.includes('TM');
      if(trail&&(tm||type!=='ITEM'||entry.tokenType))continue;
      if(salvage && (type==='TOKEN'||entry.tokenType)){
        const token=tokens.find(t=>t.id===(entry.tokenDefinitionId||entry.catalogId)) ||
          tokens.find(t=>t.name===entry.name||t.legacyNames?.includes(entry.name));
        const price=token?.price??tokenValue.listedValue(entry,tokens);
        if(!entry.inventoryCategoryContainer&&Number.isSafeInteger(price)&&price>0)
          result.set(entry.id,{id:entry.id,name:token?.name||entry.name,listedPrice:price,salePrice:cash.roundIncome(price/2),available});
        continue;
      }
      if(!tm&&!type.includes('ITEM'))continue;
      const list=tm?shop.tmShopData:shop.itemShopData;
      const product=entry.catalogId ? list.find(p=>p.id===entry.catalogId)||checkout.product(tm?'tms':'items',entry.catalogId)
        : list.find(p=>p.name===entry.name);
      if(!product||product.cannotPurchase||product.shopAction||!Number.isSafeInteger(product.price)||product.price<0)continue;
      if(!tm&&!list.some(p=>p.id===product.id||product.id.startsWith(p.id+'--')))continue;
      result.set(entry.id,{id:entry.id,name:product.name,listedPrice:product.price,salePrice:salvage?cash.roundIncome(product.price/2):pricing.salePrice(product.price),...(salvage?{available}:{})});
    }
    return result;
  }
  function quote(state,player,lines){
    if(new Set(lines.map(l=>l.id)).size!==lines.length||lines.some(l=>l.shopType==='sale'&&l.quantity!==1))
      throw Error('Select each owned inventory copy once.');
    const trail=lines[0].shopType==='trail',salvage=trail||lines[0].shopType==='salvage';
    const candidate=trail?trailSource(state,player.id):salvage?{id:salvageSource(state,player.id)}:perks.sellMechanicUses(state,player.id).find(use=>use.id===lines[0].assignmentId);
    if(!candidate?.id||lines.some(l=>l.assignmentId!==candidate.id||l.shopType!==lines[0].shopType)||
      (!salvage&&(state.perkSystem?.assignments||[]).filter(a=>a.id===candidate.id).length>1))
      throw Error('The selected '+(trail?'Trailside Trading':salvage?'Salvage Market':'Sell Mechanic')+' use is unavailable. Clear or change the sale.');
    let counters=0;
    const eligible=products(player,salvage,state,trail),items=lines.map(line=>{
      const item=eligible.get(line.id);
      if(!item)throw Error('A selected inventory copy is no longer eligible. Clear or change the sale.');
      if(salvage&&(!Number.isSafeInteger(line.quantity)||line.quantity<1||line.quantity>item.available))throw Error('Review the available sale quantity.');
      if(trail){
        const full=line.fullQuantity??0;
        if(!Number.isSafeInteger(full)||full<0||full>line.quantity||counters+full>candidate.counters)
          throw Error('Review your Trail Counters and full-price quantity.');
        counters+=full;
        return {...item,quantity:line.quantity,fullQuantity:full};
      }
      return salvage?{...item,quantity:line.quantity}:item;
    });
    const income=cash.quote(state,player.id,items.reduce((sum,item)=>sum+item.salePrice*(item.quantity||1)+(item.fullQuantity||0)*(item.listedPrice-item.salePrice),0));
    const charges=payday.quote(state,{payerId:player.id});
    return {candidate,items,income,charges,fee:charges.reduce((sum,c)=>sum+c.amount,0),salvage,...(trail?{trail:true,counters}:{})};
  }
  function commit(game,player,sale,id,now){
    const s=game.state,source=sale.candidate;
    const ledgerId=id+(sale.trail?':trail:':sale.salvage?':salvage:':':sale:')+player.id;
    const payment=sale.counters?require('./class-trail-counters').spend(s,player.id,sale.counters,ledgerId):null;
    let perkChange;
    if(!sale.salvage){
      const previous=structuredClone(s.perkSystem?.assignments?.find(a=>a.id===source.id)||null);
      const otherOwners=s.players.filter(p=>p.id!==player.id&&perks.sources(s,p.id,'the-sell-mechanic').length).map(p=>p.id);
      perkChange={previous,otherOwners,use:perks.spendConsumable(s,player,source)};
    }
    const sold=new Map(sale.items.map(item=>[item.id,item]));
    player.inventory=player.inventory.filter(item=>{
      if(!sold.has(item.id))return true;
      if(sale.salvage&&item.quantity>sold.get(item.id).quantity){item.quantity-=sold.get(item.id).quantity;return true;}
      return false;
    });
    const balanceBefore=player.balance;player.balance+=sale.income.amount;
    (s.moneyLedger||=[]).unshift({id:ledgerId,playerId:player.id,...sale.income,direction:'gain',
      sourceType:sale.trail?'class-trailside-trading':sale.salvage?'class-salvage-market':'perk-sell-mechanic',sourceLabel:sale.trail?'Trailside Trading':sale.salvage?'Salvage Market':'The Sell Mechanic',series:s.series,gym:s.gym,phase:'shop',timestamp:now,
      balanceBefore,balanceAfter:player.balance,breakdown:{shopOrderSettlementId:id,items:sale.items,assignmentId:source.id}});
    return {playerId:player.id,ledgerId,...(sale.salvage?{salvage:true}:perkChange),...(payment?{payment}:{})};
  }
  function undoReason(s,change){
    if(change.payment){
      try{require('./class-trail-counters').refund({...s},change.payment);}catch(error){return error.message;}
    }
    if(change.salvage)return '';
    const {playerId,use,otherOwners}=change;
    const rows=s.perkSystem?.assignments?.filter(a=>a.id===use.after.id)||[];
    if(rows.length!==1||JSON.stringify(rows[0])!==JSON.stringify(use.after)||
      JSON.stringify(s.players.find(p=>p.id===playerId)?.perks||[])!==JSON.stringify(use.afterNames))
      return 'Undo later changes to The Sell Mechanic first.';
    if(s.players.some(p=>p.id!==playerId&&!otherOwners.includes(p.id)&&perks.sources(s,p.id,'the-sell-mechanic').length))
      return 'Undo the later acquisition of The Sell Mechanic first.';
    return '';
  }
  function reverse(s,change){
    if(change.payment)require('./class-trail-counters').refund(s,change.payment);
    if(change.salvage)return;
    const index=s.perkSystem.assignments.findIndex(a=>a.id===change.use.after.id);
    if(change.previous)s.perkSystem.assignments[index]=structuredClone(change.previous);
    else s.perkSystem.assignments.splice(index,1);
    s.players.find(p=>p.id===change.playerId).perks=structuredClone(change.use.beforeNames);
  }
  return {isSale,products,quote,commit,undoReason,reverse,salvageSource,trailSource};
});
