'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fixture=require('./premium-route-fixture');
const {project}=require('../effect-delivery');
const key='class:rich-kid.premium-selection';
const now='2026-12-22T12:00:00.000Z';
const reload=g=>JSON.parse(JSON.stringify(g));
const owner=(g,k=key)=>project(g,'alice').byPlayer.flatMap(p=>p.rows).find(r=>r.key===k);
const usage=(g,k=key)=>project(g,'host').usage.find(r=>r.key===k);
const route=(g,command,extra={},user='alice')=>require('../route-action-commands').execute(g,user,{
  command,playerId:'a',requestId:command+g.version,expectedVersion:g.version,...extra
},now);
function checked(r){assert.ok(r.ok,r.error);return r.game;}
function undo(g){
  return checked(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,
    expectedVersion:g.version,requestId:'reverse'+g.version},now));
}
const start=g=>checked(route(g,'explore',{routeNumber:1}));
const result=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];

const netKey='class:bug-catcher.bug-net',harvestKey='class:bug-catcher.web-harvest';
const chosenKey='class:fisherman.chosen-catch',rerollKey='class:fisherman.catch-and-release';
function bugGame(){
  const g=fixture();
  g.state.players[0].trainerClass=g.state.classStateByPlayerId.a.className='Bug Catcher';
  return g;
}

test('Fisherman guidance · declaration, reveal, acquisition and exact owner choice after correction',()=>{
  const g=fixture();
  require('./fisherman-class-fixture')(g.state);
  Object.assign(g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].residents[0],{speciesId:'squirtle',displayName:'Squirtle',types:['Water']});
  const pending=start(g),before=structuredClone(pending),declaration=owner(pending,chosenKey);
  assert.equal(declaration.status,'ready');
  assert.equal(owner(pending,rerollKey).status,'waiting');
  assert.deepEqual(project(pending,'host').byPlayer,[]);
  assert.deepEqual(pending,before);
  const rolled=checked(route(pending,'chosen-catch-draw',{opportunityId:declaration.routeOpportunityId,residentId:'lapras'}));
  for(const key of [chosenKey,rerollKey]){
    assert.equal(owner(reload(rolled),key).routeResultId,result(rolled).resultId);
    for(const flag of ['dejaVu','premiumSelection','secondChance','encounterExpert','bugNet']){
      const blocked=reload(rolled);
      result(blocked)[flag]={forced:true};
      assert.equal(owner(blocked,key).status,'waiting');
    }
  }
  const caught=checked(route(rolled,'acquire',{actionId:declaration.routeActionId,useChosenCatch:true}));
  assert.equal(caught.state.pokemonRecords.at(-1).name,'Lapras');
  assert.equal(owner(caught,chosenKey).status,'waiting');
  assert.deepEqual(owner(undo(caught),chosenKey),owner(rolled,chosenKey));
});

test('Bug guidance · replacement and Harvest usage survive reload and reverse in order',()=>{
  const g=start(bugGame()),before=structuredClone(g),offer=owner(g,netKey);
  assert.equal(offer.own,true);
  assert.equal(usage(g,netKey).used,false);
  assert.deepEqual(g,before);
  const input={resultId:offer.routeResultId};
  const net=checked(route(g,'bug-net',input));
  assert.equal(usage(net,netKey).used,true);
  assert.equal(owner(net,netKey).status,'spent');
  const caught=checked(route(net,'acquire',{actionId:offer.routeActionId}));
  const payment=owner(caught,harvestKey);
  assert.equal(payment.routeResultId,input.resultId);
  assert.equal(payment.canBuy,true);
  const poor=reload(caught);poor.state.players[0].balance=1999;
  assert.equal(owner(poor,harvestKey).canBuy,false);
  assert.equal(route(poor,'web-harvest',input).ok,false);
  assert.equal(owner(checked(route(poor,'skip-web-harvest',input)),harvestKey).status,'waiting');
  assert.equal(route(caught,'web-harvest',input,'host').status,403);
  const paid=reload(checked(route(caught,'web-harvest',input)));
  assert.equal(usage(paid,harvestKey).used,true);
  assert.equal(owner(paid,harvestKey).status,'spent');
  assert.deepEqual(project(paid,'host').byPlayer,[]);
  const unpaid=undo(paid);
  assert.deepEqual(owner(unpaid,harvestKey),payment);
  const original=undo(undo(unpaid));
  assert.deepEqual(owner(original,netKey),offer);
  assert.deepEqual(result(checked(route(original,'bug-net',input))).revisions,result(net).revisions);
});

test('Bug guidance · rival lower tier, pending response and Payday eligibility stay private',()=>{
  const g=start(bugGame()),s=g.state;
  s.players.push({id:'b',siteUserId:'bob',trainerClass:'Bug Catcher',trainerClassInstanceId:'bug',balance:999,inventory:[]});
  s.classStateByPlayerId.b={className:'Bug Catcher',instanceId:'bug'};
  g.members.push({userId:'bob'});
  const rival=g=>project(g,'bob').byPlayer.find(p=>p.playerId==='b').rows.find(r=>r.key===netKey);
  assert.equal(rival(g).status,'waiting');
  result(g).revisions[0].battleTier.id='lc-elite';
  assert.equal(rival(g).own,false);
  const windows=require('../post-roll-window'),open=windows.open(g,{kind:'route',actionId:rival(g).routeActionId});
  assert.equal(rival(windows.begin(open.game,open.window.id,'a','response').game).status,'waiting');
  require('../token-control-effects').resolvePayday(s,{actorPlayerId:'a',targetPlayerId:'a',sourceEffectId:'pay'});
  assert.equal(rival(g).status,'waiting');
  s.players[1].balance=1000;
  assert.equal(rival(g).status,'ready');
  const forced=checked(route(g,'bug-net',{playerId:'b',resultId:result(g).resultId},'bob'));
  assert.equal(forced.state.players[1].balance,0);
  assert.equal(owner(forced,netKey).status,'waiting');
  assert.equal(rival(undo(forced)).status,'ready');
});

