'use strict';
const {randomUUID,randomInt}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime.js'),contract=require('./token-effect-contract.js');
function roll(count){
 const pool=contract.list.filter(d=>d.family==='Curse'),result=[];
 while(pool.length&&result.length<count){let n=randomInt(pool.reduce((sum,d)=>sum+(d.id==='purge-curse'?1:2),0)),index=0;
  for(;index<pool.length-1;index++){n-=pool[index].id==='purge-curse'?1:2;if(n<0)break;}
  const d=pool.splice(index,1)[0];result.push({id:d.id,name:d.name,description:d.description||''});
 }
 return result;
}
function apply(game,c,now){
 const s=game.state,session=s.actionServiceSessions?.find(v=>v.locationId==='graveyard'&&v.playerId===c.playerId&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active');
 const operation=timing.actionDecisionContext(s).operation;
 const rite=session?.rites?.find(r=>!['resolved','negated','canceled'].includes(r.status));
 if(timing.phaseFor(s)!=='action'||!session?.sacrificeLocked||session.pendingEffectId||operation?.linkedFeatureSessionId!==session.id||operation.playerId!==c.playerId||!rite||rite.status!=='choice'||rite.id!==c.riteId)throw Error('This Rite is not awaiting a choice in your active visit.');
 const option=Number.isInteger(c.optionIndex)&&rite.options?.[c.optionIndex];
 if(!option||!['curse-ritual','badge-hex','move-seal','ability-seal','item-burial','lingering-hex','restrict-rite','grave-robbery'].includes(option.family)||![1,2,3].includes(option.tier))throw Error('Choose a revealed Rite option.');
 const ceasefire=require('./token-control-effects').ceasefireReason(s,option.family==='restrict-rite'?'restrict':'');if(ceasefire)throw Error(ceasefire);
 const beforeSession=structuredClone(session);
 rite.choice=structuredClone(option);rite.status='targets';rite.serverChoice=true;
 if(option.family==='grave-robbery'){
  if(option.tier===1)throw Error('Grave Robbery has no Tier I reward.');
  session.robberyRemaining=Number(session.robberyRemaining||0)+(option.tier===3?2:1);rite.status='resolved';
  session.results.push(option.name+' '+option.tier+': Steal the first '+(option.tier===3?2:1)+' Token(s) you would destroy this visit. Listed value still applies.');
 }
 if(option.family==='curse-ritual'){
  const key=JSON.stringify([s.series,Number(s.gym),c.playerId,operation.actionNumber,(session.sacrifices||[]).map(p=>p.id).sort(),session.rites.indexOf(rite),c.optionIndex,option.tier]);
  const cache=game.graveyardCurseReplay||={};rite.curseOptions=structuredClone(cache[key]||=(roll(option.tier===1?2:3)));
 }
 const id=randomUUID(),player=s.players.find(p=>p.id===c.playerId);
 (s.log||=[]).unshift({id,playerId:player.id,player:player.name,action:'graveyard',category:'action',type:'graveyard-rite-choice',item:'Chose '+option.name+' Tier '+option.tier,series:s.series,gym:s.gym,phase:'action',timestamp:now,actionServiceSessionId:session.id,actionVisitId:session.actionVisitId,undoable:true,undoData:{actionType:'undoGraveyardRiteChoice',playerId:player.id}});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoGraveyardRiteChoice',playerId:player.id,sessionId:session.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',beforeSession,afterSession:structuredClone(session)});
}
function reason(game,d){return !equal(game.state.actionServiceSessions?.find(v=>v.id===d.sessionId),d.afterSession)?'Undo later Rite resolutions or Token changes first.':'';}
function reverse(game,d){const s=game.state;s.actionServiceSessions[s.actionServiceSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);}
module.exports={apply,reason,reverse,roll};
