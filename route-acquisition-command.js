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
  .filter(row => ["route-exploration", "extra-encounter-token", "master-ball-token", "migration-encounter", "steel-spark", "collector-wheel"].includes(row.type));
function apply(state, routes, player, command, now, game, ballGrants=[], fixedAcquisitionId, fishermanCopy, bonuses) {
  const action = producers(state).find(row => (row.actionId || row.operationId) === command.actionId);
  const fly=fixedAcquisitionId&&game?.flyVisits?.[action?.opportunityId];
  const controlledFly=fly?.status==='choosing'&&fly.actionId===action.actionId&&
    fly.playerId===player.id&&fly.takeover?.originalPlayerId===action.playerId;
  if (!action || (action.playerId !== player.id && !controlledFly) || action.gym != null && Number(action.gym) !== Number(state.gym)) throw new Error("Choose your current Route encounter.");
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
  if(result.secondChance&&(result.secondChance.stage!=='chosen'||command.useChosenCatch))throw Error('Finish Second Chance and acquire the chosen result.');
  if(result.luckyBreak?.pending)throw Error('Finish Lucky Break first.');
  if(result.dejaVu)throw Error('Choose your Déjà Vu replacement first.');
  if(result.premiumSelection?.status==='choosing')throw Error('Choose your Premium Selection Pokémon first.');
  if(result.encounterExpert&&command.useChosenCatch)throw Error('Keep the Encounter Expert replacement.');
  if(result.premiumSelection&&command.useChosenCatch)throw Error('Acquire the selected Premium Selection Pokémon.');
  if(result.bugNet?.forced&&command.useChosenCatch)throw Error('The Bug Net replacement must be acquired.');
  const revision = command.useChosenCatch?require('./fisherman-chosen-catch').acquisition(state,route,result,player):result.revisions.find(row => row.revisionNumber === result.currentRevision);
  if (!revision) throw new Error("The current encounter revision is missing.");
  const legacy=command.legacyPokemonId?require('./route-legacy-choice.js').candidates(state,player.id,revision).find(p=>p.id===command.legacyPokemonId):null;
  if(command.legacyPokemonId&&!legacy)throw Error('Choose an eligible matching Legacy Pokémon.');
  if(legacy)require('./route-legacy-choice').assertAvailable(state,legacy.id,game?.serverLockedTeams);
  const acquisitionId = fixedAcquisitionId||`route-acquisition-${randomUUID()}`;
  let pokemon = require("./versions/next-action-phase/implementation/route-pokemon-acquisition.js").createCanonicalRoutePokemonRecord(state,
    { playerId: player.id, seriesId: state.series, routeNumber: route.routeNumber, result:command.useChosenCatch?{...result,revisions:result.revisions.map(r=>r.revisionNumber===result.currentRevision?revision:r)}:result, acquisitionId, now }).pokemon;
  const tierMap = forms.buildTierMap({ ...tiers, overrides: state.pokemonTierOverrides || {}, key: identity.getPokemonIndexKey, normalizeName: identity.normalizePokemonName, displayName: value => String(value) });
  const tier = tierMap[identity.getPokemonIndexKey(pokemon.name)];
  const family = String(revision.battleTier?.id || "").replace(/-elite$/, "");
  Object.assign(pokemon, { currentEvolutionStage: catalog.teambuilderEvolutionStageIndex(pokemon.name), evolutionLineId: catalog.teambuilderEvolutionLineId(pokemon.name),
    seriesEvolutionLockSpeciesId: "", seriesEvolutionLockSpeciesName: "", seriesEvolutionLockSeriesId: "", seriesEvolutionLockCreatedAt: "",
    facilityStatus: "", unavailableUntil: null, spriteUrl: "", chosenSpriteKey: identity.normalizePokemonApiName(pokemon.name), sourceTier: family, acquisitionTier: family,
    gameCornerMetadata: { tier: family, acquisitionFamily: family, battleTier: tier?.balanceTier || revision.battleTier?.id || "",
      battleTierLabel: tier?.balanceTierLabel || revision.battleTier?.label || "", displayName: pokemon.name } });
  pokemon.routeEncounterMetadata.acquiredGym = Number(state.gym);
  if(command.useChosenCatch)pokemon.routeEncounterMetadata.chosenCatch={residentId:revision.residentId,rolledResidentId:result.revisions.find(r=>r.revisionNumber===result.currentRevision).residentId};
  pokemon.routeEncounterMetadata.baseSnapshot = Object.fromEntries(["name", "currentSpecies", "acquiredSpeciesId", "currentEvolutionStage", "evolutionLineId", "spriteUrl", "chosenSpriteKey", "gameCornerMetadata"]
    .map(key => [key, structuredClone(pokemon[key])]));
  if(legacy)pokemon=require('./route-legacy-choice').restore(legacy,pokemon.routeEncounterMetadata);
  const opportunity = route.pendingEncounterOpportunities.find(row => row.opportunityId === result.opportunityId);
  const decisionId = randomUUID();
  const apexEligible = ["safari", "safari-elite", "poke", "poke-elite"].includes(tier?.balanceTier || revision.battleTier?.id);
  const recoveryId=d=>d.perkId==='beast-in-a-dream'?d.id:d.tokenInventoryId;
  const failed=(opportunity?.encounterBalls||[]).filter(d=>!policy.allowed(d.kind,d.name,apexEligible,effects.customizationLegality,state));
  if(failed.length&&command.recoverBallIds===undefined){
    const error=new Error('Choose whether to recover the failed encounter Balls.'),unitPrice=require('./modifier-economy').actionPrice(state,1000);
    error.ballRecovery={resultId:result.resultId,revision:result.currentRevision,balance:Number(player.balance||0),options:failed.map(d=>({id:recoveryId(d),
      name:d.perkId?'Beast In A Dream':d.kind==='move'?'Beast Ball':'Dream Ball',customization:d.name,cost:unitPrice.finalPrice}))};throw error;
  }
  const recover=command.recoverBallIds??[];
  if(!Array.isArray(recover)||recover.length>2||new Set(recover).size!==recover.length||recover.some(id=>typeof id!=='string'||!failed.some(d=>recoveryId(d)===id)))throw Error('Choose only failed Balls from this encounter.');
  const unitPrice=require('./modifier-economy').actionPrice(state,1000),listedCost=1000*recover.length,
    price={...unitPrice,listedPrice:listedCost,modifierAdjustment:unitPrice.modifierAdjustment*recover.length,finalPrice:unitPrice.finalPrice*recover.length},cost=price.finalPrice,balance=Number(player.balance||0);
  if(!Number.isFinite(balance)||(cost>0&&balance<cost))throw Error('Insufficient funds to recover the selected Balls.');
  const recoveredDreamUse=failed.find(d=>d.perkId==='beast-in-a-dream'&&recover.includes(d.id))?.id;
  if(recover.some(id=>id!==recoveredDreamUse&&(state.players||[]).some(p=>(p.inventory||[]).some(t=>t.id===id))))throw Error('A recovery Token already exists; resolve its inventory history first.');
  if(cost){
    player.balance=balance-cost;
    (state.moneyLedger||=[]).unshift({id:randomUUID(),playerId:player.id,amount:-cost,direction:'spend',sourceType:'encounter-ball-recovery',sourceLabel:'Encounter Ball recovery',series:state.series,gym:Number(state.gym),phase:'action',timestamp:now,balanceBefore:balance,balanceAfter:player.balance,acquisitionId,gymModifierIds:price.modifierIds,gymModifierAdjustment:price.modifierAdjustment});
  }
  pokemon.routeEncounterMetadata.ballOutcomes = (opportunity?.encounterBalls || []).map(declaration => {
    const eligible = policy.allowed(declaration.kind, declaration.name, apexEligible, effects.customizationLegality,state);
    const perk=declaration.perkId==='beast-in-a-dream';
    const recovered=recover.includes(recoveryId(declaration));
    let retained = false;
    if (eligible) {
      const label = perk ? "Beast In A Dream" : declaration.kind === "move" ? "Beast Ball" : "Dream Ball";
      ballGrants.push({playerId:player.id,pokemonId:pokemon.id,effectName:label,applicationId:declaration.id});
      pokemon.effectBuffs.push({ id: `${declaration.id}:${pokemon.id}`, type: declaration.kind === "move" ? "moveGrant" : "abilityGrant", status: "active", sourceType: perk ? "perk" : "token",
        sourceEffectId: declaration.id, sourceName: label, sourceLabel: label, label: `${label}: ${declaration.name}`, clearable: true, duration: "permanent", series: state.series, gym: state.gym,
        ...(declaration.kind === "move" ? { mode: "specific-moves", moveNames: [declaration.name], pokemonRecordId: pokemon.id } : { abilityName: declaration.name }) });
      if(!perk)retained = require('./modifier-token-holiday').retainDirect(state,player.id,declaration.tokenInventoryId,
        declaration.kind === 'move' ? 'beast-ball-token' : 'dream-ball-token',decisionId);
    } else if (!perk && recovered) {
      if(!declaration.consumedToken||declaration.consumedToken.id!==declaration.tokenInventoryId)throw Error('The consumed Ball record is unavailable.');
      player.inventory.push(structuredClone(declaration.consumedToken));
    }
    if (retained) {
      if (declaration.consumedToken?.id!==declaration.tokenInventoryId ||
        state.players.some(owner=>owner.inventory?.some(row=>row.id===declaration.tokenInventoryId))) {
        throw Error('Token Holiday could not return the exact Ball safely.');
      }
      player.inventory.push(structuredClone(declaration.consumedToken));
    }
    return { kind: declaration.kind, name: declaration.name, status: eligible ? "granted" : recovered?"refunded":"consumed",
      recoveryCost:recovered?unitPrice.finalPrice:0,...(perk?{perkId:declaration.perkId,declarationId:declaration.id}:{tokenInventoryId:declaration.tokenInventoryId}) };
  });
  require('./fisherman-route').reward(state,result,now,fishermanCopy);
  require('./modifier-acquisition-rewards').award(state,player,pokemon,acquisitionId,now);
  state.pokemonRecords ||= [];
  if(legacy)state.pokemonRecords[state.pokemonRecords.findIndex(p=>p.id===legacy.id)]=pokemon;else state.pokemonRecords.unshift(pokemon);
  for(const payment of require('./insurance-fraud').applyRosterEntry(state,pokemon,now))payment.acquisitionId=acquisitionId;
  const fighting=require('./class-fighting-draw');
  const origin=game&&{sourceKey:fixedAcquisitionId||fighting.routeKey(game,route,result,action),sourceId:acquisitionId,now};
  if(bonuses?.queue)require('./class-bonus-roll').enqueue(state,bonuses.queue,pokemon,origin.sourceKey,origin.sourceId);
  else if(bonuses)Object.assign(bonuses,require('./class-bonus-choice').start(game,pokemon,{...origin,useFlockBonus:command.useFlockBonus}));
  const fightingDraw=bonuses?bonuses.fightingDraw:game&&fighting.award(game,pokemon,origin);
  const flockBonus=bonuses?.flockBonus;
  const acquisition = { ...(recoveredDreamUse?{recoveredDreamUse}:{}), ...(flockBonus?{flockBonusGym:Number(state.gym)}:{}), acquisitionId, resultId: result.resultId, routeId: route.routeId, routeNumber: route.routeNumber, residentId: revision.residentId,
    speciesId: revision.speciesId, displayName: revision.displayName, battleTier: structuredClone(revision.battleTier), playerId: player.id, status: "finalized",
    rosterPokemonId: pokemon.id, finalRevision: result.currentRevision, createdRevision: Number(routes.revision || 0) };
  require('./class-sailor-voyage').settle(state,opportunity,pokemon,acquisition,now);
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
  (state.log ||= []).unshift({ id: decisionId, action: "pokemon", category: "pokemon", type: "route-acquisition", playerId: player.id, player: player.name,
    item: `Acquired ${pokemon.name} from Route ${route.routeNumber}${flockBonus?`; Flock Bonus: ${flockBonus.pokemon.name}`:''}${fightingDraw?`; Fighting Draw: ${fightingDraw.pokemon.name}`:''}`, series: state.series, gym: state.gym, phase: "action", timestamp: now, undoable: true, undone: false,
    undoData: { actionType: "undoRouteAcquisition", playerId: player.id, actionId: command.actionId, routeId: route.routeId, resultId: result.resultId, pokemonId: pokemon.id, acquisitionId, fightingDraw, flockBonus, ...(legacy?{legacyPokemonId:legacy.id}:{}) } });
  const visit=action.type==='master-ball-token' ? producers(state).find(row=>row.type==='route-exploration' && row.opportunityId===action.opportunityId) : action;
  const reunion=legacy && require('./perk-family-reunion').queue(state,route,visit||action,opportunity,revision,legacy.id);
  const child = reunion?.action || visit?.routePassChildId && producers(state).find(row=>row.actionId===visit.routePassChildId && row.settlementStatus!=='settled');
  if(game)require('./perk-route-cartographer').reveal(game,state,route,result);
  require('./bug-route-commands').offer(state,result,player,revision);
  return { actionId: command.actionId, routeNumber: route.routeNumber, resultId: result.resultId, pokemonRecordId: pokemon.id,
    ...(child && result.webHarvest?.status!=='pending' ? {nextActionId:child.actionId,nextOpportunityId:child.opportunityId} : {}) };
}
module.exports = { apply };
