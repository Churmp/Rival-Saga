'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../ranger-commands.js'),timing=require('../provisional-declaration-runtime.js'),undo=require('../undo-commands.js');
function fixture(){const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',balance:20000}],actionServiceSessions:[],log:[]}};timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];timing.reserveDestination(g.state,{playerId:'a',locationId:'ranger-base',serviceId:'ranger-base-visit',actionNumber:1,requestId:'reserve'},'now');return g;}
test('Ranger visit, all permits and Reserve registration persist and undo with exact accounting',()=>{
 let game=fixture();const run=(command,extra={})=>commands.execute(game,'actor',{command,playerId:'a',requestId:command+game.version,expectedVersion:game.version,...extra},'now');
 for(const [command,extra] of [['start',{}],['permit',{mechanic:'tera'}],['permit',{mechanic:'z-move'}],['permit',{mechanic:'mega'}],['reserve',{}]]){const r=run(command,extra);assert.equal(r.ok,true,r.error);game=r.game;}
 assert.equal(game.state.players[0].balance,10000);assert.equal(game.state.actionServiceSessions[0].permits.length,3);assert.equal(run('reserve').status,409);
 assert.equal(require('../team-rule-context.js').teamSize(game.state,'a'),7);
 for(let i=0;i<5;i++){const d=game.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);const r=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'undo'+i,expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);game=r.game;}
 assert.equal(game.state.players[0].balance,20000);assert.equal(game.state.actionServiceSessions.length,0);
});
test('M5.2 Ranger Mobilization makes exactly the first Field Service free and undo restores the allowance',()=>{
 let game=fixture();game.state.modifierInstances=[{id:'mobilization',modifierId:'ranger-mobilization',gymKey:'Kanto:G3',status:'active'}];
 const run=(command,extra={})=>commands.execute(game,'actor',{command,playerId:'a',requestId:'mobilization-'+command+'-'+game.version,expectedVersion:game.version,...extra},'now');
 let r=run('start');assert.equal(r.ok,true,r.error);game=r.game;const before=game.state.players[0].balance;
 r=run('permit',{mechanic:'tera'});assert.equal(r.ok,true,r.error);game=r.game;assert.equal(game.state.players[0].balance,before);assert.equal(game.state.actionServiceSessions[0].freeFieldServiceUsed,true);
 r=run('permit',{mechanic:'z-move'});assert.equal(r.ok,true,r.error);game=r.game;assert.equal(game.state.players[0].balance,before-2000);
 for(let i=0;i<2;i++){const d=game.undoFoundation.decisions.filter(row=>row.status==='available').at(-1);r=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'mobilization-undo-'+i,expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);game=r.game;}
 assert.equal(game.state.players[0].balance,before);assert.equal(game.state.actionServiceSessions[0].freeFieldServiceUsed,false);
});

test('Rental uses saved pool and server price, stays out of collection, expires by Gym and undoes',()=>{
 let game=fixture();game.state.pokemonRecords=[];const run=(command,extra={})=>commands.execute(game,'actor',{command,playerId:'a',requestId:command+game.version,expectedVersion:game.version,...extra},'now');game=run('start').game;
 const option=timing.actionGymState(game.state).rentalPool[0],before=game.state.players[0].balance;
 let r=run('rental',{optionId:'forged'});assert.equal(r.status,409);const c={command:'rental',playerId:'a',optionId:option.id,requestId:'rent',expectedVersion:game.version};r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=r.game;
 const rental=game.state.actionServiceSessions[0].rental;assert.equal(rental.pokemon.name,option.name);assert.equal(game.state.pokemonRecords.length,0);assert.equal(require('../team-rule-context.js').battleRoster(game.state,'a')[0].id,rental.pokemon.id);assert.ok(game.state.players[0].balance<before);assert.equal(commands.execute(game,'actor',c,'now').duplicate,true);assert.equal(run('rental',{optionId:option.id}).status,409);
 const future=structuredClone(game.state);future.gym++;assert.equal(require('../team-rule-context.js').rentals(future).length,0);
 const forged=structuredClone(game.state);timing.actionGymState(forged).rentalPool[0].name='Mewtwo';assert.ok(commands.snapshotConflict(game,forged));
 const d=game.undoFoundation.decisions.at(-1),changed=structuredClone(game);changed.state.teambuilder={slots:[{pokemonRecordId:rental.pokemon.id}]};assert.ok(commands.reason(changed,d));
 r=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'undo-rental',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,before);assert.equal(require('../team-rule-context.js').rentals(r.game.state).length,0);
});

