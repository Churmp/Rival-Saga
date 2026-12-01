'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const change=require('../class-change'),resources=require('../class-acquisition-resources'),runtime=require('../token-inventory-runtime');
function fixture(){const game={state:{series:'Kanto',gym:3,currentPhase:'battle-results',phaseState:{'Kanto:G3':{currentPhase:'battle-results',flowState:'gymPayout'}},gymResults:[{series:'Kanto',gym:3,finalizedAt:'now'}],players:[{id:'a',trainerClass:'Sage',inventory:[],badgePoints:0},{id:'b',inventory:[]}],pokemonRecords:[],lingeringStatuses:[]}};const session={id:'rocket',sourceEventId:'source',targetPlayerId:'a'};change.finalize(game,'a','Rocket Grunt',session,{sourceEventId:'source',phase:'battle-results',now:'now'});return game;}
test('Rocket Supply grants two normal Steal identities with restricted timing and instance ownership',()=>{
 const g=fixture(),p=g.state.players[0];assert.equal(p.inventory.length,2);assert.ok(p.inventory.every(i=>i.tokenDefinitionId==='steal-token'));assert.notEqual(p.inventory[0].id,p.inventory[1].id);
 const token=p.inventory[0],context={state:g.state,playerId:'a'};assert.equal(runtime.itemAvailability(token,context).ok,true);
 for(const flowState of ['victoryRoad','postPayout','endGym']){const state=structuredClone(g.state);state.phaseState['Kanto:G3'].flowState=flowState;assert.equal(runtime.itemAvailability(token,{state,playerId:'a'}).ok,false);}
 assert.equal(runtime.itemAvailability(token,{state:g.state,playerId:'b'}).ok,false);
 const state=structuredClone(g.state);state.players[0].trainerClassInstanceId='new';assert.equal(runtime.itemAvailability(token,{state,playerId:'a'}).ok,false);
 assert.equal(runtime.itemAvailability({...token,classLease:undefined},{}).ok,true);
});
test('Class loss removes only exact leased grants wherever held; compact inverse restores without erasing unrelated inventory',()=>{
 const g=fixture(),s=g.state,p=s.players[0];s.players[1].inventory.push(p.inventory.pop());p.inventory.push({id:'ordinary',type:'TOKEN',name:'Steal'});
 const before=structuredClone(s);change.replace(s,'a','Ace Trainer',{sourceEventId:'replacement',phase:'shop',now:'later'});p.badgePoints=2;
 assert.equal(s.players[0].inventory.length,1);assert.equal(s.players[1].inventory.length,0);
 const patch=resources.capture(before,s,'a');assert.equal(patch.removedInventory.length,2);
 s.players[1].inventory.push({id:'later',name:'Potion'});
 const restored=resources.reverse(s,patch);assert.equal(restored.players[0].badgePoints,0);assert.deepEqual(restored.players[0].inventory,before.players[0].inventory);
 assert.ok(restored.players[1].inventory.some(i=>i.id==='later'));assert.ok(restored.players[1].inventory.some(i=>i.classLease));
 const conflict=structuredClone(s);conflict.players[1].inventory.push(patch.removedInventory[0].item);assert.ok(resources.reason(conflict,patch));
});
