'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-modifier-grants-'));
fs.mkdirSync(path.join(root, 'games'));
fs.writeFileSync(path.join(root, 'users.json'), JSON.stringify({ users: ['host','guest'].map(id => ({
  id, loginId:id, displayName:id, role:'player', gameIds:[], passwordSalt:'test',
  passwordHash:createHash('sha256').update('test:password').digest('hex')
})) }));
process.env.RIVAL_SAGA_DATA_DIR = root;
const { server } = require('../server');
const store = require('../game-record-store').createStore();
const api = require('../modifier-resource-grant-commands');
let origin;
const cookies = {};
const gamePath = id => path.join(root,'games',`${id}.json`);
const read = id => store.read(gamePath(id));
function seed(id, modify = () => {}) {
  const game = { id, name:id, status:'active', version:1, activity:[], members:[{userId:'host',role:'owner'}], state:{
    series:'Kanto', gym:1, currentPhase:'start', phaseState:{'Kanto:G1':{currentPhase:'start',flowState:'preGym'}},
    testingTools:{freeMode:true}, players:[{id:'p1',name:'A',siteUserId:'host',inventory:[]},{id:'p2',name:'B',inventory:[]}],
    pokemonRecords:[], interactionEvents:[], log:[], transactions:[], moneyLedger:[], lingeringStatuses:[]
  }};
  modify(game); store.write(gamePath(id),game); return game;
}
async function request(route, body, user='host', method='POST') {
  const response = await fetch(origin+route,{method,headers:{'content-type':'application/json',...(cookies[user]?{cookie:cookies[user]}:{})},body:body?JSON.stringify(body):undefined});
  return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')};
}
function command(id, commandName, modifierId, requestId, version, user='host') {
  return request(`/api/games/${id}/gym-modifiers`,{command:commandName,modifierId,requestId,expectedVersion:version,gymKey:'Kanto:G1'},user);
}
test.before(async () => {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve)); origin=`http://127.0.0.1:${server.address().port}`;
  for(const id of ['host','guest']) cookies[id]=(await request('/api/users/login',{loginId:id,password:'password'},'')).cookie.split(';')[0];
});
test.after(async()=>{await new Promise(resolve=>server.close(resolve));fs.rmSync(root,{recursive:true,force:true});});

