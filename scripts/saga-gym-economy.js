'use strict';

// Exercise the production payout, reward and Shop commands with controlled draws.
// C5 supplies the simulated round-robin records, Class setup and next Gym.
const assert=require('node:assert/strict');
const payments=require('../gym-payment-commands');
const now='2026-12-27T18:00:00.000Z';

function midpoint(pool,id){
  const i=pool.findIndex(row=>row.id===id);
  assert.ok(i>=0,id+' missing from live pool');
  return (pool.slice(0,i).reduce((n,r)=>n+r.weight,0)+pool[i].weight/2)/pool.reduce((n,r)=>n+r.weight,0);
}

function playRoad(game,result){
  const ledger=require('../victory-road-ledger');
  const run=(api,user,c)=>{
    c.expectedVersion=game.version;
    const response=api.execute(game,user,c,now);
    assert.ok(response.ok,c.requestId+' '+(response.error||response.reason));
    game={...response.game,version:c.expectedVersion+1};
    if(c.command==='claim')assert.ok(api.execute(game,user,c,now).duplicate,c.requestId+' retry');
  };
  for(const playerId of require('../victory-road-entitlements').sequence(game)){
    const user=game.state.players.find(p=>p.id===playerId).siteUserId;
    const key=result.key+'-'+playerId;
    const place=result.placements.find(r=>r.playerId===playerId).rank;
    // Carry four reduced payouts over every Series boundary, including
    // Kalos to Unova and Paldea to Galar, which differ from catalog order.
    const advance=place===4&&game.state.gym===8&&game.state.seriesOrder.length<9;
    const draws=[midpoint(require('../victory-road-runtime').gatePool(place,game.state),advance?'risk':'city'),.99];
    const start=ledger.startTurn(game,{playerId,requestId:'start-'+key,expectedVersion:game.version},
      {now,requireLivePool:true,random:()=>draws.shift()});
    assert.ok(start.ok,key+' '+start.reason);
    game={...game,victoryRoad:start.ledger,version:game.version+1};
    const rollId=start.roll.id;
    const spin=(command,spinStage)=>run(require('../victory-road-roll-commands'),user,
      {command,playerId,rollId,spinStage,requestId:command+'-'+spinStage+'-'+key});
    spin('accept-spin','gate');
    const select=ledger.select;
    const draw=midpoint(require('../victory-road-eligibility').pool(game,start.roll),advance?'advance-payment':'headstart');
    try{
      ledger.select=(g,c,options)=>select(g,c,{...options,random:()=>draw});
      spin('draw-reward','gate');
    }finally{ledger.select=select;}
    spin('accept-spin','slice');
    const rewards=require('../victory-road-rewards');
    if(advance)run(rewards,user,{command:'choose-risk',playerId,rollId,requestId:'risk-'+key,choices:[{mode:'reward'}]});
    const balance=()=>game.state.players.find(p=>p.id===playerId).balance;
    const before=balance();
    run(rewards,user,{command:'claim',playerId,rollId,requestId:'claim-'+key,...(advance?{choices:[]}:{})});
    if(advance)assert.equal(balance()-before,40000,key+' Advance Payment');
    assert.equal(game.victoryRoad.rolls.find(r=>r.id===rollId).stage,'completed');
  }
  for(const wheel of result.momentumRewards.filter(r=>r.kind==='momentum-wheel')){
    const user=game.state.players.find(p=>p.id===wheel.playerId).siteUserId;
    for(const command of ['spin','claim']){
      const c={command,playerId:wheel.playerId,entitlementId:wheel.id,expectedVersion:game.version,
        requestId:command+'-wheel-'+result.key+'-'+wheel.playerId,...(command==='claim'?{choices:[]}:{})};
      const response=require('../momentum-wheel').execute(game,user,c,now,{random:()=>6.5/9});
      assert.ok(response.ok,c.requestId+' '+response.error);
      game={...response.game,version:c.expectedVersion+1};
    }
  }
  assert.ok(!require('../post-payout-boundary').shopReason(game),require('../post-payout-boundary').shopReason(game));
  return game;
}

