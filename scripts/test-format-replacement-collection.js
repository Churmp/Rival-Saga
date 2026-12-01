'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),collection=require('../format-replacement-collection');
const {fixture,command}=require('./format-replacement-test-fixture'),now='2026-11-30T18:00:00Z';
const {accepted,cmd}=require('./format-collection-test-fixture');

for(const slice of ['stabmons','alphabet-cup','almost-any-ability','inheritance','late-registration','open-roster','free-agent'])test(slice+' collects this Gym, persists once, and host correction preserves the accepted result',()=>{
 const g=accepted(slice),before=structuredClone(g),c=cmd(g);assert.equal(collection.execute(g,'b',c,now).status,403);
 const result=collection.execute(g,'a',c,now);assert.equal(result.ok,true,result.reason);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(result.game)),record=saved.formatReplacementLedger.records[0],effect=saved.state.lingeringStatuses.find(s=>s.sourceEffectId===record.id);
 assert.equal(record.status,'completed');assert.equal(effect.payload.coveredGym,2);assert.equal(effect.durationGyms,1);assert.equal(effect.payload.startsAfterGyms,0);assert.equal(effect.format,slice);
 assert.equal(require('../interaction-situation-lifecycle').isBlocking(saved.state.interactionEvents.find(e=>e.id===record.id)),false);
 assert.equal(collection.execute(saved,'a',c,now).duplicate,true);assert.equal(collection.execute(saved,'a',cmd(saved,'collect-format','again'),now).ok,false);
 assert.equal(collection.execute(saved,'a',cmd(saved,'undo-format-collection','undo'),now).status,403);
 const undo=collection.execute(saved,'host',cmd(saved,'undo-format-collection','undo'),now);assert.equal(undo.ok,true,undo.reason);assert.deepEqual(undo.game.state.lingeringStatuses,g.state.lingeringStatuses);assert.equal(undo.game.formatReplacementLedger.records[0].acceptedSliceId,slice);assert.equal(undo.game.formatReplacementLedger.records[0].status,'accepted');
});
test('same-Gym move access ends next Gym and cannot leak into another Trainer or Party slot',()=>{
 const result=collection.execute(accepted('stabmons'),'a',cmd(accepted('stabmons')),now);assert.equal(result.ok,true,result.reason);
 const s=result.game.state,p={id:'pikachu',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'};
 const has=(state,index,owner='a')=>require('../server-team-rules').createAccess(state).legalMoveOptionsForPokemon(p,state.players.find(p=>p.id===owner),{pokemonRecord:p,partySlotIndex:index}).some(m=>m.name==='Thunder Cage');
 assert.equal(has(s,0),true);assert.equal(has(s,1),true);assert.equal(has(s,2),false);assert.equal(has(s,0,'b'),false);assert.equal(has({...s,gym:3},0),false);assert.equal(has({...s,series:'Johto',gym:2},0),false);
});
test('collection rejects locked teams and changed status dependencies; forged outcomes stay uncollected',()=>{
 const g=accepted('stabmons');g.state.battleTeams={'Kanto:G2':{a:{locked:true}}};assert.equal(collection.execute(g,'a',cmd(g),now).ok,false);delete g.state.battleTeams;
 const r=collection.execute(g,'a',cmd(g),now);r.game.state.lingeringStatuses.at(-1).format='alphabet-cup';assert.equal(collection.execute(r.game,'host',cmd(r.game,'undo-format-collection','undo'),now).ok,false);
 const future=accepted('open-roster');future.formatReplacementLedger.records[0].acceptedSliceId='forged-format';const before=structuredClone(future);assert.equal(collection.execute(future,'a',cmd(future),now).ok,false);assert.deepEqual(future,before);
});