for(const modifierId of ['power-creep','power-recession','prospect-showcase','restricted-list'])test('Selected '+modifierId+' completes non-Demo opening HTTP and durable correction',async()=>{
 const g=seed('selected-'+modifierId,g=>{
  g.state.testingTools.freeMode=false;g.state.gym=3;g.state.phaseState={'Kanto:G3':{currentPhase:'start'}};
  g.members.push({userId:'guest',role:'player'});g.state.players[1].siteUserId='guest';
  g.state.pokemonRecords=g.state.players.flatMap(p=>['Pikachu','Eevee'].map((name,i)=>({id:p.id+'-'+i,trainerId:p.id,name,status:'Active',rosterType:'Active',firstCaughtSeries:'Kanto',firstCaughtGym:2})));
 });
 const generation=require('../modifier-selection').create({id:'selection',gameId:g.id,series:'Kanto',gym:3,context:require('../opening-modifier-adapters').context(g.state),now:'now'});
 generation.instances=[{instanceId:'selected',modifierId,gymKey:'Kanto:G3',source:'natural',status:'pending',parameters:{},contributesToLoad:true,activationOrder:1}];
 g.openingFlowLedger={gymKey:'Kanto:G3',stage:'modifiers',generation};store.write(gamePath(g.id),g);
 const route='/api/games/'+g.id+'/opening-flow',body={command:'resolve-selected-modifier',instanceId:'selected',requestId:'resolve',expectedVersion:1};
 assert.equal((await request(route,body,'guest')).status,403);
 const applied=await request(route,body);assert.equal(applied.status,200,JSON.stringify(applied.body));
 assert.equal((await request(route,body)).body.duplicate,true);
 if(modifierId==='restricted-list'){
  const ballots='/api/games/'+g.id+'/gym-modifiers';
  const first={command:'choose',modifierId,gymKey:'Kanto:G3',playerId:'p1',pokemonIds:['p2-0','p2-1'],requestId:'first',expectedVersion:read(g.id).version};
  assert.equal((await request(ballots,first,'guest')).status,403);
  const submitted=await request(ballots,first);assert.equal(submitted.status,200,JSON.stringify(submitted.body));
  assert.equal(read(g.id).state.lingeringStatuses.length,0);
  assert.equal((await request(ballots,first)).body.duplicate,true);
  const second=await request(ballots,{...first,playerId:'p2',pokemonIds:['p1-0','p1-1'],requestId:'second',expectedVersion:read(g.id).version},'guest');
  assert.equal(second.status,200,JSON.stringify(second.body));
  assert.equal(read(g.id).state.lingeringStatuses.filter(r=>r.payload?.restrictedList).length,4);
 }
 const durable=require('../game-record-store').createStore().read(gamePath(g.id));
 assert.equal(durable.state.modifierInstances[0].id,'selected');
 const reversed=await request(route,{...body,command:'undo-selected-modifier',requestId:'undo',expectedVersion:durable.version});
 assert.equal(reversed.status,200,JSON.stringify(reversed.body));
 assert.equal(read(g.id).state.modifierInstances.length,0);
 assert.equal(read(g.id).state.lingeringStatuses.length,0);
 assert.equal(read(g.id).openingFlowLedger.generation.instances[0].status,'pending');
});
test('Selected facility Modifier resolves and reverses through non-Demo opening HTTP',async()=>{
 const g=seed('selected-facility',g=>{g.state.testingTools.freeMode=false;g.state.gym=2;g.state.phaseState={'Kanto:G2':{currentPhase:'start'}};});
 const generation=require('../modifier-selection').create({id:'facility',gameId:g.id,series:'Kanto',gym:2,context:require('../opening-modifier-adapters').context(g.state),now:'now'});
 generation.instances=[{instanceId:'facility-selected',modifierId:'frontier-vip',gymKey:'Kanto:G2',source:'game-master',status:'pending',parameters:{},contributesToLoad:true,activationOrder:1}];
 g.openingFlowLedger={gymKey:'Kanto:G2',stage:'modifiers',generation};store.write(gamePath(g.id),g);
 const route='/api/games/'+g.id+'/opening-flow',body={command:'resolve-selected-modifier',instanceId:'facility-selected',requestId:'resolve',expectedVersion:1};
 assert.equal((await request(route,body,'guest')).status,403);
 const r=await request(route,body);assert.equal(r.status,200,JSON.stringify(r.body));
 const saved=read(g.id);assert.equal(saved.state.modifierInstances[0].modifierId,'frontier-vip');assert.equal(saved.state.modifierInstances[0].source,'game-master');
 assert.equal((await request(route,body)).body.duplicate,true);
 const undo=await request(route,{...body,command:'undo-selected-modifier',requestId:'undo',expectedVersion:saved.version});assert.equal(undo.status,200,JSON.stringify(undo.body));assert.deepEqual(read(g.id).state.modifierInstances,[]);
});

test('Selected economy Modifier uses opening HTTP outside Demo and preserves payout source identity',async()=>{
 const g=seed('selected-economy',g=>{g.state.testingTools.freeMode=false;});
 const generation=require('../modifier-selection').create({id:'economy',gameId:g.id,series:'Kanto',gym:1,context:require('../opening-modifier-adapters').context(g.state),now:'now'});
 generation.instances=[{instanceId:'prize-selected',modifierId:'prize-money',gymKey:'Kanto:G1',source:'game-master',status:'pending',parameters:{},contributesToLoad:true,activationOrder:1}];
 g.openingFlowLedger={gymKey:'Kanto:G1',stage:'modifiers',generation};store.write(gamePath(g.id),g);
 const route='/api/games/'+g.id+'/opening-flow',body={command:'resolve-selected-modifier',instanceId:'prize-selected',requestId:'resolve',expectedVersion:1};
 assert.equal((await request(route,body,'guest')).status,403);
 const r=await request(route,body);assert.equal(r.status,200,JSON.stringify(r.body));
 const saved=read(g.id),quote=require('../modifier-economy').payout(saved.state,[],'p1');assert.equal(quote.total,1000);assert.equal(quote.rows[0].modifierId,'prize-selected');
 assert.equal((await request(route,body)).body.duplicate,true);
 const undo=await request(route,{...body,command:'undo-selected-modifier',requestId:'undo',expectedVersion:saved.version});assert.equal(undo.status,200,JSON.stringify(undo.body));
 assert.equal(require('../modifier-economy').payout(read(g.id).state,[],'p1').total,0);
});

