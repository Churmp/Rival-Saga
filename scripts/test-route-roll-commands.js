"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const commands = require("../route-roll-commands.js");
const undo = require("../undo-commands.js");
function fixture() {
  const residents = ["Pikachu", "Eevee", "Abra"].map(name => ({ residentId: name, speciesId: name.toLowerCase(), displayName: name, permanent: true, encounterWeight: 1, battleTier: { id: "lc" }, routeId: "route-1" }));
  const result = { resultId: "result", playerId: "a", opportunityId: "opportunity", routeId: "route-1", routeNumber: 1, status: "unresolved", currentRevision: 1,
    revisions: [{ ...residents[0], revisionNumber: 1 }], publicDiscoveryEvents: [], finalizedAcquisitionId: "" };
  return { version: 1, members: [{ userId: "host", role: "owner" }, { userId: "actor" }], state: { series: "Kanto", gym: 3, currentPhase: "action", phaseState: {}, log: [],
    players: [{ id: "a", name: "A", siteUserId: "actor", trainerClassInstanceId:'fisher', inventory: [{ id: "token", canonicalId: "reroll-token" }] }],
    classStateByPlayerId:{a:{className:'Fisherman',instanceId:'fisher',obtainedSeries:'Kanto',obtainedGym:1,lifetimeGyms:9}},
    pokemonRecords: [{ id: "owned", trainerId: "a", name: "Pikachu", status: "Active" }],
    v2: { actionPhaseBySeriesId: { Kanto: { actions: [{ actionId: "action", playerId: "a", gym: 3, resultId: "result" }] } },
      routeEffectOperationsBySeriesId: { Kanto: [] }, routeEncounterBySeriesId: { Kanto: { seriesId: "Kanto", revision: 1, counters: {}, routes: [{ routeId: "route-1", routeNumber: 1, residents,
        suppressions: [], publicDiscoveryResidentIds: ["Pikachu"], pendingEncounterOpportunities: [{ opportunityId: "opportunity", playerId: "a", status: "consumed", temporaryResidents: [] }], encounterResults: [result] }] } } } } };
}
const input = (command = "token-reroll") => ({ command, playerId: "a", actionId: "action", tokenId: command === "token-reroll" ? "token" : "", requestId: "request", expectedVersion: 1 });
const resultOf = game => game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
test('Missing or stale Fisherman identity cannot reroll or earn duplicate rewards',()=>{
 for(const mutate of [s=>delete s.classStateByPlayerId,s=>s.classStateByPlayerId.a.instanceId='stale',s=>delete s.players[0].trainerClassInstanceId]){
  const g=fixture();g.state.players[0].trainerClass='Fisherman';g.state.players[0].balance=100;resultOf(g).revisions[0].types=['Water'];mutate(g.state);
  const before=structuredClone(g);assert.equal(commands.execute(g,'actor',input('fisherman-reroll'),'now').ok,false);
  require('../fisherman-route').reward(g.state,resultOf(g),'now');assert.deepEqual(g,before);
 }
});
test('Historical Fisherman Payday receipt still refunds with its original bonus and reroll',()=>{
 const g=require('./payday-test-helper').attach(fixture());g.state.players[0].trainerClass='Fisherman';resultOf(g).revisions[0].types=['Water'];
 const r=commands.execute(g,'actor',input('fisherman-reroll'),'now');assert.equal(r.ok,true,r.error);
 const d=r.game.undoFoundation.decisions.at(-1),fee=require('../payday-costs').commit(r.game,{affectedPlayerId:'payee',payerId:'a',sourceEffectId:d.id,paymentId:'historical-fee'},'now');d.directPaydayPaymentIds=[fee.id];
 const saved=JSON.parse(JSON.stringify(r.game)),u=undo.execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'legacy-undo',expectedVersion:saved.version},'later');
 assert.equal(u.ok,true,u.error);assert.equal(u.game.state.players[0].balance,5000);assert.equal(u.game.state.players.find(p=>p.id==='payee').balance,5000);
 assert.equal(resultOf(u.game).currentRevision,1);
});
test('Reduced Fisherman income checks the actual credited amount for balance overflow',()=>{
 const g=fixture();g.state.players[0].trainerClass='Fisherman';g.state.players[0].balance=Number.MAX_SAFE_INTEGER-250;
 resultOf(g).revisions[0].types=['Water'];require('./advance-payment-fixture')(g.state,'a');
 const r=commands.execute(g,'actor',input('fisherman-reroll'),'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,Number.MAX_SAFE_INTEGER);
 const invalid=structuredClone(g);invalid.state.players[0].balance++;const before=structuredClone(invalid);
 assert.equal(commands.execute(invalid,'actor',input('fisherman-reroll'),'now').ok,false);assert.deepEqual(invalid,before);
});
for(const secondary of [false,true])test(`Fisherman reroll preserves inventory, saved replacement, owner authority and host undo (${secondary?'secondary':'primary'})`,()=>{
 const g=fixture();g.state.players[0].trainerClass='Fisherman';g.state.pokemonRecords=[];resultOf(g).revisions[0].types=['Water'];
 if(secondary){g.state.players[0].trainerClass='Sage';require('./double-major-test-fixture')(g.state,'a','Fisherman');}
 const body=input('fisherman-reroll');assert.equal(commands.execute(g,'host',body,'now').status,403);
 const r=commands.execute(g,'actor',body,'now');assert.equal(r.ok,true,r.error);assert.equal(resultOf(r.game).currentRevision,2);
 assert.deepEqual(r.game.state.players[0].inventory,g.state.players[0].inventory);
 assert.equal(commands.execute(r.game,'actor',body,'later').duplicate,true);
 const d=r.game.undoFoundation.decisions.at(-1);assert.equal(d.type,'undoRouteReroll');
 const reversed=undo.execute(JSON.parse(JSON.stringify(r.game)),'host',{command:'undo',decisionId:d.id,requestId:'undo-fisherman',expectedVersion:r.game.version},'later');assert.equal(reversed.ok,true,reversed.error);
 const replay=commands.execute(reversed.game,'actor',{...body,requestId:'replay-fisherman',expectedVersion:reversed.game.version},'later');assert.equal(replay.ok,true,replay.error);
 assert.equal(resultOf(replay.game).revisions.at(-1).residentId,resultOf(r.game).revisions.at(-1).residentId);
});
test('Fisherman reroll rejects other typing, Class loss, suppression and settled results without mutation',()=>{
 for(const edit of [g=>{},g=>g.state.players[0].trainerClass='Sage',g=>resultOf(g).status='acquired',g=>g.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}}]]){
  const g=fixture();g.state.players[0].trainerClass='Fisherman';resultOf(g).revisions[0].types=['Ice'];edit(g);
  if(!g.state.lingeringStatuses&&g.state.players[0].trainerClass==='Fisherman'&&resultOf(g).status==='unresolved')resultOf(g).revisions[0].types=['Fire'];
  const before=structuredClone(g);assert.equal(commands.execute(g,'actor',input('fisherman-reroll'),'now').ok,false);assert.deepEqual(g,before);
 }
});
for(const rosterType of ['Active','Legacy','Battle Box'])test('Fisherman duplicate '+rosterType+' bonus survives retry and reverses with reroll',()=>{
 const g=fixture();g.state.players[0].trainerClass='Fisherman';g.state.players[0].balance=100;g.state.pokemonRecords[0].rosterType=rosterType;resultOf(g).revisions[0].types=['Water'];
 const body=input('fisherman-reroll'),r=commands.execute(g,'actor',body,'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,600);
 assert.equal(commands.execute(r.game,'actor',body,'later').game.state.players[0].balance,600);
 const changed=structuredClone(r.game);changed.state.players[0].balance++;
 const d=r.game.undoFoundation.decisions.at(-1),cmd={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:r.game.version};
 assert.equal(undo.execute(changed,'host',cmd,'later').ok,false);
 const reversed=undo.execute(JSON.parse(JSON.stringify(r.game)),'host',cmd,'later');assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state.players[0].balance,100);
 const replay=commands.execute(reversed.game,'actor',{...body,requestId:'replay',expectedVersion:reversed.game.version},'later');assert.equal(replay.ok,true,replay.error);assert.equal(replay.game.state.players[0].balance,600);
});
test('Fisherman self-reroll owes no Payday fee and its earned bonus reverses with the source',()=>{
 const g=require('./payday-test-helper').attach(fixture());g.state.players[0].trainerClass='Fisherman';resultOf(g).revisions[0].types=['Water'];
 const body=input('fisherman-reroll'),r=commands.execute(g,'actor',body,'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,5500);assert.equal(r.game.paydayPaymentReceipts?.length||0,0);
 const d=r.game.undoFoundation.decisions.at(-1),reversed=undo.execute(r.game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:r.game.version},'later');assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state.players[0].balance,5000);
 g.state.players[0].balance=0;assert.equal(commands.execute(g,'actor',body,'now').ok,true);
});
test('Fisherman bonus uses shared cash-income reductions and reverses its actual award',()=>{
 const g=fixture();g.state.players[0].trainerClass='Fisherman';g.state.players[0].balance=100;resultOf(g).revisions[0].types=['Water'];require('./advance-payment-fixture')(g.state,'a');
 const r=commands.execute(g,'actor',input('fisherman-reroll'),'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,350);
 const entry=r.game.state.moneyLedger.find(e=>e.sourceType==='fisherman-catch-release');assert.equal(entry.grossAmount,500);assert.equal(entry.amount,250);
 const d=r.game.undoFoundation.decisions.at(-1),reversed=undo.execute(r.game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:r.game.version},'later');assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state.players[0].balance,100);
});
function settle(game) {
  game=require('./referee-response-fixture').passAll(game);
  const event=game.state.interactionEvents[0];
  const result=require('../referee-resolution-command').apply(game,{requestId:'resolve-'+game.version,expectedVersion:game.version,activityId:event.id,promptId:'event:'+event.id,playerId:'a'},'now');
  assert.equal(result.ok,true,result.error);return result.game;
}
test('paid reroll opens responses, replaces only at resolution, survives reload and whole-use undo',()=>{
 const game=fixture(),declared=commands.execute(game,'actor',input(),'now');assert.equal(declared.ok,true,declared.error);
 assert.equal(resultOf(declared.game).currentRevision,1);assert.equal(declared.game.state.players[0].inventory.length,0);
 assert.equal(commands.execute(declared.game,'actor',input(),'later').duplicate,true);
 assert.equal(commands.execute(declared.game,'actor',{...input('duplicate-reroll'),requestId:'overlap',expectedVersion:declared.game.version},'now').ok,false);
 const resolved=settle(JSON.parse(JSON.stringify(declared.game)));assert.equal(resultOf(resolved).currentRevision,2);
 const decision=resolved.undoFoundation.decisions.at(-1);
 const reversed=undo.execute(resolved,'host',{command:'undo-referee-use',decisionId:decision.id,requestId:'undo',expectedVersion:resolved.version},'later');
 assert.equal(reversed.ok,true,reversed.error);
 assert.equal(resultOf(reversed.game).currentRevision,1);assert.equal(reversed.game.state.players[0].inventory.length,1);
 const replay=commands.execute(JSON.parse(JSON.stringify(reversed.game)),'actor',{...input(),requestId:'replay',expectedVersion:reversed.game.version},'later');assert.equal(replay.ok,true,replay.error);
 assert.equal(resultOf(settle(replay.game)).revisions.at(-1).residentId,resultOf(resolved).revisions.at(-1).residentId);
});
for(const secondary of [false,true])test(`Fisherman bonus on a Token reroll waits for resolution and follows whole-use undo (${secondary?'secondary':'primary'})`,()=>{
 const g=fixture();g.state.players[0].trainerClass='Fisherman';g.state.players[0].balance=0;resultOf(g).revisions[0].types=['Water'];
 let source;
 if(secondary){g.state.players[0].trainerClass='Sage';source=require('./double-major-test-fixture')(g.state,'a','Fisherman');}
 const declared=commands.execute(g,'actor',input(),'now');assert.equal(declared.ok,true,declared.error);assert.equal(declared.game.state.players[0].balance,0);
 const resolved=settle(declared.game);assert.equal(resolved.state.players[0].balance,500);
 if(secondary)assert.equal(resolved.state.moneyLedger.find(row=>row.sourceType==='fisherman-catch-release').classInstanceId,source.instanceId);
 const d=resolved.undoFoundation.decisions.at(-1),reversed=undo.execute(resolved,'host',{command:'undo-referee-use',decisionId:d.id,requestId:'undo-fisher-token',expectedVersion:resolved.version},'later');assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state.players[0].balance,0);
});

