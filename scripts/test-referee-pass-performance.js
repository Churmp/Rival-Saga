'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fingerprint}=require('../referee-state-fingerprint'),undo=require('../referee-resolution-undo'),pass=require('../referee-pass-command'),priority=require('../referee-priority');
const fixture=()=>require('./referee-response-fixture').undeclaredFixture();
function nextPass(game,id){const a=game.state.interactionEvents[0],step=priority.currentInteractionPromptStep(a),copy=structuredClone(a),current=priority.ensureInteractionPromptPriority(copy,step,game.state);return pass.apply(game,{requestId:id,activityId:a.id,promptId:step.id,playerId:current.currentPriorityPlayerId,expectedVersion:game.version});}
test('dependency fingerprint ignores key order but distinguishes stored values and rejects lossy inputs',()=>{
 assert.equal(fingerprint({b:2,a:{x:[1,null]}}),fingerprint({a:{x:[1,null]},b:2}));
 for(const [a,b] of [[{x:1},{x:'1'}],[[1,2],[2,1]],['\ud800','\ufffd'],['x'.repeat(2000),'x'.repeat(1999)+'y'],[{a:null},{}]])assert.notEqual(fingerprint(a),fingerprint(b));
 for(const value of [undefined,{x:undefined},[undefined],new Array(1),-0,Infinity,new Date(),Object.create(null)])assert.throws(()=>fingerprint(value));
});
test('Pass appends to immutable history without cloning it, but isolates active state and rollback data',()=>{
 const game=fixture();game.undoFoundation={decisions:[{id:'old',before:{text:'old history'}}],requests:[],receipts:[]};
 const original=structuredClone(game);const result=nextPass(game,'one');assert.equal(result.ok,true);assert.deepEqual(game,original);
 assert.notEqual(result.game.undoFoundation.decisions[0],game.undoFoundation.decisions[0]);
 assert.equal(result.game.undoFoundation.decisions[0].before,game.undoFoundation.decisions[0].before);
 result.game.undoFoundation.decisions[0].status='undone';assert.equal(game.undoFoundation.decisions[0].status,undefined);
 const decision=result.game.undoFoundation.decisions.at(-1);assert.equal(decision.dependencyFormat,'pass-state-sha256-v1');assert.equal(decision.expected,undefined);
 result.game.state.players[0].balance=123;assert.equal(game.state.players[0].balance,undefined);
 result.game.state.interactionEvents[0].title='changed';assert.equal(decision.passActivityBefore.title,original.state.interactionEvents[0].title);
 assert.deepEqual(game,original);
});
test('compact and legacy Pass undo enforce the same dependencies and recover in reverse order after reload',()=>{
 const game=fixture(),one=nextPass(game,'one').game;
 const compact=one.undoFoundation.decisions.at(-1),legacy=undo.capture(game,one,one.state.log[0]);
 for(const mutate of [g=>{},g=>g.state.players[0].balance=10,g=>g.state.pokemonRecords[0].trainerId='c',g=>g.state.extra=true,g=>g.state.interactionEvents[0].responses.push({id:'other'}),g=>g.state.activeTab='shop',g=>g.state.log.unshift({id:'extra'})]){
  const current=structuredClone(one);mutate(current);assert.equal(Boolean(undo.reason(current,compact)),Boolean(undo.reason(current,legacy)));
 }
 const two=nextPass(one,'two').game;assert.notEqual(undo.reason(two,compact),'');
 const restored=JSON.parse(JSON.stringify(two)),second=restored.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(restored,second),'');undo.reverse(restored,second);assert.equal(undo.reason(restored,compact),'');undo.reverse(restored,compact);
 assert.deepEqual(restored.state.interactionEvents,game.state.interactionEvents);
 // A pre-upgrade decision remains valid after a new-format later Pass is undone.
 one.undoFoundation.decisions[0]=legacy;const mixed=nextPass(one,'mixed').game;undo.reverse(mixed,mixed.undoFoundation.decisions.at(-1));assert.equal(undo.reason(mixed,legacy),'');undo.reverse(mixed,legacy);assert.deepEqual(mixed.state.interactionEvents,game.state.interactionEvents);
});
test('whole-use undo of compact passes refunds once and does not reintroduce passes',()=>{
 const game=fixture(),one=nextPass(game,'one').game,two=nextPass(one,'two').game,decision=two.undoFoundation.decisions.at(-1);
 assert.equal(undo.wholeUseReason(two,decision),'');undo.reverse(two,decision,{wholeUse:true});
 const activity=two.state.interactionEvents[0];assert.equal(activity.responses.length,0);assert.equal(activity.resolution,'canceledRefunded');
 assert.equal(two.state.players[0].inventory.filter(item=>item.id==='item-root').length,1);assert.notEqual(undo.wholeUseReason(two,decision),'');
});
test('Taunt child exception and non-JSON dependency states retain legacy capture',()=>{
 const game=fixture(),next=nextPass(game,'one').game;next.state.interactionEvents.push({id:'child',payload:{tauntParentId:'root'}});
 assert.equal(undo.capturePass(game,next,next.state.log[0]).dependencyFormat,undefined);
 const other=fixture(),result=nextPass(other,'two').game;result.state.nonJson=undefined;assert.equal(undo.capturePass(other,result,result.state.log[0]).dependencyFormat,undefined);
});

