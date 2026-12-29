'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const flow=require('../opening-flow-commands'),choice=require('../class-presence-choice'),opening=require('../opening-class-presence');
const now='2026-12-10T15:00:00Z';
function fixture(eventId='clear-smog',secondary=false,modifierIds=[]){
 const game={id:'early-presence',version:1,members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'},{userId:'bob',role:'player'}],
  state:{series:'Kanto',gym:2,currentPhase:'start',phaseState:{'Kanto:G2':{currentPhase:'start',flowState:'gymStart'}},
   players:['a','b'].map((id,i)=>({id,name:id,siteUserId:i?'bob':'alice',trainerClass:i||secondary?'Sage':'Ace Trainer',trainerClassInstanceId:id,inventory:[],perks:[]})),
   classStateByPlayerId:{},gymResults:[{series:'Kanto',gym:1,finalizedAt:now,placements:[{playerId:'a',rank:1,wins:4},{playerId:'b',rank:2,wins:0}]}],
   pokemonRecords:[{id:'mon',name:'Abra',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{id:'buff',type:'levelBonus'}]}],
   modifierInstances:modifierIds.map(modifierId=>({id:modifierId,modifierId,status:'active',gymKey:'Kanto:G2'})),
   interactionEvents:[],lingeringStatuses:[],moneyLedger:[],log:[],transactions:[]},
  openingFlowLedger:{id:'early-opening',stage:'events',profile:'forecasts',gymKey:'Kanto:G2',order:['a','b'],cursor:0,receipts:[],history:[],gameMasterEventId:eventId,generation:{instances:[],context:{eventRules:{}}}}};
 for(const p of game.state.players)game.state.classStateByPlayerId[p.id]={className:p.trainerClass,instanceId:p.id,lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:now};
 if(secondary){
  require('./double-major-test-fixture')(game.state,'a','Ace Trainer');
  game.modifierEffectLedger={instances:[{...game.state.modifierInstances.find(m=>m.modifierId==='double-major'),doubleMajorSeed:'saved-seed'}]};
 }
 return game;
}
function run(game,command,user='host',extra={}){
 const body={command,gymKey:`${game.state.series}:G${game.state.gym}`,requestId:`${command}:${game.openingFlowLedger.receipts.length}`,expectedVersion:game.version,...extra};
 const before=structuredClone(game),result=flow.execute(game,user,body,{now,random:()=>0.4});
 assert.ok(result.ok,result.reason);assert.deepEqual(game,before,'Command does not mutate its input');
 assert.equal(flow.execute(result.game,user,body,{now,random:()=>{throw Error('Retry must not draw');}}).duplicate,true);
 return JSON.parse(JSON.stringify(result.game));
}
const counter=(g,secondary)=>secondary?g.state.doubleMajor.byPlayerId.a:g.state.classStateByPlayerId.a;
function modifierChoice(game,protect,requestId='opening-choice'){
 const event=game.state.interactionEvents.find(e=>e.sourceType==='opening-class-presence'&&e.status==='open');
 const body={activityId:event.id,playerId:'a',protect,requestId,expectedVersion:game.version};
 assert.equal(choice.execute(game,'host',body,now).status,403);
 const r=choice.execute(JSON.parse(JSON.stringify(game)),'alice',body,now);assert.ok(r.ok,r.error);
 assert.equal(choice.execute(r.game,'alice',body,now).duplicate,true);
 return JSON.parse(JSON.stringify(r.game));
}
test('Take Control handles an opening target and a mandatory Presence choice for a linked Trainer',()=>{
 let game=run(fixture(),'advance');
 require('../trainer-control').change(game,{id:'host'},{command:'take',playerId:'a',expectedVersion:game.version,requestId:'take'},now);
 game=run(game,'smog-lock','host',{playerId:'a',targetId:null});
 game=run(game,'smog-lock','bob',{playerId:'b',targetId:'mon'});
 game=run(game,'smog-presence','host',{playerId:'a',protectedIds:['mon']});
 assert.equal(counter(game,false).presence,1);
 assert.equal(game.state.pokemonRecords[0].effectBuffs[0].removedAt,undefined);
});
for(const secondary of [false,true])test(`Opening award precedes Clear Smog and survives correction and Action entry (${secondary})`,()=>{
 let g=run(fixture('clear-smog',secondary),'advance');
 assert.equal(g.openingFlowLedger.stage,'setup');assert.equal(counter(g,secondary).presence,2);
 assert.equal(g.gymEventEngine.procedures[0].eventId,'clear-smog');
 g=run(g,'smog-lock','alice',{playerId:'a',targetId:null});
 g=run(g,'smog-lock','bob',{playerId:'b',targetId:'mon'});
 assert.equal(g.state.openingFlow.clearSmog.presence.playerId,'a');
 assert.equal(counter(g,secondary).presence,2);assert.equal(g.state.pokemonRecords[0].effectBuffs[0].removedAt,undefined);
 g=run(g,'smog-presence','alice',{playerId:'a',protectedIds:['mon']});
 assert.equal(counter(g,secondary).presence,1);assert.equal(g.state.pokemonRecords[0].effectBuffs[0].removedAt,undefined);
 g=run(g,'smog-restart');assert.equal(counter(g,secondary).presence,2);
 g=run(g,'smog-lock','alice',{playerId:'a',targetId:null});g=run(g,'smog-lock','bob',{playerId:'b',targetId:'mon'});
 g=run(g,'smog-presence','alice',{playerId:'a',protectedIds:['mon']});
 g=run(g,'advance');assert.equal(g.openingFlowLedger.stage,'pre-gym');
 g.classWindowLedger={gymKey:'Kanto:G2',status:'complete',entries:[],receipts:[]};
 g=run(g,'pass','alice',{playerId:'a'});g=run(g,'pass','bob',{playerId:'b'});
 assert.equal(g.state.currentPhase,'action');assert.equal(counter(g,secondary).presence,1);
 assert.equal(g.state.log.filter(r=>r.type==='class-presence').length,1);
});
for(const secondary of [false,true])for(const protect of [true,false])test(`Early Classless choice commits without deferred acquisition, then Events proceed (${secondary}, ${protect})`,()=>{
 let g=run(fixture('clear-smog',secondary,['classless-gym']),'advance');
 assert.equal(g.openingFlowLedger.stage,'events');assert.equal(g.gymEventEngine,undefined);
 assert.equal(counter(g,secondary).presence,undefined);
 g=modifierChoice(g,protect);const d=g.undoFoundation.decisions.at(-1);
 assert.equal(counter(g,secondary).presence,protect?1:2);assert.equal(g.openingEventPresenceGymKey,'Kanto:G2');
 assert.equal(require('../token-control-effects').playerSystemSuppressed(g.state,'a','class'),!protect);
 assert.equal(opening.reason(g,d),'');
 const undone=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version},now);
 assert.ok(undone.ok,undone.error);assert.equal(undone.game.openingEventPresenceGymKey,undefined);assert.equal(counter(undone.game,secondary).presence,undefined);
 g=modifierChoice(undone.game,protect,'replay');const replayDecision=g.undoFoundation.decisions.at(-1);
 assert.equal(g.state.log.filter(r=>r.type==='class-presence'&&!r.undone).length,1);
 g=run(g,'advance');assert.equal(g.openingFlowLedger.stage,'setup');assert.ok(opening.reason(g,replayDecision));
 g=run(g,'smog-lock','alice',{playerId:'a',targetId:null});g=run(g,'smog-lock','bob',{playerId:'b',targetId:'mon'});
 assert.equal(Boolean(g.state.openingFlow.clearSmog?.presence),protect);
 if(protect){g=run(g,'smog-presence','alice',{playerId:'a',protectedIds:['mon']});assert.equal(counter(g,secondary).presence,0);}
 else assert.ok(g.state.pokemonRecords[0].effectBuffs[0].removedAt);
});
test('Identity Crisis and Classless share one early award and finish both owner choices before Events',()=>{
 let g=run(fixture('clear-smog',false,['identity-crisis','classless-gym']),'advance');
 g=modifierChoice(g,true,'identity');assert.equal(g.state.classStateByPlayerId.a.presence,undefined);
 assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.modifierId,'classless-gym');
 g=modifierChoice(g,true,'classless');assert.equal(counter(g,false).presence,0);
 assert.deepEqual(g.state.openingClassPresenceExemptions,{'identity-crisis':['a'],'classless-gym':['a']});
 assert.equal(g.state.log.filter(r=>r.type==='class-presence').length,1);
 g=run(g,'advance');assert.equal(g.openingFlowLedger.stage,'setup');assert.equal(counter(g,false).presence,0);
});
test('Class Shuffle offers newly earned Presence before replacing an existing Ace',()=>{
 let g=run(fixture('class-shuffle'),'advance');g=run(g,'advance');
 assert.equal(g.state.openingFlow.identityEvent.presence.playerId,'a');assert.equal(counter(g,false).presence,2);
 g=run(g,'identity-presence','alice',{playerId:'a',protect:true});
 assert.equal(g.state.players[0].trainerClassInstanceId,'a');assert.equal(counter(g,false).presence,1);
 g=run(g,'identity-restart');assert.equal(counter(g,false).presence,2);assert.equal(g.state.players[0].trainerClass,'Ace Trainer');
});
test('Older setup saves receive the same early award and unrelated suppression remains effective',()=>{
 for(const suppressed of [false,true]){
  const g=fixture();g.openingFlowLedger.stage='setup';
  g.gymEventEngine={procedures:[{id:'smog',eventId:'clear-smog',timing:'gym-opening',series:'Kanto',gym:2,status:'scheduled'}]};
  if(suppressed)g.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:2,targetPlayerId:'a',payload:{suppressedSystem:'class'}}];
  const next=run(g,'smog-lock','bob',{playerId:'b',targetId:'mon'});
  assert.equal(counter(next,false).presence,suppressed?0:2);assert.equal(next.openingEventPresenceGymKey,'Kanto:G2');
 }
});
test('Expired Classes earn nothing; missing acquisition evidence fails without changing state',()=>{
 const expired=fixture();expired.state.series='Johto';expired.state.gym=1;
 assert.equal(opening.beforeEvents(expired,now),false);assert.equal(counter(expired,false).presence,undefined);
 const unknown=fixture();delete unknown.state.classStateByPlayerId.a.obtainedAt;const before=structuredClone(unknown);
 const result=flow.execute(unknown,'host',{command:'advance',gymKey:'Kanto:G2',requestId:'bad-history',expectedVersion:1},{now,random:()=>0.4});
 assert.equal(result.ok,false);assert.match(result.reason,/Recover Ace Trainer/);assert.deepEqual(unknown,before);
});
test('Older opening decisions tolerate only empty server-added interaction metadata',()=>{
 let g=run(fixture('clear-smog',false,['classless-gym']),'advance');g=modifierChoice(g,true);
 const decision=g.undoFoundation.decisions.at(-1),old=structuredClone(g);
 for(const event of old.state.interactionEvents.filter(e=>e.sourceType==='opening-class-presence'))for(const field of ['responses','transactions','promptPriority','promptResolutions'])delete event[field];
 decision.afterStamp=require('../class-window-undo').stamp(old)+JSON.stringify(old.openingClassPresenceChoices||{});
 assert.equal(opening.reason(g,decision),'','Existing saved choice still supports correction');
 for(const field of ['responses','transactions','promptPriority','promptResolutions']){
  const changed=structuredClone(g),event=changed.state.interactionEvents.find(e=>e.sourceType==='opening-class-presence');
  event[field]=Array.isArray(event[field])?[{id:'later'}]:{later:{id:'later'}};
  assert.ok(opening.reason(changed,decision),field+' must not be ignored when nonempty');
 }
 const changed=structuredClone(g);changed.state.classStateByPlayerId.a.presence=0;assert.ok(opening.reason(changed,decision));
 opening.reverse(g,decision,now,'host');assert.equal(counter(g,false).presence,undefined);
});

