'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'saga-presence-recovery-'));
fs.mkdirSync(path.join(root,'games'));
fs.writeFileSync(path.join(root,'users.json'),JSON.stringify({users:['host','alice','bob'].map(id=>({id,loginId:id,displayName:id,role:'player',gameIds:[],passwordSalt:'test',passwordHash:createHash('sha256').update('test:password').digest('hex')}))}));
process.env.RIVAL_SAGA_DATA_DIR=root;
const {server}=require('../server'),store=require('../game-record-store').createStore();
const file=path.join(root,'games','presence-recovery.json'),cookies={};let origin;
const read=()=>require('../game-record-store').createStore().read(file);
async function request(route,body,user,method='POST'){
 const response=await fetch(origin+route,{method,headers:{'content-type':'application/json',...(cookies[user]?{cookie:cookies[user]}:{})},body:body?JSON.stringify(body):undefined});
 return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')};
}
test.before(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 for(const id of ['host','alice','bob'])cookies[id]=(await request('/api/users/login',{loginId:id,password:'password'})).cookie.split(';')[0];
});
test.after(async()=>{
 await new Promise(resolve=>server.close(resolve));
 if(path.dirname(path.resolve(root))!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('saga-presence-recovery-'))throw Error('Unexpected test cleanup directory');
 fs.rmSync(root,{recursive:true,force:true});
});
function seed(){
 const g={id:'presence-recovery',name:'Presence recovery test',version:1,status:'active',activity:[],
  members:[{userId:'host',role:'owner'},{userId:'alice',role:'player'},{userId:'bob',role:'player'}],
  classWindowLedger:{gymKey:'Kanto:G2',status:'complete',entries:[],receipts:[]},
  state:{series:'Kanto',gym:2,currentPhase:'start',phaseState:{'Kanto:G2':{currentPhase:'start',flowState:'preGym'}},
   players:[{id:'a',name:'Alice',siteUserId:'alice',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',inventory:[]},{id:'b',name:'Bob',siteUserId:'bob',trainerClass:'Sage',trainerClassInstanceId:'sage',inventory:[]}],
   classStateByPlayerId:{a:{className:'Ace Trainer',instanceId:'ace',lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:'old'}},
   gymResults:[{series:'Kanto',gym:1,finalizedAt:'then',placements:[{playerId:'a',wins:4},{playerId:'b',wins:4}]}],
   modifierInstances:[{id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G2',status:'active'}],
   pokemonRecords:[],interactionEvents:[],lingeringStatuses:[],moneyLedger:[],log:[],transactions:[]}};
 require('./double-major-test-fixture')(g.state,'b','Ace Trainer');
 const session={id:'acquire',sourceEventId:'source',targetPlayerId:'a'};
 require('../class-change').finalize(g,'a','Ace Trainer',session,{sourceEventId:'source',phase:'start',now:'2026-12-10T12:00:00Z'});
 g.state.classAcquisitions=[session];g.rebrandOrigins={acquire:{sourceEventId:'source',targetPlayerId:'a'}};
 assert.equal(require('../opening-class-presence').preflight(g,{...g.state,currentPhase:'action',phaseState:{'Kanto:G2':{currentPhase:'action'}}},'now'),true);
 store.write(file,g);return g;
}
for(const type of ['repo-office','swap-meet'])test(`HTTP ${type}: owner-only protection, persistence, retries and host correction`,async()=>{
 const g=require('./temporary-presence-fixture')(type,true);g.id='presence-recovery';store.write(file,g);const api='/api/games/presence-recovery';
 const visit={command:'visit',playerId:'a',grantId:'grant',requestId:'city-visit',expectedVersion:g.version,...(type==='repo-office'?{ownerId:'b',inventoryId:'asset'}:{pokemonId:'own',targetPokemonId:'rival'})};
 let result=await request(api+'/temporary-action',visit,'alice');assert.equal(result.status,200,JSON.stringify(result.body));
 const pending=read(),event=pending.state.interactionEvents.find(e=>e.payload?.presencePending);
 assert.ok(event);assert.equal(pending.state.players[0].balance,10000);
 for(const payload of [event,{...event,id:'forged-city-choice'}])assert.equal((await request(api+'/activity',payload,'host')).status,409,'Legacy creation cannot author direct protection');
 assert.equal((await request(api+'/activity/'+event.id+'/status',{status:'resolved'},'host','PUT')).status,409,'Legacy status cannot bypass the owner');
 assert.equal((await request(api+'/temporary-action',visit,'alice')).body.duplicate,true);
 for(const account of ['host','alice','bob']){
  const delivery=await request(api+'/state',null,account,'GET');assert.equal(delivery.status,200);assert.equal(JSON.stringify(delivery.body).includes('pendingEventId'),false,'Private continuation receipts are not delivered');
 }
 const pick={playerId:'b',activityId:event.id,protect:true,requestId:'city-pick',expectedVersion:read().version,...(type==='swap-meet'?{pokemonIds:['rival']}: {})};
 assert.equal((await request(api+'/presence-choice',pick,'host')).status,403);assert.equal((await request(api+'/presence-choice',pick,'alice')).status,403);
 result=await request(api+'/presence-choice',pick,'bob');assert.equal(result.status,200,JSON.stringify(result.body));
 assert.equal((await request(api+'/presence-choice',pick,'bob')).body.duplicate,true);
 assert.equal((await request(api+'/temporary-action',visit,'alice')).body.duplicate,true);
 let saved=read();assert.equal(saved.state.doubleMajor.byPlayerId.b.presence,1);assert.equal(saved.state.players[1].balance,0);
 const phase=structuredClone(saved.state);phase.phaseState['Kanto:G2'].currentPhase='battle';
 const advanced=await request(api+'/state',{state:phase,expectedVersion:saved.version},'bob','PUT');
 assert.ok([403,409].includes(advanced.status),'Normalization allowance never authorizes phase advancement');assert.equal(read().state.phaseState['Kanto:G2'].currentPhase,'action');
 assert.equal(type==='repo-office'?saved.state.players[1].inventory[0].id:saved.state.pokemonRecords.find(p=>p.id==='rival').trainerId,type==='repo-office'?'asset':'b');
 assert.equal(saved.state.moneyLedger.filter(e=>e.sourceType==='temporary-action').length,1);
 await request(api+'/state',null,'bob','GET');saved=read();const decision=saved.undoFoundation.decisions.at(-1);
 const cancel={command:'undo',decisionId:decision.id,requestId:'city-undo',expectedVersion:saved.version};
 assert.equal((await request(api+'/undo',cancel,'bob')).status,403);
 result=await request(api+'/undo',cancel,'host');assert.equal(result.status,200,JSON.stringify(result.body));
 saved=read();assert.equal(saved.state.players[0].balance,10000);assert.equal(saved.state.doubleMajor.byPlayerId.b.presence,2);assert.equal(saved.state.interactionEvents.length,0);
 // A pending visit is also correctable before either costs or Presence commit.
 const gym=require('../provisional-declaration-runtime').actionGymState(saved.state);gym.destinationCommit=structuredClone(require('../provisional-declaration-runtime').actionGymState(g.state).destinationCommit);store.write(file,saved);
 result=await request(api+'/temporary-action',{...visit,requestId:'city-again',expectedVersion:saved.version},'alice');assert.equal(result.status,200,JSON.stringify(result.body));
 saved=read();result=await request(api+'/undo',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'cancel-pending',expectedVersion:saved.version},'host');assert.equal(result.status,200,JSON.stringify(result.body));
 assert.equal(read().state.interactionEvents.length,0);assert.equal(read().state.players[0].balance,10000);
});

test('HTTP Classless recovery retains award history, restores secondary counters and safely replays owner choices',async()=>{
 seed();const api='/api/games/presence-recovery';
 const choice=id=>{const g=read(),event=g.state.interactionEvents.find(e=>e.sourceType==='opening-class-presence'&&e.status==='open');return {activityId:event.id,playerId:event.payload.presencePending.playerId,protect:true,requestId:id,expectedVersion:g.version};};
 const first=choice('alice-protect');assert.equal((await request(api+'/presence-choice',first,'host')).status,403);
 assert.equal((await request(api+'/presence-choice',first,'alice')).status,200);
 const pending=read();assert.equal(pending.state.doubleMajor.byPlayerId.b.presence,undefined);assert.equal(pending.state.classStateByPlayerId.a.presence,undefined);
 const second=choice('bob-protect');assert.equal((await request(api+'/presence-choice',second,'alice')).status,403);
 let result=await request(api+'/presence-choice',second,'bob');assert.equal(result.status,200,JSON.stringify(result.body));
 const retried=await request(api+'/presence-choice',second,'bob');assert.equal(retried.status,200,JSON.stringify(retried.body));assert.equal(retried.body.duplicate,true,JSON.stringify(retried.body));
 const committed=read();
 assert.equal((await request(api+'/presence-choice',{...second,protect:false},'bob')).status,409,'Receipt cannot authorize a changed decision');
 assert.equal((await request(api+'/presence-choice',second,'alice')).status,403,'Receipt cannot authorize another account');
 assert.equal((await request(api+'/presence-choice',{...second,requestId:'unrecorded',expectedVersion:committed.version},'bob')).status,409,'New choices stay blocked by pending acquisition');
 assert.deepEqual(read(),committed);
 let g=read();assert.equal(g.state.doubleMajor.byPlayerId.b.presence,1);assert.equal(g.state.classStateByPlayerId.a.presence,1);
 assert.equal(g.state.log.filter(r=>r.type==='class-presence'&&!r.undone).length,2);
 assert.equal((await request(api+'/state',null,'bob','GET')).status,200);
 g=read();
 const decision=g.undoFoundation.decisions.at(-1),body={command:'undo',decisionId:decision.id,requestId:'undo-last',expectedVersion:g.version};
 assert.equal((await request(api+'/undo',body,'bob')).status,403);
 result=await request(api+'/undo',body,'host');assert.equal(result.status,200,JSON.stringify(result.body));
 g=read();assert.deepEqual(g.state.doubleMajor,pending.state.doubleMajor);assert.equal(g.state.classStateByPlayerId.a.presence,undefined);
 assert.equal(g.state.log.filter(r=>r.type==='class-presence'&&!r.undone).length,0);
 assert.ok(g.state.log.filter(r=>r.type==='class-presence').every(r=>r.undone&&r.undoneBy==='host'));
 assert.equal(g.state.classAcquisitions[0].deferredAcquisition.status,'pending');
 result=await request(api+'/presence-choice',choice('bob-replay'),'bob');assert.equal(result.status,200,JSON.stringify(result.body));
 g=read();assert.equal(g.state.doubleMajor.byPlayerId.b.presence,1);assert.equal(g.state.classStateByPlayerId.a.presence,1);
 const awards=g.state.log.filter(r=>r.type==='class-presence');assert.equal(awards.filter(r=>!r.undone).length,2);assert.equal(new Set(awards.map(r=>r.id)).size,awards.length);
 assert.equal(g.state.classAcquisitions[0].deferredAcquisition.status,'resumed');
});

test('HTTP opening Events award Presence before Clear Smog, persist owner protection and correct without refill',async()=>{
 const api='/api/games/presence-recovery',g=seed();
 delete g.classWindowLedger;delete g.rebrandOrigins;
 Object.assign(g.state,{classAcquisitions:[],interactionEvents:[],modifierInstances:[],log:[],doubleMajor:undefined,
  phaseState:{'Kanto:G2':{currentPhase:'start',flowState:'gymStart'}},liveTable:{},
  pokemonRecords:[{id:'mon',name:'Abra',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{id:'buff',type:'levelBonus'}]}]});
 // Keep the verified existing Class identity but remove acquisition side effects from the other fixture.
 g.state.classStateByPlayerId.a={className:'Ace Trainer',instanceId:g.state.players[0].trainerClassInstanceId,lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:'old'};
 g.openingFlowLedger={id:'early-http',stage:'events',profile:'forecasts',gymKey:'Kanto:G2',order:['a','b'],cursor:0,receipts:[],history:[],gameMasterEventId:'clear-smog',generation:{instances:[],context:{eventRules:{}}}};
 store.write(file,g);
 const command=async(command,user,extra={})=>{
  const saved=read(),body={command,gymKey:'Kanto:G2',requestId:command+saved.openingFlowLedger.receipts.length,expectedVersion:saved.version,...extra};
  const r=await request(api+'/opening-flow',body,user);assert.equal(r.status,200,JSON.stringify(r.body));
  const again=await request(api+'/opening-flow',body,user);assert.equal(again.status,200,JSON.stringify(again.body));assert.equal(again.body.duplicate,true);
  return r;
 };
 assert.equal((await request(api+'/opening-flow',{command:'advance',gymKey:'Kanto:G2',requestId:'not-host',expectedVersion:g.version},'alice')).status,403);
 await command('advance','host');let saved=read();
 assert.equal(saved.openingFlowLedger.stage,'setup');assert.equal(saved.state.classStateByPlayerId.a.presence,2);
 assert.equal(saved.state.log.filter(r=>r.type==='class-presence').length,1);
 assert.equal((await request(api+'/state',null,'alice','GET')).status,200);
 await command('smog-lock','alice',{playerId:'a',targetId:null});
 await command('smog-lock','bob',{playerId:'b',targetId:'mon'});
 saved=read();assert.equal(saved.state.openingFlow.clearSmog.presence.playerId,'a');
 assert.equal((await request(api+'/opening-flow',{command:'smog-presence',playerId:'a',protectedIds:['mon'],gymKey:'Kanto:G2',requestId:'host-choice',expectedVersion:saved.version},'host')).status,403);
 await command('smog-presence','alice',{playerId:'a',protectedIds:['mon']});
 assert.equal(read().state.classStateByPlayerId.a.presence,1);assert.equal(read().state.pokemonRecords[0].effectBuffs[0].removedAt,undefined);
 await command('smog-restart','host');assert.equal(read().state.classStateByPlayerId.a.presence,2);
 await command('smog-lock','alice',{playerId:'a',targetId:null});await command('smog-lock','bob',{playerId:'b',targetId:'mon'});
 await command('smog-presence','alice',{playerId:'a',protectedIds:[]});
 saved=read();assert.equal(saved.state.classStateByPlayerId.a.presence,2);assert.ok(saved.state.pokemonRecords[0].effectBuffs[0].removedAt);
 assert.equal(saved.state.log.filter(r=>r.type==='class-presence').length,1);
});
