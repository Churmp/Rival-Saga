'use strict';
const {randomUUID}=require('node:crypto');
const timing=require('./provisional-declaration-runtime');
const promotion=require('./victory-road-promotion');
const reward=require('./class-promotion-reward');
const types=require('pokemon-showdown').Dex.types.all().filter(t=>t.exists&&!['Stellar','???'].includes(t.name)).map(t=>t.name);
function view(game,playerId){
  const s=game.state,source=require('./class-ability-source').forNative(s,playerId,'collector.complete-the-collection');
  if(!source?.instanceId)return null;
  const earned=new Set((s.rosterAcquisitions||[]).filter(r=>r.playerId===playerId).flatMap(r=>r.types));
  const missing=types.filter(t=>!earned.has(t));
  const used=game.undoFoundation?.decisions?.some(d=>d.type==='undoCollectorPromotion'&&d.status==='available'&&d.sourceId===source.instanceId&&d.playerId===playerId);
  const classes=missing.length||used||timing.blockingActivity(s)||require('./rebrand-save-guard').pending(game)?[]:promotion.candidates(s,playerId).map(c=>c.name);
  return {playerId,sourceId:source.instanceId,missing,total:types.length,classes,used:Boolean(used)};
}
function execute(game,userId,c,now){
  const fail=(error,status=409)=>({ok:false,error,status});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only the Collector can choose a promotion.',403);
  if(typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail('A request ID is required.',400);
  const fingerprint=JSON.stringify([c.command,c.playerId,c.sourceId,c.className]);
  const previous=game.playerTeamReceipts?.find(r=>r.requestId===c.requestId&&r.userId===userId);
  if(previous)return previous.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request ID already used.');
  if(game.version!==c.expectedVersion)return fail('Refresh the collection first.');
  const offer=view(game,c.playerId);
  if(!offer||offer.sourceId!==c.sourceId||!offer.classes.includes(c.className))return fail('Choose an available Class after collecting every type.');
  const s=game.state,id=randomUUID(),next={...game};
  const d={id,type:'undoCollectorPromotion',kind:c.command,playerId:c.playerId,sourceId:c.sourceId,series:s.series,gym:s.gym,status:'available'};
  // Keep only the first source for each type. Later catches cannot qualify an earlier promotion.
  const missing=new Set(types),sources=new Set();
  for(const row of s.rosterAcquisitions||[]){
    if(row.playerId!==c.playerId)continue;
    for(const type of row.types)if(missing.delete(type))sources.add(row.decisionId);
    if(!missing.size)break;
  }
  d.collectionSources=[...sources];
  try{reward.apply(game,next,d,c.className,now);}catch(e){return fail(e.message);}
  next.state.log=[{id,type:c.command,category:'classes',action:'class',playerId:c.playerId,playerIds:[c.playerId],series:s.series,gym:s.gym,
    phase:timing.phaseFor(s),timestamp:now,undoable:true,item:'Complete the Collection · Promoted into '+c.className+'.'},...(next.state.log||[])];
  next.undoFoundation={requests:[],receipts:[],...game.undoFoundation,decisions:[...(game.undoFoundation?.decisions||[]),d]};
  next.playerTeamReceipts=[...(game.playerTeamReceipts||[]),{userId,requestId:c.requestId,fingerprint}];
  next.updatedAt=now;next.version++;
  return {ok:true,game:next};
}
function reason(game,d){
  if(game.state.series!==d.series||game.state.gym!==d.gym)return 'Restore the promotion Gym first.';
  return promotion.reason(game.state,d.promotion);
}
function removalReason(game,previous,current){
  for(const d of game.undoFoundation?.decisions||[]){
    if(d.type!=='undoCollectorPromotion'||d.status!=='available')continue;
    const removed=d.collectionSources.filter(id=>!(previous||[]).some(r=>r.decisionId===id));
    if(removed.length&&(current||[]).some(r=>removed.includes(r.decisionId)))return 'Undo Complete the Collection before removing a qualifying acquisition.';
  }
  return '';
}
module.exports={view,execute,reason,removalReason};
