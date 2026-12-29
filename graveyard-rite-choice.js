'use strict';
const {randomUUID,randomInt}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime.js'),contract=require('./token-effect-contract.js');
function roll(count,exclude=[]){
 const pool=contract.list.filter(d=>d.family==='Curse'&&!exclude.includes(d.id)),result=[];
 while(pool.length&&result.length<count){let n=randomInt(pool.reduce((sum,d)=>sum+(d.id==='purge-curse'?1:2),0)),index=0;
  for(;index<pool.length-1;index++){n-=pool[index].id==='purge-curse'?1:2;if(n<0)break;}
  const d=pool.splice(index,1)[0];result.push({id:d.id,name:d.name,description:d.description||''});
 }
 return result;
}
const lucky=require('./perk-lucky-break');
function keyFor(v,r,index){
 return JSON.stringify(['lucky-rite',v.series,Number(v.gym),v.playerId,v.sacrifices.map(p=>p.id).sort(),
   v.destroyValue,v.darkMoonId||'',v.rites.indexOf(r),r.status,index,lucky.ritePool(r)]);
}
function luckyOffers(game,controlled){
 return (game.state.actionServiceSessions||[]).filter(v=>v.locationId==='graveyard'&&v.status==='active'&&
   controlled.includes(v.playerId)&&v.luckyRite?.stage==='comparing').map(v=>{
    const r=v.rites.find(o=>o.id===v.luckyRite.riteId);
    return {sessionId:v.id,candidate:r&&game.graveyardCurseReplay?.[keyFor(v,r,v.luckyRite.index)]};
   });
}
function compare(game,c,now,session,rite){
 const cache=game.graveyardCurseReplay||={},beforeSession=structuredClone(session);
 const item=lucky.decideRite(game.state,session,rite,c.command,c.optionIndex,generate=>{
   const key=keyFor(session,rite,c.optionIndex);
   if(!cache[key]&&generate){
    const source=require('./graveyard-sacrifice');
    cache[key]=rite.status==='choice'?source.rollRiteOffer(source.severityWeights(session.destroyValue),session.darkMoonId):
      roll(1,rite.curseOptions.map(q=>q.id))[0];
   }
   return cache[key];
 });
 record(game,session,beforeSession,item,now);
}
function apply(game,c,now){
 const s=game.state,session=s.actionServiceSessions?.find(v=>v.locationId==='graveyard'&&v.playerId===c.playerId&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active');
 const operation=timing.actionDecisionContext(s).operation;
 const rite=session?.rites?.find(r=>!['resolved','negated','canceled'].includes(r.status));
 if(timing.phaseFor(s)!=='action'||!session?.sacrificeLocked||session.pendingEffectId||operation?.linkedFeatureSessionId!==session.id||operation.playerId!==c.playerId||!rite||rite.id!==c.riteId)throw Error('This Rite is not awaiting a choice in your active visit.');
 if(lucky.riteCommands.includes(c.command)){
  if(timing.blockingActivity(s))throw Error('Finish the current decision first.');
  return compare(game,c,now,session,rite);
 }
 if(rite.status!=='choice')throw Error('Choose an unresolved Rite.');
 const option=Number.isInteger(c.optionIndex)&&rite.options?.[c.optionIndex];
 if(!option||!['curse-ritual','badge-hex','move-seal','ability-seal','item-burial','lingering-hex','restrict-rite','grave-robbery'].includes(option.family)||![1,2,3].includes(option.tier))throw Error('Choose a revealed Rite option.');
 const ceasefire=require('./token-control-effects').ceasefireReason(s,option.family==='restrict-rite'?'restrict':'');if(ceasefire)throw Error(ceasefire);
 const beforeSession=structuredClone(session);
 delete rite.luckyEligible;
 rite.choice=structuredClone(option);rite.status='targets';rite.serverChoice=true;
 if(option.family==='grave-robbery'){
  if(option.tier===1)throw Error('Grave Robbery has no Tier I reward.');
  session.robberyRemaining=Number(session.robberyRemaining||0)+(option.tier===3?2:1);rite.status='resolved';
  session.results.push(option.name+' '+option.tier+': Steal the first '+(option.tier===3?2:1)+' Token(s) you would destroy this visit. Listed value still applies.');
 }
 if(option.family==='curse-ritual'){
  const key=JSON.stringify([s.series,Number(s.gym),c.playerId,operation.actionNumber,(session.sacrifices||[]).map(p=>p.id).sort(),session.rites.indexOf(rite),c.optionIndex,option.tier]);
  Object.assign(rite,lucky.offerEligibility(s,c.playerId));
  const cache=game.graveyardCurseReplay||={};rite.curseOptions=structuredClone(cache[key]||=(roll(option.tier===1?2:3)));
 }
 record(game,session,beforeSession,'Chose '+option.name+' Tier '+option.tier,now);
}
function record(game,session,beforeSession,item,now){
 const s=game.state,id=randomUUID(),player=s.players.find(p=>p.id===session.playerId);
 (s.log||=[]).unshift({id,playerId:player.id,player:player.name,action:'graveyard',category:'action',type:'graveyard-rite-choice',item,series:s.series,gym:s.gym,phase:'action',timestamp:now,actionServiceSessionId:session.id,actionVisitId:session.actionVisitId,undoable:true,undoData:{actionType:'undoGraveyardRiteChoice',playerId:player.id}});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoGraveyardRiteChoice',playerId:player.id,sessionId:session.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',beforeSession,afterSession:structuredClone(session)});
}
function reason(game,d){return !equal(game.state.actionServiceSessions?.find(v=>v.id===d.sessionId),d.afterSession)?'Undo later Rite resolutions or Token changes first.':'';}
function reverse(game,d){const s=game.state;s.actionServiceSessions[s.actionServiceSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);}
module.exports={apply,reason,reverse,roll,luckyOffers};
