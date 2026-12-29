'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./prop-juggle-fixture'),prop=require('../class-prop-juggle');
const now='2026-12-19T19:00:00Z',gymKey='Kanto:G3';
const reload=g=>JSON.parse(JSON.stringify(g));
const teams=g=>g.state.battleTeams[gymKey];
const slots=g=>[teams(g).aroma.lockedSlots[0],teams(g).third.lockedSlots[0]];
const sets=g=>slots(g).map(t=>t.setSnapshot);
const cmd=g=>({command:'juggle',ability:'prop-juggle',playerId:'ninja',requestId:'declare',expectedVersion:g.version,slotIds:['slot:aroma:0','slot:third:0']});
const declare=(g,c=cmd(g),user='ninja-user')=>require('../player-team-commands').execute(g,user,c,now);
const pass=g=>require('./referee-response-fixture').passAll(g,g.state.interactionEvents.at(-1).id);
function prompt(g,playerId,requestId){
  const e=g.state.interactionEvents.at(-1);
  return {activityId:e.id,promptId:require('../referee-priority').currentInteractionPromptStep(e).id,playerId,requestId,expectedVersion:g.version};
}
function undo(g,id){
  const r=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:id,requestId:'undo-'+id,expectedVersion:g.version},now);
  assert.ok(r.ok,r.error);return reload(r.game);
}
function settle(g){
  const ready=pass(g),input=prompt(ready,'ninja','resolve'),api=require('../referee-resolution-command');
  const r=api.apply(ready,input,now);
  assert.ok(r.ok,r.error);
  assert.ok(api.apply(reload(r.game),input,now).duplicate);
  return reload(r.game);
}
function open(g){
  const r=declare(g);
  assert.ok(r.ok,r.error);
  const opened=reload(r.game);
  assert.ok(declare(opened,cmd(g)).duplicate);
  assert.equal(opened.state.players[0].balance,7000);
  assert.deepEqual(sets(opened),sets(g));
  assert.equal(prop.options(opened,'ninja').length,0);
  return opened;
}
test('blind picker excludes own and unoccupied slots, never filters by Item or accepts forged selections',()=>{
  const g=fixture();
  teams(g).aroma.lockedSlots.push({pokemonRecordId:'',setSnapshot:{}});
  const o=prop.options(g,'ninja')[0];
  assert.deepEqual(o.roster.map(t=>t.id),['slot:aroma:0','slot:aroma:1','slot:third:0']);
  const other=reload(g);sets(other).forEach(t=>{delete t.item;delete t.itemInventoryItemId;});
  assert.deepEqual(prop.options(other,'ninja')[0],o);
  assert.equal(declare(g,cmd(g),'host').status,403);
  for(const first of ['slot:ninja:0','slot:aroma:2','slot:third:0','a-1']){
    assert.ok(!declare(g,{...cmd(g),slotIds:[first,'slot:third:0']}).ok);
  }
  const opened=open(g);
  assert.doesNotMatch(JSON.stringify([o,opened.state.interactionEvents,opened.state.log[0]]),/Meganium|Pikachu|Sitrus|Lum Berry|private-|a-1|t-1/);
  g.state.players[0].balance=2999;
  assert.ok(!declare(g).ok);
  g.state.players[0].balance=3000;
  g.state.phaseState[gymKey].battlePhase.substep='teamPreview';
  assert.ok(!declare(g).ok);
});
for(const n of [2,1,0])test(n+' held Items · reload, exact exchange, once per Gym, undo and refund',()=>{
  const g=fixture();
  require('./double-major-test-fixture')(g.state,'ninja','Rival');
  for(const set of sets(g).slice(n))Object.assign(set,{item:'',itemInventoryItemId:''});
  const done=settle(open(g)),e=done.state.interactionEvents.at(-1);
  assert.deepEqual(sets(done),sets(g).reverse());
  assert.equal(done.state.players[0].balance,7000);
  assert.equal(prop.options(done,'ninja').length,0);
  assert.equal(e.resolution,n?'resolved':'noEffect');
  assert.equal(done.state.pokemonRecords.length,g.state.pokemonRecords.length);
  assert.deepEqual(done.state.players.map(p=>p.inventory),g.state.players.map(p=>p.inventory));
  assert.deepEqual(require('../class-street-performance').targets(done,'ninja'),n?['aroma','third']:[]);
  assert.deepEqual(done.state.doubleMajor.byPlayerId.ninja.infamy?.credited||[],n?['aroma','third']:[]);
  let back=done;
  for(const d of [...done.undoFoundation.decisions].reverse())if(d.status==='available')back=undo(back,d.id);
  assert.deepEqual(sets(back),sets(g));
  assert.equal(back.state.doubleMajor.byPlayerId.ninja.infamy,undefined);
  assert.equal(back.state.players[0].balance,10000);
  assert.equal(prop.options(back,'ninja').length,1);
});
test('payout returns the original Items, collects $500 each and payout correction restores the battle configuration',()=>{
  const g=fixture(),done=settle(open(g)),s=done.state;
  s.phase=s.currentPhase='battle-results';s.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
  const payment=require('../gym-payment-commands'),c={command:'pay',requestId:'pay',gymKey,expectedVersion:done.version};
  const paid=payment.execute(done,'host',c,now);
  assert.ok(paid.ok,paid.reason);
  assert.deepEqual(sets(paid.game),sets(g));
  assert.equal(paid.game.state.moneyLedger.filter(r=>r.sourceType==='street-performance'&&r.amount===500).length,2);
  const corrected=payment.execute(reload(paid.game),'host',{...c,command:'undo',requestId:'correct',expectedVersion:paid.game.version,paymentId:paid.game.state.gymResults[0].paymentId},now);
  assert.ok(corrected.ok,corrected.reason);
  assert.deepEqual(sets(corrected.game),sets(done));
});
test('forced Items prevent an exchange without changing the blind offer or crediting either rival',()=>{
  const g=fixture(),s=g.state,offer=prop.options(g,'ninja');
  (s.lingeringStatuses||=[]).push({id:'forced',type:'curse-iron-ball',series:'Kanto',gym:3,targetPlayerId:'aroma',targetPokemonId:'a-1',status:'active',payload:{forcedItem:'Iron Ball'}});
  sets(g)[0].item='Iron Ball';
  assert.deepEqual(prop.options(g,'ninja'),offer);
  const done=settle(open(g));
  assert.deepEqual(sets(done),sets(g));
  assert.deepEqual(require('../class-street-performance').targets(done,'ninja'),[]);
});
test('replaced slot cannot inherit the binding',()=>{
  const opened=open(fixture());
  teams(opened).aroma.lockedSlots.reverse();
  const done=settle(opened);
  assert.deepEqual(sets(done),sets(opened));
  assert.equal(done.state.interactionEvents.at(-1).resolution,'noEffect');
});
function respond(g,extra){
  const r=require('../referee-response-command').apply(g,{...prompt(g,'aroma','response'),...extra},now);
  assert.ok(r.ok,r.error);
  const ready=pass(reload(r.game));
  const response=require('../referee-response-resolution').apply(ready,prompt(ready,'aroma','resolve-response'),now);
  assert.ok(response.ok,response.error);
  return reload(response.game);
}
test('Immunity negates both directions while keeping fee and use spent',()=>{
  const g=fixture();
  g.state.players[1].inventory.push({id:'shield',type:'TOKEN',tokenDefinitionId:'immunity',name:'Immunity'});
  const done=respond(open(g),{inventoryRecordId:'shield'});
  assert.deepEqual(sets(done),sets(g));
  assert.equal(done.state.players[0].balance,7000);
  assert.deepEqual(prop.options(done,'ninja'),[]);
  assert.deepEqual(require('../class-street-performance').targets(done,'ninja'),[]);
  undo(done,done.undoFoundation.decisions.at(-1).id);
});
test('Hot Potato replaces only the threatened blind slot, preserving exact Items and private identities',()=>{
  const g=fixture();
  g.state.players[1].trainerClass=g.state.classStateByPlayerId.aroma.className='Juggler';
  const opened=open(g),e=opened.state.interactionEvents[0];
  const offer=require('../class-hot-potato').offer(opened,e,'aroma');
  assert.deepEqual(offer.options.map(t=>t.id),['slot:aroma:1']);
  assert.doesNotMatch(JSON.stringify(offer),/Meganium|Berry|a-2/);
  const done=settle(respond(opened,{classAbility:'hot-potato',originalId:'slot:aroma:0',replacementId:'slot:aroma:1'}));
  assert.equal(sets(done)[0].item,'Sitrus Berry');
  assert.equal(teams(done).aroma.lockedSlots[1].setSnapshot.item,'Lum Berry');
  assert.equal(sets(done)[1].item,'');
});
test('Presence protects the exact threatened Pokémon without publishing it',()=>{
  const g=fixture();
  g.state.players[1].trainerClass=g.state.classStateByPlayerId.aroma.className='Ace Trainer';
  Object.assign(g.state.classStateByPlayerId.aroma,{presenceGymKey:gymKey,presence:2});
  const ready=pass(open(g)),r=require('../referee-resolution-command').apply(ready,prompt(ready,'ninja','offer'),now);
  assert.ok(r.ok,r.error);
  const e=r.game.state.interactionEvents[0];
  assert.deepEqual(e.payload.presencePending.pokemonIds,['slot:aroma:0']);
  const input={activityId:e.id,playerId:'aroma',protect:true,pokemonIds:['slot:aroma:0'],requestId:'spend',expectedVersion:r.game.version};
  const done=require('../class-presence-choice').execute(reload(r.game),'aroma-user',input,now);
  assert.ok(done.ok,done.error);
  assert.equal(done.game.state.classStateByPlayerId.aroma.presence,1);
  assert.deepEqual(sets(done.game),sets(g));
  assert.doesNotMatch(JSON.stringify(done.game.state.interactionEvents),/Meganium|a-1|Sitrus/);
});
test('Team Preview validates submitted equipment and retains borrowed battle Items without disclosing sets',()=>{
  const g=fixture(),s=g.state;
  for(const player of s.players){
    player.badgePoints=20;
    const locked=teams(g)[player.id];
    locked.lockedSlots=locked.lockedSlots.slice(0,1);
    locked.selected=locked.selected.slice(0,1);
    const slot=locked.lockedSlots[0];
    const mon=s.pokemonRecords.find(p=>p.id===slot.pokemonRecordId);
    slot.selectedBattleSpecies=mon.name=mon.currentSpecies=mon.acquiredSpecies=slot.committedSpeciesAtLock='Pikachu';
    slot.assignedBadgePoints=2;
    slot.setSnapshot.ability='Static';
  }
  g.serverLockedTeams={[gymKey]:s.players.map(p=>p.id)};
  g.battlePreparationReceipts=[];
  const done=settle(open(g));
  const project=require('../private-draft-snapshots').project;
  for(const viewer of ['host','ninja-user','']){
    const visible=project(done.state,done,viewer);
    assert.doesNotMatch(JSON.stringify(visible.battleTeams[gymKey].aroma),/a-1|Lum Berry|Sitrus Berry|t-1/);
  }
  const result=require('../battle-preparation-commands').reveal(done,{userId:'host'},{command:'reveal-preview',gymId:gymKey,requestId:'reveal',expectedVersion:done.version},now);
  assert.ok(result.ok,result.error);
  assert.equal(sets(result.game)[0].item,'Lum Berry');
});
test('later forced Item takes precedence and survives payout reversal',()=>{
  const done=settle(open(fixture())),s=done.state;
  (s.lingeringStatuses||=[]).push({id:'forced',type:'curse-iron-ball',series:'Kanto',gym:3,targetPlayerId:'aroma',targetPokemonId:'a-1',status:'active',payload:{forcedItem:'Iron Ball'}});
  require('../referee-curse-sets').apply(s,['forced']);
  assert.equal(sets(done)[0].item,'Iron Ball');
  const payment={};
  prop.restore(done,payment);
  assert.equal(sets(done)[0].item,'Sitrus Berry');
  assert.equal(sets(prop.reopen(done,payment.propReturns))[0].item,'Iron Ball');
});
test('signed HTTP declaration, response passes, persisted exchange, retry, and full host reversal',async t=>{
  const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
  const server=await startTemporaryServer('prop-juggle');
  t.after(()=>stopTemporaryServer(server));
  const {read,write,base,request,owner,other,host}=await require('./class-d-payout-fixture').seed(server,'prop-http');
  const g=read(),f=fixture();
  f.state.players.forEach((p,i)=>p.siteUserId=g.state.players[i].siteUserId);
  g.state=f.state;g.serverLockedTeams={[gymKey]:['ninja','aroma','third']};
  write(g);
  const post=(route,c,user)=>request(base+'/'+route,c,user.cookie);
  assert.equal((await post('player-teams',cmd(g),other)).status,403);
  const opened=await post('player-teams',cmd(g),owner);
  assert.equal(opened.status,200,opened.body.error);
  assert.ok((await post('player-teams',cmd(g),owner)).body.duplicate);
  const priority=require('../referee-priority');
  for(let i=0;i<5;i++){
    const snapshot=read(),event=snapshot.state.interactionEvents.at(-1);
    const step=priority.currentInteractionPromptStep(event);
    const order=priority.ensureInteractionPromptPriority(event,step,snapshot.state);
    if(order.complete)break;
    const input=prompt(snapshot,order.currentPriorityPlayerId,'pass-'+i);
    const out=await post('referee/pass',{...input,hostDecision:true},host);
    assert.equal(out.status,200,out.body.error);
  }
  const input=prompt(read(),'ninja','resolve');
  const settled=await post('referee/resolve',input,owner);
  assert.equal(settled.status,200,settled.body.error);
  assert.doesNotMatch(JSON.stringify(settled.body),/a-1|t-1|Meganium|Pikachu|Sitrus Berry|Lum Berry/);
  assert.ok((await post('referee/resolve',input,owner)).body.duplicate);
  const done=read();
  assert.deepEqual(sets(done),sets(g).reverse());
  for(const d of [...done.undoFoundation.decisions].reverse()){
    const answer=await post('undo',{command:'undo',requestId:'reverse-'+d.id,decisionId:d.id,expectedVersion:read().version},host);
    assert.equal(answer.status,200,answer.body.error);
  }
  assert.deepEqual(sets(read()),sets(g));
  assert.equal(read().state.players[0].balance,10000);
});
test('Teleport waits for Sabotage and revalidates the exact locked pair without spending again',()=>{
  const g=fixture();
  g.state.players[1].inventory.push({id:'delay',type:'TOKEN',tokenDefinitionId:'teleport',name:'Teleport'});
  const delayed=respond(open(g),{inventoryRecordId:'delay'}),s=delayed.state;
  assert.deepEqual(sets(delayed),sets(g));
  s.gym=4;s.phaseState['Kanto:G4']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  s.battleTeams['Kanto:G4']=reload(teams(g));
  const boundary=()=>require('../referee-teleport').settle(delayed,require('../referee-lifecycle').settle(s,'boundary'),'return');
  boundary();
  assert.equal(s.delayedEffects[0].status,'pending');
  s.phaseState['Kanto:G4'].battlePhase.substep='sabotage';
  boundary();
  const event=s.interactionEvents.find(e=>e.payload.teleportReturn);
  assert.ok(event);
  const ready=require('./referee-response-fixture').passAll(delayed,event.id);
  const r=require('../referee-resolution-command').apply(ready,{activityId:event.id,promptId:'event:'+event.id,playerId:'ninja',requestId:'returned',expectedVersion:ready.version},now);
  assert.ok(r.ok,r.error);
  assert.equal(r.game.state.players[0].balance,7000);
  assert.equal(r.game.state.battleTeams['Kanto:G4'].aroma.lockedSlots[0].setSnapshot.item,'Lum Berry');
});
test('Dirty Trick keeps the declaration fee through undo',t=>{
  const g=fixture();
  g.state.players[1].trainerClass=g.state.classStateByPlayerId.aroma.className='Plasma Grunt';
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const done=respond(open(g),{classAbility:'dirty-trick',call:'heads'});
  assert.deepEqual(sets(done),sets(g));
  assert.equal(done.state.players[0].balance,7000);
  assert.equal(undo(done,done.undoFoundation.decisions.at(-1).id).state.players[0].balance,7000);
});
test('Guardian Angel protects a blind slot and the private undo projection has no equipment information',()=>{
  const g=fixture();
  (g.state.lingeringStatuses||=[]).push({id:'angel',type:'victory-road-guardian-angel',targetPlayerId:'aroma',series:'Kanto',gym:2,status:'active',payload:{uses:{}}});
  const ready=pass(open(g)),offered=require('../referee-resolution-command').apply(ready,prompt(ready,'ninja','offer'),now);
  assert.ok(offered.ok,offered.error);
  const event=offered.game.state.interactionEvents[0];
  assert.deepEqual(event.payload.guardianPending.pokemonIds,['slot:aroma:0']);
  const input={activityId:event.id,playerId:'aroma',pokemonIds:['slot:aroma:0'],requestId:'protect',expectedVersion:offered.game.version};
  const guard=require('../guardian-choice');
  assert.equal(guard.execute(offered.game,'host',input,now).status,403);
  const done=guard.execute(reload(offered.game),'aroma-user',input,now);
  assert.ok(done.ok,done.error);
  assert.deepEqual(sets(done.game),sets(g));
  const hostView=require('../undo-commands').view(done.game,'host');
  assert.doesNotMatch(JSON.stringify(hostView),/Meganium|Sitrus Berry|private-a-1/);
});
test('one Item and zero Item payouts restore the exact configurations with only eligible thefts',()=>{
  for(const n of [1,0]){
    const g=fixture();
    for(const set of sets(g).slice(n)){delete set.itemInventoryItemId;set.item='';}
    const done=settle(open(g)),s=done.state;
    s.phase=s.currentPhase='battle-results';s.phaseState[gymKey]={currentPhase:'battle-results',flowState:'gymPayout'};
    const api=require('../gym-payment-commands'),cmd={command:'pay',requestId:'pay',gymKey,expectedVersion:done.version};
    const result=api.execute(done,'host',cmd,now);
    assert.ok(result.ok,result.reason);
    assert.deepEqual(sets(result.game),sets(g));
    assert.equal(result.game.state.moneyLedger.filter(r=>r.sourceType==='street-performance'&&r.amount===500).length,n?2:0);
    assert.ok(api.execute(reload(result.game),'host',cmd,now).duplicate);
  }
});
test('Item Clause stays authoritative without filtering the blind picker',()=>{
  const g=fixture(),before=prop.options(g,'ninja');
  teams(g).aroma.lockedSlots[1].setSnapshot.item='Lum Berry';
  g.state.modifierInstances=[{modifierId:'item-clause',gymKey,status:'active'}];
  assert.deepEqual(prop.options(g,'ninja'),before);
  const done=settle(open(g));
  assert.deepEqual(sets(done),sets(g));
  assert.deepEqual(require('../class-street-performance').targets(done,'ninja'),[]);
});
