'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const effects=require('../temporary-vending-effects.js'),rules=require('../temporary-vending-rules.js');
const now='2026-10-24T12:00:00Z';
function fixture(offerId) {
  const player={id:'a',balance:1000,badgePoints:2,inventory:[]};
  const game={state:{series:'Kanto',gym:9,seriesOrder:['Kanto','Hoenn'],players:[player],pokemonRecords:[{id:'p',name:'Lucario',trainerId:'a',effectBuffs:[]}]}};
  const session={id:'s',replayKey:'visit-1',series:'Kanto',gym:9,actionVisitId:'v',offers:[offerId]};
  return {game,player,session};
}
function run(offerId,command={},roll=0) {
  const f=fixture(offerId);
  const result=effects.apply(f.game,f.player,f.session,{offerId,pokemonId:'p',...command},now,()=>roll);
  return {...f,result};
}
test('Sponsor delivers each exact reward and records its money ledger',()=>{
  for(const [roll,balance,tokens,badges] of [[0,9000,0,2],[.5,6000,1,2],[.85,6000,0,3]]) {
    const f=run('sponsor',{},roll);
    assert.equal(f.player.balance,balance);assert.equal(f.player.inventory.length,tokens);assert.equal(f.player.badgePoints,badges);
    assert.equal(f.game.state.moneyLedger[0].balanceAfter,balance);
  }
});

test('Data Breach awards a future report without requiring saved Action Phase drafts',()=>{
  const f=fixture('breach');f.game.state.players.push({id:'b'});
  assert.equal(effects.eligible(f.game.state,'a','breach'),true);
  effects.apply(f.game,f.player,f.session,{offerId:'breach'},now);
  assert.deepEqual(f.session.breachOpponentIds,['b']);assert.equal(f.session.selectedOfferId,'breach');
  assert.equal(f.game.privateGameplayRecords,undefined);
});
test('Accelerant keeps the guaranteed outcome without a wager and resolves both wager branches',()=>{
  for(const [gamble,roll,amount] of [[false,.9,4],[true,.59,7],[true,.6,2]]) {
    assert.equal(run('accelerant',{gamble},roll).game.state.pokemonRecords[0].effectBuffs[0].amount,amount);
  }
});
test('Badge Gambit requires a preexisting stake and never subtracts unrelated Badges',()=>{
  assert.equal(run('gambit').player.badgePoints,3);
  assert.equal(run('gambit',{gamble:true},.49).player.badgePoints,5);
  assert.equal(run('gambit',{gamble:true},.5).player.badgePoints,2);
  const f=fixture('gambit');f.player.badgePoints=0;
  assert.throws(()=>effects.apply(f.game,f.player,f.session,{offerId:'gambit',gamble:true},now),/before/);
  assert.equal(f.player.badgePoints,0);assert.equal(f.session.selectedOfferId,undefined);
  f.player.perks=["Secret Badge"];
  effects.apply(f.game,f.player,f.session,{offerId:"gambit",gamble:true},now,()=>0.9);
  assert.equal(f.player.badgePoints,0);
  assert.equal(require("../perk-runtime").effectiveBadgePoints(f.game.state,f.player),1);
});
test('Smelter grants two Tokens, consumes the exact stake, and rejects reserved or spoofed assets',()=>{
  assert.equal(run('smelter').player.inventory.length,2);
  for(const roll of [.59,.6]) {
    const f=fixture('smelter');f.player.inventory=[{id:'stake',type:'TOKEN',catalogId:'reroll-token',name:'Reroll Token'}];
    effects.apply(f.game,f.player,f.session,{offerId:'smelter',gamble:true,inventoryId:'stake',tokenId:'extra-encounter-token'},now,()=>roll);
    assert.equal(f.player.inventory.length,roll<.6?3:2);assert.ok(f.player.inventory.every(t=>t.id!=='stake'));
  }
  for(const extra of [{reserved:true},{consumed:true},{catalogId:'invalid'}]) {
    assert.deepEqual(effects.stakes({inventory:[{id:'x',type:'TOKEN',catalogId:'reroll-token',name:'Reroll Token',...extra}]}),[]);
  }
});
test('Saved outcomes survive state restoration and serialized reload',()=>{
  const f=fixture('sponsor'),before=structuredClone(f.game.state);
  effects.apply(f.game,f.player,f.session,{offerId:'sponsor'},now,()=>.9);
  f.game.state=before;
  const reload=JSON.parse(JSON.stringify(f.game)),session=fixture('sponsor').session;
  effects.apply(reload,reload.state.players[0],session,{offerId:'sponsor'},now,()=>assert.fail('must not reroll'));
  assert.equal(reload.state.players[0].badgePoints,3);
});
test('Overclock debt follows the next played Gym, including a Series boundary',()=>{
  const s=run('overclock').game.state;
  assert.equal(rules.actionAdjustment(s,'a'),2);assert.equal(rules.actionAdjustment(s,'b'),0);
  assert.equal(rules.actionAdjustment(s,'a','Hoenn',1),-1);assert.equal(rules.actionAdjustment(s,'a','Hoenn',2),0);
});
test('Redline tracks the exact Pokemon and only the current Gym',()=>{
  const s=run('redline').game.state;
  assert.equal(s.pokemonRecords[0].effectBuffs[0].amount,5);
  assert.equal(rules.battleBlocked(s,'p'),true);assert.equal(rules.battleBlocked(s,'other'),false);
  s.series='Hoenn';s.gym=1;assert.equal(rules.battleBlocked(s,'p'),false);
});
test('Talent awards levels once and validates its staged distinct move choices',()=>{
  for(const roll of [0,.5,.85]) {
    const f=run('talent',{},roll),p=f.game.state.pokemonRecords[0];
    assert.equal(p.effectBuffs[0].amount,5);
    if(roll===.5){assert.equal(p.effectBuffs[1].type,'badgeReduction');continue;}
    const pending=f.session.pending,names=pending.choices.slice(0,pending.count);
    assert.throws(()=>effects.resolveBonus(f.game,f.player,f.session,{moveNames:['not-a-move']},now));
    effects.resolveBonus(f.game,f.player,f.session,{moveNames:names},now);
    assert.equal(f.session.pending,null);assert.deepEqual(p.effectBuffs[1].moveNames,names);
    assert.throws(()=>effects.resolveBonus(f.game,f.player,f.session,{moveNames:names},now));
  }
});

test('Advance Payment reduces Vending Machine Sponsor cash, retaining noncash rewards',()=>{
 const f=fixture('sponsor');require('./advance-payment-fixture')(f.game.state,'a');effects.apply(f.game,f.player,f.session,{offerId:'sponsor'},now,()=>0);assert.equal(f.player.balance,5000);assert.equal(f.game.state.moneyLedger[0].grossAmount,8000);
});
