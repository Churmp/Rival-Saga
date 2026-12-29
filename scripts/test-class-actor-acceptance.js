'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const registry=require('../class-copy-registry'),sources=require('../class-ability-source');
const roles=require('../class-actor-roles'),mass=require('../class-mass-liberation');
const insurance=require('../insurance-policy'),answer=require('../insurance-choice').execute;
const {send,done,settle}=require('./protagonist-performance-fixture'),{protagonist,now}=require('./save-the-day-fixture');
const responses=require('../class-actor-response');

function blackbelt(support=true,kind='limit-break-training'){
  let g=require('./blackbelt-training-fixture').fixture();
  g.members.push({userId:'b',role:'player'});
  const s=g.state,p=s.players[1],gymId='Kanto:G3';
  p.siteUserId='b';
  if(support){
    protagonist(s,'b');
    s.phase=s.currentPhase='start';
    s.phaseState[gymId]={currentPhase:'start',flowState:'preGym'};
    g=done(send(g,'supporting-cast',{gymId,targetPlayerId:'a'},'b'));
    g.state.phase=g.state.currentPhase='battle-results';
    g.state.phaseState[gymId]={currentPhase:'battle-results'};
  }else{
    Object.assign(p,{trainerClass:'Actor',trainerClassInstanceId:'actor'});
    s.classStateByPlayerId.b={className:'Actor',instanceId:'actor',spotlight:2};
  }
  return done(send(g,'blackbelt-training',{choice:'train',pokemonId:'bug',kind,...(kind==='priority-training'?{move:'Aqua Jet'}:{})}));
}
function undo(g,user='host',d=g.undoFoundation.decisions.findLast(row=>row.status==='available')){
  return require('../undo-commands').execute(g,user,{command:'undo',decisionId:d.id,
    requestId:'undo-'+g.version,expectedVersion:g.version},now);
}

test('Supporting Cast has no Limit Break tenure, but can still copy Priority Training',()=>{
  const blocked=blackbelt(),eventId=blocked.state.log[0].id,before=structuredClone(blocked);
  assert.deepEqual(responses.offers(blocked,'b'),[]);
  assert.equal(send(blocked,'actor-copy',{mode:'support',eventId,trainingIndex:0},'b').status,409);
  assert.deepEqual(blocked,before);
  const g=blackbelt(true,'priority-training'),[offer]=responses.offers(g,'b');
  assert.equal(offer.mode,'support');
  assert.equal(offer.abilityId,'blackbelt.priority-training');
  const copied=done(send(g,'actor-copy',{mode:'support',eventId:offer.eventId,trainingIndex:0},'b'));
  assert.equal(copied.state.blackbeltTrainingUses.at(-1).move,offer.training[0].move);
  assert.deepEqual(done(undo(copied)).state.blackbeltTrainingUses,g.state.blackbeltTrainingUses);
});

test('Quick Change grants the Actor Contract and shares the native use with a later Role',()=>{
  const g=blackbelt(false),[offer]=responses.offers(g,'b');
  assert.equal(offer.mode,'quick');
  const copied=done(send(g,'actor-copy',{mode:'quick',eventId:offer.eventId,trainingIndex:0},'b'));
  const recipient=g=>g.state.pokemonRecords.find(p=>p.id==='rival');
  const [grant]=recipient(copied).effectBuffs;
  assert.equal(grant.requiresClass,'Actor');
  assert.equal(grant.amount,252);
  assert.match(require('../current-transfer-contracts').reason(grant),/Contract/);
  assert.equal(undo(copied,'b').status,403);
  const restored=done(undo(copied));
  assert.deepEqual(recipient(restored),recipient(g));
  assert.deepEqual(restored.state.lingeringStatuses,g.state.lingeringStatuses);
  assert.deepEqual(responses.offers(restored,'b'),[offer]);
  roles.replace(copied.state,'b',offer.abilityId,false,'replacement');
  assert.equal(require('../class-blackbelt-training').view(copied,'b'),null);
  assert.equal(send(copied,'blackbelt-training',{choice:'train',pokemonId:'rival',kind:'limit-break-training'},'b').ok,false);
});

