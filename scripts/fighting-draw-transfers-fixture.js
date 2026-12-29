'use strict';
const assert=require('node:assert/strict');
function fixture(kind,{secondary=false,protection=''}={}){
 let game;
 if(kind==='steal'){
  game=require('./referee-response-fixture').undeclaredFixture();
  const event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
  Object.assign(event.payload,{tokenId:'steal-token',tokenName:'Steal',targetPokemonId:'abra',speciesName:'Machop',targetPokemonName:'Machop',targetPlayerId:'b'});
  Object.assign(spent,{tokenDefinitionId:'steal-token',tokenName:'Steal'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'steal-token',name:'Steal'});
  Object.assign(game.state.pokemonRecords[0],{name:'Machop',currentSpecies:'Machop',effectBuffs:[]});
  game.activity=[structuredClone(event)];
 }else{
  const players=['a','b'].map(id=>({id,name:id,siteUserId:id==='a'?'alice':'bob',inventory:[],balance:10000}));
  const pokemonRecords=players.flatMap(p=>Array.from({length:6},(_,i)=>({id:p.id+i,name:i?'Abra':p.id==='a'?'Machop':'Mankey',trainerId:p.id,status:'Active',rosterType:'Active',effectBuffs:[]})));
  const state={series:'Kanto',gym:2,currentPhase:'battle-results',seriesOrder:['Kanto','Johto'],players,pokemonRecords,lingeringStatuses:[],log:[],
   gymResults:[{id:'payout',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2},{playerId:'b',rank:1}]}],
   phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad',battlePhase:{revisionWindows:[],revisionOperations:[]}}},
   battleTeams:{'Kanto:G2':Object.fromEntries(players.map(p=>[p.id,{lockedSlots:pokemonRecords.filter(r=>r.trainerId===p.id).map(r=>({pokemonRecordId:r.id}))}]))},
   battleRecords:[{id:'result',series:'Kanto',gym:2,player1Id:'a',player2Id:'b',winnerId:'a',player1Pokemon:pokemonRecords.filter(p=>p.trainerId==='a').map(p=>({pokemonId:p.id})),player2Pokemon:pokemonRecords.filter(p=>p.trainerId==='b').map(p=>({pokemonId:p.id}))}]};
  game={version:1,members:[{userId:'host',role:'owner'}],state,battlePreparationReceipts:[{gymId:'Kanto:G2',requestId:'preview',broughtPokemonByPlayer:require('../completed-battle-targets').capturePreview(state,'Kanto:G2')}]};
 }
 const s=game.state;s.classStateByPlayerId={};s.moneyLedger=[];s.interactionEvents||=[];
 for(const p of s.players){p.balance=10000;p.siteUserId=p.id==='a'?'alice':p.id==='b'?'bob':p.id;p.trainerClass='Sage';p.trainerClassInstanceId='sage-'+p.id;}
 const a=s.players.find(p=>p.id==='a');a.trainerClass=secondary?'Sage':'Blackbelt';a.trainerClassInstanceId='class-a';s.classStateByPlayerId.a={className:a.trainerClass,instanceId:'class-a'};
 if(secondary)require('./double-major-test-fixture')(s,'a','Blackbelt');
 if(kind==='forced'){const b=s.players.find(p=>p.id==='b');b.trainerClass='Blackbelt';b.trainerClassInstanceId='class-b';s.classStateByPlayerId.b={className:'Blackbelt',instanceId:'class-b'};}
 if(protection==='substitute')require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:kind==='steal'?'abra':'b0'},{series:s.series,gym:s.gym,makeId:()=> 'sub'});
 if(protection==='presence'){
  const b=s.players.find(p=>p.id==='b');b.trainerClass='Ace Trainer';b.trainerClassInstanceId='ace';s.classStateByPlayerId.b={className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+s.gym};
 }
 require('../team-rule-context').syncOwnershipLists(s);return game;
}
function open(game){
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'roster'),.99];
 let r=L.start(game,{playerId:'a',expectedVersion:game.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);game={...game,victoryRoad:r.ledger};const id=r.roll.id;
 r=L.select(game,{playerId:'a',rollId:id,expectedVersion:game.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',2),'forced-trade')});assert.equal(r.ok,true,r.reason);game={...game,victoryRoad:r.ledger};
 r=require('../victory-road-roll-commands').execute(game,game.state.players[0].siteUserId,{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:game.version,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,game.state.players[0].siteUserId,{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:[{pokemonId:'a0'},{pokemonId:'b0'}]},'now');assert.equal(r.ok,true,r.reason);return r.game;
}
module.exports={fixture,open};
