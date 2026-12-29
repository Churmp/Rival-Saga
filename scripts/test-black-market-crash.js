'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../black-market-crash');
function fixture(){const g=require('./pandaemonium-test-fixture').fixture('chaos',4,'black-market-crash');for(const p of g.state.players)p.inventory=[0,1,2].map(n=>({id:p.id+n,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity',runtime:{kind:'cooldown',marker:n}}));return g;}
let serial=0;
function command(g,user,command,extra={}){return {command,...(command==='start'?{rollId:g.victoryRoad.rolls[0].id}:{sessionId:Object.keys(g.blackMarketExchanges)[0]}),requestId:'market-'+(++serial),expectedVersion:g.version,...extra};}
function run(g,user,cmd,extra={}){const r=api.execute(g,user,command(g,user,cmd,extra),'now',{draw:()=>.2});assert.equal(r.ok,true,r.reason);return r.game;}
function locked(){let g=run(fixture(),'a','start');for(const id of ['a','b','c'])g=run(g,id,'contribute',{playerId:id,tokenIds:[id+'0']});return g;}
test('Black Market excludes Painted Tokens from the private picker and rejects a direct contribution',()=>{
 let g=fixture();const token=require('../class-paint-token').snapshot(g.state,{playerId:'a',targetPlayerId:'b',inventoryId:'b0',copyId:'painted',sourceId:'paint'},'now');
 g.state.players[0].inventory.push(token);g=run(g,'a','start');
 const id=Object.keys(g.blackMarketExchanges)[0];
 assert.ok(!api.view(g,'a',id).participants.find(p=>p.playerId==='a').options.some(item=>item.id==='painted'));
 assert.equal(api.execute(g,'a',command(g,'a','contribute',{playerId:'a',tokenIds:['painted']})).ok,false);
});
test('voluntary private contributions; exact transfers, bonus, retry, reload and undo',()=>{
 let g=fixture();g.state.classStateByPlayerId||={};
 for(const p of g.state.players){Object.assign(p,{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-'+p.id});g.state.classStateByPlayerId[p.id]={className:'Ace Trainer',instanceId:'ace-'+p.id,presence:2,presenceGymKey:g.state.series+':G'+g.state.gym};}
 const counters=structuredClone(g.state.classStateByPlayerId);
 g=run(g,'a','start');const id=Object.keys(g.blackMarketExchanges)[0];g=run(g,'b','contribute',{playerId:'b',tokenIds:['b0']});const v=api.view(g,'a',id);assert.equal(v.participants.find(p=>p.playerId==='b').selected,undefined);assert.equal(v.pool,undefined);assert.ok(!JSON.stringify(g.state.interactionEvents).includes('b0'));
 g=run(g,'a','contribute',{playerId:'a',tokenIds:['a0']});g=run(g,'c','contribute',{playerId:'c',tokenIds:[]});const before=structuredClone(g.state.players);const c=command(g,'a','choose',{playerId:'a',tokenIds:['b0']}),r=api.execute(JSON.parse(JSON.stringify(g)),'a',c,'now',{draw:()=>.3});assert.equal(r.ok,true,r.reason);g=r.game;
 assert.deepEqual(g.state.players[0].inventory.find(i=>i.id==='b0'),before[1].inventory[0]);assert.equal(g.state.players[0].inventory.length,4);assert.equal(g.state.players[1].inventory.length,3);assert.equal(g.state.players[2].inventory.length,3);assert.equal(g.state.players.flatMap(p=>p.inventory).filter(i=>i.catalogId==='ditto-token').length,1);assert.equal(api.execute(g,'a',c).duplicate,true);
 assert.deepEqual(g.state.classStateByPlayerId,counters);assert.equal(g.state.interactionEvents.find(e=>e.id===id).status,'resolved');
 g=run(g,'host','undo');assert.deepEqual(g.state.players,before);assert.deepEqual(g.state.classStateByPlayerId,counters);g=run(g,'a','choose',{playerId:'a',tokenIds:['b0']});assert.equal(g.state.players[1].inventory.at(-1).id,'a0');assert.deepEqual(g.state.classStateByPlayerId,counters);
});
test('all opt out still grants exactly one Ditto; own Token may return',()=>{
 for(const contribute of [false,true]){let g=run(fixture(),'a','start');for(const id of ['a','b','c'])g=run(g,id,'contribute',{playerId:id,tokenIds:contribute?[id+'0']:[]});g=run(g,'a','choose',{playerId:'a',tokenIds:contribute?['a0']:[]});assert.ok(g.state.players[0].inventory.some(i=>i.id==='a0'));assert.equal(g.state.players[0].inventory.length,4);}
});
test('reject unauthorized, forged, duplicated and stale contributions and choices atomically',()=>{
 let g=run(fixture(),'a','start');for(const [user,extra] of [['b',{playerId:'a',tokenIds:['a0']}],['a',{playerId:'a',tokenIds:['b0']}],['a',{playerId:'a',tokenIds:['a0','a0']}],['a',{playerId:'a',tokenIds:['a0','a1','a2','a3']}]]){const before=JSON.stringify(g),r=api.execute(g,user,command(g,user,'contribute',extra));assert.equal(r.ok,false);assert.equal(JSON.stringify(g),before);}
 g=locked();assert.equal(api.execute(g,'b',command(g,'b','choose',{playerId:'b',tokenIds:['a0']})).ok,false);g.state.players[1].inventory[0].name='changed';assert.equal(api.execute(g,'a',command(g,'a','choose',{playerId:'a',tokenIds:['a0']})).ok,false);g=run(g,'host','undo');assert.equal(Object.values(g.blackMarketExchanges)[0].stage,'contribute');
});
test('correction rejects dependent inventory changes; personal protections are untouched',()=>{
 let g=locked();g.state.lingeringStatuses=[{id:'protection',type:'safeguard',playerId:'a'}];g=run(g,'a','choose',{playerId:'a',tokenIds:['a0']});assert.deepEqual(g.state.lingeringStatuses,[{id:'protection',type:'safeguard',playerId:'a'}]);g.state.players[1].inventory.pop();assert.equal(api.execute(g,'host',command(g,'host','undo')).ok,false);
});
test('mixed quotas conserve every record and real cooldown/temporary-copy metadata',()=>{
 let g=fixture();g.state.players[0].inventory[0]=require('../token-inventory-runtime').cooldownRestoration(g.state.players[0].inventory[0],{id:'a0',series:'Kanto',gym:1,phase:'battle-results',cooldownGyms:1});
 g.state.players[1].inventory[0]=require('../token-inventory-runtime').temporaryCopy(g.state.players[1].inventory[0],{id:'b0',ownerPlayerId:'b',series:'Kanto',gym:1});
 const original=g.state.players.flatMap(p=>p.inventory);g=run(g,'a','start');for(const [i,p] of g.state.players.entries())g=run(g,p.id,'contribute',{playerId:p.id,tokenIds:p.inventory.slice(0,i+1).map(i=>i.id)});
 g=run(g,'a','choose',{playerId:'a',tokenIds:['b0']});const after=g.state.players.flatMap(p=>p.inventory);for(const item of original)assert.deepEqual(after.find(i=>i.id===item.id),item);assert.equal(new Set(after.map(i=>i.id)).size,10);assert.deepEqual(g.state.players.map(p=>p.inventory.length),[4,3,3]);
 const forged=structuredClone(g.state);forged.players[0].inventory.pop();assert.match(require('../referee-save-guard').snapshotConflict(g,forged),/authoritative/);
});
test('reserved Tokens and ordinary claim bypass reject; exchange cannot auto-resolve',()=>{
 let g=run(fixture(),'a','start');g.state.players[0].inventory[0].reserved=true;
 assert.equal(api.execute(g,'a',command(g,'a','contribute',{playerId:'a',tokenIds:['a0']})).ok,false);
 const r=require('../victory-road-rewards').execute(g,'a',{command:'claim',rollId:g.victoryRoad.rolls[0].id,playerId:'a',choices:[],requestId:'bypass',expectedVersion:g.version},'now');assert.equal(r.ok,false);
 assert.equal(g.state.interactionEvents[0].payload.responsesAllowed,false);
 const auto=require('../referee-auto-resolution').advance(g,g.state.interactionEvents[0].id);assert.equal(auto.game,g);assert.equal(auto.steps.length,0);assert.equal(auto.waiting,'ballot');
});

test('Black Market Crash corrects the choosing Painter and each contribution in reverse order',()=>{
 const copy=require('../class-copy-customization');
 let g=fixture();
 const give=name=>{
   const buff={id:name,type:'moveGrant',moveNames:[name],status:'active',duration:'permanent'};
   const source={id:name,trainerId:'c',name:'Abra',effectBuffs:[buff]};
   (g.state.pokemonRecords||=[]).push(source);copy.capture(g,[{pokemonId:source.id,buff}],'now');
 };
 const names=id=>copy.offers(g,id).map(o=>o.name);
 for(const p of g.state.players.slice(0,2))Object.assign(p,{trainerClass:'Painter',trainerClassInstanceId:'class-'+p.id});
 give('Ember');g=run(g,'a','start');assert.deepEqual(names('a'),['Ember']);
 g=run(g,'b','contribute',{playerId:'b',tokenIds:[]});assert.deepEqual(names('b'),[]);assert.deepEqual(names('a'),['Ember']);
 for(const playerId of ['a','c'])g=run(g,playerId,'contribute',{playerId,tokenIds:[playerId+'0']});
 give('Surf');const choose=command(g,'a','choose',{playerId:'a',tokenIds:['c0']});
 const success=api.execute(g,'a',choose,'now');assert.equal(success.ok,true,success.reason);
 g=JSON.parse(JSON.stringify(success.game));assert.deepEqual(names('a'),[]);assert.deepEqual(names('b'),['Surf']);
 assert.equal(api.execute(g,'a',choose,'retry').duplicate,true);
 g=run(g,'host','undo');assert.deepEqual(names('a'),['Surf']);
 for(let i=0;i<3;i++)g=run(g,'host','undo');
 assert.deepEqual(names('a'),['Ember','Surf']);assert.deepEqual(names('b'),['Ember','Surf']);
});
