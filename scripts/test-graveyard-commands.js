'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const commands=require('../graveyard-commands.js'),timing=require('../provisional-declaration-runtime.js'),undo=require('../undo-commands.js');
function fixture(){const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',name:'A',siteUserId:'actor'}],log:[],actionServiceSessions:[]}};timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];return g;}
const cmd=g=>({command:'start',playerId:'a',requestId:'start'+g.version,expectedVersion:g.version});
function reserve(g){return timing.reserveDestination(g.state,{playerId:'a',locationId:'graveyard',serviceId:'graveyard-visit',actionNumber:1,requestId:'reserve'},'now');}

test('Graveyard License boosts value before Rite brackets, preserves four offers through undo and blocks next Gym',()=>{
 const g=fixture();g.state.players[0].perks=[];
 g.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'graveyard',series:'Kanto',gym:3,status:'active'}];
 g.state.pokemonRecords=Array.from({length:4},(_,i)=>({id:'p'+i,name:'Rotom-Wash',currentSpecies:'Rotom-Wash',trainerId:'a',status:'Active',rosterType:'Active',log:[]}));
 g.state.players[0].pokemonIds=g.state.pokemonRecords.map(p=>p.id);g.state.players[0].pokemon=g.state.pokemonRecords.map(p=>p.name);
 reserve(g);let game=commands.execute(g,'actor',cmd(g),'now').game;
 assert.equal(game.state.actionServiceSessions[0].graveyardLicense,true);
 const forged=structuredClone(game.state);forged.actionServiceSessions[0].graveyardLicense=false;assert.ok(commands.snapshotConflict(game,forged));
 const sacrifice=()=>({command:'sacrifice',playerId:'a',pokemonIds:['p0','p1','p2'],requestId:'sacrifice'+game.version,expectedVersion:game.version});
 let r=commands.execute(game,'actor',sacrifice(),'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));
 const session=game.state.actionServiceSessions[0];assert.equal(session.destroyValue,13125);assert.equal(session.rites.length,2);
 assert.ok(session.sacrifices.every(p=>p.value===4375));assert.ok(session.rites.every(rite=>rite.options.length===4));
 const replay=Object.values(game.graveyardSacrificeReplay)[0];assert.deepEqual(JSON.parse(replay.fingerprint).at(-1),[75,21]);
 const offers=session.rites.map(rite=>rite.options),d=game.undoFoundation.decisions.at(-1);
 r=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo-license',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);game=r.game;
 assert.ok(game.state.pokemonRecords.every(p=>p.status==='Active'));
 r=commands.execute(game,'actor',sacrifice(),'now');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.actionServiceSessions[0].rites.map(rite=>rite.options),offers);
 const blocked=structuredClone(g);blocked.state.gym=4;assert.match(commands.execute(blocked,'actor',cmd(blocked),'later').error,/unavailable this Gym/);
});
test('Graveyard start requires actor and reservation, spends once, persists and supports host Action refund',()=>{
 let g=fixture();assert.equal(commands.execute(g,'actor',cmd(g),'now').status,409);assert.equal(reserve(g).ok,true);
 assert.equal(commands.execute(g,'host',cmd(g),'now').status,403);
 const c=cmd(g);let r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(commands.execute(g,'actor',c,'now').duplicate,true);assert.equal(timing.actionUsed(timing.actionGymState(g.state),'a',g.state),1);
 assert.equal(g.state.actionServiceSessions[0].sacrificeLocked,false);assert.equal(g.state.actionServiceSessions[0].serverOwned,true);
 const d=g.undoFoundation.decisions[0];r=undo.execute(JSON.parse(JSON.stringify(g)),'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);
 assert.equal(timing.actionUsed(timing.actionGymState(r.game.state),'a',r.game.state),0);assert.equal(r.game.state.actionServiceSessions.length,0);
 assert.equal(reserve(r.game).ok,true);assert.equal(commands.execute(r.game,'actor',cmd(r.game),'later').ok,true);
});
test('Graveyard rejects fabricated starts, completion/accounting edits and undo after sacrifice',()=>{
 const g=fixture();reserve(g);const started=commands.execute(g,'actor',cmd(g),'now').game;
 for(const mutate of [s=>s.actionServiceSessions[0].status='completed',s=>timing.actionGymState(s).playerVisits.a=[],s=>s.actionServiceSessions[0].serverOwned=false]){const s=structuredClone(started.state);mutate(s);assert.ok(commands.snapshotConflict(started,s));}
 assert.ok(commands.snapshotConflict(g,started.state));
 const changed=structuredClone(started);changed.state.actionServiceSessions[0].sacrificeLocked=true;
 const d=changed.undoFoundation.decisions[0];assert.equal(undo.execute(changed,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:changed.version},'later').status,409);
});

