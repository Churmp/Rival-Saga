'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const ledger=require('../victory-road-ledger'),spins=require('../victory-road-roll-commands');
const scholar=require('../perk-road-scholar'),rewards=require('../victory-road-rewards');
const now='2026-12-27T17:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function fixture(){
  return {version:1,id:'champion',members:[{userId:'host',role:'owner'}],state:{
    series:'Kanto',gym:1,players:[{id:'a',siteUserId:'alice',name:'A',balance:10000,inventory:[]}],
    perkSystem:{assignments:[],pendingRolls:[]},
    interactionEvents:[],log:[],pokemonRecords:['Abra','Pikachu','Lucario'].map(name=>({
      id:name,name,trainerId:'a',status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]
    })),phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'victoryRoad'}},
    gymResults:[{id:'r',key:'Kanto:G1',finalizedAt:now,placements:[{playerId:'a',rank:1}]}]}};
}

const path=require('../perk-champions-path'),runtime=require('../perk-runtime');
const root=g=>g.victoryRoad.rolls[0];
let counter=0;
function start(samples=[.45,.99,.45],mods=[]){
  const g=fixture();
  g.state.modifierInstances=mods.map(modifierId=>({modifierId,gymKey:'Kanto:G1',status:'active'}));
  g.state.perkSystem.assignments=['champion-s-path','road-scholar','lucky-break','reroll'].map(perkId=>({
    id:perkId,playerId:'a',perkId,status:'active',roadScholarGateId:'token'
  }));
  const c={playerId:'a',expectedVersion:g.version,requestId:'start'};
  const r=ledger.startTurn(g,c,{now,random:()=>samples.shift()??.1});
  assert.ok(r.ok,r.reason);g.victoryRoad=r.ledger;
  assert.ok(ledger.startTurn(g,c,{now,random:()=>assert.fail('retry')}).duplicate);
  return reload(g);
}
function cmd(g,command,optionIndex,extra={}){
  return {command,playerId:'a',rollId:root(g).id,spinStage:'gate',expectedVersion:g.version,requestId:'spin-'+(++counter),
    ...(optionIndex===undefined?{}:{optionIndex}),...extra};
}
function act(g,action,index,samples=[],extra={}){
  const c=cmd(g,action,index,extra),user=action==='undo-path'?'host':'alice';
  const result=spins.execute(g,user,c,now,()=>samples.shift()??.1);
  assert.ok(result.ok,result.reason||result.error);
  const next=reload(result.game);
  assert.ok(spins.execute(next,user,c,now,()=>assert.fail('duplicate')).duplicate);
  assert.equal(spins.execute(next,user,{...c,optionIndex:50},now).ok,false);
  return next;
}
const pending=g=>root(g).championPath;
const view=g=>path.view(g,root(g),true,false)[0];
const balance=g=>g.state.players[0].balance;
test('Independent Token wheels, private previews, Load only on selected branch, claim, reverse and replay',()=>{
  let g=start();
  assert.deepEqual(view(g).gates.map(r=>r.name),['Token Gate','Token Gate']);
  assert.equal(path.view(g,root(g),false,true)[0].gates,undefined);
  assert.ok(!JSON.stringify(scholar.publicRoll(root(g))).includes('tokenWheel'));
  assert.equal(spins.execute(g,'host',cmd(g,'reveal-path'),now).status,403);
  for(const action of ['choose-path','accept-spin','draw-reward','load-token-wheel']){
    assert.equal(spins.execute(g,'alice',cmd(g,action,1),now).ok,false);
  }
  g=act(g,'load-path',0);
  g=act(g,'load-path',3);
  g=act(g,'load-path',3);
  assert.equal(balance(g),10000);
  assert.ok(view(g).gates.every(r=>!r.options));
  g=act(g,'reveal-path',undefined,[.51,.3,.1,.2]);
  assert.deepEqual(view(g).gates.map(r=>r.options.length),[2,2]);
  assert.equal(spins.execute(g,'alice',cmd(g,'load-path',0),now).ok,false);
  const saved=pending(g),original=saved.gates[0].tokenWheel;
  assert.equal(balance(act(g,'choose-path',4)),5000);
  g=act(g,'choose-path',1);
  assert.equal(balance(g),7500);
  assert.equal(root(g).sliceId,'double-draw');
  assert.equal(root(g).tokenQueue,undefined);
  assert.ok(!JSON.stringify(scholar.publicRoll(root(g))).includes('championUndo'));
  assert.deepEqual(root(g).tokenWheel.slots.filter((_,i)=>i!==6),original.slots.filter((_,i)=>i!==6));
  const claim={command:'claim',requestId:'claim',playerId:'a',rollId:root(g).id,expectedVersion:g.version};
  const result=rewards.execute(g,'alice',claim,now);
  assert.ok(result.ok,result.reason||result.error);
  assert.equal(root(result.game).tokenQueue.remaining,2);
  const child=spins.execute(result.game,'alice',{...cmd(result.game,'next-token-spin'),spinStage:'slice'},now,()=>0);
  assert.ok(child.ok,child.reason);
  const bonus=child.game.victoryRoad.rolls.at(-1);
  assert.equal(bonus.championUndo,undefined);
  assert.equal(bonus.championSelected,undefined);
  const accept=spins.execute(child.game,'alice',{...cmd(child.game,'accept-spin'),spinStage:'slice',rollId:bonus.id},now);
  assert.ok(accept.ok,accept.reason);
  assert.equal(spins.execute(result.game,'host',cmd(result.game,'undo-path'),now).ok,false);
  const restored=act(g,'undo-path');
  assert.deepEqual(pending(restored),saved);assert.equal(balance(restored),10000);
  assert.deepEqual(root(act(restored,'choose-path',1,[.9])).tokenWheel,root(g).tokenWheel);
});
test('Festival pairs are distinct within each path and allow identical alternatives',()=>{
  let g=start([.45,0,.99,.45,0],['victory-road-festival']);
  const ids=pending(g).gates.map(r=>r.gateId);
  assert.deepEqual(ids,['token','training','token','training']);
  g=act(g,'reveal-path');
  assert.deepEqual(view(g).gates.map(row=>row.options.length),[2,1,2,1]);
  assert.equal(spins.execute(g,'alice',cmd(g,'choose-path',5),now).ok,false);
  const kept=act(g,'choose-path',10);
  assert.equal(root(kept).gateId,'training');
  assert.equal(root(kept).sliceId,pending(g).gates[3].options[0].id);
  assert.equal(root(kept).tokenWheel,undefined);
});
test('Lucky Break replaces one reward or a whole dependent Gate, shares use and reverses',()=>{
  let g=act(start(),'reveal-path');
  const original=pending(g);
  const offer=act(g,'use-path-lucky',1,[.7]);
  assert.equal(view(offer).canLucky,false);
  assert.equal(spins.execute(offer,'alice',cmd(offer,'choose-path',1),now).ok,false);
  const kept=act(offer,'keep-path-reroll');
  assert.deepEqual(pending(kept).gates[1],original.gates[1]);
  assert.deepEqual(pending(kept).gates[0].options[1],original.gates[0].options[1]);
  assert.notDeepEqual(pending(kept).gates[0].options[0],original.gates[0].options[0]);
  const restored=act(act(kept,'undo-path'),'undo-path');
  assert.equal(view(restored).canLucky,true);
  const changed=act(act(restored,'use-path-lucky',0,[0]),'keep-path-reroll');
  assert.equal(pending(changed).gates[0].gateId,'training');
  assert.equal(pending(changed).gates[0].options.length,1);
  assert.deepEqual(pending(changed).gates[1],original.gates[1]);
});
test('A free Reroll holds both paths until the ordinary response resolves and preserves other landings',()=>{
  const g=act(start(),'reveal-path'),old=pending(g);
  let next=act(g,'reroll-path',2,[],{tokenId:runtime.rerollKey});
  assert.equal(runtime.rerollRemaining(next.state,'a'),2);
  assert.deepEqual(pending(next),old);
  assert.equal(spins.execute(next,'alice',cmd(next,'choose-path',1),now).ok,false);
  next=require('./referee-response-fixture').passAll(next);
  const event=next.state.interactionEvents[0];
  const result=require('../referee-resolution-command').apply(next,{requestId:'resolve',expectedVersion:next.version,activityId:event.id,promptId:'event:'+event.id,playerId:'a'},now);
  assert.ok(result.ok,result.error);
  const updated=pending(result.game);
  assert.equal(updated.revision,2);
  assert.deepEqual(updated.gates[1],old.gates[1]);
  assert.deepEqual(updated.gates[0].options[0],old.gates[0].options[0]);
  const committed=act(result.game,'choose-path',1);
  assert.equal(root(committed).gateId,'token');
  assert.equal(committed.postRollWindows[0].status,'accepted');
  const reverse=game=>require('../undo-commands').execute(game,'host',{command:'undo-referee-use',
    decisionId:result.game.undoFoundation.decisions.at(-1).id,requestId:'undo-reroll',expectedVersion:game.version},now);
  assert.equal(reverse(committed).ok,false);
  const undone=reverse(act(committed,'undo-path'));
  assert.ok(undone.ok,undone.error);
  assert.deepEqual(pending(undone.game),old);
  assert.equal(runtime.rerollRemaining(undone.game.state,'a'),3);
  assert.equal(undone.game.postRollWindows.length,0);
  const retry=act(undone.game,'reroll-path',2,[],{tokenId:runtime.rerollKey});
  const passed=require('./referee-response-fixture').passAll(retry),id=passed.state.interactionEvents[0].id;
  const replay=require('../referee-resolution-command').apply(passed,{requestId:'again',expectedVersion:passed.version,
    activityId:id,promptId:'event:'+id,playerId:'a'},now);
  assert.ok(replay.ok,replay.error);
  assert.deepEqual(pending(replay.game),updated);
});

