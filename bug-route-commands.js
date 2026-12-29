'use strict';
const {randomUUID}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
const tiers=['lc','lc-elite','safari','safari-elite','poke','poke-elite','great','great-elite','ultra','ultra-elite','master','master-elite'];
const all=s=>Object.values(s.v2?.routeEncounterBySeriesId||{}).flatMap(v=>v.routes||[]).flatMap(r=>r.encounterResults||[]);
const classSource=(s,p,ability)=>require('./class-ability-source').forAbility(s,p?.id,'bug-catcher.'+ability);
const used=(s,id,kind)=>kind==='webHarvest'&&require('./acquisition-reward-choices').used(s,id)||all(s).some(r=>(kind==='bugNet'?(r.bugNetUses||[r.bugNet]):[r[kind]]).some(use=>use?.playerId===id&&use.series===s.series&&Number(use.gym)===Number(s.gym)&&use.status==='used'));
function offer(state,result,player,revision){const source=classSource(state,player,'web-harvest');if(source&&!used(state,player.id,'webHarvest')&&(revision.types||[]).some(t=>['Bug','Ground'].includes(t)))result.webHarvest={playerId:player.id,series:state.series,gym:state.gym,status:'pending',classInstanceId:source.instanceId,acquisitionLogId:state.log?.[0]?.id};}
function locate(s,id){const routes=s.v2?.routeEncounterBySeriesId?.[s.series];for(const route of routes?.routes||[]){const result=route.encounterResults?.find(r=>r.resultId===id);if(result)return {routes,route,result};}throw Error('The Route result is unavailable.');}
function routeProducer(s,resultId){
 const actions=s.v2?.actionPhaseBySeriesId?.[s.series]?.actions||[];
 const operations=s.v2?.routeEffectOperationsBySeriesId?.[s.series]||[];
 return [...actions,...operations].find(a=>a.resultId===resultId);
}
function encounterWindows(game,id,legacy=false){
 const s=game.state;
 // Older undo records captured windows only for ordinary Route Actions.
 const producer=legacy?s.v2?.actionPhaseBySeriesId?.[s.series]?.actions?.find(a=>a.resultId===id):routeProducer(s,id);
 const sourceId=producer?.actionId||producer?.operationId;
 return (game.postRollWindows||[]).filter(w=>w.source?.resultId===id||
   (sourceId&&w.source?.actionId===sourceId&&(legacy||w.source.kind==='route')));
}
function snapshot(game,id,playerId,legacy=false){
 const {result}=locate(game.state,id),p=game.state.players.find(p=>p.id===playerId);
 return {result:structuredClone(result),balance:Number(p.balance||0),inventory:structuredClone(p.inventory||[]),
   ledger:structuredClone((game.state.moneyLedger||[]).filter(e=>e.sourceType==='web-harvest'&&e.sourceResultId===id)),
   windows:structuredClone(encounterWindows(game,id,legacy))};
}
let catalog;
function pool(revision,self){catalog||=require('./versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;const rank=tiers.indexOf(revision.battleTier?.id);if(rank<0)throw Error('The current encounter tier is unavailable.');return catalog.filter(p=>p.types.includes('Bug')&&tiers.indexOf(p.battleTierId)>=0&&tiers.indexOf(p.battleTierId)<rank+(self?1:0));}
// Both Class draws generate a Pokémon outside the Route resident deck.
function classResultId(kind,speciesId){
  return (kind==='find-passage'?'passage':kind)+':'+speciesId;
}
function classDraw(state,result){
  const {source,reason}=result.revisions.at(-1);
  if(!['bug-net','find-passage'].includes(reason))return;
  if(source?.kind!==reason||source.playerId!==result.playerId||result.bugNet?.forced)
    throw Error('Only your own Class result can be rerolled.');
  // Bug Net's ceiling is the tier it replaced, even if it rolled a lower Bug.
  const prior=result.revisions.at(-2);
  const ceiling=source.ceilingId||prior?.battleTier?.id;
  const hasPool=reason==='bug-net'?ceiling:source.passageType;
  if(!hasPool)throw Error('Restore the original Class roll.');
  const choices=reason==='bug-net'?netPool(state,result.playerId,{battleTier:{id:ceiling}},true)
    :require('./class-sailor-passage').pool(state,result.playerId,source.passageType,source.cap);
  return {source,limit:reason==='bug-net'?ceiling:source.cap,
    rows:choices.map(row=>({...row,residentId:classResultId(reason,row.speciesId)}))};
}
function classRevision(revisionNumber,chosen,source){
  return {revisionNumber,residentId:classResultId(source.kind,chosen.speciesId),
    permanentResident:false,speciesId:chosen.speciesId,displayName:chosen.displayName,types:[...chosen.types],
    primaryType:chosen.primaryType,battleTier:{id:chosen.battleTierId,label:chosen.battleTierLabel,order:chosen.battleTierOrder},
    reason:source.kind,source:{...source},premium:false,slotKind:'normal'};
}
function appendClassResult(result,chosen,source){
  result.revisions.push(classRevision(++result.currentRevision,chosen,source));
}
function netPool(s,ownerId,original,self){
  return require('./random-acquisition-pool').filter(pool(original,self),s,ownerId);
}
function netOptions(game,p,r){
  const s=game.state;
  if(r.status!=='unresolved'||r.secondChance||r.luckyBreak?.pending||r.dejaVu||r.encounterExpert||r.premiumSelection||r.bugNet?.forced||used(s,p.id,'bugNet'))throw Error('Bug Net requires a pending encounter and an unused Gym activation.');
  const blocked=require('./class-rookie-interference').reason(s,p.id,r.playerId,true);
  if(blocked)throw Error(blocked);
  const producer=routeProducer(s,r.resultId);if(!producer||Number(producer.gym)!==Number(s.gym))throw Error('Choose a current Gym encounter.');
  const windows=encounterWindows(game,r.resultId);
  if(windows.some(w=>w.status!=='decision'||w.revision!==r.currentRevision))throw Error('Finish the pending roll response before using Bug Net.');
  const original=r.revisions.find(v=>v.revisionNumber===r.currentRevision),choices=netPool(s,r.playerId,original,r.playerId===p.id);if(!choices.length)throw Error('No eligible lower-tier Bug Pokémon is available.');
  const key=JSON.stringify([s.series,s.gym,p.id]),signature=JSON.stringify(choices.map(p=>p.speciesId)),saved=game.bugNetReplay?.[key];if(saved&&saved.signature!==signature)throw Error('Restore the original Bug Net tier pool before replaying its revealed result.');
  return {windows,key,signature,saved,choices};
}
// Review shares the command's tier, replay, protection and pending-window checks.
// Never draw a replacement or expose the pool or an opponent's payment status.
function reviewNet(game,p,r){
 const s=game.state;
 if(require('./provisional-declaration-runtime').phaseFor(s)!=='action'&&!require('./victory-road-migration').encounterSource(game,r.resultId))return false;
 if((s.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))return false;
 try{
  netOptions(game,p,r);
  const fees=require('./payday-costs').quote(s,{payerId:p.id,affectedPlayerId:r.playerId});
  return !fees.length||p.balance>=fees.reduce((sum,fee)=>sum+fee.amount,0);
 }catch{return false;}
}
function harvestAvailable(s,p,h,grant){
 return !!grant&&h.classInstanceId===grant.instanceId&&!used(s,p.id,'webHarvest')&&
  (s.log||[]).find(e=>e.playerId===p.id&&e.undoable&&!e.undone)?.id===h.acquisitionLogId;
}
function quickNet(game,playerId,d){
 const s=game.state,p=s.players.find(p=>p.id===playerId);
 const {result}=locate(s,d.resultId);
 if(!p||result.bugNet?.playerId!==d.playerId||!equal(result,d.after.result)||
    require('./provisional-declaration-runtime').phaseFor(s)!==s.log.find(l=>l.id===d.id)?.phase||
    (require('./provisional-declaration-runtime').phaseFor(s)!=='action'&&!require('./victory-road-migration').encounterSource(game,d.resultId))||
    (s.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))return;
 netOptions(game,p,result);
 const cost=require('./payday-costs').quote(s,{payerId:playerId,affectedPlayerId:result.playerId}).reduce((sum,r)=>sum+r.amount,0);
 if(p.balance>=cost)return {cost,resultId:d.resultId};
}
function copyNet(game,userId,c,now,actor){
 return require('./payday-costs').direct('bugRoute',(g,u,input,t)=>execute(g,u,input,t,actor),game,userId,c,now);
}
function execute(game,userId,c,now,copySource){const fail=(status,error)=>({ok:false,status,error});
 if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Trainer can use this Class ability.');
 if(Object.keys(c).some(k=>!['command','playerId','resultId','requestId','expectedVersion','clientId'].includes(k))||!['bug-net','web-harvest','skip-web-harvest'].includes(c.command)||![c.resultId,c.playerId,c.requestId].every(v=>typeof v==='string'&&v.length&&v.length<180))return fail(400,'Invalid Bug Catcher command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.resultId]),receipt=game.bugRouteReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game,outcome:receipt.outcome}:fail(409,'Request already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'The game changed. Refresh first.');
 try{
 const s=game.state,p=s.players.find(p=>p.id===c.playerId),{result}=locate(s,c.resultId);
 const phase=require('./provisional-declaration-runtime').phaseFor(s);
 if(phase!=='action'&&!require('./victory-road-migration').encounterSource(game,c.resultId))throw Error('Use this ability during Action Phase.');
 const grant=c.command==='bug-net'&&copySource||classSource(s,p,c.command);
 if(c.command!=='skip-web-harvest'&&!grant)throw Error('An active Bug Catcher Class is required.');
 if((s.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))throw Error('Finish the pending interaction first.');
 const next=structuredClone(game),found=locate(next.state,c.resultId),r=found.result,owner=next.state.players.find(p=>p.id===c.playerId),before=snapshot(game,c.resultId,c.playerId),id=randomUUID();
 let label;
 if(c.command==='bug-net'){
  const {windows,key,signature,saved,choices}=netOptions(next,p,r);
  const chosen=saved?.chosen||choices[require('node:crypto').randomInt(choices.length)];(next.bugNetReplay||={})[key]={signature,chosen:structuredClone(chosen)};
  appendClassResult(r,chosen,{kind:'bug-net',playerId:p.id,ceilingId:r.revisions.at(-1).battleTier.id});
  r.bugNetUses||=r.bugNet?[structuredClone(r.bugNet)]:[];r.bugNet={playerId:p.id,series:s.series,gym:s.gym,status:'used',forced:r.playerId!==p.id,...(grant.instanceId?{classInstanceId:grant.instanceId}:{})};r.bugNetUses.push(structuredClone(r.bugNet));found.routes.revision++;for(const w of windows)w.revision=r.currentRevision;label=`Bug Net: ${s.players.find(p=>p.id===r.playerId)?.name||'Trainer'} encountered ${chosen.displayName}`;
 }else{
  const h=r.webHarvest;if(r.playerId!==p.id||r.status!=='acquired'||h?.status!=='pending'||h.series!==s.series||Number(h.gym)!==Number(s.gym))throw Error('No Web Harvest choice is pending for this catch.');
  if(c.command==='web-harvest'){
   if(!harvestAvailable(s,p,h,grant))throw Error('Web Harvest is unavailable for this Class or Gym.');
   require('./acquisition-reward-choices').purchase(next.state,owner,r.resultId,id,phase,now);h.status='used';label='Web Harvest: purchased Temporary Arena Trap';
  }else{h.status='skipped';label='Skipped Web Harvest';}
 }
 const producer=routeProducer(s,r.resultId);
 const outcome={actionId:producer?.actionId||producer?.operationId,routeNumber:found.route.routeNumber,resultId:r.resultId};
 if(c.command!=='bug-net'&&producer){
  const rootId=producer.wheel?.rootId||outcome.actionId;
  const actions=s.v2.actionPhaseBySeriesId?.[s.series]?.actions||[];
  const childId=actions.find(a=>a.actionId===rootId)?.routePassChildId;
  const follow=require('./class-collector-wheel').pending(s,rootId)||
    (childId&&actions.find(a=>a.actionId===childId&&a.settlementStatus!=='settled'));
  if(follow&&follow.playerId===p.id&&!follow.resultId){
   outcome.nextActionId=follow.actionId;
   outcome.nextOpportunityId=follow.opportunityId;
  }
 }
 const decision={id,type:'undoRouteBugClass',windowSnapshotVersion:2,status:'available',playerId:p.id,resultId:r.resultId,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),before,after:snapshot(next,r.resultId,p.id),ledgerId:c.command==='web-harvest'?id:null};
 (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(decision);
 (next.state.log||=[]).unshift({id,playerId:p.id,action:'class',category:'classes',type:c.command,item:label,series:s.series,gym:s.gym,phase,timestamp:now,undoable:true});
 (next.bugRouteReceipts||=[]).push({id:c.requestId,userId,fingerprint,outcome});next.version++;next.updatedAt=now;return {ok:true,game:next,outcome};
 }catch(e){return fail(409,e.message);}
}
function reason(game,d){try{const copy=require('./payday-costs').reverseDirect(game,d);return equal(snapshot(copy,d.resultId,d.playerId,!d.windowSnapshotVersion),d.after)?'':'Undo later encounter, inventory or balance changes first.';}catch(e){return e.message;}}
function reverse(game,d){const refunded=require('./payday-costs').reverseDirect(game,d);Object.assign(game,refunded);const {result}=locate(game.state,d.resultId);Object.keys(result).forEach(k=>delete result[k]);Object.assign(result,structuredClone(d.before.result));const p=game.state.players.find(p=>p.id===d.playerId);p.balance=d.before.balance;p.inventory=structuredClone(d.before.inventory);for(const saved of d.before.windows||[]){const w=game.postRollWindows?.find(w=>w.id===saved.id);if(w){Object.keys(w).forEach(k=>delete w[k]);Object.assign(w,structuredClone(saved));}}if(d.ledgerId)game.state.moneyLedger=game.state.moneyLedger.filter(e=>e.id!==d.ledgerId);}
module.exports={quickNet,copyNet,execute:(...args)=>require('./payday-costs').direct('bugRoute',execute,...args),offer,reason,reverse,pool,
  appendClassResult,classRevision,classDraw,locate,routeProducer,encounterWindows,snapshot,reviewNet,harvestAvailable,used};
