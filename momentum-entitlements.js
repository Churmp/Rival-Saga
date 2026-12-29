(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SagaMomentumEntitlements=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const firesaleCap=5000;

  function earned(state,playerId,kind) {
    return (state.gymResults||[]).flatMap(result=>{
      if(!result.finalizedAt||!result.paymentId||result.undone)return [];
      return (result.momentumRewards||[]).filter(row=>row.id&&row.playerId===playerId&&row.kind===kind
        &&row.sourcePaymentId===result.paymentId&&row.status==='pending').map(row=>({id:row.id,series:result.series,gym:result.gym}));
    });
  }

  function elapsed(state,source,series,gym) {
    if(source.series===series)return Number(gym)-Number(source.gym);
    const order=state.seriesOrder||[],start=order.indexOf(source.series),end=order.indexOf(series);
    return start>=0&&end>start?(end-start)*9+Number(gym)-Number(source.gym):-1;
  }

  function extraAction(state,playerId,series,gym) {
    return earned(state,playerId,'extra-action').some(source=>elapsed(state,source,series,gym)===1)?1:0;
  }

  function firesale(state,playerId,shopping) {
    if(!shopping)return {entitlementIds:[],remaining:0};
    const uses=(state.moneyLedger||[]).filter(row=>row.playerId===playerId&&row.sourceType==='shop-purchase'&&!row.undone&&row.breakdown?.firesale);
    const current=uses.filter(row=>row.series===state.series&&Number(row.gym)===Number(state.gym));
    if(current.length)return {entitlementIds:current[0].breakdown.firesale.entitlementIds,
      remaining:Math.max(0,firesaleCap-current.reduce((sum,row)=>sum+row.breakdown.firesale.savings,0))};
    const used=new Set(uses.flatMap(row=>row.breakdown.firesale.entitlementIds));
    const entitlementIds=earned(state,playerId,'firesale').filter(source=>!used.has(source.id)
      &&elapsed(state,source,state.series,state.gym)>=0).map(source=>source.id);
    return {entitlementIds,remaining:entitlementIds.length?firesaleCap:0};
  }

  function eligible(shopType,item) {
    if(shopType==='tms')return true;
    if(shopType==='tokens')return !['game-corner','legacy'].includes(item.tokenType);
    return shopType==='items'&&!item.shopAction&&(item.type||'ITEM')==='ITEM'&&item.id!=='legacy-ticket';
  }

  function savings(price,remaining) {
    return Math.min(remaining,Math.floor(price/2));
  }

  function purchaseDiscount(price, firesaleRemaining, followPurchase=false) {
    const firesaleSavings=savings(price,Math.max(0,firesaleRemaining));
    const watcherSavings=followPurchase?Math.min(price,500):0;
    // On a tie the trainer can explicitly use Market Watcher or check out normally with Firesale.
    return watcherSavings && watcherSavings>=firesaleSavings
      ? {amount:watcherSavings,source:'market-watcher'}
      : {amount:firesaleSavings,source:firesaleSavings?'firesale':''};
  }

  return {extraAction,firesale,eligible,savings,purchaseDiscount};
});
