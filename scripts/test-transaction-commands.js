"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const commands = require("../transaction-commands.js"), effects = require("../token-control-effects.js");
function fixture() {
  return { version: 1, members: [{ userId: "host", role: "owner" }, { userId: "alice", role: "player" }, { userId: "bob", role: "player" }], state: {
    series: "Kanto", gym: 1, currentPhase: "action", phaseState: {}, players: [
      { id: "a", siteUserId: "alice", name: "A", balance: 1000, inventory: [{ id: "item", type: "ITEM", name: "Leftovers" }, { id: "tm", type: "TM", name: "Recover" }, { id: "token", type: "TOKEN", name: "Restrict", tokenRuntimeState: { kind: "cooldown", remainingGyms: 1 } }] },
      { id: "b", siteUserId: "bob", name: "B", balance: 50, inventory: [] }],
    pokemonRecords: [{ id: "poke", name: "Abra", trainerId: "a", status: "Active", customMoves: ["Recover"] }], transactions: [], interactionEvents: [], log: [] } };
}
const draft = { fromPlayerId: "a", toPlayerId: "b", moneyAmount: 200, pokemon: [{ pokemonRecordId: "poke" }], items: [{ itemId: "item" }], tms: [{ moveId: "tm" }], tokens: [{ tokenRecordId: "token" }] };
test('Trade School offers each eligible recipient a decision and restores the allowance on ordered undo',()=>{
 const g=fixture();for(const p of g.state.players)p.perks=['Trade School'];
 g.state.pokemonRecords.push({id:'returned',name:'Abra',trainerId:'b',status:'Active'},{id:'later',name:'Abra',trainerId:'a',status:'Active'});
 let game=g,seq=0;
 const send=(user,playerId,command,fields)=>{
   const input={playerId,command,...fields,requestId:'trade-school-'+(++seq),expectedVersion:game.version};
   const result=commands.execute(game,user,input,'now');assert.ok(result.ok,result.error);
   game=JSON.parse(JSON.stringify(result.game));assert.ok(commands.execute(game,user,input,'retry').duplicate);
   return result.outcome.transactionId;
 };
 const trade=send('alice','a','offer',{draft:{...draft,requested:{pokemon:[{pokemonRecordId:'returned'}]}}});
 assert.ok(game.state.pokemonRecords.every(p=>!p.effectBuffs?.length));
 send('bob','b','accept',{transactionId:trade});
 const acceptance=game.undoFoundation.decisions.at(-1);
 assert.ok(game.state.pokemonRecords.every(p=>!p.effectBuffs?.length));
 send('alice','a','trade-school',{transactionId:trade,pokemonId:'returned',choice:'grant'});
 const firstChoice=game.undoFoundation.decisions.at(-1);
 send('bob','b','trade-school',{transactionId:trade,pokemonId:'poke',choice:'grant'});
 const award=game.undoFoundation.decisions.at(-1);
 for(const [id,owner] of [['poke','b'],['returned','a']]){
   const target=game.state.pokemonRecords.find(p=>p.id===id);
   assert.deepEqual(target.effectBuffs.map(b=>[b.type,b.amount,b.duration,b.sourcePlayerId]),[['levelBonus',2,'permanent',owner]]);
   assert.equal(game.state.transactions[0].tradeSchool[owner].recipientId,id);
 }
 const forged=structuredClone(game.state);forged.pokemonRecords[0].effectBuffs=[];assert.ok(commands.snapshotConflict(game,forged));
 const second=send('alice','a','offer',{draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'later'}]}});
 send('bob','b','accept',{transactionId:second});assert.ok(!game.state.pokemonRecords.find(p=>p.id==='later').effectBuffs?.length);
 assert.match(commands.reason(game,award),/later qualifying trade/);
 const reverse=d=>{assert.equal(commands.reason(game,d),'');commands.reverse(game,d);};
 reverse(game.undoFoundation.decisions.at(-1));reverse(award);reverse(firstChoice);reverse(acceptance);
 assert.ok(game.state.pokemonRecords.every(p=>!p.effectBuffs?.length));
 send('bob','b','accept',{transactionId:trade});
 send('alice','a','trade-school',{transactionId:trade,pokemonId:'returned',choice:'pass'});
 send('bob','b','trade-school',{transactionId:trade,pokemonId:'poke',choice:'grant'});
 assert.equal(game.state.pokemonRecords[0].effectBuffs.length,1);
});
test('passing closes only the exact Trade School opportunity, including on a multi-Pokémon trade',()=>{
 const g=fixture();g.state.players[1].perks=['Trade School'];
 g.state.pokemonRecords.push({id:'second',name:'Abra',trainerId:'a',status:'Active'},{id:'third',name:'Eevee',trainerId:'a',status:'Active'});
 let game=g;
 const send=(playerId,command,fields,id)=>{
   const result=commands.execute(game,playerId==='a'?'alice':'bob',{requestId:id,expectedVersion:game.version,command,playerId,...fields},'now');
   if(result.ok)game=JSON.parse(JSON.stringify(result.game));return result;
 };
 const propose=(ids,id)=>send('a','offer',{draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:ids.map(pokemonRecordId=>({pokemonRecordId}))}},id).outcome.transactionId;
 const transactionId=propose(['poke','second'],'offer1');assert.ok(send('b','accept',{transactionId},'accept1').ok);
 assert.equal(send('a','trade-school',{transactionId,pokemonId:'poke',choice:'grant'},'wrong').status,409);
 assert.ok(send('b','trade-school',{transactionId,pokemonId:'poke',choice:'pass'},'pass1').ok);
 assert.equal(send('b','trade-school',{transactionId,pokemonId:'poke',choice:'grant'},'late').status,409);
 assert.deepEqual(require('../perk-runtime').tradeSchoolPending(game.state.transactions[0],'b'),['second']);
 assert.ok(send('b','trade-school',{transactionId,pokemonId:'second',choice:'pass'},'pass2').ok);
 const passed=game.undoFoundation.decisions.at(-1);
 const later=propose(['third'],'offer2');assert.ok(send('b','accept',{transactionId:later},'accept2').ok);
 assert.ok(send('b','trade-school',{transactionId:later,pokemonId:'third',choice:'grant'},'grant').ok);
 assert.deepEqual(game.state.pokemonRecords.filter(p=>p.effectBuffs?.length).map(p=>p.id),['third']);
 assert.match(commands.reason(game,passed),/later Trade School opportunity/);
});
test('Trade School checks effective ownership at acceptance and ignores declined trades',()=>{
 const g=fixture();g.state.players[1].perks=['Trade School'];
 const proposal=offer(g),request={playerId:'b',transactionId:proposal.outcome.transactionId,requestId:'reply',expectedVersion:proposal.game.version};
 for(const command of ['decline','accept']){
   const game=structuredClone(proposal.game);
   if(command==='accept')effects.resolveColdWave(game.state,{targetPlayerId:'b',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:1});
   const result=commands.execute(game,'bob',{...request,command},'now');assert.ok(result.ok,result.error);
   assert.ok(!result.game.state.transactions[0].tradeSchool);assert.ok(!result.game.state.pokemonRecords[0].effectBuffs?.length);
 }
});
test('M7.12 a permanent trade lets the recipient release the exact acquired Pokémon',()=>{
 const game=fixture(),now='2026-12-02T15:00:00.000Z';
 game.state.modifierInstances=[{id:'catch-release',gymKey:'Kanto:G1',modifierId:'catch-release',status:'active'}];
 const proposed=offer(game);
 const accepted=commands.execute(proposed.game,'bob',{command:'accept',playerId:'b',transactionId:proposed.outcome.transactionId,
  requestId:'accept',expectedVersion:proposed.game.version},now);
 assert.ok(accepted.ok,accepted.error);
 const state=accepted.game.state;
 const settled=require('../roster-commands').execute(accepted.game,'bob',{command:'catch-release',playerId:'b',pokemonId:'poke',
  requestId:'release',expectedVersion:accepted.game.version},'2026-12-02T15:01:00.000Z');
 assert.ok(settled.ok,settled.error);
 const payment=settled.game.state.moneyLedger.find(row=>row.sourceType==='modifier-catch-release');
 assert.equal(payment.acquisitionId,proposed.outcome.transactionId+':poke');
 assert.equal(settled.game.state.players[1].balance,state.players[1].balance+1000);
});
test('M7.10 trade pays Discovery Bonus to the new owner and excludes the original owner on a trade back',()=>{
 let game=fixture(),seq=0;
 const openingOwnership=require('../modifier-acquisition-rewards').openingOwnership(game.state);
 game.state.modifierInstances=[{id:'discovery',modifierId:'discovery-bonus',gymKey:'Kanto:G1',status:'active',parameters:{openingOwnership}}];
 const user=id=>id==='a'?'alice':'bob';
 const run=(playerId,input)=>{
  const result=commands.execute(game,user(playerId),{...input,playerId,requestId:'discovery-trade-'+(++seq),expectedVersion:game.version},'now');
  assert.equal(result.ok,true,result.error);game=JSON.parse(JSON.stringify(result.game));return result.outcome;
 };
 const trade=(from,to)=>{
  const {transactionId}=run(from,{command:'offer',draft:{fromPlayerId:from,toPlayerId:to,pokemon:draft.pokemon}});
  run(to,{command:'accept',transactionId});return transactionId;
 };
 const first=trade('a','b');
 const undo=require('../undo-commands'),reverse=()=>{
  const d=game.undoFoundation.decisions.at(-1);
  const result=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo-discovery',expectedVersion:game.version},'later');
  assert.equal(result.ok,true,result.error);game=result.game;
 };
 assert.equal(game.state.players[1].balance,1050);
 reverse();assert.equal(game.state.players[1].balance,50);
 run('b',{command:'accept',transactionId:first});
 trade('b','a');
 assert.deepEqual(game.state.players.map(p=>p.balance),[1000,1050]);
 assert.deepEqual(game.state.moneyLedger.filter(row=>row.sourceType==='discovery-bonus').map(row=>row.playerId),['b']);
});
test('M7.3 Trading Season pays qualifying Trainers once and restores eligibility on trade undo',()=>{
 let game=fixture(),sequence=0;
 game.state.gym=2;
 game.state.modifierInstances=[{id:'season',modifierId:'trading-season',gymKey:'Kanto:G2',status:'active'}];
 function run(user,body){const result=commands.execute(game,user,{...body,requestId:'season'+(++sequence),expectedVersion:game.version},'now');assert.equal(result.ok,true,result.error);game=JSON.parse(JSON.stringify(result.game));return result.outcome;}
 function trade(from,to,pokemon){
  const user=id=>id==='a'?'alice':'bob';
  const offer=run(user(from),{command:'offer',playerId:from,draft:{fromPlayerId:from,toPlayerId:to,moneyAmount:pokemon.length?0:1,pokemon}});
  run(user(to),{command:'accept',playerId:to,transactionId:offer.transactionId});
 }
 const awards=()=>game.state.moneyLedger.filter(row=>row.sourceType==='modifier-trading-season');
 trade('a','b',[]);assert.equal(awards().length,0);
 trade('a','b',[{pokemonRecordId:'poke'}]);assert.deepEqual(awards().map(row=>row.amount),[1000,1000]);
 const d=game.undoFoundation.decisions.at(-1);
 const reversed=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:d.id,requestId:'season-undo',expectedVersion:game.version},'now');
 assert.equal(reversed.ok,true,reversed.error);game=reversed.game;assert.equal(awards().length,0);
 run('bob',{command:'accept',playerId:'b',transactionId:d.tradeId});assert.equal(awards().length,2);
 trade('b','a',[{pokemonRecordId:'poke'}]);assert.equal(awards().length,2);
});
function offer(game = fixture(), changes = {}) {
  const result = commands.execute(game, "alice", { command: "offer", playerId: "a", requestId: "offer", expectedVersion: game.version, draft: { ...draft, ...changes } }, "now");
  assert.equal(result.ok, true, result.error); return result;
}
test('A confirmed target is held on both sides, even when the offer predates the response window',()=>{
  for(const fields of [
    {tokenId:'steal-token',targetPokemonId:'poke'},
    {tokenId:'surging-strikes',targetPokemonIds:['other','poke']},
    {tokenId:'incinerate',resourceSelections:[{playerId:'a',resourceId:'tm'}]},
    {tokenId:'taunt',inventoryRecordId:'token'},
    {classAbility:'stick-up',inventoryRecordId:'item'}
  ]){
    const proposed=offer(),game=JSON.parse(JSON.stringify(proposed.game));
    const effect={id:'root',status:'open',payload:{...fields,serverRefereeOwned:true,transactionsAllowed:true}};
    game.state.interactionEvents.push(effect);
    const before=structuredClone(game);
    const transactionId=proposed.outcome.transactionId;
    const send=(command,extra={})=>commands.execute(game,'bob',{command,playerId:'b',
      requestId:command,expectedVersion:game.version,...extra},'later');
    for(const result of [send('accept',{transactionId}),send('offer',{draft:{
      fromPlayerId:'b',toPlayerId:'a',linkedEventId:'root',requested:draft
    }})]){
      assert.equal(result.status,409);
      assert.match(result.error,/pending effect/);
    }
    assert.deepEqual(game,before);
    assert.equal(send('decline',{transactionId}).ok,true);
    effect.status='resolved';
    const accepted=send('accept',{transactionId});
    assert.ok(accepted.ok,accepted.error);
    const done=accepted.game;
    assert.ok(commands.execute(done,'bob',{command:'accept',transactionId,playerId:'b',
      requestId:'accept',expectedVersion:game.version}).duplicate);
    const undone=require('../undo-commands').execute(done,'host',{command:'undo',
      decisionId:done.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:done.version});
    assert.ok(undone.ok,undone.error);
    assert.deepEqual(undone.game.state.players,before.state.players);
    assert.equal(undone.game.state.pokemonRecords[0].trainerId,'a');
  }
});

