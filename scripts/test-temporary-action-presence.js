'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fixture=require('./temporary-presence-fixture');
const commands=require('../temporary-action-commands'),choice=require('../class-presence-choice'),undo=require('../undo-commands'),timing=require('../provisional-declaration-runtime');
const input=(g,type)=>({command:'visit',playerId:'a',grantId:'grant',requestId:'visit',expectedVersion:g.version,...(type==='repo-office'?{ownerId:'b',inventoryId:'asset'}:{pokemonId:'own',targetPokemonId:'rival'})});
const count=(g,secondary)=>secondary?g.state.doubleMajor.byPlayerId.b.presence:g.state.classStateByPlayerId.b.presence;
for(const type of ['repo-office','swap-meet'])for(const secondary of [false,true])for(const protect of [false,true])test(`${type} Presence ${secondary?'secondary':'primary'} ${protect?'protect':'decline'} keeps source costs, retry and whole-Action undo`,()=>{
 const original=fixture(type,secondary),before=structuredClone(original),c=input(original,type);let draws=0;
 let result=commands.execute(original,'alice',c,'now',{random:()=>{draws++;return 0.9;}});assert.ok(result.ok,result.error);assert.deepEqual(original,before);
 assert.equal(draws,0,'No closure result before the owner decision');let g=JSON.parse(JSON.stringify(result.game));
 assert.deepEqual(g.state.players,original.state.players);assert.deepEqual(g.state.pokemonRecords,original.state.pokemonRecords);assert.equal(count(g,secondary),2);
 assert.equal(commands.execute(g,'alice',c,'retry').duplicate,true);assert.equal(commands.execute(g,'alice',{...c,requestId:'other',expectedVersion:g.version},'other').ok,false);
 const event=g.state.interactionEvents.find(e=>e.payload?.presencePending);assert.equal(event.payload.responsesAllowed,false);
 const pick={playerId:'b',activityId:event.id,protect,requestId:'pick',expectedVersion:g.version,...(type==='swap-meet'?{pokemonIds:protect?['rival']:[]}: {})};
 assert.equal(choice.execute(g,'host',pick,'now').status,403);assert.equal(choice.execute(g,'alice',pick,'now').status,403);
 result=choice.execute(g,'bob',pick,'later');assert.ok(result.ok,result.error);g=JSON.parse(JSON.stringify(result.game));assert.equal(choice.execute(g,'bob',pick,'retry').duplicate,true);
 assert.equal(count(g,secondary),protect?1:2);assert.equal(g.state.players[1].balance,protect?0:3000);
 assert.equal(timing.actionUsed(timing.actionGymState(g.state),'a',g.state),1);
 if(type==='repo-office'){
  assert.equal(g.state.players[1].inventory.length,protect?1:0);assert.equal(g.state.players[0].inventory.length,protect?0:1);
  assert.equal(g.state.players[0].balance,10000-require('../temporary-action-options').repoOptions(original.state,'a')[0].cost);
 }else{assert.equal(g.state.players[0].balance,6000);assert.equal(g.state.pokemonRecords.find(p=>p.id==='rival').trainerId,protect?'b':'a');assert.equal(g.state.pokemonRecords.find(p=>p.id==='own').trainerId,protect?'a':'b');}
 const d=g.undoFoundation.decisions.at(-1),tampered=structuredClone(g);(secondary?tampered.state.doubleMajor.byPlayerId.b:tampered.state.classStateByPlayerId.b).presence=0;assert.ok(commands.reason(tampered,d));
 const normalized=structuredClone(g);normalized.state.phaseState['Kanto:G2'].battlePhase={revisionWindows:[],revisionOperations:[]};
 d.phaseState['Kanto:G2'].battlePhase={};g.state.phaseState['Kanto:G2'].battlePhase={};
 assert.equal(commands.reason(normalized,d),'');
 normalized.state.phaseState['Kanto:G2'].battlePhase.revisionWindows.push({id:'required-repair'});assert.ok(commands.reason(normalized,d));
 const advanced=structuredClone(g);advanced.state.phaseState['Kanto:G2'].currentPhase='battle';assert.ok(commands.reason(advanced,d));
 const u=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version},'undo');assert.ok(u.ok,u.error);
 assert.deepEqual(u.game.state.players,original.state.players);assert.equal(count(u.game,secondary),2);assert.deepEqual(u.game.state.pokemonRecords,original.state.pokemonRecords);assert.equal(timing.actionUsed(timing.actionGymState(u.game.state),'a',u.game.state),0);
 assert.equal(u.game.state.interactionEvents.length,0);assert.deepEqual(u.game.temporaryActionClosureOutcomes,g.temporaryActionClosureOutcomes,'Revealed closure rolls survive correction');
 const guard=require('../guardian-angel');assert.ok(guard.snapshotConflict(g,u.game.state));assert.equal(guard.snapshotConflict(g,u.game.state,{undoDecision:d}),'');
 const forged=structuredClone(u.game.state);forged.interactionEvents.push({id:'forged',sourceType:'guardian-choice'});assert.ok(guard.snapshotConflict(g,forged,{undoDecision:d}));
});
for(const type of ['repo-office','swap-meet'])test(`${type} pending visit can be cancelled; stale targets and forged continuations fail closed`,()=>{
 let g=fixture(type),r=commands.execute(g,'alice',input(g,type),'now');assert.ok(r.ok,r.error);g=r.game;const event=g.state.interactionEvents[0],d=g.undoFoundation.decisions.at(-1);
 const forged=structuredClone(g.state);forged.interactionEvents[0].payload.guardianResume.playerId='b';assert.ok(commands.snapshotConflict(g,forged));
 const changed=structuredClone(g);if(type==='repo-office')changed.state.players[1].inventory=[];else changed.state.pokemonRecords.find(p=>p.id==='rival').trainerId='a';
 const pick={playerId:'b',activityId:event.id,protect:true,requestId:'pick',expectedVersion:g.version,...(type==='swap-meet'?{pokemonIds:['rival']}: {})};
 const before=structuredClone(changed);assert.equal(choice.execute(changed,'bob',pick,'changed').ok,false);assert.deepEqual(changed,before);
 r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'cancel',expectedVersion:g.version},'cancel');assert.ok(r.ok,r.error);assert.equal(r.game.state.interactionEvents.length,0);assert.equal(r.game.state.players[0].balance,10000);assert.equal(count(r.game,false),2);
 assert.equal(choice.execute(r.game,'bob',{...pick,expectedVersion:r.game.version},'stale').ok,false);
});
for(const reward of ['classy','dual-citizenship'])test(`${reward} copied Ace earns opening Presence and spends through the same direct Action inverse`,()=>{
 let g=fixture('repo-office');g.state.players[1].trainerClass='Sage';g.state.classStateByPlayerId.b.className='Sage';delete g.state.classStateByPlayerId.b.presence;
 g.state.gym=1;
 if(reward==='dual-citizenship')Object.assign(g.state.players[0],{trainerClass:'Ace Trainer',perks:['Small Sponsor']});
 g.state=require('../victory-road-class-access').apply(g,{id:'copied',gateId:'identity',sliceId:reward,sliceAcceptedAt:'old',playerId:'b'},[reward==='classy'?{className:'Ace Trainer'}:{playerId:'a',className:'Ace Trainer',perkId:'small-sponsor'}],'old').state;
 g.state.players[0].trainerClass='Sage';g.state.gym=2;g.state.gymResults=[{series:'Kanto',gym:1,finalizedAt:'old',placements:[{playerId:'b',wins:4}]}];
 require('../opening-class-presence').beforeEvents(g,'opening');assert.equal(g.state.doubleMajor.byPlayerId.b.presence,2);
 const pending=commands.execute(g,'alice',input(g,'repo-office'),'visit');assert.ok(pending.ok,pending.error);
 const result=choice.execute(pending.game,'bob',{playerId:'b',activityId:pending.game.state.liveTable.currentPendingEventId,protect:true,requestId:'copy-choice',expectedVersion:pending.game.version},'choose');assert.ok(result.ok,result.error);
 g=JSON.parse(JSON.stringify(result.game));assert.equal(g.state.doubleMajor.byPlayerId.b.presence,1);assert.equal(g.state.players[1].inventory.length,1);
 const reverted=undo.execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,requestId:'copy-undo',expectedVersion:g.version},'undo');assert.ok(reverted.ok,reverted.error);assert.equal(reverted.game.state.doubleMajor.byPlayerId.b.presence,2);
});