test('opening Guardian allocation precedes Class suppression and can be undone',()=>{
 const game=fixture('clear-smog',false,['classless-gym']),G=require('../guardian-angel');
 game.state.lingeringStatuses=[G.apply({...game.state,gym:1},{id:'award',playerId:'a'},now).effect];
 assert.equal(opening.beforeEvents(game,now),true);
 const event=game.state.interactionEvents.find(e=>e.status==='open');
 assert.deepEqual(event.payload.guardianPending.pokemonIds,['a']);
 const r=require('../guardian-choice').execute(game,'alice',{playerId:'a',activityId:event.id,pokemonIds:['a'],requestId:'angel',expectedVersion:game.version},now);
 assert.ok(r.ok,r.error);assert.deepEqual(r.game.state.openingClassPresenceExemptions['classless-gym'],['a']);
 assert.equal(G.available(r.game.state,'a').length,0);
 const d=r.game.undoFoundation.decisions.at(-1);assert.equal(opening.reason(r.game,d),'');opening.reverse(r.game,d);
 assert.equal(G.available(r.game.state,'a').length,1);
});

for(const protect of [true,false])test('Career Counselor waits for Class Shuffle protection and deals private choices, protect='+protect,()=>{
  let game=fixture('class-shuffle');
  game.state.perkSystem={assignments:[{id:'cc',playerId:'a',perkId:'career-counselor',status:'active'}]};
  const view=(user)=>require('../class-owner-choice-view').view(game,user).choices;
  const players=structuredClone(game.state.players);
  game=run(game,'advance');
  game=run(game,'advance');
  assert.equal(game.state.openingFlow.identityEvent.presence.playerId,'a');
  assert.deepEqual(view('alice'),[]);
  game=run(game,'identity-presence','alice',{playerId:'a',protect});
  if(protect){
    assert.deepEqual(view('alice'),[]);
    assert.equal(game.state.players[0].trainerClass,'Ace Trainer');
    assert.ok(game.state.openingFlow.identityEvent.results);
    return;
  }
  const [pair]=view('alice');
  assert.equal(pair.kind,'career-shuffle');
  assert.equal(new Set(pair.options).size,2);
  assert.ok(!pair.options.includes('Ace Trainer'));
  assert.deepEqual(view('bob'),[]);
  assert.deepEqual(view('host'),[]);
  assert.equal(game.state.openingFlow.identityEvent.careerPlayerId,'a');
  assert.equal(game.state.openingFlow.identityEvent.results,undefined);
  assert.deepEqual(game.state.players,players);
  const cmd={command:'identity-career',playerId:'a',targetId:'1',requestId:'bad',gymKey:'Kanto:G2',expectedVersion:game.version};
  assert.equal(flow.execute(game,'host',cmd).status,403);
  assert.equal(flow.execute(game,'bob',{...cmd,playerId:'b'}).ok,false);
  assert.equal(flow.execute(game,'alice',{...cmd,targetId:'2'}).ok,false);
  game=run(game,'identity-career','alice',{playerId:'a',targetId:'1'});
  assert.equal(game.state.players[0].trainerClass,pair.options[1]);
  assert.ok(!pair.options.includes(game.state.players[1].trainerClass));
  assert.deepEqual(view('alice'),[]);
  game=run(game,'identity-restart');
  assert.deepEqual(game.state.players,players);
  game=run(game,'advance');
  game=run(game,'identity-presence','alice',{playerId:'a',protect:false});
  assert.deepEqual(view('alice'),[pair]);
  game=run(game,'identity-career','alice',{playerId:'a',targetId:'0'});
  assert.equal(game.state.players[0].trainerClass,pair.options[0]);
});
