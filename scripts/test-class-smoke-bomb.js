'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fixture = require('./smoke-bomb-fixture');
const { passAll } = require('./referee-response-fixture');
const smoke = require('../class-smoke-bomb');
const declare = require('../referee-response-command');
const resolve = require('../referee-response-resolution');
const priority = require('../referee-priority');
const undo = require('../referee-resolution-undo');
const { startTemporaryServer,stopTemporaryServer } = require('./token-controller-test-fixture');
const { seed } = require('./class-d-payout-fixture');

const purchase = (game, extra = {}) => ({ activityId:'root',promptId:'event:root',playerId:'b',requestId:'buy-smoke',
  paymentSource:'smoke-bomb',expectedVersion:game.version,...extra });
const result = (game, response, extra = {}) => resolve.apply(game,{ activityId:'root',promptId:response.promptStepId,
  playerId:response.playerId,requestId:'resolve-'+response.id,expectedVersion:game.version,...extra });

function respondAs(game, playerId, inventoryRecordId) {
  for(let turn=0;turn<8;turn++){
    const a=game.state.interactionEvents[0], step=priority.currentInteractionPromptStep(a);
    const order=priority.ensureInteractionPromptPriority(a,step,game.state);
    const input={activityId:a.id,promptId:step.id,playerId:order.currentPriorityPlayerId,requestId:'turn-'+game.version,expectedVersion:game.version};
    if(order.currentPriorityPlayerId===playerId){
      const played=declare.apply(game,{...input,inventoryRecordId});
      assert.ok(played.ok,played.error);
      return played;
    }
    const passed=require('../referee-pass-command').apply(game,input);
    assert.ok(passed.ok,passed.error);game=passed.game;
  }
  assert.fail('Expected response priority did not arrive.');
}

test('Smoke Bomb uses the half-price purchase without inventory, rerolling, or phase-specific shop limits',t=>{
  let rolls=0;t.mock.method(crypto,'randomInt',()=>{rolls++;return 0;});
  for(const phase of ['action','shop']){
    const game=fixture();
    game.state.currentPhase=phase;
    game.state.phaseState['Kanto-G1'].currentPhase=phase;
    game.state.interactionEvents[0].phase=phase;
    const option=smoke.options(game,['b'])[0];
    assert.equal(option.price,3000);
    assert.equal(option.affordable,true);
    assert.deepEqual(smoke.options(game,['a']),[]);
    const before=structuredClone(game),request=purchase(game);
    const opened=declare.apply(game,request);
    assert.ok(opened.ok,opened.error);
    assert.deepEqual(game,before);
    const paid=opened.game;
    assert.equal(paid.state.players[1].balance,7000);
    assert.equal(paid.state.moneyLedger[0].amount,-3000);
    assert.deepEqual(paid.state.players[1].inventory,game.state.players[1].inventory);
    assert.equal(paid.state.tokenConsumptions[0].purchaseSource,'smoke-bomb');
    assert.equal(declare.apply(paid,request).duplicate,true);
    assert.equal(declare.apply(paid,{...request,paymentSource:undefined,inventoryRecordId:'different'}).status,409);
    const ready=passAll(JSON.parse(JSON.stringify(paid)));
    const tampered=structuredClone(ready);
    tampered.state.moneyLedger[0].amount=-1;
    assert.match(result(tampered,opened.response,{targetPokemonId:'other'}).error,/exact Smoke Bomb purchase/);
    const resolved=result(ready,opened.response,{targetPokemonId:'other'});
    assert.ok(resolved.ok,resolved.error);
    assert.equal(resolved.game.state.interactionEvents[0].payload.targetPokemonId,'other');
    assert.equal(resolved.game.state.players[1].balance,7000);
    const decision=resolved.game.undoFoundation.decisions.at(-1);
    assert.equal(undo.reason(resolved.game,decision),'');
    undo.reverse(resolved.game,decision);
    assert.equal(resolved.game.state.players[1].balance,7000);
  }
  assert.equal(rolls,2);
});

