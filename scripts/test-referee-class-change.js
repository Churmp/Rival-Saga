'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {undeclaredFixture,passAll}=require('./referee-response-fixture');
const roots=require('../referee-resolution-command'),wheel=require('../rebrand-acquisition');
function fixture(){const g=undeclaredFixture(),e=g.state.interactionEvents[0],c=g.state.tokenConsumptions[0];g.members=[{userId:'actor',role:'owner'}];g.state.players[0].siteUserId='actor';g.state.players[0].trainerClass='Sage';Object.assign(e.payload,{tokenId:'class-change',tokenName:'Class Change',targetPlayerId:'a',speciesName:'',targetType:'player',targetScope:'singlePlayer'});e.targetPlayerId='a';Object.assign(c,{tokenDefinitionId:'class-change',tokenName:'Class Change'});Object.assign(c.inventoryItem,{tokenDefinitionId:'class-change',name:'Class Change'});g.refereeDeclarationReceipts={root:{identity:JSON.stringify(["root",c.id,"a"])}};return g;}

test('host confirms persisted Class result without rolling, timeout, response bypass or duplicate changes',()=>{
 let game=fixture();game.members=[{userId:'host',role:'owner'},{userId:'actor',role:'player'}];
 game=wheel.open(game,game.state.interactionEvents[0],'2026-11-20').game;
 const sessionId=game.state.classAcquisitions[0].id;
 const command=(command,game)=>({command,sessionId,playerId:'a',requestId:command,expectedVersion:game.version});
 assert.equal(wheel.execute(game,'host',command('roll',game)).status,403);
 assert.equal(wheel.execute(game,'host',command('lock',game)).ok,false);
 let r=wheel.execute(game,'actor',command('roll',game));assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));
 const rolls=structuredClone(game.state.classAcquisitions[0].rolls),balances=game.state.players.map(p=>p.balance);
 assert.match(require('../rebrand-save-guard').writeConflict(game,'route-action','POST'),/Finish/);
 assert.equal(wheel.execute(game,'stranger',command('lock',game)).status,403);
 assert.equal(wheel.execute(game,'host',command('reroll',game)).status,403);
 const pending=structuredClone(game);pending.postRollWindows=[{source:{kind:'rebrand',sessionId},status:'responding'}];
 const before=structuredClone(pending),blocked=wheel.execute(pending,'host',command('lock',pending));
 assert.equal(blocked.ok,false);assert.match(blocked.error,/response/);assert.deepEqual(pending,before);
 const input=command('lock',game);r=wheel.execute(game,'host',input,'2030-01-01');assert.equal(r.ok,true,r.error);
 assert.deepEqual(r.game.state.classAcquisitions[0].rolls,rolls);assert.deepEqual(r.game.state.players.map(p=>p.balance),balances);
 assert.equal(r.game.state.players[0].trainerClass,rolls[0].result);assert.equal(r.game.state.log[0].confirmedByUserId,'host');
 assert.equal(wheel.execute(r.game,'host',input).duplicate,true);
 const decision=r.game.undoFoundation.decisions.at(-1);const undone=require('../undo-commands').execute(r.game,'host',{command:'undo',decisionId:decision.id,requestId:'host-undo',expectedVersion:r.game.version});
 assert.equal(undone.ok,true,undone.error);assert.equal(undone.game.state.players[0].trainerClass,'Sage');assert.deepEqual(undone.game.state.classAcquisitions[0].rolls,rolls);
});
test('Class Change resolves a self-owned wheel, locks replacement, persists and undoes',()=>{
 const game=passAll(fixture()),input={requestId:'root',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version};
 let r=roots.apply(game,input);assert.equal(r.ok,true,r.error);let next=JSON.parse(JSON.stringify(r.game));
 const session=next.state.classAcquisitions[0];assert.equal(session.controllerPlayerId,'a');assert.equal(session.targetPlayerId,'a');assert.equal(session.tokenId,'class-change');
 assert.equal(roots.apply(next,input).duplicate,true);
 for(const command of ['roll','lock']){if(command==='lock')next.state.classAcquisitions[0].rolls.at(-1).result='Firebreather';r=wheel.execute(next,'actor',{command,playerId:'a',sessionId:session.id,requestId:command,expectedVersion:next.version},'now');assert.equal(r.ok,true,r.error);next=JSON.parse(JSON.stringify(r.game));}
 assert.notEqual(next.state.players[0].trainerClass,'Sage');assert.equal(next.state.classAcquisitions[0].status,'completed');
 const d=next.undoFoundation.decisions.at(-1);r=require('../undo-commands').execute(next,'actor',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:next.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].trainerClass,'Sage');
});
test('Class Change requires self and Rebrand still requires another Trainer',()=>{
 const game=fixture();assert.equal(wheel.targetReason(game.state,'a','a','class-change'),'');assert.match(wheel.targetReason(game.state,'a','b','class-change'),/owner/);assert.match(wheel.targetReason(game.state,'a','a'),/another/);
});

