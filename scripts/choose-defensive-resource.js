'use strict';
const assert=require('node:assert/strict');
module.exports=function choose(game){
 const event=game.state.interactionEvents.find(e=>e.status==='open'&&(e.payload.guardianPending||e.payload.insurancePending));
 assert.ok(event,'expected a pending owner allocation');
 const kind=event.payload.guardianPending?'guardian':'insurance',offer=event.payload[kind+'Pending'];
 const player=game.state.players.find(p=>p.id===offer.playerId);
 const user=require('../room-authority').trainerOwnerId(game,player.id);
 assert.ok(user,'fixture requires an assigned trainer');
 const result=require('../'+kind+'-choice').execute(game,user,{playerId:player.id,activityId:event.id,pokemonIds:offer.pokemonIds.slice(0,offer.count),expectedVersion:game.version,requestId:'use-'+event.id},'confirmed');
 assert.ok(result.ok,result.error||result.reason);
 return result.game;
};
