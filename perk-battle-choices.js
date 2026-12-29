(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./perk-runtime'), require('./team-rule-context'));
  else root.SagaBattlePerkChoices = factory(root.SagaPerkRuntime, root.SagaTeamRuleContext);
})(globalThis, function(perks, teams) {
  'use strict';
  const key = state => state.series + ':G' + state.gym;
  const choiceId = (gymKey, playerId, perkId) => JSON.stringify([gymKey, playerId, perkId]);
  const choice = (state, playerId, perkId) => state.battlePerkChoices?.[choiceId(key(state), playerId, perkId)];
  const paid = state => state.gymResults?.some(r => !r.undone && (r.key === key(state) || (r.series === state.series && Number(r.gym) === Number(state.gym))));
  const testing=typeof module==='object'&&module.exports?require('./limit-testing'):globalThis.SagaLimitTesting;
  const slotPerks = Object.freeze(['wildcard','limit-removal','limit-testing']);
  const specialists=Object.freeze({'field-specialist':'Field Specialist','tera-specialist':'Tera Specialist','mega-specialist':'Mega Specialist','z-move-specialist':'Z-Move Specialist'});
  const names = Object.freeze({...specialists,'grudge-match':'Grudge Match','fresh-blood':'Fresh Blood','gimmick-guy':'Gimmick Guy','rules-lawyer':'Rules Lawyer',adaptable:'Adaptable',showboat:'Showboat','wildcard':'Wildcard','limit-removal':'Limit Removal','limit-testing':'Limit Testing','bench-warmer':'Bench Warmer','small-sponsor':'Small Sponsor','low-tier-menace':'Low Tier Menace','power-limiter':'Power Limiter'});
  const limiter=()=>typeof module==='object'&&module.exports?require('./perk-species-restrict'):globalThis.SagaPerkSpeciesRestrict;
  // Only individual Team Building restrictions. Collective requirements remain mandatory.
  const lawyerRestrictions=Object.freeze({
    'move-embargo':'Move Embargo','ability-embargo':'Ability Embargo',
    'bluntmons-exhibition':'Bluntmons Exhibition','restricted-list':'Restricted List',
    'all-out-offense':'All-Out Offense','technical-battle':'Technical Battle','no-recovery':'No Recovery',
    'priority-ban':'Priority Ban','protect-embargo':'Protect Embargo','no-setup':'No Setup',
    'ability-clause':'Ability Clause','item-clause':'Item Clause','no-held-items':'No Held Items',
    'choice-embargo':'Choice Embargo','type-lock':'Type Lock','type-clause':'Type Clause',
    'restricted-division':'Restricted Division','fresh-faces':'Fresh Faces','natural-league':'Natural League'
  });
  function lawyerModifiers(state) {
    return (state.modifierInstances||[]).filter(row=>row.gymKey===key(state) && row.status==='active' && !row.suppressed &&
      Object.hasOwn(lawyerRestrictions,row.modifierId) && (row.instanceId||row.id));
  }
  function ignoredInstance(state,playerId,pokemonId) {
    if(!state?.battlePerkChoices || !pokemonId)return '';
    const saved=choice(state,playerId,'rules-lawyer');
    if(!saved || saved.pokemonIds[0]!==pokemonId)return '';
    return lawyerModifiers(state).find(row=>(row.instanceId||row.id)===saved.instanceId && row.modifierId===saved.modifierId);
  }
  function ignoredModifier(state,playerId,pokemonId) {
    return ignoredInstance(state,playerId,pokemonId)?.modifierId || '';
  }
  const gimmickFamilies=['tera-specialist','z-move-specialist','mega-specialist'];
  function gimmickPass(state,playerId){
    return perks.recoverConsumables(state,playerId,'gimmick-guy','Gimmick Guy',3,'A')[0];
  }
  function gimmickGrants(state,playerId){
    const row=choice(state,playerId,'gimmick-guy');
    if(!row||state.phaseState?.[key(state)]?.flowState==='endGym')return [];
    const effects=typeof module==='object'&&module.exports?require('./token-control-effects'):globalThis.rivalSagaControlTokenEffects;
    return effects?.playerSystemSuppressed(state,playerId,'perks')?[]:row.grants;
  }
  function gimmickOptions(state,player,slot,family,specialistOptions){
    if(!gimmickFamilies.includes(family))return [];
    const existing=gimmickGrants(state,player.id);
    const specialist=perks.has(state,player.id,family)&&choice(state,player.id,family);
    return specialistOptions(player,slot,family).filter(access=>
      !(specialist&&specialist.pokemonIds[0]===slot.pokemonRecordId&&specialist.access===access)&&
      !existing.some(g=>g.pokemonId===slot.pokemonRecordId&&g.family===family&&g.access===access));
  }
  const draftChoice = id => id==='grudge-match'||id==='fresh-blood'||id==='gimmick-guy' || id==='rules-lawyer' || id==='adaptable' || id==='showboat' || slotPerks.includes(id) || Object.hasOwn(specialists,id);
  function openingLoad(state) {
    const gym=key(state);
    if(state.openingFlow?.gymKey===gym) return state.openingFlow.stage==='complete' ? state.openingFlow.modifierLoad : undefined;
    // Offline games keep the count in the reversible phase snapshot. Never trust it on the server.
    if(typeof module!=='object'||!module.exports) return state.phaseState?.[gym]?.localOpeningModifierLoad;
  }
  function teamBuilding(state, playerId, phase = state.phaseState?.[key(state)]) {
    return phase?.currentPhase === 'battle' && (phase.flowState
      ? ['teamBuild','teamPreparation'].includes(phase.flowState) : phase.battlePhase?.substep === 'teamPreparation')
      && (!phase.battlePhase?.substep || phase.battlePhase.substep === 'teamPreparation')
      && !state.battleTeams?.[key(state)]?.[playerId]?.locked;
  }
  function slotChosen(state, playerId, build) {
    const team=state.battleTeams?.[key(state)]?.[playerId];
    // Packing a sparse draft would change which Pokémon earns the displayed slot benefit.
    return perks.has(state,playerId,'ace-slot') || perks.has(state,playerId,'sixth-man') ||
      Boolean(build?.flexSlot || build?.equipmentManager || team?.flexConfiguration || team?.equipmentConfiguration) ||
      Boolean(state.badgeOfferings?.[JSON.stringify([state.series,Number(state.gym),playerId])]) ||
      slotPerks.some(id => choice(state, playerId, id)) || testing.active(state,playerId).length>0;
  }
  function badgeBanditTargets(state,playerId) {
    if(state.phaseState?.[key(state)]?.currentPhase!=='battle-results' || paid(state) ||
      choice(state,playerId,'badge-bandit') || !perks.has(state,playerId,'badge-bandit'))return [];
    const rivals=new Set((state.battleRecords||[]).filter(b=>!b.undone && b.series===state.series && Number(b.gym)===Number(state.gym) &&
      b.winnerId===playerId && [b.player1Id,b.player2Id].includes(playerId)).map(b=>b.player1Id===playerId?b.player2Id:b.player1Id));
    const effects=typeof module==='object'&&module.exports?require('./token-control-effects'):globalThis.rivalSagaControlTokenEffects;
    return state.players.filter(p=>p.id!==playerId && rivals.has(p.id) && !effects.opposingPlayerEffectReason(state,playerId,p.id));
  }
  function broughtBefore(state,id,archive){
    if(Object.entries(state.battleTeams||{}).some(([gym,teams])=>gym!==key(state)&&
      Object.values(teams||{}).some(team=>team?.locked&&team.lockedSlots?.some(slot=>slot.pokemonRecordId===id))))return true;
    return Boolean(archive&&state.gymResults?.some(r=>!r.undone&&key(r)!==key(state)&&
      state.players.some(player=>archive(r.series,r.gym,player.id)?.includes(id))));
  }
  function freshMoves(state,pokemon,tierFor){
    if(typeof module==='object'&&module.exports)return require('./frontier-training-commands')
      .options(state,pokemon,{id:'move-injection',reward:'move'}).map(m=>m.name);
    const policy=globalThis.SagaEncounterCustomization;
    const apex=['safari','safarielite','poke','pokeelite'].includes(policy.key(pokemon.naturalTier||tierFor(pokemon.currentSpecies||pokemon.name)));
    return globalThis.rivalSagaSilphCoMovePool.filter(name=>policy.allowed('move',name,apex,globalThis.rivalSagaControlTokenEffects.customizationLegality,state));
  }
  function freshChoice(state,playerId){
    const row=choice(state,playerId,'fresh-blood');
    return row&&state.phaseState?.[key(state)]?.currentPhase==='battle'?row:null;
  }
  function options(state, playerId, perkId, archive, tierFor) {
    const bench = perkId === 'bench-warmer';
    const phase = state.phaseState?.[key(state)]?.currentPhase;
    if (phase !== (bench || perkId==='power-limiter' ? 'battle-results' : 'battle') || !perks.has(state, playerId, perkId) || paid(state)) return null;
    if (perkId==='gimmick-guy' ? !gimmickPass(state,playerId) : choice(state, playerId, perkId)) return null;
    if(perkId==='grudge-match'){
      if(!teamBuilding(state,playerId))return null;
      const schedule=state.battleSchedules?.[key(state)]?.generatedBattles||[];
      const candidates=state.players.filter(p=>p.id!==playerId&&!perks.beatdownMatchStarted(state,playerId,p.id)&&
        schedule.some(b=>[b.player1Id,b.player2Id].includes(playerId)&&[b.player1Id,b.player2Id].includes(p.id)));
      return candidates.length?{candidates}:null;
    }
    if(perkId==='power-limiter'){
      const candidates=limiter().candidates(state,tierFor);
      return candidates.length?{candidates}:null;
    }
    if (perkId==='rules-lawyer') {
      const modifiers=lawyerModifiers(state);
      return modifiers.length && teamBuilding(state,playerId) ? {slotCount:teams.teamSize(state,playerId),modifiers} : null;
    }
    if (perkId==='adaptable' && !(openingLoad(state)>=3)) return null;
    if (draftChoice(perkId)) return teamBuilding(state, playerId) ? {slotCount:teams.teamSize(state, playerId)} : null;
    const ids = perks.registeredPartyIds(state, state.series, state.gym, playerId, archive);
    if (perkId === 'low-tier-menace') {
      const team=state.battleTeams?.[key(state)]?.[playerId];
      if (!ids || !team?.locked || !tierFor || teams.awaitingLateParty(state,playerId)) return null;
      const forms=typeof module==='object'&&module.exports?require('./team-form-rules'):globalThis.SagaTeamFormRules;
      const cap=forms.tierIndex(forms.personalNaturalTier(state,playerId));
      const pokemon=team.lockedSlots.flatMap(slot=>{
        const p=teams.findPokemon(state,slot.pokemonRecordId),species=perks.lockedBattleSpecies(slot);
        if (!p || !species || !slot.setSnapshot) return [];
        const tier=forms.tierIndex(tierFor(species));
        return tier<0 ? [] : [{id:p.id,name:species,levels:Math.max(0,cap-tier)}];
      });
      return pokemon.length ? {pokemon} : null;
    }
    if (bench) {
      const roster = teams.activeRoster(state, playerId);
      if (!ids) return roster.length ? {missing:true} : null;
      const pokemon = roster.filter(p => !ids.includes(p.id));
      return pokemon.length ? {pokemon} : null;
    }
    if (!ids) return null;
    const rivals = state.players.filter(p => p.id !== playerId && !perks.beatdownMatchStarted(state, playerId, p.id));
    const pokemon = ids.map(id => teams.findPokemon(state, id)).filter(Boolean);
    return rivals.length && pokemon.length ? {pokemon, rivals} : null;
  }
  function validate(state, playerId, selection, archive, tierFor, specialistOptions, showboatContext) {
    const {perkId, pokemonIds, targetPlayerId} = selection;
    const available = options(state, playerId, perkId, archive, tierFor);
    if (available?.missing && perkId === 'bench-warmer' && Array.isArray(pokemonIds) && !pokemonIds.length && !targetPlayerId) return;
    if (!available || available.missing) throw Error('This Battle Perk choice is unavailable. Check the phase, ownership and registered party.');
    if(perkId==='grudge-match'){
      if(!Array.isArray(pokemonIds)||pokemonIds.length||!available.candidates.some(p=>p.id===targetPlayerId))
        throw Error('Choose a scheduled rival during Team Building.');
      return;
    }
    if(perkId==='power-limiter'){
      const entry=available.candidates.find(row=>row.species===selection.species);
      if(!Array.isArray(pokemonIds)||pokemonIds.length||targetPlayerId||(!entry && selection.species!==''))throw Error('Choose a fielded species above the Gym cap or pass.');
      return entry;
    }
    if(perkId==='showboat'){
      const rules=typeof module==='object'&&module.exports?require('./perk-showboat'):globalThis.SagaShowboat;
      return rules.capture(state,playerId,selection,available,...showboatContext);
    }
    if(perkId==='fresh-blood'||perkId==='gimmick-guy'||perkId==='adaptable' || perkId==='rules-lawyer' || Object.hasOwn(specialists,perkId)){
      const builder=state.teambuilder,player=state.players.find(p=>p.id===playerId);
      const draft=builder?.buildsByPlayerId?.[playerId]?.find(b=>b.id===builder.activeBuildByPlayerId?.[playerId]);
      const index=selection.slotIndex,slot=draft?.slots?.[index];
      if(!Number.isInteger(index)||index<0||index>=available.slotCount || draft?.series!==state.series || Number(draft?.gym)!==Number(state.gym) ||
        !Array.isArray(pokemonIds)||pokemonIds.length!==1||!slot?.pokemonRecordId||slot.pokemonRecordId!==pokemonIds[0]||targetPlayerId ||
        !teams.battleRoster(state,playerId).some(p=>p.id===slot.pokemonRecordId) ||
        testing.active(state,playerId).some(r=>r.slotIndex===index))
        throw Error('Choose an eligible Pokémon in your current Battle Party draft.');
      if(perkId==='fresh-blood'){
        const pokemon=state.pokemonRecords.find(p=>p.id===slot.pokemonRecordId&&p.trainerId===playerId);
        if(!pokemon||broughtBefore(state,pokemon.id,archive))throw Error('Fresh Blood requires a Pokémon never registered in a previous Battle Phase.');
        if(!freshMoves(state,pokemon,tierFor).includes(selection.access))throw Error('Choose a legal Move Injection Move.');
        return {move:selection.access,pokemonName:pokemon.currentSpecies||pokemon.name};
      }
      if(perkId==='rules-lawyer'){
        const selected=available.modifiers.find(row=>(row.instanceId||row.id)===selection.access);
        if(!selected)throw Error('Choose one active Gym Modifier that restricts this Pokémon.');
        return selected.modifierId;
      }
      if(perkId==='gimmick-guy'){
        const pass=gimmickPass(state,playerId);
        if(!pass||selection.assignmentId!==pass.id||!gimmickOptions(state,player,slot,selection.family,specialistOptions).includes(selection.access))
          throw Error('Choose a new eligible permission for this Pokémon.');
        return pass;
      }
      if(Object.hasOwn(specialists,perkId) && !specialistOptions?.(player,slot,perkId).includes(selection.access))
        throw Error('Choose an eligible permission for a Pokémon in your current Battle Party draft.');
      return;
    }
    if(perkId==='limit-testing'){
      const target=testing.selection(state,playerId,selection.slotIndex,tierFor);
      if(!target || !Array.isArray(pokemonIds) || pokemonIds.length!==1 || target.pokemonId!==pokemonIds[0] || target.species!==selection.species || targetPlayerId)
        throw Error('Choose an owned over-cap Pokémon in an available standard Battle Party slot (1–6).');
      return target;
    }
    if (slotPerks.includes(perkId)) {
      if (!Number.isInteger(selection.slotIndex) || selection.slotIndex < 0 || selection.slotIndex >= available.slotCount ||
          targetPlayerId || !Array.isArray(pokemonIds) || pokemonIds.length) throw Error('Choose one Battle Party slot.');
      return;
    }
    if (!Array.isArray(pokemonIds) || new Set(pokemonIds).size !== pokemonIds.length ||
        pokemonIds.some(id => !available.pokemon.some(p => p.id === id))) throw Error('Choose distinct eligible Pokémon.');
    if (perkId === 'low-tier-menace') {
      if (pokemonIds.length!==1 || targetPlayerId) throw Error('Choose one registered Pokémon.');
      return available.pokemon.find(p=>p.id===pokemonIds[0]).levels;
    }
    if (perkId === 'bench-warmer') {
      if (pokemonIds.length > 2 || targetPlayerId) throw Error('Choose one or two benched Pokémon.');
    } else if (pokemonIds.length !== 1 || !available.rivals.some(p => p.id === targetPlayerId)) {
      throw Error('Choose one registered Pokémon and a rival before that battle begins.');
    }
  }
  function battleProgress(state, playerId) {
    const involves=b=>b.player1Id===playerId || b.player2Id===playerId;
    const records=(state.battleRecords||[]).filter(b=>!b.undone && b.series===state.series && Number(b.gym)===Number(state.gym) && involves(b));
    const started=(state.battleSchedules?.[key(state)]?.generatedBattles||[]).filter(b=>involves(b) && (b.battleRecordId || ['Completed','In Progress'].includes(b.status)));
    return JSON.stringify([records.map(b=>b.id),started.map(b=>[b.id,b.status,b.battleRecordId])]);
  }
  function updateLockedLevel(state, playerId, pokemonId, levels) {
    const gym=key(state),teams=state.battleTeams[gym],team=teams[playerId];
    const change=(set,level)=>{
      const changed={...set,level};
      if (level==null) delete changed.level;
      return changed;
    };
    const lockedSlots=team.lockedSlots.map(slot=>slot.pokemonRecordId===pokemonId ? {...slot,setSnapshot:change(slot.setSnapshot,levels[0]),
      ...(slot.adaptiveSets ? {adaptiveSets:slot.adaptiveSets.map((set,i)=>change(set,levels[i+1]))} : {})} : slot);
    state.battleTeams={...state.battleTeams,[gym]:{...teams,[playerId]:{...team,lockedSlots}}};
  }
  function record(state, playerId, selection, id, choiceData, effectiveLevel, now=new Date().toISOString()) {
    const {perkId, pokemonIds, targetPlayerId} = selection;
    if(perkId==='gimmick-guy'){
      const player=state.players.find(p=>p.id===playerId);
      const previous=choice(state,playerId,perkId)?.grants||[];
      const original=state.perkSystem?.assignments?.find(a=>a.id===choiceData.id);
      const before=original?structuredClone(original):null;
      const spent=perks.spendConsumable(state,player,{...choiceData});
      const grant={id,pokemonId:pokemonIds[0],family:selection.family,access:selection.access,before,after:spent.after,
        ...(spent.after.usesRemaining===0?{beforeNames:spent.beforeNames,afterNames:spent.afterNames}:{})};
      (state.battlePerkChoices||={})[choiceId(key(state),playerId,perkId)]={id,playerId,perkId,grants:[...previous,grant]};
      return;
    }
    const row=(state.battlePerkChoices ||= {})[choiceId(key(state), playerId, perkId)] = {
      id, playerId, perkId, pokemonIds:[...pokemonIds], ...(targetPlayerId ? {targetPlayerId} : {}),
      ...(slotPerks.includes(perkId) ? {slotIndex:selection.slotIndex} : {})
    };
    if (perkId==='fresh-blood'||perkId==='showboat') Object.assign(row,choiceData);
    if (perkId==='limit-testing') Object.assign(row,{species:choiceData.species,duration:choiceData.duration,series:choiceData.series,gym:choiceData.gym});
    if (Object.hasOwn(specialists,perkId)) row.access=selection.access;
    if (perkId==='rules-lawyer') Object.assign(row,{instanceId:selection.access,modifierId:choiceData});
    if(perkId==='power-limiter' && choiceData)limiter().apply(state,row,choiceData,now);
    if (perkId==='low-tier-menace') {
      row.levels=choiceData;
      const team=state.battleTeams[key(state)][playerId],index=team.lockedSlots.findIndex(s=>s.pokemonRecordId===pokemonIds[0]);
      const slot=team.lockedSlots[index];
      row.species=perks.lockedBattleSpecies(slot);
      row.priorLevels=[slot.setSnapshot,...(slot.adaptiveSets||[])].map(set=>set.level??null);
      row.battleProgress=battleProgress(state,playerId);
      row.revision=Math.max(1,Number(team.revisionNumber)||1);
      row.appliedLevel=effectiveLevel(teams.findPokemon(state,pokemonIds[0]),index);
      updateLockedLevel(state,playerId,pokemonIds[0],row.priorLevels.map(()=>row.appliedLevel));
    }
  }
  function undoReason(state, decision) {
    const {playerId, perkId, targetPlayerId} = decision;
    const bench = perkId === 'bench-warmer' || perkId==='power-limiter';
    if (decision.key !== key(state) || choice(state, playerId, perkId)?.id !== decision.id ||
        state.phaseState?.[decision.key]?.currentPhase !== (bench ? 'battle-results' : 'battle') ||
        paid(state) || (draftChoice(perkId) ? !teamBuilding(state,playerId) : !bench && perks.beatdownMatchStarted(state, playerId, targetPlayerId)))
      return 'Reverse the dependent battle, payment or phase before changing this Perk choice.';
    if(perkId==='gimmick-guy'){
      const last=choice(state,playerId,perkId).grants.at(-1);
      const assignment=state.perkSystem?.assignments?.find(a=>a.id===last.after.id);
      const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
      if(!same(assignment,last.after)||last.afterNames&&!same(state.players.find(p=>p.id===playerId).perks||[],last.afterNames))
        return 'Undo later Perk changes before restoring this use.';
    }
    if(perkId==='power-limiter'){
      const row=choice(state,playerId,perkId);
      return limiter().undoReason(state,row)||(typeof module==='object'&&module.exports
        ?require('./class-restriction-compensation').reason(state,row.compensation):'');
    }
    if (perkId==='low-tier-menace') {
      const row=choice(state,playerId,perkId),team=state.battleTeams?.[key(state)]?.[playerId];
      const slot=team?.lockedSlots?.find(s=>s.pokemonRecordId===row.pokemonIds[0]);
      if (!team?.locked || !slot?.setSnapshot || perks.lockedBattleSpecies(slot)!==row.species || Math.max(1,Number(team.revisionNumber)||1)!==row.revision ||
          battleProgress(state,playerId)!==row.battleProgress || (slot.adaptiveSets?.length||0)+1!==row.priorLevels.length ||
          [slot.setSnapshot,...(slot.adaptiveSets||[])].some(set=>set.level!==row.appliedLevel))
        return 'Reverse the dependent battle or locked set change before undoing Low Tier Menace.';
    }
    return '';
  }
  function remove(state, decision) {
    if(decision.perkId==='gimmick-guy'){
      const row=choice(state,decision.playerId,decision.perkId),last=row.grants.pop();
      const assignments=state.perkSystem.assignments;
      const index=assignments.findIndex(a=>a.id===last.after.id);
      if(last.before)assignments[index]=last.before;
      else assignments.splice(index,1);
      if(last.beforeNames)state.players.find(p=>p.id===decision.playerId).perks=last.beforeNames;
      if(row.grants.length){row.id=row.grants.at(-1).id;return;}
    }
    if(decision.perkId==='power-limiter'){
      const row=choice(state,decision.playerId,decision.perkId);
      if(typeof module==='object'&&module.exports)require('./class-restriction-compensation').reverse(state,row.compensation);
      limiter().reverse(state,row);
    }
    if(decision.perkId==='low-tier-menace'){
      const row=choice(state,decision.playerId,decision.perkId);
      updateLockedLevel(state,decision.playerId,row.pokemonIds[0],row.priorLevels);
    }
    delete state.battlePerkChoices[choiceId(decision.key, decision.playerId, decision.perkId)];
    if (!Object.keys(state.battlePerkChoices).length) delete state.battlePerkChoices;
  }
  return {broughtBefore,freshMoves,freshChoice,gimmickPass,gimmickGrants,gimmickFamilies,gimmickOptions,key,teamBuilding,choice,options,validate,record,undoReason,remove,slotPerks,specialists,lawyerRestrictions,ignoredInstance,ignoredModifier,names,slotChosen,badgeBanditTargets,paid};
});
