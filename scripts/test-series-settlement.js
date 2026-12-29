"use strict";
const {test}=require('node:test'),assert=require('node:assert/strict'),settlement=require('../series-settlement.js'),commands=require('../series-transition-commands.js');
function fixture(){const s={series:'Kanto',gym:9,currentPhase:'shop',players:['a','b','c'].map((id,i)=>({id,sagaPoints:30-i,seriesPerformance:[{label:'Kanto',sagaPoints:20-i}]})),gymResults:[],battleRecords:[]};for(let gym=1;gym<=9;gym++){s.gymResults.push({id:'result'+gym,series:'Kanto',gym,finalizedAt:'then'});for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)s.battleRecords.push({id:'b'+gym+i+j,series:'Kanto',gym,player1Id:s.players[i].id,player2Id:s.players[j].id,winnerId:s.players[i].id,player1Differential:2,player2Differential:-2});}return {version:1,members:[{userId:'host',role:'owner'}],state:s};}
const command={command:'settle-series',requestId:'settle',expectedVersion:1};
test('a sparse score history settles once and still protects the current Series score',()=>{
 const game=fixture();
 for(const p of game.state.players)p.seriesPerformance.unshift(null);
 const result=commands.execute(game,'host',command,'now');
 assert.ok(result.ok,result.error);
 assert.ok(commands.execute(result.game,'host',command,'later').duplicate);
 const state=JSON.parse(JSON.stringify(result.game.state));
 assert.equal(commands.snapshotConflict(result.game,state),'');
 assert.equal(state.players[0].seriesPerformance[0],null);
 assert.equal(state.players[0].seriesPerformance[1].placement,1);
 state.players[0].seriesPerformance[1].placement=3;
 assert.match(commands.snapshotConflict(result.game,state),/standings/);
 for(const entries of [[null],[null,{label:'Kanto',sagaPoints:20},{label:'Kanto',sagaPoints:1}]]){
  const invalid=fixture();
  invalid.state.players[0].seriesPerformance=entries;
  assert.throws(()=>settlement.standings(invalid.state),/valid saved Series score/);
 }
});
test('Series settlement pays cumulative totals once, preserves Series score and freezes inputs',()=>{const g=fixture(),r=commands.execute(g,'host',command,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.players.map(p=>p.sagaPoints),[38,35,32]);assert.deepEqual(r.game.state.players.map(p=>p.seriesPerformance[0].sagaPoints),[20,19,18]);assert.equal(commands.execute(JSON.parse(JSON.stringify(r.game)),'host',command,'later').duplicate,true);assert.equal(commands.execute(r.game,'host',{...command,requestId:'again',expectedVersion:2},'later').status,409);assert.equal(g.state.players[0].sagaPoints,30);
 assert.equal(commands.snapshotConflict(r.game,structuredClone(r.game.state)),'');for(const change of [s=>s.gymResults[0].undone=true,s=>s.battleRecords[0].winnerId='b',s=>s.players[0].seriesPerformance[0].sagaPoints++,s=>s.seriesSettlements={}]){const s=structuredClone(r.game.state);change(s);assert.ok(commands.snapshotConflict(r.game,s));}});
test('equal points use Rival wins and then direct head-to-head',()=>{const g=fixture();g.state.players.forEach(p=>p.seriesPerformance[0].sagaPoints=10);assert.deepEqual(settlement.standings(g.state).rows.map(r=>r.playerId),['a','b','c']);});
test('exact multi-player circular tie requires competitive tiebreak instead of arbitrary order',()=>{const g=fixture();g.state.players.forEach(p=>p.seriesPerformance[0].sagaPoints=10);for(const b of g.state.battleRecords)if(b.player1Id==='a'&&b.player2Id==='c'){b.winnerId='c';b.player1Differential=-2;b.player2Differential=2;}assert.throws(()=>settlement.standings(g.state),/competitive tiebreak/);assert.equal(commands.execute(g,'host',command,'now').ok,false);assert.equal(g.state.seriesSettlements,undefined);});
test('settlement rejects missing results, missing battles, forged award inputs and unauthorized actors atomically',()=>{assert.equal(commands.execute(fixture(),'actor',command,'now').status,403);assert.equal(commands.execute(fixture(),'host',{...command,awards:[99]},'now').status,400);for(const mutate of [s=>s.gymResults.pop(),s=>s.battleRecords.pop(),s=>s.players[0].sagaPoints=NaN,s=>s.battleRecords[0].player1Differential=undefined,s=>s.currentPhase='action']){const g=fixture();mutate(g.state);const before=structuredClone(g);assert.equal(commands.execute(g,'host',command,'now').ok,false);assert.deepEqual(g,before);}});