for(const response of ['immunity','teleport'])test('Class Change supports '+response+' before creating a wheel',()=>{
 let game=fixture();if(response==='teleport')game.state.players[1].inventory.push({id:'item-teleport',name:'Teleport',type:'TOKEN',tokenDefinitionId:'teleport'});
 const passed=require('../referee-pass-command').apply(game,{requestId:'actor-pass',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version});assert.equal(passed.ok,true,passed.error);game=passed.game;
 let r=require('../referee-response-command').apply(game,{requestId:'response',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'item-'+response,expectedVersion:game.version});assert.equal(r.ok,true,r.error);game=passAll(r.game);
 const step=require('../referee-priority').currentInteractionPromptStep(game.state.interactionEvents[0]);
 r=require('../referee-response-resolution').apply(game,{requestId:'resolve',activityId:'root',promptId:step.id,playerId:'b',expectedVersion:game.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classAcquisitions?.length||0,0);
 if(response==='teleport'){
  game=JSON.parse(JSON.stringify(r.game));game.state.gym=2;game.state.currentPhase='action';game.state.phaseState['Kanto:G2']={currentPhase:'action'};
  const lifecycle=require('../referee-lifecycle'),teleport=require('../referee-teleport');const patch=lifecycle.settle(game.state,'boundary');teleport.settle(game,patch,'return');
  const returned=game.state.interactionEvents.find(e=>e.payload?.teleportReturn);assert.ok(returned);
  game=passAll(game);const input={requestId:'returned-class',activityId:returned.id,promptId:'event:'+returned.id,playerId:'a',expectedVersion:game.version};
  const resolved=roots.apply(game,input);assert.equal(resolved.ok,true,resolved.error);assert.equal(resolved.game.state.classAcquisitions.length,1);assert.equal(resolved.game.state.classAcquisitions[0].targetPlayerId,'a');
  assert.equal(resolved.game.state.delayedEffects[0].status,'resolved');assert.equal(roots.apply(resolved.game,input).duplicate,true);
 }else assert.equal(r.game.state.interactionEvents[0].resolution,'negated');
});
test('Class Change Class roll supports source-owned Reroll and rejects forged target',()=>{
 const g=fixture(),opened=wheel.open(g,g.state.interactionEvents[0],'now').game;
 const session=opened.state.classAcquisitions[0];let r=wheel.execute(opened,'actor',{command:'roll',playerId:'a',sessionId:session.id,requestId:'roll',expectedVersion:opened.version},'now');assert.equal(r.ok,true,r.error);
 const adapter=require('../post-roll-rebrand'),ref={sessionId:session.id},value=adapter.read(r.game,ref);
 assert.equal(value.ownerPlayerId,'a');assert.equal(adapter.canReroll(r.game,value,'b'),false);
 const forged=structuredClone(r.game);forged.state.classAcquisitions[0].targetPlayerId='b';assert.throws(()=>adapter.read(forged,ref));
});

test('Class Change Reroll responds before replacement and does not charge unrelated Payday',()=>{
 const g=fixture();for(const p of g.state.players)p.balance=5000;
 g.state.players[0].inventory.push({id:'class-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'});
 const ready=passAll(g),opened=roots.apply(ready,{requestId:'root-reroll',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version});assert.equal(opened.ok,true,opened.error);let game=opened.game;const sessionId=game.state.classAcquisitions[0].id;
 const command=(command,extra={})=>({command,playerId:'a',sessionId,requestId:command,expectedVersion:game.version,...extra});
 let r=wheel.execute(game,'actor',command('roll'),'now');assert.equal(r.ok,true,r.error);game=r.game;const original=structuredClone(game.state.classAcquisitions[0].rolls);
 const reroll=command('reroll',{tokenId:'class-reroll'});r=wheel.execute(game,'actor',reroll,'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));
 assert.equal(game.state.players[0].balance,5000);assert.deepEqual(game.state.classAcquisitions[0].rolls,original);assert.equal(wheel.execute(game,'actor',reroll,'retry').duplicate,true);
 assert.equal(wheel.execute(game,'actor',command('lock'),'now').ok,false);
 const event=game.state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token');game=passAll(game);
 const input={requestId:'resolve-reroll',activityId:event.id,promptId:'event:'+event.id,playerId:'a',expectedVersion:game.version};r=roots.apply(game,input);assert.equal(r.ok,true,r.error);game=r.game;
 assert.equal(game.state.classAcquisitions[0].rolls.length,2);assert.equal(game.state.players[0].balance,5000);
 const undo=require('../undo-commands'),u={command:'undo-referee-use',decisionId:game.undoFoundation.decisions.at(-1).id,requestId:'refund-reroll',expectedVersion:game.version};r=undo.execute(game,'actor',u,'later');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.players[0].balance,5000);assert.equal(r.game.state.players[1].balance,5000);assert.deepEqual(r.game.state.classAcquisitions[0].rolls,original);assert.equal(r.game.state.players[0].inventory.filter(i=>i.id==='class-reroll').length,1);assert.equal(undo.execute(r.game,'actor',u,'retry').duplicate,true);
});