test('Swap Meet offers Insurance then Presence on the same visit and skips Guardian',()=>{
 let g=fixture('swap-meet',false);
 const I=require('../insurance-policy'),G=require('../guardian-angel');
 for(const [resource,id] of [[I,'policy'],[G,'angel']])g.state.lingeringStatuses.push(resource.apply({...g.state,gym:1},{id,playerId:'b'},'award').effect);
 const before=structuredClone(g),visit=input(g,'swap-meet');
 let r=commands.execute(g,'alice',visit,'now');
 {
  const kind='insurance';
  assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));
  const event=g.state.interactionEvents.find(e=>e.status==='open');assert.deepEqual(event.payload[kind+'Pending'].pokemonIds,['rival']);
  const cmd={activityId:event.id,playerId:'b',pokemonIds:[],requestId:'pass-'+kind,expectedVersion:g.version};
  r=require('../'+kind+'-choice').execute(g,'bob',cmd,'now');
 }
 assert.ok(r.ok,r.error);g=r.game;
 const event=g.state.interactionEvents.find(e=>e.status==='open');assert.ok(event.payload.presencePending);
 const picked=choice.execute(g,'bob',{activityId:event.id,playerId:'b',protect:true,pokemonIds:['rival'],expectedVersion:g.version,requestId:'use-presence'},'now');
 assert.ok(picked.ok,picked.error);
 const done=picked.game;assert.equal(count(done,false),1);assert.deepEqual(done.state.pokemonRecords,before.state.pokemonRecords);
 assert.equal(I.available(done.state,'b').length,1);assert.equal(G.available(done.state,'b').length,1);
 const reversed=undo.execute(done,'host',{command:'undo',decisionId:done.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:done.version},'now');
 assert.ok(reversed.ok,reversed.error);assert.equal(count(reversed.game,false),2);assert.deepEqual(reversed.game.state.players,before.state.players);
});
test('Old Swap Meet Guardian prompt resumes once without spending the negate',()=>{
 const G=require('../guardian-angel'),api=require('../guardian-choice');
 const g=fixture('swap-meet',false);
 g.state.lingeringStatuses.push(G.apply({...g.state,gym:1},{id:'angel',playerId:'b'},'award').effect);
 const staged=commands.execute(g,'alice',input(g,'swap-meet'),'now').game;
 const event=staged.state.interactionEvents.find(e=>e.payload?.presencePending);
 delete event.payload.presencePending;
 event.payload.guardianPending={playerId:'b',pokemonIds:['rival'],count:1,optional:true};
 event.title='Guardian Angel';
 const pick={playerId:'b',requestId:'resume',activityId:event.id,expectedVersion:staged.version,pokemonIds:[]};
 assert.equal(api.execute(staged,'bob',{...pick,pokemonIds:['rival']}).status,409);
 assert.equal(api.execute(staged,'alice',pick).status,403);
 const resumed=api.execute(JSON.parse(JSON.stringify(staged)),'bob',pick,'later');
 assert.ok(resumed.ok,resumed.error);
 assert.ok(resumed.game.state.interactionEvents.find(e=>e.id===event.id).payload.presencePending);
 assert.equal(api.execute(resumed.game,'bob',pick).duplicate,true);
 const done=choice.execute(resumed.game,'bob',{...pick,protect:false,expectedVersion:resumed.game.version,requestId:'pass'},'later');
 assert.ok(done.ok,done.error);
 assert.equal(G.available(done.game.state,'b').length,1);
 assert.equal(done.game.state.pokemonRecords.find(p=>p.id==='rival').trainerId,'a');
 assert.equal(timing.actionUsed(timing.actionGymState(done.game.state),'a',done.game.state),1);
 assert.equal(done.game.state.players[0].balance,g.state.players[0].balance-4000);
});
