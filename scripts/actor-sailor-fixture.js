'use strict';
const {fixture,send,done,reload,answer,privateTeams}=require('./protagonist-performance-fixture');
const {cast,gymId}=require('./actor-weather-fixture');
const hand='sailor.helping-hand',tech='sailor.smuggled-technique';
const tx=require('../transaction-commands');
function actions(native=false){
  const g=fixture('Sailor','action',true);
  return native?g:cast(g,hand,'b');
}
function gift(g,from='b',to='c'){
  return send(g,'helping-hand',{instanceId:g.state.classStateByPlayerId[from].instanceId,gymId,toPlayerId:to},from,tx);
}
function draft(native=false,item='Splash Plate',move='Surf'){
  const g=privateTeams('Sailor',true);
  for(const p of g.state.players){
    p.inventory.push({id:p.id+'plate',type:'ITEM',name:item},{id:p.id+'spare',type:'ITEM',name:item});
    Object.assign(g.state.teambuilder.buildsByPlayerId[p.id][0].slots[0],{item,itemInventoryItemId:p.id+'plate',moves:move?[move]:[]});
  }
  return native?g:cast(g,tech,'b');
}
const submit=(game,id='b')=>send(game,'submit-team',{gymId,buildId:id},id);
const accepted=()=>done(answer(done(gift(actions(true),'a'))));
const prepared=()=>done(submit(draft(true),'a'));
function knockOff(substitute,declare=false){
  const game=draft(),base=require('./referee-response-fixture').undeclaredFixture();
  game.state.teambuilder.buildsByPlayerId.a[0].slots[0].moves=['Scratch'];
  const g=done(submit(done(submit(game)),'a')),s=g.state;
  if(substitute)require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'bmon'},{series:'Kanto',gym:3});
  if(declare){
    s.players[0].inventory.push({id:'knock-token',name:'Knock Off',type:'TOKEN',tokenDefinitionId:'knock-off-curse'});
    return g;
  }
  const {interactionEvents,tokenConsumptions,liveTable}=base.state;
  Object.assign(s,{interactionEvents,tokenConsumptions,liveTable});
  g.activity=base.activity;
  const event=interactionEvents[0],spent=tokenConsumptions[0];
  Object.assign(event,{gym:3,phase:'battle',eligiblePlayerIds:['a','b']});
  Object.assign(event.payload,{tokenId:'knock-off-curse',tokenName:'Knock Off',targetPokemonId:'bmon',targetPlayerId:'b',
    speciesName:'Charmander',choiceKind:'item',moveName:'Splash Plate'});
  Object.assign(spent,{tokenDefinitionId:'knock-off',tokenName:'Knock Off'});
  Object.assign(spent.inventoryItem,{tokenDefinitionId:'knock-off',name:'Knock Off'});
  return require('./referee-response-fixture').passAll(reload(g));
}
module.exports={knockOff,actions,gift,accepted,draft,submit,prepared,hand,tech,gymId,answer,done,send,reload};
