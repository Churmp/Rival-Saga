'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const defense=require('../universal-defense'), liberation=require('../class-mass-liberation');
const G=require('../guardian-angel'), I=require('../insurance-policy');
const fixture=require('./revenge-test-fixture'), referee=require('../referee-resolution-command'), response=require('./referee-response-fixture');
function grant(s,kind,owner,id){
  s.lingeringStatuses.push(kind.apply({...s,gym:s.gym-1},{id,playerId:owner},'award').effect);
}
function setup(kind){
  const g=fixture.fixture(),s=g.state;
  s.seriesOrder=['Previous',s.series];s.players.find(p=>p.id==='b').siteUserId='bob';
  s.lingeringStatuses.push(kind.apply({...s,series:'Previous',gym:9},{id:'policy',playerId:'b'},'award').effect);
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'b-revenge-0',targetPokemonIds:['b-revenge-0']},{series:s.series,gym:s.gym,makeId:()=>'sub'});
  return response.passAll(g);
}
for(const [name,resource] of [['insurance',I],['guardian',G]])for(const pick of [0,1,null])
  test(name+' Revenge allocation '+pick,()=>{
    const g=setup(resource);
    const r=referee.apply(g,{requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version},'now');
    assert.equal(r.resolution.result,name+'Choice');
    const state=JSON.parse(JSON.stringify(r.game)),cmd={playerId:'b',activityId:'root',pokemonIds:pick===null?[]:['b-revenge-'+pick],expectedVersion:state.version,requestId:'choose'};
    const api=require('../'+name+'-choice');
    assert.equal(api.execute(state,'host',cmd).status,403);
    assert.equal(api.execute(state,'bob',{...cmd,expectedVersion:0}).status,409);
    const done=api.execute(state,'bob',cmd,'later');assert.ok(done.ok,done.error);
    assert.equal(api.execute(done.game,'bob',cmd).duplicate,true);
    const s=done.game.state;
    assert.equal(s.lingeringStatuses.find(r=>r.id==='sub').status,pick===0?'active':'consumed');
    assert.equal(resource.available(s,'b').length,pick===null?1:0);
    assert.equal(s.pokemonRecords.find(p=>p.id==='b-revenge-1').status,pick===1?'Active':'Released');
    const d=done.game.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
    assert.equal(undo.reason(done.game,d),'');undo.reverse(done.game,d,{wholeUse:true});
    assert.equal(s.lingeringStatuses.find(r=>r.id==='sub').status,'active');
    assert.equal(resource.available(s,'b').length,1);
  });
test('CD14 payment then separate owner allocations then release; single target pass, partial allocation and Purge',()=>{
  const state={series:'Kanto',gym:2,players:['a','b','c'].map(id=>({id,balance:4000})),
    pokemonRecords:['b1','b2','c1','c2'].map(id=>({id,name:'Abra',trainerId:id[0],status:'Active',rosterType:'Active'})),lingeringStatuses:[]};
  grant(state,I,'b','first');grant(state,G,'c','second');grant(state,G,'c','third');
  const source={activityId:'mass',playerId:'a'},effect={effectType:'mass-liberation',sourceEffectId:'mass',sourcePlayerId:'a'};
  const targets=liberation.select(state,'a',state.pokemonRecords.map(p=>p.id));
  const payment=liberation.applyPayments(state,source,targets,{b:['b1'],c:[]},'now');
  const input={threats:payment.remaining,effect,insuranceEligible:true,offerRosterPresence:true,options:{now:'now'}};
  const before=structuredClone(payment.state);
  assert.deepEqual(defense.resolve(payment.state,input).pending.pokemonIds,['b2']);
  const choices={insurance:{b:[]}};
  assert.deepEqual(defense.resolve(payment.state,{...input,choices}).pending.pokemonIds,['c1','c2']);
  assert.deepEqual(payment.state,before);
  choices.guardian={c:['c1']};
  const result=defense.resolve(payment.state,{...input,choices});
  assert.deepEqual(result.remaining.map(t=>t.pokemonId),['b2','c2']);
  assert.equal(G.available(payment.state,'c').length,1);
  assert.deepEqual(liberation.releaseRemaining(payment.state,source,result.remaining,{},'now').releasedPokemonIds,['b2','c2']);
  assert.deepEqual(defense.resolve(before,{...input,effect:{...effect,effectType:'purge-curse'}}).remaining,input.threats);
});


