'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const registry=require('../class-copy-registry'),sources=require('../class-ability-source');
const api=require('../player-team-commands'),roles=require('../class-actor-roles'),responses=require('../class-actor-response');
const now='2026-12-19T12:00:00Z';
const {fixture}=require('./class-d-payout-fixture');
function setup(g=fixture(),id='ninja'){
  g.members=[{userId:'host',role:'owner'},{userId:'owner',role:'player'},{userId:'other',role:'player'}];
  const s=g.state;
  for(const p of s.players)p.siteUserId=p.id===id?'owner':'other';
  const p=s.players.find(p=>p.id===id);
  p.trainerClass=s.classStateByPlayerId[id].className='Actor';
  return g;
}
const saved=g=>JSON.parse(JSON.stringify(g));
function command(g,body,user='owner'){
  return api.execute(g,user,{expectedVersion:g.version,requestId:'cmd'+g.version,playerId:'ninja',...body},now);
}
function ok(r){assert.ok(r.ok,r.error||r.reason);return saved(r.game);}
function undo(g){
  const d=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);
  return ok(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo:'+d.id,expectedVersion:g.version},now));
}
function start(g,gym=3){
  const s=g.state;s.gym=gym;s.phase=s.currentPhase='start';
  s.phaseState['Kanto:G'+gym]={currentPhase:'start',flowState:'preGym'};
  return g;
}
const cast=(g,abilityId,retain=false)=>ok(command(g,{command:'casting-call',abilityId,retain,gymId:'Kanto:G'+g.state.gym}));
const record=g=>g.state.classStateByPlayerId.ninja;
test('Casting Call excludes each of the 18 whole Type Packages',()=>{
  const game=start(setup()),before=structuredClone(game);
  for(const [name,types] of Object.entries(require('../class-type-package').packageTypes)){
    const row=Object.values(registry).find(a=>a.className===name && a.name==='Type Package --- '+types.join(' / '));
    assert.ok(row,name);
    assert.equal(row.performable,false,name);
    const result=command(game,{command:'casting-call',abilityId:row.id,gymId:'Kanto:G3'});
    assert.equal(result.ok,false,name);
    assert.match(result.error,/Role-Eligible/i);
  }
  assert.deepEqual(game,before);
});
test('locked registry classification, distinct Field Research and independent eligibility',()=>{
  const rows=Object.values(registry);
  assert.equal(rows.length,230);assert.equal(new Set(rows.map(a=>a.className)).size,38);
  assert.deepEqual(['ACTIVE','TRIGGERED','PASSIVE',null].map(m=>rows.filter(a=>a.copyMode===m).length),[44,70,25,91]);
  assert.equal(rows.filter(a=>a.copyEligible).length,139);
  assert.equal(rows.filter(a=>a.actorRoleEligible).length,138);
  assert.deepEqual(rows.filter(a=>a.actorRoleEligible!==a.copyEligible).map(a=>a.id),['actor.costume-change']);
  assert.equal(registry['actor.costume-change'].performable,true);
  assert.equal(rows.filter(a=>a.performable).length,60);
  assert.ok(rows.every(a=>!a.performable||a.copyEligible&&['ACTIVE','TRIGGERED'].includes(a.copyMode)));
  assert.equal(rows.filter(a=>a.name==='Field Research').length,2);
  assert.equal(registry['actor.casting-call'].copyEligible,false);
});
test('Casting Call ownership, saved choice, snapshot guard, trigger ordering and undo',()=>{
  const g=start(setup()),c={command:'casting-call',abilityId:'plasma-grunt.liberation-tactics',gymId:'Kanto:G3'};
  assert.equal(command(g,c,'other').status,403);
  assert.ok(!command(g,{...c,abilityId:'actor.role'}).ok);
  const before=structuredClone(g);
  assert.equal(command(g,{...c,abilityId:'actor.costume-change'}).status,409);
  assert.throws(()=>roles.replace(g.state,'ninja','actor.costume-change',false,'spotlight:test'),/already has Costume Change/);
  assert.deepEqual(g,before);
  const chosen=ok(command(g,c));
  assert.ok(command(chosen,{...c,requestId:'cmd'+g.version}).duplicate);
  assert.equal(roles.pending(chosen.state).length,0);
  assert.equal(sources.forClass(chosen.state,'ninja','Plasma Grunt'),undefined);
  assert.match(api.snapshotConflict(g,chosen.state),/Actor/);
  assert.ok(!record(undo(chosen)).actorRoles);
  require('../class-liberation-tactics').settle(chosen,now);
  require('../class-liberation-tactics').settle(chosen,now);
  assert.equal(chosen.state.players[0].inventory.filter(i=>i.sourceType==='class-liberation-tactics').length,1);
});
test('free storage, paid storage, refresh, independent expiry, research spacing and Class loss',()=>{
  let g=cast(start(setup()),'professor.research-mentor');
  const schedule=()=>require('../class-research-mentor').schedule(g.state,'ninja');
  assert.equal(schedule().interval,6);
  g=cast(start(g,4),'aroma-lady.berry-access',true);
  assert.equal(record(g).actorRoles.stored[0].kind,'free');
  g=cast(start(g,5),'sage.sanctuary',true);
  assert.equal(record(g).spotlight,1);
  assert.equal(schedule().interval,6);
  assert.equal(sources.retained(start(saved(g),6).state,record(g)).length,1);
  roles.replace(g.state,'ninja','professor.research-mentor',false,'steal:1',true);
  assert.equal(record(g).actorRoles.stored.length,2);
  start(g,6);assert.equal(schedule().interval,6);
  start(g,7);assert.equal(schedule().interval,8);
  require('../class-change').replace(g.state,'ninja','Sage',{sourceEventId:'loss',now});
  assert.ok(!record(g)?.actorRoles);
});
test('Limit Break requires only the exact Role and persists until Class loss',()=>{
  let g=setup(require('./blackbelt-training-fixture').fixture(),'a');
  roles.replace(g.state,'a','blackbelt.limit-break-training',false,'casting:test');
  const c={command:'blackbelt-training',playerId:'a',choice:'train',pokemonId:'bug',kind:'limit-break-training'};
  assert.ok(!command(g,{...c,kind:'priority-training',move:'Aqua Jet'}).ok);
  g=ok(command(g,c));
  assert.equal(g.state.classStateByPlayerId.a.actorRoles.current.spent,true);
  const cap=()=>require('../server-team-rules').createValidationContext(g.state).teambuilderRuleContextForPokemon(g.state.pokemonRecords[0]).evCapBonuses;
  assert.equal(cap()[0].amount,252);
  for(const part of [g.state.pokemonRecords[0].effectBuffs[0],g.state.lingeringStatuses[0]])
    assert.match(require('../current-transfer-contracts').reason(part),/Contract/);
  roles.replace(g.state,'a','sage.sanctuary',false,'steal:test');
  assert.equal(cap()[0].amount,252);
  require('../class-change').replace(g.state,'a','Sage',{sourceEventId:'loss',now});
  assert.equal(cap().length,0);assert.equal(g.state.lingeringStatuses[0].type,'instance-restrict');
});
const seal={command:'venom-seal',type:'Grass'};
const pass=require('./referee-response-fixture').passAll;
function resolve(g){
  const e=g.state.interactionEvents[0],p=pass(g);
  return ok(require('../referee-resolution-command').apply(p,{activityId:e.id,promptId:'event:'+e.id,playerId:e.actorPlayerId,requestId:'resolve',expectedVersion:p.version},now));
}
test('spent on commitment, correction restores Role, actual negation keeps it spent',()=>{
  let g=setup(require('./venom-seal-fixture')());
  roles.replace(g.state,'ninja','ninja.venom-seal',false,'casting:test');
  g.state.players[1].inventory=[{id:'answer',name:'immunity',type:'TOKEN',tokenDefinitionId:'immunity'}];
  assert.ok(!command(g,{...seal,type:'Fake'}).ok);
  g=ok(command(g,seal));
  assert.ok(record(g).actorRoles.current.spent);
  assert.ok(!record(undo(g)).actorRoles.current.spent);
  const event=g.state.interactionEvents[0];
  g=pass(ok(require('../referee-response-command').apply(g,{activityId:event.id,promptId:'event:'+event.id,playerId:'aroma',requestId:'reply',inventoryRecordId:'answer',expectedVersion:g.version},now)));
  const step=require('../referee-priority').currentInteractionPromptStep(g.state.interactionEvents[0]);
  g=ok(require('../referee-response-resolution').apply(g,{activityId:event.id,promptId:step.id,playerId:'aroma',requestId:'answer',expectedVersion:g.version},now));
  assert.equal(g.state.interactionEvents[0].resolution,'negated');
  assert.ok(record(g).actorRoles.current.spent);
});
test('Spotlight moves one pending Venom Seal, native resolution and inverse',()=>{
  const g=setup(require('./venom-seal-fixture')(),'aroma');
  const opened=ok(command(g,seal,'other')),eventId=opened.state.interactionEvents[0].id;
  const c={command:'actor-copy',mode:'steal',playerId:'aroma',type:'Water',eventId,followUp:'ninja.hazard-pay'};
  assert.equal(command(opened,c,'other').status,403);
  const taken=ok(command(opened,c));
  assert.equal(taken.state.interactionEvents.length,1);
  assert.equal(JSON.parse(taken.actorCopyReceipts.at(-1).fingerprint).length,12);
  assert.equal(command(taken,{...c,requestId:'cmd'+opened.version}).duplicate,true);
  assert.equal(taken.state.classStateByPlayerId.aroma.spotlight,1);
  assert.equal(undo(taken).state.interactionEvents[0].actorPlayerId,'ninja');
  const finished=resolve(taken);
  assert.equal(finished.state.venomSeals[0].playerId,'aroma');
  assert.equal(finished.state.venomSeals[0].type,'Water');
  assert.equal(require('../class-venom-seal').options(finished,'ninja'),null);
});
test('With no eligible sibling a takeover resolves once and leaves the current Role untouched',()=>{
  const g=setup(require('./venom-seal-fixture')(),'aroma');
  roles.replace(g.state,'aroma','professor.research-mentor',false,'casting:test');
  const opened=ok(command(g,seal,'other')),eventId=opened.state.interactionEvents[0].id;
  // None of the four connected Roots has an empty sibling set in the locked catalogue.
  // Scope a reduced catalogue to the response module and restore it before resolution.
  const path=require.resolve('../class-actor-response'),original=require.cache[path];
  const catalogue=require.cache[require.resolve('../class-copy-registry')];
  let taken;
  try{
    catalogue.exports=Object.freeze({'ninja.venom-seal':registry['ninja.venom-seal']});
    delete require.cache[path];
    const isolated=require(path);
    assert.deepEqual(isolated.offers(opened,'aroma')[0].followUps,[]);
    const c={command:'actor-copy',mode:'steal',playerId:'aroma',type:'Water',eventId};
    assert.equal(command(opened,{...c,followUp:'ninja.hazard-pay'}).ok,false);
    taken=ok(command(opened,c));
  }finally{
    require.cache[path]=original;
    catalogue.exports=registry;
  }
  const actor=taken.state.classStateByPlayerId.aroma;
  assert.deepEqual(actor.actorRoles,g.state.classStateByPlayerId.aroma.actorRoles);
  assert.equal(actor.spotlight,1);
  assert.equal(undo(taken).state.interactionEvents[0].actorPlayerId,'ninja');
  const finished=resolve(taken);
  assert.equal(finished.state.venomSeals.length,1);
  assert.equal(finished.state.venomSeals[0].playerId,'aroma');
});
test('Quick Change pays separately, preserves Role and rejects invalid context',()=>{
  const g=setup();
  roles.replace(g.state,'ninja','sage.sanctuary',false,'casting:test');
  const opened=ok(command(g,{command:'bitter-fragrance',playerId:'aroma',targetPokemonId:'n-1'},'other'));
  const done=resolve(opened),eventId=done.state.interactionEvents[0].id;
  const c={command:'actor-copy',mode:'quick',eventId,targetPokemonId:'n-1'};
  const invalid=saved(done);invalid.state.interactionEvents[0].resolution='negated';
  assert.ok(!command(invalid,c).ok);
  assert.ok(!command(start(saved(done)),c).ok);
  const copied=ok(command(done,c));
  assert.equal(copied.state.players[0].balance,done.state.players[0].balance-1000);
  assert.equal(record(copied).actorRoles.current.id,'sage.sanctuary');
  assert.equal(copied.state.interactionEvents.length,2);
  assert.ok(!command(copied,c).ok);
  assert.equal(undo(copied).state.players[0].balance,done.state.players[0].balance);
});
test('Quick Change copies ordinary Bitter Fragrance after a paired use without inheriting Dirty Tricks',()=>{
  const g=setup(),secondary=require('./double-major-test-fixture');
  secondary(g.state,'aroma','Rival').infamy={current:3,max:5};
  secondary(g.state,'ninja','Rival').infamy={current:4,max:5};
  const opened=ok(command(g,{command:'bitter-fragrance',playerId:'aroma',dirtyTricks:true,targetPokemonId:'n-1',targetPokemonIds:['n-1','n-2']},'other'));
  const done=resolve(opened),offer=responses.offers(done,'ninja')[0];
  assert.equal(offer.mode,'quick');
  assert.ok(!offer.berryPair);
  assert.equal(offer.cost,1000);
  const copy={command:'actor-copy',mode:'quick',eventId:offer.eventId,targetPokemonId:'a-1',pokemonIds:['a-1']};
  assert.equal(command(done,{...copy,dirtyTricks:true,targetPokemonIds:['a-1','t-1']}).ok,false);
  assert.equal(command(done,{...copy,pokemonIds:['a-1','t-1']}).ok,false);
  const copied=ok(command(done,copy));
  const activation=copied.state.interactionEvents.find(e=>e.payload?.actorCopy);
  assert.equal(activation.payload.targetPokemonId,'a-1');
  assert.ok(!activation.payload.targetPokemonIds&&!activation.payload.dirtyTricks);
  assert.equal(copied.state.players[0].balance,9000);
  assert.equal(copied.state.players[1].balance,9000);
  assert.equal(record(copied).spotlight,record(done).spotlight);
  assert.equal(copied.state.doubleMajor.byPlayerId.ninja.infamy.current,4);
  // The original Rival may already have earned Infamy when its own activation resolved.
  const settledInfamy=done.state.doubleMajor.byPlayerId.aroma.infamy.current;
  assert.equal(copied.state.doubleMajor.byPlayerId.aroma.infamy.current,settledInfamy);
  const restored=undo(copied);
  assert.equal(restored.state.players[0].balance,10000);
  assert.equal(restored.state.players[1].balance,9000);
  assert.equal(restored.state.doubleMajor.byPlayerId.aroma.infamy.current,settledInfamy);
});
test('Spotlight takes the pending Berry pair and undo keeps both original payments intact',()=>{
  const g=setup();
  require('./double-major-test-fixture')(g.state,'aroma','Rival').infamy={current:3,max:5};
  const opened=ok(command(g,{command:'bitter-fragrance',playerId:'aroma',dirtyTricks:true,targetPokemonId:'n-1',targetPokemonIds:['n-1','n-2']},'other'));
  const offer=responses.offers(opened,'ninja')[0];assert.ok(offer.berryPair);
  const take={command:'actor-copy',mode:'steal',eventId:offer.eventId,pokemonIds:['a-1','t-1'],followUp:'aroma-lady.berry-access'};
  assert.equal(command(opened,{...take,pokemonIds:['a-1','a-1']}).ok,false);
  assert.equal(command(opened,{...take,pokemonIds:['a-1']}).ok,false);
  const taken=ok(command(opened,take));
  assert.equal(record(taken).spotlight,1);
  assert.equal(record(taken).infamy,undefined);
  assert.equal(taken.state.players[0].balance,10000);
  assert.equal(taken.state.players[1].balance,9000);
  assert.equal(taken.state.doubleMajor.byPlayerId.aroma.infamy.current,1);
  const done=resolve(taken);
  assert.deepEqual(done.state.lingeringStatuses.filter(r=>r.payload?.bitterFragrance).map(r=>r.targetPokemonId),take.pokemonIds);
  const restored=undo(taken);
  assert.equal(record(restored).spotlight,record(opened).spotlight);
  assert.deepEqual(restored.state.interactionEvents[0].payload.targetPokemonIds,['n-1','n-2']);
  assert.equal(restored.state.players[1].balance,9000);
  assert.equal(restored.state.doubleMajor.byPlayerId.aroma.infamy.current,1);
});
test('Spotlight preserves committed cost and adds a Passive without charging twice',()=>{
  const g=setup();
  roles.replace(g.state,'ninja','sage.sanctuary',false,'casting:test');
  const opened=ok(command(g,{command:'bitter-fragrance',playerId:'aroma',targetPokemonId:'n-1'},'other'));
  const offer=responses.offers(opened,'ninja')[0];assert.ok(offer);
  const taken=ok(command(opened,{command:'actor-copy',mode:'steal',eventId:offer.eventId,targetPokemonId:'n-1',followUp:'aroma-lady.berry-access',additional:true}));
  assert.equal(record(taken).spotlight,1);
  assert.equal(record(taken).actorRoles.current.id,'sage.sanctuary');
  assert.equal(record(taken).actorRoles.stored[0].kind,'spotlight');
  assert.equal(taken.state.players[0].balance,g.state.players[0].balance);
  assert.equal(taken.state.players[1].balance,g.state.players[1].balance-1000);
  assert.equal(resolve(taken).state.interactionEvents[0].actorPlayerId,'ninja');
});

