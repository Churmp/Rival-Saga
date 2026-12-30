'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {fixture,now,gymId,role,add,settle}=require('./ability-hex-fixture');
const teams=require('../player-team-commands'),maroon=require('../class-maroon');
const reload=g=>JSON.parse(JSON.stringify(g));
const ok=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
function setup(){
  const g=fixture();role(g.state,'third','Sailor');
  add(g.state,'stone','third','Pikachu');
  return g;
}
function command(g,patch={}){
  return {command:'maroon',playerId:'third',instanceId:g.state.classStateByPlayerId.third.instanceId,
    gymId,requestId:'test-'+g.version,expectedVersion:g.version,
    materialIds:['donor0','donor1','donor2','donor3','stone'],chosenTypes:['Ghost','Poison','Bug','Ground','Electric'],...patch};
}
const use=(g,c=command(g),user='third-user')=>teams.execute(g,user,c,now);
const root=g=>g.state.interactionEvents.findLast(e=>maroon.isRoot(e));
const released=g=>g.state.pokemonRecords.filter(p=>p.status==='Released').map(p=>p.id);
const undo=(g,d=g.undoFoundation.decisions.findLast(d=>d.status==='available'),user='host')=>require('../undo-commands').execute(g,user,
  {command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},now);
test('Maroon requires the owner, Sabotage and five eligible exact releases with distinct matching natural types',()=>{
  const g=setup(),c=command(g);
  assert.equal(use(g,c,'host').status,403);
  assert.deepEqual(maroon.offer(g,'third').materials.map(p=>p.id),c.materialIds);
  for(const patch of [{expectedVersion:-1},{gymId:'Kanto:G4'},{instanceId:'fake'},{materialIds:c.materialIds.slice(1)},
    {chosenTypes:['Poison','Ghost','Bug','Ground','Electric']},{chosenTypes:['Ghost','Ghost','Bug','Ground','Electric']},
    ...['donor0','t-1','a-1'].map(id=>({materialIds:[...c.materialIds.slice(0,4),id]}))]){
    assert.equal(use(g,{...c,...patch}).ok,false);
  }
  for(const patch of [{rental:true},{teamLocked:true},{classLease:true},{rosterType:'Legacy'},{paintedCopy:true}]){
    const bad=reload(g);Object.assign(bad.state.pokemonRecords.at(-1),patch);assert.equal(use(bad).ok,false);
  }
  assert.deepEqual(released(g),[]);
  g.state.phaseState[gymId].battlePhase.substep='teamPreview';
  assert.equal(use(g).ok,false);
});
test('Maroon pays before responses, retries once, and only the host restores all five and reopens use',()=>{
  const g=setup(),c=command(g),opened=ok(use(g));
  assert.deepEqual(released(opened),c.materialIds);
  assert.equal(root(opened).status,'open');
  assert.ok(use(opened,c).duplicate);
  assert.equal(use(opened).ok,false);
  assert.equal(undo(opened,undefined,'third-user').ok,false);
  const restored=ok(undo(opened));
  assert.deepEqual(released(restored),[]);
  assert.ok(maroon.offer(restored,'third'));
  assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);
});
function respond(g,token){
  g.state.players[0].inventory.push({id:'block',type:'TOKEN',name:token,tokenDefinitionId:token.toLowerCase()});
  const o=ok(use(g)),e=root(o);
  const prompt=(game,id)=>({activityId:e.id,playerId:'ninja',requestId:id,
    promptId:require('../referee-priority').currentInteractionPromptStep(root(game)).id,expectedVersion:game.version});
  const r=ok(require('../referee-response-command').apply(o,{...prompt(o,'block'),inventoryRecordId:'block'},now));
  const p=require('./referee-response-fixture').passAll(r,e.id);
  return ok(require('../referee-response-resolution').apply(p,prompt(p,'answer'),now));
}
test('Immunity leaves all releases and the Gym use paid',()=>{
  const g=setup(),done=respond(g,'Immunity');
  assert.equal(root(done).resolution,'negated');
  assert.deepEqual(released(done),command(g).materialIds);
  assert.equal(maroon.offer(done,'third'),undefined);
});

