(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaTeamBuildValidation = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  // Rule providers must come from the trusted runtime, never a client request.
  const requiredProviders = [
    "battleRosterForPlayer",
    "legalHeldItemOptionsForPlayer",
    "teambuilderSlotAssignedBadgePoints",
    "teambuilderSlotHasPokemon",
    "teambuilderPokemonForSlot",
    "teambuilderRequiredBadgePointsForSlot",
    "teambuilderSlotTierCap",
    "teambuilderSelectedBattleSpecies",
    "battleFormOptionForSlot",
    "pokemonCommittedSpecies",
    "teambuilderBattlePokemonForSlot",
    "teambuilderRuleContextForPokemon",
    "teambuilderEffectiveSlot",
    "currentPokemonRuleStatusByName",
    "controlTokenEffectOptions",
    "pokemonHasActiveStatus",
    "teambuilderSlotTeraAccess",
    "legalMoveOptionsForPokemon",
    "teambuilderAbilityOptionsForPokemon",
    "findPokemonRecord",
    "rangerPermitItemValidation"
  ];
  const partyClauseIds = new Set(['all-out-offense','technical-battle','no-recovery','priority-ban','protect-embargo','item-clause','no-held-items','choice-embargo','open-equipment','berry-season','ability-clause','no-setup','tier-diversity',
    'restricted-division','tier-showcase','natural-league','type-diversity','type-rivalry','type-lock','fresh-faces','old-reliables']);
  function clausesForPokemon(clauses,state,playerId,pokemonId) {
    if(!state?.battlePerkChoices || !pokemonId)return clauses;
    const choices=typeof module==='object'&&module.exports?require('./perk-battle-choices'):globalThis.SagaBattlePerkChoices;
    const ignored=choices.ignoredModifier(state,playerId,pokemonId);
    if(!ignored || !clauses.has(ignored))return clauses;
    const filtered=new Set(clauses);
    filtered.delete(ignored);
    return filtered;
  }
  function activePartyClauses(state,playerId,pokemonId) {
    const gymKey = `${state.series}:G${Number(state.gym)}`;
    const clauses=new Set((state.modifierInstances || []).filter(row =>
      partyClauseIds.has(row.modifierId) && row.gymKey === gymKey && row.status === 'active' && !row.suppressed).map(row => row.modifierId));
    return clausesForPokemon(clauses,state,playerId,pokemonId);
  }

  const key = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function hasAbilityOption(options,selected) {
    const spelling=name=>name.toLowerCase().replace(/’/g,"'");
    return options.some(name=>spelling(name)===spelling(selected));
  }
  const customizationEmbargoMessage=(kind,name)=>kind==='move'
    ? `Move Embargo requires standard access to ${name}.`
    : `Ability Embargo requires a natural Ability. ${name} is unavailable.`;
  function returningPartyRule(state,playerId) {
    const gymKey=`${state?.series}:G${Number(state?.gym)}`;
    const source=state?.modifierInstances?.find(row=>['fresh-faces','old-reliables'].includes(row.modifierId) &&
      row.gymKey===gymKey && row.status==='active' && !row.suppressed);
    if(!source)return null;
    const team=state.battleTeams?.[source.parameters?.previousGymKey]?.[playerId];
    return {modifierId:source.modifierId,previousIds:team?.locked && Array.isArray(team.lockedSlots)
      ? new Set(team.lockedSlots.map(slot=>slot.pokemonRecordId).filter(Boolean)) : null};
  }
  function permanentlyOwned(state,pokemon,playerId) {
    return pokemon?.trainerId===playerId && !['Released','Removed'].includes(pokemon.status) &&
      !pokemon.rental && !pokemon.classLease && !pokemon.temporary && !pokemon.isTemporary && !pokemon.temporaryActive &&
      !pokemon.temporaryGrantId && !pokemon.temporarySourceId &&
      !(state.rosterLoans || []).some(loan=>loan.pokemonId===pokemon.id && loan.status==='active');
  }
  function checkAbilityLicenses(slots,licenses,abilityOptions,exhibition) {
    if (exhibition) {
      const grants=[...(licenses || []),exhibition];
      const assignments=Object.fromEntries(grants.filter(grant=>grant.pokemonId).map(grant=>[grant.holderField,grant.pokemonId]));
      const matched=new Map(), issues=[];
      function assign(request,seen=new Set()) {
        for (const grant of request.grants) {
          if (seen.has(grant)) continue;
          seen.add(grant);
          if (matched.has(grant) && !assign(matched.get(grant),seen)) continue;
          matched.set(grant,request);
          return true;
        }
        return false;
      }
      for (const {slot,index,pokemon,battlePokemon} of slots) {
        const ability=key(slot.ability);
        if (!ability || !pokemon?.id) continue;
        const options={pokemonRecord:pokemon,partySlotIndex:index,inheritanceDonorId:slot.inheritanceDonorId};
        const hasAbility=flags=>abilityOptions(battlePokemon,{...options,...flags}).some(name=>key(name)===ability);
        if (hasAbility({excludeAbilityLicenses:true,excludeAaaExhibition:true}) || !hasAbility({})) continue;
        const candidates=grants.filter(grant=>!grant.pokemonId || grant.pokemonId===pokemon.id).filter(grant=>grant===exhibition
          ? hasAbility({excludeAbilityLicenses:true})
          : key(grant.ability)===ability && hasAbility({excludeAaaExhibition:true}));
        if (!assign({id:pokemon.id,grants:candidates})) {
          const labels=candidates.map(grant=>grant.label).join(' and ');
          issues.push({slot:index,severity:'error',message:`${labels || exhibition.label} allow one eligible Pokémon per Trainer for each grant.`});
        }
      }
      for (const [grant,request] of matched) assignments[grant.holderField]=request.id;
      return {issues,assignments};
    }
    const issues=[];
    const assignments={};
    for(const license of licenses || []) {
      let holder=license.pokemonId;
      for(const {slot,index,pokemon,battlePokemon} of slots) {
        if (key(slot.ability)!==key(license.ability)) continue;
        const options={pokemonRecord:pokemon,partySlotIndex:index,inheritanceDonorId:slot.inheritanceDonorId};
        if (abilityOptions(battlePokemon, {...options,excludeAbilityLicenses:true}).some(name=>key(name)===key(slot.ability))) continue;
        const id=pokemon?.id;
        if (!id || (holder && holder!==id) || !abilityOptions(battlePokemon,options).some(name=>key(name)===key(slot.ability))) {
          issues.push({slot:index,severity:'error',message:`${license.label} allows ${license.ability} on one eligible Pokémon per Trainer.`});
          continue;
        }
        holder=id;
      }
      if (holder) assignments[license.holderField]=holder;
    }
    return {issues,assignments};
  }
  // These direct boosts are missing structured stat changes in the local move catalog.
  const scriptedSetupMoves = new Set(['acupressure','bellydrum','takeheart','victorydance']);
  function isSetupMove(move, moveKey, species, slot, speciesTypes) {
    if (move?.category !== 'Status' || moveKey === 'coaching') return false;
    if (scriptedSetupMoves.has(moveKey)) return true;
    if (['curse','flowershield','rototiller'].includes(moveKey)) {
      const types = (speciesTypes?.(species) || []).map(key);
      const tera = key(slot.teraType);
      if (moveKey === 'curse') return !types.includes('ghost') || Boolean(tera && tera !== 'ghost' && tera !== 'stellar');
      return types.includes('grass') || tera === 'grass';
    }
    return ['User','User And Allies'].includes(move.target) && move.statChanges?.some(change=>Number(change.stages)>0);
  }

  const recoveryMoves=new Set(['recover','healpulse','wish','healingwish','synthesis','swallow','roost','lifedew','rest',
    'morningsun','slackoff','moonlight','softboiled','floralhealing','strengthsap','lunardance','lunarblessing',
    'milkdrink','shoreup','revivalblessing','healorder','junglehealing','aquaring','ingrain']);
  const shieldMoves=new Set(['protect','detect','kingsshield','spikyshield','banefulbunker','obstruct','silktrap',
    'burningbulwark','matblock','maxguard']);
  function moveRestriction(clauses,move,name) {
    const id=key(move?.showdownId || move?.pokeapiKey || name);
    if(clauses.has('no-recovery')&&recoveryMoves.has(id))return 'No Recovery';
    if(clauses.has('priority-ban')&&Number(move?.priority)>0)return 'Priority Ban';
    if(clauses.has('protect-embargo')&&shieldMoves.has(id))return 'Protect Embargo';
    return '';
  }

  const choiceItems=new Set(['choiceband','choicespecs','choicescarf']);
  function heldItemRestriction(clauses,item) {
    if(!item)return '';
    if(clauses.has('no-held-items'))return 'No Held Items';
    if(clauses.has('choice-embargo')&&choiceItems.has(key(item)))return 'Choice Embargo';
    return '';
  }

  // Allocate copies within one proposed party without spending inventory.
  // Old drafts and imports can have missing, stale or repeated inventory IDs.
  function heldItemStock(available) {
    const stock=new Map();
    for(const item of available){
      if(item.source!=='inventory')continue;
      const key=item.name.toLowerCase();
      if(!stock.has(key))stock.set(key,{copies:[],remaining:0,permission:item.copyPermission});
      const entry=stock.get(key);
      const count=Number(item.quantity??1);
      entry.copies.push({id:item.id,count});
      entry.remaining+=count;
    }
    function next(name,preferredId){
      const entry=stock.get(name.toLowerCase());
      return entry?.copies.find(copy=>copy.count>0&&copy.id===preferredId) ||
        entry?.copies.find(copy=>copy.count>0);
    }
    function reserve(slot){
      const entry=stock.get(slot.item.toLowerCase());
      if(!entry)return;
      const copy=next(slot.item,slot.itemInventoryItemId);
      if(!copy)return entry.permission;
      copy.count--;
      entry.remaining--;
      return copy;
    }
    return {stock,next,reserve};
  }

  function heldItemAccess(slots,available,state,optionsForSlot,player) {
    const options=new Map(available.map(item=>[item.name.toLowerCase(),item]));
    const needsEquipment=equipmentPermissionApplies(state);
    const issues=[];
    let borrowedItems=0;
    const restricted=new Map(),heldItemIds={};
    const inventory=heldItemStock(available);
    if(player&&(state.lingeringStatuses||[]).some(e=>e.type==='fully-paralyzed-resource'&&e.targetPlayerId===player.id)){
      const access=typeof module==='object'&&module.exports?require('./fully-paralyzed-access'):globalThis.SagaFullyParalyzedAccess;
      for(const item of player.inventory||[]){
        if(String(item.type).toUpperCase()!=='ITEM'||!item.name)continue;
        if(access.availableQuantity(state,player.id,item)<Number(item.quantity??1))restricted.set(item.name.toLowerCase(),true);
      }
    }
    for(const {slot,index,forcedItem} of slots){
      if(!slot.item||slot.item===forcedItem)continue;
      let option=options.get(slot.item.toLowerCase());
      if(!option && optionsForSlot && state?.battlePerkChoices && slot.pokemonRecordId &&
        (state.modifierInstances||[]).some(row=>['no-held-items','choice-embargo'].includes(row.modifierId)))
        option=optionsForSlot(slot).find(item=>item.name.toLowerCase()===slot.item.toLowerCase());
      const itemName=slot.item.toLowerCase();
      if(option?.source==='inventory'||(!option&&restricted.has(itemName))){
        const blocked=restricted.has(itemName)&&slot.itemInventoryItemId&&
          player.inventory.some(i=>i.id===slot.itemInventoryItemId)&&
          !inventory.stock.get(itemName)?.copies.some(i=>i.id===slot.itemInventoryItemId);
        const copy=blocked?option?.copyPermission:inventory.reserve(slot);
        if(copy)heldItemIds[index]=copy.id;
        else issues.push({slot:index,severity:'error',message:restricted.has(itemName)
          ?'Fully Paralyzed prevents use of this held Item copy.'
          :`No copies of ${slot.item} left for slot ${index+1}. Remove it from another Pokémon or choose a different item.`});
        continue;
      }
      if(optionsForSlot && ['mega-specialist','z-move-specialist','gimmick-guy','ranger-permit'].includes(option?.source))
        option=optionsForSlot(slot).find(item=>item.name.toLowerCase()===slot.item.toLowerCase());
      if(!option){
        const temporary=needsEquipment||/ Berry$/i.test(slot.item)||/^(competitive-battler|perk:gimmick-guy|open-equipment|berry-season|berry-access|type-package)(:|$)/.test(slot.itemInventoryItemId||'');
        const message=temporary?`${slot.item} requires current held-item permission.`:`${slot.item} is not in this player's item inventory.`;
        issues.push({slot:index,severity:'error',message});
      }else if(option.source==='open-equipment'&&++borrowedItems>1){
        issues.push({slot:index,severity:'error',message:'Open Equipment covers one held item on one Party Pokémon.'});
      }
    }
    return {issues,borrowedItems,heldItemIds};
  }

  function equipmentPermissionApplies(state,id='open-equipment') {
    const gymKey=`${state.series}:G${Number(state.gym)}`;
    return (state.modifierInstances||[]).some(row=>row.modifierId===id&&row.gymKey===gymKey&&
      (row.status==='expired'||row.status==='active'&&!row.suppressed));
  }

  function venomSealTypes(state) {
    const gymKey=`${state?.series}:G${Number(state?.gym)}`;
    return (state?.venomSeals||[]).filter(row=>row.gymKey===gymKey).map(row=>row.type);
  }

  function partyModifierIssues(clauses, slots, moveData, {battleTierForSpecies, speciesTypes, naturalTierForPlayer, tierIndex, playerId, state} = {}) {
    const offense = clauses.has('all-out-offense'), technical = clauses.has('technical-battle');
    const noItems = clauses.has('no-held-items'), choiceEmbargo = clauses.has('choice-embargo');
    const uniqueItems = clauses.has('item-clause') && !clauses.has('no-held-items');
    const uniqueAbilities = clauses.has('ability-clause'), noSetup = clauses.has('no-setup'), diversity = clauses.has('tier-diversity');
    const division = clauses.has('restricted-division'), showcase = clauses.has('tier-showcase'), league = clauses.has('natural-league');
    const typeDiversity = clauses.has('type-diversity'), rivalry = clauses.has('type-rivalry'), typeLock = clauses.has('type-lock');
    const returning = clauses.has('fresh-faces') || clauses.has('old-reliables');
    const compareNatural = division || showcase || league;
    const restrictedMoves=clauses.has('no-recovery')||clauses.has('priority-ban')||clauses.has('protect-embargo');
    const sealed = venomSealTypes(state);
    if (!restrictedMoves && !noItems && !choiceEmbargo && !offense && !technical && !uniqueItems && !uniqueAbilities && !noSetup && !diversity && !compareNatural && !typeDiversity && !rivalry && !typeLock && !returning && !sealed.length) return [];
    const naturalTier = compareNatural ? naturalTierForPlayer(playerId) : '';
    const naturalIndex = compareNatural ? tierIndex(naturalTier) : -1;
    const gymKey=`${state?.series}:G${Number(state?.gym)}`;
    const list=typeLock?state?.modifierInstances?.find(row=>row.modifierId==='type-lock'&&row.gymKey===gymKey&&row.status==='active'&&!row.suppressed)?.parameters?.types:null;
    const permittedTypes=Array.isArray(list)&&list.length===9&&new Set(list).size===9?new Set(list):null;
    const issues = [], firstHolder = new Map(), firstAbility = new Map(), tiers = new Set(), types = new Set();
    let aboveNatural = 0, atNatural = 0;
    for (const {slot, index, name, pokemon} of slots) {
      const local=clausesForPokemon(clauses,state,playerId,pokemon?.id || slot.pokemonRecordId);
      const issue = message => issues.push({slot:index,severity:'error',message});
      if (typeDiversity || rivalry || typeLock || sealed.length) {
        const typing = speciesTypes?.(name) || [];
        if (!typing.length) issue(`The Types for ${name} could not be verified.`);
        typing.forEach(type=>types.add(type));
        if(local.has('type-lock')&&permittedTypes&&!typing.some(type=>permittedTypes.has(type)))issue(`Type Lock requires ${name} to have one of the nine rolled Types.`);
        const sealedType=typing.find(type=>sealed.includes(type));
        if(sealedType)issue(`Venom Seal prevents ${name} from being brought because it is ${sealedType}-type.`);
      }
      if (offense || technical || noSetup || restrictedMoves) {
        const damaging = new Set();
        const checked = new Set();
        for (const moveName of (slot.moves || []).filter(Boolean)) {
          const move = moveData(moveName);
          const moveKey = key(move?.showdownId || move?.pokeapiKey || moveName);
          if (checked.has(moveKey)) continue;
          checked.add(moveKey);
          const restriction=restrictedMoves&&moveRestriction(local,move,moveName);
          if(restriction)issue(restriction+' prohibits '+moveName+' on '+name+'.');
          if (local.has('no-setup') && isSetupMove(move,moveKey,name,slot,speciesTypes)) issue(`No Setup prohibits ${moveName} on ${name}.`);
          if (!['physical','special'].includes(String(move?.category || '').toLowerCase())) continue;
          damaging.add(moveKey);
          if (local.has('technical-battle') && Number(move.power) > 90) {
            issue(`Technical Battle prohibits ${moveName} (${move.power} Base Power).`);
          }
        }
        if (local.has('all-out-offense') && damaging.size < 2) issue(`All-Out Offense requires at least 2 different damaging moves for ${name}.`);
      }
      const heldItem = key(slot.item);
      const itemRestriction=heldItemRestriction(local,slot.item);
      if(itemRestriction)issue(`${itemRestriction} prohibits ${slot.item} on ${name}.`);
      const itemKey = uniqueItems && local.has('item-clause') && heldItem;
      if (itemKey) {
        if (firstHolder.has(itemKey)) issue(`Item Clause allows only one copy of ${slot.item}. ${firstHolder.get(itemKey)} already holds it.`);
        else firstHolder.set(itemKey, name);
      }
      if (local.has('ability-clause')) {
        const abilityKey = key(slot.ability);
        if (!abilityKey) issue(`Choose an Ability for ${name} so Ability Clause can be checked.`);
        else if (firstAbility.has(abilityKey)) issue(`Ability Clause allows only one Pokémon with ${slot.ability}. ${firstAbility.get(abilityKey)} already has it.`);
        else firstAbility.set(abilityKey,name);
      }
      if (diversity || compareNatural) {
        const tier = battleTierForSpecies(name);
        if (tier) tiers.add(tier);
        if (compareNatural) {
          const rank = tierIndex(tier);
          if (rank===naturalIndex && rank>=0) atNatural++;
          if (local.has('natural-league') && rank<0) issue(`Natural League requires a verified Battle Tier for ${name}.`);
          if (rank>naturalIndex) {
            if(local.has('restricted-division'))aboveNatural++;
            if (local.has('natural-league')) issue(`Natural League requires ${naturalTier} or lower. ${name} is above that tier.`);
            if (local.has('restricted-division') && aboveNatural>2) issue(`Restricted Division allows only 2 Party Pokémon above ${naturalTier}.`);
          }
        }
      }
    }
    if (diversity && slots.length && tiers.size < 3) {
      issues.push({slot:slots[0].index,severity:'error',message:`Tier Diversity requires at least 3 different Battle Tiers. This Party has ${tiers.size}.`});
    }
    if (showcase && slots.length && atNatural<2) {
      issues.push({slot:slots[0].index,severity:'error',message:`Tier Showcase requires at least 2 Party Pokémon at ${naturalTier}. This Party has ${atNatural}.`});
    }
    if (typeDiversity && slots.length && types.size < 8) {
      issues.push({slot:slots[0].index,severity:'error',message:`Type Diversity requires 8 distinct Types. This Party has ${types.size}.`});
    }
    if(typeLock&&!permittedTypes&&slots.length)issues.push({slot:slots[0].index,severity:'error',message:'Type Lock needs nine valid rolled Types.'});
    if (rivalry && slots.length) {
      const rolled = state?.modifierInstances?.find(row=>row.modifierId==='type-rivalry' && row.gymKey===gymKey &&
        row.status==='active' && !row.suppressed)?.parameters?.types;
      if (!Array.isArray(rolled) || rolled.length!==2 || new Set(rolled).size!==2) {
        issues.push({slot:slots[0].index,severity:'error',message:'Type Rivalry needs two valid rolled Types.'});
      } else {
        const missing = rolled.filter(type=>!types.has(type));
        if (missing.length) {
          issues.push({slot:slots[0].index,severity:'error',message:`Type Rivalry requires both ${rolled.join(' and ')}. Missing ${missing.join(' and ')}.`});
        }
      }
    }
    if (returning && slots.length) {
      const rule=returningPartyRule(state,playerId),fresh=clauses.has('fresh-faces');
      const label=fresh?'Fresh Faces':'Old Reliables';
      if(!rule?.previousIds?.size){
        issues.push({slot:slots[0].index,severity:'error',message:`${label} requires a verified previous Battle Party.`});
      } else {
        const count=new Set(slots.filter(({pokemon})=>rule.previousIds.has(pokemon?.id) &&
          (fresh ? clausesForPokemon(clauses,state,playerId,pokemon.id).has('fresh-faces') : permanentlyOwned(state,pokemon,playerId))).map(({pokemon})=>pokemon.id)).size;
        if(fresh?count>2:count<3){
          const requirement=fresh?'allows at most 2':'requires at least 3';
          issues.push({slot:slots[0].index,severity:'error',message:`${label} ${requirement} returning Pokémon. This Party has ${count}.`});
        }
      }
    }
    return issues;
  }

  // Only the party check ignores this source. Keep the actual restriction for other effects and undo.
  function partyBattleLegality(state,effects,pokemon,species,options,pendingListId) {
    let sourceId=pendingListId;
    if(!sourceId && state.battlePerkChoices && pokemon?.id){
      const choices=typeof module==='object'&&module.exports?require('./perk-battle-choices'):globalThis.SagaBattlePerkChoices;
      const ignored=choices.ignoredInstance(state,pokemon.trainerId,pokemon.id);
      if(ignored?.modifierId==='restricted-list')sourceId=ignored.id||ignored.instanceId;
    }
    if(sourceId){
      const lingeringStatuses=(state.lingeringStatuses||[]).filter(row=>!(row.type==='instance-restrict' &&
        row.sourceEffectId===sourceId && row.payload?.restrictedList && row.targetPokemonId===pokemon.id));
      state={...state,lingeringStatuses};
    }
    return effects.battleLegality(state,pokemon,species,options);
  }
  function battleSpeciesRestrictions(context,pokemon,battleSpeciesName,databaseCandidate=false,pendingListId) {
    const {state,controlTokenEffects,currentPokemonRuleStatusByName,controlTokenEffectOptions,pokemonHasActiveStatus}=context;
    const ruleStatus = currentPokemonRuleStatusByName(battleSpeciesName);
    const structuredLegality = !databaseCandidate && controlTokenEffects?.battleLegality
      ? partyBattleLegality(state,controlTokenEffects,pokemon,battleSpeciesName,controlTokenEffectOptions(),pendingListId)
      : null;
    const hasStructuredBan = !databaseCandidate && Boolean(controlTokenEffects?.activeSpeciesStatuses(state, battleSpeciesName, "ban", controlTokenEffectOptions()).length);
    const hasStructuredRestrict = !databaseCandidate && Boolean(controlTokenEffects?.activeSpeciesStatuses(state, battleSpeciesName, "restrict", controlTokenEffectOptions()).length);
    const banned = !controlTokenEffects?.pokemonHasVeteranProtection?.(state,pokemon) && !controlTokenEffects?.banListSuspended?.(state) && (structuredLegality?.banned
      || ((!databaseCandidate && pokemonHasActiveStatus(pokemon.id, "ban")) || (ruleStatus === "Banned" && !hasStructuredBan)));
    const restricted = structuredLegality?.restricted
      || ((!databaseCandidate && pokemonHasActiveStatus(pokemon.id, "restrict")) || (ruleStatus === "Restricted" && !hasStructuredRestrict));
    return {banned,restricted};
  }
  function stoneAllocation(evs,rules){
    if(rules.noEvs)return 0;
    const base=510+rules.evCapBonuses.reduce((n,b)=>n+Number(b.amount||0),0);
    const total=['hp','atk','def','spa','spd','spe'].reduce((n,k)=>n+Math.max(0,Math.round((Number(evs?.[k])||0)/4)*4),0);
    return Math.max(0,total-base);
  }
  function validate(build, playerId, context, borrowedSlots) {
    if (!context || !context.state || requiredProviders.some(name => typeof context[name] !== "function")
        || typeof context.controlTokenEffects?.battleLegality !== "function"
        || typeof context.controlTokenEffects?.activeSpeciesStatuses !== "function"
        || typeof context.tokenControlController?.validateDraftArenaTrapRequirements !== "function") {
      throw new Error("Team validation requires the complete trusted rule context.");
    }
    const {state, controlTokenEffects, tokenControlController, battleRosterForPlayer, legalHeldItemOptionsForPlayer, teambuilderSlotAssignedBadgePoints, teambuilderSlotHasPokemon, teambuilderPokemonForSlot, teambuilderRequiredBadgePointsForSlot, teambuilderSlotTierCap, teambuilderSelectedBattleSpecies, battleFormOptionForSlot, pokemonCommittedSpecies, teambuilderBattlePokemonForSlot, teambuilderRuleContextForPokemon, teambuilderEffectiveSlot, currentPokemonRuleStatusByName, controlTokenEffectOptions, pokemonHasActiveStatus, teambuilderSlotTeraAccess, legalMoveOptionsForPokemon, teambuilderAbilityOptionsForPokemon, findPokemonRecord, rangerPermitItemValidation} = context;

    const player = state.players.find((entry) => entry.id === playerId);
    if (!player) return { valid: false, issues: [{slot:0,severity:"error",message:"Affected player could not be found."}] };
    const activeRoster = battleRosterForPlayer(player.id);
    const ownedPokemonIds = new Set(activeRoster.map((pokemon) => pokemon.id));
    const issues = [...(context.formatInheritanceErrors?.(build,playerId)||[]),...(context.formatTeamErrors?.(build,playerId)||[])];
    let smuggledCount=0;
    if(state.battlePerkChoices){
      const testing=typeof module==='object'&&module.exports?require('./limit-testing'):globalThis.SagaLimitTesting;
      const error=testing.slotError(state,playerId,build.slots);
      if(error)issues.push({slot:0,severity:'error',message:error});
    }
    const clauses = context.deferPartyModifiers?.(playerId) ? new Set() : activePartyClauses(state);
    const partyPoolSize=(build?.slots || []).filter(teambuilderSlotHasPokemon).length;
    const partySlots = [];
    const stoneSlots=[];
    const previousTrail=(state.rosterAcquisitions||[]).some(r=>r.playerId===playerId&&r.hikerInstance);
    const usedPokemon = new Set();
    const availableBadgePoints = (typeof module==='object' && module.exports ? require('./perk-runtime') : globalThis.SagaPerkRuntime).effectiveBadgePoints(state,player);
    const assignedBadgePoints = (build?.slots || []).reduce((total, slot) => total + teambuilderSlotAssignedBadgePoints(slot), 0);
    if (assignedBadgePoints > availableBadgePoints) {
      issues.push({
        slot: 0,
        severity: "error",
        message: `This battle party needs ${assignedBadgePoints} Badge Points, but ${availableBadgePoints} are available.`
      });
    }
    (build?.slots || []).forEach((slot, index) => {
      if (!teambuilderSlotHasPokemon(slot)) return;
      const pokemon = teambuilderPokemonForSlot(slot, player.id);
      const databaseCandidate = Boolean(pokemon?.databaseCandidate);
      if (databaseCandidate) {
        issues.push({
          slot: index,
          severity: "error",
          message: `${pokemon.name} is a database candidate with no Active Roster record or implemented access grant.`
        });
      } else {
        const rosterRules=typeof module==='object'&&module.exports?require('./team-rule-context'):globalThis.SagaTeamRuleContext;
        if(rosterRules.retired(state,slot.pokemonRecordId))issues.push({slot:index,severity:'error',message:'Forced Retirement prevents this Pokémon from battling this Gym.'});
        if (!ownedPokemonIds.has(slot.pokemonRecordId)) issues.push({ slot: index, severity: "error", message: "Pokemon is not on this player's active roster." });
        if (usedPokemon.has(slot.pokemonRecordId)) issues.push({ slot: index, severity: "error", message: "Pokemon is already used in this draft." });
        usedPokemon.add(slot.pokemonRecordId);
      }
      if (!pokemon) {
        issues.push({ slot: index, severity: "error", message: "Pokemon record could not be found." });
        return;
      }
      if (teambuilderSlotAssignedBadgePoints(slot) < teambuilderRequiredBadgePointsForSlot(slot, build?.gym || state.gym)) {
        issues.push({ slot: index, severity: "error", message: "Assigned Badges do not cover this Pokemon's current Badge requirement." });
      }
      const slotTierCap = teambuilderSlotTierCap(slot, build?.gym || state.gym);
      const selectedBattleSpecies = teambuilderSelectedBattleSpecies(slot, pokemon);
      const battleFormOption = battleFormOptionForSlot(slot, pokemon, { slotTierCap, gym: build?.gym || state.gym });
      if (!battleFormOption) {
        issues.push({ slot: index, severity: "error", message: `${selectedBattleSpecies || "Selected battle form"} is not reachable from ${pokemonCommittedSpecies(pokemon)}.` });
      } else if (!battleFormOption.isLegal) {
        battleFormOption.illegalReasons.forEach((message) => issues.push({ slot: index, severity: "error", message }));
      }
      const battlePokemon = teambuilderBattlePokemonForSlot(slot, pokemon);
      const rules = teambuilderRuleContextForPokemon(pokemon);
      if (rules.forcedItemConflict) issues.push({slot:index,severity:"error",message:"Conflicting held-item Curses must be resolved before this Pokemon can be submitted."});
      const effectiveSlot = teambuilderEffectiveSlot(slot, pokemon);
      if(previousTrail&&!rules.stonePool&&stoneAllocation(effectiveSlot.evs,rules)>0)
        issues.push({slot:index,severity:'error',message:'The Stone EV Pool is unavailable. Reallocate excess EVs before Team Lock.'});
      if(rules.stonePool&&!rules.noEvs){
        const limit=252+rules.evCapBonuses.filter(b=>!b.totalOnly).reduce((n,b)=>n+Number(b.amount||0),0);
        if(['hp','atk','def','spa','spd','spe'].some(k=>Number(slot.evs?.[k])>limit))
          issues.push({slot:index,severity:'error',message:'The Stone EV Pool cannot raise the per-stat EV limit.'});
        const used=stoneAllocation(effectiveSlot.evs,rules);
        if(used)stoneSlots.push({index,used,capacity:rules.stonePool.amount});
      }
      partySlots.push({slot:effectiveSlot,index,name:battlePokemon?.name || pokemon.name,pokemon,battlePokemon:battlePokemon || pokemon,forcedItem:rules.forcedItem});
      const battleSpeciesName = battlePokemon?.name || pokemon.name;
      const {banned,restricted}=battleSpeciesRestrictions(context,pokemon,battleSpeciesName,databaseCandidate);
      const paralysis=typeof module==='object'&&module.exports?require('./fully-paralyzed-access'):globalThis.SagaFullyParalyzedAccess;
      const roster=typeof module==='object'&&module.exports?require('./team-rule-context'):globalThis.SagaTeamRuleContext;
      if(!databaseCandidate && roster.sharedTechniqueIds(state,playerId).includes(pokemon.id))
        issues.push({slot:index,severity:'error',message:'Shared Technique donors cannot join the battle team.'});
      if(!databaseCandidate&&paralysis.preventsFielding(state,pokemon)){
        issues.push({slot:index,severity:'error',message:'Fully Paralyzed prevents this Pokémon from being fielded this Gym.'});
      }
      if (banned) {
        issues.push({ slot: index, severity: "error", message: "Pokemon is currently banned." });
      }
      if (restricted && !rules.restrictImmune) {
        issues.push({ slot: index, severity: "error", message: "Pokemon is currently restricted." });
      }
      if (rules.cannotBattle) {
        issues.push({ slot: index, severity: "error", message: "Redline Training prevents this Pokémon from battling this Gym." });
      }
      const selectedMoveCount = (slot.moves || []).filter(Boolean).length;
      if (selectedMoveCount > rules.maxMoves) {
        issues.push({ slot: index, severity: "error", message: `An active effect limits this Pokemon to ${rules.maxMoves} moves.` });
      }
      const teraAccess = teambuilderSlotTeraAccess(player, slot, build);
      if (slot.teraType && !teraAccess.ok) {
        issues.push({ slot: index, severity: "error", message: `${slot.teraType} Tera Type is not currently accessible for this player.` });
      }
      const moveOptions = legalMoveOptionsForPokemon(battlePokemon || pokemon, player, { pokemonRecord: pokemon, heldSlot:effectiveSlot, partySlotIndex:index, partyPoolSize, inheritanceDonorId:slot.inheritanceDonorId });
      for(const name of effectiveSlot.moves||[]){
        if(name&&moveOptions.some(m=>m.smuggledTechnique&&m.name.toLowerCase()===name.toLowerCase())&&++smuggledCount>1)
          issues.push({slot:index,severity:'error',message:'Smuggled Technique grants one otherwise-unavailable Move across your party.'});
      }
      const trainingIssue=trainingMoveIssue(effectiveSlot.moves,moveOptions);
      if(trainingIssue)issues.push({slot:index,severity:'error',message:trainingIssue});
      const legalMoves = new Set(moveOptions.map(move => move.name.toLowerCase()));
      const bannedMoves = new Set(rules.bannedMoveNames.map((move) => move.toLowerCase()));
      const blockedNames = new Set(rules.blockedItemOrMoveNames.map((name) => name.toLowerCase()));
      const usedMoves = new Set();
      (effectiveSlot.moves || []).forEach((move) => {
        const moveKey = String(move || "").toLowerCase();
        if (!moveKey) return;
        if (usedMoves.has(moveKey)) issues.push({ slot: index, severity: "warning", message: `${move} is selected more than once.` });
        usedMoves.add(moveKey);
        if (!legalMoves.has(moveKey)) issues.push({ slot: index, severity: "error", message: context.customizationEmbargo?.('move',pokemon) ? customizationEmbargoMessage('move',move) : `${move} is not available from natural moves, compatible owned TMs, buffs, or class/manual grants.` });
        if (bannedMoves.has(moveKey)) issues.push({ slot: index, severity: "error", message: `${move} is unavailable because of Move Deleter.` });
        if (blockedNames.has(moveKey)) issues.push({ slot: index, severity: "error", message: `${move} is blocked by Knock Off Curse.` });
      });
      const abilityOptions = teambuilderAbilityOptionsForPokemon(battlePokemon || pokemon, { pokemonRecord: pokemon, partySlotIndex:index, inheritanceDonorId:slot.inheritanceDonorId });
      if (slot.ability && !hasAbilityOption(abilityOptions,slot.ability)) {
        issues.push({ slot: index, severity: "error", message: context.customizationEmbargo?.('ability',pokemon) ? customizationEmbargoMessage('ability',slot.ability) :
          rules.naturalAbilitiesOnly ? `Ability Seal requires a natural Ability; ${slot.ability} is unavailable.` : `${slot.ability} is not in this Pokemon's current ability list.` });
      }
      if (rules.forcedAbility && !slot.ability)
        issues.push({slot:index,severity:'error',message:`Ability Hex requires ${rules.forcedAbility}.`});
      if (effectiveSlot.item && rules.cannotHoldItem) issues.push({ slot: index, severity: "error", message: "Item Burial prevents this Pokemon from holding an Item." });
      if (effectiveSlot.item && blockedNames.has(effectiveSlot.item.toLowerCase())) {
        issues.push({ slot: index, severity: "error", message: `${effectiveSlot.item} is blocked by Knock Off Curse.` });
      }
      if (rules.buffsNegated) issues.push({ slot: index, severity: "warning", message: "Haze Curse is negating this Pokemon's buffs." });
      if (rules.devolved) issues.push({ slot: index, severity: "warning", message: "Devolve is active for this Pokemon." });
      if (rules.revealSetIfBrought) issues.push({ slot: index, severity: "warning", message: "Foresight will reveal this set to the Foresight Curse user if brought." });
    });
    // Set repair can only edit affected slots. Flag every contributor so the
    // result does not depend on which slot happened to cross the limit last.
    const stoneUsed=stoneSlots.reduce((sum,row)=>sum+row.used,0);
    for(const {index,capacity} of stoneSlots)if(stoneUsed>capacity)
      issues.push({slot:index,severity:'error',message:'Reallocate EVs before Team Lock. The party uses '+stoneUsed+' of '+capacity+' shared Stone EV Pool points.'});
    if(state.battlePerkChoices){
      const choices=typeof module==='object'&&module.exports?require('./perk-battle-choices'):globalThis.SagaBattlePerkChoices;
      const fresh=choices.freshChoice(state,playerId);
      if(fresh&&!partySlots.some(row=>row.pokemon.id===fresh.pokemonIds[0]&&row.slot.moves?.includes(fresh.move)))
        issues.push({slot:0,severity:'error',message:'Fresh Blood requires '+fresh.pokemonName+' with '+fresh.move+' in the registered Party.'});
    }
    issues.push(...partyModifierIssues(clauses,partySlots,context.teambuilderMoveData,{...context,playerId}));
    const ownedSlots=borrowedSlots?.size?partySlots.filter(row=>!borrowedSlots.has(row.index)):partySlots;
    const held=heldItemAccess(ownedSlots,legalHeldItemOptionsForPlayer(player),state,slot=>legalHeldItemOptionsForPlayer(player,slot),player);
    issues.push(...held.issues);
    const eligibleSlots=partySlots.filter(({pokemon})=>!context.customizationEmbargo?.('ability',pokemon));
    const licenses=checkAbilityLicenses(eligibleSlots,eligibleSlots.length?context.abilityLicensesForPlayer?.(playerId):[],teambuilderAbilityOptionsForPokemon,
      eligibleSlots.length?context.aaaExhibitionForPlayer?.(playerId):null);
    issues.push(...licenses.issues);
    const arenaTrapValidation = tokenControlController?.validateDraftArenaTrapRequirements
      ? tokenControlController.validateDraftArenaTrapRequirements(state, player.id, [...usedPokemon], controlTokenEffectOptions())
      : { valid: true, missingPokemonIds: [] };
    const audit = (state.modifierInstances || []).find(row => row.modifierId === 'roster-audit' && row.status === 'active' &&
      !row.suppressed && row.gymKey === `${state.series}:G${state.gym}`);
    const marks = audit?.parameters?.markedByPlayerId?.[playerId] || [];
    if (marks.length && !marks.some(id => usedPokemon.has(id))) {
      const names = marks.map(id => findPokemonRecord(id)?.name).filter(Boolean);
      issues.push({slot:0,severity:'error',message:`Roster Audit requires a marked Pokémon in this Party${names.length ? ' ('+names.join(', ')+')' : ''}.`});
    }
    const firstRepairSlot = Math.max(0, (build?.slots || []).findIndex((slot) => !teambuilderSlotHasPokemon(slot)));
    (arenaTrapValidation.errors || []).forEach((message) => {
      if (issues.some((issue) => issue.message === message)) return;
      const missingId = (arenaTrapValidation.missingPokemonIds || []).find((pokemonId) => message.includes(findPokemonRecord(pokemonId)?.name || "\0"));
      const missingSlot = missingId ? (build?.slots || []).findIndex((slot) => slot.pokemonRecordId === missingId) : -1;
      issues.push({
        slot: missingSlot >= 0 ? missingSlot : firstRepairSlot,
        severity: "error",
        message
      });
    });
    issues.push(...rangerPermitItemValidation(player, build, held.borrowedItems));
    return { valid: !issues.some((issue) => issue.severity === "error"), issues,
      ...(Object.keys(held.heldItemIds).length ? {heldItemIds:held.heldItemIds} : {}),
      ...(Object.keys(licenses.assignments).length ? {abilityLicenseAssignments:licenses.assignments} : {}) };

  }
  function ruleContext({statuses = [], globalMoveRestrictionStatuses = [], rawBuffs = [], activeEffectBuffs = []} = {}) {
    const payloads = [...statuses, ...globalMoveRestrictionStatuses].map((status) => status.payload || {});
    const buffsNegated = payloads.some((payload) => payload.negateBuffs);
    const buffs = buffsNegated ? [] : rawBuffs;
    const effectBuffs = buffsNegated ? activeEffectBuffs.filter(buff => buff.type === "badgeReduction" || (buff.type === "levelBonus" && Number(buff.amount) < 0)) : activeEffectBuffs;
    const restrictImmune = payloads.some((payload) => payload.restrictImmune)
      || buffs.some((buff) => /restrict immune/i.test(buff));
    const evCapBonuses = effectBuffs
      .filter((buff) => buff.type === "evCapBonus")
      .map((buff) => ({ id: buff.id, label: buff.label || `EV Cap +${Number(buff.amount || 0)}`, amount: Number(buff.amount || 0), ...(buff.totalOnly ? {totalOnly: true} : {}) }));
    const structuredEvLabels = new Set(evCapBonuses.map((entry) => entry.label.toLowerCase()));
    buffs.forEach((buff) => {
      const match = buff.match(/EV\s*Cap\s*\+(\d+)/i);
      if (match && !structuredEvLabels.has(buff.toLowerCase())) evCapBonuses.push({ label: buff, amount: Number(match[1] || 0) });
    });
    const levelBonuses = activeEffectBuffs.filter(buff => !buffsNegated || Number(buff.amount) < 0)
      .filter((buff) => buff.type === "levelBonus")
      .map((buff) => ({ id: buff.id, label: buff.label || `+${Number(buff.amount || 0)} Levels`, amount: Number(buff.amount || 0) }));
    const structuredLevelLabels = new Set(levelBonuses.map((entry) => entry.label.toLowerCase()));
    rawBuffs.forEach((buff) => {
      const match = buff.match(/^([+-]\d+)\s+Levels?$/i);
      if (buffsNegated && Number(match?.[1]) >= 0) return;
      if (match && !structuredLevelLabels.has(buff.toLowerCase())) levelBonuses.push({ label: buff, amount: Number(match[1] || 0) });
    });
    // Invert the effective view once; never rewrite permanent or timed grants.
    if (payloads.some(payload => payload.invertLevels)) {
      for (const bonus of levelBonuses) {
        bonus.amount = -bonus.amount;
        bonus.label = `${bonus.amount > 0 ? "+" : ""}${bonus.amount} Levels (Inverse Candy)`;
      }
    }
    const maxMoves = payloads.reduce((lowest, payload) => {
      const value = Number(payload.maxMoves || 0);
      return value > 0 ? Math.min(lowest, value) : lowest;
    }, 4);
    return {
      statuses,
      rawBuffs,
      buffs,
      effectBuffs,
      buffsNegated,
      evCapBonuses,
      levelBonuses,
      restrictImmune,
      forcedItem: payloads.find((payload) => payload.forcedItem)?.forcedItem || "",
      forcedAbility: payloads.find((payload) => payload.forcedAbility)?.forcedAbility || "",
      forcedItemConflict: statuses.filter(status => status.payload?.forcedItem).length > 1,
      badgeRequirementIncrease: payloads.reduce((sum, payload) => sum + Math.max(0, Number(payload.badgeRequirementIncrease || 0)), 0),
      naturalAbilitiesOnly: payloads.some((payload) => payload.naturalAbilitiesOnly),
      cannotHoldItem: payloads.some((payload) => payload.cannotHoldItem),
      maxMoves: Math.max(0, Math.min(4, maxMoves)),
      noEvs: payloads.some((payload) => payload.noEvs),
      noIvs: payloads.some((payload) => payload.noIvs),
      neutralNature: payloads.some((payload) => payload.neutralNature),
      bannedMoveNames: payloads.map((payload) => payload.moveName).filter(Boolean),
      blockedItemOrMoveNames: payloads.map((payload) => payload.targetItemOrMoveName).filter(Boolean),
      devolved: payloads.some((payload) => payload.devolved),
      revealSetIfBrought: payloads.some((payload) => payload.revealSetIfBrought)
    };

  }
  function trainingMoveIssue(selected,options) {
    const names=new Set((selected||[]).map(move=>String(move||'').toLowerCase()));
    const picked=options.filter(move=>names.has(move.name.toLowerCase()));
    const sketch=picked.filter(move=>move.sourceLabel==='Sketch Training');
    if(sketch.length>1)return 'Sketch Training grants one otherwise-unavailable move.';
    const research=picked.filter(move=>move.sourceLabel==='Graduate Research');
    // Use the spare Sketch slot for one move that qualifies for either grant.
    const capacity=(!sketch.length&&research.some(move=>move.sketchTrainingAlternative))?2:1;
    return research.length>capacity?'Graduate Research grants one extra move in the first slot.':'';
  }
  function tooManyGraduateMoves(selected,options) {
    return trainingMoveIssue(selected,options).startsWith('Graduate Research');
  }
  return { validate, stoneAllocation, hasAbilityOption, trainingMoveIssue, tooManyGraduateMoves, partyBattleLegality, battleSpeciesRestrictions, moveRestriction, heldItemRestriction, heldItemAccess, heldItemStock, equipmentPermissionApplies, ruleContext, activePartyClauses, partyModifierIssues, venomSealTypes, returningPartyRule, permanentlyOwned, checkAbilityLicenses,
    customizationEmbargoMessage, isPartyClause:id=>partyClauseIds.has(id), requiredProviders: Object.freeze(requiredProviders) };
});
