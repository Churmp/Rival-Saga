'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const commands=require('../graveyard-commands.js'),timing=require('../provisional-declaration-runtime.js'),undo=require('../undo-commands.js');
function fixture(){const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',name:'A',siteUserId:'actor'}],log:[],actionServiceSessions:[]}};timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];return g;}
const cmd=g=>({command:'start',playerId:'a',requestId:'start'+g.version,expectedVersion:g.version});
function reserve(g){return timing.reserveDestination(g.state,{playerId:'a',locationId:'graveyard',serviceId:'graveyard-visit',actionNumber:1,requestId:'reserve'},'now');}

test('M5.5 Dark Moon raises Rite quality by one step and caps at tier three',()=>{
 const {rollRiteOffer}=require('../graveyard-sacrifice');
 const draw=roll=>bound=>bound===100?roll:bound-1;
 for(const [roll,normal,upgraded] of [[79,1,2],[80,2,3],[98,3,3]]){
  assert.equal(rollRiteOffer([80,18],false,draw(roll)).tier,normal);
  assert.equal(rollRiteOffer([80,18],true,draw(roll)).tier,upgraded);
 }
 assert.equal(rollRiteOffer([80,18],true,draw(79)).family,'grave-robbery');
});

test('M5.5 Dark Moon changes saved sacrifice offers while preserving identities, Destroy Value and Rite count',()=>{
 const g=fixture();
 g.state.modifierInstances=[{id:'moon',modifierId:'dark-moon',gymKey:'Kanto:G3',status:'active'}];
 g.state.pokemonRecords=Array.from({length:3},(_,i)=>({id:'p'+i,name:'Rotom-Wash',trainerId:'a',status:'Active',rosterType:'Active',log:[]}));
 g.state.players[0].pokemonIds=g.state.pokemonRecords.map(p=>p.id);
 g.state.players[0].pokemon=g.state.pokemonRecords.map(p=>p.name);
 assert.equal(reserve(g).ok,true);
 let game=commands.execute(g,'actor',cmd(g),'now').game;
 const sacrifice=game=>({command:'sacrifice',playerId:'a',pokemonIds:['p0','p1','p2'],requestId:'moon-'+game.version,expectedVersion:game.version});
 const input=sacrifice(game),result=commands.execute(game,'actor',input,'now');
 assert.equal(result.ok,true,result.error);
 game=JSON.parse(JSON.stringify(result.game));
 const visit=game.state.actionServiceSessions[0];
 assert.equal(visit.darkMoonId,'moon');
 assert.equal(visit.destroyValue,10500);
 assert.deepEqual(visit.sacrifices.map(p=>[p.id,p.value]),[['p0',3500],['p1',3500],['p2',3500]]);
 assert.equal(visit.rites.length,1);
 const offers=visit.rites[0].options;
 assert.equal(offers.length,3);
 assert.ok(offers.every(offer=>[2,3].includes(offer.tier)));
 assert.ok(game.state.pokemonRecords.every(p=>p.status==='Released'&&p.unrecoverable));
 assert.equal(commands.execute(game,'actor',input,'later').duplicate,true);
 assert.equal(JSON.parse(Object.keys(game.graveyardSacrificeReplay)[0]).at(-1),'moon');
 const forged=structuredClone(game.state);delete forged.actionServiceSessions[0].darkMoonId;
 assert.ok(commands.snapshotConflict(game,forged));
 const d=game.undoFoundation.decisions.at(-1);
 const reversed=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo-moon',expectedVersion:game.version},'later');
 assert.equal(reversed.ok,true,reversed.error);
 assert.deepEqual(reversed.game.state.pokemonRecords,g.state.pokemonRecords);
 assert.equal(reversed.game.state.actionServiceSessions[0].destroyValue,0);
 const replay=commands.execute(reversed.game,'actor',sacrifice(reversed.game),'later');
 assert.equal(replay.ok,true,replay.error);
 assert.deepEqual(replay.game.state.actionServiceSessions[0].rites[0].options,offers);
});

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

for(const family of ['badge-hex','move-seal','ability-seal','item-burial','restrict-rite','destroy','steal'])
test('Rival Infamy follows Graveyard '+family+' through retry and correction',()=>{
 const g=fixture(),s=g.state;
 Object.assign(s.players[0],{trainerClass:'Rival',trainerClassInstanceId:'rival',inventory:[]});
 s.classStateByPlayerId={a:{className:'Rival',instanceId:'rival'}};
 s.players.push({id:'b',name:'B',inventory:[{id:'token',name:'Reroll Token',type:'TOKEN',tokenValue:1500}]});
 s.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'b',status:'Active',rosterType:'Active'}];
 reserve(g);
 const game=commands.execute(g,'actor',cmd(g),'now').game;
 Object.assign(game.state.actionServiceSessions[0],{sacrificeLocked:true,destroyValue:6000,robberyRemaining:family==='steal'?1:0,
   rites:['steal','destroy'].includes(family)?[]:[{id:'r',status:'targets',serverChoice:true,choice:{family,name:family,tier:1}}]});
 const action=['steal','destroy'].includes(family)?{command:'remove-token',ownerId:'b',tokenId:'token'}:{command:'resolve-rite',riteId:'r',targetIds:['p']};
 const c={...action,playerId:'a',requestId:'resolve',expectedVersion:game.version};
 const r=commands.execute(game,'actor',c,'now');assert.ok(r.ok,r.error);
 const saved=JSON.parse(JSON.stringify(r.game));
 assert.ok(commands.execute(saved,'actor',c,'now').duplicate);
 assert.deepEqual(saved.state.classStateByPlayerId.a.infamy.credited,['b']);
 const u=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:saved.version},'later');
 assert.ok(u.ok,u.error);assert.deepEqual(u.game.state.classStateByPlayerId,s.classStateByPlayerId);
});
for(const protect of [true,false])test('Dirty Tricks Item Burial charges before Presence and reverses net Infamy '+protect,()=>{
 const g=fixture(),s=g.state;
 Object.assign(s.players[0],{trainerClass:'Rival',trainerClassInstanceId:'rival',inventory:[]});
 s.players.push({id:'b',siteUserId:'bob',name:'Ace',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',inventory:[]});
 s.classStateByPlayerId={a:{className:'Rival',instanceId:'rival',infamy:{current:2,max:5}},
   b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G3'}};
 s.pokemonRecords=['Abra','Eevee','Pikachu','Gible'].map((name,i)=>({id:'m'+i,name,trainerId:'b',status:'Active',rosterType:'Active'}));
 reserve(g);
 const game=commands.execute(g,'actor',cmd(g),'now').game;
 Object.assign(game.state.actionServiceSessions[0],{sacrificeLocked:true,rites:[{id:'r',status:'targets',serverChoice:true,choice:{family:'item-burial',name:'Item Burial',tier:3}}]});
 const c={command:'resolve-rite',playerId:'a',requestId:'resolve',expectedVersion:game.version,riteId:'r',targetIds:s.pokemonRecords.map(p=>p.id),dirtyTricks:true};
 assert.equal(commands.execute(game,'actor',{...c,dirtyTricks:undefined},'now').ok,false);
 const staged=commands.execute(game,'actor',c,'now');
 assert.ok(staged.ok,staged.error);
 const pending=JSON.parse(JSON.stringify(staged.game));
 assert.equal(pending.state.classStateByPlayerId.a.infamy.current,0);
 assert.equal(game.state.classStateByPlayerId.a.infamy.current,2);
 assert.ok(commands.execute(pending,'actor',c,'now').duplicate);
 const e=pending.state.interactionEvents.find(e=>e.payload.presencePending);
 const r=require('../class-presence-choice').execute(pending,'bob',{playerId:'b',activityId:e.id,protect,pokemonIds:protect?['m3']:[],requestId:'answer',expectedVersion:pending.version},'later');
 assert.ok(r.ok,r.error);
 const saved=JSON.parse(JSON.stringify(r.game));
 assert.equal(saved.state.classStateByPlayerId.a.infamy.current,1);
 assert.equal(saved.state.lingeringStatuses.filter(row=>row.sourceEffectId===saved.undoFoundation.decisions.at(-1).id).length,protect?3:4);
 const u=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:saved.version},'later');
 assert.ok(u.ok,u.error);assert.deepEqual(u.game.state.classStateByPlayerId,s.classStateByPlayerId);
});
test('Every non-Curse Rite tier resolves exact targets without a response window and supports undo',()=>{
 for(const family of ['badge-hex','move-seal','ability-seal','item-burial','restrict-rite','lingering-hex'])for(const tier of [1,2,3]){
  const g=fixture();g.state.players.push({id:'rival',name:'Rival'});g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'rival',status:'Active',rosterType:'Active'},{id:'q',name:'Eevee',trainerId:'rival',status:'Active',rosterType:'Active'}];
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
 const g=fixture();g.state.players.push({id:'rival',name:'Rival'});g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'rival',status:'Active',rosterType:'Active'}];g.state.lingeringStatuses=[{id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'p',payload:{blocksNextAffectingEffect:true}}];reserve(g);let game=commands.execute(g,'actor',cmd(g),'now').game;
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
for(const robbery of [0,1])test('Insurance Fraud on Graveyard Token removal with robbery '+robbery,()=>{
 const g=fixture();
 g.state.players.push({id:'rival',balance:2000,perks:['Insurance Fraud'],inventory:[{id:'token',name:'Reroll Token',type:'TOKEN',tokenValue:1500}]});
 reserve(g);
 const visit=commands.execute(g,'actor',cmd(g),'now').game;
 Object.assign(visit.state.actionServiceSessions[0],{sacrificeLocked:true,destroyValue:6000,robberyRemaining:robbery});
 const c={command:'remove-token',playerId:'a',ownerId:'rival',tokenId:'token',requestId:'remove',expectedVersion:visit.version};
 const result=commands.execute(visit,'actor',c,'now');
 assert.equal(result.ok,true,result.error);
 const game=JSON.parse(JSON.stringify(result.game)),decision=game.undoFoundation.decisions.at(-1);
 assert.equal(commands.execute(game,'actor',c,'again').duplicate,true);
 assert.equal(game.state.players[1].balance,5000);
 assert.equal(game.state.moneyLedger.filter(row=>row.sourceEffectId===decision.id).length,1);
 const changed=structuredClone(game);changed.state.players[1].balance--;
 assert.match(require('../graveyard-token-command').reason(changed,decision),/balance/);
 const restored=undo.execute(game,'host',{command:'undo',decisionId:decision.id,requestId:'undo',expectedVersion:game.version},'later');
 assert.equal(restored.ok,true,restored.error);
 assert.equal(restored.game.state.players[1].balance,2000);
 assert.equal(restored.game.state.players[1].inventory[0].id,'token');
 assert.ok(!restored.game.state.moneyLedger.some(row=>row.sourceEffectId===decision.id));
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

test('Restrict Rite compensation pays once for two targets, persists and reverses with the Rite',()=>{
 const g=fixture();g.state.players.push({id:'rival',name:'Rival',balance:2000,trainerClass:'Rich Kid',trainerClassInstanceId:'rich'});g.state.classStateByPlayerId={rival:{className:'Rich Kid',instanceId:'rich'}};g.state.pokemonRecords=['p','q'].map(id=>({id,name:'Gible',trainerId:'rival',status:'Active',rosterType:'Active'}));reserve(g);let game=commands.execute(g,'actor',cmd(g),'now').game;
 const session=game.state.actionServiceSessions[0];session.sacrificeLocked=true;session.rites=[{id:'r',status:'targets',serverChoice:true,choice:{family:'restrict-rite',name:'Restrict Rite',tier:2}}];const input={command:'resolve-rite',playerId:'a',riteId:'r',targetIds:['p','q'],requestId:'compensate',expectedVersion:game.version};let r=commands.execute(game,'actor',input,'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));assert.equal(game.state.players[1].balance,3000);assert.equal(game.state.classCompensationPayouts.length,1);assert.equal(commands.execute(game,'actor',input,'now').duplicate,true);const d=game.undoFoundation.decisions.at(-1),changed=structuredClone(game);changed.state.players[1].balance--;assert.match(require('../graveyard-rite-resolution').reason(changed,d),/compensation/);r=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo-compensation',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].balance,2000);assert.equal(r.game.state.classCompensationPayouts.length,0);
});
test('Grave Picker and Undertaker claims persist through Graveyard sacrifice, retry and undo',()=>{
 const g=fixture(),catalog=require('../team-access-context').perkDefinitions;
 let game=g;
 for(const [id,tier] of [['grave-picker','C'],['undertaker','B']]){
   const def=catalog.find(d=>d.id===id);
   assert.equal(def.tier,tier);
   const choices=[def,...catalog.filter(d=>d.tier===tier&&!d.offerBanned&&d.id!==id).slice(0,2)]
     .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
   (game.state.perkSystem||={assignments:[],pendingRolls:[]}).pendingRolls.push({rollId:id,playerId:'a',choices,claimed:false});
   const claimed=require('../perk-commands').execute(game,'actor',{command:'claim',rollId:id,perkId:id,playerId:'a',requestId:id,expectedVersion:game.version},'now');
   assert.equal(claimed.outcome,'claimed',claimed.error);game=claimed.game;
 }
 game.state.pokemonRecords=Array.from({length:3},(_,i)=>({id:'p'+i,name:'Rotom-Wash',trainerId:'a',status:'Active',rosterType:'Active'}));
 reserve(game);game=commands.execute(game,'actor',cmd(game),'now').game;
 const input={command:'sacrifice',playerId:'a',pokemonIds:['p0','p1','p2'],requestId:'lock',expectedVersion:game.version};
 const frozen=structuredClone(game);
 require('../token-control-effects').resolveColdWave(frozen.state,{targetPlayerId:'a',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:3});
 const normal=commands.execute(frozen,'actor',input,'now');
 assert.deepEqual(normal.game.state.actionServiceSessions[0].rites.map(r=>r.options.length),[3]);
 const result=commands.execute(game,'actor',input,'now');assert.equal(result.ok,true,result.error);
 const saved=JSON.parse(JSON.stringify(result.game)),visit=saved.state.actionServiceSessions[0];
 assert.equal(visit.destroyValue,10500);
 assert.deepEqual(visit.rites.map(r=>r.options.length),[4,4]);
 assert.equal(commands.execute(saved,'actor',input,'retry').duplicate,true);
 const reverse=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,expectedVersion:saved.version,requestId:'reverse'},'later');
 assert.equal(reverse.ok,true,reverse.error);
 const replay=commands.execute(reverse.game,'actor',{...input,expectedVersion:reverse.game.version,requestId:'again'},'later');
 assert.deepEqual(replay.game.state.actionServiceSessions[0].rites.map(r=>r.options),visit.rites.map(r=>r.options));
});

