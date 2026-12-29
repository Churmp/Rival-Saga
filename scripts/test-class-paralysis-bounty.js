'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fixture=require('./paralysis-bounty-fixture'),api=require('../player-team-commands'),bounty=require('../class-paralysis-bounty');
const now='2026-12-11T20:00:00Z';
const command=(g,choice='report',extra={})=>({command:'paralysis-bounty',choice,playerId:'a',pokemonIds:['rival'],requestId:choice,expectedVersion:g.version,...extra});
function run(g,choice='report',extra={}){const r=api.execute(g,choice==='report'?'owner':'host',command(g,choice,extra),now);assert.equal(r.ok,true,r.error);return r.game;}
function undo(g){const d=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1),r=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo:'+d.id,expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);return r.game;}
for(const secondary of [false,true])test('Paralysis Bounty primary/copied report, confirmation, retry, reload and two-step host undo: '+secondary,()=>{
 const g=fixture(secondary),before=structuredClone(g);
 assert.equal(bounty.view(g,'host').choices.length,0);assert.equal(bounty.view(g,'owner').choices.length,1);assert.equal(api.execute(g,'host',command(g),now).status,403);
 let r=api.execute(g,'owner',command(g),now);assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);let saved=JSON.parse(JSON.stringify(r.game));
 assert.equal(saved.state.players[0].balance,5000);assert.equal(api.execute(saved,'owner',command(g),now).duplicate,true);
 const report=saved.state.paralysisBountyReports[0];assert.equal(report.classSourceKind,secondary?'secondary':'primary');assert.equal(bounty.view(saved,'host').reports[0].canConfirm,true);assert.equal(bounty.view(saved,'stranger').reports.length,0);
 const c=command(saved,'confirm',{reportId:report.id});assert.equal(api.execute(saved,'owner',c,now).status,403);
 r=api.execute(saved,'host',c,now);assert.equal(r.ok,true,r.error);saved=JSON.parse(JSON.stringify(r.game));assert.equal(saved.state.players[0].balance,5200);assert.equal(api.execute(saved,'host',c,now).duplicate,true);
 assert.equal(saved.state.moneyLedger.filter(r=>r.sourceType==='paralysis-bounty').length,1);assert.equal(saved.state.interactionEvents.length,0);
 saved=undo(saved);assert.equal(saved.state.players[0].balance,5000);assert.equal(saved.state.paralysisBountyReports[0].status,'pending');saved=undo(saved);assert.deepEqual(saved.state.paralysisBountyReports,[]);assert.equal(bounty.view(saved,'owner').choices.length,1);
});
test('Invalid/duplicate/self/bench targets, source loss, suppression and stale versions fail atomically',()=>{
 for(const edit of [c=>c.pokemonIds=['rival','rival'],c=>c.pokemonIds=['bug'],c=>c.pokemonIds=['bench'],c=>c.expectedVersion=0,c=>c.pokemonIds='rival']){const g=fixture(),before=structuredClone(g),c=command(g);edit(c);assert.equal(api.execute(g,'owner',c,now).ok,false);assert.deepEqual(g,before);}
 for(const change of [g=>g.state.players[0].trainerClass='Sage',g=>g.state.lingeringStatuses.push({type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}}),g=>g.latestCompletedBattleTargets.gym=2]){const g=fixture();change(g);assert.equal(bounty.view(g,'owner').choices.length,0);assert.equal(api.execute(g,'owner',command(g),now).ok,false);}
});
test('Host return allows correction; zero report closes the obligation; loss permits return but not payment',()=>{
 let g=run(fixture());g=run(g,'return',{reportId:g.state.paralysisBountyReports[0].id});assert.equal(bounty.view(g,'owner').choices.length,1);
 g=run(g,'report',{requestId:'empty',pokemonIds:[]});g=run(g,'confirm',{reportId:g.state.paralysisBountyReports[0].id});assert.equal(g.state.players[0].balance,5000);assert.equal(bounty.view(g,'owner').choices.length,0);
 g=run(fixture());const id=g.state.paralysisBountyReports[0].id;g.state.players[0].trainerClass='Sage';assert.equal(api.execute(g,'host',command(g,'confirm',{reportId:id}),now).ok,false);assert.equal(run(g,'return',{reportId:id}).state.paralysisBountyReports.length,0);
});
test('Income adjustments, resource dependency and snapshot guards reuse existing boundaries',()=>{
 let g=fixture();g.state.lingeringStatuses.push({id:'advance',type:'advance-payment',sourceType:'victory-road',status:'active',targetPlayerId:'a',series:'Kanto',gym:2});g=run(g);g=run(g,'confirm',{reportId:g.state.paralysisBountyReports[0].id});assert.equal(g.state.players[0].balance,5100);
 const d=g.undoFoundation.decisions.at(-1);g.state.players[0].balance-=1;assert.ok(bounty.reason(g,d));
 const altered=structuredClone(g.state);altered.paralysisBountyReports=[];assert.ok(bounty.snapshotConflict(g,altered));
 const pending=run(fixture()),before=structuredClone(pending);pending.state.players[0].balance=Number.MAX_SAFE_INTEGER;const r=api.execute(pending,'host',command(pending,'confirm',{reportId:pending.state.paralysisBountyReports[0].id}),now);assert.equal(r.ok,false);assert.deepEqual(pending.state.paralysisBountyReports,before.state.paralysisBountyReports);
});

