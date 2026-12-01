'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../modifier-facility-commands'),facilities=require('../modifier-facilities'),offers=require('../frontier-training-data');
function game(gym=2){return {version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym,currentPhase:'start',phaseState:{[`Kanto:G${gym}`]:{currentPhase:'start'}},testingTools:{freeMode:true},players:[{id:'p',name:'P'}],modifierInstances:[],log:[]}};}
const body=(g,command,id,requestId=`${command}-${id}`)=>({command,modifierId:id,gymKey:`Kanto:G${g.state.gym}`,requestId,expectedVersion:g.version});
function run(g,command,id){const result=commands.execute(g,'host',body(g,command,id),{now:'now'});assert.equal(result.ok,true,result.reason);result.game.version++;return result.game;}
test('M5.1/M5.2 controlled setup enforces eligibility, retry identity and bounded undo',()=>{
 let g=game();for(const id of commands.supported)g=run(g,'apply',id);assert.equal(g.state.modifierInstances.length,6);assert.ok(g.state.modifierInstances.every(row=>row.contributesToLoad&&row.status==='active'));
 g=run(g,'undo','frontier-vip');assert.equal(facilities.active(g.state,'frontier-vip'),undefined);
 const early=game(1),rejected=commands.execute(early,'host',body(early,'apply','center-subsidy'),{now:'now'});assert.equal(rejected.ok,false);assert.match(rejected.reason,/not eligible/);
 const original=game(),first=commands.execute(original,'host',body(original,'apply','frontier-vip','same'),{now:'now'}),duplicate=commands.execute(first.game,'host',body(original,'apply','frontier-vip','same'),{now:'later'});
 assert.equal(duplicate.ok,true);assert.equal(duplicate.duplicate,true);
});
test('Frontier guarantees compose without duplicates and Store VIP retains its exact rate and cap',()=>{
 const selected=['group-training','badge-training','certification','tera-crown'];let roll=0;
 const guaranteed=facilities.ensureFrontierOffers(selected,offers,{move:true,ability:true},pool=>pool[roll++%pool.length]);
 assert.equal(guaranteed.length,4);assert.equal(new Set(guaranteed).size,4);assert.ok(guaranteed.some(id=>facilities.moveFocused(offers.find(row=>row.id===id))));assert.ok(guaranteed.some(id=>facilities.abilityFocused(offers.find(row=>row.id===id))));
 const pricing=require('../action-phase-balance');assert.deepEqual(pricing.normalDepartmentPrice(10000,0,{discountRate:.4,savingsCap:8000}),{listedPrice:10000,discount:4000,finalPrice:6000,remainingAllowance:4000});
 assert.equal(pricing.normalDepartmentPrice(20000,7000,{discountRate:.4,savingsCap:8000}).discount,1000);
});