for(const family of ['badge-hex','move-seal','ability-seal','item-burial','restrict-rite'])test('Best Friend blocks '+family+' without protecting another selected Pokémon; reload and host undo',()=>{
 const g=fixture();g.state.players.push({id:'rival',balance:2000,perks:['Insurance Fraud'],trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={rival:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'p'}};
 g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'rival',status:'Active',rosterType:'Active'},{id:'q',name:'Eevee',trainerId:'rival',status:'Active',rosterType:'Active'}];g.state.lingeringStatuses=[];reserve(g);let game=commands.execute(g,'actor',cmd(g),'now').game;
 const session=game.state.actionServiceSessions[0];session.sacrificeLocked=true;session.rites=[{id:'r',status:'targets',serverChoice:true,choice:{family,name:family,tier:2}}];
 const c={command:'resolve-rite',playerId:'a',riteId:'r',targetIds:['p','q'],requestId:'resolve',expectedVersion:game.version};let r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));assert.equal(commands.execute(game,'actor',c,'now').duplicate,true);
 assert.equal(game.state.lingeringStatuses.some(s=>s.targetPokemonId==='p'),false);assert.ok(game.state.lingeringStatuses.some(s=>s.targetPokemonId==='q'));assert.equal(game.state.interactionEvents?.length||0,0);
 assert.equal(game.state.players[1].balance,5000);const d=game.undoFoundation.decisions.at(-1);r=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].balance,2000);assert.deepEqual(r.game.state.lingeringStatuses,[]);
});