for(const claim of [true,false])test('Rescue Shelter handles five exact materials, claim '+claim,()=>{
  const g=setup();role(g.state,'aroma','Breeder');
  let next=ok(use(g));
  for(const [i,pid] of command(g).materialIds.entries()){
    const e=next.state.interactionEvents.find(e=>e.status==='open');
    assert.equal(e.payload.pokemonId,pid);
    const c={command:'shelter-response',activityId:e.id,playerId:'aroma',requestId:'pass'+i,expectedVersion:next.version,
      choice:i===1&&claim?'claim':'pass'};
    const send=(g,u)=>require('../roster-commands').execute(g,u,c,now);
    assert.equal(send(next,'third-user').status,403);
    next=ok(send(next,'aroma-user'));assert.ok(send(next,'aroma-user').duplicate);
    if(i===1&&claim){
      const prior=next.undoFoundation.decisions.at(-1);
      next=ok(undo(ok(undo(next))));
      const replay={...c,requestId:'corrected',expectedVersion:next.version};
      next=ok(require('../roster-commands').execute(next,'aroma-user',replay,now));
      assert.notEqual(next.undoFoundation.decisions.at(-1).id,prior.id,'replayed Maroon needs its own undo');
      break;
    }
  }
  assert.equal(maroon.offer(next,'third'),undefined);
  if(claim){
    assert.equal(root(next),undefined);
    assert.equal(next.state.pokemonRecords.find(p=>p.id==='donor1').trainerId,'aroma');
    assert.deepEqual(released(next),['donor0','donor2','donor3','stone']);
  }else{
    assert.equal(released(next).length,5);assert.equal(root(next).status,'open');
  }
  assert.equal(released(ok(undo(next))).length,0);
});
test('Teleport returns the original declaration to Sabotage without another Release',()=>{
  const g=setup(),done=respond(g,'Teleport');
  assert.equal(done.state.delayedEffects.at(-1).dueAt.substep,'sabotage');
  const s=done.state;s.gym=4;
  s.phaseState['Kanto:G4']=reload(s.phaseState[gymId]);s.battleTeams['Kanto:G4']=reload(s.battleTeams[gymId]);
  require('../referee-teleport').settle(done,{log:[]},now);
  const returned=s.interactionEvents.find(e=>e.payload.teleportReturn);
  assert.deepEqual(maroon.verify(done,returned).cost.chosenTypes,command(g).chosenTypes);
  assert.equal(released(done).length,5);
});

test('Maroon effective spreads leave stored EVs, IVs and nature intact across reload and phase expiry',()=>{
  const g=ok(use(setup())),s=g.state;
  const slot={evs:{hp:252,atk:252,def:4},ivs:{atk:31,def:18},nature:'Adamant'};
  const original=reload(slot);
  maroon.applyOverride(s,root(g),now,['t-1','n-1']);
  const saved=reload(g);
  const view=id=>require('../server-team-rules').createValidationContext(saved.state)
    .teambuilderEffectiveSlot(slot,saved.state.pokemonRecords.find(p=>p.id===id));
  for(const id of ['t-1','n-1']){
    const eff=view(id);
    assert.deepEqual(Object.values(eff.evs),Array(6).fill(0));
    assert.deepEqual(eff.ivs,slot.ivs);assert.equal(eff.nature,slot.nature);
  }
  assert.deepEqual(view('a-1').evs,slot.evs);
  assert.deepEqual(slot,original);
  assert.equal(maroon.snapshotConflict(saved,s),'');
  assert.ok(teams.snapshotConflict(saved,{...s,lingeringStatuses:[]}));
  saved.state.phaseState[gymId].currentPhase='shopping';
  assert.deepEqual(view('t-1').evs,slot.evs);
  saved.state.gym=4;saved.state.phaseState['Kanto:G4']={currentPhase:'battle'};
  assert.deepEqual(view('t-1').evs,slot.evs);
});

test('Unopposed Maroon covers the Sailor and rivals, undo reopens the window before refunding costs',()=>{
  const opened=ok(use(setup()));
  const forged=reload(opened);
  root(forged).payload.chosenTypes[0]='Water';
  assert.equal(settle(forged).ok,false);
  const done=ok(settle(opened));
  const status=done.state.lingeringStatuses.find(r=>r.type==='maroon');
  assert.deepEqual(status.affectedRosterInstanceIds.sort(),['n-1','n-2','n-3','t-1']);
  assert.equal(maroon.offer(done,'third'),undefined);
  let back=ok(undo(done));
  assert.equal(back.state.lingeringStatuses.some(r=>r.type==='maroon'),false);
  assert.equal(released(back).length,5);
  assert.equal(root(back).status,'open');
  while(back.undoFoundation.decisions.some(d=>d.status==='available'))back=ok(undo(back));
  assert.deepEqual(released(back),[]);
  assert.ok(maroon.offer(back,'third'));
});

