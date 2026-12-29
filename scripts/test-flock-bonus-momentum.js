'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const wheel=require('../momentum-wheel'),fixture=require('./fighting-draw-followups-fixture');
const flock=require('../class-flock-bonus'),typed=require('../class-typed-acquisition-pool');
test('Momentum Flock Bonus is optional and bound to an eligible owner claim and its retry identity',()=>{
  const game=fixture.open(fixture.fixture('momentum'),'momentum');
  require('./double-major-test-fixture')(game.state,'gold','Birdkeeper');
  const view=wheel.view(game,'owner','gold');
  assert.equal(view.flockAvailable,true);
  const claim={command:'claim',playerId:'gold',entitlementId:'wheel',requestId:'bird',expectedVersion:game.version,
    choices:[view.options.find(p=>typed.matchesType(p.name,'Flying')).id]};
  const chosen={...claim,useFlockBonus:true};
  assert.equal(wheel.execute(game,'host',chosen,'now').status,403);
  const wrong=view.options.find(p=>!typed.matchesType(p.name,'Flying'));
  assert.equal(wheel.execute(game,'owner',{...chosen,choices:[wrong.id]},'now').status,409);
  const plain=wheel.execute(game,'owner',claim,'now');
  assert.ok(plain.ok,plain.error);
  assert.ok(flock.available(plain.game,'gold'));
  assert.equal(wheel.execute(plain.game,'owner',chosen,'now').status,409);
  const result=wheel.execute(game,'owner',chosen,'now');
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(flock.available(saved,'gold'),false);
  assert.ok(wheel.execute(saved,'owner',chosen,'later').duplicate);
  assert.equal(wheel.execute(saved,'owner',claim,'later').status,409);
  const used={...game,flockBonusUses:saved.flockBonusUses};
  assert.equal(wheel.view(used,'owner','gold').flockAvailable,false);
  assert.equal(wheel.execute(used,'owner',chosen,'later').status,409);
});

test('Momentum claim stays fixed while the recipient compares the separate Flock Bonus',()=>{
 const original=fixture.open(fixture.fixture('momentum'),'momentum'),s=original.state;
 s.players.find(p=>p.id==='gold').perks=['Lucky Break'];
 require('./double-major-test-fixture')(s,'gold','Birdkeeper');
 const choices=[wheel.view(original,'owner','gold').options.find(p=>typed.matchesType(p.name,'Flying')&&!typed.matchesType(p.name,'Fighting')).id];
 const picks=require('../class-bonus-choice'),saved=r=>{assert.ok(r.ok,r.error);return JSON.parse(JSON.stringify(r.game));};
 let g=saved(wheel.execute(original,'owner',{command:'claim',playerId:'gold',entitlementId:'wheel',requestId:'bird',expectedVersion:original.version,choices,useFlockBonus:true},'now'));
 assert.equal(flock.available(g,'gold'),false);
 assert.ok(!JSON.stringify(g.momentumWheel).includes('bonusOffer'));
 const boundary=require('../post-payout-boundary'),snapshot=structuredClone(g.state);
 assert.ok(boundary.entryReason(g));
 picks.pending(snapshot).eventOrder=0;
 assert.equal(boundary.snapshotConflict(g,snapshot),'');
 picks.pending(snapshot).payload.stepId='forged';
 assert.ok(boundary.snapshotConflict(g,snapshot));
 assert.ok(boundary.snapshotConflict(g,{...g.state,currentPhase:'shop',phaseState:{[s.series+':G'+s.gym]:{currentPhase:'shop',flowState:'shopping'}}}));
 for(const choice of ['compare','original'])g=saved(require('../roster-commands').execute(g,'owner',{command:picks.type,playerId:'gold',choice,
   stepId:picks.view(g,['gold']).stepId,requestId:choice,expectedVersion:g.version},'now'));
 assert.equal(g.state.pokemonRecords.length,s.pokemonRecords.length+2);
 for(let i=0;i<3;i++)g=saved(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,
   expectedVersion:g.version,requestId:'undo-'+i},'later'));
 assert.deepEqual(g.state.pokemonRecords,s.pokemonRecords);
 assert.equal(flock.available(g,'gold'),true);
});