test('Encounter Expert can lose a pending Déjà Vu pair, restore it on undo, and replay the same loss',t=>{
  let game=fixture();
  const s=game.state,route=s.v2.routeEncounterBySeriesId.Kanto.routes[0];
  s.players[0].perks=['Déjà Vu'];
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Ranger';
  Object.assign(s.v2.actionPhaseBySeriesId.Kanto.actions[0],{type:'route-exploration',opportunityId:'opportunity'});
  for(const name of ['Zubat','Ekans'])route.residents.push({...route.residents[0],residentId:name,displayName:name,speciesId:name.toLowerCase()});
  const open=commands.execute(game,'actor',input('duplicate-reroll'),'now');
  assert.ok(open.ok,open.error);game=open.game;
  const original=structuredClone(resultOf(game).dejaVu);
  game.state.players.push({id:'b',balance:0,inventory:[]});
  const runtime=require('../infestation-runtime'),hazard=runtime.establish(game.state,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'source'},'now');
  let draws=0;
  t.mock.method(runtime,'draw',(_s,_id,pool)=>++draws===1?{kind:'resident',id:pool[0].residentId}:{kind:'infestation',id:hazard.id,category:'item'});
  const expertKey=require('../class-encounter-expert').offers(game,'a')[0].key;
  const run=id=>commands.execute(game,'actor',{...input('encounter-expert'),tokenId:'',expertKey,requestId:id,expectedVersion:game.version},'now');
  const first=run('expert');assert.ok(first.ok,first.error);game=JSON.parse(JSON.stringify(first.game));
  assert.equal(resultOf(game).status,'lost');assert.equal(resultOf(game).dejaVu,undefined);
  const back=undo.execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:game.version},'later');
  assert.ok(back.ok,back.error);game=back.game;
  assert.deepEqual(resultOf(game).dejaVu,original);
  const replay=run('again');assert.ok(replay.ok,replay.error);
  assert.equal(resultOf(replay.game).status,'lost');assert.equal(draws,2);
});
test('Encounter Expert replaces the private Déjà Vu pair and restores each choice separately',()=>{
  let game=fixture();
  const s=game.state,route=s.v2.routeEncounterBySeriesId.Kanto.routes[0];
  s.players[0].perks=['Déjà Vu'];
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Ranger';
  Object.assign(s.v2.actionPhaseBySeriesId.Kanto.actions[0],{type:'route-exploration',opportunityId:'opportunity'});
  for(const name of ['Zubat','Ekans','Magikarp'])route.residents.push({...route.residents[0],residentId:name,displayName:name,speciesId:name.toLowerCase()});
  function send(c){
    const r=commands.execute(game,'actor',{...input(),tokenId:'',...c,expectedVersion:game.version},'now');
    assert.ok(r.ok,r.error);game=JSON.parse(JSON.stringify(r.game));
  }
  function back(){
    const d=game.undoFoundation.decisions.findLast(d=>d.status==='available');
    const r=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo:'+d.id,expectedVersion:game.version},'later');
    assert.ok(r.ok,r.error);game=JSON.parse(JSON.stringify(r.game));
  }
  const choices=()=>resultOf(game).dejaVu.options.map(o=>o.residentId);
  send({command:'duplicate-reroll'});
  const prior=choices(),ranger=require('../class-encounter-expert'),[offer]=ranger.offers(game,'a');
  assert.equal(offer.kind,'deja');
  const guidance=()=>require('../effect-delivery').project(game,'actor').byPlayer.flatMap(p=>p.rows)
    .find(row=>row.key==='class:ranger.encounter-expert');
  const review=guidance();
  assert.equal(review.routeResultId,'result');
  assert.equal(review.status,'ready');
  assert.equal(JSON.stringify(review).includes(offer.key),false);
  const passed=commands.execute(game,'actor',{...input('deja-vu-choose'),residentId:prior[0],requestId:'pass',expectedVersion:game.version},'now');
  assert.ok(passed.ok,passed.error);
  assert.deepEqual(ranger.offers(passed.game,'a'),[]);
  const use={command:'encounter-expert',expertKey:offer.key,requestId:'expert'};
  send(use);
  assert.equal(guidance().status,'spent');
  const replacement=choices();
  assert.equal(replacement.length,2);
  assert.ok(replacement.every(id=>![...prior,'Pikachu'].includes(id)));
  const view=require('../route-private-runtime').project(game.state,game,'host');
  assert.equal(resultOf({state:view}).dejaVu.options,undefined);
  send({command:'deja-vu-choose',residentId:replacement[0],requestId:'pick'});
  assert.equal(resultOf(game).revisions.at(-1).residentId,replacement[0]);
  assert.equal(commands.execute(game,'actor',{...input(),requestId:'paid',expectedVersion:game.version},'later').ok,false);
  back();assert.deepEqual(choices(),replacement);
  back();assert.deepEqual(choices(),prior);
  assert.deepEqual(guidance(),review);
  back();assert.equal(resultOf(game).dejaVu,undefined);
  send({command:'duplicate-reroll',requestId:'again'});
  assert.deepEqual(choices(),prior);
  send({...use,requestId:'expert-again'});
  assert.deepEqual(choices(),replacement);
});

