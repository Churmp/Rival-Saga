"use strict";
const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {startTemporaryServer,stopTemporaryServer,controlStateFixture}=require('./token-controller-test-fixture.js');
let server;before(async()=>{server=await startTemporaryServer('series-transition');});after(async()=>{await stopTemporaryServer(server);});
async function request(path,cookie='',body,method=body?'POST':'GET'){const r=await fetch(server.baseUrl+path,{method,headers:{'content-type':'application/json',...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};}
test('HTTP carryover is player authorized, persistent, guarded and host undoable',async()=>{
 const owner=(await request('/api/users','',{loginId:'series-owner',password:'series-password',createOnly:true})).cookie;
 const actor=(await request('/api/users','',{loginId:'series-actor',password:'series-password',createOnly:true})).cookie;
 const created=await request('/api/games',owner,{id:'series-room',members:[{userId:'series-actor'}]}),base='/api/games/series-room';
 const state=controlStateFixture('series-room');state.perkSystem={};state.currentPhase='shop';state.phase='shop';state.gym=9;state.phaseState={};state.players.forEach(p=>p.siteUserId='');state.interactionEvents=[];
 const picks=Array.from({length:3},(_,i)=>'carry-'+i);state.pokemonRecords.push(...picks.map(id=>({id,trainerId:state.players[0].id,name:'Lapras',rosterType:'Active',status:'Active'})));
 const initialized=await request(base+'/state',owner,{state,expectedVersion:created.body.game.version},'PUT');assert.equal(initialized.status,200,JSON.stringify(initialized.body));
 const seat=state.players[0].id;
 const assigned=await request(base+'/room-authority',owner,{command:'assign-seat',playerId:seat,userId:'series-actor',requestId:'seat',expectedVersion:initialized.body.version});assert.equal(assigned.status,200,JSON.stringify(assigned.body));
 const c={command:'confirm-carryover',playerId:seat,pokemonIds:picks,requestId:'carryover',expectedVersion:assigned.body.version};
 assert.equal((await request(base+'/series-transition','',c)).status,401);assert.equal((await request(base+'/series-transition',owner,c)).status,403);
 const saved=await request(base+'/series-transition',actor,c);assert.equal(saved.status,200,JSON.stringify(saved.body));assert.equal((await request(base+'/series-transition',actor,c)).body.duplicate,true);
 const loaded=(await request(base+'/state',actor)).body;assert.deepEqual(loaded.state.seriesCarryoverChoices[state.series][seat].pokemonIds,picks);assert.equal(loaded.seriesTransitionReceipts,undefined);
 const forged=structuredClone(loaded.state);forged.seriesCarryoverChoices={};assert.equal((await request(base+'/state',owner,{state:forged,expectedVersion:loaded.version},'PUT')).status,409);
 const decisionId=loaded.state.seriesCarryoverChoices[state.series][seat].decisionId;
 const reverted=await request(base+'/undo',owner,{command:'undo',decisionId,requestId:'undo',expectedVersion:loaded.version});assert.equal(reverted.status,200,JSON.stringify(reverted.body));
 assert.equal((await request(base+'/state',actor)).body.state.seriesCarryoverChoices[state.series][seat],undefined);
});

test('HTTP tiebreak entry persists, retries once, rejects visitors and supports host correction',async()=>{
 const cookie=(await request('/api/users','',{loginId:'tie-host',password:'series-password',createOnly:true})).cookie;
 const guest=(await request('/api/users','',{loginId:'tie-guest',password:'series-password',createOnly:true})).cookie;
 await request('/api/games',cookie,{id:'tie-room',members:[]});
 const fs=require('node:fs'),path=require('node:path'),file=path.join(server.dataDir,'games','tie-room.json');
 const game=JSON.parse(fs.readFileSync(file,'utf8'));
 game.state={series:'Kanto',gym:9,currentPhase:'battle-results',players:['a','b','c'].map(id=>({id,name:id,sagaPoints:10,seriesPerformance:[{label:'Kanto',sagaPoints:10}]})),gymResults:[],battleRecords:[]};
 for(let gym=1;gym<=9;gym++){
  game.state.gymResults.push({id:'result'+gym,series:'Kanto',gym,finalizedAt:'then'});
  for(const [a,b,winner] of [['a','b','a'],['a','c','c'],['b','c','b']])game.state.battleRecords.push({id:'battle'+gym+a+b,series:'Kanto',gym,player1Id:a,player2Id:b,winnerId:winner,player1Differential:winner===a?2:-2,player2Differential:winner===a?-2:2});
 }
 fs.writeFileSync(file,JSON.stringify(game));
 const base='/api/games/tie-room',c={command:'record-tiebreak',winnerId:'a',margin:2,requestId:'first',expectedVersion:game.version};
 assert.equal((await request(base+'/series-transition',guest,c)).status,403);
 const r=await request(base+'/series-transition',cookie,c);assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal((await request(base+'/series-transition',cookie,c)).body.duplicate,true);
 const loaded=(await request(base+'/state',cookie)).body;
 assert.equal(loaded.state.seriesTiebreaks.Kanto.rounds[0].battles.length,1);
 const persisted=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(persisted.state.seriesTiebreaks.Kanto.rounds[0].battles[0].winnerId,'a');
 const undo=await request(base+'/series-transition',cookie,{command:'undo-tiebreak',requestId:'undo-first',expectedVersion:loaded.version});assert.equal(undo.status,200,JSON.stringify(undo.body));
 assert.equal((await request(base+'/state',cookie)).body.state.seriesTiebreaks.Kanto,undefined);
});

test('final Saga waits for all nine Series and competitive tiebreaks, then advances Red and Leaf through HTTP',async()=>{
 const host=(await request('/api/users','',{loginId:'saga-owner',password:'series-password',createOnly:true})).cookie;
 const other=(await request('/api/users','',{loginId:'saga-rival',password:'series-password',createOnly:true})).cookie;
 const {regions}=require('../gym-payment-calculation');
 const id='saga-finale',base='/api/games/'+id;
 const created=await request('/api/games',host,{id,members:[{userId:'saga-rival'}]});
 assert.equal(created.status,201);
 const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games',id+'.json');
 const game=store.read(file);
 game.state={
  series:'Paldea',gym:9,currentPhase:'shop',phaseState:{'Paldea:G9':{currentPhase:'shop',flowState:'endGym'}},
  seriesOrder:[...regions],players:['a','b','c'].map((id,index)=>({
   id,name:id,sagaPoints:270,siteUserId:['saga-owner','saga-rival',''][index]
  })),gymResults:[],battleRecords:[],seriesSettlements:{}
 };
 for(const series of regions){
  const settlement={id:'paid-'+series,series,settledAt:'2026-12-01T00:00:00Z',
   placements:game.state.players.map((player,index)=>({playerId:player.id,placement:index+1})),resultIds:[],battleIds:[]};
  for(let gym=1;gym<=9;gym++){
   const gymId=series+gym;
   settlement.resultIds.push(gymId);
   game.state.gymResults.push({id:gymId,series,gym,finalizedAt:'2026-12-01T00:00:00Z'});
   for(const [a,b,winnerId] of [['a','b','a'],['a','c','c'],['b','c','b']]){
    const id=gymId+a+b,margin=winnerId===a?2:-2;
    settlement.battleIds.push(id);
    game.state.battleRecords.push({id,series,gym,player1Id:a,player2Id:b,winnerId,player1Differential:margin,player2Differential:-margin});
   }
  }
  game.state.seriesSettlements[series]=settlement;
 }
 const incomplete=structuredClone(game);
 delete incomplete.state.seriesSettlements.Kanto;
 store.write(file,incomplete);
 const command=(command,requestId,extra={})=>({command,requestId,expectedVersion:store.read(file).version,...extra});
 const settle=()=>request(base+'/series-transition',host,command('settle-saga','finish'));
 assert.match((await settle()).body.error,/official Series results for Kanto/);
 store.write(file,game);
 assert.equal((await request(base+'/series-transition',other,command('settle-saga','forged'))).status,403);
 const blocked=await settle();
 assert.equal(blocked.status,409);
 assert.deepEqual(blocked.body.sagaTiebreak.nextPair,['a','b']);
 assert.equal((await request('/api/trainer-coins/progress',host)).body.career.sagaWins,0);
 const send=(name,id,extra)=>request(base+'/series-transition',host,command(name,id,extra));
 assert.equal((await send('record-saga-tiebreak','first',{winnerId:'a',margin:2})).status,200);
 assert.equal((await send('undo-saga-tiebreak','reverse-first')).status,200);
 assert.deepEqual((await settle()).body.sagaTiebreak.nextPair,['a','b']);
 for(const [id,winnerId] of [['replay-first','a'],['second','a'],['third','b']]){
  const recorded=await send('record-saga-tiebreak',id,{winnerId,margin:2});
  assert.equal(recorded.status,200,JSON.stringify(recorded.body));
 }
 const final=command('settle-saga','finish');
 const paid=await request(base+'/series-transition',host,final);
 assert.equal(paid.status,200,JSON.stringify(paid.body));
 assert.equal((await request(base+'/series-transition',host,final)).body.duplicate,true);
 const loaded=await request(base+'/state',host);
 assert.deepEqual(loaded.body.state.sagaSettlement.placements.map(row=>row.playerId),['a','b','c']);
 assert.equal((await request('/api/trainer-coins/progress',host)).body.career.sagaWins,1);
 const rival=(await request('/api/trainer-coins/progress',other)).body.career;
 assert.equal(rival.sagaWins,0);
 assert.equal(rival.sagasCompleted,1);
 const forged=structuredClone(loaded.body.state);
 delete forged.sagaSettlement;
 assert.equal((await request(base+'/state',host,{state:forged,expectedVersion:loaded.body.version},'PUT')).status,409);
});
