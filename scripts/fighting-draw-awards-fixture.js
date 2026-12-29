'use strict';
module.exports=function(kind,{secondary=false}={}){
 const g=require('./fighting-draw-market-fixture')('draft',{secondary}),s=g.state,key='Kanto:G3';
 s.testingTools={freeMode:true};s.moneyLedger=[];s.modifierInstances=(s.modifierInstances||[]).filter(row=>row.modifierId==='double-major');
 s.players[1].trainerClass='Sage';s.classStateByPlayerId.b={className:'Sage',instanceId:'sage-b'};
 require('./double-major-test-fixture')(s,'b','Blackbelt');
 g.gymEventEngine={evaluations:[],procedures:[]};
 if(kind==='contest'){
  for(const id of ['c','d','e'])s.players.push({id,name:id,balance:10000,inventory:[],pokemon:[],pokemonIds:[],siteUserId:'host'});
  s.pokemonRecords=s.players.map(p=>({id:'entry-'+p.id,name:'Pikachu',currentSpecies:'Pikachu',trainerId:p.id,status:'Active',rosterType:'Active',effectBuffs:[]}));
  require('../team-rule-context').syncOwnershipLists(s);
  const participants=s.players.map(p=>p.id),entries=Object.fromEntries(participants.map(id=>[id,'entry-'+id])),votes={a:'entry-b',b:'entry-a',c:'entry-a',d:'entry-b',e:'entry-c'};
  const rounds=Array.from({length:5},()=>({category:'The Real MVP',entries:{...entries},votes:{...votes}}));
  const contest={participants,order:['The Real MVP','Most Wins','Most Deaths','Lowest-Tier Standout','Most Unexpected Hero'],rounds,results:require('../event-rival-contest').standings(participants,rounds),draws:{}};
  const names=require('../event-contest-rewards').speciesPool(s).filter(name=>require('pokemon-showdown').Dex.species.get(require('../pokemon-identity').normalizePokemonApiName(name)).types.includes('Fighting'));
  if(!names.length)throw Error('No Fighting Contest fixture species.');contest.draws={a:names[0],b:names[0]};
  g.gymEventEngine.procedures=[{id:'contest',eventId:'rival-contest',series:s.series,gym:s.gym,timing:'gym-opening',status:'awaiting-rewards',contest}];
  s.openingFlow.contest=require('../event-rival-contest').view(g.gymEventEngine.procedures[0]);
 }else{
  const id=kind==='weighted'?'adoption-selection':'modifier:'+key+':mystery-adoption';
  g.modifierEffectLedger={instances:[{id,instanceId:id,modifierId:'mystery-adoption',gymKey:key,status:'undone',adoptions:s.players.map(p=>({pokemon:{trainerId:p.id,name:'Machop'}}))}],receipts:[],events:[]};
  delete g.openingFlowLedger;delete s.openingFlow;
  if(kind==='weighted')g.openingFlowLedger={id:'opening',gymKey:key,stage:'modifiers',receipts:[],history:[],generation:{instances:[{instanceId:id,modifierId:'mystery-adoption',gymKey:key,status:'pending',source:'natural',activationOrder:1,contributesToLoad:true,parameters:{}}]}};
  if(kind==='roulette'){
   s.currentPhase=s.phase='action';s.phaseState[key].currentPhase='action';s.phaseState[key].flowState='action';
   g.modifierEffectLedger={instances:[],receipts:[],events:[]};
  }
 }
 return g;
};