test('Legacy active rental pools initialize once on server load and cannot be supplied by a browser',()=>{
 const g=fixture();let game=commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'start',expectedVersion:g.version},'now').game;delete timing.actionGymState(game.state).rentalPool;
 const forged=structuredClone(game.state);timing.actionGymState(forged).rentalPool=[{id:'fake',name:'Mewtwo'}];assert.ok(commands.snapshotConflict(game,forged));
 const visit=require('../ranger-visit.js');assert.equal(visit.initializeMissing(game,'later'),true);const pool=structuredClone(timing.actionGymState(game.state).rentalPool),version=game.version;assert.equal(visit.initializeMissing(game,'later'),false);assert.equal(game.version,version);assert.deepEqual(timing.actionGymState(game.state).rentalPool,pool);
});


test('Adaptive purchase is authorized, retry-safe, protected and host undo restores entitlement and funds',()=>{
 let game=fixture();game=commands.execute(game,'actor',{command:'start',playerId:'a',requestId:'start',expectedVersion:game.version},'now').game;
 const c={command:'adaptive',playerId:'a',requestId:'adaptive',expectedVersion:game.version};
 assert.equal(commands.execute(game,'host',c,'now').status,403);
 assert.equal(commands.execute(game,'actor',{...c,expectedVersion:0},'now').status,409);
 const poor=structuredClone(game);poor.state.players[0].balance=1499;assert.equal(commands.execute(poor,'actor',c,'now').status,409);
 const r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));
 assert.equal(game.state.players[0].balance,18500);assert.ok(game.state.actionServiceSessions[0].adaptiveLoadout);
 assert.equal(commands.execute(game,'actor',c,'later').duplicate,true);
 assert.equal(commands.execute(game,'actor',{...c,requestId:'again',expectedVersion:game.version},'later').status,409);
 for(const key of ['adaptiveLoadout','purchases','results']){const forged=structuredClone(game.state);delete forged.actionServiceSessions[0][key];assert.ok(commands.snapshotConflict(game,forged));}
 assert.equal(commands.snapshotConflict(game,structuredClone(game.state)),'');
 const d=game.undoFoundation.decisions.at(-1),u={command:'undo',decisionId:d.id,requestId:'undo-adaptive',expectedVersion:game.version};
 assert.equal(undo.execute(game,'actor',u,'later').status,403);
 const undone=undo.execute(game,'host',u,'later');assert.equal(undone.ok,true,undone.error);assert.equal(undone.game.state.players[0].balance,20000);assert.equal(undone.game.state.actionServiceSessions[0].adaptiveLoadout,undefined);
});


test('Ranger snapshots reject duplicate identities and legacy entitlement resurrection',()=>{
 let game=fixture();game=commands.execute(game,'actor',{command:'start',playerId:'a',requestId:'start',expectedVersion:game.version},'now').game;
 const duplicate=structuredClone(game.state),copy=structuredClone(duplicate.actionServiceSessions[0]);copy.adaptiveLoadout={purchasedAt:'forged'};copy.permits=[{id:'fake',mechanic:'mega',status:'active'}];duplicate.actionServiceSessions.push(copy);
 assert.ok(commands.snapshotConflict(game,duplicate));
 game.state.actionServiceSessions.push({id:'other-visit',locationId:'pokemon-center'});
 const converted=structuredClone(game.state);converted.actionServiceSessions[1]={...copy,id:'other-visit'};assert.ok(commands.snapshotConflict(game,converted));
 const disguised=structuredClone(game.state);disguised.actionServiceSessions.push({...copy,locationId:'pokemon-center'});assert.ok(commands.snapshotConflict(game,disguised));
 delete game.state.actionServiceSessions[0].serverOwned;game.state.actionServiceSessions[0].status='cancelled';
 assert.equal(commands.snapshotConflict(game,structuredClone(game.state)),'');
 const revived=structuredClone(game.state);revived.actionServiceSessions[0].status='active';assert.ok(commands.snapshotConflict(game,revived));
 const accounting=structuredClone(game.state);timing.actionGymState(accounting).playerVisits.a=[];assert.ok(commands.snapshotConflict(game,accounting));
});
