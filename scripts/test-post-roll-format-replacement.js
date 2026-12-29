'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const source=require('../post-roll-format-replacement'),windows=require('../post-roll-window');
const commands=require('../format-replacement-commands'),{fixture,command}=require('./format-replacement-test-fixture');
const now='2026-11-30T16:00:00Z';
function prepared(){const g=fixture(),r=commands.execute(g,'a',command(g),now);assert.equal(r.ok,true,r.reason);return {game:r.game,id:r.replacementId};}
function rolled(){const {game,id}=prepared();return {game:source.draw(game,id,{random:()=>0,now}),id};}
const ref=id=>({kind:'format-replacement',replacementId:id});
test('replacement draw preserves source, placement weights and unfinished structural outcomes',()=>{
 const {game,id}=prepared(),before=structuredClone(game),r=source.draw(game,id,{random:()=>0,now}),record=source.read(r,ref(id)).record;
 assert.deepEqual(game,before);assert.deepEqual(r.victoryRoad,game.victoryRoad);assert.equal(record.draws.length,1);assert.equal(record.draws[0].result,'stabmons');
 for(const id of ['late-registration','open-roster','free-agent'])assert.ok(record.slicePool.some(c=>c.id===id),'unfinished result is retained');
 assert.ok(!record.slicePool.some(c=>['monotype','type-clause'].includes(c.id)),'impossible constraints alone are excluded');
 assert.ok(record.slicePool.every(c=>record.weightedCandidates.some(w=>w.id===c.id&&w.weight===c.weight)));
 assert.throws(()=>source.draw(r,id,{random:()=>1,now}),/already/);
 assert.equal(source.read(JSON.parse(JSON.stringify(r)),ref(id)).revision,1);
});
test('post-roll window keeps source identity, repeated Rerolls, negation and acceptance boundaries',()=>{
 let {game,id}=rolled();let opened=windows.open(game,ref(id));game=opened.game;const w=opened.window;
 assert.throws(()=>windows.begin(game,w.id,'b','bad'),/cannot reroll/);
 game=windows.begin(game,w.id,'a','r1').game;assert.throws(()=>windows.accept(game,w.id,'a'),/response chain/);
 game=windows.finish(game,w.id,'r1','resolved',{result:'open-roster',now}).game;
 assert.equal(source.read(game,ref(id)).revision,2);assert.equal(windows.finish(game,w.id,'r1','resolved').duplicate,true);
 game=windows.begin(game,w.id,'a','r2').game;game=windows.finish(game,w.id,'r2','negated').game;assert.equal(source.read(game,ref(id)).revision,2);
 game=windows.accept(game,w.id,'a').game;assert.throws(()=>windows.begin(game,w.id,'a','r3'),/Finish/);
});
test('source rejects changed placement, altered weights, wrong Gym and closed required choice',()=>{
 const {game,id}=rolled();for(const alter of [g=>g.victoryRoad.rolls[0].placement=1,g=>g.formatReplacementLedger.records[0].weightedCandidates[0].weight++,g=>g.state.gym=3,g=>g.state.interactionEvents.find(e=>e.id===id).status='resolved']){const g=structuredClone(game);alter(g);assert.throws(()=>source.read(g,ref(id)));}
 assert.throws(()=>source.replace(game,ref(id),source.read(game,ref(id)),{result:'monotype',now}),/no longer eligible/);
});
test('real Reroll declaration, server resolution, private capture and undo preserve replacement history',()=>{
 let {game,id}=rolled();const token={id:'reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};game.state.players[0].inventory.push(token);
 game=require('../referee-route-reroll').declare(game,{playerId:'a',formatReplacementId:id},token,now);
 assert.equal(game.state.players[0].inventory.length,0);assert.equal(game.state.interactionEvents[0].payload.responsesAllowed,true);
 game=require('./referee-response-fixture').passAll(game);const before=JSON.parse(JSON.stringify(game)),e=game.state.interactionEvents[0];
 const result=require('../referee-resolution-command').apply(game,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',requestId:'resolve',expectedVersion:game.version},now);assert.equal(result.ok,true,result.error);
 const after=result.game;assert.equal(source.read(after,ref(id)).revision,2);
 const decision=after.undoFoundation.decisions.at(-1);assert.ok(decision.postRollPrivate.formatReplacement);
 const undo=require('../referee-resolution-undo');assert.equal(undo.reason(after,decision),'');undo.reverse(after,decision);
 assert.deepEqual(source.read(after,ref(id)).record,source.read(before,ref(id)).record);
});

test('whole-use correction restores the replacement, exact Token and unchanged Payday balances',()=>{
 let {game,id}=rolled();game.state.players.forEach(p=>p.balance=p.id==='a'?5000:0);
 const token={id:'rr-paid',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};game.state.players[0].inventory.push(token);
 require('../token-control-effects').resolvePayday(game.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 const original=structuredClone(source.read(game,ref(id)).record);
 game=require('../referee-route-reroll').declare(game,{playerId:'a',formatReplacementId:id},token,now);assert.deepEqual(game.state.players.map(p=>p.balance),[5000,0,0]);
 game=require('./referee-response-fixture').passAll(game);game=require('../referee-auto-resolution').advance(game,game.state.interactionEvents[0].id).game;
 assert.equal(source.read(game,ref(id)).revision,2);
 const decision=game.undoFoundation.decisions.at(-1),c={command:'undo-referee-use',decisionId:decision.id,requestId:'whole-undo',expectedVersion:game.version};
 const result=require('../undo-commands').execute(game,'host',c,now);assert.equal(result.ok,true,result.error);
 assert.deepEqual(source.read(result.game,ref(id)).record,original);assert.deepEqual(result.game.state.players.map(p=>p.balance),[5000,0,0]);
 assert.equal(result.game.state.players[0].inventory.filter(t=>t.id===token.id).length,1);
 assert.equal(require('../undo-commands').execute(result.game,'host',c,now).duplicate,true);
});
test('Immunity negates the replacement Reroll while keeping its saved result and charge',()=>{
 let {game,id}=rolled();const token={id:'rr-immune',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};game.state.players[0].inventory.push(token);
 game.state.players[1].inventory.push({id:'imm',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
 game=require('../referee-route-reroll').declare(game,{playerId:'a',formatReplacementId:id},token,now);
 const P=require('../referee-priority'),eventId=game.state.interactionEvents[0].id;let e=game.state.interactionEvents[0],step=P.currentInteractionPromptStep(e),priority=P.ensureInteractionPromptPriority(e,step,game.state);
 if(priority.currentPriorityPlayerId==='a'){const passed=require('../referee-pass-command').apply(game,{activityId:eventId,promptId:step.id,playerId:'a',requestId:'a-pass',expectedVersion:game.version});assert.equal(passed.ok,true,passed.error);game=passed.game;}
 const response=require('../referee-response-command').apply(game,{activityId:eventId,promptId:step.id,playerId:'b',inventoryRecordId:'imm',requestId:'immune',expectedVersion:game.version});assert.equal(response.ok,true,response.error);
 game=require('./referee-response-fixture').passAll(response.game);step=P.currentInteractionPromptStep(game.state.interactionEvents[0]);
 const resolution=require('../referee-response-resolution').apply(game,{activityId:eventId,promptId:step.id,playerId:'b',requestId:'resolve-imm',expectedVersion:game.version},now);assert.equal(resolution.ok,true,resolution.error);
 game=require('../referee-auto-resolution').advance(resolution.game,eventId).game;
 assert.equal(source.read(game,ref(id)).revision,1);assert.equal(game.postRollWindows.find(w=>w.source.kind==='format-replacement').status,'decision');assert.equal(game.state.players[0].inventory.length,0);
});

test('replacement declaration rejects foreign Tokens, changed source and unrelated pending events before payment',()=>{
 const {game,id}=rolled(),token={id:'foreign',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};game.state.players[1].inventory.push(token);
 const before=structuredClone(game),declare=require('../referee-route-reroll').declare;
 assert.throws(()=>declare(game,{playerId:'a',formatReplacementId:id},token,now),/you own/);assert.deepEqual(game,before);
 game.state.players[0].inventory.push({...token,id:'owned'});const owned=game.state.players[0].inventory[0];
 assert.throws(()=>declare(game,{playerId:'a',formatReplacementId:id,sessionId:'other'},owned,now),/one exact/);
 game.state.interactionEvents.push({id:'unrelated',status:'open'});const pending=structuredClone(game);
 assert.throws(()=>declare(game,{playerId:'a',formatReplacementId:id},owned,now),/pending interaction/);assert.deepEqual(game,pending);
});

test('House Odds format-replacement rolled().game undo and replay',()=>require('./house-odds-fixture')(rolled().game));