test('Déjà Vu excludes owned species, persists two choices, and restores the original duplicate on host undo',()=>{
  let game=fixture();game.state.players[0].perks=['Déjà Vu'];
  const request=input('duplicate-reroll');
  const opened=commands.execute(game,'actor',request,'now');assert.ok(opened.ok,opened.error);
  game=JSON.parse(JSON.stringify(opened.game));
  const result=resultOf(game),offer=result.dejaVu.options.map(o=>o.residentId);
  assert.deepEqual([...offer].sort(),['Abra','Eevee']);assert.equal(result.currentRevision,1);
  assert.ok(commands.execute(game,'actor',request,'later').duplicate);
  const privacy=require('../route-private-runtime');
  for(const user of ['actor','host']){
    const view=privacy.project(game.state,game,user);
    const pending=view.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].dejaVu;
    assert.equal(Boolean(pending.options),user==='actor');
    assert.ok(privacy.restore(game,view,user).ok);
  }
  const pick={...request,command:'deja-vu-choose',residentId:offer[1],requestId:'pick',expectedVersion:game.version};
  assert.equal(commands.execute(game,'host',pick,'now').status,403);
  assert.equal(commands.execute(game,'actor',{...pick,residentId:'Pikachu'},'now').status,409);
  assert.equal(commands.execute(game,'actor',{...input(),expectedVersion:game.version,requestId:'paid'},'now').status,409);
  const premature=require('../route-action-commands').execute(game,'actor',{command:'acquire',playerId:'a',actionId:'action',requestId:'early',expectedVersion:game.version},'now');
  assert.equal(premature.status,409);
  const chosen=commands.execute(game,'actor',pick,'now');assert.ok(chosen.ok,chosen.error);game=JSON.parse(JSON.stringify(chosen.game));
  assert.equal(resultOf(game).currentRevision,2);assert.equal(resultOf(game).revisions.at(-1).residentId,offer[1]);
  assert.ok(commands.execute(game,'actor',pick,'retry').duplicate);
  for(const type of ['undoRouteReroll','undoRouteDejaVu']){
    const decision=game.undoFoundation.decisions.find(d=>d.type===type);
    const corrected=undo.execute(game,'host',{command:'undo',decisionId:decision.id,expectedVersion:game.version,requestId:'reverse-'+type},'now');
    assert.ok(corrected.ok,corrected.error);game=corrected.game;
    assert.equal(Boolean(resultOf(game).dejaVu),type==='undoRouteReroll');
  }
  const again=commands.execute(game,'actor',{...request,requestId:'reopen',expectedVersion:game.version},'later');
  assert.deepEqual(resultOf(again.game).dejaVu.options.map(o=>o.residentId),offer);
});
test('Déjà Vu uses the sole unowned replacement and keeps the duplicate available if there are none',()=>{
  for(const remaining of [0,1]){
    const game=fixture();game.state.players[0].perks=['Déjà Vu'];
    const owned=['Eevee','Abra'].slice(0,2-remaining);
    for(const name of owned)game.state.pokemonRecords.push({id:name,trainerId:'a',status:'Active',name});
    const r=commands.execute(game,'actor',input('duplicate-reroll'),'now');
    if(remaining){assert.ok(r.ok,r.error);assert.equal(resultOf(r.game).revisions.at(-1).residentId,'Abra');assert.equal(resultOf(r.game).dejaVu,undefined);}
    else {assert.equal(r.status,409);assert.match(r.error,/keep the duplicate/);assert.equal(resultOf(game).status,'unresolved');}
  }
});
test("free duplicate reroll requires current personal ownership and preserves the Token", () => {
  const game = fixture(), next = commands.execute(game, "actor", input("duplicate-reroll"), "now");
  assert.ok(next.ok,next.error); assert.deepEqual(next.game.state.players[0].inventory,game.state.players[0].inventory);
  assert.equal(resultOf(next.game).currentRevision,2);
  game.state.pokemonRecords = [];
  assert.equal(commands.execute(game, "actor", input("duplicate-reroll"), "now").ok, false);
});
test("reject wrong actor, closed phase, stale version, forged RNG and invalid token without mutation", () => {
  assert.equal(commands.execute(fixture(), "host", input(), "now").status, 403);
  const rolled = commands.execute(fixture(), "actor", input(), "now");
  assert.equal(commands.execute(rolled.game, "actor", { ...input(), command: "duplicate-reroll" }, "later").status, 409);
  for (const mutate of [g => { g.state.currentPhase = "battle"; }, g => { g.version++; }, g => { g.state.players[0].inventory = []; }, g => { resultOf(g).status = "acquired"; }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.equal(commands.execute(game, "actor", input(), "now").ok, false); assert.deepEqual(game, before);
  }
  for (const field of ["seed", "residentId", "result", "ownedPokemon"]) assert.equal(commands.execute(fixture(), "actor", { ...input(), [field]: "forged" }, "now").status, 400);
});
test("snapshot guard protects roll history and acquisition settlement", () => {
  const game = fixture(), incoming = structuredClone(game.state);
  const result = incoming.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
  result.status = "acquired"; result.finalizedAcquisitionId = "acquisition";
  assert.match(commands.snapshotConflict(game, incoming), /server-owned/);
  result.revisions[0].displayName = "Mew";
  assert.match(commands.snapshotConflict(game, incoming), /server-owned/);
});

test('B2.1 Embargo blocks Token rerolls; duplicate rerolls remain free',()=>{
 const game=fixture();require('../token-control-effects.js').resolveEmbargo(game.state,{sourceEffectId:'embargo',targetPlayerId:'a'});
 const before=structuredClone(game),blocked=commands.execute(game,'actor',input(),'now');assert.match(blocked.error,/Embargo/);assert.deepEqual(game,before);
 const free=commands.execute(game,'actor',input('duplicate-reroll'),'now');assert.ok(free.ok,free.error);assert.deepEqual(free.game.state.players[0].inventory,before.state.players[0].inventory);
});

test('Payday exempts a self reroll, including after reload and resolution',()=>{
 const game=require('./payday-test-helper').attach(fixture());const result=commands.execute(game,'actor',input(),'now');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.players[0].balance,5000);const resolved=settle(JSON.parse(JSON.stringify(result.game)));
 assert.equal(resolved.state.players[0].balance,5000);assert.equal(resolved.paydayPaymentReceipts?.length||0,0);
 const command={command:'undo-referee-use',decisionId:resolved.undoFoundation.decisions.at(-1).id,requestId:'refund-payday',expectedVersion:resolved.version};
 const refunded=undo.execute(resolved,'host',command,'later');assert.equal(refunded.ok,true,refunded.error);
 assert.equal(refunded.game.state.players[0].balance,5000);assert.equal(refunded.game.state.players.find(p=>p.id==='payee').balance,5000);
 assert.equal(undo.execute(refunded.game,'host',command,'later').duplicate,true);
 const poor=fixture();require('./payday-test-helper').attach(poor);poor.state.players[0].balance=999;
 const before=structuredClone(poor);assert.equal(commands.execute(poor,'actor',input(),'now').ok,true);assert.deepEqual(poor,before);
});

