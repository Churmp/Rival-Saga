"use strict";
const { randomUUID } = require("node:crypto");
const identity = require("./pokemon-identity.js");
const forms = require("./team-form-rules.js");
const data = require("./pokemon-build-data.js");
const tiers = require("./pokemon-balance-tiers.js");
const policy = require("./encounter-customization-rules.js");
const effects = require("./token-control-effects.js");
const catalog = forms.createCatalog(data, { key: identity.teambuilderDataKey, apiName: identity.normalizePokemonApiName, displayName: value => String(value) });
const producers = state => [...(state.v2?.actionPhaseBySeriesId?.[state.series]?.actions || []), ...(state.v2?.routeEffectOperationsBySeriesId?.[state.series] || [])]
  .filter(row => ["route-exploration", "extra-encounter-token", "master-ball-token"].includes(row.type));
function apply(state, routes, player, command, now, game) {
  const action = producers(state).find(row => (row.actionId || row.operationId) === command.actionId);
  if (!action || action.playerId !== player.id || action.gym != null && Number(action.gym) !== Number(state.gym)) throw new Error("Choose your current Route encounter.");
  const route = routes.routes.find(row => row.encounterResults.some(result => result.resultId === action.resultId));
  const result = route?.encounterResults.find(row => row.resultId === action.resultId);
  if (!result || result.playerId !== player.id) throw new Error("Route encounter is unavailable.");
  if (result.finalizedAcquisitionId) {
    const acquisition = route.finalizedAcquisitions.find(row => row.acquisitionId === result.finalizedAcquisitionId);
    const pokemon = state.pokemonRecords.find(row => row.id === acquisition?.rosterPokemonId);
    if (!pokemon) throw new Error("The acquired Pokémon is unavailable.");
    return { actionId: command.actionId, routeNumber: route.routeNumber, resultId: result.resultId, pokemonRecordId: pokemon.id };
  }
  if (result.status !== "unresolved") throw new Error("This encounter is not awaiting acquisition.");
  const revision = result.revisions.find(row => row.revisionNumber === result.currentRevision);
  if (!revision) throw new Error("The current encounter revision is missing.");
  const legacy=command.legacyPokemonId?require('./route-legacy-choice.js').candidates(state,player.id,revision).find(p=>p.id===command.legacyPokemonId):null;
  if(command.legacyPokemonId&&!legacy)throw Error('Choose an eligible matching Legacy Pokémon.');
  if(legacy){
    const key=require('./private-gameplay-delivery.js').gymKey(state);
    function refers(v){if(!v||typeof v!=='object')return false;if(v.series&&v.gym&&(v.series!==state.series||Number(v.gym)!==Number(state.gym)))return false;return v.pokemonRecordId===legacy.id||v.rosterInstanceId===legacy.id||Object.values(v).some(refers);}
    if([state.teambuilder,state.battleTeams?.[key],game?.serverLockedTeams?.[key]].some(refers))throw Error('Remove this Legacy Pokémon from current team selections first.');
  }
  const acquisitionId = `route-acquisition-${randomUUID()}`;
  let pokemon = require("./versions/next-action-phase/implementation/route-pokemon-acquisition.js").createCanonicalRoutePokemonRecord(state,
    { playerId: player.id, seriesId: state.series, routeNumber: route.routeNumber, result, acquisitionId, now }).pokemon;
  const tierMap = forms.buildTierMap({ ...tiers, overrides: state.pokemonTierOverrides || {}, key: identity.getPokemonIndexKey, normalizeName: identity.normalizePokemonName, displayName: value => String(value) });
  const tier = tierMap[identity.getPokemonIndexKey(pokemon.name)];
  const family = String(revision.battleTier?.id || "").replace(/-elite$/, "");
  Object.assign(pokemon, { currentEvolutionStage: catalog.teambuilderEvolutionStageIndex(pokemon.name), evolutionLineId: catalog.teambuilderEvolutionLineId(pokemon.name),
    seriesEvolutionLockSpeciesId: "", seriesEvolutionLockSpeciesName: "", seriesEvolutionLockSeriesId: "", seriesEvolutionLockCreatedAt: "",
    facilityStatus: "", unavailableUntil: null, spriteUrl: "", chosenSpriteKey: identity.normalizePokemonApiName(pokemon.name), sourceTier: family, acquisitionTier: family,
    gameCornerMetadata: { tier: family, acquisitionFamily: family, battleTier: tier?.balanceTier || revision.battleTier?.id || "",
      battleTierLabel: tier?.balanceTierLabel || revision.battleTier?.label || "", displayName: pokemon.name } });
  pokemon.routeEncounterMetadata.acquiredGym = Number(state.gym);
  pokemon.routeEncounterMetadata.baseSnapshot = Object.fromEntries(["name", "currentSpecies", "acquiredSpeciesId", "currentEvolutionStage", "evolutionLineId", "spriteUrl", "chosenSpriteKey", "gameCornerMetadata"]
    .map(key => [key, structuredClone(pokemon[key])]));
  if(legacy){
    const metadata=structuredClone(pokemon.routeEncounterMetadata);
    metadata.legacyPokemonId=legacy.id;
    metadata.previousRouteEncounterMetadata=structuredClone(legacy.routeEncounterMetadata||null);
    pokemon={...structuredClone(legacy),status:'Active',rosterType:'Active',rosterStatus:'active',effectBuffs:structuredClone(legacy.effectBuffs||[]),routeEncounterMetadata:metadata};
    delete pokemon.legacyPool;
  }
  const opportunity = route.pendingEncounterOpportunities.find(row => row.opportunityId === result.opportunityId);
  const apexEligible = ["safari", "safari-elite", "poke", "poke-elite"].includes(tier?.balanceTier || revision.battleTier?.id);
  const failed=(opportunity?.encounterBalls||[]).filter(d=>!policy.allowed(d.kind,d.name,apexEligible,effects.customizationLegality));
  if(failed.length&&command.recoverBallIds===undefined){
    const error=new Error('Choose whether to recover the failed encounter Balls.'),unitPrice=require('./modifier-economy').actionPrice(state,1000);
    error.ballRecovery={resultId:result.resultId,revision:result.currentRevision,balance:Number(player.balance||0),options:failed.map(d=>({id:d.tokenInventoryId,name:d.kind==='move'?'Beast Ball':'Dream Ball',customization:d.name,cost:unitPrice.finalPrice}))};throw error;
  }
  const recover=command.recoverBallIds??[];
  if(!Array.isArray(recover)||recover.length>2||new Set(recover).size!==recover.length||recover.some(id=>typeof id!=='string'||!failed.some(d=>d.tokenInventoryId===id)))throw Error('Choose only failed Balls from this encounter.');
  const unitPrice=require('./modifier-economy').actionPrice(state,1000),listedCost=1000*recover.length,
    price={...unitPrice,listedPrice:listedCost,modifierAdjustment:unitPrice.modifierAdjustment*recover.length,finalPrice:unitPrice.finalPrice*recover.length},cost=price.finalPrice,balance=Number(player.balance||0);
  if(!Number.isFinite(balance)||balance<cost)throw Error('Insufficient funds to recover the selected Balls.');
  if(recover.some(id=>(state.players||[]).some(p=>(p.inventory||[]).some(t=>t.id===id))))throw Error('A recovery Token already exists; resolve its inventory history first.');
  if(cost){
    player.balance=balance-cost;
    (state.moneyLedger||=[]).unshift({id:randomUUID(),playerId:player.id,amount:-cost,direction:'spend',sourceType:'encounter-ball-recovery',sourceLabel:'Encounter Ball recovery',series:state.series,gym:Number(state.gym),phase:'action',timestamp:now,balanceBefore:balance,balanceAfter:player.balance,acquisitionId,gymModifierIds:price.modifierIds,gymModifierAdjustment:price.modifierAdjustment});
  }
  pokemon.routeEncounterMetadata.ballOutcomes = (opportunity?.encounterBalls || []).map(declaration => {
    const eligible = policy.allowed(declaration.kind, declaration.name, apexEligible, effects.customizationLegality);
    if (eligible) {
      const label = declaration.kind === "move" ? "Beast Ball" : "Dream Ball";
      pokemon.effectBuffs.push({ id: `${declaration.id}:${pokemon.id}`, type: declaration.kind === "move" ? "moveGrant" : "abilityGrant", status: "active", sourceType: "token",
        sourceEffectId: declaration.id, sourceName: label, sourceLabel: label, label: `${label}: ${declaration.name}`, clearable: true, duration: "permanent", series: state.series, gym: state.gym,
        ...(declaration.kind === "move" ? { mode: "specific-moves", moveNames: [declaration.name], pokemonRecordId: pokemon.id } : { abilityName: declaration.name }) });
    } else if (recover.includes(declaration.tokenInventoryId)) {
      if(!declaration.consumedToken||declaration.consumedToken.id!==declaration.tokenInventoryId)throw Error('The consumed Ball record is unavailable.');
      player.inventory.push(structuredClone(declaration.consumedToken));
    }
    return { kind: declaration.kind, name: declaration.name, status: eligible ? "granted" : recover.includes(declaration.tokenInventoryId)?"refunded":"consumed", recoveryCost:recover.includes(declaration.tokenInventoryId)?cost/recover.length:0, tokenInventoryId: declaration.tokenInventoryId };
  });
  state.pokemonRecords ||= [];
  if(legacy)state.pokemonRecords[state.pokemonRecords.findIndex(p=>p.id===legacy.id)]=pokemon;else state.pokemonRecords.unshift(pokemon);
  const acquisition = { acquisitionId, resultId: result.resultId, routeId: route.routeId, routeNumber: route.routeNumber, residentId: revision.residentId,
    speciesId: revision.speciesId, displayName: revision.displayName, battleTier: structuredClone(revision.battleTier), playerId: player.id, status: "finalized",
    rosterPokemonId: pokemon.id, finalRevision: result.currentRevision, createdRevision: Number(routes.revision || 0) };
  (route.finalizedAcquisitions ||= []).push(acquisition);
  Object.assign(result, { status: "acquired", finalizedAcquisitionId: acquisitionId });
  for (const record of producers(state).filter(row => row.resultId === result.resultId)) {
    Object.assign(record, { acquisitionId, pokemonRecordId: pokemon.id, status: "settled", settlementStatus: "settled" });
    Object.assign(record.causalChain ||= {}, { acquisitionId, pokemonRecordId: pokemon.id });
  }
  routes.counters ||= {}; routes.counters.acquisition = Number(routes.counters.acquisition || 0) + 1; routes.revision++;
  for (const owner of state.players) {
    const owned = state.pokemonRecords.filter(row => row.trainerId === owner.id && !["Released", "Removed"].includes(row.status));
    owner.pokemonIds = owned.map(row => row.id); owner.pokemon = owned.map(row => row.name);
  }
  state.pokemonLog = [{ id: randomUUID(), pokemonId: pokemon.id, pokemonName: pokemon.name, trainerId: player.id, action: "Route Encounter", series: state.series,
    gym: route.routeNumber, notes: `Acquired from Route ${route.routeNumber}.`, timestamp: now }, ...(state.pokemonLog || [])].slice(0, 300);
  (state.log ||= []).unshift({ id: randomUUID(), action: "pokemon", category: "pokemon", type: "route-acquisition", playerId: player.id, player: player.name,
    item: `Acquired ${pokemon.name} from Route ${route.routeNumber}`, series: state.series, gym: state.gym, phase: "action", timestamp: now, undoable: true, undone: false,
    undoData: { actionType: "undoRouteAcquisition", playerId: player.id, actionId: command.actionId, routeId: route.routeId, resultId: result.resultId, pokemonId: pokemon.id, acquisitionId, ...(legacy?{legacyPokemonId:legacy.id}:{}) } });
  const child = action.routePassChildId && producers(state).find(row=>row.actionId===action.routePassChildId && row.settlementStatus!=='settled');
  return { actionId: command.actionId, routeNumber: route.routeNumber, resultId: result.resultId, pokemonRecordId: pokemon.id,
    ...(child ? {nextActionId:child.actionId,nextOpportunityId:child.opportunityId} : {}) };
}
module.exports = { apply };