test('private Trainer allocations survive separate authenticated loads and submissions',async()=>{
 const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
 const server=await startTemporaryServer('defense-owners');
 try{
  const {request,base,host,owner,other,read,write}=await require('./class-d-payout-fixture').seed(server,'defense-owners');
  const saved=read(),g=response.undeclaredFixture(),e=g.state.interactionEvents[0],spent=g.state.tokenConsumptions[0];
  Object.assign(e.payload,{tokenId:'incinerate',tokenName:'Incinerate',speciesName:'',
   resourceSelections:[{playerId:'b',resourceId:'b-item'},{playerId:'c',resourceId:'c-tm'}]});
  Object.assign(spent,{tokenDefinitionId:'incinerate',tokenName:'Incinerate'});
  Object.assign(spent.inventoryItem,{tokenDefinitionId:'incinerate',name:'Incinerate'});
  g.state.players[1].inventory.push({id:'b-item',name:'Leftovers',type:'ITEM'});
  g.state.players[2].inventory.push({id:'c-tm',name:'Recover',type:'TM'});
  g.state.seriesOrder=['Previous',g.state.series];
  for(const [id,account] of [['b',owner],['c',other]]){
   g.state.players.find(p=>p.id===id).siteUserId=account.body.user.id;
   g.state.lingeringStatuses.push(G.apply({...g.state,series:'Previous',gym:9},{id:'guardian-'+id,playerId:id},'award').effect);
  }
  const ready=response.passAll(g),r=referee.apply(ready,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',requestId:'burn',expectedVersion:ready.version},'now');
  assert.equal(r.resolution.result,'guardianChoice');
  write({...saved,...r.game,id:saved.id,members:saved.members});
  const view=async account=>{const res=await request(base+'/state',undefined,account.cookie);assert.equal(res.status,200);return res.body.state.interactionEvents.find(row=>row.id===e.id).payload;};
  const submit=(account,cmd)=>request(base+'/guardian-choice',cmd,account.cookie);
  assert.deepEqual((await view(owner)).guardianPending.pokemonIds,['b']);
  for(const viewer of [other,host])assert.deepEqual((await view(viewer)).guardianPending.pokemonIds,[]);
  const cmd={activityId:e.id,playerId:'b',requestId:'b-save',expectedVersion:read().version,pokemonIds:['b']};
  assert.equal((await submit(host,cmd)).status,403);
  assert.equal((await submit(owner,{...cmd,expectedVersion:0})).status,409);
  assert.equal((await submit(owner,cmd)).status,200);
  assert.equal((await submit(owner,cmd)).body.duplicate,true);
  assert.deepEqual((await view(other)).guardianPending.pokemonIds,['c']);
  assert.deepEqual((await view(other)).guardianChoices,{});
  assert.deepEqual((await view(owner)).guardianChoices,{b:['b']});
  assert.equal((await submit(other,{...cmd,requestId:'c-pass',expectedVersion:read().version,playerId:'c',pokemonIds:[]})).status,200);
  const done=read().state;
  assert.ok(done.players.find(p=>p.id==='b').inventory.some(i=>i.id==='b-item'));
  assert.ok(!done.players.find(p=>p.id==='c').inventory.some(i=>i.id==='c-tm'));
  assert.equal(G.available(done,'c').length,1);
 }finally{await stopTemporaryServer(server);}
});

test('a previously protected Revenge recipient cannot spend another defense',()=>{
 const g=setup(I),s=g.state,id='b-revenge-0',before=structuredClone(s.lingeringStatuses);
 const result=defense.resolve(s,{threats:[{pokemonId:id,trainerId:'b'}],
   effect:{effectType:'revenge',sourcePlayerId:'a',sourceEffectId:'source'},insuranceEligible:true,
   options:{presenceExcludedIds:[id]}});
 assert.equal(result.pending,undefined);assert.deepEqual(result.remaining,[]);
 assert.deepEqual(s.lingeringStatuses,before);
});

test('CD14 and Revenge exclude a Safe Haven recipient before offering a policy; Purge bypasses all three',()=>{
 const g=setup(I),s=g.state,id='b-revenge-0';
 s.lingeringStatuses.push({id:'haven',type:'victory-road-safe-haven',targetPokemonId:id,status:'active',series:'Previous',gym:9});
 const before=structuredClone(s.lingeringStatuses);
 for(const type of ['mass-liberation','revenge','purge-event']){
  const result=defense.resolve(s,{threats:[{pokemonId:id,trainerId:'b'}],effect:{effectType:type,sourcePlayerId:'a',sourceEffectId:'source'},insuranceEligible:true,offerRosterPresence:true});
  assert.equal(result.pending,undefined);assert.equal(result.remaining.length,type==='purge-event'?1:0);
  assert.deepEqual(s.lingeringStatuses,before);
 }
});
