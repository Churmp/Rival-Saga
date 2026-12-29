'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../victory-road-rewards'),now='2026-11-30T22:00:00Z';
function fixture(){const g=require('./pandaemonium-test-fixture').fixture('risk',3,'blood-price');g.state.players.forEach(p=>p.balance=10000);g.state.pokemonRecords=['Pikachu','Abra'].map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]}));return g;}
function cmd(g,command,choices){return {command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId:command+JSON.stringify(choices),...(choices!==undefined?{choices}:{})};}
function choose(g,mode){const r=api.execute(g,'a',cmd(g,'choose-risk',[{mode}]),now);assert.equal(r.ok,true,r.reason);return r.game;}
const tax=require('../perk-tax-collector');
function designateOwner(g){
 g.state.players.find(p=>p.id==='b').perks=['Tax Collector'];
 tax.open(g.state);
 tax.current(g.state).marks.push({id:'risk-mark',playerId:'b',targetId:'a',status:'active'});
 return g;
}
function fishermanGame(){
 const game=fixture(),owner=game.state.players[0];
 Object.assign(owner,{trainerClass:'Fisherman',trainerClassInstanceId:'fish',inventory:[{id:'honey',type:'TOKEN',name:'Honey'}]});
 (game.state.classStateByPlayerId||={}).a={instanceId:'fish',className:'Fisherman'};
 game.state.players[1].perks=['Vulture'];
 const donor=game.state.pokemonRecords[0];donor.name='Lapras';
 donor.effectBuffs.push({id:'added',type:'abilityGrant',abilityName:'Levitate',duration:'permanent',status:'active'});
 return game;
}
const sacrifice=[{donorId:'p0',pokemonId:'p1',kind:'ability',trait:'Levitate'}];
test('Risk Gate Blood Price earns Cold Storage for the unrecoverable Water donor, and correction restores the exact Token and donor',()=>{
 const ready=choose(fishermanGame(),'reward'),claim=cmd(ready,'claim',sacrifice);
 const result=api.execute(ready,'a',claim,now);assert.ok(result.ok,result.reason);
 let g=JSON.parse(JSON.stringify(result.game));const cold=require('../class-cold-storage');
 assert.equal(api.execute(g,'a',claim,now).duplicate,true);
 assert.deepEqual(cold.pending(g).map(a=>a.pokemonId),['p0']);
 assert.equal(g.state.pokemonRecords[0].unrecoverable,true);
 assert.ok(!g.state.interactionEvents.some(e=>e.sourceType==='vulture-choice'));
 const choice={command:'cold-storage',playerId:'a',requestId:'choose',expectedVersion:g.version,awardId:cold.view(g,'a').awardId,inventoryId:'honey'};
 assert.equal(cold.execute(g,'host',choice,now).status,403);
 const chosen=cold.execute(g,'a',choice,now);assert.ok(chosen.ok,chosen.error);g=JSON.parse(JSON.stringify(chosen.game));
 assert.equal(cold.execute(g,'a',choice,now).duplicate,true);
 assert.match(api.execute(g,'host',cmd(g,'undo-reward'),now).reason,/Cold Storage/);
 const undone=require('../undo-commands').execute(g,'host',{command:'undo',requestId:'unprotect',expectedVersion:g.version,decisionId:g.undoFoundation.decisions.at(-1).id},now);
 assert.ok(undone.ok,undone.error);
 const corrected=api.execute(undone.game,'host',cmd(undone.game,'undo-reward'),now);assert.ok(corrected.ok,corrected.reason);
 assert.deepEqual(corrected.game.state.pokemonRecords,ready.state.pokemonRecords);
 assert.deepEqual(corrected.game.state.players[0].inventory,ready.state.players[0].inventory);
 assert.equal(corrected.game.coldStorageAwards.length,0);
});
test('Signed-in Risk Gate sacrifice opens one private Cold Storage choice and can be withdrawn before selection',async()=>{
 const servers=require('./token-controller-test-fixture'),server=await servers.startTemporaryServer('risk-storage');
 try{
  const {request,base,host,owner,other,read,write}=await require('./class-d-payout-fixture').seed(server,'risk-storage');
  const saved=read(),game=fishermanGame();
  Object.assign(game,{id:saved.id,members:saved.members});
  game.state.players[0].siteUserId=owner.body.user.id;
  game.state.players[1].siteUserId=other.body.user.id;
  write({...saved,...game});
  const post=(user,body)=>request(base+'/victory-road',body,user.cookie);
  const committed=await post(owner,cmd(read(),'choose-risk',[{mode:'reward'}]));
  assert.equal(committed.status,200,JSON.stringify(committed.body).slice(0,500));
  const claim=cmd(read(),'claim',sacrifice);
  assert.equal((await post(owner,claim)).status,200);
  assert.equal((await post(owner,claim)).body.duplicate,true);
  const privateView=async account=>{
   const response=await request(base+'/state',undefined,account.cookie);
   assert.equal(response.status,200);
   return response.body.privateGameplay.coldStorageOptions;
  };
  const own=await privateView(owner),rival=await privateView(other);
  assert.deepEqual(own.map(o=>[o.pokemonName,o.tokens.map(t=>t.id)]),[['Lapras',['honey']]]);
  assert.deepEqual(rival,[]);
  const undo=await post(host,cmd(read(),'undo-reward'));
  assert.equal(undo.status,200,JSON.stringify(undo.body).slice(0,500));
  assert.deepEqual(read().state.pokemonRecords,game.state.pokemonRecords);
  assert.equal(read().coldStorageAwards.length,0);
 }finally{await servers.stopTemporaryServer(server);}
});
test('Cash Out commits once, pays $6,000, persists and reverses only its exact grant',()=>{
 const original=designateOwner(fixture()),c=cmd(original,'choose-risk',[{mode:'cash'}]);let g=choose(original,'cash');assert.equal(original.victoryRoad.rolls[0].riskMode,undefined);assert.equal(api.execute(g,'a',c,now).duplicate,true);
 assert.equal(api.execute(g,'a',cmd(g,'choose-risk',[{mode:'draft'}]),now).ok,false);const claim=cmd(g,'claim',[]);let r=api.execute(g,'a',claim,now);assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));assert.equal(g.state.players[0].balance,16000);assert.equal(g.state.moneyLedger[0].amount,6000);assert.equal(api.execute(g,'a',claim,now).duplicate,true);
 assert.deepEqual(tax.current(g.state).charges,[]);
 const changed=structuredClone(g);changed.state.players[0].balance++;assert.equal(api.execute(changed,'host',cmd(changed,'undo-reward'),now).ok,false);
 r=api.execute(g,'host',cmd(g,'undo-reward'),now);assert.equal(r.ok,true,r.reason);assert.equal(r.game.state.players[0].balance,10000);assert.equal(r.game.state.moneyLedger.length,0);assert.equal(r.game.victoryRoad.rolls[0].riskMode,'cash');
});
test('Blood Price preserves active added traits permanently and makes only the donor unrecoverable; undo restores both',()=>{
 for(const kind of ['move','ability']){
  let g=designateOwner(fixture());g.state.players[0].balance=200;
  g.state.pokemonRecords[0].effectBuffs.push({id:'added',type:kind==='move'?'moveGrant':'abilityGrant',mode:'specific-moves',moveNames:['Flamethrower'],abilityName:'Levitate',duration:'gym',series:'Kanto',gym:1,status:'active'});g=choose(g,'reward');const before=structuredClone(g),c=cmd(g,'claim',[{donorId:'p0',pokemonId:'p1',kind,trait:kind==='move'?'Flamethrower':'Levitate'}]);let r=api.execute(g,'a',c,now);assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);g=JSON.parse(JSON.stringify(r.game));assert.equal(g.state.pokemonRecords[0].unrecoverable,true);assert.equal(g.state.pokemonRecords[1].effectBuffs.at(-1).duration,'permanent');assert.equal(api.execute(g,'a',c,now).duplicate,true);
  assert.deepEqual(tax.current(g.state).charges.map(r=>r.effectName),['Blood Price']);
  assert.equal(g.state.players[0].balance,-550);
  assert.equal(g.state.players.find(p=>p.id==='b').balance,10750);
  const next=structuredClone(g.state);next.pokemonRecords[0].unrecoverable=false;assert.match(api.snapshotConflict(g,next),/Blood Price/);
  r=api.execute(g,'host',cmd(g,'undo-reward'),now);assert.equal(r.ok,true,r.reason);assert.deepEqual(r.game.state.pokemonRecords,before.state.pokemonRecords);
  assert.deepEqual(tax.current(r.game.state),tax.current(before.state));
  assert.deepEqual(r.game.state.players.map(p=>p.balance),before.state.players.map(p=>p.balance));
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
