'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),events=require('../event-pressure-engine');
test('Game Master fires only its chosen eligible Event and uses normal resets, reload and undo',()=>{
 const options={gameId:'g',series:'Kanto',gym:5,gymKey:'Kanto:G5',now:'now',random:()=>.5};
 const before=events.begin(null,options),entry=events.catalog.entries.find(e=>e.earliestGym<=5&&e.latestGym>=5);
 const result=events.evaluate(before,{...options,selectedEventId:entry.id});
 assert.deepEqual(result.procedures.map(p=>p.eventId),[entry.id]);
 assert.equal(result.pressures[entry.id],(entry.reset[0]+entry.reset[1])/2);
 for(const e of events.catalog.entries)if(e.id!==entry.id)assert.equal(result.pressures[e.id],before.pressures[e.id]);
 for(const family of Object.keys(events.catalog.families))if(family!==entry.family)assert.equal(result.families[family],before.families[family]);
 assert.equal(result.evaluations[0].checks.length,1);assert.equal(result.evaluations[0].draws.some(d=>d.label.startsWith('trigger:')),false);
 const loaded=JSON.parse(JSON.stringify(result));assert.equal(events.evaluate(loaded,{...options,selectedEventId:entry.id,random:()=>{throw Error('No redraw');}}),loaded);
 const undone=events.undo(loaded,options);assert.deepEqual(undone.pressures,before.pressures);
 const replay=events.evaluate(undone,{...options,selectedEventId:entry.id,random:()=>{throw Error('No redraw');}});assert.deepEqual(replay.pressures,result.pressures);
 assert.throws(()=>events.evaluate(before,{...options,selectedEventId:entry.id,eligibility:{[entry.id]:{status:'ineligible',reason:'test'}}}),/eligible/);
});
