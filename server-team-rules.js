"use strict";
const identity = require("./pokemon-identity.js");
const roster = require("./team-rule-context.js");
const permissions = require("./team-permission-rules.js");
const effects = require("./token-control-effects.js");
const forms = require("./team-form-rules.js");
const speciesData = require("./pokemon-build-data.js");
const tiers = require("./pokemon-balance-tiers.js");
const access = require("./team-access-rules.js");
const accessContext = require("./team-access-context.js");
const classification = require("./move-classification-data.js");
const validation = require("./team-build-validation.js");
const controller = require("./token-control-controller.js");
const {itemShopData,tmShopData} = require("./shop-data.js");
const {shopChoicePokemonTypes, staticShopChoiceDefinitions} = require("./shop-choice-data.js");
const seriesOrder = Object.freeze(["Kanto","Johto","Hoenn","Sinnoh","Unova","Kalos","Alola","Galar","Paldea"]);
const catalog = forms.createCatalog(speciesData, {key:identity.teambuilderDataKey, apiName:identity.normalizePokemonApiName, displayName:value => String(value)});

function ruleOptions(state) {
  const key = `${state.series}:G${Number(state.gym)}`;
  return {state,series:state.series,gym:Number(state.gym),phase:state.phaseState?.[key]?.currentPhase || state.currentPhase || "",
    seriesOrder,keyForSpecies:identity.pokemonRuleKey,noEscapeBringReason:pokemon=>{
      const context=createValidationContext(state),rules=context.teambuilderRuleContextForPokemon(pokemon);
      if(rules.cannotBattle)return 'The selected Pokémon cannot legally battle.';
      const species=forms.committedSpecies(pokemon), leagueTier=forms.naturalLeagueTier(state,pokemon.trainerId,state.gym,pokemon.id);
      if(leagueTier && !forms.atOrBelow(context.battleTierForSpecies(species),leagueTier))return `Natural League requires ${leagueTier} or lower.`;
      const needed=context.teambuilderRequiredBadgePointsForSlot({pokemonRecordId:pokemon.id,selectedBattleSpecies:species});
      return needed>require('./perk-runtime').effectiveBadgePoints(state,state.players.find(p=>p.id===pokemon.trainerId))?'The Trainer cannot afford the required Badges.':'';
    }};
}

function formIssues(state, playerId, build, now = Date.now()) {
  const player = (state.players || []).find(entry => entry.id === playerId);
  if (!player) return [{slot:0,severity:"error",message:"Trainer not found."}];
  const map = forms.buildTierMap({...tiers, overrides:state.pokemonTierOverrides || {},
    key:identity.getPokemonIndexKey, normalizeName:identity.normalizePokemonName, displayName:value => String(value)});
  const tier = name => map[identity.getPokemonIndexKey(name)]?.balanceTierLabel || "";
  const runtime = forms.createBattleForms({getState:() => state,catalog,key:identity.teambuilderDataKey,tier});
  const issues = [];
  const slots = build?.slots || [];
  const assigned = forms.assignedBadges;
  if (slots.reduce((sum,slot) => sum + assigned(slot),0) > require('./perk-runtime').effectiveBadgePoints(state,player)) {
    issues.push({slot:0,severity:"error",message:"Assigned Badges exceed this Trainer's Badge Points."});
  }
  slots.forEach((slot,index) => {
    const pokemon = roster.battleRoster(state,playerId).find(entry => entry.id === slot.pokemonRecordId);
    if (!pokemon) {
      issues.push({slot:index,severity:"error",message:"This Pokemon is not available to this Trainer."});
      return;
    }
    const rules = forms.partySlotRules(state,playerId,{...slot,slotIndex:index},roster.pokemonRules(state,pokemon,effects,ruleOptions(state),now));
    const selected = String(slot.selectedBattleSpecies || forms.committedSpecies(pokemon)).trim();
    const required = forms.requiredSlotBadges(tier(selected),state.gym,rules);
    const cap = forms.slotCap(slot,state.gym,rules);
    const option = runtime.getBattleFormOptionsForSlot(pokemon,cap).find(entry => identity.teambuilderDataKey(entry.species) === identity.teambuilderDataKey(selected));
    if (assigned(slot) < required || !option?.isLegal) {
      issues.push({slot:index,severity:"error",message:"This Pokemon's selected form or Badge allocation is unavailable."});
    }
  });
  return issues;
}