test('Sacrifices use server tier values, retain Rite offers after undo, and cannot be forged',()=>{
 const g=fixture();g.state.pokemonRecords=Array.from({length:4},(_,i)=>({id:'p'+i,name:'Rotom-Wash',currentSpecies:'Rotom-Wash',trainerId:'a',status:'Active',rosterType:'Active',log:[]}));g.state.players[0].pokemonIds=g.state.pokemonRecords.map(p=>p.id);g.state.players[0].pokemon=g.state.pokemonRecords.map(p=>p.name);reserve(g);
 let game=commands.execute(g,'actor',cmd(g),'now').game;
 const sacrifice=game=>({command:'sacrifice',playerId:'a',pokemonIds:['p0','p1','p2','p3'],requestId:'sacrifice'+game.version,expectedVersion:game.version});
 const bad=structuredClone(game);bad.state.pokemonRecords[0].trainerId='rival';assert.equal(commands.execute(bad,'actor',sacrifice(bad),'now').status,409);
 const request=sacrifice(game);let r=commands.execute(game,'actor',request,'now');assert.equal(r.ok,true,r.error);game=r.game;
 const session=game.state.actionServiceSessions[0],offers=session.rites.map(r=>r.options);assert.ok(offers.length);assert.ok(game.state.pokemonRecords.every(p=>p.status==='Released'&&p.unrecoverable));
 assert.equal(commands.execute(game,'actor',request,'now').duplicate,true);
 const forged=structuredClone(game.state);forged.actionServiceSessions[0].rites[0].options[0].tier=99;assert.ok(commands.snapshotConflict(game,forged));
 const d=game.undoFoundation.decisions.at(-1);r=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'undo-sacrifice',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);
 assert.ok(r.game.state.pokemonRecords.every(p=>p.status==='Active'));
 r=commands.execute(r.game,'actor',sacrifice(r.game),'later');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.actionServiceSessions[0].rites.map(r=>r.options),offers);
});

