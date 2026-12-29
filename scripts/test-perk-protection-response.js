'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const effects=require('../token-control-effects'),options=require('../perk-protection-response');
const priority=require('../referee-priority'),{undeclaredFixture,passAll}=require('./referee-response-fixture');
const declare=require('../referee-response-command').apply;
const reload=g=>JSON.parse(JSON.stringify(g)),root=g=>g.state.interactionEvents[0];
const current=g=>priority.currentInteractionPromptStep(root(g));
function fixture(token='restrict-token',perks=['Quick Guard']){
  const g=undeclaredFixture(),s=g.state,e=root(g);
  const name=require('../token-effect-contract').definitionFor(token).name;
  Object.assign(e.payload,{tokenId:token,tokenName:name});
  Object.assign(s.tokenConsumptions[0],{tokenDefinitionId:token,tokenName:name});
  Object.assign(s.tokenConsumptions[0].inventoryItem,{tokenDefinitionId:token,name});
  s.players[1].perks=perks;
  for(const p of s.players)p.inventory=[];
  if(token==='incinerate'){
    e.payload.resourceSelections=['b','c'].map(playerId=>({playerId,resourceId:playerId+'-item'}));
    for(const player of s.players.slice(1))player.inventory.push({id:player.id+'-item',name:'Leftovers',type:'ITEM'});
  }else if(token!=='restrict-token'){
    Object.assign(e.payload,{targetPokemonId:'abra',targetPlayerId:'b',selectedRosterInstanceIds:['abra']});
    s.pokemonRecords.push({...s.pokemonRecords[0],id:'other',trainerId:'a'});
  }
  g.ownerId='host';g.members=[{userId:'host',role:'owner'}];
  g.activity=[structuredClone(e)];
  return g;
}
function check(result){
  assert.ok(result.ok,result.error);
  return reload(result.game);
}
const input=(g,playerId='b',patch={})=>({activityId:'root',playerId,promptId:current(g).id,requestId:'respond-'+g.version,expectedVersion:g.version,...patch});
const use=g=>input(g,'b',{paymentSource:'quick-guard'});
function resolve(g){
  const ready=passAll(g),step=current(ready);
  const api=step.kind==='response'?require('../referee-response-resolution'):require('../referee-resolution-command');
  const request=input(ready,step.actorPlayerId);
  const result=api.apply(ready,request),next=check(result);
  assert.ok(api.apply(next,request).duplicate);
  return next;
}
function undo(g){
  const d=g.undoFoundation.decisions.findLast(r=>r.status==='available');
  return check(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version}));
}
for(const token of ['restrict-token','incinerate'])test('Quick Guard · '+token+' negates the entire effect, once, without inventory and reverses in order',()=>{
  const g=fixture(token);
  assert.deepEqual(options.view(g,['a','c']),[]);
  assert.equal(options.view(g,['b'])[0].paymentSource,'quick-guard');
  assert.equal(effects.activeSafeguardForPlayer(g.state,'b'),null);
  const chosen=check(declare(g,use(g)));
  assert.ok(declare(chosen,use(g)).duplicate);
  assert.equal(declare(chosen,{...use(g),paymentSource:'derek-magician'}).ok,false);
  assert.deepEqual(chosen.state.tokenConsumptions,g.state.tokenConsumptions);
  let done=resolve(chosen);
  assert.equal(root(done).resolution,'negated');
  assert.deepEqual(done.state.players.map(p=>p.inventory),g.state.players.map(p=>p.inventory));
  assert.deepEqual(done.state.lingeringStatuses,[]);
  const next=fixture(token);
  next.state.interactionEvents.push({...root(done),id:'previous'});
  assert.equal(declare(next,use(next)).ok,false);
  next.state.interactionEvents[1].gym=0;
  assert.ok(declare(next,use(next)).ok);
  while(root(done).responses.length)done=undo(done);
  assert.equal(options.view(done,['b'])[0].paymentSource,'quick-guard');
});
test('Quick Guard · Brick Break counters a confirmed use without awarding a copy',()=>{
  const g=fixture(),chosen=check(declare(g,use(g)));
  const actor=priority.ensureInteractionPromptPriority(root(chosen),current(chosen),chosen.state).currentPriorityPlayerId;
  chosen.state.players.find(p=>p.id===actor).inventory.push({id:'brick',type:'TOKEN',name:'Brick Break',tokenDefinitionId:'brick-break'});
  const blocked=resolve(check(declare(chosen,input(chosen,actor,{inventoryRecordId:'brick'}))));
  assert.equal(root(blocked).responses[0].resolutionStatus,'negated');
  assert.deepEqual(blocked.state.players.flatMap(p=>p.inventory),[]);
  const done=resolve(blocked);
  assert.ok(done.state.lingeringStatuses.some(t=>t.type==='restrict'));
  assert.equal(done.state.tokenConsumptions.length,2);
});
test('Quick Guard · pass, unrelated targets, beneficial buffs, protection and Perk suppression',()=>{
  const g=fixture();
  const passed=check(require('../referee-pass-command').apply(g,input(g)));
  assert.deepEqual(options.view(passed,['b']),[]);
  const next=fixture();
  next.state.interactionEvents.push({...root(passed),status:'resolved',id:'prior'});
  assert.ok(declare(next,use(next)).ok);
  for(const bad of [fixture('rare-candy'),fixture('haze-curse',['Quick Guard','Herbalist']),fixture('purge-curse'),fixture('restrict-token',[])]){
    assert.deepEqual(options.view(bad,['b']),[]);
    assert.equal(declare(bad,use(bad)).ok,false);
  }
  const other=fixture();other.state.pokemonRecords[0].trainerId='c';
  root(other).payload.priorityPlayerIds=['b','c','a'];
  assert.equal(declare(other,use(other)).ok,false);
  const cold=fixture();
  cold.state.lingeringStatuses.push({id:'suppressed',status:'active',type:effects.CONTROL_STATUS_TYPES.COLD_WAVE_SUPPRESSION,
    series:'Kanto',gym:1,targetPlayerId:'b',payload:{suppressedSystem:'perks'}});
  assert.deepEqual(options.view(cold,['b']),[]);
});
test('Max Guard · ordinary Safeguard scope follows the effective Perk, without an expiring status',()=>{
  const g=fixture('incinerate',['Max Guard','Quick Guard']),s=g.state;
  for(const category of effects.SAFEGUARD_PROTECTED_CATEGORIES)assert.ok(effects.playerHasActiveSafeguard(s,'b',category),category);
  assert.equal(effects.playerHasActiveSafeguard(s,'b','clear-smog'),false);
  const done=resolve(g);
  assert.deepEqual(done.state.players[1].inventory,s.players[1].inventory);
  assert.deepEqual(done.state.players[2].inventory,[]);
  assert.deepEqual(done.state.lingeringStatuses,[]);
  const restored=undo(done);
  assert.deepEqual(restored.state.players[2].inventory,s.players[2].inventory);
  restored.state.gym++;
  assert.ok(effects.activeSafeguardForPlayer(restored.state,'b'));
  restored.state.players[1].perks=['Quick Guard'];
  assert.equal(effects.activeSafeguardForPlayer(restored.state,'b'),null);
});
for(const token of ['haze-curse','silencing-curse','iron-ball-curse'])test('Herbalist · '+token+' protects only its owner, preserves Substitute and follows first application',()=>{
  const g=fixture(token,['Herbalist']),s=g.state;
  effects.resolveSubstitutePlacement(s,{targetPokemonId:'abra'},{series:'Kanto',gym:1,makeId:()=> 'sub'});
  const done=resolve(g),status=done.state.lingeringStatuses.find(r=>r.isCurse);
  assert.ok(status,root(done).resolution);
  assert.equal(done.state.lingeringStatuses.find(r=>r.id==='sub').status,'active');
  const applies=mon=>effects.statusAffectsPokemon(status,mon,{state:done.state,series:'Kanto',gym:1,phase:'action'});
  assert.equal(applies(done.state.pokemonRecords[0]),false);
  assert.equal(applies(done.state.pokemonRecords[1]),true);
  const prior=undo(reload(done));
  assert.equal(prior.state.lingeringStatuses.some(r=>r.isCurse),false);
  done.state.players[0].perks=['Herbalist'];
  assert.equal(applies(done.state.pokemonRecords[1]),true);
  const entrant={...s.pokemonRecords[0],id:'new'};
  done.state.pokemonRecords.push(entrant);
  require('../insurance-fraud').applyRosterEntry(done.state,entrant,'now');
  done.state.players[1].perks=[];
  assert.equal(applies(entrant),false);
  assert.equal(applies(done.state.pokemonRecords[0]),false);
});
test('Herbalist · self-applied and all protected copies spend no defenses',()=>{
  const g=fixture('haze-curse',['Herbalist']);
  g.state.players[0].perks=['Herbalist'];
  const done=resolve(g);
  assert.equal(done.state.lingeringStatuses.some(r=>r.isCurse),false);
  assert.equal(done.state.tokenConsumptions.length,1);
});
