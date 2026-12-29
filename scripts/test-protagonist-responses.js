'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {now}=require('./save-the-day-fixture');
const {passAll}=require('./referee-response-fixture');
const {done,reload}=require('./protagonist-performance-fixture');
const teams=require('../player-team-commands');
const respond=require('../referee-response-command'),resolve=require('../referee-response-resolution');
const priority=require('../referee-priority');
const event=g=>g.state.interactionEvents.find(e=>e.id==='root');
const stamp=(game,requestId)=>({activityId:'root',expectedVersion:game.version,requestId});

const {fixture,sharedThreat,resolveThreat,release}=require('./protagonist-response-fixture');
function noCopy(g,mode,responseId){
  const before=structuredClone(g);
  assert.deepEqual(require('../private-gameplay-delivery').project(g,'third').actorCopies,[]);
  for(const eventId of new Set(['root',responseId].filter(Boolean))){
    const request={command:'actor-copy',playerId:'c',mode,eventId,expectedVersion:g.version,requestId:'invalid-copy'};
    const result=teams.execute(g,'third',request,now);
    assert.equal(result.ok,false);
    assert.match(result.error,/no longer available/);
  }
  assert.deepEqual(g,before);
  assert.ok(!g.undoFoundation?.decisions.some(d=>d.quickChange&&d.status==='available'));
  const owner=g.state.classStateByPlayerId.c;
  if(mode==='support')assert.equal(owner.fame.current,3);
  else assert.equal(owner.spotlight,2);
  assert.equal(g.state.players[2].balance,10000);
}
function reverse(g){
  const decisionId=g.undoFoundation.decisions.findLast(d=>d.status==='available').id;
  return done(require('../undo-commands').execute(g,'host',{command:'undo',decisionId,
    expectedVersion:g.version,requestId:'undo-'+g.version},now));
}
for(const mode of ['support','quick']){
  test(mode+' · a paid Painter customization never supplies a fresh copy',()=>{
    const g=fixture(mode,'Painter'),s=g.state,paint=require('../class-copy-customization');
    s.interactionEvents=[];s.liveTable={};g.activity=[];
    const original=s.pokemonRecords.find(p=>p.id==='other');
    const buff={id:'grant',sourceEffectId:'training',duration:'permanent',status:'active',
      type:'moveGrant',moveNames:['Ember']};
    original.effectBuffs=[buff];
    paint.captureChanges(g,[{pokemonId:original.id,add:[buff]}],now);
    const offer=g.painterCopyOffers.find(o=>o.playerId==='b');
    const cmd={command:'painter-copy',choice:'copy',playerId:'b',pokemonId:'abra',offerId:offer.id,
      requestId:'buy',expectedVersion:g.version};
    const paid=done(teams.execute(g,'ninja',cmd,now));
    assert.equal(paid.state.players[1].balance,8000);
    noCopy(paid,mode,paid.state.log[0].id);
    assert.equal(reverse(paid).state.players[1].balance,10000);
  });
  test(mode+' · Ancient Roar ends with the replacement even while its set is pending',()=>{
    const {swap,send}=require('./actor-tamer-fixture'),g=swap(),s=g.state;
    const observer=fixture(mode,'Dragon Tamer');
    s.players.push(observer.state.players[2]);
    g.members.push({userId:'third',role:'player'});
    s.classStateByPlayerId.c=observer.state.classStateByPlayerId.c;
    Object.assign(s.players[1],{trainerClass:'Dragon Tamer',trainerClassInstanceId:'dragon'});
    s.classStateByPlayerId.b={className:'Dragon Tamer',instanceId:'dragon'};
    if(mode==='support'){
      const selected=require('../class-supporting-cast').choice(observer,'c');
      g.undoFoundation.decisions.unshift({...selected,series:s.series,gym:s.gym});
      assert.equal(require('../class-supporting-cast').choice(g,'c').targetPlayerId,'b');
    }
    const roar=require('../class-ancient-roar'),[{swapId}]=roar.view(g,'bob');
    const picked=done(send(g,'ancient-roar',{swapId,incomingPokemonId:'new'},'b'));
    assert.equal(roar.view(picked,'alice')[0].prepareId,'new');
    noCopy(picked,mode,picked.state.log[0].id);
    assert.equal(roar.view(reverse(picked),'bob')[0].swapId,swapId);
  });
  test(mode+' · copy protects a different threatened Fusion, never a resolved or intercepted use',()=>{
    const g=sharedThreat(mode),pending=done(resolveThreat(g)),offer=event(pending).payload.protocolPending;
    assert.deepEqual(offer.copies.map(c=>c.mode),[mode]);
    assert.equal(offer.fusionId,'mine');
    assert.deepEqual(offer.pokemonIds,['cdonor']);
    const other=require('../private-draft-snapshots').project({state:pending.state},pending,'host');
    assert.equal(other.state.interactionEvents[0].payload.protocolPending.copies,undefined);
    const forged={command:'contingency-protocol',choice:'release',copyMode:mode,playerId:'c',
      fusionId:'mine',pokemonId:'cdonor',...stamp(pending,'forged')};
    const roster=require('../roster-commands');
    assert.equal(roster.execute(pending,'host',forged,now).status,403);
    for(const patch of [{copyMode:undefined},{copyMode:mode==='quick'?'support':'quick'},
        {fusionId:'abra'},{pokemonId:'bdonor'},{expectedVersion:-1}]){
      assert.equal(roster.execute(pending,'third',{...forged,...patch},now).ok,false);
    }
    const paid=done(release(pending,'c','release',mode));
    const use=paid.undoFoundation.decisions.at(-1);
    assert.equal(use.quickChange.mode,mode);
    assert.equal(require('../class-actor-response').used(paid,'c',mode==='support'),true);
    const retry={...forged,requestId:'sac-'+pending.version};
    assert.equal(roster.execute(paid,'third',retry,now).duplicate,true);
    assert.equal(roster.execute(paid,'third',{...retry,copyMode:'wrong'},now).ok,false);
    assert.equal(require('../undo-commands').execute(paid,'host',{command:'undo',decisionId:use.quickChange.eventId,
      requestId:'premature',expectedVersion:paid.version},now).ok,false);
    const resolved=done(resolveThreat(paid));
    assert.equal(resolved.state.pokemonRecords.filter(p=>p.status==='Released').length,2);
    assert.deepEqual(resolved.state.lingeringStatuses[0].excludedRosterInstanceIds.sort(),['abra','mine']);
    assert.equal(resolved.state.classStateByPlayerId.c.fame?.current,mode==='support'?3:undefined);
    assert.equal(resolved.state.interactionEvents.length,1);
    const restored=reverse(reverse(resolved));
    assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);
    assert.deepEqual(event(restored).payload.protocolPending,offer);
    assert.equal(require('../class-actor-response').used(restored,'c',mode==='support'),false);
    const passed=done(release(restored,'c','pass'));
    const applied=done(resolveThreat(passed));
    assert.deepEqual(applied.state.lingeringStatuses[0].excludedRosterInstanceIds,['abra']);
    noCopy(applied,mode);
    assert.equal(event(reverse(restored)).payload.protocolPending.playerId,'b');
  });
  test(mode+' · Protocol has no copy from a pass, lost source, spent use or unrelated target',()=>{
    const g=sharedThreat(mode);
    for(const change of [
      game=>{game.state.pokemonRecords.find(p=>p.id==='mine').name='Mew';},
      game=>{game.state.effectOperations=[];},
      game=>{game.state.classStateByPlayerId.c.className='Sailor';},
      game=>{game.undoFoundation.decisions.push({status:'available',playerId:'c',quickChange:{gymKey:'Kanto:G1',mode}});},
      game=>{game.undoFoundation.decisions.at(-1).quickChange={mode};},
      game=>{game.state.pokemonRecords.find(p=>p.id==='cdonor').fusionHistory={role:'host'};}
    ]){
      const invalid=reload(g);
      change(invalid);
      assert.equal(event(done(resolveThreat(invalid))).payload.protocolPending,undefined);
    }
    assert.equal(event(done(resolveThreat(sharedThreat(mode,'pass')))).payload.protocolPending,undefined);
  });
  test(mode+' · pass on the first threatened Fusion and protect the second for one copy',()=>{
    const g=sharedThreat(mode);
    g.state.pokemonRecords.push({id:'second',name:'Abra',trainerId:'c',paintedCopy:{fusion:true},status:'Active',rosterType:'Active'});
    const first=done(resolveThreat(g)),passed=done(release(first,'c','pass'));
    const second=done(resolveThreat(passed));
    assert.equal(event(second).payload.protocolPending.fusionId,'second');
    const paid=done(require('../roster-commands').execute(second,'third',{...stamp(second,'pay'),command:'contingency-protocol',
      playerId:'c',choice:'release',pokemonId:'cdonor',fusionId:'second',copyMode:mode},now));
    const resolved=done(resolveThreat(paid));
    assert.deepEqual(resolved.state.lingeringStatuses[0].excludedRosterInstanceIds.sort(),['abra','second']);
    assert.equal(resolved.undoFoundation.decisions.filter(d=>d.quickChange).length,1);
    assert.deepEqual(event(reverse(reverse(reverse(resolved)))).payload.protocolPending,event(first).payload.protocolPending);
  });
  for(const rescue of ['claim','pass'])test(mode+' · copied Protocol with Rescue Shelter '+rescue,()=>{
    const start=sharedThreat(mode,'release',true);
    const respondToOriginal=choice=>done(require('../roster-commands').execute(start,'host',{command:'shelter-response',
      playerId:'a',choice,activityId:start.state.liveTable.currentPendingEventId,requestId:'first',expectedVersion:start.version},now));
    assert.equal(event(done(resolveThreat(respondToOriginal('claim')))).payload.protocolPending,undefined);
    const g=respondToOriginal('pass');
    const pending=done(resolveThreat(g)),offered=done(release(pending,'c','release',mode));
    const activityId=offered.state.liveTable.currentPendingEventId;
    assert.notEqual(activityId,'root');
    const reply={command:'shelter-response',playerId:'a',choice:rescue,activityId,requestId:'rescue',expectedVersion:offered.version};
    const answered=done(require('../roster-commands').execute(offered,'host',reply,now));
    const target=answered.state.pokemonRecords.find(p=>p.id==='cdonor');
    assert.equal(rescue==='claim'?target.rosterType:target.status,rescue==='claim'?'Daycare':'Released');
    assert.equal(require('../class-actor-response').used(answered,'c',mode==='support'),true);
    const result=done(resolveThreat(answered));
    assert.deepEqual(result.state.lingeringStatuses[0].excludedRosterInstanceIds.sort(),rescue==='claim'?['abra']:['abra','mine']);
    const back=reverse(reverse(reverse(result)));
    assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
    assert.equal(event(back).payload.protocolPending.copies[0].mode,mode);
    assert.equal(require('../class-actor-response').used(back,'c',mode==='support'),false);
  });
  for(const [name,source,price] of [['Ninja','smoke-bomb',3000],['Mystic','emergency-escape-immunity',4500],
      ['Mystic','emergency-escape-teleport',1750],['Plasma Grunt','heads',0],['Plasma Grunt','tails',0]]){
    test(mode+' · '+name+' · '+source+' cannot restart a resolving chain',t=>{
      const smoke=name==='Ninja',trick=name==='Plasma Grunt';
      t.mock.method(crypto,'randomInt',()=>smoke?2:0);
      const g=fixture(mode,name);
      const purchase={...stamp(g,'buy'),promptId:'event:root',playerId:'b',
        ...(trick?{classAbility:'dirty-trick',call:source}:{paymentSource:source})};
      const played=respond.apply(g,purchase,now),pending=done(played),response=played.response;
      assert.equal(respond.apply(pending,purchase,now).duplicate,true);
      assert.equal(pending.state.players[1].balance,10000-price);
      noCopy(pending,mode,response.id);
      const passed=passAll(pending);
      const command={...stamp(passed,'resolve'),promptId:response.promptStepId,playerId:'b',
        ...(smoke?{targetPokemonId:'mine'}:{})};
      const finished=resolve.apply(passed,command,now),saved=done(finished);
      assert.equal(resolve.apply(saved,command,now).duplicate,true);
      if(smoke)assert.equal(event(saved).payload.targetPokemonId,'mine');
      if(trick)assert.equal(finished.resolution.correct,source==='heads');
      if(source.endsWith('teleport'))assert.equal(saved.state.delayedEffects[0].status,'pending');
      if(source.endsWith('immunity'))assert.equal(event(saved).resolution,'negated');
      const root=event(saved);
      if(root.status==='open'){
        const step=priority.currentInteractionPromptStep(root);
        assert.ok(priority.ensureInteractionPromptPriority(root,step,saved.state).complete);
      }
      noCopy(saved,mode,response.id);
      let back=reverse(saved);
      assert.equal(back.state.players[1].balance,10000-price);
      assert.equal(event(back).payload.targetPokemonId,'abra');
      assert.equal(back.state.delayedEffects?.length||0,0);
      noCopy(back,mode,response.id);
      for(let i=0;i<6&&event(back).responses.some(r=>r.id===response.id);i++)back=reverse(back);
      assert.equal(event(back).responses.length,0);
      assert.equal(back.state.players[1].balance,10000);
      assert.deepEqual(back.state.players[1].inventory,g.state.players[1].inventory);
      assert.deepEqual(back.state.tokenConsumptions,g.state.tokenConsumptions);
      noCopy(back,mode,response.id);
    });
  }
  for(const choice of ['pass','release'])test(mode+' · Contingency Protocol · '+choice+' cannot transfer a pending defense',()=>{
    const g=fixture(mode,'Scientist'),s=g.state;
    s.pokemonRecords[0].paintedCopy={fusion:true};
    s.pokemonRecords.push({id:'donor',name:'Ditto',trainerId:'b',status:'Active',rosterType:'Active'});
    const root=require('../referee-resolution-command');
    const apply=game=>root.apply(game,{...stamp(game,'candy'),promptId:'event:root',playerId:'a'},now);
    const offered=done(apply(passAll(g)));
    assert.deepEqual(event(offered).payload.protocolPending.pokemonIds,['donor']);
    const other=require('../private-draft-snapshots').project({state:offered.state},offered,'third');
    assert.deepEqual(other.state.interactionEvents[0].payload.protocolPending.pokemonIds,[]);
    noCopy(offered,mode);
    const roster=require('../roster-commands');
    const request={...stamp(offered,'declare'),command:'contingency-protocol',playerId:'b',choice,fusionId:'abra',pokemonId:'donor'};
    assert.equal(roster.execute(offered,'third',request,now).status,403);
    const pending=done(roster.execute(offered,'ninja',request,now));
    assert.equal(roster.execute(pending,'ninja',request,now).duplicate,true);
    noCopy(pending,mode);
    const resolved=apply(pending);
    let saved=done(resolved);
    if(mode==='support'&&choice==='pass'){
      assert.equal(event(saved).payload.presencePending.kind,'save-the-day');
      noCopy(saved,mode);
      const protect=recipientId=>done(require('../class-presence-choice').execute(saved,'third',{
        ...stamp(saved,'save'),kind:'save-the-day',playerId:'c',recipientId},now));
      const defended=protect('b');
      assert.equal(defended.state.classStateByPlayerId.c.fame.current,2);
      assert.deepEqual(defended.state.classStateByPlayerId.c.fame.credited,['b']);
      assert.equal(event(defended).resolution,'negated');
      noCopy(reverse(defended),mode);
      saved=protect('');
    }
    assert.equal(event(saved).resolution,choice==='release'?'negated':'resolved');
    assert.equal(saved.state.pokemonRecords.find(p=>p.id==='donor').status,choice==='release'?'Released':'Active');
    noCopy(saved,mode);
    const staged=reverse(saved);
    const changed=reload(staged);
    event(changed).payload.targetPokemonId='mine';
    const decisionId=changed.undoFoundation.decisions.findLast(r=>r.type==='undoContingency').id;
    assert.equal(require('../undo-commands').execute(changed,'host',{command:'undo',decisionId,
      requestId:'stale',expectedVersion:changed.version},now).ok,false);
    const back=reverse(staged);
    assert.deepEqual(back.state.pokemonRecords,s.pokemonRecords);
    assert.equal(event(back).payload.protocolPending.fusionId,'abra');
    noCopy(back,mode);
  });
}
