'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const source=require('../class-ruin-shards'),route=require('../route-action-commands'),undo=require('../undo-commands');
const {tmShopData}=require('../shop-data');
function shopping(){
 const g=require('./ruin-research-fixture').researchGame(),s=g.state;
 s.currentPhase='shop';s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
 return g;
}
const categories={Red:'Physical',Blue:'Special',Green:'Status'};
function recipe(g,color){
 g.state.players[0].inventory=['Red','Blue','Green'].flatMap(c=>Array.from({length:3},(_,i)=>({id:c+i,color:c,name:c+' Shard',type:'SHARD',sourceType:'class-ruin-research'})));
 return {requestId:'craft',command:'ruin-workshop',expectedVersion:g.version,playerId:'ninja',color,tmId:tmShopData.find(p=>p.category===categories[color]&&!p.cannotPurchase&&!p.shopAction).id};
}
test('Excavation replaces the reveal, spends an Action, survives reload and replays the same three rolls after grouped undo',()=>{
 const g=require('./premium-route-fixture')(),p=g.state.players[0];p.trainerClass=g.state.classStateByPlayerId.a.className='Ruin Maniac';
 const c={command:'explore',requestId:'dig',routeNumber:1,playerId:'a',excavate:true,expectedVersion:g.version};
 assert.equal(route.execute(g,'host',c,'now').status,403);
 const r=route.execute(g,'alice',c,'now');assert.ok(r.ok,r.error);
 const saved=JSON.parse(JSON.stringify(r.game)),s=saved.state;
 assert.equal(s.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults.length,0);
 assert.equal(s.players[0].inventory.length,3);assert.equal(source.offered(saved,'a'),false);
 assert.equal(route.execute(saved,'alice',c,'now').duplicate,true);
 const d=saved.undoFoundation.decisions.at(-1),cmd={command:'undo-action',decisionId:d.id,requestId:'undo',expectedVersion:saved.version};
 const broken=structuredClone(saved);broken.state.players[0].inventory.pop();
 const groups=require('../action-undo-groups');assert.equal(groups.execute(broken,'host',cmd,'later',undo.execute).ok,false);
 const rev=groups.execute(saved,'host',cmd,'later',undo.execute);assert.ok(rev.ok,rev.error);
 assert.deepEqual(rev.game.state.players[0].inventory,[]);assert.ok(source.offered(rev.game,'a'));
 const again=route.execute(rev.game,'alice',{...c,requestId:'again',expectedVersion:rev.game.version},'later');assert.ok(again.ok,again.error);
 assert.deepEqual(again.outcome.shardColors,r.outcome.shardColors);
});
test('Workshop and copied recipes use battle categories even for generic listings and aliases',()=>{
 const g=shopping(),c=recipe(g,'Red');
 const offers=source.copyRecipes(g,c.playerId,{record:{}});
 const seen=new Set();
 for(const {color,products} of offers){
  for(const {id} of products){
   assert.ok(!seen.has(id));seen.add(id);
  }
  for(const name of ({Red:['Earthquake','Payday'],Blue:['Ice Beam','Bubblebeam'],Green:['Aqua Ring']})[color]){
   const tmId=products.find(p=>p.name===name)?.id;
   assert.ok(tmId,name);
   assert.equal(source.execute(g,'owner',{...c,color:color==='Red'?'Green':'Red',tmId}).status,409);
   const result=source.execute(g,'owner',{...c,color,tmId});
   assert.equal(result.game.state.players[0].inventory.at(-1).catalogId,tmId);
  }
 }
 assert.deepEqual(seen,new Set(tmShopData.filter(p=>!p.cannotPurchase&&!p.shopAction).map(p=>p.id)));
});
for(const color of Object.keys(categories))test('Workshop exchanges exactly three '+color+' Shards, enforces category, and restores the exact copies on undo',()=>{
 const g=shopping(),c=recipe(g,color),p=g.state.players[0];
 assert.equal(source.execute(g,'stranger',c).status,403);
 assert.equal(source.execute(g,'owner',{...c,color:color==='Red'?'Blue':'Red'}).ok,false);
 const short=structuredClone(g);short.state.players[0].inventory.find(i=>i.color===color).reserved=true;
 assert.equal(source.execute(short,'owner',c).ok,false);
 const malformed=structuredClone(g);delete malformed.state.players[0].inventory.find(i=>i.color===color).id;
 assert.equal(source.execute(malformed,'owner',c).ok,false);
 const crafted=source.execute(g,'owner',c);assert.ok(crafted.ok,crafted.error);
 const saved=JSON.parse(JSON.stringify(crafted.game)),inventory=saved.state.players[0].inventory,d=saved.undoFoundation.decisions.at(-1);
 assert.equal(inventory.length,7);assert.equal(inventory.at(-1).catalogId,c.tmId);assert.equal(source.execute(saved,'owner',c).duplicate,true);
 const missing=structuredClone(saved);missing.state.players[0].inventory.pop();assert.ok(source.reason(missing,d));
 assert.equal(source.reason(saved,d),'');source.reverse(saved,d);assert.deepEqual(saved.state.players[0].inventory,p.inventory);
});
for(const call of ['heads','tails'])test('a rival Plasma Grunt can answer Workshop with '+call,t=>{
 const g=shopping(),c=recipe(g,"Red");
 Object.assign(g.state.players[1],{trainerClass:'Plasma Grunt',trainerClassInstanceId:'plasma'});
 g.state.classStateByPlayerId.aroma={className:'Plasma Grunt',instanceId:'plasma'};
 require('./payday-test-helper').attach(g);
 const declared=source.execute(g,'owner',c);assert.ok(declared.ok,declared.error);
 let next=declared.game;const e=next.state.interactionEvents[0];
 assert.ok(source.isRoot(e));
 assert.equal(next.state.players[0].inventory.length,6);
 const priority=require('../referee-priority'),pass=require('../referee-pass-command');
 for(let i=0;i<4;i++){
  const event=next.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event);
  const id=priority.ensureInteractionPromptPriority(event,step,next.state).currentPriorityPlayerId;
  const cmd={requestId:'p'+i,activityId:e.id,promptId:step.id,playerId:id,expectedVersion:next.version};
  if(id==='aroma'){
   const played=require('../referee-response-command').apply(next,{...cmd,classAbility:'dirty-trick',call});
   assert.ok(played.ok,played.error);next=played.game;break;
  }
  next=pass.apply(next,cmd).game;
 }
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 next=require('./referee-response-fixture').passAll(next);
 const step=priority.currentInteractionPromptStep(next.state.interactionEvents[0]);
 const settled=require('../referee-response-resolution').apply(next,{requestId:'coin',activityId:e.id,promptId:step.id,playerId:'aroma',expectedVersion:next.version});
 assert.ok(settled.ok,settled.error);next=settled.game;
 if(call==='tails'){
  next=require('./referee-response-fixture').passAll(next);
  const done=require('../referee-resolution-command').apply(next,{requestId:'learn',activityId:e.id,promptId:'event:'+e.id,playerId:'ninja',expectedVersion:next.version});
  assert.ok(done.ok,done.error);next=done.game;
  assert.equal(next.state.players[0].inventory.at(-1).catalogId,c.tmId);
  const undo=require('../referee-resolution-undo'),d=next.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(next,d),'');undo.reverse(next,d);
 }
 assert.equal(next.state.players[0].inventory.some(i=>i.catalogId===c.tmId),false);
 if(call==='heads'){
   assert.deepEqual(next.state.players[0].inventory,declared.game.state.players[0].inventory);
   assert.equal(next.state.players[0].balance,declared.game.state.players[0].balance);
   const correction=require('../referee-resolution-undo'),d=next.undoFoundation.decisions.at(-1);
   assert.equal(correction.reason(next,d),'');correction.reverse(next,d);
   assert.equal(next.state.players[0].inventory.length,6);
   assert.equal(next.state.players[0].balance,5000);
 }
});
test('Personal Shard awards and exchanges incur no rival Payday fee, including with zero cash',()=>{
 const payday=require('./payday-test-helper');
 for(const phase of ['action','shop']){
  const g=phase==='shop'?shopping():require('./premium-route-fixture')();
  const p=g.state.players[0];p.trainerClass=g.state.classStateByPlayerId[p.id].className='Ruin Maniac';
  payday.attach(g);
  const api=phase==='shop'?source:route,user=phase==='shop'?'owner':'alice',c=phase==='shop'?recipe(g,'Red'):{command:'explore',requestId:'paydig',routeNumber:1,playerId:p.id,excavate:true,expectedVersion:g.version};
  g.state.players[0].balance=0;
  const r=api.execute(g,user,c,'now');assert.ok(r.ok,r.error);
  const saved=r.game,d=saved.undoFoundation.decisions.at(-1);
  assert.deepEqual(saved.state.players.map(p=>p.balance),g.state.players.map(p=>p.balance));
  const cmd={command:phase==='shop'?'undo':'undo-action',decisionId:d.id,expectedVersion:saved.version,requestId:'payroll-undo'};
  const rev=phase==='shop'?undo.execute(saved,'host',cmd,'later'):require('../action-undo-groups').execute(saved,'host',cmd,'later',undo.execute);
  assert.ok(rev.ok,rev.error);assert.deepEqual(rev.game.state.players.map(p=>p.balance),g.state.players.map(p=>p.balance));
 }
});
test('A copied Excavation and Family Visit share one Route spend and undo together',()=>{
 const g=require('./premium-route-fixture')(),s=g.state;
 s.players[0].trainerClass=s.classStateByPlayerId.a.className='Winstrate Family';
 require('./double-major-test-fixture')(s,'a','Ruin Maniac');
 s.pokemonRecords=[{id:'box',name:'Abra',trainerId:'a',rosterType:'Legacy',legacyPool:'battle-box',status:'Active'}];
 const r=route.execute(g,'alice',{command:'explore',requestId:'both',routeNumber:1,playerId:'a',familyVisit:true,excavate:true,expectedVersion:g.version},'now');
 assert.ok(r.ok,r.error);assert.equal(r.game.state.v2.actionPhaseBySeriesId.Kanto.spends.length,1);
 const choice=route.execute(r.game,'alice',{command:'family-visit-choose',requestId:'family',opportunityId:r.outcome.opportunityId,pokemonId:'box',playerId:'a',expectedVersion:r.game.version},'later');
 assert.ok(choice.ok,choice.error);
 const d=choice.game.undoFoundation.decisions.find(row=>row.excavationColors),cmd={command:'undo-action',decisionId:d.id,requestId:'undo',expectedVersion:choice.game.version};
 const rev=require('../action-undo-groups').execute(choice.game,'host',cmd,'later',undo.execute);
 assert.ok(rev.ok,rev.error);assert.deepEqual(rev.game.state.pokemonRecords,s.pokemonRecords);assert.deepEqual(rev.game.state.players[0].inventory,[]);
});
test('Workshop preserves Substitute, rejects altered inventory snapshots and closes when the source or Shopping window closes',()=>{
 const g=shopping(),c=recipe(g,'Blue');
 require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'n-1'},{gym:3,series:'Kanto',makeId:()=>'shield'});
 const r=source.execute(g,'owner',c);assert.ok(r.ok,r.error);
 assert.deepEqual(r.game.state.lingeringStatuses,g.state.lingeringStatuses);
 assert.ok(source.snapshotConflict(g,r.game.state));
 g.state.phaseState['Kanto:G3'].flowState='marketWatcher';assert.equal(source.execute(g,'owner',c).ok,false);
 g.state.phaseState['Kanto:G3'].flowState='shopping';g.state.modifierInstances=[{id:'suppression',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
 assert.equal(source.execute(g,'owner',c).ok,false);
});

