'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const perks=require('./perk-runtime');
const fusion=require('./temporary-action-fusion');
const rules=require('./server-team-rules');
const key=s=>s.series+':G'+Number(s.gym);
const phase=s=>s.phaseState?.[key(s)];
const rows=g=>g.teamRevealLedger?.[key(g.state)]||[];
const used=(g,id,perkId)=>rows(g).find(r=>r.playerId===id&&r.perkId===perkId);
const name=p=>p.currentSpecies||p.name;
const revealed=s=>Boolean(phase(s)?.battlePhase?.teamPreviewRevealedAt||phase(s)?.battlePhase?.blindPreviewOpenedAt);
function fusionPass(g,id){
  const s=g.state;
  if(!require('./perk-battle-choices').teamBuilding(s,id)||used(g,id,'instant-fusion'))return null;
  return perks.recoverConsumables(s,id,'instant-fusion','Instant Fusion',1,'C')[0];
}
function participants(g,id){
  const s=g.state,locked=require('./open-preparation-authority').record(g)?.choices?.[id]?.pokemonIds;
  const commitments=require('./perk-team-reveals').committed(g,id);
  const ctx=rules.createValidationContext(s);
  return require('./temporary-action-options').fusionPokemon(s,id).filter(p=>!p.unrecoverable).map((p,index)=>({
    pokemonId:p.id,name:name(p),position:index+1,
    host:(!locked||locked.includes(p.id))&&rules.pokemonAvailableForLock(s,p,ctx.controlTokenEffectOptions())&&!ctx.teambuilderRuleContextForPokemon(p).cannotBattle,
    donor:!locked?.includes(p.id)&&!commitments.some(r=>r.pokemonId===p.id)&&!fusion.donorInTeam(g,p)
  }));
}
function lockError(g,id,team){
  const row=used(g,id,'instant-fusion');
  if(row&&!team.lockedSlots.some(slot=>slot.pokemonRecordId===row.hostId))return 'Include the Instant Fusion Host at Team Lock.';
  return '';
}
function pitBattle(g,id){
  if(!perks.has(g.state,id,'pit-stop')||used(g,id,'pit-stop')||!revealed(g.state))return null;
  const s=g.state,k=key(s),p=phase(s),meta=p.battlePhase;
  // Some rooms draw their schedule after Preview. Do not infer a new window after a match.
  if(!s.battleSchedules?.[k]?.generatedBattles?.length&&p.currentPhase==='battle'&&meta.substep==='teamPreview'&&
    g.serverLockedTeams?.[k]?.includes(id)&&s.battleTeams?.[k]?.[id]?.locked&&
    (!g.formatTeamLedger?.[k]||g.formatTeamLedger[k].stage==='completed')&&
    !meta.blindBattleStarts?.length&&!meta.revisionWindows?.some(w=>w.status==='open')&&
    !s.battleRecords?.some(b=>b.series===s.series&&Number(b.gym)===Number(s.gym))&&
    !require('./provisional-declaration-runtime').blockingActivity(s))return {id:'before-schedule'};
  return require('./pre-battle-party-swap').nextBattle(g,id);
}
function pitOptions(g,id){
  return g.state.battleTeams[key(g.state)][id].lockedSlots.flatMap((slot,slotIndex)=>{
    if(!slot.pokemonRecordId)return [];
    return (slot.adaptiveLoadout?slot.adaptiveSets:[slot.setSnapshot]).map((set,setIndex)=>({
      slotIndex,setIndex,pokemonId:slot.pokemonRecordId,name:slot.selectedBattleSpecies||slot.pokemonName,moves:set.moves
    }));
  });
}
function project(g,controlled){
  const s=g.state;
  if(phase(s)?.currentPhase!=='battle')return {};
  const choices=[];
  for(const id of controlled){
    const pass=fusionPass(g,id);
    if(pass)choices.push({command:'instant-fusion',playerId:id,assignmentId:pass.id,options:participants(g,id)});
    const battle=pitBattle(g,id);
    if(battle)choices.push({command:'pit-stop',playerId:id,battleId:battle.id,options:pitOptions(g,id)});
  }
  const fusions=rows(g).filter(r=>r.perkId==='instant-fusion'&&(r.revealedAt||controlled.includes(r.playerId)))
    .map(({playerId,host,donor,revealedAt})=>({playerId,host,donor,private:!revealedAt}));
  return choices.length||fusions.length?{partyEdits:{gymId:key(s),choices,fusions}}:{};
}
function revise(g,c,now){
  const {playerId:id,slotIndex:index,setIndex,moves}=c,s=g.state,k=key(s);
  const battle=pitBattle(g,id);
  if(!battle||battle.id!==c.battleId)throw Error('Use Pit Stop before your next Rival Battle starts.');
  const option=pitOptions(g,id).find(o=>o.slotIndex===index&&o.setIndex===setIndex&&o.pokemonId===c.pokemonId);
  if(!option||!Array.isArray(moves)||!moves.length||moves.length>4||moves.some(m=>typeof m!=='string'||!m.trim()||m!==m.trim())||
    new Set(moves.map(m=>m.toLowerCase())).size!==moves.length||equal(option.moves.map(m=>m.toLowerCase()),moves.map(m=>m.toLowerCase())))
    throw Error('Choose one submitted set and a different legal moveset.');
  const team=structuredClone(s.battleTeams[k][id]),slot=team.lockedSlots[index];
  const target=slot.adaptiveLoadout?slot.adaptiveSets[setIndex]:slot.setSnapshot;
  // Rebuild every compatible loadout from frozen sets. Never accept other set fields from the client.
  let variants=[[]];
  for(const [i,member] of team.lockedSlots.entries()){
    const sets=i===index?[target]:member.adaptiveLoadout?member.adaptiveSets:[member.setSnapshot];
    const options=sets.flatMap(set=>{
      const base={...set,slotIndex:i,pokemonRecordId:member.pokemonRecordId,selectedBattleSpecies:member.selectedBattleSpecies,
        assignedBadgePoints:member.assignedBadgePoints,...(i===index?{moves}:{})};
      return member.equipmentManager?[base,{...base,...require('./team-loadouts').held(member.equipmentManager)}]:[base];
    });
    variants=variants.flatMap(previous=>options.map(o=>[...previous,o]));
  }
  let updated;
  for(const slots of variants){
    const build={slots,playerId:id,series:s.series,gym:s.gym};
    const check=rules.validateTeam(s,id,build,Date.parse(now));
    if(!check.valid)throw Error(check.issues.filter(i=>i.severity==='error').map(i=>i.message).join(' '));
    const result=rules.buildLockedTeam(s,id,build,now);
    if(!result.ok)throw Error(result.error);
    const snapshot=result.team.lockedSlots[index]?.setSnapshot;
    if(!equal(snapshot?.moves,moves))throw Error('Choose available Moves without changing any other set fields.');
    updated||=snapshot;
  }
  target.moves=updated.moves;
  target.moveProvenance=updated.moveProvenance;
  if(slot.adaptiveLoadout&&setIndex===0){
    slot.setSnapshot.moves=[...updated.moves];
    slot.setSnapshot.moveProvenance=structuredClone(updated.moveProvenance);
  }
  team.revisionNumber=Number(team.revisionNumber||0)+1;
  return {...s,battleTeams:{...s.battleTeams,[k]:{...s.battleTeams[k],[id]:team}}};
}
function fuse(g,c,row,now){
  const id=c.playerId,s=g.state,pass=fusionPass(g,id);
  if(!pass||pass.id!==c.assignmentId)throw Error('Use an available Instant Fusion during Team Submission.');
  const options=participants(g,id);
  if(!options.some(p=>p.host&&p.pokemonId===c.hostId)||!options.some(p=>p.donor&&p.pokemonId===c.donorId))
    throw Error('Choose an eligible Host and an uncommitted Donor.');
  const player=structuredClone(s.players.find(p=>p.id===id));
  const state={...s,players:s.players.map(p=>p.id===id?player:p),pokemonLog:[],
    pokemonRecords:s.pokemonRecords.map(p=>[c.hostId,c.donorId].includes(p.id)?structuredClone(p):p),
    perkSystem:{...s.perkSystem,assignments:(s.perkSystem?.assignments||[]).map(a=>a.id===pass.id?{...a}:a)}};
  const command={pokemonId:c.donorId,targetPokemonId:c.hostId};
  const {host,donor}=fusion.participants({state},player,command);
  Object.assign(row,{hostId:host.id,donorId:donor.id,host:name(host),donor:name(donor),assignmentId:pass.id,
    roster:{pokemon:player.pokemon,pokemonIds:player.pokemonIds},hadBuffs:Array.isArray(host.effectBuffs),
    prior:Object.fromEntries(releaseFields.map(field=>[field,donor[field]]))});
  fusion.applyPaid({state},player,command,row.id,now,{sourceType:'instant-fusion'});
  // The public log cannot name either participant until Preview.
  for(const p of [host,donor]){
    const prior=s.pokemonRecords.find(record=>record.id===p.id);
    if(prior.log)p.log=prior.log;
    else delete p.log;
  }
  if(s.pokemonLog)state.pokemonLog=s.pokemonLog;
  else delete state.pokemonLog;
  host.effectBuffs.find(b=>b.sourceEffectId===row.id).sourceName='Instant Fusion';
  host.fusionHistory.instantGym=key(s);
  perks.spendConsumable(state,player,{...pass});
  return state;
}
const releaseFields=['status','rosterType','rosterStatus','unrecoverable','releaseReason','releasedSeries','releasedGym','releasedAt'];
function reveal(g,now){
  for(const row of rows(g)){
    if(row.perkId!=='instant-fusion'||row.revealedAt)continue;
    row.revealedAt=now;
    const s=g.state;
    (s.log||=[]).unshift({id:'instant-fusion:'+row.id,playerId:row.playerId,player:s.players.find(p=>p.id===row.playerId)?.name,
      series:s.series,gym:s.gym,timestamp:now,type:'battle-perk',category:'perks',action:'perk',undoable:false,
      item:'Instant Fusion · '+row.host+' fused with '+row.donor+'.'});
  }
}
function privateRows(g,owned){
  return !g.state?[]:rows(g).filter(r=>r.perkId==='instant-fusion'&&!r.revealedAt&&!owned.has(r.playerId));
}
function mask(value,hidden){
  const row=hidden.find(r=>r.id===value.fusionHistory?.visitId||r.playerId===value.id&&('pokemonIds' in value||'pokemon' in value));
  if(!row)return value;
  if(row.playerId===value.id)return {...value,...row.roster};
  const copy={...value};
  delete copy.fusionHistory;
  if(value.id===row.hostId){
    copy.effectBuffs=(value.effectBuffs||[]).filter(b=>b.sourceEffectId!==row.id);
    if(!row.hadBuffs&&!copy.effectBuffs.length)delete copy.effectBuffs;
  }
  if(value.id===row.donorId)for(const field of releaseFields)copy[field]=row.prior[field];
  return copy;
}
function restore(g,state,owned){
  for(const row of privateRows(g,owned)){
    for(const id of [row.hostId,row.donorId]){
      const index=state.pokemonRecords?.findIndex(p=>p.id===id);
      if(index>=0)state.pokemonRecords[index]=structuredClone(g.state.pokemonRecords.find(p=>p.id===id));
    }
    const player=state.players?.find(p=>p.id===row.playerId);
    if(player)require('./team-rule-context').syncOwnershipLists(state,row.playerId);
  }
}
function execute(g,userId,command,c,now){
  const s=g.state,k=key(s),playerId=c.playerId,instant=c.command==='instant-fusion';
  if(c.gymId!==k||require('./provisional-declaration-runtime').blockingActivity(s))throw Error('Refresh Battle Phase and finish pending choices.');
  const row={id:randomUUID(),perkId:c.command,playerId};
  const state=instant?fuse(g,c,row,now):revise(g,c,now);
  const item=instant?'Instant Fusion · Prepared a Fusion for Team Preview.':'Pit Stop · Changed one submitted moveset.';
  state.log=[{id:row.id,playerId,player:s.players.find(p=>p.id===playerId).name,series:s.series,gym:s.gym,timestamp:now,
    type:'battle-perk',category:'perks',action:'perk',item,undoable:false},...(s.log||[])];
  const next={...g,state,version:g.version+1,updatedAt:now,teamRevealLedger:{...g.teamRevealLedger,[k]:[...rows(g),row]},
    perkCommandReceipts:[...(g.perkCommandReceipts||[]),{userId,requestId:command.requestId,selection:c,outcome:'chosen',createdAt:now}]};
  if(instant&&g.teamConfirmations){
    next.teamConfirmations=structuredClone(g.teamConfirmations);
    if(next.teamConfirmations.approvals)delete next.teamConfirmations.approvals[playerId];
    require('./team-readiness').reconcile(next);
  }
  return {ok:true,game:next,outcome:'chosen'};
}
module.exports={execute,reveal,project,fusionPass,participants,used,lockError,pitBattle,pitOptions,privateRows,mask,restore};