function shop(game,key,index,gym){
  const s=game.state;
  Object.assign(s,{currentPhase:'shop',phase:'shop'});
  s.phaseState[key].currentPhase='shop';
  s.phaseState[key].flowState='shopping';
  const buyer=s.players[(index+gym)%s.players.length];
  const send=(user,command,extra={})=>{
    const request={command,expectedVersion:game.version,playerId:buyer.id,requestId:command+'-'+key,...extra};
    const api=require('../shop-commands');
    const response=api.execute(game,user,request,now);
    assert.ok(response.ok,request.requestId+' '+response.error);
    game=response.game;
    assert.ok(api.execute(game,user,request,now).duplicate);
  };
  send(buyer.siteUserId,'checkout',{lines:[{id:'item-berry-juice',shopType:'items',quantity:1}]});
  const amount=()=>game.state.players.find(p=>p.id===buyer.id).balance;
  assert.equal(amount(),buyer.balance);
  if(index===8&&gym===9)return game; // Settle the last order through the browser.
  send(require('../room-authority').ownerId(game),'settle-orders');
  const charges=game.state.moneyLedger.filter(r=>r.sourceType==='shop-purchase'&&r.playerId===buyer.id&&r.series===s.series&&r.gym===gym);
  assert.equal(charges.length,1,key+' purchase');
  assert.equal(amount(),buyer.balance+charges[0].amount);
  assert.ok([-100,-200].includes(charges[0].amount));
  game.state.phaseState[key].flowState='endGym';
  return game;
}

module.exports=function finishGym(game,index,placements,battleRecordIds){
  const s=game.state,gym=s.gym,key=s.series+':G'+gym;
  Object.assign(s,{gym,currentPhase:'battle-results',phase:'battle-results'});
  s.phaseState[key]={series:s.series,gym,currentPhase:'battle-results',flowState:'gymPayout'};
  const request={command:'pay',requestId:'pay-'+key,gymKey:key,expectedVersion:game.version};
  const host=require('../room-authority').ownerId(game);
  const result=payments.execute(game,host,request,now);
  assert.ok(result.ok,key+' '+result.error);
  const paid=result.game;
  assert.ok(payments.execute(paid,host,request,now).duplicate,key+' retry');
  const record=paid.state.gymResults.find(r=>r.key===key);
  assert.deepEqual(record.battleRecordIds.slice().sort(),battleRecordIds.slice().sort());
  for(const row of placements){
    const p=paid.state.players.find(p=>p.id===row.playerId);
    const before=s.players.find(r=>r.id===p.id);
    const award=record.placements.find(r=>r.playerId===p.id);
    const entries=paid.state.moneyLedger.filter(m=>m.paymentId===record.paymentId&&m.playerId===p.id);
    assert.equal(entries.length,1);
    assert.equal(entries[0].balanceBefore,before.balance);
    assert.equal(entries[0].balanceAfter,p.balance);
    const reduced=row.rank===4&&((index<8&&gym===9)||(index>0&&gym<=3));
    assert.equal(Boolean(entries[0].advancePaymentIds?.length),reduced,key+' '+p.id+' Advance Payment duration');
    if(reduced)assert.equal(award.totalGymPayout,Math.floor(entries[0].grossAmount/100)*50);
    assert.equal(award.record,row.record);
    assert.equal(award.rank,row.rank);
    assert.equal(p.sagaPoints,before.sagaPoints+row.sagaPointsAwarded,key+' points');
    assert.equal(p.balance,before.balance+award.totalGymPayout,key+' cash');
    assert.equal(award.totalGymPayout%50,0,key+' cash rounding');
    const entitlement=paid.victoryRoad.entitlements.find(e=>e.resultId===record.id&&e.playerId===p.id&&e.source==='base');
    assert.equal(entitlement.status,'earned');
    assert.equal(entitlement.placement,row.rank);
  }
  paid.state.phaseState[key].flowState='victoryRoad';
  return shop(playRoad(paid,record),key,index,gym);
};