function actor(){
  const g=require('./mystic-shrine-fixture').action('actor-acceptance'),s=g.state;
  s.players.forEach(p=>p.siteUserId=p.id);
  g.members=[{userId:'host',role:'owner'},...s.players.map(p=>({userId:p.id,role:'player'}))];
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Actor';
  return g;
}
const current=g=>g.state.classStateByPlayerId.ninja.actorRoles?.current;
test('Casting Call admits exactly the 137 approved Roles and grants only the selected ability',()=>{
  const g=actor(),s=g.state,gymId='Kanto:G3';
  s.phase=s.currentPhase='start';
  s.phaseState[gymId]={currentPhase:'start',flowState:'preGym'};
  const before=structuredClone(g);
  let count=0;
  for(const {id,className,actorRoleEligible} of Object.values(registry)){
    const r=send(g,'casting-call',{gymId,abilityId:id},'ninja');
    if(!actorRoleEligible){
      assert.equal(r.ok,false,id);
      continue;
    }
    count++;
    const cast=done(r);
    assert.equal(current(cast).id,id);
    assert.equal(sources.forAbility(cast.state,'ninja',id)?.roleId,id,id);
    assert.equal(sources.forClass(cast.state,'ninja',className),undefined,id);
    assert.equal(current(done(undo(cast))),undefined,id);
  }
  assert.equal(count,137);
  assert.deepEqual(g,before);
});

for(const protect of [true,false])test('Actor Mass Liberation preserves payment and defense order with '+(protect?'Insurance':'pass'),()=>{
  const g=actor(),s=g.state,abilityId='plasma-grunt.mass-liberation';
  s.lingeringStatuses.push(insurance.apply({...s,gym:2},{id:'policy',playerId:'aroma'},now).effect);
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'a-1'},
    {series:s.series,gym:s.gym,makeId:()=>'shield'});
  const cast=require('./actor-weather-fixture').cast(g,abilityId,'ninja');
  const ids=['a-1','a-2'];
  const opened=done(send(cast,'mass-liberation',{pokemonIds:ids},'ninja'));
  assert.equal(current(opened).spent,true);
  const root=g=>g.state.interactionEvents.find(mass.isRoot);
  const activityId=root(opened).id,pending=settle(opened);
  const staged=done(send(pending,'mass-liberation-payment',{activityId,pokemonIds:['a-2']},'aroma'));
  assert.deepEqual(root(staged).payload.insurancePending.pokemonIds,['a-1']);
  const input={activityId,playerId:'aroma',requestId:'choice',expectedVersion:staged.version,pokemonIds:protect?['a-1']:[]};
  assert.equal(answer(staged,'ninja',input,now).status,403);
  assert.equal(answer(staged,'aroma',{...input,pokemonIds:['a-2']},now).status,409);
  const finished=done(answer(staged,'aroma',input,now));
  assert.equal(answer(finished,'aroma',input,now).duplicate,true);
  const shield=g=>g.state.lingeringStatuses.find(r=>r.id==='shield').status;
  assert.equal(shield(finished),protect?'active':'consumed');
  assert.equal(insurance.available(finished.state,'aroma').length,protect?0:1);
  assert.deepEqual(finished.state.players.map(p=>p.balance),[13000,7000,10000]);
  assert.ok(finished.state.pokemonRecords.filter(p=>ids.includes(p.id)).every(p=>p.status==='Active'));
  const restored=done(undo(finished));
  assert.equal(shield(restored),'active');
  assert.equal(insurance.available(restored.state,'aroma').length,1);
  assert.deepEqual(restored.state.players.map(p=>p.balance),[10000,10000,10000]);
  assert.deepEqual(root(restored).payload.insurancePending,root(staged).payload.insurancePending);
  assert.equal(current(restored).spent,true);
  roles.replace(finished.state,'ninja',abilityId,false,'replacement');
  assert.match(send(finished,'mass-liberation',{pokemonIds:ids},'ninja').error,/already declared/);
  finished.state.gym++;
  assert.ok(mass.used(finished,'ninja'));
  finished.state.series='Johto';
  assert.equal(mass.used(finished,'ninja'),false);
});