test('Fusion Lab takeover preserves $3,000 and requires Actor’s own host and donor',()=>{
  const g=setup(require('./type-package-training-fixture')(true),'b'),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Scientist';
  s.players[1].balance=0;
  for(const p of s.pokemonRecords.slice(2))p.trainerId='b';
  for(const id of ['a','b'])require('../team-rule-context').syncOwnershipLists(s,id);
  const opened=ok(command(g,{command:'scientist-lab',playerId:'a',hostId:'p0',donorId:'p1'},'other'));
  const c={command:'actor-copy',mode:'steal',eventId:opened.state.interactionEvents[0].id,playerId:'b',hostId:'p2',donorId:'p3',followUp:'scientist.field-research'};
  assert.ok(!command(opened,{...c,donorId:'p1'}).ok);
  const taken=ok(command(opened,c));
  assert.equal(undo(taken).state.interactionEvents[0].actorPlayerId,'a');
  const result=resolve(taken);
  assert.equal(result.state.players[0].balance,27000);
  assert.equal(result.state.players[1].balance,0);
  assert.equal(result.state.pokemonRecords[1].rosterType,'Active');
  assert.equal(result.state.pokemonRecords[3].rosterType,'Released');
});
test('Mass Liberation cannot be recharged by another Role or Double Major',()=>{
  const g=setup(require('./mystic-shrine-fixture').action('actor'));
  const c={command:'mass-liberation',pokemonIds:['a-1']};
  roles.replace(g.state,'ninja','plasma-grunt.mass-liberation',false,'casting:test');
  const opened=ok(command(g,c));
  const pending=resolve(opened);
  const finished=ok(command(pending,{command:'mass-liberation-payment',playerId:'aroma',activityId:opened.state.interactionEvents[0].id,pokemonIds:['a-1']},'other'));
  roles.replace(finished.state,'ninja','plasma-grunt.mass-liberation',false,'steal:2');
  assert.match(command(finished,c).error,/already declared/);
  require('./double-major-test-fixture')(finished.state,'ninja','Plasma Grunt');
  assert.match(command(finished,c).error,/already declared/);
});
test('Loan debt stays with the borrower across Role and Class loss',()=>{
  const g=setup(require('./mystic-shrine-fixture').action('loan'));
  roles.replace(g.state,'ninja','rich-kid.loan',false,'casting:test');
  const c={command:'class-loan',choice:'borrow'};
  const borrowed=ok(command(g,c));
  assert.ok(record(borrowed).actorRoles.current.spent);
  roles.replace(borrowed.state,'ninja','rich-kid.loan',false,'steal:2');
  assert.ok(!command(borrowed,c).ok);
  require('../class-change').replace(borrowed.state,'ninja','Sage',{sourceEventId:'loss',now});
  assert.equal(borrowed.state.classLoans.ninja.remaining,11000);
});

