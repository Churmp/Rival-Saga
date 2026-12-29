'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {project}=require('../modifier-public-inventory');
const fixture=()=>({series:'Kanto',gym:2,currentPhase:'action',modifierInstances:[{id:'source',modifierId:'public-inventory',status:'active',gymKey:'Kanto:G2'}],
  players:[{id:'a',inventory:[{id:'private-id',type:'Token',name:'Immunity',secret:'never expose'},
    {id:'two',type:'Token',name:'Immunity',quantity:2,reserved:true},{id:'item',type:'Item',name:'Flame Orb'},
    {id:'used',type:'Token',name:'Steal',consumed:true}]},{id:'b',inventory:[]}]});
test('Public Inventory discloses only current consumable names and quantities, not resources or internal metadata',()=>{
 const s=fixture(),before=structuredClone(s);
 assert.deepEqual(project(s),[{playerId:'a',tokens:[{name:'Immunity',quantity:3}]},{playerId:'b',tokens:[]}]);
 assert.deepEqual(s,before);
 assert.doesNotMatch(JSON.stringify(project(s)),/private-id|secret|reserved|Flame Orb/);
});
test('Acquisition, expenditure, correction and reload are reflected without a second inventory snapshot',()=>{
 const s=fixture();s.players[0].inventory.push({id:'new',type:'Token',name:'Steal'});
 assert.ok(project(s)[0].tokens.some(t=>t.name==='Steal'));
 const removed=s.players[0].inventory.pop();assert.ok(!project(s)[0].tokens.some(t=>t.name==='Steal'));
 s.players[0].inventory.push(removed);
 assert.deepEqual(project(JSON.parse(JSON.stringify(s))),project(s));
});
test('Expiry and suppression remove access; cooldown ownership remains visible',()=>{
 const s=fixture();s.players[0].inventory=[{type:'Token',name:'Immunity',tokenRuntimeState:{kind:'cooldown',status:'active',createdSeries:'Kanto',createdGym:2,anchorPhase:'action',cooldownGyms:1}}];
 assert.equal(project(s)[0].tokens[0].quantity,1);
 s.modifierInstances[0].status='expired';assert.equal(project(s),null);
 s.modifierInstances[0].status='active';s.modifierInstances[0].suppressed=true;assert.equal(project(s),null);
 s.modifierInstances[0].suppressed=false;s.gym=3;assert.equal(project(s),null);
});