test('A redirect moves the trade hold to the new exact Pokémon without reserving other copies or draft targets',()=>{
  const game=fixture(),s=game.state;
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'other'});
  const root={status:'open',payload:{tokenId:'steal-token',serverRefereeOwned:true,
    targetPokemonId:'other',selectedRosterInstanceIds:['poke']}};
  s.interactionEvents.push(root);
  assert.equal(offer(game).ok,true);
  root.payload.targetPokemonId='poke';
  const propose=()=>commands.execute(game,'alice',{command:'offer',playerId:'a',draft,requestId:'retry',expectedVersion:game.version});
  assert.equal(propose().status,409);
  root.type='provisional-effect-declaration';
  root.payload.declarationStage=require('../provisional-declaration-runtime').DECLARATION_STAGES.PROVISIONAL;
  assert.ok(propose().ok);
});

test('M7.6 Type Bounty pays the receiving Trainer on accepted Pokémon trades and reverses with the trade',()=>{
 const g=fixture();g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G1',status:'active',parameters:{types:['Psychic','Dark','Ghost']}}];
 const proposed=offer(g), accepted=commands.execute(proposed.game,'bob',{command:'accept',playerId:'b',transactionId:proposed.outcome.transactionId,requestId:'accept',expectedVersion:proposed.game.version},'now');
 assert.equal(accepted.ok,true,accepted.error);const game=accepted.game;
 assert.deepEqual(game.state.players.map(p=>p.balance),[800,1250]);
 assert.equal(game.state.moneyLedger.find(row=>row.sourceType==='type-bounty').playerId,'b');
 const d=game.undoFoundation.decisions.at(-1),reversed=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:d.id,requestId:'reverse',expectedVersion:game.version},'later');
 assert.equal(reversed.ok,true,reversed.error);assert.deepEqual(reversed.game.state.players.map(p=>p.balance),[1000,50]);
 assert.ok(!reversed.game.state.moneyLedger.some(row=>row.sourceType==='type-bounty'));
});

