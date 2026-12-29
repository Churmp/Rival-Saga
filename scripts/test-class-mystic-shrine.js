'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {action,mystic,gymKey} = require('./mystic-shrine-fixture');
const {seed} = require('./class-d-payout-fixture');
const {startTemporaryServer,stopTemporaryServer} = require('./token-controller-test-fixture');
const shrine = require('../class-mystic-shrine');
const temporary = require('../temporary-action-commands');
const timing = require('../provisional-declaration-runtime');
const {available} = require('../temporary-action-runtime');
const undo = require('../undo-commands');
const now = '2026-12-13T16:00:00.000Z';
const spend = (game,requestId='shrine') => ({command:'shrine',requestId,playerId:'ninja',expectedVersion:game.version});

test('Shrine uses the current Class, starts no visit, and reuses the ordinary offer and undo flow', () => {
  const g=action('shrine'), s=g.state;
  g.members=[{userId:'host',role:'owner'},{userId:'mystic',role:'player'}];
  s.players[0].siteUserId='mystic';
  const body = spend(g);
  assert.equal(temporary.execute(g,'host',body,now).status,403);
  const muted=structuredClone(g);
  muted.state.lingeringStatuses.push({type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'ninja',
    payload:{suppressedSystem:'class',suppressedClassInstanceId:s.players[0].trainerClassInstanceId}});
  assert.equal(temporary.execute(muted,'mystic',body,now).status,409);
  const activated=temporary.execute(g,'mystic',body,now);
  assert.ok(activated.ok,activated.error);
  const game=activated.game, state=game.state, grant=state.temporaryActionGrants[0];
  assert.equal(state.classStateByPlayerId.ninja.shrineUses,1);
  assert.equal(grant.type,'dragons-den');
  assert.equal(grant.expiresAfterGym,3);
  assert.equal(timing.actionUsed(timing.actionGymState(state),'ninja',state),0);
  assert.deepEqual(state.actionServiceSessions,[]);
  assert.equal(temporary.execute(game,'mystic',body,now).duplicate,true);
  assert.equal(temporary.execute(game,'mystic',spend(game,'again'),now).status,409);
  assert.equal(available({...state,gym:4},'ninja').length,0);
  assert.equal(available(state,'aroma').length,0);

  function openVisit(current,requestId,random) {
    timing.actionGymState(current.state).destinationCommit={id:'reserve',playerId:'ninja',status:timing.DESTINATION_STATES.ACCEPTED,
      locationId:'dragons-den',serviceId:'dragons-den-visit',actionNumber:1};
    return temporary.execute(current,'mystic',{command:'start',playerId:'ninja',grantId:grant.id,requestId,expectedVersion:current.version},now,{random});
  }
  const rolls=[0,1.1/12,0,0];
  const began=openVisit(game,'visit',()=>rolls.shift());
  assert.ok(began.ok,began.error);
  assert.equal(timing.actionUsed(timing.actionGymState(began.game.state),'ninja',began.game.state),1);
  const decisions=began.game.undoFoundation.decisions;
  assert.match(shrine.reason(began.game,decisions[0]),/Dragon/);
  const reverse=(current,id,requestId)=>undo.execute(current,'host',{command:'undo',decisionId:id,requestId,expectedVersion:current.version},now);
  const initialOffers=began.game.state.actionServiceSessions[0].offers;
  const visitUndo=reverse(began.game,decisions[1].id,'undo-visit');
  assert.ok(visitUndo.ok,visitUndo.error);
  const shrineUndo=reverse(visitUndo.game,decisions[0].id,'undo-shrine');
  assert.ok(shrineUndo.ok,shrineUndo.error);
  assert.equal(shrineUndo.game.state.classStateByPlayerId.ninja.shrineUses,2);
  const renewed=temporary.execute(shrineUndo.game,'mystic',spend(shrineUndo.game,'reopen'),now);
  assert.ok(renewed.ok,renewed.error);
  assert.equal(renewed.outcome.grantId,grant.id);
  const replay=openVisit(renewed.game,'visit-replay',()=>assert.fail('must reuse the retained Dragon offers'));
  assert.ok(replay.ok,replay.error);
  assert.deepEqual(replay.game.state.actionServiceSessions[0].offers,initialOffers);
});

