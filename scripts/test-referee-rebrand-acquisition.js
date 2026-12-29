"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const rebrand = require("../rebrand-acquisition.js");
// Retain experimental Class-adapter evidence separately from the default Token path.
const runtime = { ...rebrand, execute: (game, userId, command, now) => rebrand.execute(game, userId, command, now, require("../class-acquisition-prototype.js")) };
const effects = require("../token-control-effects.js");
function fixture() {
  const event = { id: "rebrand", status:'resolved', actorPlayerId: "a", payload: { tokenId: "rebrand", consumptionRecordId: "spent", targetPlayerId: "b" } };
  const game = { version: 1, members: [{ userId: "actor", role: "owner" }, { userId: "target", role: "player" }],
    refereeDeclarationReceipts: { rebrand: { identity: JSON.stringify(["rebrand", "spent", "a"]) } },
    state: { series: "Kanto", gym: 3, currentPhase: "shop", phaseState: { "Kanto:G3": { currentPhase: "shop", flowState: "shopping" } },
      players: [{ id: "a", siteUserId: "actor", trainerClass: "Sage", balance: 5000, inventory: [{ id: "reroll", type: "TOKEN", name: "Reroll Token", tokenDefinitionId: "reroll-token" }] },
        { id: "b", siteUserId: "target", trainerClass: "Youngster", balance: 5000, inventory: [] }], interactionEvents: [event], lingeringStatuses: [], log: [] } };
  return { game, event };
}
const command = (game, verb, extra = {}) => ({ command: verb, playerId: "a", sessionId: "rebrand:rebrand", requestId: `${verb}:${game.version}`, expectedVersion: game.version, ...extra });

test('Professor Starter Research offers Flock Bonus to the recipient of Rowlet; both choices can be undone',()=>{
 const f=fixture();require('./double-major-test-fixture')(f.game.state,'b','Birdkeeper');
 let game=rebrand.open(f.game,f.event).game;
 game=rebrand.execute(game,'actor',command(game,'roll')).game;
 game.state.classAcquisitions[0].rolls.at(-1).result='Professor';
 game.rebrandOrigins['rebrand:rebrand'].starterResearchSelection=['Rowlet','Charmander','Squirtle'];
 const lock=rebrand.execute(game,'actor',command(game,'lock'),'now');assert.ok(lock.ok,lock.error);
 game=lock.game;
 const parent=game.undoFoundation.decisions.at(-1).id;
 const [offer]=require('../acquisition-reward-choices').offers(game,'b',true);assert.equal(offer?.name,'Rowlet');
 const choice=require('../roster-commands').execute(game,'target',{command:offer.command,sourceId:offer.sourceId,pokemonId:offer.pokemonId,playerId:'b',choice:'take',requestId:'flock',expectedVersion:game.version},'now');
 assert.ok(choice.ok,choice.error);
 const undo=require('../undo-commands');
 game=JSON.parse(JSON.stringify(choice.game));
 for(const id of [game.undoFoundation.decisions.at(-1).id,parent]){
   const result=undo.execute(game,'actor',{command:'undo',requestId:'undo-'+id,decisionId:id,expectedVersion:game.version},'later');
   assert.ok(result.ok,result.error);game=result.game;
 }
 assert.equal(game.state.pokemonRecords?.length||0,0);
});

for(const name of require('../class-acquisition-obligations').noRewardClasses)test(`Production acquisition explicitly completes without rewards: ${name}`,()=>{
 const f=fixture();f.game.state.players[0].trainerClass='Firebreather';f.game.state.players[1].trainerClass='Engineer';
 let game=rebrand.open(f.game,f.event).game;game=rebrand.execute(game,'actor',command(game,'roll')).game;
 game.state.classAcquisitions[0].rolls.at(-1).result=name;const before=structuredClone(game),input=command(game,'lock');
 const result=rebrand.execute(game,'actor',input,'now');assert.equal(result.ok,true,result.error);
 assert.equal(result.outcome.status,'completed');assert.equal(result.game.state.classChangeRecords.at(-1).acquisition,'completed');
 assert.equal(result.game.state.classChangeRecords.at(-1).lossCleanup,'not-implemented');
 assert.deepEqual(result.game.state.classAcquisitions[0].requiredEffects,[]);
 assert.deepEqual(result.game.state.players.map(p=>[p.balance,p.inventory]),before.state.players.map(p=>[p.balance,p.inventory]));
 assert.equal(result.game.state.pokemonRecords,undefined);
 const saved=JSON.parse(JSON.stringify(result.game));assert.equal(rebrand.execute(saved,'actor',input).duplicate,true);
 assert.deepEqual(rebrand.reverse(saved,saved.rebrandUndo.at(-1).id).state,before.state);
});

for(const name of ['Firebreather','Engineer','Ninja','Birdkeeper','Parasol Lady','Gambler','Professor','Rocket Grunt'])test(`Production Rebrand enables ${name} automatic acquisition`,()=>{
 const f=fixture();let game=rebrand.open(f.game,f.event).game;game=rebrand.execute(game,'actor',command(game,'roll')).game;
 game.state.classAcquisitions[0].rolls.at(-1).result=name;
 if(name==='Professor'){
  const tax=require('../perk-tax-collector');
  game.state.players[0].perks=['Tax Collector'];tax.open(game.state);
  tax.current(game.state).marks.push({id:'starter-mark',playerId:'a',targetId:'b',status:'active'});
 }
 if(name==='Parasol Lady'){
  game.state.players[1].inventory.push({id:'existing-rain',type:'TM',name:'Rain Dance'});
  Object.assign(game.state.players[1],{perks:['Insurance Fraud'],balance:5000});
  game.state.lingeringStatuses.push({id:'orb',sourceEffectId:'original',actorPlayerId:'a',isCurse:true,type:'curse-toxic-orb',status:'active',series:game.state.series,gym:game.state.gym,durationGyms:2,targetPokemonName:'Castform',applicationScope:'globalSpecies',affectedRosterInstanceIds:['earlier']});
 }
 const before=structuredClone(game),input=command(game,'lock'),result=rebrand.execute(game,'actor',input,'now');
 assert.equal(result.ok,true,result.error);assert.equal(result.outcome.status,'completed');
 assert.equal(result.game.state.classChangeRecords.at(-1).acquisition,'completed');
 const saved=JSON.parse(JSON.stringify(result.game));assert.equal(rebrand.execute(saved,'actor',input).duplicate,true);
 if(name==='Professor'){
  assert.equal(saved.state.pokemonRecords.length,3);
  assert.ok(saved.state.pokemonRecords.every(p=>p.trainerId==='b'&&p.effectBuffs.length===1&&p.effectBuffs[0].amount===1));
  assert.deepEqual(saved.state.taxCollectorGyms,before.state.taxCollectorGyms);
  assert.deepEqual(saved.state.players.map(p=>p.balance),before.state.players.map(p=>p.balance));
  assert.equal((saved.state.moneyLedger||[]).some(e=>e.sourceType==='tax-collector'),false);
 }
 if(name==='Parasol Lady'){assert.equal(saved.state.players[1].balance,10000);assert.equal(saved.state.moneyLedger.find(r=>r.sourceType==='insurance-fraud').sourceEffectId,'original');}
 assert.ok(saved.state.players[1].inventory.length||saved.state.pokemonRecords?.length);
 assert.deepEqual(rebrand.reverse(saved,saved.rebrandUndo.at(-1).id).state,before.state);
});