for(const shelter of [false,true])test('Family Memory requires own confirmed swap, shelter='+shelter,()=>{
  let g=require('./family-memory-fixture').fixture(shelter),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Actor';
  roles.replace(s,'a','winstrate-family.family-memory',false,'casting:test');
  const memory=require('../class-family-memory'),roster=require('../roster-commands');
  const empty=saved(g);empty.legacySubstituteReceipts=[];
  assert.equal(memory.view(empty,'a'),null);
  assert.deepEqual(memory.view(g,'a').recipientIds,['out']);
  g=ok(roster.execute(g,'actor',{command:'family-memory',playerId:'a',pokemonId:'legacy',recipientId:'out',requestId:'memory',expectedVersion:g.version},now));
  assert.ok(g.state.classStateByPlayerId.a.actorRoles.current.spent);
  if(shelter)g=ok(roster.execute(g,'breeder',{command:'shelter-response',activityId:g.state.interactionEvents[0].id,playerId:'b',choice:'pass',requestId:'answer',expectedVersion:g.version},now));
  assert.equal(g.state.pokemonRecords[0].effectBuffs[0].donorId,'legacy');
});
test('A copied Screech has the native limit and no automatic Improved Screech',()=>{
  const g=setup();
  roles.replace(g.state,'ninja','guitarist.screech',false,'casting:test');
  assert.ok(sources.forAbility(g.state,'ninja','guitarist.screech'));
  assert.ok(!sources.forAbility(g.state,'ninja','guitarist.improved-screech'));
  roles.replace(g.state,'ninja','guitarist.improved-screech',false,'steal:1');
  assert.ok(!sources.forAbility(g.state,'ninja','guitarist.screech'));
  assert.deepEqual(require('../class-screech-route').view(g,'ninja'),[]);
});
test('Spotlight cap, loss of Class and correction of paid storage',()=>{
  let g=cast(start(setup()),'professor.research-mentor');
  g=cast(start(g,4),'aroma-lady.berry-access',true);
  g=cast(start(g,5),'painter.sketch-access',true);
  const restored=undo(g);
  assert.equal(record(restored).spotlight,undefined);
  assert.equal(record(restored).actorRoles.stored.length,1);
  const counter=require('../class-actor-spotlight');
  counter.change(g.state,'ninja',-1);
  assert.throws(()=>roles.replace(g.state,'ninja','sage.sanctuary',true,'casting:6'),/Spotlight/);
  counter.change(g.state,'ninja',1);counter.change(g.state,'ninja',1);
  assert.equal(counter.change(g.state,'ninja',1),undefined);
  assert.equal(record(g).spotlight,2);
  assert.deepEqual(responses.followUps('snowboarder-skier.shared-technique'),[]);
  assert.deepEqual(responses.followUps('actor.costume-change'),[]);
});

