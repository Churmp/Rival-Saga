(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory(require('./team-loadouts'));
  else root.SagaShowboat=factory(root.SagaTeamLoadouts);
})(globalThis,function(loadouts){
  'use strict';
  const stats=['hp','atk','def','spa','spd','spe'];
  const current=(s,id)=>s.battlePerkChoices?.[JSON.stringify([s.series+':G'+s.gym,id,'showboat'])];
  const draft=(s,id)=>s.teambuilder?.buildsByPlayerId?.[id]?.find(b=>b.id===s.teambuilder.activeBuildByPlayerId?.[id]);
  const inBattle=s=>s.phaseState?.[s.series+':G'+s.gym]?.currentPhase==='battle';
  function sameSet(a,b){return JSON.stringify(a)===JSON.stringify(b);}
  function sheet(slot){
    const spread=(values,fallback)=>Object.fromEntries(stats.map(k=>[k,Number(values?.[k]??fallback)]));
    return {item:String(slot.item||''),moves:(Array.isArray(slot.moves)?slot.moves:[]).filter(move=>typeof move==='string' && move.trim()),ability:String(slot.ability||''),
      evs:spread(slot.evs,0),ivs:spread(slot.ivs,31),nature:String(slot.nature||''),teraType:String(slot.teraType||slot.tera||'')};
  }
  function capture(state,id,selection,available,normalize,effective,validate){
    const build=draft(state,id),index=selection.slotIndex,slot=build?.slots?.[index];
    if(build?.series!==state.series || Number(build?.gym)!==Number(state.gym) || !Number.isInteger(index) ||
      index<0 || index>=available.slotCount || !slot?.pokemonRecordId || selection.targetPlayerId ||
      selection.pokemonIds?.length!==1 || selection.pokemonIds[0]!==slot.pokemonRecordId ||
      build.slots.filter(s=>s.pokemonRecordId===slot.pokemonRecordId).length!==1)throw Error('Choose one Pokémon from your current Battle Party.');
    const pokemon=state.pokemonRecords.find(p=>p.id===slot.pokemonRecordId);
    if(!pokemon)throw Error('The selected Pokémon is unavailable.');
    function snapshot(raw){
      const normalized=normalize({...raw,slotIndex:index},id);
      if(!normalized.ability.trim() || !normalized.moves.some(m=>m.trim()))throw Error('Choose an Ability and at least one move before revealing this set.');
      const problem=validate({...build,slots:build.slots.map((s,i)=>i===index?normalized:s)},id).issues.find(i=>i.slot===index&&i.severity==='error');
      if(problem)throw Error(problem.message);
      return {configured:sheet(normalized),revealed:sheet(effective(normalized,pokemon))};
    }
    const result={species:slot.selectedBattleSpecies||pokemon.name,...snapshot(slot)};
    const gear=build.equipmentManager && (index===3 || build.equipmentManager.pokemonRecordId===pokemon.id) && loadouts.equipment(state,id,build);
    if(gear){
      result.equipment=loadouts.held(build.equipmentManager);
      result.revealedItems=[result.revealed.item,snapshot({...slot,...loadouts.held(gear)}).revealed.item];
    }
    const source=loadouts.sourceFor(build,pokemon.id);
    if(source){
      const other=loadouts.alternate(state,id,build,source);
      const second=snapshot(gear?{...other.slot,...loadouts.held(slot)}:other.slot);
      if(gear){
        snapshot({...other.slot,...loadouts.held(gear)});
        second.configured=sheet(normalize(other.slot,id));
      }
      Object.assign(result,{source,alternateBuildId:build[source].alternateBuildId,
        alternateConfigured:second.configured,alternateRevealed:second.revealed});
    }
    return result;
  }
  function revealedSets(row){
    return row.alternateRevealed?[row.revealed,row.alternateRevealed]:[row.revealed];
  }
  function summary(row){
    const spread=values=>stats.map(k=>values[k]).join('/');
    return 'Showboat · '+row.species+' (+2 Levels) · '+revealedSets(row).map((s,i,sets)=>
      (sets.length>1?'Set '+(i+1)+' · ':'')+'Item: '+(row.revealedItems?.join(' / ')||s.item||'None')+' · Moves: '+(s.moves.join(', ')||'None')+
      ' · Ability: '+(s.ability||'None')+' · EVs (HP/Atk/Def/SpA/SpD/Spe): '+spread(s.evs)+' · IVs: '+spread(s.ivs)+
      ' · Nature: '+(s.nature||'None')+' · Tera Type: '+(s.teraType||'None')).join(' · ');
  }
  function configuredFor(row,build){
    return row.alternateBuildId && row.alternateBuildId===build.id ? row.alternateConfigured : row.configured;
  }
  function draftError(state,id,build,submitting=false){
    const row=current(state,id);
    if(!row || !build || !inBattle(state))return '';
    const pokemonId=row.pokemonIds[0], slots=build.slots?.filter(s=>s?.pokemonRecordId===pokemonId)||[];
    const second=row.alternateBuildId && build.id===row.alternateBuildId;
    const source=loadouts.sourceFor(build,pokemonId);
    const error='Showboat locked this Pokémon’s submitted set for this Gym.';
    if(second && (slots.length!==1 || submitting || build.series!==state.series || Number(build.gym)!==Number(state.gym)))return error;
    if(!slots.length)return '';
    if(!second){
      const gear=build.equipmentManager?.pokemonRecordId===pokemonId?loadouts.held(build.equipmentManager):undefined;
      if(!sameSet(gear,row.equipment))return error;
    }
    if(!second && (source!==row.source || (source && build[source].alternateBuildId!==row.alternateBuildId)))return error;
    // Only an authorized repair can replace a previously accepted set.
    const prior=draft(state,id);
    const saved=prior?.id===build.id && prior.slots?.find(s=>s.pokemonRecordId===pokemonId);
    const expected=saved?sheet(saved):configuredFor(row,build);
    return slots.some(slot=>!sameSet(sheet(slot),expected))?error:'';
  }
  function repairOpen(state,id){
    const row=current(state,id);
    return row && state.phaseState?.[state.series+':G'+state.gym]?.battlePhase?.revisionWindows?.some(w=>
      w.status==='open' && w.affectedPlayerId===id && w.affectedPokemonRecordId===row.pokemonIds[0]);
  }
  return {current,draft,sheet,capture,summary,revealedSets,configuredFor,draftError,repairOpen,inBattle};
});
