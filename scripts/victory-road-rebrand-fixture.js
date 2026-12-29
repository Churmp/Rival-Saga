'use strict';
const assert=require('node:assert/strict');
const history=require('../completed-battle-targets');
function fixture(){
 const players=['a','b','c'].map(id=>({id,name:id,siteUserId:id==='a'?'alice':'bob',inventory:[],trainerClass:id==='a'?'Ranger':id==='b'?'Hiker':'Fisherman'}));
 const pokemonRecords=players.flatMap(p=>Array.from({length:6},(_,i)=>({id:p.id+i,name:'Abra',trainerId:p.id,status:'Active',rosterType:'Active'})));
 const state={series:'Kanto',gym:2,currentPhase:'battle-results',seriesOrder:['Kanto','Johto'],players,pokemonRecords,lingeringStatuses:[],log:[],gymResults:[{id:'payout',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2},{playerId:'b',rank:1},{playerId:'c',rank:3}]}],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},
  battleTeams:{'Kanto:G2':Object.fromEntries(players.map(p=>[p.id,{lockedSlots:pokemonRecords.filter(r=>r.trainerId===p.id).map(r=>({pokemonRecordId:r.id}))}]))},
  battleRecords:[{id:'result',series:'Kanto',gym:2,player1Id:'a',player2Id:'b',winnerId:'a',
   player1Pokemon:pokemonRecords.filter(p=>p.trainerId==='a').map(p=>({pokemonId:p.id})),
   player2Pokemon:pokemonRecords.filter(p=>p.trainerId==='b').map(p=>({pokemonId:p.id}))}]};
 return {version:1,members:[{userId:'host',role:'owner'}],state,battlePreparationReceipts:[{gymId:'Kanto:G2',requestId:'preview',broughtPokemonByPlayer:history.capturePreview(state,'Kanto:G2')}]};
}
function production(shortfall=false,withYoungster=false,sliceId='rebrand'){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const gate=sliceId==='rebrand'?'control':sliceId==='perk-rebrand'?'identity':'roster';
 if(sliceId==='perk-rebrand'){
   g.state.players[1].perks=['Clearance Hunter'];
   g.state.players[2].perks=['Quest Log'];
 }
 const rank=sliceId==='hostile-takeover'?3:2;
 if(rank===3){
   const placements=g.state.gymResults[0].placements;
   placements.find(p=>p.playerId==='a').rank=3;
   placements.find(p=>p.playerId==='c').rank=2;
 }
 if(sliceId==='forced-trade'){
   for(const player of ['a','b']){
     const party=id=>g.state.pokemonRecords.filter(p=>p.trainerId===id).map(p=>({pokemonId:p.id}));
     g.state.battleRecords.push({id:player+'-c',series:'Kanto',gym:2,player1Id:player,player2Id:'c',winnerId:player,
       player1Pokemon:party(player),player2Pokemon:party('c')});
   }
 }
 if(withYoungster){
   Object.assign(g.state.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
   g.state.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'}};
   if(!shortfall&&gate==='control'){
     g.state.players.push({id:'d',name:'Dana',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',siteUserId:'dana',inventory:[]});
     g.state.gymResults[0].placements.push({playerId:'d',rank:4});
     g.state.classStateByPlayerId.d={className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'};
   }
   for(const player of g.state.players)player.seriesPerformance=[{label:'Kanto',sagaPoints:player.id==='a'?9:1}];
 }
 if(shortfall)g.state.classStateByPlayerId={c:{classLock:{status:'active'}}};
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(rank),gate),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool(gate,rank),sliceId)});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 assert.equal(r.roll.sliceId,sliceId);
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 const choices=gate==='roster'?[{pokemonId:'b0'},{pokemonId:'c0'}]:
   gate==='identity'?[{playerId:'b',perkKey:require('../victory-road-loadout').candidates(r.game.state,true).find(p=>p.playerId==='b').perks[0].key}]:
   shortfall?[{playerId:'b'}]:[{playerId:'b'},{playerId:'c'}];
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices},'now');assert.equal(r.ok,true,r.reason);return r.game;
}

module.exports=production;
