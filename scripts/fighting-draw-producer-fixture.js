'use strict';
function fixture(kind,{secondary=false}={}){
 const game={version:1,members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'},{userId:'bob',role:'player'}],state:{
  series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[
   {id:'a',siteUserId:'alice',name:'A',balance:10000,inventory:[],pokemon:[],pokemonIds:[],trainerClass:secondary?'Sage':'Blackbelt'},
   {id:'b',siteUserId:'bob',name:'B',balance:10000,inventory:[],pokemon:[],pokemonIds:[],trainerClass:'Blackbelt'}],
  pokemonRecords:[],transactions:[],interactionEvents:[],actionServiceSessions:[],log:[],teambuilder:{},battleTeams:{},
  classStateByPlayerId:{a:{className:secondary?'Sage':'Blackbelt',instanceId:'belt-a'},b:{className:'Blackbelt',instanceId:'belt-b'}}}};
 if(secondary)require('./double-major-test-fixture')(game.state,'a','Blackbelt');
 if(kind==='trade'){
  game.state.pokemonRecords=['Machop','Mankey'].map((name,i)=>({id:'mon-'+i,name,currentSpecies:name,trainerId:i?'b':'a',status:'Active',rosterType:'Active',effectBuffs:[]}));
  require('../team-rule-context').syncOwnershipLists(game.state);
  return game;
 }
 const timing=require('../provisional-declaration-runtime');
 const gym=timing.actionGymState(game.state,{create:true});gym.turnOrderPlayerIds=['a','b'];
 timing.reserveDestination(game.state,{playerId:'a',locationId:'gamecorner',serviceId:'gamecorner-visit',actionNumber:1,requestId:'reserve'},'now');
 const visit=require('../game-corner-commands').execute(game,'alice',{command:'start',playerId:'a',requestId:'visit',expectedVersion:game.version},'now');
 if(!visit.ok)throw Error(visit.error);
 const pokemon=require('../token-roulette-commands').huntCandidates(visit.game.state,'a').find(p=>p.name==='Terrakion');
 if(!pokemon)throw Error('Terrakion Hunt fixture is no longer eligible.');
 visit.game.state.actionServiceSessions[0].hunt={status:'playing',stage:'choice',round:4,offers:[{label:pokemon.name,pokemon,bonuses:['training']}],rewards:[],bonusActions:0};
 return visit.game;
}
module.exports=fixture;
