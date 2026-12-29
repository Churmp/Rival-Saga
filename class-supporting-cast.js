'use strict';
const {randomUUID}=require('node:crypto');
const timing=require('./provisional-declaration-runtime');
const classes=require('./class-ability-source');
const key=s=>s.series+':G'+Number(s.gym);
const ability='protagonist.supporting-cast';
const source=(game,id)=>classes.forNative(game.state,id,ability);

function choice(game,id){
  const s=game.state,held=source(game,id);
  if(!held?.record)return;
  return game.undoFoundation?.decisions.findLast(d=>d.type==='undoSupportingCast'&&d.status==='available'&&
    d.playerId===id&&d.instanceId===held.instanceId&&key(d)===key(s));
}
function pending(game){
  const s=game.state;
  if(!s||timing.phaseFor(s)!=='start'||s.players?.length<2||
    s.openingFlow?.gymKey===key(s)&&s.openingFlow.stage!=='incoming')return [];
  return (s.players||[]).filter(p=>source(game,p.id)?.record&&!choice(game,p.id)).map(p=>p.id);
}
function select(game,user,c,now){
  const fail=(error,status=409)=>({ok:false,status,error});
  const {playerId,targetPlayerId,requestId,gymId}=c;
  if(!user||!require('./room-authority').controlledTrainerIds(game,user).includes(playerId))
    return fail('Only the Protagonist can select their Supporting Cast.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160)return fail('Invalid selection request.',400);
  const fingerprint=JSON.stringify([c.command,playerId,gymId,targetPlayerId]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===user&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
  const s=game.state,target=s.players.find(p=>p.id===targetPlayerId);
  if(c.expectedVersion!==game.version||gymId!==key(s)||!target||target.id===playerId||
    !pending(game).includes(playerId)||timing.blockingActivity(s))return fail('Choose another Trainer at Gym Start.');
  const id='support:'+randomUUID(),d={id,type:'undoSupportingCast',status:'available',playerId,targetPlayerId,
    series:s.series,gym:s.gym,instanceId:source(game,playerId).instanceId,stage:s.openingFlow?.stage||null};
  const log={id,playerId,playerIds:[playerId],series:s.series,gym:s.gym,type:'supporting-cast',
    action:'class',category:'classes',timestamp:now,undoable:true,item:'Supporting Cast · '+target.name};
  const foundation=game.undoFoundation||{decisions:[],requests:[],receipts:[]};
  return {ok:true,game:{...game,state:{...s,log:[log,...(s.log||[])]},
    undoFoundation:{...foundation,decisions:[...foundation.decisions,d]},
    playerTeamReceipts:[...(game.playerTeamReceipts||[]),{userId:user,requestId,fingerprint}],
    version:game.version+1,updatedAt:now}};
}
function reason(game,d){
  const s=game.state;
  return pendingStage(s,d)&&choice(game,d.playerId)?.id===d.id&&s.log?.find(l=>!l.undone&&l.type!=='undo-review')?.id===d.id?
    '':'Undo subsequent Gym Start decisions before changing Supporting Cast.';
}
function pendingStage(s,d){
  return timing.phaseFor(s)==='start'&&key(s)===key(d)&&(s.openingFlow?.stage||null)===d.stage;
}
module.exports={choice,pending,select,reason,source};
