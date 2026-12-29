'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../victory-road-ledger'),A=require('../post-roll-victory-road');
function fixture(slice=false,training=false) {
 const g={version:1,state:{series:'Kanto',gym:1,players:[{id:'a'}],phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'r',key:'Kanto:G1',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
 const s=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>training==='format'?(()=>{const pool=require('../victory-road-runtime').gatePool(1),i=pool.findIndex(p=>p.id==='format');return (pool.slice(0,i).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);})():training==='token'?.45:training==='mastery'?.36:training==='discovery'?.2:training?0:.7});assert.equal(s.ok,true,s.reason);g.victoryRoad=s.ledger;
 if(training==='format'){g.state.players[0].badgePoints=100;g.state.pokemonRecords=['Charizard','Gyarados','Salamence','Pikachu','Abra','Machop','Gastly','Squirtle'].map((name,i)=>({id:'a'+i,name,trainerId:'a',status:'Active',rosterType:'Active'}));}
 if(training==='discovery')g.state.v2={routeEncounterBySeriesId:{Kanto:{routes:[{routeId:'route-1',routeNumber:1,residents:[{residentId:'abra',displayName:'Abra',speciesId:'abra',permanent:true}],publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{}}]}}};
 if(training==='mastery')g.state.pokemonRecords=['Abra','Pikachu','Lucario'].map((name,i)=>({id:'owned-'+i,name,trainerId:'a',status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]}));
 if(training==='token'){const roll=g.victoryRoad.rolls[0];roll.gateAcceptedAt='now';roll.tokenWheel=require('../victory-road-token-wheel').create(1,()=>.1);const landed=require('../victory-road-token-wheel').landing(roll,'slot-0');g.victoryRoad.rolls=[landed];g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId:'a',sliceId:landed.sliceId});}
 if(slice&&training!=='token'){const r=L.select(g,{playerId:'a',rollId:s.roll.id,expectedVersion:1,requestId:'slice'},{now:'now',eligibility:()=>true,random:()=>training?.2:.5});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;}
 return {g,ref:{kind:'victory-road',rollId:s.roll.id,stage:slice?'slice':'gate'}};
}
test('V3 source validation binds persisted spin to owner, result, placement and entitlement',()=>{
 for(const slice of [false,true]) {
  const {g,ref}=fixture(slice),before=structuredClone(g),value=A.read(g,ref);
  assert.equal(value.ownerPlayerId,'a');assert.equal(value.revision,1);assert.equal(A.canReroll(g,value,'a'),true);assert.equal(A.canReroll(g,value,'b'),false);assert.deepEqual(g,before);
  assert.deepEqual(A.read(JSON.parse(JSON.stringify(g)),ref),value);
  for(const mutate of [g=>g.victoryRoad.entitlements[0].playerId='b',g=>g.victoryRoad.rolls.push(structuredClone(g.victoryRoad.rolls[0])),g=>g.victoryRoad.events=[],g=>g.state.gymResults[0].placements[0].rank=2,g=>g.victoryRoad.rolls[0].catalogRevision='old',g=>g.victoryRoad.rolls[0].rewardStatus='completed',g=>g.victoryRoad.grants=[{rollId:ref.rollId}],g=>g.state.gym=2]) {
   const changed=structuredClone(g);mutate(changed);assert.throws(()=>A.read(changed,ref));
  }
 }
});
test('V3 source validator rejects unknown spins, invalid Gate and mismatched reward identity',()=>{
 const {g,ref}=fixture(true);assert.throws(()=>A.read(g,{...ref,stage:'shiny'}));assert.throws(()=>A.read(g,{...ref,rollId:'other'}));
 g.victoryRoad.rolls[0].sliceId='fake';assert.throws(()=>A.read(g,ref));
 g.victoryRoad.rolls[0].gateId='chaos';assert.throws(()=>A.read(g,ref));
});
test('V3 separate spin windows block acceptance during responses, preserve Shiny, and permit repeated rerolls',()=>{
 const W=require('../post-roll-window');let {g,ref}=fixture();const shiny=g.victoryRoad.rolls[0].shiny;
 let opened=W.open(g,ref);g=opened.game;const gateId=opened.window.id;
 for(let n=0;n<3;n++){
  g=W.begin(g,gateId,'a','reroll-'+n).game;assert.throws(()=>W.accept(g,gateId,'a'),/response/);
  assert.equal(L.select(g,{playerId:'a',rollId:ref.rollId,expectedVersion:1,requestId:'blocked'},{now:'now',eligibility:()=>true,random:()=>.5}).ok,false);
  g=W.finish(g,gateId,'reroll-'+n,'resolved',{result:'identity'}).game;
  assert.equal(g.victoryRoad.rolls[0].shiny,shiny);assert.equal(g.victoryRoad.rolls[0].gateRevision,n+2);
 }
 g=W.accept(g,gateId,'a').game;assert.throws(()=>W.begin(g,gateId,'a','late'),/Finish/);
 const selected=L.select(g,{playerId:'a',rollId:ref.rollId,expectedVersion:1,requestId:'slice'},{now:'now',eligibility:()=>true,random:()=>.5});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;
 ref={...ref,stage:'slice'};opened=W.open(g,ref);g=opened.game;const sliceId=opened.window.id;
 g=W.begin(g,sliceId,'a','negated').game;const original=g.victoryRoad.rolls[0].sliceId;
 g=W.finish(g,sliceId,'negated','negated').game;assert.equal(g.victoryRoad.rolls[0].sliceId,original);
 g=W.begin(g,sliceId,'a','replacement').game;
 assert.throws(()=>W.finish(g,sliceId,'replacement','resolved',{eligibility:()=>undefined}),/eligibility/i);
 g=W.finish(g,sliceId,'replacement','resolved',{eligibility:()=>true,result:'rebrand-token'}).game;
 assert.equal(g.victoryRoad.rolls[0].gateId,'identity');assert.equal(g.victoryRoad.rolls[0].shiny,shiny);
 assert.equal(W.finish(g,sliceId,'replacement','resolved').duplicate,true);
 assert.equal(W.accept(g,sliceId,'a').window,undefined);
});
test('V3 Referee gate replacement capture and reversal retain replay without deleting history',()=>{
 const W=require('../post-roll-window'),F=require('../referee-route-reroll');let {g,ref}=fixture();
 const opened=W.open(g,ref);g=W.begin(opened.game,opened.window.id,'a','effect').game;
 const activity={id:'effect',payload:{tokenId:'reroll-token',postRollWindowId:opened.window.id}};g.state.interactionEvents=[activity];
 const key=JSON.stringify([opened.window.identity,opened.window.revision]);g.postRollReplay={[key]:'identity'};
 const before=structuredClone(g);F.finish(g,activity,'resolved');assert.equal(g.victoryRoad.rolls[0].gateId,'identity');
 const decision={postRollPrivate:F.capture(before,g,'effect')};assert.equal(F.reason(g,decision),'');
 const later=structuredClone(g);later.victoryRoad.rolls[0].rewardStatus='completed';assert.match(F.reason(later,decision),/later Victory Road/);
 const count=g.victoryRoad.events.length;F.reverse(g,decision,false);assert.deepEqual(g.victoryRoad.rolls[0],before.victoryRoad.rolls[0]);assert.equal(g.victoryRoad.events.length,count);
 F.finish(g,activity,'resolved');assert.equal(g.victoryRoad.rolls[0].gateId,'identity');assert.equal(g.postRollReplay[key],'identity');
});
test('V3 Gate declaration consumes its exact Reroll once and creates a normal Referee response event',()=>{
 const F=require('../referee-route-reroll'),W=require('../post-roll-window');const {g,ref}=fixture();
 const token={id:'reroll-copy',type:'TOKEN',name:'Reroll',tokenDefinitionId:'reroll-token'};
 Object.assign(g.state.players[0],{name:'A',balance:5000,inventory:[token]});
 const next=F.declare(g,{playerId:'a',victoryRoadRollId:ref.rollId,spinStage:'gate'},token,'now');
 assert.equal(g.state.players[0].inventory.length,1);assert.equal(next.state.players[0].inventory.length,0);
 const event=next.state.interactionEvents[0];assert.equal(event.payload.responsesAllowed,true);assert.equal(event.payload.victoryRoadRollId,ref.rollId);assert.equal(next.state.tokenConsumptions.length,1);
 assert.throws(()=>W.accept(next,event.payload.postRollWindowId,'a'),/response/);
 F.finish(next,event,'negated');assert.equal(next.victoryRoad.rolls[0].gateId,g.victoryRoad.rolls[0].gateId);assert.equal(next.state.players[0].inventory.length,0);
 assert.equal(W.windowFor(next,event.payload.postRollWindowId).window.status,'decision');
});
test('V3 authenticated spin commands bind retries, reject foreign control and stop unsupported slices before payment',t=>{
 const C=require('../victory-road-roll-commands');const {g,ref}=fixture();g.members=[{userId:'host',role:'owner'}];Object.assign(g.state.players[0],{siteUserId:'alice',name:'A',balance:5000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]});
 const c={command:'reroll-spin',playerId:'a',rollId:ref.rollId,spinStage:'gate',tokenId:'rr',requestId:'reroll',expectedVersion:1};
 assert.equal(C.execute(g,'host',c,'now').status,403);assert.equal(C.execute(g,'bob',c,'now').status,403);
 const r=C.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);assert.equal(r.game.state.players[0].inventory.length,0);
 r.game.version++;assert.equal(C.execute(r.game,'alice',c,'now').duplicate,true);
 assert.equal(C.execute(r.game,'alice',{...c,tokenId:'different'},'now').ok,false);
 const accept={...c,command:'accept-spin',requestId:'accept'};delete accept.tokenId;
 assert.equal(C.execute(r.game,'host',{...accept,expectedVersion:2},'now').ok,false);
 const accepted=C.execute(g,'host',accept,'now');assert.equal(accepted.ok,true,accepted.reason);assert.equal(accepted.game.victoryRoad.rolls[0].gateAcceptedAt,'now');
 assert.equal(C.execute(accepted.game,'alice',c,'now').ok,false);
 const slice=fixture(true).g;slice.members=g.members;Object.assign(slice.state.players[0],g.state.players[0]);const before=structuredClone(slice);
 const runtime=require('../victory-road-runtime');
 t.mock.method(require('../victory-road-eligibility'),'pool',(game,roll)=>runtime.legalSlicePool(roll.gateId,roll.wheelPlacement??roll.placement,()=>undefined));
 const unavailable=C.execute(slice,'alice',{...c,spinStage:'slice'},'now');assert.equal(unavailable.ok,false);assert.match(unavailable.reason,/No Token was spent/);assert.deepEqual(slice,before);
});
test('V3 live eligibility never treats unfinished rewards as illegal or changes their weights',()=>{
 const {g}=fixture(true),roll=g.victoryRoad.rolls[0],E=require('../victory-road-eligibility');
 assert.equal(E.forRoll(g,roll)('rebrand-token'),true);assert.equal(E.forRoll(g,roll)('classy'),true);
 const runtime=require('../victory-road-runtime'),eligible=E.forRoll(g,roll);
 const live=E.pool(g,roll);assert.ok(live.length);
 assert.throws(()=>runtime.legalSlicePool(roll.gateId,roll.wheelPlacement??roll.placement,id=>id===live[0].id?undefined:eligible(id)),/Eligibility is unresolved/);
});

