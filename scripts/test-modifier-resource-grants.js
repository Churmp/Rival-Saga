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