test('Selected opening resource resolves outside Demo through HTTP, persists, retries and reverses',async()=>{
 const g=seed('selected-opening',g=>{g.state.testingTools.freeMode=false;});
 const selection=require('../modifier-selection'),adapters=require('../opening-modifier-adapters');
 const generation=selection.create({id:'chosen',gameId:g.id,series:'Kanto',gym:1,context:adapters.context(g.state),now:'now'});
 generation.instances=[{instanceId:'selected-resource',modifierId:'token-drop',gymKey:'Kanto:G1',source:'game-master',status:'pending',parameters:{},contributesToLoad:true,activationOrder:1}];
 g.openingFlowLedger={gymKey:'Kanto:G1',stage:'modifiers',generation};store.write(gamePath(g.id),g);
 const route='/api/games/'+g.id+'/opening-flow',body={command:'resolve-selected-modifier',instanceId:'selected-resource',requestId:'resolve',expectedVersion:1};
 assert.equal((await request(route,body,'guest')).status,403);
 assert.equal((await command(g.id,'apply','token-drop','unbound',1)).status,409);
 const result=await request(route,body);assert.equal(result.status,200,JSON.stringify(result.body));
 const saved=read(g.id);assert.equal(saved.openingFlowLedger.generation.instances[0].status,'resolved');assert.ok(saved.state.players.every(p=>p.inventory.length===1));
 assert.equal((await request(route,body)).body.duplicate,true);
 const undo=await request(route,{...body,command:'undo-selected-modifier',requestId:'undo',expectedVersion:saved.version});assert.equal(undo.status,200,JSON.stringify(undo.body));
 const reversed=read(g.id);assert.ok(reversed.state.players.every(p=>!p.inventory.length));assert.equal(reversed.openingFlowLedger.generation.instances[0].status,'pending');
});

test('Selected development opening and rental choice use production HTTP outside Demo',async()=>{
 const g=seed('selected-development',g=>{g.state.testingTools.freeMode=false;g.state.gym=2;g.state.phaseState={'Kanto:G2':{currentPhase:'start'}};});
 const selection=require('../modifier-selection'),adapters=require('../opening-modifier-adapters');
 const generation=selection.create({id:'development',gameId:g.id,series:'Kanto',gym:2,context:adapters.context(g.state),now:'now'});
 const ids=['tm-giveaway','badge-grant','item-rental','move-tutor-day'];
 generation.instances=ids.map((modifierId,i)=>({instanceId:modifierId,modifierId,gymKey:'Kanto:G2',source:'game-master',status:'pending',parameters:{},contributesToLoad:true,activationOrder:i+1}));
 g.openingFlowLedger={gymKey:'Kanto:G2',stage:'modifiers',generation};store.write(gamePath(g.id),g);
 for(const id of ids){const saved=read(g.id),r=await request('/api/games/'+g.id+'/opening-flow',{command:'resolve-selected-modifier',instanceId:id,requestId:id,expectedVersion:saved.version});assert.equal(r.status,200,JSON.stringify(r.body));}
 let saved=read(g.id);assert.ok(saved.openingFlowLedger.generation.instances.every(r=>r.status==='resolved'));
 const optionId=saved.modifierEffectLedger.instances.find(r=>r.modifierId==='item-rental').parameters.pool[0].id;
 const choice=await request('/api/games/'+g.id+'/gym-modifiers',{command:'choose',modifierId:'item-rental',gymKey:'Kanto:G2',playerId:'p1',optionId,requestId:'rent',expectedVersion:saved.version});assert.equal(choice.status,200,JSON.stringify(choice.body));
 saved=read(g.id);assert.ok(saved.state.players[0].inventory.some(i=>i.rental));
 for(const id of ids.reverse()){const current=read(g.id),r=await request('/api/games/'+g.id+'/opening-flow',{command:'undo-selected-modifier',instanceId:id,requestId:'undo-'+id,expectedVersion:current.version});assert.equal(r.status,200,JSON.stringify(r.body));}
 assert.ok(read(g.id).state.players.every(p=>!p.inventory.length));
});

