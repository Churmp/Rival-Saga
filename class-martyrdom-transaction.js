'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const martyr=require('./class-martyrdom');
const props=require('./class-prop-juggle');
const abilityHex=require('./class-ability-hex');
const sage=require('./class-sage-sabotage');
const classes=require('./class-ability-source');
const authority=require('./room-authority');
const locked=require('./class-current-transfer-locked');
const effects=require('./token-control-effects');
const clone=structuredClone;
const lifecycle=require('./class-martyrdom-loss');

function source(s,id){
  const src=classes.forNative(s,id,'sage.martyrdom');
  if(src?.kind==='primary'&&src.record&&!require('./class-lock').reason(s,s.players.find(p=>p.id===id)))return src;
}
function offer(game){
  const s=game.state;
  if(!sage.sabotage(s)||sage.pending(game))return;
  for(const player of s.players){
    const src=source(s,player.id);
    if(!src)continue;
    const rows=martyr.plan(game,player.id);
    rows.push(...props.martyrdomRows(game,player.id,rows));
    if(!rows.length)continue;
    const proposal={gymKey:sage.key(s),playerId:player.id,instanceId:src.instanceId,rows};
    if(!game.undoFoundation?.decisions.some(d=>d.type==='undoMartyrdom'&&d.status==='available'&&equal(d.proposal,proposal)))return proposal;
  }
}

// Called only at the authenticated Team Preview boundary, after team and
// response validation. No opposing party or set is revealed here.
function open(game,command,userId,now){
  const proposal=offer(game);
  if(!proposal)return;
  const prior=game.martyrdomWindow;
  if(prior&&equal(prior.proposal,proposal))return {ok:false,status:409,error:'Waiting for the Martyrdom decision.'};
  const window={id:randomUUID(),proposal};
  const receipt={userId,requestId:command.requestId,gymId:command.gymId,martyrdomId:window.id};
  return {ok:true,game:{...game,martyrdomWindow:window,version:game.version+1,updatedAt:now,
    battlePreparationReceipts:[...(game.battlePreparationReceipts||[]),receipt]}};
}
// A changed target must pass host Preview validation again, including any
// new set revisions. Never reuse the owner's old confirmation for a new row.
function discardStaleWindow(game){
  const prior=game.martyrdomWindow;
  if(prior&&!equal(offer(game),prior.proposal))delete game.martyrdomWindow;
}
function view(game,controlled){
  const w=game.martyrdomWindow;
  if(!w||!sage.sabotage(game.state)||w.proposal.gymKey!==sage.key(game.state))return;
  const {playerId,rows}=w.proposal;
  if(!controlled.includes(playerId))return {waiting:true};
  return {windowId:w.id,playerId,rows:rows.map(({name,owner,recipient,targets,propId})=>({name,owner,recipient,targets,...(propId?{exchange:true}:{})}))};
}

