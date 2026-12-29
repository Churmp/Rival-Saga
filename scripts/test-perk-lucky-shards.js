'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const perk=require('../perk-commands'),lucky=require('../perk-lucky-break'),shards=require('../perk-lucky-shards');
const undo=require('../undo-commands'),route=require('../route-action-commands'),payment=require('../gym-payment-commands');
const reload=g=>JSON.parse(JSON.stringify(g));
const checked=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
let seq=0;
const fields=g=>({requestId:'shard-'+ ++seq,expectedVersion:g.version});
const inventory=g=>g.state.players[0].inventory.filter(i=>i.type==='SHARD');
const colors=g=>inventory(g).map(i=>i.color);
const user=g=>g.state.players[0].siteUserId;
const peek=g=>shards.view(g,user(g));
const body=(g,action,index)=>({command:'lucky-shards',playerId:g.state.players[0].id,action,...fields(g),
  stepId:peek(g).stepId,...(index===undefined?{}:{index})});
function choose(g,action,index){
  const before=structuredClone(g),c=body(g,action,index);
  const next=checked(perk.execute(g,user(g),c,'now'));
  assert.deepEqual(g,before);
  assert.equal(perk.execute(next,user(g),c,'later').duplicate,true);
  assert.equal(perk.execute(next,user(g),{...c,action:action==='pass'?'original':'pass',index:undefined},'later').status,409);
  return next;
}
const back=(g,id=g.undoFoundation.decisions.findLast(d=>d.status==='available').id,command='undo')=>
  checked(undo.execute(g,'host',{command,decisionId:id,...fields(g)},'later'));
const pay=(g,command='pay')=>payment.execute(g,'host',{command,...fields(g),gymKey:'Kanto:G3',
  ...(command==='undo'?{paymentId:g.gymPayments.payments.at(-1).id}:{})},new Date().toISOString());
function setup(kind){
  if(kind==='Excavation'){
    const g=require('./premium-route-fixture')(),p=g.state.players[0];
    p.trainerClass=g.state.classStateByPlayerId.a.className='Ruin Maniac';
    p.perks=['Lucky Break'];return g;
  }
  const g=require('./ruin-research-fixture').researchGame(),research=require('../class-ruin-research');
  g.state.players[0].perks=['Lucky Break'];
  return checked(research.execute(g,'owner',{command:'ruin-research',playerId:'ninja',...fields(g),
    levelId:'n-1',moveId:'n-2',move:research.view(g,'ninja').pokemon[1].moves[0]}));
}
function start(g){
  const before=structuredClone(g);
  const result=user(g)==='owner'?pay(g):route.execute(g,'alice',{command:'explore',playerId:'a',excavate:true,routeNumber:1,...fields(g)},'now');
  assert.deepEqual(g,before);
  return checked(result);
}
for(const kind of ['Excavation','Field Research']){
 for(const action of ['pass','original','reroll'])test(kind+' · simultaneous Shards · '+action,()=>{
  const g=start(setup(kind)),initial=peek(g),s=g.state,p=s.players[0],items=initial.colors;
  assert.equal(items.length,3);
  assert.equal(shards.view(g,'host'),null);
  assert.deepEqual(inventory(g),[]);
  assert.ok(!JSON.stringify(s).includes('excavationColors'));
  assert.ok(!JSON.stringify(s).includes('shardBatches'));
  if(kind==='Field Research'){
    assert.equal(s.gymResults[0].fieldResearch.length,3);
    assert.ok(s.gymResults[0].fieldResearch.every(r=>!Object.hasOwn(r,'color')));
  }
  assert.equal(perk.execute(g,'host',body(g,'compare',0),'now').status,403);
  assert.equal(perk.execute(g,user(g),body(g,'compare',3),'now').ok,false);
  assert.equal(perk.execute(g,user(g),{...body(g,'compare',1),color:'Green'},'now').status,400);
  assert.equal(perk.execute(g,user(g),body(g,'reroll'),'now').ok,false);
  const forged=reload(s);forged.interactionEvents=[];
  assert.ok(require('../transaction-commands').snapshotConflict(g,forged));
  let next=g,expected=items.slice();
  if(action!=='pass'){
    next=choose(g,'compare',1);
    assert.deepEqual(peek(next).colors,items);
    const extra=peek(next).comparison;
    assert.equal(extra.index,1);
    assert.ok(['Blue','Red','Green'].includes(extra.color));
    assert.deepEqual(inventory(next),[]);
    assert.ok(!lucky.availableForPlayer(next.state,p.id));
    assert.equal(perk.execute(next,user(g),body(next,'pass'),'now').ok,false);
    assert.equal(perk.execute(next,user(g),body(next,'compare',2),'now').ok,false);
    assert.equal(perk.execute(next,user(g),{...body(g,'pass'),expectedVersion:next.version},'now').ok,false);
    assert.deepEqual(peek(back(next)),initial);
    assert.equal(peek(choose(back(next),'compare',0)).comparison.color,extra.color);
    if(action==='reroll')expected[1]=extra.color;
  }
  const final=choose(next,action);
  assert.equal(peek(final),null);
  assert.deepEqual(colors(final),expected);
  assert.equal(new Set(inventory(final).map(i=>i.id)).size,3);
  assert.equal(lucky.availableForPlayer(final.state,p.id),action==='pass');
  assert.deepEqual(final.state.battleTeams,s.battleTeams);
  const broken=reload(final);inventory(broken)[0].reserved=true;
  const last=broken.undoFoundation.decisions.at(-1);
  assert.ok(undo.reason(broken,last));
  assert.deepEqual(peek(back(final)),peek(next));
  let reversed;
  if(kind==='Excavation'){
    const group=require('../action-undo-groups').groups(final)[0];
    assert.equal(group.decisionIds.length,action==='pass'?2:3);
    reversed=back(final,group.id,'undo-action');
  }else{
    assert.equal(pay(final,'undo').ok,false);
    reversed=checked(pay(action==='pass'?back(final):back(back(final)),'undo'));
    assert.deepEqual(reversed.state.pokemonRecords.filter(p=>p.effectBuffs?.some(b=>b.sourceType==='class-ruin-research')),[]);
  }
  assert.ok(lucky.availableForPlayer(reversed.state,p.id));
  assert.equal(peek(reversed),null);
  assert.deepEqual(inventory(reversed),[]);
  const replay=start(reversed);
  assert.deepEqual(peek(replay).colors,items);
  if(action!=='pass')assert.deepEqual(peek(choose(replay,'compare',1)).comparison,peek(next).comparison);
 });
 test(kind+' · an earlier Lucky Break use grants all three immediately',()=>{
  const g=setup(kind);g.state=lucky.spendWheel(g.state,{playerId:g.state.players[0].id,id:'earlier'});
  const next=start(g);
  assert.equal(peek(next),null);
  assert.equal(inventory(next).length,3);
  assert.deepEqual(next.state.luckyBreakWheelUses,g.state.luckyBreakWheelUses);
 });
}