test('Free duplicate reroll does not charge Payday',()=>{const game=require('./payday-test-helper.js').attach(fixture()),before=structuredClone(game);const result=commands.execute(game,'actor',input('duplicate-reroll'),'now');assert.ok(result.ok,result.error);assert.equal(result.game.state.players[0].balance,before.state.players[0].balance);assert.deepEqual(game,before);});

for(const tokenId of ['immunity','teleport'])test('Reroll '+tokenId+' resumes the unchanged Route decision',()=>{
 const game=fixture();game.state.players.push({id:'b',name:'B',inventory:[{id:'response',name:tokenId==='immunity'?'Immunity':'Teleport',type:'TOKEN',tokenDefinitionId:tokenId}]});
 let next=commands.execute(game,'actor',input(),'now').game;const event=next.state.interactionEvents[0],priority=require('../referee-priority');
 const turn=priority.ensureInteractionPromptPriority(event,priority.currentInteractionPromptStep(event),next.state);
 if(turn.currentPriorityPlayerId!=='b')next=require('../referee-pass-command').apply(next,{requestId:'first',expectedVersion:next.version,activityId:event.id,promptId:'event:'+event.id,playerId:turn.currentPriorityPlayerId}).game;
 const response=require('../referee-response-command').apply(next,{requestId:'respond',expectedVersion:next.version,activityId:event.id,promptId:'event:'+event.id,playerId:'b',inventoryRecordId:'response'});assert.equal(response.ok,true,response.error);
 next=require('./referee-response-fixture').passAll(response.game);
 const finished=require('../referee-response-resolution').apply(next,{requestId:'respond-resolve',expectedVersion:next.version,activityId:event.id,promptId:response.response.promptStepId,playerId:'b'});assert.equal(finished.ok,true,finished.error);
 assert.equal(resultOf(finished.game).currentRevision,1);assert.equal(finished.game.postRollWindows[0].status,'decision');
 if(tokenId==='teleport'){finished.game.state.gym++;require('../referee-teleport').settle(finished.game,{log:[]},'later');assert.equal(finished.game.state.delayedEffects[0].status,'resolvedNoEffect');}
});

