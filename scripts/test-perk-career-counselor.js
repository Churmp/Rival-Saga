'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const wheel=require('../rebrand-acquisition'),view=require('../class-owner-choice-view').view;
const rules=require('../perk-career-counselor'),undo=require('../undo-commands');
const now='2026-12-27T20:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function fixture({self=false,owner='b'}={}){
  const event={id:'root',status:'resolved',actorPlayerId:'a',payload:{tokenId:self?'class-change':'rebrand',
    consumptionRecordId:'spent',targetPlayerId:self?'a':'b'}};
  const game={version:1,members:[{userId:'actor',role:'owner'},{userId:'target',role:'player'}],
    refereeDeclarationReceipts:{root:{identity:JSON.stringify([event.id,'spent','a'])}},
    state:{series:'Kanto',gym:3,currentPhase:'shop',phaseState:{'Kanto:G3':{currentPhase:'shop',flowState:'shopping'}},
      players:[{id:'a',name:'Blair',siteUserId:'actor',trainerClass:'Sage',balance:5000,
        inventory:[{id:'reroll',type:'TOKEN',name:'Reroll Token',tokenDefinitionId:'reroll-token'}]},
        {id:'b',name:'Alex',siteUserId:'target',trainerClass:'Youngster',balance:5000,inventory:[]}],
      perkSystem:{assignments:[{id:'c',playerId:owner,perkId:'career-counselor',status:'active'}]},
      interactionEvents:[event],lingeringStatuses:[],log:[]}};
  return wheel.open(game,event,now).game;
}
const current=g=>g.state.classAcquisitions[0];
function command(g,command,extra={}){
  return {command,playerId:'a',sessionId:current(g).id,requestId:command+'-'+g.version,expectedVersion:g.version,...extra};
}
function ok(r){assert.ok(r.ok,r.error||r.reason);return reload(r.game);}
function run(g,cmd,user='actor'){
  const next=ok(wheel.execute(g,user,cmd,now));
  assert.ok(wheel.execute(next,user,cmd,now).duplicate);
  return next;
}
function pick(g,index=0){
  return command(g,'choose-career',{playerId:current(g).targetPlayerId,rollId:current(g).rolls.at(-1).id,optionIndex:index});
}
function reverse(g,verb='undo'){
  return ok(undo.execute(g,'actor',{command:verb,decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,requestId:'undo-'+g.version,expectedVersion:g.version},now));
}
test('Career Counselor separates recipient choice from Rebrand control, persists private options and undoes selection',()=>{
  let g=fixture();
  g=run(g,command(g,'roll'));
  const s=current(g),choice=view(g,'target').choices[0];
  assert.equal(choice.options.length,2);
  assert.equal(new Set(choice.options).size,2);
  assert.ok(choice.options.every(name=>wheel.eligible(g.state,'b').includes(name)));
  assert.equal(s.rolls[0].result,'');
  assert.equal(g.state.players[1].trainerClass,'Youngster');
  assert.deepEqual(view(g,'actor').choices,[]);
  assert.equal(g.state.interactionEvents.find(e=>e.id===s.id).situation.actingPlayerId,'b');
  for(const cmd of [command(g,'lock'),command(g,'free-roll'),command(g,'reroll',{tokenId:'reroll'}),pick(g),{...pick(g),playerId:'a'}])
    assert.equal(wheel.execute(g,'actor',cmd,now).ok,false);
  for(const patch of [{optionIndex:2},{optionIndex:'0'},{rollId:'expired'},{expectedVersion:-1}])
    assert.equal(wheel.execute(g,'target',{...pick(g),...patch},now).ok,false);
  const forged=reload(g.state);forged.classAcquisitions[0].rolls[0].result=choice.options[1];
  assert.ok(require('../rebrand-save-guard').snapshotConflict(g,forged));
  const selected=run(g,pick(g,1),'target');
  assert.equal(current(selected).rolls[0].result,choice.options[1]);
  assert.equal(selected.state.interactionEvents.find(e=>e.id===s.id).situation.actingPlayerId,'a');
  assert.equal(wheel.execute(selected,'target',pick(g),now).status,409);
  assert.equal(wheel.execute(selected,'target',command(selected,'lock',{playerId:'b'}),now).ok,false);
  assert.equal(wheel.execute(selected,'target',command(selected,'reroll',{playerId:'b',tokenId:'reroll'}),now).ok,false);
  g=reverse(selected);
  assert.deepEqual(view(g,'target').choices,[choice]);
  g=reverse(g);
  g=run(g,command(g,'roll'));
  assert.deepEqual(view(g,'target').choices[0].options,choice.options);
  assert.equal(wheel.execute(g,'target',{...pick(g),rollId:choice.rollId},now).ok,false);
});
test('Career Counselor grants no control to the Rebrand user who owns the Perk instead',()=>{
  const g=fixture({owner:'a'}),rolled=run(g,command(g,'roll'));
  assert.ok(current(rolled).rolls[0].result);
  assert.deepEqual(view(rolled,'actor').choices,[]);
});
test('Class Change applies only the chosen Class on confirmation with normal acquisition and reversal',t=>{
  const original=fixture({self:true,owner:'a'});
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  let g=run(original,command(original,'roll'));
  const choice=view(g,'actor').choices[0];
  assert.equal(choice.options[0],'Fisherman');
  g=run(g,pick(g));
  assert.equal(g.state.players[0].trainerClass,'Sage');
  g=run(g,command(g,'lock'));
  assert.equal(g.state.players[0].trainerClass,'Fisherman');
  assert.equal(current(g).status,'completed');
  g=reverse(g);
  assert.equal(g.state.players[0].trainerClass,'Sage');
  assert.equal(current(g).rolls[0].result,'Fisherman');
});
for(const luckyUse of [false,true])test('the pre-Gym host can roll but the recipient must pick before free reroll or lock'+(luckyUse?' with Lucky Break':''),()=>{
  const g=fixture().state;
  g.gym=1;g.currentPhase='start';g.phaseState={};g.interactionEvents=[];g.classAcquisitions=[];
  g.players[1].trainerClass='';g.players[0].trainerClass='';g.players[0].siteUserId='trainer';g.perkSystem.assignments[0].playerId='a';
  if(luckyUse)g.perkSystem.assignments.push({id:'lucky',playerId:'a',perkId:'lucky-break',status:'active'});
  const base={version:1,members:[{userId:'actor',role:'owner'},{userId:'trainer',role:'player'}],state:g};
  let game=ok(require('../class-window-commands').execute(base,'actor',{command:'start',gymKey:'Kanto:G1',expectedVersion:1,requestId:'open'},now));
  game=run(game,command(game,'roll',{hostDecision:true}));
  assert.equal(wheel.execute(game,'actor',pick(game),now).status,403);
  game=run(game,pick(game),'trainer');
  const initial=current(game).rolls[0].result;
  game=run(game,command(game,'free-roll',{hostDecision:true}));
  assert.equal(game.state.classWindow.freeAvailable,false);
  assert.equal(view(game,'trainer').choices[0].options.includes(initial),false);
  assert.equal(wheel.execute(game,'actor',command(game,'lock'),now).ok,false);
  if(luckyUse){
    const choice=()=>view(game,'trainer').choices[0];
    const step=(verb,index)=>({...pick(game,index),command:verb+'-lucky-break'});
    assert.ok(choice().canReroll);
    assert.equal(wheel.execute(game,'actor',step('use',0),now).status,403);
    game=run(game,step('use',0),'trainer');
    assert.ok(!choice().options.includes(initial));
    game=run(game,step('choose',1),'trainer');
    game=run(game,pick(game),'trainer');
    assert.equal(available(game,'a'),false);
    game=reverse(reverse(reverse(game)));
  }
  const back=reverse(game);
  assert.equal(back.state.classWindow.freeAvailable,true);
  assert.equal(current(back).rolls[0].result,initial);
});
test('a successful Rebrand Reroll spends Blair’s Token and gives Alex a new private choice before confirmation',()=>{
  let g=fixture();
  g=run(g,command(g,'roll'));
  const original=pick(g);
  g=run(g,original,'target');
  const selected=current(g).rolls[0].result;
  g=run(g,command(g,'reroll',{tokenId:'reroll'}));
  g=require('./referee-response-fixture').passAll(g);
  const e=g.state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token');
  g=ok(require('../referee-resolution-command').apply(g,{requestId:'settle',expectedVersion:g.version,activityId:e.id,promptId:'event:'+e.id,playerId:'a'}));
  assert.equal(g.state.players[0].inventory.length,0);
  assert.equal(current(g).rolls.length,2);
  assert.ok(rules.pending(current(g)));
  const pair=view(g,'target').choices[0];
  assert.equal(pair.options.length,2);
  assert.deepEqual(view(g,'actor').choices,[]);
  assert.equal(wheel.execute(g,'target',{...pick(g),rollId:original.rollId},now).ok,false);
  g=run(g,pick(g,1),'target');
  assert.equal(current(g).rolls[1].result,pair.options[1]);
  g=reverse(g);
  assert.deepEqual(view(g,'target').choices[0],pair);
  g=reverse(g,'undo-referee-use');
  assert.equal(current(g).rolls.length,1);
  assert.equal(current(g).rolls[0].result,selected);
  assert.equal(g.state.players[0].inventory.length,1);
  g=run(g,command(g,'reroll',{tokenId:'reroll'}));
  g=require('./referee-response-fixture').passAll(g);
  const replay=g.state.interactionEvents.find(e=>e.status==='open'&&e.payload?.tokenId==='reroll-token');
  g=ok(require('../referee-resolution-command').apply(g,{requestId:'again',expectedVersion:g.version,activityId:replay.id,promptId:'event:'+replay.id,playerId:'a'}));
  const restored=view(g,'target').choices[0];
  assert.deepEqual(restored.options,pair.options);
  assert.notEqual(restored.rollId,pair.rollId);
  assert.equal(g.state.players[0].inventory.length,0);
});
for(const luckyUse of [false,true])test('negation spends the Reroll Token without reopening the Career Counselor choice'+(luckyUse?' or Lucky Break':''),()=>{
  let game=luckyUse?luckyGame(true):fixture();
  game.state.players[1].inventory.push({id:'immunity',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
  game=run(game,command(game,'roll'));
  if(luckyUse){
    game=run(game,lucky(game,'use'),'target');
    game=run(game,lucky(game,'choose',1),'target');
  }
  game=run(game,pick(game),'target');
  const original=reload(current(game).rolls);
  game=run(game,command(game,'reroll',{tokenId:'reroll'}));
  const id=game.state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token').id,priority=require('../referee-priority');
  function respond(playerId,inventoryRecordId){
   for(let i=0;i<5;i++){
    const e=game.state.interactionEvents.find(e=>e.id===id),step=priority.currentInteractionPromptStep(e),turn=priority.ensureInteractionPromptPriority(e,step,game.state);
    const input={requestId:'response-'+game.version,expectedVersion:game.version,activityId:id,promptId:step.id,playerId:turn.currentPriorityPlayerId};
    const result=turn.currentPriorityPlayerId===playerId?require('../referee-response-command').apply(game,{...input,inventoryRecordId}):require('../referee-pass-command').apply(game,input);
    assert.equal(result.ok,true,result.error);game=result.game;if(turn.currentPriorityPlayerId===playerId)return;
   }throw Error('No response turn');
  }
  respond('b','immunity');
  game=JSON.parse(JSON.stringify(game));
  for(let i=0;i<6&&game.state.interactionEvents.find(e=>e.id===id).status==='open';i++){
   game=require('./referee-response-fixture').passAll(game);
   const result=require('../referee-auto-resolution').advance(game,id);assert.equal(result.error,undefined,result.error);game=result.game;
  }
  assert.equal(game.state.interactionEvents.find(e=>e.id===id).resolution,'negated');
  assert.deepEqual(current(game).rolls,original);
  if(luckyUse)assert.equal(available(game),false);
  assert.equal(game.state.players[0].inventory.length,0);
  assert.deepEqual(view(game,'target').choices,[]);
});
test('suppressed and replaced Career Counselor assignments leave the ordinary roll intact',()=>{
  for(const suppress of [true,false]){
    let g=fixture();
    if(suppress)g.state.lingeringStatuses.push({id:'wave',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,
      targetPlayerId:'b',payload:{suppressedSystem:'perks'}});
    else g.state.perkSystem.assignments[0].status='replaced';
    g=run(g,command(g,'roll'));
    assert.ok(current(g).rolls[0].result);
    assert.deepEqual(view(g,'target').choices,[]);
  }
});
test('one eligible Class produces exactly one option and never repeats an occupied Class',()=>{
  let g=fixture();
  const [last,...others]=wheel.eligible(g.state,'b');
  g.state.players.push(...others.map((trainerClass,i)=>({id:'extra-'+i,trainerClass})));
  g=run(g,command(g,'roll'));
  assert.deepEqual(view(g,'target').choices[0].options,[last]);
  assert.equal(wheel.execute(g,'target',pick(g,1),now).ok,false);
  g=run(g,pick(g),'target');
  assert.equal(current(g).rolls[0].result,last);
});

function luckyGame(pair=false){
  const g=fixture();
  const perks=g.state.perkSystem.assignments;
  if(!pair)perks.length=0;
  for(const id of ['a','b'])perks.push({id:'luck-'+id,playerId:id,perkId:'lucky-break',status:'active'});
  return g;
}
const available=(g,id='b')=>require('../perk-lucky-break').availableForPlayer(g.state,id);
const offer=g=>view(g,'target').choices[0];
const lucky=(g,type,index=0)=>command(g,type+'-lucky-break',{playerId:'b',rollId:current(g).rolls.at(-1).id,optionIndex:index});
function tokenRoll(g){
  g=run(g,command(g,'reroll',{tokenId:'reroll'}));
  g=require('./referee-response-fixture').passAll(g);
  const e=g.state.interactionEvents.find(e=>e.status==='open'&&e.payload?.tokenId==='reroll-token');
  return ok(require('../referee-resolution-command').apply(g,{requestId:'resolve-'+g.version,expectedVersion:g.version,activityId:e.id,promptId:'event:'+e.id,playerId:'a'}));
}
for(const keep of [true,false])test('Lucky Break · only Alex controls the private Rebrand comparison · keep original '+keep,t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  let g=luckyGame();
  g=run(g,command(g,'roll'));
  const first=offer(g),use=lucky(g,'use');
  assert.equal(first.canReroll,true);
  assert.equal(first.options.length,1);
  assert.deepEqual(view(g,'actor').choices,[]);
  assert.equal(current(g).rolls[0].result,'');
  assert.equal(g.state.interactionEvents.find(e=>e.id===current(g).id).situation.actingPlayerId,'b');
  for(const attempt of [use,{...use,playerId:'a'},command(g,'lock'),command(g,'reroll',{tokenId:'reroll'})])
    assert.equal(wheel.execute(g,'actor',attempt,now).ok,false);
  for(const patch of [{rollId:'stale'},{expectedVersion:-1},{optionIndex:1},{optionIndex:'0'},{tokenId:'reroll'},{hostDecision:true}]){
    assert.equal(wheel.execute(g,'target',{...use,...patch},now).ok,false);
  }
  g=run(g,use,'target');
  const compare=offer(g);
  assert.equal(compare.options[0],first.options[0]);
  assert.equal(new Set(compare.options).size,2);
  assert.equal(available(g),false);assert.ok(available(g,'a'));
  assert.deepEqual(view(g,'actor').choices,[]);
  assert.equal(JSON.stringify(g.state).includes(compare.options[1]),false);
  assert.equal(wheel.execute(g,'target',lucky(g,'pass'),now).ok,false);
  assert.equal(wheel.execute(g,'target',pick(g),now).ok,false);
  assert.equal(wheel.execute(g,'target',{...use,optionIndex:1},now).ok,false);
  assert.equal(wheel.execute(g,'actor',command(g,'lock'),now).ok,false);
  assert.equal(wheel.execute(g,'actor',command(g,'reroll',{tokenId:'reroll'}),now).ok,false);
  g=run(g,lucky(g,'choose',keep?0:1),'target');
  assert.equal(available(g),false);
  assert.equal(g.state.players[1].trainerClass,'Youngster');
  assert.equal(current(g).rolls[0].result,compare.options[keep?0:1]);
  assert.equal(g.state.interactionEvents.find(e=>e.id===current(g).id).situation.actingPlayerId,'a');
  assert.equal(wheel.execute(g,'target',command(g,'lock',{playerId:'b'}),now).ok,false);
  assert.equal(wheel.execute(g,'target',command(g,'reroll',{playerId:'b',tokenId:'reroll'}),now).ok,false);
  const locked=run(g,command(g,'lock'));
  assert.equal(locked.state.players[1].trainerClass,compare.options[keep?0:1]);
  assert.equal(available(locked),false);
  assert.ok(available(locked,'a'));
  assert.equal(locked.state.players[0].inventory[0].id,'reroll');
  const afterToken=tokenRoll(g);
  assert.equal(afterToken.state.players[0].inventory.length,0);
  assert.equal(offer(afterToken),undefined);
  assert.ok(current(afterToken).rolls[1].result);
  g=reverse(g);
  assert.deepEqual(offer(g),compare);
  g=reverse(g);assert.deepEqual(offer(g),first);assert.ok(available(g));
  g=reverse(g);g=run(g,command(g,'roll'));assert.deepEqual(offer(g).options,first.options);
  g=run(g,lucky(g,'use'),'target');assert.deepEqual(offer(g).options,compare.options);
});
test('Lucky Break · pass leaves the use for the recipient after Blair’s paid reroll, with exact correction',()=>{
  let g=luckyGame();g=run(g,command(g,'roll'));
  const original=offer(g);
  g=run(g,lucky(g,'pass'),'target');
  assert.equal(current(g).rolls[0].result,original.options[0]);assert.ok(available(g));
  g=tokenRoll(g);
  const newer=offer(g);
  assert.ok(newer.canReroll);
  assert.equal(wheel.execute(g,'target',{...lucky(g,'use'),rollId:original.rollId},now).ok,false);
  g=run(g,lucky(g,'use'),'target');
  const comparison=offer(g);
  g=run(g,lucky(g,'choose',1),'target');
  g=reverse(reverse(g));
  assert.deepEqual(offer(g),newer);
  g=reverse(g,'undo-referee-use');
  assert.equal(g.state.players[0].inventory[0].id,'reroll');
  g=tokenRoll(g);g=run(g,lucky(g,'use'),'target');
  assert.deepEqual(offer(g).options,comparison.options);
});
test('Lucky Break · Career Counselor replaces one Class, preserves the other and grants nothing early',()=>{
  let g=luckyGame(true);g=run(g,command(g,'roll'));
  const first=offer(g);
  assert.equal(first.kind,'career-counselor');
  assert.ok(first.canReroll);
  const passed=run(g,pick(g),'target');
  assert.ok(available(passed));
  assert.equal(current(passed).rolls[0].result,first.options[0]);
  g=run(g,lucky(g,'use',1),'target');
  const compare=offer(g);
  assert.equal(compare.other,first.options[0]);assert.equal(compare.options[0],first.options[1]);
  assert.ok(!first.options.includes(compare.options[1]));
  assert.equal(wheel.execute(g,'target',pick(g),'now').ok,false);
  const before=reverse(g),retry=run(before,lucky(before,'use',0),'target');
  assert.equal(offer(retry).options[1],compare.options[1]);
  g=run(g,lucky(g,'choose',1),'target');
  assert.deepEqual(offer(g).options,[first.options[0],compare.options[1]]);
  assert.equal(current(g).rolls[0].result,'');
  assert.equal(wheel.execute(g,'target',lucky(g,'use'),'now').ok,false);
  assert.equal(wheel.execute(g,'actor',command(g,'lock'),'now').ok,false);
  g=run(g,pick(g,0),'target');
  assert.equal(current(g).rolls[0].result,first.options[0]);
  assert.equal(available(g),false);
  assert.equal(g.state.players[1].trainerClass,'Youngster');
  g=tokenRoll(g);
  assert.equal(offer(g).kind,'career-counselor');
  assert.equal(offer(g).canReroll,undefined);
});
test('Lucky Break · Route and Class uses share the recipient allowance and respect suppression and shortfalls',()=>{
  const onlyBlair=luckyGame();
  onlyBlair.state.perkSystem.assignments.pop();
  assert.ok(current(run(onlyBlair,command(onlyBlair,'roll'))).rolls[0].result);
  for(const field of ['encounterResults','pendingEncounterOpportunities']){
    const g=luckyGame();
    g.state.v2={routeEncounterBySeriesId:{Kanto:{routes:[{[field]:[{playerId:'b',luckyBreak:{series:'Kanto',gym:3}}]}]}}};
    assert.ok(current(run(g,command(g,'roll'))).rolls[0].result);
    g.state.gym++;assert.ok(available(g));
  }
  const blocked=luckyGame();
  blocked.state.lingeringStatuses=[{id:'wave',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,
    targetPlayerId:'b',payload:{suppressedSystem:'perks'}}];
  assert.ok(current(run(blocked,command(blocked,'roll'))).rolls[0].result);
  const scarce=luckyGame();
  wheel.eligible(scarce.state,'b').slice(1).forEach((name,i)=>scarce.state.players.push({id:'taken'+i,trainerClass:name}));
  assert.ok(current(run(scarce,command(scarce,'roll'))).rolls[0].result);
});
