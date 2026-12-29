'use strict';

const assert = require('node:assert/strict');
const timing = require('../provisional-declaration-runtime');
const carryover = require('../series-carryover-rules');

// Continue the actual linked room. No state writes, phase skips or replacement saves.
module.exports = async function finishSeries({
  t, read, seats, first, spectator, post, advance, prepareWeightedGym, firstVisit,
  performCenterVisit, reserveVisit, resumeBrowser, open, lockAndRevealTeams, reportRoundRobin,
  resolveSage, settleGym, collectRewards, evaluate, reload, previous, viewAs, johto, pauseBrowser
}) {
  const series=read().state.series,nextSeries=johto?'Hoenn':'Johto';
  const archive=johto?.archive(read().state);
  const ids=seats.map(p=>p.id);
  const history=(s,gym)=>({
    battles:s.battleRecords.filter(row=>row.series===series&&row.gym<gym),
    results:s.gymResults.filter(row=>row.series===series&&row.gym<gym),
    teams:Array.from({length:gym-1},(_,i)=>s.battleTeams[series+':G'+(i+1)])
  });
  for(let gym=johto?1:4;gym<=9;gym++){
    const key=series+':G'+gym;
    const before=history(read().state,gym);
    assert.equal(before.battles.length,(gym-1)*10);
    if(johto)console.log(key+' opening');
    if(gym===1){
      await pauseBrowser();
    }else{
      await open();
      await evaluate('(async()=>{openPhaseAdvanceConfirm();await confirmPhaseAdvance()})()');
      await reload();
      await open();
      assert.equal(read().openingFlowLedger.generation.gymKey,key);
      await prepareWeightedGym(key,previous,gym===2?null:'gamecorner');
      await firstVisit();
    }
    if(johto)johto.checkAge(read().state,gym);
    for(let count=gym===1?0:1;count<25;count++){
      const turn=timing.actionDecisionContext(read().state);
      if(turn.allComplete)break;
      const seat=seats.find(p=>p.id===turn.currentPlayerId);
      assert.ok(seat,key+' requires a current Trainer');
      if(gym===1&&turn.actionNumber<=2){
        await johto.retrieve({read,seat,post,turn});
        continue;
      }
      await performCenterVisit(seat,reserveVisit(seat,turn.actionNumber,key+'-'+seat.id+'-'+turn.actionNumber));
    }
    const state=read().state, actions=timing.actionGymState(state);
    assert.ok(timing.actionDecisionContext(state).allComplete);
    for(const id of ids)assert.equal(timing.actionUsed(actions,id,state),timing.actionAllowance(state,id));
    await resumeBrowser();
    await advance('Start Battle Phase','battle','teamBuild');
    await lockAndRevealTeams(key,gym-1,gym===1?johto.build:slots=>[...slots.slice(1),slots[0]]);
    await advance('Begin Rival Battles','battle','rivalBattles');
    const order=[...ids.slice(gym%5),...ids.slice(0,gym%5)];
    await reportRoundRobin((a,b)=>order.indexOf(ids[a])<order.indexOf(ids[b]));
    const battles=read().state.battleRecords.filter(r=>r.series===series&&r.gym===gym);
    assert.equal(battles.length,10);
    await advance('Begin Gym Payout','battle-results','gymPayout');
    await resolveSage();
    if(johto)await johto.resolveGarden({read,seats,post,open});
    const prior=read();
    previous=await settleGym(key,battles,order,prior);
    const receipt=read().gymPayments.receipts.find(r=>r.paymentId===previous.paymentId);
    assert.ok((await post('gym-payment',first,{command:'pay',gymKey:key,requestId:receipt.requestId},
      {expectedVersion:prior.version})).duplicate);
    assert.deepEqual(history(read().state,gym),before);
    await advance('Begin Victory Road','battle-results','victoryRoad');
    await collectRewards(previous,gym);
    const points=new Map(read().state.players.map(p=>[p.id,p.sagaPoints]));
    await advance('Begin Shopping','shop','shopping');
    if(gym===9){
      // The browser settles the Series on entry to Shopping. Retry that actual request.
      const game=read(), record=game.state.seriesSettlements[series];
      assert.equal(record.resultIds.length,9);
      assert.equal(record.battleIds.length,90);
      assert.deepEqual(record.placements.map(p=>p.award),[8,6,4,2,1]);
      const receipt=game.seriesTransitionReceipts.find(r=>JSON.parse(r.fingerprint)[0]==='settle-series');
      const settlement={command:'settle-series',requestId:receipt.id};
      await post('series-transition',seats[1],settlement,{status:403});
      assert.ok((await post('series-transition',first,settlement,{expectedVersion:0})).duplicate);
      for(const p of read().state.players){
        assert.equal(p.sagaPoints,points.get(p.id)+record.placements.find(row=>row.playerId===p.id).award);
      }
      await confirmCarryover();
    }
    await advance('End Shopping','shop','endGym');
    if(gym<9)await advance('Start Gym '+(gym+1),'start','preGym');
    await reload();
    await open();
    assert.deepEqual(history(read().state,gym),before);
    assert.equal(read().state.gymResults.filter(r=>r.series===series&&!r.undone).length,gym);
    t.diagnostic(key+' completed with five teams, ten results, payment retry, rewards and reload.');
  }
  await finalize();

  async function confirmCarryover(){
    for(const seat of seats){
      const eligible=carryover.candidates(read().state,seat.id);
      assert.equal(eligible.length,6);
      const pokemonIds=eligible.slice(0,3).map(p=>p.id);
      const input={command:'confirm-carryover',playerId:seat.id,pokemonIds,requestId:'keep-'+seat.id};
      if(seat.id!==first.id)await post('series-transition',first,input,{status:403});
      await post('series-transition',seat,input);
      assert.ok((await post('series-transition',seat,input,{expectedVersion:0})).duplicate);
      if(seat===seats[1]){
        const {decisionId}=read().state.seriesCarryoverChoices[series][seat.id];
        await post('undo',first,{command:'undo',decisionId,requestId:'undo-carryover'});
        assert.equal(read().state.seriesCarryoverChoices[series][seat.id],undefined);
        const revised=eligible.slice(-3).map(p=>p.id);
        await post('series-transition',seat,{...input,pokemonIds:revised,requestId:'revised-carryover'});
        assert.deepEqual(read().state.seriesCarryoverChoices[series][seat.id].pokemonIds,revised);
      }
    }
    await reload();
    await open();
  }

  async function finalize(){
    const choices=read().state.seriesCarryoverChoices[series];
    const command={command:'finalize-series',nextSeries,requestId:'enter-'+nextSeries.toLowerCase()};
    await post('series-transition',spectator,command,{status:403});
    await post('series-transition',first,command);
    assert.ok((await post('series-transition',first,command,{expectedVersion:0})).duplicate);
    await reload();
    await open();
    const s=read().state;
    assert.equal(s.series,nextSeries);
    assert.equal(s.gym,1);
    assert.equal(s.phaseState[nextSeries+':G1'].flowState,'preGym');
    assert.equal(s.seriesStarter.series,nextSeries);
    assert.deepEqual(s.seriesStarter.playerIds,ids);
    assert.deepEqual(s.seriesStarter.rolls,[]);
    const transition=s.seriesRosterTransitions[series];
    assert.equal(transition.capacity,carryover.battleBoxCapacity(s.seriesOrder.indexOf(nextSeries)));
    assert.equal(new Set(s.battleRecords.filter(b=>b.series===series).map(b=>b.id)).size,90);
    for(const id of ids){
      const owned=s.pokemonRecords.filter(p=>p.trainerId===id);
      assert.equal(owned.length,johto?7:6);
      assert.deepEqual(owned.filter(p=>p.rosterType==='Active').map(p=>p.id).sort(),choices[id].pokemonIds.slice().sort());
      const legacy=owned.filter(p=>p.rosterType==='Legacy');
      assert.equal(legacy.length,johto?4:3);
      assert.ok(legacy.every(p=>p.status==='Active'&&p.legacyPool==='battle-box'));
      assert.deepEqual(legacy.map(p=>p.id).sort(),transition.boxes[id].slice().sort());
    }
    assert.deepEqual((await viewAs(spectator)).private.trainers,[]);
    if(johto)johto.checkArchive(s,archive);
    t.diagnostic(nextSeries+' Gym 1 persisted with 15 carryovers and '+(johto?20:15)+' Legacy records.');
  }
};
