'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const rules=require('../perk-dark-sage'),api=require('../perk-commands'),undo=require('../undo-commands');
const lucky=require('../perk-lucky-break'),effects=require('../token-control-effects');
const gymKey='Kanto:G2',now='2026-12-28T12:00:00.000Z';
const reload=g=>JSON.parse(JSON.stringify(g));
const view=(g,user='a')=>rules.view(g,user);
let serial=0;
function fixture(){
  const players=['a','b','c'].map(id=>({id,name:id.toUpperCase(),siteUserId:id,balance:500,
    perks:id==='a'?['Dark Sage','Lucky Break']:['Insurance Fraud'],inventory:[
      {id:id+'1',type:'ITEM',name:'Berry Juice',tier:'Level 1'},
      {id:id+'2',type:'TM',name:'Move',tier:'Level 2'},
      {id:id+'3',type:'TOKEN',name:'Rare Candy',tier:'Level 2'}]}));
  const state={series:'Kanto',gym:2,currentPhase:'start',phaseState:{[gymKey]:{currentPhase:'start',flowState:'gymStart'}},
    openingFlow:{gymKey,stage:'gym-start'},players,log:[],moneyLedger:[],lingeringStatuses:[],effectOperations:[]};
  const flow={gymKey,stage:'gym-start',order:['a','b','c'],receipts:[],history:[],profile:'weighted'};
  rules.open(state,flow);
  return {id:'dark',state,openingFlowLedger:flow,version:1,members:[{userId:'host',role:'owner'},...players.map(p=>({userId:p.id,role:'player'}))]};
}
const calls=['b','c'].map(targetId=>({targetId,call:'heads'}));
const items=level=>['b','c'].map(targetId=>({targetId,resourceId:targetId+level}));
const cmd=(g,action,fields={},playerId='a')=>({command:'dark-sage',action,gymKey,playerId,requestId:'dark-'+(++serial),expectedVersion:g.version,...fields});
function step(g,action,fields={},draws=[],id='a'){
  const c=cmd(g,action,fields,id),before=structuredClone(g),queue=draws.slice();
  const result=rules.execute(g,id,c,now,()=>{assert.ok(queue.length,'unexpected draw');return queue.shift();});
  assert.ok(result.ok,result.error);
  assert.deepEqual(g,before);
  assert.equal(queue.length,0);
  const next=reload(result.game);
  assert.ok(api.execute(next,id,c,now).duplicate);
  assert.equal(api.execute(next,id,{...c,action:'changed'},now).ok,false);
  return next;
}
function back(g){
  const decision=g.undoFoundation.decisions.findLast(d=>d.status==='available');
  const c={command:'undo',decisionId:decision.id,expectedVersion:g.version,requestId:'undo-'+(++serial)};
  assert.equal(undo.execute(g,'a',c,now).status,403);
  const result=undo.execute(g,'host',c,now);
  assert.ok(result.ok,result.error);
  return reload(result.game);
}
const reject=(g,action,fields={},user='a',id='a')=>assert.equal(api.execute(g,user,cmd(g,action,fields,id),now).ok,false,action);
const call=(g,faces=['heads','tails'])=>step(g,'call',{calls},faces);
const compare=g=>step(g,'compare',{targetId:'c'},['heads']);
test('Dark Sage · calls commit together, results stay private and the host cannot skip or change them',()=>{
  const g=fixture();
  assert.equal(view(g).stage,'call');assert.equal(view(g,'host').targets,undefined);
  reject(g,'call',{calls},'host');reject(g,'call',{calls},'b','b');
  for(const invalid of [[],[calls[0]],[calls[0],calls[0]],[calls[0],{...calls[1],face:'heads'}],[calls[0],{...calls[1],call:'edge'}]])reject(g,'call',{calls:invalid});
  reject(g,'call',{calls,expectedVersion:0});reject(g,'call',{calls,faces:['heads']});reject(g,'call',{calls,gymKey:'Kanto:G1'});
  const called=call(g);
  assert.equal(view(called,'b').coins,undefined);
  assert.equal(called.state.players[0].balance,500);
  reject(called,'call',{calls});reject(called,'finish');reject(called,'compare',{targetId:'a'});
  const r=require('../opening-flow-commands').execute(called,'host',{command:'advance',gymKey,expectedVersion:called.version,requestId:'advance'},{now});
  assert.equal(r.ok,false);assert.match(r.reason,/Dark Sage/);
  const pending=compare(called);
  reject(pending,'score');reject(pending,'compare',{targetId:'b'});reject(pending,'keep',{winner:'reroll',call:'tails'});
  assert.equal(lucky.availableForPlayer(pending.state,'a'),false);
  assert.deepEqual(pending.state.moneyLedger,[]);
  assert.equal(view(pending).comparison.face,'heads');
  assert.equal(view(pending,'c').comparison,undefined);
});
for(const winner of ['original','reroll'])test('Dark Sage · keep '+winner+' before applying losses, exact-level destruction, insurance and ordered undo',()=>{
  const compared=compare(call(fixture()));
  const kept=step(compared,'keep',{winner});
  assert.deepEqual(view(kept).coins.map(c=>c.call),['heads','heads']);
  assert.deepEqual(view(kept).coins.map(c=>c.face),['heads',winner==='original'?'tails':'heads']);
  reject(kept,'compare',{targetId:'b'});
  const scored=step(kept,'score'),level=winner==='original'?1:2;
  const targets=items(level).slice(0,level);
  assert.equal(view(scored).level,level);
  assert.deepEqual(view(scored).groups.map(g=>g.items.map(i=>i.id)),targets.map(t=>[t.resourceId]));
  assert.equal(scored.state.players[0].balance,level===1?-500:500);
  assert.equal(scored.state.moneyLedger.length,2-level);
  reject(scored,'score');reject(scored,'compare',{targetId:'b'});reject(scored,'select',{items:[]});
  reject(scored,'select',{items:items(3).slice(0,level)});
  const resolved=step(scored,'select',{items:targets});
  assert.deepEqual(resolved.state.effectOperations.map(o=>o.targetObjectId),targets.map(t=>t.resourceId));
  assert.deepEqual(resolved.state.moneyLedger.filter(r=>r.sourceType==='insurance-fraud').map(r=>r.amount),targets.map(()=>3000));
  assert.equal(resolved.state.players[1].balance,3500);
  assert.equal(resolved.state.players[2].balance,level===2?3500:500);
  assert.equal(view(resolved).stage,'summary');
  const forged=reload(resolved.state);
  forged.players[1].inventory=scored.state.players[1].inventory;
  assert.match(require('../perk-save-guard').snapshotConflict(resolved,forged),/Dark Sage/);
  const done=step(resolved,'finish');assert.equal(view(done),null);
  let g=back(back(done));
  assert.deepEqual(g.state.players,scored.state.players);
  assert.deepEqual(g.state.moneyLedger,scored.state.moneyLedger);
  assert.deepEqual(g.state.effectOperations,[]);
  g=back(g);assert.equal(g.state.players[0].balance,500);
  g=back(g);assert.deepEqual(view(g),view(compared));
  g=back(g);assert.ok(lucky.availableForPlayer(g.state,'a'));
  g=back(g);assert.deepEqual(view(g).locked,calls);
  reject(g,'call',{calls:calls.map(r=>({...r,call:'tails'}))});
  const replay=step(call(g,[]),'compare',{targetId:'b'});
  assert.equal(view(replay).comparison.face,'heads');
  assert.deepEqual(view(replay).coins,view(compared).coins);
});
test('Dark Sage · missing resources never reduce the level, Safeguard prevents destruction, no charge for passing',()=>{
  const g=fixture();
  g.state.players[2].inventory[1].reserved=true;
  effects.resolveSafeguard(g.state,{targetPlayerId:'b'},{series:'Kanto',gym:2});
  const scored=step(call(g,['heads','heads']),'score');
  assert.equal(view(scored).level,2);
  assert.deepEqual(view(scored).groups.map(t=>t.targetId),['b']);
  const done=step(scored,'select',{items:items(2).slice(0,1)});
  assert.equal(view(done).outcomes[0].prevented,'Safeguard');
  assert.ok(lucky.availableForPlayer(done.state,'a'));
  assert.deepEqual(done.state.moneyLedger,[]);
  assert.deepEqual(done.state.effectOperations,[]);
});
test('Dark Sage · previous Lucky Break use, suppression, all misses and forged saves',()=>{
  const g=fixture();g.state=lucky.spendWheel(g.state,{playerId:'a',id:'other'});
  const results=call(g,['tails','tails']);
  reject(results,'compare',{targetId:'b'});
  const scored=step(results,'score');
  assert.equal(view(scored).stage,'summary');
  assert.equal(scored.state.players[0].balance,-1500);
  assert.match(require('../perk-save-guard').snapshotConflict(scored,results.state),/Dark Sage/);
  const blocked=fixture();
  blocked.state.lingeringStatuses=[{type:'cold-wave-suppression',status:'active',targetPlayerId:'a',series:'Kanto',gym:2,payload:{suppressedSystem:'perks'}}];
  assert.equal(view(blocked),null);reject(blocked,'call',{calls});
});
for(const defense of ['Guardian Angel','Presence','pass'])test('Dark Sage · targeted owner resolves '+defense+' and host correction restores defenses',()=>{
  const g=fixture();
  g.state.lingeringStatuses.push(require('../guardian-angel').apply({...g.state,gym:1},{id:'angel',playerId:'b'},now).effect);
  Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:gymKey}};
  const picked=step(step(call(g),'score'),'select',{items:items(1).slice(0,1)});
  assert.equal(view(picked,'b').kind,'Guardian Angel');
  assert.equal(view(picked,'a').kind,undefined);
  reject(picked,'answer',{protect:true});
  let result=step(picked,'answer',{protect:defense==='Guardian Angel'},[],'b');
  if(defense!=='Guardian Angel'){
    assert.equal(view(result,'b').kind,'Presence');
    result=step(result,'answer',{protect:defense==='Presence'},[],'b');
  }
  assert.equal(result.state.classStateByPlayerId.b.presence,defense==='Presence'?1:2);
  assert.equal(result.state.players[1].balance,defense==='pass'?3500:500);
  assert.equal(result.state.effectOperations.length,defense==='pass'?1:0);
  let restored=back(result);
  if(defense!=='Guardian Angel')restored=back(restored);
  assert.deepEqual(view(restored,'b'),view(picked,'b'));
  assert.deepEqual(restored.state.players,picked.state.players);
  assert.deepEqual(restored.state.lingeringStatuses,picked.state.lingeringStatuses);
  assert.equal(restored.state.classStateByPlayerId.b.presence,2);
});