test("trade offers reserve nothing; acceptance transfers exact resources once, preserves development/runtime and supports host undo", () => {
  const initial = fixture(), proposed = offer(initial), before = structuredClone(proposed.game.state.players);
  assert.deepEqual(before, initial.state.players);
  const c = { command: "accept", playerId: "b", transactionId: proposed.outcome.transactionId, requestId: "accept", expectedVersion: proposed.game.version };
  let result = commands.execute(proposed.game, "bob", c, "later"); assert.equal(result.ok, true, result.error);
  const game = JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(game.state.players.map(p => p.balance), [800, 250]);
  assert.equal(game.state.players[1].inventory.length, 3); assert.equal(game.state.players[1].inventory[2].tokenRuntimeState.kind, "cooldown");
  assert.equal(game.state.pokemonRecords[0].trainerId, "b"); assert.deepEqual(game.state.pokemonRecords[0].customMoves, ["Recover"]);
  assert.equal(game.state.moneyLedger.length, 2); assert.equal(commands.execute(game, "bob", c).duplicate, true);
  assert.equal(commands.execute(game, "alice", c).status, 403);
  const d = game.undoFoundation.decisions.at(-1), u = { command: "undo", decisionId: d.id, requestId: "undo", expectedVersion: game.version };
  result = require("../undo-commands.js").execute(game, "host", u, "undo"); assert.equal(result.ok, true, result.error);
  assert.deepEqual(result.game.state.players, before); assert.equal(result.game.state.pokemonRecords[0].trainerId, "a");
  assert.equal(result.game.state.transactions[0].status, "pendingAcceptance"); assert.equal(result.game.state.moneyLedger.length, 0);
});
for (const playerId of ["a", "b"]) test(`Embargo on ${playerId} blocks offer and pending acceptance, permits decline and expires`, () => {
  const initial = fixture(), offered = offer(initial);
  effects.resolveEmbargo(initial.state, { targetPlayerId: playerId, sourceEffectId: "lock" });
  assert.match(commands.execute(initial, "alice", { command: "offer", playerId: "a", requestId: "o", expectedVersion: 1, draft }).error, /Embargo/);
  const game = offered.game; effects.resolveEmbargo(game.state, { targetPlayerId: playerId, sourceEffectId: "lock" });
  const c = { command: "accept", playerId: "b", transactionId: offered.outcome.transactionId, requestId: "accept", expectedVersion: game.version }, before = structuredClone(game);
  assert.match(commands.execute(game, "bob", c).error, /Embargo/); assert.deepEqual(game, before);
  assert.equal(commands.execute(game, "bob", { ...c, command: "decline" }).ok, true);
  game.state.phaseState = { "Kanto:G1": { flowState: "endGym" } };
  assert.equal(commands.execute(game, "bob", c).ok, true);
});
test("wrong seat, duplicate exact IDs, affordability, stale versions and locked commitments fail without mutation", () => {
  const game = fixture(), c = { command: "offer", playerId: "a", requestId: "offer", expectedVersion: 1, draft };
  assert.equal(commands.execute(game, "bob", c).status, 403);
  for (const changes of [{ moneyAmount: -1 }, { moneyAmount: 1001 }, { items: [{ itemId: "item" }, { itemId: "item" }] }, { pokemon: [{ pokemonRecordId: "fake" }] }]) {
    const before = structuredClone(game); assert.equal(commands.execute(game, "alice", { ...c, draft: { ...draft, ...changes } }).ok, false); assert.deepEqual(game, before);
  }
  assert.equal(commands.execute(game, "alice", { ...c, expectedVersion: 0 }).status, 409);
  game.state.pokemonRecords[0].teamLocked = true; assert.equal(commands.execute(game, "alice", c).ok, false);
});
test("Embargo protects resources without any transaction record, but accepts unchanged snapshots", () => {
  const game = fixture(); effects.resolveEmbargo(game.state, { targetPlayerId: "a", sourceEffectId: "lock" });
  assert.equal(commands.snapshotConflict(game, structuredClone(game.state)), "");
  for (const mutate of [s => s.players[0].balance--, s => s.players[0].inventory.pop(), s => s.pokemonRecords[0].trainerId = "b",
    s => s.transactions.push({ ...draft, id: "fake", status: "completed" })]) {
    const incoming = structuredClone(game.state); mutate(incoming); assert.ok(commands.snapshotConflict(game, incoming));
  }
});
test("offer terms are fixed, acceptance revalidates ownership and old offers can be declined", () => {
  const result = offer(), game = result.game, c = { command: "accept", playerId: "b", transactionId: result.outcome.transactionId, requestId: "accept", expectedVersion: game.version };
  const incoming = structuredClone(game.state); incoming.transactions[0].moneyAmount = 0; assert.ok(commands.snapshotConflict(game, incoming));
  game.state.players[0].inventory = []; assert.equal(commands.execute(game, "bob", c).ok, false);
  game.state.gym = 2; assert.equal(commands.execute(game, "bob", c).ok, false);
  assert.equal(commands.execute(game, "bob", { ...c, command: "decline" }).ok, true);
});

