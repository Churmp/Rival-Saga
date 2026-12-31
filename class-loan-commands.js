'use strict';
const equal=require('node:util').isDeepStrictEqual;
const timing=require('./provisional-declaration-runtime');
const key=s=>`${s.series}:G${s.gym}`;
const debt=(s,id)=>s.classLoans?.[id];
function due(s,id){const d=debt(s,id);return Boolean(d?.remaining>0&&d.lastPaymentGym!==key(s));}
function view(game,id,copy){const s=game.state,p=s.players.find(p=>p.id===id),d=debt(s,id),phase=timing.phaseFor(s);if(!p)return null;
 const repay=phase==='shop'&&s.phaseState?.[key(s)]?.flowState==='endGym'&&due(s,id);const c=s.classStateByPlayerId?.[id];
 const borrow=phase==='action'&&!(d?.remaining>0)&&!!(copy||require('./class-ability-source').forAbility(s,id,'rich-kid.loan'))?.record;
 if(!borrow&&!repay)return null;const maximum=repay?(d.remaining<=p.balance?d.remaining:require('./cash-income').roundIncome(Math.max(0,p.balance))):0;return {playerId:id,borrow:Boolean(borrow),repay,remaining:d?.remaining||0,paydayCost:borrow?require('./payday-costs').quote(s,{payerId:id}).reduce((sum,row)=>sum+row.amount,0):0,minimum:Math.min(3000,maximum),maximum};}
function checkpoint(s,id){return {debt:debt(s,id)||null,balance:s.players.find(p=>p.id===id)?.balance,ledger:(s.moneyLedger||[]).filter(r=>r.sourceType==='class-loan'&&r.playerId===id)};}
function execute(game,userId,c,now,copy){const fail=(error,status=409)=>({ok:false,status,error});if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only the Trainer account may manage this Loan.',403);
 if(c.command!=='class-loan'||!['borrow','repay'].includes(c.choice)||typeof c.requestId!=='string'||!c.requestId||c.requestId.length>160)return fail('Invalid Loan command.',400);
 const fingerprint=JSON.stringify([c.playerId,c.choice,c.amount??null]),prior=game.classLoanReceipts?.find(r=>r.id===c.requestId);if(prior)return prior.userId===userId&&prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Loan request identity changed.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail('Refresh before managing this Loan.');
 const option=view(game,c.playerId,copy);if(!option?.[c.choice])return fail('This Loan choice is not available now.');
 if(timing.blockingActivity(game.state))return fail('Finish the current interaction first.');
 const old=game.state.players.find(p=>p.id===c.playerId);if(!Number.isSafeInteger(old.balance)||old.balance<0)return fail('A valid nonnegative balance is required.');
 if(c.choice==='repay'&&(!Number.isSafeInteger(c.amount)||c.amount<option.minimum||c.amount>option.maximum||(c.amount%50!==0&&c.amount!==option.remaining)))return fail('Choose a repayment within the displayed limits.');
 if(c.choice==='borrow'&&!Number.isSafeInteger(old.balance+10000))return fail('The Loan would exceed the balance limit.');
 const next=structuredClone(game),s=next.state,p=s.players.find(p=>p.id===c.playerId),id='class-loan:'+require('node:crypto').randomUUID();
 let payment;
 try { if(c.choice==='borrow')payment=require('./payday-costs').commit(next,{payerId:p.id,sourceEffectId:id,paymentId:'payday:'+id},now); }
 catch(error){return fail(error.message);}
 const before=structuredClone(checkpoint(s,p.id));s.classLoans||={};
 if(c.choice==='borrow'){s.classLoans[p.id]={id,playerId:p.id,remaining:11000,borrowedGym:key(s)};p.balance+=10000;}else{s.classLoans[p.id].remaining-=c.amount;s.classLoans[p.id].lastPaymentGym=key(s);p.balance-=c.amount;}
 const amount=p.balance-before.balance;(s.moneyLedger||=[]).unshift({id,playerId:p.id,amount,balanceBefore:before.balance,balanceAfter:p.balance,direction:amount>=0?'gain':'spend',sourceType:'class-loan',sourceLabel:'Rich Kid Loan',series:s.series,gym:s.gym,timestamp:now});
 (s.log||=[]).unshift({id,type:'class-loan',action:'class',category:'classes',playerId:p.id,playerIds:[p.id],series:s.series,gym:s.gym,timestamp:now,item:c.choice==='borrow'?'Borrowed $10,000 · $11,000 owed.':`Repaid $${c.amount} · $${s.classLoans[p.id].remaining} remaining.`,undoable:true});
 next.undoFoundation||={decisions:[],requests:[],receipts:[]};next.undoFoundation.decisions.push({id,type:'undoClassLoan',playerId:p.id,status:'available',paydayPaymentId:payment?.id||'',series:s.series,gym:s.gym,before,after:structuredClone(checkpoint(s,p.id))});
 (next.classLoanReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};}
function reason(game,d){
 if(key(game.state)!==`${d.series}:G${d.gym}`||!equal(checkpoint(game.state,d.playerId),d.after))return 'Undo later Loan or balance changes first.';
 if(d.paydayPaymentId){const draft=structuredClone(game);restoreLoan(draft,d);return require('./payday-costs').undoReason(draft,d.paydayPaymentId);}
 return '';
}
function restoreLoan(game,d){const s=game.state;s.players.find(p=>p.id===d.playerId).balance=d.before.balance;s.classLoans||={};if(d.before.debt)s.classLoans[d.playerId]=structuredClone(d.before.debt);else delete s.classLoans[d.playerId];s.moneyLedger=[...(s.moneyLedger||[]).filter(r=>r.sourceType!=='class-loan'||r.playerId!==d.playerId),...structuredClone(d.before.ledger)];}
function reverse(game,d){
 restoreLoan(game,d);
 if(d.paydayPaymentId){const restored=require('./payday-costs').reverse(game,d.paydayPaymentId);for(const p of game.state.players)p.balance=restored.state.players.find(row=>row.id===p.id).balance;game.state.moneyLedger=restored.state.moneyLedger;game.paydayPaymentReceipts=restored.paydayPaymentReceipts;}
}
function boundaryReason(s){return (s.players||[]).some(p=>due(s,p.id))?'Resolve Loan repayments before advancing to the next Gym.':'';}
function snapshotConflict(game,s){const before=game.state;if(!before)return Object.keys(s.classLoans||{}).length?'Loans require server commands.':'';if(!equal(before.classLoans||{},s.classLoans||{})||!equal((before.moneyLedger||[]).filter(r=>r.sourceType==='class-loan'),(s.moneyLedger||[]).filter(r=>r.sourceType==='class-loan')))return 'Loans require server commands.';for(const id of Object.keys(before.classLoans||{}))if(before.players.find(p=>p.id===id)?.balance!==s.players.find(p=>p.id===id)?.balance)return 'Loan holder balances require server commands.';return key(before)!==key(s)?boundaryReason(before):'';}
module.exports={view,execute,reason,reverse,boundaryReason,snapshotConflict};
