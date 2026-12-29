'use strict';
const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const {startTemporaryServer,stopTemporaryServer} = require('./token-controller-test-fixture');
const {seed,lock} = require('./school-of-fish-fixture');
const orders = require('../shop-orders');
let server;
before(async()=>{ server = await startTemporaryServer('sync-orders'); });
after(async()=>{ await stopTemporaryServer(server); });

function oneWinner(replies) {
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409],JSON.stringify(replies.map(r=>r.body.error)));
  return replies.findIndex(r=>r.status===200);
}

for (const first of ['settle','edit']) test('Concurrent orders, End Shopping and undo, sending '+first+' first',async()=>{
  const id='sync-orders-'+first, base='/api/games/'+id;
  const {owner,host,request,read,write}=await seed(server,id);
  const bob=await request('/api/users',{loginId:id+'-bob',displayName:'Bob',password:'test-password',createOnly:true});
  const game=read();
  game.members.push({userId:bob.body.user.id,role:'player'});
  game.state={series:'Kanto',gym:3,currentPhase:'shop',phaseState:{},players:[
    {id:'a',siteUserId:owner.body.user.id,name:'A',balance:400,inventory:[]},
    {id:'b',siteUserId:bob.body.user.id,name:'B',balance:200,inventory:[]}],log:[]};
  write(game);
  const order={id:'item-berry-juice',shopType:'items',quantity:1};
  const shop=(account,body)=>request(base+'/shop',body,account.cookie);
  const buy=(i,v)=>shop([owner,bob][i],{command:'checkout',requestId:'buy-'+i,playerId:['a','b'][i],lines:[order],expectedVersion:v});
  const won=oneWinner(await Promise.all([buy(0,game.version),buy(1,game.version)]));
  assert.equal((await buy(1-won,read().version)).status,200);
  const open=read();
  assert.deepEqual(orders.orders(open),{a:[order],b:[order]});
  const close={command:'settle-orders',requestId:'settle',playerId:'a',expectedVersion:open.version};
  const edit={command:'edit-order',requestId:'double',playerId:'a',expectedVersion:open.version,expectedOrder:[order],lines:[{...order,quantity:2}]};
  const jobs=[()=>shop(host,close),()=>shop(owner,edit)];
  const results=await Promise.all((first==='edit'?jobs.reverse():jobs).map(job=>job()));
  const edited=oneWinner(first==='edit'?results.reverse():results)===1;
  if(edited){
    close.expectedVersion=read().version;
    assert.equal((await shop(host,close)).status,200);
  }
  const paid=read(), count=edited?2:1;
  assert.deepEqual(paid.state.players.map(p=>[p.balance,p.inventory.length]),[[400-200*count,count],[0,1]]);
  const undo={command:'undo',decisionId:paid.undoFoundation.decisions.at(-1).id,requestId:'rewind',expectedVersion:paid.version};
  const [retry,reversed]=await Promise.all([shop(host,close),request(base+'/undo',undo,host.cookie)]);
  assert.equal(reversed.status,200,reversed.body.error);
  assert.equal(retry.body.duplicate,true);
  const restored=read();
  assert.deepEqual(restored.state.players.map(p=>[p.balance,p.inventory.length]),[[400,0],[200,0]]);
  assert.deepEqual(orders.orders(restored),{a:[{...order,quantity:count}],b:[order]});
  assert.equal((await request(base+'/undo',undo,host.cookie)).body.duplicate,true);
  assert.equal(read().version,restored.version);
});

for (const first of ['lock','draft']) test('Team Lock against a second session, sending '+first+' first',async()=>{
  const id='sync-team-'+first,base='/api/games/'+id;
  const {owner,request,read}=await seed(server,id);
  const other=await request('/api/users/login',{loginId:id+'-owner',password:'test-password'});
  const game=read(),draft=structuredClone(game.state.teambuilder.buildsByPlayerId.a[0]);
  draft.slots.reverse();
  const edit={command:'save-draft',requestId:'edit',playerId:'a',draft,expectedVersion:game.version};
  const save=v=>request(base+'/player-drafts',{...edit,expectedVersion:v},other.cookie);
  const ready=v=>request(base+'/player-teams',{...lock(game),command:'ready-team',expectedVersion:v},owner.cookie);
  const jobs=[ready,save];
  const results=await Promise.all((first==='draft'?jobs.reverse():jobs).map(job=>job(game.version)));
  const edited=oneWinner(first==='draft'?results.reverse():results)===1;
  if(edited)assert.equal((await ready(read().version)).status,200);
  const locked=read(), slots=locked.state.battleTeams['Kanto:G3'].a.lockedSlots;
  assert.deepEqual(slots.map(s=>s.pokemonRecordId).filter(Boolean),(edited?draft:game.state.teambuilder.buildsByPlayerId.a[0]).slots.map(s=>s.pokemonRecordId));
  assert.equal(locked.schoolOfFishAwards.length,1);
  const late=await request(base+'/player-drafts',{...edit,requestId:'after-lock',expectedVersion:locked.version},other.cookie);
  assert.equal(late.status,409);
  assert.equal(read().version,locked.version);
});
