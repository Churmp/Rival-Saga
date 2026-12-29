'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./martyrdom-fixture'),prop=require('../class-prop-juggle');
const tx=require('../class-martyrdom-transaction'),teams=require('../player-team-commands');
const now='2026-12-21T05:00:00.000Z',gymId='Kanto:G3',reload=g=>JSON.parse(JSON.stringify(g));
const sets=g=>g.state.battleTeams[gymId],balances=g=>g.state.players.map(p=>p.balance);
const equipment=g=>Object.values(sets(g)).flatMap(t=>t.lockedSlots.map(r=>[r.pokemonRecordId,r.setSnapshot.item,r.setSnapshot.itemInventoryItemId]));
function resolve(g){
  const cmd=fixture.propCommand(g),user=g.state.players.at(-1).siteUserId;
  const start=teams.execute(g,user,cmd,now);assert.ok(start.ok,start.error);
  assert.ok(teams.execute(reload(start.game),user,cmd,now).duplicate);
  return reload(fixture.resolveProps(start.game));
}
function preview(g){
  const cmd={command:'reveal-preview',gymId,requestId:'open'+g.version,expectedVersion:g.version};
  const r=require('../battle-preparation-commands').reveal(g,{userId:'host'},cmd,now);
  assert.ok(r.ok,r.error);return reload(r.game);
}
const command=w=>({command:'martyrdom',playerId:'ninja',requestId:'take',activate:true,
  choices:w.martyrdomWindow.proposal.rows.map(()=>''),expectedVersion:w.version,windowId:w.martyrdomWindow.id});
function take(w){
  const cmd=command(w),r=teams.execute(w,'ninja-user',cmd,now);assert.ok(r.ok,r.error);
  assert.ok(teams.execute(reload(r.game),'ninja-user',cmd,now).duplicate);
  return reload(r.game);
}
const correct=(g,id)=>require('../undo-commands').execute(g,'host',
  {command:'undo',requestId:'undo-'+id,decisionId:id,expectedVersion:g.version},now);
