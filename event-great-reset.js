'use strict';
const effects=require('./token-control-effects');
const {clearSmogRemovableDevelopment}=effects;
const equal=require('node:util').isDeepStrictEqual;
const types={level:'levelBonus',certification:'badgeReduction'};
const active=buff=>buff.active!==false&&!['removed','expired','replaced','consumed'].includes(buff.status);
const beneficial=buff=>!['levelBonus','badgeReduction'].includes(buff.type)||Number(buff.amount??buff.value)>0;
const counter=require('./class-presence-counter');

function supports(row){
  return row?.eventId==='great-reset'&&['scheduled','choosing'].includes(row.status)&&(row.resetCategory===undefined||row.resetCategory==='pokemon-buff'||Object.hasOwn(types,row.resetCategory));
}

function settle(game,row,now,random){
  const preview={...game};
  applyReset(preview,row,now,random);
  const planned=preview.gymEventEngine.procedures.find(p=>p.id===row.id);
  const ids=planned.changes.filter(c=>c.grantIds.length||c.removed.some(beneficial)||c.removedLabels.some(label=>/^\+\d+\s+Levels?$/i.test(label))).map(c=>c.pokemonId);
  const original=game.state,state={...original,lingeringStatuses:structuredClone(original.lingeringStatuses||[])};
  const before=counter.snapshots(state);
  const threats=ids.map(id=>({pokemonId:id,trainerId:state.pokemonRecords.find(p=>p.id===id).trainerId}));
  const defense=require('./universal-defense').resolve(state,{
    effect:{effectType:'clear-smog',sourceEffectId:row.id},threats,offerRosterPresence:true,
    choices:{guardian:row.guardianChoices,presence:row.presenceChoices},
    options:{series:state.series,gym:state.gym,phase:'start',now}
  });
  const source={...row,resetCategory:planned.resetCategory,presence:null,guardian:null};
  if(defense.pending){
    source.status='choosing';source[defense.kind]=defense.pending;
    game.gymEventEngine={...preview.gymEventEngine,procedures:preview.gymEventEngine.procedures.map(p=>p.id===row.id?source:p)};
    return 'Great Reset awaits the affected Trainer’s protection choice.';
  }
  const used=state.lingeringStatuses.filter(p=>!equal(original.lingeringStatuses?.find(q=>q.id===p.id),p));
  if(!defense.excludedRosterInstanceIds.length){
    game.state=preview.state;
    game.gymEventEngine={...preview.gymEventEngine,procedures:preview.gymEventEngine.procedures.map(p=>p.id===row.id?{...p,presence:null,guardian:null}:p)};
    return 'Great Reset resolved. Development changed on '+planned.changes.length+' Pokémon. Curse records changed: '+planned.curses.length+'.';
  }
  game.gymEventEngine={...preview.gymEventEngine,procedures:preview.gymEventEngine.procedures.map(p=>p.id===row.id?source:p)};
  game.state=state;
  const summary=applyReset(game,source,now,random,defense.excludedRosterInstanceIds);
  const usage=used.map(after=>({path:['lingeringStatuses',after.id],before:original.lingeringStatuses.find(s=>s.id===after.id),after}));
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(p=>p.id===row.id?{...p,inverse:[...p.inverse,...usage],presencePatches:counter.patches(state,before)}:p)};
  return summary;
}
function act(game,row,body,now,random){
  const guardian=body.command==='reset-guardian',pending=guardian?row.guardian:row.presence,ids=body.protectedIds;
  if(!supports(row)||!pending||pending.playerId!==body.playerId||!Array.isArray(ids)||ids.length>pending.count||new Set(ids).size!==ids.length||ids.some(id=>!pending.pokemonIds.includes(id))||!guardian&&!counter.pendingSource(game.state,pending))throw Error('Choose only your threatened Pokémon, up to your available protection.');
  const updated=guardian?{...row,guardianChoices:{...row.guardianChoices,[body.playerId]:ids}}:{...row,presenceChoices:{...row.presenceChoices,[body.playerId]:{target:structuredClone(pending),protect:ids.length>0,pokemonIds:ids}}};
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(p=>p===row?updated:p)};
  return settle(game,updated,now,random);
}
function applyReset(game,row,now,random,protectedIds=[]){
  let ledger=game.gymEventEngine,category=row.resetCategory;
  if(category===undefined){
    const source=ledger.evaluations?.find(e=>e.id===row.evaluationId&&e.status==='complete'&&e.series===row.series&&e.gym===row.gym&&e.checks.some(c=>c.eventId===row.eventId&&c.fired));
    if(!source)throw Error('Great Reset requires its saved trigger before restoring the category.');
    const record={...source,draws:[...source.draws]};
    category=require('./event-pressure-engine').resetCategory(record,random);
    ledger={...ledger,evaluations:ledger.evaluations.map(e=>e===source?record:e)};
  }
  const state={...game.state},owners=new Set(state.players.map(player=>player.id)),changes=[],curses=[];
  const buffReset=category==='pokemon-buff';
  if(buffReset){
    for(const key of ['players','teambuilder','perkSystem','classStateByPlayerId'])if(state[key])state[key]=structuredClone(state[key]);
  }
  const records=(state.pokemonRecords||[]).map(pokemon=>{
    if(!owners.has(pokemon.trainerId)||['Removed','Released'].includes(pokemon.status)||['Removed','Released'].includes(pokemon.rosterType))return pokemon;
    const before=pokemon.effectBuffs||[],removed=[];
    const effectBuffs=before.map(buff=>{
      if(!active(buff)||(buffReset?Object.values(types).includes(buff.type):buff.type!==types[category]))return buff;
      // Common Candy lowers the baseline and is immune to Clear Smog. Level Reset restores that level too.
      const development=category==='level'?{...buff,clearable:true}:buff;
      if(!clearSmogRemovableDevelopment(development,state))return buff;
      if(protectedIds.includes(pokemon.id)&&beneficial(buff))return buff;
      removed.push(buff);
      return {...buff,status:'removed',removedAt:now,removedByEffectId:row.id};
    });
    const retained=new Set(effectBuffs.filter(active).map(b=>b.label));
    const labels=new Set(removed.map(b=>b.label).filter(Boolean));
    const removedLabels=(pokemon.buffs||[]).filter(label=>!retained.has(label)&&(labels.has(label)||
      category==='level'&&!(protectedIds.includes(pokemon.id)&&/^\+/.test(label))&&/^[+-]\d+\s+Levels?$/i.test(label)));
    const grantIds=buffReset&&!protectedIds.includes(pokemon.id)?effects.clearExactMoveAccessGrants(state,pokemon,{sourceEffectId:row.id},{now,removalReason:'Great Reset'}):[];
    if(!removed.length&&!removedLabels.length&&!grantIds.length)return pokemon;
    changes.push({pokemonId:pokemon.id,removed,removedLabels,grantIds});
    return {...pokemon,effectBuffs,...(removedLabels.length?{buffs:pokemon.buffs.filter(label=>!removedLabels.includes(label))}:{})};
  });
  state.pokemonRecords=records;
  if(buffReset){
    state.lingeringStatuses=(state.lingeringStatuses||[]).map(status=>{
      if(!status.isCurse||status.type==='curse-purge'||!effects.statusIsActive(status,state))return status;
      const retained=effects.curseRemovalRetainedIds(state,status);
      const next=retained.length?{...status,contractRetainedRosterInstanceIds:retained,
        excludedRosterInstanceIds:[...new Set([...(status.excludedRosterInstanceIds||[]),...(status.payload?.restorationSnapshots||[]).map(s=>s.rosterInstanceId).filter(id=>!retained.includes(id))])]}:
        {...status,status:'removed',removedAt:now,removedByEffectId:row.id};
      if(!equal(status,next))curses.push({id:status.id,before:status});
      return next;
    });
    if(curses.some(c=>c.before.type==='curse-devolve')){
      state.pokemonRecords=state.pokemonRecords.map(p=>p.temporarySpeciesOverlay?{...p}:p);
      effects.restoreExpiredDevolveOverlays(state);
    }
  }
  const {at,paths}=require('./victory-road-smog');
  const before=game.state;
  const fields=state.pokemonRecords.flatMap((p,i)=>['effectBuffs','buffs','temporarySpeciesOverlay']
    .filter(k=>!equal(before.pokemonRecords?.[i]?.[k],p[k])).map(k=>['pokemonRecords',p.id,k]));
  const grants=paths(before,changes.filter(c=>c.grantIds.length).map(c=>c.pokemonId)).filter(path=>path[0]!=='pokemonRecords');
  const inverse=[...fields,...grants,...curses.map(c=>['lingeringStatuses',c.id])].filter(path=>!equal(at(before,path),at(state,path)))
    .map(path=>({path,before:at(before,path),after:at(state,path)}));
  game.state=state;
  game.gymEventEngine={...ledger,procedures:ledger.procedures.map(p=>p===row?{...p,resetCategory:category,status:'completed',completedAt:now,changes,curses,inverse}:p)};
  if(buffReset)return `Great Reset · Pokémon Buff Reset resolved. Development changed on ${changes.length} Pokémon. Curse records changed: ${curses.length}.`;
  return `Great Reset · ${category==='level'?'Level Reset':'Certification Reset'} affected ${changes.length} Pokémon.`;
}
function snapshotConflict(game,incoming){
  for(const procedure of game.gymEventEngine?.procedures||[]){
    if(procedure.eventId!=='great-reset'||procedure.status!=='completed')continue;
    for(const curse of procedure.curses||[]){
      const current=game.state.lingeringStatuses?.find(s=>s.id===curse.id);
      const next=incoming.lingeringStatuses?.find(s=>s.id===curse.id);
      if(!equal(current,next))return 'Great Reset Curse changes require authoritative commands.';
      if(curse.before.type==='curse-devolve'&&(incoming.pokemonRecords||[]).some(p=>
        p.temporarySpeciesOverlay?.sourceStatusId===curse.id&&!game.state.pokemonRecords?.some(old=>
          old.id===p.id&&old.temporarySpeciesOverlay?.sourceStatusId===curse.id)))return 'Great Reset restored this Pokémon’s species.';
    }
    if(procedure.changes?.some(c=>c.grantIds?.length)){
      const ids=new Set([procedure.id]),view=require('./clear-smog-authority').view;
      if(!equal(view(game.state,game.state,ids).grants,view(game.state,incoming,ids).grants))return 'Great Reset move grants require authoritative commands.';
    }
    for(const change of procedure.changes||[]){
      const current=game.state.pokemonRecords?.find(p=>p.id===change.pokemonId);
      const next=incoming.pokemonRecords?.find(p=>p.id===change.pokemonId);
      const marked=p=>(p?.effectBuffs||[]).filter(b=>b.removedByEffectId===procedure.id);
      if(!require('node:util').isDeepStrictEqual(marked(current),marked(next))
        ||change.removed.some(b=>b.id&&(next?.effectBuffs||[]).some(candidate=>candidate.id===b.id&&active(candidate)))
        ||change.removedLabels.some(label=>!(current?.buffs||[]).includes(label)&&(next?.buffs||[]).includes(label)))
        return 'Great Reset development changes require authoritative commands.';
    }
  }
  return '';
}
// Older Level and Certification receipts retained each original buff, but not label positions.
function legacyInverse(state,row){
  if(Object.hasOwn(row,'inverse')||!row.id||!Object.hasOwn(types,row.resetCategory)||!row.completedAt||!Array.isArray(row.changes)
    ||row.curses?.length||Object.keys(row.presenceChoices||{}).length)return null;
  const inverse=[],seen=new Set();
  for(const change of row.changes){
    if(!change?.pokemonId)return null;
    const matches=(state.pokemonRecords||[]).filter(p=>p.id===change.pokemonId);
    if(matches.length!==1||seen.has(change.pokemonId)||!Array.isArray(change.removedLabels)||change.removedLabels.length
      ||change.grantIds?.length||!Array.isArray(change.removed)||!change.removed.length)return null;
    seen.add(change.pokemonId);
    const after=matches[0].effectBuffs;
    if(!Array.isArray(after))return null;
    const before=[...after],restored=new Set();
    for(const buff of change.removed){
      if(!buff?.id||buff.type!==types[row.resetCategory]||!active(buff)||restored.has(buff.id))return null;
      const index=after.findIndex(entry=>entry.id===buff.id);
      if(index<0||after.filter(entry=>entry.id===buff.id).length!==1||
        !equal(after[index],{...buff,status:'removed',removedAt:row.completedAt,removedByEffectId:row.id}))return null;
      before[index]=buff;restored.add(buff.id);
    }
    if(before.some(entry=>entry.removedByEffectId===row.id))return null;
    inverse.push({path:['pokemonRecords',change.pokemonId,'effectBuffs'],before,after});
  }
  if((state.pokemonRecords||[]).some(p=>!seen.has(p.id)&&p.effectBuffs?.some(b=>b.removedByEffectId===row.id)))return null;
  return inverse;
}
function correctable(game){
  const rows=(game.gymEventEngine?.procedures||[]).filter(p=>p.series===game.state.series&&p.gym===game.state.gym&&p.timing==='gym-opening');
  const row=rows.find(p=>p.eventId==='great-reset'&&(p.status==='choosing'||p.status==='completed'&&
    (Array.isArray(p.inverse)||legacyInverse(game.state,p)!==null)));
  return row&&rows.slice(rows.indexOf(row)+1).every(p=>['scheduled','cancelled-by-undo'].includes(p.status))?row:null;
}
function restart(game,row){
  const {at,put}=require('./victory-road-smog');
  const changesToRestore=row.status==='choosing'?[]:row.inverse||legacyInverse(game.state,row);
  if(!changesToRestore||changesToRestore.some(c=>!equal(at(game.state,c.path),c.after))||(row.presencePatches||[]).some(c=>!counter.matches(game.state,c)))throw Error('Reverse later development, Curse or Presence changes before restarting Great Reset.');
  for(const c of [...changesToRestore].reverse())game.state=put(game.state,c.path,c.before);
  for(const c of row.presencePatches||[])counter.restore(game.state,c);
  const {inverse,changes,curses,completedAt,guardian,guardianChoices,presence,presenceChoices,presencePatches,...source}=row;
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(p=>p===row?{...source,status:'scheduled'}:p)};
}
module.exports={supports,settle,act,snapshotConflict,correctable,restart};
