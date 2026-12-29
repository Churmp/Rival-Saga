'use strict';

const { undeclaredFixture } = require('./referee-response-fixture');

module.exports = function smokeBombFixture() {
  const game = undeclaredFixture();
  const s = game.state;
  const activity = s.interactionEvents[0], spent = s.tokenConsumptions[0];
  Object.assign(activity.payload, { tokenId:'common-candy',tokenName:'Common Candy',targetType:'pokemon',targetScope:'rosterInstance',
    targetPokemonId:'abra',targetPokemonName:'Abra',targetPlayerId:'b',serverRefereeOwned:true });
  Object.assign(activity, { title:'Common Candy',targetPlayerId:'b' });
  Object.assign(spent, { tokenDefinitionId:'common-candy',tokenName:'Common Candy' });
  Object.assign(spent.inventoryItem, { tokenDefinitionId:'common-candy',name:'Common Candy' });
  game.refereeDeclarationReceipts={ root:{identity:JSON.stringify(['root','spent-root','a'])} };
  game.activity=[structuredClone(activity)];
  game.members=[{userId:'host',role:'owner'},{userId:'ninja',role:'player'},{userId:'third',role:'player'}];
  for(const [index,id] of ['host','ninja','third'].entries())Object.assign(s.players[index],{siteUserId:id,balance:10000});
  Object.assign(s.players[1],{trainerClass:'Ninja',trainerClassInstanceId:'ninja-instance'});
  s.classStateByPlayerId={ b:{className:'Ninja',instanceId:'ninja-instance'} };
  s.pokemonRecords.push({ id:'other',name:'Mew',trainerId:'a',status:'Active',rosterType:'Active' });
  return game;
};