test('School of Fish guidance · owner decision reopens with original private choices on undo',()=>{
  const fish=require('./school-of-fish-fixture'),g=fish.fixture(),k='class:fisherman.school-of-fish';
  const locked=fish.run(g,fish.lock(g));
  assert.equal(owner(locked,k).status,'decision');
  assert.deepEqual(project(locked,'host').byPlayer,[]);
  const saved=reload(fish.run(locked,fish.choose(locked)));
  assert.equal(owner(saved,k).status,'passive');
  assert.deepEqual(owner(undo(saved),k),owner(locked,k));
});

test('Premium review is private, free and bound to the current Route revision and post-roll response',()=>{
  const initial=fixture();
  assert.equal(owner(initial).status,'waiting');
  const g=start(initial),before=structuredClone(g),row=owner(g);
  assert.equal(row.status,'ready');
  assert.equal(row.routeResultId,result(g).resultId);
  assert.equal(row.routeActionId,g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId);
  assert.deepEqual(g,before);
  assert.deepEqual(project(g,'host').byPlayer,[]);
  assert.deepEqual(usage(g),{key,kind:'primary',playerId:'a',used:false,remainingCharges:2,maximumCharges:2});
  assert.equal(route(g,'premium-selection',{resultId:row.routeResultId},'host').status,403);
  const windows=require('../post-roll-window'),open=windows.open(g,{kind:'route',actionId:row.routeActionId});
  assert.equal(owner(open.game).status,'ready');
  const pending=windows.begin(open.game,open.window.id,'a','response').game;
  assert.equal(owner(pending).status,'waiting');
  assert.equal(route(pending,'premium-selection',{resultId:row.routeResultId}).ok,false);
  assert.deepEqual(project(pending,'host').usage,project(g,'host').usage);
  for(const change of [
    n=>n.state.players[0].balance=1999,n=>n.routeDrawReplay={},n=>result(n).bugNet={forced:true},
    n=>result(n).revisions[0].reason='master-ball-selection',n=>result(n).secondChance=true,
    n=>n.state.classStateByPlayerId.a.frozenAbilities=[{instanceId:'fisher',abilityId:key.slice(6)}]
  ]){
    const copy=reload(g);change(copy);
    assert.notEqual(owner(copy).status,'ready');
    assert.equal(route(copy,'premium-selection',{resultId:row.routeResultId}).ok,false);
    assert.deepEqual(usage(copy),usage(g));
  }
});

test('Last charge retains the paid choice through reload, retry and ordered undo without spending defenses',()=>{
  const initial=fixture();
  initial.state.classStateByPlayerId.a.premiumSelectionCharges=1;
  initial.state.pokemonRecords.push({id:'mine',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'});
  const g=start(initial),resultId=result(g).resultId;
  const ace=require('./double-major-test-fixture')(g.state,'a','Ace Trainer');
  Object.assign(ace,{presenceGymKey:'Kanto:G3',presencePreviousWins:2,presence:1});
  require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'mine'},
    {series:'Kanto',gym:3,now,makeId:()=>'sub'});
  const purchase={command:'premium-selection',playerId:'a',requestId:'pay',expectedVersion:g.version,resultId};
  const api=require('../route-action-commands');
  const paid=reload(checked(api.execute(g,'alice',purchase,now)));
  assert.equal(api.execute(paid,'alice',purchase,now).duplicate,true);
  assert.equal(api.execute(paid,'alice',{...purchase,requestId:'late'},now).ok,false);
  assert.equal(paid.state.players[0].balance,3000);
  assert.equal(usage(paid).remainingCharges,0);
  assert.equal(usage(paid).used,true);
  assert.equal(owner(paid).status,'ready');
  assert.match(owner(paid).reason,/already paid/);
  const options=result(paid).premiumSelection.options;
  assert.equal(options.length,8);
  const selected=checked(route(paid,'premium-choose',{resultId,speciesId:options[0].speciesId}));
  assert.equal(owner(selected).status,'empty');
  assert.equal(selected.state.doubleMajor.byPlayerId.a.presence,1);
  assert.deepEqual(selected.state.lingeringStatuses,paid.state.lingeringStatuses);
  const choice=undo(selected);
  assert.deepEqual(owner(choice),owner(paid));
  const restored=undo(choice);
  assert.equal(restored.state.players[0].balance,5000);
  assert.deepEqual(usage(restored),usage(g));
  assert.deepEqual(restored.state.lingeringStatuses,g.state.lingeringStatuses);
  assert.deepEqual(result(checked(route(restored,'premium-selection',{resultId}))).premiumSelection.options,options);
});