test('Smoke Bomb fails atomically for insufficient cash, stale priority, suppression and invalid targets',t=>{
  const random=t.mock.method(crypto,'randomInt',()=>0);
  for(const mutate of [
    game=>{game.state.players[1].balance=2999;},
    game=>{game.state.players[1].trainerClass='Sage';},
    game=>{game.state.lingeringStatuses.push({type:'cold-wave-suppression',status:'active',series:'Kanto',gym:1,targetPlayerId:'b',
      payload:{suppressedSystem:'class',suppressedClassInstanceId:'ninja-instance'}});},
    game=>{game.state.interactionEvents[0].payload.targetPokemonId='other';},
    game=>{game.state.interactionEvents[0].payload.tokenId='restrict-token';}
  ]){
    const game=fixture();mutate(game);
    const previous=structuredClone(game);
    assert.equal(declare.apply(game,purchase(game)).ok,false);
    assert.deepEqual(game,previous);
  }
  const game=fixture();
  assert.equal(declare.apply(game,purchase(game,{playerId:'c'})).status,409);
  assert.equal(declare.apply(game,purchase(game,{expectedVersion:game.version-1})).status,409);
  assert.equal(declare.apply(game,purchase(game,{inventoryRecordId:'item-counter'})).status,400);
  assert.equal(random.mock.callCount(),0);
});

test('Smoke Bomb is a canonical pending Smokescreen for Brick Break and Counterspell, with no cash refund on negation',t=>{
  t.mock.method(crypto,'randomInt',()=>0);
  const opened=declare.apply(fixture(),purchase(fixture()));
  assert.ok(opened.ok,opened.error);
  const brick=respondAs(opened.game,'a','item-brick');
  const counter=respondAs(brick.game,'b','item-counter');
  const counterDone=result(passAll(counter.game),counter.response);
  assert.ok(counterDone.ok,counterDone.error);
  const brickDone=result(passAll(counterDone.game),brick.response);
  assert.ok(brickDone.ok,brickDone.error);
  const s=brickDone.game.state;
  assert.equal(s.players[1].balance,7000);
  assert.equal(s.players[1].inventory.find(row=>row.id===opened.response.tokenId).tokenRuntimeState.cooldownGyms,1);
  assert.ok(s.players[0].inventory.some(row=>row.source==='Brick Break temporary copy'&&row.name==='Smokescreen'));
  assert.equal(s.interactionEvents[0].payload.targetPokemonId,'abra');
});

test('pre-resolution host undo returns the exact payment without creating a Token',()=>{
  const game=fixture();
  const opened=declare.apply(game,purchase(game));
  assert.ok(opened.ok,opened.error);
  const next=opened.game;
  const decision=next.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(next,decision),'');
  undo.reverse(next,decision);
  assert.deepEqual(next.state.players[1],game.state.players[1]);
  assert.equal(next.state.tokenConsumptions.some(row=>row.purchaseSource==='smoke-bomb'),false);
  assert.equal((next.state.moneyLedger||[]).some(row=>row.sourceType==='smoke-bomb'),false);
  assert.equal(declare.apply(next,purchase(game)).duplicate,true);
});

test('normal activation charges stay separate from the half-price payment and undo together', t => {
  const random=t.mock.method(crypto,'randomInt',()=>0);
  const game=fixture();
  require('../token-control-effects').resolvePayday(game.state,{actorPlayerId:'a',targetPlayerId:'a',sourceEffectId:'fee'},
    {series:'Kanto',gym:1});
  game.state.players[1].balance=3999;
  assert.match(declare.apply(game,purchase(game)).error, /\$4,000/);
  assert.equal(random.mock.callCount(),0);
  game.state.players[1].balance=10000;
  const opened=declare.apply(game,purchase(game));
  assert.ok(opened.ok,opened.error);
  assert.equal(opened.game.state.players[1].balance,6000);
  assert.equal(opened.game.state.players[0].balance,11000);
  const decision=opened.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(opened.game,decision),'');
  undo.reverse(opened.game,decision);
  assert.deepEqual(opened.game.state.players,game.state.players);
  assert.equal(opened.game.paydayPaymentReceipts[0].status,'reversed');
});

