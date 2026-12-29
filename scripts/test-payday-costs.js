"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const costs = require("../payday-costs.js"), effects = require("../token-control-effects.js");
function fixture() {
  const state = { series: "Kanto", gym: 1, players: ["a", "b", "c"].map(id => ({ id, balance: 5000 })),
    lingeringStatuses: ["b", "b", "c"].map((id, index) => ({ id: `status-${index}`, type: "payday", status: "active",
      targetPlayerId: id, series: "Kanto", gym: 1 })) };
  return { state };
}
const input = { paymentId: "payment", sourceEffectId: "activation", payerId: "a", affectedPlayerIds:["b","b","c"] };
test('Rookie immunity skips only Payday owned by Youngster when the payer leads',()=>{
  const game=fixture(),s=game.state;
  for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='a'?7:1}];
  Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  s.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'}};
  assert.deepEqual(costs.quote(s,input).map(r=>r.playerId),['c']);
  const done=costs.apply(game,input);
  assert.deepEqual(done.game.state.players.map(p=>p.balance),[4000,5000,6000]);
  assert.deepEqual(costs.reverse(done.game,input.paymentId).state.players,s.players);
  s.players[2].seriesPerformance[0].sagaPoints=7;
  assert.deepEqual(costs.quote(s,input).map(r=>r.playerId),['b','c']);
});
test("Payday gates legacy Class/Perk activation while preserving unchanged saves and automatic acquisition commands", () => {
  assert.equal(costs.snapshotConflict({ state: null }, {}), "");
  const game = fixture();
  assert.equal(costs.snapshotConflict(game, structuredClone(game.state)), "");
  for (const sourceType of ["class-activation", "perk-activation", "token-use"]) {
    assert.match(costs.activityConflict(game, { id: "unsupported", actorPlayerId: "a", sourceType }), /authoritative/);
  }
  for (const mutate of [s => { s.players[0].trainerClass = "Ace Trainer"; },
    s => { s.classStateByPlayerId = { a: { used: true } }; },
    s => { s.log = [{ id: "new-perk", category: "perks", type: "perk-activation" }]; }]) {
    const incoming = structuredClone(game.state); mutate(incoming); assert.match(costs.snapshotConflict(game, incoming), /Class/);
  }
  assert.equal(costs.activityConflict(game, { id: "ordinary", sourceType: "trade" }), "");
  game.state.lingeringStatuses = [];
  assert.equal(costs.activityConflict(game, { id: "unsupported", actorPlayerId: "a", sourceType: "class-activation" }), "");
});
test('Payday distinguishes exact targets, species copies, protected holders and unrelated players',()=>{
  const g=fixture(),s=g.state;
  s.pokemonRecords=[{id:'b1',trainerId:'b',name:'Abra'},{id:'b2',trainerId:'b',name:'Abra'},
    {id:'c1',trainerId:'c',name:'Abra'},{id:'c2',trainerId:'c',name:'Pichu'}];
  const quote=(id,draft)=>costs.quote(s,{payerId:'a',affectedPlayerIds:costs.tokenTargets(s,id,draft)}).map(r=>[r.playerId,r.amount]);
  assert.deepEqual(quote('rare-candy',{targetPokemonId:'b1'}),[]);
  assert.deepEqual(quote('steal-token',{targetPokemonId:'b1'}),[['b',2000]]);
  assert.deepEqual(quote('inverse-candy',{targetPokemonId:'b1'}),[['b',2000],['c',1000]]);
  assert.deepEqual(quote('surging-strikes',{targetPokemonIds:['b1','b2']}),[['b',2000]]);
  assert.deepEqual(quote('surging-strikes',{targetPokemonIds:['b1','c2']}),[['b',2000],['c',1000]]);
  assert.deepEqual(quote('incinerate',{resourceSelections:[{playerId:'c'},{playerId:'c'}]}),[['c',1000]]);
  s.pokemonRecords[2].status='Released';
  assert.deepEqual(quote('inverse-candy',{targetPokemonId:'b1'}),[['b',2000]]);
  s.battleTeams={'Kanto:G1':{b:{locked:true,lockedSlots:[{setSnapshot:{moves:['Tackle']}}]}}};
  assert.deepEqual(quote('move-deleter',{targetText:'Tackle'}),[['b',2000]]);
});

