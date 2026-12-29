'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fixture=require('./burn-payout-fixture'),api=require('../class-burn-payout');
const now='2026-12-12T12:00:00Z',command=(g,choice='report',extra={})=>({command:'burn-payout',choice,playerId:'a',speciesKeys:['meganium','bayleef'],requestId:choice,expectedVersion:g.version,...extra});
function run(g,choice='report',extra={}){const r=api.execute(g,choice==='report'?'owner':'host',command(g,choice,extra),now);assert.equal(r.ok,true,r.error);return r.game;}
function reverse(g){const d=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);assert.equal(api.reason(g,d),'');api.reverse(g,d);d.status='undone';return g;}
for(const secondary of [false,true])test('Burn Payout species report, host approval, retry and saved inverse '+secondary,()=>{
 const g=fixture(secondary),before=structuredClone(g);assert.deepEqual(api.context(g,'a').targets.map(t=>t.name),['Bayleef','Meganium']);
 assert.equal(api.view(g,'host').choices.length,0);assert.equal(api.view(g,'owner').choices.length,1);
 assert.equal(api.execute(g,'host',command(g),now).status,403);assert.equal(api.execute(g,'',command(g),now).status,401);
 let r=api.execute(g,'owner',command(g),now);assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);let saved=JSON.parse(JSON.stringify(r.game));
 assert.equal(saved.state.players[0].balance,5000);assert.equal(api.execute(saved,'owner',command(g),now).duplicate,true);
 assert.equal(api.view(saved,'stranger').reports.length,0);assert.equal(api.view(saved,'host').reports[0].grossAmount,400);
 const c=command(saved,'confirm',{reportId:saved.state.burnPayoutReports[0].id});assert.equal(api.execute(saved,'owner',c,now).status,403);
 r=api.execute(saved,'host',c,now);assert.equal(r.ok,true,r.error);saved=JSON.parse(JSON.stringify(r.game));assert.equal(saved.state.players[0].balance,5400);assert.equal(api.execute(saved,'host',c,now).duplicate,true);
 assert.equal(saved.state.moneyLedger.length,1);assert.equal(saved.state.interactionEvents.length,0);
 saved=reverse(saved);assert.equal(saved.state.players[0].balance,5000);assert.equal(api.execute(saved,'host',c,now).duplicate,true);saved=reverse(saved);assert.equal(api.view(saved,'owner').choices.length,1);
});
test('Burn Payout includes every league matchup, own species and each species only once',()=>{
 const g=fixture(),s=g.state;s.players.push({id:'c',name:'Third',inventory:[],balance:5000});
 s.pokemonRecords.push({id:'third',name:'Chikorita',trainerId:'c'});g.battlePreparationReceipts[0].broughtPokemonByPlayer.push({playerId:'c',pokemonIds:['third']});
 for(const owner of ['a','b'])s.battleRecords.push({id:owner+'-c',series:'Kanto',gym:3,player1Id:owner,player2Id:'c',winnerId:owner,player1Pokemon:structuredClone(s.battleRecords[0][owner==='a'?'player1Pokemon':'player2Pokemon']),player2Pokemon:[{pokemonId:'third',pokemonName:'Chikorita'}]});
 delete g.latestCompletedBattleTargets;assert.equal(require('../completed-battle-targets').recordCompletion(g,'Kanto',3).ok,true);
 assert.deepEqual(api.context(g,'a').targets.map(t=>t.speciesKey),['bayleef','chikorita','meganium']);
 const reported=run(g,'report',{speciesKeys:['meganium']});assert.equal(run(reported,'confirm',{reportId:reported.state.burnPayoutReports[0].id}).state.players[0].balance,5200);
});
test('Historical species survive roster evolution; unknown or corrected Battle species fail safely',()=>{
 const g=fixture();g.state.pokemonRecords.find(p=>p.id==='ground').name='Meganium';assert.ok(api.context(g,'a').targets.some(t=>t.speciesKey==='bayleef'));
 const report=run(g);report.state.battleRecords[0].player1Pokemon[1].pokemonName='Chikorita';assert.match(api.execute(report,'host',command(report,'confirm',{reportId:report.state.burnPayoutReports[0].id}),now).error,/species changed/);
 assert.equal(run(report,'return',{reportId:report.state.burnPayoutReports[0].id}).state.burnPayoutReports.length,0);
 g.state.battleRecords[0].player1Pokemon[0].pokemonName='Unknown';assert.equal(api.context(g,'a'),null);
});
test('Invalid selections, forged snapshots, suppression, Class loss and copied expiry',()=>{
 for(const speciesKeys of [['meganium','meganium'],['pikachu'],['bug'],'meganium',null]){const g=fixture(),before=structuredClone(g);assert.equal(api.execute(g,'owner',command(g,'report',{speciesKeys}),now).ok,false);assert.deepEqual(g,before);}
 for(const mode of ['loss','expiry','suppression']){
  let g=run(fixture(mode==='expiry'));const reportId=g.state.burnPayoutReports[0].id;
  if(mode==='expiry')g.state.modifierInstances[0].status='expired';else if(mode==='loss')g.state.players[0].trainerClass='Sage';else g.state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}});
  assert.equal(api.execute(g,'host',command(g,'confirm',{reportId}),now).ok,false);assert.equal(run(g,'return',{reportId}).state.burnPayoutReports.length,0);
 }
 const g=run(fixture()),forged=structuredClone(g.state);forged.burnPayoutReports=[];assert.ok(api.snapshotConflict(g,forged));
});
test('Zero report, normal income reduction and later spending dependency',()=>{
 let g=run(fixture(),'report',{speciesKeys:[]});g=run(g,'confirm',{reportId:g.state.burnPayoutReports[0].id});assert.equal(g.state.players[0].balance,5000);
 g=fixture();g.state.lingeringStatuses.push({id:'advance',type:'advance-payment',sourceType:'victory-road',status:'active',targetPlayerId:'a',series:'Kanto',gym:2});g=run(g);g=run(g,'confirm',{reportId:g.state.burnPayoutReports[0].id});assert.equal(g.state.players[0].balance,5200);
 g.state.players[0].balance--;assert.ok(api.reason(g,g.undoFoundation.decisions.at(-1)));
});