test('successive declarations spend separate Tokens and each reopen responses',()=>{
 const game=fixture();game.state.players[0].inventory.push({id:'second',canonicalId:'reroll-token'});
 let next=settle(commands.execute(game,'actor',input(),'now').game);
 const second=commands.execute(next,'actor',{...input(),tokenId:'second',requestId:'second',expectedVersion:next.version},'later');assert.equal(second.ok,true,second.error);
 assert.equal(resultOf(second.game).currentRevision,2);next=settle(second.game);assert.equal(resultOf(next).currentRevision,3);assert.equal(next.state.players[0].inventory.length,0);
});
test('Reroll declaration is protected before the first response and rejects duplicate resources',()=>{
 const game=fixture(),next=commands.execute(game,'actor',input(),'now').game;
 assert.equal(require('../referee-legacy-authority').hasAuthoritativeDeclaration(next,next.state.interactionEvents[0].id),true);
 const forged=structuredClone(next.state);forged.interactionEvents=[];assert.match(require('../referee-save-guard').snapshotConflict(next,forged),/Referee/);
 for(const mutate of [g=>g.state.players[0].inventory.push({...g.state.players[0].inventory[0]}),g=>g.state.players[0].inventory[0].reserved=true,g=>g.state.players[0].inventory[0].quantity=0]){
  const g=fixture();mutate(g);const before=structuredClone(g);assert.equal(commands.execute(g,'actor',input(),'now').ok,false);assert.deepEqual(g,before);
 }
});

