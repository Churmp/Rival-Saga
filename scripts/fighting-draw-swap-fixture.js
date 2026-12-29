'use strict';
const timing=require('../provisional-declaration-runtime');
function reserve(g){const gym=timing.actionGymState(g.state,{create:true});gym.turnOrderPlayerIds=['a','b'];gym.destinationCommit={id:'reserve-'+g.version,playerId:'a',status:timing.DESTINATION_STATES.ACCEPTED,locationId:'swap-meet',serviceId:'swap-meet-visit',actionNumber:1};return g;}
function fixture({secondary=false,protection=''}={}){
 const g=require('./fighting-draw-transfers-fixture').fixture('forced',{secondary,protection}),s=g.state;
 s.currentPhase='action';s.phaseState={'Kanto:G2':{currentPhase:'action',flowState:'action',battlePhase:{}}};s.battleTeams={};s.battleRecords=[];delete g.battlePreparationReceipts;
 s.pokemonRecords=s.pokemonRecords.filter(p=>['a0','b0'].includes(p.id));require('../team-rule-context').syncOwnershipLists(s);
 if(['insurance','guardian'].includes(protection))s.lingeringStatuses.push({id:'protect',type:protection==='insurance'?'victory-road-insurance-policy':'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
 require('../temporary-action-runtime').grant(s,{id:'grant',playerId:'a',type:'swap-meet',sourceId:'reward',startsAtGym:2,now:'now'});return reserve(g);
}
const command=(g,id='visit')=>({command:'visit',playerId:'a',grantId:'grant',pokemonId:'a0',targetPokemonId:'b0',requestId:id,expectedVersion:g.version});
module.exports={fixture,reserve,command};
