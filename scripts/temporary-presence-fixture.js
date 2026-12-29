'use strict';
module.exports=function fixture(type='repo-office',secondary=false){
 const g={id:'temporary-presence',version:1,members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'},{userId:'bob',role:'player'}],state:{series:'Kanto',gym:2,currentPhase:'action',phaseState:{'Kanto:G2':{currentPhase:'action'}},players:[
  {id:'a',name:'Alice',siteUserId:'alice',balance:10000,inventory:[]},
  {id:'b',name:'Bob',siteUserId:'bob',balance:0,inventory:[{id:'asset',name:'Class Change',type:'TOKEN',catalogId:'class-change'}],perks:['Insurance Fraud'],trainerClass:secondary?'Sage':'Ace Trainer',trainerClassInstanceId:'owned'}],
  classStateByPlayerId:{b:{className:secondary?'Sage':'Ace Trainer',instanceId:'owned',...(secondary?{}:{presence:2,presenceGymKey:'Kanto:G2'})}},
  pokemonRecords:[{id:'own',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'},{id:'rival',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'}],
  interactionEvents:[],lingeringStatuses:[],moneyLedger:[],log:[],liveTable:{}}};
 if(secondary)Object.assign(require('./double-major-test-fixture')(g.state,'b','Ace Trainer'),{presence:2,presenceGymKey:'Kanto:G2'});
 const timing=require('../provisional-declaration-runtime'),gym=timing.actionGymState(g.state,{create:true});
 gym.turnOrderPlayerIds=['a','b'];gym.destinationCommit={id:'reserve',playerId:'a',status:timing.DESTINATION_STATES.ACCEPTED,locationId:type,serviceId:type+'-visit',actionNumber:1};
 require('../temporary-action-runtime').grant(g.state,{id:'grant',playerId:'a',type,sourceId:'reward',startsAtGym:2,now:'now'});
 return g;
};
