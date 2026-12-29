'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../route-action-commands'),undo=require('../undo-commands');
const fixture=require('./premium-route-fixture'),route=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0],result=g=>route(g).encounterResults[0];let seq=0;
const command=(g,name,more={})=>({command:name,playerId:'a',expectedVersion:g.version,requestId:'p-'+(++seq),...more});
function run(g,name,more={}){const r=api.execute(g,'alice',command(g,name,more),'now');assert.equal(r.ok,true,r.error);return r.game;}
const start=()=>run(fixture(),'explore',{routeNumber:1});
test('Premium Selection preserves the pending roll across choice, reload, undo and replay',()=>{
 const windows=require('../post-roll-window');
 let g=start();
 const actionId=g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId,resultId=result(g).resultId;
 const opened=windows.open(g,{kind:'route',actionId});g=opened.game;
 const {id,revision}=opened.window;
 const pending=windows.begin(g,id,'a','response').game;
 const blocked=api.execute(pending,'alice',command(pending,'premium-selection',{resultId}),'now');
 assert.equal(blocked.ok,false);
 g=run(g,'premium-selection',{resultId});
 const options=structuredClone(result(g).premiumSelection.options);
 g=run(g,'premium-choose',{resultId,speciesId:options[0].speciesId});
 g=JSON.parse(JSON.stringify(g));
 assert.equal(windows.windowFor(g,id).window.revision,revision+1);
 const accepted=run(g,'acquire',{actionId});
 assert.equal(accepted.state.pokemonRecords[0].name,options[0].displayName);
 g=reverse(accepted);
 g=reverse(g);assert.equal(windows.windowFor(g,id).window.revision,revision);
 g=reverse(g);g=run(g,'premium-selection',{resultId});
 assert.deepEqual(result(g).premiumSelection.options,options);
});
test('host undo of a historical Premium Selection refunds both the old Payday receipt and service price',()=>{
 let g=require('./payday-test-helper').attach(fixture());
 g=run(g,'explore',{routeNumber:1});g=run(g,'premium-selection',{resultId:result(g).resultId});
 const d=g.undoFoundation.decisions.at(-1);
 delete d.rollSourceId;delete d.expectedWindows;
 const old=require('../payday-costs').commit(g,{affectedPlayerId:'payee',payerId:'a',sourceEffectId:d.id,paymentId:'old-premium-fee'},'then');
 d.directPaydayPaymentIds=[old.id];
 g=reverse(JSON.parse(JSON.stringify(g)));
 assert.deepEqual(g.state.players.map(p=>p.balance),[5000,5000]);
 assert.equal(g.paydayPaymentReceipts.at(-1).status,'reversed');
});
function reverse(g){const d=g.undoFoundation.decisions.findLast(d=>d.status==='available'),r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'u-'+(++seq),expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);return r.game;}
test('Premium Selection charges once, saves eight exact-tier choices and preserves discovery',()=>{const g=start(),before=structuredClone(g),c=command(g,'premium-selection',{resultId:result(g).resultId}),r=api.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);const next=JSON.parse(JSON.stringify(r.game));assert.equal(next.state.players[0].balance,3000);assert.equal(next.state.classStateByPlayerId.a.premiumSelectionCharges,1);assert.equal(result(next).premiumSelection.options.length,8);assert.equal(new Set(result(next).premiumSelection.options.map(o=>o.speciesId)).size,8);assert.deepEqual(route(next).residents,route(g).residents);assert.deepEqual(route(next).publicDiscoveryResidentIds,route(g).publicDiscoveryResidentIds);assert.equal(api.execute(next,'alice',c,'later').duplicate,true);assert.equal(api.execute(next,'alice',command(next,'premium-selection',{resultId:result(next).resultId}),'now').ok,false);});
test('Premium Selection choice uses normal acquisition and individual/grouped undo retains offers',()=>{let g=start();const id=result(g).resultId;g=run(g,'premium-selection',{resultId:id});const options=structuredClone(result(g).premiumSelection.options);assert.equal(api.execute(g,'alice',command(g,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId}),'now').ok,false);g=run(g,'premium-choose',{resultId:id,speciesId:options[0].speciesId});g=run(g,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId});assert.equal(g.state.pokemonRecords[0].name,options[0].displayName);g=reverse(g);g=reverse(g);assert.equal(result(g).premiumSelection.status,'choosing');g=reverse(g);assert.equal(g.state.classStateByPlayerId.a.premiumSelectionCharges,2);assert.equal(g.state.players[0].balance,5000);g=run(g,'premium-selection',{resultId:id});assert.deepEqual(result(g).premiumSelection.options,options);const group=require('../action-undo-groups').groups(g)[0];const r=undo.execute(g,'host',{command:'undo-action',decisionId:group.id,requestId:'whole',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=run(r.game,'explore',{routeNumber:1});g=run(g,'premium-selection',{resultId:result(g).resultId});assert.deepEqual(result(g).premiumSelection.options,options);});
test('Premium Selection rejects impersonation, suppressed/missing Class, invalid charges, insufficient funds, forced and stale sources atomically',()=>{const g=start(),c=command(g,'premium-selection',{resultId:result(g).resultId});assert.equal(api.execute(g,'host',c,'now').status,403);for(const edit of [s=>s.players[0].balance=1999,s=>s.players[0].trainerClass='Sage',s=>s.classStateByPlayerId.a.instanceId='wrong',s=>s.classStateByPlayerId.a.premiumSelectionCharges=0,s=>s.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}}],s=>s.v2.actionPhaseBySeriesId.Kanto.actions[0].gym=2,s=>result({state:s}).bugNet={forced:true},s=>result({state:s}).revisions[0].reason='master-ball-selection']){const copy=structuredClone(g);edit(copy.state);const before=structuredClone(copy);assert.equal(api.execute(copy,'alice',c,'now').ok,false);assert.deepEqual(copy,before);}});
test('Premium Selection closes ordinary manipulation and hides unchosen offers from other accounts',()=>{let g=start();g=run(g,'premium-selection',{resultId:result(g).resultId});const id=result(g).resultId;assert.equal(api.execute(g,'alice',command(g,'premium-choose',{resultId:id,speciesId:'forged'}),'now').ok,false);const actionId=g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId;assert.equal(require('../post-roll-route').canReroll(g,require('../post-roll-route').read(g,{actionId}),'a'),false);assert.throws(()=>require('../versions/next-action-phase/implementation/route-encounter-engine').rerollRouteEncounterResult(g.state.v2.routeEncounterBySeriesId.Kanto,{resultId:id}),/Premium Selection/);const privateRoute=require('../route-private-runtime'),owner=privateRoute.project(g.state,g,'alice'),host=privateRoute.project(g.state,g,'host');assert.equal(result({state:owner}).premiumSelection.options.length,8);assert.equal(result({state:host}).premiumSelection.options,undefined);assert.equal(privateRoute.restore(g,JSON.parse(JSON.stringify(host)),'host').ok,true,privateRoute.restore(g,JSON.parse(JSON.stringify(host)),'host').error);const forged=structuredClone(host);result({state:forged}).premiumSelection.status='selected';assert.equal(privateRoute.restore(g,forged,'host').ok,false);});
test('Premium Selection pays only the service price and host undo refunds it',()=>{let g=require('./payday-test-helper').attach(fixture());g=run(g,'explore',{routeNumber:1});g=run(g,'premium-selection',{resultId:result(g).resultId});assert.equal(g.state.players[0].balance,3000);assert.equal(g.state.players.find(p=>p.id==='payee').balance,5000);g=reverse(g);assert.equal(g.state.players[0].balance,5000);assert.equal(g.state.players.find(p=>p.id==='payee').balance,5000);});
test('Premium Selection exact Elite pool ignores underlying type and offers available shortfall',()=>{const g=start(),ability=require('../premium-route-commands');for(const tier of ['Ultra Elite','Master','Master Elite']){const pool=ability.pool(g.state,'a',tier);assert.ok(pool.length);assert.ok(pool.some(p=>!p.types.includes('Bug')));}const pool=ability.pool(g.state,'a','LC');g.state.pokemonRecords=pool.slice(2).map(p=>({id:p.speciesId,name:p.displayName,trainerId:'a',status:'Active',rosterType:'Active'}));const next=run(g,'premium-selection',{resultId:result(g).resultId});assert.equal(result(next).premiumSelection.options.length,2);});

