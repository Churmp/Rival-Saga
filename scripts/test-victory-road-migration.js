'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const migration=require('../victory-road-migration'),route=require('../route-action-commands');
const fixture=require('./victory-road-migration-fixture');
function command(game,name,extra={},user='actor') {return migration.execute(game,user,{command:name,playerId:'a',rollId:'roll',requestId:name,expectedVersion:game.version,...extra},'now');}
function begin(){let g=fixture();let r=command(g,'begin-migration');assert.equal(r.ok,true,r.reason);r=command(r.game,'choose-migration-route',{routeNumber:1});assert.equal(r.ok,true,r.reason);return r.game;}
for(const ranger of [true,false])test((ranger?'Encounter Expert':'Type Collector')+' uses the Migration encounter window and preserves the pending reward on undo',()=>{
 let g=begin(),s=g.state,op=g.victoryRoad.migrationRecords.roll;
 const className=ranger?'Ranger':'Collector';
 s.classStateByPlayerId={a:{className,instanceId:'source'}};
 Object.assign(s.players[0],{trainerClass:className,trainerClassInstanceId:'source'});
 const draw=route.execute(g,'actor',{command:'draw',playerId:'a',opportunityId:op.opportunityId,requestId:'draw',expectedVersion:g.version},'now');
 assert.ok(draw.ok,draw.error);g=draw.game;
 if(!ranger){
   const result=require('../post-roll-route').read(g,{actionId:op.operationId}).result;
   g.state.pokemonRecords.push({id:'owned',trainerId:'a',name:result.revisions[0].displayName,status:'Active'});
 }
 const [o]=require(ranger?'../class-encounter-expert':'../class-collector').offers(g,'a');
 assert.equal(o?.actionId,op.operationId);
 const r=require('../route-roll-commands').execute(g,'actor',{command:ranger?'encounter-expert':'type-collector',playerId:'a',actionId:o.actionId,expertKey:o.key,requestId:'expert',expectedVersion:g.version},'now');
 assert.ok(r.ok,r.error);
 const d=r.game.undoFoundation.decisions.at(-1);
 const u=require('../undo-commands').execute(JSON.parse(JSON.stringify(r.game)),'host',{command:'undo',decisionId:d.id,expectedVersion:r.game.version,requestId:'undo'},'later');
 assert.ok(u.ok,u.error);
 assert.deepEqual(u.game.victoryRoad.migrationRecords.roll,g.victoryRoad.migrationRecords.roll);
});
test('Migration owns one free post-Battle encounter; retries, reload and normal acquisition preserve identity',()=>{
 let g=begin(),saved=g.victoryRoad.migrationRecords.roll,original=structuredClone(g.state.v2.actionPhaseBySeriesId);
 const draw={command:'draw',playerId:'a',opportunityId:saved.opportunityId,requestId:'draw',expectedVersion:g.version};
 let r=route.execute(g,'actor',draw,'now');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(route.execute(g,'actor',draw,'now').duplicate,true);
 assert.equal(require('../post-roll-route').read(g,{actionId:saved.operationId}).ownerPlayerId,'a');
 g=JSON.parse(JSON.stringify(g));
 r=route.execute(g,'actor',{command:'acquire',playerId:'a',actionId:saved.operationId,requestId:'acquire',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.state.pokemonRecords.length,1);assert.deepEqual(g.state.v2.actionPhaseBySeriesId,original);
 r=command(g,'finish-migration');assert.equal(r.ok,true,r.reason);assert.equal(r.game.victoryRoad.rolls[0].rewardStatus,'completed');
 assert.equal(command(r.game,'finish-migration').duplicate,true);
 assert.ok(g.undoFoundation.decisions.some(d=>d.type==='undoRouteAcquisition'));
 assert.ok(g.undoFoundation.decisions.some(d=>d.type==='undoRouteStart'));
});
test('Migration rejects forged authority, wrong owner, inaccessible Routes and ordinary post-Battle actions',()=>{
 let g=fixture();assert.equal(command(g,'begin-migration',{},'rival').status,403);
 g.victoryRoad.events=[];assert.equal(command(g,'begin-migration').ok,false);
 g=command(fixture(),'begin-migration').game;assert.equal(command(g,'choose-migration-route',{routeNumber:10}).ok,false);assert.equal(migration.routes(g.state,'a').length,9);
 g=begin();const op=g.victoryRoad.migrationRecords.roll;
 assert.equal(route.execute(g,'actor',{command:'explore',playerId:'a',routeNumber:1,requestId:'ordinary',expectedVersion:g.version},'now').ok,false);
 assert.equal(migration.allows(g,{command:'draw',playerId:'b',opportunityId:op.opportunityId}),false);
 const forged=structuredClone(g);delete forged.victoryRoad.migrationRecords.roll;assert.equal(migration.allows(forged,{command:'draw',playerId:'a',opportunityId:op.opportunityId}),false);
 assert.equal(command(g,'finish-migration').ok,false);
});
test('Migration correction reverses an unstarted opportunity without spending an Action',()=>{
 const initial=fixture(),g=begin();const r=command(g,'undo-migration',{},'host');assert.equal(r.ok,true,r.reason);
 assert.deepEqual(r.game.state.v2.routeEncounterBySeriesId.Kanto.routes,initial.state.v2.routeEncounterBySeriesId.Kanto.routes);
 assert.equal(r.game.state.v2.routeEffectOperationsBySeriesId.Kanto.length,0);
});
module.exports={fixture,begin,command};

for(const phase of ['action','battle-results','shop'])test('Steel Spark resolves in '+phase+' with exact source, free draw, undo and stable replay',()=>{
 let game=fixture();
 delete game.victoryRoad;
 const s=game.state;
 s.phaseState['Kanto:G3'].currentPhase=s.currentPhase=phase;
 Object.assign(s.players[0],{trainerClass:'Mechanic',trainerClassInstanceId:'mechanic'});
 const before=structuredClone(game);
 s.pokemonRecords.push({id:'steel',name:'Magnemite',trainerId:'a',rosterType:'Active',status:'Active'});
 const source={id:'earned'};
 const history=require('../acquisition-history'),spark=require('../class-steel-spark');
 history.record(before,game,'trade',source);
 if(phase==='battle-results'){
   game.victoryRoad={grants:[{id:source.id,rollId:'reward'}],rolls:[{id:'reward',stage:'reward-pending'}]};
   assert.equal(spark.view(game,'a'),null);
   game.victoryRoad.rolls[0].stage='completed';
 }
 const advanced=structuredClone(s);
 advanced.phaseState['Kanto:G3'].currentPhase='start';
 assert.match(route.snapshotConflict(game,advanced),/Steel Spark/);
 const issue=(command,fields={})=>({command,...fields,playerId:'a',requestId:command+game.version,expectedVersion:game.version});
 const apply=(api,actor,cmd)=>{
   const r=api.execute(game,actor,cmd,'now');assert.ok(r.ok,r.error);
   game=JSON.parse(JSON.stringify(r.game));return r.outcome;
 };
 assert.equal(route.execute(game,'rival',issue('steel-spark',{routeNumber:1}),'now').status,403);
 assert.equal(route.execute(game,'actor',issue('steel-spark',{routeNumber:10}),'now').ok,false);
 const play=()=>{
   const cmd=issue('steel-spark',{routeNumber:2});
   const op=apply(route,'actor',cmd);
   assert.ok(route.execute(game,'actor',cmd,'later').duplicate);
   assert.throws(()=>history.peel(game,source),/Steel Spark/);
   assert.equal(route.execute(game,'actor',issue('steel-spark',{routeNumber:1}),'now').ok,false);
   apply(route,'actor',issue('draw',{opportunityId:op.opportunityId}));
   apply(route,'actor',issue('acquire',{actionId:op.actionId}));
   assert.equal(spark.view(game,'a'),null);
   assert.equal(game.state.pokemonRecords.length,2);
   assert.deepEqual(game.state.v2.actionPhaseBySeriesId,s.v2.actionPhaseBySeriesId);
   return game.state.pokemonRecords.find(p=>p.id!=='steel').name;
 };
 const first=play();
 const changed=structuredClone(game),decision=changed.undoFoundation.decisions.at(-1);
 changed.state.pokemonRecords.find(p=>p.id===decision.pokemonId).temporarySpeciesOverlay={species:'Pikachu'};
 assert.match(require('../route-undo').reason(changed,decision),/modified/);
 for(const type of ['undoRouteAcquisition','undoRouteStart']){
   const d=game.undoFoundation.decisions.findLast(row=>row.type===type);
   apply(require('../undo-commands'),'host',issue('undo',{decisionId:d.id}));
 }
 assert.equal(spark.view(game,'a').status,'choose-route');
 assert.equal(play(),first);
});
test('Migration Bug Net restores its decision window on host undo, and Web Harvest records the post-Battle catch',()=>{
 const windows=require('../post-roll-window'),undo=require('../undo-commands');
 let g=begin();
 const op=g.victoryRoad.migrationRecords.roll,ref={kind:'route',actionId:op.operationId};
 Object.assign(g.state.players[0],{trainerClass:'Bug Catcher',trainerClassInstanceId:'bug',balance:5000});
 g.state.classStateByPlayerId={a:{instanceId:'bug',className:'Bug Catcher'}};
 function issue(name,fields,requestId=name){
   const result=route.execute(g,'actor',{command:name,playerId:'a',requestId,expectedVersion:g.version,...fields},'now');
   assert.ok(result.ok,result.error);g=JSON.parse(JSON.stringify(result.game));
 }
 function reverse(){
   const d=g.undoFoundation.decisions.at(-1);
   const result=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+d.id,expectedVersion:g.version},'now');
   assert.ok(result.ok,result.error);g=result.game;
 }
 issue('draw',{opportunityId:op.opportunityId});
 const opened=windows.open(g,ref);g=opened.game;
 const {id,revision,identity:{resultId}}=opened.window;
 const pending=windows.begin(g,id,'a','reroll-response').game;
 const rejected=route.execute(pending,'actor',{command:'bug-net',playerId:'a',requestId:'early',resultId,expectedVersion:g.version},'now');
 assert.equal(rejected.ok,false);assert.equal(pending.postRollWindows[0].revision,revision);
 issue('bug-net',{resultId});
 const species=windows.windowFor(g,id).value.result.revisions.at(-1).speciesId;
 assert.equal(windows.windowFor(g,id).window.revision,revision+1);
 reverse();assert.equal(windows.windowFor(g,id).window.revision,revision);
 issue('bug-net',{resultId},'replay-net');
 assert.equal(windows.windowFor(g,id).value.result.revisions.at(-1).speciesId,species);
 issue('acquire',{actionId:op.operationId});
 issue('web-harvest',{resultId});
 assert.equal(g.state.log[0].phase,'battle-results');
 assert.equal(g.state.moneyLedger.find(row=>row.sourceType==='web-harvest').phase,'battle-results');
 assert.equal(g.state.players[0].balance,3000);
 reverse();
 assert.equal(g.state.players[0].balance,5000);
 assert.equal(g.state.players[0].inventory.length,0);
});
for(const kind of ['premium-selection','bug-net'])test('Migration preserves normal '+kind+' encounter choice authority',()=>{
 let g=begin(),saved=g.victoryRoad.migrationRecords.roll;
 g.state.players[0].trainerClass=kind==='bug-net'?'Bug Catcher':'Rich Kid';g.state.players[0].balance=10000;
 g.state.players[0].trainerClassInstanceId='class';g.state.classStateByPlayerId={a:{premiumSelectionCharges:1,instanceId:'class',className:'Rich Kid'}};
 let r=route.execute(g,'actor',{command:'draw',playerId:'a',opportunityId:saved.opportunityId,requestId:'draw',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;
 const resultId=require('../post-roll-route').read(g,{actionId:saved.operationId}).result.resultId;
 r=route.execute(g,'actor',{command:kind,playerId:'a',resultId,requestId:kind,expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);
 if(kind==='premium-selection'){assert.equal(r.game.state.moneyLedger[0].phase,'battle-results');assert.equal(r.game.state.log[0].phase,'battle-results');}
 assert.equal(route.execute(r.game,'actor',{command:kind,playerId:'a',resultId,requestId:kind,expectedVersion:g.version},'now').duplicate,true);
});
test('Migration preserves Route-specific Legacy retrieval and protects source provenance from browser saves',()=>{
 let g=begin(),saved=g.victoryRoad.migrationRecords.roll;
 let r=route.execute(g,'actor',{command:'draw',playerId:'a',opportunityId:saved.opportunityId,requestId:'draw',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;
 const revision=require('../post-roll-route').read(g,{actionId:saved.operationId}).result.revisions[0];
 const old={id:'legacy',trainerId:'a',name:revision.displayName,currentSpecies:revision.displayName,status:'Active',rosterType:'Legacy',legacyPool:'inactive',effectBuffs:[{id:'permanent',type:'moveGrant',moveNames:['Surf']}]};g.state.pokemonRecords=[old];
 r=route.execute(g,'actor',{command:'acquire',playerId:'a',actionId:saved.operationId,legacyPokemonId:old.id,requestId:'legacy',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.pokemonRecords.length,1);assert.equal(r.game.state.pokemonRecords[0].id,old.id);assert.equal(r.game.state.pokemonRecords[0].effectBuffs[0].id,'permanent');
 const forged=structuredClone(g.state);forged.v2.routeEffectOperationsBySeriesId.Kanto[0].migrationRollId='forged';assert.ok(route.snapshotConflict(g,forged));
 assert.match(require('../post-payout-boundary').shopReason(g),/Migration/);
});
test('Migration retains Ball customization through normal Reroll response and whole-use undo',()=>{
 let g=begin(),saved=g.victoryRoad.migrationRecords.roll;
 g.state.players[0].inventory=[{id:'dream',canonicalId:'dream-ball-token',name:'Dream Ball'},{id:'reroll',canonicalId:'reroll-token',name:'Reroll Token'}];
 let r=route.execute(g,'actor',{command:'encounter-ball',playerId:'a',opportunityId:saved.opportunityId,tokenId:'dream',kind:'ability',name:'Torrent',requestId:'ball',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;
 r=route.execute(g,'actor',{command:'draw',playerId:'a',opportunityId:saved.opportunityId,requestId:'draw',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;
 const reroll={command:'token-reroll',playerId:'a',actionId:saved.operationId,tokenId:'reroll',requestId:'reroll',expectedVersion:g.version};
 r=require('../route-roll-commands').execute(g,'actor',reroll,'now');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(require('../route-roll-commands').execute(g,'actor',reroll,'now').duplicate,true);
 g=require('./referee-response-fixture').passAll(JSON.parse(JSON.stringify(g)));
 const event=g.state.interactionEvents[0];r=require('../referee-resolution-command').apply(g,{requestId:'resolve',expectedVersion:g.version,activityId:event.id,promptId:'event:'+event.id,playerId:'a'},'now');assert.equal(r.ok,true,r.error);g=r.game;
 const value=require('../post-roll-route').read(g,{actionId:saved.operationId});assert.equal(value.revision,2);
 const opportunity=g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities.find(o=>o.opportunityId===saved.opportunityId);assert.equal(opportunity.encounterBalls[0].name,'Torrent');
 const d=g.undoFoundation.decisions.at(-1);r=require('../undo-commands').execute(g,'host',{command:'undo-referee-use',decisionId:d.id,requestId:'reverse-reroll',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);
 assert.equal(require('../post-roll-route').read(r.game,{actionId:saved.operationId}).revision,1);assert.ok(r.game.state.players[0].inventory.some(t=>t.id==='reroll'));
});
test('Migration normal acquisition and draw undo permits source correction',()=>{
 let g=begin(),saved=g.victoryRoad.migrationRecords.roll;
 let r=route.execute(g,'actor',{command:'draw',playerId:'a',opportunityId:saved.opportunityId,requestId:'draw',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;
 r=route.execute(g,'actor',{command:'acquire',playerId:'a',actionId:saved.operationId,requestId:'acquire',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(command(g,'undo-migration',{},'host').ok,false);
 for(const type of ['undoRouteAcquisition','undoRouteStart']){const d=g.undoFoundation.decisions.find(d=>d.type===type);r=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:type,expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;}
 r=command(g,'undo-migration',{},'host');assert.equal(r.ok,true,r.reason);assert.equal(r.game.state.pokemonRecords.length,0);
});

for(const phase of ['action','battle-results','shop'])test('Collector Wheel on Steel Spark in '+phase+' retains rolls across host correction',t=>{
 let game=fixture();
 delete game.victoryRoad;
 const s=game.state,history=require('../acquisition-history'),spark=require('../class-steel-spark');
 s.phaseState['Kanto:G3'].currentPhase=s.currentPhase=phase;
 Object.assign(s.players[0],{trainerClass:'Mechanic',trainerClassInstanceId:'mechanic'});
 require('./double-major-test-fixture')(s,'a','Collector');
 const before=structuredClone(game),source={id:'earned'};
 s.pokemonRecords.push({id:'steel',name:'Magnemite',trainerId:'a',rosterType:'Active',status:'Active'});
 history.record(before,game,'trade',source);
 const spins=[54,55];
 t.mock.method(require('../class-collector-wheel'),'roll',()=>{assert.ok(spins.length,'Unexpected fresh spin');return spins.shift();});
 function run(command,fields={}){
   const undo=command==='undo',api=undo?require('../undo-commands'):route;
   const cmd={command,...fields,playerId:'a',requestId:'step'+game.version,expectedVersion:game.version};
   const result=api.execute(game,undo?'host':'actor',cmd,'now');
   assert.ok(result.ok,result.error);
   game=JSON.parse(JSON.stringify(result.game));
   return result.outcome;
 }
 function play(){
   run('steel-spark',{routeNumber:2});
   for(const expected of ['hit','miss']){
     const view=spark.view(game,'a');
     assert.equal(view.status,'encounter');
     const {actionId}=run('draw',{opportunityId:view.opportunityId});
     assert.equal(run('acquire',{actionId}).collectorWheel,expected);
     assert.throws(()=>history.peel(game,source),/Steel Spark/);
   }
   assert.equal(spark.view(game,'a'),null);
   assert.equal(game.state.pokemonRecords.length,3);
   assert.deepEqual(game.state.v2.actionPhaseBySeriesId,s.v2.actionPhaseBySeriesId);
   return game.state.pokemonRecords.map(p=>p.name);
 }
 const original=play();
 for(const d of [...game.undoFoundation.decisions].reverse())run('undo',{decisionId:d.id});
 assert.equal(spark.view(game,'a').status,'choose-route');
 assert.deepEqual(play(),original);
});
test('Collector Wheel keeps Migration pending until its independent chain finishes',t=>{
 const spins=[1,98];
 t.mock.method(require('../class-collector-wheel'),'roll',()=>spins.shift());
 let g=begin();
 Object.assign(g.state.players[0],{trainerClass:'Collector',trainerClassInstanceId:'c'});
 g.state.classStateByPlayerId={a:{className:'Collector',instanceId:'c'}};
 function run(name,extra){
   const r=route.execute(g,'actor',{command:name,playerId:'a',...extra,requestId:'step'+g.version,expectedVersion:g.version},'now');
   assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));return r.outcome;
 }
 const view=()=>migration.view(g,g.victoryRoad.rolls[0]);
 for(const expected of ['hit','miss']){
   const {actionId}=run('draw',{opportunityId:view().opportunityId});
   assert.equal(run('acquire',{actionId}).collectorWheel,expected);
   if(expected==='hit')assert.match(command(g,'finish-migration').reason,/Collector Wheel/);
 }
 assert.ok(command(g,'finish-migration').ok);
});