test('An earned secondary charge and the specific payout correction use the same source',()=>{
  const g=start(fixture());
  g.state.players[0].trainerClass=g.state.classStateByPlayerId.a.className='Sage';
  require('./double-major-test-fixture')(g.state,'a','Rich Kid');
  const life=require('../class-rich-kid-lifecycle');
  assert.equal(usage(g).kind,'secondary');
  assert.equal(owner(g).status,'empty');
  const win=life.settle(g.state,{placements:[{playerId:'a',rank:1}]});
  g.state=win.state;
  assert.equal(usage(g).remainingCharges,1);
  assert.equal(owner(g).status,'ready');
  const paid=checked(route(g,'premium-selection',{resultId:result(g).resultId}));
  assert.ok(life.reason(paid.state,win.patches));
  const corrected=undo(paid);
  assert.equal(life.reason(corrected.state,win.patches),'');
  assert.equal(usage(corrected).remainingCharges,1);
});

test('Exact Class setup decisions stay with the current owner and advance one task at a time',()=>{
  for(const [name,tasks] of [
    ['Blackbelt',[['fighting-tm','blackbelt.fighting-tm']]],
    ['Youngster',[['partner-pokemon','youngster.partner-pokemon']]],
    ['Rich Kid',[['rental-stable','rich-kid.rental-stable']]],
    ['Ace Trainer',[['unban','ace-trainer.elite-recruit'],['higher-tier-pokemon','ace-trainer.elite-recruit']]],
    ['Veteran',[['best-friend','veteran.best-friend'],['battle-box-rebuild','veteran.war-stories']]]
  ]){
    const g=fixture();
    g.state.players[0].trainerClass=g.state.classStateByPlayerId.a.className=name;
    const session={id:'setup',sourceEventId:'event',classInstanceId:'fisher',targetPlayerId:'a',status:'awaiting-on-obtain',requiredEffects:tasks.map(([kind])=>({kind,status:'pending'}))};
    g.state.classAcquisitions=[session];
    assert.equal(project(g,'alice').byPlayer[0].rows.some(r=>r.status==='decision'),false);
    g.rebrandOrigins={setup:{targetPlayerId:'a',sourceEventId:'event'}};
    for(const [kind,ability] of tasks){
      const decisions=()=>project(g,'alice').byPlayer[0].rows.filter(r=>r.status==='decision').map(r=>r.key);
      assert.deepEqual(decisions(),['class:'+ability]);
      assert.deepEqual(project(g,'host').byPlayer,[]);
      session.classInstanceId='wrong';
      assert.deepEqual(decisions(),[]);
      session.classInstanceId='fisher';
      session.requiredEffects.find(t=>t.kind===kind).status='completed';
    }
  }
});

test('Compensation counts a resolved opposing effect once and follows source undo',()=>{
  const g=require('./class-compensation-fixture').fixture();
  const k='class:rich-kid.compensation-payout';
  assert.equal(usage(g,k).used,false);
  const before=require('./referee-response-fixture').passAll(g);
  const saved=reload(checked(require('../referee-resolution-command').apply(before,
    {requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:before.version},now)));
  assert.equal(usage(saved,k).used,true);
  assert.equal(saved.state.classCompensationPayouts.length,1);
  require('../referee-resolution-undo').reverse(saved,saved.undoFoundation.decisions.at(-1));
  assert.equal(usage(saved,k).used,false);
});

test('Fisherman decisions use existing roll and release evidence without sending donors or protected Tokens',()=>{
  const g=start(fixture()),s=g.state,drag='class:fisherman.drag-under',cold='class:fisherman.cold-storage';
  require('./fisherman-class-fixture')(s);
  const donor={id:'donor',name:'Squirtle',trainerId:'a',status:'Active',rosterType:'Active'};
  s.pokemonRecords.push(donor);
  s.players[0].inventory.push({id:'protect',type:'TOKEN',name:'Extra Encounter Token',catalogId:'extra-encounter-token'});
  const check=(key,status)=>{
    const compact=project(g,'alice');
    assert.deepEqual(require('../private-gameplay-delivery').project(g,'alice').effectStatus,compact);
    const row=owner(g,key);
    assert.equal(row.status,status);
    assert.deepEqual(Object.keys(row).sort(),['key','reason','status']);
    assert.deepEqual(project(g,'host').byPlayer,[]);
  };
  check(drag,'decision');
  const before=structuredClone(donor);
  Object.assign(donor,{status:'Released',rosterType:'Released',releasedSeries:s.series,releasedGym:s.gym});
  require('../class-cold-storage').attach(g,{id:'release',playerId:'a'},[before],now);
  check(drag,'waiting');
  check(cold,'decision');
});

