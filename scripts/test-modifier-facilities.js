'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../modifier-facility-commands'),facilities=require('../modifier-facilities'),offers=require('../frontier-training-data');
function game(gym=2){return {version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym,currentPhase:'start',phaseState:{[`Kanto:G${gym}`]:{currentPhase:'start'}},testingTools:{freeMode:true},players:[{id:'p',name:'P'}],modifierInstances:[],log:[]}};}
const body=(g,command,id,requestId=`${command}-${id}`)=>({command,modifierId:id,gymKey:`Kanto:G${g.state.gym}`,requestId,expectedVersion:g.version});
function run(g,command,id){const result=commands.execute(g,'host',body(g,command,id),{now:'now'});assert.equal(result.ok,true,result.reason);result.game.version++;return result.game;}
test('M5.1–M5.5 controlled setup enforces eligibility, retry identity and bounded undo',()=>{
 let g=game(3);for(const id of commands.supported)if(require('../modifier-catalog.json').entries.find(row=>row.id===id).implementationBatch.startsWith('M5.'))g=run(g,'apply',id);assert.equal(g.state.modifierInstances.length,15);assert.ok(g.state.modifierInstances.every(row=>row.contributesToLoad&&row.status==='active'));
 g=run(g,'undo','frontier-vip');assert.equal(facilities.active(g.state,'frontier-vip'),undefined);
 const early=game(1),rejected=commands.execute(early,'host',body(early,'apply','center-subsidy'),{now:'now'});assert.equal(rejected.ok,false);assert.match(rejected.reason,/not eligible/);
 for(const [gym,id] of [[1,'research-breakthrough'],[2,'dark-moon']]){
  const tooEarly=game(gym);assert.match(commands.execute(tooEarly,'host',body(tooEarly,'apply',id),{now:'now'}).reason,/not eligible/);
 }
 assert.equal(facilities.active(run(game(1),'apply','intensive-training').state,'intensive-training').status,'active');
 const original=game(),first=commands.execute(original,'host',body(original,'apply','frontier-vip','same'),{now:'now'}),duplicate=commands.execute(first.game,'host',body(original,'apply','frontier-vip','same'),{now:'later'});
 assert.equal(duplicate.ok,true);assert.equal(duplicate.duplicate,true);
});
test('M6.2 saved visit targets exclude each other and closed locations',()=>{
 const action=require('../modifier-action-rules');
 let g=game(3);
 for(const [id,locationId] of [['maintenance-day','battle-tent'],['transit-strike','department-store'],['express-service','gamecorner']]){
  const result=commands.execute(g,'host',body(g,'apply',id),{draw:()=>0,now:'now'});
  assert.equal(result.ok,true,result.reason);
  g=JSON.parse(JSON.stringify(result.game));g.version++;
  const params=g.state.modifierInstances.at(-1).parameters;
  assert.equal(params.locationId||params.closedLocationIds[0],locationId);
 }
 assert.equal(action.visitCost(g.state,'p','department-store').actionCost,2);
 assert.equal(action.visitCost(g.state,'p','gamecorner').actionCost,0);
 assert.equal(action.visitCost(g.state,'p','department-store',0).actionCost,0);
 const timing=require('../provisional-declaration-runtime');
 g.state.players.push({id:'rival'});
 const gym=timing.actionGymState(g.state,{create:true});gym.turnOrderPlayerIds=['p','rival'];
 gym.playerVisits.p=[{id:'strike',locationId:'department-store',...action.visitCost(g.state,'p','department-store')}];
 assert.equal(timing.actionUsed(gym,'p',g.state),2);
 assert.equal(timing.actionDecisionContext(g.state).currentPlayerId,'rival');
});
test('M6.1 closures save distinct eligible targets, reject conflicts, and replay after Demo undo',()=>{
 const action=require('../modifier-action-rules'),resource=require('../modifier-resource-grant-commands');
 for(const [gym,id] of [[1,'maintenance-day'],[2,'power-outage']]){
  const early=game(gym);assert.match(commands.execute(early,'host',body(early,'apply',id),{now:'now'}).reason,/not eligible/);
 }
 let g=run(game(3),'apply','frontier-vip');
 const request=body(g,'apply','power-outage','initial-outage');
 const first=commands.execute(g,'host',request,{now:'now',draw:()=>0});
 assert.equal(first.ok,true,first.reason);
 g=JSON.parse(JSON.stringify(first.game));g.version++;
 assert.deepEqual(g.state.modifierInstances.at(-1).parameters.closedLocationIds,['department-store','gamecorner']);
 assert.equal(action.closureReason(g.state,'routes'),'');
 assert.equal(action.closureReason(g.state,'battle-tent'),'');
 assert.match(action.closureReason(g.state,'gamecorner'),/Power Outage/);
 assert.match(commands.execute(g,'host',body(g,'apply','maintenance-day')).reason,/cannot coexist/);
 assert.match(commands.execute(g,'host',body(g,'apply','casino-night')).reason,/closed/);
 assert.equal(commands.execute(g,'host',request,{draw:()=>assert.fail('retry re-drew')}).duplicate,true);
 const forged=structuredClone(g.state);forged.modifierInstances.at(-1).parameters.closedLocationIds=['routes'];
 assert.ok(resource.snapshotConflict(g,forged));
 g=run(g,'undo','power-outage');
 assert.equal(action.closureReason(g.state,'gamecorner'),'');
 assert.equal(require('../modifier-selection').modifierLoad(g.state.modifierInstances,'Kanto:G3'),1);
 const again=commands.execute(g,'host',body(g,'apply','power-outage','reapply'),{draw:()=>assert.fail('eligible saved draw changed')});
 assert.deepEqual(again.game.state.modifierInstances.at(-1).parameters.closedLocationIds,['department-store','gamecorner']);
 const eligible=run(g,'apply','casino-night');
 const changed=commands.execute(eligible,'host',body(eligible,'apply','power-outage','reapply'),{draw:()=>0});
 assert.deepEqual(changed.game.state.modifierInstances.at(-1).parameters.closedLocationIds,['department-store','graveyard']);
 const fake=structuredClone(eligible.state);
 fake.modifierInstances.push({id:'fake-extended',modifierId:'extended-hours',gymKey:'Kanto:G3',status:'active'});
 assert.ok(resource.snapshotConflict(eligible,fake));
});
test('M6.1 Extended Hours gives every Trainer one current-Gym Action and keeps the ordinary turn order',()=>{
 const timing=require('../provisional-declaration-runtime');
 let g=game(1);g.state.players.push({id:'rival',name:'Rival'});g=run(g,'apply','extended-hours');
 const s=g.state;
 s.currentPhase='action';s.phaseState['Kanto:G1'].currentPhase='action';s.testingTools.freeMode=false;
 const gym=timing.actionGymState(s,{create:true});gym.turnOrderPlayerIds=['p','rival'];
 for(const player of s.players){
  gym.playerVisits[player.id]=Array.from({length:3},(_,i)=>({id:player.id+i,actionCost:1}));
  assert.equal(timing.actionAllowance(s,player.id),4);
  assert.equal(timing.actionAllowance(s,player.id,'Kanto',2),3);
 }
 assert.equal(timing.actionDecisionContext(s).currentPlayerId,'p');
 gym.playerVisits.p.push({id:'fourth',actionCost:1});
 assert.equal(timing.actionDecisionContext(s).currentPlayerId,'rival');
 gym.playerVisits.rival.push({id:'rival-fourth',actionCost:1});
 assert.equal(timing.actionDecisionContext(s).allComplete,true);
});
test('M5.3/M5.4 visit pricing floors at zero, tracks exact second visit and caps City Pass at three distinct facilities',()=>{
  const g=run(run(run(game(),'apply','city-pass'),'apply','loyalty-program'),'apply','casino-night');
  const s=g.state,timing=require('../provisional-declaration-runtime');
  const gym=timing.actionGymState(s,{create:true});
  gym.playerVisits.p=[{id:'first',locationId:'graveyard'},{id:'cancelled',locationId:'graveyard',cancelled:true},{id:'second',locationId:'graveyard'},{id:'third',locationId:'graveyard'}];
  s.moneyLedger=[];
  function pay(locationId, actionVisitId, price){
    const quote=facilities.visitPrice(s,{locationId,actionVisitId,playerId:'p'},price);
    if(quote.facilityDiscount)s.moneyLedger.unshift({playerId:'p',series:s.series,gym:s.gym,actionVisitId,...facilities.paymentEvidence(quote)});
    return quote;
  }
  assert.equal(pay('routes','route',1000).finalPrice,1000);
  assert.equal(pay('department-store','store',1000).finalPrice,1000);
  assert.equal(pay('graveyard','first',0).facilityDiscount,undefined);
  assert.deepEqual(pay('graveyard','second',800).facilityDiscount,{locationId:'graveyard',city:500,loyalty:300});
  assert.equal(pay('graveyard','second',500).finalPrice,0);
  assert.equal(pay('graveyard','second',500).finalPrice,300);
  assert.equal(pay('graveyard','third',500).finalPrice,500);
  assert.equal(pay('battle-tent','frontier',250).finalPrice,0);
  assert.equal(pay('gamecorner','corner',750).finalPrice,250);
  assert.equal(pay('ranger-base','ranger',750).finalPrice,750);
  assert.ok(facilities.snapshotConflict(g,{...s,moneyLedger:[]}));
  assert.equal(facilities.snapshotConflict(g,JSON.parse(JSON.stringify(s))),'');
});
test('discount undo permits only the exact recorded ledger entry to disappear',()=>{
 const first={id:'first',amount:-500,facilityDiscount:{city:500}},second={...first,id:'second'};
 const g={state:{moneyLedger:[first,second]}};
 assert.equal(facilities.snapshotConflict(g,{moneyLedger:[second]},first),'');
 assert.ok(facilities.snapshotConflict(g,{moneyLedger:[second]}));
 assert.ok(facilities.snapshotConflict(g,{moneyLedger:[]},first));
 assert.ok(facilities.snapshotConflict(g,{moneyLedger:[second]},{...first,amount:0}));
 assert.ok(facilities.snapshotConflict(g,{moneyLedger:[{...second,amount:0}]},first));
});
test('Frontier guarantees compose without duplicates and Store VIP retains its exact rate and cap',()=>{
 const selected=['group-training','badge-training','certification','tera-crown'];let roll=0;
 const guaranteed=facilities.ensureFrontierOffers(selected,offers,{move:true,ability:true},pool=>pool[roll++%pool.length]);
 assert.equal(guaranteed.length,4);assert.equal(new Set(guaranteed).size,4);assert.ok(guaranteed.some(id=>facilities.moveFocused(offers.find(row=>row.id===id))));assert.ok(guaranteed.some(id=>facilities.abilityFocused(offers.find(row=>row.id===id))));
 const pricing=require('../action-phase-balance');assert.deepEqual(pricing.normalDepartmentPrice(10000,0,{discountRate:.4,savingsCap:8000}),{listedPrice:10000,discount:4000,finalPrice:6000,remainingAllowance:4000});
 assert.equal(pricing.normalDepartmentPrice(20000,7000,{discountRate:.4,savingsCap:8000}).discount,1000);
});