test('Field Research · each trainer sees only their batch and later decisions unwind first',()=>{
 const g=setup('Field Research'),s=g.state,p=s.players[1];
 p.siteUserId='second';p.perks=['Lucky Break'];g.members.push({role:'player',userId:'second'});
 p.trainerClass=s.classStateByPlayerId[p.id].className='Ruin Maniac';
 const slot=s.battleTeams['Kanto:G3'][p.id].lockedSlots[0],mon=s.pokemonRecords.find(m=>m.id===slot.pokemonRecordId);
 Object.assign(mon,{name:'Onix',currentSpecies:'Onix',acquiredSpecies:'Onix'});
 Object.assign(slot,{pokemonName:'Onix',selectedBattleSpecies:'Onix',committedSpeciesAtLock:'Onix'});
 for(const b of s.battleRecords)for(const r of [...b.player1Pokemon,...b.player2Pokemon])if(r.pokemonId===mon.id)r.pokemonName='Onix';
 const paid=start(g),boundary=require('../post-payout-boundary');
 assert.ok(boundary.entryReason(paid));
 assert.equal(shards.view(paid,'second'),null);
 const one=choose(paid,'compare',2),two=choose(one,'original');
 assert.equal(peek(two),null);
 const next=shards.view(two,'second');
 assert.equal(next.colors.length,1);
 assert.equal(next.comparison,undefined);
 assert.ok(next.canCompare);
 const pass={command:'lucky-shards',playerId:p.id,action:'pass',stepId:next.stepId,...fields(two)};
 assert.equal(perk.execute(two,'owner',pass,'now').status,403);
 const done=checked(perk.execute(two,'second',pass,'now'));
 assert.deepEqual(done.state.players[1].inventory.filter(i=>i.type==='SHARD').map(i=>i.color),next.colors);
 assert.ok(lucky.availableForPlayer(done.state,p.id));
 assert.ok(undo.reason(done,two.undoFoundation.decisions.at(-1)));
 const advanced=reload(done);
 advanced.state.phaseState['Kanto:G3'].flowState='victoryRoad';
 assert.match(undo.reason(advanced,advanced.undoFoundation.decisions.at(-1)),/original payout/);
 const restored=back(done);
 assert.deepEqual(shards.view(restored,'second'),next);
 assert.deepEqual(peek(back(restored)),peek(one));
});
