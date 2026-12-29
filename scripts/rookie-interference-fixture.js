'use strict';
const {undeclaredFixture}=require('./referee-response-fixture');
function fixture(effect="common-candy"){
 const g=undeclaredFixture(),s=g.state,e=s.interactionEvents[0],record=s.tokenConsumptions[0];
 for(const p of s.players)p.seriesPerformance=[{label:'Kanto',sagaPoints:p.id==='a'?4:1}];
 Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'}};
 Object.assign(e.payload,{tokenId:'common-candy',tokenName:'Common Candy',targetPokemonId:'abra',targetPlayerId:'b'});
 Object.assign(record,{tokenDefinitionId:'common-candy',tokenName:'Common Candy'});
 Object.assign(record.inventoryItem,{tokenDefinitionId:'common-candy',name:'Common Candy'});
 s.pokemonRecords.push(...['a','b','c'].map(owner=>({id:'other-'+owner,name:'Gible',trainerId:owner,status:'Active',rosterType:'Active'})));
 if(effect==='rebrand'){
   s.players.find(p=>p.id==='c').trainerClass='Hiker';
   Object.assign(e.payload,{tokenId:'rebrand',tokenName:'Rebrand'});delete e.payload.targetPokemonId;
   Object.assign(record,{tokenDefinitionId:'rebrand',tokenName:'Rebrand'});
   Object.assign(record.inventoryItem,{tokenDefinitionId:'rebrand',name:'Rebrand'});
   g.refereeDeclarationReceipts={[e.id]:{identity:JSON.stringify([e.id,record.id,e.actorPlayerId])}};
 }
 g.activity=[structuredClone(e)];return g;
}
module.exports=fixture;