test('V3 owner draws one authoritative reward only after Gate acceptance; host cannot generate a fresh draw',()=>{
 let {g,ref}=fixture(false,true);g.members=[{userId:'host',role:'owner'}];g.state.players[0].siteUserId='alice';
 const C=require('../victory-road-roll-commands'),c={command:'draw-reward',playerId:'a',rollId:ref.rollId,spinStage:'gate',requestId:'draw',expectedVersion:1};
 assert.equal(C.execute(g,'alice',c,'now').ok,false);assert.equal(C.execute(g,'host',c,'now').status,403);
 g=C.execute(g,'host',{...c,command:'accept-spin',requestId:'accept'},'now').game;
 const result=C.execute(g,'alice',c,'later');assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));
 assert.equal(g.victoryRoad.rolls[0].stage,'reward-pending');assert.equal(g.postRollWindows.find(w=>w.source.stage==='slice').status,'decision');
 assert.equal(C.execute(g,'alice',c,'later').duplicate,true);
 assert.equal(require('../victory-road-rewards').execute(g,'alice',{command:'claim',playerId:'a',rollId:ref.rollId,requestId:'claim',expectedVersion:1},'later').ok,false);
 const W=require('../post-roll-window'),window=g.postRollWindows.find(w=>w.source.stage==='slice');
 g=W.begin(g,window.id,'a','replacement').game;g=W.finish(g,window.id,'replacement','resolved',{result:'starter-pack'}).game;
 const accepted=C.execute(g,'host',{...c,command:'accept-spin',spinStage:'slice',requestId:'accept-reward'},'later');assert.equal(accepted.ok,true,accepted.reason);
 assert.ok(accepted.game.victoryRoad.rolls[0].sliceAcceptedAt);
 const claimed=require('../victory-road-rewards').execute(accepted.game,'alice',{command:'claim',playerId:'a',rollId:ref.rollId,requestId:'collect',expectedVersion:1},'later');
 assert.equal(claimed.ok,true,claimed.reason);assert.equal(claimed.game.state.players[0].inventory.length,3);
});
test('V3 actual Immunity negates a self Gate Reroll without changing its saved result',()=>{
 const {g,ref}=fixture(),F=require('../referee-route-reroll'),P=require('../referee-priority'),pass=require('../referee-pass-command'),responses=require('../referee-response-command'),resolve=require('../referee-response-resolution');
 const token={id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};
 Object.assign(g.state.players[0],{name:'A',balance:5000,inventory:[token]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[{id:'imm',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 let next=F.declare(g,{playerId:'a',victoryRoadRollId:ref.rollId,spinStage:'gate'},token,'now');
 assert.deepEqual(next.state.players.map(p=>p.balance),[5000,0]);const activityId=next.state.interactionEvents[0].id;
 let event=next.state.interactionEvents[0],step=P.currentInteractionPromptStep(event),priority=P.ensureInteractionPromptPriority(event,step,next.state);
 if(priority.currentPriorityPlayerId==='a'){const r=pass.apply(next,{requestId:'a-pass',activityId,promptId:step.id,playerId:'a',expectedVersion:next.version});assert.equal(r.ok,true,r.error);next=r.game;}
 const responded=responses.apply(next,{requestId:'immunity',activityId,promptId:step.id,playerId:'b',inventoryRecordId:'imm',expectedVersion:next.version});assert.equal(responded.ok,true,responded.error);
 next=require('./referee-response-fixture').passAll(responded.game);step=P.currentInteractionPromptStep(next.state.interactionEvents[0]);
 const resolved=resolve.apply(next,{requestId:'resolve-imm',activityId,promptId:step.id,playerId:'b',expectedVersion:next.version});assert.equal(resolved.ok,true,resolved.error);
 next=resolved.game;
 const advance=require('../referee-auto-resolution').advance(next,activityId);next=advance.game;
 assert.equal(next.victoryRoad.rolls[0].gateId,g.victoryRoad.rolls[0].gateId);assert.equal(next.victoryRoad.rolls[0].gateRevision,undefined);
 assert.deepEqual(next.state.players.map(p=>p.balance),[5000,0]);assert.equal(next.postRollWindows[0].status,'decision');
 assert.equal(next.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
});
test('V3 whole-use undo restores private Gate result, exact Token and unchanged Payday balances',()=>{
 const {g,ref}=fixture(),C=require('../victory-road-roll-commands'),U=require('../undo-commands');g.members=[{userId:'host',role:'owner'}];
 Object.assign(g.state.players[0],{siteUserId:'alice',name:'A',balance:5000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 const c={command:'reroll-spin',playerId:'a',rollId:ref.rollId,spinStage:'gate',tokenId:'rr',requestId:'declare',expectedVersion:1};
 let next=C.execute(g,'alice',c,'now').game;next=require('./referee-response-fixture').passAll(next);
 const event=next.state.interactionEvents[0];next=require('../referee-auto-resolution').advance(next,event.id).game;assert.equal(next.state.interactionEvents[0].status,'resolved');assert.equal(next.victoryRoad.rolls[0].gateRevision,2);
 const decision=next.undoFoundation.decisions.at(-1),undo={command:'undo-referee-use',decisionId:decision.id,requestId:'whole-undo',expectedVersion:next.version};
 const result=U.execute(next,'host',undo,'later');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.victoryRoad.rolls[0].gateId,g.victoryRoad.rolls[0].gateId);assert.equal(result.game.victoryRoad.rolls[0].gateRevision,undefined);
 assert.deepEqual(result.game.state.players.map(p=>p.balance),[5000,0]);assert.equal(result.game.state.players[0].inventory.filter(i=>i.id==='rr').length,1);
 assert.equal(U.execute(result.game,'host',undo,'later').duplicate,true);assert.equal(C.execute(result.game,'alice',c,'later').duplicate,true);
});

test('V3 actual Immunity negates a self reward Reroll without changing its saved result',()=>{
 const {g,ref}=fixture(true,true),F=require('../referee-route-reroll'),P=require('../referee-priority'),pass=require('../referee-pass-command'),responses=require('../referee-response-command'),resolve=require('../referee-response-resolution');
 const token={id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};
 Object.assign(g.state.players[0],{name:'A',balance:5000,inventory:[token]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[{id:'imm',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 let next=F.declare(g,{playerId:'a',victoryRoadRollId:ref.rollId,spinStage:'slice'},token,'now');
 assert.deepEqual(next.state.players.map(p=>p.balance),[5000,0]);const activityId=next.state.interactionEvents[0].id;
 let event=next.state.interactionEvents[0],step=P.currentInteractionPromptStep(event),priority=P.ensureInteractionPromptPriority(event,step,next.state);
 if(priority.currentPriorityPlayerId==='a'){const r=pass.apply(next,{requestId:'a-pass',activityId,promptId:step.id,playerId:'a',expectedVersion:next.version});assert.equal(r.ok,true,r.error);next=r.game;}
 const responded=responses.apply(next,{requestId:'immunity',activityId,promptId:step.id,playerId:'b',inventoryRecordId:'imm',expectedVersion:next.version});assert.equal(responded.ok,true,responded.error);
 next=require('./referee-response-fixture').passAll(responded.game);step=P.currentInteractionPromptStep(next.state.interactionEvents[0]);
 const resolved=resolve.apply(next,{requestId:'resolve-imm',activityId,promptId:step.id,playerId:'b',expectedVersion:next.version});assert.equal(resolved.ok,true,resolved.error);
 next=resolved.game;
 const advance=require('../referee-auto-resolution').advance(next,activityId);next=advance.game;
 assert.equal(next.victoryRoad.rolls[0].sliceId,g.victoryRoad.rolls[0].sliceId);assert.equal(next.victoryRoad.rolls[0].sliceRevision,undefined);
 assert.deepEqual(next.state.players.map(p=>p.balance),[5000,0]);assert.equal(next.postRollWindows[0].status,'decision');
 assert.equal(next.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
});
test('V3 whole-use undo restores private reward result, exact Token and unchanged Payday balances',()=>{
 const {g,ref}=fixture(true,true),C=require('../victory-road-roll-commands'),U=require('../undo-commands');g.members=[{userId:'host',role:'owner'}];
 Object.assign(g.state.players[0],{siteUserId:'alice',name:'A',balance:5000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 const c={command:'reroll-spin',playerId:'a',rollId:ref.rollId,spinStage:'slice',tokenId:'rr',requestId:'declare',expectedVersion:1};
 let next=C.execute(g,'alice',c,'now').game;next=require('./referee-response-fixture').passAll(next);
 const event=next.state.interactionEvents[0];next=require('../referee-auto-resolution').advance(next,event.id).game;assert.equal(next.state.interactionEvents[0].status,'resolved');assert.equal(next.victoryRoad.rolls[0].sliceRevision,2);
 const decision=next.undoFoundation.decisions.at(-1),undo={command:'undo-referee-use',decisionId:decision.id,requestId:'whole-undo',expectedVersion:next.version};
 const result=U.execute(next,'host',undo,'later');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.victoryRoad.rolls[0].sliceId,g.victoryRoad.rolls[0].sliceId);assert.equal(result.game.victoryRoad.rolls[0].sliceRevision,undefined);
 assert.deepEqual(result.game.state.players.map(p=>p.balance),[5000,0]);assert.equal(result.game.state.players[0].inventory.filter(i=>i.id==='rr').length,1);
 assert.equal(U.execute(result.game,'host',undo,'later').duplicate,true);assert.equal(C.execute(result.game,'alice',c,'later').duplicate,true);
});

test('Discovery V3 actual Immunity negates a self reward Reroll without changing its saved result',()=>{
 const {g,ref}=fixture(true,'discovery'),F=require('../referee-route-reroll'),P=require('../referee-priority'),pass=require('../referee-pass-command'),responses=require('../referee-response-command'),resolve=require('../referee-response-resolution');
 const token={id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};
 Object.assign(g.state.players[0],{name:'A',balance:5000,inventory:[token]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[{id:'imm',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 let next=F.declare(g,{playerId:'a',victoryRoadRollId:ref.rollId,spinStage:'slice'},token,'now');
 assert.deepEqual(next.state.players.map(p=>p.balance),[5000,0]);const activityId=next.state.interactionEvents[0].id;
 let event=next.state.interactionEvents[0],step=P.currentInteractionPromptStep(event),priority=P.ensureInteractionPromptPriority(event,step,next.state);
 if(priority.currentPriorityPlayerId==='a'){const r=pass.apply(next,{requestId:'a-pass',activityId,promptId:step.id,playerId:'a',expectedVersion:next.version});assert.equal(r.ok,true,r.error);next=r.game;}
 const responded=responses.apply(next,{requestId:'immunity',activityId,promptId:step.id,playerId:'b',inventoryRecordId:'imm',expectedVersion:next.version});assert.equal(responded.ok,true,responded.error);
 next=require('./referee-response-fixture').passAll(responded.game);step=P.currentInteractionPromptStep(next.state.interactionEvents[0]);
 const resolved=resolve.apply(next,{requestId:'resolve-imm',activityId,promptId:step.id,playerId:'b',expectedVersion:next.version});assert.equal(resolved.ok,true,resolved.error);
 next=resolved.game;
 const advance=require('../referee-auto-resolution').advance(next,activityId);next=advance.game;
 assert.equal(next.victoryRoad.rolls[0].sliceId,g.victoryRoad.rolls[0].sliceId);assert.equal(next.victoryRoad.rolls[0].sliceRevision,undefined);
 assert.deepEqual(next.state.players.map(p=>p.balance),[5000,0]);assert.equal(next.postRollWindows[0].status,'decision');
 assert.equal(next.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
});
test('Discovery V3 whole-use undo restores private reward result, exact Token and unchanged Payday balances',()=>{
 const {g,ref}=fixture(true,'discovery'),C=require('../victory-road-roll-commands'),U=require('../undo-commands');g.members=[{userId:'host',role:'owner'}];
 Object.assign(g.state.players[0],{siteUserId:'alice',name:'A',balance:5000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 const c={command:'reroll-spin',playerId:'a',rollId:ref.rollId,spinStage:'slice',tokenId:'rr',requestId:'declare',expectedVersion:1};
 let next=C.execute(g,'alice',c,'now').game;next=require('./referee-response-fixture').passAll(next);
 const event=next.state.interactionEvents[0];next=require('../referee-auto-resolution').advance(next,event.id).game;assert.equal(next.state.interactionEvents[0].status,'resolved');assert.equal(next.victoryRoad.rolls[0].sliceRevision,2);
 const decision=next.undoFoundation.decisions.at(-1),undo={command:'undo-referee-use',decisionId:decision.id,requestId:'whole-undo',expectedVersion:next.version};
 const result=U.execute(next,'host',undo,'later');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.victoryRoad.rolls[0].sliceId,g.victoryRoad.rolls[0].sliceId);assert.equal(result.game.victoryRoad.rolls[0].sliceRevision,undefined);
 assert.deepEqual(result.game.state.players.map(p=>p.balance),[5000,0]);assert.equal(result.game.state.players[0].inventory.filter(i=>i.id==='rr').length,1);
 assert.equal(U.execute(result.game,'host',undo,'later').duplicate,true);assert.equal(C.execute(result.game,'alice',c,'later').duplicate,true);
});
test('Discovery combined pool classifies every reward and preserves placement weights; replacements retain Gate and Shiny',()=>{
 const E=require('../victory-road-eligibility'),R=require('../victory-road-runtime'),W=require('../post-roll-window');
 for(let rank=1;rank<=5;rank++){
  const {g,ref}=fixture(true,'discovery'),roll=g.victoryRoad.rolls[0];
  roll.wheelPlacement=rank;
  const pool=E.pool(g,roll),baseline=R.slicePool('discovery',rank);
  assert.equal(pool.length,10);
  assert.deepEqual(pool.map(p=>[p.id,p.weight]),baseline.map(p=>[p.id,p.weight]));
  for(const entry of pool){
   let opened=W.open(g,ref),next=W.begin(opened.game,opened.window.id,'a','replace').game;
   next=W.finish(next,opened.window.id,'replace','resolved',{result:entry.id}).game;
   assert.equal(next.victoryRoad.rolls[0].sliceId,entry.id);
   assert.equal(next.victoryRoad.rolls[0].gateId,'discovery');
   assert.equal(next.victoryRoad.rolls[0].shiny,roll.shiny);
   assert.deepEqual(next.state,g.state);
  }
 }
});

test('Mastery V3 actual Immunity negates a self reward Reroll without changing its saved result',()=>{
 const {g,ref}=fixture(true,'mastery'),F=require('../referee-route-reroll'),P=require('../referee-priority'),pass=require('../referee-pass-command'),responses=require('../referee-response-command'),resolve=require('../referee-response-resolution');
 const token={id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};
 Object.assign(g.state.players[0],{name:'A',balance:5000,inventory:[token]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[{id:'imm',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 let next=F.declare(g,{playerId:'a',victoryRoadRollId:ref.rollId,spinStage:'slice'},token,'now');
 assert.deepEqual(next.state.players.map(p=>p.balance),[5000,0]);const activityId=next.state.interactionEvents[0].id;
 let event=next.state.interactionEvents[0],step=P.currentInteractionPromptStep(event),priority=P.ensureInteractionPromptPriority(event,step,next.state);
 if(priority.currentPriorityPlayerId==='a'){const r=pass.apply(next,{requestId:'a-pass',activityId,promptId:step.id,playerId:'a',expectedVersion:next.version});assert.equal(r.ok,true,r.error);next=r.game;}
 const responded=responses.apply(next,{requestId:'immunity',activityId,promptId:step.id,playerId:'b',inventoryRecordId:'imm',expectedVersion:next.version});assert.equal(responded.ok,true,responded.error);
 next=require('./referee-response-fixture').passAll(responded.game);step=P.currentInteractionPromptStep(next.state.interactionEvents[0]);
 const resolved=resolve.apply(next,{requestId:'resolve-imm',activityId,promptId:step.id,playerId:'b',expectedVersion:next.version});assert.equal(resolved.ok,true,resolved.error);
 next=resolved.game;
 const advance=require('../referee-auto-resolution').advance(next,activityId);next=advance.game;
 assert.equal(next.victoryRoad.rolls[0].sliceId,g.victoryRoad.rolls[0].sliceId);assert.equal(next.victoryRoad.rolls[0].sliceRevision,undefined);
 assert.deepEqual(next.state.players.map(p=>p.balance),[5000,0]);assert.equal(next.postRollWindows[0].status,'decision');
 assert.equal(next.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
});
test('Mastery V3 whole-use undo restores private reward result, exact Token and unchanged Payday balances',()=>{
 const {g,ref}=fixture(true,'mastery'),C=require('../victory-road-roll-commands'),U=require('../undo-commands');g.members=[{userId:'host',role:'owner'}];
 Object.assign(g.state.players[0],{siteUserId:'alice',name:'A',balance:5000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 const c={command:'reroll-spin',playerId:'a',rollId:ref.rollId,spinStage:'slice',tokenId:'rr',requestId:'declare',expectedVersion:1};
 let next=C.execute(g,'alice',c,'now').game;next=require('./referee-response-fixture').passAll(next);
 const event=next.state.interactionEvents[0];next=require('../referee-auto-resolution').advance(next,event.id).game;assert.equal(next.state.interactionEvents[0].status,'resolved');assert.equal(next.victoryRoad.rolls[0].sliceRevision,2);
 const decision=next.undoFoundation.decisions.at(-1),undo={command:'undo-referee-use',decisionId:decision.id,requestId:'whole-undo',expectedVersion:next.version};
 const result=U.execute(next,'host',undo,'later');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.victoryRoad.rolls[0].sliceId,g.victoryRoad.rolls[0].sliceId);assert.equal(result.game.victoryRoad.rolls[0].sliceRevision,undefined);
 assert.deepEqual(result.game.state.players.map(p=>p.balance),[5000,0]);assert.equal(result.game.state.players[0].inventory.filter(i=>i.id==='rr').length,1);
 assert.equal(U.execute(result.game,'host',undo,'later').duplicate,true);assert.equal(C.execute(result.game,'alice',c,'later').duplicate,true);
});
for(const gate of ['mastery','format'])test(`${gate} combined pool classifies every reward and preserves placement weights; replacements retain Gate and Shiny`,()=>{
 const E=require('../victory-road-eligibility'),R=require('../victory-road-runtime'),W=require('../post-roll-window');
 for(let rank=1;rank<=5;rank++){
  const {g,ref}=fixture(true,gate),roll=g.victoryRoad.rolls[0];
  roll.wheelPlacement=rank;
  const pool=E.pool(g,roll),baseline=R.slicePool(gate,rank);
  assert.equal(pool.length,10);
  assert.deepEqual(pool.map(p=>[p.id,p.weight]),baseline.map(p=>[p.id,p.weight]));
  for(const entry of pool){
   let opened=W.open(g,ref),next=W.begin(opened.game,opened.window.id,'a','replace').game;
   next=W.finish(next,opened.window.id,'replace','resolved',{result:entry.id}).game;
   assert.equal(next.victoryRoad.rolls[0].sliceId,entry.id);
   assert.equal(next.victoryRoad.rolls[0].gateId,gate);
   assert.equal(next.victoryRoad.rolls[0].shiny,roll.shiny);
   assert.deepEqual(next.state,g.state);
  }
 }
});

for(const gate of ['token','format'])test(`${gate} V4 actual Immunity negates a self reward Reroll without changing its saved result`,()=>{
 const {g,ref}=fixture(true,gate),F=require('../referee-route-reroll'),P=require('../referee-priority'),pass=require('../referee-pass-command'),responses=require('../referee-response-command'),resolve=require('../referee-response-resolution');
 const token={id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};
 Object.assign(g.state.players[0],{name:'A',balance:5000,inventory:[token]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[{id:'imm',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 let next=F.declare(g,{playerId:'a',victoryRoadRollId:ref.rollId,spinStage:'slice'},token,'now');
 assert.deepEqual(next.state.players.map(p=>p.balance),[5000,0]);const activityId=next.state.interactionEvents[0].id;
 let event=next.state.interactionEvents[0],step=P.currentInteractionPromptStep(event),priority=P.ensureInteractionPromptPriority(event,step,next.state);
 if(priority.currentPriorityPlayerId==='a'){const r=pass.apply(next,{requestId:'a-pass',activityId,promptId:step.id,playerId:'a',expectedVersion:next.version});assert.equal(r.ok,true,r.error);next=r.game;}
 const responded=responses.apply(next,{requestId:'immunity',activityId,promptId:step.id,playerId:'b',inventoryRecordId:'imm',expectedVersion:next.version});assert.equal(responded.ok,true,responded.error);
 next=require('./referee-response-fixture').passAll(responded.game);step=P.currentInteractionPromptStep(next.state.interactionEvents[0]);
 const resolved=resolve.apply(next,{requestId:'resolve-imm',activityId,promptId:step.id,playerId:'b',expectedVersion:next.version});assert.equal(resolved.ok,true,resolved.error);
 next=resolved.game;
 const advance=require('../referee-auto-resolution').advance(next,activityId);next=advance.game;
 assert.equal(next.victoryRoad.rolls[0].sliceId,g.victoryRoad.rolls[0].sliceId);assert.equal(next.victoryRoad.rolls[0].sliceRevision,g.victoryRoad.rolls[0].sliceRevision);
 assert.deepEqual(next.state.players.map(p=>p.balance),[5000,0]);assert.equal(next.postRollWindows[0].status,'decision');
 assert.equal(next.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
});
for(const gate of ['token','format'])test(`${gate} V4 whole-use undo restores private reward result, exact Token and unchanged Payday balances`,()=>{
 const {g,ref}=fixture(true,gate),C=require('../victory-road-roll-commands'),U=require('../undo-commands');g.members=[{userId:'host',role:'owner'}];
 Object.assign(g.state.players[0],{siteUserId:'alice',name:'A',balance:5000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 const c={command:'reroll-spin',playerId:'a',rollId:ref.rollId,spinStage:'slice',tokenId:'rr',requestId:'declare',expectedVersion:1};
 let next=C.execute(g,'alice',c,'now').game;next=require('./referee-response-fixture').passAll(next);
 const event=next.state.interactionEvents[0];next=require('../referee-auto-resolution').advance(next,event.id).game;assert.equal(next.state.interactionEvents[0].status,'resolved');assert.equal(next.victoryRoad.rolls[0].sliceRevision,2);
 const decision=next.undoFoundation.decisions.at(-1),undo={command:'undo-referee-use',decisionId:decision.id,requestId:'whole-undo',expectedVersion:next.version};
 const result=U.execute(next,'host',undo,'later');assert.equal(result.ok,true,result.error);
 assert.deepEqual(result.game.victoryRoad.rolls[0].tokenWheel,g.victoryRoad.rolls[0].tokenWheel);assert.equal(result.game.victoryRoad.rolls[0].sliceId,g.victoryRoad.rolls[0].sliceId);assert.equal(result.game.victoryRoad.rolls[0].sliceRevision,g.victoryRoad.rolls[0].sliceRevision);
 assert.deepEqual(result.game.state.players.map(p=>p.balance),[5000,0]);assert.equal(result.game.state.players[0].inventory.filter(i=>i.id==='rr').length,1);
 assert.equal(U.execute(result.game,'host',undo,'later').duplicate,true);assert.equal(C.execute(result.game,'alice',c,'later').duplicate,true);
});

test('Festival Reroll targets one personal Gate and preserves the other Gate and Shiny result',()=>{
 const {g,ref}=fixture(),W=require('../post-roll-window');
 const roll=g.victoryRoad.rolls[0];
 roll.personalGateIds=[roll.gateId,'training'];
 const before=structuredClone(roll);
 const opened=W.open(g,ref),begun=W.begin(opened.game,opened.window.id,'a','reroll-slot');
 assert.throws(()=>W.finish(begun.game,opened.window.id,'reroll-slot','resolved',{optionIndex:1,result:before.gateId}),/no longer legal/);
 const finished=W.finish(begun.game,opened.window.id,'reroll-slot','resolved',{optionIndex:1,result:'discovery'});
 const saved=JSON.parse(JSON.stringify(finished.game.victoryRoad.rolls[0]));
 assert.deepEqual(saved.personalGateIds,[before.gateId,'discovery']);assert.equal(saved.shiny,before.shiny);
 assert.equal(saved.gateRevision,2);
});

for(const [name,slice,kind] of [['ordinary Gate',false,true],['reward wheel',true,true],['Token wheel',true,'token'],['Festival Gate',false,true]]){
 test('Drag Under '+name+' uses the private picker, Referee, ordered undo and retained replay',async()=>{
  const {g,ref}=fixture(slice,kind);
  if(name==='Festival Gate'){
    const roll=g.victoryRoad.rolls[0];
    roll.personalGateIds=[roll.gateId,'token'];roll.roadToll={paid:true,optionIndex:0};
  }
  await require('./drag-under-reward-fixture')(g,ref.stage);
 });
}

test('House Odds victory-road fixture().g undo and replay',()=>require('./house-odds-fixture')(fixture().g));

test('House Odds victory-road fixture(true).g undo and replay',()=>require('./house-odds-fixture')(fixture(true).g));
test('House Odds respects paid Festival Gate slot during undo and replay',()=>{
  const {g}=fixture(false,true),roll=g.victoryRoad.rolls[0];
  roll.personalGateIds=[roll.gateId,'token'];roll.roadToll={paid:true,optionIndex:0};
  require('./house-odds-fixture')(g);
});
test('House Odds Token wheel undo and replay',()=>require('./house-odds-fixture')(fixture(true,'token').g));
