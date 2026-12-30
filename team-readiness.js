'use strict';
const {randomUUID,createHash}=require('node:crypto');
const rules=require('./server-team-rules');
const roster=require('./team-rule-context');
const authority=require('./room-authority');
const format=require('./format-team-commands');
const commands=['ready-team','unready-team','build-missing','build-rivals','ready-all','prepare-sabotage'];
const key=s=>s.series+':G'+Number(s.gym);
const preparing=s=>s.phaseState?.[key(s)]?.currentPhase==='battle' &&
  ['teamPreparation','teamSubmissionLock','teamLock'].includes(s.phaseState[key(s)].battlePhase?.substep||'teamPreparation');
const fail=(error,status=409)=>({ok:false,status,error});
function draft(s,id){
  const t=s.teambuilder;
  return t?.buildsByPlayerId?.[id]?.find(b=>b.id===t.activeBuildByPlayerId?.[id]&&
    b.playerId===id&&b.series===s.series&&Number(b.gym)===Number(s.gym));
}
// Never publish draft fingerprints. A changed loadout or changed resources needs a new confirmation.
function stamp(s,id){
  const p=s.players.find(p=>p.id===id),b=draft(s,id);
  const choices=require('./perk-battle-choices');
  const selections=Object.keys(choices.names).map(perkId=>choices.choice(s,id,perkId)).filter(Boolean);
  const offering=require('./team-form-rules').badgeOffering(s,id);
  if(offering)selections.push(offering);
  const alternates=require('./team-loadouts').sources.flatMap(key=>{
    const link=b?.[key];
    if(!link)return [];
    const other=s.teambuilder.buildsByPlayerId[id].find(d=>d.id===link.alternateBuildId);
    return [link,other?.slots?.find(slot=>slot.pokemonRecordId===link.pokemonRecordId)];
  });
  return createHash('sha256').update(JSON.stringify([b?.id,b?.equipmentManager,...alternates,b?.slots?.map(slot=>slot?.pokemonRecordId?slot:null).slice(0,(b?.slots?.findLastIndex(slot=>slot?.pokemonRecordId)??-1)+1),p?.badgePoints,p?.inventory,p?.perks,p?.trainerClass,
    roster.activeRoster(s,id).map(m=>[m.id,m.name,m.currentSpecies,m.status,m.effectBuffs,m.ruleStatus,m.heldItemInventoryId]),
    s.modifierInstances?.filter(m=>m.gymKey===key(s)),s.lingeringStatuses?.filter(r=>r.targetPlayerId===id),...selections] )).digest('hex');
}
function reconcile(game){
  const s=game.state,book=game.teamConfirmations;
  if(!s)return;
  if(!book||book.gymId!==key(s)||!preparing(s)){
    delete game.teamConfirmations;
    delete s.teamReadiness;
    return;
  }
  for(const id of Object.keys(book.approvals)){
    if(book.approvals[id]!==stamp(s,id))delete book.approvals[id];
  }
  s.teamReadiness={gymId:book.gymId,playerIds:Object.keys(book.approvals)};
}
function complete(s,p,b,now,game){
  const picked=b?.slots?.filter(slot=>slot?.pokemonRecordId)||[];
  if(!picked.length)return 'Build a team first.';
  const poolError=format.latePoolSizeError(s,p.id,picked.length);
  if(poolError)return poolError;
  if(picked.length>roster.teamSize(s,p.id))return 'Too many Pokémon for this format.';
  if(picked.some(slot=>typeof slot.ability!=='string'||!slot.ability.trim()||!Array.isArray(slot.moves)||!slot.moves.some(m=>typeof m==='string'&&m.trim())))
    return 'Choose an Ability and at least one move for each Pokémon.';
  const result=rules.buildLockedTeam(s,p.id,rules.applySlotPerkCosts(s,p.id,b,Date.parse(now)),now);
  if(!result.ok)return result.error;
  if(game){
    const revealError=require('./perk-team-reveals').lockError(game,p.id,result.team);
    if(revealError)return revealError;
  }
  const loadouts=require('./ranger-adaptive-commands').attachSets(s,p.id,b,result.team,now);
  if(!loadouts.ok)return loadouts.error;
  if(roster.partyFormats(s,p.id).includes('late-registration')&&!format.latePoolLegal(s,p.id,result.team,now))
    return 'Your preview pool must contain a legal final six.';
  return '';
}
function generate(s,p,now){
  const time=Date.parse(now),ctx=rules.createValidationContext(s,time),norm=rules.draftNormalizer(ctx);
  const size=roster.teamSize(s,p.id);
  const forced=roster.activeRoster(s,p.id).filter(m=>rules.pokemonAvailableForLock(s,m,ctx.controlTokenEffectOptions()));
  const options=[];
  const reveal=require('./perk-showboat').current(s,p.id);
  for(const m of forced){
    if(reveal?.pokemonIds[0]===m.id){
      const active=draft(s,p.id);
      const saved=active?.id!==reveal.alternateBuildId && active?.slots.find(slot=>slot.pokemonRecordId===m.id);
      const disclosed=saved||{...reveal.configured,pokemonRecordId:m.id,selectedBattleSpecies:reveal.species};
      options.push(norm.normalizeTeamBuildSlot(disclosed,p.id));
      continue;
    }
    const slot=norm.normalizeTeamBuildSlot({pokemonRecordId:m.id,slotIndex:0},p.id);
    const params={pokemonRecord:m,slot,slotIndex:0};
    const abilities=ctx.teambuilderAbilityOptionsForPokemon(m,p,params);
    const moves=ctx.legalMoveOptionsForPokemon(m,p,params).filter(x=>x.assignable!==false)
      .sort((a,b)=>Number(a.category==='Status')-Number(b.category==='Status'));
    if(!moves.length||!abilities.length)continue;
    slot.moves=[...new Set(moves.map(x=>x.name))].slice(0,4);
    slot.ability=abilities[0];slot.nature='Hardy';
    slot.assignedBadgePoints=ctx.teambuilderRequiredBadgePointsForSlot(slot);
    options.push(slot);
  }
  options.sort((a,b)=>a.assignedBadgePoints-b.assignedBadgePoints);
  const build={id:randomUUID(),playerId:p.id,series:s.series,gym:Number(s.gym),name:'Playtest team',createdAt:now,updatedAt:now,slots:[]};
  if(reveal?.equipment)build.equipmentManager={pokemonRecordId:reveal.pokemonIds[0],...reveal.equipment};
  if(reveal?.source)build[reveal.source]={pokemonRecordId:reveal.pokemonIds[0],alternateBuildId:reveal.alternateBuildId};
  // Try a full party first so party-wide clauses are checked on a complete candidate.
  let attempts=0;
  function search(start,count){
    if(!count){
      attempts++;
      if(!build.flexSlot && !build.equipmentManager)return !complete(s,p,build,now);
      const position=build.flexSlot?4:3;
      const ordered=build.slots.slice(),target=ordered.findIndex(slot=>slot.pokemonRecordId===reveal.pokemonIds[0]);
      if(target<0 || size<=position)return false;
      const [member]=ordered.splice(target,1);
      while(ordered.length<position)ordered.push({});
      ordered.splice(position,0,member);
      const candidate={...build,slots:ordered.map((slot,slotIndex)=>({...slot,slotIndex}))};
      if(complete(s,p,candidate,now))return false;
      build.slots=candidate.slots;
      return true;
    }
    for(let i=start;i<=options.length-count&&attempts<64;i++){
      const slot={...options[i],slotIndex:build.slots.length};
      slot.assignedBadgePoints=ctx.teambuilderRequiredBadgePointsForSlot(slot);
      build.slots.push(slot);
      if(search(i+1,count-1))return true;
      build.slots.pop();
    }
    return false;
  }
  for(let count=Math.min(size,options.length);count>0;count--){
    attempts=0;
    if(search(0,count)){
      const t=s.teambuilder||={};
      const list=(t.buildsByPlayerId||={})[p.id]||=[];
      list.push(build);
      (t.activeBuildByPlayerId||={})[p.id]=build.id;
      (t.selectedSlotByPlayerId||={})[p.id]=0;
      return true;
    }
  }
  return false;
}
// A personal confirmation can cross only an uninterrupted run of other
// seats' Ready toggles. Never cross a draft edit, mass command or Team Lock.
function onlyOtherReadyChanges(game,user,c){
  if(!Number.isSafeInteger(c.expectedVersion)||c.expectedVersion<0)return false;
  const count=game.version-c.expectedVersion;
  const receipts=game.playerTeamReceipts||[];
  if(count<1||count>receipts.length)return false;
  return receipts.slice(-count).every((receipt,i)=>{
    const change=receipt.readyChange;
    return change?.version===c.expectedVersion+i+1 && change.gymId===c.gymId &&
      change.playerId && change.playerId!==c.playerId && receipt.userId && receipt.userId!==user;
  });
}
function execute(game,user,c,now,submit){
  const host=authority.ownerId(game)===user,personal=['ready-team','unready-team'].includes(c.command);
  const owned=authority.controlledTrainerIds(game,user);
  if(!user||!(personal?owned.includes(c.playerId):host))return fail('You cannot confirm this team.',403);
  if(typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail('Invalid request ID.',400);
  const fingerprint=JSON.stringify([c.command,c.gymId,c.playerId,c.buildId]);
  const receipt=game.playerTeamReceipts?.find(r=>r.userId===user&&r.requestId===c.requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request already used.');
  if(key(game.state)!==c.gymId||!preparing(game.state)||
    (game.version!==c.expectedVersion&&!(personal&&onlyOtherReadyChanges(game,user,c))))return fail('Refresh the current Team Building window.');
  if(game.state.interactionEvents?.some(e=>require('./interaction-situation-lifecycle').isBlocking(e)))return fail('Resolve the Live Referee event first.');
  let next=structuredClone(game);
  const s=next.state,gymId=key(s);
  reconcile(next);
  const book=next.teamConfirmations||={gymId,approvals:{}};
  const pending=s.players.filter(p=>!format.readyForPreview(s,p.id));
  const targets=pending.filter(p=>personal?p.id===c.playerId:c.command!=='build-rivals'||authority.trainerOwnerId(game,p.id)!==user);
  const buildOnly=['build-rivals','build-missing'].includes(c.command);
  const blocked=[];
  if(personal&&!targets.length)return fail('This team is already locked or uses a delayed selection.');
  for(const p of targets){
    if(c.command==='unready-team'){delete book.approvals[p.id];continue;}
    let b=draft(s,p.id);
    if(personal&&c.buildId!==b?.id)return fail('Refresh your active draft before confirming.');
    const submissionState=require('./class-smuggled-copy').submissionState(next,p.id);
    let reason=complete(submissionState,p,b,now,next);

    if(reason&&(buildOnly||c.command==='prepare-sabotage')){
      if(generate(s,p,now)){
        b=draft(s,p.id);
        reason=next.teamRevealLedger?complete(submissionState,p,b,now,next):'';
        delete book.approvals[p.id];
      }
      else reason='No legal test team found. Check roster availability, Badge costs and format requirements.';
    }
    if(!reason && !buildOnly)reason=require('./open-preparation-authority').teamLockError(next,p.id,b)||'';
    if(reason){
      if(personal)return fail(reason);
      blocked.push(p.name);continue;
    }
    if(!buildOnly)book.approvals[p.id]=stamp(s,p.id);
  }
  if(blocked.length&&c.command==='prepare-sabotage')return fail('Cannot prepare '+blocked.join(', ')+'. Check roster availability, Badge costs and format requirements.');
  if(!buildOnly&&c.command!=='unready-team'&&pending.every(p=>book.approvals[p.id])){
    for(const p of pending){
      const result=submit(next,user,{command:'submit-team',gymId,playerId:p.id,buildId:draft(next.state,p.id).id,
        requestId:randomUUID(),expectedVersion:next.version},now);
      if(!result.ok)return fail(p.name+': '+(owned.includes(p.id)?result.error:'Team Lock needs attention. Review this Trainer’s draft and pending choices.'));
      next=result.game;
    }
    if(!pending.length)return fail('Continue through the delayed team procedure.');
  }
  reconcile(next);
  const saved={requestId:c.requestId,userId:user,fingerprint};
  if(personal&&preparing(next.state))saved.readyChange={version:game.version+1,gymId,playerId:c.playerId};
  (next.playerTeamReceipts||=[]).push(saved);
  (next.roomHistory||=[]).push({id:randomUUID(),type:c.command,actorUserId:user,gymId,createdAt:now,playerIds:targets.map(p=>p.id)});
  next.version=game.version+1;next.updatedAt=now;
  return {ok:true,game:next,blocked};
}
function snapshotConflict(game,incoming){
  const s=game.state;
  if(!s || !authority.linked(game) || !preparing(s))return '';
  const pending=s.players.filter(p=>!format.readyForPreview(s,p.id));
  if(!pending.length)return '';
  const gymId=key(s);
  if(key(incoming)!==gymId || !preparing(incoming) ||
      pending.some(p=>incoming.battleTeams?.[gymId]?.[p.id]?.locked) ||
      (s.phaseState[gymId].battlePhase?.substep!=='teamSubmissionLock' &&
       incoming.phaseState[gymId].battlePhase?.substep==='teamSubmissionLock'))
    return 'Confirm all required teams in Team Building before starting Sabotage.';
  return '';
}
module.exports={execute,commands,reconcile,preparing,snapshotConflict};