test('Redirect charges only newly affected holders and never repeats the same activation fee',()=>{
  const g=fixture(),s=g.state;
  s.pokemonRecords=[{id:'b1',trainerId:'b',name:'Abra'},{id:'c1',trainerId:'c',name:'Abra'}];
  const before={id:'activation',sourceType:'token-use',actorPlayerId:'a',payload:{tokenId:'inverse-candy',targetPokemonId:'old'}};
  const event={...before,payload:{tokenId:'inverse-candy',targetPokemonId:'c1'}};
  costs.commit(g,{...input,affectedPlayerIds:['b']});
  const result={hotPotatoRecipientId:'c'},request={requestId:'offer',promptId:'prompt'};
  const offer=structuredClone(event);
  assert.ok(costs.redirect(g,offer,before,result,request,'now').waiting);
  assert.deepEqual(offer.paydayRedirect.charges,[{playerId:'c',amount:1000}]);
  assert.deepEqual(offer.payload,before.payload);
  costs.redirect(g,event,offer,result,{...request,requestId:'accept',paydayChoice:'pay'},'now');
  assert.equal(costs.redirect(g,event,before,result,{...request,requestId:'retry'},'later'),undefined);
  assert.deepEqual(s.players.map(p=>p.balance),[2000,7000,6000]);
});
test("only affected holders collect once per active status regardless of target count", () => {
  const game = fixture(), before = structuredClone(game);
  assert.deepEqual(costs.quote(game.state,{payerId:"a"}),[]);
  assert.equal(costs.apply(game,{...input,affectedPlayerIds:["b","b"]}).receipt.total,2000);
  const result = costs.apply(game,input);
  assert.deepEqual(game, before);
  assert.deepEqual(result.game.state.players.map(p => p.balance), [2000, 7000, 6000]);
  assert.equal(result.receipt.total, 3000);
  assert.equal(result.game.state.moneyLedger.length, 4);
  assert.equal(result.game.state.moneyLedger.reduce((sum, row) => sum + row.amount, 0), 0);
  assert.deepEqual(costs.quote(game.state, { payerId: "b", affectedPlayerId:"c" }).map(row => [row.playerId, row.amount]), [["c", 1000]]);
});
test("insufficient funds or invalid recipient rejects the entire payment without mutation", () => {
  for (const mutate of [g => { g.state.players[0].balance = 2999; },
    g => { g.state.players[2].balance = Number.MAX_SAFE_INTEGER; },
    g => { g.state.players.push(structuredClone(g.state.players[1])); },
    g => { g.state.lingeringStatuses.push(structuredClone(g.state.lingeringStatuses[0])); }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.throws(() => costs.apply(game, input)); assert.deepEqual(game, before);
  }
});
test("persisted payment retries do not charge again or follow later status changes", () => {
  const paid = JSON.parse(JSON.stringify(costs.apply(fixture(), input).game));
  paid.state.lingeringStatuses = [];
  const before = structuredClone(paid), retry = costs.apply(paid, input);
  assert.equal(retry.duplicate, true); assert.deepEqual(retry.game, before);
  assert.throws(() => costs.apply(paid, { ...input, sourceEffectId: "different" }));
});
test("Safeguard exempts the payer; Gym and Series boundaries expire fees", () => {
  const game = fixture();
  effects.resolveSafeguard(game.state, { targetPlayerId: "a", sourceEffectId: "safeguard" });
  assert.deepEqual(costs.quote(game.state, input), []);
  for (const mutate of [g => { g.state.gym = 2; }, g => { g.state.series = "Johto"; },
    g => { g.state.phaseState = { "Kanto:G1": { flowState: "endGym" } }; },
    g => { g.state.phaseState = { "Kanto-G1": { flowState: "endGym" } }; }]) {
    const expired = fixture(); mutate(expired); assert.deepEqual(costs.quote(expired.state, input), []);
  }
});
test("host reversal restores exact balances and ledger, blocks dependent spending and cannot double-refund", () => {
  const original = fixture(), paid = costs.apply(original, input).game;
  const spent = structuredClone(paid); spent.state.players[1].balance--;
  assert.match(costs.undoReason(spent, input.paymentId), /Undo later/);
  assert.throws(() => costs.reverse(spent, input.paymentId));
  const reversed = costs.reverse(paid, input.paymentId);
  assert.deepEqual(reversed.state.players, original.state.players);
  assert.deepEqual(reversed.state.moneyLedger, []);
  assert.equal(reversed.paydayPaymentReceipts[0].status, "reversed");
  assert.throws(() => costs.reverse(reversed, input.paymentId));
  assert.equal(costs.apply(reversed, input).duplicate, true);
  assert.deepEqual(costs.apply(reversed, input).game, reversed);
});
test("command-local commit preserves player references and no-charge cases create no receipt", () => {
  const game = fixture(), actor = game.state.players[0];
  costs.commit(game, input); assert.equal(actor, game.state.players[0]); assert.equal(actor.balance, 2000);
  const free = fixture(); free.state.lingeringStatuses = []; free.state.players[0].balance = -5;
  const before = structuredClone(free); assert.equal(costs.commit(free, input), null); assert.deepEqual(free, before);
});

test('Advance Payment reduces Payday receipts without reducing activation cost or refunds',()=>{
 const g=fixture();require('./advance-payment-fixture')(g.state,'b');const r=costs.apply(g,input);assert.equal(r.game.state.players.find(p=>p.id==='a').balance,2000);assert.equal(r.game.state.players.find(p=>p.id==='b').balance,6000);assert.equal(r.game.state.players.find(p=>p.id==='c').balance,6000);assert.equal(r.receipt.total,3000);assert.equal(r.receipt.ledger.filter(m=>m.playerId==='b').reduce((n,m)=>n+m.amount,0),1000);assert.equal(r.receipt.ledger.filter(m=>m.playerId==='b').reduce((n,m)=>n+m.grossAmount,0),2000);assert.deepEqual(costs.reverse(r.game,input.paymentId).state.players,g.state.players);
});