function luckyVisit({pair=true,extra=true}={}){
  let game=fixture(),serial=0;
  const s=game.state,route=s.v2.routeEncounterBySeriesId.Kanto.routes[0];
  s.players[0].perks=['Lucky Break','Déjà Vu'];
  Object.assign(s.v2.actionPhaseBySeriesId.Kanto.actions[0],{type:'route-exploration',opportunityId:'opportunity'});
  if(extra)route.residents.push({...route.residents[0],residentId:'Zubat',displayName:'Zubat',speciesId:'zubat'});
  function attempt(command,residentId,user='actor'){
    const body={...input(command),requestId:'roll'+(++serial),expectedVersion:game.version,...(residentId?{residentId}:{})};
    const r=commands.execute(game,user,body,'now');
    if(r.ok){
      game=JSON.parse(JSON.stringify(r.game));
      assert.ok(commands.execute(game,user,body,'retry').duplicate);
      if(residentId)assert.equal(commands.execute(game,user,{...body,residentId:'tampered'},'retry').status,409);
    }
    return r;
  }
  function run(...args){const r=attempt(...args);assert.ok(r.ok,r.error);}
  function back(d=game.undoFoundation.decisions.findLast(d=>d.status==='available')){
    const r=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo'+(++serial),expectedVersion:game.version},'later');
    assert.ok(r.ok,r.error);game=JSON.parse(JSON.stringify(r.game));
  }
  if(pair)run('duplicate-reroll');
  return {get game(){return game;},get result(){return resultOf(game);},run,attempt,back};
}
for(const keep of [true,false])test('Lucky Break · one Déjà Vu option, privacy, final pick and undo · keep original '+keep,()=>{
  const visit=luckyVisit(),options=structuredClone(visit.result.dejaVu.options),[other,target]=options;
  const first=visit.game.undoFoundation.decisions.at(-1);
  assert.equal(visit.attempt('lucky-break',target.residentId,'host').status,403);
  assert.equal(visit.attempt('lucky-break','Pikachu').status,409);
  visit.run('lucky-break',target.residentId);
  const pending=visit.result.luckyBreak.pending;
  assert.deepEqual(pending.original,target);
  assert.ok(!['Pikachu',...options.map(o=>o.residentId)].includes(pending.reroll.residentId));
  const privacy=require('../route-private-runtime');
  for(const user of ['actor','host']){
    const visible=privacy.project(visit.game.state,visit.game,user),r=resultOf({state:visible});
    assert.deepEqual(r.luckyBreak.pending,user==='actor'?pending:true);
    assert.ok(privacy.restore(visit.game,visible,user).ok);
    const forged=privacy.project(visit.game.state,visit.game,user);
    delete resultOf({state:forged}).luckyBreak;
    assert.equal(privacy.restore(visit.game,forged,user).ok,false);
  }
  assert.equal(undo.execute(visit.game,'host',{command:'undo',decisionId:first.id,requestId:'early',expectedVersion:visit.game.version},'later').ok,false);
  for(const [cmd,id] of [['deja-vu-choose',other.residentId],['lucky-break-choose',other.residentId],['lucky-break',target.residentId],['token-reroll']])
    assert.equal(visit.attempt(cmd,id).ok,false);
  const chosen=keep?target:pending.reroll;
  visit.run('lucky-break-choose',chosen.residentId);
  assert.deepEqual(visit.result.dejaVu.options,[other,chosen]);
  assert.equal(visit.result.currentRevision,1);
  assert.equal(visit.attempt('lucky-break',other.residentId).ok,false);
  visit.run('deja-vu-choose',chosen.residentId);
  assert.equal(visit.result.revisions.at(-1).residentId,chosen.residentId);
  assert.equal(visit.result.currentRevision,2);
  assert.equal(visit.game.state.players[0].inventory.length,1);
  visit.back();visit.back();
  assert.deepEqual(visit.result.luckyBreak.pending,pending);
  visit.back();
  assert.equal(visit.result.luckyBreak,undefined);
  visit.back();visit.run('duplicate-reroll');
  assert.deepEqual(visit.result.dejaVu.options,options);
  visit.run('lucky-break',other.residentId);
  assert.deepEqual(visit.result.luckyBreak.pending.reroll,pending.reroll);
});
test('Lucky Break · no third option, suppression and final selection preserve the allowance',()=>{
  const v=luckyVisit({extra:false}),id=v.result.dejaVu.options[0].residentId;
  assert.match(v.attempt('lucky-break',id).error,/No other eligible/);
  assert.equal(v.result.luckyBreak,undefined);
  v.run('deja-vu-choose',id);
  assert.equal(v.attempt('lucky-break',id).ok,false);
  const suppressed=luckyVisit({pair:false});
  suppressed.game.state.lingeringStatuses=[{id:'wave',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,
    targetPlayerId:'a',payload:{suppressedSystem:'perks'}}];
  assert.equal(suppressed.attempt('lucky-break','Pikachu').ok,false);
});
for(const keep of [true,false])test('Lucky Break · ordinary Route comparison and correction · keep original '+keep,()=>{
  const v=luckyVisit({pair:false});
  v.run('lucky-break','Pikachu');
  const pending=v.result.luckyBreak.pending;
  assert.equal(v.attempt('duplicate-reroll').ok,false);
  assert.equal(v.attempt('token-reroll').ok,false);
  assert.equal(require('../route-action-commands').execute(v.game,'actor',{command:'acquire',actionId:'action',playerId:'a',
    expectedVersion:v.game.version,requestId:'early'},'now').ok,false);
  const chosen=keep?pending.original:pending.reroll;
  v.run('lucky-break-choose',chosen.residentId);
  assert.equal(v.result.revisions.at(-1).residentId,chosen.residentId);
  assert.equal(v.result.currentRevision,keep?1:2);
  const next={...v.result,luckyBreak:null};
  const forged=structuredClone(v.game.state);
  delete resultOf({state:forged}).luckyBreak;
  assert.match(commands.snapshotConflict(v.game,forged),/server-owned/);
  const can=()=>require('../perk-lucky-break').available(v.game.state,next);
  assert.equal(can(),false);
  v.game.state.gym++;assert.ok(can());v.game.state.gym--;
  v.back();assert.deepEqual(v.result.luckyBreak.pending,pending);
  v.back();assert.equal(v.result.luckyBreak,undefined);
  v.run('lucky-break','Pikachu');
  assert.deepEqual(v.result.luckyBreak.pending,pending);
});
for(const pair of [true,false])test('Lucky Break · Infestation terminates the whole encounter, Safeguard and replay · pair '+pair,t=>{
  const v=luckyVisit({pair}),s=v.game.state,options=structuredClone(v.result.dejaVu);
  s.players.push({id:'b',inventory:[],balance:0});
  s.players[0].balance=2000;s.players[0].perks.push('Insurance Fraud');
  const runtime=require('../infestation-runtime'),hazard=runtime.establish(s,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'source'},'now');
  require('../token-control-effects').resolveSafeguard(s,{actorPlayerId:'a',targetPlayerId:'a'},{series:s.series,gym:s.gym,phase:'action',makeId:()=>'shield'});
  let draws=0;
  t.mock.method(runtime,'draw',()=>{draws++;return {kind:'infestation',id:hazard.id,category:'money'};});
  for(let i=0;i<2;i++){
    v.run('lucky-break',pair?options.options[i].residentId:'Pikachu');
    assert.equal(v.result.status,'lost');assert.equal(v.result.dejaVu,undefined);
    assert.ok(v.result.luckyBreak&&!v.result.luckyBreak.pending);
    assert.equal(v.game.state.players[0].balance,5000);
    assert.equal(v.game.state.players[1].balance,0);
    assert.equal(draws,1);
    v.back();assert.deepEqual(v.result.dejaVu,options);
    assert.equal(v.game.state.players[0].balance,2000);
    assert.equal(v.result.luckyBreak,undefined);
  }
});

