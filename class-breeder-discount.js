(function(root,factory){
  const server=typeof module==='object'&&module.exports;
  const api=factory(server?require('./class-ability-source'):root.SagaClassAbilitySource,
    server?require('./provisional-declaration-runtime'):root.rivalSagaProvisionalDeclarationRuntime,
    server?require('./momentum-entitlements'):root.SagaMomentumEntitlements);
  if(server)module.exports=api;else root.SagaClassBreederDiscount=api;
})(typeof globalThis==='object'?globalThis:this,function(classes,timing,momentum){
  'use strict';
  const cash=()=>typeof module==='object'&&module.exports?require('./cash-income'):globalThis.SagaCashIncome;
  // Derive use from the purchase's existing ledger so its ordinary inverse restores it.
  function available(state,playerId){
    if(timing.phaseFor(state)!=='shop'||timing.phaseStateRecord(state)?.flowState==='endGym')return false;
    if(!classes.forAbility(state,playerId,'breeder.tm-discount'))return false;
    return !(state.moneyLedger||[]).some(row=>row.playerId===playerId&&row.sourceType==='shop-purchase'
      &&row.series===state.series&&Number(row.gym)===Number(state.gym)&&!row.undone&&row.breakdown?.breederTm);
  }
  function withDiscount(price,current,eligible){
    const amount=eligible?Math.floor(price/2):0;
    return amount>current.amount?{amount,source:'breeder'}:current;
  }
  // Quotes do not consume anything. Persist receipt only with a successful purchase.
  // Lines are authoritative, validated products in the existing cart order.
  function quote(state,playerId,lines,{firesaleRemaining=0,followPurchase=false}={}){
    let pending=available(state,playerId),remaining=Math.max(0,firesaleRemaining),receipt=null,total=0;
    const prices=[];
    for(const [lineIndex,line] of lines.entries()){
      if(!Number.isSafeInteger(line.quantity)||line.quantity<1||!Number.isSafeInteger(line.item?.price)||line.item.price<0)throw Error('Invalid discount quote product.');
      for(let unit=0;unit<line.quantity;unit++){
        const price=line.item.price,eligible=momentum.eligible(line.shopType,line.item);
        let discount=momentum.purchaseDiscount(price,eligible?remaining:0,eligible&&followPurchase);
        if(pending&&line.shopType==='tms'){
          const saving=Math.floor(price/2);
          discount=withDiscount(price,discount,true);
          receipt={catalogId:line.id,lineIndex,unit,savings:discount.source==='breeder'?saving:0};
          pending=false;
        }
        const settled=cash().purchasePrice(price,discount.amount);
        discount={...discount,amount:settled.discount};
        if(receipt?.lineIndex===lineIndex&&receipt.unit===unit)receipt.savings=discount.source==='breeder'?discount.amount:0;
        if(discount.source==='firesale')remaining-=discount.amount;
        prices.push({lineIndex,unit,price:settled.finalPrice,savings:discount.amount,source:discount.source});
        total+=settled.finalPrice;
      }
    }
    return {total,prices,receipt,firesaleSavings:Math.max(0,firesaleRemaining)-remaining};
  }
  // Shared Breeder TM guidance. Saved Daycare rewards survive Class changes
  // independently of shop discounts. Undo may restore a skipped recipient.
  function pendingDaycareTm(state,playerId){
    const operations=state.effectOperations||[];
    const returns=operations.filter(r=>r.operationType==='rescueShelterReturn'&&
      r.targetPlayerId===playerId&&r.choices?.length);
    if(!returns.length)return;
    const settled=new Set(operations.filter(r=>r.operationType==='rescueShelterTm').map(r=>r.id));
    return returns.find(r=>!settled.has(r.id+':tm')&&state.pokemonRecords?.some(p=>
      p.id===r.pokemonId&&p.trainerId===playerId&&p.rosterType==='Active'&&!['Released','Removed'].includes(p.status)));
  }
  return {available,quote,withDiscount,pendingDaycareTm};
});