test("Shared finalization rejects invalid acquisition completion without persisting replacement or partial rewards", () => {
  const f = fixture(); let game = rebrand.open(f.game, f.event).game;
  game = rebrand.execute(game, "actor", command(game, "roll")).game;
  const before = structuredClone(game);
  for (const status of ["completed", "invalid-status"]) {
    const broken = { obtain(next, target, session) {
      assert.equal(session.classInstanceId, target.trainerClassInstanceId, "new identity exists before rewards");
      target.balance += 1000;
      session.requiredEffects = [{ kind: "unfinished", status: "pending", ownerPlayerId: target.id }];
      session.status = status;
    } };
    const result = rebrand.execute(game, "actor", command(game, "lock"), "now", broken);
    assert.equal(result.ok, false); assert.deepEqual(game, before);
  }
});
test("Rebrand pool includes all 38 current Classes, excludes current/owned Classes and refuses unverified origins and locks", () => {
  const { game, event } = fixture(), before = structuredClone(game);
  assert.equal(runtime.classes.length, 38);
  assert.equal(runtime.eligible(game.state, "b").length, 36);
  assert.equal(runtime.eligible(game.state, "b").includes("Youngster"), false);
  assert.equal(runtime.eligible(game.state, "b").includes("Sage"), false);
  const opened = runtime.open(game, event, "now"); assert.deepEqual(game, before);
  assert.equal(runtime.open(opened.game, event).duplicate, true);
  delete game.refereeDeclarationReceipts;
  assert.throws(() => runtime.open(game, event), /verified/);
  const locked = fixture(); locked.game.state.players[1].trainerClass = "Painter";
  assert.throws(() => runtime.open(locked.game, locked.event), /Painter/);
});
test("Rebrand controller alone rolls, rerolls atomically with Payday, reloads, retries and reverses without duplicating resources", () => {
  const f = fixture(); effects.resolvePayday(f.game.state, { actorPlayerId: "b", targetPlayerId: "b", sourceEffectId: "fee" });
  let game = runtime.open(f.game, f.event).game;
  assert.equal(runtime.execute(game, "target", command(game, "roll", { playerId: "b" })).ok, false);
  assert.equal(runtime.execute(game, "actor", command(game, "lock")).ok, false);
  let result = runtime.execute(game, "actor", command(game, "roll")); assert.equal(result.ok, true, result.error); game = result.game;
  assert.equal(game.state.players[0].balance, 5000, "initial wheel is part of Rebrand, not a new activation");
  const input = command(game, "reroll", { tokenId: "reroll" }), before = structuredClone(game);
  result = runtime.execute(game, "actor", input); assert.equal(result.ok, true, result.error); game = JSON.parse(JSON.stringify(result.game));
  assert.equal(game.state.players[0].balance, 4000); assert.equal(game.state.players[1].balance, 6000);
  assert.equal(game.state.players[0].inventory.length, 0); assert.equal(game.state.tokenConsumptions.length, 1);
  assert.equal(runtime.execute(game, "actor", input).duplicate, true);
  assert.equal(game.state.classAcquisitions[0].rolls.length,1);
  assert.equal(runtime.execute(game,'actor',command(game,'lock')).ok,false);
  game=require('./referee-response-fixture').passAll(game);
  const activity=game.state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token');
  const settled=require('../referee-resolution-command').apply(game,{requestId:'settle',expectedVersion:game.version,activityId:activity.id,promptId:'event:'+activity.id,playerId:'a'});
  assert.equal(settled.ok,true,settled.error);game=settled.game;
  assert.equal(game.state.classAcquisitions[0].rolls.length,2);
  const replacement=game.state.classAcquisitions[0].rolls.at(-1).result;
  const undo=game.undoFoundation.decisions.at(-1);
  const undone=require('../undo-commands').execute(game,'actor',{command:'undo-referee-use',decisionId:undo.id,requestId:'undo-reroll',expectedVersion:game.version});
  assert.equal(undone.ok,true,undone.error);const reversed=undone.game;
  assert.deepEqual(reversed.state.classAcquisitions,before.state.classAcquisitions);
  assert.equal(reversed.state.players[0].inventory.filter(t=>t.id==='reroll').length,1);
  assert.equal(reversed.paydayPaymentReceipts.at(-1).status, "reversed");
  assert.equal(runtime.execute(reversed, "actor", input).duplicate, true);
  const replay=runtime.execute(reversed,'actor',command(reversed,'reroll',{tokenId:'reroll'}));assert.equal(replay.ok,true,replay.error);
  let replayGame=require('./referee-response-fixture').passAll(replay.game);
  const replayEvent=replayGame.state.interactionEvents.find(e=>e.status==='open'&&e.payload?.tokenId==='reroll-token');
  const replayResult=require('../referee-resolution-command').apply(replayGame,{requestId:'replay-resolve',expectedVersion:replayGame.version,activityId:replayEvent.id,promptId:'event:'+replayEvent.id,playerId:'a'});
  assert.equal(replayResult.ok,true,replayResult.error);assert.equal(replayResult.game.state.classAcquisitions[0].rolls.at(-1).result,replacement);
  const broke = structuredClone(before); broke.state.players[0].balance = 0;
  const snapshot = structuredClone(broke);
  assert.equal(runtime.execute(broke, "actor", command(broke, "reroll", { tokenId: "reroll" })).ok, false);
  assert.deepEqual(broke, snapshot);
});
test("Rebrand locks a fresh Class before on-obtain work, ends Class suppression and keeps unsupported grants pending", () => {
  const f = fixture(); effects.resolveColdWave(f.game.state, { targetPlayerId: "b", choiceKind: "class", sourceEffectId: "wave" });
  let game = runtime.open(f.game, f.event).game;
  game = runtime.execute(game, "actor", command(game, "roll")).game;
  // Isolate lock semantics with a trusted persisted wheel result, never a client field.
  game.state.classAcquisitions[0].rolls.at(-1).result = "Mystic";
  const result = runtime.execute(game, "actor", command(game, "lock")); assert.equal(result.ok, true, result.error);
  const state = result.game.state, session = state.classAcquisitions[0];
  assert.equal(state.players[1].trainerClass, "Mystic");
  assert.equal(state.classStateByPlayerId.b.classAge, 0);
  assert.equal(state.classStateByPlayerId.b.lifetimeGyms, 9);
  assert.equal(effects.playerSystemSuppressed(state, "b", "class"), false);
  assert.equal(session.status, "awaiting-on-obtain");
  assert.deepEqual(session.requiredEffects.map(e => e.kind), ["psychic-tm", "shrine-uses"]);
  assert.equal(state.interactionEvents[0].situation.actingPlayerId, "b");
  assert.equal(require("../interaction-situation-lifecycle.js").isBlocking(state.interactionEvents[0]), true);
  assert.equal(runtime.execute(result.game, "actor", command(result.game, "reroll", { tokenId: "reroll" })).ok, false);
  const tm = require("../shop-data.js").tmShopData.find(p => p.type === "Psychic");
  const choice = command(result.game, "choose-tm", { playerId: "b", productId: tm.id });
  assert.equal(runtime.execute(result.game, "actor", { ...choice, playerId: "a" }).ok, false);
  const completed = runtime.execute(JSON.parse(JSON.stringify(result.game)), "target", choice);
  assert.equal(completed.ok, true, completed.error);
  assert.equal(completed.outcome.status, "completed");
  assert.equal(completed.game.state.players[1].inventory[0].catalogId, tm.id);
  assert.equal(completed.game.state.classStateByPlayerId.b.shrineUses, 2);
  assert.equal(runtime.execute(completed.game, "target", choice).duplicate, true);
});
test("Rebrand fixed acquisition rewards apply after replacement and undo restores Class, reward and suppression", () => {
  const f = fixture(); effects.resolveColdWave(f.game.state, { targetPlayerId: "b", choiceKind: "class", sourceEffectId: "wave" });
  let game = runtime.open(f.game, f.event).game; game = runtime.execute(game, "actor", command(game, "roll")).game;
  game.state.classAcquisitions[0].rolls.at(-1).result = "Firebreather";
  const before = structuredClone(game.state), input = command(game, "lock"), result = runtime.execute(game, "actor", input);
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.players[1].inventory[0].name, "Will-o-Wisp");
  assert.equal(result.outcome.status, "completed");
  assert.equal(result.game.state.liveTable.currentPendingEventId, "");
  assert.equal(runtime.execute(result.game, "actor", input).duplicate, true);
  const reversed = runtime.reverse(result.game, result.game.rebrandUndo.at(-1).id);
  assert.deepEqual(reversed.state, before);
});