test('Quick Change after an instant Loan uses an independent debt ledger and host correction',()=>{
  const g=setup(require('./mystic-shrine-fixture').action('loans'));
  const s=g.state;s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Rich Kid';
  const original=ok(command(g,{command:'class-loan',playerId:'aroma',choice:'borrow'},'other'));
  const eventId=original.state.log[0].id;
  const copied=ok(command(original,{command:'actor-copy',mode:'quick',eventId}));
  assert.equal(copied.state.classLoans.ninja.remaining,11000);
  assert.notEqual(copied.state.classLoans.aroma.id,copied.state.classLoans.ninja.id);
  const corrected=undo(copied);
  assert.equal(corrected.state.classLoans.ninja,undefined);
  assert.equal(corrected.state.classLoans.aroma.remaining,11000);
});
test('Role Shard Fusion pays own materials, honors Substitute and restores spent state on correction',()=>{
  const g=require('./shard-fusion-fixture')('wicked'),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.b.className='Actor';
  roles.replace(s,'b','ruin-maniac.shard-fusion',false,'casting:test');
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'abra'},{series:s.series,gym:s.gym,makeId:()=>'sub'});
  const opened=ok(command(g,{command:'fusion-wicked',playerId:'b',pokemonId:'abra'},'ninja'));
  assert.equal(opened.state.players[1].inventory.length,0);
  assert.ok(opened.state.classStateByPlayerId.b.actorRoles.current.spent);
  assert.equal(undo(opened).state.players[1].inventory.length,4);
  const result=resolve(opened);
  assert.notEqual(result.state.pokemonRecords[0].rosterType,'Released');
  assert.equal(result.state.lingeringStatuses.find(r=>r.id==='sub')?.status,'consumed');
});

