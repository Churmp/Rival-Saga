'use strict';
function fixture(eventId,{secondary=false,protection=''}={}){
 const players=['a','b'].map(id=>({id,name:id,siteUserId:id,balance:10000,inventory:[],seriesPerformance:[{label:'Kanto',sagaPoints:id==='a'?0:1}],trainerClass:'Blackbelt',trainerClassInstanceId:'class-'+id}));
 const state={series:'Kanto',gym:3,currentPhase:'start',phaseState:{'Kanto:G3':{currentPhase:'start',flowState:'gymStart'}},players,
  pokemonRecords:players.flatMap(p=>[0,1].map(i=>({id:p.id+i,trainerId:p.id,name:i?'Abra':p.id==='a'?'Tyrogue':'Machop',status:'Active',rosterType:'Active'}))),classStateByPlayerId:Object.fromEntries(players.map(p=>[p.id,{className:p.trainerClass,instanceId:p.trainerClassInstanceId}])),modifierInstances:[],lingeringStatuses:[],moneyLedger:[],pokemonLog:[],log:[],interactionEvents:[],effectOperations:[],gymResults:[{key:'Kanto:G2',series:'Kanto',gym:2,finalizedAt:'previous',placements:[{playerId:'a',rank:2},{playerId:'b',rank:1}]}]};
 if(secondary){players[0].trainerClass='Sage';state.classStateByPlayerId.a.className='Sage';require('./double-major-test-fixture')(state,'a','Blackbelt');}
 if(protection==='substitute')require('../token-control-effects').resolveSubstitutePlacement(state,{targetPokemonId:'b0'},{series:'Kanto',gym:3,makeId:()=> 'sub'});
 if(['insurance','guardian'].includes(protection))state.lingeringStatuses.push({id:protection,type:protection==='insurance'?'victory-road-insurance-policy':'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:2,payload:{uses:{}}});
 if(protection==='presence'){players[1].trainerClass='Ace Trainer';state.classStateByPlayerId.b={className:'Ace Trainer',instanceId:'class-b',presence:2,presenceGymKey:'Kanto:G3'};}
 require('../team-rule-context').syncOwnershipLists(state);
 return {version:1,members:[{userId:'host',role:'owner'},{userId:'a',role:'player'},{userId:'b',role:'player'}],state,openingEventPresenceGymKey:'Kanto:G3',
  latestCompletedBattleTargets:{series:'Kanto',gym:2,previewRequestId:'previous',pokemonIds:state.pokemonRecords.map(p=>p.id)},
  openingFlowLedger:{id:'flow',gymKey:'Kanto:G3',profile:'forecasts',stage:'setup',order:['a','b'],cursor:0,receipts:[],history:[],generation:{instances:[]}},gymEventEngine:{evaluations:[],procedures:[{id:'event-roster',eventId,timing:'gym-opening',series:'Kanto',gym:3,status:'scheduled'}]}};
}
function pick(game){const s=game.gymEventEngine.procedures[0].rosterEvent,playerId=s.order[s.choices.length],available=s.plan.participants.filter(p=>!s.choices.some(c=>c.pokemonId===p.pokemonId));
 const target=available.find(p=>p.ownerId!==playerId&&['a0','b0'].includes(p.pokemonId))||available.find(p=>p.ownerId!==playerId)||available[0];return {command:'cut-pick',playerId,targetId:target.pokemonId};}
module.exports={fixture,pick};