test('Road Toll locks only the paid Gate and preserves the other path through correction',()=>{
  const g=start([.45,.99,0],['road-toll']);
  const paid=act(g,'toll-path',0,[.1]);
  assert.equal(balance(paid),8000);
  assert.ok(view(paid).gates[0].locked);
  assert.ok(!view(paid).canToll);
  assert.equal(spins.execute(paid,'alice',cmd(paid,'use-path-lucky',0),now).ok,false);
  assert.equal(spins.execute(paid,'alice',cmd(paid,'reroll-path',0,{tokenId:runtime.rerollKey}),now).ok,false);
  assert.deepEqual(pending(paid).gates[1],pending(g).gates[1]);
  const restored=act(paid,'undo-path');
  assert.equal(balance(restored),10000);
  assert.deepEqual(pending(restored),pending(g));
  assert.deepEqual(pending(act(restored,'toll-path',0,[.8])),pending(paid));
});

test('A later Token replacement allows loading before seeing its rewards and retains the other landing',()=>{
  const g=act(start([0,.99,0]),'reveal-path');
  const changed=act(act(g,'use-path-lucky',0,[.45]),'keep-path-reroll');
  assert.ok(view(changed).gates[0].canLoad);
  assert.equal(view(changed).gates[0].options,undefined);
  const offered=act(act(changed,'load-path',0),'reveal-path');
  assert.equal(view(offered).gates[0].options.length,2);
  assert.deepEqual(pending(offered).gates[1],pending(g).gates[1]);
  assert.equal(balance(act(offered,'choose-path',4)),10000);
});

test('Shared Breached Gate stays fixed and the two Festival pairs remain private',()=>{
  const g=fixture();
  g.state.players[0].perks=['Champion’s Path','Lucky Break'];
  g.state.modifierInstances=['gate-breach','victory-road-festival'].map(modifierId=>({
    modifierId,status:'active',gymKey:'Kanto:G1',parameters:{gateId:'mastery'}
  }));
  const result=ledger.startTurn(g,{playerId:'a',expectedVersion:1,requestId:'breach'},{random:()=>.1,now});
  assert.ok(result.ok,result.reason);g.victoryRoad=result.ledger;
  assert.equal(view(g).gates.length,5);
  assert.ok(view(g).gates[4].locked);
  assert.equal(spins.execute(g,'alice',cmd(g,'use-path-lucky',12),now).ok,false);
  assert.equal(view(g).canLucky,true);
  assert.equal(root(act(act(g,'reveal-path'),'choose-path',13)).gateId,'mastery');
});