test('Gym opening blocks until Casting Call and triggers only the selected award',()=>{
  const g=setup({...require('./plasma-grunt-fixture').openingFixture('casting'),version:1,id:'casting'});
  const flow=require('../opening-flow-commands');
  const advance=(game,command)=>flow.execute(game,'host',{command,profile:'weighted',requestId:command,expectedVersion:game.version,gymKey:'Kanto:G1'},{now,random:()=>0.5});
  const pending=ok(advance(g,'start'));
  assert.match(advance(pending,'advance').reason,/Casting Call/);
  const chosen=cast(pending,'plasma-grunt.liberation-tactics');
  const next=ok(advance(chosen,'advance'));
  assert.equal(next.state.players[0].inventory.filter(i=>i.sourceType==='class-liberation-tactics').length,1);
  assert.equal(next.state.players[0].trainerClass,'Actor');
});

test('Unshaken applies while retained, pauses under suppression, never stacks and expires independently',()=>{
  const g=cast(start(setup()),'blackbelt.unshaken'),s=g.state;
  const mon=s.pokemonRecords.find(p=>p.trainerId==='ninja');
  const protects=()=>require('../token-control-effects').unshakenProtects(s,mon,'aroma');
  assert.equal(protects(),true);
  roles.replace(s,'ninja','professor.research-mentor',true,'steal:one');
  assert.ok(protects());
  s.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',targetPlayerId:'ninja',status:'active',series:s.series,gym:s.gym,payload:{suppressedSystem:'class'}});
  assert.ok(!protects());s.lingeringStatuses.pop();assert.ok(protects());
  start(g,4);
  roles.replace(s,'ninja','blackbelt.unshaken',false,'steal:two',true);
  roles.replace(s,'ninja','blackbelt.unshaken',false,'steal:three',true);
  assert.equal(record(g).actorRoles.stored.length,1);
  start(g,5);assert.ok(protects());
  s.phaseState['Kanto:G5'].flowState='endGym';assert.ok(!protects());
});
test('Spotlight recharge from empty restores one, stays capped, excludes a loser',()=>{
  const {spotlight,gymKey}=require('./class-d-payout-fixture');
  for(const count of [0,1,2]){
    const g=setup(spotlight(fixture(),count));
    const result=ok(require('../gym-payment-commands').execute(g,'host',{command:'pay',gymKey,requestId:'award',expectedVersion:g.version},now));
    assert.equal(record(result).spotlight,Math.min(2,count+1));
  }
  const g=setup(fixture(),'aroma');g.state.classStateByPlayerId.aroma.spotlight=0;
  g.state.players[0].trainerClass=record(g).className='Ranger';
  const result=ok(require('../gym-payment-commands').execute(g,'host',{command:'pay',gymKey,requestId:'award',expectedVersion:g.version},now));
  assert.equal(result.state.classStateByPlayerId.aroma.spotlight,0);
});

