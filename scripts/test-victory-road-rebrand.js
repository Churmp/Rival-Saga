'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),reward=require('../victory-road-rebrand');
const roll={id:'reward',gateId:'control',sliceId:'rebrand',playerId:'a',sliceAcceptedAt:'yes'};
function fixture(){return {state:{series:'Kanto',gym:2,seriesOrder:['Kanto'],players:[{id:'a',trainerClass:'Ranger'},{id:'b',trainerClass:'Fisherman'},{id:'c',trainerClass:'Hiker'}],pokemonRecords:[],lingeringStatuses:[]}};}
test('Rebrand binds two distinct rivals without trusting Class results',()=>{
 const g=fixture(),before=structuredClone(g);assert.deepEqual(reward.choices(g.state,'a',[{playerId:'b'},{playerId:'c'}]),[{playerId:'b'},{playerId:'c'}]);
 for(const choice of [[{playerId:'a'},{playerId:'b'}],[{playerId:'b'},{playerId:'b'}],[{playerId:'b',className:'Actor'},{playerId:'c'}]])assert.throws(()=>reward.choices(g.state,'a',choice));assert.deepEqual(g,before);
});
test('existing Class locks and ambiguous owners are excluded by shared Rebrand authority',()=>{
 const g=fixture();g.state.classStateByPlayerId={b:{classLock:{status:'active'}}};assert.deepEqual(reward.candidates(g.state,'a').map(p=>p.playerId),['c']);
 delete g.state.classStateByPlayerId;g.state.players[1].trainerClass='Painter';assert.deepEqual(reward.candidates(g.state,'a').map(p=>p.playerId),['c']);
 g.state.players.push({...g.state.players[2]});assert.deepEqual(reward.candidates(g.state,'a'),[]);
});
test('personal exclusion preserves the other rival without prematurely changing Classes',()=>{
 const g=fixture(),before=structuredClone(g),result=reward.prepare(g,roll,[{playerId:'b'},{playerId:'c'}],'now',{excludedPlayerIds:['b']});
 assert.deepEqual(result.targets,[{playerId:'c',previousClass:'Hiker'}]);assert.deepEqual(g,before);assert.deepEqual(result.state.players,before.state.players);
});
test('Guardian prevention is planned without mutating the input or generating a Class',()=>{
 const g=fixture();g.state.lingeringStatuses.push({id:'guardian',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});const before=structuredClone(g);
 assert.deepEqual(reward.prepare(g,roll,[{playerId:'b'},{playerId:'c'}],'now',{guardianChoices:{b:['b']}}).targets.map(t=>t.playerId),['c']);assert.deepEqual(g,before);
});

test('shortfalls choose all remaining legal rivals, including none',()=>{
 const g=fixture();g.state.classStateByPlayerId={c:{classLock:{status:'active'}}};assert.deepEqual(reward.choices(g.state,'a',[{playerId:'b'}]),[{playerId:'b'}]);assert.throws(()=>reward.choices(g.state,'a',[]));
 g.state.classStateByPlayerId.b={classLock:{status:'active'}};assert.deepEqual(reward.choices(g.state,'a',[]),[]);
});
