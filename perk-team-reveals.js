'use strict';

const {randomUUID}=require('node:crypto');
const perks=require('./perk-runtime');
const visibility=require('./gameplay-visibility');
const minor='minor-inconvenience', threat='threat-assessment';
const key=s=>s.series+':G'+Number(s.gym);
const phase=s=>s.phaseState?.[key(s)];
const rows=g=>g.teamRevealLedger?.[key(g.state)]||[];
const committed=(g,id)=>rows(g).filter(r=>r.perkId===minor&&r.targetPlayerId===id);
const used=(g,id,perkId)=>rows(g).some(r=>r.playerId===id&&r.perkId===perkId);
const species=slot=>slot.selectedBattleSpecies||slot.committedSpeciesAtLock||slot.pokemonName;
const matches=(r,p)=>r.pokemonId===p.pokemonId&&r.form===p.form;
const identity=slot=>({pokemonId:slot.pokemonRecordId,form:species(slot),base:slot.committedSpeciesAtLock||slot.pokemonName||species(slot)});
const preparing=s=>require('./team-readiness').preparing(s);
const team=(s,id)=>s.battleTeams?.[key(s)]?.[id];

// Only the responding seat receives this list. Do not publish draft slots or set details.
function candidates(g,id){
  const s=g.state;
  const locked=team(s,id);
  if(locked?.locked)return locked.lockedSlots.flatMap((slot,index)=>slot.pokemonRecordId?[{...identity(slot),position:index+1}]:[]);
  const preparation=require('./open-preparation-authority').record(g)?.choices?.[id]?.pokemonIds;
  const rules=require('./server-team-rules'),ctx=rules.createValidationContext(s);
  const player=s.players.find(p=>p.id===id),budget=perks.effectiveBadgePoints(s,player);
  const list=require('./team-rule-context').battleRoster(s,id);
  const result=[];
  for(const [index,p] of list.entries()){
    if(p.unrecoverable||preparation&&!preparation.includes(p.id))continue;
    if(!rules.pokemonAvailableForLock(s,p,ctx.controlTokenEffectOptions()))continue;
    const status=ctx.teambuilderRuleContextForPokemon(p);
    if(status.cannotBattle||status.forcedItemConflict)continue;
    for(const form of ctx.battleFormOptionsForPokemon(p)){
      if(!form.isLegal)continue;
      const {banned,restricted}=require('./team-build-validation').battleSpeciesRestrictions(ctx,p,form.species);
      if(banned||restricted)continue;
      const slot={pokemonRecordId:p.id,selectedBattleSpecies:form.species,assignedBadgePoints:0,slotIndex:0};
      slot.assignedBadgePoints=ctx.teambuilderRequiredBadgePointsForSlot(slot);
      if(slot.assignedBadgePoints>budget||!ctx.battleFormOptionForSlot(slot,p)?.isLegal)continue;
      result.push({pokemonId:p.id,base:ctx.pokemonCommittedSpecies(p),form:form.species,position:index+1});
    }
  }
  return result;
}
function pending(g,id){
  const requests=committed(g,id);
  if(!requests.length)return null;
  const pool=candidates(g,id),taken=new Set();
  for(const request of requests){
    const fresh=pool.filter(p=>!taken.has(p.pokemonId));
    const options=fresh.length?fresh:pool;
    if(!options.some(p=>matches(request,p))){
      const unused=options.filter(p=>!requests.some(r=>r.id!==request.id&&matches(r,p)));
      return {request,options:unused.length?unused:options,locked:Boolean(team(g.state,id)?.locked)};
    }
    taken.add(request.pokemonId);
  }
  return null;
}
function lockError(g,id,locked){
  if(!team(g.state,id)?.locked){
    const error=require('./perk-party-edits').lockError(g,id,locked);
    if(error)return error;
  }
  if(!committed(g,id).length)return '';
  const slots=locked.lockedSlots.filter(p=>p.pokemonRecordId).map(identity);
  if(pending(g,id))return 'Answer Minor Inconvenience in Battle Phase before locking.';
  if(committed(g,id).some(r=>!slots.some(p=>matches(r,p))))return 'Include each Pokémon and battle form revealed by Minor Inconvenience.';
  return '';
}
function waiting(g){
  return [...new Set(rows(g).filter(r=>r.perkId===minor).map(r=>r.targetPlayerId))].filter(id=>pending(g,id));
}
function counterPass(s,id){
  if(!require('./perk-battle-choices').teamBuilding(s,id)||visibility.hiddenInformation(s,key(s))||
    phase(s).battlePhase?.counterTeamPlayers?.includes(id))return null;
  return perks.recoverConsumables(s,id,'counter-team','Counter Team',2,'A')[0];
}
function canAsk(g,id){
  return require('./perk-battle-choices').teamBuilding(g.state,id)&&perks.has(g.state,id,minor)&&!used(g,id,minor);
}
function preview(s){
  const p=phase(s);
  return p?.currentPhase==='battle'&&p.battlePhase?.substep==='teamPreview'&&
    p.battlePhase.teamPreviewRevealedAt&&!visibility.hiddenInformation(s,key(s));
}
function targets(g,id){
  const s=g.state;
  if(!preview(s)||used(g,id,threat)||!perks.has(s,id,threat))return [];
  const hidden=require('./team-preview-modifiers').partialChoices(g,key(s));
  return s.players.filter(p=>p.id!==id).flatMap(p=>visibility.publicSlots(g,key(s),p.id)
    .filter(slot=>slot.revealed&&slot.pokemonRecordId&&slot.setSnapshot&&!hidden[p.id]?.includes(slot.pokemonRecordId))
    .map(slot=>({targetPlayerId:p.id,slotIndex:team(s,p.id).lockedSlots.indexOf(slot),form:species(slot)})));
}
function previewPending(g){
  return preview(g.state)&&g.state.players.some(p=>targets(g,p.id).length);
}
function snapshotConflict(g,next){
  if(Object.hasOwn(next,'teamRevealLedger'))return 'Team disclosures require a Perk command.';
  const s=g.state;
  if(!s)return '';
  if(preparing(s)&&(key(next)!==key(s)||!preparing(next))&&waiting(g).length)return 'Finish Minor Inconvenience before leaving Team Building.';
  if(preview(s)&&(key(next)!==key(s)||!preview(next)||phase(next)?.flowState==='rivalBattles'||
    (next.battleRecords?.length||0)>(s.battleRecords?.length||0))&&previewPending(g))
    return 'Resolve or pass Threat Assessment before leaving Team Preview.';
  return '';
}
function project(g,controlled){
  const s=g.state,k=key(s),history=rows(g);
  if(phase(s)?.flowState==='endGym')return {};
  const disclosures=history.flatMap(r=>[...(r.previous||[]),r].filter(v=>v.form).map(v=>({
    perkId:r.perkId,targetPlayerId:r.targetPlayerId,form:v.form,base:v.base,...(v.report?{report:v.report}:{})
  })));
  const choices=[],awaiting=[];
  if(preparing(s)){
    for(const p of s.players){
      const answer=pending(g,p.id);
      if(answer)awaiting.push(p.id);
      if(!controlled.includes(p.id))continue;
      const pass=counterPass(s,p.id);
      if(pass)choices.push({command:'counter-team',playerId:p.id,assignmentId:pass.id,remaining:pass.usesRemaining});
      if(answer)choices.push({command:'answer-minor',playerId:p.id,locked:answer.locked,request:answer.request.id,options:answer.options});
      if(s.players.length>1&&canAsk(g,p.id))choices.push({command:minor,playerId:p.id,options:s.players.filter(t=>t.id!==p.id).map(t=>({targetPlayerId:t.id}))});
    }
  }else if(preview(s)){
    for(const p of s.players){
      const options=targets(g,p.id);
      if(!options.length)continue;
      awaiting.push(p.id);
      if(controlled.includes(p.id))choices.push({command:threat,playerId:p.id,options});
    }
  }
  return disclosures.length||choices.length||awaiting.length?{teamReveals:{gymId:k,disclosures,choices,awaiting}}:{};
}
function execute(game,userId,command,selection,now){
  const {playerId,command:action,targetPlayerId,form,slotIndex,pokemonId,request,gymId}=selection;
  const s=game.state,history=rows(game),id=randomUUID(),name=pid=>s.players.find(p=>p.id===pid)?.name||'Trainer';
  if(gymId!==key(s)||require('./provisional-declaration-runtime').blockingActivity(s))throw Error('Finish the current interaction and refresh Battle Phase.');
  const row={id,playerId,perkId:action,targetPlayerId};
  let entry=row,item,charge=true;
  const counter=action==='counter-team';
  const pass=counter&&counterPass(s,playerId);
  if(counter){
    if(!pass||pass.id!==selection.assignmentId||targetPlayerId)throw Error('Declare an available Counter Team before locking in a visible Gym.');
    item='Counter Team · Lock after ordinary previews and Format selections.';
  }else if(action===minor){
    if(!canAsk(game,playerId)||playerId===targetPlayerId||!s.players.some(p=>p.id===targetPlayerId))throw Error('Choose an opponent before locking your team.');
    if(!candidates(game,targetPlayerId).length)throw Error('That Trainer has no eligible Pokémon to reveal.');
    item='Minor Inconvenience · '+name(targetPlayerId)+' must reveal a Pokémon.';
  }else if(action==='answer-minor'){
    const task=preparing(s)&&pending(game,playerId);
    const pick=task?.options?.find(p=>p.pokemonId===pokemonId&&p.form===form);
    if(!pick||task.request.id!==request)throw Error('Choose a legal Pokémon and form for the current request.');
    charge=false;
    entry={...task.request,pokemonId,form,base:pick.base};
    if(task.request.form)entry.previous=[...(task.request.previous||[]),{base:task.request.base,form:task.request.form}];
    item='Minor Inconvenience · Revealed a Pokémon in Battle Phase.';
  }else{
    const options=targets(game,playerId);
    if(!options.length)throw Error('Threat Assessment is unavailable.');
    if(selection.pass===true){
      charge=false;
      entry={id,playerId,perkId:threat,pass:true};
      item='Passed on Threat Assessment.';
    }else{
      const pick=options.find(p=>p.targetPlayerId===targetPlayerId&&p.slotIndex===slotIndex&&p.form===form);
      if(!pick)throw Error('Choose one visible opposing Pokémon.');
      const slot=team(s,targetPlayerId).lockedSlots[slotIndex];
      Object.assign(entry,identity(slot),{report:require('./private-gameplay-delivery').inspectedSets(slot)});
      item='Threat Assessment · Revealed a set for '+name(targetPlayerId)+' in Battle Phase.';
    }
  }
  const paid=charge?require('./payday-costs').apply(game,{payerId:playerId,sourceEffectId:id,paymentId:'payday:'+id,affectedPlayerIds:[targetPlayerId]},now).game:game;
  const log={id,playerId,player:name(playerId),series:s.series,gym:s.gym,timestamp:now,type:'battle-perk-reveal',category:'perks',action:'perk',item,undoable:false};
  const saved=action==='answer-minor'?history.map(r=>r.id===entry.id?entry:r):[...history,entry];
  const next={...paid,state:{...paid.state,log:[log,...(paid.state.log||[])]},version:game.version+1,updatedAt:now,
    teamRevealLedger:{...game.teamRevealLedger,[gymId]:saved},
    perkCommandReceipts:[...(game.perkCommandReceipts||[]),{userId,requestId:command.requestId,selection,outcome:'chosen',createdAt:now}]};
  if(counter){
    const player={...paid.state.players.find(p=>p.id===playerId)};
    next.state.players=paid.state.players.map(p=>p.id===playerId?player:p);
    next.state.perkSystem={...s.perkSystem,assignments:(s.perkSystem?.assignments||[]).map(a=>a.id===pass.id?{...a}:a)};
    entry.assignmentId=pass.id;
    entry.remaining=perks.spendConsumable(next.state,player,{...pass}).after.usesRemaining;
    const current=structuredClone(phase(s));
    next.state.phaseState={...s.phaseState,[gymId]:current};
    current.battlePhase||={};
    (current.battlePhase.counterTeamPlayers||=[]).push(playerId);
    next.teamConfirmations=structuredClone(game.teamConfirmations);
    if(next.teamConfirmations?.approvals)delete next.teamConfirmations.approvals[playerId];
    require('./team-readiness').reconcile(next);
    if(s.players.every(p=>require('./format-team-commands').readyForPreview(next.state,p.id))){
      if(waiting(game).length)throw Error('Finish Minor Inconvenience before Sabotage.');
      current.flowState=current.battlePhase.substep='sabotage';
    }
  }
  if(action===minor&&game.teamConfirmations?.approvals?.[targetPlayerId]&&!team(s,targetPlayerId)?.locked){
    next.teamConfirmations={...game.teamConfirmations,approvals:{...game.teamConfirmations.approvals}};
    delete next.teamConfirmations.approvals[targetPlayerId];
    require('./team-readiness').reconcile(next);
  }
  return {ok:true,game:next,outcome:'chosen'};
}
module.exports={counterPass,project,execute,committed,lockError,waiting,previewPending,snapshotConflict,canAsk,targets,used};