const scrapGame=()=>setup(require('./scrap-metal-fixture')(fixture()),'aroma');
function rivalScrap(){
  const g=scrapGame();
  require('./double-major-test-fixture')(g.state,'ninja','Rival').infamy={current:3,max:5};
  return ok(command(g,{command:'scrap-metal',dirtyTricks:true,pokemonIds:['a-1','a-2']},'other'));
}
test('Spotlight inherits both Scrap Metal slots, one reward and no access to the original Infamy',()=>{
  const g=rivalScrap(),eventId=g.state.interactionEvents[0].id;
  const c={command:'actor-copy',playerId:'aroma',mode:'steal',eventId,followUp:'mechanic.steel-spark',pokemonIds:['n-1','a-2']};
  for(const pokemonIds of [['a-2'],['a-1','a-1'],['n-1','t-1']])assert.equal(command(g,{...c,pokemonIds}).ok,false);
  const taken=ok(command(g,c));
  assert.deepEqual(taken.state.interactionEvents[0].payload.targetPokemonIds,c.pokemonIds);
  assert.equal(taken.state.classStateByPlayerId.aroma.spotlight,1);
  assert.equal(taken.state.doubleMajor.byPlayerId.ninja.infamy.current,1);
  assert.deepEqual(undo(taken).massLiberationDeclarations,g.massLiberationDeclarations);
  const done=resolve(taken);
  assert.equal(done.state.players[1].balance,13000);
  assert.equal(done.state.players[1].inventory.filter(t=>t.tokenDefinitionId==='iron-ball-curse').length,1);
  assert.equal(done.state.doubleMajor.byPlayerId.ninja.infamy.current,1);
  assert.deepEqual(done.state.pokemonRecords.filter(p=>p.status==='Released').map(p=>p.id).sort(),['a-2','n-1']);
  assert.deepEqual(undo(done).state.pokemonRecords,g.state.pokemonRecords);
});
test('Quick Change after paired Scrap Metal requires a fresh single Steel type',()=>{
  const g=resolve(rivalScrap());
  const c={command:'actor-copy',playerId:'aroma',mode:'quick',eventId:g.state.interactionEvents[0].id,targetPokemonId:'n-1'};
  assert.equal(command(g,{...c,dirtyTricks:true}).ok,false);
  assert.equal(command(g,{...c,pokemonIds:['n-1','a-1']}).ok,false);
  const copied=ok(command(g,c));
  assert.deepEqual(copied.state.interactionEvents.at(-1).payload.targetPokemonIds,['n-1']);
  assert.deepEqual(undo(copied).massLiberationDeclarations,g.massLiberationDeclarations);
});
function scrapRoot(g){
  return ok(command(g,{command:'scrap-metal',pokemonIds:['a-1']},'other'));
}
test('Scrap Metal takeover rechecks Steel evidence, preserves both limits and rewards the new source',()=>{
  const g=scrapGame(),opened=scrapRoot(g);
  const c={command:'actor-copy',playerId:'aroma',mode:'steal',eventId:opened.state.interactionEvents[0].id,
    followUp:'mechanic.steel-spark',targetPokemonId:'n-1'};
  assert.equal(command(opened,{...c,targetPokemonId:'bogus'}).ok,false);
  const taken=ok(command(opened,c));
  assert.equal(taken.state.interactionEvents[0].payload.targetPokemonId,'n-1');
  assert.deepEqual(undo(taken).massLiberationDeclarations,opened.massLiberationDeclarations);
  const done=resolve(taken);
  assert.equal(done.state.players[1].balance,g.state.players[1].balance+3000);
  assert.ok(done.state.players[1].inventory.some(r=>r.tokenDefinitionId==='iron-ball-curse'));
  assert.equal(require('../class-scrap-metal').view(done,['ninja'])[0].overload,true);
  roles.replace(done.state,'aroma','mechanic.scrap-metal',false,'casting:test');
  assert.deepEqual(require('../class-scrap-metal').view(done,['aroma']),[]);
  const reversed=undo(resolve(taken));
  assert.equal(reversed.state.players[1].balance,g.state.players[1].balance);
});
test('Quick Change Scrap Metal uses live targets and Substitute prevents the reward',()=>{
  const g=scrapGame();
  require('../token-control-effects').resolveSubstitutePlacement(g.state,
    {targetPokemonId:'n-1',targetPokemonIds:['n-1']},{series:'Kanto',gym:3,makeId:()=>'sub'});
  const done=resolve(scrapRoot(g));
  const c={command:'actor-copy',playerId:'aroma',mode:'quick',eventId:done.state.interactionEvents[0].id,targetPokemonId:'n-1'};
  assert.equal(command(done,{...c,targetPokemonId:'a-1'}).ok,false);
  const copied=ok(command(done,c));
  const event=copied.state.interactionEvents.find(e=>e.actorPlayerId==='aroma');
  assert.ok(event.payload.actorCopy);
  const passed=pass(copied,event.id);
  const finished=ok(require('../referee-resolution-command').apply(passed,{activityId:event.id,promptId:'event:'+event.id,playerId:'aroma',requestId:'resolve2',expectedVersion:passed.version},now));
  assert.equal(finished.state.players[1].balance,g.state.players[1].balance);
  assert.equal(finished.state.lingeringStatuses.find(s=>s.id==='sub').status,'consumed');
  assert.equal(undo(finished).state.lingeringStatuses.find(s=>s.id==='sub').status,'active');
  assert.equal(undo(copied).state.interactionEvents.length,1);
});

