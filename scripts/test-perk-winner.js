'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const winners=require('../perk-winner'),commands=require('../perk-commands'),boundary=require('../post-payout-boundary');
const resolution=require('../referee-resolution-command'),effects=require('../token-control-effects');
const {passAll}=require('./referee-response-fixture');
const now='2026-12-28T18:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function ok(result){assert.ok(result.ok,result.error||result.reason);return reload(result.game);}
const active=(id,name,trainerId)=>({id,name,trainerId,status:'Active',rosterType:'Active',effectBuffs:[]});
function fixture(tie=false){
  const result={id:'win',key:'Kanto:G2',series:'Kanto',gym:2,finalizedAt:now,placements:[{playerId:'a',rank:1},{playerId:'b',rank:tie?1:2}]};
  const g={id:'game',version:1,members:[{userId:'alex',role:'owner'},{userId:'blair',role:'player'}],
    state:{series:'Kanto',gym:2,currentPhase:'battle-results',phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'gymPayout'}},
    gymResults:[result],players:[{id:'a',name:'Alex',siteUserId:'alex',balance:3000,inventory:[],perks:["Champion's Tribute",'Shadow Realm']},
      {id:'b',name:'Blair',siteUserId:'blair',balance:0,inventory:[],perks:['Insurance Fraud','Shadow Realm']}],
    pokemonRecords:[active('mine','Magikarp','a'),active('target','Pikachu','b'),active('other','Pikachu','b')],
    globalPokemonRules:{abra:{name:'Abra',status:'Banned'}},log:[],interactionEvents:[]}};
  const winnerPerks=winners.capture(g,result,(series,gym,id)=>id==='b'?['target']:['mine']);
  g.gymPayments={payments:[{id:'pay',result,winnerPerks}]};
  return reload(g);
}
const command=(g,step,fields={})=>({command:'winner-reward',pass:false,playerId:'a',perkId:step==='tribute'?'champion-s-tribute':'shadow-realm',
  resultId:'win',step,expectedVersion:g.version,requestId:step+g.version,...fields});
const teaching={targetPokemonId:'target',recipientId:'mine',trait:'Thunderbolt'};
function choose(g,step,fields){return ok(commands.execute(g,'alex',command(g,step,fields),now));}
function event(g){return g.state.interactionEvents.find(e=>e.status==='open'&&winners.isRoot(e));}
function input(g){
  const e=event(g),step=require('../referee-priority').currentInteractionPromptStep(e);
  return {requestId:'root'+g.version,activityId:e.id,promptId:step.id,playerId:step.actorPlayerId,expectedVersion:g.version};
}
function resolve(g){
  const ready=passAll(g,event(g).id);
  return ok(resolution.apply(ready,input(ready),now));
}
const undo=g=>ok(require('../undo-commands').execute(g,'alex',{command:'undo',requestId:'undo'+g.version,
  expectedVersion:g.version,decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id},now));
