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
function offer(game = fixture(), changes = {}) {
  const result = commands.execute(game, "alice", { command: "offer", playerId: "a", requestId: "offer", expectedVersion: game.version, draft: { ...draft, ...changes } }, "now");
  assert.equal(result.ok, true, result.error); return result;
}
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
