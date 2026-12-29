'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const presence=require('../class-ace-presence'),entry=require('../class-window-commands');
function fixture(wins=4){return {version:1,classWindowLedger:{gymKey:'Kanto:G2',status:'complete'},state:{series:'Kanto',gym:2,currentPhase:'start',players:[{id:'a',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',inventory:[]}],classStateByPlayerId:{a:{className:'Ace Trainer',instanceId:'ace',lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:'old'}},gymResults:[{series:'Kanto',gym:1,finalizedAt:'then',placements:[{playerId:'a',wins}]}],lingeringStatuses:[],log:[]}};}
function begin(g){return entry.gymEntry(g,{...g.state,currentPhase:'action'},'now');}

for(const modifierId of ['maintenance-day','power-outage','trail-closure','gate-closure','token-embargo','type-tax','lingering-curses'])test('Global rule '+modifierId+' offers no opening Presence exemption',()=>{
 const g=fixture();g.state.interactionEvents=[];
 g.state.modifierInstances=[{id:'closure',modifierId,status:'active',gymKey:'Kanto:G2',parameters:{closedLocationIds:['gamecorner'],routeNumber:1,gateId:'training'}}];
 const before=structuredClone(g),opening=require('../opening-class-presence');
 assert.equal(opening.preflight(g,{...g.state,currentPhase:'action'},'now'),false);
 assert.deepEqual(g,before);
 const next=begin(g);
 assert.equal(next.classStateByPlayerId.a.presence,2);
 assert.equal(next.interactionEvents.length,0);
 assert.equal(next.openingClassPresenceExemptions,undefined);
 assert.deepEqual(next.modifierInstances,g.state.modifierInstances);
});
test('Presence uses previous finalized wins at actual Class Gym entry, capped at two and never inventory',()=>{
 for(const wins of [0,1,2,3,4,5,6]){const g=fixture(wins),before=structuredClone(g),s=begin(g);assert.deepEqual(g,before);assert.equal(s.classStateByPlayerId.a.presence,Math.min(2,Math.floor(wins/2)));assert.deepEqual(s.players[0].inventory,[]);assert.equal(s.log[0].undoable,false);
  const restored=JSON.parse(JSON.stringify(s));restored.currentPhase='start';restored.classStateByPlayerId.a.presence=0;
  const replay=begin({...g,state:restored});assert.equal(replay.classStateByPlayerId.a.presence,0);assert.equal(replay.log.length,1);
 }
});
test('First Gym has no Presence, next Series uses prior Series Gym 9, and old record format is supported',()=>{
 const first=fixture();first.state.gym=1;first.classWindowLedger.gymKey='Kanto:G1';first.state.gymResults=[];assert.equal(begin(first).classStateByPlayerId.a.presence,0);
 const g=fixture();g.state.series='Johto';g.state.gym=1;g.classWindowLedger.gymKey='Johto:G1';Object.assign(g.state.classStateByPlayerId.a,{obtainedSeries:'Johto',obtainedGym:1});Object.assign(g.state.gymResults[0],{gym:9,placements:[{playerId:'a',record:'3-1'}]});assert.equal(begin(g).classStateByPlayerId.a.presence,1);
});
test('Unknown, duplicate or undone prior results and invalid Class history fail closed',()=>{
 for(const change of [g=>g.state.gymResults=[],g=>g.state.gymResults.push(structuredClone(g.state.gymResults[0])),g=>g.state.gymResults[0].undone=true,g=>g.state.gymResults[0].placements[0].wins=-1,g=>g.state.players[0].trainerClassInstanceId='wrong']){const g=fixture();change(g);assert.throws(()=>begin(g));}
 const g=fixture();g.classWindowLedger.status='active';assert.throws(()=>begin(g),/Finish Class/);
});
test('Suppression grants no Presence and forged counters cannot be saved',()=>{
 const g=fixture();g.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:2,targetPlayerId:'a',payload:{suppressedSystem:'class'}}];assert.equal(begin(g).classStateByPlayerId.a.presence,0);
 const s=begin(fixture()),forged=structuredClone(s);forged.classStateByPlayerId.a.presence=99;assert.ok(require('../rebrand-save-guard').snapshotConflict({state:s},forged));
});
test('End Gym expires unused Presence once, compact delivery reloads exactly, and Class loss clears ownership',()=>{
 const g=fixture();g.state=begin(g);g.state.currentPhase='shop';g.state.phaseState={'Kanto:G2':{currentPhase:'shop',flowState:'shopping'}};const previous=structuredClone(g.state);g.state.phaseState['Kanto:G2'].flowState='endGym';const patch={log:[]};presence.settle(g,previous,patch,'end');assert.equal(g.state.classStateByPlayerId.a.presence,0);assert.equal(patch.fields.length,1);
 const client=JSON.parse(JSON.stringify(previous));client.phaseState['Kanto:G2'].flowState='endGym';assert.equal(require('../referee-lifecycle').merge(client,patch),true);assert.deepEqual(client.classStateByPlayerId,g.state.classStateByPlayerId);presence.settle(g,previous,{log:[]},'again');assert.equal(g.state.log.filter(x=>x.id.startsWith('class-presence-expiry')).length,1);
 require('../class-change').replace(g.state,'a','Sage',{sourceEventId:'change',phase:'shop',now:'later'});assert.equal(g.state.classStateByPlayerId.a.presence,undefined);assert.equal(g.state.classChangeRecords[0].previousClassState.presence,0);
});
test('Presence remains through Battle payout and Shopping; suppression cannot preserve it past End Gym',()=>{
 const g=fixture();g.state=begin(g);const previous=structuredClone(g.state);g.state.currentPhase='battle-results';presence.settle(g,previous,{},'payout');assert.equal(g.state.classStateByPlayerId.a.presence,2);
 g.state.currentPhase='shop';g.state.phaseState={'Kanto:G2':{currentPhase:'shop',flowState:'shopping'}};presence.settle(g,previous,{},'shop');assert.equal(g.state.classStateByPlayerId.a.presence,2);const shop=structuredClone(g.state);g.state.phaseState['Kanto:G2'].flowState='endGym';g.state.lingeringStatuses=[{type:'cold-wave-suppression',status:'active',targetPlayerId:'a',payload:{suppressedSystem:'class'}}];presence.settle(g,shop,{},'end');assert.equal(g.state.classStateByPlayerId.a.presence,0);
});

for(const modifierId of ['identity-crisis','classless-gym'])for(const protect of [true,false])test('Opening Presence is awarded before '+modifierId+' with owner choice '+protect,()=>{
 let g=fixture();g.state.players[0].siteUserId='owner';g.members=[{userId:'host',role:'owner'},{userId:'owner'}];
 const modifier={id:'mod',modifierId,status:'active',gymKey:'Kanto:G2',identityCrisisSeed:'saved-seed'};g.state.modifierInstances=[modifier];g.modifierEffectLedger={instances:[structuredClone(modifier)]};
 const opening=require('../opening-class-presence'),incoming={...g.state,currentPhase:'action'},before=structuredClone(g);
 assert.equal(opening.preflight(g,incoming,'now'),true);assert.equal(g.state.classStateByPlayerId.a.presence,undefined);
 const event=g.state.interactionEvents[0];assert.equal(event.payload.presencePending.count,2);
 const body={playerId:'a',activityId:event.id,protect,requestId:'choice',expectedVersion:g.version};
 const chooser=require('../class-presence-choice');assert.equal(chooser.execute(g,'host',body,'now').status,403);
 const result=chooser.execute(JSON.parse(JSON.stringify(g)),'owner',body,'now');assert.equal(result.ok,true,result.error);assert.equal(chooser.execute(result.game,'owner',body,'retry').duplicate,true);g=result.game;
 const decision=g.undoFoundation.decisions.at(-1);
 const reversed=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:decision.id,requestId:'undo-opening',expectedVersion:g.version},'undo');assert.equal(reversed.ok,true,reversed.error);
 assert.equal(reversed.game.state.interactionEvents.find(e=>e.id===event.id).status,'open');
 const replay=chooser.execute(reversed.game,'owner',{...body,requestId:'choose-again',expectedVersion:reversed.game.version},'again');assert.equal(replay.ok,true,replay.error);g=replay.game;
 assert.equal(opening.preflight(g,{...g.state,currentPhase:'action'},'now'),false);
 const next=entry.gymEntry(g,{...g.state,currentPhase:'action',log:[{id:'advance'},...(g.state.log||[])]},'now');assert.ok(next.log.some(row=>row.id==='advance'));
 assert.deepEqual(next.openingClassPresenceExemptions.mod,protect?['a']:[]);
 if(modifierId==='classless-gym'){assert.equal(require('../token-control-effects').playerSystemSuppressed(next,'a','class'),!protect);assert.equal(next.classStateByPlayerId.a.presence,protect?1:2);}
 else if(protect){assert.equal(next.players[0].trainerClass,'Ace Trainer');assert.equal(next.classStateByPlayerId.a.presence,1);assert.deepEqual(next.identityCrisis.originals,{});}
 else {assert.equal(next.players[0].trainerClassInstanceId,'mod:a');assert.equal(next.identityCrisis.originals.a.owned.presence,2);}
 const forged={...g.state,openingClassPresenceExemptions:{mod:['a']}};assert.ok(opening.snapshotConflict(g,forged));
 assert.equal(before.state.classStateByPlayerId.a.presence,undefined);
});

for(const protect of [true,false])test('Classless opening protection resumes deferred Ace acquisition exactly once and can undo '+protect,()=>{
 let g=fixture();g.state.players[0].siteUserId='owner';g.members=[{userId:'host',role:'owner'},{userId:'owner'}];
 g.state.modifierInstances=[{id:'classless',modifierId:'classless-gym',status:'active',gymKey:'Kanto:G2'}];g.state.pokemonRecords=[];
 const session={id:'acquire',sourceEventId:'source',targetPlayerId:'a'};
 require('../class-change').finalize(g,'a','Ace Trainer',session,{sourceEventId:'source',phase:'start',now:'2026-12-08T12:00:00Z'});
 g.state.classAcquisitions=[session];g.rebrandOrigins={acquire:{sourceEventId:'source',targetPlayerId:'a'}};
 assert.equal(session.deferredAcquisition.status,'pending');
 const opening=require('../opening-class-presence');opening.preflight(g,{...g.state,currentPhase:'action'},'now');
 const event=g.state.interactionEvents[0],body={playerId:'a',activityId:event.id,protect,requestId:'protect-deferred',expectedVersion:g.version};
 const result=require('../class-presence-choice').execute(g,'owner',body,'now');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.classAcquisitions[0].deferredAcquisition.status,protect?'resumed':'pending');
 if(protect)assert.equal(result.game.state.log.filter(row=>row.type==='class-presence'&&!row.undone).length,1,'Committing deferred acquisition retains the Presence award log');
 if(protect){assert.ok(result.game.state.classAcquisitions[0].requiredEffects.some(e=>e.status==='pending'));assert.equal(result.game.state.classStateByPlayerId.a.presence,1);assert.ok(result.game.state.interactionEvents.some(e=>e.id==='acquire'&&e.status==='open'));assert.equal(opening.prepare(result.game,'again').state.classStateByPlayerId.a.presence,1);}
 assert.equal(require('../class-presence-choice').execute(result.game,'owner',body,'retry').duplicate,true);
 const decision=result.game.undoFoundation.decisions.at(-1),undo=require('../undo-commands').execute(result.game,'host',{command:'undo',decisionId:decision.id,requestId:'undo-deferred',expectedVersion:result.game.version},'later');assert.equal(undo.ok,true,undo.error);
 assert.equal(undo.game.state.classAcquisitions[0].deferredAcquisition.status,'pending');assert.equal(undo.game.state.classStateByPlayerId.a.presence,undefined);assert.equal(undo.game.state.interactionEvents.some(e=>e.id==='acquire'),false);
});

