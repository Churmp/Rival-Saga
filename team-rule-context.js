(function(root, factory) {
  const validation = typeof module === "object" && module.exports ? require("./team-build-validation.js") : root.SagaTeamBuildValidation;
  const api = factory(validation);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaTeamRuleContext = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function(validation) {
  "use strict";
  // Silk Scarf acts as a Normal Plate only for Sailor abilities.
  const sailorPlates = Object.freeze({
    Normal:'Silk Scarf',Fire:'Flame Plate',Water:'Splash Plate',Electric:'Zap Plate',Grass:'Meadow Plate',
    Ice:'Icicle Plate',Fighting:'Fist Plate',Poison:'Toxic Plate',Ground:'Earth Plate',Flying:'Sky Plate',
    Psychic:'Mind Plate',Bug:'Insect Plate',Rock:'Stone Plate',Ghost:'Spooky Plate',Dragon:'Draco Plate',
    Dark:'Dread Plate',Steel:'Iron Plate',Fairy:'Pixie Plate'
  });
  // Scoped to one validation pass. JSON drafts and game saves cannot supply it.
  const copyOwner=Symbol('Smuggled Technique');
  function withSmuggledCopy(state,id){return {...state,[copyOwner]:id};}
  function smuggledAccess(state,player,pokemon,slot){
    if(!player?.id||!pokemon?.id||!slot?.item||slot.pokemonRecordId!==pokemon.id)return;
    const type=Object.keys(sailorPlates).find(t=>sailorPlates[t].toLowerCase()===slot.item.toLowerCase());
    if(!type)return;
    const key=state.series+':G'+state.gym;
    const team=state.battleTeams?.[key]?.[player.id];
    const phase=state.phaseState?.[key]?.currentPhase||state.currentPhase;
    if(phase!=='battle')return;
    if(team?.locked){
      const use=team.smuggledTechnique;
      if(use?.pokemonId===pokemon.id&&use.type===type&&(!slot.itemInventoryItemId||slot.itemInventoryItemId===use.itemId)&&
        team.lockedSlots?.some(row=>row.pokemonRecordId===pokemon.id&&
        row.setSnapshot?.item===sailorPlates[type]&&row.setSnapshot.itemInventoryItemId===use.itemId))return use;
      return;
    }
    const server=typeof module==='object'&&module.exports;
    const source=(server?require('./class-ability-source'):globalThis.SagaClassAbilitySource)?.forAbility(state,player.id,'sailor.smuggled-technique');
    if(!source?.record&&!(server?state[copyOwner]===player.id:
      globalThis.currentPrivateGameplayView?.()?.smuggledCopyOwners?.includes(player.id)))return;
    const access=server?require('./fully-paralyzed-access'):globalThis.SagaFullyParalyzedAccess;
    const rows=(player.inventory||[]).filter(i=>i.id&&String(i.type).toUpperCase()==='ITEM'&&i.name===sailorPlates[type]&&
      !i.rental&&access.availableQuantity(state,player.id,i)>0);
    const item=slot.itemInventoryItemId?rows.find(i=>i.id===slot.itemInventoryItemId):rows[0];
    if(item&&state.players.flatMap(p=>p.inventory||[]).filter(i=>i.id===item.id).length===1)
      return {type,itemId:item.id,pokemonId:pokemon.id};
  }

  // Team rosters are display/eligibility caches, not committed selections.
  // Actual selections and locked/draft slots retain their normal references.
  function selectionReferencesPokemon(value,id) {
    return value===id || Boolean(value && typeof value==='object'
      && Object.entries(value).some(([key,entry])=>key!=='roster'&&selectionReferencesPokemon(entry,id)));
  }
  function gymDistance(startSeries,startGym,endSeries,endGym,seriesOrder) {
    const startIndex=seriesOrder.indexOf(startSeries), endIndex=seriesOrder.indexOf(endSeries);
    if (startIndex < 0 || endIndex < 0) return startSeries === endSeries ? Number(endGym)-Number(startGym) : 1;
    if (endIndex < startIndex) return 0;
    if (startIndex === endIndex) return Number(endGym)-Number(startGym);
    return (9-Number(startGym))+Number(endGym)+(endIndex-startIndex-1)*9;
  }
  function ruleIsExpired(state,rule,seriesOrder) {
    if (!rule || !["Restricted","Unbanned"].includes(rule.status) || !rule.durationGyms) return false;
    return gymDistance(rule.lastSeries,rule.lastGym,state.series,state.gym,seriesOrder) >= Number(rule.durationGyms || 0);
  }
  function globalRule(state,name,identity,seriesOrder) {
    const key=identity.pokemonRuleKey(name), legacyKey=identity.normalizePokemonApiName(name || "").toLowerCase();
    const rule=state.globalPokemonRules?.[key] || (legacyKey !== key ? state.globalPokemonRules?.[legacyKey] : null);
    return !rule || rule.status === "Normal" || ruleIsExpired(state,rule,seriesOrder) ? null : rule;
  }
  function reserveRegistration(state,playerId) {
    if(gymPartyModifier(state,'late-registration')||gymPartyModifier(state,'long-match'))return false;
    const team=state.battleTeams?.[state.series+':G'+Number(state.gym)]?.[playerId];
    const perks=typeof module==='object'&&module.exports?require('./perk-runtime'):globalThis.SagaPerkRuntime;
    if (team?.locked ? team.reinforcementsReserve : perks.has(state,playerId,'reinforcements')) return true;
    return (state.actionServiceSessions || []).find(session => session.locationId === "ranger-base"
      && session.playerId === playerId && session.series === state.series && Number(session.gym) === Number(state.gym) && session.reserveRegistration);
  }
  function partyFormats(state,playerId) {
    const order=state.seriesOrder||['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
    const formats=(state.lingeringStatuses||[]).filter(s=>s.type==='victory-road-format'&&s.status==='active'&&s.targetPlayerId===playerId
      && (s.sourceType==='format-replacement'?s.payload?.coveredSeries===state.series&&Number(s.payload?.coveredGym)===Number(state.gym)
        :gymDistance(s.series,s.gym,state.series,state.gym,order)===1)).map(s=>s.format);
    if(gymPartyModifier(state,'late-registration')&&!formats.includes('late-registration'))formats.push('late-registration');
    if(gymPartyModifier(state,'free-agency')&&!formats.includes('free-agent'))formats.push('free-agent');
    // A declared Counter Team uses the same delayed-lock exemption as Open Roster.
    if(state.phaseState?.[state.series+':G'+Number(state.gym)]?.battlePhase?.counterTeamPlayers?.includes(playerId)){
      formats.push('counter-team');
    }
    return formats;
  }
  function delayedLock(state,playerId){
    return partyFormats(state,playerId).some(id=>id==='open-roster'||id==='counter-team');
  }
  function awaitingLateParty(state, playerId) {
    const phase = state.phaseState?.[`${state.series}:G${Number(state.gym)}`]?.battlePhase;
    return partyFormats(state,playerId).includes('late-registration') && !phase?.formatFinalPlayers?.includes(playerId);
  }
  function gymPartyModifier(state,id) {
    const gymKey=`${state.series}:G${Number(state.gym)}`;
    return (state.modifierInstances||[]).find(row=>row.modifierId===id&&row.gymKey===gymKey&&row.status==='active'&&!row.suppressed);
  }
  function openPreparationModifier(state){
    return gymPartyModifier(state,'open-preparation');
  }
  function lineupSize(state,playerId){
    const size=gymPartyModifier(state,'long-match')?8:6;
    const testing=typeof module==='object'&&module.exports?require('./limit-testing'):globalThis.SagaLimitTesting;
    const available=playerId ? testing.capacity(state,playerId,size) : size;
    return gymPartyModifier(state,'short-match')?Math.min(4,available):available;
  }
  function teamSize(state,playerId) {
    if(gymPartyModifier(state,'long-match'))return 8;
    const formats=partyFormats(state,playerId),meta=state.phaseState?.[state.series+':G'+Number(state.gym)]?.battlePhase;
    if(openPreparationModifier(state)||formats.includes('open-roster'))return 6;
    if(formats.includes('counter-team')&&formats.includes('late-registration'))return 6;
    if(!formats.includes('counter-team')&&meta?.formatFinalPlayers?.includes(playerId))return 6;
    if(formats.includes('late-registration'))return 8;
    if (reserveRegistration(state,playerId)) return 7;
    const effects=state.actionPhaseState?.seriesTrackers?.[state.series]?.[playerId]?.rangerEffects || [];
    if (effects.some(effect => effect.type === "eight-slot-preview" && effect.status !== "used")) return 8;
    return effects.some(effect => ["ranger-rotation","ranger-reserve"].includes(effect.type) && effect.status !== "used") ? 7 : 6;
  }
  // Player lists are display indexes; Pokemon records retain identity and development.
  function syncOwnershipLists(state, playerId) {
    const players = (state.players || []).filter(player => !playerId || player.id === playerId);
    const ownedByPlayer = new Map(players.map(player => [player.id, []]));
    for (const pokemon of state.pokemonRecords || []) {
      if (!['Released', 'Removed'].includes(pokemon.status)) ownedByPlayer.get(pokemon.trainerId)?.push(pokemon);
    }
    for (const player of players) {
      const owned = ownedByPlayer.get(player.id);
      player.pokemon = owned.map(pokemon => pokemon.name || pokemon.currentSpecies || pokemon.baseSpecies).filter(Boolean);
      player.pokemonIds = owned.map(pokemon => pokemon.id).filter(Boolean);
    }
  }
  // Native temporary move access is tied to the activation and exact Class instance.
  // A committed Role is already Spent. Quick Change has no current Role requirement.
  function moveCopySource(state,playerId,abilityId,choice,effects) {
    const classes=typeof module==='object'&&module.exports?require('./class-ability-source'):globalThis.SagaClassAbilitySource;
    if(!choice?.actorSource)return classes.forAbility(state,playerId,abilityId,effects);
    const owner=classes.forClass(state,playerId,'Actor',effects);
    if(!owner?.record)return;
    if(choice.actorSource==='quick')return owner;
    const current=owner.record.actorRoles?.current;
    if(current?.id===abilityId&&current.declarationId===choice.activationId)return owner;
  }

  // Take the three acquisition slots before checking current ownership.
  // A departed donor leaves a vacancy instead of admitting an older acquisition.
  function sharedMovepoolSlots(state,playerId){
    const history=state.rosterAcquisitions||[],slots=[],seen=new Set(),lastOwner=new Map();
    for(let i=history.length-1;i>=0&&slots.length<3;i--){
      const row=history[i];
      if(!lastOwner.has(row.pokemonId))lastOwner.set(row.pokemonId,row.playerId);
      if(row.playerId!==playerId||!row.types?.includes('Flying')||seen.has(row.pokemonId))continue;
      seen.add(row.pokemonId);
      slots.push(row.pokemonId);
    }
    const roster=activeRoster(state,playerId);
    return slots.map(id=>lastOwner.get(id)===playerId?roster.find(p=>p.id===id)||null:null);
  }
  function sharedTechniqueIds(state,playerId) {
    const choice=state.sharedTechniqueSelections?.[playerId],key=state.series+':G'+Number(state.gym);
    if (!choice || choice.gymId!==key || choice.playerId!==playerId || state.phaseState?.[key]?.currentPhase!=='battle') return [];
    const owner=moveCopySource(state,playerId,'snowboarder-skier.shared-technique',choice);
    return owner?.record && owner.instanceId===choice.instanceId ? choice.pokemonIds : [];
  }
  function activeRoster(state, playerId) {
    return (state.pokemonRecords || []).filter(pokemon => pokemon.trainerId === playerId
      && !["Released", "Removed"].includes(pokemon.status) && (pokemon.rosterType || "Active") === "Active");
  }
  function retired(state,id) {
    return !!id && state.phaseState?.[state.series+':G'+state.gym]?.flowState!=='endGym' &&
      (state.lingeringStatuses||[]).some(r=>r.type==='forced-retirement'&&r.status==='active'&&
        r.series===state.series&&Number(r.gym)===Number(state.gym)&&r.targetPokemonId===id);
  }
  function partingShotOptions(state, playerId, effects) {
    const slots = state.battleTeams?.[state.series + ':G' + state.gym]?.[playerId]?.lockedSlots || [];
    const locked = new Map(slots.map(slot => [slot.pokemonRecordId, slot]));
    const forced = new Set(effects.forcedTeamRequirements(state, playerId, {
      series:state.series, gym:state.gym, phase:'battle', seriesOrder:state.seriesOrder || []
    }).rosterInstanceIds);
    const reserves = activeRoster(state, playerId).filter(p => !locked.has(p.id)&&!retired(state,p.id));
    const partial = gymPartyModifier(state,'partial-preview') && !openPreparationModifier(state);
    const hidden = new Set(slots.filter(slot=>partial && !slot.revealed).map(slot=>slot.pokemonRecordId));
    const reason = gymPartyModifier(state,'hidden-information') ? 'Parting Shot requires a revealed Team Preview target.'
      : (state.interactionEvents||[]).some(event=>event.sourceType==='open-lead-choice' && event.series===state.series && Number(event.gym)===Number(state.gym))
        ? 'Party changes end when lead selection opens.'
      : !slots.some(slot => !forced.has(slot.pokemonRecordId) && !hidden.has(slot.pokemonRecordId)) ? 'No revealed Party member can leave.'
      : !reserves.length ? 'Parting Shot needs a reserve Pokémon outside your Party.' : '';
    return {locked, forced, hidden, reserves, reason};
  }
  function collectorRoster(state,playerId) {
    return activeRoster(state,playerId).filter(p=>!p.rental&&!p.classLease);
  }
  function rentals(state) {
    const gymKey = `${state.series}:G${state.gym}`;
    const activeLoaner = (state.modifierInstances || []).find(row=>row.modifierId==='loaner-program'&&row.gymKey===gymKey&&row.status==='active');
    const loaners = activeLoaner ? Object.values(state.loanerAssignments||{}).filter(row=>row.instanceId===activeLoaner.id).map(row=>row.pokemon) : [];
    const secret = Object.values(state.secretRentals||{}).filter(r=>r.series===state.series&&Number(r.gym)===Number(state.gym)).map(r=>r.pokemon);
    return [...secret,...loaners,...(state.actionServiceSessions || []).filter(session => session.locationId === "ranger-base"
      && session.series === state.series && Number(session.gym) === Number(state.gym) && session.rental)
      .map(session => session.rental.pokemon)].filter(p=>p&&!p.unrecoverable&&!["Released","Removed"].includes(p.status));
  }
  function battleRoster(state, playerId) {
    return [...activeRoster(state, playerId), ...rentals(state).filter(pokemon => pokemon.trainerId === playerId)];
  }
  function findPokemon(state, pokemonId) {
    return (state.pokemonRecords || []).find(pokemon => pokemon.id === pokemonId)
      || rentals(state).find(pokemon => pokemon.id === pokemonId);
  }
  function grantIsActive(state, grant = {}, now = Date.now()) {
    if (!grant || grant.active === false) return false;
    const effects=typeof module==='object'&&module.exports?require('./token-control-effects'):globalThis.rivalSagaControlTokenEffects;
    if (effects.isSourceDerivedBenefit(grant)) return false;
    if (grant.sourceType === 'blackbelt-training' && ['Blackbelt','Actor'].includes(grant.requiresClass)) {
      if (findPokemon(state, grant.pokemonRecordId)?.trainerId !== grant.sourcePlayerId) return false;
      const classes = typeof module === 'object' && module.exports ? require('./class-ability-source') : globalThis.SagaClassAbilitySource;
      if(grant.classSourceKind==='master-class'){
        const owner=classes.master(state,grant.sourcePlayerId);
        if(owner?.masterAbilityId!=='blackbelt.limit-break-training'||owner.instanceId!==grant.classInstanceId)return false;
      }else if (!classes.activeSources(state, grant.sourcePlayerId).some(source => source.className === (grant.requiresClass || 'Ace Trainer')
        && source.record && source.instanceId === grant.classInstanceId && source.kind === grant.classSourceKind)) return false;
    }
    if (["canceled", "consumed", "expired", "removed", "replaced"].includes(String(grant.status || "").toLowerCase())) return false;
    if (grant.usesRemaining !== undefined && Number(grant.usesRemaining) <= 0) return false;
    if (grant.expiresAt && Date.parse(grant.expiresAt) <= Number(now)) return false;
    if (grant.type === 'badgeWaiver' && grant.sourceName === 'Ace Pass') {
      const age = gymDistance(grant.series, grant.gym, state.series, state.gym, state.seriesOrder || []);
      if (age < 1 || age > 2) return false;
      const phase = state.phaseState?.[`${state.series}:G${state.gym}`]?.currentPhase || state.currentPhase || '';
      if (age === 2 && ['battle-results', 'shop'].includes(phase)) return false;
    }
    const duration = String(grant.duration || "permanent").toLowerCase();
    if (duration === "series" && grant.series && String(grant.series) !== String(state.series)) return false;
    if (duration === "gym" && (grant.series && String(grant.series) !== String(state.series)
      || grant.gym !== null && grant.gym !== "" && Number.isFinite(Number(grant.gym)) && Number(grant.gym) !== Number(state.gym))) return false;
    return true;
  }
  function activeStatuses(state, filter, effects, options) {
    if (typeof effects?.statusIsActive !== "function" || typeof options?.keyForSpecies !== "function") throw new Error("Status rules require trusted effect and species providers.");
    return (state.lingeringStatuses || []).filter(status => {
      if (status.status !== "active" || !effects.statusIsActive(status, options)) return false;
      const scope = status.payload?.phaseScope;
      if (scope && ((scope.series && scope.series !== state.series)
        || (scope.gym && Number(scope.gym) !== Number(state.gym))
        || (scope.phase && scope.phase !== options.phase))) return false;
      if (filter.playerId && status.targetPlayerId !== filter.playerId && status.actorPlayerId !== filter.playerId) return false;
      if (filter.targetPlayerId && status.targetPlayerId !== filter.targetPlayerId) return false;
      if (filter.pokemonId && status.targetPokemonId !== filter.pokemonId) return false;
      if (filter.pokemonNameKey && (status.targetPokemonNameKey || options.keyForSpecies(status.targetPokemonName)) !== filter.pokemonNameKey) return false;
      if (filter.type && status.type !== filter.type) return false;
      if (filter.isCurse !== undefined && Boolean(status.isCurse) !== Boolean(filter.isCurse)) return false;
      return true;
    });
  }
  function pokemonStatuses(state, pokemonId, effects, options) {
    // Rental training pays an exact-instance Restrict cost. Other rental
    // personal-status semantics remain separate from permanent collections.
    const permanent = (state.pokemonRecords || []).some(record => record.id === pokemonId);
    const pokemon = findPokemon(state, pokemonId);
    if (!pokemon) return [];
    if (typeof effects?.statusAffectsPokemon !== "function") throw new Error("Pokemon status rules require the trusted effect provider.");
    return activeStatuses(state, {}, effects, options).filter(status => (permanent || status.payload?.voluntaryTrainingCost) && effects.statusAffectsPokemon(status, pokemon, options) && !(effects.pokemonHasVeteranProtection?.(state,pokemon) && effects.veteranBlocksEffect(status)));
  }
  function activeCompositeAccess(state, effect, effects, options, now) {
    return (effect.addedAccess || []).filter(grant=>grantIsActive(state,grant,now)
      && (!grant.sourceStatus || grant.sourceStatus.status==='active' && effects.statusIsActive(grant.sourceStatus,options))
      && (!grant.durationGyms || gymDistance(grant.series,grant.gym,state.series,state.gym,options.seriesOrder || []) < Number(grant.durationGyms)));
  }
  function pokemonRules(state, pokemon, effects, options, now = Date.now(), slotIndex) {
    if (typeof effects?.activeMoveRestrictions !== "function") throw new Error("Move restrictions require the trusted effect provider.");
    const vending = typeof module === 'object' && module.exports ? require('./temporary-vending-rules.js') : globalThis.SagaVendingRules;
    const forms=typeof module==='object'&&module.exports?require('./team-form-rules'):globalThis.SagaTeamFormRules;
    const slotBuffs=[];
    if(pokemon?.id&&options?.phase==='battle'){
      const team=state.battleTeams?.[state.series+':G'+Number(state.gym)]?.[pokemon.trainerId];
      const levels=Math.floor((team?.badReputation?.infamy||0)/2);
      // The last legal revision, including its battle form, determines Grunt Muscle.
      const step=state.phaseState?.[state.series+':G'+Number(state.gym)]?.battlePhase?.substep;
      if(team?.locked&&['rivalBattles','battleDataReporting'].includes(step)&&options.battleTierForSpecies){
        const slot=team.lockedSlots?.find(s=>s?.pokemonRecordId===pokemon.id);
        const source=typeof module==='object'&&module.exports?require('./class-ability-source'):globalThis.SagaClassAbilitySource;
        if(slot&&source?.forAbility(state,pokemon.trainerId,'rocket-grunt.grunt-muscle')){
          const species=slot.selectedBattleSpecies||slot.committedSpeciesAtLock||slot.pokemonName;
          const tier=forms.tierIndex(options.battleTierForSpecies(species));
          const cap=forms.tierIndex(forms.personalNaturalTier(state,pokemon.trainerId));
          if(tier>=0&&tier<cap)slotBuffs.push({type:'levelBonus',amount:3*(cap-tier),label:'Grunt Muscle',duration:'battle'});
        }
      }
      if(team?.locked&&team.lockedSlots?.some(slot=>slot?.pokemonRecordId===pokemon.id)){
        if(levels>0)slotBuffs.push({type:'levelBonus',amount:levels,label:'Bad Reputation',duration:'battle'});
        const starLevels=Math.floor((team.starPower?.fame||0)/2);
        if(starLevels>0)slotBuffs.push({type:'levelBonus',amount:starLevels,label:'Star Power',duration:'battle'});
      }
    }
    if(Number.isInteger(slotIndex)&&slotIndex>=0&&pokemon?.trainerId&&options?.phase==='battle'&&Number(state.gym)>0){
      const classes=typeof module==='object'&&module.exports?require('./class-ability-source'):globalThis.SagaClassAbilitySource;
      if(classes?.forAbility(state,pokemon.trainerId,'ranger.field-experience'))
        slotBuffs.push({type:'levelBonus',amount:Number(state.gym),label:'Field Experience',duration:'battle'});
      if(classes?.forAbility(state,pokemon.trainerId,'collector.team-showcase')){
        const bonus=Math.floor(collectorRoster(state,pokemon.trainerId).length/10);
        if(bonus)slotBuffs.push({type:'levelBonus',amount:bonus,label:'Team Showcase',duration:'battle'});
      }
    }
    if(pokemon?.id && state.battlePerkChoices){
      const choices=typeof module==='object'&&module.exports?require('./perk-battle-choices'):globalThis.SagaBattlePerkChoices;
      const adaptable=choices.choice(state,pokemon.trainerId,'adaptable');
      if(adaptable?.pokemonIds[0]===pokemon.id)
        slotBuffs.push({id:adaptable.id,type:'levelBonus',amount:2,label:'Adaptable',duration:'gym',series:state.series,gym:state.gym});
      const field=choices.choice(state,pokemon.trainerId,'field-specialist');
      if(field?.pokemonIds[0]===pokemon.id){
        const permissions=typeof module==='object'&&module.exports?require('./team-permission-rules'):globalThis.SagaTeamPermissionRules;
        const abilityName=permissions.fieldAbilities[field.access];
        if(abilityName)slotBuffs.push({id:field.id,type:'abilityGrant',sourceType:'perk',sourceName:'Field Specialist',
          abilityName,duration:'gym',pokemonRecordId:pokemon.id,series:state.series,gym:state.gym});
      }
    }
    if (Number.isInteger(slotIndex) && pokemon?.id && options?.phase==='battle' && state.battlePerkChoices) {
      const choices=typeof module==='object'&&module.exports?require('./perk-battle-choices'):globalThis.SagaBattlePerkChoices;
      const showboat=choices.choice(state,pokemon.trainerId,'showboat');
      if(showboat?.pokemonIds[0]===pokemon.id)slotBuffs.push({type:'levelBonus',amount:2,label:'Showboat',duration:'battle'});
      const menace=choices.choice(state,pokemon.trainerId,'low-tier-menace');
      if(menace?.pokemonIds[0]===pokemon.id && menace.levels>0)
        slotBuffs.push({type:'levelBonus',amount:menace.levels,label:'Low Tier Menace',duration:'battle'});
    }
    for(const row of options?.battleDraftAssignments??state.gymBattleDraftAssignments??[]){
      if(row.pokemonId!==pokemon?.id||row.playerId!==pokemon.trainerId||gymPartyModifier(state,row.modifierId)?.id!==row.sourceId)continue;
      const ability=row.modifierId==='ability-draft',name=ability?'Ability Draft':'Move Draft';
      slotBuffs.push({id:`${row.sourceId}:${row.playerId}`+(row.batchIndex?':'+row.batchIndex:''),sourceType:'gym-modifier',sourceName:name,sourceLabel:name,
        sourceEffectId:row.sourceId,duration:'gym',series:state.series,gym:state.gym,status:'active',pokemonRecordId:pokemon.id,
        ...(ability?{type:'abilityGrant',abilityName:row.option}:{type:'moveGrant',mode:'specific-moves',moveNames:[row.option]})});
    }
    if (slotIndex===5 && options?.phase==='battle' && pokemon?.trainerId) {
      const perks=typeof module==='object'&&module.exports?require('./perk-runtime'):globalThis.SagaPerkRuntime;
      if (perks.has(state,pokemon.trainerId,'sixth-man'))
        slotBuffs.push({type:'levelBonus',amount:2,label:'Sixth Man',duration:'battle'});
    }
    const statuses=pokemon?.id ? pokemonStatuses(state,pokemon.id,effects,options) : [];
    let activeBuffs=(pokemon?.effectBuffs||[]).filter(effect=>grantIsActive(state,effect,now));
    let labels=(pokemon?.buffs||[]).map(buff=>String(buff||''));
    // Suppress only the selected application. Some older level and EV grants
    // also have a display label that validation reads as a fallback bonus.
    for(const status of statuses){
      if(status.type!=='dragons-presence'||options.phase!=='battle'||status.targetPokemonId!==pokemon.id||
         status.series!==state.series||Number(status.gym)!==Number(state.gym))continue;
      const buff=activeBuffs.find(b=>b.id&&b.id===status.payload?.buffId&&b.type===status.payload.buffType);
      if(!buff||buff.type==='badgeReduction'||(buff.amount!=null&&!(Number(buff.amount)>0)))continue;
      activeBuffs=activeBuffs.filter(b=>b!==buff);
      // Match ruleContext's fallback keys, or a display label can recreate
      // the selected bonus. Other structured grants still count by instance.
      const fallback=buff.type==='levelBonus'?`+${Number(buff.amount||0)} Levels`:
        buff.type==='evCapBonus'?`EV Cap +${Number(buff.amount||0)}`:'';
      const key=String(buff.label||fallback).toLowerCase();
      if(key&&!activeBuffs.some(b=>String(b.label||'').toLowerCase()===key))
        labels=labels.filter(label=>label.toLowerCase()!==key);
    }
    const result = {naturalTierBonus:forms.personalTierBonus(state,pokemon?.trainerId),cannotBattle: Boolean(pokemon?.id && vending?.battleBlocked(state,pokemon.id,pokemon)), ...validation.ruleContext({
      statuses,
      globalMoveRestrictionStatuses: effects.pokemonHasVeteranProtection?.(state,pokemon)?[]:effects.activeMoveRestrictions(state, options),
      rawBuffs: labels,
      activeEffectBuffs: activeBuffs.map(effect=>{
        if(!['inheritance','fusion'].includes(effect.type))return effect;
        const additions=activeCompositeAccess(state,effect,effects,options,now);
        return {...effect,moveNames:[...new Set([...(effect.moveNames || []),...additions.flatMap(g=>g.moveNames || [])])],
          abilityNames:[...new Set([...(effect.abilityNames || []),...additions.flatMap(g=>g.abilityNames || [])])]};
      }).concat(slotBuffs)
    })};
    const veteran=typeof module==='object'&&module.exports?require('./class-veteran-runtime'):globalThis.SagaVeteranRuntime;
    const growth=veteran.evGrowth(state,pokemon,effects);
    if(effects.pokemonHasVeteranProtection?.(state,pokemon))result.levelCap=105;
    if(growth)result.evCapBonuses.push({id:'veteran-best-friend',label:'Best Friend EV growth',amount:growth,sourceDerived:true});
    const elite=typeof module==='object'&&module.exports?require('./class-elite-conditioning'):globalThis.SagaEliteConditioning;
    const capacity=elite.capacity(state,pokemon);
    if(capacity)result.evCapBonuses.push({id:'elite-conditioning',label:'Elite Conditioning',amount:capacity,totalOnly:true,sourceDerived:true});
    // The party shares this capacity. Never attach it to a Pokémon's development.
    const server=typeof module==='object'&&module.exports;
    const classes=server?require('./class-ability-source'):globalThis.SagaClassAbilitySource;
    if(pokemon?.id&&options?.phase==='battle'&&activeStatuses(state,{type:'maroon'},effects,options)
      .some(status=>!status.payload.exemptIds?.includes(pokemon.id)&&maroonMatches(pokemon,status.payload.chosenTypes))){
      result.noEvs=true;
      result.maroon=true;
    }
    const owner=pokemon?.trainerId;
    const hiker=owner&&classes?.forNative(state,owner,'hiker.trail-experience',effects);
    if(hiker?.instanceId){
      const progress=!server&&globalThis.currentPrivateGameplayView?.()?.acquisitionProgress?.find(row=>row.playerId===owner);
      const amount=server?50*require('./class-trail-counters').balance(state,owner,hiker.instanceId):
        progress?.hikerInstance===hiker.instanceId?progress.trail.stoneEvsEarned:0;
      result.stonePool={id:'stone-ev-pool',type:'evCapBonus',label:'Stone EV Pool',amount,totalOnly:true,sourceDerived:true};
    }
    return {...result,restrictImmune:result.restrictImmune||effects.pokemonHasRestrictImmunity?.(state,pokemon,options)===true};
  }
  function naturalTypes(pokemon){
    const server=typeof module==='object'&&module.exports;
    const forms=server?require('./team-form-rules'):globalThis.SagaTeamFormRules;
    const name=forms.committedSpecies(pokemon);
    return server?require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(name)).types||[]:
      globalThis.getPokemonTypes(name);
  }
  function maroonMatches(pokemon,types){
    return naturalTypes(pokemon).some(t=>types.includes(t));
  }
  return {retired,naturalTypes,maroonMatches,sailorPlates,smuggledAccess,withSmuggledCopy,collectorRoster,moveCopySource,sharedTechniqueIds,sharedMovepoolSlots,lineupSize,partyFormats,delayedLock, awaitingLateParty, gymPartyModifier, openPreparationModifier, selectionReferencesPokemon, syncOwnershipLists, gymDistance, ruleIsExpired, globalRule, reserveRegistration, teamSize, activeRoster, partingShotOptions, rentals, battleRoster, findPokemon, grantIsActive, activeCompositeAccess, activeStatuses, pokemonStatuses, pokemonRules};
});