test('Rite choice generates distinct saved Curses, connects awards, and rejects forged selections',()=>{
 const g=fixture();reserve(g);let game=commands.execute(g,'actor',cmd(g),'now').game;
 const session=game.state.actionServiceSessions[0];session.sacrificeLocked=true;session.sacrifices=[{id:'p',value:7500}];session.rites=[{id:'rite',status:'choice',options:[{family:'curse-ritual',name:'Curse Ritual',tier:3},{family:'grave-robbery',name:'Grave Robbery',tier:2}]}];
 const choose=(g,index=0)=>({command:'choose-rite',playerId:'a',riteId:'rite',optionIndex:index,requestId:'choose'+g.version,expectedVersion:g.version});
 assert.equal(commands.execute(game,'actor',choose(game,10),'now').status,409);
 const request=choose(game);let r=commands.execute(game,'actor',request,'now');assert.equal(r.ok,true,r.error);game=r.game;
 const options=game.state.actionServiceSessions[0].rites[0].curseOptions;assert.equal(options.length,3);assert.equal(new Set(options.map(o=>o.id)).size,3);
 assert.equal(commands.execute(game,'actor',request,'now').duplicate,true);
 const forged=structuredClone(game.state);forged.actionServiceSessions[0].rites[0].curseOptions=[];assert.ok(commands.snapshotConflict(game,forged));
 const decision=game.undoFoundation.decisions.at(-1);
 r=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:decision.id,requestId:'undo-choice',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);
 r=commands.execute(r.game,'actor',choose(r.game),'later');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.actionServiceSessions[0].rites[0].curseOptions,options);
 game=r.game;game.state.phaseState['Kanto:G3']={currentPhase:'action'};
 const award=require('../graveyard-ritual-commands.js').execute(game,'actor',{playerId:'a',sessionId:session.id,riteId:'rite',choices:options.slice(0,2).map(o=>({curseId:o.id})),requestId:'award',expectedVersion:game.version},'later');
 assert.equal(award.ok,true,award.error);assert.equal(award.game.state.players[0].inventory.length,2);
 assert.ok(require('../graveyard-rite-choice.js').reason(award.game,game.undoFoundation.decisions.at(-1)));
});
test('Grave Robbery selection grants the matching allowance and undo restores it',()=>{
 const g=fixture();reserve(g);let game=commands.execute(g,'actor',cmd(g),'now').game;const session=game.state.actionServiceSessions[0];session.sacrificeLocked=true;session.rites=[{id:'r',status:'choice',options:[{family:'grave-robbery',name:'Grave Robbery',tier:3}]}];
 const r=commands.execute(game,'actor',{command:'choose-rite',playerId:'a',riteId:'r',optionIndex:0,requestId:'choose',expectedVersion:game.version},'now');assert.equal(r.ok,true,r.error);game=r.game;assert.equal(game.state.actionServiceSessions[0].robberyRemaining,2);
 const d=game.undoFoundation.decisions.at(-1),reverted=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},'later');assert.equal(reverted.ok,true,reverted.error);assert.equal(reverted.game.state.actionServiceSessions[0].robberyRemaining,0);
});

test('Every non-Curse Rite tier resolves exact targets without a response window and supports undo',()=>{
 for(const family of ['badge-hex','move-seal','ability-seal','item-burial','restrict-rite','lingering-hex'])for(const tier of [1,2,3]){
  const g=fixture();g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'rival',status:'Active',rosterType:'Active'},{id:'q',name:'Eevee',trainerId:'rival',status:'Active',rosterType:'Active'}];
  g.state.lingeringStatuses=[{id:'negative',type:'graveyard-move-seal',status:'active',series:'Kanto',gym:3,expiresAtSeries:'Kanto',expiresAtGym:4}];reserve(g);let game=commands.execute(g,'actor',cmd(g),'now').game;
  const session=game.state.actionServiceSessions[0];session.sacrificeLocked=true;session.rites=[{id:'r',status:'targets',serverChoice:true,choice:{family,name:family,tier}}];
  const before=structuredClone(game.state.lingeringStatuses),targets=family==='lingering-hex'?['negative']:family==='restrict-rite'&&tier>1?['p','q']:['p'];
  const c={command:'resolve-rite',playerId:'a',riteId:'r',targetIds:targets,requestId:'resolve',expectedVersion:game.version};let r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,family+tier+': '+r.error);game=r.game;
  assert.equal(game.state.actionServiceSessions[0].rites[0].status,'resolved');assert.equal(game.state.interactionEvents?.length||0,0);assert.equal(commands.execute(game,'actor',c,'now').duplicate,true);
  if(family==='lingering-hex')assert.equal(game.state.lingeringStatuses[0].expiresAtGym,tier===3?6:5);
  else {const effect=game.state.lingeringStatuses.find(s=>s.sourceType==='graveyard');assert.equal(effect.targetPokemonId,'p');if(family==='move-seal')assert.equal(effect.payload.maxMoves,tier===3?2:3);if(family==='badge-hex'&&tier===3)assert.equal(effect.duration,'permanent');}
  const d=game.undoFoundation.decisions.at(-1);r=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.lingeringStatuses,before);
 }
});
test('Rite rejects illegal targets, consumes Substitute and restores it on undo',()=>{
 const g=fixture();g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'rival',status:'Active',rosterType:'Active'}];g.state.lingeringStatuses=[{id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'p',payload:{blocksNextAffectingEffect:true}}];reserve(g);let game=commands.execute(g,'actor',cmd(g),'now').game;
 const session=game.state.actionServiceSessions[0];session.sacrificeLocked=true;session.rites=[{id:'r',status:'targets',choice:{family:'badge-hex',name:'Badge Hex',tier:1}}];
 const c={command:'resolve-rite',playerId:'a',riteId:'r',targetIds:['missing'],requestId:'r',expectedVersion:game.version};assert.equal(commands.execute(game,'actor',c,'now').status,409);
 c.targetIds=['p'];let r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=r.game;assert.equal(game.state.lingeringStatuses.length,1);assert.equal(game.state.lingeringStatuses[0].status,'consumed');
 const d=game.undoFoundation.decisions.at(-1);r=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.lingeringStatuses[0].status,'active');
});