test('A committed Loan or Mass Liberation Role cannot start a second copy chain',()=>{
  const g=actor(),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Actor';
  roles.replace(s,'ninja','rich-kid.loan',false,'cast');
  const loan=done(send(g,'class-loan',{choice:'borrow'},'ninja'));
  assert.deepEqual(responses.offers(loan,'aroma'),[]);
  assert.equal(send(loan,'actor-copy',{mode:'quick',eventId:loan.state.log[0].id},'aroma').status,409);
  roles.replace(s,'ninja','plasma-grunt.mass-liberation',false,'cast');
  const opened=done(send(g,'mass-liberation',{pokemonIds:['a-1']},'ninja'));
  const activityId=opened.state.interactionEvents[0].id;
  assert.deepEqual(responses.offers(opened,'aroma'),[]);
  assert.equal(send(opened,'actor-copy',{mode:'steal',eventId:activityId,pokemonIds:['n-1'],
    followUp:'plasma-grunt.dirty-trick'},'aroma').status,409);
  const paid=done(send(settle(opened),'mass-liberation-payment',{activityId,pokemonIds:['a-1']},'aroma'));
  assert.deepEqual(responses.offers(paid,'aroma'),[]);
});

test('A Forecast Pairing Role cannot feed another Actor’s Quick Change',()=>{
  const {fixture}=require('./protagonist-performance-fixture');
  const {pair,buy}=require('./actor-forecast-fixture');
  const g=fixture('Actor','battle',true),s=g.state;
  s.pokemonRecords=['a','b'].map(id=>({id,name:'Pikachu',trainerId:id,status:'Active',rosterType:'Active'}));
  roles.replace(s,'a',pair,false,'cast');
  const paid=buy(g,'a','a');
  assert.equal(paid.state.classStateByPlayerId.a.actorRoles.current.spent,true);
  assert.deepEqual(responses.offers(paid,'b'),[]);
});

test('Triggered Hot Potato Role cannot pass control to another Actor',()=>{
  const f=require('./actor-hot-fixture'),g=f.fixture(),s=g.state;
  s.players.find(p=>p.id==='b').trainerClass=s.classStateByPlayerId.b.className='Actor';
  roles.replace(s,'b','juggler.hot-potato',false,'cast');
  const active=f.declare(g),eventId=active.state.interactionEvents[0].responses[0].id;
  assert.deepEqual(responses.offers(active,'c'),[]);
  assert.equal(send(active,'actor-copy',{mode:'steal',eventId,originalId:'Eevee',replacementId:'Sneasel',
    followUp:'juggler.street-performance'},'c').status,409);
  assert.equal(active.state.classStateByPlayerId.c.actorRoles,undefined);
  assert.equal(active.state.classStateByPlayerId.b.actorRoles.current.spent,false);
});

test('Ability Hex retains its Role origin after all three Rescue Shelter passes',()=>{
  const f=require('./ability-hex-fixture'),g=f.fixture(),s=g.state;
  f.role(s,'aroma','Breeder');
  f.role(s,'third','Actor');
  f.role(s,'ninja','Actor');
  roles.replace(s,'third','hex-maniac.ability-hex',false,'cast');
  for(const name of ['Duskull','Shuppet','Scyther'])f.add(s,name,'ninja',name);
  let next=done(require('../player-team-commands').execute(g,'third-user',f.command(g),now));
  for(let i=0;i<3;i++){
    const event=next.state.interactionEvents.find(e=>e.status==='open');
    next=done(require('../roster-commands').execute(next,'aroma-user',{command:'shelter-response',playerId:'aroma',
      activityId:event.id,choice:'pass',requestId:'pass-'+i,expectedVersion:next.version},now));
  }
  assert.ok(next.state.interactionEvents.some(e=>e.status==='open'&&e.payload.classAbility==='ability-hex'));
  assert.deepEqual(responses.offers(next,'ninja'),[]);
  assert.deepEqual(responses.offers(done(f.settle(next)),'ninja'),[]);
});

