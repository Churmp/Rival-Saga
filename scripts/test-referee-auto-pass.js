'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {controller,optionalResponse}=require('../assets/referee-auto-pass');

function prompt() {
  return {type:'control-token-pending',responsesAllowed:true,currentPriorityPlayerId:'gold',
    waitingOnPlayerIds:['gold'],availableActions:['useResponse','pass'],currentPromptId:'event:root',
    currentPromptStep:{id:'event:root'},currentPendingEventId:'root',
    pendingEvent:{id:'root',status:'open',payload:{declarationStage:'confirmed'}}};
}

test('Only explicit optional response windows qualify, regardless of response inventory',()=>{
  assert.equal(optionalResponse(prompt(),'gold'),true);
  assert.equal(optionalResponse({...prompt(),availableActions:['pass']},'gold'),true);
  assert.equal(optionalResponse(prompt(),'red'),false);
  for (const override of [{priorityComplete:true},{currentPromptId:'old'},{currentPendingEventId:'old'},
    {responsesAllowed:false},{waitingOnPlayerIds:[]},{availableActions:['acceptResult']},{resultSession:{}},
    ...['insurance-choice','ballot','required-choice','pokemon-result-pending','manual-event-pending','unknown'].map(type=>({type}))])
    assert.equal(optionalResponse({...prompt(),...override},'gold'),false);
  for (const field of ['guardianPending','insurancePending','presencePending','massPaymentOwner',
    'paydayRedirect','requiredChoiceText','waiverPending','backupSavePending','protocolPending']) {
    const p=prompt();
    p.pendingEvent.payload[field]={};
    assert.equal(optionalResponse(p,'gold'),false,field);
  }
  const p=prompt();
  p.pendingEvent.payload.declarationStage='provisional';
  assert.equal(optionalResponse(p,'gold'),false);
});

function harness() {
  const state={identity:'room-seat-user',key:'root',version:1,command:{promptId:'root'}};
  const timers=new Set(), sent=[];
  const ui={};
  const timing=controller({
    read:()=>({...state}),paint:view=>Object.assign(ui,view),
    schedule:(cb,ms)=>{assert.equal(ms,1500);timers.add(cb);return cb;},
    cancel:cb=>timers.delete(cb),
    async send(command,guard) {
      await Promise.resolve();
      if (!guard(state.version)) return;
      if (state.reject) throw Error('stale');
      sent.push(command.promptId);
      state.key='';
    }
  });
  function run() {
    const [fn]=timers;
    timers.delete(fn);
    return fn();
  }
  return {state,ui,timers,timing,sent,run};
}

test('Ask default, quick toggles, overlapping holds and cancellation during save',async()=>{
  const {timing,timers,run,sent,ui}=harness();
  timing.update();
  assert.equal(timers.size,0);
  timing.toggle();
  const [old]=timers;
  timing.toggle();
  timing.toggle();
  await old();
  assert.equal(timers.size,1);
  timing.hold('KeyP',true);
  timing.hold(5,true);
  timing.hold('KeyP',false);
  assert.equal(ui.paused,true);
  assert.equal(timers.size,0);
  timing.hold(5,false);
  const pending=run();
  timing.stop();
  await pending;
  assert.deepEqual(sent,[]);
  assert.equal(ui.enabled,false);
});

test('Identity loss cancels and stale versions always get a full new window',async()=>{
  const {timing,state,sent,timers,run}=harness();
  timing.toggle();
  const pending=run();
  state.version++;
  await pending;
  assert.equal(timers.size,1);
  state.identity='other';
  await run();
  assert.equal(timing.active(),false);
  assert.deepEqual(sent,[]);
});

test('Nested priority supersedes old timer, later rounds pass once, restored prompt stays manual',async()=>{
  const {timing,state,ui,sent,timers,run}=harness();
  timing.toggle();
  const [old]=timers;
  state.key='nested';
  state.command={promptId:state.key};
  timing.update();
  await old();
  assert.deepEqual(sent,[]);
  await run();
  state.key='next';
  state.command={promptId:state.key};
  timing.update();
  await run();
  assert.deepEqual(sent,['nested','next']);
  state.key='next';
  timing.update();
  assert.equal(timers.size,0);
  assert.equal(ui.enabled,false);
  assert.match(ui.warning,/restored/);
});

test('Rejection leaves Ask active with no automatic retry',async()=>{
  const {timing,ui,state,run,timers}=harness();
  state.reject=true;
  timing.toggle();
  await run();
  assert.equal(ui.enabled,false);
  assert.equal(timers.size,0);
  assert.match(ui.warning,/Referee/);
});

test('Pass ahead accepts only ordered passes on the same optional prompt',()=>{
  const {aheadSnapshot,continuesAhead}=require('../assets/referee-auto-pass');
  const seat={identity:'room:me',playerId:'gold'};
  const p=prompt();
  p.currentPriorityPlayerId='red';
  p.priorityOrderPlayerIds=p.waitingOnPlayerIds=['red','blue','gold'];
  const job=aheadSnapshot(p,seat,10);
  assert.ok(job);
  const next=()=>aheadSnapshot(p,seat,12);
  p.currentPriorityPlayerId='gold';
  p.waitingOnPlayerIds=['gold'];
  p.pendingEvent.responses=['red','blue'].map(id=>({id,type:'pass',playerId:id,promptId:'event:root'}));
  assert.ok(continuesAhead(job,next()));
  assert.equal(continuesAhead(job,aheadSnapshot(p,seat,13)),false);
  assert.equal(continuesAhead(job,aheadSnapshot(p,{...seat,identity:'other'},12)),false);
  p.pendingEvent.responses.reverse();
  assert.equal(continuesAhead(job,next()),false);
  p.pendingEvent.responses.reverse();
  p.pendingEvent.responses[0].type='immunity';
  assert.equal(continuesAhead(job,next()),false);
  p.pendingEvent.responses[0].type='pass';
  p.currentPromptStep.id=p.currentPromptId='response:immunity';
  assert.equal(continuesAhead(job,next()),false);
  p.pendingEvent.payload.presencePending={};
  assert.equal(next(),null);
});
