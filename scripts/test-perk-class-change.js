'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../perk-commands'),rules=require('../perk-class-change');
const priority=require('../referee-priority'),pass=require('../referee-pass-command');
const root=require('../referee-resolution-command'),undo=require('../undo-commands');
const reload=g=>JSON.parse(JSON.stringify(g));

const wheel=require('../rebrand-acquisition');
function fixture(id){
  const s={series:'Kanto',gym:1,phaseState:{'Kanto:G1':{currentPhase:id==='imposter'?'start':'action'}},
    players:[{id:'a',siteUserId:'alex',trainerClass:'Sage',perks:[rules.names[id]],balance:1000,inventory:[]},
      {id:'b',siteUserId:'blair',trainerClass:'Ninja',perks:[],balance:2000,inventory:[]}],
    pokemonRecords:[],interactionEvents:[],gymResults:[{id:'earlier'}]};
  const g={version:1,members:[{userId:'alex',role:'owner'},{userId:'blair',role:'player'}],state:s};
  if(id==='imposter'){
    s.openingFlow={gymKey:'Kanto:G1',stage:'gym-start',metaMakerPlayerId:''};
    g.openingFlowLedger={...s.openingFlow,imposterOwners:['a'],order:['a','b']};
  }
  return g;
}
function body(g,perkId,fields={}){
  return {command:'declare-class-perk',requestId:'declare-'+g.version,playerId:'a',expectedVersion:g.version,perkId,
    ...(perkId==='imposter'?{pass:false}:{className:'Mystic',assignmentId:'legacy-perk:a:promotion'}),...fields};
}
const declare=(g,id,fields)=>reload(ok(commands.execute(g,'alex',body(g,id,fields),'now')));
const resolve=g=>{const ready=passes(g);return reload(ok(root.apply(ready,input(ready),'later')));};
const reverse=(g,d=g.undoFoundation.decisions.findLast(d=>d.status==='available'))=>reload(ok(undo.execute(g,'alex',
  {command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},'undo-time')));
function ok(r){assert.ok(r.ok,r.error);return r.game;}
function pending(g){return g.state.interactionEvents.find(e=>e.status==='open'&&e.sourceType==='perk-activation');}
function input(g){
  const event=pending(g),step=priority.currentInteractionPromptStep(event);
  return {activityId:event.id,promptId:step.id,playerId:step.actorPlayerId,requestId:'decision-'+g.version,expectedVersion:g.version};
}
function passes(g){
  for(let i=0;i<5;i++){
    const event=pending(g),step=priority.currentInteractionPromptStep(event),p=priority.ensureInteractionPromptPriority(event,step,g.state);
    if(p.complete)return g;
    g=ok(pass.apply(g,{...input(g),playerId:p.currentPriorityPlayerId}));
  }
  throw Error('Priority did not advance.');
}