// Bind saved state and bundled catalogs; full submission legality still needs
// move/Ability access, remaining effect checks and effective-set construction.
function createPermissions(state, now = Date.now()) {
  const options = ruleOptions(state);
  return permissions.create({
    getState:() => state,
    teambuilderDataKey:identity.teambuilderDataKey,
    slugify:identity.slugify,
    normalizeTeraType:value => permissions.normalizeType(value,shopChoicePokemonTypes,identity.teambuilderDataKey),
    teambuilderPokemonForSlot:slot => roster.findPokemon(state,slot.pokemonRecordId) || null,
    speciesTypes:name => roster.naturalTypes({name}),
    actionPokemonHasTeraCrown:pokemon => Boolean(pokemon && roster.pokemonRules(state,pokemon,effects,options,now).effectBuffs.some(buff => buff.type === "teraCrown")),
    battlePayoutCompleteForState:current => (current.gymResults || []).some(result => !result.undone && result.series === current.series && Number(result.gym) === Number(current.gym)),
    staticShopChoiceDefinitionByName:name => staticShopChoiceDefinitions[name] || null,
    shopChoicePokemonTypes,
    // Trainer-resource rows added by the UI have no mega/z-move mechanic family.
    battleItemShopData:itemShopData
  });
}
function permissionIssues(state, playerId, build, now = Date.now()) {
  const player = (state.players || []).find(entry => entry.id === playerId);
  if (!player) return [{slot:0,severity:"error",message:"Trainer not found."}];
  const runtime = createPermissions(state,now);
  const issues = runtime.rangerPermitItemValidation(player,build);
  (build?.slots || []).forEach((slot,index) => {
    if (slot.teraType && !runtime.teambuilderSlotTeraAccess(player,slot,build).ok) {
      issues.push({slot:index,severity:"error",message:"This Pokemon has no available permission for its Tera Type."});
    }
  });
  return issues;
}