for(const name of ['Parasol Lady','Rich Kid','Ace Trainer','Guitarist','Gambler','Professor'])test('Rebrand acquisition resources: '+name,()=>{
 const f=fixture();
 if(name==='Parasol Lady')f.game.state.players[1].inventory.push({id:'existing-rain',type:'TM',name:'Rain Dance'});
 let game=runtime.open(f.game,f.event).game;game=runtime.execute(game,'actor',command(game,'roll')).game;
 game.state.classAcquisitions[0].rolls.at(-1).result=name;
 const before=structuredClone(game.state),input=command(game,'lock'),result=runtime.execute(game,'actor',input);
 assert.equal(result.ok,true,result.error);assert.equal(runtime.execute(result.game,'actor',input).duplicate,true);
 const p=result.game.state.players[1],classState=result.game.state.classStateByPlayerId.b;
 if(name==='Professor'){
  assert.equal(result.game.state.pokemonRecords.length,3);
  assert.ok(result.game.state.pokemonRecords.every(p=>p.effectBuffs[0].amount===1));
  assert.equal(result.outcome.status,'completed');
 }
 if(name==='Gambler'){
  assert.equal(p.inventory.length,5);assert.equal(new Set(p.inventory.map(i=>i.id)).size,5);
  assert.ok(p.inventory.every(i=>i.tokenDefinitionId==='reroll-token'&&i.sourceType==='class-acquisition'));
  assert.equal(result.outcome.status,'completed');
 }
 if(name==='Parasol Lady'){
  assert.equal(p.balance,7000);assert.equal(p.inventory.length,4);assert.equal(p.inventory.filter(i=>i.name==='Rain Dance').length,1);
  assert.equal(result.game.state.moneyLedger.length,1);assert.equal(result.game.state.moneyLedger[0].amount,2000);
  assert.equal(result.outcome.status,'completed');
  const award=result.game.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='forecast-partner');
  assert.equal(award.name,'Castform');assert.equal(award.trainerId,'b');assert.equal(award.routeEncounterMetadata,null);
  assert.equal(award.gameCornerMetadata.displayName,'Castform');
  assert.equal(award.temporarySpeciesOverlay,null);
  assert.ok(p.pokemonIds.includes(award.id));
  assert.equal(result.game.state.classAcquisitions[0].requiredEffects.find(e=>e.kind==='forecast-partner').status,'completed');
 }
 if(name==='Rich Kid'){assert.equal(classState.premiumSelectionCharges,2);assert.equal(result.outcome.status,'awaiting-on-obtain');}
 if(name==='Ace Trainer'){assert.equal(p.badgePoints,2);assert.equal(result.outcome.status,'awaiting-on-obtain');}
 if(name==='Guitarist'){
  const products=require('../shop-data.js').tmShopData;
  const invalid=products.find(p=>p.name==='Psychic');
  if(invalid)assert.equal(runtime.execute(result.game,'target',command(result.game,'choose-tm',{playerId:'b',productId:invalid.id})).ok,false);
  const product=products.find(p=>p.type==='Electric');
  const picked=runtime.execute(result.game,'target',command(result.game,'choose-tm',{playerId:'b',productId:product.id}));
  assert.equal(picked.ok,true,picked.error);assert.equal(picked.outcome.status,'completed');
  assert.equal(picked.game.state.classStateByPlayerId.b.guitaristSoundMove.name,product.name);
 }
 const reversed=runtime.reverse(result.game,result.game.rebrandUndo.at(-1).id);assert.deepEqual(reversed.state,before);
 if(name==='Professor'){
  const replay=runtime.execute(JSON.parse(JSON.stringify(reversed)),'actor',command(reversed,'lock',{requestId:'replay-lock'}));
  assert.equal(replay.ok,true,replay.error);
  assert.deepEqual(replay.game.state.pokemonRecords.map(p=>p.name),result.game.state.pokemonRecords.map(p=>p.name));
 }
});

test('Veteran rebuild uses exact owned Legacy records, preserves development, persists and reverses; Best Friend remains pending',()=>{
 const f=fixture();f.game.state.pokemonRecords=Array.from({length:10},(_,i)=>({id:'legacy-'+i,name:'Abra',trainerId:'b',rosterType:'Legacy',status:'Active',legacyPool:i<8?'battle-box':'inactive',level:5,customMoves:['Recover']}));
 f.game.state.pokemonRecords.push({id:'rival',name:'Abra',trainerId:'a',rosterType:'Legacy',status:'Active',legacyPool:'inactive'});
 let game=rebrand.open(f.game,f.event).game;game=rebrand.execute(game,'actor',command(game,'roll')).game;
 game.state.classAcquisitions[0].rolls.at(-1).result='Veteran';game=rebrand.execute(game,'actor',command(game,'lock')).game;
 const before=structuredClone(game),ids=Array.from({length:8},(_,i)=>'legacy-'+(i+2));
 const choose=command(game,'battle-box',{playerId:'b',pokemonIds:ids});
 assert.equal(rebrand.execute(game,'actor',{...choose,playerId:'a'}).ok,false);
 for(const bad of [[...ids.slice(1),'rival'],[...ids.slice(1),ids[1]],ids.slice(1)]){
  assert.equal(rebrand.execute(game,'target',{...choose,pokemonIds:bad}).ok,false);assert.deepEqual(game,before);
 }
 const result=rebrand.execute(JSON.parse(JSON.stringify(game)),'target',choose);assert.equal(result.ok,true,result.error);
 assert.equal(result.outcome.status,'awaiting-on-obtain','Best Friend acquisition is not silently skipped');
 const box=result.game.state.pokemonRecords.filter(p=>p.trainerId==='b'&&p.legacyPool==='battle-box');
 assert.deepEqual(box.map(p=>p.id).sort(),ids.sort());assert.ok(box.every(p=>p.level===5&&p.customMoves[0]==='Recover'));
 assert.equal(rebrand.execute(result.game,'target',choose).duplicate,true);
 assert.deepEqual(rebrand.reverse(result.game,result.game.rebrandUndo.at(-1).id).state,game.state);
 const declined=rebrand.execute(game,'target',command(game,'battle-box',{playerId:'b',skip:true}));
 assert.equal(declined.ok,true,declined.error);assert.deepEqual(declined.game.state.pokemonRecords,game.state.pokemonRecords);
});