test('Token destruction and theft are atomic, retry-safe and reversible with exact inventory',()=>{
 for(const robbery of [0,1,2]){const g=fixture();g.state.players[0].inventory=[];g.state.players.push({id:'rival',inventory:[{id:'token',name:'Reroll Token',type:'TOKEN',tokenValue:1500}]});reserve(g);let game=commands.execute(g,'actor',cmd(g),'now').game;Object.assign(game.state.actionServiceSessions[0],{sacrificeLocked:true,destroyValue:6000,robberyRemaining:robbery});
 const c={command:'remove-token',playerId:'a',ownerId:'rival',tokenId:'token',requestId:'remove',expectedVersion:game.version};let r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=r.game;assert.equal(game.state.players[1].inventory.length,0);assert.equal(game.state.players[0].inventory.length,robbery?1:0);assert.equal(game.state.actionServiceSessions[0].spentValue,1500);assert.equal(commands.execute(game,'actor',c,'now').duplicate,true);assert.equal(game.state.interactionEvents?.length||0,0);
 const d=game.undoFoundation.decisions.at(-1);r=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].inventory[0].id,'token');assert.equal(r.game.state.actionServiceSessions[0].spentValue,0);
 }
});
test('Token removal rejects pending Rites, reserved Tokens and insufficient Destroy Value',()=>{
 const g=fixture();g.state.players[0].inventory=[{id:'token',name:'Reroll Token',type:'TOKEN',reserved:true}];reserve(g);const game=commands.execute(g,'actor',cmd(g),'now').game;Object.assign(game.state.actionServiceSessions[0],{sacrificeLocked:true,destroyValue:6000});
 const c={command:'remove-token',playerId:'a',ownerId:'a',tokenId:'token',requestId:'remove',expectedVersion:game.version};assert.equal(commands.execute(game,'actor',c,'now').status,409);
 game.state.players[0].inventory[0].reserved=false;game.state.actionServiceSessions[0].destroyValue=100;assert.equal(commands.execute(game,'actor',c,'now').status,409);
 game.state.actionServiceSessions[0].destroyValue=6000;game.state.actionServiceSessions[0].rites=[{status:'targets'}];assert.equal(commands.execute(game,'actor',c,'now').status,409);
});

test('Safeguard blocks both Graveyard destruction and theft without spending value',()=>{
 for(const robbery of [0,1]){const g=fixture();g.state.players[0].inventory=[{id:'t',name:'Reroll Token',type:'TOKEN'}];g.state.lingeringStatuses=[{id:'safe',type:'safeguard',status:'active',targetPlayerId:'a',payload:{protectionScope:['tokenDestroy','tokenSteal']}}];reserve(g);const game=commands.execute(g,'actor',cmd(g),'now').game;Object.assign(game.state.actionServiceSessions[0],{sacrificeLocked:true,destroyValue:6000,robberyRemaining:robbery});const before=structuredClone(game);assert.equal(commands.execute(game,'actor',{command:'remove-token',playerId:'a',ownerId:'a',tokenId:'t',requestId:'r',expectedVersion:game.version},'now').status,409);assert.deepEqual(game,before);}
});