function repairs(s,playerId,rows,choices,moved,id,now){
  const affected=new Set(),forms=new Set(),levels=new Set(),removedHexes=new Map();
  for(const [i,row] of rows.entries()){
    if(!row.pokemonId||row.marker)continue;
    const origin=s.lingeringStatuses.find(r=>r.id===row.statusId);
    if(!origin.isCurse)continue;
    if(origin.type===abilityHex.type)removedHexes.set(row.pokemonId,origin);
    for(const pokemonId of [row.pokemonId,choices[i]].filter(Boolean)){
      affected.add(pokemonId);
      if(origin.type==='curse-devolve')forms.add(pokemonId);
      if(origin.payload?.negateBuffs||origin.payload?.invertLevels)levels.add(pokemonId);
    }
    const team=s.battleTeams?.[sage.key(s)]?.[row.trainerId];
    if(team?.lockedSlots?.some(slot=>slot.pokemonRecordId===row.pokemonId))
      locked.apply(s,row.trainerId,row.pokemonId,null,origin,null,now);
  }
  const applied=moved.filter(Boolean).filter(r=>r.isCurse).map(r=>r.id);
  require('./referee-curse-sets').apply(s,applied);
  if(moved.some(r=>r?.type==='curse-silencing'))require('./silencing-repair-commands').open(s,applied,now,playerId);
  const phase=s.phaseState[sage.key(s)];
  const sets=levels.size&&require('./team-set-rules').create(require('./server-team-rules').createValidationContext(s));
  for(const [owner,team] of Object.entries(s.battleTeams?.[sage.key(s)]||{})){
    if(!team.locked)continue;
    const slots=team.lockedSlots.filter(r=>affected.has(r.pokemonRecordId));
    if(!slots.length)continue;
    const build=s.teambuilder?.buildsByPlayerId?.[owner]?.find(b=>b.id===s.teambuilder.activeBuildByPlayerId?.[owner]);
    if(!build||slots.some(slot=>build.slots.filter(t=>t.pokemonRecordId===slot.pokemonRecordId).length!==1))
      throw Error('Restore the exact locked draft before applying Martyrdom.');
    for(const slot of slots){
      // Capture the revision baseline after both sides have their effective
      // forms, levels and Abilities. The locked Party and Badge allocations stay fixed.
      const pid=slot.pokemonRecordId,draft=build.slots.find(t=>t.pokemonRecordId===pid);
      if(forms.has(pid)||levels.has(pid)){
        const pokemon=s.pokemonRecords.find(t=>t.id===pid);
        if(forms.has(pid)){
          draft.selectedBattleSpecies=require('./team-form-rules').committedSpecies(pokemon);
          if(draft.selectedBattleForm)draft.selectedBattleForm=draft.selectedBattleSpecies;
        }
        if(levels.has(pid))draft.level=slot.setSnapshot.level=sets.teambuilderEffectiveLevelForPokemon(pokemon,slot.slotIndex);
      }
      const hex=moved.find(t=>t?.type===abilityHex.type&&t.targetPokemonId===pid);
      if(removedHexes.has(pid))abilityHex.restore(s,removedHexes.get(pid),slot,draft);
      if(hex){
        draft.ability=hex.payload.forcedAbility;
        abilityHex.overwrite(slot,draft.ability);
      }
    }
    require('./referee-set-repair-window').openSlotWindows({state:s,phase,team,playerId:owner,build,slots,activity:{id},now,
      prefix:'curse-revision',name:'Martyrdom',reason:'Martyrdom changed a Curse on this set.',instruction:'Review the affected set and confirm its legal configuration.'});
  }
}

function changes(before,after){
  const old=new Map(before.map(r=>[r.id,r]));
  return after.flatMap(r=>equal(old.get(r.id),r)?[]:[{id:r.id,before:clone(old.get(r.id)||null),after:clone(r)}]);
}
function applyEffects(game,next,d,choices,now){
  const s=next.state,player=s.players.find(p=>p.id===d.playerId),rows=d.proposal.rows;
  martyr.allocate(rows,choices);
  const propIds=[...new Set(rows.filter(r=>r.propId).map(r=>r.propId))];
  if(propIds.length){
    props.cleanse(next,propIds,rows);
    d.cleansedProps=propIds;
  }
  const moved=rows.map((row,i)=>{
    if(row.propId)return;
    if(!row.marker)return martyr.absorb(s,player,row,choices[i],d.id+':'+i,now);
    const marker=next.privateGameplayRecords.find(m=>m.id===row.statusId);
    if(marker.selectedRosterInstanceIds.includes(row.pokemonId))(marker.excludedRosterInstanceIds||=[]).push(row.pokemonId);
    else marker.markedRosterInstanceIds=marker.markedRosterInstanceIds.filter(x=>x!==row.pokemonId);
    if(choices[i])(marker.markedRosterInstanceIds||=[]).push(choices[i]);
  });
  d.markers=changes(game.privateGameplayRecords||[],next.privateGameplayRecords||[]);
  for(const statusId of new Set(rows.filter(r=>r.pokemonId&&!r.marker).map(r=>r.statusId))){
    const origin=s.lingeringStatuses.find(r=>r.id===statusId);
    if(!s.pokemonRecords.some(p=>p.trainerId===d.playerId&&effects.statusAffectsPokemon(origin,p,{state:s,series:s.series,gym:s.gym,phase:'battle'})))
      Object.assign(origin,{status:'removed',removedAt:now,removedByEventId:d.id});
  }
  repairs(s,d.playerId,rows,choices,moved,d.id,now);
  const silenced=moved.filter(r=>r?.type==='curse-silencing').map(r=>r.id);
  if(silenced.length)require('./class-fairy-tale').capture(game.state,next,d,silenced);
  d.ledger=martyr.settleMoney(s,d.playerId,rows,d.id,now);
  d.teams=[];
  for(const owner of new Set([d.playerId,...rows.map(r=>r.trainerId)])){
    const before=locked.capture(game.state,owner),after=locked.capture(s,owner);
    if(!equal(before,after))d.teams.push({owner,before,after});
  }
  d.allocations=choices;
}

