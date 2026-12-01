'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),W=require('../victory-road-token-wheel'),L=require('../victory-road-ledger'),C=require('../victory-road-roll-commands'),R=require('../victory-road-rewards');
function fixture(){const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:1,players:[{id:'a',siteUserId:'alice',name:'A',balance:10000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]}],pokemonRecords:[],phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'r',key:'Kanto:G1',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};const values=[.45,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;assert.equal(start.roll.gateId,'token');return g;}
const cmd=(g,command,spinStage='gate',extra={})=>({command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,spinStage,requestId:command,expectedVersion:g.version,...extra});
function run(g,command,stage='gate',extra={}){const r=C.execute(g,'alice',cmd(g,command,stage,extra),'now');assert.equal(r.ok,true,r.reason);return r.game;}
const E=require('../victory-road-entitlements');
test('All six Wildcards complete on one persistent wheel through mixed cascades and reverse in dependency order',()=>{
 let g=run(run(fixture(),'accept-spin'),'prepare-token-wheel'),root=g.victoryRoad.rolls[0],tick=0;
 const samples=[.35,.1,.6,.85,.95,.7],ids=['triple-draw','double-draw','token-draft','ditto-duo','token-contract','token-vault'];
 root.tokenWheel=W.create(1,()=>.1);for(let i=0;i<6;i++)root.tokenWheel.slots[i+6]=W.create(1,()=>samples[i]).slots[i+6];
 const rootId=root.id,children=[];let expected=0;
 function command(api,command,id,extra={}){const request={command,playerId:'a',rollId:id,expectedVersion:g.version,requestId:'combined-'+(++tick),...extra};const r=api.execute(g,command.startsWith('undo')?'host':'alice',request,new Date(1795600000000+tick*1000).toISOString());assert.equal(r.ok,true,r.reason);g=r.game;assert.equal(api.execute(g,command.startsWith('undo')?'host':'alice',request,'later').duplicate,true);}
 for(let i=0;i<6;i++){
  let id=rootId;
  if(i){command(C,'next-token-spin',rootId,{spinStage:'slice'});id=g.victoryRoad.rolls[0].tokenQueue.activeRollId;children.push(id);}
  const roll=g.victoryRoad.rolls.find(r=>r.id===id),before=structuredClone(roll.tokenWheel.slots);
  g.victoryRoad.rolls=g.victoryRoad.rolls.map(r=>r.id===id?W.landing(r,'slot-'+(i+6)):r);g.postRollWindows=(g.postRollWindows||[]).filter(w=>w.source.rollId!==id);g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:id,playerId:'a',sliceId:ids[i]});
  command(C,'accept-spin',id,{spinStage:'slice'});const landed=g.victoryRoad.rolls.find(r=>r.id===id);assert.equal(landed.sliceId,ids[i]);assert.equal(landed.tokenWheel.slots.length,12);assert.deepEqual(landed.tokenWheel.slots.filter(s=>s.id!=='slot-'+(i+6)),before.filter(s=>s.id!=='slot-'+(i+6)));assert.equal(landed.tokenWheel.slots[i+6].kind,'normal');
  let choices;
  if(ids[i]==='token-draft'||ids[i]==='token-vault'){command(R,'draw-token-draft',id);assert.equal(g.victoryRoad.rolls[0].tokenQueue.remaining,expected);command(C,'accept-spin',id,{spinStage:'token-draft'});choices=g.victoryRoad.rolls.find(r=>r.id===id).tokenDraft.slice(0,ids[i]==='token-vault'?4:3).map(tokenId=>({tokenId}));}
  if(ids[i]==='token-contract')choices=[{tokenId:'restrict-token',quantity:3}];
  command(R,'claim',id,choices?{choices}:{});expected=expected-(i?1:0)+(i===0?3:i===1?2:0);assert.equal(g.victoryRoad.rolls[0].tokenQueue.remaining,expected);assert.equal(E.complete(g.victoryRoad.rolls[0]),expected===0);g=JSON.parse(JSON.stringify(g));
 }
 assert.equal(g.state.players[0].inventory.length,13);assert.equal(g.state.players[0].balance,10000);assert.ok(g.victoryRoad.rolls[0].tokenWheel.slots.every(s=>s.kind==='normal'));
 for(const id of children.reverse()){command(R,'undo-reward',id);command(C,'undo-token-spin',rootId,{spinStage:'slice'});}command(R,'undo-reward',rootId);assert.equal(g.state.players[0].inventory.length,1);assert.equal(g.victoryRoad.rolls[0].tokenQueue,undefined);assert.equal(Object.keys(g.victoryRoad.tokenSpinReplay).length,5);
});
test('Wildcard generation retains exact published weights and every boundary maps to its complete reward',()=>{
 const config=require('../victory-road-catalog').gates.find(g=>g.id==='token').roulette;assert.deepEqual(config.wildcards.map(w=>w.weight),[30,20,15,15,10,10]);let start=0;for(const w of config.wildcards){for(const n of [start/100,(start+w.weight-.001)/100])assert.equal(W.create(1,()=>n).slots[6].rewardId,w.id);start+=w.weight;}
});
