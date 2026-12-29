'use strict';
const assert=require('node:assert/strict');
function fixture({secondary=false,protection=''}={}){
 const g=require('./fighting-draw-transfers-fixture').fixture('forced',{secondary}),s=g.state;
 const b=s.players.find(p=>p.id==='b');b.trainerClass='Sage';b.trainerClassInstanceId='sage-b';s.classStateByPlayerId.b={className:'Sage',instanceId:'sage-b'};
 s.players.push({id:'c',name:'C',siteUserId:'charlie',balance:10000,inventory:[],trainerClass:'Sage',trainerClassInstanceId:'sage-c'});
 s.classStateByPlayerId.c={className:'Sage',instanceId:'sage-c'};
 s.pokemonRecords.find(p=>p.id==='a0').name='Abra';s.pokemonRecords.find(p=>p.id==='b0').name='Machop';
 s.pokemonRecords.push(...Array.from({length:6},(_,i)=>({id:'c'+i,name:i?'Abra':'Mankey',trainerId:'c',status:'Active',rosterType:'Active',effectBuffs:[]})));
 s.gymResults[0].placements=[{playerId:'a',rank:3},{playerId:'b',rank:1},{playerId:'c',rank:2}];
 s.battleTeams={'Kanto:G2':Object.fromEntries(s.players.map(p=>[p.id,{lockedSlots:s.pokemonRecords.filter(r=>r.trainerId===p.id).map(r=>({pokemonRecordId:r.id}))}]))};
 s.battleRecords=[];
 for(let i=0;i<s.players.length;i++)for(let j=i+1;j<s.players.length;j++)s.battleRecords.push({id:'battle-'+i+'-'+j,series:s.series,gym:s.gym,
   player1Id:s.players[i].id,player2Id:s.players[j].id,winnerId:s.players[i].id,
   player1Pokemon:s.pokemonRecords.filter(p=>p.trainerId===s.players[i].id).map(p=>({pokemonId:p.id})),
   player2Pokemon:s.pokemonRecords.filter(p=>p.trainerId===s.players[j].id).map(p=>({pokemonId:p.id}))});
 g.battlePreparationReceipts=[{gymId:'Kanto:G2',requestId:'preview',broughtPokemonByPlayer:require('../completed-battle-targets').capturePreview(s,'Kanto:G2')}];
 if(protection==='substitute')require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'b0'},{series:s.series,gym:s.gym,makeId:()=> 'sub'});
 if(['insurance','guardian'].includes(protection))s.lingeringStatuses.push({id:'protect',type:protection==='insurance'?'victory-road-insurance-policy':'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
 if(protection==='sticky')b.perks=['Sticky Hold'];
 if(protection==='backup')b.perks=['Backup Save'];
 if(protection==='presence'){Object.assign(b,{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-b'});s.classStateByPlayerId.b={className:'Ace Trainer',instanceId:'ace-b',presence:2,presenceGymKey:'Kanto:G2'};}
 require('../team-rule-context').syncOwnershipLists(s);return g;
}
function open(game,kind){
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),sliceId=kind==='takeover'?'hostile-takeover':'waiver-claim';
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'roster'),.99];
 let r=L.start(game,{playerId:'a',expectedVersion:game.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);game={...game,victoryRoad:r.ledger};const id=r.roll.id;
 r=L.select(game,{playerId:'a',rollId:id,expectedVersion:game.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),sliceId)});assert.equal(r.ok,true,r.reason);game={...game,victoryRoad:r.ledger};
 const user=game.state.players.find(p=>p.id==='a').siteUserId;
 r=require('../victory-road-roll-commands').execute(game,user,{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:game.version,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,user,{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:[{pokemonId:'b0'},{pokemonId:'c0'}]},'now');assert.equal(r.ok,true,r.reason);return r.game;
}
module.exports={fixture,open};
