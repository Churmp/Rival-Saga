'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./series-transition-fixture');
const commands = require('../series-transition-commands');
const lifecycle = require('../class-lifecycle');
const advance = require('../advance-payment');
const income = require('../cash-income');
const master = require('../victory-road-game-master');
const timing = require('../provisional-declaration-runtime');
const {regions} = require('../gym-payment-calculation');
const reload = value => JSON.parse(JSON.stringify(value));

test('Overlapping income, Action grants and Class age follow every region handoff', () => {
  let pairs = 0;
  for (const from of regions) for (const to of regions) {
    if (from === to) continue;
    const game = JSON.parse(JSON.stringify(fixture()).replaceAll('Kanto',from));
    Object.assign(game.state.players[0],{trainerClassInstanceId:'ranger',balance:1000});
    game.state.classStateByPlayerId = {a:{
      instanceId:'ranger',className:'Ranger',lifetimeGyms:9,obtainedAt:'then',
      obtainedPhase:'start',obtainedSeries:from,obtainedGym:5
    }};
    game.state.lingeringStatuses = [];
    for (const gym of [8,9]) {
      game.state.gym = gym;
      const award = advance.award(game.state,{
        id:'advance-'+gym,gateId:'risk',sliceId:'advance-payment',playerId:'a',
        riskMode:'reward',sliceAcceptedAt:'then',rewardStatus:'pending'
      },'then');
      game.state = reload(award.state);
      game.state.players[0].balance = award.patch.payment.after;
      game.state.lingeringStatuses.push({
        id:'master-'+gym,type:master.type,status:'active',sourceType:'victory-road',
        sourceEffectId:'roll-'+gym,targetPlayerId:'a',series:from,gym,durationGyms:4,
        persistsAcrossSeries:true,payload:{setup:{status:'completed'}}
      });
    }
    const request = {command:'finalize-series',nextSeries:to,requestId:'finish',expectedVersion:1};
    const result = commands.execute(reload(game),'host',request,'now');
    assert.ok(result.ok,from+' to '+to+' '+result.error);
    const restored = reload(result.game);
    assert.equal(commands.execute(restored,'host',request,'retry').duplicate,true);
    let s = restored.state;
    assert.deepEqual(s.seriesOrder,[from,to]);
    assert.equal(s.players[0].balance,81000);
    for (let gym=1;gym<=5;gym++) {
      s = reload({...s,gym});
      const label = from+' to '+to+' G'+gym;
      const quote = income.quote(s,'a',115);
      assert.equal(quote.amount,gym<=4?55:115,label);
      assert.equal(quote.advancePaymentIds?.length||0,gym<=3?2:gym===4?1:0,label);
      assert.equal(timing.actionAllowance(s,'a'),[5,5,4,3,3][gym-1],label);
      const row = lifecycle.inspect(s,'a');
      assert.equal(row.completedGyms,gym+4,label);
      assert.equal(row.status,gym===5?'expiration-due':'active',label);
      if (gym===5) assert.throws(()=>lifecycle.beginGym(s,'start'),/expiration/);
      else {
        s = lifecycle.beginGym(s,'start');
        assert.equal(s.classStateByPlayerId.a.classAge,gym+5,label);
        assert.deepEqual(lifecycle.beginGym(reload(s),'retry'),s,label);
      }
    }
    pairs++;
  }
  assert.equal(pairs,72);
});