for(const rebuildFirst of [false,true])test(`Production Veteran acquisition, owner privacy, retry, reload and undo; rebuild first ${rebuildFirst}`,()=>{
 const f=fixture();f.game.state.players[1].starterPokemonId='starter';
 f.game.state.pokemonRecords=[{id:'starter',name:'Bulbasaur',trainerId:'b',rosterType:'Active',status:'Active'}];
 let game=rebrand.open(f.game,f.event).game;game=rebrand.execute(game,'actor',command(game,'roll')).game;
 game.state.classAcquisitions[0].rolls.at(-1).result='Veteran';game=rebrand.execute(game,'actor',command(game,'lock'),'now').game;
 const view=require('../class-owner-choice-view');
 assert.equal(view.view(game,'actor').choices.length,0);
 const options=view.view(game,'target').choices[0].options;assert.ok(options.length);
 game.state.players[1].perks=['Insurance Fraud'];
 game.state.lingeringStatuses.push({id:'veteran-orb',sourceEffectId:'opponent-orb',actorPlayerId:'a',isCurse:true,type:'curse-toxic-orb',status:'active',series:game.state.series,gym:game.state.gym,durationGyms:2,targetPokemonName:options[0].name,applicationScope:'globalSpecies',affectedRosterInstanceIds:['earlier']});
 const before=structuredClone(game);
 assert.ok(options.every(p=>require('../team-form-rules').atOrBelow(p.tier,'Great')));
 const invalid=command(game,'choose-best-friend',{playerId:'b',speciesId:'mewtwo'});
 assert.equal(rebrand.execute(game,'target',invalid,'now').ok,false);assert.deepEqual(game,before);
 const steps=rebuildFirst?['battle-box','choose-best-friend']:['choose-best-friend','battle-box'];
 for(const verb of steps){
  const input=command(game,verb,{playerId:'b',...(verb==='battle-box'?{skip:true}:{speciesId:options[0].id})});
  assert.equal(rebrand.execute(game,'actor',input,'now').ok,false);
  const result=rebrand.execute(JSON.parse(JSON.stringify(game)),'target',input,'now');assert.equal(result.ok,true,result.error);game=result.game;
  assert.equal(rebrand.execute(game,'target',input,'now').duplicate,true);
 }
 assert.equal(game.state.classAcquisitions[0].status,'completed');assert.equal(game.state.pokemonRecords.length,2);
 assert.equal(game.state.players[1].starterPokemonId,'starter');
 assert.equal(game.state.classStateByPlayerId.b.bestFriendPokemonId,game.state.pokemonRecords[1].id);
 assert.ok(!game.state.pokemonRecords[1].appliedRosterCurseIds?.includes('veteran-orb'));
 assert.ok(!game.state.moneyLedger?.some(row=>row.sourceType==='insurance-fraud'));
 const replaced=structuredClone(game);require('../class-change').replace(replaced.state,'b','Sage',{sourceEventId:'replacement',phase:'shop',now:'later'});
 assert.deepEqual(replaced.state.pokemonRecords,game.state.pokemonRecords,'Best Friend remains owned after Class loss');
 for(let n=0;n<2;n++)game=rebrand.reverse(game,game.rebrandUndo.filter(d=>d.status==='available').at(-1).id);
 assert.deepEqual(game.state,before.state);
});

test('Veteran rebuild refuses committed and ambiguous Legacy identities without altering the game',()=>{
 const rebuild=require('../class-acquisition-legacy.js').rebuild;
 const game={state:{series:'Kanto',gym:1,players:[{id:'b'}],pokemonRecords:[{id:'one',trainerId:'b',rosterType:'Legacy',legacyPool:'battle-box',status:'Active',teamLocked:true}]}};
 const before=structuredClone(game);assert.throws(()=>rebuild(game,'b',[]),/committed/);assert.deepEqual(game,before);
 game.state.pokemonRecords[0].teamLocked=false;game.state.pokemonRecords.push({...game.state.pokemonRecords[0]});
 assert.throws(()=>rebuild(game,'b',['one']),/ambiguous/);
});

test('Veteran rebuild read model preserves ordering metadata, excludes sets and permits skipping damaged Legacy',()=>{
 const f=fixture();f.game.state.pokemonRecords=[{id:'one',trainerId:'b',name:'Abra',rosterType:'Legacy',status:'Active',legacyPool:'inactive',mvps:3,customMoves:['Recover']}];
 let game=rebrand.open(f.game,f.event).game;game=rebrand.execute(game,'actor',command(game,'roll')).game;
 game.state.classAcquisitions[0].rolls.at(-1).result='Veteran';game=rebrand.execute(game,'actor',command(game,'lock'),'now').game;
 const view=require('../class-owner-choice-view'),speciesId=view.view(game,'target').choices[0].options[0].id;
 game=rebrand.execute(game,'target',command(game,'choose-best-friend',{playerId:'b',speciesId}),'now').game;
 const choice=view.view(game,'target').choices[0];assert.equal(choice.incoming[0].mvps,3);assert.equal(choice.incoming[0].customMoves,undefined);
 game.state.pokemonRecords.push({...game.state.pokemonRecords[0]});
 assert.equal(view.view(game,'target').choices[0].blocked,true);
 const result=rebrand.execute(game,'target',command(game,'battle-box',{playerId:'b',skip:true}),'now');assert.equal(result.ok,true,result.error);assert.equal(result.outcome.status,'completed');
});