test('M3.1 applies exact league-wide grants, saves Token Drop RNG and retries without duplication', async t => {
  t.mock.method(require('../event-engine-commands'),'random',()=>0);
  seed('grants');
  assert.equal((await command('grants','apply','encounter-grant','encounter',1)).status,200);
  assert.equal((await command('grants','apply','reroll-grant','reroll',2)).status,200);
  const drop = await command('grants','apply','token-drop','drop',3); assert.equal(drop.status,200,JSON.stringify(drop.body));
  let game=read('grants');
  for(const player of game.state.players) {
    assert.deepEqual(player.inventory.map(item=>item.catalogId),['extra-encounter-token','reroll-token',api.tokenDropPool()[0].id]);
    assert.ok(player.inventory.every(item=>item.sourceType==='gym-modifier'));
  }
  const tokenDrop=game.modifierEffectLedger.instances.find(row=>row.modifierId==='token-drop');
  assert.deepEqual(tokenDrop.grants.map(row=>row.roll),[0,0]);
  const retry=await command('grants','apply','token-drop','drop',3); assert.equal(retry.status,200); assert.equal(retry.body.duplicate,true);
  game=read('grants'); assert.equal(game.state.players.flatMap(player=>player.inventory).length,6);
  const delivered=await request('/api/games/grants',undefined,'host','GET');
  assert.equal(JSON.stringify(delivered.body).includes('modifierEffectLedger'),false);
});

test('M3.1 undo removes only exact unspent grants and blocks after dependent use', async () => {
  seed('undo');
  await command('undo','apply','encounter-grant','apply-encounter',1);
  await command('undo','apply','reroll-grant','apply-reroll',2);
  assert.equal((await command('undo','undo','encounter-grant','undo-encounter',3)).status,200);
  let game=read('undo');
  assert.deepEqual(game.state.players.map(player=>player.inventory.map(item=>item.catalogId)),[['reroll-token'],['reroll-token']]);
  game.state.players[0].inventory=[]; game.version=4; store.write(gamePath('undo'),game);
  const blocked=await command('undo','undo','reroll-grant','undo-reroll',4);
  assert.equal(blocked.status,409); assert.match(blocked.body.error,/used or moved/);
  assert.equal(read('undo').modifierEffectLedger.instances.find(row=>row.modifierId==='reroll-grant').status,'resolved');
});

test('M3.1 enforces host, Demo, timing, legal pool and server-owned history', async () => {
  seed('guards');
  assert.equal((await command('guards','apply','encounter-grant','guest',1,'guest')).status,403);
  assert.ok(api.tokenDropPool().length);
  assert.ok(api.tokenDropPool().every(entry=>entry.price<=3000&&!entry.retired&&!entry.disabled&&!entry.cannotPurchase));
  const invalid=api.execute(seed('rng'),'host',{command:'apply',modifierId:'token-drop',requestId:'rng',expectedVersion:1,gymKey:'Kanto:G1'},{now:'2026-12-01',random:()=>1});
  assert.equal(invalid.ok,false); assert.match(invalid.reason,/Invalid.*RNG/);
  await command('guards','apply','encounter-grant','apply',1);
  const game=read('guards'),state=structuredClone(game.state); state.modifierInstances=[];
  const save=await request('/api/games/guards/state',{state,expectedVersion:game.version},'host','PUT');
  assert.equal(save.status,409); assert.match(JSON.stringify(save.body),/server-owned/);
  seed('live',game=>{game.state.testingTools.freeMode=false;});
  assert.equal((await command('live','apply','encounter-grant','live',1)).status,409);
  seed('phase',game=>{game.state.currentPhase='action';game.state.phaseState['Kanto:G1'].currentPhase='action';});
  assert.equal((await command('phase','apply','encounter-grant','phase',1)).status,409);
});
