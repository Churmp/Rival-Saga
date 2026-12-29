(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.SagaCashIncome=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const regions=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
 function active(state,playerId){
  const order=state.seriesOrder?.length?state.seriesOrder:regions;
  return (state.lingeringStatuses||[]).filter(s=>{
   if(s.type!=='advance-payment'||s.sourceType!=='victory-road'||s.status!=='active'||s.targetPlayerId!==playerId)return false;
   const start=order.indexOf(s.series),end=order.indexOf(state.series);
   if(start<0||end<0)return false;
   const age=(end-start)*9+Number(state.gym)-Number(s.gym);
   return age>=1&&age<=4;
  });
 }
 function quote(state,playerId,grossAmount){
  if(!Number.isSafeInteger(grossAmount))throw Error('Cash changes require whole-dollar amounts.');
  const ids=grossAmount>0?active(state,playerId).map(s=>s.id):[];
  const amount=ids.length?Math.floor(grossAmount/10)*5:grossAmount;
  return {amount,...(ids.length?{grossAmount,incomeReduction:grossAmount-amount,advancePaymentIds:ids}:{})};
 }
 // A signed balance already nets future income against debt. Only positive funds can be spent.
 const activationCost='Activation Cost',forcedPayment='Forced Payment';
 function available(balance){
  if(!Number.isSafeInteger(balance))throw Error('Restore a valid whole-dollar balance first.');
  return Math.max(0,balance);
 }
 function payment(balance,amount,paymentType){
  const funds=available(balance);
  if(!Number.isSafeInteger(amount)||amount<0||![activationCost,forcedPayment].includes(paymentType))
   throw Error('Invalid monetary obligation.');
  if(paymentType===activationCost&&amount>funds)throw Error('Insufficient available funds for this Activation Cost.');
  if(!Number.isSafeInteger(balance-amount))throw Error('Payment exceeds the supported balance range.');
  return {paymentType,amount:-amount,balanceBefore:balance,balanceAfter:balance-amount};
 }
 return Object.freeze({active,quote,available,payment,activationCost,forcedPayment});
});
