'use strict';
const assert=require('node:assert/strict');
function fixture(kind,{secondary=false}={}){
  const game=kind==='momentum'?require('./victory-road-certification-fixture').fixture():require('./revenge-test-fixture').fixture();
  const playerId=kind==='momentum'?'gold':'c',s=game.state;
  game.members=[{userId:'host',role:'owner'},{userId:'owner',role:'player'}];
  for(const p of s.players){p.balance=10000;p.siteUserId=p.id===playerId?'owner':'other-'+p.id;}
  const p=s.players.find(p=>p.id===playerId);
  p.trainerClass=secondary?'Sage':'Blackbelt';p.trainerClassInstanceId='class-'+playerId;
  s.classStateByPlayerId={[playerId]:{className:p.trainerClass,instanceId:p.trainerClassInstanceId}};
  if(secondary)require('./double-major-test-fixture')(s,playerId,'Blackbelt');
  s.moneyLedger=[];s.pokemonLog=[];
  if(kind==='momentum'){
    s.testingTools={freeMode:false};
    const result=s.gymResults[0];result.paymentId='payment';
    result.momentumRewards=[{id:'wheel',kind:'momentum-wheel',playerId,sourcePaymentId:'payment',status:'pending'}];
    game.victoryRoad=require('../victory-road-entitlements').prepare(game,'now');
    game.victoryRoad.rolls=game.victoryRoad.entitlements.map(r=>({...r,stage:'completed',rewardStatus:'completed'}));
  }else{
    p.perks=['Vulture'];
    Object.assign(s.pokemonRecords.find(p=>p.id==='b-revenge-1'),{name:'Machop',currentSpecies:'Machop',effectBuffs:[{id:'permanent',type:'levelBonus',amount:2}]});
  }
  require('../team-rule-context').syncOwnershipLists(s);return game;
}
function open(game,kind){
  if(kind==='momentum'){
    const r=require('../momentum-wheel').execute(game,'owner',{command:'spin',playerId:'gold',entitlementId:'wheel',expectedVersion:game.version,requestId:'spin'},'now',{random:()=>0});
    assert.equal(r.ok,true,r.error);r.game.version++;return r.game;
  }
  const g=require('./referee-response-fixture').passAll(game),r=require('../referee-resolution-command').apply(g,{activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version,requestId:'release'},'now');
  assert.equal(r.ok,true,r.error);return r.game;
}
module.exports={fixture,open};
