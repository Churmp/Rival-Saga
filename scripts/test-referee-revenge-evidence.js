'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../revenge-evidence');
function fixture(){return {serverLockedTeams:{'Kanto:G2':['b']},refereeDeclarationReceipts:{curse:{identity:JSON.stringify(['curse','spent','a'])}},refereeResolutionReceipts:{r:{identity:JSON.stringify(['curse','event:curse','a']),resolution:{result:'resolved'}}},state:{series:'Kanto',gym:2,phaseState:{'Kanto:G2':{currentPhase:'battle',battlePhase:{substep:'teamPreview'}}},players:[{id:'a'},{id:'b'}],pokemonRecords:[{id:'one',trainerId:'b',name:'Abra',status:'Active'},{id:'copy',trainerId:'b',name:'Abra',status:'Active'}],battleTeams:{'Kanto:G2':{b:{locked:true,lockedSlots:[{pokemonRecordId:'one'}]}}},interactionEvents:[{id:'curse',actorPlayerId:'a',series:'Kanto',gym:2,resolution:'resolved',payload:{tokenId:'toxic-curse',consumptionRecordId:'spent'}}],lingeringStatuses:[{id:'status',type:'curse-toxic-orb',status:'active',series:'Kanto',gym:2,durationGyms:3,sourceEffectId:'curse',applicationScope:'globalSpecies',speciesName:'Abra',targetPokemonName:'Abra'}]}};}
test('Revenge captures current-Gym authoritative species Curse coverage as exact brought identities',()=>{const game=fixture();assert.equal(api.capture(game,'now').count,1);assert.equal(game.privateGameplayRecords[0].pokemonId,'one');assert.equal(game.privateGameplayRecords[0].offenderPlayerId,'a');assert.equal(api.capture(JSON.parse(JSON.stringify(game)),'later').count,0);});
test('prior-Gym, self-inflicted, unverified and protected Curses do not qualify',()=>{
 for(const mutate of [g=>g.state.interactionEvents[0].gym=1,g=>g.state.interactionEvents[0].actorPlayerId='b',g=>g.refereeResolutionReceipts={},g=>g.refereeDeclarationReceipts={},g=>g.state.lingeringStatuses[0].excludedRosterInstanceIds=['one'],g=>g.serverLockedTeams={}]){const game=fixture();mutate(game);assert.equal(api.capture(game,'now').count,0);assert.equal(game.privateGameplayRecords,undefined);}
});

test('successful instant Knock Off qualifies; misses and removed ongoing Curses do not',()=>{
 const game=fixture();game.state.lingeringStatuses=[];game.state.interactionEvents[0].payload.tokenId='knock-off-curse';
 game.refereeResolutionReceipts.r.resolution={result:'resolved',resultData:{targetPokemonId:'one'}};
 assert.equal(api.capture(game,'now').count,1);
 const miss=fixture();miss.state.lingeringStatuses=[];miss.state.interactionEvents[0].payload.tokenId='knock-off-curse';miss.refereeResolutionReceipts.r.resolution={result:'noEffect'};assert.equal(api.capture(miss,'now').count,0);
 const removed=fixture();removed.state.lingeringStatuses[0].status='removed';assert.equal(api.capture(removed,'now').count,0);
});
test('Foresight qualifies exact unprotected brought targets without publishing private sets',()=>{
 const game=fixture();game.state.lingeringStatuses=[];game.state.interactionEvents[0].payload.tokenId='foresight-curse';
 game.privateGameplayRecords=[{id:'marker',kind:'foresight-marker',status:'active',sourceEffectId:'curse',sourcePlayerId:'a',series:'Kanto',gym:2,selectedRosterInstanceIds:['one','copy']}];
 assert.equal(api.capture(game,'now').count,1);
 const protectedGame=fixture();protectedGame.state.lingeringStatuses=[];protectedGame.state.interactionEvents[0].payload.tokenId='foresight-curse';protectedGame.privateGameplayRecords=[{...game.privateGameplayRecords[0],excludedRosterInstanceIds:['one']}];assert.equal(api.capture(protectedGame,'now').count,0);
});

test('Revenge options require completed exact battle records and exclude unbrought Curse victims',()=>{
 const players=['a','b'].map(id=>({id})),pokemonRecords=players.flatMap(p=>Array.from({length:6},(_,i)=>({id:p.id+i,trainerId:p.id,name:'Abra',status:'Active',rosterType:'Active'})));
 const state={series:'Kanto',gym:2,players,pokemonRecords,phaseState:{'Kanto:G2':{currentPhase:'battle-results'}},battleTeams:{'Kanto:G2':Object.fromEntries(players.map(p=>[p.id,{lockedSlots:pokemonRecords.filter(r=>r.trainerId===p.id).map(r=>({pokemonRecordId:r.id}))}]))},battleRecords:[{id:'battle',series:'Kanto',gym:2,player1Id:'a',player2Id:'b',winnerId:'a',player1Pokemon:pokemonRecords.filter(p=>p.trainerId==='a').map(p=>({pokemonId:p.id})),player2Pokemon:pokemonRecords.filter(p=>p.trainerId==='b').map(p=>({pokemonId:p.id}))}]};
 const game={state,battlePreparationReceipts:[{gymId:'Kanto:G2',requestId:'preview',broughtPokemonByPlayer:require('../completed-battle-targets').capturePreview(state,'Kanto:G2')}],privateGameplayRecords:[{kind:'revenge-curse-evidence',gymId:'Kanto:G2',victimPlayerId:'b',offenderPlayerId:'a',pokemonId:'b0'}]},get=require('../revenge-authority').options;
 assert.equal(get(game,'b').offenders[0].pokemonIds.length,6);
 const validate=require('../revenge-authority').validateTargets;
 assert.equal(validate(game,'b','a',['a0','a1']).ok,true);
 game.state.pokemonRecords.find(p=>p.id==='a0').trainerId='b';
 assert.equal(get(game,'b').offenders[0].pokemonIds.includes('a0'),false);
 assert.equal(validate(game,'b','a',['a0','a1']).ok,false);
 assert.equal(validate(JSON.parse(JSON.stringify(game)),'b','a',['a1','a2']).ok,true);
 assert.equal(validate(game,'b','a',['a1','a1']).ok,false);
 game.state.pokemonRecords.find(p=>p.id==='a1').rosterType='Legacy';
 assert.equal(validate(game,'b','a',['a1','a2']).ok,false);
 game.state.pokemonRecords.find(p=>p.id==='a2').status='Released';
 assert.equal(validate(game,'b','a',['a2','a3']).ok,false);
 game.privateGameplayRecords[0].pokemonId='not-brought';assert.deepEqual(get(game,'b').offenders,[]);game.state.battleRecords=[];assert.equal(get(game,'b').ok,false);
});