test('Dark Sage · identical reroll spends once, next owner must make separate calls',()=>{
  const g=fixture();
  g.state.players[1].perks=['Dark Sage','Lucky Break'];
  rules.open(g.state,g.openingFlowLedger);
  const hit=step(compare(call(g,['heads','heads'])),'keep',{winner:'original'});
  const done=step(step(step(hit,'score'),'select',{items:items(2)}),'finish');
  assert.equal(view(done,'b').stage,'call');
  assert.deepEqual(view(done,'b').targets,['a','c']);
  assert.equal(view(done).coins,undefined);
  assert.equal(lucky.availableForPlayer(done.state,'a'),false);
  assert.ok(lucky.availableForPlayer(done.state,'b'));
  reject(done,'call',{calls});
  assert.equal(view(back(done)).stage,'summary');
});
for(const guess of ['heads','tails'])test('Dark Sage · Dirty Trick calls '+guess+' before any flip, then reload and undo',t=>{
  const g=fixture(),{passAll}=require('./referee-response-fixture');
  Object.assign(g.state.players[1],{trainerClass:'Plasma Grunt',trainerClassInstanceId:'grunt'});
  g.state.classStateByPlayerId={b:{className:'Plasma Grunt',instanceId:'grunt'}};
  const pending=step(g,'call',{calls});
  const event=pending.state.interactionEvents[0];
  assert.equal(view(pending).stage,'pending');
  assert.equal(view(pending).coins,undefined);
  assert.ok(!JSON.stringify(event).includes('heads'));
  reject(pending,'compare',{targetId:'b'});reject(pending,'score');reject(pending,'reveal');
  assert.equal(view(back(pending)).stage,'call');
  const ok=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const response=require('../referee-response-command').apply(pending,{activityId:event.id,playerId:'b',
    classAbility:'dirty-trick',call:guess,requestId:'flip',expectedVersion:pending.version,promptId:'event:'+event.id},now);
  const ready=passAll(ok(response),event.id);
  const done=ok(require('../referee-response-resolution').apply(ready,{activityId:event.id,promptId:response.response.promptStepId,
    playerId:'b',requestId:'result',expectedVersion:ready.version},now));
  if(guess==='heads'){
    assert.equal(view(done).stage,'negated');
    reject(done,'reveal');reject(done,'score');
    const finished=step(done,'finish');
    assert.equal(view(finished),null);
    assert.ok(lucky.availableForPlayer(finished.state,'a'));
    assert.deepEqual(finished.state.moneyLedger,[]);
    assert.equal(view(back(back(finished))).stage,'pending');
  }else{
    const passed=passAll(done,event.id);
    const allowed=ok(require('../referee-resolution-command').apply(passed,{activityId:event.id,promptId:'event:'+event.id,
      playerId:'a',requestId:'resolve',expectedVersion:passed.version},now));
    assert.equal(view(allowed).stage,'reveal');
    const revealed=step(allowed,'reveal',{},['heads','tails']);
    assert.equal(view(revealed).canCompare,true);
    assert.equal(view(compare(revealed)).stage,'compare');
    assert.equal(view(back(back(revealed))).stage,'pending');
  }
});

test('Dark Sage · undo restores Insurance Fraud before reversing a separate Payday cost',()=>{
  const g=fixture();
  g.state.players[0].balance=5000;
  effects.resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'});
  const scored=step(call(g),'score');
  assert.equal(view(scored).cost,1000);
  const done=step(scored,'select',{items:items(1).slice(0,1)});
  assert.equal(done.state.players[0].balance,3000);
  assert.equal(done.state.players[1].balance,4500);
  const restored=back(done);
  assert.deepEqual(restored.state.players,scored.state.players);
  assert.deepEqual(restored.state.moneyLedger,scored.state.moneyLedger);
  assert.equal(restored.paydayPaymentReceipts[0].status,'reversed');
});
