'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../victory-road-rewards'),now='2026-11-30T22:00:00Z';
function fixture(){const g=require('./pandaemonium-test-fixture').fixture('risk',3,'blood-price');g.state.players.forEach(p=>p.balance=10000);g.state.pokemonRecords=['Pikachu','Abra'].map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]}));return g;}
function cmd(g,command,choices){return {command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId:command+JSON.stringify(choices),...(choices!==undefined?{choices}:{})};}
function choose(g,mode){const r=api.execute(g,'a',cmd(g,'choose-risk',[{mode}]),now);assert.equal(r.ok,true,r.reason);return r.game;}
test('Cash Out commits once, pays $6,000, persists and reverses only its exact grant',()=>{
 const original=fixture(),c=cmd(original,'choose-risk',[{mode:'cash'}]);let g=choose(original,'cash');assert.equal(original.victoryRoad.rolls[0].riskMode,undefined);assert.equal(api.execute(g,'a',c,now).duplicate,true);
 assert.equal(api.execute(g,'a',cmd(g,'choose-risk',[{mode:'draft'}]),now).ok,false);const claim=cmd(g,'claim',[]);let r=api.execute(g,'a',claim,now);assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));assert.equal(g.state.players[0].balance,16000);assert.equal(g.state.moneyLedger[0].amount,6000);assert.equal(api.execute(g,'a',claim,now).duplicate,true);
 const changed=structuredClone(g);changed.state.players[0].balance++;assert.equal(api.execute(changed,'host',cmd(changed,'undo-reward'),now).ok,false);
 r=api.execute(g,'host',cmd(g,'undo-reward'),now);assert.equal(r.ok,true,r.reason);assert.equal(r.game.state.players[0].balance,10000);assert.equal(r.game.state.moneyLedger.length,0);assert.equal(r.game.victoryRoad.rolls[0].riskMode,'cash');
});
test('Blood Price preserves active added traits permanently and makes only the donor unrecoverable; undo restores both',()=>{
 for(const kind of ['move','ability']){
  let g=fixture();g.state.pokemonRecords[0].effectBuffs.push({id:'added',type:kind==='move'?'moveGrant':'abilityGrant',mode:'specific-moves',moveNames:['Flamethrower'],abilityName:'Levitate',duration:'gym',series:'Kanto',gym:1,status:'active'});g=choose(g,'reward');const before=structuredClone(g),c=cmd(g,'claim',[{donorId:'p0',pokemonId:'p1',kind,trait:kind==='move'?'Flamethrower':'Levitate'}]);let r=api.execute(g,'a',c,now);assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);g=JSON.parse(JSON.stringify(r.game));assert.equal(g.state.pokemonRecords[0].unrecoverable,true);assert.equal(g.state.pokemonRecords[1].effectBuffs.at(-1).duration,'permanent');assert.equal(api.execute(g,'a',c,now).duplicate,true);
  const next=structuredClone(g.state);next.pokemonRecords[0].unrecoverable=false;assert.match(api.snapshotConflict(g,next),/Blood Price/);
  r=api.execute(g,'host',cmd(g,'undo-reward'),now);assert.equal(r.ok,true,r.reason);assert.deepEqual(r.game.state.pokemonRecords,before.state.pokemonRecords);
 }
});
test('Risk rejects wrong seats and invalid traits atomically',()=>{
 let g=fixture();assert.equal(api.execute(g,'b',cmd(g,'choose-risk',[{mode:'cash'}]),now).status,403);for(const malformed of [[null],{0:{mode:'cash'},length:1},[{mode:'cash',extra:true}]])assert.equal(api.execute(g,'a',cmd(g,'choose-risk',malformed),now).ok,false);g=choose(g,'reward');const before=structuredClone(g);
 for(const choice of [{donorId:'p0',pokemonId:'p0',kind:'move',trait:'Thunderbolt'},{donorId:'p0',pokemonId:'p1',kind:'move',trait:'Fake move'}])assert.equal(api.execute(g,'a',cmd(g,'claim',[choice]),now).ok,false);assert.deepEqual(g,before);
});
test('Blood Price can be declined before sacrifice, but revealed draft choices cannot be abandoned',()=>{
 let g=choose(fixture(),'reward');g=choose(g,'draft');assert.equal(g.state.pokemonRecords.every(p=>p.status==='Active'),true);
 const before=structuredClone(g);assert.equal(api.execute(g,'a',cmd(g,'choose-risk',[{mode:'cash'}]),now).ok,false);assert.deepEqual(g,before);
});
test('Cash Out draft has equal odds without floors and replaces all three through normal paid responses',()=>{
 let g=fixture();g.state.players[0].inventory.push({id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});g=choose(g,'draft');const D=require('../victory-road-token-draft'),roll=g.victoryRoad.rolls[0];assert.equal(roll.tokenDraft.length,3);assert.equal(new Set(roll.tokenDraft).size,3);assert.ok(D.pool(roll).every(t=>t.weight===1));assert.deepEqual(D.pool({...roll,placement:5}),D.pool({...roll,placement:2}));
 assert.throws(()=>require('../post-roll-victory-road').read(g,{kind:'victory-road',rollId:roll.id,stage:'slice'}),/committed/);
 const C=require('../victory-road-roll-commands'),c={command:'reroll-spin',playerId:'a',rollId:roll.id,spinStage:'token-draft',tokenId:'rr',requestId:'reroll',expectedVersion:g.version};let r=C.execute(g,'a',c,now);assert.equal(r.ok,true,r.reason);g=require('./referee-response-fixture').passAll(r.game);g=require('../referee-auto-resolution').advance(g,g.state.interactionEvents[0].id).game;assert.equal(g.victoryRoad.rolls[0].tokenDraftRevision,2);assert.equal(C.execute(g,'a',c,now).duplicate,true);
 g=JSON.parse(JSON.stringify(g));r=C.execute(g,'a',{...c,command:'accept-spin',tokenId:undefined,requestId:'accept-draft',expectedVersion:g.version},now);assert.equal(r.ok,true,r.reason);g=r.game;
 const pick=g.victoryRoad.rolls[0].tokenDraft[0];r=api.execute(g,'a',cmd(g,'claim',[{tokenId:pick}]),now);assert.equal(r.ok,true,r.reason);assert.equal(r.game.victoryRoad.grants[0].items.length,1);assert.equal(r.game.state.tokenConsumptions.filter(t=>t.tokenDefinitionId==='reroll-token').length,1);
});
module.exports={fixture,cmd,choose};

