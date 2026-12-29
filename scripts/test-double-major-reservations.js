'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const classes=require('../rebrand-acquisition');
test('Secondary Classes remain occupied across reload and are released when the assignment ends',()=>{
 const state={players:[{id:'a',trainerClass:'Sage'},{id:'b',trainerClass:'Veteran'}],
  identityCrisis:{originals:{a:{trainerClass:'Gambler'}}},
  doubleMajor:{byPlayerId:{a:{className:'Bug Catcher'},b:{className:'Rich Kid'}}}};
 for(const s of [state,JSON.parse(JSON.stringify(state))]){
  const pool=classes.unoccupiedClasses(s);
  for(const name of ['Sage','Veteran','Gambler','Bug Catcher','Rich Kid'])assert.ok(!pool.includes(name),name);
  assert.ok(pool.includes('Hiker'));
  assert.ok(!classes.eligible(s,'a').includes('Rich Kid'));
 }
 state.doubleMajor=null;
 assert.ok(classes.unoccupiedClasses(state).includes('Rich Kid'));
 assert.ok(!classes.unoccupiedClasses(state).includes('Gambler'));
});