test('Excavation leaves the Encounter Pro bonus available and grouped undo restores both entitlements',()=>{
 let g=require('./premium-route-fixture')(),p=g.state.players[0];
 p.trainerClass=g.state.classStateByPlayerId.a.className='Ruin Maniac';p.perks=['Encounter Pro'];
 function send(body){
  const r=route.execute(g,'alice',{...body,playerId:'a',requestId:body.command,expectedVersion:g.version},'now');
  assert.ok(r.ok,r.error);g=r.game;return r.outcome;
 }
 const dug=send({command:'explore',routeNumber:1,excavate:true,useEncounterPro:true});
 assert.ok(dug.nextOpportunityId);
 send({command:'draw',opportunityId:dug.nextOpportunityId});send({command:'acquire',actionId:dug.nextActionId});
 assert.equal(g.state.players[0].inventory.length,3);assert.equal(g.state.pokemonRecords.length,1);
 const d=g.undoFoundation.decisions.find(row=>row.excavationColors);
 const rev=require('../action-undo-groups').execute(g,'host',{command:'undo-action',requestId:'both',decisionId:d.id,expectedVersion:g.version},'later',undo.execute);
 assert.ok(rev.ok,rev.error);assert.ok(source.offered(rev.game,'a'));assert.ok(require('../perk-runtime').encounterProAvailable(rev.game.state,'a'));
 assert.deepEqual(rev.game.state.pokemonRecords,[]);
});
test('Shard Fusion Master Ball chooses a known resident, consumes four exact Shards and reopens the opportunity on undo',()=>{
 const g=require('./premium-route-fixture')(),s=g.state,p=s.players[0];
 p.trainerClass=s.classStateByPlayerId.a.className='Ruin Maniac';
 p.inventory=['Green','Red','Green','Blue','Red'].map((color,i)=>({id:'shard'+i,type:'SHARD',name:color+' Shard',color}));
 const r=s.v2.routeEncounterBySeriesId.Kanto.routes[0];r.privateKnowledgeByPlayerId.a=['caterpie'];
 require('./payday-test-helper').attach(g);p.balance=0;
 const start=route.execute(g,'alice',{command:'explore',playerId:'a',routeNumber:1,requestId:'visit',expectedVersion:g.version},'now');assert.ok(start.ok,start.error);
 const c={command:'fusion-master-ball',opportunityId:start.outcome.opportunityId,playerId:'a',residentId:'caterpie',requestId:'fusion',expectedVersion:start.game.version};
 assert.equal(route.execute(start.game,'host',c,'now').status,403);
 for(const changes of [{residentId:'eevee'},{tokenId:'forged'},{expectedVersion:-1}]){
   assert.equal(route.execute(start.game,'alice',{...c,...changes},'now').ok,false);
 }
 for(const change of [s=>s.players[0].inventory[0].reserved=true,s=>s.players[0].inventory[0].id='shard2',s=>s.players[0].trainerClass='Sage']){
   const changed=structuredClone(start.game);change(changed.state);assert.equal(route.execute(changed,'alice',c,'now').ok,false);
 }
 const used=route.execute(start.game,'alice',c,'now');assert.ok(used.ok,used.error);
 const saved=JSON.parse(JSON.stringify(used.game));assert.equal(route.execute(saved,'alice',c,'retry').duplicate,true);
 assert.deepEqual(saved.state.players[0].inventory,[p.inventory[3]]);assert.equal(saved.state.players[0].balance,0);
 assert.equal(saved.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].revisions[0].residentId,'caterpie');
 const op=saved.state.v2.routeEffectOperationsBySeriesId.Kanto.at(-1);
 assert.equal(op.consumedToken,undefined);assert.equal(op.shardFusionIds.length,4);
 const d=saved.undoFoundation.decisions.at(-1);
 const rev=undo.execute(saved,'host',{command:'undo',decisionId:d.id,expectedVersion:saved.version,requestId:'undo'},'later');
 assert.ok(rev.ok,rev.error);assert.deepEqual(rev.game.state.players[0].inventory,p.inventory);
 assert.equal(rev.game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities[0].status,'pending');
});
test('Extra Encounter allows a funded Shard Fusion before drawing and Embargo prevents spending',()=>{
 const g=require('./premium-route-fixture')(),s=g.state,p=s.players[0];p.trainerClass=s.classStateByPlayerId.a.className='Ruin Maniac';
 p.inventory=['Red','Green','Red','Green'].map((color,i)=>({id:'shard'+i,type:'SHARD',color}));
 p.inventory.push({id:'extra',name:'Extra Encounter Token'});s.v2.routeEncounterBySeriesId.Kanto.routes[0].publicDiscoveryResidentIds=['caterpie'];
 const visit=route.execute(g,'alice',{command:'extra-encounter',tokenId:'extra',playerId:'a',routeNumber:1,expectedVersion:g.version,requestId:'extra'},'now');
 assert.ok(visit.ok,visit.error);assert.equal(visit.outcome.resultId,'');
 const c={command:'fusion-master-ball',playerId:'a',opportunityId:visit.outcome.opportunityId,residentId:'caterpie',expectedVersion:visit.game.version,requestId:'select'};
 const blocked=structuredClone(visit.game);blocked.state.lingeringStatuses=[{type:'embargo',status:'active',targetPlayerId:'a',series:'Kanto',gym:3}];
 assert.equal(route.execute(blocked,'alice',c,'now').ok,false);assert.equal(blocked.state.players[0].inventory.length,4);
 assert.ok(route.execute(visit.game,'alice',c,'now').ok);
});
test('A historical Workshop Payday receipt reverses with its exact original Shards',()=>{
 const g=shopping(),c=recipe(g,'Green');require('./payday-test-helper').attach(g);
 const crafted=source.execute(g,'owner',c);assert.ok(crafted.ok,crafted.error);
 const saved=crafted.game,d=saved.undoFoundation.decisions.at(-1);
 const payment=require('../payday-costs').commit(saved,{affectedPlayerId:'payee',payerId:'ninja',paymentId:d.id+':payday',sourceEffectId:d.id},'then');
 d.paymentId=payment.id;
 const rev=undo.execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'legacy',expectedVersion:saved.version},'now');
 assert.ok(rev.ok,rev.error);assert.deepEqual(rev.game.state.players.map(p=>[p.balance,p.inventory]),g.state.players.map(p=>[p.balance,p.inventory]));
});
test('Grouped undo of an older paid Excavation restores its fee, allowance and inventory',()=>{
 const g=require('./premium-route-fixture')(),p=g.state.players[0];p.trainerClass=g.state.classStateByPlayerId.a.className='Ruin Maniac';
 require('./payday-test-helper').attach(g);
 const dug=route.execute(g,'alice',{command:'explore',excavate:true,playerId:'a',routeNumber:1,expectedVersion:g.version,requestId:'visit'},'then');
 assert.ok(dug.ok,dug.error);
 const saved=dug.game,d=saved.undoFoundation.decisions.at(-1),id=dug.outcome.actionId;
 d.visitPaymentIds=[require('../payday-costs').commit(saved,{affectedPlayerId:'payee',payerId:'a',sourceEffectId:id,paymentId:id+':excavation'},'then').id];
 const rev=require('../action-undo-groups').execute(saved,'host',{command:'undo-action',decisionId:d.id,expectedVersion:saved.version,requestId:'legacy'},'now',undo.execute);
 assert.ok(rev.ok,rev.error);assert.ok(source.offered(rev.game,'a'));assert.deepEqual(rev.game.state.players.map(p=>[p.balance,p.inventory]),g.state.players.map(p=>[p.balance,p.inventory]));
});
