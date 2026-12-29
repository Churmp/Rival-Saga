'use strict';
const equal=require('node:util').isDeepStrictEqual,authority=require('./room-authority');
const supported=r=>r?.gateId==='chaos'&&r.sliceId==='black-market-crash';
const eligible=i=>i?.type==='TOKEN'&&i.tokenRuntimeState?.copySource!=='paint'&&!i.reserved&&!i.consumed&&Boolean(require('./token-effect-contract').definitionFor(i.tokenDefinitionId||i.catalogId||i.name));
const inventories=state=>state.players.map(p=>({playerId:p.id,inventory:p.inventory||[]}));
function verify(game,id){
 require('./post-roll-victory-road').read(game,{kind:'victory-road',rollId:id,stage:'slice'});
 const r=game.victoryRoad?.rolls.find(r=>r.id===id);
 if(!supported(r)||!r.sliceAcceptedAt||r.rewardStatus!=='pending'||r.series!==game.state.series||Number(r.gym)!==Number(game.state.gym)||!game.victoryRoad.entitlements.some(e=>e.id===id&&e.playerId===r.playerId&&e.status==='started')||!game.victoryRoad.events.some(e=>e.rollId===id&&(e.type==='victory-road-slice-selected'&&e.sliceId===r.sliceId||e.type==='victory-road-rerolled'&&e.result===r.sliceId&&e.stage==='slice')))throw Error('No accepted Black Market Crash reward exists.');
 return r;
}
function eventFor(s,now){const waiting=s.stage==='contribute'?s.players.filter(id=>!Object.hasOwn(s.contributions,id)):s.stage==='choose'?[s.rollerId]:[];return {id:s.id,sourceType:'black-market-crash',actorPlayerId:s.rollerId,series:s.series,gym:s.gym,status:s.stage==='completed'?'resolved':'open',title:'Black Market Crash',message:s.stage==='contribute'?'Choose up to three Tokens, or opt out.':s.stage==='choose'?'Choose your replacement Tokens.':'Exchange complete.',createdAt:s.createdAt,updatedAt:now,requiredPlayerIds:waiting,responses:[],payload:{serverRefereeOwned:true,procedureId:s.id,responsesAllowed:false,waitingPlayerIds:waiting}};}
function pool(s){return s.players.flatMap(playerId=>(s.contributions[playerId]||[]).map(item=>({playerId,item})));}
function validatePool(state,s){for(const row of pool(s)){const matches=state.players.flatMap(p=>(p.inventory||[]).filter(i=>i.id===row.item.id).map(item=>({playerId:p.id,item})));if(matches.length!==1||!equal(matches[0],row))throw Error('A contributed Token changed. Correct the contributions before continuing.');}}
function shuffle(rows,draw=()=>require('node:crypto').randomInt(0,0x100000000)/0x100000000){const out=[...rows];for(let i=out.length-1;i>0;i--){const n=draw();if(!Number.isFinite(n)||n<0||n>=1)throw Error('Invalid random draw.');const j=Math.floor(n*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;}
function execute(game,userId,c,now=new Date().toISOString(),options={}){
 const fail=(reason,status=409)=>({ok:false,reason,status});
 if(!userId)return fail('Sign in to use the exchange.',401);
 try{
  if(!c||!['start','contribute','choose','undo'].includes(c.command)||Object.keys(c).some(k=>!['command','rollId','sessionId','playerId','tokenIds','requestId','expectedVersion','clientId'].includes(k))||typeof c.requestId!=='string'||!c.requestId||c.requestId.length>200)throw Error('Invalid exchange command.');
  const id=c.command==='start'?'black-market:'+c.rollId:c.sessionId,old=game.blackMarketExchanges?.[id];
  const identity=JSON.stringify([userId,c.command,c.rollId,c.sessionId,c.playerId,c.tokenIds]);
  if(old?.receipts[c.requestId])return old.receipts[c.requestId]===identity?{ok:true,duplicate:true,game,sessionId:id}:fail('Request identity changed.');
  if(c.expectedVersion!==game.version)throw Error('Refresh before continuing the exchange.');
  let s,state=game.state,ledger=game.victoryRoad;
  if(c.command==='start'){
   const r=verify(game,c.rollId);if(!authority.controlledTrainerIds(game,userId).includes(r.playerId))return fail('Only the recipient may start this reward.',403);
   if(old)return {ok:true,duplicate:true,game,sessionId:id};
   if(require('./post-payout-boundary').pendingReason(game)||require('./provisional-declaration-runtime').blockingActivity(state))throw Error('Finish the pending operation first.');
   s={id,rollId:r.id,rollerId:r.playerId,series:r.series,gym:r.gym,createdAt:now,players:state.players.map(p=>p.id),stage:'contribute',contributions:{},order:[],receipts:{}};
  }else{
   if(!old)throw Error('This exchange is unavailable.');s=structuredClone(old);
   if(c.command==='undo'){
    if(authority.ownerId(game)!==userId)return fail('Only the host may correct the exchange.',403);
    if(state.series!==s.series||Number(state.gym)!==Number(s.gym))throw Error('Return to the source Gym before correction.');
    if(s.stage==='completed'){
     if(!equal(inventories(state),s.after))throw Error('Reverse later inventory changes first.');
     state={...state,players:state.players.map(p=>({...p,inventory:structuredClone(s.before.find(x=>x.playerId===p.id).inventory)}))};s.stage='choose';
     ledger={...ledger,rolls:ledger.rolls.map(r=>r.id===s.rollId?{...r,rewardStatus:'pending',stage:'reward-pending'}:r)};
    }else if(s.order.length){delete s.contributions[s.order.pop()];s.stage='contribute';}else throw Error('No contribution to correct.');
   }else{
    verify(game,s.rollId);
    if(!authority.controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only that Trainer may choose their Tokens.',403);
    if(!Array.isArray(c.tokenIds)||c.tokenIds.some(id=>typeof id!=='string'||!id)||new Set(c.tokenIds).size!==c.tokenIds.length)throw Error('Choose distinct Token records.');
    if(c.command==='contribute'){
     if(s.stage!=='contribute'||!s.players.includes(c.playerId)||Object.hasOwn(s.contributions,c.playerId)||c.tokenIds.length>3)throw Error('Choose zero to three Tokens before locking your contribution.');
     const p=state.players.find(p=>p.id===c.playerId);s.contributions[c.playerId]=c.tokenIds.map(id=>{const all=state.players.flatMap(p=>p.inventory||[]).filter(i=>i.id===id),item=p.inventory?.find(i=>i.id===id);if(all.length!==1||!eligible(item))throw Error('Choose Tokens you currently own.');return structuredClone(item);});s.order.push(c.playerId);
     if(s.order.length===s.players.length)s.stage='choose';
    }else{
     if(s.stage!=='choose'||c.playerId!==s.rollerId||c.tokenIds.length!==s.contributions[s.rollerId].length)throw Error('Choose exactly as many Tokens as you contributed.');validatePool(state,s);
     const all=pool(s);if(c.tokenIds.some(id=>!all.some(r=>r.item.id===id)))throw Error('Choose from the contributed pool.');
     const signature=JSON.stringify([all,c.tokenIds]);
     const replay=s.saved?.signature===signature?s.saved.allocation:null;
     const remaining=replay?[]:shuffle(all.filter(r=>!c.tokenIds.includes(r.item.id)),options.draw);
     const allocation=replay||s.players.flatMap(playerId=>(playerId===s.rollerId?c.tokenIds.map(id=>all.find(r=>r.item.id===id)):remaining.splice(0,s.contributions[playerId].length)).map(row=>({playerId,item:row.item})));
     s.saved={signature,allocation};s.before=structuredClone(inventories(state));
     const ids=new Set(all.map(r=>r.item.id));state={...state,players:state.players.map(p=>({...p,inventory:[...(p.inventory||[]).filter(i=>!ids.has(i.id)),...allocation.filter(r=>r.playerId===p.id).map(r=>structuredClone(r.item))]}))};
     s.bonusId ||=require('node:crypto').randomUUID();require('./token-inventory-grant').grant(state,{playerId:s.rollerId,catalogId:'ditto-token',sourceId:s.id,inventoryId:s.bonusId},now);
     s.after=structuredClone(inventories(state));s.stage='completed';
     ledger={...ledger,rolls:ledger.rolls.map(r=>r.id===s.rollId?{...r,rewardStatus:'completed',stage:!r.shiny||r.shinyStatus==='completed'?'completed':'reward-pending'}:r)};
    }
   }
  }
  s.receipts[c.requestId]=identity;const event=eventFor(s,now);
  state={...state,interactionEvents:[...(state.interactionEvents||[]).filter(e=>e.id!==id),event],log:[{id:id+':'+c.requestId,type:'victory-road-reward',linkedEventId:id,playerId:s.rollerId,timestamp:now,item:c.command==='undo'?'Black Market Crash corrected.':s.stage==='completed'?'Black Market Crash completed; bonus Ditto granted.':c.command==='contribute'?'Black Market Crash contribution locked.':'Black Market Crash opened.'},...(state.log||[])]};
  const next={...game,state,victoryRoad:ledger,blackMarketExchanges:{...game.blackMarketExchanges,[id]:s},version:game.version+1,updatedAt:now};
  const copy=require('./class-copy-customization');
  if(c.command==='undo')copy.undoSessionChoice(next,s);
  else if(c.command==='contribute'||c.command==='choose')copy.recordSessionChoice(next,s,c.playerId,c.requestId);
  return {ok:true,sessionId:id,game:next};
 }catch(e){return fail(e.message);}
}
function view(game,userId,id){const s=game.blackMarketExchanges?.[id];if(!s)return null;const owned=authority.controlledTrainerIds(game,userId),label=i=>({id:i.id,name:i.name,note:i.classLease?'Class-bound':require('./token-inventory-runtime').itemRuntimeState(i)?.kind==='temporaryCopy'?'Temporary copy':require('./token-inventory-runtime').itemAvailability(i,{state:game.state,series:game.state.series,gym:game.state.gym,phase:game.state.currentPhase}).status==='cooldown'?'On cooldown':''});return {id:s.id,stage:s.stage,rollerId:s.rollerId,canUndo:authority.ownerId(game)===userId,participants:s.players.map(playerId=>({playerId,name:game.state.players.find(p=>p.id===playerId)?.name,locked:Object.hasOwn(s.contributions,playerId),controlled:owned.includes(playerId),...(owned.includes(playerId)?{selected:(s.contributions[playerId]||[]).map(label),options:(game.state.players.find(p=>p.id===playerId)?.inventory||[]).filter(eligible).map(label)}:{})})),...(s.stage==='choose'&&owned.includes(s.rollerId)?{pool:pool(s).map(r=>label(r.item)),count:s.contributions[s.rollerId].length}:{})};}
module.exports={supported,execute,view,eventFor,verify};