function undoChoice(g){
  while(g.undoFoundation.decisions.findLast(d=>d.status==='available')?.type==='undoRefereeResolution')g=undo(g);
  return undo(g);
}
const steps=g=>winners.view(g,['a']).map(r=>r.step);
test('Shared winners get only captured rewards, after mandatory procedures and before Victory Road',()=>{
  const g=fixture(true);
  assert.deepEqual(steps(g),['tribute','ban']);
  assert.deepEqual(winners.view(g,['b']).map(r=>r.step),['ban']);
  g.state.players[1].perks.push("Champion's Tribute");
  assert.deepEqual(winners.view(g,['b']).map(r=>r.step),['ban']);
  assert.match(boundary.entryReason(g),/winner/);
  g.state.postPayoutProcedures=[{series:'Kanto',gym:2,status:'pending'}];
  assert.deepEqual(steps(g),[]);
  assert.equal(commands.execute(g,'alex',command(g,'ban',{pass:true}),now).ok,false);
  g.state.postPayoutProcedures=[];
  g.state.phaseState['Kanto:G2'].flowState='victoryRoad';
  assert.deepEqual(steps(g),[]);
});
test('Shadow Realm anchors a species Ban then removes a distinct Ban with six Gyms of protection',()=>{
  let g=fixture();
  g=choose(g,'ban',{targetPokemonId:'target'});
  assert.deepEqual(steps(g),[]);
  g=resolve(g);
  assert.ok(effects.activeSpeciesStatuses(g.state,'Pikachu','ban',{series:'Kanto',gym:2}).length);
  assert.deepEqual(steps(g),['tribute','unban']);
  const unban=winners.view(g,['a']).find(r=>r.step==='unban');
  assert.deepEqual(unban.choices.map(r=>r.name),['Abra']);
  const done=resolve(choose(g,'unban',{selectedStatusId:unban.choices[0].statusId}));
  assert.ok(effects.speciesHasUnbanProtection(done.state,'Abra',{series:'Kanto',gym:3}));
  assert.equal(done.state.globalPokemonRules.abra.status,'Unbanned');
  assert.deepEqual(done.state.players[0].inventory,[]);
  assert.deepEqual(steps(done),['tribute']);
  assert.deepEqual(steps(undoChoice(done)),['tribute','unban']);
});
test('Tribute releases the exact rival donor, teaches the benched recipient and pays Insurance Fraud once',()=>{
  const g=fixture(),row=winners.view(g,['a'])[0];
  assert.deepEqual(row.choices.map(c=>c.pokemonId),['target']);
  assert.ok(row.choices[0].recipients[0].moves.includes('Thunderbolt'));
  const opened=choose(g,'tribute',teaching);
  assert.ok(commands.execute(opened,'alex',command(g,'tribute',teaching),now).duplicate);
  const done=resolve(opened),[recipient,donor,other]=done.state.pokemonRecords;
  assert.equal(donor.status,'Released');assert.equal(other.status,'Active');
  assert.deepEqual(recipient.effectBuffs[0].moveNames,['Thunderbolt']);
  assert.equal(recipient.effectBuffs[0].duration,'permanent');
  assert.equal(done.state.players[1].balance,3000);
  const back=undoChoice(done);
  assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
  assert.deepEqual(steps(back),['tribute','ban']);
});