test('Premium Selection accepts an actual Extra Encounter Token source',()=>{let g=fixture();g.state.players[0].inventory=[{id:'extra',name:'Extra Encounter Token',tokenDefinitionId:'extra-encounter-token'}];g=run(g,'explore',{routeNumber:1});g=run(g,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId});route(g).suppressions=[];route(g).residents.forEach(r=>r.encounterWeight=1);g=run(g,'extra-encounter',{routeNumber:1,tokenId:'extra'});const pending=route(g).encounterResults.find(r=>r.status==='unresolved');assert.ok(pending);g=run(g,'premium-selection',{resultId:pending.resultId});assert.equal(route(g).encounterResults.find(r=>r.resultId===pending.resultId).premiumSelection.options.length,8);assert.equal(g.state.players[0].inventory.length,0);});
test('Premium Selection reuses Legacy development and encounter Ball acquisition and undo',()=>{let g=fixture();g.state.players[0].inventory=[{id:'beast',name:'Beast Ball'}];g=run(g,'explore',{routeNumber:1});const opportunity=route(g).pendingEncounterOpportunities[0];g=run(g,'encounter-ball',{opportunityId:opportunity.opportunityId,tokenId:'beast',kind:'move',name:'Tackle'});g=run(g,'draw',{opportunityId:opportunity.opportunityId});g=run(g,'premium-selection',{resultId:result(g).resultId});const selected=result(g).premiumSelection.options[0],legacy={id:'legacy',name:selected.displayName,currentSpecies:selected.displayName,trainerId:'a',status:'Legacy',rosterType:'Legacy',legacyPool:'battle-box',effectBuffs:[{id:'old',type:'levelBonus',amount:2,duration:'permanent'}]};g.state.pokemonRecords.push(legacy);g=run(g,'premium-choose',{resultId:result(g).resultId,speciesId:selected.speciesId});g=run(g,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId,legacyPokemonId:'legacy'});assert.equal(g.state.pokemonRecords[0].id,'legacy');assert.equal(g.state.pokemonRecords[0].effectBuffs[0].amount,2);assert.ok(g.state.pokemonRecords[0].effectBuffs.some(b=>b.moveNames?.includes('Tackle')));g=reverse(g);assert.deepEqual(g.state.pokemonRecords[0],legacy);});

