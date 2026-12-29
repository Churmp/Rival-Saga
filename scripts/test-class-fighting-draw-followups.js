'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./fighting-draw-followups-fixture');
const wheel=require('../momentum-wheel'),vulture=require('../perk-vulture'),U=require('../undo-commands');
const bonus=g=>g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw');
const reload=g=>JSON.parse(JSON.stringify(g));let seq=0;
function body(g,kind){
  if(kind==='momentum'){
    const options=wheel.view(g,'owner','gold').options;
    const fighting=options.find(p=>require('pokemon-showdown').Dex.species.get(p.name).types.includes('Fighting'));
    assert.ok(fighting,'Fixture must offer a Fighting Pokémon above the natural tier');
    return {command:'claim',requestId:'claim-'+(++seq),playerId:'gold',entitlementId:'wheel',expectedVersion:g.version,choices:[fighting.id]};
  }
  return {command:'claim',requestId:'claim-'+(++seq),playerId:'c',activityId:g.state.interactionEvents.find(e=>e.sourceType==='vulture-choice'&&e.status==='open').id,pokemonId:'b-revenge-1',expectedVersion:g.version};
}
function claim(g,kind,b=body(g,kind)){
  const old=structuredClone(g),api=kind==='momentum'?wheel:vulture,r=api.execute(g,'owner',b,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,old);
  if(kind==='momentum')r.game.version++;
  const saved=reload(r.game);assert.equal(api.execute(saved,'owner',b,'later').duplicate,true);return saved;
}
function reverse(g){
  const d=g.undoFoundation.decisions.at(-1),r=U.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+(++seq),expectedVersion:g.version},'later');
  assert.equal(r.ok,true,r.error);return reload(r.game);
}
for(const kind of ['momentum','vulture'])for(const secondary of [false,true])test('CA02b '+kind+' copied='+secondary+' pays, reloads, retries, corrects and retains its bonus',()=>{
  const g=F.open(F.fixture(kind,{secondary}),kind);
  (g.state.modifierInstances||=[]).push({id:'bounty',modifierId:'type-bounty',gymKey:g.state.series+':G'+g.state.gym,status:'active',parameters:{types:['Fighting','Fire','Water']}});
  const b=body(g,kind),api=kind==='momentum'?wheel:vulture;
  assert.equal(api.execute(g,'host',b,'now').status,403);
  assert.equal(api.execute(g,'owner',{...b,expectedVersion:0},'now').status,409);
  const done=claim(g,kind,b);assert.equal(bonus(done).length,1);const mon=bonus(done)[0];
  assert.equal(mon.acquisitionMetadata.classSourceKind,secondary?'secondary':'primary');
  assert.ok(require('../class-fighting-draw').pool(g.state,mon.trainerId).some(p=>p.name===mon.name));
  assert.ok(done.state.log.some(l=>(l.item||'').includes('Fighting Draw')));
  assert.ok(done.state.pokemonLog.some(l=>l.pokemonId===mon.id));
  assert.equal(done.state.moneyLedger.filter(l=>l.sourceType==='type-bounty').length,2);
  const d=done.undoFoundation.decisions.at(-1);assert.equal(U.reason(done,d),'');
  assert.equal(U.execute(done,'owner',{command:'undo',decisionId:d.id,requestId:'illegal',expectedVersion:done.version},'now').status,403);
  const reverted=reverse(done);assert.deepEqual(reverted.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(reverted.state.players,g.state.players);assert.deepEqual(reverted.state.moneyLedger,g.state.moneyLedger);
  assert.deepEqual(reverted.fightingDrawReplay,done.fightingDrawReplay);
  if(kind==='momentum'){assert.equal(wheel.view(reverted,'owner','gold').outcome.id,'next-tier');assert.equal(wheel.view(reverted,'owner','gold').completed,false);assert.match(require('../post-payout-boundary').shopReason(reverted),/Momentum/);}
  const replay=claim(reverted,kind);assert.equal(bonus(replay)[0].name,mon.name);
  assert.equal(replay.undoFoundation.decisions.filter(d=>d.status==='available'&&d.type===done.undoFoundation.decisions.at(-1).type).length,1);
});
for(const kind of ['momentum','vulture'])test('CA02b '+kind+' refuses later bonus development or actual public/private team dependencies atomically',()=>{
  const done=claim(F.open(F.fixture(kind),kind),kind),d=done.undoFoundation.decisions.at(-1),id=bonus(done)[0].id;
  for(const mutate of [g=>bonus(g)[0].effectBuffs.push({id:'later',type:'levelBonus',amount:1}),g=>{g.serverLockedTeams={slots:[id]};},g=>{g.state.teambuilder={slots:[id]};}]){
    const g=structuredClone(done);mutate(g);const before=structuredClone(g),r=U.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'blocked',expectedVersion:g.version},'later');
    assert.equal(r.ok,false);assert.deepEqual(g,before);
  }
});
for(const kind of ['momentum','vulture'])test('CA02b '+kind+' honors suppression and non-Fighting species without a bonus',()=>{
  const g=F.open(F.fixture(kind),kind);g.state.modifierInstances=[{id:'classless',modifierId:'classless-gym',gymKey:g.state.series+':G'+g.state.gym,status:'active'}];
  assert.equal(bonus(claim(g,kind)).length,0);
  const h=F.open(F.fixture(kind),kind),b=body(h,kind);
  if(kind==='momentum')b.choices=[wheel.view(h,'owner','gold').options.find(p=>!require('pokemon-showdown').Dex.species.get(p.name).types.includes('Fighting')).id];
  else Object.assign(h.state.pokemonRecords.find(p=>p.id===b.pokemonId),{name:'Abra',currentSpecies:'Abra'});
  const done=claim(h,kind,b);assert.equal(bonus(done).length,0);assert.equal(U.reason(done,done.undoFoundation.decisions.at(-1)),'');reverse(done);
});
for(const kind of ['momentum','vulture'])test('CA02b '+kind+' exhausted bonus pool leaves claim, payment, offer and replay unchanged',()=>{
  const g=F.open(F.fixture(kind),kind),b=body(g,kind),owner=b.playerId;
  for(const [i,p] of require('../class-fighting-draw').pool(g.state,owner).entries())g.state.pokemonRecords.push({id:'owned-'+i,name:p.name,trainerId:owner,status:'Active',rosterType:'Active'});
  const before=structuredClone(g),r=(kind==='momentum'?wheel:vulture).execute(g,'owner',b,'now');
  assert.equal(r.ok,false);assert.match(r.error,/No eligible Fighting Draw/);assert.deepEqual(g,before);
});
test('CA02b Momentum correction never reopens the phase cycle or removes a fielded parent',()=>{
  const done=claim(F.open(F.fixture('momentum'),'momentum'),'momentum'),d=done.undoFoundation.decisions.at(-1);
  for(const alter of [g=>{g.state.phaseState[g.state.series+':G'+g.state.gym].flowState='shopping';},g=>{g.serverLockedTeams={slots:[d.pokemonId]};},g=>{g.state.gymResults[0].paymentId='replacement';}]){
    const g=structuredClone(done);alter(g);assert.ok(U.reason(g,d));
  }
});
test('CA02b Vulture passes and protected releases grant nothing',()=>{
  const g=F.open(F.fixture('vulture'),'vulture'),b=body(g,'vulture');delete b.pokemonId;b.command='pass';assert.equal(bonus(claim(g,'vulture',b)).length,0);
  const h=F.fixture('vulture');h.state.players.find(p=>p.id==='b').perks=['Backup Save'];
  const waiting=F.open(h,'vulture');assert.equal(waiting.state.interactionEvents.some(e=>e.sourceType==='vulture-choice'),false);assert.equal(bonus(waiting).length,0);
});
test('CA02b Momentum history guard only permits the authenticated source reversal marker',()=>{
  const done=claim(F.open(F.fixture('momentum'),'momentum'),'momentum'),d=done.undoFoundation.decisions.at(-1),reverted=reverse(done);
  const guard=require('../gym-payment-commands').snapshotConflict;
  assert.equal(guard(done,reverted.state,{allowLegacyUndo:true,undoDecision:d}),'');
  assert.match(guard(done,reverted.state,{allowLegacyUndo:true}),/Momentum Wheel reward history/);
  for(const mutate of [s=>{s.log.find(l=>l.id===d.id).item='forged';},s=>{s.log=s.log.filter(l=>l.id!==d.id);},s=>{s.momentumWheel={};}]){
    const s=structuredClone(reverted.state);mutate(s);assert.ok(guard(done,s,{allowLegacyUndo:true,undoDecision:d}));
  }
});
