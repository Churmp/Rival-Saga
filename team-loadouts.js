(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory(require);
  else root.SagaTeamLoadouts=factory();
})(globalThis,function(nodeRequire){
  'use strict';
  const sources=['adaptiveLoadout','flexSlot'];
  function sourceFor(build,pokemonId){
    return sources.find(key=>build?.[key]?.pokemonRecordId===pokemonId);
  }
  function complete(slot){
    return typeof slot?.ability==='string' && !!slot.ability.trim() && Array.isArray(slot.moves) &&
      slot.moves.length<=4 && slot.moves.some(move=>typeof move==='string' && move.trim());
  }
  function alternate(state,id,build,key){
    const {pokemonRecordId,alternateBuildId}=build[key];
    if(typeof pokemonRecordId!=='string' || !pokemonRecordId || typeof alternateBuildId!=='string' || !alternateBuildId)
      throw Error('Choose a party member and a second saved draft.');
    const index=build.slots.findIndex(slot=>slot.pokemonRecordId===pokemonRecordId);
    const base=build.slots[index];
    if(key==='flexSlot'){
      const perks=nodeRequire?nodeRequire('./perk-runtime'):globalThis.SagaPerkRuntime;
      if(!perks.has(state,id,'flex-slot') || index!==4)throw Error('Flex Slot requires its owner’s Pokémon in Battle Party Slot 5.');
    }else if(!(nodeRequire?nodeRequire('./ranger-adaptive-commands').entitlement(state,id):currentAdaptiveRegistration(id))){
      throw Error('Purchase Adaptive Loadout at Ranger Base first.');
    }
    if(build.adaptiveLoadout && build.flexSlot && build.adaptiveLoadout.pokemonRecordId===build.flexSlot.pokemonRecordId)
      throw Error('Choose one source for this Pokémon’s two sets.');
    const previous=state.battleTeams?.[state.series+':G'+state.gym]?.[id];
    const frozen=previous?.locked && previous.lockedSlots?.find(slot=>slot.pokemonRecordId===pokemonRecordId);
    const draft=state.teambuilder?.buildsByPlayerId?.[id]?.find(b=>b.id===alternateBuildId);
    const other=frozen?.adaptiveSets?.[1];
    let slot;
    if(other)slot={...other,pokemonRecordId,selectedBattleSpecies:frozen.selectedBattleSpecies,assignedBadgePoints:frozen.assignedBadgePoints};
    else {
      const matches=draft?.slots?.filter(s=>s.pokemonRecordId===pokemonRecordId);
      if(!draft || draft.id===build.id || draft.playerId!==id || draft.series!==state.series ||
        Number(draft.gym)!==Number(state.gym) || matches?.length!==1)throw Error('Choose a second current-Gym draft containing the same Pokémon.');
      slot=matches[0];
    }
    if(!base || !pokemonRecordId)throw Error('Choose a Pokémon in your current party for both sets.');
    if(!other && (!complete(slot) || (key==='flexSlot' && !complete(base))))
      throw Error('Choose an Ability and at least one move for both submitted sets.');
    const permissions=nodeRequire?nodeRequire('./team-permission-rules'):globalThis.SagaTeamPermissionRules;
    const teams=nodeRequire?nodeRequire('./team-rule-context'):globalThis.SagaTeamRuleContext;
    if(permissions.activeModifier(state,'inheritance-exhibition') && !(index<2 && teams.partyFormats(state,id).includes('inheritance')) &&
      (base.inheritanceDonorId||'')!==(slot.inheritanceDonorId||''))throw Error('Both Adaptive sets must use the same Inheritance donor.');
    const species=state.pokemonRecords?.find(p=>p.id===pokemonRecordId)?.name||'';
    if((base.selectedBattleSpecies||species)!==(slot.selectedBattleSpecies||species) ||
      Number(base.assignedBadgePoints||base.badgeBoost||0)!==Number(slot.assignedBadgePoints||slot.badgeBoost||0))
      throw Error('Both submitted sets must use the same Pokémon form and Badge assignment.');
    return {index,slot:{...slot,slotIndex:index}};
  }
  const held=slot=>({item:slot.item||'',itemInventoryItemId:slot.itemInventoryItemId||''});
  function equipment(state,id,build){
    const perks=nodeRequire?nodeRequire('./perk-runtime'):globalThis.SagaPerkRuntime;
    const slot=build.slots[3],choice=build.equipmentManager;
    if(!perks.has(state,id,'equipment-manager') || !slot?.pokemonRecordId || choice?.pokemonRecordId!==slot.pokemonRecordId)
      throw Error('Equipment Manager requires its owner’s Pokémon in Battle Party Slot 4.');
    const player=state.players.find(p=>p.id===id);
    const options=nodeRequire ? nodeRequire('./server-team-rules').createValidationContext(state).legalHeldItemOptionsForPlayer(player,slot)
      : legalHeldItemOptionsForPlayer(player,slot);
    const copies=[slot,choice].map(s=>options.find(item=>item.name===s.item && (!s.itemInventoryItemId || item.id===s.itemInventoryItemId)));
    if(!copies[0] || !copies[1] || copies[0].name===copies[1].name)throw Error('Choose two different legal held Items for Slot 4.');
    return {pokemonRecordId:slot.pokemonRecordId,item:copies[1].name,itemInventoryItemId:copies[1].id};
  }
  // Each dimension doubles the candidates. Validate at most eight parties, including the original.
  function variants(state,id,build){
    const extra=build.equipmentManager && equipment(state,id,build);
    const variants=[{slots:build.slots,keys:[]}];
    for(const key of sources){
      if(!build[key])continue;
      const {index,slot}=alternate(state,id,build,key);
      const replacement=extra && index===3 ? {...slot,...held(build.slots[3])} : slot;
      variants.push(...variants.map(v=>({keys:[...v.keys,key],slots:v.slots.map((s,i)=>i===index?replacement:s)})));
    }
    if(extra)variants.push(...variants.map(v=>({keys:[...v.keys,'equipmentManager'],
      slots:v.slots.map((s,i)=>i===3?{...s,...held(extra)}:s)})));
    return variants.slice(1);
  }
  function selectedSet(slot,choice){
    const index=slot.flexSlot ? choice?.flexSetIndex ?? choice?.setIndex : choice?.setIndex;
    const set=slot.adaptiveLoadout ? slot.adaptiveSets?.[index] : slot.setSnapshot;
    if(!set || !slot.equipmentManager)return set;
    if(![0,1].includes(choice?.itemIndex))return undefined;
    return {...set,...held(choice.itemIndex?slot.equipmentManager:slot.setSnapshot)};
  }
  function choiceFields(team,input){
    const slots=team?.lockedSlots||[],count=slots.filter(s=>s.adaptiveLoadout && s.adaptiveSets?.length===2).length;
    const result={};
    for(const [key,needed] of [['setIndex',count>0],['flexSetIndex',count===2],['itemIndex',slots.some(s=>s.equipmentManager)]]){
      if(!needed && input[key]===undefined)continue;
      if(!needed || ![0,1].includes(input[key]))return null;
      result[key]=input[key];
    }
    return Object.keys(result).length?result:null;
  }
  // Hosts see ready matchup IDs, never another Trainer's private set indexes.
  function simulationSource(team,schedule,playerId,battleId){
    const battles=schedule?.generatedBattles||[];
    const battle=battles.find(b=>b.id===battleId);
    if(!battle || ![battle.player1Id,battle.player2Id].includes(playerId) ||
        !team?.locked || !team.lockedSlots?.some(slot=>slot.adaptiveLoadout))return;
    return battles.findLast(b=>b.order<battle.order && [b.player1Id,b.player2Id].includes(playerId) &&
      (team.adaptiveSelections?.[b.id] || team.adaptiveReadyBattleIds?.includes(b.id)))?.id;
  }
  function resultChoice(state,playerId,battleId){
    const gymId=state.series+':G'+Number(state.gym);
    const team=state.battleTeams?.[gymId]?.[playerId];
    const exact=team?.adaptiveSelections?.[battleId];
    if(exact || !team?.adaptiveSelections || !battleId)return exact;
    const schedule=state.battleSchedules?.[gymId];
    const battle=schedule?.generatedBattles?.find(b=>b.id===battleId);
    if(!battle?.battleRecordId || !state.battleRecords?.some(r=>r.id===battle.battleRecordId &&
        r.scheduledBattleId===battleId && r.simulation?.id && !r.undone))return;
    const source=simulationSource(team,schedule,playerId,battleId);
    return source ? team.adaptiveSelections[source] : undefined;
  }
  return {sources,sourceFor,alternate,equipment,held,variants,selectedSet,choiceFields,simulationSource,resultChoice};
});
