"use strict";
const { undeclaredFixture, passAll } = require("./referee-response-fixture");
function fixture(complete = true, withAlternate = false) {
  const game = undeclaredFixture(), event = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(event.payload, { tokenId: "surging-strikes", tokenName: "Surging Strikes", targetPokemonIds: ["abra", "second"], targetPokemonId: "abra" });
  Object.assign(spent, { tokenDefinitionId: "surging-strikes", tokenName: "Surging Strikes" });
  Object.assign(spent.inventoryItem, { tokenDefinitionId: "surging-strikes", name: "Surging Strikes" });
  Object.assign(game.state.pokemonRecords[0], { name: "Charizard", currentSpecies: "Charizard", buffs: ["Native Ribbon"] });
  game.state.pokemonRecords.push({ id: "second", name: "Sylveon", trainerId: "a", status: "Active", rosterType: "Active", buffs: ["Native Ribbon"] });
  game.latestCompletedBattleTargets = { series: "Kanto", gym: 1, previewRequestId: "prior", pokemonIds: ["abra", "second"] };
  if(withAlternate){
    game.state.pokemonRecords.push({id:'alternate',name:'Sylveon',trainerId:'b',status:'Active',rosterType:'Active'});
    game.latestCompletedBattleTargets.pokemonIds.push('alternate');
  }
  require("../surging-strikes-runtime.js").bind(game, event);
  return complete ? passAll(game) : game;
}
module.exports = fixture;