test('Family Archive offers Flock Bonus on Battle Box retrieval and keeps the choice private to the recipient',()=>{
 const f=fixture();f.game.state.pokemonRecords=[{id:'bird',name:'Pidgey',trainerId:'b',rosterType:'Legacy',status:'Active',legacyPool:'battle-box'}];
 require('./double-major-test-fixture')(f.game.state,'b','Birdkeeper');
 let g=rebrand.open(f.game,f.event).game;g=rebrand.execute(g,'actor',command(g,'roll')).game;
 g.state.classAcquisitions[0].rolls.at(-1).result='Winstrate Family';g=rebrand.execute(g,'actor',command(g,'lock')).game;
 g=rebrand.execute(g,'target',command(g,'archive-box',{playerId:'b',pokemonIds:[],outgoingIds:[]})).game;
 const offers=g=>require('../acquisition-reward-choices').offers(g,'b',true);assert.equal(offers(g).length,0);
 g=rebrand.execute(g,'target',command(g,'archive-roster',{playerId:'b',pokemonIds:['bird']})).game;
 const parent=g.undoFoundation.decisions.at(-1).id,[offer]=offers(g);assert.equal(offer?.pokemonId,'bird');
 const result=require('../roster-commands').execute(g,'target',{command:offer.command,sourceId:offer.sourceId,pokemonId:offer.pokemonId,playerId:'b',choice:'take',requestId:'take',expectedVersion:g.version},'now');
 assert.ok(result.ok,result.error);g=JSON.parse(JSON.stringify(result.game));
 for(const id of [g.undoFoundation.decisions.at(-1).id,parent]){
   const r=require('../undo-commands').execute(g,'actor',{command:'undo',decisionId:id,requestId:'undo-'+id,expectedVersion:g.version},'later');assert.ok(r.ok,r.error);g=r.game;
 }
 assert.deepEqual(g.state.pokemonRecords,f.game.state.pokemonRecords);
});
for(const [boxCount,inactiveCount] of [[8,4],[7,2],[0,1],[0,0]])test(`Family Archive ${boxCount} boxed / ${inactiveCount} inactive: ordered swaps, shortfalls, reload and undo`,()=>{
 const f=fixture();f.game.state.pokemonRecords=[...Array.from({length:boxCount},(_,i)=>({id:'box-'+i,name:'Abra',trainerId:'b',rosterType:'Legacy',status:'Active',legacyPool:'battle-box',customMoves:['Recover']})),...Array.from({length:inactiveCount},(_,i)=>({id:'in-'+i,name:'Mew',trainerId:'b',rosterType:'Legacy',status:'Active',legacyPool:'inactive',level:7}))];
 let game=rebrand.open(f.game,f.event).game;game=rebrand.execute(game,'actor',command(game,'roll')).game;game.state.classAcquisitions[0].rolls.at(-1).result='Winstrate Family';game=rebrand.execute(game,'actor',command(game,'lock')).game;
 const before=structuredClone(game),count=Math.min(3,inactiveCount),incoming=Array.from({length:count},(_,i)=>'in-'+i),outgoing=Array.from({length:Math.max(0,count-(8-boxCount))},(_,i)=>'box-'+i);
 const first=command(game,'archive-box',{playerId:'b',pokemonIds:incoming,outgoingIds:outgoing});
 assert.equal(rebrand.execute(game,'actor',{...first,playerId:'a'}).ok,false);
 assert.equal(rebrand.execute(game,'target',command(game,'archive-roster',{playerId:'b',pokemonIds:[]})).ok,false);
 if(count){assert.equal(rebrand.execute(game,'target',{...first,pokemonIds:incoming.slice(1)}).ok,false);assert.deepEqual(game,before);}
 let result=rebrand.execute(game,'target',first);assert.equal(result.ok,true,result.error);game=JSON.parse(JSON.stringify(result.game));assert.equal(rebrand.execute(game,'target',first).duplicate,true);
 const stepOne=structuredClone(game),box=game.state.pokemonRecords.filter(p=>p.legacyPool==='battle-box');assert.ok(box.length<=8);
 assert.ok(outgoing.every(id=>game.state.pokemonRecords.find(p=>p.id===id).legacyPool==='inactive'));
 assert.equal(game.state.classAcquisitions[0].requiredEffects[0].boxTransfer.unusedTransfers,3-count);
 const picked=box.slice(0,3).map(p=>p.id),second=command(game,'archive-roster',{playerId:'b',pokemonIds:picked});
 result=rebrand.execute(game,'target',second);assert.equal(result.ok,true,result.error);assert.equal(result.outcome.status,'completed');
 assert.equal(rebrand.execute(result.game,'target',second).duplicate,true);
 assert.equal(result.game.state.pokemonRecords.length,boxCount+inactiveCount);
 assert.deepEqual(result.game.state.players.map(p=>[p.balance,p.inventory]),before.state.players.map(p=>[p.balance,p.inventory]));
 for(const id of picked){const p=result.game.state.pokemonRecords.find(p=>p.id===id);assert.equal(p.rosterType,'Active');assert.equal(p.legacyPool,undefined);if(id.startsWith('box'))assert.deepEqual(p.customMoves,['Recover']);else assert.equal(p.level,7);}
 assert.equal(rebrand.execute(result.game,'target',command(result.game,'archive-roster',{playerId:'b',pokemonIds:[]})).ok,false);
 const undone=rebrand.reverse(result.game,result.game.rebrandUndo.at(-1).id);assert.deepEqual(undone.state,stepOne.state);
 const reverted=rebrand.reverse(undone,undone.rebrandUndo.filter(d=>d.status==='available').at(-1).id);assert.deepEqual(reverted.state,before.state);
});

test('Family Archive fills empty slots before swaps and cannot transfer committed or rival records',()=>{
 const legacy=require('../class-acquisition-legacy.js'),game={state:{series:'Kanto',gym:1,players:[{id:'b'}],pokemonRecords:[
 {id:'in',trainerId:'b',rosterType:'Legacy',status:'Active',legacyPool:'inactive'},
 {id:'box',trainerId:'b',rosterType:'Legacy',status:'Active',legacyPool:'battle-box'},
 {id:'locked',trainerId:'b',rosterType:'Legacy',status:'Active',legacyPool:'inactive',teamLocked:true},
 {id:'rival',trainerId:'a',rosterType:'Legacy',status:'Active',legacyPool:'inactive'}]}};
 const before=structuredClone(game);
 for(const [incoming,outgoing] of [[['in'],['box']],[['locked'],[]],[['rival'],[]],[['in','in'],[]]]){assert.throws(()=>legacy.archiveIntoBox(game,'b',incoming,outgoing));assert.deepEqual(game,before);}
 legacy.archiveIntoBox(game,'b',['in'],[]);assert.equal(game.state.pokemonRecords[0].legacyPool,'battle-box');
 assert.throws(()=>legacy.archiveIntoRoster(game,'b',[]),/Choose three/);
 legacy.archiveIntoRoster(game,'b',['in','box']);assert.equal(game.state.pokemonRecords[0].rosterType,'Active');
});

for (const className of ["Painter"]) {
 test("Painter acquisition completes as one atomic bundle: " + className, () => {
  const f = fixture();
  effects.resolveColdWave(f.game.state, { targetPlayerId: "b", choiceKind: "class", sourceEffectId: "wave" });
  let game = rebrand.open(f.game, f.event).game;
  game = rebrand.execute(game, "actor", command(game, "roll")).game;
  game.state.classAcquisitions[0].rolls.at(-1).result = className;
  const before = structuredClone(game), input = command(game, "lock");
  assert.equal(rebrand.execute(game, "target", { ...input, playerId: "b" }).ok, false);
  const result = rebrand.execute(game, "actor", input);
  assert.equal(result.ok, true, result.error);
  game = JSON.parse(JSON.stringify(result.game));
  assert.equal(game.state.players[1].trainerClass, className);
  assert.equal(game.state.players[1].inventory.length, 10);assert.equal(game.state.pokemonRecords.length,1);assert.ok(game.state.classStateByPlayerId.b.classLock);
  assert.equal(game.state.classStateByPlayerId.b.classAge, 0);
  assert.equal(effects.playerSystemSuppressed(game.state, "b", "class"), false);
  assert.equal(game.state.classAcquisitions[0].status, "completed");
  assert.equal(game.state.liveTable.currentPendingEventId, "");
  assert.equal(require("../interaction-situation-lifecycle.js").isBlocking(game.state.interactionEvents[0]), false);
  assert.equal(game.state.classChangeRecords[0].acquisition, "completed");
  assert.equal(game.state.classChangeRecords[0].ownerMilestone, "classes");
  assert.equal(rebrand.execute(game, "actor", input).duplicate, true);
  assert.equal(game.state.classChangeRecords.length, 1);
  assert.equal(rebrand.execute(game, "target", command(game, "choose-tm", { playerId: "b" })).ok, false);
  assert.deepEqual(rebrand.reverse(game, game.rebrandUndo.at(-1).id).state, before.state);
 });
}

