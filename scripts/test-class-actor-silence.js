'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {room,send,done,settle,reload,gymId,vow,silence,prefix,transformation}=require('./actor-silence-fixture');
const fairy=require('../class-fairy-tale'),aura=require('../class-silencing-aura');
const copies=require('../class-actor-response'),roles=require('../class-actor-roles');
const project=require('../private-gameplay-delivery').project;
const run=(g,c,user='bob')=>require('../player-team-commands').execute(g,user,c,new Date().toISOString());
const actor=g=>g.state.classStateByPlayerId.b;
const role=g=>actor(g).actorRoles.current;
const last=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const statuses=g=>g.state.lingeringStatuses.filter(r=>r.type==='curse-silencing');
const balances=g=>g.state.players.map(p=>p.balance);
const undo=(g,d=last(g))=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version});
function restore(g,id){
  for(let i=0;i<12&&last(g).id!==id;i++)g=done(undo(g));
  assert.equal(last(g).id,id);
  return done(undo(g));
}
function command(g,extra={}){
  const [o]=copies.offers(g,'b');
  return {command:'actor-copy',playerId:'b',mode:o.mode,eventId:o.eventId,requestId:'actor',expectedVersion:g.version,
    ...(o.mode==='steal'?{followUp:transformation}:{}),
    ...(o.performance?{performance:{pokemonId:'p1'}}:{targetPokemonId:o.silence.pokemonId||'p1',auraCost:o.silence.cost}),...extra};
}
function commit(g,c){
  assert.equal(run(g,c,'alice').status,403);
  assert.equal(run(g,{...c,expectedVersion:g.version-1}).ok,false);
  const next=done(run(g,c));
  assert.ok(run(next,c).duplicate);
  assert.equal(run(next,{...c,...(c.command===silence?{activate:false}:{targetPokemonId:'fake'})}).ok,false);
  return next;
}
function suppressed(g){
  const copy=reload(g);
  copy.state.modifierInstances=[{id:'off',modifierId:'classless-gym',gymKey:gymId,status:'active'}];
  return copy;
}
function immune(g,id){
  const activityId=g.state.liveTable.currentPendingEventId;
  g.state.players.find(p=>p.id===id).inventory.push({id:'guard',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'});
  const responded=done(require('../referee-response-command').apply(g,{activityId,promptId:'event:'+activityId,
    playerId:id,inventoryRecordId:'guard',requestId:'immune',expectedVersion:g.version}));
  const ready=require('./referee-response-fixture').passAll(responded,activityId);
  const step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents.find(e=>e.id===activityId));
  return done(require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,playerId:id,requestId:'resolve-immune',expectedVersion:ready.version}));
}
for(const kind of [vow,silence])test('Casting Call · private '+kind+' prompt, suppression, exact target and correction',()=>{
  const g=room(kind),o=fairy.view(g,'b');
  assert.ok(o.actorRole);
  const rows=v=>v.byPlayer.flatMap(p=>p.rows.filter(r=>r.actorRole));
  const guidance=rows(project(g,'bob').effectStatus);
  assert.equal(guidance[0].key,'class:'+prefix+kind);
  assert.equal(guidance[0].status,'ready');
  assert.deepEqual(rows(require('../effect-delivery').project(g,'bob')),guidance);
  assert.deepEqual(project(g,'alice').fairyTale,[]);
  assert.equal(fairy.view(suppressed(g),'b'),undefined);
  const c=kind===vow?{pokemonId:'p1'}:{auraId:o.auraId,activate:true};
  if(kind===vow)assert.equal(send(g,kind,{pokemonId:'p0'},'b').ok,false);
  else{
    assert.equal(g.fairyAura.offers.length,1);
    const passed=done(send(g,kind,{...c,activate:false},'b'));
    assert.equal(fairy.view(passed,'b'),undefined);
    assert.deepEqual(fairy.view(done(undo(passed)),'b'),o);
  }
  const opened=done(send(g,kind,c,'b')),id=last(opened).id;
  assert.equal(role(opened).spent,kind===vow);
  assert.deepEqual(balances(opened),balances(g));
  assert.equal(opened.state.interactionEvents[0].status,'open');
  const saved=settle(opened);
  assert.deepEqual(statuses(saved).map(r=>r.affectedRosterInstanceIds),[[kind===vow?'p1':'p2']]);
  assert.equal(fairy.view(saved,'b'),undefined);
  const restored=restore(saved,id);
  assert.deepEqual(actor(restored),actor(g));
  assert.deepEqual(fairy.view(restored,'b'),o);
});
for(const kind of [vow,silence])for(const mode of ['steal','quick','support'])test(kind+' · '+mode+' retains native defenses, targeting and undo',()=>{
  const g=room(kind,mode),c=command(g),original=last(g);
  assert.equal(project(g,'alice').actorCopies.length,0);
  assert.equal(project(g,'bob').actorCopies[0].abilityId,prefix+kind);
  assert.equal(run(suppressed(g),c).ok,false);
  assert.equal(run(g,c.performance?{...c,performance:{pokemonId:'p0'}}:{...c,targetPokemonId:'p0'}).ok,false);
  const opened=commit(g,c),d=last(opened),e=opened.state.interactionEvents.find(r=>r.status==='open');
  assert.equal(e.actorPlayerId,'b');
  assert.equal(e.payload.actorCopy.originalPlayerId,'a');
  assert.equal(e.payload.actorCopy.mode,mode);
  assert.equal(e.payload.targetPokemonId,kind===vow?'p1':'p2');
  assert.equal(opened.state.interactionEvents.length,mode==='steal'?1:2);
  if(mode==='steal'){
    assert.equal(role(opened).id,transformation);
    assert.equal(actor(opened).spotlight,1);
    assert.equal(undo(opened,original).ok,false);
  }else if(mode==='quick')assert.deepEqual(actor(opened),actor(g));
  const resolved=settle(opened);
  const saved=mode==='support'?require('./protagonist-performance-fixture').save(resolved):resolved;
  assert.equal(statuses(saved).at(-1).actorPlayerId,'b');
  assert.deepEqual(statuses(saved).at(-1).affectedRosterInstanceIds,[kind===vow?'p1':'p2']);
  assert.equal(undo(saved,d).ok,false);
  if(kind===vow&&mode==='steal'){
    assert.ok(fairy.view(saved,'b').key);
    const again=reload(saved);
    roles.replace(again.state,'b',prefix+vow,false,'replace');
    assert.equal(fairy.view(again,'b'),undefined);
    assert.equal(fairy.view(again,'a')?.roster,undefined);
  }
  if(kind===silence)assert.deepEqual(saved.state.pokemonRecords[2].effectBuffs,g.state.pokemonRecords[2].effectBuffs);
  const restored=restore(saved,d.id);
  assert.deepEqual(actor(restored),actor(g));
  assert.deepEqual(balances(restored),balances(g));
  assert.deepEqual(restored.state.interactionEvents,g.state.interactionEvents);
  assert.equal(copies.offers(restored,'b')[0].mode,mode);
});
test('Immunity spends the Vow Role, blocks immediate copying and leaves a stolen Vow spent until undo',()=>{
  const g=room(vow),pending=done(send(g,vow,{pokemonId:'p1'},'b'));
  const blocked=immune(pending,'b');
  assert.equal(role(blocked).spent,true);
  assert.equal(statuses(blocked).length,0);
  assert.deepEqual(actor(restore(blocked,last(pending).id)),actor(g));
  const steal=room(vow,'steal'),taken=commit(steal,command(steal));
  const stopped=immune(taken,'b');
  assert.equal(actor(stopped).spotlight,1);
  assert.equal(statuses(stopped).length,0);
  assert.equal(fairy.view(stopped,'b'),undefined);
  assert.deepEqual(actor(restore(stopped,last(taken).id)),actor(steal));
});
test('Substitute prevents Aura, preserves the buff and denies Quick Change on the negated original',()=>{
  const g=room(silence,'steal',{shield:true});
  const blocked=settle(reload(g));
  assert.deepEqual(copies.offers(blocked,'b'),[]);
  const taken=commit(g,command(g)),saved=settle(taken);
  assert.equal(statuses(saved).length,0);
  assert.equal(saved.state.lingeringStatuses.find(r=>r.type==='substitute-attached').status,'consumed');
  assert.deepEqual(saved.state.pokemonRecords[2],g.state.pokemonRecords[2]);
  assert.equal(restore(saved,last(taken).id).state.lingeringStatuses.find(r=>r.type==='substitute-attached').status,'active');
});
test('Aura does not backfill old buffs or re-offer the same application across copy paths',()=>{
  const g=room(silence,'steal',{role:prefix+silence});
  const taken=commit(g,command(g,{followUp:prefix+vow})),saved=settle(taken);
  roles.replace(saved.state,'b',prefix+silence,false,'replace');
  assert.equal(fairy.view(saved,'b'),undefined);
  const p=saved.state.pokemonRecords[2];
  p.effectBuffs.push({id:'later',type:'levelBonus',amount:2,sourceEffectId:'new-application'});
  aura.collect(saved);
  assert.ok(fairy.view(saved,'b').auraId);
  const old=room(vow);
  old.state.pokemonRecords[0].effectBuffs=[{id:'early',type:'levelBonus',amount:2}];
  roles.replace(old.state,'b',prefix+silence,false,'replace');
  aura.collect(old);
  assert.equal(fairy.view(old,'b'),undefined);
});
for(const mode of ['quick','steal'])test('Aura rejects stale or protected targets · '+mode,()=>{
  const g=room(silence,mode),c=command(g);
  const removed=reload(g);removed.state.pokemonRecords[2].effectBuffs=[];
  assert.equal(run(removed,c).ok,false);
  const safe=reload(g);
  safe.state.lingeringStatuses.push({id:'haven',type:'victory-road-safe-haven',targetPokemonId:'p2',status:'active',series:'Kanto',gym:2});
  assert.equal(run(safe,c).ok,false);
  if(mode==='quick'){
    const late=reload(g);late.state.log.unshift({id:'late',type:'payment'});
    assert.equal(run(late,c).ok,false);
  }
});
for(const mode of ['role','quick','steal'])test('Sabotage Aura · Payday and Sanctuary · '+mode,()=>{
  const g=room(silence,mode,{payday:true,sage:true}),o=fairy.view(g,'b');
  const c=mode==='role'?{playerId:'b',command:silence,auraId:o.auraId,activate:true,auraCost:o.cost,expectedVersion:g.version,requestId:'pay'}:command(g);
  if(mode!=='steal'){
    assert.equal(c.auraCost,2000);
    assert.equal(run(g,{...c,auraCost:0}).ok,false);
    const short=reload(g);short.state.players[1].balance=1999;
    assert.equal(run(short,c).ok,false);
  }
  const opened=commit(g,c),saved=settle(opened);
  assert.deepEqual(balances(saved),mode==='role'?[10000,8000,12000]:mode==='quick'?[8000,8000,14000]:[8000,10000,12000]);
  const restored=restore(saved,last(opened).id);
  assert.deepEqual(balances(restored),balances(g));
  assert.deepEqual(restored.state.moneyLedger,g.state.moneyLedger||[]);
});
test('Aura requires the original Role and a live qualifying buff',()=>{
  const g=room(silence),o=fairy.view(g,'b');
  roles.replace(g.state,'b',prefix+vow,false,'change');
  roles.replace(g.state,'b',prefix+silence,false,'again');
  assert.equal(fairy.view(g,'b'),undefined);
  assert.equal(send(g,silence,{auraId:o.auraId,activate:true},'b').ok,false);
  for(const mode of ['quick','steal']){
    const expired=room(silence,mode),c=command(expired);
    for(const buff of expired.state.pokemonRecords[2].effectBuffs)buff.status='expired';
    assert.deepEqual(copies.offers(expired,'b'),[]);
    assert.equal(run(expired,c).ok,false);
  }
});
test('Immunity against a stolen Aura preserves committed fees and Spotlight expenditure',()=>{
  const g=room(silence,'steal',{payday:true,sage:true}),taken=commit(g,command(g));
  const stopped=immune(taken,'a');
  assert.equal(statuses(stopped).length,0);
  assert.equal(actor(stopped).spotlight,1);
  assert.deepEqual(balances(stopped),[8000,10000,12000]);
  assert.deepEqual(balances(restore(stopped,last(taken).id)),balances(g));
});
test('Sabotage Aura away from Sage earns Indulgence once for the actual effect user',()=>{
  const g=room(silence,'role',{target:'a',sage:true});
  const opened=done(send(g,silence,{auraId:fairy.view(g,'b').auraId,activate:true},'b'));
  const saved=settle(opened);
  assert.deepEqual(balances(saved),[10000,10500,10000]);
  assert.deepEqual(balances(restore(saved,last(opened).id)),balances(g));
});
test('Taking over a self-targeted Aura requires only the new user’s outstanding Payday cost',()=>{
  const g=room(silence,'steal',{payday:true,target:'a'}),c=command(g);
  assert.equal(c.auraCost,1000);
  assert.equal(run(g,{...c,auraCost:0}).ok,false);
  const opened=commit(g,c);
  assert.deepEqual(balances(opened),[11000,9000,10000]);
  const saved=settle(opened);
  assert.deepEqual(balances(restore(saved,last(opened).id)),balances(g));
});