const status=g=>g.state.lingeringStatuses.find(t=>t.type==='maroon');
function guard(g){
  role(g.state,'ninja','Ace Trainer');
  Object.assign(g.state.classStateByPlayerId.ninja,{presenceGymKey:gymId,presence:1});
  g.state.lingeringStatuses.push(require('../guardian-angel').apply({...g.state,gym:2},{id:'angel',playerId:'ninja'},now).effect);
  require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'n-1'},{series:'Kanto',gym:3,makeId:()=>'shield'});
}
function answer(g,event,id,angel){
  const c={playerId:'ninja',activityId:event.id,pokemonIds:id?[id]:[],requestId:'guard-'+g.version,expectedVersion:g.version};
  if(!angel)c.protect=!!id;
  const send=(game,user)=>require(angel?'../guardian-choice':'../class-presence-choice').execute(game,user,c,now);
  assert.equal(send(g,'third-user').status,403);
  const done=ok(send(g,'ninja-user'));
  assert.ok(send(done,'ninja-user').duplicate);
  return done;
}
for(const first of ['n-1','n-2'])test('Guardian, Presence and Substitute defend only chosen identities, Guardian picks '+first,()=>{
  const g=setup();guard(g);
  const p=ok(settle(ok(use(g))));
  assert.deepEqual(root(p).payload.guardianPending.pokemonIds,['n-1','n-2','n-3']);
  const q=answer(p,root(p),first,true);
  assert.ok(!root(q).payload.presencePending.pokemonIds.includes(first));
  const done=answer(q,root(q),'n-3',false);
  assert.equal(done.state.classStateByPlayerId.ninja.presence,0);
  assert.equal(done.state.lingeringStatuses.find(t=>t.id==='shield').status,first==='n-1'?'active':'consumed');
  assert.deepEqual(status(done).affectedRosterInstanceIds,first==='n-1'?['n-2','t-1']:['t-1']);
  const back=ok(undo(done));
  assert.equal(status(back),undefined);
  assert.equal(back.state.classStateByPlayerId.ninja.presence,1);
  assert.equal(require('../guardian-angel').available(back.state,'ninja').length,1);
  assert.equal(back.state.lingeringStatuses.find(t=>t.id==='shield').status,'active');
});

const pending=g=>g.state.interactionEvents.find(e=>e.status==='open');
const ev=(game,id)=>require('../server-team-rules').createValidationContext(game.state)
  .teambuilderEffectiveSlot({evs:{hp:252},teraType:'Bug'},game.state.pokemonRecords.find(p=>p.id===id)).evs.hp;
test('Late recipients use their current natural form, preserve defenses by exact ID across re-entry and undo',()=>{
  const g=ok(settle(ok(use(setup()))));
  guard(g);
  const bench=g.state.pokemonRecords.find(p=>p.id==='bench');
  bench.teraType='Bug';
  assert.equal(ev(g,'bench'),252);
  bench.temporarySpeciesOverlay={status:'active',speciesName:'Pikachu'};
  add(g.state,'other-copy','ninja','Pikachu');
  add(g.state,'third-copy','ninja','Pikachu');
  maroon.collect(g,now);
  assert.deepEqual(pending(g).payload.guardianPending.pokemonIds,['bench','other-copy','third-copy']);
  const mid=answer(reload(g),pending(g),'bench',true);
  assert.deepEqual(pending(mid).payload.presencePending.pokemonIds,['other-copy','third-copy']);
  const done=answer(mid,pending(mid),'other-copy',false);
  assert.deepEqual(['bench','other-copy','third-copy'].map(id=>ev(done,id)),[252,252,0]);
  const back=ok(undo(done));
  assert.equal(back.state.classStateByPlayerId.ninja.presence,1);
  assert.equal(require('../guardian-angel').available(back.state,'ninja').length,1);
  maroon.collect(back,now);
  assert.ok(pending(back).payload.guardianPending);
  const copy=done.state.pokemonRecords.find(p=>p.id==='other-copy');
  copy.rosterType='Legacy';maroon.collect(done,now);
  copy.rosterType='Active';maroon.collect(done,now);
  assert.equal(pending(done),undefined);assert.equal(ev(done,copy.id),252);
  const fresh=reload(done);maroon.applyOverride(fresh.state,{...root(done),id:'new'},now,[copy.id]);
  assert.equal(ev(fresh,copy.id),0);
});
test('Late Substitute consumption and form expiry, no repeat consumption on reentry',()=>{
  const g=ok(settle(ok(use(setup())))),s=g.state;
  const mon=s.pokemonRecords.find(p=>p.id==='bench');
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'bench'},{series:'Kanto',gym:3,makeId:()=>'late-sub'});
  mon.currentSpecies='Pikachu';maroon.collect(g,now);
  assert.equal(s.lingeringStatuses.find(r=>r.id==='late-sub').status,'consumed');
  assert.equal(ev(g,'bench'),252);
  const restored=maroon.peel(g,g.undoFoundation.decisions.at(-1));
  assert.equal(restored.lingeringStatuses.find(r=>r.id==='late-sub').status,'active');
  assert.equal(restored.lingeringStatuses.find(r=>r.type==='maroon').payload.exemptIds.includes('bench'),false);
  const target=s.pokemonRecords.find(p=>p.id==='n-2');
  target.currentSpecies='Meganium';assert.equal(ev(g,'n-2'),252);
  target.currentSpecies='Oddish';assert.equal(ev(g,'n-2'),0);
  mon.currentSpecies='Meganium';maroon.collect(g,now);
  mon.currentSpecies='Pikachu';maroon.collect(g,now);
  assert.equal(status(g).payload.exemptIds.filter(id=>id==='bench').length,1);
});