test('equal Series points and overall record resolve by nine-battle direct head-to-head',()=>{
 const g=fixture();g.state.players[0].seriesPerformance[0].sagaPoints=20;g.state.players[1].seriesPerformance[0].sagaPoints=20;
 g.state.players[2].seriesPerformance[0].sagaPoints=10;
 for(const b of g.state.battleRecords){const wins=b.player1Id==='a'&&b.player2Id==='c'?4:5;
  b.winnerId=b.gym<=wins?b.player1Id:b.player2Id;b.player1Differential=b.winnerId===b.player1Id?2:-2;b.player2Differential=-b.player1Differential;
 }
 const rows=settlement.standings(g.state).rows;assert.equal(rows[0].wins,9);assert.equal(rows[1].wins,9);assert.deepEqual(rows.map(r=>r.playerId),['a','b','c']);
 g.state.players[1].seriesPerformance[0].sagaPoints=22;
 assert.equal(settlement.standings(g.state).rows[0].playerId,'b','head-to-head never overrides a higher Series point total');
});
test('final Shopping snapshot requires settlement, while settlement succeeds at Battle Results',()=>{
 const g=fixture();g.state.currentPhase='battle-results';const incoming=structuredClone(g.state);incoming.currentPhase='shop';
 assert.match(commands.snapshotConflict(g,incoming),/before final Shopping/);
 const r=commands.execute(g,'host',command,'now');assert.equal(r.ok,true,r.error);
 const settled=structuredClone(r.game.state);settled.currentPhase='shop';assert.equal(commands.snapshotConflict(r.game,settled),'');
});

function circular(){const g=fixture();g.state.players.forEach(p=>p.seriesPerformance[0].sagaPoints=10);for(const b of g.state.battleRecords)if(b.player1Id==='a'&&b.player2Id==='c'){b.winnerId='c';b.player1Differential=-2;b.player2Differential=2;}return g;}
function record(g,winnerId,margin=2){return commands.execute(g,'host',{command:'record-tiebreak',winnerId,margin,requestId:'battle-'+g.version,expectedVersion:g.version},'now');}
test('competitive round robin records separately, survives reload, settles once and blocks source forgery',()=>{
 let g=circular();const original=structuredClone(g.state.battleRecords),points=g.state.players.map(p=>p.sagaPoints);
 for(const winner of ['a','a','b']){const r=record(g,winner);assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));}
 assert.deepEqual(g.state.battleRecords,original);assert.deepEqual(g.state.players.map(p=>p.sagaPoints),points);
 assert.deepEqual(settlement.standings(g.state).rows.map(r=>r.playerId),['a','b','c']);
 const forged=structuredClone(g.state);forged.battleRecords[0].winnerId='b';assert.match(commands.snapshotConflict(g,forged),/tiebreak source/);
 const result=commands.execute(g,'host',{...command,expectedVersion:g.version},'now');assert.equal(result.ok,true,result.error);
 assert.equal(commands.execute(result.game,'host',{command:'undo-tiebreak',requestId:'undo',expectedVersion:result.game.version},'now').ok,false);
});
test('circular extra round continues, and host correction removes only latest result',()=>{
 let g=circular();for(const winner of ['a','c','b'])g=record(g,winner).game;
 assert.deepEqual(require('../series-tiebreak.js').pending(g.state).nextPair,['a','b']);
 assert.equal(require('../series-tiebreak.js').pending(g.state).roundIndex,1);
 g=record(g,'b').game;
 const undo={command:'undo-tiebreak',requestId:'undo',expectedVersion:g.version};
 assert.equal(commands.execute(g,'actor',undo,'now').status,403);
 const result=commands.execute(g,'host',undo,'now');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.seriesTiebreaks.Kanto.rounds.length,1);
 assert.equal(commands.execute(result.game,'host',undo,'now').duplicate,true);
});
test('tiebreak entry rejects wrong participants, malformed margins, stale commands and unsolicited results',()=>{
 for(const [winner,margin] of [['outsider',2],['a',0],['a',9],['a',1.5]]){const g=circular(),before=structuredClone(g);assert.equal(record(g,winner,margin).ok,false);assert.deepEqual(g,before);}
 assert.equal(record(fixture(),'a').ok,false);
 const g=circular(),r=record(g,'a');assert.equal(r.ok,true);assert.equal(record(r.game,'a').ok,true);
 const stale=commands.execute(r.game,'host',{command:'record-tiebreak',winnerId:'a',margin:2,requestId:'stale',expectedVersion:1},'now');assert.equal(stale.status,409);
});