test('Two opposing instances of one species earn twice, while a repeated instance is never duplicated',()=>{
 const g=fixture();g.state.pokemonRecords.push({...g.state.pokemonRecords.find(p=>p.id==='rival'),id:'rival2'});
 g.state.battleRecords[0].player2Pokemon.push({pokemonId:'rival2'});g.battlePreparationReceipts[0].broughtPokemonByPlayer[1].pokemonIds.push('rival2');
 delete g.latestCompletedBattleTargets;assert.equal(require('../completed-battle-targets').recordCompletion(g,'Kanto',3).ok,true);
 let r=run(g,'report',{pokemonIds:['rival','rival2']});r=run(r,'confirm',{reportId:r.state.paralysisBountyReports[0].id});assert.equal(r.state.players[0].balance,5400);
});

test('Copied expiry and exact source replacement cannot pay stale reports; retries after undo cannot repay',()=>{
 for(const change of [g=>g.state.modifierInstances[0].status='expired',g=>g.state.doubleMajor.byPlayerId.a.instanceId='replacement']){
  const g=run(fixture(true)),id=g.state.paralysisBountyReports[0].id;change(g);
  assert.equal(api.execute(g,'host',command(g,'confirm',{reportId:id}),now).ok,false);
  assert.equal(run(g,'return',{reportId:id}).state.paralysisBountyReports.length,0);
 }
 let g=run(fixture()),c=command(g,'confirm',{reportId:g.state.paralysisBountyReports[0].id});
 g=api.execute(g,'host',c,now).game;g=undo(g);
 assert.equal(api.execute(g,'host',c,now).duplicate,true);assert.equal(g.state.players[0].balance,5000);
 assert.equal(api.execute(g,'host',{...c,pokemonIds:[]},now).status,409);
});

test('HTTP owner/host separation, private choices, save guards, phase gate and durable correction',async()=>{
 const F=require('./token-controller-test-fixture'),server=await F.startTemporaryServer('bounty-http');try{
  const req=async(url,body,cookie='',method=body?'POST':'GET')=>{const r=await fetch(server.baseUrl+url,{method,headers:{'content-type':'application/json',cookie},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
  const host=await req('/api/users',{loginId:'host',displayName:'Host',password:'test-password',createOnly:true}),owner=await req('/api/users',{loginId:'owner',displayName:'Owner',password:'test-password',createOnly:true});
  const created=await req('/api/games',{id:'bounty-http'},host.cookie);assert.equal(created.status,201);
  const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games','bounty-http.json'),g=store.read(file),f=fixture();
  Object.assign(g,{state:f.state,battlePreparationReceipts:f.battlePreparationReceipts,latestCompletedBattleTargets:f.latestCompletedBattleTargets,members:[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}]});g.state.players[0].siteUserId=owner.body.user.id;store.write(file,g);
  const endpoint='/api/games/bounty-http/player-teams',c=command(g);
  assert.equal((await req(endpoint,c,host.cookie)).status,403);assert.equal((await req(endpoint,c)).status,401);
  const r=await req(endpoint,c,owner.cookie);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal((await req(endpoint,c,owner.cookie)).body.duplicate,true);
  let saved=store.read(file);const report=saved.state.paralysisBountyReports[0];
  const forged=structuredClone(saved.state);forged.paralysisBountyReports=[];
  assert.match((await req('/api/games/bounty-http/state',{state:forged,expectedVersion:saved.version},host.cookie,'PUT')).body.error,/Paralysis Bounty/);
  const advance=structuredClone(saved.state);advance.phaseState['Kanto:G3'].currentPhase='shop';
  assert.match((await req('/api/games/bounty-http/state',{state:advance,expectedVersion:saved.version},host.cookie,'PUT')).body.error,/Paralysis Bounty/);
  const confirm=command(saved,'confirm',{reportId:report.id});assert.equal((await req(endpoint,confirm,owner.cookie)).status,403);
  assert.equal((await req(endpoint,confirm,host.cookie)).status,200);saved=store.read(file);assert.equal(saved.state.players[0].balance,5200);
  const d=saved.undoFoundation.decisions.at(-1),undo={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:saved.version};
  assert.equal((await req('/api/games/bounty-http/undo',undo,owner.cookie)).status,403);
  const undone=await req('/api/games/bounty-http/undo',undo,host.cookie);assert.equal(undone.status,200,JSON.stringify(undone.body));
  saved=store.read(file);assert.equal(saved.state.players[0].balance,5000);assert.equal(saved.state.paralysisBountyReports[0].status,'pending');
  const opponents=async cookie=>(await req('/api/games/bounty-http/state',null,cookie)).body.privateGameplay.fullyParalyzedOpponents;
  assert.deepEqual(await opponents(host.cookie),[]);
  const [choice]=await opponents(owner.cookie);
  assert.equal(choice.playerId,'a');assert.equal(choice.opponents[0].battleRecordId,'battle');
  assert.deepEqual(choice.opponents[0].resources.pokemon.map(p=>p.id),['rival']);
 }finally{await F.stopTemporaryServer(server);}
});