function encoreRoot(pending){
  const g=setup(fixture(),'aroma'),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Guitarist';
  if(pending)s.players[2].trainerClass=s.classStateByPlayerId.third.className='Plasma Grunt';
  const original=ok(command(g,{command:'encore-training',pokemonId:'n-1',usedMove:'Growl',rewardKind:'ability',reward:'Punk Rock'},'other'));
  if(!pending)return original;
  const activityId=original.state.interactionEvents[0].id;
  assert.deepEqual(responses.offers(original,'aroma'),[]);
  return ok(require('../referee-pass-command').apply(original,{requestId:'source-pass',playerId:'ninja',activityId,promptId:'event:'+activityId,expectedVersion:original.version}));
}
const training={command:'actor-copy',playerId:'aroma',pokemonId:'a-1',usedMove:'Growl',rewardKind:'move',reward:'Boomburst'};
test('Encore Training Quick Change uses own fielded participant and permanent reward, then reverses independently',()=>{
  const original=encoreRoot(false),eventId=original.state.log[0].id;
  const c={...training,eventId,mode:'quick'};
  assert.ok(!command(original,{...c,pokemonId:'n-1'}).ok);
  assert.ok(!command(original,{...c,rewardKind:'pass',reward:'',pokemonId:'',usedMove:''}).ok);
  const done=ok(command(original,c));
  assert.deepEqual(done.state.pokemonRecords.find(p=>p.id==='a-1').effectBuffs[0].moveNames,['Boomburst']);
  const retry={...c,requestId:'cmd'+original.version};
  assert.equal(command(done,retry).duplicate,true);
  assert.equal(command(done,{...retry,pokemonId:'a-2'}).ok,false);
  assert.equal(command(done,{...retry,reward:'Growl'}).ok,false);
  assert.deepEqual(undo(done).state.pokemonRecords,original.state.pokemonRecords);
});
test('Pending Encore Training transfers the existing award and preserves the original use',()=>{
  const original=encoreRoot(true),eventId=original.state.interactionEvents[0].id;
  const c={...training,eventId,mode:'steal',followUp:'guitarist.screech'};
  assert.ok(!command(original,{...c,usedMove:'Tackle'}).ok);
  const taken=ok(command(original,c)),native=require('../class-encore-training');
  assert.equal(native.view(taken,'ninja'),undefined);
  assert.deepEqual(undo(taken).encoreTrainingUses,original.encoreTrainingUses);
  const done=resolve(taken);
  assert.equal(done.state.pokemonRecords[0].effectBuffs,undefined);
  assert.deepEqual(done.state.pokemonRecords.find(p=>p.id==='a-1').effectBuffs[0].moveNames,['Boomburst']);
  assert.deepEqual(undo(done).state.pokemonRecords,original.state.pokemonRecords);
  const resolved=resolve(original);
  const copy=ok(command(resolved,{...training,eventId,mode:'quick'}));
  assert.equal(copy.state.interactionEvents.length,2);
  assert.equal(copy.state.interactionEvents[1].payload.actorCopy.eventId,eventId);
});

