'use strict';

const {randomInt,randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const classes=require('./class-ability-source');
const lucky=require('./perk-lucky-break');
const luckyCommands=['grave-lucky','grave-keep-original','grave-keep-reroll'];
const comparing=spin=>spin.luckyBreak?.stage==='comparing';
const currentWindow=(game,spin)=>game.postRollWindows?.find(w=>w.source?.graveSpinId===spin.id);
const {allowance}=require('./screech-wheel-view');
const {isBlocking}=require('./interaction-situation-lifecycle');
const token=require('./token-effect-contract');
const pool=require('./token-shop-data').filter(row=>!row.disabled&&!row.retired&&token.definitionFor(row.id)?.family==='Curse');
const key=s=>s.series+':G'+Number(s.gym);
const ref=graveSpinId=>({kind:'double-grave',graveSpinId});
const wait='Collect the pending Double Grave rewards before starting a Rival Battle.';
function drawId(){
  if(!pool.length)throw Error('The Curse Wheel has no eligible Token rewards.');
  return pool[randomInt(pool.length)].id;
}
function describe(id){
  const item=pool.find(row=>row.id===id);
  if(!item)throw Error('Restore the saved Curse Wheel result.');
  return {name:item.name,result:id};
}
function eligible(s,id,owner,copy){
  if((!copy&&!classes.forAbility(s,id,'guitarist.screech')?.record)||allowance(s,id).ordinary<=0)return false;
  if(id===owner)return true;
  const fees=require('./payday-costs').quote(s,{affectedPlayerId:owner,payerId:id});
  return !fees.length||fees.reduce((n,c)=>n+c.amount,0)<=s.players.find(p=>p.id===id).balance;
}
function stage(game,sourceId,change,rolls){
  const s=game.state;
  const luckyEligible=lucky.availableForPlayer(s,change.playerId);
  if(!luckyEligible&&!require('./referee-route-reroll').availableToken(s,change.playerId)&&!s.players.some(p=>eligible(s,p.id,change.playerId)))return false;
  change.spins=rolls.map((result,position)=>{
    const id=sourceId+':grave:'+change.playerId+':'+position;
    (game.doubleGraveSpins||=[]).push({id,sourceId,owner:change.playerId,gymId:key(s),position,revision:1,result,additional:[],...(luckyEligible?{luckyEligible}:{})});
    return id;
  });
  return true;
}
function pending(game){
  return (game.doubleGraveSpins||[]).filter(row=>!row.claimId&&row.gymId===key(game.state));
}
function view(game,controlled){
  const spins=pending(game);
  if(!spins.length)return null;
  return {count:spins.length,claims:spins.filter(row=>controlled.includes(row.owner)).map(row=>({
    playerId:row.owner,graveSpinId:row.id,revision:row.revision,number:row.position+1,
    ...(!comparing(row)&&!game.state.interactionEvents?.some(isBlocking)?
      {rerollSources:require('./referee-route-reroll').sources(game.state,row.owner),rerollTokenId:require('./referee-route-reroll').availableToken(game.state,row.owner)?.id}:{}),
    names:[row.result,...row.additional].map(id=>describe(id).name),
    ...(comparing(row)?{comparison:{index:row.luckyBreak.index,name:describe(row.luckyBreak.result).name}}:
      row.luckyEligible&&!row.luckyBreak&&lucky.availableForPlayer(game.state,row.owner)?{canUseLuckyBreak:true}:{})
  }))};
}
function offers(game,playerId,improved,copy){
  return pending(game).flatMap(row=>!comparing(row)&&eligible(game.state,playerId,row.owner,copy)?[{
    playerId,graveSpinId:row.id,revision:row.revision,number:row.position+1,improved,
    trainer:game.state.players.find(p=>p.id===row.owner).name
  }]:[]);
}
function read(game,{graveSpinId}){
  const spin=pending(game).find(row=>row.id===graveSpinId),s=game.state;
  const phase=s.phaseState?.[key(s)];
  if(!spin||phase?.currentPhase!=='battle'||phase.battlePhase?.substep!=='rivalBattles'||
    require('./class-final-party-rewards').started(s,key(s))||
    !game.undoFoundation?.decisions.some(d=>d.id===spin.sourceId&&d.status==='available'&&d.type==='undoFinalPartyClassRewards'&&
      d.changes.some(c=>c.playerId===spin.owner&&c.spins?.[spin.position]===spin.id)))
    throw Error('Choose an unclaimed Double Grave roll before the first battle.');
  // The replay key survives correction and re-entry into the same final Party check.
  return {ownerPlayerId:spin.owner,spin,revision:spin.revision,
    identity:{kind:'double-grave',gymId:spin.gymId,playerId:spin.owner,position:spin.position}};
}
function replace(game,ref,value,{result,additional,optionIndex}){
  if(optionIndex!==undefined){
    const spin=value.spin;
    if(comparing(spin)||!Number.isInteger(optionIndex)||optionIndex<0||optionIndex>spin.additional.length)
      throw Error('Choose a current Curse Wheel result.');
    const results=[spin.result,...spin.additional];
    results[optionIndex]=describe(result??drawId()).result;
    game.doubleGraveSpins=game.doubleGraveSpins.map(row=>row===spin?
      {...row,result:results[0],additional:results.slice(1),revision:row.revision+1}:row);
    return;
  }
  describe(result);
  const spin=value.spin;
  if(comparing(spin))throw Error('Finish Lucky Break first.');
  const extra=additional===undefined?spin.additional:[...spin.additional,describe(additional).result];
  game.doubleGraveSpins=game.doubleGraveSpins.map(r=>r.id===spin.id?{...r,result,additional:extra,revision:r.revision+1}:r);
}
// Compare one retained Curse, including a second result assigned by Improved
// Screech. Only the original collection command can deliver inventory.
function compare(game,c,now,identity,fingerprint,userId){
  const next=structuredClone(game),spin=next.doubleGraveSpins.find(r=>r.id===c.graveSpinId);
  const win=currentWindow(next,spin),before=structuredClone(spin),id=randomUUID();
  if(win&&(win.status!=='decision'||win.revision!==spin.revision||win.pendingEffectId))
    throw Error('Resolve the pending Curse Wheel response first.');
  const use=c.command==='grave-lucky',roll={playerId:spin.owner,id};
  if(use){
    if(!spin.luckyEligible||spin.luckyBreak||!Number.isInteger(c.index)||c.index<0||c.index>spin.additional.length)
      throw Error('Select a current Curse Wheel result.');
    next.state=lucky.spendWheel(next.state,roll);
    // Re-entering the party check or switching slots must retain this draw.
    const key=JSON.stringify(['lucky-double-grave',identity,spin.revision]);
    const replay=next.postRollReplay||={};
    const result=replay[key]??=drawId();
    spin.luckyBreak={stage:'comparing',index:c.index,result};
  }else{
    if(!comparing(spin))throw Error('No pending Lucky Break comparison.');
    if(c.command==='grave-keep-reroll'){
      const {index,result}=spin.luckyBreak;
      if(index===0)spin.result=result;
      else spin.additional[index-1]=result;
      spin.revision++;
      if(win)win.revision=spin.revision;
    }
    spin.luckyBreak={stage:'spent'};
  }
  const s=next.state,type='undoDoubleGraveLucky',playerId=spin.owner;
  next.undoFoundation.decisions.push({id,type,playerId,status:'available',series:s.series,gym:s.gym,
    before,after:structuredClone(spin),window:structuredClone(win),...(use?{roll}:{})});
  s.log.unshift({id,type:c.command,playerId,action:'perk',category:'perks',series:s.series,gym:s.gym,phase:'battle',
    item:use?'Lucky Break · Compared one Double Grave result.':'Lucky Break · Kept one Double Grave result.',
    timestamp:now,undoable:true,undoData:{actionType:type}});
  (next.playerTeamReceipts||=[]).push({userId,requestId:c.requestId,fingerprint});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function claim(game,userId,c,now){
  const fail=(error,status=409)=>({ok:false,error,status});
  const {requestId,playerId,graveSpinId,revision}=c;
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Only the earning Trainer may collect Double Grave.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160)return fail('Choose a request identity.',400);
  const comparison=luckyCommands.includes(c.command);
  const reroll=c.command==='grave-reroll';
  if((comparison||reroll)&&Object.keys(c).some(k=>!['command','requestId','playerId','graveSpinId','revision','expectedVersion',
    'gymId','buildId','windowId','clientId',...(reroll?['index','tokenId']:c.command==='grave-lucky'?['index']:[])].includes(k)))return fail('Invalid Curse Wheel comparison.',400);
  const fingerprint=JSON.stringify([c.command,playerId,graveSpinId,revision,...(reroll?[c.index,c.tokenId]:comparison?[c.index]:[])]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('This request was already used.');
  if(c.expectedVersion!==game.version||game.state.interactionEvents?.some(isBlocking))return fail('Refresh and finish any pending wheel response first.');
  try{
    const {spin,identity}=read(game,ref(graveSpinId));
    if(spin.owner!==playerId)return fail('Only the earning Trainer may collect this roll.',403);
    if(spin.revision!==revision)return fail('Refresh the current Curse Wheel result.');
    if(reroll){
      const next=require('./referee-route-reroll').declareWheel(game,c,ref(spin.id),now);
      (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
      next.version++;next.updatedAt=now;
      return {ok:true,game:next};
    }
    if(comparison)return compare(game,c,now,identity,fingerprint,userId);
    if(comparing(spin))return fail('Finish Lucky Break before collecting this roll.');
    const windows=require('./post-roll-window'),opened=windows.open(structuredClone(game),ref(spin.id));
    const before=game.postRollWindows?.find(w=>w.id===opened.window.id);
    const next=windows.accept(opened.game,opened.window.id,playerId).game,s=next.state;
    const id=randomUUID(),claimed=next.doubleGraveSpins.find(r=>r.id===spin.id);
    claimed.claimId=id;
    const items=[spin.result,...spin.additional].map((catalogId,i)=>require('./token-inventory-grant').grant(s,{
      playerId,catalogId,sourceType:'class-double-grave',sourceId:spin.sourceId,inventoryId:'class-double-grave:'+id+':'+i},now));
    s.log.unshift({id,playerId,type:'class-double-grave',action:'class',category:'classes',series:s.series,gym:s.gym,
      item:'Double Grave · '+items.map(t=>t.name).join(' + '),timestamp:now,undoable:true,undoData:{actionType:'undoDoubleGraveClaim'}});
    next.undoFoundation.decisions.push({id,type:'undoDoubleGraveClaim',playerId,status:'available',series:s.series,gym:s.gym,
      spinId:spin.id,items:structuredClone(items),before,after:structuredClone(next.postRollWindows.find(w=>w.id===opened.window.id))});
    (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(error){return fail(error.message);}
}
function reason(game,d){
  const s=game.state;
  if(d.type==='undoDoubleGraveLucky'){
    let spin;
    try{({spin}=read(game,ref(d.after.id)));}catch{return 'Undo later collections or battles first.';}
    if(!equal(spin,d.after)||!equal(currentWindow(game,spin),d.window)||s.interactionEvents?.some(isBlocking))
      return 'Undo later Double Grave choices or responses first.';
    if(d.roll&&!s.luckyBreakWheelUses?.some(u=>u.rollId===d.id&&u.playerId===d.playerId))
      return 'Restore the Lucky Break use first.';
    return '';
  }
  if(key(s)!==key(d)||s.phaseState[key(s)]?.battlePhase?.substep!=='rivalBattles'||
    require('./class-final-party-rewards').started(s,key(s))||s.interactionEvents?.some(isBlocking)||
    !game.doubleGraveSpins?.some(row=>row.id===d.spinId&&row.claimId===d.id)||
    !equal(game.postRollWindows?.find(w=>w.id===d.after.id),d.after))return 'Undo later battle and wheel decisions first.';
  const player=s.players.find(p=>p.id===d.playerId);
  if(!d.items.every(item=>equal(player?.inventory?.find(row=>row.id===item.id),item)))return 'Return the exact Double Grave Tokens first.';
  return '';
}
function reverse(game,d){
  if(d.type==='undoDoubleGraveLucky'){
    const win=currentWindow(game,d.after);
    if(win)win.revision=d.before.revision;
    if(d.roll)game.state=lucky.restoreWheel(game.state,d.roll);
    game.doubleGraveSpins=game.doubleGraveSpins.map(row=>row.id===d.before.id?structuredClone(d.before):row);
    return;
  }
  const player=game.state.players.find(p=>p.id===d.playerId);
  player.inventory=player.inventory.filter(row=>!d.items.some(t=>t.id===row.id));
  delete game.doubleGraveSpins.find(row=>row.id===d.spinId).claimId;
  game.postRollWindows=game.postRollWindows.filter(w=>w.id!==d.after.id);
  if(d.before)game.postRollWindows.push(structuredClone(d.before));
}
module.exports={luckyCommands,stage,read,replace,ref,drawId,describe,offers,pending,view,claim,reason,reverse,wait,
  canReroll:(_game,value,id)=>!comparing(value.spin)&&id===value.ownerPlayerId};