test('Premium Selection payment history rejects shared-save removal, editing and forgery',()=>{let g=start();g=run(g,'premium-selection',{resultId:result(g).resultId});const guard=require('../route-roll-commands').snapshotConflict;assert.equal(guard(g,structuredClone(g.state)),'');for(const edit of [s=>s.moneyLedger=[],s=>s.moneyLedger[0].amount=0,s=>s.moneyLedger.push({...s.moneyLedger[0],id:'forged'})]){const state=structuredClone(g.state);edit(state);assert.match(guard(g,state),/Premium Selection payments/);}});

test('Double Major Premium Selection spends an earned secondary charge and restores it with the same offer on replay',()=>{
 let game=fixture();game.state.players[0].trainerClass='Sage';game.state.players[0].trainerClassInstanceId='sage';
 const primary={className:'Sage',instanceId:'sage',savedCounter:7};game.state.classStateByPlayerId.a=primary;
 const source=require('./double-major-test-fixture')(game.state,'a','Rich Kid');
 game=run(game,'explore',{routeNumber:1});const resultId=result(game).resultId;
 assert.match(api.execute(game,'alice',command(game,'premium-selection',{resultId}),'now').error,/unused Premium Selection charge/);
 const lifecycle=require('../class-rich-kid-lifecycle'),payout=lifecycle.settle(game.state,{placements:[{playerId:'a',rank:1}]});game.state=payout.state;
 const classless=structuredClone(game);classless.state.modifierInstances.push({id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'});
 assert.match(api.execute(classless,'alice',command(classless,'premium-selection',{resultId}),'now').error,/active Rich Kid/);
 const request=command(game,'premium-selection',{resultId}),spent=api.execute(game,'alice',request,'now');assert.equal(spent.ok,true,spent.error);
 for(const invalidate of [s=>s.modifierInstances.find(row=>row.modifierId==='double-major').status='expired',s=>s.doubleMajor.gymKey='Kanto:G2']){
  const stale=structuredClone(game);invalidate(stale.state);const before=structuredClone(stale);
  assert.equal(api.execute(stale,'alice',request,'now').ok,false);
  assert.deepEqual(stale,before,'Invalid secondary access cannot spend cash or charges');
 }
 assert.equal(api.execute(game,'alice',{...request,sourceKind:'primary'},'now').ok,false,'The browser cannot choose the charged Class source');
 game=JSON.parse(JSON.stringify(spent.game));
 assert.equal(api.execute(game,'alice',request,'now').duplicate,true);
 assert.deepEqual(game.state.classStateByPlayerId.a,primary);
 assert.equal(game.state.doubleMajor.byPlayerId.a.premiumSelectionCharges,0);
 assert.ok(lifecycle.reason(game.state,payout.patches));
 assert.equal(result(game).premiumSelection.classInstanceId,source.instanceId);
 const offered=structuredClone(result(game).premiumSelection.options);
 const replaced=structuredClone(game);replaced.state.doubleMajor.byPlayerId.a.instanceId='different-secondary';
 assert.ok(require('../premium-route-commands').reason(replaced,replaced.undoFoundation.decisions.findLast(d=>d.type==='undoRoutePremium')),
  'Undo cannot refund a different secondary Class instance');
 game=run(game,'premium-choose',{resultId,speciesId:offered[0].speciesId});
 game=reverse(game);game=reverse(game);
 assert.equal(game.state.players[0].balance,5000);
 assert.equal(game.state.doubleMajor.byPlayerId.a.premiumSelectionCharges,1);
 assert.equal(lifecycle.reason(game.state,payout.patches),'');
 assert.deepEqual(game.state.classStateByPlayerId.a,primary);
 game=run(game,'premium-selection',{resultId});assert.deepEqual(result(game).premiumSelection.options,offered);
});

for(const original of [true,false])test('Lucky Break · Premium Selection one exact-tier option, privacy, replay and correction · keep original '+original,()=>{
  const lucky=require('../perk-lucky-break'),privacy=require('../route-private-runtime');
  let g=fixture();
  route(g).suppressions=[];
  g.state.players[0].perks=['Lucky Break'];
  g=run(g,'explore',{routeNumber:1});
  const {actionId}=g.state.v2.actionPhaseBySeriesId.Kanto.actions[0],resultId=result(g).resultId;
  g=run(g,'premium-selection',{resultId});
  const paid=structuredClone(g),{options,tier}=result(g).premiumSelection,index=3;
  const choose=(cmd,speciesId)=>command(g,cmd,{resultId,speciesId});
  function send(cmd,speciesId){
    const c=choose(cmd,speciesId),r=api.execute(g,'alice',c,'now');
    assert.ok(r.ok,r.error);
    g=JSON.parse(JSON.stringify(r.game));
    assert.ok(api.execute(g,'alice',c,'retry').duplicate);
    assert.equal(api.execute(g,'alice',{...c,speciesId:'changed'},'retry').status,409);
  }
  const reveal=choose('premium-lucky',options[index].speciesId);
  assert.equal(api.execute(g,'host',reveal,'now').status,403);
  assert.equal(api.execute(g,'alice',{...reveal,speciesId:'invalid'},'now').ok,false);
  const used=lucky.spendWheel(g.state,{id:'earlier',playerId:'a'});
  assert.equal(api.execute({...g,state:used},'alice',reveal,'now').ok,false);
  const eligible=require('../premium-route-commands').pool(g.state,'a',tier.label);
  const owned=eligible.filter(p=>!options.some(o=>o.speciesId===p.speciesId))
    .map(p=>({trainerId:'a',name:p.displayName,status:'Active'}));
  const empty={...g,state:{...g.state,pokemonRecords:owned}};
  assert.match(api.execute(empty,'alice',reveal,'now').error,/No other eligible/);
  assert.ok(lucky.availableForPlayer(empty.state,'a'));
  send('premium-lucky',options[index].speciesId);
  const pending=result(g).premiumSelection.luckyBreak.pending,{reroll}=pending;
  assert.equal(pending.index,index);
  assert.ok(eligible.some(p=>p.speciesId===reroll.speciesId));
  assert.ok(options.every(p=>p.speciesId!==reroll.speciesId));
  assert.equal(lucky.availableForPlayer(g.state,'a'),false);
  const hidden=privacy.project(g.state,g,'host');
  assert.equal(result({state:hidden}).premiumSelection.luckyBreak,undefined);
  assert.ok(privacy.restore(g,hidden,'host').ok);
  const tampered=privacy.project(g.state,g,'alice');
  delete result({state:tampered}).premiumSelection.luckyBreak;
  assert.equal(privacy.restore(g,tampered,'alice').ok,false);
  for(const cmd of ['premium-choose','premium-lucky','premium-keep'])
    assert.equal(api.execute(g,'alice',choose(cmd,options[0].speciesId),'now').ok,false);
  assert.equal(api.execute(g,'alice',command(g,'acquire',{actionId}),'now').ok,false);
  const winner=original?options[index]:reroll;
  send('premium-keep',winner.speciesId);
  const expected=structuredClone(options);
  expected[index]=winner;
  assert.deepEqual(result(g).premiumSelection.options,expected);
  assert.equal(api.execute(g,'alice',choose('premium-lucky',winner.speciesId),'now').ok,false);
  assert.deepEqual(g.state.moneyLedger,paid.state.moneyLedger);
  assert.deepEqual(g.state.classStateByPlayerId,paid.state.classStateByPlayerId);
  send('premium-choose',winner.speciesId);
  g=run(g,'acquire',{actionId});
  assert.equal(g.state.pokemonRecords[0].name,winner.displayName);
  const group=require('../action-undo-groups').groups(g)[0];
  const all=undo.execute(g,'host',{command:'undo-action',decisionId:group.id,requestId:'all',expectedVersion:g.version},'later');
  assert.ok(all.ok,all.error);
  assert.equal(all.game.state.players[0].balance,5000);
  assert.equal(all.game.state.classStateByPlayerId.a.premiumSelectionCharges,2);
  assert.ok(lucky.availableForPlayer(all.game.state,'a'));
  const again=run(all.game,'explore',{routeNumber:1}),repeatId=result(again).resultId;
  const purchase=run(again,'premium-selection',{resultId:repeatId});
  assert.deepEqual(result(purchase).premiumSelection.options,options);
  const repeat=run(purchase,'premium-lucky',{resultId:repeatId,speciesId:options[index].speciesId});
  assert.deepEqual(result(repeat).premiumSelection.luckyBreak.pending,pending);
  assert.equal(lucky.availableForPlayer(g.state,'a'),false);
  assert.deepEqual(route(g).publicDiscoveryResidentIds,route(paid).publicDiscoveryResidentIds);
  g=reverse(reverse(reverse(g)));
  assert.deepEqual(result(g).premiumSelection.luckyBreak.pending,pending);
  g=reverse(g);
  assert.ok(lucky.availableForPlayer(g.state,'a'));
  assert.deepEqual(result(g),result(paid));
  send('premium-lucky',options[0].speciesId);
  assert.deepEqual(result(g).premiumSelection.luckyBreak.pending.reroll,reroll);
  g=reverse(reverse(g));
  assert.equal(g.state.players[0].balance,5000);
  assert.equal(g.state.classStateByPlayerId.a.premiumSelectionCharges,2);
});
