'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const payment=require('../gym-payment-commands'),rules=require('../server-team-rules');
const reload=g=>JSON.parse(JSON.stringify(g));
const now='2026-12-20T12:00:00Z';
test('Stick-Up quotes exact rival inventory by type and respects passive protection',()=>{
  const s=require('./referee-response-fixture').undeclaredFixture().state;
  const [a,b]=s.players;
  const quote=()=>require('../temporary-action-options').stickUpOptions(s,a.id,new Set([b.id]));
  b.inventory=[
    {id:'master',name:'Master Ball',type:'ITEM'},
    {id:'alias',name:'Rare Ball',catalogId:'master-ball',type:'ITEM'},
    {id:'token',name:'Master Ball',type:'TOKEN'},
    {id:'tm1',name:'Master Ball',type:'TM'},
    {id:'tm2',name:'Ultra Ball',type:'TM'},
    {id:'item1',name:'Leftovers',type:'ITEM'},
    {id:'item2',name:'Leftovers',type:'ITEM'},
    {id:'held',name:'Berry',type:'ITEM',reserved:true},
    {id:'used',name:'Berry',type:'ITEM',consumed:true}
  ];
  assert.deepEqual(quote().map(r=>[r.inventoryId,r.cost]),[['tm1',2000],['tm2',2000],['item1',3000],['item2',3000]]);
  assert.notEqual(quote()[2].name,quote()[3].name);
  assert.deepEqual(require('../temporary-action-options').stickUpOptions(s,a.id,new Set()),[]);
  a.inventory.push({...b.inventory[3]});
  assert.ok(!quote().some(r=>r.inventoryId==='tm1'));
  b.perks=['Sticky Hold'];
  assert.deepEqual(quote(),[]);
  b.perks=[];
  s.lingeringStatuses=[{id:'guard',type:'safeguard',status:'active',targetPlayerId:b.id,series:s.series,gym:s.gym}];
  assert.deepEqual(quote(),[]);
});
function fixture(){
  const g=require('./ruin-research-fixture').researchGame(),s=g.state;
  for(const p of s.players.slice(0,2))p.trainerClass=s.classStateByPlayerId[p.id].className='Rocket Grunt';
  return g;
}
function pay(g,command='pay',extra={}){
  return payment.execute(g,'host',{command,requestId:command+g.version,expectedVersion:g.version,gymKey:'Kanto:G3',...extra},now);
}
test('Gym win grants only the winner one leased Steal and protects spent rewards from payout undo',()=>{
  const g=fixture(),p=g.state.players[0];
  p.inventory.push({id:'ordinary',type:'TOKEN',name:'Steal',tokenDefinitionId:'steal-token'});
  const r=pay(g);assert.ok(r.ok,r.reason);
  const saved=reload(r.game),s=saved.state,player=s.players[0],id=saved.gymPayments.payments[0].id;
  const supply=player.inventory.filter(i=>i.classLease);
  assert.equal(supply.length,1);
  assert.equal(s.players[1].inventory.some(i=>i.classLease),false);
  const token=supply[0];
  assert.equal(token.tokenDefinitionId,'steal-token');
  assert.equal(token.classLease.instanceId,p.trainerClassInstanceId);
  assert.ok(require('../token-inventory-runtime').itemAvailability(token,{state:s,playerId:p.id}).ok);
  assert.ok(pay(saved,'pay',{requestId:'pay'+g.version,expectedVersion:g.version}).duplicate);
  const spent=reload(saved);
  spent.state.players[0].inventory=player.inventory.filter(i=>i.id!==token.id);
  assert.equal(pay(spent,'undo',{paymentId:id}).ok,false);
  const reversed=pay(saved,'undo',{paymentId:id});
  assert.ok(reversed.ok,reversed.reason);
  assert.deepEqual(reversed.game.state.players[0].inventory,p.inventory);
  const replay=pay(reversed.game,'pay',{requestId:'fresh'});assert.ok(replay.ok,replay.reason);
  assert.equal(replay.game.state.players[0].inventory.filter(i=>i.classLease).length,1);
  require('../class-change').replace(s,p.id,'Guitarist',{sourceEventId:'loss',now});
  assert.ok(!player.inventory.some(i=>i.id===token.id));
  assert.ok(player.inventory.some(i=>i.id==='ordinary'));
});
test('Classless Gym suppresses Supply without removing the regular winner ticket',()=>{
  const g=fixture();
  g.state.modifierInstances=[{id:'off',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
  const r=pay(g);assert.ok(r.ok,r.reason);
  const inventory=r.game.state.players[0].inventory;
  assert.ok(inventory.some(i=>i.catalogId==='legacy-ticket'));
  assert.ok(!inventory.some(i=>i.classLease));
});
test('Grunt Muscle follows final locked battle forms, individual Elite steps, cap changes and expiry',()=>{
  const s=fixture().state,phase=s.phaseState['Kanto:G3'],team=s.battleTeams['Kanto:G3'].ninja;
  phase.currentPhase=s.currentPhase='battle';
  phase.battlePhase={substep:'teamPreview'};
  s.pokemonTierOverrides={omastar:{balanceTier:'LC'},squirtle:{balanceTier:'LC Elite'},onix:{balanceTier:'Safari'},oddish:{balanceTier:'Master'}};
  const before=structuredClone(team);
  const amounts=()=>{
    const ctx=rules.createValidationContext(s);
    return before.lockedSlots.slice(0,4).map((slot,i)=>{
      const p=s.pokemonRecords.find(p=>p.id===slot.pokemonRecordId);
      return ctx.teambuilderRuleContextForPokemon(p,i).levelBonuses.find(b=>b.label==='Grunt Muscle')?.amount||0;
    });
  };
  assert.deepEqual(amounts(),[0,0,0]);
  phase.battlePhase.substep='rivalBattles';
  assert.deepEqual(amounts(),[6,3,0]);
  assert.deepEqual(team,before);
  team.lockedSlots[0].selectedBattleSpecies='Squirtle';
  team.lockedSlots.splice(1,1);
  assert.deepEqual(amounts(),[3,0,0]);
  s.modifierInstances=[{gymKey:'Kanto:G3',modifierId:'power-creep',status:'active'}];
  assert.deepEqual(amounts(),[6,0,3]);
  phase.battlePhase.substep='battleDataReporting';
  assert.deepEqual(amounts(),[6,0,3]);
  s.modifierInstances.push({id:'off',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'});
  assert.deepEqual(amounts(),[0,0,0]);
  s.modifierInstances.pop();
  phase.currentPhase=s.currentPhase='battle-results';
  assert.deepEqual(amounts(),[0,0,0]);
});

test('Counterspell on Rocket Grunt Supply follows the phase clock independently of the payout window',()=>{
  const runtime=require('../token-inventory-runtime'),lifecycle=require('../referee-lifecycle');
  const game=reload(pay(fixture()).game),s=game.state,p=s.players[0];
  const token=p.inventory.find(i=>i.classLease);
  const restored=runtime.cooldownRestoration(token,{ownerPlayerId:p.id,series:s.series,gym:3,
    phase:'battle-results',sourceResponseId:'counter',createdAt:now});
  p.inventory[p.inventory.indexOf(token)]=restored;
  const available=()=>runtime.itemAvailability(p.inventory.find(i=>i.id===token.id),{state:s,playerId:p.id});
  assert.equal(available().status,'cooldown');
  s.gym=4;
  const phase=s.phaseState['Kanto:G4']={currentPhase:'action'};
  lifecycle.settle(s,'early');
  assert.equal(available().ok,false);
  assert.equal(p.inventory.find(i=>i.id===token.id).tokenRuntimeState.status,'active');
  phase.currentPhase='battle-results';
  phase.flowState='gymPayout';
  lifecycle.settle(s,'due');
  assert.equal(p.inventory.find(i=>i.id===token.id).tokenRuntimeState.status,'expired');
  assert.equal(available().ok,false);
  s.gymResults.push({series:s.series,gym:4});
  assert.ok(available().ok);
  phase.currentPhase='shop';
  assert.equal(available().ok,false);
});