for(const count of [1,2])test('Restore '+count+' held Item(s) across two slots, charge both rivals once and keep the Juggle spent',()=>{
  const original=fixture.props({count}),swapped=resolve(original),w=preview(swapped);
  assert.notDeepEqual(sets(w),sets(original));
  const privateView=tx.view(w,['ninja']);
  assert.equal(privateView.rows.length,2);
  assert.ok(privateView.rows.every(r=>r.exchange&&!r.targets.length));
  // A random UUID can contain "a-1" across a group boundary.
  const {windowId,...details}=privateView;
  assert.match(windowId,/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
  assert.doesNotMatch(JSON.stringify(details),/private-|referee-resolution|Meganium|Pikachu|Sitrus|Lum Berry|a-1|t-1/);
  assert.deepEqual(tx.view(w,['aroma']),{waiting:true});
  const c=command(w);
  assert.equal(teams.execute(w,'aroma-user',c,now).status,403);
  assert.equal(teams.execute(w,'ninja-user',{...c,choices:['n-1','']},now).ok,false);
  const stale=reload(w);sets(stale).third.lockedSlots[0].setSnapshot.item='Leftovers';
  assert.equal(teams.execute(stale,'ninja-user',c,now).ok,false);
  const next=take(w);
  assert.deepEqual(sets(next),sets(original));
  assert.deepEqual(balances(next),[3500,-2000,8000,7500]);
  assert.deepEqual(next.state.players.map(p=>p.inventory),original.state.players.map(p=>p.inventory));
  assert.deepEqual(next.state.lingeringStatuses,swapped.state.lingeringStatuses);
  assert.deepEqual(next.state.moneyLedger.filter(r=>r.sourceType==='juggle').map(r=>r.amount),[-3000]);
  assert.deepEqual(next.state.moneyLedger.filter(r=>r.sourceType==='sage-indulgence').map(r=>r.amount),[500]);
  assert.deepEqual(next.state.moneyLedger.filter(r=>r.sourceType==='sage-martyrdom'&&r.direction==='spend').map(r=>r.amount),[-2000,-2000]);
  assert.equal(prop.options(next,'juggler').length,0);
  assert.equal(next.state.phaseState[gymId].battlePhase.revisionWindows?.length||0,0);
  const d=next.undoFoundation.decisions.at(-1);
  assert.equal(d.cleansedProps.length,1);
  assert.equal(correct(next,d.cleansedProps[0]).ok,false);
  const payment={};prop.restore(reload(next),payment);assert.equal(payment.propReturns,undefined);
  const changed=reload(next);sets(changed).aroma.lockedSlots[0].setSnapshot.item='Leftovers';
  assert.equal(correct(changed,d.id).ok,false);
  const undo=correct(next,d.id);assert.ok(undo.ok,undo.error||undo.reason);
  const back=reload(undo.game);
  assert.deepEqual(sets(back),sets(swapped));
  assert.deepEqual(balances(back),balances(swapped));
  assert.equal(prop.options(back,'juggler').length,0);
  assert.deepEqual(tx.view(back,['ninja']),privateView);
  const payout=reload(back),ledger={};prop.restore(payout,ledger);
  assert.equal(ledger.propReturns.length,2);assert.deepEqual(sets(payout),sets(original));
  assert.deepEqual(sets(prop.reopen(payout,ledger.propReturns)),sets(swapped));
  assert.equal(preview(next).state.phaseState[gymId].battlePhase.substep,'teamPreview');
});
test('Both empty slots and prevented exchanges are not cleansable or billable',()=>{
  for(const empty of [true,false]){
    const g=fixture.props({count:empty?0:2});
    if(!empty)require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'a-1'},
      {series:'Kanto',gym:3,makeId:()=>'block'});
    const done=resolve(g),after=preview(done);
    assert.equal(done.state.interactionEvents.at(-1).resolution,empty?'noEffect':'negated');
    assert.deepEqual(equipment(after),equipment(g));
    assert.equal(after.martyrdomWindow,undefined);
    assert.equal(after.state.players[0].trainerClass,'Sage');
    assert.deepEqual(balances(after),balances(done));
    assert.equal(prop.options(done,'juggler').length,0);
  }
});
test('A linked exchange involving Sage restores both slots but charges only the rival',()=>{
  const original=fixture.props({sageTarget:true}),swapped=resolve(original),w=preview(swapped);
  assert.equal(w.martyrdomWindow.proposal.rows.length,1);
  const next=take(w);
  assert.deepEqual(sets(next),sets(original));
  assert.deepEqual(balances(swapped),[500,0,6000]);
  assert.deepEqual(balances(next),[2500,-2000,6000]);
  assert.equal(prop.options(next,'third').length,0);
});
test('Passing leaves the borrowed Items in use and no forced payments are made',()=>{
  const original=fixture.props(),w=preview(resolve(original));
  const result=teams.execute(w,'ninja-user',{...command(w),activate:false,choices:[]},now);
  assert.ok(result.ok,result.error);
  const done=preview(result.game);
  assert.equal(done.martyrdomWindow,undefined);
  assert.deepEqual(equipment(done),equipment(w));assert.deepEqual(balances(done),balances(w));
  const payment={};prop.restore(done,payment);assert.deepEqual(equipment(done),equipment(original));
});

test('A later Toxic Orb on a borrowed slot is absorbed separately while both original Items return',()=>{
  const g=fixture.props(),swapped=resolve(g),source=fixture();
  const curse=source.state.lingeringStatuses.find(r=>r.id==='toxic');
  curse.affectedRosterInstanceIds=['a-1'];
  source.state.interactionEvents[0].payload.persistentStateIds=['toxic'];
  swapped.state.lingeringStatuses.push(curse);
  swapped.state.interactionEvents.push(source.state.interactionEvents[0]);
  Object.assign(swapped.refereeDeclarationReceipts,source.refereeDeclarationReceipts);
  require('../referee-curse-sets').apply(swapped.state,['toxic']);
  const w=preview(swapped),c=command(w);
  assert.deepEqual(w.martyrdomWindow.proposal.rows.map(r=>r.name),['Toxic Orb','Prop Juggle','Prop Juggle']);
  c.choices[0]='n-1';
  const r=teams.execute(w,'ninja-user',c,now);assert.ok(r.ok,r.error);
  const next=reload(r.game);
  for(const id of ['aroma','third'])assert.deepEqual(sets(next)[id],sets(g)[id]);
  assert.equal(sets(next).ninja.lockedSlots[0].setSnapshot.item,'Toxic Orb');
  assert.equal(next.state.lingeringStatuses.find(s=>s.id==='shield').status,'active');
  assert.deepEqual(balances(next),[5500,-4000,8000,7500]);
  const undo=correct(next,next.undoFoundation.decisions.at(-1).id);assert.ok(undo.ok,undo.error);
  assert.deepEqual(sets(undo.game),sets(swapped));
});