test('Deferred Classless acquisition commits and undoes both primary and secondary Presence with retained audit history',()=>{
 let g=fixture();g.state.players[0].siteUserId='owner';
 g.state.players.push({id:'b',siteUserId:'bob',trainerClass:'Sage',trainerClassInstanceId:'sage',inventory:[]});
 g.members=[{userId:'host',role:'owner'},{userId:'owner'},{userId:'bob'}];
 g.state.gymResults[0].placements.push({playerId:'b',wins:4});
 g.state.modifierInstances=[{id:'classless',modifierId:'classless-gym',status:'active',gymKey:'Kanto:G2'}];g.state.pokemonRecords=[];
 require('./double-major-test-fixture')(g.state,'b','Ace Trainer');
 const session={id:'acquire',sourceEventId:'source',targetPlayerId:'a'};
 require('../class-change').finalize(g,'a','Ace Trainer',session,{sourceEventId:'source',phase:'start',now:'2026-12-10T12:00:00Z'});
 g.state.classAcquisitions=[session];g.rebrandOrigins={acquire:{sourceEventId:'source',targetPlayerId:'a'}};
 const opening=require('../opening-class-presence'),chooser=require('../class-presence-choice');
 assert.equal(opening.preflight(g,{...g.state,currentPhase:'action'},'now'),true);
 const pick=(game,user,id)=>{const e=game.state.interactionEvents.find(e=>e.sourceType==='opening-class-presence'&&e.status==='open');return chooser.execute(game,user,{playerId:e.payload.presencePending.playerId,activityId:e.id,protect:true,requestId:id,expectedVersion:game.version},'now');};
 let r=pick(g,'owner','primary');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.state.classStateByPlayerId.a.presence,undefined);assert.equal(g.state.doubleMajor.byPlayerId.b.presence,undefined,'All owners choose before counters commit');
 const before=structuredClone(g),second=pick(JSON.parse(JSON.stringify(g)),'bob','secondary');assert.equal(second.ok,true,second.error);g=second.game;
 assert.equal(g.state.classStateByPlayerId.a.presence,1);assert.equal(g.state.doubleMajor.byPlayerId.b.presence,1);
 assert.equal(g.state.log.filter(row=>row.type==='class-presence'&&!row.undone).length,2);
 const d=g.undoFoundation.decisions.at(-1),changed=structuredClone(g);changed.state.doubleMajor.byPlayerId.b.presence=0;
 assert.notEqual(opening.reason(changed,d),'','Later secondary spending must block correction');
 const legacy={...d,restoredFields:d.restoredFields.filter(row=>row.key!=='doubleMajor')};delete legacy.afterPresenceContext;
 assert.match(opening.reason(g,legacy),/lacks secondary Class rollback evidence/);
 for(const change of [s=>s.doubleMajor.byPlayerId.b.instanceId='replacement',s=>s.modifierInstances.find(m=>m.modifierId==='double-major').status='expired']){
  const altered=structuredClone(g);change(altered.state);assert.notEqual(opening.reason(altered,d),'');
 }
 r=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-mixed',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=r.game;
 assert.deepEqual(g.state.doubleMajor,before.state.doubleMajor);assert.equal(g.state.classStateByPlayerId.a.presence,undefined);
 assert.equal(g.state.log.filter(row=>row.type==='class-presence'&&!row.undone).length,0);assert.equal(g.state.log.filter(row=>row.type==='class-presence'&&row.undone).length,2);
 assert.equal(g.state.classAcquisitions[0].deferredAcquisition.status,'pending');
 r=pick(JSON.parse(JSON.stringify(g)),'bob','secondary-replay');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.doubleMajor.byPlayerId.b.presence,1);assert.equal(r.game.state.classStateByPlayerId.a.presence,1);
 const logs=r.game.state.log.filter(row=>row.type==='class-presence');assert.equal(logs.filter(row=>!row.undone).length,2);assert.equal(new Set(logs.map(row=>row.id)).size,logs.length);
 assert.equal(opening.prepare(r.game,'retry').state.doubleMajor.byPlayerId.b.presence,1);
});
