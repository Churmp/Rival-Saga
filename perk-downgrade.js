'use strict';
const pool=require('./perk-downgrade-pool');
const effects=require('./token-control-effects');
const perks=require('./perk-runtime');
const lucky=require('./perk-lucky-break');
const forms=require('./team-form-rules');
const key=s=>s.series+':G'+s.gym;
const pendingBuild=(s,id)=>s.teambuilder?.buildsByPlayerId?.[id]?.find(b=>b.id===s.teambuilder.activeBuildByPlayerId?.[id]);
function available(s,id){
  return perks.has(s,id,'downgrade')&&!s.interactionEvents?.some(e=>e.actorPlayerId===id&&e.series===s.series&&
    Number(e.gym)===Number(s.gym)&&e.sourceType==='emergency-exit'&&e.payload.downgrade);
}
function locked(s,id,from){
  const team=s.battleTeams?.[key(s)]?.[id];
  return s.phaseState?.[key(s)]?.currentPhase==='battle'&&team?.locked&&team.selected?.includes(from)?team:null;
}
function trapsOn(s,id,from){
  return (s.lingeringStatuses||[]).filter(r=>r.type==='arena-trap'&&r.status==='active'&&
    r.targetPlayerId===id&&r.targetPokemonId===from&&!r.payload?.allIn);
}
function endTraps(game,id,from,now){
  const s=game.state,traps=trapsOn(s,id,from);
  if(!traps.length)return;
  const options={series:s.series,gym:Number(s.gym),seriesOrder:s.seriesOrder||[],now,
    endingPhase:require('./provisional-declaration-runtime').phaseFor(s),endingReason:'Downgrade',
    statusIds:traps.map(r=>r.id),teamSizeForPlayer:p=>require('./team-rule-context').teamSize(s,p)};
  effects.expireArenaTrapsAtBattleEnd(s,options);
  if(traps.some(r=>r.status!=='expired'))throw Error('Review Arena Trap before exchanging this Pokémon.');
  const party=s.battleTeams?.[key(s)]?.[id],build=pendingBuild(s,id);
  if(!party?.locked){
    const i=build?.slots.findIndex(slot=>slot.pokemonRecordId===from)??-1;
    if(i>=0){
      if(i===build.slots.length-1&&traps.some(t=>t.payload.forcedTeamMutation?.insertedIntoBuild))build.slots.pop();
      else build.slots[i]={slotIndex:i,pokemonRecordId:''};
    }
    const j=party?.selected?.indexOf(from)??-1;
    if(j>=0)for(const field of ['selected','selectedBattleSpecies','badgeBoosts']){
      if(!party[field])continue;
      if(j===party[field].length-1)party[field].pop();
      else party[field][j]=field==='badgeBoosts'?0:'';
    }
  }
  effects.refreshForcedTeamRepairState(s,id,{...options,statusIds:undefined});
}
function candidates(s,id,from,now){
  const donor=s.pokemonRecords.find(r=>r.id===from);
  if(!donor||donor.trainerId!==id||donor.temporary||donor.rental)return [];
  const options={state:s,series:s.series,gym:Number(s.gym),seriesOrder:s.seriesOrder||[]};
  const traps=trapsOn(s,id,from);
  if(traps.length){
    s={...s,lingeringStatuses:s.lingeringStatuses.filter(r=>!traps.includes(r))};
    options.state=s;
  }
  if(effects.forcedTeamRequirements(s,id,options).rosterInstanceIds.includes(from))return [];
  const team=locked(s,id,from),owner=s.players.find(p=>p.id===id);
  const build=pendingBuild(s,id);
  if(team&&(!team.lockedSlots?.some(r=>r.pokemonRecordId===from)||!build?.slots.some(r=>r.pokemonRecordId===from)))return [];
  const get=pool.create(s,id);
  if(!team)return get(from,()=>true);
  // Simulate a fresh member without mutating the submitted roster or exposing the pool.
  const trial={...s,pokemonRecords:s.pokemonRecords.filter(p=>p.id!==from)};
  const arena=require('./arena-trap-authority');
  const remaining=perks.effectiveBadgePoints(s,owner)-build.slots.reduce((sum,slot)=>
    sum+(slot.pokemonRecordId===from?0:Number(slot.assignedBadgePoints||0)),0);
  const checks=arena.providers(trial,now);
  const rows=get(from,p=>{
    const mon={id:'downgrade-preview-'+p.id,trainerId:id,name:p.name,currentSpecies:p.name,status:'Active',rosterType:'Active'};
    trial.pokemonRecords.push(mon);
    const fit=arena.forcedSlotEligibility(trial,mon,owner,now,checks);
    trial.pokemonRecords.pop();
    return fit.ok&&fit.requiredBadgePoints<=remaining;
  });
  return rows;
}
function options(s,id,hits,now){
  if(!hits?.length||!available(s,id))return [];
  return hits.flatMap(pokemonId=>{
    const rows=candidates(s,id,pokemonId,now);
    return rows.length?[{pokemonId,tier:rows[0].tier}]:[];
  });
}
function revise(s,id,from,mon,event,now){
  const k=key(s),phase=s.phaseState?.[k],team=locked(s,id,from);
  if(phase?.currentPhase!=='battle')return;
  const build=pendingBuild(s,id);
  if(!build)return;
  const i=build.slots.findIndex(slot=>slot.pokemonRecordId===from);
  if(i<0)return;
  const species=forms.committedSpecies(mon);
  const points=require('./arena-trap-authority').providers(s,now).required(mon);
  const slot=build.slots[i]={slotIndex:i,pokemonRecordId:mon.id,selectedBattleSpecies:species,
    selectedBattleForm:species,assignedBadgePoints:points,moves:[],ability:'',item:''};
  const party=s.battleTeams?.[k]?.[id],j=party?.selected?.indexOf(from)??-1;
  if(j>=0){
    party.selected[j]=mon.id;
    if(party.selectedBattleSpecies)party.selectedBattleSpecies[j]=species;
    if(party.badgeBoosts)party.badgeBoosts[j]=points;
  }
  if(!team)return;
  const meta=phase.battlePhase;
  meta.revisionWindows=(meta.revisionWindows||[]).filter(w=>w.status!=='open'||w.affectedPokemonRecordId!==from);
  const member=team.lockedSlots.findIndex(r=>r.pokemonRecordId===from);
  team.lockedSlots[member]={...slot,setSnapshot:structuredClone(slot)};
  require('./referee-set-repair-window').openSlotWindows({state:s,phase,team,playerId:id,build,slots:[slot],
    activity:event,now,prefix:'downgrade',name:'Downgrade',reason:'New team member',instruction:'Build a legal set for '+species+'.'});
  const w=meta.revisionWindows.at(-1);
  w.phase=meta.substep;w.requiredChange={downgradeId:event.id};
  for(const other of meta.revisionWindows){
    if(other===w||other.status!=='open'||other.affectedPlayerId!==id)continue;
    if(other.scopeBaseline?.teamPokemonRecordIds){
      other.scopeBaseline.teamPokemonRecordIds[i]=mon.id;
      other.scopeBaseline.badgeAssignments[i]=points;
      other.scopeBaseline.unrelatedSlots[i]=structuredClone(w.scopeBaseline.unrelatedSlots[i]);
      other.operationId=w.operationId;
    }
  }
}
// Retain random landings privately across correction. Never reveal a result before commitment.
const saved=(g,e,from)=>g.emergencyExitReceipts?.findLast(r=>r.draw?.root===e.payload.rootId&&
  r.draw.from===from&&r.draw.owner===e.actorPlayerId)?.draw;