test('Embargo does not prevent a forced Swap Meet transfer',()=>{
 const game=fixture();game.state.players[0].balance=10000;
 game.state.pokemonRecords[0].rosterType='Active';game.state.pokemonRecords.push({id:'other',name:'Pikachu',trainerId:'b',rosterType:'Active',status:'Active'});
 effects.resolveEmbargo(game.state,{targetPlayerId:'b',sourceEffectId:'embargo'});
 require('../temporary-action-transfers.js').applySwap(game,game.state.players[0],{pokemonId:'poke',targetPokemonId:'other'},'now');
 assert.equal(game.state.pokemonRecords[0].trainerId,'b');assert.equal(game.state.pokemonRecords[1].trainerId,'a');
});
test('trade payment history and changed ledger block snapshot tampering and undo',()=>{
 const offered=offer(),result=commands.execute(offered.game,'bob',{command:'accept',playerId:'b',requestId:'accept',expectedVersion:offered.game.version,transactionId:offered.outcome.transactionId},'now');
 const game=result.game,decision=game.undoFoundation.decisions.at(-1),incoming=structuredClone(game.state);incoming.moneyLedger=[];
 assert.ok(commands.snapshotConflict(game,incoming));game.state.moneyLedger=[];assert.ok(commands.reason(game,decision));
});