function execute(game,userId,c,now=new Date().toISOString()){
  const fail=(error,status=409)=>({ok:false,status,error});
  const {playerId,requestId,windowId,choices,activate}=c;
  if(!userId||!authority.controlledTrainerIds(game,userId).includes(playerId))return fail('Only the assigned Sage may decide Martyrdom.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160||typeof activate!=='boolean'||!Array.isArray(choices)||
    choices.some(x=>typeof x!=='string'||x.length>200)||(!activate&&choices.length))return fail('Choose Martyrdom or pass.',400);
  const fingerprint=JSON.stringify(['martyrdom',playerId,windowId,activate,choices]);
  const receipt=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request belongs to a different choice.');
  const w=game.martyrdomWindow,s=game.state;
  if(!w||w.id!==windowId||w.proposal.playerId!==playerId||c.expectedVersion!==game.version||
    !equal(offer(game),w.proposal)||s.interactionEvents?.some(e=>require('./interaction-situation-lifecycle').isBlocking(e)))
    return fail('Refresh the End of Sabotage choices before confirming Martyrdom.');
  const next=clone(game),id='martyrdom:'+randomUUID();
  const d={id,type:'undoMartyrdom',status:'available',playerId,series:s.series,gym:s.gym,proposal:w.proposal,windowId,activate};
  let item='Sage declined Martyrdom.';
  try{
    if(activate){
      applyEffects(game,next,d,choices,now);
      d.loss=lifecycle.lose(next.state,playerId,w.proposal.instanceId,id,now);
      d.statusChanges=changes(s.lingeringStatuses,next.state.lingeringStatuses);
      d.pokemonChanges=changes(s.pokemonRecords,next.state.pokemonRecords);
      const count=choices.length-w.proposal.rows.filter(r=>r.propId).length+(d.cleansedProps?.length||0);
      item='Martyrdom removed '+count+(count===1?' effect. ':' effects. ')+(d.cleansedProps?'Prop Juggle was reversed. ':'')+'Sage collected '+d.ledger.filter(r=>r.direction==='gain').reduce((n,r)=>n+r.amount,0).toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0})+' and gave up their primary Class through the end of the next Gym. Secondary Class access is unaffected.';
    }
  }catch(error){return fail(error.message);}
  delete next.martyrdomWindow;
  return sage.record(next,d,item,{userId,requestId,fingerprint},now);
}