test('Dirty Trick can stop the transferred Encore Training before the permanent grant',t=>{
  const original=encoreRoot(true),eventId=original.state.interactionEvents[0].id;
  let g=ok(command(original,{...training,eventId,mode:'steal',followUp:'guitarist.screech'}));
  const priority=require('../referee-priority');
  for(let i=0;i<3;i++){
    const event=g.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event);
    const playerId=priority.ensureInteractionPromptPriority(event,step,g.state).currentPriorityPlayerId;
    const input={requestId:'answer-'+i,playerId,activityId:eventId,promptId:step.id,expectedVersion:g.version};
    if(playerId==='third'){
      g=ok(require('../referee-response-command').apply(g,{...input,classAbility:'dirty-trick',call:'heads'}));
      break;
    }
    g=ok(require('../referee-pass-command').apply(g,input));
  }
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  g=pass(g);
  const step=priority.currentInteractionPromptStep(g.state.interactionEvents[0]);
  const stopped=ok(require('../referee-response-resolution').apply(g,{requestId:'trick',activityId:eventId,promptId:step.id,
    playerId:'third',expectedVersion:g.version}));
  assert.equal(stopped.state.interactionEvents[0].resolution,'negated');
  assert.deepEqual(stopped.state.pokemonRecords,original.state.pokemonRecords);
  assert.equal(stopped.encoreTrainingUses[0].earned,undefined);
});