test('legacy offer identities fail closed, declines recover, and harmless history sorting remains saveable',()=>{
 const initial=fixture();initial.state.transactions=[{id:'old',fromPlayerId:'a',toPlayerId:'b',status:'pendingAcceptance',series:'Kanto',gym:1,eventOrder:99,moneyAmount:0,pokemon:[{displayName:'Abra'}]}];
 const proposed=offer(initial),game=proposed.game;
 assert.ok(game.state.transactions[0].eventOrder>99);
 const incoming=structuredClone(game.state);incoming.transactions.reverse();assert.equal(commands.snapshotConflict(game,incoming),'');
 const c={command:'accept',playerId:'b',transactionId:'old',requestId:'legacy',expectedVersion:game.version};
 assert.match(commands.execute(game,'bob',c).error,/exact resource identities/);
 assert.equal(commands.execute(game,'bob',{...c,command:'decline'}).ok,true);
});

test('two-sided acceptance is atomic, reloadable and reverses both rosters and inventories',()=>{
 const g=fixture();g.state.players[1].inventory.push({id:'return-item',name:'Potion',type:'ITEM'});g.state.pokemonRecords.push({id:'return-poke',trainerId:'b',name:'Eevee',status:'Active'});
 const proposed=offer(g,{requested:{moneyAmount:25,items:[{itemId:'return-item'}],pokemon:[{pokemonRecordId:'return-poke'}]}}).game;
 const c={command:'accept',playerId:'b',transactionId:proposed.state.transactions[0].id,requestId:'two-sided',expectedVersion:proposed.version};
 for(const mutate of [x=>x.state.players[1].balance=0,x=>x.state.players[1].inventory=[],x=>x.state.pokemonRecords.find(p=>p.id==='return-poke').teamLocked=true]){const invalid=structuredClone(proposed);mutate(invalid);const before=structuredClone(invalid);assert.equal(commands.execute(invalid,'bob',c).ok,false);assert.deepEqual(invalid,before);}
 const tampered=structuredClone(proposed.state);tampered.transactions[0].requested.moneyAmount=1;assert.match(commands.snapshotConflict(proposed,tampered),/transaction commands/);
 const result=commands.execute(JSON.parse(JSON.stringify(proposed)),'bob',c);assert.equal(result.ok,true,result.error);
 assert.deepEqual(result.game.state.players.map(p=>p.balance),[825,225]);assert.equal(result.game.state.pokemonRecords.find(p=>p.id==='return-poke').trainerId,'a');assert.ok(result.game.state.players[0].inventory.some(i=>i.id==='return-item'));
 assert.equal(commands.execute(result.game,'bob',c).duplicate,true);
 const decision=result.game.undoFoundation.decisions.at(-1),reversed=require('../undo-commands').execute(result.game,'host',{command:'undo',decisionId:decision.id,requestId:'reverse-both',expectedVersion:result.game.version});assert.equal(reversed.ok,true,reversed.error);assert.deepEqual(reversed.game.state.players,g.state.players);assert.deepEqual(reversed.game.state.pokemonRecords,g.state.pokemonRecords);
});

