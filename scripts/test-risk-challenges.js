'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),R=require('../victory-road-rewards'),C=require('../victory-road-risk-challenges');
for(const slice of C.types)test(slice+' authoritative claim rejects forgery and preserves retry, reload and source undo',()=>{
 let g=require('./pandaemonium-test-fixture').fixture('risk',3,slice);g.state.players.forEach(p=>p.balance=10000);
 const command=(command,choices,requestId=command)=>({command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId,...(choices?{choices}:{})});
 let r=R.execute(g,'a',command('choose-risk',[{mode:'reward'}]),'now');assert.equal(r.ok,true,r.reason);g=r.game;
 const before=structuredClone(g),bad=command('claim',[{playerId:'a'}],'forged');assert.equal(R.execute(g,'a',bad,'now').ok,false);assert.deepEqual(g,before);
 const c=command('claim',slice==='bounty-hunter'?[{playerId:'b'}]:[]);
 assert.equal(R.execute(g,'unknown',c,'now').ok,false);r=R.execute(g,'a',c,'now');assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));assert.equal(R.execute(g,'a',c,'now').duplicate,true);
 const patch=g.victoryRoad.grants[0].trainingPatch;assert.match(C.reason({...g.state,gym:g.state.gym+1},patch),/later/);
 const forged=structuredClone(g.state);forged.lingeringStatuses=[];assert.ok(C.snapshotConflict(g,forged));
 r=R.execute(g,'host',command('undo-reward'), 'now');assert.equal(r.ok,true,r.reason);assert.equal(r.game.state.players[0].balance,10000);assert.deepEqual(r.game.state.lingeringStatuses,before.state.lingeringStatuses);
});