test('Only confirmed winners can decide, in order. Pass and retry never bank an opportunity',()=>{
  const g=fixture(),c=command(g,'ban',{pass:true});
  assert.equal(commands.execute(g,'blair',c,now).status,403);
  for(const patch of [{step:'unban'},{resultId:'another'},{cost:0},{targetPokemonId:'mine'},{pass:false,targetPokemonId:'missing'}]){
    assert.ok(!commands.execute(g,'alex',{...c,...patch},now).ok);
  }
  const next=choose(g,'ban',{pass:true});
  assert.ok(commands.execute(next,'alex',c,now).duplicate);
  assert.equal(commands.execute(next,'alex',{...c,pass:false,targetPokemonId:'mine'},now).status,409);
  assert.deepEqual(steps(next),['tribute','unban']);
  assert.deepEqual(steps(undo(next)),steps(g));
  const passed=choose(choose(next,'tribute',{pass:true}),'unban',{pass:true});
  assert.equal(boundary.entryReason(passed),'');
  assert.match(require('../gym-payment-undo').reason(passed,passed.gymPayments.payments[0]),/winner/);
  assert.deepEqual(steps(passed),[]);
});
test('Tribute excludes new acquisitions, rentals, stale or duplicate donors, temporary access and known Moves',()=>{
  for(const mode of ['rental','owner','duplicate','legacy','invalid','not-brought','temporary','known','lost','changed']){
    const g=fixture(),s=g.state,[mine,donor]=s.pokemonRecords,c={...teaching};
    if(mode==='rental')donor.rental=true;
    if(mode==='owner')donor.trainerId='a';
    if(mode==='duplicate')s.pokemonRecords.push({...donor});
    if(mode==='legacy')donor.rosterType='Legacy';
    if(mode==='invalid')c.trait='Invented Move';
    if(mode==='not-brought')c.targetPokemonId='other';
    if(mode==='temporary'){
      c.trait='Dragon Ascent';
      donor.effectBuffs.push({type:'moveGrant',duration:'gym',moveNames:[c.trait],series:'Kanto',gym:2,status:'active'});
    }
    if(mode==='known')mine.effectBuffs.push({type:'moveGrant',duration:'permanent',moveNames:[c.trait],status:'active'});
    if(mode==='lost')s.players[0].perks=[];
    if(mode==='changed'){
      const opened=choose(g,'tribute',c);
      opened.state.pokemonRecords[1].trainerId='a';
      assert.deepEqual(resolve(opened).state.pokemonRecords,opened.state.pokemonRecords);
      continue;
    }
    const before=reload(g);
    assert.equal(commands.execute(g,'alex',command(g,'tribute',c),now).ok,false,mode);
    assert.deepEqual(g,before);
  }
});
test('Tribute includes permanent injection, Fusion, Egg, Tutor and Inheritance pools without extending temporary access',()=>{
  const g=fixture(),s=g.state,p=s.pokemonRecords[1],api=require('../perk-tribute');
  p.effectBuffs=[{type:'moveGrant',moveNames:['Dragon Ascent'],status:'active',duration:'permanent'},
    {type:'fusion',moveNames:['Surf'],status:'active',duration:'permanent',addedAccess:[{duration:'gym',moveNames:['Roar of Time']}]}];
  const moves=api.permanentMoves(s,p);
  assert.ok(moves.has('dragon-ascent')&&moves.has('surf')&&moves.has('volt-tackle')&&moves.has('knock-off'));
  assert.ok(!moves.has('roar-of-time'));
  p.effectBuffs=[{type:'inheritance',status:'active',duration:'permanent',moveNames:['Dragon Ascent']}];
  assert.deepEqual([...api.permanentMoves(s,p)],['dragon-ascent']);
});
for(const step of ['tribute','ban'])for(const protection of ['substitute','immunity','quick-guard']){
  test(step+' · '+protection+' prevents application, spends the attempt and leaves other choices intact',()=>{
    const g=fixture(),s=g.state;
    if(protection==='substitute')effects.resolveSubstitutePlacement(s,{targetPokemonId:'target',sourceEffectId:'sub'},{series:'Kanto',gym:2,now});
    if(protection==='immunity')s.players[1].inventory=[{id:'shield',type:'TOKEN',tokenDefinitionId:'immunity',name:'Immunity'}];
    if(protection==='quick-guard')s.players[1].perks.push('Quick Guard');
    let x=choose(g,step,step==='ban'?{targetPokemonId:'target'}:teaching);
    if(protection==='substitute')x=resolve(x);
    else{
      if(event(x).promptPriority[input(x).promptId].currentPriorityPlayerId==='a')x=ok(require('../referee-pass-command').apply(x,{...input(x),playerId:'a'}));
      x=ok(require('../referee-response-command').apply(x,{...input(x),playerId:'b',
        ...(protection==='immunity'?{inventoryRecordId:'shield'}:{paymentSource:'quick-guard'})},now));
      x=passAll(x,event(x).id);
      x=ok(require('../referee-response-resolution').apply(x,input(x),now));
    }
    assert.equal(x.state.interactionEvents[0].resolution,'negated');
    assert.equal(x.state.pokemonRecords[1].status,'Active');
    assert.equal(x.state.pokemonRecords[0].effectBuffs.length,0);
    assert.equal(x.state.players[1].balance,0);
    assert.deepEqual(steps(x),step==='ban'?['tribute','unban']:['ban']);
    if(step==='ban'&&protection==='substitute')assert.ok(effects.speciesHasBanPhaseProtection(x.state,'Pikachu',{series:'Kanto',gym:2,phase:'battle-results'}));
  });
}
test('Tribute charges Payday, opens recovery after teaching and does not refund the Move on Backup Save',()=>{
  const g=fixture(),s=g.state;
  s.players[1].perks.push('Backup Save');
  effects.resolvePayday(s,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'},{series:'Kanto',gym:2});
  const opened=choose(g,'tribute',teaching);
  assert.equal(opened.state.players[0].balance,2000);
  const done=resolve(opened),e=done.state.interactionEvents.find(e=>e.sourceType==='vulture-choice');
  assert.ok(e);assert.deepEqual(steps(done),[]);
  const saved=ok(require('../perk-vulture').execute(done,'blair',{command:'archive',playerId:'b',activityId:e.id,
    pokemonId:'target',expectedVersion:done.version,requestId:'save'},now));
  assert.equal(saved.state.pokemonRecords[1].rosterType,'Legacy');
  assert.deepEqual(saved.state.pokemonRecords[0].effectBuffs[0].moveNames,['Thunderbolt']);
  assert.deepEqual(steps(saved),['ban']);
  const back=undoChoice(undo(saved));
  assert.equal(back.state.players[0].balance,3000);
  assert.deepEqual(back.state.pokemonRecords,s.pokemonRecords);
});

test('Presence defends the donor before release. Shadow Realm bypasses personal exemptions',()=>{
  const g=fixture(),s=g.state;
  Object.assign(s.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  s.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
  const open=resolve(choose(g,'tribute',teaching));
  assert.equal(event(open).payload.presencePending.pokemonId,'target');
  const done=ok(require('../class-presence-choice').execute(open,'blair',{activityId:event(open).id,playerId:'b',protect:true,
    expectedVersion:open.version,requestId:'protect'},now));
  assert.equal(done.state.interactionEvents[0].resolution,'negated');
  assert.deepEqual(done.state.pokemonRecords,s.pokemonRecords);
  assert.equal(done.state.classStateByPlayerId.b.presence,1);
  done.state.lingeringStatuses=[{id:'doll',type:'substitute-doll',status:'active',series:'Kanto',gym:2,targetPokemonId:'target',targetPlayerId:'b'}];
  const banned=resolve(choose(done,'ban',{targetPokemonId:'target'}));
  assert.equal(banned.state.classStateByPlayerId.b.presence,1);
  assert.equal(banned.state.lingeringStatuses.find(r=>r.id==='doll').status,'active');
  assert.ok(effects.activeSpeciesStatuses(banned.state,'Pikachu','ban',{series:'Kanto',gym:2}).length);
});
test('An exact Call Of The Goated link ends on release, still teaches and cannot be recovered',()=>{
  const g=fixture(),s=g.state;
  s.players[1].perks.push('Call Of The Goated','Backup Save');
  s.players[0].perks.push('Vulture');
  s.perkSystem={assignments:[{id:'link',playerId:'b',linkedPokemonId:'target',perkId:'call-of-the-goated',status:'active'}]};
  const done=resolve(choose(g,'tribute',teaching));
  assert.equal(done.state.perkSystem.assignments[0].status,'removed');
  assert.equal(done.state.players[1].perks.includes('Call Of The Goated'),false);
  assert.equal(done.state.pokemonRecords[1].unrecoverable,true);
  assert.deepEqual(done.state.pokemonRecords[0].effectBuffs[0].moveNames,['Thunderbolt']);
  assert.equal(done.state.interactionEvents.some(e=>e.sourceType==='vulture-choice'),false);
  const back=undoChoice(done);
  assert.deepEqual(back.state.perkSystem,s.perkSystem);
  assert.deepEqual(back.state.pokemonRecords,s.pokemonRecords);
});
for(const step of ['tribute','ban'])test(step+' Teleport carries the original selection only, without a second declaration',()=>{
  const g=fixture();
  g.state.players[1].inventory=[{id:'tele',type:'TOKEN',tokenDefinitionId:'teleport',name:'Teleport'}];
  let x=choose(g,step,step==='ban'?{targetPokemonId:'target'}:teaching);
  if(event(x).promptPriority[input(x).promptId].currentPriorityPlayerId==='a')x=ok(require('../referee-pass-command').apply(x,{...input(x),playerId:'a'}));
  x=ok(require('../referee-response-command').apply(x,{...input(x),playerId:'b',inventoryRecordId:'tele'},now));
  x=passAll(x,event(x).id);
  x=ok(require('../referee-response-resolution').apply(x,input(x),now));
  assert.equal(x.state.interactionEvents[0].resolution,'delayed');
  assert.ok(!steps(x).includes(step));
  x.state.gym=3;x.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'gymPayout'};
  require('../referee-teleport').settle(x,{log:[],statuses:[]},'next');
  assert.equal(event(x).payload.targetPokemonId,'target');
  const done=resolve(x);
  assert.equal(Object.keys(done.winnerPerkDeclarations).length,1);
  assert.equal(done.state.interactionEvents[0].resolution,'resolved');
  assert.deepEqual(steps(done),[]);
});
test('Shadow Realm allows own and Restricted anchors, protects Unban for six Gyms and keeps the Restrict',()=>{
  const g=fixture(),s=g.state,opts={series:'Kanto',gym:2,phase:'battle-results',now};
  effects.resolveRestrict(s,{speciesName:'Magikarp',sourceEffectId:'restrict',sourcePlayerId:'b'},opts);
  const banned=resolve(choose(g,'ban',{targetPokemonId:'mine'}));
  const ban=effects.activeSpeciesStatuses(banned.state,'Magikarp','ban',opts)[0];
  assert.ok(ban);
  assert.equal(commands.execute(banned,'alex',command(banned,'unban',{selectedStatusId:ban.id}),now).ok,false);
  const done=resolve(choose(banned,'unban',{selectedStatusId:'legacy-ban:abra'}));
  assert.ok(effects.activeSpeciesStatuses(done.state,'Magikarp','restrict',opts).length);
  assert.ok(effects.speciesHasUnbanProtection(done.state,'Abra',{series:'Kanto',gym:7,seriesOrder:['Kanto']}));
  assert.equal(effects.speciesHasUnbanProtection(done.state,'Abra',{series:'Kanto',gym:8,seriesOrder:['Kanto']}),false);
});
test('No Ban target still allows Unban. Later passes must be corrected first',()=>{
  const g=fixture();
  g.state.pokemonRecords=[];
  assert.deepEqual(winners.view(g,['a']).find(r=>r.step==='ban').choices,[]);
  const passed=choose(g,'ban',{pass:true});
  const done=resolve(choose(passed,'unban',{selectedStatusId:'legacy-ban:abra'}));
  const later=choose(done,'tribute',{pass:true});
  const decisionId=done.undoFoundation.decisions.at(-1).id;
  const blocked=require('../undo-commands').execute(later,'alex',{command:'undo',requestId:'earlier',expectedVersion:later.version,decisionId},now);
  assert.equal(blocked.ok,false);
  assert.deepEqual(steps(undo(later)),['tribute']);
});

test('Full payment correction waits for Tribute, then restores every original record and closes the window',()=>{
  const g=fixture(),s=g.state,gymKey='Kanto:G2';
  delete g.gymPayments;
  Object.assign(s,{gymResults:[],battleRecords:[],lingeringStatuses:[],moneyLedger:[],transactions:[],
    battleTeams:{[gymKey]:{b:{locked:true,lockedSlots:[{pokemonRecordId:'target'}]}}}});
  for(const id of ['c','d','e'])s.players.push({id,name:id,inventory:[],balance:1000});
  for(const p of s.players){
    Object.assign(p,{sagaPoints:0,momentum:0,badgePoints:2});
    for(const q of s.players)if(p.id<q.id)s.battleRecords.push({id:p.id+q.id,series:s.series,gym:s.gym,
      player1Id:p.id,player2Id:q.id,winnerId:p.id,player1Differential:2,player2Differential:-2});
  }
  const api=require('../gym-payment-commands');
  const paid=ok(api.execute(g,'alex',{command:'pay',gymKey,requestId:'pay',expectedVersion:1},now));
  const payment=paid.gymPayments.payments[0];
  assert.deepEqual(steps(paid),['tribute','ban']);
  const cmd={...command(paid,'tribute',teaching),resultId:payment.result.id};
  const applied=resolve(ok(commands.execute(paid,'alex',cmd,now)));
  const reversePayment=x=>api.execute(x,'alex',{command:'undo',paymentId:payment.id,requestId:'undo-pay',expectedVersion:x.version,gymKey},now);
  assert.equal(reversePayment(applied).ok,false);
  const back=ok(reversePayment(undoChoice(applied)));
  assert.deepEqual(back.state.pokemonRecords,s.pokemonRecords);
  assert.deepEqual(steps(back),[]);
  assert.equal(back.state.gymResults[0].undone,true);
});
test('Tribute permanent teaching is taxed once, follows the recipient, and respects Haze and Clear Smog',()=>{
  const g=fixture(),s=g.state;
  s.players[1].perks.push('Tax Collector');
  s.taxCollectorGyms={'Kanto:G2':{owners:['b'],marks:[{id:'tax',playerId:'b',targetId:'a',status:'active'}],charges:[]}};
  const ready=passAll(choose(g,'tribute',teaching)),request=input(ready);
  const done=ok(resolution.apply(ready,request,now));
  assert.ok(resolution.apply(done,request,now).duplicate);
  assert.equal(done.state.taxCollectorGyms['Kanto:G2'].charges.length,1);
  assert.equal(done.state.players[0].balance,2250);
  const state=done.state,p=state.pokemonRecords[0];
  p.trainerId='b';state.players[0].perks=[];
  const has=()=>require('../server-team-rules').createAccess(state).legalMoveOptionsForPokemon(p,state.players[1]).some(m=>m.name==='Thunderbolt');
  assert.ok(has());
  state.lingeringStatuses=[{id:'haze',type:'hazeCurse',status:'active',targetPokemonId:p.id,duration:'permanent',payload:{negateBuffs:true}}];
  assert.ok(!has());state.lingeringStatuses[0].status='expired';assert.ok(has());
  assert.equal(effects.resolveClearSmog(state,{targetPokemonId:p.id},{series:s.series,gym:s.gym}).result,'resolved');
  assert.ok(!has());assert.equal(state.pokemonRecords[1].status,'Released');
});
