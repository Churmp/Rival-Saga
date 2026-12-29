'use strict';
const A=require('./victory-road-all-in'),C=require('./victory-road-all-in-consequences'),authority=require('./room-authority');
const tax=require('./perk-tax-collector');
const cold=require('./class-cold-storage');
function undoConsequenceOnly(state,saved){
 return saved.status==='completed'&&saved.taxCollector?.events.some(({after})=>
   state.interactionEvents?.some(e=>e.id===after.id&&e.status==='resolved'));
}
function correct(game,saved,choices,now){
 if(saved?.fairyApplications&&game.undoFoundation?.decisions.some(d=>d.type==='undoTransformation'&&d.origin===saved.rollId&&d.status!=='undone'))
   throw Error('Undo Fairy Tale Transformation before correcting All In.');
 const completed=saved?.status==='completed';
 if(!(completed||saved?.status==='pending'&&saved.taxCollector?.events.length)||choices?.length)throw Error('No All In reward can be undone here.');
 if(saved.coldStorageSource){
   const blocked=cold.sourceReason(game,saved.coldStorageSource);
   if(blocked)throw Error(blocked);
 }
 const next={...game,state:completed?C.reverse(game.state,saved.consequencePatch):{...game.state}};
 const record={...saved};delete record.consequencePatch;delete record.completedAt;delete record.vultureOffer;
 if(saved.coldStorageSource){
   cold.reverseSource(next,saved.coldStorageSource);
   delete record.coldStorageSource;
 }
 // An answered Presence prompt is a separate, undoable decision between the two grants.
 if(undoConsequenceOnly(game.state,saved)){
   record.status='pending';
 }else{
   tax.reverse(next,saved.taxCollector);
   next.state=A.reverse(next.state,saved);
   record.status='undone';record.undoneAt=now;delete record.taxCollector;
 }
 return {game:next,record};
}
function execute(game,userId,c,now,options={}){
 const fail=(reason,status=409)=>({ok:false,status,reason}),host=authority.ownerId(game)===userId;
 if(!userId)return fail('Sign in to confirm All In.',401);
 if(!['begin-all-in','confirm-all-in','undo-all-in'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','rollId','requestId','expectedVersion','clientId','choices'].includes(k))||![c.playerId,c.rollId,c.requestId].every(x=>typeof x==='string'&&x.length&&x.length<=300))return fail('Invalid All In command.',400);
 if(c.command==='undo-all-in'?!host:!authority.gameplayTrainerIds(game,userId).includes(c.playerId)&&!(host&&c.command==='confirm-all-in'))return fail('Only the recipient may start All In; the host may confirm or undo its saved result.',403);
 const old=game.victoryRoad,identity=JSON.stringify([c.command,c.playerId,c.rollId,c.choices]),receipt=old?.allInReceipts?.find(r=>r.requestId===c.requestId);
 if(receipt)return receipt.userId===userId&&receipt.identity===identity?{ok:true,duplicate:true,game}:fail('All In request identity changed.');
 if(c.expectedVersion!==game.version)return fail('Refresh before confirming All In.');
 const roll=old?.rolls.find(r=>r.id===c.rollId&&r.playerId===c.playerId),saved=old?.allInRecords?.[c.rollId];
 if(!roll||roll.gateId!=='risk'||roll.sliceId!=='all-in'||roll.riskMode!=='reward'||!roll.sliceAcceptedAt||roll.catalogRevision!==require('./victory-road-catalog').revision||!old.entitlements.some(e=>e.id===roll.id&&e.playerId===roll.playerId&&e.status==='started')||!old.events.some(e=>e.rollId===roll.id&&(e.type==='victory-road-slice-selected'&&e.sliceId==='all-in'||e.type==='victory-road-rerolled'&&e.result==='all-in')))return fail('All In has no accepted authoritative source.');
 const q=require('./victory-road-runtime').qualification(game.state,c.playerId);if(!q.ready||q.resultId!==roll.resultId||q.placement!==roll.placement)return fail('Return to this Victory Road window.');
 if(c.command==='undo-all-in'&&saved?.vultureOffer){
   try{game=require('./perk-vulture').withoutOffer(game,saved.vultureOffer);}catch(error){return fail(error.message);}
 }
 let correction;
 if(c.command==='undo-all-in'){
   try{correction=correct(game,saved,c.choices,now);game=correction.game;}catch(error){return fail(error.message);}
 }
 const block=require('./post-payout-boundary').entryReason(game);if(block)return fail(block);
 if((game.postRollWindows||[]).some(w=>!['accepted','lost','cancelled','undone'].includes(w.status))||(game.state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))return fail('Finish pending responses first.');
 try{
  let state,record,nextRoll={...roll};
  if(c.command==='begin-all-in'){
   if(saved&&saved.status!=='undone'||roll.rewardStatus==='completed')throw Error('All In has already been committed.');
   const prepared=A.prepare(game,roll,c.choices,now,{...options,replay:saved});state=prepared.state;record=prepared.record;
   if(record.outcome==='bad-contract'){
    if(saved?.curseName)record.curseName=saved.curseName;
    else{const pool=C.compatible(state,record);if(!pool.length)throw Error('No compatible Bad Contract Curse is available.');const random=options.random||(()=>require('node:crypto').randomInt(0x100000000)/0x100000000),n=random();if(!Number.isFinite(n)||n<0||n>=1)throw Error('Invalid Curse draw.');record.curseName=pool[Math.floor(n*pool.length)];}
   }
   const granted={...game,state};
   const grants=[{pokemonId:record.choice.pokemonId,playerId:roll.playerId,effectName:'All In',applicationId:roll.id}];
   const patch=tax.collect(granted,grants,now);
   if(patch)record.taxCollector=patch;
   require('./class-copy-customization').capture(granted,grants,now);
   require('./trainer-coin-progress').captureNewCustomizations(game.state,state,record,now);
   game=granted;state=granted.state;
  }else if(c.command==='confirm-all-in'){
   if(saved?.status!=='pending')throw Error('No saved consequence needs confirmation.');
   const result=C.apply(game.state,saved,c.choices,now);state=result.state;record={...saved,status:'completed',consequencePatch:result.patch,completedAt:now};nextRoll.rewardStatus='completed';nextRoll.stage=roll.shiny&&roll.shinyStatus!=='completed'?'reward-pending':'completed';
  }else{
   state=game.state;record=correction.record;
   nextRoll.rewardStatus='pending';nextRoll.stage='reward-pending';
  }
  state={...state,log:[{id:'all-in-command:'+c.requestId,type:'victory-road-all-in',action:'reward',playerId:c.playerId,series:state.series,gym:state.gym,timestamp:now,item:c.command==='begin-all-in'?'All In committed; confirm the saved consequence.':c.command==='confirm-all-in'?'All In resolved: '+record.outcome+'.':record.status==='pending'?'All In consequence reversed. The original buffs remain in place.':'All In reversed; original choices and consequence retained.',undoable:false},...(state.log||[])]};
  const next={...game,state,victoryRoad:{...old,rolls:old.rolls.map(r=>r.id===roll.id?nextRoll:r),allInRecords:{...old.allInRecords,[roll.id]:record},allInReceipts:[...(old.allInReceipts||[]),{requestId:c.requestId,userId,identity}]}};
  if(c.command==='confirm-all-in'&&record.curseName==='Silencing')
    require('./class-fairy-tale').capture(game.state,next,record,state.lingeringStatuses.filter(r=>r.type==='curse-silencing').map(r=>r.id));
  if(c.command==='confirm-all-in'&&record.outcome==='repo'){
    const offer=require('./perk-vulture').open(next,roll,[record.choice.pokemonId],now);
    if(offer)record.vultureOffer=offer;
    const source={id:'all-in-repo:'+roll.id,playerId:roll.playerId};
    const donor=game.state.pokemonRecords.find(p=>p.id===record.choice.pokemonId);
    if(cold.attach(next,source,[donor],now).length)record.coldStorageSource=source;
  }
  return {ok:true,game:next};
 }catch(e){return fail(e.message);}
}
function view(game,roll,userId){
 const r=game.victoryRoad?.allInRecords?.[roll.id];if(!r)return null;
 const splitCorrection=!!r.taxCollector?.events.length;
 return {status:r.status,pokemonName:game.state.pokemonRecords.find(p=>p.id===r.choice.pokemonId)?.name||'Selected Pokémon',
   choice:r.choice,outcome:r.outcome,curseName:r.curseName,recipients:r.outcome==='hostage-situation'?C.recipients(game.state,r):[],
   undoConsequence:!!undoConsequenceOnly(game.state,r),
   canUndo:authority.ownerId(game)===userId&&(r.status==='completed'||r.status==='pending'&&splitCorrection)};
}
function snapshotConflict(game,next){
 const ids=new Set(Object.values(game.victoryRoad?.allInRecords||{}).map(r=>r.choice.pokemonId));
 const bonusPlayers=new Set(Object.values(game.victoryRoad?.allInRecords||{}).filter(r=>r.status==='completed'&&r.outcome==='signing-bonus').map(r=>r.playerId));
 const view=s=>({balances:(s.players||[]).filter(p=>bonusPlayers.has(p.id)).map(p=>({id:p.id,balance:p.balance})),pokemon:(s.pokemonRecords||[]).filter(p=>ids.has(p.id)),statuses:(s.lingeringStatuses||[]).filter(e=>e.payload?.allIn||e.payload?.allInBadContract),loans:(s.rosterLoans||[]).filter(e=>e.sourceName==='Hostage Situation'),money:(s.moneyLedger||[]).filter(e=>e.sourceLabel==='All In signing bonus')});
 return require('node:util').isDeepStrictEqual(view(game.state),view(next))?'':'All In changes require authoritative commands.';
}
module.exports={execute,view,snapshotConflict};
