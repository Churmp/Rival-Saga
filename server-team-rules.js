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
      const needed=context.teambuilderRequiredBadgePointsForSlot({pokemonRecordId:pokemon.id,selectedBattleSpecies:forms.committedSpecies(pokemon)});
      return needed>Number(state.players.find(p=>p.id===pokemon.trainerId)?.badgePoints||0)?'The Trainer cannot afford the required Badges.':'';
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
  if (slots.reduce((sum,slot) => sum + assigned(slot),0) > Math.max(0,Number(player.badgePoints || 0))) {
    issues.push({slot:0,severity:"error",message:"Assigned Badges exceed this Trainer's Badge Points."});
  }
  slots.forEach((slot,index) => {
    const pokemon = roster.battleRoster(state,playerId).find(entry => entry.id === slot.pokemonRecordId);
    if (!pokemon) {
      issues.push({slot:index,severity:"error",message:"This Pokemon is not available to this Trainer."});
      return;
    }
    const rules = forms.ironmanRules(state,playerId,{slotIndex:index},roster.pokemonRules(state,pokemon,effects,ruleOptions(state),now));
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
  return accessContext.create({formatAbilityPool:require('./silph-data').abilities,customizationLegality:effects.customizationLegality,getState:() => state, getData:() => speciesData, identity, classification, tmShopData,
    ruleContext:pokemon => roster.pokemonRules(state,pokemon,effects,ruleOptions(state),now),
    grantIsActive:grant => roster.grantIsActive(state,grant,now), accessRules:access,
    committedSpecies:forms.committedSpecies}).runtime;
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
    const legalMoves = new Set(runtime.legalMoveOptionsForPokemon(battlePokemon,player,{pokemonRecord:pokemon,partySlotIndex:index,inheritanceDonorId:slot.inheritanceDonorId}).map(move => move.name.toLowerCase()));
    const banned = new Set([...rules.bannedMoveNames,...rules.blockedItemOrMoveNames].map(name => name.toLowerCase()));
    if ((slot.moves || []).filter(Boolean).length > rules.maxMoves
        || (effectiveSlot.moves || []).some(move => move && (!legalMoves.has(String(move).toLowerCase()) || banned.has(String(move).toLowerCase())))) {
      issues.push({slot:index,severity:"error",message:"This Pokemon has an unavailable move selection."});
    }
    const abilities = runtime.teambuilderAbilityOptionsForPokemon(battlePokemon,{pokemonRecord:pokemon,partySlotIndex:index,inheritanceDonorId:slot.inheritanceDonorId}).map(name => name.toLowerCase());
    if (slot.ability && !abilities.includes(slot.ability.toLowerCase())) {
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
  const permissionRuntime = createPermissions(state,now), accessRuntime = createAccess(state,now);
  const find = id => roster.findPokemon(state,id) || null;
  const pokemonForSlot = slot => find(slot.pokemonRecordId);
  const rules = pokemon => roster.pokemonRules(state,pokemon,effects,options,now);
  const selected = (slot,pokemon) => String(slot.selectedBattleSpecies || forms.committedSpecies(pokemon) || "").trim();
  const cap = (slot,gym=state.gym) => forms.slotCap(slot,gym,forms.ironmanRules(state,pokemonForSlot(slot)?.trainerId,slot,rules(pokemonForSlot(slot))));
  return {
    state,controlTokenEffects:effects,tokenControlController:controller,
    battleRosterForPlayer:playerId => roster.battleRoster(state,playerId),
    legalHeldItemOptionsForPlayer:permissionRuntime.legalHeldItemOptionsForPlayer,
    teambuilderSlotAssignedBadgePoints:forms.assignedBadges,
    teambuilderSlotHasPokemon:slot => Boolean(slot.pokemonRecordId || slot.databaseSpeciesName || slot.databaseSpeciesKey),
    teambuilderPokemonForSlot:pokemonForSlot,
    teambuilderRequiredBadgePointsForSlot:(slot,gym=state.gym) => forms.requiredSlotBadges(tier(selected(slot,pokemonForSlot(slot))),gym,forms.ironmanRules(state,pokemonForSlot(slot)?.trainerId,slot,rules(pokemonForSlot(slot)))),
    teambuilderSlotTierCap:cap,
    teambuilderSelectedBattleSpecies:selected,
    battleFormOptionsForPokemon:pokemon=>formRuntime.getBattleFormOptionsForSlot(pokemon,'Master Elite'),
    battleFormOptionForSlot:(slot,pokemon,context={}) => formRuntime.getBattleFormOptionsForSlot(pokemon,context.slotTierCap || cap(slot,context.gym || state.gym),context)
      .find(option => identity.teambuilderDataKey(option.species) === identity.teambuilderDataKey(selected(slot,pokemon))) || null,
    pokemonCommittedSpecies:forms.committedSpecies,
    teambuilderBattlePokemonForSlot:(slot,pokemon) => pokemon ? {...pokemon,name:selected(slot,pokemon),currentSpecies:selected(slot,pokemon)} : null,
    teambuilderRuleContextForPokemon:rules,
    teambuilderEffectiveSlot:(slot,pokemon) => effects.applyStandardCurseSetOverrides(slot,rules(pokemon)),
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

function validateTeam(state,playerId,build,now=Date.now()) {
  // The caller chooses the current Gym. A saved editor draft cannot lower its
  // Badge requirements by claiming a later Gym in its metadata.
  return validation.validate({...build,slots:(build.slots||[]).map((slot,slotIndex)=>({...slot,slotIndex})),series:state.series,gym:state.gym},playerId,createValidationContext(state,now));
}
function buildLockedTeam(state,playerId,build,now) {
  const context=createValidationContext(state,Date.parse(now));
  const normalizer=require("./team-set-rules.js").create({...context,
    teambuilderDatabaseCandidatePokemon:() => null,teambuilderDataKey:identity.teambuilderDataKey,
    normalizeTeraType:value => permissions.normalizeType(value,shopChoicePokemonTypes,identity.teambuilderDataKey),
    normalizeBuildMoveName:move => String(typeof move === "string" ? move : move?.name || "").trim()});
  const gymId=`${state.series}:G${Number(state.gym)}`;
  const selected=(build.slots || []).filter(context.teambuilderSlotHasPokemon);
  const slots=Array.from({length:roster.teamSize(state,playerId)},(_,index)=>normalizer.normalizeTeamBuildSlot({...selected[index],slotIndex:index},playerId));
  const normalized={...build,series:state.series,gym:state.gym,slots};
  const result=validateTeam(state,playerId,normalized,Date.parse(now));
  if (!result.valid) return {ok:false,error:result.issues.filter(issue=>issue.severity==="error").map(issue=>issue.message).join(" ")};
  for (const slot of slots.filter(slot=>slot.pokemonRecordId)) {
    const pokemon=context.findPokemonRecord(slot.pokemonRecordId);
    const status=roster.globalRule(state,pokemon.name,identity,seriesOrder)?.status || pokemon.ruleStatus;
    if (pokemon.breederStatus?.status || pokemon.dragonDenStatus?.status || status === "Banned"
        || (status === "Restricted" && !effects.pokemonHasRestrictImmunity(state,pokemon,context.controlTokenEffectOptions()))) {
      return {ok:false,error:"A selected Pokemon is unavailable for submission."};
    }
  }
  const lockedSlots=slots.map((slot,index)=>{
    const pokemon=context.findPokemonRecord(slot.pokemonRecordId);
    const effective=context.teambuilderEffectiveSlot(slot,pokemon);
    const form=pokemon ? context.battleFormOptionForSlot(slot,pokemon) : null;
    const setSnapshot=pokemon ? Object.fromEntries(["level","teraType","ability","item","itemInventoryItemId","moves","nature","evs","ivs"].map(key=>[key,structuredClone(effective[key])])) : {};
    if (pokemon) {
      setSnapshot.moves=setSnapshot.moves.filter(Boolean);
      if(slot.inheritanceDonorId)setSnapshot.inheritanceDonorId=slot.inheritanceDonorId;
      const player=state.players.find(entry=>entry.id===playerId);
      const options=context.legalMoveOptionsForPokemon(context.teambuilderBattlePokemonForSlot(slot,pokemon),player,{pokemonRecord:pokemon,partySlotIndex:index,inheritanceDonorId:slot.inheritanceDonorId});
      setSnapshot.moveProvenance=setSnapshot.moves.map(move=>{
        const source=options.find(entry=>entry.name.toLowerCase()===move.toLowerCase());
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
    selectedBattleSpecies:slots.map(slot=>slot.selectedBattleSpecies),badgeBoosts:slots.map(slot=>slot.assignedBadgePoints),
    lockedSlots,locked:true,lockedAt:now,revisionNumber:Math.max(0,Number(state.battleTeams?.[gymId]?.[playerId]?.revisionNumber || 0))+1}};
}
function commitPreview(state,gymId,now) {
  const {randomUUID}=require("node:crypto");
  const context=createValidationContext(state,Date.parse(now));
  state.battleRevealGrants ||= [];
  for (const [playerId,team] of Object.entries(state.battleTeams?.[gymId] || {})) {
    if (!team.locked) continue;
    for (const slot of team.lockedSlots || []) {
      if (!slot.pokemonRecordId) continue;
      const pokemon=context.findPokemonRecord(slot.pokemonRecordId);
      slot.revealed=true;
      if (!state.battleRevealGrants.some(grant=>grant.gymId===gymId && grant.ownerPlayerId===playerId && grant.rosterInstanceId===slot.pokemonRecordId
          && grant.viewerScope?.type==="PUBLIC" && grant.sourceId==="TEAM_PREVIEW" && !grant.revokedAt)) {
        state.battleRevealGrants.push({id:randomUUID(),gymId,ownerPlayerId:playerId,rosterInstanceId:slot.pokemonRecordId,
          viewerScope:{type:"PUBLIC",playerId:"",playerIds:[]},revealLevel:"PUBLIC_SUMMARY",sourceType:"PHASE",sourceId:"TEAM_PREVIEW",
          createdPhase:"teamPreview",createdAt:now,expiresAt:"END_GYM",revokedAt:""});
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
      const entry={id:randomUUID(),pokemonId:pokemon.id,pokemonName:to,trainerId:pokemon.trainerId,action:"Team Preview Evolution",
        series:state.series,gym:Number(state.gym),notes:`${from} evolved into ${to} during Team Preview.`,timestamp:now};
      pokemon.log=[entry,...(pokemon.log || [])];state.pokemonLog=[entry,...(state.pokemonLog || [])].slice(0,300);
      state.log ||= [];
      state.log.unshift({id:randomUUID(),series:state.series,gym:state.gym,phase:"battle",timestamp:now,
        eventOrder:Math.max(0,...state.log.map(entry=>Number(entry.eventOrder)||0))+1,
        action:"pokemon",category:"pokemon",type:"team-preview-evolution",player:state.players.find(player=>player.id===playerId)?.name || playerId,
        title:`${to} revealed`,item:entry.notes,summary:entry.notes,playerIds:[playerId],pokemonIds:[pokemon.id],pokemonNames:[to],categories:["pokemon","battle"]});
    }
  }
  for (const player of state.players || []) {
    const owned=(state.pokemonRecords || []).filter(pokemon=>pokemon.trainerId===player.id && !["Released","Removed"].includes(pokemon.status));
    player.pokemon=owned.map(pokemon=>pokemon.name);player.pokemonIds=owned.map(pokemon=>pokemon.id).filter(Boolean);
  }
}
module.exports = {createPermissions, permissionIssues, formIssues, createAccess, accessIssues, createValidationContext, validateTeam, buildLockedTeam, commitPreview};