test('Rebrand host undo refunds a paid reroll exactly once and rejects changed resources', () => {
 const f=fixture();effects.resolvePayday(f.game.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'});
 let game=rebrand.open(f.game,f.event).game;
 game=rebrand.execute(game,'actor',command(game,'roll')).game;
 game=rebrand.execute(game,'actor',command(game,'reroll',{tokenId:'reroll'})).game;
 game=require('./referee-response-fixture').passAll(game);
 const event=game.state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token');
 const resolved=require('../referee-resolution-command').apply(game,{requestId:'settle-undo',expectedVersion:game.version,activityId:event.id,promptId:'event:'+event.id,playerId:'a'});
 assert.equal(resolved.ok,true,resolved.error);game=resolved.game;
 const undo=require('../undo-commands.js'),decisionId=game.undoFoundation.decisions.at(-1).id;
 const input={command:'undo-referee-use',decisionId,requestId:'refund-reroll',expectedVersion:game.version};
 assert.equal(undo.execute(game,'target',input,'now').ok,false);
 const changed=structuredClone(game);changed.state.players[0].balance++;
 assert.equal(undo.execute(changed,'actor',input,'now').ok,false);
 const result=undo.execute(game,'actor',input,'now');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.players[0].balance,5000);
 assert.equal(result.game.state.players[1].balance,5000);
 assert.equal(result.game.state.players[0].inventory.filter(i=>i.id==='reroll').length,1);
 assert.equal(result.game.paydayPaymentReceipts.at(-1).status,'reversed');
 assert.equal(undo.execute(result.game,'actor',input,'now').duplicate,true);
});

test('Rebrand confirmation shares wheel target legality before resource consumption', () => {
 const {game}=fixture(),state=game.state,definition=require('../token-effect-contract.js').definitionFor('rebrand');
 const validate=targetPlayerId=>require('../token-declaration-legality.js').validate(state,{payload:{declaringPlayerId:'a'}},definition,{targetPlayerId});
 assert.equal(validate('b').ok,true);
 assert.equal(validate('a').ok,false);
 state.players[1].trainerClass='Painter';assert.equal(validate('b').ok,false);
 state.classStateByPlayerId={b:{classLock:{status:'expired'}}};assert.equal(validate('b').ok,true);
 state.classStateByPlayerId.b.classLock.status='active';assert.equal(validate('b').ok,false);
 state.classStateByPlayerId.b.classLock.status='expired';
 state.players.push({...state.players[1]});assert.equal(validate('b').ok,false);
 state.players.pop();
 for(const [i,name] of rebrand.classes.entries())state.players.push({id:'occupied-'+i,trainerClass:name});
 assert.equal(validate('b').ok,false);
});

test('Rebrand root resolves into one authoritative wheel with replay-safe handoff', () => {
 const f=require('./referee-response-fixture.js');let game=f.undeclaredFixture();
 const root=game.state.interactionEvents[0];root.targetPlayerId='b';
 Object.assign(root.payload,{tokenId:'rebrand',tokenName:'Rebrand',targetPlayerId:'b',speciesName:''});
 Object.assign(game.state.tokenConsumptions[0],{tokenDefinitionId:'rebrand'});
 Object.assign(game.state.tokenConsumptions[0].inventoryItem,{tokenDefinitionId:'rebrand',name:'Rebrand'});
 game.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root','spent-root','a'])}};
 game.state.players[0].trainerClass='Sage';game.state.players[1].trainerClass='Youngster';
 game=f.passAll(game);
 const input={requestId:'resolve-rebrand',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version};
 const result=require('../referee-resolution-command.js').apply(game,input);
 assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.classAcquisitions.length,1);
 assert.equal(result.game.state.liveTable.currentPendingEventId,'rebrand:root');
 assert.equal(result.game.state.classAcquisitions[0].status,'awaiting-roll');
 assert.equal(require('../referee-resolution-command.js').apply(result.game,input).duplicate,true);
 assert.equal(require('../referee-resolution-undo.js').reason(result.game,result.game.undoFoundation.decisions.at(-1)),'');
});

for(const name of ['Immunity','Teleport','Smokescreen']) test('Rebrand response compatibility: '+name,t=>{
 const f=require('./referee-response-fixture.js');let game=f.undeclaredFixture();
 const event=game.state.interactionEvents[0];event.targetPlayerId='b';
 Object.assign(event.payload,{tokenId:'rebrand',tokenName:'Rebrand',targetPlayerId:'b',speciesName:''});
 game.state.tokenConsumptions[0].tokenDefinitionId='rebrand';Object.assign(game.state.tokenConsumptions[0].inventoryItem,{tokenDefinitionId:'rebrand',name:'Rebrand'});
 game.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root','spent-root','a'])}};
 game.state.currentPhase='shop';game.state.phaseState={'Kanto:G1':{currentPhase:'shop',flowState:'shopping'}};event.phase='shop';
 const tokenId=name.toLowerCase();game.state.players[1].inventory.push({id:'reaction',name,type:'TOKEN',tokenDefinitionId:tokenId});
 if(tokenId==='smokescreen')t.mock.method(require('node:crypto'),'randomInt',()=>2);
 let result=require('../referee-response-command.js').apply(game,{requestId:'react',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'reaction',expectedVersion:game.version});
 assert.equal(result.ok,true,result.error);game=f.passAll(result.game);
 result=require('../referee-response-resolution.js').apply(game,{requestId:'resolve-react',activityId:'root',promptId:'response:referee-response:react',playerId:'b',expectedVersion:game.version});
 assert.equal(result.ok,true,result.error);game=JSON.parse(JSON.stringify(result.game));
 assert.equal((game.state.classAcquisitions||[]).length,0);
 if(tokenId==='immunity'){assert.equal(game.state.interactionEvents[0].resolution,'negated');return;}
 if(tokenId==='teleport'){
  game.state.gym=2;game.state.phaseState['Kanto:G2']={currentPhase:'shop',flowState:'shopping'};
  require('../referee-teleport.js').settle(game,require('../referee-lifecycle.js').settle(game.state));
  assert.equal(game.state.interactionEvents[0].payload.teleportReturn,true);
 }
 if(tokenId==='smokescreen')assert.equal(game.state.interactionEvents[0].payload.targetPlayerId,'c');
 game=f.passAll(game);const current=game.state.interactionEvents[0];
 result=require('../referee-resolution-command.js').apply(game,{requestId:'finish',activityId:current.id,promptId:'event:'+current.id,playerId:'a',expectedVersion:game.version});
 assert.equal(result.ok,true,result.error);assert.equal(result.game.state.classAcquisitions.length,1);
});