test('counteroffer retains prior terms, replaces only the pending offer, retries and undoes safely',()=>{
 const original=offer().game,parent=original.state.transactions[0];
 const c={command:'offer',playerId:'b',requestId:'counter',expectedVersion:original.version,draft:{fromPlayerId:'b',toPlayerId:'a',counterOf:parent.id,moneyAmount:10,requested:{items:[{itemId:'item'}]}}};
 assert.equal(commands.execute(original,'alice',c).status,403);
 const result=commands.execute(original,'bob',c);assert.equal(result.ok,true,result.error);const child=result.game.state.transactions[0];assert.equal(child.counterOf,parent.id);assert.equal(result.game.state.transactions.find(t=>t.id===parent.id).status,'countered');assert.deepEqual(result.game.state.players,original.state.players);
 assert.equal(commands.execute(result.game,'bob',c).duplicate,true);
 assert.equal(commands.execute(result.game,'bob',{command:'accept',playerId:'b',requestId:'old-accept',expectedVersion:result.game.version,transactionId:parent.id}).ok,false);
 const decision=result.game.undoFoundation.decisions.at(-1),reversed=require('../undo-commands').execute(result.game,'host',{command:'undo',decisionId:decision.id,requestId:'undo-counter',expectedVersion:result.game.version});assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state.transactions.length,1);assert.equal(reversed.game.state.transactions[0].status,'pendingAcceptance');
 const saved=JSON.parse(JSON.stringify(result.game));const accepted=commands.execute(saved,'alice',{command:'accept',playerId:'a',requestId:'accept-counter',expectedVersion:saved.version,transactionId:child.id});assert.equal(accepted.ok,true,accepted.error);assert.ok(accepted.game.state.players[1].inventory.some(i=>i.id==='item'));assert.deepEqual(accepted.game.state.players.map(p=>p.balance),[1010,40]);
});