test('production paid response verifies the seat, payment, saved roll and ordered refund',async()=>{
  const server=await startTemporaryServer('smoke-bomb-http');
  try{
    const {request,base,host,owner,other,read,write}=await seed(server,'smoke-bomb-http');
    const seeded=read(),pending=fixture();
    Object.assign(seeded,{state:pending.state,activity:pending.activity,refereeDeclarationReceipts:pending.refereeDeclarationReceipts});
    const accounts={a:host,b:owner,c:other};
    for(const p of seeded.state.players)p.siteUserId=accounts[p.id].body.user.id;
    write(seeded);
    const load=account=>request(base+'/state',undefined,account.cookie);
    assert.deepEqual((await load(other)).body.privateGameplay.smokeBombOptions,[]);
    assert.equal((await load(owner)).body.privateGameplay.smokeBombOptions[0].price,3000);
    async function post(route,data,account,status=200){
      const r=await request(base+route,data,account.cookie);
      assert.equal(r.status,status,JSON.stringify(r.body));return r.body;
    }
    const command=purchase(read());
    await post('/referee/respond',command,other,403);
    const opened=await post('/referee/respond',command,owner);
    assert.equal((await post('/referee/respond',command,owner)).duplicate,true);
    const reload=await load(owner);
    assert.equal(reload.body.state.players.find(p=>p.id==='b').balance,7000);
    assert.equal(reload.body.state.players.find(p=>p.id==='b').inventory.some(row=>row.id===opened.response.tokenId),false);
    assert.equal(reload.body.state.interactionEvents[0].responses[0].smokescreenWheelResultPlayerId,opened.response.smokescreenWheelResultPlayerId);
    const purchaseDecision=read().undoFoundation.decisions.at(-1);
    await post('/undo',{command:'undo',decisionId:purchaseDecision.id,requestId:'undo-purchase',expectedVersion:read().version},host);
    assert.equal(read().state.players[1].balance,10000);
    assert.equal((read().state.moneyLedger||[]).some(row=>row.sourceType==='smoke-bomb'),false);

    const next=await post('/referee/respond',purchase(read(),{requestId:'second-smoke'}),owner);
    let saved=read();
    for(let turn=0;turn<6;turn++){
      const a=saved.state.interactionEvents[0],step=priority.currentInteractionPromptStep(a),order=priority.ensureInteractionPromptPriority(a,step,saved.state);
      if(order.complete)break;
      await post('/referee/pass',{activityId:a.id,promptId:step.id,playerId:order.currentPriorityPlayerId,
        requestId:'pass-'+turn,expectedVersion:saved.version},accounts[order.currentPriorityPlayerId]);
      saved=read();
    }
    const redirected=next.response.smokescreenWheelResultPlayerId==='a';
    const settled=await post('/referee/resolve-response',{activityId:'root',promptId:next.response.promptStepId,playerId:'b',
      requestId:'settle',expectedVersion:saved.version,...(redirected?{targetPokemonId:'other'}:{})},owner);
    assert.equal(settled.resolution.result,'resolved');
    saved=read();
    assert.equal(saved.state.interactionEvents[0].payload.targetPokemonId,redirected?'other':'abra');
    const decision=saved.undoFoundation.decisions.at(-1);
    await post('/undo',{command:'undo',decisionId:decision.id,requestId:'undo-resolution',expectedVersion:saved.version},host);
    assert.equal(read().state.players[1].balance,7000);
  }finally{await stopTemporaryServer(server);}
});