test('Legacy pending Rite recovery preserves choice and effects, closes the event, and enables server resolution',()=>{
 const g=fixture();g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'}];reserve(g);let game=commands.execute(g,'actor',cmd(g),'now').game;
 const session=game.state.actionServiceSessions[0];session.sacrificeLocked=true;session.pendingEffectId='old-event';session.rites=[{id:'r',status:'awaiting-resolution',choice:{family:'badge-hex',name:'Badge Hex',tier:1}}];
 game.state.interactionEvents=[{id:'old-event',sourceType:'graveyard',actorPlayerId:'a',status:'open',payload:{kind:'rite',riteId:'r',actionServiceSessionId:session.id}}];timing.actionGymState(game.state).actionOperations[0].linkedPendingSituationId='old-event';
 const c={command:'recover-pending',playerId:'a',requestId:'recover',expectedVersion:game.version};let r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=r.game;
 assert.equal(require('../interaction-situation-lifecycle.js').isTerminal(game.state.interactionEvents[0]),true);assert.equal(game.state.actionServiceSessions[0].rites[0].status,'targets');assert.equal(game.state.lingeringStatuses?.length||0,0);assert.equal(commands.execute(game,'actor',c,'now').duplicate,true);
 const forged=structuredClone(game.state);forged.interactionEvents[0].status='open';assert.ok(commands.snapshotConflict(game,forged));
 r=commands.execute(game,'actor',{command:'resolve-rite',playerId:'a',riteId:'r',targetIds:['p'],requestId:'resolve',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.lingeringStatuses.length,1);
});

test('Pending Token recovery preserves inventory and rejects already-applied or mismatched effects',()=>{
 const g=fixture();g.state.players[0].inventory=[{id:'t',name:'Reroll Token',type:'TOKEN'}];reserve(g);let game=commands.execute(g,'actor',cmd(g),'now').game;
 const session=game.state.actionServiceSessions[0];Object.assign(session,{sacrificeLocked:true,pendingEffectId:'pending',destroyValue:6000});
 game.state.interactionEvents=[{id:'pending',sourceType:'graveyard',actorPlayerId:'a',status:'open',payload:{kind:'token',tokenId:'t',ownerId:'a',actionServiceSessionId:session.id}}];
 const c={command:'recover-pending',playerId:'a',requestId:'recover-token',expectedVersion:game.version};
 for(const mutation of [e=>e.payload.graveyardApplied=true,e=>e.actorPlayerId='rival',e=>e.payload.actionServiceSessionId='wrong']){const bad=structuredClone(game);mutation(bad.state.interactionEvents[0]);assert.equal(commands.execute(bad,'actor',c,'now').status,409);}
 const r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.players,game.state.players);assert.equal(r.game.state.actionServiceSessions[0].spentValue,0);
});
test('Destruction charges each catalog value despite stale filler or discounted purchase prices',()=>{
 for(const [name,catalogId,cost] of [['Class Change','class-change',2500],['Restrict','restrict-token',5000],['Purge Curse','purge-curse',20000]]){
  const g=fixture();g.state.players[0].inventory=[{id:'priced-token',name,catalogId,type:'TOKEN',tokenValue:1500,price:100}];reserve(g);
  const game=commands.execute(g,'actor',cmd(g),'now').game;Object.assign(game.state.actionServiceSessions[0],{sacrificeLocked:true,destroyValue:cost-1});
  const command={command:'remove-token',playerId:'a',ownerId:'a',tokenId:'priced-token',requestId:'price-check',expectedVersion:game.version};
  assert.equal(commands.execute(game,'actor',command,'now').status,409);
  game.state.actionServiceSessions[0].destroyValue=cost;
  const result=commands.execute(game,'actor',command,'now');assert.equal(result.ok,true,result.error);assert.equal(result.game.state.actionServiceSessions[0].spentValue,cost);
  const d=result.game.undoFoundation.decisions.at(-1);const restored=undo.execute(result.game,'host',{command:'undo',decisionId:d.id,requestId:'restore-price',expectedVersion:result.game.version},'later');assert.equal(restored.ok,true,restored.error);assert.equal(restored.game.state.actionServiceSessions[0].spentValue,0);
 }
});