test('Lingering Hex preserves Best Friend original expiry while extending the other copy; reload and host undo',()=>{
 const g=fixture();g.state.players.push({id:'rival',balance:2000,perks:['Insurance Fraud'],trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={rival:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'p'}};g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'rival',status:'Active',rosterType:'Active'},{id:'q',name:'Pikachu',trainerId:'rival',status:'Active',rosterType:'Active'}];
 g.state.lingeringStatuses=[{id:'negative',type:'graveyard-move-seal',status:'active',series:'Kanto',gym:3,expiresAtSeries:'Kanto',expiresAtGym:4,applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:['p','q'],affectedRosterInstanceIds:['p','q'],payload:{maxMoves:3}}];reserve(g);let game=commands.execute(g,'actor',cmd(g),'now').game;
 const before=structuredClone(game.state.lingeringStatuses),session=game.state.actionServiceSessions[0];session.sacrificeLocked=true;session.rites=[{id:'r',status:'targets',serverChoice:true,choice:{family:'lingering-hex',name:'Lingering Hex',tier:2}}];const c={command:'resolve-rite',playerId:'a',riteId:'r',targetIds:['negative'],requestId:'hex',expectedVersion:game.version};let r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));assert.equal(commands.execute(game,'actor',c,'now').duplicate,true);
 const original=game.state.lingeringStatuses.find(s=>s.id==='negative'),protectedCopy=game.state.lingeringStatuses.find(s=>s.id!=='negative');assert.equal(original.expiresAtGym,5);assert.ok(original.excludedRosterInstanceIds.includes('p'));assert.equal(protectedCopy.expiresAtGym,4);assert.deepEqual(protectedCopy.selectedRosterInstanceIds,['p']);
 assert.equal(game.state.players[1].balance,5000);const d=game.undoFoundation.decisions.at(-1);r=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].balance,2000);assert.deepEqual(r.game.state.lingeringStatuses,before);
});
for(const robbery of [0,1])for(const protect of [false,true])test('Graveyard resource Presence continuation and undo '+robbery+' '+protect,()=>{
 const g=fixture();g.state.players[0].inventory=[];g.state.players.push({id:'b',name:'B',siteUserId:'bob',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace',balance:0,perks:['Insurance Fraud'],inventory:[{id:'token',name:'Reroll Token',type:'TOKEN',tokenValue:1500}]});
 g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G3'}};reserve(g);
 Object.assign(g.state.players[0],{trainerClass:'Rival',trainerClassInstanceId:'rival'});
 g.state.classStateByPlayerId.a={className:'Rival',instanceId:'rival'};
 let game=commands.execute(g,'actor',cmd(g),'now').game;Object.assign(game.state.actionServiceSessions[0],{sacrificeLocked:true,destroyValue:6000,robberyRemaining:robbery});
 const before=structuredClone(game),c={command:'remove-token',playerId:'a',ownerId:'b',tokenId:'token',requestId:'remove',expectedVersion:game.version};
 const staged=commands.execute(game,'actor',c,'now');assert.ok(staged.ok,staged.error);game=staged.game;assert.equal(commands.execute(game,'actor',c,'now').duplicate,true);
 assert.deepEqual(game.state.players,before.state.players);assert.deepEqual(game.state.actionServiceSessions,before.state.actionServiceSessions);assert.equal(game.state.classStateByPlayerId.b.presence,2);
 const e=game.state.interactionEvents.find(e=>e.payload.presencePending);assert.equal(e.payload.responsesAllowed,false);
 const api=require('../class-presence-choice'),choice={playerId:'b',activityId:e.id,protect,requestId:'protect',expectedVersion:game.version};assert.equal(api.execute(game,'host',choice).status,403);
 const r=api.execute(JSON.parse(JSON.stringify(game)),'bob',choice,'later');assert.ok(r.ok,r.error);assert.equal(api.execute(r.game,'bob',choice).duplicate,true);game=r.game;
 assert.equal(game.state.players[1].inventory.length,protect?1:0);assert.equal(game.state.players[0].inventory.length,!protect&&robbery?1:0);assert.equal(game.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(game.state.actionServiceSessions[0].spentValue,1500);assert.equal(game.state.actionServiceSessions[0].robberyRemaining,0);if(protect)assert.equal(game.state.players[1].balance,0);
 const d=game.undoFoundation.decisions.at(-1),altered=structuredClone(game);altered.state.classStateByPlayerId.b.presence=0;if(protect)assert.ok(require('../graveyard-token-command').reason(altered,d));
 assert.equal(game.state.classStateByPlayerId.a.infamy?.current,protect?undefined:1);
 const u=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},'later');assert.ok(u.ok,u.error);assert.deepEqual(u.game.state.players,before.state.players);assert.deepEqual(u.game.state.actionServiceSessions,before.state.actionServiceSessions);assert.equal(u.game.state.classStateByPlayerId.b.presence,2);
 assert.equal(u.game.state.classStateByPlayerId.a.infamy,undefined);
});

for(const curseTier of [0,1,2,3])for(const winner of ['original','reroll'])test('Lucky Break · Graveyard '+(curseTier?'Curse Ritual '+curseTier:'Dark Moon Rite')+' keep '+winner+', reload and exact replay',()=>{
 let game=fixture(),serial=0;
 const s=game.state,p=s.players[0],choices=require('../graveyard-rite-choice'),lucky=require('../perk-lucky-break');
 p.perks=['Lucky Break'];
 if(!curseTier)s.modifierInstances=[{id:'moon',modifierId:'dark-moon',gymKey:'Kanto:G3',status:'active'}];
 s.pokemonRecords=Array.from({length:3},(_,i)=>({id:'p'+i,name:'Rotom-Wash',trainerId:'a',status:'Active',rosterType:'Active',log:[]}));
 p.pokemonIds=s.pokemonRecords.map(r=>r.id);p.pokemon=s.pokemonRecords.map(r=>r.name);
 const visit=()=>game.state.actionServiceSessions[0],rite=()=>visit().rites[0];
 const command=(command,params)=>({command,playerId:'a',requestId:'lb'+(++serial),expectedVersion:game.version,...params});
 const run=(c,user='actor')=>commands.execute(game,user,c,'now');
 const apply=(action,params)=>{
  const c=command(action,params),result=run(c);
  assert.ok(result.ok,result.error);game=JSON.parse(JSON.stringify(result.game));
  assert.ok(run(c).duplicate);assert.equal(run({...c,optionIndex:99}).ok,false);
 };
 const back=()=>{
  const d=game.undoFoundation.decisions.findLast(d=>d.status==='available');
  const r=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo'+game.version,expectedVersion:game.version},'later');
  assert.ok(r.ok,r.error);game=JSON.parse(JSON.stringify(r.game));
 };
 assert.ok(reserve(game).ok);apply('start');
 const cost={pokemonIds:['p0','p1','p2']};apply('sacrifice',cost);
 const pick={riteId:rite().id,optionIndex:1};
 if(curseTier){
  rite().options[1]={family:'curse-ritual',tier:curseTier,name:'Curse Ritual'};
  apply('choose-rite',pick);
 }
 const original=structuredClone(lucky.ritePool(rite()));
 assert.equal(original.length,curseTier===1?2:3);
 assert.equal(run(command('lucky-rite',pick),'host').status,403);
 for(const patch of [{optionIndex:9},{riteId:'other'},{candidate:original[0]},{expectedVersion:0}])
  assert.equal(run(command('lucky-rite',{...pick,...patch})).ok,false);
 apply('lucky-rite',pick);
 const candidate=choices.luckyOffers(game,['a'])[0].candidate;
 assert.deepEqual(choices.luckyOffers(game,['b']),[]);
 assert.equal(lucky.availableForPlayer(game.state,'a'),false);
 assert.deepEqual(lucky.ritePool(rite()),original);
 assert.equal(visit().destroyValue,10500);assert.equal(visit().spentValue,0);
 if(curseTier)assert.ok(!original.some(o=>o.id===candidate.id));else assert.ok([2,3].includes(candidate.tier));
 for(const action of ['lucky-rite','choose-rite','resolve-rite','remove-token'])assert.equal(run(command(action,pick)).ok,false);
 assert.equal(run(command('keep-rite-reroll',{...pick,optionIndex:0})).ok,false);
 const forged=structuredClone(game.state);delete forged.actionServiceSessions[0].luckyRite;
 assert.ok(commands.snapshotConflict(game,forged));
 apply('keep-rite-'+winner,pick);
 const expected=original.slice();if(winner==='reroll')expected[1]=candidate;
 assert.deepEqual(lucky.ritePool(rite()),expected);assert.equal(run(command('lucky-rite',pick)).ok,false);
 assert.deepEqual(choices.luckyOffers(game,['a']),[]);
 back();assert.deepEqual(choices.luckyOffers(game,['a'])[0].candidate,candidate);
 back();assert.ok(lucky.availableForPlayer(game.state,'a'));
 if(curseTier){back();apply('choose-rite',pick);}else{back();apply('sacrifice',cost);}
 apply('lucky-rite',pick);
 assert.deepEqual(choices.luckyOffers(game,['a'])[0].candidate,candidate);
 apply('keep-rite-'+winner,pick);
 if(!curseTier){apply('choose-rite',pick);assert.deepEqual(rite().choice,expected[1]);}
 else{
  game.state.phaseState['Kanto:G3']={currentPhase:'action'};
  const pickRitual=ids=>require('../graveyard-ritual-commands').execute(game,'actor',{sessionId:visit().id,riteId:rite().id,playerId:'a',
    choices:ids.map(curseId=>({curseId})),expectedVersion:game.version,requestId:'ritual'},'now');
  const remaining=curseTier===3?[expected[0].id]:[];
  assert.equal(pickRitual([winner==='reroll'?original[1].id:candidate.id,...remaining]).ok,false);
  const granted=pickRitual([expected[1].id,...remaining]);
  assert.ok(granted.ok,granted.error);
  assert.equal(granted.game.state.players[0].inventory.length,curseTier===3?2:1);
 }
 assert.ok(lucky.availableForPlayer({...game.state,gym:4},'a'));
});

test('Graveyard preview commit rejects stale targets without spending and retries once',()=>{
 const g=fixture();
 g.state.pokemonRecords=[{id:'p',name:'Rotom-Wash',trainerId:'a',status:'Active',rosterType:'Active',log:[]}];
 assert.ok(reserve(g).ok);
 const before=structuredClone(g),request={...cmd(g),command:'start-sacrifice',pokemonIds:['p']};
 assert.equal(commands.execute(g,'actor',{...request,pokemonIds:['missing']},'now').ok,false);
 assert.deepEqual(g,before);
 const result=commands.execute(g,'actor',request,'now');
 assert.ok(result.ok,result.error);
 assert.equal(result.game.state.actionServiceSessions[0].destroyValue,3500);
 assert.equal(commands.execute(result.game,'actor',request,'now').duplicate,true);
 assert.equal(commands.execute(result.game,'actor',{...request,pokemonIds:['other']},'now').status,409);
});
