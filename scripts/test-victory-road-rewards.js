'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../victory-road-ledger'),R=require('../victory-road-rewards');
function fixture(shiny=false,pack=false,explorer=false) {
 const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',name:'A',siteUserId:'alice',inventory:[],balance:0}],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
 const values=[explorer?.2:pack?0:.7,shiny?0:.99];
 const start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'2026-11-21T00:00:00Z',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'2026-11-21T00:00:01Z',eligibility:()=>true,random:()=>explorer?.01:pack?.2:.5});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;
 assert.equal(selected.roll.sliceId,explorer?'route-explorer':pack?'starter-pack':'rebrand-token');return g;
}
function command(g,command='claim',requestId=command) {return {command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId};}
const now='2026-11-21T00:00:02Z';
test('Route Explorer grants three canonical copies with no Badge award, preserves retries and dependency-aware undo',()=>{
 const g=fixture(false,false,true);g.state.players[0].badgePoints=4;
 assert.equal(R.execute(g,'stranger',command(g),now).ok,false);
 const result=R.execute(g,'alice',command(g),now);assert.equal(result.ok,true,result.reason);
 const next=JSON.parse(JSON.stringify(result.game)),p=next.state.players[0];assert.equal(p.badgePoints,4);
 assert.deepEqual(p.inventory.map(i=>i.tokenDefinitionId),Array(3).fill('extra-encounter-token'));assert.equal(new Set(p.inventory.map(i=>i.id)).size,3);
 assert.equal(R.execute(next,'alice',command(g),now).duplicate,true);
 const spent=structuredClone(next);spent.state.players[0].inventory.pop();assert.equal(R.execute(spent,'host',command(spent,'undo-reward'),now).ok,false);
 const undone=R.execute(next,'host',command(next,'undo-reward'),now);assert.equal(undone.ok,true,undone.reason);assert.equal(undone.game.state.players[0].inventory.length,0);
 const again=R.execute(undone.game,'alice',command(undone.game,'claim','again'),now);assert.equal(again.ok,true,again.reason);assert.deepEqual(again.game.state.players[0].inventory.map(i=>i.id),p.inventory.map(i=>i.id));
});
test('V4 Starter Pack grants a Badge and three exact Tokens atomically, retries and causally reverses',()=>{
 const g=fixture(false,true);g.state.players[0].badgePoints=4;
 const r=R.execute(g,'alice',command(g),now);assert.equal(r.ok,true,r.reason);
 const next=JSON.parse(JSON.stringify(r.game)),p=next.state.players[0];assert.equal(p.badgePoints,5);assert.deepEqual(p.inventory.map(i=>i.catalogId),['extra-encounter-token','reroll-token','reroll-token']);assert.equal(new Set(p.inventory.map(i=>i.id)).size,3);
 assert.equal(R.execute(next,'alice',command(g),now).duplicate,true);
 const spent=structuredClone(next);spent.state.players[0].inventory.pop();assert.equal(R.execute(spent,'host',command(spent,'undo-reward'),now).ok,false);
 const changed=structuredClone(next);changed.state.players[0].badgePoints++;assert.equal(R.execute(changed,'host',command(changed,'undo-reward'),now).ok,false);assert.ok(R.snapshotConflict(next,changed.state));
 const undone=R.execute(next,'host',command(next,'undo-reward'),now);assert.equal(undone.ok,true,undone.reason);assert.equal(undone.game.state.players[0].badgePoints,4);assert.equal(undone.game.state.players[0].inventory.length,0);
 const again=R.execute(undone.game,'alice',command(undone.game,'claim','again'),now);assert.equal(again.ok,true,again.reason);assert.deepEqual(again.game.state.players[0].inventory.map(i=>i.id),p.inventory.map(i=>i.id));
});
test('V2 saved Token reward grants once, persists, and retries without RNG or payment',()=>{
 const g=fixture(),before=structuredClone(g),c=command(g),r=R.execute(g,'alice',c,now);assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(r.game));assert.equal(saved.state.players[0].inventory.length,1);assert.equal(saved.state.players[0].inventory[0].catalogId,'rebrand');assert.equal(saved.state.players[0].balance,0);assert.equal(saved.victoryRoad.rolls[0].stage,'completed');
 saved.version++;assert.equal(R.execute(saved,'alice',c,now).duplicate,true);assert.equal(R.execute(saved,'alice',command(saved,'claim','again'),now).ok,false);
});
test('V2 host confirms known result; strangers, forged parameters and stale versions fail',()=>{
 const g=fixture();assert.equal(R.execute(g,'host',command(g),now).ok,true);
 for(const [user,c] of [['bob',command(g)],['alice',{...command(g),expectedVersion:0}],['alice',{...command(g),catalogId:'purge'}]])assert.equal(R.execute(g,user,c,now).ok,false);
 g.victoryRoad.events=[];assert.equal(R.execute(g,'host',command(g),now).ok,false);
});
test('V2 undo retains outcome and reward identity; transferred or used Token blocks reversal',()=>{
 const g=R.execute(fixture(),'alice',command(fixture()),now).game,id=g.state.players[0].inventory[0].id;
 const changed=structuredClone(g);changed.state.players[0].inventory=[];assert.equal(R.execute(changed,'host',command(changed,'undo-reward'),now).ok,false);
 const undo=R.execute(g,'host',command(g,'undo-reward'),'2026-11-21T00:00:03Z');assert.equal(undo.ok,true,undo.reason);assert.equal(undo.game.state.players[0].inventory.length,0);
 const reclaim=R.execute(undo.game,'alice',command(undo.game,'claim','reclaim'),'2026-11-21T00:00:04Z');assert.equal(reclaim.ok,true,reclaim.reason);assert.equal(reclaim.game.state.players[0].inventory[0].id,id);
 assert.equal(reclaim.game.victoryRoad.grants.length,2);assert.equal(reclaim.game.state.log.length,3);
});
test('V2 pending Shiny and current response windows cannot be silently completed',()=>{
 const g=fixture(true),r=R.execute(g,'alice',command(g),now);assert.equal(r.ok,true,r.reason);assert.equal(r.game.victoryRoad.rolls[0].stage,'reward-pending');assert.equal(r.game.victoryRoad.rolls[0].shinyStatus,'pending');
 g.postRollWindows=[{series:'Kanto',gym:2,status:'responding'}];assert.equal(R.execute(g,'alice',command(g),now).ok,false);
});
test('V2 Shiny accepts only a non-Shiny owned Active Roster record and binds retries to selection',()=>{
 const g=fixture(true);g.state.pokemonRecords=[{id:'legal',trainerId:'a',rosterType:'Active',status:'Active'},{id:'legacy',trainerId:'a',rosterType:'Legacy',status:'Active'},{id:'other',trainerId:'b',rosterType:'Active',status:'Active'},{id:'shiny',trainerId:'a',rosterType:'Active',status:'Active',shiny:true}];
 for(const pokemonId of ['legacy','other','shiny',''])assert.equal(R.execute(g,'alice',{...command(g,'choose-shiny'),pokemonId},now).ok,false);
 const c={...command(g,'choose-shiny'),pokemonId:'legal'},r=R.execute(g,'alice',c,now);assert.equal(r.ok,true,r.reason);assert.equal(r.game.state.pokemonRecords[0].shiny,true);assert.equal(g.state.pokemonRecords[0].shiny,undefined);
 assert.equal(R.execute(JSON.parse(JSON.stringify(r.game)),'alice',c,now).duplicate,true);
 assert.equal(R.execute(r.game,'alice',{...c,pokemonId:'other'},now).ok,false);
 const tampered=structuredClone(r.game.state);delete tampered.pokemonRecords[0].shiny;assert.ok(R.snapshotConflict(r.game,tampered));
 assert.equal(R.execute(r.game,'alice',command(r.game,'undo-shiny'),now).ok,false);
 const moved=structuredClone(r.game);moved.state.pokemonRecords[0].trainerId='b';assert.equal(R.execute(moved,'host',command(moved,'undo-shiny'),now).ok,false);
 const undo=R.execute(r.game,'host',command(r.game,'undo-shiny'),now);assert.equal(undo.ok,true,undo.reason);assert.equal(undo.game.state.pokemonRecords[0].shiny,undefined);assert.equal(undo.game.victoryRoad.rolls[0].shinyStatus,'pending');assert.equal(undo.game.state.pokemonRecords[3].shiny,true);
 const legacy=JSON.parse(JSON.stringify(r.game.state));legacy.pokemonRecords[0].rosterType='Legacy';legacy.pokemonRecords[0].legacyPool='battle-box';
 const retrieved=require('../legacy-roster').retrieve(legacy,'a','legal');assert.equal(retrieved.pokemonRecords[0].shiny,true);assert.equal(retrieved.pokemonRecords[0].shinySourceId,r.game.victoryRoad.rolls[0].id);
});
test('V2 empty eligible roster forfeits cosmetic only and releases completed reward obligation',()=>{
 let g=fixture(true);g=R.execute(g,'alice',command(g),now).game;
 const r=R.execute(g,'host',command(g,'choose-shiny'),now);assert.equal(r.ok,true,r.reason);assert.equal(r.game.victoryRoad.rolls[0].shinyOutcome,'forfeited-no-eligible-pokemon');assert.equal(require('../victory-road-entitlements').complete(r.game.victoryRoad.rolls[0]),true);assert.equal(r.game.state.players[0].inventory.length,1);
 const changed=structuredClone(r.game.state);changed.players[0].inventory=[];assert.ok(R.snapshotConflict(r.game,changed));assert.equal(R.snapshotConflict(r.game,structuredClone(r.game.state)),'');
});
test('V2 awarded Token trades through authority and trade undo restores reward reversal eligibility',()=>{
 let g=fixture();g=R.execute(g,'alice',command(g),now).game;
 g.state.players.push({id:'b',siteUserId:'bob',name:'B',inventory:[],balance:0});
 const T=require('../transaction-commands'),U=require('../undo-commands'),item=g.state.players[0].inventory[0];
 const offered=T.execute(g,'alice',{command:'offer',playerId:'a',requestId:'offer',expectedVersion:g.version,draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:0,tokens:[{tokenRecordId:item.id}]}},now);assert.equal(offered.ok,true,offered.error);
 const accepted=T.execute(offered.game,'bob',{command:'accept',playerId:'b',requestId:'accept',expectedVersion:offered.game.version,transactionId:offered.outcome.transactionId},now);assert.equal(accepted.ok,true,accepted.error);
 assert.equal(R.execute(accepted.game,'host',command(accepted.game,'undo-reward'),now).ok,false);
 const decision=accepted.game.undoFoundation.decisions.at(-1),undone=U.execute(accepted.game,'host',{command:'undo',decisionId:decision.id,requestId:'trade-undo',expectedVersion:accepted.game.version},now);assert.equal(undone.ok,true,undone.error);
 assert.equal(R.execute(undone.game,'host',command(undone.game,'undo-reward'),now).ok,true);
 const rewardLog=g.state.log[0];assert.equal(U.execute(g,'host',{command:'undo',decisionId:rewardLog.id,requestId:'forged-undo',expectedVersion:g.version},now).ok,false);
});
