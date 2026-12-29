'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const perks=require('../perk-commands'),rules=require('../perk-franchise-owner');
const timing=require('../provisional-declaration-runtime'),undo=require('../undo-commands');
const now='2026-12-27T19:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function fixture(){
  const choices=require('../team-access-context').perkDefinitions.filter(d=>['franchise-owner','quest-log','flex-slot'].includes(d.id))
    .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
  return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'},{userId:'owner',role:'player'}],state:{
    series:'Kanto',gym:3,currentPhase:'action',phaseState:{},log:[],moneyLedger:[],
    players:[{id:'a',siteUserId:'actor',name:'A',balance:20000,inventory:[],perks:[]},
      {id:'b',siteUserId:'owner',name:'B',balance:-250,inventory:[],perks:[]}],
    pokemonRecords:[{id:'p',trainerId:'a',name:'Lucario',status:'Active',rosterType:'Active',effectBuffs:[]}],
    perkSystem:{assignments:[],pendingRolls:[{rollId:'offer',playerId:'b',claimed:false,choices}]}}};
}
const claim={command:'claim',rollId:'offer',playerId:'b',perkId:'franchise-owner',requestId:'claim',expectedVersion:1};
function ok(r){assert.ok(r.ok,r.error||r.reason);return reload(r.game);}
function acquire(locationId){return ok(perks.execute(fixture(),'owner',{...claim,locationId},now));}
function reverse(g){
  const decisionId=g.undoFoundation.decisions.at(-1).id;
  return undo.execute(g,'host',{command:'undo',requestId:'undo',decisionId,expectedVersion:g.version},now);
}
function start(g,locationId){
  const name=({'ranger-base':'ranger','battle-tent':'frontier','gamecorner':'game-corner','bulletin-board':'bulletin'})[locationId]||locationId;
  const engine=require('../'+name+'-commands');
  timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a','b'];
  const serviceId=({'department-store':'department-store-primary','bulletin-board':'bulletin-board-take-quests'})[locationId]||locationId+'-visit';
  timing.reserveDestination(g.state,{playerId:'a',locationId,serviceId,actionNumber:1,requestId:'reserve'},now);
  const cmd={command:'start',playerId:'a',requestId:'start',expectedVersion:g.version};
  const saved=ok(engine.execute(g,'actor',cmd,now));
  assert.ok(engine.execute(saved,'actor',cmd,now).duplicate);
  return saved;
}
test('Franchise Owner requires a normal location, with one immutable choice per assignment',()=>{
  const g=fixture(),locationId='routes';
  assert.equal(g.state.perkSystem.pendingRolls[0].choices.find(c=>c.perkId==='franchise-owner').tier,'B');
  for(const id of [undefined,'legacy-access','black-market','paint','__proto__',['graveyard']])
    assert.equal(perks.execute(g,'owner',{...claim,locationId:id},now).ok,false);
  assert.equal(perks.execute(g,'actor',{...claim,locationId},now).status,403);
  const saved=acquire(locationId),a=saved.state.perkSystem.assignments[0];
  assert.ok(perks.execute(saved,'owner',{...claim,locationId},now).duplicate);
  assert.equal(perks.execute(saved,'owner',{...claim,locationId:'graveyard'},now).status,409);
  assert.equal(ok(reverse(saved)).state.perkSystem.assignments.length,0);
  const setup={command:'choose-franchise-location',playerId:'b',assignmentId:a.id,requestId:'setup',expectedVersion:saved.version,locationId:'graveyard'};
  assert.equal(perks.execute(saved,'owner',setup,now).ok,false);
  delete a.franchiseLocationId;
  const selected=ok(perks.execute(saved,'owner',setup,now));
  assert.equal(rules.source(selected.state,'b').locationId,'graveyard');
  assert.ok(perks.execute(selected,'owner',setup,now).duplicate);
  assert.equal(rules.source(ok(reverse(selected)).state,'b').locationId,'');
});
for(const location of ['department-store','ranger-base','graveyard','pokemon-center','battle-tent','gamecorner','bulletin-board']){
  test('Franchise Owner receives income once with reload, retry and undo at '+location,()=>{
    const g=start(acquire(location),location);
    const row=g.state.moneyLedger.find(r=>r.sourceType==='franchise-owner');
    assert.equal(row?.amount,500);
    assert.equal(row.locationId,location);
    assert.equal(g.state.players[1].balance,250);
    assert.equal(g.state.players[0].balance,20000);
    const changed=reload(g);changed.state.players[1].balance++;
    assert.equal(reverse(changed).ok,false);
    const restored=ok(reverse(g));
    assert.equal(restored.state.moneyLedger.length,0);
    assert.equal(restored.state.players[1].balance,-250);
  });
}
test('Franchise Owner counts Actions actually spent and handles Advance Payment, repeated visits and own visits',()=>{
  const place='ranger-base';
  const mod=modifierId=>{const g=acquire(place);
    g.state.modifierInstances=[{id:'mod',modifierId,gymKey:'Kanto:G3',status:'active',parameters:{locationId:place}}];
    return g;
  };
  assert.equal(start(mod('express-service'),place).state.players[1].balance,-250);
  assert.equal(start(mod('transit-strike'),place).state.players[1].balance,750);
  assert.equal(start(acquire('graveyard'),place).state.players[1].balance,-250);
  const s=acquire(place).state;
  s.lingeringStatuses=[{id:'cut',type:'advance-payment',sourceType:'victory-road',targetPlayerId:'b',series:'Kanto',gym:2,status:'active'}];
  const visit={id:'v',locationId:place,playerId:'a',actionCost:1};
  for(const v of [visit,visit,{...visit,id:'repeat'},{...visit,id:'own',playerId:'b'}])rules.settle(s,{},v,now);
  assert.equal(s.players[1].balance,250);
  assert.deepEqual(s.moneyLedger.map(row=>row.grossAmount),[500,500]);
});
