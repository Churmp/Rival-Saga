(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaTeamPermissionRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  const weatherOptions = Object.freeze({Rain:'Drizzle',Sun:'Drought',Sand:'Sand Stream',Snow:'Snow Warning'});
  const abilityLicenseRules = Object.freeze({
    'weather-license':Object.freeze({parameter:'weather',holderField:'weatherLicensePokemonId',label:'Weather License',options:weatherOptions}),
    'terrain-license':Object.freeze({parameter:'terrain',holderField:'terrainLicensePokemonId',label:'Terrain License',
      options:Object.freeze({Electric:'Electric Surge',Psychic:'Psychic Surge',Grassy:'Grassy Surge',Misty:'Misty Surge'})})
  });
  const fieldAbilities=Object.freeze({
    ...weatherOptions,
    ...Object.fromEntries(Object.entries(abilityLicenseRules['terrain-license'].options).map(([terrain,ability])=>[terrain+' Terrain',ability]))
  });
  function activeModifier(state,id) {
    return (state.modifierInstances || []).find(row=>row.modifierId===id && row.gymKey===`${state.series}:G${Number(state.gym)}` &&
      row.status==='active' && !row.suppressed);
  }
  function appliesToRecord(state,id,playerId,pokemonId) {
    if(!activeModifier(state,id))return false;
    if(!state.battlePerkChoices || !pokemonId)return true;
    const choices=typeof module==='object'&&module.exports?require('./perk-battle-choices'):globalThis.SagaBattlePerkChoices;
    return choices.ignoredModifier(state,playerId,pokemonId)!==id;
  }
  const appliesToPokemon=(state,id,pokemon)=>appliesToRecord(state,id,pokemon?.trainerId,pokemon?.id);
  const appliesToSlot=(state,id,player,slot)=>appliesToRecord(state,id,player?.id,slot?.pokemonRecordId);
  function abilityLicenses(state,playerId) {
    return Object.entries(abilityLicenseRules).flatMap(([id,rule])=>{
      const modifier=activeModifier(state,id);
      const roll=modifier?.parameters?.[rule.parameter];
      if (!Object.hasOwn(rule.options,roll)) return [];
      const team=state.battleTeams?.[modifier.gymKey]?.[playerId];
      return [{...rule,ability:rule.options[roll],pokemonId:team?.[rule.holderField] || ''}];
    });
  }
  function weatherLicense(state,playerId) {
    const license=abilityLicenses(state,playerId).find(rule=>rule.parameter==='weather');
    return license ? {ability:license.ability,pokemonId:license.pokemonId} : null;
  }
  function aaaExhibition(state,playerId) {
    const modifier=activeModifier(state,'aaa-exhibition');
    if (!modifier) return null;
    const holderField='aaaExhibitionPokemonId';
    return {label:'AAA Exhibition',holderField,pokemonId:state.battleTeams?.[modifier.gymKey]?.[playerId]?.[holderField] || ''};
  }
  const effectiveTeraType = (state,type) => activeModifier(state,'tera-embargo') ? '' : type;
  function hasFullPalette(state,player) {
    if(!player?.id)return false;
    const classes=typeof module==='object'&&module.exports?require('./class-ability-source'):globalThis.SagaClassAbilitySource;
    return Boolean(classes.forAbility(state,player.id,'painter.full-palette'));
  }
  const specialistFamilies=Object.freeze({'field-specialist':'field','tera-specialist':'tera','mega-specialist':'mega','z-move-specialist':'z-move'});
  function normalizeType(value, types, key) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    const cleaned = raw.replace(/\s+tera\s+type$/i, "").replace(/^tera\s+/i, "").trim();
    return types.find(type => key(type) === key(cleaned)) || "";
  }
  const requiredProviders = Object.freeze(["getState","teambuilderDataKey","normalizeTeraType","actionPokemonHasTeraCrown","teambuilderPokemonForSlot","speciesTypes","battlePayoutCompleteForState","staticShopChoiceDefinitionByName","slugify"]);
  function create(providers) {
    if (!providers || requiredProviders.some(name => typeof providers[name] !== "function")
        || !Array.isArray(providers.shopChoicePokemonTypes) || !Array.isArray(providers.battleItemShopData)) throw new Error("Item and Tera rules require the complete trusted permission context.");
    const {getState, teambuilderDataKey, normalizeTeraType, actionPokemonHasTeraCrown, teambuilderPokemonForSlot, speciesTypes, battlePayoutCompleteForState, staticShopChoiceDefinitionByName, slugify, shopChoicePokemonTypes, battleItemShopData} = providers;
    function naturalTeraTypes(slot) {
      const pokemon=teambuilderPokemonForSlot(slot);
      if (!pokemon) return [];
      const forms=typeof module==="object" && module.exports ? require("./team-form-rules") : globalThis.SagaTeamFormRules;
      const species=String(slot?.selectedBattleSpecies || forms.committedSpecies(pokemon)).trim();
      return [...new Set((speciesTypes(species) || []).map(normalizeTeraType).filter(Boolean))];
    }
    function typePackages(player) {
      const packages = typeof module==="object" && module.exports ? require("./class-type-package") : globalThis.SagaClassTypePackage;
      return packages.active(getState(), player?.id);
    }
    function playerHasTeraSpecialistAccess(player) {
      return teambuilderDataKey(player?.trainerClass || "") === "tera-specialist";
    }
    function specialistOptions(player,slot,perkId) {
      const family=specialistFamilies[perkId],state=getState(),pokemon=teambuilderPokemonForSlot(slot);
      if(!family || !pokemon || pokemon.trainerId!==player.id)return [];
      if(family==='field')return Object.keys(fieldAbilities);
      if(family==='tera'){
        if(activeModifier(state,'tera-embargo') || actionPokemonHasTeraCrown(pokemon))return [];
        const natural=naturalTeraTypes(slot);
        return shopChoicePokemonTypes.filter(type=>!natural.includes(type) && !playerDirectTeraTypeAccess(player,type).ok);
      }
      if(appliesToSlot(state,'no-held-items',player,slot))return [];
      const species=teambuilderDataKey(slot.selectedBattleSpecies || pokemon.currentSpecies || pokemon.name);
      const owned=new Set((player.inventory||[]).filter(item=>String(item.type).toUpperCase()==='ITEM').map(item=>teambuilderDataKey(item.name)));
      return battleItemShopData.filter(item=>item.mechanicFamily===family && !item.disabled && !item.cannotPurchase &&
        !staticShopChoiceDefinitionByName(item.name)?.options?.length && !owned.has(teambuilderDataKey(item.name)) &&
        (!item.eligibility?.pokemonSpecies || item.eligibility.pokemonSpecies.some(name=>teambuilderDataKey(name)===species))).map(item=>item.name);
    }
    function specialistChoice(player,id){
      const state=getState();
      if(!state.battlePerkChoices || !player)return null;
      const choices=typeof module==='object'&&module.exports?require('./perk-battle-choices'):globalThis.SagaBattlePerkChoices;
      const perks=typeof module==='object'&&module.exports?require('./perk-runtime'):globalThis.SagaPerkRuntime;
      return perks.has(state,player.id,id) && choices.choice(state,player.id,id);
    }
    function gimmicks(player){
      const state=getState();
      if(!player||!state.battlePerkChoices)return [];
      const choices=typeof module==='object'&&module.exports?require('./perk-battle-choices'):globalThis.SagaBattlePerkChoices;
      return choices.gimmickGrants(state,player.id);
    }
    function hasSpecialistAccess(player,slot,id,name){
      const row=specialistChoice(player,id);
      const granted=row&&row.pokemonIds[0]===slot.pokemonRecordId&&row.access===name||
        gimmicks(player).some(g=>g.family===id&&g.pokemonId===slot.pokemonRecordId&&g.access===name);
      return granted&&specialistOptions(player,slot,id).includes(name);
    }
    
    function playerOwnedTeraTypeInfo(player) {
      const types = new Set();
      let genericCount = 0;
      const availability=typeof module==='object'&&module.exports?require('./fully-paralyzed-access'):globalThis.SagaFullyParalyzedAccess;
      (player?.inventory || []).forEach((item) => {
        const quantity=availability.availableQuantity(getState(),player.id,item);
        if(!(quantity>0))return;
        const explicitType = normalizeTeraType(item.teraType);
        const namedType = normalizeTeraType(item.name);
        const parentName = String(item.parentShopItemName || item.sourceItemName || "").trim();
        if (explicitType || namedType) {
          types.add(explicitType || namedType);
          return;
        }
        if (
          teambuilderDataKey(item.name) === "one-tera-type"
          || teambuilderDataKey(item.catalogId) === "one-tera-type"
          || teambuilderDataKey(parentName) === "one-tera-type"
        ) {
          genericCount += quantity;
        }
      });
      return { types, genericCount };
    }
    
    function playerDirectTeraTypeAccess(player, teraType) {
      const normalizedType = normalizeTeraType(teraType);
      if (!normalizedType) return { ok: true, status: "none", label: "No Tera Type" };
      const owned = playerOwnedTeraTypeInfo(player);
      if (owned.types.has(normalizedType)) return { ok: true, status: "owned", label: "Owned" };
      if (typePackages(player).some(rule => rule.primary === normalizedType)) return {ok:true,status:"type-package",label:"Type Package"};
      if (owned.genericCount > 0) return { ok: true, status: "generic", label: "One Tera Type voucher" };
      return { ok: false, status: "missing", label: "Not owned" };
    }
    
    function draftSlotFor(slot,build) {
      const slots=build?.slots || [];
      if(slots.includes(slot))return slot;
      if(slot?.pokemonRecordId){
        const matches=slots.filter(row=>row?.pokemonRecordId===slot.pokemonRecordId);
        if(matches.length===1)return matches[0];
      }
      if(slot?.slotIndex==null)return;
      const matches=slots.filter(row=>Number(row?.slotIndex)===Number(slot.slotIndex));
      if(matches.length===1)return matches[0];
    }
    function uncoveredTeraSlots(player,build) {
      return (build?.slots || []).filter(candidate=>{
        const type=normalizeTeraType(candidate?.teraType);
        return type && !naturalTeraTypes(candidate).includes(type) && !actionPokemonHasTeraCrown(teambuilderPokemonForSlot(candidate)) &&
          !playerDirectTeraTypeAccess(player,type).ok && !hasSpecialistAccess(player,candidate,'tera-specialist',type);
      });
    }
    function teambuilderSlotTeraAccess(player, slot, build) {
      const normalizedType = normalizeTeraType(slot?.teraType);
      const state=getState();
      if (activeModifier(state,'tera-embargo')) return {ok:true,status:'tera-embargo',label:'Tera Embargo',type:''};
      if (String(slot?.teraType || "").trim() && !normalizedType) return {ok:false, status:"invalid", label:"Unknown Tera Type", type:""};
      if (normalizedType && activeModifier(state,'tera-festival')) return {ok:true,status:'tera-festival',label:'Tera Festival',type:normalizedType};
      if (normalizedType && naturalTeraTypes(slot).includes(normalizedType)) return {ok:true,status:'natural',label:'Natural STAB Tera Type',type:normalizedType};
      if (normalizedType && actionPokemonHasTeraCrown(teambuilderPokemonForSlot(slot))) return { ok: true, status: "tera-crown", label: "Tera Crown", type: normalizedType };
      const directAccess = playerDirectTeraTypeAccess(player, normalizedType);
      if (!normalizedType || directAccess.ok) return { ...directAccess, type: normalizedType };
      if(hasSpecialistAccess(player,slot,'tera-specialist',normalizedType)){
        const fromGimmick=gimmicks(player).some(g=>g.family==='tera-specialist'&&g.pokemonId===slot.pokemonRecordId&&g.access===normalizedType);
        return {ok:true,status:'perk',label:fromGimmick?'Gimmick Guy':'Tera Specialist',type:normalizedType};
      }
      const permissionCount = Number(playerHasTeraSpecialistAccess(player)) + currentRangerPermits(player.id, "tera").length;
      const uncoveredSlots = uncoveredTeraSlots(player,build);
      const permissionIndex = uncoveredSlots.indexOf(draftSlotFor(slot,build));
      const isCoveredByClass = permissionIndex >= 0 && permissionIndex < permissionCount;
      if (!isCoveredByClass && hasFullPalette(state,player)) return {ok:true,status:'full-palette',label:'Full Palette · $500 at battle cleanup',type:normalizedType};
      return {
        ok: Boolean(isCoveredByClass),
        status: isCoveredByClass ? "class" : "class-limit",
        label: isCoveredByClass ? "Temporary / Class Tera permission" : "No unused Tera permission",
        type: normalizedType
      };
    }
    
    function teambuilderAvailableTeraTypes(player, slot, build) {
      const state=getState();
      if (activeModifier(state,'tera-embargo')) return [];
      if (activeModifier(state,'tera-festival') || hasFullPalette(state,player)) return [...shopChoicePokemonTypes];
      const owned = playerOwnedTeraTypeInfo(player);
      const uncoveredSlots = uncoveredTeraSlots(player,build);
      const permissionCount=Number(playerHasTeraSpecialistAccess(player))+currentRangerPermits(player.id,"tera").length;
      const position=uncoveredSlots.indexOf(draftSlotFor(slot,build));
      const canChooseAnyType = actionPokemonHasTeraCrown(teambuilderPokemonForSlot(slot)) || owned.genericCount > 0
        || uncoveredSlots.length<permissionCount || (position>=0 && position<permissionCount);
      const packageTypes = typePackages(player).map(rule => rule.primary);
      const natural=naturalTeraTypes(slot);
      return shopChoicePokemonTypes.filter((type) => canChooseAnyType || natural.includes(type) || owned.types.has(normalizeTeraType(type)) || packageTypes.includes(type) || hasSpecialistAccess(player,slot,'tera-specialist',type));
    }
    
    function legalHeldItemOptionsForPlayer(player,slot) {
      const availability=typeof module==='object'&&module.exports?require('./fully-paralyzed-access'):globalThis.SagaFullyParalyzedAccess;
      const owned = (player?.inventory || [])
        .filter((item) => String(item.type || "").toUpperCase() === "ITEM")
        .filter((item) => !staticShopChoiceDefinitionByName(item.name)?.options?.length)
        .map((item) => ({
          id: item.id || slugify(item.name),
          name: item.name || item.id || "Item",
          source: "inventory",
          quantity: availability.availableQuantity(getState(),player.id,item)
        }))
        .filter(item=>item.quantity>0)
        .sort((a, b) => a.name.localeCompare(b.name));
      const ownedNames = new Set(owned.map((item) => teambuilderDataKey(item.name)));
      const options=[...owned,...rangerPermitItemOptions(player).filter(item=>!ownedNames.has(teambuilderDataKey(item.name)))];
      for (const {crystal} of typePackages(player)) {
        if (ownedNames.has(teambuilderDataKey(crystal))) {
          for(const item of owned)if(teambuilderDataKey(item.name)===teambuilderDataKey(crystal))
            item.copyPermission={id:'type-package:'+slugify(crystal),source:'type-package'};
          continue;
        }
        const index = options.findIndex(item => item.name === crystal);
        const option = {id:'type-package:'+slugify(crystal),name:crystal,source:'type-package',mechanicFamily:'z-move',quantity:1};
        if (index < 0) options.push(option);
        else options[index] = option;
      }
      for(const id of ['mega-specialist','z-move-specialist']){
        const row=specialistChoice(player,id);
        if(!row || ownedNames.has(teambuilderDataKey(row.access)) || (slot && !hasSpecialistAccess(player,slot,id,row.access)))continue;
        const permission={name:row.access,id:'perk:'+id,source:id,mechanicFamily:specialistFamilies[id],quantity:1};
        const index=options.findIndex(item=>item.name===row.access);
        if(index<0)options.push(permission);
        else if(slot)options[index]=permission;
      }
      const state=getState();
      for(const grant of gimmicks(player)){
        if(grant.family==='tera-specialist'||ownedNames.has(teambuilderDataKey(grant.access)))continue;
        if(slot&&(grant.pokemonId!==slot.pokemonRecordId||!specialistOptions(player,slot,grant.family).includes(grant.access)))continue;
        const permission={name:grant.access,id:'perk:gimmick-guy',source:'gimmick-guy',mechanicFamily:specialistFamilies[grant.family],quantity:1};
        const index=options.findIndex(item=>item.name===grant.access);
        if(index<0)options.push(permission);
        else if(slot)options[index]=permission;
      }
      const perks=typeof module==='object'&&module.exports?require('./perk-runtime'):globalThis.SagaPerkRuntime;
      const competitive=player&&perks.has(state,player.id,'competitive-battler');
      const openEquipment=activeModifier(state,'open-equipment'),berrySeason=activeModifier(state,'berry-season');
      const classes=typeof module==="object"&&module.exports?require('./class-ability-source'):globalThis.SagaClassAbilitySource;
      const berryAccess=classes?.forAbility(state,player?.id,'aroma-lady.berry-access');
      if ((!competitive&&!openEquipment&&!berrySeason&&!berryAccess)||appliesToSlot(state,'no-held-items',player,slot)) return options;
      const available=new Set(options.map(item=>teambuilderDataKey(item.name)));
      const choiceEmbargo=appliesToSlot(state,'choice-embargo',player,slot);
      for(const row of battleItemShopData){
        if(row.mechanicFamily==='tera'||row.disabled||row.cannotPurchase)continue;
        for(const name of staticShopChoiceDefinitionByName(row.name)?.options || [row.name]){
          const key=teambuilderDataKey(name);
          if(choiceEmbargo&&['Choice Band','Choice Specs','Choice Scarf'].some(item=>teambuilderDataKey(item)===key))continue;
          const berry=row.shopGroup==='berry'&&/ Berry$/i.test(name);
          const source=competitive&&!row.mechanicFamily?'competitive-battler':berry&&berryAccess?'berry-access':berry&&berrySeason?'berry-season':openEquipment?'open-equipment':'';
          if(!source)continue;
          if(available.has(key)){
            // These permissions still apply after the Trainer's own copies run out.
            // Open Equipment only lends items the Trainer does not own.
            if(source!=='open-equipment'&&ownedNames.has(key)){
              for(const item of owned)if(teambuilderDataKey(item.name)===key)
                item.copyPermission={id:source+':'+key,source};
            }
            continue;
          }
          available.add(key);
          options.push({id:source+':'+key,name,source,quantity:1});
        }
      }
      return options;
    }
    
    function currentRangerPermits(playerId, mechanic) {
      const state = getState();
      return (state.actionServiceSessions || []).filter((session) => session.locationId === "ranger-base"
        && session.playerId === playerId && session.series === state.series && Number(session.gym) === Number(state.gym))
        .flatMap((session) => session.permits || []).filter((permit) => permit.mechanic === mechanic && permit.status === "active"
          && !battlePayoutCompleteForState(state));
    }
    
    function rangerPermitItemOptions(player) {
      const options = new Map();
      for (const mechanic of ["mega", "z-move"]) {
        const permits = currentRangerPermits(player?.id, mechanic);
        if (!permits.length) continue;
        (battleItemShopData || []).filter((item) => item.mechanicFamily === mechanic).forEach((item) => {
          const names = staticShopChoiceDefinitionByName(item.name)?.options || [item.name];
          names.forEach((name) => options.set(teambuilderDataKey(name), { id: `ranger-permit:${mechanic}`, name, source: "ranger-permit", mechanicFamily: mechanic, quantity: permits.length }));
        });
      }
      return [...options.values()];
    }
    
    function rangerPermitItemValidation(player, build, borrowedItems) {
      const owned = new Set((player.inventory || []).filter((item) => String(item.type).toUpperCase() === "ITEM").map((item) => teambuilderDataKey(item.name)));
      const options = rangerPermitItemOptions(player);
      const state=getState();
      let canBorrow=Boolean(activeModifier(state,'open-equipment') && (build?.slots||[]).some(slot=>!appliesToSlot(state,'no-held-items',player,slot)));
      if(canBorrow && borrowedItems===undefined){
        const temporary=new Set(legalHeldItemOptionsForPlayer(player).filter(item=>item.source==='open-equipment').map(item=>teambuilderDataKey(item.name)));
        borrowedItems=(build?.slots||[]).filter(slot=>temporary.has(teambuilderDataKey(slot.item))).length;
      }
      canBorrow=canBorrow&&!borrowedItems;
      const packageCrystals = new Set(typePackages(player).map(rule => teambuilderDataKey(rule.crystal)));
      const used = { mega: 0, "z-move": 0 };
      const issues = [];
      (build?.slots || []).forEach((slot, index) => {
        if(!slot.item || packageCrystals.has(teambuilderDataKey(slot.item)))return;
        const mechanicItem=battleItemShopData.find(item=>item.name.toLowerCase()===slot.item.toLowerCase() && ['mega','z-move'].includes(item.mechanicFamily));
        const perkId=mechanicItem?.mechanicFamily==='mega'?'mega-specialist':'z-move-specialist';
        if(mechanicItem && hasSpecialistAccess(player,slot,perkId,mechanicItem.name))return;
        const option = options.find((entry) => teambuilderDataKey(entry.name) === teambuilderDataKey(slot.item));
        const explicitPermit = String(slot.itemInventoryItemId || "").startsWith("ranger-permit:");
        if (!explicitPermit && owned.has(teambuilderDataKey(slot.item))) return;
        if (!option) {
          if (explicitPermit && slot.item) issues.push({ slot: index, severity: "error", message: "This Ranger Field Permit is no longer active." });
          else if(mechanicItem && !activeModifier(state,'open-equipment'))issues.push({slot:index,severity:'error',message:'This Pokémon needs current permission for '+mechanicItem.name+'.'});
          return;
        }
        used[option.mechanicFamily] += 1;
        if (used[option.mechanicFamily] > currentRangerPermits(player.id, option.mechanicFamily).length) {
          if(canBorrow){canBorrow=false;return;}
          issues.push({ slot: index, severity: "error", message: "Each Ranger Field Permit covers only one Pokémon on this team." });
        }
      });
      return issues;
    }
    return {specialistOptions,playerHasTeraSpecialistAccess, playerOwnedTeraTypeInfo, playerDirectTeraTypeAccess, teambuilderSlotTeraAccess, teambuilderAvailableTeraTypes, legalHeldItemOptionsForPlayer, currentRangerPermits, rangerPermitItemOptions, rangerPermitItemValidation};
  }
  return {create, fieldAbilities, specialistFamilies,requiredProviders, normalizeType, activeModifier, appliesToPokemon, effectiveTeraType, abilityLicenseRules, abilityLicenses, aaaExhibition, weatherOptions, weatherLicense};
});
