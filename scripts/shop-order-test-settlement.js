'use strict';
const assert=require('node:assert/strict');
module.exports=function settle(game){
  const host=require('../room-authority').ownerId(game);
  const r=require('../shop-commands').execute(game,host,{command:'settle-orders',playerId:game.state.players[0].id,requestId:'close-'+game.version,expectedVersion:game.version},'now');
  assert.equal(r.ok,true,r.error);return r.game;
};