test('Advance Payment halves only incoming trade cash and undo restores both original balances',()=>{
 const g=fixture();require('./advance-payment-fixture')(g.state,'b');let r=offer(g,{moneyAmount:115});const c={command:'accept',playerId:'b',transactionId:r.outcome.transactionId,requestId:'advance-accept',expectedVersion:r.game.version};r=commands.execute(r.game,'bob',c,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.players.map(p=>p.balance),[885,105]);assert.equal(r.game.state.moneyLedger.find(m=>m.playerId==='b').grossAmount,115);assert.equal(commands.execute(r.game,'bob',c).duplicate,true);
 const u=require('../undo-commands').execute(r.game,'host',{command:'undo',decisionId:r.game.undoFoundation.decisions.at(-1).id,requestId:'advance-undo',expectedVersion:r.game.version},'undo');assert.equal(u.ok,true,u.error);assert.deepEqual(u.game.state.players.map(p=>p.balance),[1000,50]);
});

test('Empty promises cannot trigger Middleman, including pending offers saved before validation',()=>{
  const g=fixture(), parties={fromPlayerId:'a',toPlayerId:'b'};
  g.state.players.push({id:'c',balance:-1200,perks:['Middleman'],inventory:[]});
  const offer=draft=>commands.execute(g,'alice',{playerId:'a',command:'offer',requestId:'offer',
    expectedVersion:g.version,draft:{...parties,...draft}},'now');
  for(const invalid of [{notes:' \n '},{promiseText:{}},{services:[' ',{},null,{description:''}]}]){
    assert.match(offer(invalid).error,/Add resources or a promise/);
  }
  const valid=offer({services:[{description:'  Share route info  '},' ',{}]});
  assert.ok(valid.ok,valid.error);
  const saved=JSON.parse(JSON.stringify(valid.game));
  const respond=(game,command)=>commands.execute(game,'bob',{playerId:'b',command,requestId:'reply',
    expectedVersion:game.version,transactionId:valid.outcome.transactionId},'later');
  assert.deepEqual(saved.state.transactions[0].services,[{description:'Share route info'}]);
  saved.state.transactions[0].services=[{description:'[object Object]'}];
  assert.match(respond(saved,'accept').error,/Add resources or a promise/);
  assert.equal(saved.state.players[2].balance,-1200);
  assert.ok(respond(saved,'decline').ok);
  assert.ok(respond(valid.game,'accept').ok);
  assert.ok(offer({promiseText:'Share route info'}).ok);
});
test('Middleman pays on the first eligible acceptance and retains the once-per-Gym dependency through reload and undo',()=>{
 let g=fixture(),n=0;
 g.state.players.push({id:'c',balance:200,perks:['Middleman'],inventory:[]});
 g.state.players[0].perks=['Middleman'];
 function run(user,playerId,input){
  const c={requestId:'middleman-'+(++n),expectedVersion:g.version,playerId,...input};
  const result=commands.execute(g,user,c,'now');assert.ok(result.ok,result.error);
  g=JSON.parse(JSON.stringify(result.game));assert.equal(commands.execute(g,user,c,'now').duplicate,true);
  return result.outcome;
 }
 function propose(){return run('alice','a',{command:'offer',draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:5}}).transactionId;}
 const first=propose();assert.equal(g.state.players[2].balance,200);
 run('bob','b',{command:'accept',transactionId:first});
 const award=g.state.moneyLedger.find(r=>r.sourceType==='perk-middleman');
 assert.deepEqual([award.playerId,award.amount,award.transactionId],['c',1000,first]);
 const firstDecision=g.undoFoundation.decisions.at(-1);
 const other=propose();run('bob','b',{command:'accept',transactionId:other});
 assert.equal(g.state.players[2].balance,1200);assert.match(commands.reason(g,firstDecision),/later qualifying trade/);
 const d=g.undoFoundation.decisions.at(-1);assert.equal(commands.reason(g,d),'');commands.reverse(g,d);
 assert.equal(commands.reason(g,firstDecision),'');commands.reverse(g,firstDecision);
 assert.equal(g.state.players[2].balance,200);assert.ok(!g.state.moneyLedger.some(r=>r.id===award.id));
 run('bob','b',{command:'accept',transactionId:first});assert.equal(g.state.players[2].balance,1200);
});