for(const id of ['imposter','promotion'])test(id+' authenticates and serializes the free declaration, retries and exact undo',()=>{
  const g=fixture(id);
  const cmd=body(g,id);
  assert.equal(commands.execute(g,'blair',cmd,'now').status,403);
  assert.equal(commands.execute(g,'alex',{...cmd,targetPlayerId:'b'},'now').ok,false);
  const opened=declare(g,id);
  assert.equal(commands.execute(opened,'alex',cmd,'now').duplicate,true);
  assert.equal(commands.execute(opened,'alex',body(opened,id),'now').ok,false);
  assert.equal(require('../perk-save-guard').snapshotConflict(g,opened.state).includes('declaration'),true);
  assert.equal(opened.state.players[0].perks.length,id==='imposter'?1:0);
  assert.equal(root.apply(opened,input(opened),'then').ok,false);
  const restored=reverse(opened);
  assert.deepEqual(restored.state.players,g.state.players);
  assert.deepEqual(restored.state.interactionEvents,[]);
  assert.equal(commands.execute(restored,'alex',cmd,'now').duplicate,true);
});
test('Promotion bypasses random modifiers, opens a required acquisition and reverses before choice',()=>{
  const g=fixture('promotion');
  g.state.players[0].perks.push('Career Counselor','Lucky Break');
  const done=resolve(declare(g,'promotion'));
  const s=done.state;
  assert.equal(s.players[0].trainerClass,'Mystic');
  assert.equal(s.classAcquisitions[0].status,'awaiting-on-obtain');
  assert.equal(s.classAcquisitions[0].rolls.length,1);
  assert.equal(s.players[0].balance,1000);
  assert.deepEqual(s.gymResults,g.state.gymResults);
  const undone=reverse(done);
  assert.equal(undone.state.players[0].trainerClass,'Sage');
  assert.equal(undone.state.classAcquisitions?.length||0,0);
  assert.equal(Object.keys(undone.rebrandOrigins).length,0);
});
test('Imposter pass closes only this opportunity and supports undo',()=>{
  const g=fixture('imposter'),done=declare(g,'imposter',{pass:true});
  assert.equal(rules.pending(done),'');
  assert.equal(rules.pending(reverse(done)),'a');
  g.openingFlowLedger.imposterOwners=[];
  assert.equal(commands.execute(g,'alex',body(g,'imposter'),'now').ok,false);
});
test('Imposter saves the owner wheel, retains the roll and changes Class once',t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const g=fixture('imposter'),opened=resolve(declare(g,'imposter'));
  const sessionId=opened.state.classAcquisitions[0].id;
  assert.equal(rules.pending(opened),'');
  const cmd=(g,command)=>({sessionId,command,playerId:'a',requestId:command,expectedVersion:g.version});
  const roll=cmd(opened,'roll');
  const rolled=reload(ok(wheel.execute(opened,'alex',roll)));
  const result=rolled.state.classAcquisitions[0].rolls[0].result;
  assert.ok(result&&!['Ninja','Sage'].includes(result));
  assert.equal(wheel.execute(rolled,'alex',roll).duplicate,true);
  const done=reload(ok(wheel.execute(rolled,'alex',cmd(rolled,'lock'))));
  assert.equal(done.state.players[0].trainerClass,result);
  assert.deepEqual(done.state.players[0].perks,['Imposter']);
  assert.equal(done.state.players[0].balance,1000);
  assert.equal(rules.pending(done),'');
  assert.equal(done.state.classChangeRecords.length,1);
});

