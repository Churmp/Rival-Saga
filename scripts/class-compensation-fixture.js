'use strict';
const fixtureBase=require('./referee-response-fixture');
function fixture(token='restrict-token',name='Restrict'){
 const g=fixtureBase.undeclaredFixture(),e=g.state.interactionEvents[0],spent=g.state.tokenConsumptions[0];g.state.players.forEach(p=>p.balance=2000);g.state.players[1].trainerClass='Rich Kid';g.state.players[1].trainerClassInstanceId='rich';g.state.classStateByPlayerId={b:{className:'Rich Kid',instanceId:'rich'}};
 Object.assign(e.payload,{tokenId:token,tokenName:name,speciesName:'Gible',targetPokemonId:'one',targetPlayerId:'b'});Object.assign(spent,{tokenDefinitionId:token,tokenName:name});Object.assign(spent.inventoryItem,{tokenDefinitionId:token,name});g.state.pokemonRecords=[{id:'one',name:'Gible',trainerId:'b',status:'Active',rosterType:'Active'},{id:'two',name:'Gible',trainerId:'b',status:'Active',rosterType:'Active'}];return g;
}
module.exports={fixture};