test('Volt Switch late lock preserves investment, applies Maroon and reverses the replacement',()=>{
  const key='Kanto:G1',s={series:'Kanto',gym:1,players:[{id:'a',badgePoints:2,siteUserId:'alice',trainerClass:'Engineer',trainerClassInstanceId:'family'}],
    classStateByPlayerId:{a:{className:'Engineer',instanceId:'family'}},pokemonRecords:[],
    phaseState:{[key]:{currentPhase:'battle',battlePhase:{substep:'rivalBattles'}}},
    battleSchedules:{[key]:{generatedBattles:[{id:'m',player1Id:'a',player2Id:'b',status:'Not Started'}]}},
    battleTeams:{[key]:{a:{locked:true,lockedSlots:[{pokemonRecordId:'out',selectedBattleSpecies:'Gible',assignedBadgePoints:1,
      setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}]}}}};
  add(s,'out','a','Gible');add(s,'in','a','Magnemite');
  maroon.applyOverride(s,{id:'cast',actorPlayerId:'b',payload:{chosenTypes:['Electric','Flying','Water','Fairy','Grass']}},now,[]);
  const game={state:s,serverLockedTeams:{[key]:['a']},members:[{role:'owner',userId:'host'}],version:8};
  const c={playerId:'a',outgoingPokemonId:'out',incomingPokemonId:'in',gymId:key,battleId:'m',expectedVersion:8,
    requestId:'declare',command:'volt-switch',incomingSet:{selectedBattleSpecies:'Magnemite',ability:'Magnet Pull',moves:['Tackle'],evs:{hp:252}}};
  const saved=ok(teams.execute(game,'alice',c,now)),request=require('../class-volt-switch').view(saved,'host')[0];
  const done=ok(teams.execute(saved,'host',{command:'confirm-volt-switch',playerId:'a',gymId:key,battleId:'m',
    declarationId:request.request,requestId:'confirm',expectedVersion:9},now));
  maroon.collect(done,now);
  const slot=done.state.battleTeams[key].a.lockedSlots[0];
  assert.equal(slot.pokemonRecordId,'in');assert.equal(slot.setSnapshot.evs.hp,252);
  assert.equal(ev(done,'in'),0);
  const back=ok(undo(reload(done)));
  assert.equal(back.state.battleTeams[key].a.lockedSlots[0].pokemonRecordId,'out');
});

test('Reverting a form while protection is pending drops only that obsolete prompt',()=>{
  const g=ok(settle(ok(use(setup()))));guard(g);
  const p=g.state.pokemonRecords.find(p=>p.id==='bench');
  p.currentSpecies='Pikachu';maroon.collect(g,now);
  const event=pending(g);
  assert.ok(event.payload.guardianPending);
  p.currentSpecies='Meganium';maroon.collect(g,now);
  assert.equal(pending(g),undefined);
  assert.equal(g.state.classStateByPlayerId.ninja.presence,1);
  assert.equal(require('../guardian-angel').available(g.state,'ninja').length,1);
  assert.equal(ev(g,'bench'),252);
});