for(const id of ['promotion','imposter']){
  test(id+' rejects Class locks and empty wheels without spending',()=>{
    for(const lock of [false,true]){
      const g=fixture(id);
      if(lock)g.state.classStateByPlayerId={a:{classLock:{status:'active'}}};
      else for(const trainerClass of wheel.classes)g.state.players.push({id:'reserve-'+trainerClass,trainerClass});
      const before=structuredClone(g);
      assert.equal(commands.execute(g,'alex',body(g,id),'now').ok,false);
      assert.deepEqual(g,before);
      assert.deepEqual(rules.view(g,['a']),{gymKey:'Kanto:G1',owner:'',promotions:[]});
    }
  });
  for(const response of ['immunity','teleport'])test(id+' handles '+response+' without reopening the use',()=>{
    let g=declare(fixture(id),id);
    g.state.players[1].inventory=[{id:'item',type:'TOKEN',tokenDefinitionId:response,name:response}];
    g=ok(pass.apply(g,{...input(g),playerId:'a'}));
    g=ok(require('../referee-response-command').apply(g,{...input(g),playerId:'b',inventoryRecordId:'item'},'now'));
    g=passes(g);g=reload(ok(require('../referee-response-resolution').apply(g,input(g),'now')));
    assert.equal(g.state.players[0].trainerClass,'Sage');
    assert.equal(g.state.players[0].perks.length,id==='imposter'?1:0);
    assert.equal(g.state.classAcquisitions?.length||0,0);
    assert.equal(commands.execute(g,'alex',body(g,id),'later').ok,false);
    if(response==='immunity')return assert.equal(g.state.interactionEvents[0].resolution,'negated');
    assert.equal(g.state.interactionEvents[0].resolution,'delayed');
    g.state.gym=2;g.state.phaseState['Kanto:G2']={...g.state.phaseState['Kanto:G1']};
    require('../referee-teleport').settle(g,{log:[],statuses:[]},'next');
    assert.ok(pending(g)?.payload.teleportReturn);
    g=resolve(g);
    assert.equal(g.state.classAcquisitions[0].status,id==='imposter'?'awaiting-roll':'awaiting-on-obtain');
  });
}
test('Promotion offers only legal Classes privately, checks eligibility again at confirmation and resolution',()=>{
  const g=fixture('promotion');
  assert.deepEqual(rules.view(g,['b']).promotions,[]);
  const [{choices}]=rules.view(g,['a']).promotions;
  assert.ok(!choices.includes('Sage')&&!choices.includes('Ninja')&&choices.includes('Mystic'));
  for(const className of ['Sage','Ninja','Unknown'])assert.equal(commands.execute(g,'alex',body(g,'promotion',{className}),'then').ok,false);
  const confirmed=declare(g,'promotion');
  confirmed.state.players[1].trainerClass='Mystic';
  const done=resolve(confirmed);
  assert.equal(done.state.players[0].trainerClass,'Sage');
  assert.equal(done.state.players[0].perks.length,0);
});
test('Promotion uses ordinary windows including Shopping and preserves completed battles',()=>{
  for(const [currentPhase,flowState,legal] of [['battle','teamBuild',true],['shop','shopping',true],['battle','sabotage',false],
    ['battle-results','victoryRoad',false],['shop','endGym',false]]){
    const g=fixture('promotion'),s=g.state;
    s.phaseState['Kanto:G1']={currentPhase,flowState,...(flowState==='teamBuild'?{battlePhase:{substep:'teamPreparation'}}:{})};
    if(currentPhase==='shop')g.serverLockedTeams={'Kanto:G1':['a','b']};
    s.battleRecords=[{id:'settled',winnerId:'a'}];
    if(!legal){assert.equal(commands.execute(g,'alex',body(g,'promotion'),'start').ok,false,flowState);continue;}
    const done=resolve(declare(g,'promotion',{className:'Fisherman'}));
    assert.equal(done.state.players[0].trainerClass,'Fisherman');
    assert.deepEqual(done.state.battleRecords,s.battleRecords);
    assert.deepEqual(done.state.gymResults,s.gymResults);
    assert.deepEqual(done.serverLockedTeams,g.serverLockedTeams);
  }
});
test('Classless Gym defers Promotion and preserves its acquisition choice',()=>{
  const g=fixture('promotion'),modifier={id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G1',status:'active'};
  g.state.modifierInstances=[modifier];
  const done=resolve(declare(g,'promotion')),session=done.state.classAcquisitions[0];
  assert.equal(session.deferredAcquisition.status,'pending');
  assert.ok(!done.state.interactionEvents.some(e=>e.id===session.id));
  const expired={...modifier,status:'expired'};
  done.state.modifierInstances=[expired];
  require('../modifier-classless').resume(done,{modifiers:[{id:modifier.id,before:modifier,after:expired}]},'end');
  assert.equal(session.status,'awaiting-on-obtain');
});
test('Promotion retains Professor starters after resolution undo and replay',()=>{
  const g=fixture('promotion');
  const choices=game=>game.state.pokemonRecords.map(p=>p.name);
  const done=resolve(declare(g,'promotion',{className:'Professor'}));
  assert.equal(choices(done).length,3);
  const back=reverse(done);
  assert.equal(back.state.pokemonRecords.length,0);
  assert.deepEqual(choices(resolve(back)),choices(done));
});
test('Promotion preserves prior Stance Swap use when acquiring Snowboarder Skier',()=>{
  const g=fixture('promotion');
  g.undoFoundation={decisions:[{id:'stance',type:'undoStance',ability:'stance-swap',playerId:'a',status:'available',series:'Kanto',gym:1}],requests:[],receipts:[]};
  let done=resolve(declare(g,'promotion',{className:'Snowboarder Skier'}));
  done=reload(ok(wheel.execute(done,'alex',{sessionId:done.state.classAcquisitions[0].id,command:'choose-stance',
    playerId:'a',stance:'Skier',requestId:'stance',expectedVersion:done.version})));
  assert.equal(require('../class-stance').swapUsed(done,'a'),true);
});
test('Imposter gives the owner Career Counselor and Lucky Break before Token Rerolls',()=>{
  const g=fixture('imposter');
  g.state.players[0].perks.push('Career Counselor','Lucky Break');
  g.state.players[0].inventory=[{id:'reroll',type:'TOKEN',name:'Reroll Token',tokenDefinitionId:'reroll-token'}];
  let next=resolve(declare(g,'imposter'));
  const session=()=>next.state.classAcquisitions[0];
  const run=(command,fields={})=>{
    const cmd={command,requestId:command+next.version,sessionId:session().id,playerId:'a',expectedVersion:next.version,...fields};
    next=reload(ok(wheel.execute(next,'alex',cmd,'now')));
  };
  run('roll');
  const view=require('../class-owner-choice-view').view;
  assert.equal(view(next,'alex').choices[0].options.length,2);
  assert.equal(view(next,'blair').choices.length,0);
  const rollId=session().rolls[0].id;
  run('use-lucky-break',{rollId,optionIndex:0});
  run('choose-lucky-break',{rollId,optionIndex:1});
  run('choose-career',{rollId,optionIndex:0});
  assert.equal(require('../perk-lucky-break').availableForPlayer(next.state,'a'),false);
  run('reroll',{tokenId:'reroll'});
  next=require('./referee-response-fixture').passAll(next);
  const e=next.state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token');
  next=reload(ok(root.apply(next,{requestId:'reroll-result',expectedVersion:next.version,activityId:e.id,promptId:'event:'+e.id,playerId:'a'})));
  assert.equal(session().rolls.length,2);
  assert.ok(!view(next,'alex').choices[0].canReroll);
  assert.equal(next.state.players[0].inventory.length,0);
});

test('Imposter renews at the next opening with no banked pass and waits for mandatory choices',()=>{
  const g=declare(fixture('imposter'),'imposter',{pass:true});
  assert.equal(rules.pending(g),'');
  g.state.gym=2;
  g.state.phaseState['Kanto:G2']={currentPhase:'start'};
  assert.equal(rules.pending(g),'');
  g.openingFlowLedger.gymKey=g.state.openingFlow.gymKey='Kanto:G2';
  g.state.openingFlow.metaMakerPlayerId='b';
  assert.equal(rules.view(g,['a']).owner,'');
  assert.equal(commands.execute(g,'alex',body(g,'imposter'),'now').ok,false);
  g.state.openingFlow.metaMakerPlayerId='';
  assert.equal(rules.view(g,['a']).owner,'a');
  const next=declare(g,'imposter',{pass:true});
  assert.equal(rules.pending(next),'');
  assert.equal(commands.execute(next,'alex',body(next,'imposter'),'now').ok,false);
});
test('Promotion spends and restores a saved Crystal assignment, Class loss and acquisition inventory in order',()=>{
  const g=fixture('promotion');
  const grant={playerId:'a',id:'crystal',perkId:'promotion',perkName:'Promotion',tier:'A',status:'active',usesRemaining:1,sourceRollId:'reward'};
  g.state.perkSystem={assignments:[grant]};
  require('../class-change').finalize(g,'a','Rocket Grunt',{id:'old',sourceEventId:'old',targetPlayerId:'a'},
    {sourceEventId:'old',phase:'action',now:'earlier'});
  g.state.players[1].inventory.push(g.state.players[0].inventory.pop());
  const before=reload(g.state.players);
  const declared=declare(g,'promotion',{assignmentId:'crystal',className:'Firebreather'});
  assert.equal(declared.state.perkSystem.assignments[0].status,'consumed');
  assert.equal(declared.state.perkSystem.assignments[0].usesRemaining,0);
  const done=resolve(declared);
  assert.equal(done.state.players[1].inventory.length,0);
  assert.ok(done.state.players[0].inventory.some(i=>i.name.toLowerCase()==='will-o-wisp'));
  assert.deepEqual(g.state.players,before);
  let back=reverse(done);
  assert.deepEqual(back.state.players,declared.state.players);
  for(const decision of back.undoFoundation.decisions.slice().reverse()){
    if(decision.status==='available')back=reverse(back,decision);
  }
  assert.deepEqual(back.state.players,before);
  assert.deepEqual(back.state.perkSystem.assignments,[grant]);
});