// The owner can make several private move choices for one absorbed Silence.
// Capture the affected owner's set and that status only, in confirmation order.
function captureRepair(game,next,entry,status){
  const playerId=entry.playerIds[0];
  const after=next.state.lingeringStatuses.find(r=>r.id===status.id);
  return {id:entry.id,type:'undoMartyrdomRepair',status:'available',playerId,series:game.state.series,gym:game.state.gym,
    before:clone(status),after:clone(after),beforeLocked:locked.capture(game.state,playerId),
    afterLocked:locked.capture(next.state,playerId)};
}
function repairReason(game,d){
  const s=game.state;
  if(sage.key(s)!==sage.key(d)||!['sabotage','teamPreview'].includes(s.phaseState?.[sage.key(s)]?.battlePhase?.substep)||
    !equal(s.lingeringStatuses.find(r=>r.id===d.after.id),d.after)||!locked.matches(s,d.playerId,d.afterLocked))
    return 'Undo later changes to this Silencing choice first.';
  return '';
}
function reverseRepair(game,d){
  const s=game.state;
  locked.restore(s,d.playerId,d.beforeLocked);
  s.lingeringStatuses[s.lingeringStatuses.findIndex(r=>r.id===d.after.id)]=clone(d.before);
}
function reason(game,d){
  const s=game.state;
  if(!sage.sabotage(s)||sage.key(s)!==d.proposal.gymKey||game.martyrdomWindow)return 'Return to the original End of Sabotage first.';
  if(!d.activate)return '';
  const loss=lifecycle.reason(s,d.loss);
  if(loss)return loss;
  const balances=new Map(d.ledger.map(r=>[r.playerId,r.balanceAfter]));
  if([...balances].some(([id,b])=>s.players.find(p=>p.id===id)?.balance!==b)||
    !equal(s.moneyLedger.filter(r=>r.linkedEventId===d.id),d.ledger))return 'Undo later changes to Martyrdom payments first.';
  for(const [list,patch] of [[s.lingeringStatuses,d.statusChanges],[s.pokemonRecords,d.pokemonChanges],[game.privateGameplayRecords||[],d.markers]])
    if(patch.some(r=>!equal(list.find(x=>x.id===r.id),r.after)))return 'Restore the exact Martyrdom effects and recipients first.';
  if(d.teams.some(t=>!locked.matches(s,t.owner,t.after)))return 'Undo dependent team revisions first.';
  return '';
}
function reverse(game,d){
  const s=game.state;
  if(d.activate){
    lifecycle.reverse(s,d.loss);
    for(const t of d.teams)locked.restore(s,t.owner,t.before);
    for(const [list,patch] of [[s.lingeringStatuses,d.statusChanges],[s.pokemonRecords,d.pokemonChanges],[game.privateGameplayRecords||[],d.markers]]){
      for(const r of patch){
        const index=list.findIndex(x=>x.id===r.id);
        if(r.before)list[index]=clone(r.before);else list.splice(index,1);
      }
    }
    for(const r of [...d.ledger].reverse())s.players.find(p=>p.id===r.playerId).balance=r.balanceBefore;
    s.moneyLedger=s.moneyLedger.filter(r=>r.linkedEventId!==d.id);
  }
  game.martyrdomWindow={id:d.windowId,proposal:clone(d.proposal)};
}
function snapshotConflict(game,incoming){
  const rows=s=>({
    ledger:(s.moneyLedger||[]).filter(r=>r.sourceType==='sage-martyrdom'),
    status:(s.lingeringStatuses||[]).filter(r=>r.martyrdomOriginId||r.martyrdomRemovedBy),
    losses:(s.classChangeRecords||[]).filter(r=>r.previousClass==='Sage'&&r.className===''),
    locks:Object.entries(s.classStateByPlayerId||{}).filter(([,v])=>v?.classLock?.source===lifecycle.source)
      .map(([id,v])=>[id,v,s.players?.find(p=>p.id===id)?.trainerClass||'',s.players?.find(p=>p.id===id)?.trainerClassInstanceId||''])
  });
  if(Object.hasOwn(incoming,'martyrdomWindow')||!equal(rows(game.state),rows(incoming)))
    return 'Martyrdom requires its authoritative decision or undo.';
  // A client snapshot cannot turn a locked interval into an expired one by
  // skipping the intervening Gym or rewriting the Series order.
  const s=game.state;
  if(Object.values(s.classStateByPlayerId||{}).some(v=>v?.classLock?.source===lifecycle.source)){
    if(s.series!==incoming.series||Number(incoming.gym)>Number(s.gym)+1||
      s.seriesOrder?.length&&!equal(s.seriesOrder,incoming.seriesOrder))
      return 'Advance through the Martyrdom restriction one Gym at a time.';
  }
  if(game.martyrdomWindow&&(!sage.sabotage(incoming)||sage.key(incoming)!==sage.key(game.state)))
    return 'Finish Martyrdom before advancing the battle.';
}
module.exports={open,view,execute,reason,reverse,snapshotConflict,discardStaleWindow,captureRepair,repairReason,reverseRepair};

