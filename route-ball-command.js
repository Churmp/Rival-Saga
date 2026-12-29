"use strict";
const { randomUUID } = require("node:crypto");
const policy = require("./encounter-customization-rules.js");
const effects = require("./token-control-effects.js");
const data = require("./pokemon-build-data.js");
const classification = require("./move-classification-data.js");
const excluded = new Set([...(classification.singlesExcludedMoves || []), ...(classification.removedMoves || [])].map(policy.key));
function apply(state, routes, player, command, now) {
  const route = routes.routes.find(row => row.pendingEncounterOpportunities.some(op => op.opportunityId === command.opportunityId));
  const opportunity = route?.pendingEncounterOpportunities.find(row => row.opportunityId === command.opportunityId);
  if (!opportunity || opportunity.playerId !== player.id || opportunity.status !== "pending" || opportunity.consumedByResultId) throw new Error("Choose your own pending encounter before drawing.");
  const owner = [...(state.v2.actionPhaseBySeriesId?.[state.series]?.actions || []), ...(state.v2.routeEffectOperationsBySeriesId?.[state.series] || [])]
    .find(row => row.opportunityId === opportunity.opportunityId && ["route-exploration", "extra-encounter-token", "migration-encounter", "steel-spark", "collector-wheel"].includes(row.type));
  if (!owner || owner.playerId !== player.id || owner.gym != null && Number(owner.gym) !== Number(state.gym)) throw new Error("Choose an encounter belonging to this Trainer and Gym.");
  if (opportunity.encounterBalls?.some(row => row.kind === command.kind)) throw new Error("This encounter already has that Ball's choice committed.");
  const canonical = Object.values(command.kind === "move" ? data.moves : data.abilities).find(row => policy.key(row.name) === policy.key(command.name))?.name;
  if (!canonical || command.kind === "move" && excluded.has(policy.key(canonical)) || !policy.allowed(command.kind, canonical, true, effects.customizationLegality,state)) throw new Error("Choose a legal move or Ability from the available list.");
  const perk=command.perkId==='beast-in-a-dream';
  const use=perk&&require('./perk-runtime').beastInADream(state,player.id);
  if(perk&&!use)throw Error('Beast In A Dream is not available this Gym.');
  const token = !perk && (player.inventory || []).find(row => row.id === command.tokenId);
  const names = command.kind === "move" ? ["beastball", "beastballtoken"] : ["dreamball", "dreamballtoken"];
  if (!perk && (!token || ![token.canonicalId, token.canonicalDefinitionId, token.tokenDefinitionId, token.name, token.id].some(value => names.includes(policy.key(value))))) throw new Error("The exact encounter Ball is unavailable.");
  if(opportunity.familyReunionChoices)throw Error('Declare encounter Balls before the Family Reunion replacement roll.');
  if (opportunity.explorerCandidates?.length) throw Error("Declare encounter Balls before revealing Explorer’s Luck candidates.");
  const declaration = {kind:command.kind,name:canonical,playerId:player.id,createdAt:now,
    ...(perk?{id:randomUUID(),perkId:command.perkId,series:state.series,gym:state.gym,...use}:
      {id:`encounter-ball:${opportunity.opportunityId}:${token.id}`,tokenInventoryId:token.id,consumedToken:structuredClone(token)})};
  (opportunity.encounterBalls ||= []).push(declaration);
  if(!perk)player.inventory = player.inventory.filter(row => row.id !== token.id);
  routes.revision = Number(routes.revision || 0) + 1;
  (state.log ||= []).unshift({ id: randomUUID(), action: "pokemon", category: "pokemon", type: "route-encounter-ball", playerId: player.id, player: player.name,
    item: (perk?"Beast In A Dream · ":"")+`Committed ${command.kind === "move" ? "Beast Ball" : "Dream Ball"}: ${canonical} before Route ${route.routeNumber} encounter`,
    series: state.series, gym: state.gym, phase: "action", timestamp: now, undoable: true, undone: false,
    undoData: { actionType: "undoEncounterBall", playerId: player.id, routeId: route.routeId, opportunityId: opportunity.opportunityId, declarationId: declaration.id } });
  return { routeNumber: route.routeNumber, opportunityId: opportunity.opportunityId, declarationId: declaration.id };
}
module.exports = { apply };
