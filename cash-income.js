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
 const CASH_INCREMENT=50;
 function roundCost(value){
  if(!Number.isFinite(value)||value<0)throw Error('Invalid cash cost.');
  const amount=Math.ceil(value/CASH_INCREMENT)*CASH_INCREMENT;
  if(!Number.isSafeInteger(amount))throw Error('Cash cost exceeds the supported range.');
  return amount;
 }
 function roundIncome(value){
  if(!Number.isFinite(value)||value<0)throw Error('Invalid cash income.');
  const amount=Math.floor(value/CASH_INCREMENT)*CASH_INCREMENT;
  if(!Number.isSafeInteger(amount))throw Error('Cash income exceeds the supported range.');
  return amount;
 }
 function purchasePrice(listed,saving=0){
  if(!Number.isFinite(listed)||listed<0||!Number.isFinite(saving)||saving<0)throw Error('Invalid purchase price.');
  const finalPrice=roundCost(Math.max(0,listed-saving));
  return {finalPrice,discount:Math.max(0,listed-finalPrice)};
 }
 function quote(state,playerId,grossAmount,{exact=false}={}){
  if(!Number.isSafeInteger(grossAmount))throw Error('Cash changes require whole-dollar amounts.');
  const ids=grossAmount>0?active(state,playerId).map(s=>s.id):[];
  const amount=grossAmount>0&&(!exact||ids.length)?roundIncome(ids.length?grossAmount/2:grossAmount):grossAmount;
  return {amount,...(ids.length?{grossAmount,incomeReduction:grossAmount-amount,advancePaymentIds:ids}:amount!==grossAmount?{grossAmount,roundingAdjustment:grossAmount-amount}:{})};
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
  amount=roundCost(amount);
  if(paymentType===activationCost&&amount>funds)throw Error('Insufficient available funds for this Activation Cost.');
  if(!Number.isSafeInteger(balance-amount))throw Error('Payment exceeds the supported balance range.');
  return {paymentType,amount:-amount,balanceBefore:balance,balanceAfter:balance-amount};
 }
 return Object.freeze({CASH_INCREMENT,roundCost,roundIncome,purchasePrice,active,quote,available,payment,activationCost,forcedPayment});
});
