'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),rules=require('../bulletin-lifecycle.js');
test('Gym rollover expires unfinished quests once and preserves settled history and free next visit',()=>{
 const state={series:'Johto',gym:1,bulletinBoardSessions:[{id:'partial',playerId:'a',series:'Kanto',gym:9,status:'active',quests:[{id:'open',status:'active'},{id:'paid',status:'completed',paid:true,completed:true},{id:'failed',status:'failed'}]},{id:'won',playerId:'a',series:'Kanto',gym:9,status:'completed',completedAll:true,freeNextGymVisit:true,quests:[{status:'completed',paid:true}]}]};
 assert.equal(rules.expirePastQuests(state,'now'),true);assert.equal(state.bulletinBoardSessions[0].status,'expired');assert.equal(state.bulletinBoardSessions[0].quests[0].status,'expired');assert.equal(state.bulletinBoardSessions[0].quests[1].status,'completed');assert.equal(state.bulletinBoardSessions[0].quests[2].status,'failed');assert.equal(rules.expirePastQuests(state,'later'),false);assert.equal(rules.freeVisitSource(state,'a').id,'won');state.gym=2;assert.equal(rules.freeVisitSource(state,'a'),null);
});
test('Current, future and unrecognized Series are not expired or mistaken for the next Gym',()=>{
 const state={series:'Kanto',gym:3,bulletinBoardSessions:[{playerId:'a',series:'Kanto',gym:3,status:'active',quests:[{status:'active'}]},{playerId:'a',series:'Unknown',gym:2,status:'completed',completedAll:true,freeNextGymVisit:true}]};assert.equal(rules.expirePastQuests(state,'now'),false);assert.equal(rules.freeVisitSource(state,'a'),null);assert.equal(rules.distance(state,{series:'Kanto',gym:4}),-1);
});