for(const counter of [false,true])test('Rebrand Reroll Immunity '+(counter?'with Counterspell':'negation')+' returns to the unchanged Class choice',()=>{
 const f=fixture();f.game.state.players[1].inventory.push({id:'immunity',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
 f.game.state.players[0].inventory.push({id:'counter',name:'Counterspell',type:'TOKEN',tokenDefinitionId:'counterspell'});
 let game=rebrand.open(f.game,f.event).game;game=rebrand.execute(game,'actor',command(game,'roll')).game;
 const original=structuredClone(game.state.classAcquisitions[0].rolls);
 game=rebrand.execute(game,'actor',command(game,'reroll',{tokenId:'reroll'})).game;
 const id=game.state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token').id,priority=require('../referee-priority');
 function respond(playerId,inventoryRecordId){
  for(let i=0;i<5;i++){
   const e=game.state.interactionEvents.find(e=>e.id===id),step=priority.currentInteractionPromptStep(e),turn=priority.ensureInteractionPromptPriority(e,step,game.state);
   const input={requestId:'response-'+game.version,expectedVersion:game.version,activityId:id,promptId:step.id,playerId:turn.currentPriorityPlayerId};
   const result=turn.currentPriorityPlayerId===playerId?require('../referee-response-command').apply(game,{...input,inventoryRecordId}):require('../referee-pass-command').apply(game,input);
   assert.equal(result.ok,true,result.error);game=result.game;if(turn.currentPriorityPlayerId===playerId)return;
  }throw Error('No response turn');
 }
 respond('b','immunity');if(counter)respond('a','counter');
 game=JSON.parse(JSON.stringify(game));
 for(let i=0;i<6&&game.state.interactionEvents.find(e=>e.id===id).status==='open';i++){
  game=require('./referee-response-fixture').passAll(game);
  const result=require('../referee-auto-resolution').advance(game,id);assert.equal(result.error,undefined,result.error);game=result.game;
 }
 assert.equal(game.state.interactionEvents.find(e=>e.id===id).resolution,'negated');
 assert.deepEqual(game.state.classAcquisitions[0].rolls,original);
 assert.equal(game.postRollWindows[0].status,'decision');
 assert.equal(game.state.tokenConsumptions.find(c=>c.tokenId==='reroll').status,counter?'restored-cooldown':'consumed');
 const lock=rebrand.execute(game,'actor',command(game,'lock'));assert.equal(lock.ok,true,lock.error);
 assert.equal(lock.game.state.players[1].trainerClass,original[0].result);
});

for (const name of ['Mystic','Blackbelt','Ruin Maniac','Guitarist']) test(`Production Rebrand ${name}: recipient choice survives reload and undo`,()=>{
 const f=fixture();let game=rebrand.open(f.game,f.event).game;
 game=rebrand.execute(game,'actor',command(game,'roll')).game;
 game.state.classAcquisitions[0].rolls.at(-1).result=name;
 const locked=rebrand.execute(game,'actor',command(game,'lock'),'now');assert.equal(locked.ok,true,locked.error);
 const pending=JSON.parse(JSON.stringify(locked.game)),session=pending.state.classAcquisitions[0];
 assert.equal(session.status,'awaiting-on-obtain');
 const task=session.requiredEffects.find(t=>t.status==='pending');assert.ok(task.options.length);
 const input=command(pending,'choose-tm',{playerId:'b',productId:task.options[0].id});
 assert.equal(rebrand.execute(pending,'actor',input,'now').ok,false);
 assert.equal(rebrand.execute(pending,'target',{...input,productId:'invalid'},'now').ok,false);
 const choice=rebrand.execute(pending,'target',input,'now');assert.equal(choice.ok,true,choice.error);
 assert.equal(choice.game.state.players[1].inventory.length,1);
 assert.equal(choice.game.state.classAcquisitions[0].status,'completed');
 assert.equal(rebrand.execute(choice.game,'target',input,'later').duplicate,true);
 const undone=rebrand.reverse(choice.game,choice.game.rebrandUndo.at(-1).id);
 assert.deepEqual(undone.state,pending.state);
});

for(const stance of ['Snowboarder','Skier'])test('Owner chooses '+stance+' without a swap, response or reward and host undo reopens the choice',()=>{
 const f=fixture();
 let game=rebrand.open(f.game,f.event).game;
 game=rebrand.execute(game,'actor',command(game,'roll')).game;
 game.state.classAcquisitions[0].rolls.at(-1).result='Snowboarder Skier';
 const locked=rebrand.execute(game,'actor',command(game,'lock'),'now');
 assert.ok(locked.ok,locked.error);
 game=locked.game;
 assert.equal(game.state.classAcquisitions[0].status,'awaiting-on-obtain');
 const input=command(game,'choose-stance',{playerId:'b',stance});
 assert.equal(rebrand.execute(game,'actor',input,'now').ok,false);
 assert.equal(rebrand.execute(game,'target',{...input,stance:'other'},'now').ok,false);
 const chosen=rebrand.execute(game,'target',input,'now');
 assert.ok(chosen.ok,chosen.error);
 const saved=JSON.parse(JSON.stringify(chosen.game));
 assert.deepEqual(saved.state.classStateByPlayerId.b,{...game.state.classStateByPlayerId.b,stance});
 assert.deepEqual(saved.state.players,game.state.players);
 assert.deepEqual(saved.state.interactionEvents.map(e=>e.id),game.state.interactionEvents.map(e=>e.id));
 assert.ok(!saved.state.interactionEvents.some(e=>e.status==='open'));
 assert.equal(saved.state.classAcquisitions[0].status,'completed');
 assert.equal(rebrand.execute(saved,'target',input,'later').duplicate,true);
 assert.equal(rebrand.execute(saved,'target',command(saved,'choose-stance',{playerId:'b',stance})).ok,false);
 assert.deepEqual(rebrand.reverse(saved,saved.rebrandUndo.at(-1).id).state,game.state);
 const forged=structuredClone(saved.state);
 forged.classStateByPlayerId.b.stance=stance==='Skier'?'Snowboarder':'Skier';
 assert.match(require('../rebrand-save-guard').snapshotConflict(saved,forged),/Stance/);
 const later=structuredClone(saved.state);
 later.players=later.players.filter(p=>p.id==='b');
 later.gym++;
 later.currentPhase='start';
 later.phaseState['Kanto:G4']={currentPhase:'start'};
 const next=require('../class-lifecycle').beginGym(later,'next');
 assert.equal(next.classStateByPlayerId.b.stance,stance);
 next.classStateByPlayerId.b.frostCounters={a:2};
 require('../class-change').replace(next,'b','Mechanic',{sourceEventId:'replace',phase:'shop',now:'later'});
 assert.equal(next.classStateByPlayerId.b.stance,undefined);
 assert.equal(next.classStateByPlayerId.b.frostCounters,undefined);
});

test('Youngster initial Partner ignores fielding limits, preserves exact provenance and reverses through Rebrand',()=>{
 const f=fixture();f.game.state.gym=1;f.game.state.phaseState={'Kanto:G1':{currentPhase:'shop',flowState:'shopping'}};
 f.game.state.players[1].badgePoints=0;f.game.state.players[1].trainerClass='Ranger';
 let game=rebrand.open(f.game,f.event).game;game=rebrand.execute(game,'actor',command(game,'roll')).game;
 game.state.classAcquisitions[0].rolls.at(-1).result='Youngster';
 const locked=rebrand.execute(game,'actor',command(game,'lock'),'now');assert.equal(locked.ok,true,locked.error);game=locked.game;
 const chosen=require('../class-partner-acquisition').options().find(p=>p.tier==='Master Elite');assert.ok(chosen);
 game.state.pokemonRecords=[{id:'existing',name:chosen.name,trainerId:'b',rosterType:'Active',status:'Active'}];
 game.state.lingeringStatuses.push({id:'ban',type:'ban',speciesName:chosen.name,status:'active'},{id:'restrict',type:'restrict',speciesName:chosen.name,status:'active'});
 Object.assign(game.state.players[1],{balance:500,perks:['Insurance Fraud']});
 game.state.lingeringStatuses.push({id:'orb',sourceEffectId:'original',actorPlayerId:'a',isCurse:true,type:'curse-toxic-orb',status:'active',series:game.state.series,gym:game.state.gym,durationGyms:2,targetPokemonName:chosen.name,applicationScope:'globalSpecies',affectedRosterInstanceIds:['existing']});
 const before=structuredClone(game),input=command(game,'choose-partner',{playerId:'b',speciesId:chosen.id});
 assert.equal(rebrand.execute(game,'actor',input,'now').ok,false);
 assert.equal(rebrand.execute(game,'target',{...input,speciesId:'not-a-species'},'now').ok,false);
 const result=rebrand.execute(game,'target',input,'now');assert.equal(result.ok,true,result.error);
 const saved=JSON.parse(JSON.stringify(result.game)),id=saved.state.classStateByPlayerId.b.partnerPokemonId;
 assert.equal(saved.state.players[1].balance,3500);assert.equal(saved.state.moneyLedger[0].sourceEffectId,'original');
 assert.notEqual(id,'existing');assert.equal(saved.state.pokemonRecords.length,2);
 assert.equal(saved.state.pokemonRecords.find(p=>p.id===id).name,chosen.name);
 assert.equal(saved.state.players[1].badgePoints,0);assert.deepEqual(saved.state.lingeringStatuses,before.state.lingeringStatuses);
 assert.equal(rebrand.execute(saved,'target',input,'later').duplicate,true);
 assert.deepEqual(rebrand.reverse(saved,saved.rebrandUndo.at(-1).id).state,before.state);
});

for(const banned of [false,true])test(`Ace Trainer ordered Unban and recruit, shortfall=${!banned}, source undo`,()=>{
 const f=fixture();f.game.state.players[1].badgePoints=0;
 f.game.state.globalPokemonRules=banned?{abra:{name:'Abra',status:'Banned'}}:{};
 let game=rebrand.open(f.game,f.event).game;game=rebrand.execute(game,'actor',command(game,'roll')).game;
 game.state.classAcquisitions[0].rolls.at(-1).result='Ace Trainer';
 let r=rebrand.execute(game,'actor',command(game,'lock'),'now');assert.equal(r.ok,true,r.error);game=r.game;
 assert.equal(game.state.players[1].badgePoints,2);
 assert.equal(rebrand.execute(game,'target',command(game,'ace-recruit',{playerId:'b',speciesId:'abra'}),'now').ok,false);
 const before=structuredClone(game);
 r=rebrand.execute(game,'target',command(game,'ace-unban',{playerId:'b',speciesId:banned?'abra':''}),'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));
 if(banned)assert.equal(game.state.globalPokemonRules.abra.status,'Unbanned');
 assert.ok(!game.state.lingeringStatuses.some(s=>s.type==='unban-protection'));
 const options=require('../class-ace-acquisition').options(game.state,'b','higher-tier-pokemon');assert.ok(options.length);
 const forms=require('../team-form-rules');assert.ok(options.every(p=>forms.tierIndex(p.tier)===forms.tierIndex(forms.personalNaturalTier(game.state,'b'))+1));
 const input=command(game,'ace-recruit',{playerId:'b',speciesId:options[0].id});
 r=rebrand.execute(game,'target',input,'now');assert.equal(r.ok,true,r.error);assert.equal(r.outcome.status,'completed');
 assert.equal(rebrand.execute(r.game,'target',input,'later').duplicate,true);
 assert.equal(r.game.state.pokemonRecords.length,1);
 game=rebrand.reverse(r.game,r.game.rebrandUndo.at(-1).id);
 game=rebrand.reverse(game,game.rebrandUndo.filter(d=>d.status==='available').at(-1).id);assert.deepEqual(game.state,before.state);
});

test('Rich Kid acquisition fills a separate tiered stable and source undo restores it',()=>{
 const f=fixture();let game=rebrand.open(f.game,f.event).game;game=rebrand.execute(game,'actor',command(game,'roll')).game;
 game.state.classAcquisitions[0].rolls.at(-1).result='Rich Kid';const locked=rebrand.execute(game,'actor',command(game,'lock'),'now');assert.equal(locked.ok,true,locked.error);game=locked.game;
 const before=structuredClone(game),tiers=require('../team-form-rules').tiers;
 for(const tier of tiers){
  const task=game.state.classAcquisitions[0].requiredEffects.find(t=>t.kind==='rental-stable');
  const view=require('../class-rental-acquisition').options(game.state,task);assert.equal(view.tier,tier);assert.ok(view.options.length);
  const input=command(game,'choose-rental',{playerId:'b',speciesId:view.options[0].id});
  assert.equal(rebrand.execute(game,'actor',input,'now').ok,false);
  assert.equal(rebrand.execute(game,'target',{...input,speciesId:'invalid'},'now').ok,false);
  const result=rebrand.execute(game,'target',input,'now');assert.equal(result.ok,true,result.error);game=JSON.parse(JSON.stringify(result.game));assert.equal(rebrand.execute(game,'target',input,'later').duplicate,true);
 }
 assert.equal(game.state.classAcquisitions[0].status,'completed');
 assert.equal(game.state.classStateByPlayerId.b.rentalStable.length,tiers.length);
 assert.deepEqual(game.state.pokemonRecords,before.state.pokemonRecords);
 const replaced=structuredClone(game.state);require('../class-change').replace(replaced,'b','Sage',{sourceEventId:'loss',phase:'shop',now:'later'});assert.equal(replaced.classStateByPlayerId.b.rentalStable,undefined);assert.deepEqual(replaced.pokemonRecords,game.state.pokemonRecords);
 for(let n=0;n<tiers.length;n++)game=rebrand.reverse(game,game.rebrandUndo.filter(d=>d.status==='available').at(-1).id);
 assert.deepEqual(game.state,before.state);
});

for(const source of ['token','victory-road'])test('Insurance Fraud pays on the forced Class lock for '+source,()=>{
 const {game,event}=fixture();
 for(const p of game.state.players)p.perks=['Insurance Fraud'];
 let opened;
 if(source==='victory-road'){
   Object.assign(event,{sourceType:'victory-road-hostile',payload:{rewardRollId:'wheel'}});
   game.victoryRoad={rolls:[{id:'wheel',sliceId:'rebrand',rewardStatus:'completed'}]};
   rebrand.openVictoryRoad(game,event,[{playerId:'b'}],'now');opened=game;
 }else opened=rebrand.open(game,event).game;
 const sessionId=opened.state.classAcquisitions[0].id;
 const rolled=rebrand.execute(opened,'actor',command(opened,'roll',{sessionId})).game;
 assert.ok(!(rolled.state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));
 rolled.state.classAcquisitions[0].rolls.at(-1).result='Fisherman';
 const input=command(rolled,'lock',{sessionId}),locked=rebrand.execute(rolled,'actor',input,'now');
 assert.ok(locked.ok,locked.error);const saved=JSON.parse(JSON.stringify(locked.game));
 assert.deepEqual(saved.state.players.map(p=>p.balance),[5000,8000]);
 assert.deepEqual(saved.state.moneyLedger.filter(r=>r.sourceType==='insurance-fraud').map(r=>[r.playerId,r.amount,r.sourceEffectId]),[['b',3000,event.id]]);
 assert.equal(rebrand.execute(saved,'actor',input).duplicate,true);
 const restored=rebrand.reverse(saved,saved.rebrandUndo.at(-1).id);
 assert.deepEqual(restored.state,rolled.state);
});