test('UI drawer changes do not block new compact undo; existing v1 fingerprints retain their contract',()=>{
 const g=fixture();g.state.activityLogCollapsed=true;g.state.opponentDrawer={open:false};const next=nextPass(g,'ui').game,d=next.undoFoundation.decisions.at(-1);assert.equal(d.dependencyViewVersion,4);
 // The ordinary pass fixture has the same dependency projection under v2 and v3.
 const previous={...d,dependencyViewVersion:2};
 const old={...d,dependencyViewVersion:1,expectedFingerprint:fingerprint(Object.fromEntries(Object.entries(next.state).filter(([k])=>!['liveRefereeCollapsed','log','activePlayerId','activeTab','activeShop','activityLogFilters','activityToasts','chronologyCounter'].includes(k))),{persisted:true})};assert.equal(undo.reason(next,old),'');
 next.state.activityLogCollapsed=false;next.state.opponentDrawer={open:true,playerId:'b'};assert.equal(undo.reason(next,d),'');assert.notEqual(undo.reason(next,old),'');assert.equal(undo.reason(next,previous),'');
 next.state.players[0].balance=123;for(const saved of [old,previous,d])assert.notEqual(undo.reason(next,saved),'');
});
test('opening another Trainer sheet preserves undo without ignoring ownership, development or inventory edits',()=>{
 const game=fixture();
 Object.assign(game.state,{activePage:'actionPhase',activeView:'sheet'});
 const next=nextPass(game,'view').game,compact=next.undoFoundation.decisions.at(-1);
 const full=undo.capture(game,next,next.state.log[0]);
 const v3={...compact,dependencyViewVersion:3,expectedFingerprint:fingerprint({...full.expected,activePage:'actionPhase',activeView:'sheet'},{persisted:true})};
 assert.equal(undo.reason(next,v3),'');
 Object.assign(next.state,{activePlayerId:'b',activePage:'playerHub',activeView:'shop'});
 assert.notEqual(undo.reason(next,v3),'');
 for(const decision of [compact,full]){
   assert.equal(undo.reason(next,decision),'');
   for(const edit of [s=>s.pokemonRecords[0].trainerId='c',s=>s.pokemonRecords[0].effectBuffs=[{type:'abilityGrant'}],s=>s.players[0].inventory=[{id:'new'}]]){
     const changed=structuredClone(next);edit(changed.state);
     assert.notEqual(undo.reason(changed,decision),'');
   }
 }
});

// Exercise a genuinely cold process: the ordinary Token dependency view must
// not pull in unrelated Class or Perk command graphs merely to reject isRoot.
test('ordinary Token Pass skips unrelated Class and Perk module loads while preserving undo',()=>{
 const {spawnSync}=require('node:child_process');
 const child=spawnSync(process.execPath,['-e',`
 const assert=require('node:assert/strict'),pass=require('./referee-pass-command'),undo=require('./referee-resolution-undo');
 const game=require('./scripts/referee-response-fixture').undeclaredFixture();
 const modules=['class-drag-under-command','class-screech','perk-winner','perk-development','perk-class-change','perk-birthright'];
 const cold=modules.map(name=>require.resolve('./'+name)).filter(path=>!require.cache[path]);
 assert.ok(cold.length>=4,'fixture must exercise cold modules');
 const result=pass.apply(game,{requestId:'cold',activityId:'root',promptId:'event:root',playerId:'b',expectedVersion:game.version});
 assert.equal(result.ok,true,result.error);
 const decision=result.game.undoFoundation.decisions.at(-1);
 assert.equal(decision.dependencyFormat,'pass-state-sha256-v1');
 for(const path of cold)assert.equal(require.cache[path],undefined,'unexpected cold module load: '+path);
 assert.equal(undo.reason(result.game,decision),'');
 `],{cwd:require('node:path').resolve(__dirname,'..'),encoding:'utf8'});
 assert.equal(child.status,0,child.stderr||child.stdout);
});