test('a Gym win credits the exact secondary source and other placements earn no charge',()=>{
  const game=action('secondary-shrine'), s=game.state;
  s.players[0].trainerClass='Sage';
  delete s.classStateByPlayerId.ninja;
  const source=require('./double-major-test-fixture')(s,'ninja','Mystic');
  const result=shrine.won(s,{placements:[{playerId:'ninja',rank:1},{playerId:'aroma',rank:2}]});
  assert.equal(source.shrineUses,undefined);
  assert.equal(result.state.doubleMajor.byPlayerId.ninja.shrineUses,1);
  assert.equal(result.changes[0].instanceId,source.instanceId);
  const visible=require('../modifier-double-major').view({state:result.state},['ninja']);
  assert.equal(visible.byPlayerId.ninja.shrineUses,1);
  assert.equal(require('../modifier-double-major').view({state:result.state},['aroma']).byPlayerId.ninja.shrineUses,undefined);
  assert.deepEqual(shrine.reverseCharges(result.state,result.changes),s);
  const ended={...result.state,modifierInstances:result.state.modifierInstances.map(row=>({...row,status:'expired'}))};
  assert.match(shrine.chargeReason(ended,result.changes),/Class changes/);
});

test('paid Gym win increments once and the exact charge reverses over production HTTP',async()=>{
  const server=await startTemporaryServer('mystic-shrine-http');
  try {
    const {base,request,read,write,owner,host}=await seed(server,'mystic-shrine-http');
    const staged=mystic(read());
    staged.state.players[1].trainerClass='Ranger';
    staged.state.classStateByPlayerId.aroma.className='Ranger';
    write(staged);
    const pay={command:'pay',gymKey,requestId:'pay',expectedVersion:read().version};
    let roomBase=base;
    const post=async(route,data,account,status=200)=>{
      const response=await request(roomBase+route,data,account.cookie);
      assert.equal(response.status,status,JSON.stringify(response.body));return response.body;
    };
    await post('/gym-payment',pay,host);
    const paid=read();
    assert.equal(paid.state.classStateByPlayerId.ninja.shrineUses,3);
    assert.equal((await post('/gym-payment',pay,host)).duplicate,true);
    const changed=(await request(base+'/state',undefined,host.cookie)).body.state;
    changed.classStateByPlayerId.ninja.shrineUses=99;
    assert.equal((await request(base+'/state',{state:changed,expectedVersion:read().version},host.cookie,'PUT')).status,409);
    await post('/gym-payment',{...pay,command:'undo',requestId:'undo-pay',paymentId:paid.gymPayments.payments[0].id,
      expectedVersion:read().version},host);
    assert.equal(read().state.classStateByPlayerId.ninja.shrineUses,2);

    const roomId='mystic-shrine-use-http';
    const created=await request('/api/games',{id:roomId},host.cookie);
    assert.equal(created.status,201,JSON.stringify(created.body));
    const store=require('../game-record-store').createStore(), file=require('node:path').join(server.dataDir,'games',roomId+'.json');
    const room=store.read(file), setup=action(roomId);
    room.members=read().members;
    setup.state.players[0].siteUserId=owner.body.user.id;
    setup.state.players[1].siteUserId=read().state.players[1].siteUserId;
    Object.assign(room,setup);
    store.write(file,room);
    roomBase='/api/games/'+roomId;
    const readUse=()=>store.read(file), use=spend(readUse());
    await post('/temporary-action',use,host,403);
    const opened=await post('/temporary-action',use,owner);
    assert.equal((await post('/temporary-action',use,owner)).duplicate,true);
    assert.equal((await request(roomBase+'/state',undefined,owner.cookie)).body.state.temporaryActionGrants[0].id,opened.outcome.grantId);
    const unlock=readUse().undoFoundation.decisions.at(-1);
    await post('/action-destination-commits',{playerId:'ninja',locationId:'dragons-den',serviceId:'dragons-den-visit',actionNumber:1,
      requestId:'reserve-shrine',expectedVersion:readUse().version},owner,201);
    await post('/temporary-action',{command:'start',playerId:'ninja',grantId:opened.outcome.grantId,
      requestId:'shrine-visit',expectedVersion:readUse().version},owner);
    const visited=readUse(), visit=visited.undoFoundation.decisions.at(-1);
    assert.equal(visited.state.actionServiceSessions[0].offers.length,3);
    assert.equal(timing.actionUsed(timing.actionGymState(visited.state),'ninja',visited.state),1);
    await post('/undo',{command:'undo',requestId:'undo-early',decisionId:unlock.id,expectedVersion:readUse().version},host,409);
    await post('/undo',{command:'undo',requestId:'undo-visit',decisionId:visit.id,expectedVersion:readUse().version},host);
    await post('/undo',{command:'undo',requestId:'undo-use',decisionId:unlock.id,expectedVersion:readUse().version},host);
    assert.equal(readUse().state.classStateByPlayerId.ninja.shrineUses,2);
    assert.deepEqual(readUse().state.temporaryActionGrants,[]);
  }finally{await stopTemporaryServer(server);}
});