function plasma(){
  const g=actor(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Plasma Grunt';
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Actor';
  return g;
}
for(const additional of [false,true])test('Immunity keeps both Series limits and the Spotlight '+(additional?'stored Passive':'Role'),()=>{
  const g=plasma(),followUp=additional?'plasma-grunt.pokemon-center-shutdown':'plasma-grunt.dirty-trick';
  roles.replace(g.state,'aroma','professor.research-mentor',false,'cast');
  g.state.players[0].inventory=[{id:'answer',name:'immunity',type:'TOKEN',tokenDefinitionId:'immunity'}];
  const opened=done(send(g,'mass-liberation',{pokemonIds:['a-1']},'ninja'));
  const activityId=opened.state.interactionEvents[0].id;
  const takeover={mode:'steal',eventId:activityId,pokemonIds:['n-1'],followUp,additional};
  const before=structuredClone(opened);
  assert.equal(send(opened,'actor-copy',{...takeover,pokemonIds:['a-1']},'aroma').ok,false);
  assert.deepEqual(opened,before);
  const taken=done(send(opened,'actor-copy',takeover,'aroma'));
  assert.equal(taken.state.interactionEvents.length,1);
  assert.equal(taken.state.interactionEvents[0].actorPlayerId,'aroma');
  const back=done(undo(taken));
  assert.ok(mass.used(back,'ninja'));
  assert.equal(mass.used(back,'aroma'),false);
  assert.deepEqual(back.massLiberationDeclarations,opened.massLiberationDeclarations);
  assert.deepEqual(back.state.classStateByPlayerId.aroma.actorRoles,g.state.classStateByPlayerId.aroma.actorRoles);
  const reply=done(require('../referee-response-command').apply(taken,{activityId,promptId:'event:'+activityId,
    playerId:'ninja',requestId:'reply',inventoryRecordId:'answer',expectedVersion:taken.version},now));
  const ready=require('./referee-response-fixture').passAll(reply,activityId);
  const step=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents[0]);
  const negated=done(require('../referee-response-resolution').apply(ready,{activityId,promptId:step.id,
    playerId:'ninja',requestId:'answer',expectedVersion:ready.version},now));
  assert.equal(negated.state.interactionEvents[0].resolution,'negated');
  assert.equal(negated.state.classStateByPlayerId.aroma.spotlight,1);
  assert.deepEqual(negated.state.classStateByPlayerId.aroma.actorRoles,taken.state.classStateByPlayerId.aroma.actorRoles);
  const retained=negated.state.classStateByPlayerId.aroma.actorRoles;
  assert.equal(retained.current.id,additional?'professor.research-mentor':followUp);
  if(additional)assert.deepEqual(retained.stored.map(r=>[r.id,r.kind]),[[followUp,'spotlight']]);
  assert.ok(mass.used(negated,'aroma')&&mass.used(negated,'ninja'));
  assert.deepEqual(negated.state.pokemonRecords,g.state.pokemonRecords);
  assert.deepEqual(responses.offers(negated,'aroma'),[]);
});

test('Quick Change creates a distinct Mass Liberation and cannot refresh its Series limit via Role',()=>{
  const opened=done(send(plasma(),'mass-liberation',{pokemonIds:['t-1']},'ninja'));
  const activityId=opened.state.interactionEvents[0].id;
  const resolved=done(send(settle(opened),'mass-liberation-payment',{activityId,pokemonIds:[]},'third'));
  const quick=done(send(resolved,'actor-copy',{eventId:activityId,mode:'quick',pokemonIds:['n-1']},'aroma'));
  const copy=quick.state.interactionEvents.find(e=>e.id!==activityId);
  assert.equal(copy.payload.actorCopy.eventId,activityId);
  assert.ok(mass.used(quick,'aroma')&&mass.used(quick,'ninja'));
  assert.equal(undo(quick,'host',resolved.undoFoundation.decisions.at(-1)).ok,false);
  const back=done(undo(quick));
  assert.equal(mass.used(back,'aroma'),false);
  assert.deepEqual(back.massLiberationDeclarations,resolved.massLiberationDeclarations);
  const paid=done(send(settle(quick),'mass-liberation-payment',{activityId:copy.id,pokemonIds:['n-1']},'ninja'));
  assert.deepEqual(paid.state.players.map(p=>p.balance),[7000,13000,10000]);
  roles.replace(paid.state,'aroma','plasma-grunt.mass-liberation',false,'replacement');
  assert.match(send(paid,'mass-liberation',{pokemonIds:['n-2']},'aroma').error,/already declared/);
});