function createAccess(state, now = Date.now()) {
  let tierMap;
  const context = accessContext.create({formatAbilityPool:require('./silph-data').abilities,customizationLegality:effects.customizationLegality,getState:() => state, getData:() => speciesData, identity, classification, tmShopData,
    tierForSpecies:name=>{
      tierMap ||= forms.buildTierMap({...tiers,overrides:state.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
      return tierMap[identity.getPokemonIndexKey(name)]?.balanceTier;
    },
    ruleContext:pokemon => roster.pokemonRules(state,pokemon,effects,ruleOptions(state),now),
    grantIsActive:grant => roster.grantIsActive(state,grant,now), accessRules:access,
    committedSpecies:forms.committedSpecies});
  return {...context.runtime,rivalSagaMoveIsExcluded:context.rivalSagaMoveIsExcluded,teambuilderMoveData:context.teambuilderMoveData,teambuilderPokemonData:context.teambuilderPokemonData};
}

function accessIssues(state, playerId, build, now = Date.now()) {
  const player = (state.players || []).find(entry => entry.id === playerId);
  if (!player) return [{slot:0,severity:"error",message:"Trainer not found."}];
  const runtime = createAccess(state,now);
  const issues = runtime.formatInheritanceErrors(build,playerId);
  for (const [index,slot] of (build?.slots || []).entries()) {
    const pokemon = roster.battleRoster(state,playerId).find(entry => entry.id === slot.pokemonRecordId);
    if (!pokemon) {
      issues.push({slot:index,severity:"error",message:"This Pokemon is not available to this Trainer."});
      continue;
    }
    const selected = slot.selectedBattleSpecies || forms.committedSpecies(pokemon);
    const battlePokemon = {...pokemon,name:selected,currentSpecies:selected};
    const rules = roster.pokemonRules(state,pokemon,effects,ruleOptions(state),now);
    const effectiveSlot = effects.applyStandardCurseSetOverrides(slot,rules);
    const moveOptions = runtime.legalMoveOptionsForPokemon(battlePokemon,player,{pokemonRecord:pokemon,heldSlot:effectiveSlot,partySlotIndex:index,
      partyPoolSize:(build.slots || []).filter(row=>row.pokemonRecordId).length,inheritanceDonorId:slot.inheritanceDonorId});
    const trainingIssue=validation.trainingMoveIssue(effectiveSlot.moves,moveOptions);
    if(trainingIssue)issues.push({slot:index,severity:'error',message:trainingIssue});
    const legalMoves = new Set(moveOptions.map(move => move.name.toLowerCase()));
    const banned = new Set([...rules.bannedMoveNames,...rules.blockedItemOrMoveNames].map(name => name.toLowerCase()));
    if ((slot.moves || []).filter(Boolean).length > rules.maxMoves
        || (effectiveSlot.moves || []).some(move => move && (!legalMoves.has(String(move).toLowerCase()) || banned.has(String(move).toLowerCase())))) {
      issues.push({slot:index,severity:"error",message:"This Pokemon has an unavailable move selection."});
    }
    const abilities = runtime.teambuilderAbilityOptionsForPokemon(battlePokemon,{pokemonRecord:pokemon,partySlotIndex:index,inheritanceDonorId:slot.inheritanceDonorId});
    if (slot.ability && !validation.hasAbilityOption(abilities,slot.ability)) {
      issues.push({slot:index,severity:"error",message:"This Ability is outside the available Ability list."});
    }
  }
  return issues;
}
function createValidationContext(state, now = Date.now()) {
  const options = {...ruleOptions(state),now:new Date(now).toISOString(),
    teamSizeForPlayer:playerId => roster.teamSize(state,playerId),
    battleTeamKey:() => `${state.series}:G${Number(state.gym)}`};
  const map = forms.buildTierMap({...tiers,overrides:state.pokemonTierOverrides || {},
    key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:value => String(value)});
  const tier = name => map[identity.getPokemonIndexKey(name)]?.balanceTierLabel || "";
  const formRuntime = forms.createBattleForms({getState:() => state,catalog,key:identity.teambuilderDataKey,tier});
  options.battleTierForSpecies=tier;
  const permissionRuntime = createPermissions(state,now), accessRuntime = createAccess(state,now);
  const find = id => roster.findPokemon(state,id) || null;
  const pokemonForSlot = slot => find(slot.pokemonRecordId);
  const rules = (pokemon,slotIndex) => roster.pokemonRules(state,pokemon,effects,options,now,slotIndex);
  const selected = (slot,pokemon) => String(slot.selectedBattleSpecies || forms.committedSpecies(pokemon) || "").trim();
  const cap = (slot,gym=state.gym) => forms.slotCap(slot,gym,forms.partySlotRules(state,pokemonForSlot(slot)?.trainerId,slot,rules(pokemonForSlot(slot)),gym));
  return {
    state,controlTokenEffects:effects,tokenControlController:controller,
    battleRosterForPlayer:playerId => roster.battleRoster(state,playerId),
    legalHeldItemOptionsForPlayer:permissionRuntime.legalHeldItemOptionsForPlayer,
    specialistOptions:permissionRuntime.specialistOptions,
    teambuilderSlotAssignedBadgePoints:forms.assignedBadges,
    teambuilderSlotHasPokemon:slot => Boolean(slot.pokemonRecordId || slot.databaseSpeciesName || slot.databaseSpeciesKey),
    teambuilderPokemonForSlot:pokemonForSlot,
    teambuilderRequiredBadgePointsForSlot:(slot,gym=state.gym) => forms.requiredSlotBadges(tier(selected(slot,pokemonForSlot(slot))),gym,forms.partySlotRules(state,pokemonForSlot(slot)?.trainerId,slot,rules(pokemonForSlot(slot)),gym)),
    teambuilderSlotTierCap:cap,
    teambuilderSelectedBattleSpecies:selected,
    battleFormOptionsForPokemon:(pokemon,pendingLawyerModifier)=>formRuntime.getBattleFormOptionsForSlot(pokemon,'Master Elite',{pendingLawyerModifier}),
    battleFormOptionForSlot:(slot,pokemon,context={}) => formRuntime.getBattleFormOptionsForSlot(pokemon,context.slotTierCap || cap(slot,context.gym || state.gym),context)
      .find(option => identity.teambuilderDataKey(option.species) === identity.teambuilderDataKey(selected(slot,pokemon))) || null,
    pokemonCommittedSpecies:forms.committedSpecies,
    teambuilderBattlePokemonForSlot:(slot,pokemon) => pokemon ? {...pokemon,name:selected(slot,pokemon),currentSpecies:selected(slot,pokemon)} : null,
    teambuilderRuleContextForPokemon:rules,
    levelEqualizerActive:()=>Boolean(permissions.activeModifier(state,'level-equalizer')),
    teambuilderEffectiveSlot:(slot,pokemon) => effects.applyStandardCurseSetOverrides(
      {...slot,teraType:permissions.effectiveTeraType(state,slot.teraType)},rules(pokemon)),
    abilityLicensesForPlayer:playerId=>permissions.abilityLicenses(state,playerId),
    aaaExhibitionForPlayer:playerId=>permissions.aaaExhibition(state,playerId),
    customizationEmbargo:(kind,pokemon)=>permissions.appliesToPokemon(state,kind+'-embargo',pokemon),
    teambuilderMoveData:accessRuntime.teambuilderMoveData,
    battleTierForSpecies:name=>map[identity.getPokemonIndexKey(name)]?.balanceTier || '',
    naturalTierForPlayer:playerId=>forms.personalNaturalTier(state,playerId),
    tierIndex:forms.tierIndex,
    speciesTypes:name=>{
      const types=accessRuntime.teambuilderPokemonData(name)?.types;
      if(types?.length)return types;
      // Some evolution names (Urshifu, for example) only have named forms in build data.
      const natural=roster.naturalTypes({name});
      return natural.includes('???')?[]:natural;
    },
    deferPartyModifiers:playerId=>roster.awaitingLateParty(state,playerId),
    currentPokemonRuleStatusByName:name => roster.globalRule(state,name,identity,seriesOrder)?.status || "Normal",
    controlTokenEffectOptions:() => options,
    pokemonHasActiveStatus:(id,type) => roster.pokemonStatuses(state,id,effects,options).some(status => status.type === type),
    teambuilderSlotTeraAccess:permissionRuntime.teambuilderSlotTeraAccess,
    legalMoveOptionsForPokemon:accessRuntime.legalMoveOptionsForPokemon,
    teambuilderAbilityOptionsForPokemon:accessRuntime.teambuilderAbilityOptionsForPokemon,
    formatInheritanceErrors:accessRuntime.formatInheritanceErrors,
    formatTeamErrors:accessRuntime.formatTeamErrors,
    findPokemonRecord:find,
    rangerPermitItemValidation:permissionRuntime.rangerPermitItemValidation
  };
}

function rosterAuditCandidates(state, player, now) {
  const context = createValidationContext(state, now);
  const options = context.controlTokenEffectOptions();
  return roster.activeRoster(state, player.id).filter(pokemon => {
    if (pokemon.rental || pokemon.breederStatus?.status || pokemon.dragonDenStatus?.status) return false;
    const species = forms.committedSpecies(pokemon);
    const legality = effects.battleLegality(state,pokemon,species,options);
    const legacy = context.currentPokemonRuleStatusByName(species) || pokemon.ruleStatus;
    if (!legality.legal || (!effects.banListSuspended(state) && !effects.pokemonHasVeteranProtection(state,pokemon) && (legacy==='Banned' || pokemon.ruleStatus==='Banned'))) return false;
    if ((legacy==='Restricted' || pokemon.ruleStatus==='Restricted') && !legality.restrictImmune) return false;
    const status = context.teambuilderRuleContextForPokemon(pokemon);
    if (status.cannotBattle || status.forcedItemConflict) return false;
    const slot = {pokemonRecordId:pokemon.id,selectedBattleSpecies:species,assignedBadgePoints:0};
    slot.assignedBadgePoints = context.teambuilderRequiredBadgePointsForSlot(slot);
    return slot.assignedBadgePoints <= require('./perk-runtime').effectiveBadgePoints(state,player) && context.battleFormOptionForSlot(slot,pokemon)?.isLegal;
  });
}

function validateTeam(state,playerId,build,now=Date.now(),borrowedSlots) {
  // The caller chooses the current Gym. A saved editor draft cannot lower its
  // Badge requirements by claiming a later Gym in its metadata.
  return validation.validate({...build,slots:(build.slots||[]).map((slot,slotIndex)=>({...slot,slotIndex})),series:state.series,gym:state.gym},playerId,createValidationContext(state,now),borrowedSlots);
}
// A private draft can predate the owner's Gym choice. Release excess allocated
// Badges at submission using the current cost of the actual selected position.
function applySlotPerkCosts(state,playerId,build,now) {
  const choices=require('./perk-battle-choices');
  const positions=choices.slotPerks.flatMap(id=>{
    const row=choices.choice(state,playerId,id);
    if (row && id==='limit-testing') {
      const slot=build.slots[row.slotIndex];
      if (!slot || !require('./limit-testing').matches(row,{...slot,slotIndex:row.slotIndex},roster.findPokemon(state,slot.pokemonRecordId))) return [];
    }
    return row && require('./perk-runtime').has(state,playerId,id) ? [row.slotIndex] : [];
  });
  const offering=forms.badgeOffering(state,playerId);
  if(offering)positions.push(offering.slotIndex);
  if (!positions.length) return build;
  const context=createValidationContext(state,now);
  const slots=build.slots.map((slot,slotIndex)=>{
    if (!positions.includes(slotIndex) || !slot.pokemonRecordId) return slot;
    const required=context.teambuilderRequiredBadgePointsForSlot({...slot,slotIndex});
    return forms.assignedBadges(slot)>required ? {...slot,assignedBadgePoints:required} : slot;
  });
  return slots.some((slot,i)=>slot!==build.slots[i]) ? {...build,slots} : build;
}
function pokemonAvailableForLock(state,pokemon,options) {
  if(roster.retired(state,pokemon.id))return false;
  if(roster.sharedTechniqueIds(state,pokemon.trainerId).includes(pokemon.id))return false;
  if(require('./fully-paralyzed-access').preventsFielding(state,pokemon))return false;
  const rule=roster.globalRule(state,pokemon.name,identity,seriesOrder),status=rule?.status || pokemon.ruleStatus;
  const structuredRestrict=status==='Restricted' && rule?.sourceStatusId && effects.activeSpeciesStatuses(state,pokemon.name,'restrict',options)
    .some(s=>s.id===rule.sourceStatusId);
  return !pokemon.breederStatus?.status && !pokemon.dragonDenStatus?.status &&
    (status!=='Banned'||effects.banListSuspended(state)||effects.pokemonHasVeteranProtection(state,pokemon)) &&
    (status!=='Restricted'||effects.pokemonHasRestrictImmunity(state,pokemon,options)||
      structuredRestrict && !effects.battleLegality(state,pokemon,pokemon.name,options).restricted);
}
function draftNormalizer(context) {
  return require("./team-set-rules.js").create({...context,
    teambuilderDatabaseCandidatePokemon:() => null,teambuilderDataKey:identity.teambuilderDataKey,
    normalizeTeraType:value => permissions.normalizeType(value,shopChoicePokemonTypes,identity.teambuilderDataKey),
    normalizeBuildMoveName:move => String(typeof move === "string" ? move : move?.name || "").trim()});
}
function buildLockedTeam(state,playerId,build,now,{loanGame}={}) {
  if(String(build?.id||'').startsWith('loadout-alt|'))return {ok:false,error:'Return to the primary draft and link Set 2 before Team Lock.'};
  const draftError=require('./modifier-battle-drafts').lockError(state,playerId);
  if(draftError)return {ok:false,error:draftError};
  const context=createValidationContext(state,Date.parse(now));
  const normalizer=draftNormalizer(context);
  const gymId=`${state.series}:G${Number(state.gym)}`;
  const draftSlots=build.slots || [];
  const selected=draftSlots.filter(context.teambuilderSlotHasPokemon);
  const size=roster.teamSize(state,playerId);
  const positioned=require('./perk-battle-choices').slotChosen(state,playerId,build);
  if (positioned && draftSlots.slice(size).some(context.teambuilderSlotHasPokemon))
    return {ok:false,error:'Place every selected Pokémon in a registered Battle Party slot.'};
  const submission=positioned ? draftSlots : selected;
  const slots=Array.from({length:size},(_,index)=>normalizer.normalizeTeamBuildSlot({...submission[index],slotIndex:index},playerId));
  const normalized={...build,series:state.series,gym:state.gym,slots};
  // Recheck exact Prop Juggle loans after slot normalization for post-Sabotage revisions.
  const borrowed=loanGame && require('./class-prop-juggle').borrowedSlots(loanGame,playerId,normalized);
  const result=validateTeam(state,playerId,normalized,Date.parse(now),borrowed);
  if (!result.valid) return {ok:false,error:result.issues.filter(issue=>issue.severity==="error").map(issue=>issue.message).join(" ")};
  for (const slot of slots.filter(slot=>slot.pokemonRecordId)) {
    const pokemon=context.findPokemonRecord(slot.pokemonRecordId);
    if (!pokemonAvailableForLock(state,pokemon,context.controlTokenEffectOptions())) {
      return {ok:false,error:"A selected Pokemon is unavailable for submission."};
    }
  }
  const player=state.players.find(entry=>entry.id===playerId);
  const hasSlotItemAccess=['mega-specialist','z-move-specialist','gimmick-guy','rules-lawyer'].some(id=>require('./perk-battle-choices').choice(state,playerId,id));
  const itemOptions=context.legalHeldItemOptionsForPlayer(player);
  const temporaryItems=new Map(itemOptions
    .filter(item=>['competitive-battler','open-equipment','berry-season','berry-access','type-package'].includes(item.source)).map(item=>[item.name.toLowerCase(),item.id]));
  const previousTeam=state.battleTeams?.[gymId]?.[playerId];
  let smuggledTechnique=previousTeam?.locked?previousTeam.smuggledTechnique:undefined;
  const lockedSlots=slots.map((slot,index)=>{
    const pokemon=context.findPokemonRecord(slot.pokemonRecordId);
    const effective=context.teambuilderEffectiveSlot(slot,pokemon);
    const form=pokemon ? context.battleFormOptionForSlot(slot,pokemon) : null;
    const setSnapshot=pokemon ? Object.fromEntries(["level","teraType","ability","item","itemInventoryItemId","moves","nature","evs","ivs"].map(key=>[key,structuredClone(effective[key])])) : {};
    if (pokemon) {
      // Maroon suppresses effective EVs only. Keep the configured spread for a later form or exemption.
      if(state.lingeringStatuses?.some(r=>r.type==='maroon'&&r.status==='active')){
        const rules=context.teambuilderRuleContextForPokemon(pokemon);
        if(rules.maroon&&!rules.noIvs)setSnapshot.evs=structuredClone(slot.evs||{});
      }
      setSnapshot.moves=setSnapshot.moves.filter(Boolean);
      if(slot.inheritanceDonorId)setSnapshot.inheritanceDonorId=slot.inheritanceDonorId;
      const slotOptions=hasSlotItemAccess && effective.item ? context.legalHeldItemOptionsForPlayer(player,slot) : itemOptions;
      const access=hasSlotItemAccess && slotOptions.find(item=>item.name.toLowerCase()===effective.item.toLowerCase());
      const itemId=result.packageFallbacks?.[index] || require('./class-type-package').crystalItemId(effective.item,effective.itemInventoryItemId,slotOptions) ||
        (access && ['mega-specialist','z-move-specialist','gimmick-guy','competitive-battler','open-equipment','berry-season','berry-access','type-package','ranger-permit'].includes(access.source)
          ? access.id : temporaryItems.get(effective.item.toLowerCase()));
      if(itemId&&effective.item!==context.teambuilderRuleContextForPokemon(pokemon).forcedItem)setSnapshot.itemInventoryItemId=itemId;
      const options=context.legalMoveOptionsForPokemon(context.teambuilderBattlePokemonForSlot(slot,pokemon),player,
        {pokemonRecord:pokemon,heldSlot:effective,partySlotIndex:index,partyPoolSize:selected.length,inheritanceDonorId:slot.inheritanceDonorId});
      setSnapshot.moveProvenance=setSnapshot.moves.map(move=>{
        const source=options.find(entry=>entry.name.toLowerCase()===move.toLowerCase());
        if(source?.smuggledTechnique){
          smuggledTechnique=source.smuggledTechnique;
          setSnapshot.itemInventoryItemId=smuggledTechnique.itemId;
          return {moveName:move,source:'smuggled-technique',inventoryRecordId:smuggledTechnique.itemId,grantId:''};
        }
        return {moveName:move,source:source?.source || "",inventoryRecordId:source?.inventoryRecordId || "",grantId:""};
      });
    }
    return {lockedSlotId:`${gymId}:${playerId}:slot-${index+1}`,slotIndex:index,pokemonRecordId:pokemon?.id || "",
      pokemonName:pokemon?.name || "",committedSpeciesAtLock:forms.committedSpecies(pokemon),selectedBattleSpecies:slot.selectedBattleSpecies,
      assignedBadgePoints:slot.assignedBadgePoints,effectiveTierCap:context.teambuilderSlotTierCap(slot),
      validation:{isLegal:!pokemon || Boolean(form?.isLegal),reasons:form?.illegalReasons || []},
      pendingEvolution:form?.pendingEvolution || {wouldEvolve:false,fromSpecies:"",toSpecies:""},setSnapshot,revealed:false,evolutionCommittedAt:""};
  });
  return {ok:true,team:{gymId,playerId,sourceBuildId:build.id,sourceBuildName:build.name || "",selected:slots.map(slot=>slot.pokemonRecordId),
    ...(smuggledTechnique?{smuggledTechnique}:{}),
    ...(slots.length===7 && selected.length===require('./limit-testing').capacity(state,playerId,7) && require('./perk-runtime').has(state,playerId,'reinforcements') ? {reinforcementsReserve:true} : {}),
    ...result.abilityLicenseAssignments,
    selectedBattleSpecies:slots.map(slot=>slot.selectedBattleSpecies),badgeBoosts:slots.map(slot=>slot.assignedBadgePoints),
    lockedSlots,locked:true,lockedAt:now,revisionNumber:Math.max(0,Number(state.battleTeams?.[gymId]?.[playerId]?.revisionNumber || 0))+1}};
}
function commitPreview(state,gymId,now,game,lineups,{previewItems=false,onlyPlayers}={}) {
  const hidden=require('./gameplay-visibility').hiddenInformation(state,gymId);
  const atBattleStart=Boolean(lineups);
  if(hidden&&!lineups)return;
  const preview=require('./team-preview-modifiers');
  const partial=preview.partialChoices(game,gymId);
  const books=previewItems&&!hidden&&preview.modifier(state,'open-books',gymId)&&!preview.modifier(state,'no-held-items',gymId);
  const sheets=previewItems&&!hidden&&preview.modifier(state,'open-teamsheets',gymId);
    require('./secret-rental-commands').settle(state,gymId,now,game);
  const {randomUUID}=require("node:crypto");
  const context=createValidationContext(state,Date.parse(now));
  state.battleRevealGrants ||= [];
  for (const [playerId,team] of Object.entries(state.battleTeams?.[gymId] || {})) {
    if (!team.locked||onlyPlayers&&!onlyPlayers.includes(playerId)) continue;
    for (const slot of team.lockedSlots || []) {
      if (!slot.pokemonRecordId) continue;
      if(lineups?!lineups[playerId]?.includes(slot.pokemonRecordId):partial[playerId]?.includes(slot.pokemonRecordId))continue;
      const pokemon=context.findPokemonRecord(slot.pokemonRecordId);
      slot.revealed=true;
      if(books)slot.previewHeldItem=slot.setSnapshot?.item||'';
      if(sheets)slot.previewSheet=preview.publicSheet(slot.setSnapshot);
        if(pokemon?.source==='Secret Rental')slot.secretRental=true;
      if (!state.battleRevealGrants.some(grant=>grant.gymId===gymId && grant.ownerPlayerId===playerId && grant.rosterInstanceId===slot.pokemonRecordId
          && grant.viewerScope?.type==="PUBLIC" && grant.sourceId===(atBattleStart?"BATTLE_START":"TEAM_PREVIEW") && !grant.revokedAt)) {
        state.battleRevealGrants.push({id:randomUUID(),gymId,ownerPlayerId:playerId,rosterInstanceId:slot.pokemonRecordId,
          viewerScope:{type:"PUBLIC",playerId:"",playerIds:[]},revealLevel:"PUBLIC_SUMMARY",sourceType:"PHASE",sourceId:atBattleStart?"BATTLE_START":"TEAM_PREVIEW",
          createdPhase:atBattleStart?"rivalBattles":"teamPreview",createdAt:now,expiresAt:"END_GYM",revokedAt:""});
      }
      if (!pokemon || slot.evolutionCommittedAt) continue;
      const from=forms.committedSpecies(pokemon);
      const option=context.battleFormOptionForSlot(slot,pokemon);
      if (!option?.isLegal || !option.pendingEvolution.wouldEvolve) continue;
      const to=option.species;
      pokemon.name=to;pokemon.currentSpecies=to;
      // Presentation resolves candidates from the new species; never retain the
      // previous form's pinned sprite or depend on a network fetch to commit.
      pokemon.spriteUrl="";pokemon.chosenSpriteKey="";
      pokemon.currentEvolutionStage=catalog.teambuilderEvolutionStageIndex(to);
      pokemon.evolutionLineId=catalog.teambuilderEvolutionLineId(to) || pokemon.evolutionLineId || "";
      pokemon.evolutionHistory=[{fromSpecies:from,toSpecies:to,series:state.series,gym:Number(state.gym),source:"teamPreviewCommit",timestamp:now},...(pokemon.evolutionHistory || [])];
      slot.evolutionCommittedAt=now;slot.committedSpeciesAfterReveal=to;
      const entry={id:randomUUID(),pokemonId:pokemon.id,pokemonName:to,trainerId:pokemon.trainerId,action:atBattleStart?"Battle Start Evolution":"Team Preview Evolution",
        series:state.series,gym:Number(state.gym),notes:`${from} evolved into ${to} ${atBattleStart?'at battle start':'during Team Preview'}.`,timestamp:now};
      pokemon.log=[entry,...(pokemon.log || [])];state.pokemonLog=[entry,...(state.pokemonLog || [])].slice(0,300);
      state.log ||= [];
      state.log.unshift({id:randomUUID(),series:state.series,gym:state.gym,phase:"battle",timestamp:now,
        eventOrder:Math.max(0,...state.log.map(entry=>Number(entry.eventOrder)||0))+1,
        action:"pokemon",category:"pokemon",type:"team-preview-evolution",player:state.players.find(player=>player.id===playerId)?.name || playerId,
        title:`${to} revealed`,item:entry.notes,summary:entry.notes,playerIds:[playerId],pokemonIds:[pokemon.id],pokemonNames:[to],categories:["pokemon","battle"]});
    }
  }
  if (previewItems && game && !atBattleStart && !hidden) preview.captureWeakSpot(game,gymId,context);
  for (const player of state.players || []) {
    const owned=(state.pokemonRecords || []).filter(pokemon=>pokemon.trainerId===player.id && !["Released","Removed"].includes(pokemon.status));
    player.pokemon=owned.map(pokemon=>pokemon.name);player.pokemonIds=owned.map(pokemon=>pokemon.id).filter(Boolean);
  }
}
module.exports = {ruleOptions, createPermissions, permissionIssues, formIssues, createAccess, accessIssues, createValidationContext, draftNormalizer, rosterAuditCandidates, pokemonAvailableForLock, validateTeam, applySlotPerkCosts, buildLockedTeam, commitPreview};
