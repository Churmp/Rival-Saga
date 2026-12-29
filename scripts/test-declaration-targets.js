'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const targeting=require('../declaration-targets');
const rival=require('../class-rival-infamy');
const matrix=require('../effect-matrix');
const {audit,render}=require('./audit-declaration-targets');
const control=require('../token-control-effects');
const steel='mechanic.scrap-metal',stick='rocket-grunt.stick-up';
function fixture(current=3){
  const game=require('./route-encounter-test-fixture').fixture();
  require('./rival-infamy-fixture')(game);
  game.state.classStateByPlayerId.a.infamy={current,max:5};
  return game.state;
}
const targets=[{pokemonId:'p1',trainerId:'b'},{pokemonId:'p2',trainerId:'b'}];
const items=[{inventoryId:'x',ownerId:'b',cost:3000},{inventoryId:'y',ownerId:'c',cost:2000}];

test('Scrap Metal preserves order and charges Infamy once, even with one owner',()=>{
  const state=fixture(),before=structuredClone(state);
  assert.ok(targeting.canExtend(state,'a',steel,targets));
  const picks=[{pokemonId:'p2',trainerId:'fake'},{pokemonId:'p1'}];
  const plan=targeting.prepare(state,'a',steel,targets,picks,true);
  assert.deepEqual(plan.rows,[targets[1],targets[0]]);
  assert.deepEqual(plan.owners,['b']);
  assert.deepEqual(state,before);
  rival.commit(state,plan.infamy);
  assert.equal(state.classStateByPlayerId.a.infamy.current,1);
  assert.throws(()=>rival.commit(state,plan.infamy),/changed/);
  const saved=JSON.parse(JSON.stringify({state,payment:plan.infamy}));
  assert.ok(!rival.reason(saved.state,[saved.payment]));
  rival.restore(saved.state,[saved.payment]);
  assert.deepEqual(saved.state,before);
});
test('Stick-Up binds each exact resource to a different visitor and ignores submitted prices',()=>{
  const state=fixture();
  assert.ok(targeting.canExtend(state,'a',stick,items));
  const plan=targeting.prepare(state,'a',stick,items,items.map(p=>({...p,cost:0})),true);
  assert.deepEqual(plan.rows,items);
  assert.deepEqual(plan.owners,['b','c']);
  for(const key of ['inventoryId','ownerId']){
    const wrong=[items[0],{...items[1],[key]:items[0][key]}];
    assert.equal(targeting.canExtend(state,'a',stick,wrong),false);
    assert.equal(targeting.prepare(state,'a',stick,wrong,wrong,true),null);
  }
  assert.equal(targeting.select(stick,items,items.map((p,i)=>({...p,ownerId:items[1-i].ownerId})),true),null);
});
test('missing or ambiguous options, mismatched counts and malformed selections fail closed',()=>{
  const state=fixture();
  for(const picks of [[],null,[null,null],[targets[0]],targets.concat(targets[0]),[targets[0],targets[0]]])
    assert.equal(targeting.prepare(state,'a',steel,targets,picks,true),null);
  for(const candidates of [[targets[0]],[...targets,targets[1]]]){
    assert.equal(targeting.canExtend(state,'a',steel,candidates),false);
    assert.equal(targeting.select(steel,candidates,targets,true),null);
  }
  assert.equal(targeting.select(steel,targets,targets,false),null);
  assert.equal(targeting.select(steel,targets,targets,'true'),null);
  assert.throws(()=>targeting.select('plasma-grunt.mass-liberation',targets,targets,true),/Unregistered/);
});
test('ordinary and takeover selection never charge, frozen or unaffordable expansion is rejected',()=>{
  const state=fixture(1);
  assert.equal(targeting.prepare(state,'a',steel,targets,[targets[0]],false).infamy,null);
  assert.equal(targeting.prepare(state,'a',steel,targets,targets,true),null);
  assert.deepEqual(targeting.select(steel,targets,targets,true).rows,targets);
  const source=state.classStateByPlayerId.a;
  source.infamy.current=3;
  source.frozenAbilities=[{abilityId:'rival.dirty-tricks',instanceId:source.instanceId}];
  assert.equal(targeting.canExtend(state,'a',steel,targets),false);
  assert.equal(targeting.prepare(state,'a',steel,targets,targets,true),null);
});
test('combined Trash Talk and Dirty Tricks requires both abilities and all three Infamy',()=>{
  const flags={dirtyTricks:true,trashTalk:true};
  const state=fixture(2);
  assert.equal(targeting.payment(state,'a',flags),null);
  const source=state.classStateByPlayerId.a;
  source.infamy.current=3;
  assert.equal(targeting.payment(state,'a',flags).after.current,0);
  for(const abilityId of ['rival.trash-talk','rival.dirty-tricks']){
    source.frozenAbilities=[{instanceId:source.instanceId,abilityId}];
    assert.equal(targeting.payment(state,'a',flags),null);
  }
});
test('current browser modifier option and server support agree across the Token catalog',()=>{
  // Execute only the existing markup function with a fully funded Rival.
  const app=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
  const start=app.indexOf('function rivalDeclarationOption(');
  assert.ok(start>=0);
  const code=app.slice(start,app.indexOf('\n}',start)+2);
  const option=require('node:vm').runInNewContext(code+'\nrivalDeclarationOption',{
    state:fixture(),window:{SagaClassAbilitySource:require('../class-ability-source')},controlTokenEffects:control
  });
  for(const r of matrix.build().rows.filter(r=>r.kind==='token')){
    const id=r.declaration.id;
    const buttons=option({actorPlayerId:'a'},id);
    assert.equal(buttons.includes('data-rival-option="dirtyTricks"'),!!targeting.token(id),id);
    if(control.standardCurseDefinition(id))assert.equal(targeting.token(id).shape,'rosterSpecies');
  }
  assert.equal(targeting.token('arena-trap').base,1);
  assert.equal(targeting.token('arena-trap','spider-web').base,2);
  assert.equal(targeting.token('knock-off-curse').pairedScope,'resolvedRoster');
  assert.equal(targeting.token('unregistered'),undefined);
});
test('source audit preserves canonical keys and catches stale IDs',()=>{
  const index=matrix.build(),data=audit(index);
  assert.equal(data.tokens.find(t=>t.id==='knock-off-curse').key,'token:knock-off');
  assert.ok(data.remaining.includes('token:purge'));
  assert.match(render(data),/class:mechanic.scrap-metal/);
  delete index.tokenAliases['knock-off-curse'];
  assert.throws(()=>audit(index),/matrix key/);
});