function comparison(g,e){
  const d=e.payload.downgrade;
  if(!d||e.status!=='open')return null;
  const draw=saved(g,e,d.from);
  return {name:draw.first.name,other:d.comparing?draw.second.name:null};
}
function act(game,next,event,c,now,receipt){
  const s=next.state,id=c.playerId,p=event.payload,prior=p.downgrade;
  const from=prior?.from||c.pokemonId;
  if(!p.hits?.includes(from)||!perks.has(s,id,'downgrade'))throw Error('Choose an affected Pokémon.');
  const rows=candidates(s,id,from,now);
  const old=saved(game,event,from);
  const first=pool.draw(rows,old?.first.id);
  const draw=receipt.draw={root:p.rootId,from,owner:id,first,...(old?.second?{second:old.second}:{})};
  let selected=first;
  if(!prior){
    if(c.choice!=='downgrade'||!available(s,id))throw Error('Downgrade is unavailable.');
    p.downgrade={from};
    if(lucky.availableForPlayer(s,id))return {text:'Committed to Downgrade. Choose whether to use Lucky Break.'};
  }else if(c.choice==='compare'&&!prior.comparing){
    Object.assign(s,lucky.spendWheel(s,{playerId:id,id:event.id}));
    draw.second=pool.draw(rows,old?.second?.id);
    prior.comparing=true;
    return {text:'Used Lucky Break to compare Downgrade results.'};
  }else if(c.choice==='second'&&prior.comparing)selected=pool.draw(rows,old.second.id);
  else if(c.choice!=='first')throw Error('Keep one saved Downgrade result.');
  endTraps(next,id,from,now);
  const donor=s.pokemonRecords.find(r=>r.id===from),owner=s.players.find(p=>p.id===id);
  const mon=require('./class-acquisition-pokemon').award(s,owner,{name:selected.name,acquisitionId:'downgrade:'+event.id,
    sourceEventId:event.id,ability:'downgrade',label:'Downgrade',now});
  mon.acquisitionMetadata={acquisitionId:'downgrade:'+event.id,sourceType:'perk',perkId:'downgrade',sourceEventId:event.id};
  mon.log[0].notes='Obtained '+selected.name+' through Downgrade.';
  Object.assign(donor,{status:'Removed',rosterType:'Removed',removedAt:now,removedByEffectId:event.id,removalReason:'Downgrade'});
  s.pokemonRecords.push(mon);
  require('./team-rule-context').syncOwnershipLists(s,id);
  require('./insurance-fraud').applyRosterEntry(s,mon,now);
  revise(s,id,from,mon,event,now);
  p.downgrade.to=mon.id;
  event.title='Downgrade';
  return {text:owner.name+' permanently exchanged '+forms.committedSpecies(donor)+' for '+selected.name+' with Downgrade.',outcome:'resolved'};
}
module.exports={available,candidates,options,comparison,act};
