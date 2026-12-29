'use strict';

module.exports = function fixture() {
  const game = require('./smoke-bomb-fixture')();
  const s = game.state, root = s.interactionEvents[0], use = s.tokenConsumptions[0];
  for (const [index, className, id] of [[0,'Hex Maniac','hex-instance'],[1,'Mystic','mystic-instance']]) {
    const player = s.players[index];
    Object.assign(player,{trainerClass:className,trainerClassInstanceId:id});
    s.classStateByPlayerId[player.id] = {className,instanceId:id};
  }
  Object.assign(root, {title:'Toxic Orb'});
  Object.assign(root.payload, {tokenId:'toxic-curse',tokenName:'Toxic Orb',speciesName:'Abra',targetScope:'globalSpecies'});
  Object.assign(use, {tokenDefinitionId:'toxic-curse',tokenName:'Toxic Orb'});
  Object.assign(use.inventoryItem, {tokenDefinitionId:'toxic-curse',name:'Toxic Orb'});
  game.activity = [structuredClone(root)];
  return game;
};
