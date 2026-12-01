'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../format-replacement-spin-commands');
const {fixture,command}=require('./format-replacement-test-fixture'),now='2026-11-30T17:00:00Z';
function ready(){const g=fixture(),r=require('../format-replacement-commands').execute(g,'a',command(g),now);assert.equal(r.ok,true,r.reason);return r.game;}
function spin(g,name='draw-format-spin',requestId='draw'){return {command:name,replacementId:g.formatReplacementLedger.records[0].id,requestId,expectedVersion:g.version};}
test('authenticated draw persists exactly once; host confirms the saved result without generating it',()=>{
 const g=ready(),before=structuredClone(g),c=spin(g);
 assert.equal(api.execute(g,'host',c,now).status,403);assert.equal(api.execute(g,'b',c,now).status,403);assert.equal(api.execute(g,'',c,now).status,401);assert.deepEqual(g,before);
 const result=api.execute(g,'a',c,now);assert.equal(result.ok,true,result.reason);assert.equal(result.game.version,g.version+1);assert.deepEqual(g,before);
 let saved=JSON.parse(JSON.stringify(result.game));assert.equal(saved.formatReplacementLedger.records[0].draws.length,1);
 assert.equal(api.execute(saved,'a',c,now).duplicate,true);assert.equal(api.execute(saved,'a',spin(saved,'draw-format-spin','second-draw'),now).ok,false);
 const original=saved.formatReplacementLedger.records[0].draws[0].result,accept=spin(saved,'accept-format-spin','accept');
 const accepted=api.execute(saved,'host',accept,now);assert.equal(accepted.ok,true,accepted.reason);saved=JSON.parse(JSON.stringify(accepted.game));
 assert.equal(saved.formatReplacementLedger.records[0].acceptedSliceId,original);assert.equal(saved.formatReplacementLedger.records[0].status,'accepted');
 assert.equal(api.execute(saved,'host',accept,now).duplicate,true);assert.equal(api.execute(saved,'host',spin(saved,'accept-format-spin','accept-again'),now).ok,false);
 assert.deepEqual(saved.victoryRoad,g.victoryRoad);assert.equal(require('../interaction-situation-lifecycle').isBlocking(saved.state.interactionEvents.find(e=>e.sourceType==='format-replacement')),true,'confirmation does not grant or skip collection');
});
test('forged outcomes, stale requests and foreign confirmation are rejected without mutation',()=>{
 const g=ready();for(const c of [{...spin(g),result:'stabmons'},{...spin(g),expectedVersion:0}]){const before=structuredClone(g);assert.equal(api.execute(g,'a',c,now).ok,false);assert.deepEqual(g,before);}
 const drawn=api.execute(g,'a',spin(g),now).game;
 assert.equal(api.execute(drawn,'b',spin(drawn,'accept-format-spin','foreign'),now).status,403);
 assert.equal(api.execute(drawn,'a',spin(drawn,'accept-format-spin','draw'),now).ok,false,'request reuse cannot change meaning');
});
test('Reroll command spends once and blocks confirmation until its normal response chain resolves',()=>{
 let g=ready();g.state.players[0].inventory.push({id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 g=api.execute(g,'a',spin(g),now).game;const c={...spin(g,'reroll-format-spin','rr-command'),tokenId:'rr'};
 assert.equal(api.execute(g,'host',c,now).status,403);
 const reroll=api.execute(g,'a',c,now);assert.equal(reroll.ok,true,reroll.reason);g=JSON.parse(JSON.stringify(reroll.game));
 assert.equal(g.state.players[0].inventory.length,0);assert.equal(api.execute(g,'a',c,now).duplicate,true);
 const blocked=api.execute(g,'host',spin(g,'accept-format-spin','early'),now);assert.equal(blocked.ok,false);assert.match(blocked.reason,/response chain/);
 g=require('./referee-response-fixture').passAll(g);g=require('../referee-auto-resolution').advance(g,g.state.interactionEvents[0].id).game;
 assert.equal(g.formatReplacementLedger.records[0].draws.length,2);
 const accepted=api.execute(g,'a',spin(g,'accept-format-spin','after'),now);assert.equal(accepted.ok,true,accepted.reason);
 accepted.game.state.players[0].inventory.push({id:'rr2',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});const before=structuredClone(accepted.game);
 assert.equal(api.execute(accepted.game,'a',{...spin(accepted.game,'reroll-format-spin','late'),tokenId:'rr2'},now).ok,false);assert.deepEqual(accepted.game,before);
});
