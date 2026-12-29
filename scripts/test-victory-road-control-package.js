'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../victory-road-ledger'),R=require('../victory-road-rewards'),C=require('../victory-road-roll-commands');
function fixture(){
 const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',siteUserId:'alice',name:'A',inventory:[],balance:5000,badgePoints:3}],pokemonRecords:[],lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2}]}]}};
 const pool=require('../victory-road-runtime').gatePool(2);let weight=0;for(const row of pool){if(row.id==='control')break;weight+=row.weight;}
 const draws=[(weight+.01)/100,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;assert.equal(start.roll.gateId,'control');
 const selected=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>0});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,'control-package');
 return g;
}
const command=(g,command='claim',requestId=command)=>({command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId});
function accept(g){const r=C.execute(g,'alice',{...command(g,'accept-spin'),spinStage:'slice'},'now');assert.equal(r.ok,true,r.reason);return r.game;}
test('Control Package banks ordinary Tokens once, preserves resources and reclaims exact identities after undo',()=>{
 let g=fixture();assert.equal(R.execute(g,'alice',command(g),'now').ok,false);g=accept(g);const before=structuredClone(g),c=command(g);
 for(const [user,cmd] of [['stranger',c],['alice',{...c,expectedVersion:0}],['alice',{...c,choices:[]}]])assert.equal(R.execute(g,user,cmd,'now').ok,false);
 const r=R.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);const saved=JSON.parse(JSON.stringify(r.game)),p=saved.state.players[0];
 assert.deepEqual(p.inventory.map(i=>i.catalogId),['extra-ban-token','unban-token']);assert.deepEqual(p.inventory.map(i=>i.tokenDefinitionId),['extra-ban-token','unban-token']);assert.equal(new Set(p.inventory.map(i=>i.id)).size,2);assert.equal(p.balance,5000);assert.equal(p.badgePoints,3);assert.deepEqual(saved.state.lingeringStatuses,[]);assert.equal((saved.state.tokenConsumptions||[]).length,0);
 assert.equal(R.execute(saved,'alice',c,'later').duplicate,true);assert.equal(R.execute(saved,'alice',command(saved,'claim','second'),'later').ok,false);
 const spent=structuredClone(saved);spent.state.players[0].inventory.pop();assert.equal(R.execute(spent,'host',command(spent,'undo-reward'),'later').ok,false);assert.ok(R.snapshotConflict(saved,spent.state));
 const undo=R.execute(saved,'host',command(saved,'undo-reward'),'later');assert.equal(undo.ok,true,undo.reason);assert.equal(undo.game.state.players[0].inventory.length,0);
 const reclaim=R.execute(undo.game,'alice',command(undo.game,'claim','reclaim'),'later');assert.equal(reclaim.ok,true,reclaim.reason);assert.deepEqual(reclaim.game.state.players[0].inventory.map(i=>i.id),p.inventory.map(i=>i.id));
});
test('Control Package host confirmation and complete Control eligibility preserve the full pool',()=>{
 const g=accept(fixture()),E=require('../victory-road-eligibility');assert.equal(R.execute(g,'host',command(g),'now').ok,true);assert.equal(E.forRoll(g,g.victoryRoad.rolls[0])('control-package'),true);assert.deepEqual(E.pool(g,g.victoryRoad.rolls[0]).map(r=>r.id),require('../victory-road-runtime').slicePool('control',2).map(r=>r.id));assert.equal(require('../victory-road-runtime').slicePool('control',1).length,0);
});