test('Free Reroll opens the ordinary chain and whole-use undo restores a charge without inventory',()=>{
 const game=fixture(),perk=require('../perk-runtime');
 game.state.perkSystem={assignments:[{id:'free',playerId:'a',perkId:'reroll',status:'active'}]};
 const body={...input(),tokenId:perk.rerollKey};
 const run=(g,b)=>commands.execute(g,'actor',b,'now');
 assert.equal(commands.execute(game,'other',body,'now').ok,false);
 const declared=run(game,body);assert.ok(declared.ok,declared.error);
 assert.equal(perk.rerollRemaining(declared.game.state,'a'),2);
 assert.equal(run(declared.game,body).duplicate,true);
 assert.equal(resultOf(declared.game).currentRevision,1);
 const resolved=settle(JSON.parse(JSON.stringify(declared.game)));
 assert.equal(resultOf(resolved).currentRevision,2);
 const decision=resolved.undoFoundation.decisions.at(-1);
 const reversed=undo.execute(resolved,'host',{command:'undo-referee-use',decisionId:decision.id,requestId:'undo',expectedVersion:resolved.version},'later');
 assert.ok(reversed.ok,reversed.error);
 assert.equal(resultOf(reversed.game).currentRevision,1);
 assert.deepEqual(reversed.game.state.players[0].inventory,game.state.players[0].inventory);
 assert.equal(perk.rerollRemaining(reversed.game.state,'a'),3);
 let current=resolved;
 for(let i=1;i<=3;i++){
   const result=run(current,{...body,requestId:'free-'+i,expectedVersion:current.version});
   if(i===3){assert.equal(result.ok,false);break;}
   assert.ok(result.ok,result.error);current=settle(result.game);
 }
 assert.equal(perk.rerollRemaining(current.state,'a'),0);
 assert.equal(perk.rerollRemaining({...current.state,gym:2},'a'),3);
 assert.deepEqual(current.state.players[0].inventory,game.state.players[0].inventory);
});