test('Cash Out paid draft undo restores exact offers and Token without reopening the Risk choice',()=>{
 let g=fixture();g.state.players[0].inventory.push({id:'rr-undo',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});g=choose(g,'draft');const before=structuredClone(g),C=require('../victory-road-roll-commands');
 let r=C.execute(g,'a',{command:'reroll-spin',playerId:'a',rollId:g.victoryRoad.rolls[0].id,spinStage:'token-draft',tokenId:'rr-undo',requestId:'rr-undo-use',expectedVersion:g.version},now);assert.equal(r.ok,true,r.reason);g=require('./referee-response-fixture').passAll(r.game);g=require('../referee-auto-resolution').advance(g,g.state.interactionEvents[0].id).game;
 const c={command:'undo-referee-use',decisionId:g.undoFoundation.decisions.at(-1).id,requestId:'undo-draft-reroll',expectedVersion:g.version};r=require('../undo-commands').execute(g,'host',c,now);assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.victoryRoad.rolls[0].tokenDraft,before.victoryRoad.rolls[0].tokenDraft);assert.equal(r.game.victoryRoad.rolls[0].riskMode,'draft');assert.equal(r.game.state.players[0].inventory.filter(t=>t.id==='rr-undo').length,1);assert.equal(require('../undo-commands').execute(r.game,'host',c,now).duplicate,true);
});