test('Trade Web Harvest uses the Referee, then returns on host correction without a Route link',()=>{
  const g=require('./fighting-draw-producer-fixture')('trade'),api=require('../transaction-commands');
  const s=g.state;
  for(const [i,p] of s.players.entries()){
    p.trainerClass=s.classStateByPlayerId[p.id].className=i?'Hiker':'Bug Catcher';
    p.trainerClassInstanceId=s.classStateByPlayerId[p.id].instanceId;
  }
  s.pokemonRecords[1].name=s.pokemonRecords[1].currentSpecies='Geodude';
  const trade=checked(api.execute(g,'alice',{command:'offer',playerId:'a',requestId:'offer',expectedVersion:g.version,
    draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'}],requested:{pokemon:[{pokemonRecordId:'mon-1'}]}}},now));
  const got=checked(api.execute(trade,'bob',{command:'accept',playerId:'b',transactionId:trade.state.transactions[0].id,
    requestId:'accept',expectedVersion:trade.version},now));
  const offer=owner(got,harvestKey);
  assert.equal(offer.status,'decision');
  assert.equal(offer.routeResultId,undefined);
  const [choice]=require('../acquisition-reward-choices').offers(got,'a');
  const bought=checked(require('../roster-commands').execute(got,'alice',{command:'acquisition-harvest',playerId:'a',choice:'take',
    pokemonId:choice.pokemonId,sourceId:choice.sourceId,expectedVersion:got.version,requestId:'purchase'},now));
  assert.equal(usage(bought,harvestKey).used,true);
  assert.equal(owner(bought,harvestKey).status,'spent');
  assert.deepEqual(owner(undo(reload(bought)),harvestKey),offer);
});

test('Metamorphosis ties the private choice to recorded battle participation and distinguishes a skip',()=>{
  const g=require('./metamorphosis-fixture').fixture(),k='class:bug-catcher.metamorphosis';
  Object.assign(g,{version:1,members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'}]});
  const s=g.state;
  Object.assign(s.players[0],{siteUserId:'alice',trainerClassInstanceId:'bug'});
  s.classStateByPlayerId={a:{className:'Bug Catcher',instanceId:'bug'}};
  s.interactionEvents=[];
  s.players.forEach(p=>Object.assign(p,{inventory:[],balance:5000}));
  assert.equal(owner(g,k).status,'decision');
  for(const choice of ['skip','transform']){
    const out=checked(require('../player-team-commands').execute(g,'alice',{command:'metamorphosis',playerId:'a',choice,
      requestId:choice,expectedVersion:g.version,pokemonId:'bug',targetSpecies:'Accelgor'},now));
    assert.equal(usage(out,k).used,choice==='transform');
    assert.equal(owner(out,k).status,choice==='skip'?'expired':'spent');
    assert.deepEqual(owner(undo(reload(out)),k),owner(g,k));
  }
});

test('Spider Web follows exact Token availability and only reports a confirmed paid use',()=>{
  const g=bugGame(),s=g.state,k='class:bug-catcher.spider-web';
  assert.equal(owner(g,k).status,'waiting');
  const token={id:'trap',name:'Arena Trap',type:'TOKEN',tokenDefinitionId:'arena-trap'};
  s.players[0].inventory.push(token);
  assert.equal(owner(g,k).status,'passive');
  token.reserved=true;
  assert.equal(owner(g,k).status,'waiting');
  const event=require('../provisional-declaration-runtime').createActivity({declarationId:'web',declaringPlayerId:'a',
    inventoryRecordId:'trap',effectContractId:'arena-trap',series:s.series,gym:s.gym},now);
  s.interactionEvents=[event];
  assert.equal(owner(g,k).status,'decision');
  assert.equal(usage(g,k).used,false);
  Object.assign(event.payload,{choiceKind:'spider-web',tokenId:'arena-trap',declarationStage:'confirmed'});
  s.tokenConsumptions=[{playerId:'a',linkedEventId:event.id,status:'consumed'}];
  assert.equal(usage(g,k).used,true);
  s.tokenConsumptions[0].status='refunded';
  assert.equal(usage(g,k).used,false);
});

for(const fish of [false,true])test('Shared Type Package training status follows eligible materials and actual prices · Fisherman '+fish,()=>{
  const g=require('./type-package-training-fixture')(),s=g.state;
  const k=fish?'class:fisherman.type-package-water-ice':'class:bug-catcher.type-package-bug-ground';
  if(fish){
    s.players[0].trainerClass=s.classStateByPlayerId.a.className='Fisherman';
    for(const [i,name] of ['Squirtle','Seel','Lapras'].entries())Object.assign(s.pokemonRecords[i],{name,currentSpecies:name});
  }
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a'];
  assert.equal(owner(g,k).status,'ready');
  s.players[0].balance=0;
  assert.match(owner(g,k).reason,/afford/);
  assert.deepEqual(project(g,'host').byPlayer,[]);
});

function encounterFixture(name){
  const g=fixture(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className=name;
  const r=s.v2.routeEncounterBySeriesId.Kanto.routes[0];
  r.residents=['Gyarados','Mantine','Wingull','Pelipper','Ducklett'].map(n=>({...r.residents[0],
    displayName:n,residentId:n,speciesId:n.toLowerCase(),types:['Water','Flying']}));
  s.pokemonRecords=[{id:'water',trainerId:'a',name:'Squirtle',status:'Active',rosterType:'Active'}];
  return g;
}

for(const [name,command,pair] of [['Ranger','encounter-expert',false],['Ranger','encounter-expert',true],['Collector','type-collector',false]])
test(name+' guidance · private '+(pair?'pair':'roll')+' follows offer, suppression, payment-free retry and host correction',()=>{
  const initial=encounterFixture(name),key='class:'+name.toLowerCase()+'.'+command;
  if(pair)initial.state.modifierInstances=[{id:'luck',gymKey:'Kanto:G3',status:'active',modifierId:'explorers-luck'}];
  const g=start(initial),before=structuredClone(g);
  const native=require('../private-gameplay-delivery').project(g,'alice');
  assert.deepEqual(native.effectStatus,project(g,'alice'));
  const [offer]=pair||name==='Ranger'?native.encounterExpert:native.typeCollector;
  const row=owner(g,key);
  assert.equal(row.status,'ready');
  assert.equal(row.routeActionId,offer.actionId);
  assert.equal(pair?row.routeOpportunityId:row.routeResultId,pair?offer.opportunityId:result(g).resultId);
  assert.ok(!JSON.stringify(row).includes(offer.key));
  assert.equal(usage(g,key).used,false);
  assert.deepEqual(g,before);
  const frozen=reload(g);
  frozen.state.classStateByPlayerId.a.frozenAbilities=[{instanceId:frozen.state.classStateByPlayerId.a.instanceId,abilityId:key.slice(6)}];
  assert.equal(owner(frozen,key).status,'blocked');
  const body={command,actionId:offer.actionId,playerId:'a',expertKey:offer.key,expectedVersion:g.version,requestId:command};
  const send=(game,request=body,user='alice')=>require('../route-roll-commands').execute(game,user,request,now);
  assert.equal(send(g,body,'host').status,403);
  assert.equal(send(g,{...body,expertKey:'stale'}).ok,false);
  assert.equal(send(frozen).ok,false);
  const after=reload(checked(send(g)));
  assert.equal(send(after).duplicate,true);
  assert.equal(usage(after,key).used,true);
  assert.equal(owner(after,key).status,'spent');
  assert.equal(after.state.players[0].balance,before.state.players[0].balance);
  assert.deepEqual(project(after,'host').byPlayer,[]);
  const restored=undo(after);
  assert.equal(usage(restored,key).used,false);
  assert.deepEqual(owner(restored,key),row);
});

test('Collector Wheel review follows one free encounter through draw, settlement and undo without spinning',t=>{
  const wheel=require('../class-collector-wheel'),rolls=[54,55],key='class:collector.collector-wheel';
  t.mock.method(wheel,'roll',()=>{assert.ok(rolls.length);return rolls.shift();});
  const g=start(encounterFixture('Collector'));
  const first=checked(route(g,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId}));
  const row=owner(first,key);
  assert.equal(row.status,'ready');
  assert.equal(usage(first,key).used,true);
  assert.ok(row.routeOpportunityId);
  assert.deepEqual(owner(reload(first),key),row);
  const deferred=reload(first);
  result(deferred).webHarvest={playerId:'a',status:'pending',series:'Kanto',gym:3};
  assert.equal(owner(deferred,key).status,'waiting');
  assert.equal(owner(deferred,key).routeOpportunityId,undefined);
  result(deferred).webHarvest.status='skipped';
  assert.deepEqual(owner(deferred,key),row);
  assert.deepEqual(rolls,[55]);
  const drawn=checked(route(first,'draw',{opportunityId:row.routeOpportunityId}));
  assert.ok(owner(drawn,key).routeResultId);
  const done=checked(route(drawn,'acquire',{actionId:row.routeActionId}));
  assert.equal(owner(done,key).status,'passive');
  assert.deepEqual(rolls,[]);
  assert.deepEqual(owner(undo(reload(done)),key),owner(drawn,key));
});

test('Ranger Authority review checks closures, competing free visits and reservations without generating rentals',()=>{
  const g=encounterFixture('Ranger'),s=g.state,k='class:ranger.ranger-authority';
  const before=structuredClone(g);
  assert.equal(owner(g,k).status,'ready');
  assert.deepEqual(g,before);
  s.modifierInstances=[{id:'closed',modifierId:'maintenance-day',status:'active',gymKey:'Kanto:G3',parameters:{closedLocationIds:['ranger-base']}}];
  assert.match(owner(g,k).reason,/closed/);
  s.modifierInstances=[{id:'express',modifierId:'express-service',status:'active',gymKey:'Kanto:G3',parameters:{locationId:'ranger-base'}}];
  assert.equal(owner(g,k).status,'waiting');
  assert.equal(usage(g,k).used,false);
  s.modifierInstances=[];
  assert.equal(require('../provisional-declaration-runtime').reserveDestination(s,{playerId:'a',locationId:'ranger-base',serviceId:'ranger-base-visit',actionNumber:1,requestId:'reserve'},now).ok,true);
  assert.equal(owner(g,k).status,'waiting');
  const started=checked(require('../ranger-commands').execute(g,'alice',{command:'start',playerId:'a',expectedVersion:g.version,requestId:'visit'},now));
  assert.equal(usage(started,k).used,true);
  assert.equal(owner(started,k).status,'spent');
  assert.equal(owner(undo(reload(started)),k).status,'ready');
});

test('Collector shows private progress, excludes rentals from Showcase and restores promotion on undo',()=>{
  const g=encounterFixture('Collector'),s=g.state,k='class:collector.complete-the-collection';
  const missing=require('../class-collector-promotion').view(g,'a').missing;
  s.rosterAcquisitions=missing.slice(1).map((type,i)=>({types:[type],playerId:'a',decisionId:'old-'+i,pokemonId:'prior-'+i,rewardKeys:[]}));
  assert.match(owner(g,k).reason,/17 \/ 18/);
  assert.ok(owner(g,k).reason.includes(missing[0]));
  assert.deepEqual(project(g,'host').byPlayer,[]);
  s.pokemonRecords=Array.from({length:11},(_,i)=>({...s.pokemonRecords[0],id:'mon'+i,rental:i===0,classLease:i===1}));
  assert.match(owner(g,'class:collector.team-showcase').detail,/9 eligible.*\+0/);
  s.pokemonRecords[0].rental=false;
  assert.match(owner(g,'class:collector.team-showcase').detail,/10 eligible.*\+1/);
  s.rosterAcquisitions.push({types:[missing[0]],playerId:'a',decisionId:'last',pokemonId:'last',rewardKeys:[]});
  const offer=owner(g,k);
  assert.equal(offer.status,'ready');
  const promoted=checked(require('../player-team-commands').execute(g,'alice',{command:'complete-the-collection',playerId:'a',
    sourceId:s.players[0].trainerClassInstanceId,className:'Hiker',requestId:'promotion',expectedVersion:g.version},now));
  assert.equal(owner(promoted,k),undefined);
  assert.deepEqual(owner(undo(reload(promoted)),k),offer);
});

const guided=(g,user,k)=>project(g,user).byPlayer.flatMap(p=>p.rows).find(r=>r.key==='class:'+k);
function team(g,command,fields,user='owner'){
  return require('../player-team-commands').execute(g,user,{command,playerId:'a',requestId:command+g.version,expectedVersion:g.version,...fields},now);
}
test('Blackbelt reviews the right training, with separate paid, skipped and restored choices',()=>{
  const g=require('./blackbelt-training-fixture').fixture(),before=structuredClone(g);
  const priority='blackbelt.priority-training',limit='blackbelt.limit-break-training';
  assert.deepEqual(project(g,'owner'),require('../private-gameplay-delivery').project(g,'owner').effectStatus);
  assert.equal(guided(g,'owner',priority).status,'ready');
  assert.equal(guided(g,'owner',limit).status,'ready');
  assert.deepEqual(g,before);
  const skipped=reload(checked(team(g,'blackbelt-training',{choice:'skip',kind:'priority-training'})));
  assert.equal(guided(skipped,'owner',priority).status,'expired');
  assert.equal(usage(skipped,'class:'+priority).used,false);
  assert.equal(guided(skipped,'owner',limit).status,'ready');
  const trained=reload(checked(team(skipped,'blackbelt-training',{choice:'train',kind:'limit-break-training',pokemonId:'bug'})));
  assert.equal(guided(trained,'owner',limit).status,'spent');
  assert.equal(usage(trained,'class:'+limit).used,true);
  assert.deepEqual(project(trained,'host').byPlayer,[]);
  const restored=undo(trained);
  assert.equal(guided(restored,'owner',limit).status,'ready');
  assert.equal(guided(restored,'owner',priority).status,'expired');
  assert.equal(guided(undo(restored),'owner',priority).status,'ready');
});
test('Blackbelt Fighting Draw reports only a confirmed bonus and reverses with the acquisition',()=>{
  const g=fixture(),s=g.state,k='class:blackbelt.fighting-draw';
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Blackbelt';
  Object.assign(s.v2.routeEncounterBySeriesId.Kanto.routes[0].residents[0],{residentId:'machop',speciesId:'machop',displayName:'Machop',types:['Fighting']});
  const roll=start(g);
  assert.equal(usage(roll,k).used,false);
  const acquired=checked(route(roll,'acquire',{actionId:roll.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId}));
  assert.equal(usage(acquired,k).used,true);
  assert.equal(usage(undo(reload(acquired)),k).used,false);
});
test('Youngster replacement review marks an existing copy and reopens after host correction',()=>{
  const g=require('./class-elemental-fixture')('Youngster',2),k='class:youngster.partner-pokemon';
  const s=g.state;
  s.phaseState={};s.currentPhase='start';
  s.classStateByPlayerId.a.partnerPokemonId='old';
  s.pokemonRecords[1].nickname='My second copy';
  g.state=require('../class-window-commands').gymEntry(g,{...s,currentPhase:'action'},now);
  const row=owner(g,k);
  assert.equal(row.status,'decision');
  assert.deepEqual(require('../private-gameplay-delivery').project(g,'host').partnerReplacementOptions,[]);
  const saved=reload(checked(team(g,'replace-partner',{eventId:g.state.liveTable.currentPendingEventId,pokemonId:'mon1'},'alice')));
  assert.equal(saved.state.pokemonRecords.length,2);
  assert.match(owner(saved,k).detail,/My second copy/);
  assert.ok(!JSON.stringify(project(saved,'host')).includes('My second copy'));
  assert.deepEqual(owner(undo(saved),k),row);
});

test('Youngster keeps each earned Gym reward available after promoting and through correction',()=>{
  const g=require('./blackbelt-training-fixture').fixture(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Youngster';
  s.classStateByPlayerId.a.partnerPokemonId='bug';
  s.currentPhase='shop';
  s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
  s.battleRecords[0].player1Pokemon[0].kos=10;
  s.pokemonRecords[0].name='Regirock';
  const previous=structuredClone(s);
  s.phaseState['Kanto:G3'].flowState='endGym';
  require('../class-starter-trial').settle(g,previous,{},now,true);
  s.youngsterGymRewards={a:{sourceId:'battle',gymId:'Kanto:G3',classInstanceId:s.classStateByPlayerId.a.instanceId,
    broughtIds:['bug','ground'],breakoutIds:['bug'],rivalMvps:[{playerId:'b',pokemonId:'rival',name:'Shuckle'}]}};
  const card=(game,k)=>guided(game,'owner','youngster.'+k);
  const breakout='class:youngster.breakout-performance';
  for(const kind of ['partner-bond','role-model','breakout-performance'])assert.equal(card(g,kind).status,'ready');
  const promoted=reload(checked(team(g,'breakout-performance',{sourceId:'battle',pokemonId:'bug',className:'Hiker'})));
  assert.equal(card(promoted,'breakout-performance'),undefined);
  for(const kind of ['partner-bond','role-model'])assert.deepEqual(card(promoted,kind),card(g,kind));
  assert.deepEqual(project(promoted,'host').byPlayer,[]);
  assert.deepEqual(project(promoted,'owner'),require('../private-gameplay-delivery').project(promoted,'owner').effectStatus);
  const restored=undo(promoted);
  assert.equal(card(restored,'breakout-performance').status,'ready');
  const itemId=require('../class-youngster-reward').view(restored,'a').qualifiers[0].items[0].id;
  const bag=checked(team(restored,'breakout-performance',{sourceId:'battle',pokemonId:'bug',itemId}));
  assert.equal(usage(bag,breakout).used,true);
  const later=reload(bag);
  later.state.gym++;
  assert.equal(usage(later,breakout).used,true);
  later.state.series='Johto';
  assert.equal(usage(later,breakout).used,false);
  assert.equal(usage(undo(bag),breakout).used,false);
});
test('Youngster Beginner’s Grit remains ready after claiming the first of two losses',()=>{
  const g=require('./family-business-fixture').fixture(),s=g.state,k='youngster.beginners-grit';
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Youngster';
  const second=structuredClone(s.battleRecords[0]);
  second.id='second';second.scheduledBattleId='match2';
  s.battleRecords.unshift(second);
  const schedule=s.battleSchedules['Kanto:G3'].generatedBattles;
  schedule.push({...schedule[0],id:'match2',battleRecordId:'second'});
  require('../class-beginners-grit').capture(g,{...s,battleRecords:[]});
  assert.match(guided(g,'actor',k).reason,/2$/);
  const collect=(game,recordId)=>reload(checked(team(game,'beginners-grit',{recordId,pokemonId:'out'},'actor')));
  const first=collect(g,'record');
  assert.equal(usage(first,'class:'+k).used,true);
  assert.equal(guided(first,'actor',k).status,'ready');
  assert.match(guided(first,'actor',k).reason,/1$/);
  const both=collect(first,'second');
  assert.equal(guided(both,'actor',k).status,'waiting');
  assert.deepEqual(guided(undo(both),'actor',k),guided(first,'actor',k));
});
test('Youngster Rookie Interference shows the private priority window, then only public use',()=>{
  const g=require('./rookie-interference-fixture')(),k='youngster.rookie-interference';
  g.members=[{userId:'host',role:'owner'},{userId:'bob',role:'player'}];
  g.state.players[1].siteUserId='bob';
  assert.equal(guided(g,'bob',k).status,'decision');
  assert.deepEqual(project(g,'host').byPlayer,[]);
  const c={requestId:'redirect',activityId:'root',promptId:'event:root',playerId:'b',classAbility:'rookie-interference',replacementId:'other-c',expectedVersion:g.version};
  const api=require('../referee-response-command');
  const saved=reload(checked(api.apply(g,c)));
  assert.equal(api.apply(saved,c).duplicate,true);
  assert.equal(guided(saved,'bob',k).status,'spent');
  assert.equal(usage(saved,'class:'+k).used,true);
  assert.ok(!JSON.stringify(project(saved,'host')).includes('other-c'));
});

test('Rocket Grunt Stick-Up follows exact prior visitors, costs, protection, declaration and undo',()=>{
  const g=require('./fighting-draw-producer-fixture')('trade'),s=g.state,k='class:rocket-grunt.stick-up';
  Object.assign(s.players[0],{trainerClass:'Rocket Grunt',trainerClassInstanceId:'r',balance:3000});
  s.classStateByPlayerId={a:{className:'Rocket Grunt',instanceId:'r'}};
  s.phaseState={'Kanto:G3':{currentPhase:'action'}};
  const timing=require('../provisional-declaration-runtime'),gym=timing.actionGymState(s,{create:true});
  gym.turnOrderPlayerIds=['a','b'];
  s.players[1].inventory=[{id:'tm',type:'TM',name:'Master Ball'}];
  const visit=(playerId,id)=>{
    const row={id,playerId,locationId:'graveyard'};
    (gym.playerVisits[playerId]||=[]).push(row);
    timing.recordActionGrant(s,playerId,row,row.locationId);
  };
  visit('b','first');
  assert.equal(owner(g,k).status,'waiting');
  visit('a','second');
  assert.equal(owner(g,k).status,'ready');
  s.players[1].perks=['Sticky Hold'];
  assert.equal(owner(g,k).status,'waiting');
  s.players[1].perks=[];
  s.players[0].balance=1999;
  assert.equal(owner(g,k).status,'waiting');
  s.players[0].balance=2000;
  assert.deepEqual(project(g,'alice'),require('../private-gameplay-delivery').project(g,'alice').effectStatus);
  const saved=reload(checked(team(g,'stick-up',{sourceId:'r',visitId:'second',ownerId:'b',inventoryId:'tm'},'alice')));
  assert.equal(usage(saved,k).used,true);
  assert.equal(saved.state.players[0].balance,0);
  assert.equal(owner(saved,k).status,'waiting');
  assert.ok(!JSON.stringify(project(saved,'host')).includes('Master Ball'));
  const restored=undo(saved);
  assert.equal(usage(restored,k).used,false);
  assert.equal(owner(restored,k).status,'ready');
  assert.equal(restored.state.players[0].balance,2000);
});

test('Rocket Grunt Grunt Muscle follows final forms and Team Rocket Supply follows the payout lease only',()=>{
  const g=require('./ruin-research-fixture').researchGame(),s=g.state,phase=s.phaseState['Kanto:G3'];
  const p=s.players[0],card=(game,ability)=>guided(game,'owner','rocket-grunt.'+ability);
  p.trainerClass=s.classStateByPlayerId[p.id].className='Rocket Grunt';
  p.inventory.push({id:'ordinary',type:'TOKEN',name:'Steal',tokenDefinitionId:'steal-token'});
  assert.equal(card(g,'team-rocket-supply').status,'empty');
  const payment=require('../gym-payment-commands');
  const paid=reload(checked(payment.execute(g,'host',{command:'pay',requestId:'win',expectedVersion:g.version,gymKey:'Kanto:G3'},now)));
  const cardAfter=card(paid,'team-rocket-supply');
  assert.equal(cardAfter.status,'ready');
  assert.match(cardAfter.reason,/Tokens · 1/);
  const later=reload(paid);
  later.state.phaseState['Kanto:G3'].flowState='victoryRoad';
  assert.equal(card(later,'team-rocket-supply').status,'waiting');
  const corrected=checked(payment.execute(paid,'host',{command:'undo',paymentId:paid.gymPayments.payments[0].id,requestId:'refund',expectedVersion:paid.version,gymKey:'Kanto:G3'},now));
  assert.equal(card(corrected,'team-rocket-supply').status,'empty');
  s.pokemonTierOverrides={omastar:{balanceTier:'LC'},squirtle:{balanceTier:'LC Elite'},onix:{balanceTier:'Safari'}};
  phase.currentPhase=s.currentPhase='battle';
  phase.battlePhase={substep:'teamPreview'};
  const bonuses=()=>card(g,'grunt-muscle').bonuses?.map(b=>b.amount);
  assert.equal(bonuses(),undefined);
  phase.battlePhase.substep='rivalBattles';
  assert.deepEqual(bonuses(),[6,3]);
  assert.deepEqual(project(g,'host').byPlayer,[]);
  s.battleTeams['Kanto:G3'][p.id].lockedSlots[0].selectedBattleSpecies='Squirtle';
  assert.deepEqual(bonuses(),[3,3]);
  phase.currentPhase=s.currentPhase='battle-results';
  assert.deepEqual(bonuses()||[],[]);
});
const covered=['Rocket Grunt','Blackbelt','Youngster','Ranger','Collector','Fisherman','Bug Catcher','Ace Trainer','Veteran','Rich Kid'];
for(const name of covered)test(name+' · private delivery matches full and compact reads through suppression and reload',()=>{
  const g=require('./class-elemental-fixture')(name),c=g.state.classStateByPlayerId.a;
  const expected=Object.values(require('../class-copy-registry')).filter(r=>r.className===name).map(r=>'class:'+r.id).sort();
  if(name==='Veteran')Object.assign(c,{bestFriendPokemonId:'mon0',bestFriendEvGrowth:100});
  if(name==='Rich Kid')c.premiumSelectionCharges=2;
  const full=require('../private-gameplay-delivery').project;
  const rows=game=>project(game,'alice').byPlayer[0].rows.filter(r=>r.key.startsWith('class:'));
  assert.deepEqual(rows(g).map(r=>r.key).sort(),expected);
  assert.deepEqual(full(reload(g),'alice').effectStatus,project(g,'alice'));
  assert.deepEqual(full(g,'host').effectStatus.byPlayer,[]);
  if(name==='Veteran'){
    const details=owner(g,'class:veteran.best-friend').detail;
    assert.match(details,/Charmander.*100/);
    assert.equal(JSON.stringify(project(g,'host')).includes(details),false);
    assert.ok(require('../token-control-effects').pokemonHasVeteranProtection(g.state,g.state.pokemonRecords[0]));
  }
  const original=project(g,'host');
  g.state.lingeringStatuses=[{id:'suppressed',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,
    targetPlayerId:'a',payload:{suppressedSystem:'class'}}];
  for(const row of rows(g))assert.equal(row.status,'blocked',row.key);
  assert.deepEqual(project(g,'host'),original);
});

test('Opening income is shown once for the paid instance and never attributed to a new Rich Kid',()=>{
  const g=fixture(),k='class:rich-kid.daddys-money';
  const life=require('../class-rich-kid-lifecycle');
  g.state=life.beginGym(g.state,g.state,now);
  g.state=life.beginGym(g.state,g.state,now);
  assert.equal(usage(g,k).used,true);
  assert.equal(g.state.players[0].balance,7500);
  assert.equal(g.state.log[0].undoable,false);
  g.state.players[0].trainerClassInstanceId=g.state.classStateByPlayerId.a.instanceId='new';
  assert.equal(usage(g,k).used,false);
});

test('Each reviewed Trainer Class has a binding and sheet entry for every native ability',()=>{
  const registry=require('../class-copy-registry'),bindings=require('../effect-matrix-bindings');
  const sheet=require('node:fs').readFileSync(require.resolve('../ui/player-sheet'),'utf8');
  const entries=[...require('../ui/track-a-abilities'),...require('../ui/track-b-abilities')];
  for(const [id,ability] of Object.entries(registry)){
    if(!covered.includes(ability.className))continue;
    const k='class:'+id;
    assert.ok(bindings[k],id);
    assert.ok(entries.some(e=>e.key===k)||sheet.includes('key:"'+k+'"'),id);
  }
});
