'use strict';
module.exports=function(kind,{secondary=false}={}){
 const g=require('./fighting-draw-producer-fixture')('trade',{secondary}),s=g.state,key='Kanto:G3';
 s.pokemonRecords=[];require('../team-rule-context').syncOwnershipLists(s);
 s.currentPhase=kind==='draft'?'start':'battle-results';s.phase=s.currentPhase;s.phaseState={[key]:{currentPhase:s.currentPhase,flowState:kind==='draft'?'preGym':'gymPayout',battlePhase:{revisionWindows:[],revisionOperations:[]}}};
 const options=require('../event-contest-rewards').speciesPool(s,1),fight=name=>require('pokemon-showdown').Dex.species.get(require('../pokemon-identity').normalizePokemonApiName(name)).types.includes('Fighting');
 const chosen=options.filter(fight).slice(0,2);if(chosen.length!==2)throw Error('Two Fighting Event rewards are required.');
 const pool=[...chosen,...options.filter(name=>!chosen.includes(name))].slice(0,kind==='draft'?5:3);
 const row={id:'market-'+kind,eventId:kind==='draft'?'draft-night':'pokemon-auction',series:s.series,gym:s.gym,timing:kind==='draft'?'gym-opening':'post-payout',status:'choosing',
  market:{order:['a','b'],pool,index:0,awards:[],moves:[],...(kind==='auction'?{bid:{active:['a','b'],turn:'a',high:null}}:{})}};
 g.gymEventEngine={evaluations:[],procedures:[row]};
 if(kind==='draft'){
  g.openingFlowLedger={id:'flow',gymKey:key,profile:'forecasts',stage:'setup',order:['a','b'],cursor:0,receipts:[],history:[],generation:{instances:[]}};
  s.openingFlow={id:'flow',gymKey:key,stage:'setup',modifiers:[],events:[],draftNight:require('../event-acquisition-market').view(row)};
 }else{
  const log={id:'payment-log',type:'gym-payment',item:'Paid fixture Battle Results'};s.log=[log];
  g.gymPayments={payments:[{id:'paid',gymKey:key,result:{id:'results',battleRecordIds:[]},sourceBattles:[],changes:[],log}]};s.gymResults=[{id:'results',series:s.series,gym:s.gym,paymentId:'paid',battleRecordIds:[]}];
  s.pokemonAuction=require('../event-auction-commands').project(g,row);
 }
 return g;
};