test('Middleman skips suppressed owners and starts a fresh allowance in each Gym',()=>{
 const g=fixture(),owner={id:'observer',perks:['Middleman'],balance:100,inventory:[]};g.state.players.push(owner);
 effects.resolveColdWave(g.state,{targetPlayerId:owner.id,choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:1});
 for(const gym of [1,2,3]){
   g.state.gym=gym;
   const proposal=commands.execute(g,'alice',{playerId:'a',command:'offer',requestId:'offer-'+gym,expectedVersion:g.version,
     draft:{fromPlayerId:'a',toPlayerId:'b',moneyAmount:1}},'now');
   const accepted=commands.execute(proposal.game,'bob',{playerId:'b',command:'accept',requestId:'accept-'+gym,
     transactionId:proposal.outcome.transactionId,expectedVersion:proposal.game.version},'now');
   assert.ok(accepted.ok,accepted.error);Object.assign(g,accepted.game);
   assert.equal(g.state.players.find(p=>p.id==='observer').balance,100+(gym-1)*1000);
 }
});

test('Tax Collector charges a Trade School grant into debt and host undo restores the offer and both balances',()=>{
 const game=fixture(),tax=require('../perk-tax-collector'),undo=require('../undo-commands');
 game.state.players[0].perks=['Tax Collector'];game.state.players[1].perks=['Trade School'];
 tax.open(game.state);tax.current(game.state).marks.push({id:'mark',playerId:'a',targetId:'b',status:'active'});
 let current=game;
 const send=(playerId,user,command,fields)=>{
   const reply=commands.execute(current,user,{playerId,command,requestId:command,expectedVersion:current.version,...fields},'now');
   assert.ok(reply.ok,reply.error);current=JSON.parse(JSON.stringify(reply.game));return reply.outcome.transactionId;
 };
 const transactionId=send('a','alice','offer',{draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'poke'}]}});
 send('b','bob','accept',{transactionId});assert.equal(tax.current(current.state).charges.length,0);
 send('b','bob','trade-school',{transactionId,pokemonId:'poke',choice:'grant'});
 assert.deepEqual(current.state.players.map(p=>p.balance),[1750,-700]);assert.equal(tax.current(current.state).charges.length,1);
 const result=undo.execute(current,'host',{command:'undo',decisionId:current.undoFoundation.decisions.at(-1).id,expectedVersion:current.version,requestId:'undo-school'},'later');
 assert.ok(result.ok,result.error||result.reason);assert.deepEqual(result.game.state.players.map(p=>p.balance),[1000,50]);
 assert.equal(tax.current(result.game.state).charges.length,0);assert.equal(result.game.state.pokemonRecords[0].effectBuffs?.length||0,0);
});
